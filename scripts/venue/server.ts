import { createHash } from "node:crypto";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { resolve as resolvePath } from "node:path";
import type { Duplex } from "node:stream";
import { fileURLToPath } from "node:url";
import {
  MAX_LISTEN_WAIT_S,
  MAX_MESSAGE_BYTES,
  VENUE_PROTOCOL,
  isSupportedProtocol,
  normalizeVenueId,
  parseClientMessage,
  type JoinResponse,
  type ListenResponse,
  type ServerMessage,
  type VenueErrorCode,
  type VenueErrorMessage,
} from "../../src/shared/venue.ts";
import {
  MCP_SESSION_HEADER,
  buildA2AAgentCard,
  buildNandaAgentFacts,
  buildVenueSkillMarkdown,
  handleMcpDelete,
  handleMcpJsonRpc,
} from "../../src/shared/venueMcp.ts";
import { VenueRoom, type VenueRoomOptions } from "../../src/shared/venueRoom.ts";

const WS_MAGIC = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11";
const MAX_BODY_BYTES = MAX_MESSAGE_BYTES;
const MAX_WS_PAYLOAD_BYTES = MAX_MESSAGE_BYTES;

export interface VenueServerOptions {
  host?: string;
  port?: number;
  roomOptions?: Omit<VenueRoomOptions, "school" | "room">;
  pruneIntervalMs?: number;
}

export interface VenueServerHandle {
  server: Server;
  rooms: Map<string, VenueRoom>;
  getRoom: (school: string, room: string) => VenueRoom;
  listen: () => Promise<{ host: string; port: number; url: string }>;
  close: () => Promise<void>;
}

function setCors(res: ServerResponse): void {
  res.setHeader("Access-Control-Allow-Origin", "*");
  res.setHeader("Access-Control-Allow-Methods", "GET, POST, DELETE, OPTIONS");
  res.setHeader(
    "Access-Control-Allow-Headers",
    "Content-Type, Authorization, Mcp-Session-Id, MCP-Protocol-Version, Accept, Last-Event-ID",
  );
  res.setHeader("Access-Control-Expose-Headers", "Mcp-Session-Id");
}

function getClientIp(req: IncomingMessage): string | undefined {
  const cf = req.headers["cf-connecting-ip"];
  if (typeof cf === "string" && cf.trim()) return cf.trim();
  const xff = req.headers["x-forwarded-for"];
  if (typeof xff === "string" && xff.trim()) return xff.split(",")[0]!.trim();
  return req.socket.remoteAddress ?? undefined;
}

function queryWorld(url: URL): string {
  return url.searchParams.get("world") ?? url.searchParams.get("school") ?? "uoa";
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  if (res.writableEnded) return;
  setCors(res);
  const payload = JSON.stringify(body);
  res.writeHead(status, {
    "Content-Type": "application/json; charset=utf-8",
    "Content-Length": Buffer.byteLength(payload),
    "Cache-Control": "no-store",
  });
  res.end(payload);
}

function statusForError(code: VenueErrorCode): number {
  switch (code) {
    case "UNAUTHORIZED":
      return 401;
    case "NOT_FOUND":
      return 404;
    case "RATE_LIMITED":
    case "AGENT_LOOP_GUARD":
      return 429;
    case "ROOM_FULL":
      return 503;
    case "UNSUPPORTED_CAPABILITY":
      return 501;
    default:
      return 400;
  }
}

function sendError(res: ServerResponse, err: VenueErrorMessage): void {
  sendJson(res, statusForError(err.code), err);
}

function readJsonBody(
  req: IncomingMessage,
  maxBytes = MAX_BODY_BYTES,
): Promise<{ ok: true; data: unknown } | { ok: false; status: number; message: string }> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = [];
    let total = 0;
    let tooLarge = false;
    req.on("data", (chunk: Buffer) => {
      total += chunk.length;
      if (total > maxBytes) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => {
      if (tooLarge) {
        resolve({ ok: false, status: 413, message: `Request body exceeds ${maxBytes} bytes.` });
        return;
      }
      const raw = Buffer.concat(chunks).toString("utf8").trim();
      if (!raw) {
        resolve({ ok: true, data: {} });
        return;
      }
      try {
        resolve({ ok: true, data: JSON.parse(raw) });
      } catch {
        resolve({ ok: false, status: 400, message: "Invalid JSON body." });
      }
    });
    req.on("error", () => {
      resolve({ ok: false, status: 400, message: "Failed to read request body." });
    });
  });
}

function extractBearerToken(req: IncomingMessage): string | null {
  const auth = req.headers.authorization;
  if (!auth) return null;
  const match = /^Bearer\s+(.+)$/i.exec(auth.trim());
  return match ? match[1]!.trim() : null;
}

/** Encodes a single unmasked RFC 6455 server-to-client WebSocket frame. */
export function encodeWsFrame(opcode: number, payload: Buffer): Buffer {
  const len = payload.length;
  let header: Buffer;
  if (len < 126) {
    header = Buffer.alloc(2);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = len;
  } else if (len < 65536) {
    header = Buffer.alloc(4);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 126;
    header.writeUInt16BE(len, 2);
  } else {
    header = Buffer.alloc(10);
    header[0] = 0x80 | (opcode & 0x0f);
    header[1] = 127;
    header.writeBigUInt64BE(BigInt(len), 2);
  }
  return Buffer.concat([header, payload]);
}

interface WsFrame {
  fin: boolean;
  opcode: number;
  payload: Buffer;
}

/** Stateful RFC 6455 frame reader handling TCP fragmentation and masked client frames. */
class WsFrameDecoder {
  private buf: Buffer = Buffer.alloc(0);

  push(chunk: Buffer): { frames: WsFrame[]; error?: string } {
    this.buf = this.buf.length > 0 ? Buffer.concat([this.buf, chunk]) : chunk;
    const frames: WsFrame[] = [];

    while (this.buf.length >= 2) {
      const b0 = this.buf[0]!;
      const b1 = this.buf[1]!;
      const fin = (b0 & 0x80) !== 0;
      const opcode = b0 & 0x0f;
      const masked = (b1 & 0x80) !== 0;
      let payloadLen = b1 & 0x7f;
      let offset = 2;

      if (payloadLen === 126) {
        if (this.buf.length < 4) break;
        payloadLen = this.buf.readUInt16BE(2);
        offset = 4;
      } else if (payloadLen === 127) {
        if (this.buf.length < 10) break;
        const bigLen = this.buf.readBigUInt64BE(2);
        if (bigLen > BigInt(MAX_WS_PAYLOAD_BYTES)) {
          return { frames, error: "Payload too large" };
        }
        payloadLen = Number(bigLen);
        offset = 10;
      }

      if (payloadLen > MAX_WS_PAYLOAD_BYTES) {
        return { frames, error: "Payload too large" };
      }

      const maskLen = masked ? 4 : 0;
      const frameLen = offset + maskLen + payloadLen;
      if (this.buf.length < frameLen) break;

      let payload: Buffer;
      if (masked) {
        const mask = this.buf.subarray(offset, offset + 4);
        const raw = this.buf.subarray(offset + 4, frameLen);
        payload = Buffer.allocUnsafe(payloadLen);
        for (let i = 0; i < payloadLen; i++) {
          payload[i] = raw[i]! ^ mask[i & 3]!;
        }
      } else {
        payload = Buffer.from(this.buf.subarray(offset, frameLen));
      }

      this.buf = this.buf.subarray(frameLen);
      frames.push({ fin, opcode, payload });
    }

    return { frames };
  }
}

export function createVenueServer(options: VenueServerOptions = {}): VenueServerHandle {
  const host = options.host ?? "0.0.0.0";
  const port = options.port ?? 8787;
  const rooms = new Map<string, VenueRoom>();
  const sockets = new Set<Duplex>();

  function getRoom(schoolRaw: string, roomRaw: string): VenueRoom {
    const school = normalizeVenueId(schoolRaw, "uoa");
    const roomName = normalizeVenueId(roomRaw, "main");
    const key = `${school}:${roomName}`;
    let room = rooms.get(key);
    if (!room) {
      room = new VenueRoom({ ...options.roomOptions, school, room: roomName });
      rooms.set(key, room);
    }
    return room;
  }

  const pruneTimer = setInterval(() => {
    for (const room of rooms.values()) {
      room.pruneIdle();
    }
  }, options.pruneIntervalMs ?? 15_000);
  pruneTimer.unref();

  const walkTimer = setInterval(() => {
    for (const room of rooms.values()) {
      if (room.hasActiveWalks) room.tickWalks();
    }
  }, 200);
  walkTimer.unref();

  const server = createServer(async (req, res) => {
    setCors(res);
    if (req.method === "OPTIONS") {
      res.writeHead(204);
      res.end();
      return;
    }

    const protoHeader = req.headers["x-forwarded-proto"];
    const proto = typeof protoHeader === "string" && protoHeader.trim() ? protoHeader.split(",")[0]!.trim() : "http";
    const origin = `${proto}://${req.headers.host ?? "localhost"}`;
    const url = new URL(req.url ?? "/", origin);
    const pathname = url.pathname;

    if (req.method === "GET" && pathname === "/health") {
      const summary: Record<string, number> = {};
      for (const [k, r] of rooms) summary[k] = r.size;
      sendJson(res, 200, { ok: true, protocol: VENUE_PROTOCOL, rooms: summary });
      return;
    }

    if (req.method === "GET" && pathname === "/.well-known/agent-facts.json") {
      const worldParam = normalizeVenueId(queryWorld(url), "uoa");
      const roomParam = normalizeVenueId(url.searchParams.get("room"), "main");
      sendJson(res, 200, buildNandaAgentFacts(origin, worldParam, roomParam));
      return;
    }

    if (req.method === "GET" && pathname === "/.well-known/agent.json") {
      const worldParam = normalizeVenueId(queryWorld(url), "uoa");
      const roomParam = normalizeVenueId(url.searchParams.get("room"), "main");
      sendJson(res, 200, buildA2AAgentCard(origin, worldParam, roomParam));
      return;
    }

    if (req.method === "GET" && (pathname === "/skill.md" || pathname === "/.well-known/skill.md")) {
      const worldParam = normalizeVenueId(queryWorld(url), "uoa");
      const roomParam = normalizeVenueId(url.searchParams.get("room"), "main");
      const body = buildVenueSkillMarkdown(origin, worldParam, roomParam);
      setCors(res);
      res.writeHead(200, {
        "Content-Type": "text/markdown; charset=utf-8",
        "Content-Length": Buffer.byteLength(body),
        "Cache-Control": "no-store",
      });
      res.end(body);
      return;
    }

    if (pathname === "/mcp") {
      const worldParam = queryWorld(url);
      const roomParam = url.searchParams.get("room") ?? "main";
      const room = getRoom(worldParam, roomParam);
      const rawSession = req.headers[MCP_SESSION_HEADER.toLowerCase()];
      const sessionId = typeof rawSession === "string" && rawSession.trim() ? rawSession.trim() : undefined;

      if (req.method === "DELETE") {
        handleMcpDelete(room, sessionId);
        sendJson(res, 200, { ok: true });
        return;
      }

      if (req.method !== "POST") {
        sendJson(res, 405, {
          type: "error",
          code: "INVALID_MESSAGE",
          message: "Use POST for Streamable HTTP MCP JSON-RPC requests or DELETE to close a session.",
        });
        return;
      }

      const body = await readJsonBody(req, room.maxMessageBytes);
      if (!body.ok) {
        sendJson(res, body.status, {
          jsonrpc: "2.0",
          id: null,
          error: { code: -32600, message: body.message },
        });
        return;
      }

      const result = await handleMcpJsonRpc(room, body.data, {
        sessionId,
        ip: getClientIp(req),
        origin,
      });
      if (result.sessionId) {
        res.setHeader(MCP_SESSION_HEADER, result.sessionId);
      } else if (sessionId && !result.clearSession) {
        res.setHeader(MCP_SESSION_HEADER, sessionId);
      }
      if (result.body === undefined) {
        setCors(res);
        res.writeHead(result.status);
        res.end();
        return;
      }
      sendJson(res, result.status, result.body);
      return;
    }

    const apiMatch = /^\/api\/v1\/(?:worlds|rooms)\/([^/]+)\/([^/]+)\/(join|observe|listen|act|leave)$/.exec(pathname);
    if (!apiMatch) {
      sendError(res, { type: "error", code: "NOT_FOUND", message: `Unknown route '${pathname}'.` });
      return;
    }

    const school = decodeURIComponent(apiMatch[1]!);
    const roomName = decodeURIComponent(apiMatch[2]!);
    const action = apiMatch[3]!;
    const room = getRoom(school, roomName);

    if (action === "join") {
      if (req.method !== "POST") {
        sendError(res, { type: "error", code: "INVALID_MESSAGE", message: "Use POST for /join." });
        return;
      }
      const body = await readJsonBody(req, room.maxMessageBytes);
      if (!body.ok) {
        sendJson(res, body.status, { type: "error", code: "INVALID_MESSAGE", message: body.message });
        return;
      }
      const data = (body.data && typeof body.data === "object" ? body.data : {}) as Record<string, unknown>;
      if (data.protocol !== undefined && !isSupportedProtocol(data.protocol)) {
        sendError(res, {
          type: "error",
          code: "INVALID_MESSAGE",
          message: `Unsupported protocol '${String(data.protocol)}'; expected '${VENUE_PROTOCOL}'.`,
        });
        return;
      }
      const joined = room.join({
        name: data.name,
        kind: data.kind,
        near: data.near,
        at: data.at,
        heading: data.heading,
        appearance: data.appearance,
        ip: getClientIp(req),
      });
      if (!joined.ok) {
        sendError(res, joined.error);
        return;
      }
      const response: JoinResponse = {
        sessionId: joined.value.sessionId,
        token: joined.value.token,
        self: joined.value.self,
        snapshot: joined.value.snapshot,
        welcome: joined.value.welcome,
      };
      sendJson(res, 200, response);
      return;
    }

    // Authenticated room endpoints
    const token = extractBearerToken(req);
    const participantId = room.resolveToken(token);
    if (!participantId) {
      sendError(res, {
        type: "error",
        code: "UNAUTHORIZED",
        message: "Missing or invalid Authorization: Bearer <token>.",
      });
      return;
    }

    if (action === "observe") {
      if (req.method !== "GET") {
        sendError(res, { type: "error", code: "INVALID_MESSAGE", message: "Use GET for /observe." });
        return;
      }
      const result = room.observe(participantId);
      if (!result.ok) {
        sendError(res, result.error);
        return;
      }
      sendJson(res, 200, result.value);
      return;
    }

    if (action === "listen") {
      if (req.method !== "GET") {
        sendError(res, { type: "error", code: "INVALID_MESSAGE", message: "Use GET for /listen." });
        return;
      }
      const sinceRaw = Number(url.searchParams.get("since") ?? "0");
      const sinceSeq = Number.isFinite(sinceRaw) && sinceRaw >= 0 ? Math.floor(sinceRaw) : 0;
      const waitRaw = Number(url.searchParams.get("wait") ?? "25");
      const waitSec = Number.isFinite(waitRaw) ? Math.max(0, Math.min(MAX_LISTEN_WAIT_S, waitRaw)) : 25;

      let settled = false;
      let timer: ReturnType<typeof setTimeout> | undefined;
      let cancelListen: () => void = () => {};

      const finish = (payload: ListenResponse) => {
        if (settled) return;
        settled = true;
        if (timer) clearTimeout(timer);
        cancelListen();
        sendJson(res, 200, payload);
      };

      cancelListen = room.listen(participantId, sinceSeq, (payload) => {
        finish(payload);
      });

      if (!settled) {
        timer = setTimeout(() => {
          room.touch(participantId);
          finish({ events: [], nextSeq: room.currentSeq, quiet: true });
        }, Math.round(waitSec * 1000));
        timer.unref();

        req.on("close", () => {
          if (!settled) {
            settled = true;
            if (timer) clearTimeout(timer);
            cancelListen();
          }
        });
      }
      return;
    }

    if (action === "act") {
      if (req.method !== "POST") {
        sendError(res, { type: "error", code: "INVALID_MESSAGE", message: "Use POST for /act." });
        return;
      }
      const body = await readJsonBody(req, room.maxMessageBytes);
      if (!body.ok) {
        sendJson(res, body.status, { type: "error", code: "INVALID_MESSAGE", message: body.message });
        return;
      }
      const parsed = parseClientMessage(body.data);
      if (!parsed.ok) {
        sendError(res, { type: "error", code: parsed.code, message: parsed.message });
        return;
      }
      const msg = parsed.msg;
      switch (msg.type) {
        case "say": {
          const r = room.say(participantId, msg.text, msg.to);
          if (!r.ok) sendError(res, r.error);
          else sendJson(res, 200, { ok: true, event: r.value });
          return;
        }
        case "emote": {
          const r = room.emote(participantId, msg.kind);
          if (!r.ok) sendError(res, r.error);
          else sendJson(res, 200, { ok: true, event: r.value });
          return;
        }
        case "turn_to": {
          const r = room.turnTo(participantId, msg.face);
          if (!r.ok) sendError(res, r.error);
          else sendJson(res, 200, { ok: true, event: r.value });
          return;
        }
        case "pose": {
          const r = room.pose(participantId, msg.at, msg.heading);
          if (!r.ok) sendError(res, r.error);
          else sendJson(res, 200, { ok: true, event: r.value });
          return;
        }
        case "walk_to": {
          const r = room.walkTo(participantId, msg.to, msg.speed);
          if (!r.ok) sendError(res, r.error);
          else sendJson(res, 200, { ok: true, walk: r.value });
          return;
        }
        case "stop": {
          const r = room.stop(participantId);
          if (!r.ok) sendError(res, r.error);
          else sendJson(res, 200, { ok: true, ...r.value });
          return;
        }
        case "ping": {
          room.touch(participantId);
          sendJson(res, 200, { ok: true, ts: Date.now() });
          return;
        }
        default: {
          sendError(res, {
            type: "error",
            code: "INVALID_MESSAGE",
            message: `Action '${msg.type}' is not valid for /act.`,
          });
          return;
        }
      }
    }

    if (action === "leave") {
      if (req.method !== "POST") {
        sendError(res, { type: "error", code: "INVALID_MESSAGE", message: "Use POST for /leave." });
        return;
      }
      room.leave(participantId);
      sendJson(res, 200, { ok: true });
      return;
    }
  });

  server.on("connection", (sock) => {
    sockets.add(sock);
    sock.on("close", () => sockets.delete(sock));
  });

  // RFC 6455 WebSocket upgrade handler on /ws?school=&room=
  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", `http://${req.headers.host ?? "localhost"}`);
    if (url.pathname !== "/ws") {
      socket.write("HTTP/1.1 404 Not Found\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const upgrade = (req.headers.upgrade ?? "").toLowerCase();
    const key = req.headers["sec-websocket-key"];
    if (upgrade !== "websocket" || typeof key !== "string" || !key.trim()) {
      socket.write("HTTP/1.1 400 Bad Request\r\nConnection: close\r\n\r\n");
      socket.destroy();
      return;
    }

    const accept = createHash("sha1").update(key.trim() + WS_MAGIC).digest("base64");
    socket.write(
      "HTTP/1.1 101 Switching Protocols\r\n" +
        "Upgrade: websocket\r\n" +
        "Connection: Upgrade\r\n" +
        `Sec-WebSocket-Accept: ${accept}\r\n\r\n`,
    );

    sockets.add(socket);
    const world = queryWorld(url);
    const roomName = url.searchParams.get("room") ?? "main";
    const room = getRoom(world, roomName);

    let participantId: string | null = null;
    let unsubscribe: (() => void) | null = null;
    let closed = false;
    let fragmentedChunks: Buffer[] = [];
    let fragmentedOpcode: number | null = null;
    const decoder = new WsFrameDecoder();

    const sendWsJson = (msg: ServerMessage) => {
      if (closed || socket.destroyed) return;
      const payload = Buffer.from(JSON.stringify(msg), "utf8");
      socket.write(encodeWsFrame(0x1, payload));
    };

    const closeWs = (code = 1000) => {
      if (closed) return;
      closed = true;
      const buf = Buffer.alloc(2);
      buf.writeUInt16BE(code, 0);
      if (!socket.destroyed) {
        socket.write(encodeWsFrame(0x8, buf));
        socket.end();
      }
    };

    const cleanup = () => {
      closed = true;
      if (unsubscribe) {
        unsubscribe();
        unsubscribe = null;
      }
      if (participantId) {
        const pid = participantId;
        participantId = null;
        room.leave(pid);
      }
    };

    const handleText = (raw: string) => {
      let json: unknown;
      try {
        json = JSON.parse(raw);
      } catch {
        sendWsJson({ type: "error", code: "INVALID_MESSAGE", message: "Invalid JSON." });
        return;
      }

      const parsed = parseClientMessage(json);
      if (!parsed.ok) {
        sendWsJson({ type: "error", code: parsed.code, message: parsed.message });
        return;
      }

      const msg = parsed.msg;
      if (msg.type === "ping") {
        if (participantId) room.touch(participantId);
        sendWsJson({ type: "pong", ts: Date.now() });
        return;
      }

      if (msg.type === "join") {
        if (participantId) {
          sendWsJson({ type: "error", code: "INVALID_MESSAGE", message: "Already joined." });
          return;
        }
        const joined = room.join({ ...msg, ip: getClientIp(req) });
        if (!joined.ok) {
          sendWsJson(joined.error);
          return;
        }
        participantId = joined.value.sessionId;
        unsubscribe = room.subscribe(participantId, (ev) => sendWsJson(ev));
        sendWsJson(joined.value.welcome);
        return;
      }

      if (!participantId) {
        sendWsJson({ type: "error", code: "INVALID_MESSAGE", message: "Must send 'join' first." });
        return;
      }

      switch (msg.type) {
        case "say": {
          const r = room.say(participantId, msg.text, msg.to);
          if (!r.ok) sendWsJson(r.error);
          return;
        }
        case "emote": {
          const r = room.emote(participantId, msg.kind);
          if (!r.ok) sendWsJson(r.error);
          return;
        }
        case "turn_to": {
          const r = room.turnTo(participantId, msg.face);
          if (!r.ok) sendWsJson(r.error);
          return;
        }
        case "pose": {
          const r = room.pose(participantId, msg.at, msg.heading);
          if (!r.ok) sendWsJson(r.error);
          return;
        }
        case "walk_to": {
          const r = room.walkTo(participantId, msg.to, msg.speed);
          if (!r.ok) sendWsJson(r.error);
          return;
        }
        case "stop": {
          const r = room.stop(participantId);
          if (!r.ok) sendWsJson(r.error);
          return;
        }
        case "leave": {
          closeWs(1000);
          cleanup();
          return;
        }
      }
    };

    const onChunk = (chunk: Buffer) => {
      const { frames, error } = decoder.push(chunk);
      if (error) {
        closeWs(1009);
        cleanup();
        return;
      }
      for (const frame of frames) {
        if (frame.opcode === 0x8) {
          closeWs(1000);
          cleanup();
          return;
        }
        if (frame.opcode === 0x9) {
          if (participantId) room.touch(participantId);
          if (!socket.destroyed) socket.write(encodeWsFrame(0xA, frame.payload));
          continue;
        }
        if (frame.opcode === 0xA) {
          if (participantId) room.touch(participantId);
          continue;
        }
        if (frame.opcode === 0x1 || frame.opcode === 0x0) {
          if (frame.opcode === 0x1) {
            fragmentedOpcode = 0x1;
            fragmentedChunks = [frame.payload];
          } else if (fragmentedOpcode === 0x1) {
            fragmentedChunks.push(frame.payload);
          } else {
            continue;
          }
          if (frame.fin) {
            const text = Buffer.concat(fragmentedChunks).toString("utf8");
            fragmentedChunks = [];
            fragmentedOpcode = null;
            handleText(text);
          }
        }
      }
    };

    socket.on("data", onChunk);
    socket.on("close", cleanup);
    socket.on("error", cleanup);
    if (head.length > 0) onChunk(head);
  });

  return {
    server,
    rooms,
    getRoom,
    listen() {
      return new Promise((resolve, reject) => {
        server.once("error", reject);
        server.listen(port, host, () => {
          server.off("error", reject);
          const addr = server.address();
          const actualPort = typeof addr === "object" && addr ? addr.port : port;
          const displayHost = host === "0.0.0.0" ? "127.0.0.1" : host;
          resolve({ host, port: actualPort, url: `http://${displayHost}:${actualPort}` });
        });
      });
    },
    close() {
      clearInterval(pruneTimer);
      clearInterval(walkTimer);
      for (const socket of sockets) {
        socket.destroy();
      }
      sockets.clear();
      return new Promise((resolve) => {
        server.close(() => resolve());
        if (typeof server.closeAllConnections === "function") {
          server.closeAllConnections();
        }
      });
    },
  };
}

function parseCliArgs(argv: string[]): { host: string; port: number } {
  let host = "0.0.0.0";
  let port = 8787;
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i]!;
    if (arg === "--host" && argv[i + 1]) {
      host = argv[++i]!;
    } else if (arg.startsWith("--host=")) {
      host = arg.slice("--host=".length);
    } else if (arg === "--port" && argv[i + 1]) {
      const p = Number(argv[++i]!);
      if (Number.isInteger(p) && p >= 0 && p <= 65535) port = p;
    } else if (arg.startsWith("--port=")) {
      const p = Number(arg.slice("--port=".length));
      if (Number.isInteger(p) && p >= 0 && p <= 65535) port = p;
    }
  }
  return { host, port };
}

const isMain =
  Boolean(process.argv[1]) &&
  resolvePath(process.argv[1]!).toLowerCase() === resolvePath(fileURLToPath(import.meta.url)).toLowerCase();
if (isMain) {
  const { host, port } = parseCliArgs(process.argv.slice(2));
  const handle = createVenueServer({ host, port });
  handle
    .listen()
    .then(({ port: boundPort }) => {
      console.error(`[venue] ${VENUE_PROTOCOL} listening on http://${host}:${boundPort}`);
      console.error(`[venue] WebSocket: ws://${host === "0.0.0.0" ? "localhost" : host}:${boundPort}/ws?world=uoa&room=main`);
    })
    .catch((err) => {
      console.error("[venue] failed to start:", err);
      process.exitCode = 1;
    });

  const shutdown = () => {
    void handle.close().then(() => process.exit(0));
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}
