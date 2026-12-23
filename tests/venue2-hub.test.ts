import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { VenueAccountsDO } from "../cloudflare/venue-worker/src/accounts.ts";
import { utf8 } from "../src/shared/venue2/bytes.ts";
import { authorization, connectText, signText } from "../src/shared/venue2/device.ts";
import { sql, type Statement } from "../src/shared/venue2/server/db.ts";
import { Person, World } from "./venue2-client.ts";

// The Worker's Durable Object with stand-ins for Cloudflare's runtime: a socket keeps its attachment while the object
// sleeps, and `getWebSockets` still gives one whose other end has not answered the close.

class Socket {
  readonly sent: { type: string; [key: string]: unknown }[] = [];
  state: "open" | "closing" | "closed" = "open";
  code: number | undefined;
  private attachment: unknown = null;
  /** False: a browser that is gone without a word. */
  readonly answers: boolean;
  constructor(answers = true) {
    this.answers = answers;
  }
  send(text: string): void {
    if (this.state !== "open") throw new TypeError("the socket is closed");
    this.sent.push(JSON.parse(text));
  }
  close(code?: number): void {
    if (this.state !== "open") return;
    this.code = code;
    this.state = this.answers ? "closed" : "closing";
  }
  serializeAttachment(value: unknown): void {
    this.attachment = structuredClone(value);
  }
  deserializeAttachment(): unknown {
    return structuredClone(this.attachment);
  }
  news() {
    return this.sent.splice(0).filter((e) => e.type !== "nonce");
  }
}

let waiting: Socket | null = null;
const real = globalThis.Response;

beforeAll(() => {
  vi.stubGlobal("WebSocketRequestResponsePair", class {});
  vi.stubGlobal("WebSocketPair", class {
    0 = {};
    1 = waiting;
  });
  // Node's own Response knows no 101.
  vi.stubGlobal(
    "Response",
    class extends real {
      constructor(body?: BodyInit | null, init: ResponseInit = {}) {
        super(body, init.status === 101 ? { status: 200 } : init);
      }
    },
  );
});
afterAll(() => vi.unstubAllGlobals());

const ADDRESS = "venue.example/api/v2/live";

class Host {
  private readonly all: Socket[] = [];
  private hub!: VenueAccountsDO;
  readonly world: World;
  /** Something that happens before the next time the database is asked for a device. */
  meanwhile: (() => Promise<unknown>) | null = null;
  /** The same, between the database's answer and what the object does with it. */
  afterwards: (() => Promise<unknown>) | null = null;

  constructor(world: World) {
    this.world = world;
    this.wake();
  }

  /** The object starts again, as after a sleep: only the sockets and what is written on them are left. */
  wake(): void {
    const state = {
      storage: { getAlarm: async () => 1, setAlarm: async () => {} },
      acceptWebSocket: (s: Socket) => this.all.push(s),
      getWebSockets: () => this.all.filter((s) => s.state !== "closed"),
      setWebSocketAutoResponse() {},
    };
    const DB = {
      prepare: (sql: string) => ({ bind: (...params: Statement["params"]) => ({ sql, params }) }),
      batch: async (statements: Statement[]) => {
        const asks = statements[0]!.sql.includes("FROM devices d JOIN accounts");
        const [before, after] = asks ? [this.meanwhile, this.afterwards] : [null, null];
        if (asks) this.meanwhile = this.afterwards = null;
        await before?.();
        const found = (await this.world.db.batch(statements)).map((results) => ({ results }));
        await after?.();
        return found;
      },
    };
    const env = { DB, VENUE_SECRET: "a secret for the tests, 32 characters or more", GITHUB_CLIENT_ID: "a", GITHUB_CLIENT_SECRET: "b" };
    this.hub = new VenueAccountsDO(state as never, env as never);
  }

  async open(socket = new Socket()): Promise<Socket> {
    waiting = socket;
    await this.hub.fetch(new Request(`https://${ADDRESS}`, { headers: { Upgrade: "websocket" } }));
    return socket;
  }

  async answer(p: Person, s: Socket): Promise<void> {
    const { nonce } = s.deserializeAttachment() as { nonce: string };
    const said = JSON.stringify({ type: "connect", key: p.device.id, sig: await signText(p.device, connectText(ADDRESS, "", nonce)) });
    await this.hub.webSocketMessage(s as never, said);
  }

  async connect(p: Person, s = new Socket()): Promise<Socket> {
    await this.answer(p, await this.open(s));
    return s;
  }

  /** The other end closes. */
  async leave(s: Socket): Promise<void> {
    s.state = "closed";
    await this.hub.webSocketClose(s as never, 1001, "");
  }

  async ask(p: Person, method: string, path: string, body?: unknown) {
    const raw = body === undefined ? "" : JSON.stringify(body);
    const url = new URL(`https://venue.example/api/v2${path}`);
    const headers = { Authorization: await authorization(p.device, method, url.host + url.pathname, utf8(raw), Date.now()) };
    return (await this.hub.fetch(new Request(url, { method, headers, ...(raw ? { body: raw } : {}) }))).json();
  }

  async sees(viewer: Person): Promise<string> {
    return (await this.ask(viewer, "GET", "/friends")).friends[0].state;
  }
}

async function setup() {
  const world = new World();
  world.now = Date.now();
  const [alice, bob] = [await world.person("Alice"), await world.person("Bob")];
  await world.friends(alice, bob);
  const host = new Host(world);
  const b = await host.connect(bob);
  expect(b.news()).toEqual([{ type: "ready" }]);
  /** Alice really comes and goes, and Bob hears both. */
  const visit = async () => {
    const s = await host.connect(alice);
    await host.leave(s);
    expect(b.news().map((n) => n.state)).toEqual(["here", "offline"]);
  };
  return { world, alice, bob, host, b, visit };
}

describe("the object that holds the live connections", () => {
  it("forgets a socket that closed while its answer was checked", async () => {
    const { alice, bob, host, b, visit } = await setup();
    const s = await host.open();
    host.meanwhile = () => host.leave(s);
    await host.answer(alice, s);
    expect(["", "offline"]).toContain(b.news().at(-1)?.state ?? "");
    expect(await host.sees(bob)).toBe("offline");
    await visit();
  });

  it("lets a device in no more that was removed while its answer was checked", async () => {
    const { world, alice, bob, host, b, visit } = await setup();
    const phone = await world.person("Alice", alice.subject);
    const s = await host.open();
    // After the answer was found right: the device is gone from the database before the question that follows it.
    let removal: Promise<unknown> | null = null;
    host.meanwhile = async () => {
      host.meanwhile = async () => {
        removal = host.ask(alice, "DELETE", `/devices/${phone.device.id}`);
        await vi.waitFor(async () => expect((await world.db.batch([sql("SELECT ended_at FROM devices WHERE key = ?1", phone.device.id)]))[0]![0]!.ended_at).not.toBeNull());
      };
    };
    await host.answer(phone, s);
    await removal;
    expect([s.state, s.news()]).toEqual(["closed", []]);
    expect(await host.sees(bob)).toBe("offline");
    b.news();
    await visit();
  });

  it("lets a device in no more that was removed right after its answer was found right", async () => {
    const { world, alice, bob, host, b, visit } = await setup();
    const phone = await world.person("Alice", alice.subject);
    const s = await host.open();
    host.afterwards = () => host.ask(alice, "DELETE", `/devices/${phone.device.id}`);
    await host.answer(phone, s);
    expect([s.state, s.news()]).toEqual(["closed", []]);
    expect(await host.sees(bob)).toBe("offline");
    b.news();
    await visit();
  });

  it("does not bring a removed device back when it wakes", async () => {
    const { world, alice, bob, host, b, visit } = await setup();
    const phone = await world.person("Alice", alice.subject);
    const lost = await host.connect(phone, new Socket(false));
    await host.ask(alice, "DELETE", `/devices/${phone.device.id}`);
    expect(b.news().map((n) => n.state ?? n.type)).toEqual(["here", "offline", "devices"]);
    host.wake();
    expect([lost.state, await host.sees(bob)]).toEqual(["closing", "offline"]);
    await visit();
  });

  it("knows after a sleep who is there", async () => {
    const { alice, bob, host, b } = await setup();
    const s = await host.connect(alice);
    b.news();
    host.wake();
    expect(await host.sees(bob)).toBe("here");
    await host.leave(s);
    expect(b.news().map((n) => n.state)).toEqual(["offline"]);
  });

  it("closes the connection when the database fails, so that the client tries again", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { alice, host, visit } = await setup();
    const s = await host.open();
    host.meanwhile = () => Promise.reject(new Error("D1_ERROR: network connection lost"));
    await host.answer(alice, s);
    expect([s.state, s.code]).toEqual(["closed", 4503]);
    await visit();
  });

  it("takes no answer after 30 seconds", async () => {
    const { alice, host, b } = await setup();
    const s = await host.open();
    vi.useFakeTimers({ toFake: ["Date"], now: Date.now() + 31_000 });
    await host.answer(alice, s);
    vi.useRealTimers();
    expect([s.state, s.code, s.news(), b.news()]).toEqual(["closed", 4401, [], []]);
  });
});
