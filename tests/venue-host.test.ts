// The local server as a client meets it: version 1 is told to go, rooms and accounts share /api/v2, a contact card is
// shown with a signature, and /api/v2/live says what arrived. The Worker answers with the same code (venue2-worker).
import { connect } from "node:net";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createVenueServer, type VenueServerHandle, type VenueServerOptions } from "../scripts/venue/server.ts";
import { openLocalDb, type LocalDb } from "../scripts/venue/db.ts";
import { newId, utf8 } from "../src/shared/venue2/bytes.ts";
import { newCard } from "../src/shared/venue2/card.ts";
import { authorization, connectText, newDevice, signText, type OwnDevice } from "../src/shared/venue2/device.ts";
import { sql } from "../src/shared/venue2/server/db.ts";
import { loginConfigOf, providersOf } from "../src/shared/venue2/server/login.ts";
import { VENUE_PROTOCOL, VENUE_PROTOCOL_DOC } from "../src/shared/venue.ts";
import { RoomConnection, SIGN_CARD_MS } from "../src/shared/venueHost.ts";
import { VenueRoom } from "../src/shared/venueRoom.ts";
import { APPS, PAGE, Providers, type Answer } from "./venue2-client.ts";

type Said = { type: string; [key: string]: unknown };

/** A WebSocket client that keeps what it is told. */
class Client {
  readonly ws: WebSocket;
  readonly address: string;
  readonly inbox: Said[] = [];
  readonly closed: Promise<number>;

  constructor(url: string) {
    this.address = url.replace(/^ws:\/\//, "");
    this.ws = new WebSocket(url);
    this.ws.addEventListener("message", (e) => this.inbox.push(e.data === "pong" ? { type: "pong" } : JSON.parse(String(e.data))));
    this.closed = new Promise((resolve) => this.ws.addEventListener("close", (e) => resolve(e.code)));
  }

  say(message: unknown): void {
    this.ws.send(JSON.stringify(message));
  }

  /** Takes the next message of one of these types. */
  async next(...types: string[]): Promise<Said> {
    for (let i = 0; i < 300; i++) {
      const at = this.inbox.findIndex((m) => types.includes(m.type));
      if (at >= 0) return this.inbox.splice(at, 1)[0]!;
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    throw new Error(`no ${types.join(" or ")}`);
  }
}

let handle: VenueServerHandle | null = null;
let db: LocalDb | null = null;
const clients: Client[] = [];

afterEach(async () => {
  for (const c of clients.splice(0)) c.ws.close();
  await handle?.close();
  db?.close();
  handle = db = null;
});

async function start(options: VenueServerOptions = {}): Promise<{ url: string; open: (path: string) => Client }> {
  handle = createVenueServer({ host: "127.0.0.1", port: 0, ...options });
  const { url } = await handle.listen();
  return {
    url,
    open: (path) => {
      const client = new Client(url.replace("http", "ws") + path);
      clients.push(client);
      return client;
    },
  };
}

/** A server with accounts, and people who sign in to it over the network. */
async function startWithAccounts() {
  const providers = new Providers();
  providers.now = Date.now;
  db = openLocalDb();
  const server = await start({
    roomOptions: { ipJoinMax: 1000 },
    accounts: { db, login: { secret: "a secret for the tests, 32 characters or more", apps: APPS, sites: ["https://campusworldmodel.com"] }, fetch: providers.fetch },
  });
  const ask = async (method: string, path: string, body?: unknown, device?: OwnDevice): Promise<Answer> => {
    const raw = body === undefined ? "" : JSON.stringify(body);
    const url = new URL(`${server.url}/api/v2${path}`);
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (device) headers.Authorization = await authorization(device, method, url.host + url.pathname + url.search, utf8(raw), Date.now());
    const response = await fetch(url, { method, headers, redirect: "manual", ...(raw ? { body: raw } : {}) });
    const text = await response.text();
    return { status: response.status, body: text.startsWith("{") ? JSON.parse(text) : { text, location: response.headers.get("Location") } };
  };
  const signIn = async (name: string, subject: string) => {
    const device = await newDevice();
    const started = await ask("POST", "/login/start", { provider: "github", sign: device.sign, box: device.box, returnTo: PAGE });
    const back = new URL(providers.approve(started.body.url, subject));
    const answer = await ask("GET", back.pathname.replace("/api/v2", "") + back.search);
    const code = /#login=([\w-]+)$/.exec(answer.body.location)![1];
    const done = await ask("POST", "/login/finish", { code, name, label: "Test" }, device);
    if (done.status !== 200) throw new Error(JSON.stringify(done));
    const card = await newCard([device]);
    await ask("POST", "/contacts", { ...card, kind: "walk" }, device);
    return { device, party: done.body.party as string, card: card.id };
  };
  return { ...server, ask, signIn };
}

const JOIN = { type: "join", protocol: VENUE_PROTOCOL, name: "Mia", at: [0, 0] };
const ROOM = "/ws?world=uoa&room=main";

describe("addresses", () => {
  it("tells a client of version 1 that it has ended, on every address it had", async () => {
    const { url, open } = await start();
    for (const [method, path] of [["POST", "/api/v1/worlds/uoa/main/join"], ["GET", "/api/v1/rooms/uoa/main/observe"], ["GET", "/api/v1"]] as const) {
      const answer = await fetch(url + path, { method });
      expect([path, answer.status]).toEqual([path, 410]);
      const said = (await answer.json()) as Said;
      expect(said).toMatchObject({ code: "UPGRADE_REQUIRED", message: expect.stringContaining(VENUE_PROTOCOL_DOC) });
    }
    const http = await fetch(`${url}/api/v2/worlds/uoa/main/join`, { method: "POST", body: JSON.stringify({ name: "Old" }) });
    expect(await http.json()).toMatchObject({ code: "UPGRADE_REQUIRED" });
    const old = open(ROOM);
    await new Promise((resolve) => old.ws.addEventListener("open", resolve));
    old.say({ type: "join", protocol: "world-venue/1", name: "Old" });
    expect(await old.next("error")).toMatchObject({ code: "UPGRADE_REQUIRED" });
    expect(handle!.getRoom("uoa", "main").size).toBe(0);
  });

  it("gives /api/v2/worlds to the rooms and the rest of /api/v2 to the accounts, or says that there are none", async () => {
    const { url } = await start();
    const code = async (path: string, method = "GET") => {
      const answer = await fetch(url + path, { method });
      return [answer.status, answer.status === 204 ? null : ((await answer.json()) as Said).code];
    };
    expect(await code("/api/v2/worlds/uoa/main/observe")).toEqual([401, "UNAUTHORIZED"]);
    for (const path of ["/api/v2/me", "/api/v2/live", "/api/v2/worlds/uoa"]) expect(await code(path)).toEqual([501, "UNSUPPORTED_CAPABILITY"]);
    expect(await code("/api/v2/me", "OPTIONS")).toEqual([204, null]);
    expect(await code("/api/v3/me")).toEqual([404, "NOT_FOUND"]);
    expect(await code(ROOM)).toEqual([426, "INVALID_MESSAGE"]);
    await handle!.close();

    const { url: other, ask } = await startWithAccounts();
    expect(await (await fetch(`${other}/health`)).json()).toMatchObject({ protocol: VENUE_PROTOCOL, accounts: ["google", "github"] });
    expect(await ask("GET", "/worlds/uoa/main/observe")).toMatchObject({ status: 401, body: { type: "error", message: expect.stringContaining("Bearer") } });
    expect(await ask("GET", "/me")).toMatchObject({ status: 401, body: { message: "Sign in first." } });
    const allowed = (await fetch(`${other}/api/v2/me`, { method: "OPTIONS" })).headers.get("Access-Control-Allow-Methods");
    expect(allowed).toContain("PATCH");
  });

  it("reads the login settings by the same names everywhere", () => {
    const all = { VENUE_SECRET: "s".repeat(32), GITHUB_CLIENT_ID: "app", GITHUB_CLIENT_SECRET: "secret" };
    expect(loginConfigOf(all, [PAGE])).toEqual({ secret: all.VENUE_SECRET, apps: { github: { clientId: "app", clientSecret: "secret" } }, sites: [PAGE] });
    expect(providersOf(loginConfigOf({ ...all, GOOGLE_CLIENT_ID: "half" }, []))).toEqual(["github"]);
    for (const missing of [{ ...all, VENUE_SECRET: "s".repeat(31) }, { ...all, GITHUB_CLIENT_SECRET: "" }, {}]) expect(loginConfigOf(missing, [PAGE])).toBeNull();
  });
});

describe("a WebSocket to a room", () => {
  it("lets the visitor go when the other side ends without a word", async () => {
    const { url } = await start();
    const { host, hostname, port } = new URL(url);
    const socket = connect(Number(port), hostname);
    socket.write(`GET ${ROOM} HTTP/1.1\r\nHost: ${host}\r\nConnection: Upgrade\r\nUpgrade: websocket\r\nSec-WebSocket-Version: 13\r\nSec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==\r\n\r\n`);
    // A frame of up to 125 bytes, with a mask of zeros.
    const text = Buffer.from(JSON.stringify(JOIN));
    socket.write(Buffer.concat([Buffer.from([0x81, 0x80 | text.length, 0, 0, 0, 0]), text]));
    const room = handle!.getRoom("uoa", "main");
    await vi.waitFor(() => expect(room.size).toBe(1));
    socket.end();
    await vi.waitFor(() => expect(room.size).toBe(0));
  });
});

describe("a join with a contact card", () => {
  /** Joins with a card, signs with this device, and gives the server's answer. */
  async function show(client: Client, card: string, device: OwnDevice, over: { address?: string; nonce?: string } = {}): Promise<Said> {
    client.say({ ...JOIN, contact: card });
    const asked = await client.next("nonce", "error");
    if (asked.type === "error") return asked;
    const text = connectText(over.address ?? client.address, "", over.nonce ?? (asked.nonce as string));
    client.say({ type: "connect", key: device.id, sig: await signText(device, text) });
    return client.next("welcome", "error");
  }

  it("lets in only the one whose card it is, and others see the card", async () => {
    const { open, signIn, ask, url } = await startWithAccounts();
    const mia = await signIn("Mia", "1001");
    const kai = await signIn("Kai", "1002");
    const room = handle!.getRoom("uoa", "main");
    const client = open(ROOM);
    await new Promise((resolve) => client.ws.addEventListener("open", resolve));

    const refused = async (what: string, answer: Promise<Said>) => {
      expect([what, await answer]).toEqual([what, expect.objectContaining({ type: "error", code: "NOT_ALLOWED" })]);
      expect([what, room.size]).toEqual([what, 0]);
    };
    await refused("another's card", show(client, mia.card, kai.device));
    await refused("a card that is not there", show(client, newId("a"), mia.device));
    await refused("a device that is not signed in", show(client, mia.card, await newDevice()));
    await refused("another connection's nonce", show(client, mia.card, mia.device, { nonce: "bm90IHRoaXMgbm9uY2Uh" }));
    await refused("a signature for another server", show(client, mia.card, mia.device, { address: `venue.example${ROOM}` }));
    await refused("a signature for /live", show(client, mia.card, mia.device, { address: client.address.replace(ROOM, "/api/v2/live") }));

    const here = open(ROOM);
    await new Promise((resolve) => here.ws.addEventListener("open", resolve));
    here.say({ ...JOIN, name: "Here" });
    await here.next("welcome");
    const welcome = await show(client, mia.card, mia.device);
    expect(await here.next("event")).toMatchObject({ kind: "join", participant: { name: "Mia", contact: mia.card } });
    expect(welcome).toMatchObject({ type: "welcome", self: { name: "Mia", contact: mia.card } });
    expect(JSON.stringify(welcome)).not.toContain(mia.party);
    // A nonce is for one answer.
    client.say({ type: "connect", key: mia.device.id, sig: await signText(mia.device, "again") });
    expect(await client.next("error")).toMatchObject({ code: "INVALID_MESSAGE" });

    const http = await fetch(`${url}/api/v2/worlds/uoa/main/join`, { method: "POST", body: JSON.stringify({ ...JOIN, name: "Bot" }) });
    const bot = (await http.json()) as { snapshot: { nearby: Said[] } };
    expect(bot.snapshot.nearby.map((p) => [p.name, p.contact]).sort()).toEqual([["Here", undefined], ["Mia", mia.card]]);

    // A cancelled card, a suspended account.
    client.say({ type: "leave" });
    await client.closed;
    await ask("DELETE", `/contacts/${mia.card}`, undefined, mia.device);
    const second = open(ROOM);
    await new Promise((resolve) => second.ws.addEventListener("open", resolve));
    const only = (answer: Promise<Said>) => answer.then((a) => [a.type, a.code]);
    expect(await only(show(second, mia.card, mia.device))).toEqual(["error", "NOT_ALLOWED"]);
    expect(await only(show(second, kai.card, kai.device))).toEqual(["welcome", undefined]);
    await db!.batch([sql("INSERT INTO suspended (provider, sub_hash, at) SELECT provider, sub_hash, 0 FROM accounts WHERE id = ?1", kai.party)]);
    expect(await only(show(second, kai.card, kai.device))).toEqual(["error", "NOT_ALLOWED"]);
  });

  it("is refused over HTTP, and on a server without accounts", async () => {
    const { url, open } = await start();
    const card = newId("a");
    const http = await fetch(`${url}/api/v2/worlds/uoa/main/join`, { method: "POST", body: JSON.stringify({ ...JOIN, contact: card }) });
    expect([http.status, ((await http.json()) as Said).code]).toEqual([403, "NOT_ALLOWED"]);
    const client = open(ROOM);
    await new Promise((resolve) => client.ws.addEventListener("open", resolve));
    expect(await show(client, card, await newDevice())).toMatchObject({ code: "NOT_ALLOWED", message: expect.stringContaining("no accounts") });
    client.say({ ...JOIN, contact: "not a card" });
    expect(await client.next("error")).toMatchObject({ code: "INVALID_MESSAGE" });
    expect(handle!.getRoom("uoa", "main").size).toBe(0);
    client.say(JOIN);
    expect((await client.next("welcome")).self).not.toHaveProperty("contact");
  });

  it("waits 30 seconds, for the last join only, and for nobody who has gone", async () => {
    let now = 1_000_000;
    const room = new VenueRoom({ now: () => now, ipJoinMax: 4 });
    const sent: Said[] = [];
    const answers: ((yes: boolean) => void)[] = [];
    const visitor = new RoomConnection({
      room,
      ip: "10.0.0.1",
      address: "venue.test/ws",
      send: (text) => sent.push(JSON.parse(text)),
      close: () => {},
      ownsCard: (proof) => new Promise((resolve, reject) => answers.push((yes) => (proof.sig === "broken" ? reject(new Error("no database")) : resolve(yes)))),
      now: () => now,
    });
    const { id: key } = await newDevice();
    const tell = (message: unknown) => visitor.receive(JSON.stringify(message));
    const connect = (sig = "x") => tell({ type: "connect", key, sig });
    const last = () => [sent.at(-1)!.type, sent.at(-1)!.code];
    const contact = newId("a");

    await tell({ ...JOIN, contact });
    now += SIGN_CARD_MS;
    await connect();
    expect([last(), answers.length]).toEqual([["error", "NOT_ALLOWED"], 0]);

    // The server cannot look: nobody joins, and the visitor is told that it may try again.
    await tell({ ...JOIN, contact });
    const failing = connect("broken");
    answers.pop()!(true);
    await failing;
    expect(last()).toEqual(["error", "NOT_ALLOWED"]);
    expect(sent.at(-1)!.message).toContain("try again");

    // A plain join while the first one is being checked: the answer to the first changes nothing any more.
    await tell({ ...JOIN, contact });
    const slow = connect();
    await tell({ ...JOIN, name: "Second" });
    answers.pop()!(true);
    await slow;
    expect(room.listParticipants().map((p) => [p.name, p.contact])).toEqual([["Second", undefined]]);

    // The fifth join of this address within a minute is one too many, asked with a card or not.
    await tell({ ...JOIN, contact });
    expect(last()).toEqual(["error", "RATE_LIMITED"]);

    now += 60_000;
    await tell({ ...JOIN, contact });
    const late = connect();
    visitor.ended();
    answers.pop()!(true);
    await late;
    await tell(JOIN);
    expect(room.size).toBe(0);
  });
});

describe("/api/v2/live on the local server", () => {
  it("lets a signed-in device in, tells it what arrives, and closes others with 4401", async () => {
    const { open, signIn, ask } = await startWithAccounts();
    const mia = await signIn("Mia", "1001");
    const live = async (device: OwnDevice) => {
      const client = open("/api/v2/live");
      const { nonce } = await client.next("nonce");
      client.say({ type: "connect", key: device.id, sig: await signText(device, connectText(client.address, "", nonce as string)) });
      return client;
    };
    const page = await live(mia.device);
    await page.next("ready");
    page.ws.send("ping");
    await page.next("pong");

    const stranger = await live(await newDevice());
    expect(await stranger.closed).toBe(4401);

    // The owner's other device hears that something of the account changed, and signing out ends its connection.
    const other = await signIn("Mia", "1001");
    const phone = await live(other.device);
    await phone.next("ready");
    expect((await ask("PATCH", "/me", { name: "Mia B" }, other.device)).status).toBe(200);
    expect((await ask("DELETE", `/devices/${mia.device.id}`, undefined, other.device)).status).toBe(200);
    expect(await page.closed).toBe(4401);
    expect((await ask("GET", "/me", undefined, mia.device)).status).toBe(401);
  });
});
