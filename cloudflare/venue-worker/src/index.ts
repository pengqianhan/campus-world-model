// Cloudflare Worker + Durable Object deployment for Campus Venue (campus-venue/1).
// Each <school>:<room> maps to a single VenueRoomDO instance running the shared
// pure VenueRoom state machine and Streamable HTTP Remote MCP handler.

import {
  MAX_LISTEN_WAIT_S,
  MAX_MESSAGE_BYTES,
  VENUE_PROTOCOL,
  isPayloadWithinLimit,
  normalizeVenueId,
  parseClientMessage,
  utf8ByteLength,
  type ListenResponse,
  type VenueErrorCode,
  type VenueErrorMessage,
} from "../../../src/shared/venue.ts";
import { VenueRoom } from "../../../src/shared/venueRoom.ts";
import {
  MCP_SESSION_HEADER,
  buildA2AAgentCard,
  buildNandaAgentFacts,
  handleMcpRequest,
} from "../../../src/shared/venueMcp.ts";
import { handleAccounts, loginProviders } from "./accounts.ts";
import type {
  CFResponseInit,
  CFWebSocket,
  DurableObjectState,
  ExecutionContext,
  VenueWorkerEnv,
} from "./cf-types.d.ts";

export { VenueAccountsDO } from "./accounts.ts";

const CORS_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": `Content-Type, Authorization, ${MCP_SESSION_HEADER}, Accept`,
  "Access-Control-Expose-Headers": MCP_SESSION_HEADER,
};

function jsonResponse(body: unknown, status = 200, extraHeaders?: Record<string, string>): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      ...CORS_HEADERS,
      "Content-Type": "application/json; charset=utf-8",
      ...(extraHeaders ?? {}),
    },
  });
}

function errorResponse(
  code: VenueErrorCode,
  message: string,
  status: number,
  retryAfterMs?: number,
): Response {
  const payload: VenueErrorMessage =
    retryAfterMs !== undefined
      ? { type: "error", code, message, retryAfterMs }
      : { type: "error", code, message };
  return jsonResponse(payload, status);
}

function statusForErrorCode(code: VenueErrorCode): number {
  switch (code) {
    case "RATE_LIMITED":
    case "AGENT_LOOP_GUARD":
      return 429;
    case "ROOM_FULL":
      return 503;
    case "UNAUTHORIZED":
      return 401;
    case "NOT_FOUND":
      return 404;
    case "UNSUPPORTED_CAPABILITY":
      return 501;
    default:
      return 400;
  }
}

function extractClientIp(request: Request): string | undefined {
  return (
    request.headers.get("CF-Connecting-IP") ??
    request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ??
    undefined
  );
}

function extractBearerToken(request: Request): string | null {
  const auth = request.headers.get("Authorization");
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match?.[1]?.trim() || null;
}

async function readBoundedJson(
  request: Request,
): Promise<{ ok: true; value: Record<string, unknown> } | { ok: false; response: Response }> {
  const raw = await request.text();
  if (!isPayloadWithinLimit(utf8ByteLength(raw))) {
    return {
      ok: false,
      response: errorResponse(
        "INVALID_MESSAGE",
        `Payload exceeds maximum size (${MAX_MESSAGE_BYTES} bytes).`,
        413,
      ),
    };
  }
  if (!raw.trim()) {
    return { ok: true, value: {} };
  }
  try {
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        ok: false,
        response: errorResponse("INVALID_MESSAGE", "Request body must be a JSON object.", 400),
      };
    }
    return { ok: true, value: parsed as Record<string, unknown> };
  } catch {
    return {
      ok: false,
      response: errorResponse("INVALID_MESSAGE", "Invalid JSON body.", 400),
    };
  }
}

function sendWsJson(ws: CFWebSocket, msg: unknown): void {
  try {
    ws.send(JSON.stringify(msg));
  } catch {
    // Ignore sends on already-closing sockets.
  }
}

function waitForRoomListen(
  room: VenueRoom,
  participantId: string,
  sinceSeq: number,
  waitMs: number,
): Promise<ListenResponse> {
  return new Promise<ListenResponse>((resolve) => {
    let settled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const finish = (res: ListenResponse) => {
      if (settled) return;
      settled = true;
      if (timer !== undefined) clearTimeout(timer);
      resolve(res);
    };
    const cancel = room.listen(participantId, sinceSeq, finish);
    if (!settled) {
      if (waitMs <= 0) {
        cancel();
        finish({ events: [], nextSeq: room.currentSeq, quiet: true });
      } else {
        timer = setTimeout(() => {
          cancel();
          finish({ events: [], nextSeq: room.currentSeq, quiet: true });
        }, waitMs);
      }
    }
  });
}

function parseRestRoomRoute(pathname: string): { school: string; room: string; action: string } | null {
  const match = /^\/api\/v1\/(?:worlds|rooms)\/([^/]+)\/([^/]+)\/([a-z]+)$/.exec(pathname);
  if (!match) return null;
  return {
    school: normalizeVenueId(decodeURIComponent(match[1]!), "uoa"),
    room: normalizeVenueId(decodeURIComponent(match[2]!), "main"),
    action: match[3]!,
  };
}

function queryWorldParam(url: URL): string {
  return normalizeVenueId(url.searchParams.get("world") ?? url.searchParams.get("school"), "uoa");
}

export class VenueRoomDO {
  private readonly state: DurableObjectState;
  private room: VenueRoom | null = null;
  private walkTimer: ReturnType<typeof setInterval> | null = null;

  constructor(state: DurableObjectState) {
    this.state = state;
  }

  private ensureRoom(school: string, roomName: string): VenueRoom {
    if (!this.room) {
      this.room = new VenueRoom({ school, room: roomName });
    }
    return this.room;
  }

  private syncWalkLoop(room: VenueRoom): void {
    if (room.hasActiveWalks) {
      if (this.walkTimer === null) {
        this.walkTimer = setInterval(() => {
          room.tickWalks();
          if (!room.hasActiveWalks && this.walkTimer !== null) {
            clearInterval(this.walkTimer);
            this.walkTimer = null;
          }
        }, 200);
      }
    } else if (this.walkTimer !== null) {
      clearInterval(this.walkTimer);
      this.walkTimer = null;
    }
  }

  async fetch(request: Request): Promise<Response> {
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const url = new URL(request.url);
    const restRoute = parseRestRoomRoute(url.pathname);
    const school = restRoute?.school ?? queryWorldParam(url);
    const roomName = restRoute?.room ?? normalizeVenueId(url.searchParams.get("room"), "main");
    const room = this.ensureRoom(school, roomName);
    const ip = extractClientIp(request);

    // 1. Streamable HTTP Remote MCP (/mcp)
    if (url.pathname === "/mcp") {
      const res = await handleMcpRequest(room, request, { ip, corsHeaders: CORS_HEADERS });
      this.syncWalkLoop(room);
      return res;
    }

    // 2. WebSocket transport (/ws)
    if (url.pathname === "/ws") {
      if ((request.headers.get("Upgrade") ?? "").toLowerCase() !== "websocket") {
        return errorResponse("INVALID_MESSAGE", "Expected Upgrade: websocket header.", 426);
      }
      const pair = new WebSocketPair();
      const client = pair[0];
      const server = pair[1];
      this.attachWebSocket(room, server, ip);
      const init: CFResponseInit = { status: 101, webSocket: client };
      return new Response(null, init);
    }

    // 3. REST JSON + Long-Poll (/api/v1/rooms/:school/:room/*)
    if (restRoute) {
      return this.handleRest(room, request, restRoute.action, url, ip);
    }

    return errorResponse("NOT_FOUND", `Unknown room route: ${url.pathname}`, 404);
  }

  private attachWebSocket(room: VenueRoom, ws: CFWebSocket, ip?: string): void {
    ws.accept();
    let participantId: string | null = null;
    let unsubscribe: (() => void) | null = null;

    const cleanup = () => {
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
      if (participantId) {
        const id = participantId;
        participantId = null;
        room.leave(id);
      }
    };

    ws.addEventListener("close", cleanup);
    ws.addEventListener("error", cleanup);

    ws.addEventListener("message", (event) => {
      const raw =
        typeof event.data === "string"
          ? event.data
          : new TextDecoder().decode(new Uint8Array(event.data));

      if (!isPayloadWithinLimit(utf8ByteLength(raw))) {
        sendWsJson(ws, {
          type: "error",
          code: "INVALID_MESSAGE",
          message: `Message exceeds maximum size (${MAX_MESSAGE_BYTES} bytes).`,
        });
        return;
      }

      let decoded: unknown;
      try {
        decoded = JSON.parse(raw);
      } catch {
        sendWsJson(ws, { type: "error", code: "INVALID_MESSAGE", message: "Invalid JSON." });
        return;
      }

      const parsed = parseClientMessage(decoded);
      if (!parsed.ok) {
        sendWsJson(ws, { type: "error", code: parsed.code, message: parsed.message });
        return;
      }

      const msg = parsed.msg;
      if (msg.type === "ping") {
        if (participantId) room.touch(participantId);
        sendWsJson(ws, { type: "pong", ts: Date.now() });
        return;
      }

      if (msg.type === "join") {
        cleanup();
        const joined = room.join({
          name: msg.name,
          kind: msg.kind,
          near: msg.near,
          at: msg.at,
          heading: msg.heading,
          appearance: msg.appearance,
          ip,
        });
        if (!joined.ok) {
          sendWsJson(ws, joined.error);
          return;
        }
        participantId = joined.value.sessionId;
        unsubscribe = room.subscribe(participantId, (ev) => sendWsJson(ws, ev));
        sendWsJson(ws, joined.value.welcome);
        return;
      }

      if (!participantId) {
        sendWsJson(ws, {
          type: "error",
          code: "UNAUTHORIZED",
          message: "Send a 'join' message before sending room actions.",
        });
        return;
      }

      switch (msg.type) {
        case "say": {
          const res = room.say(participantId, msg.text, msg.to);
          if (!res.ok) sendWsJson(ws, res.error);
          break;
        }
        case "emote": {
          const res = room.emote(participantId, msg.kind);
          if (!res.ok) sendWsJson(ws, res.error);
          break;
        }
        case "turn_to": {
          const res = room.turnTo(participantId, msg.face);
          if (!res.ok) sendWsJson(ws, res.error);
          break;
        }
        case "pose": {
          const res = room.pose(participantId, msg.at, msg.heading);
          if (!res.ok) sendWsJson(ws, res.error);
          this.syncWalkLoop(room);
          break;
        }
        case "walk_to": {
          const res = room.walkTo(participantId, msg.to, msg.speed);
          if (!res.ok) sendWsJson(ws, res.error);
          this.syncWalkLoop(room);
          break;
        }
        case "stop": {
          const res = room.stop(participantId);
          if (!res.ok) sendWsJson(ws, res.error);
          this.syncWalkLoop(room);
          break;
        }
        case "leave": {
          cleanup();
          this.syncWalkLoop(room);
          ws.close(1000, "left");
          break;
        }
      }
    });

    // Keep reference to state alive for future alarm-based cleanup if needed.
    void this.state.id;
  }

  private async handleRest(
    room: VenueRoom,
    request: Request,
    action: string,
    url: URL,
    ip?: string,
  ): Promise<Response> {
    if (action === "join" && request.method === "POST") {
      const parsed = await readBoundedJson(request);
      if (!parsed.ok) return parsed.response;
      const body = parsed.value;
      const joined = room.join({
        name: body.name,
        kind: body.kind ?? "agent",
        near: body.near,
        at: body.at,
        heading: body.heading,
        appearance: body.appearance,
        ip,
      });
      if (!joined.ok) {
        return jsonResponse(joined.error, statusForErrorCode(joined.error.code));
      }
      return jsonResponse(joined.value, 200);
    }

    const token = extractBearerToken(request);
    const participantId = room.resolveToken(token);
    if (!participantId) {
      return errorResponse("UNAUTHORIZED", "Missing or invalid Bearer token.", 401);
    }

    if (action === "observe" && request.method === "GET") {
      const obs = room.observe(participantId);
      if (!obs.ok) return jsonResponse(obs.error, statusForErrorCode(obs.error.code));
      return jsonResponse(obs.value, 200);
    }

    if (action === "listen" && request.method === "GET") {
      const since = Math.max(0, Math.floor(Number(url.searchParams.get("since") ?? "0") || 0));
      const rawWait = Number(url.searchParams.get("wait") ?? "25");
      const waitS = Number.isFinite(rawWait)
        ? Math.max(0, Math.min(MAX_LISTEN_WAIT_S, Math.floor(rawWait)))
        : 25;
      const res = await waitForRoomListen(room, participantId, since, waitS * 1000);
      return jsonResponse(res, 200);
    }

    if (action === "act" && request.method === "POST") {
      const parsed = await readBoundedJson(request);
      if (!parsed.ok) return parsed.response;
      const msgResult = parseClientMessage(parsed.value);
      if (!msgResult.ok) {
        return errorResponse(msgResult.code, msgResult.message, statusForErrorCode(msgResult.code));
      }
      const msg = msgResult.msg;
      let res;
      switch (msg.type) {
        case "say":
          res = room.say(participantId, msg.text, msg.to);
          break;
        case "emote":
          res = room.emote(participantId, msg.kind);
          break;
        case "turn_to":
          res = room.turnTo(participantId, msg.face);
          break;
        case "pose":
          res = room.pose(participantId, msg.at, msg.heading);
          this.syncWalkLoop(room);
          break;
        case "walk_to": {
          const walkRes = room.walkTo(participantId, msg.to, msg.speed);
          this.syncWalkLoop(room);
          if (!walkRes.ok) return jsonResponse(walkRes.error, statusForErrorCode(walkRes.error.code));
          return jsonResponse({ ok: true, walk: walkRes.value, seq: room.currentSeq }, 200);
        }
        case "stop": {
          const stopRes = room.stop(participantId);
          this.syncWalkLoop(room);
          if (!stopRes.ok) return jsonResponse(stopRes.error, statusForErrorCode(stopRes.error.code));
          return jsonResponse({ ok: true, ...stopRes.value, seq: room.currentSeq }, 200);
        }
        default:
          return errorResponse("INVALID_MESSAGE", `Unsupported /act message type '${msg.type}'.`, 400);
      }
      if (!res.ok) return jsonResponse(res.error, statusForErrorCode(res.error.code));
      return jsonResponse({ ok: true, event: res.value, seq: res.value.seq }, 200);
    }

    if (action === "leave" && request.method === "POST") {
      room.leave(participantId);
      return jsonResponse({ ok: true }, 200);
    }

    return errorResponse("NOT_FOUND", `Unknown REST action: ${request.method} /${action}`, 404);
  }
}

export default {
  async fetch(request: Request, env: VenueWorkerEnv, _ctx: ExecutionContext): Promise<Response> {
    const url = new URL(request.url);
    // Accounts and private messages of world-venue/2. The rooms below are still world-venue/1.
    if (url.pathname.startsWith("/api/v2/")) return handleAccounts(request, env);

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS_HEADERS });
    }

    const school = queryWorldParam(url);
    const room = normalizeVenueId(url.searchParams.get("room"), "main");

    if (url.pathname === "/health" && request.method === "GET") {
      return jsonResponse({
        ok: true,
        protocol: VENUE_PROTOCOL,
        runtime: "cloudflare-workers",
        accounts: loginProviders(env),
      });
    }

    if (url.pathname === "/.well-known/agent-facts.json" && request.method === "GET") {
      return jsonResponse(buildNandaAgentFacts(url.origin, school, room));
    }

    if (url.pathname === "/.well-known/agent.json" && request.method === "GET") {
      return jsonResponse(buildA2AAgentCard(url.origin, school, room));
    }

    if (url.pathname === "/ws" || url.pathname === "/mcp") {
      const id = env.VENUE_ROOM.idFromName(`${school}:${room}`);
      return env.VENUE_ROOM.get(id).fetch(request);
    }

    const restRoute = parseRestRoomRoute(url.pathname);
    if (restRoute) {
      const id = env.VENUE_ROOM.idFromName(`${restRoute.school}:${restRoute.room}`);
      return env.VENUE_ROOM.get(id).fetch(request);
    }

    return errorResponse("NOT_FOUND", `Route not found: ${url.pathname}`, 404);
  },
};
