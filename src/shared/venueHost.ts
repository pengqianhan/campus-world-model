// What every host of the Venue does with a room (docs/venue-protocol-v2.md, 2 and 3): its HTTP addresses, its WebSocket
// connections, and the pages that say what is here. The Worker and the local server only bring the requests here.
import { fromUtf8, randomBytes, toBase64Url } from "./venue2/bytes.ts";
import type { CardProof } from "./venue2/server/accounts.ts";
import { API_HEADERS, Refusal, readBody, refusal } from "./venue2/server/http.ts";
import {
  MAX_LISTEN_WAIT_S,
  VENUE_PROTOCOL,
  VENUE_PROTOCOL_DOC,
  normalizeVenueId,
  parseClientMessage,
  utf8ByteLength,
  type JoinMessage,
  type JoinResponse,
  type ServerMessage,
  type VenueErrorCode,
  type VenueErrorMessage,
} from "./venue.ts";
import { VENUE_CORS_HEADERS, buildNandaAgentFacts, buildVenueSkillMarkdown, handleMcpRequest } from "./venueMcp.ts";
import type { RoomResult, VenueRoom } from "./venueRoom.ts";

const STATUS: Partial<Record<VenueErrorCode, number>> = {
  UNAUTHORIZED: 401,
  NOT_ALLOWED: 403,
  NOT_FOUND: 404,
  RATE_LIMITED: 429,
  AGENT_LOOP_GUARD: 429,
  UNSUPPORTED_CAPABILITY: 501,
  ROOM_FULL: 503,
};

function roomJson(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...VENUE_CORS_HEADERS, "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" },
  });
}

function roomError(code: VenueErrorCode, message: string, status = STATUS[code] ?? 400): Response {
  return roomJson({ type: "error", code, message } satisfies VenueErrorMessage, status);
}

function refused(error: VenueErrorMessage): Response {
  return roomJson(error, STATUS[error.code] ?? 400);
}

// ---- Addresses -----------------------------------------------------------------------------------------------------

export interface RoomName {
  world: string;
  room: string;
}

/** The room and the action of `/api/v2/worlds/<world>/<room>/<action>`, or null for any other path. */
function roomRoute(pathname: string): (RoomName & { action: string }) | null {
  const m = /^\/api\/v2\/worlds\/([^/]+)\/([^/]+)\/([a-z_]+)$/.exec(pathname);
  if (!m) return null;
  try {
    return { world: normalizeVenueId(decodeURIComponent(m[1]!), "uoa"), room: normalizeVenueId(decodeURIComponent(m[2]!), "main"), action: m[3]! };
  } catch {
    return null;
  }
}

/** The room that an address is about: by its path, or by its query as in `/ws?world=uoa&room=main`. */
export function roomNameOf(url: URL): RoomName {
  return (
    roomRoute(url.pathname) ?? {
      world: normalizeVenueId(url.searchParams.get("world") ?? url.searchParams.get("school"), "uoa"),
      room: normalizeVenueId(url.searchParams.get("room"), "main"),
    }
  );
}

/** What a host brings to `answerVenue`. */
export interface VenueHost {
  /** What `/health` adds to the protocol, such as the providers that a visitor can sign in with. */
  health: Record<string, unknown>;
  /** Gives the request to its room, which answers it with `answerInRoom`. */
  room(name: RoomName): Promise<Response>;
  /** Gives a request to the accounts. Left out on a server without accounts. */
  accounts?: (request: Request) => Promise<Response>;
}

/** Answers any request to the server: finds who it is for. */
export async function answerVenue(request: Request, host: VenueHost): Promise<Response> {
  const url = new URL(request.url);
  const { pathname } = url;
  if (/^\/api\/v1(\/|$)/.test(pathname)) {
    return roomError("UPGRADE_REQUIRED", `Version 1 has ended. This Venue speaks ${VENUE_PROTOCOL}. See ${VENUE_PROTOCOL_DOC}`, 410);
  }
  // Before the accounts, which have the rest of /api/v2.
  const route = roomRoute(pathname);
  if (!route && pathname.startsWith("/api/v2/")) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: API_HEADERS });
    if (host.accounts) return host.accounts(request);
    return refusal(new Refusal("UNSUPPORTED_CAPABILITY", "This server has no accounts."));
  }
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: VENUE_CORS_HEADERS });
  const name = roomNameOf(url);
  if (route || pathname === "/ws" || pathname === "/mcp") return host.room(name);

  if (request.method === "GET") {
    switch (pathname) {
      case "/health":
        return roomJson({ ok: true, protocol: VENUE_PROTOCOL, ...host.health });
      case "/.well-known/agent-facts.json":
        return roomJson(buildNandaAgentFacts(url.origin, name.world, name.room));
      case "/skill.md":
      case "/.well-known/skill.md":
        return new Response(buildVenueSkillMarkdown(url.origin, name.world, name.room), {
          headers: { ...VENUE_CORS_HEADERS, "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" },
        });
    }
  }
  return roomError("NOT_FOUND", `There is no ${request.method} ${pathname}.`);
}

/** Answers a request that `answerVenue` gave to this room. The host has taken the WebSocket upgrades out before. */
export async function answerInRoom(room: VenueRoom, request: Request, ip?: string): Promise<Response> {
  const { pathname } = new URL(request.url);
  if (pathname === "/mcp") return handleMcpRequest(room, request, { ip });
  const route = roomRoute(pathname);
  if (route) return answerAction(room, route.action, request, ip);
  return roomError("INVALID_MESSAGE", "This address is a WebSocket.", 426);
}

// ---- HTTP ----------------------------------------------------------------------------------------------------------

/** The message that each address stands for. */
const ACTIONS: Record<string, string> = { say: "say", emote: "emote", turn: "turn_to", walk_to: "walk_to", stop: "stop" };

async function answerAction(room: VenueRoom, action: string, request: Request, ip?: string): Promise<Response> {
  const method = action === "observe" || action === "listen" ? "GET" : "POST";
  if (method === "POST" && action !== "join" && action !== "leave" && !Object.hasOwn(ACTIONS, action)) {
    return roomError("NOT_FOUND", `There is no '${action}' in a room.`);
  }
  if (request.method !== method) return roomError("INVALID_MESSAGE", `Use ${method} for /${action}.`, 405);

  let body: Record<string, unknown> = {};
  if (method === "POST") {
    try {
      const raw = fromUtf8(await readBody(request, room.maxMessageBytes)).trim();
      const parsed: unknown = raw ? JSON.parse(raw) : {};
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) throw new SyntaxError();
      body = parsed as Record<string, unknown>;
    } catch (error) {
      if (error instanceof Refusal) return roomError("INVALID_MESSAGE", error.message, 413);
      return roomError("INVALID_MESSAGE", "The body is not a JSON object.");
    }
  }

  if (action === "join") {
    const parsed = parseClientMessage({ kind: "agent", ...body, type: "join" });
    if (!parsed.ok) return roomError(parsed.code, parsed.message);
    const msg = parsed.msg as JoinMessage;
    if (msg.contact !== undefined) return roomError("NOT_ALLOWED", "Only a WebSocket join can show a contact card: it has to be signed.");
    const joined = room.join({ ...msg, ip });
    return joined.ok ? roomJson(joined.value satisfies JoinResponse) : refused(joined.error);
  }

  const id = room.resolveToken(/^Bearer\s+(\S+)$/i.exec(request.headers.get("Authorization")?.trim() ?? "")?.[1]);
  if (!id) return roomError("UNAUTHORIZED", "Missing or invalid Authorization: Bearer <token>.");

  if (action === "observe") {
    const seen = room.observe(id);
    return seen.ok ? roomJson(seen.value) : refused(seen.error);
  }
  if (action === "listen") {
    const { searchParams } = new URL(request.url);
    const since = Math.max(0, Math.floor(Number(searchParams.get("since") ?? "0") || 0));
    const wait = Number(searchParams.get("wait") ?? "25");
    const waitS = Number.isFinite(wait) ? Math.max(0, Math.min(MAX_LISTEN_WAIT_S, wait)) : 25;
    return roomJson(await room.listenFor(id, since, waitS * 1000, request.signal));
  }
  if (action === "leave") {
    room.leave(id);
    return roomJson({ ok: true });
  }

  const parsed = parseClientMessage({ ...body, type: ACTIONS[action] });
  if (!parsed.ok) return roomError(parsed.code, parsed.message);
  const msg = parsed.msg;
  const answer = <T>(result: RoomResult<T>, shape: (value: T) => object) => (result.ok ? roomJson({ ok: true, ...shape(result.value) }) : refused(result.error));
  switch (msg.type) {
    case "say":
      return answer(room.say(id, msg.text), (event) => ({ event }));
    case "emote":
      return answer(room.emote(id, msg.kind), (event) => ({ event }));
    case "turn_to":
      return answer(room.turnTo(id, msg.face), (event) => ({ event }));
    case "walk_to":
      return answer(room.walkTo(id, msg.to, msg.speed), (walk) => ({ walk }));
    default:
      return answer(room.stop(id), (stopped) => stopped);
  }
}

// ---- WebSocket -----------------------------------------------------------------------------------------------------

/** How long a visitor has to sign for a contact card. */
export const SIGN_CARD_MS = 30_000;

export interface RoomConnectionOptions {
  room: VenueRoom;
  ip?: string;
  /** The host with the path and the query, as the client asked for them. */
  address: string;
  send(text: string): void;
  close(code: number, reason: string): void;
  /** Asks the accounts whether a card is this visitor's. Left out on a server without accounts. */
  ownsCard?: (proof: CardProof) => Promise<boolean>;
  now?: () => number;
}

/** One visitor's WebSocket to a room. The host gives it each text that comes, and tells it when the socket is gone. */
export class RoomConnection {
  private readonly o: RoomConnectionOptions;
  private readonly now: () => number;
  private id: string | null = null;
  private unsubscribe: (() => void) | null = null;
  /** The join that waits for a signature. */
  private waiting: { join: JoinMessage & { contact: string }; nonce: string; until: number } | null = null;
  /** Counts the joins, so that a slow check does not undo a later one. */
  private joins = 0;
  private over = false;

  constructor(options: RoomConnectionOptions) {
    this.o = options;
    this.now = options.now ?? Date.now;
  }

  async receive(raw: string): Promise<void> {
    // What a client sent behind its "leave" must not let it in again: nobody would take it out.
    if (this.over) return;
    const { room } = this.o;
    const size = room.checkPayloadSize(utf8ByteLength(raw));
    if (!size.ok) return this.send(size.error);
    let decoded: unknown;
    try {
      decoded = JSON.parse(raw);
    } catch {
      return this.refuse("INVALID_MESSAGE", "Invalid JSON.");
    }
    const parsed = parseClientMessage(decoded);
    if (!parsed.ok) return this.refuse(parsed.code, parsed.message);
    const msg = parsed.msg;
    if (msg.type === "ping") {
      this.touch();
      return this.send({ type: "pong", ts: this.now() });
    }
    if (msg.type === "join") return this.askToJoin(msg);
    if (msg.type === "connect") return this.proveCard(msg.key, msg.sig);
    if (!this.id) return this.refuse("UNAUTHORIZED", "Send a 'join' message before sending room actions.");
    let result: RoomResult<unknown>;
    switch (msg.type) {
      case "say":
        result = room.say(this.id, msg.text);
        break;
      case "emote":
        result = room.emote(this.id, msg.kind);
        break;
      case "turn_to":
        result = room.turnTo(this.id, msg.face);
        break;
      case "pose":
        result = room.pose(this.id, msg.at, msg.heading);
        break;
      case "walk_to":
        result = room.walkTo(this.id, msg.to, msg.speed);
        break;
      case "stop":
        result = room.stop(this.id);
        break;
      default:
        this.ended();
        return this.o.close(1000, "left");
    }
    if (!result.ok) this.send(result.error);
  }

  /** A sign of life that is no message, such as a WebSocket ping. */
  touch(): void {
    if (this.id) this.o.room.touch(this.id);
  }

  /** The socket is gone: so is the visitor. */
  ended(): void {
    this.over = true;
    this.waiting = null;
    this.leave();
  }

  private askToJoin(msg: JoinMessage): void {
    this.joins++;
    this.waiting = null;
    const { contact } = msg;
    if (contact === undefined) return this.join(msg, this.o.ip);
    if (!this.o.ownsCard) return this.refuse("NOT_ALLOWED", "This server has no accounts, so it takes no contact card. Join without 'contact'.");
    // Counted here and not again at the join, so that asking the accounts is held to the same number.
    const counted = this.o.room.checkIpJoin(this.o.ip);
    if (!counted.ok) return this.send(counted.error);
    const nonce = toBase64Url(randomBytes(16));
    this.waiting = { join: { ...msg, contact }, nonce, until: this.now() + SIGN_CARD_MS };
    this.send({ type: "nonce", nonce });
  }

  private async proveCard(key: string, sig: string): Promise<void> {
    const w = this.waiting;
    if (!w) return this.refuse("INVALID_MESSAGE", "There is no join that waits for a signature.");
    this.waiting = null;
    if (w.until <= this.now()) return this.refuse("NOT_ALLOWED", "The signature came too late. Join again.");
    const asked = this.joins;
    let why = "This contact card is not this device's, or it no longer works. Join without 'contact', or with a new card.";
    const owns = await this.o.ownsCard!({ card: w.join.contact, key, sig, nonce: w.nonce, address: this.o.address }).catch((error: unknown) => {
      console.error(`[venue] a contact card was not checked: ${error instanceof Error ? error.message : String(error)}`);
      why = "The server could not check the contact card now. Join without 'contact', or try again.";
      return false;
    });
    if (this.over || asked !== this.joins) return;
    if (!owns) return this.refuse("NOT_ALLOWED", why);
    this.join(w.join);
  }

  private join(msg: JoinMessage, ip?: string): void {
    this.leave();
    const joined = this.o.room.join({ ...msg, ip });
    if (!joined.ok) return this.send(joined.error);
    this.id = joined.value.sessionId;
    this.unsubscribe = this.o.room.subscribe(this.id, (event) => this.send(event));
    this.send(joined.value.welcome);
  }

  private leave(): void {
    this.unsubscribe?.();
    this.unsubscribe = null;
    const id = this.id;
    this.id = null;
    if (id) this.o.room.leave(id);
  }

  private refuse(code: VenueErrorCode, message: string): void {
    this.send({ type: "error", code, message });
  }

  private send(msg: ServerMessage): void {
    this.o.send(JSON.stringify(msg));
  }
}
