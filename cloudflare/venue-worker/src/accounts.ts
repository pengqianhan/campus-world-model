// Accounts and private messages of world-venue/2 on Cloudflare: one Durable Object holds the live connections and
// answers /api/v2, and D1 keeps the data. All the rules are in src/shared/venue2/server/, which the tests run on
// node:sqlite; what is here only connects it.
import { VenueAccounts } from "../../../src/shared/venue2/server/accounts.ts";
import type { Db } from "../../../src/shared/venue2/server/db.ts";
import { API_HEADERS, Refusal, refusal } from "../../../src/shared/venue2/server/http.ts";
import { LiveHub, type LiveSocket } from "../../../src/shared/venue2/server/live.ts";
import type { LoginConfig, ProviderId } from "../../../src/shared/venue2/server/login.ts";
import type { CFResponseInit, D1Database, DurableObjectState, HibernatingWebSocket, VenueWorkerEnv } from "./cf-types.d.ts";

/** The pages a login may return to. */
const SITES = ["https://campusworldmodel.com", "https://pengqianhan.github.io/campus-world-model"];

const HOUR = 60 * 60_000;
/** How long a connection may stay without signing in. */
const SIGN_IN_MS = 30_000;
/** A WebSocket close code of our own: the client was not let in. */
const NOT_SIGNED_IN = 4401;
/** Another: the server could not look. The client tries again. */
const TRY_AGAIN = 4503;

/** What a socket remembers while the object sleeps: first the question it was asked, then who it is. */
type Seat = { nonce: string; address: string; at: number } | { account: string; key: string };

/** The login settings, or null while the maintainer has not set them all: then this server offers no accounts. */
function loginConfig(env: VenueWorkerEnv): LoginConfig | null {
  if (!env.DB || !env.VENUE_SECRET || env.VENUE_SECRET.length < 32) return null;
  const apps: LoginConfig["apps"] = {};
  if (env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET) apps.google = { clientId: env.GOOGLE_CLIENT_ID, clientSecret: env.GOOGLE_CLIENT_SECRET };
  if (env.GITHUB_CLIENT_ID && env.GITHUB_CLIENT_SECRET) apps.github = { clientId: env.GITHUB_CLIENT_ID, clientSecret: env.GITHUB_CLIENT_SECRET };
  return Object.keys(apps).length > 0 ? { secret: env.VENUE_SECRET, apps, sites: SITES } : null;
}

/** The providers a visitor can sign in with here. None means that there are no accounts. */
export function loginProviders(env: VenueWorkerEnv): ProviderId[] {
  return Object.keys(loginConfig(env)?.apps ?? {}) as ProviderId[];
}

/** Sends a request to /api/v2 to the one object that answers them all. */
export async function handleAccounts(request: Request, env: VenueWorkerEnv): Promise<Response> {
  if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: API_HEADERS });
  if (!env.VENUE_ACCOUNTS || !loginConfig(env)) return refusal(new Refusal("UNSUPPORTED_CAPABILITY", "This server has no accounts."));
  return env.VENUE_ACCOUNTS.get(env.VENUE_ACCOUNTS.idFromName("accounts")).fetch(request);
}

function d1(database: D1Database): Db {
  return {
    async batch(statements) {
      const results = await database.batch(statements.map((s) => database.prepare(s.sql).bind(...s.params)));
      return results.map((r) => r.results ?? []);
    },
  };
}

export class VenueAccountsDO {
  private readonly state: DurableObjectState;
  private readonly live = new LiveHub();
  private readonly accounts: VenueAccounts;
  private readonly sockets = new WeakMap<HibernatingWebSocket, LiveSocket>();
  private readonly answering = new WeakSet<HibernatingWebSocket>();
  /** Closed. A socket can close while its answer is being checked. */
  private readonly over = new WeakSet<HibernatingWebSocket>();
  private cleaning = false;

  constructor(state: DurableObjectState, env: VenueWorkerEnv) {
    this.state = state;
    const login = loginConfig(env);
    if (!login) throw new Error("no accounts on this server");
    this.accounts = new VenueAccounts({ db: d1(env.DB!), login, live: this.live });
    // Answered without waking the object.
    state.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
    // The object may have slept: the connections are still there, and who they are is written on each.
    for (const ws of state.getWebSockets()) {
      const seat = ws.deserializeAttachment() as Seat | null;
      if (seat && "account" in seat) this.live.add(this.socketOf(ws, seat));
    }
  }

  async fetch(request: Request): Promise<Response> {
    await this.scheduleCleaning();
    const url = new URL(request.url);
    if (url.pathname !== "/api/v2/live") return this.accounts.handle(request, request.headers.get("CF-Connecting-IP") ?? "");
    if ((request.headers.get("Upgrade") ?? "").toLowerCase() !== "websocket") {
      return refusal(new Refusal("INVALID_MESSAGE", "This address is a WebSocket."));
    }
    this.endStrangers();
    const pair = new WebSocketPair();
    const ws = pair[1] as unknown as HibernatingWebSocket;
    const { nonce, text } = this.accounts.greeting();
    this.state.acceptWebSocket(ws);
    ws.serializeAttachment({ nonce, address: url.host + url.pathname + url.search, at: Date.now() } satisfies Seat);
    ws.send(text);
    const init: CFResponseInit = { status: 101, webSocket: pair[0] };
    return new Response(null, init);
  }

  async webSocketMessage(ws: HibernatingWebSocket, data: string | ArrayBuffer): Promise<void> {
    const seat = ws.deserializeAttachment() as Seat | null;
    // A client has one thing to say here, once: who it is.
    if (!seat || "account" in seat || this.answering.has(ws)) return;
    this.answering.add(ws);
    try {
      const inTime = Date.now() - seat.at < SIGN_IN_MS;
      const who = inTime && typeof data === "string" && data.length < 1024 ? await this.accounts.connect(data, seat.nonce, seat.address) : null;
      if (this.over.has(ws)) return;
      if (!who) {
        ws.close(NOT_SIGNED_IN, "not signed in");
        return;
      }
      ws.serializeAttachment(who satisfies Seat);
      await this.accounts.arrived(this.socketOf(ws, who));
    } catch (error) {
      console.error(`[accounts] a connection failed: ${error instanceof Error ? error.message : String(error)}`);
      ws.serializeAttachment(null);
      ws.close(TRY_AGAIN, "try again");
    }
  }

  async webSocketClose(ws: HibernatingWebSocket, code: number, reason: string): Promise<void> {
    // The other side waits for this answer. 1005 and 1006 stand for "no code" and cannot be sent.
    if (code >= 1000 && code < 5000 && ![1004, 1005, 1006, 1015].includes(code)) ws.close(code, reason);
    else ws.close();
    await this.gone(ws);
  }

  async webSocketError(ws: HibernatingWebSocket): Promise<void> {
    await this.gone(ws);
  }

  async alarm(): Promise<void> {
    try {
      this.endStrangers();
      await this.accounts.clean();
    } catch (error) {
      console.error(`[accounts] cleaning failed: ${error instanceof Error ? error.message : String(error)}`);
    }
    await this.state.storage.setAlarm(Date.now() + HOUR);
  }

  private async scheduleCleaning(): Promise<void> {
    if (this.cleaning) return;
    this.cleaning = true;
    if ((await this.state.storage.getAlarm()) === null) await this.state.storage.setAlarm(Date.now() + HOUR);
  }

  /** Closes the connections that never said who they are. */
  private endStrangers(): void {
    for (const ws of this.state.getWebSockets()) {
      const seat = ws.deserializeAttachment() as Seat | null;
      if (seat && "at" in seat && seat.at < Date.now() - SIGN_IN_MS) ws.close(NOT_SIGNED_IN, "not signed in");
    }
  }

  private async gone(ws: HibernatingWebSocket): Promise<void> {
    this.over.add(ws);
    const socket = this.sockets.get(ws);
    if (socket) await this.accounts.departed(socket);
  }

  private socketOf(ws: HibernatingWebSocket, who: { account: string; key: string }): LiveSocket {
    const socket: LiveSocket = {
      ...who,
      send(text) {
        try {
          ws.send(text);
        } catch {
          // It is closing. Its close event follows.
        }
      },
      close() {
        // The runtime may still give this socket after a sleep, when its other end never answered.
        ws.serializeAttachment(null);
        ws.close(NOT_SIGNED_IN, "signed out");
      },
    };
    this.sockets.set(ws, socket);
    return socket;
  }
}
