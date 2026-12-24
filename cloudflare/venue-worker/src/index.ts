// The Venue (world-venue/2) as a Cloudflare Worker. Each <world>:<room> is one Durable Object with a VenueRoom in memory,
// and one more object has the accounts (accounts.ts). The rules are in src/shared, which the local server runs too.
import { RoomConnection, answerInRoom, answerVenue, roomNameOf } from "../../../src/shared/venueHost.ts";
import { VenueRoom } from "../../../src/shared/venueRoom.ts";
import { accountsHere } from "./accounts.ts";
import type { CFResponseInit, CFWebSocket, DurableObjectState, ExecutionContext, VenueWorkerEnv } from "./cf-types.d.ts";

export { VenueAccountsDO } from "./accounts.ts";

function clientIp(request: Request): string | undefined {
  return request.headers.get("CF-Connecting-IP") ?? request.headers.get("X-Forwarded-For")?.split(",")[0]?.trim() ?? undefined;
}

export class VenueRoomDO {
  private readonly env: VenueWorkerEnv;
  private room: VenueRoom | null = null;
  private walkTimer: ReturnType<typeof setInterval> | null = null;

  constructor(_state: DurableObjectState, env: VenueWorkerEnv) {
    this.env = env;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    const { world, room: name } = roomNameOf(url);
    const room = (this.room ??= new VenueRoom({ school: world, room: name }));
    if (url.pathname === "/ws" && (request.headers.get("Upgrade") ?? "").toLowerCase() === "websocket") {
      const pair = new WebSocketPair();
      this.connect(room, pair[1], url.host + url.pathname + url.search, clientIp(request));
      const init: CFResponseInit = { status: 101, webSocket: pair[0] };
      return new Response(null, init);
    }
    const answer = await answerInRoom(room, request, clientIp(request));
    this.keepWalking(room);
    return answer;
  }

  private connect(room: VenueRoom, ws: CFWebSocket, address: string, ip?: string): void {
    ws.accept();
    const visitor = new RoomConnection({
      room,
      ip,
      address,
      send(text) {
        try {
          ws.send(text);
        } catch {
          // It is closing. Its close event follows.
        }
      },
      close: (code, reason) => ws.close(code, reason),
      ownsCard: accountsHere(this.env)?.ownsCard,
    });
    ws.addEventListener("message", (event) => {
      const text = typeof event.data === "string" ? event.data : new TextDecoder().decode(event.data);
      void visitor.receive(text).then(() => this.keepWalking(room));
    });
    ws.addEventListener("close", () => visitor.ended());
    ws.addEventListener("error", () => visitor.ended());
  }

  /** Moves those who walk to a place five times a second, while there are any. */
  private keepWalking(room: VenueRoom): void {
    if (!room.hasActiveWalks || this.walkTimer !== null) return;
    this.walkTimer = setInterval(() => {
      room.tickWalks();
      if (room.hasActiveWalks) return;
      clearInterval(this.walkTimer!);
      this.walkTimer = null;
    }, 200);
  }
}

export default {
  fetch(request: Request, env: VenueWorkerEnv, _ctx: ExecutionContext): Promise<Response> {
    const accounts = accountsHere(env);
    return answerVenue(request, {
      health: { runtime: "cloudflare-workers", accounts: accounts?.providers ?? [] },
      room: ({ world, room }) => env.VENUE_ROOM.get(env.VENUE_ROOM.idFromName(`${world}:${room}`)).fetch(request),
      accounts: accounts?.answer,
    });
  },
};
