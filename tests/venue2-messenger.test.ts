// The page's own side of accounts and private messages (src/shared/venue2/client/) against the real server code: two
// people with a browser each, and what each of them sees.
import { beforeEach, describe, expect, it } from "vitest";
import { fromBase64Url, toBase64Url, utf8 } from "../src/shared/venue2/bytes.ts";
import { inviteHash, openCard, parseInvite } from "../src/shared/venue2/card.ts";
import { Api, ApiError } from "../src/shared/venue2/client/api.ts";
import { serverInfo } from "../src/shared/venue2/client/info.ts";
import { finishLogin, loadSession, startLogin, startedLogin } from "../src/shared/venue2/client/login.ts";
import { Messenger, type LiveHandlers, type LiveLine } from "../src/shared/venue2/client/messenger.ts";
import { MemoryStore } from "../src/shared/venue2/client/store.ts";
import { proposalState, type MessageItem } from "../src/shared/venue2/client/thread.ts";
import { signStatement, signText, type OwnDevice } from "../src/shared/venue2/device.ts";
import { sealMessage, signedText } from "../src/shared/venue2/message.ts";
import { LIMITS } from "../src/shared/venue2/server/accounts.ts";
import type { LiveSocket } from "../src/shared/venue2/server/live.ts";
import { PAGE, World } from "./venue2-client.ts";

const SERVER = "https://venue.example";
const DAY = 24 * 60 * 60_000;

/** A browser: its storage, its clock and its connection. */
class Browser {
  readonly store = new MemoryStore();
  readonly api: Api;
  /** The answers that get lost on the way, by what the request's address has in it. */
  lose: string | null = null;
  offline = false;
  /** Lets the server lie: it gets each answer with the request's address, and gives what the browser gets instead. */
  bend: ((path: string, answer: any) => unknown) | null = null;
  /** How often the messenger said that a view has to be drawn again. */
  changes = 0;
  skew = 0;
  messenger!: Messenger;
  private sockets: { socket: LiveSocket | null; on: LiveHandlers }[] = [];
  private readonly timers = new Set<{ run: () => void; ms: number }>();
  private readonly world: World;
  private readonly ip: string;

  constructor(world: World, ip: string) {
    this.world = world;
    this.ip = ip;
    this.api = new Api(SERVER, { fetch: this.fetch, now: () => world.now + this.skew });
  }

  readonly fetch: typeof fetch = async (input, init) => {
    if (this.offline) throw new TypeError("Failed to fetch");
    const answer = await this.world.accounts.handle(new Request(input as string, init), this.ip);
    if (this.lose && String(input).includes(this.lose)) {
      this.lose = null;
      throw new TypeError("Failed to fetch");
    }
    if (this.bend && answer.ok) return Response.json(await this.bend(new URL(String(input)).pathname.replace("/api/v2", ""), await answer.json()));
    return answer;
  };

  readonly openLive = (url: string, on: LiveHandlers): LiveLine => {
    const { nonce, text } = this.world.accounts.greeting();
    const entry: { socket: LiveSocket | null; on: LiveHandlers } = { socket: null, on };
    this.sockets.push(entry);
    const address = new URL(url).host + new URL(url).pathname;
    queueMicrotask(() => on.message(text));
    return {
      send: (said) => {
        if (said === "ping") return on.message("pong");
        void this.world.accounts.connect(said, nonce, address).then(async (who) => {
          if (!who) return on.close(4401);
          entry.socket = { ...who, send: (t) => on.message(t), close: () => on.close(4401) };
          await this.world.accounts.arrived(entry.socket);
        });
      },
      close: () => {
        if (entry.socket) void this.world.accounts.departed(entry.socket);
      },
    };
  };

  /** Goes to the provider and back. */
  async code(subject: string, name: string): Promise<string> {
    const url = await startLogin(this.api, this.store, { provider: "github", name, label: "Test", returnTo: PAGE });
    const back = new URL(this.world.providers.approve(url, subject));
    const answer = await this.fetch(back.href);
    return /#login=([\w-]+)$/.exec(answer.headers.get("Location")!)![1]!;
  }

  async signIn(subject: string, name: string): Promise<Messenger> {
    this.world.now++;
    await finishLogin(this.api, this.store, await this.code(subject, name));
    return this.load();
  }

  /** The page opens again with what is stored. */
  async load(): Promise<Messenger> {
    const session = (await loadSession(this.store, SERVER))!;
    this.messenger = new Messenger({
      api: this.api,
      store: this.store,
      session,
      openLive: this.openLive,
      changed: () => void this.changes++,
      wait: (run, ms) => {
        const timer = { run, ms };
        this.timers.add(timer);
        return () => this.timers.delete(timer);
      },
    });
    await this.messenger.open();
    this.messenger.start();
    await until(() => this.messenger.loaded || this.messenger.ended);
    return this.messenger;
  }

  /** The connection drops without a word. */
  drop(): void {
    const last = this.sockets.at(-1)!;
    if (last.socket) void this.world.accounts.departed(last.socket);
    last.on.close(1006);
  }

  /** Lets the time for the next try come. */
  runTimers(): void {
    for (const t of [...this.timers]) {
      this.timers.delete(t);
      t.run();
    }
  }
}

async function until(check: () => boolean): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`it did not happen: ${check}`);
}

const refused = (code: string) => expect.objectContaining({ code });
const texts = (m: Messenger, party: string) =>
  m.conversation(party).map((i) => (i.kind === "devices" ? "[devices]" : i.content?.kind === "text" ? `${i.mine ? ">" : "<"} ${i.content.text}` : `${i.mine ? ">" : "<"} ${i.unread ?? i.content?.kind}`));
const messages = (m: Messenger, party: string) => m.conversation(party).filter((i): i is MessageItem => i.kind === "message");

let world: World;
let a: Browser;
let b: Browser;
let alice: Messenger;
let bob: Messenger;

beforeEach(async () => {
  world = new World();
  a = new Browser(world, "10.1.0.1");
  b = new Browser(world, "10.1.0.2");
  alice = await a.signIn("1", "Alice");
  bob = await b.signIn("2", "Bob");
});

async function befriend(): Promise<void> {
  const invite = parseInvite(inviteHash(await alice.makeCard("link")))!;
  await bob.requestFriend(invite, "Hi Alice, it is Bob from the library");
  await until(() => alice.requests.length === 1);
  await alice.accept(alice.requests[0]!.id);
  await until(() => bob.friends.length === 1);
}

describe("signing in", () => {
  it("keeps the keys while the visitor is away and signs in with them, also when the first answer is lost", async () => {
    const c = new Browser(world, "10.1.0.3");
    const code = await c.code("3", "Cleo");
    expect(await startedLogin(c.api, c.store)).toEqual({ intent: {}, name: "Cleo" });
    c.lose = "/login/finish";
    const done = await finishLogin(c.api, c.store, code);
    expect((await loadSession(c.store, SERVER))?.party).toBe(done.session.party);
    expect(await startedLogin(c.api, c.store)).toBeUndefined();
  });

  it("drops a code from a login that this browser did not start", async () => {
    const c = new Browser(world, "10.1.0.3");
    const d = new Browser(world, "10.1.0.4");
    await expect(finishLogin(d.api, d.store, await c.code("3", "Cleo"))).rejects.toEqual(refused("UNAUTHORIZED"));
    expect(await loadSession(d.store, SERVER)).toBeUndefined();
  });

  it("does not finish a login that was begun long ago", async () => {
    const c = new Browser(world, "10.1.0.3");
    const code = await c.code("3", "Cleo");
    world.now += 2 * 60 * 60_000;
    c.offline = true;
    expect(await startedLogin(c.api, c.store)).toBeUndefined();
    await expect(finishLogin(c.api, c.store, code)).rejects.toEqual(refused("UNAUTHORIZED"));
  });

  it("carries what the visitor was about to do across the login", async () => {
    const c = new Browser(world, "10.1.0.3");
    const card = await alice.makeCard("walk");
    const url = await startLogin(c.api, c.store, { provider: "github", name: "Cleo", label: "", returnTo: PAGE, intent: { card, name: "Alice" } });
    const back = await c.fetch(world.providers.approve(url, "3"));
    const { intent } = await finishLogin(c.api, c.store, back.headers.get("Location")!.split("#login=")[1]!);
    expect(intent).toEqual({ card, name: "Alice" });
  });

  it("goes nowhere but to the provider that the visitor chose", async () => {
    for (const url of ["javascript:alert(1)", "https://evil.example/login", "http://github.com/login", "https://accounts.google.com/x"]) {
      const api = new Api(SERVER, { fetch: async () => Response.json({ url }) });
      await expect(startLogin(api, new MemoryStore(), { provider: "github", name: "X", label: "", returnTo: PAGE })).rejects.toEqual(refused("INVALID_MESSAGE"));
    }
  });

  it("asks for another name, or for a device to replace, and goes on with the same code", async () => {
    const c = new Browser(world, "10.1.0.3");
    const code = await c.code("3", "UoA Official");
    await expect(finishLogin(c.api, c.store, code)).rejects.toEqual(refused("NAME_REFUSED"));
    await finishLogin(c.api, c.store, code, { name: "Cleo" });
    for (let i = 1; i < LIMITS.devices; i++) {
      const more = new Browser(world, `10.1.1.${i}`);
      await more.signIn("3", "Cleo");
    }
    const sixth = new Browser(world, "10.1.2.1");
    const again = await sixth.code("3", "Cleo");
    const full = await finishLogin(sixth.api, sixth.store, again).catch((e: ApiError) => e);
    const devices = (full as ApiError).extra.devices as { id: string }[];
    expect([(full as ApiError).code, devices.length]).toEqual(["QUOTA", LIMITS.devices]);
    const { session } = await finishLogin(sixth.api, sixth.store, again, { replace: devices[0]!.id });
    expect(session.party).toMatch(/^person_/);
  });

  it("follows the server's clock when this device's is wrong", async () => {
    a.skew = -3 * DAY;
    await alice.rename("Alice B");
    expect(alice.me?.name).toBe("Alice B");
  });

  it("says that a server is not one, and which logins it has", async () => {
    const answer = (body: unknown) => (async () => Response.json(body)) as unknown as typeof fetch;
    expect(await serverInfo(SERVER, answer({ protocol: "world-venue/2", accounts: ["github"] }))).toEqual({ protocol: "world-venue/2", accounts: ["github"] });
    expect(await serverInfo(SERVER, answer({ protocol: "world-venue/1" }))).toEqual({ protocol: "world-venue/1", accounts: [] });
    expect(await serverInfo(SERVER, answer({ hello: 1 }))).toBeNull();
    expect(await serverInfo(SERVER, async () => Promise.reject(new TypeError("no")))).toBeNull();
  });
});

describe("friends and messages", () => {
  it("brings a request, an answer and messages to both sides at once, and counts what is unread", async () => {
    const invite = await alice.makeCard("link");
    await bob.requestFriend(invite, "Hi Alice");
    await until(() => alice.requests.length === 1);
    expect(alice.requests[0]).toMatchObject({ name: "Bob", text: "Hi Alice" });
    await alice.accept(alice.requests[0]!.id);
    expect(alice.requests).toEqual([]);
    await until(() => bob.friends.length === 1);
    expect([alice.friends[0]!.state, bob.friends[0]!.state]).toEqual(["here", "here"]);

    await alice.send(bob.party, { kind: "text", text: "Library at three?" });
    await until(() => bob.unread(alice.party) === 1);
    expect(texts(bob, alice.party)).toEqual(["< Library at three?"]);
    await bob.send(alice.party, { kind: "text", text: "Yes" });
    await until(() => alice.conversation(bob.party).length === 2);
    expect(texts(alice, bob.party)).toEqual(["> Library at three?", "< Yes"]);
    await bob.markRead(alice.party);
    expect(bob.unread(alice.party)).toBe(0);
    // A view marks a conversation read each time it is drawn: the second time must not draw it again.
    const drawn = b.changes;
    await bob.markRead(alice.party);
    expect(b.changes).toBe(drawn);
    expect((await b.load()).unread(alice.party)).toBe(0);
  });

  it("gives what was sent while the other was away, once, and keeps it after the server has deleted it", async () => {
    await befriend();
    bob.stop();
    await until(() => alice.friends[0]!.state === "offline");
    for (const text of ["one", "two", "three"]) await alice.send(bob.party, { kind: "text", text });
    bob = await b.load();
    expect(texts(bob, alice.party)).toEqual(["< one", "< two", "< three"]);
    world.now += 8 * DAY;
    await world.accounts.clean();
    bob = await b.load();
    expect(texts(bob, alice.party)).toEqual(["< one", "< two", "< three"]);
  });

  it("comes back by itself when the connection drops", async () => {
    await befriend();
    b.drop();
    expect(bob.connection).toBe("connecting");
    await alice.send(bob.party, { kind: "text", text: "Still there?" });
    b.runTimers();
    await until(() => bob.unread(alice.party) === 1);
    expect(bob.connection).toBe("on");
    // Not after it was told to stop.
    b.drop();
    bob.stop();
    b.runTimers();
    expect(bob.connection).toBe("off");
  });

  it("stores a message once when the answer is lost, and says so when it was not sent", async () => {
    await befriend();
    a.lose = "/messages";
    await expect(alice.send(bob.party, { kind: "text", text: "Hello" })).rejects.toEqual(refused("OFFLINE"));
    const item = messages(alice, bob.party)[0]!;
    expect([item.state, item.why]).toEqual(["failed", "OFFLINE"]);
    await alice.sendAgain(bob.party, item.id);
    expect(messages(alice, bob.party)[0]!.state).toBeUndefined();
    // What was sent is not sent again.
    a.offline = true;
    await alice.sendAgain(bob.party, item.id);
    a.offline = false;
    await until(() => messages(bob, alice.party).length === 1);
    await bob.sync();
    expect(texts(bob, alice.party)).toEqual(["< Hello"]);

    a.offline = true;
    await expect(alice.send(bob.party, { kind: "text", text: "Lost" })).rejects.toEqual(refused("OFFLINE"));
    await alice.discard(bob.party, messages(alice, bob.party)[1]!.id);
    a.offline = false;
    expect(texts(await a.load(), bob.party)).toEqual(["> Hello"]);
  });

  it("learns from the server that a message did arrive, when the answer was lost", async () => {
    await befriend();
    a.lose = "/messages";
    await alice.send(bob.party, { kind: "text", text: "Hello" }).catch(() => {});
    await alice.sync();
    expect(messages(alice, bob.party).map((m) => [m.state, m.seq !== undefined])).toEqual([[undefined, true]]);
  });

  it("sends what was on its way when the page closed", async () => {
    await befriend();
    await bob.send(alice.party, { kind: "text", text: "Coming?" });
    await until(() => alice.unread(bob.party) === 1);
    // The page is gone before the answer: the stored message still says "sending".
    const put = a.store.put.bind(a.store);
    a.store.put = async (entries) => {
      if (Object.values(entries).some((v) => (v as { item?: MessageItem })?.item?.state === "failed")) return;
      await put(entries);
    };
    a.offline = true;
    await alice.send(bob.party, { kind: "text", text: "On my way" }).catch(() => {});
    a.store.put = put;
    a.offline = false;
    alice = await a.load();
    await until(() => bob.unread(alice.party) === 1);
    await until(() => messages(alice, bob.party)[1]!.state === undefined);
  });

  it("shows the person's own words on their other devices, and a stranger's words nowhere", async () => {
    await befriend();
    const a2 = new Browser(world, "10.1.0.9");
    const second = await a2.signIn("1", "Alice");
    await until(() => alice.newDevices().length === 1);
    await alice.confirmDevice(second.deviceId);
    await alice.send(bob.party, { kind: "text", text: "From the first" });
    await until(() => texts(second, bob.party).includes("> From the first"));
    await second.send(bob.party, { kind: "text", text: "From the second" });
    await until(() => texts(alice, bob.party).includes("> From the second"));
  });

  it("agrees on a time only when the other side says yes, and both see the same", async () => {
    await befriend();
    const start = world.now + DAY;
    const both = (hash: string) => [alice, bob].map((m) => proposalState(m.conversation(m === alice ? bob.party : alice.party), messages(m, m === alice ? bob.party : alice.party).find((i) => i.hash === hash)!));
    await alice.send(bob.party, { kind: "propose", what: "Study", start, place: { world: "uoa", label: "General Library" } });
    const first = messages(alice, bob.party)[0]!;
    await until(() => messages(bob, alice.party).length === 1);
    expect(both(first.hash)).toEqual(["waiting", "waiting"]);
    // A yes that did not reach the server is none.
    b.offline = true;
    await bob.send(alice.party, { kind: "accept", proposal: first.hash }).catch(() => {});
    b.offline = false;
    expect(both(first.hash)).toEqual(["waiting", "waiting"]);
    await bob.discard(alice.party, messages(bob, alice.party)[1]!.id);
    // The proposer's own yes adds nothing.
    await alice.send(bob.party, { kind: "accept", proposal: first.hash });
    await until(() => messages(bob, alice.party).length === 2);
    expect(both(first.hash)).toEqual(["waiting", "waiting"]);
    await bob.send(alice.party, { kind: "propose", what: "Study", start: start + DAY, replaces: first.hash });
    await until(() => messages(alice, bob.party).length === 3);
    expect(both(first.hash)).toEqual(["replaced", "replaced"]);
    const second = messages(bob, alice.party)[2]!;
    await alice.send(bob.party, { kind: "accept", proposal: second.hash });
    await until(() => messages(bob, alice.party).length === 4);
    expect(both(second.hash)).toEqual(["agreed", "agreed"]);
    await bob.send(alice.party, { kind: "decline", proposal: second.hash });
    await until(() => messages(alice, bob.party).length === 5);
    expect(both(second.hash)).toEqual(["declined", "declined"]);
  });
});

describe("devices", () => {
  it("tells friends of a new device, seals to it and goes on; it cannot read what was before", async () => {
    await befriend();
    await alice.send(bob.party, { kind: "text", text: "Before" });
    await until(() => bob.unread(alice.party) === 1);
    const b2 = new Browser(world, "10.1.0.9");
    const second = await b2.signIn("2", "Bob");
    await until(() => texts(alice, bob.party).includes("[devices]"));
    await alice.send(bob.party, { kind: "text", text: "After" });
    await until(() => texts(second, alice.party).length === 1);
    expect(texts(second, alice.party)).toEqual(["< After"]);
    expect(texts(alice, bob.party)).toEqual(["> Before", "[devices]", "> After"]);
  });

  it("seals again by itself when the devices changed and nobody told it", async () => {
    await befriend();
    await alice.send(bob.party, { kind: "text", text: "One" });
    alice.stop();
    const b2 = new Browser(world, "10.1.0.9");
    const second = await b2.signIn("2", "Bob");
    await alice.send(bob.party, { kind: "text", text: "Two" });
    expect(messages(alice, bob.party).map((m) => m.state)).toEqual([undefined, undefined]);
    expect(texts(alice, bob.party)).toContain("[devices]");
    await until(() => texts(second, alice.party).length === 1);
  });

  it("does not seal its copies to an unconfirmed device of its own, whatever the server says", async () => {
    await befriend();
    const thief = new Browser(world, "10.1.0.9");
    const other = await thief.signIn("1", "Alice");
    await until(() => alice.newDevices().length === 1);
    expect([alice.confirmed, other.confirmed]).toEqual([true, false]);
    await alice.send(bob.party, { kind: "text", text: "Not for the thief" });
    await other.sync();
    expect(texts(other, bob.party)).toEqual(["> not-for-this-device"]);
    // A server that lies about the confirmation does not get the copy: it only gets no message at all.
    await world.db.batch([{ sql: "UPDATE devices SET confirmed = 1 WHERE key = ?1", params: [other.deviceId] }]);
    await alice.refreshMe();
    expect(alice.newDevices()).toHaveLength(1);
    await expect(alice.send(bob.party, { kind: "text", text: "Still not" })).rejects.toEqual(refused("KEYS_CHANGED"));
    await expect(other.confirmDevice(alice.deviceId)).rejects.toBeInstanceOf(ApiError);
    await alice.removeDevice(other.deviceId);
    await until(() => other.ended);
    expect(await loadSession(thief.store, SERVER)).toBeUndefined();
  });

  it("gives both the same safety code, and stops sending when devices change after they compared it", async () => {
    await befriend();
    const code = await alice.safetyCode(bob.party);
    expect(code).toHaveLength(12);
    expect(await bob.safetyCode(alice.party)).toEqual(code);
    await alice.setCompared(bob.party, true);
    await new Browser(world, "10.1.0.9").signIn("2", "Bob");
    await until(() => alice.held(bob.party));
    await expect(alice.send(bob.party, { kind: "text", text: "Hello?" })).rejects.toEqual(refused("HELD"));
    expect(messages(alice, bob.party)).toEqual([]);
    expect((await a.load()).held(bob.party)).toBe(true);
    alice = a.messenger;
    // Also when they changed while this page was closed, and the first thing it does is to send.
    await alice.setCompared(bob.party, true);
    alice.stop();
    await new Browser(world, "10.1.0.8").signIn("2", "Bob");
    await expect(alice.send(bob.party, { kind: "text", text: "Hello?" })).rejects.toEqual(refused("HELD"));
    expect(messages(alice, bob.party)).toEqual([]);
    // And when this device learns of the change only from the answer to a message.
    await alice.setCompared(bob.party, true);
    await new Browser(world, "10.1.0.6").signIn("2", "Bob");
    await alice.send(bob.party, { kind: "text", text: "Hello?" }).catch(() => {});
    expect(messages(alice, bob.party).map((m) => [m.state, m.why])).toEqual([["failed", "HELD"]]);
    await alice.discard(bob.party, messages(alice, bob.party)[0]!.id);
    await alice.setCompared(bob.party, false);
    await alice.send(bob.party, { kind: "text", text: "Hello?" });
    expect(messages(alice, bob.party)[0]!.state).toBeUndefined();
  });

  it("drops a key that the server gives under another key's id", async () => {
    await befriend();
    await alice.send(bob.party, { kind: "text", text: "One" });
    const eve = await new Browser(world, "10.1.0.9").signIn("9", "Eve");
    const { box } = (await world.db.batch([{ sql: "SELECT box FROM devices WHERE key = ?1", params: [eve.deviceId] }]))[0]![0]!;
    await world.db.batch([{ sql: "UPDATE devices SET box = ?1 WHERE key = ?2", params: [box!, bob.deviceId] }]);
    alice = await a.load();
    await expect(alice.send(bob.party, { kind: "text", text: "Two" })).rejects.toEqual(refused("NO_DEVICE"));
  });
});

describe("a server that lies", () => {
  const deviceOf = async (browser: Browser): Promise<OwnDevice> => (await loadSession(browser.store, SERVER))!.device;
  let eve: Messenger;
  let e: Browser;
  beforeEach(async () => {
    await befriend();
    e = new Browser(world, "10.1.0.7");
    eve = await e.signIn("9", "Eve");
  });

  /** What Alice's browser shows of a message that the server puts into her next fetch. */
  async function shown(from: OwnDevice, more: { at?: number; from?: string; to?: string; toBoth?: true; parties?: (parties: any[]) => any[] } = {}): Promise<string[]> {
    await bob.look(alice.party);
    const conv = (await world.db.batch([{ sql: "SELECT id FROM conversations", params: [] }]))[0]![0]!.id as string;
    const { id: _, ...m } = await sealMessage({
      device: from,
      from: more.from ?? bob.party,
      conv,
      to: more.to ?? alice.party,
      readers: [await deviceOf(a)],
      content: { kind: "text", text: "Meet me outside" },
      now: world.now,
    });
    if (more.toBoth) {
      m.head = toBase64Url(utf8(JSON.stringify({ ...JSON.parse(new TextDecoder().decode(fromBase64Url(m.head)!)), to: [alice.party, eve.party] })));
      m.sig = await signText(from, signedText(m));
    }
    a.bend = (path, answer) => {
      if (path === "/messages") return { messages: [{ ...m, seq: 1000, at: more.at ?? world.now }], more: false };
      return path.endsWith("/keys") && more.parties ? { parties: more.parties(answer.parties) } : answer;
    };
    await alice.sync();
    a.bend = null;
    return [bob.party, eve.party, alice.party].flatMap((party) => texts(alice, party).filter((t) => t !== "[devices]"));
  }

  it("cannot show a message as a friend's that no device of theirs signed", async () => {
    const [bobs, eves] = [await deviceOf(b), await deviceOf(e)];
    expect(await shown(eves)).toEqual([]);
    expect(await shown({ ...eves, id: bobs.id })).toEqual([]);
    expect(await shown(bobs, { from: eve.party })).toEqual([]);
    expect(await shown(bobs)).toEqual(["< Meet me outside"]);
  });

  it("cannot show one that was written to somebody else, to two, or in a conversation of three", async () => {
    const bobs = await deviceOf(b);
    expect(await shown(bobs, { to: eve.party })).toEqual([]);
    expect(await shown(bobs, { toBoth: true })).toEqual([]);
    expect(await shown(bobs, { parties: (p) => [...p, { party: eve.party, name: "Eve", devices: [] }] })).toEqual([]);
  });

  it("cannot show one from a device that was not there yet, or no longer", async () => {
    const b2 = new Browser(world, "10.1.0.9");
    world.now += 60_000;
    const second = await b2.signIn("2", "Bob");
    const its = await deviceOf(b2);
    expect(await shown(its, { at: world.now - 30_000 })).toEqual([]);
    world.now += 60_000;
    await bob.removeDevice(second.deviceId);
    expect(await shown(its, { at: world.now + 30_000 })).toEqual([]);
    expect(await shown(its, { at: world.now - 30_000 })).toEqual(["< Meet me outside"]);
  });

  it("cannot put a stranger's request under another name", async () => {
    const card = await alice.makeCard("link");
    await eve.requestFriend(card, "Hi, it is me");
    await until(() => alice.requests.length === 1);
    expect(alice.requests[0]!.text).toBe("Hi, it is me");
    const bobs = { party: bob.party, name: "Bob" };
    // Eve's request with Bob's name on it, with her keys and with her key under his key's id.
    a.bend = (path, answer) => (path === "/requests" ? { requests: answer.requests.map((r: any) => ({ ...r, from: { ...r.from, ...bobs } })) } : answer);
    await alice.refreshRequests();
    expect(alice.requests.map((r) => [r.name, r.text])).toEqual([["Bob", null]]);
    const [eves, his] = [await deviceOf(e), await deviceOf(b)];
    const { id: _, ...forged } = await sealMessage({ device: { ...eves, id: his.id }, from: bob.party, conv: card.id, to: card.id, readers: [card], content: { kind: "request", text: "It is Bob" }, now: world.now });
    a.bend = (path, answer) =>
      path === "/requests" ? { requests: answer.requests.map((r: any) => ({ ...r, message: forged, from: { ...bobs, devices: [{ ...r.from.devices[0], id: his.id }] } })) } : answer;
    await alice.refreshRequests();
    expect(alice.requests.map((r) => r.text)).toEqual([null]);
  });

  it("cannot add a device of the person's own with a statement made for another, or by one that was removed", async () => {
    const [a2, a3] = [new Browser(world, "10.1.0.8"), new Browser(world, "10.1.0.9")];
    const second = await a2.signIn("1", "Alice");
    await alice.confirmDevice(second.deviceId);
    expect(alice.newDevices()).toEqual([]);
    const third = await a3.signIn("1", "Alice");
    const [first, seconds] = [await deviceOf(a), await deviceOf(a2)];
    const claim = (by: OwnDevice, fields: { owner: string; key: string }) => {
      a.bend = async (path, answer) => {
        if (path !== "/me") return answer;
        const confirmation = { ...(await signStatement(by, "device", { id: "d_1", at: world.now, ...fields })), by: by.id };
        return { ...answer, devices: answer.devices.map((d: any) => (d.id === third.deviceId ? { ...d, confirmed: true, confirmation } : d)) };
      };
      return alice.refreshMe().then(() => alice.newDevices().map((d) => d.id));
    };
    expect(await claim(first, { owner: alice.party, key: second.deviceId })).toEqual([third.deviceId]);
    expect(await claim(first, { owner: bob.party, key: third.deviceId })).toEqual([third.deviceId]);
    await alice.removeDevice(second.deviceId);
    expect(await claim(seconds, { owner: alice.party, key: third.deviceId })).toEqual([third.deviceId]);
    expect(await claim(first, { owner: alice.party, key: third.deviceId })).toEqual([]);
  });

  it("cannot read a friend request by giving a key of its own as one of the person's devices", async () => {
    const second = await new Browser(world, "10.1.0.8").signIn("1", "Alice");
    await alice.confirmDevice(second.deviceId);
    const servers = await deviceOf(e);
    a.bend = (path, answer) => (path === "/me" ? { ...answer, devices: answer.devices.map((d: any) => (d.id === second.deviceId ? { ...d, box: servers.box } : d)) } : answer);
    await alice.refreshMe();
    a.bend = null;
    let made: any;
    const send = a.api.call.bind(a.api);
    a.api.call = ((method: string, path: string, body: unknown, device?: OwnDevice) => {
      if (path === "/contacts") made = body;
      return send(method, path, body, device);
    }) as typeof a.api.call;
    await alice.makeCard("link");
    expect(await openCard(made, { ...servers, id: second.deviceId })).toBeNull();
    expect(await openCard(made, await deviceOf(a))).not.toBeNull();
  });
});

describe("safety and leaving", () => {
  it("blocks without telling, and reports the chosen messages with a proof", async () => {
    await befriend();
    await bob.send(alice.party, { kind: "text", text: "Something bad" });
    await until(() => alice.unread(bob.party) === 1);
    expect(await alice.report(bob.party, "Threats", [messages(alice, bob.party)[0]!.id])).toBe(true);
    expect(alice.unread(bob.party)).toBe(1);
    await alice.block(bob.party);
    expect(alice.unread(bob.party)).toBe(0);
    await until(() => bob.friends[0]!.state === "offline");
    await bob.send(alice.party, { kind: "text", text: "Hello?" });
    expect(messages(bob, alice.party).at(-1)!.state).toBeUndefined();
    await alice.sync();
    expect(messages(alice, bob.party)).toHaveLength(1);
    expect(alice.me!.blocks.map((x) => x.name)).toEqual(["Bob"]);
    await alice.unblock(bob.party);
    await until(() => bob.friends[0]!.state === "here");
  });

  it("deletes the account and everything of it in this browser, and the other side keeps what it has", async () => {
    await befriend();
    await alice.send(bob.party, { kind: "text", text: "Goodbye" });
    await until(() => bob.unread(alice.party) === 1);
    const copy = (await alice.copy()) as { me: { name: string }; conversations: { messages: unknown[] }[] };
    expect([copy.me.name, copy.conversations[0]!.messages.length]).toEqual(["Alice", 1]);
    await alice.deleteAccount();
    expect(await a.store.list("")).toEqual([]);
    await until(() => bob.friends.length === 0);
    expect(texts(bob, alice.party)).toEqual(["< Goodbye"]);
    expect(bob.nameOf(alice.party)).toBe("Alice");
    const again = await a.code("1", "Alice");
    const no = (await finishLogin(a.api, a.store, again).catch((e: ApiError) => e)) as ApiError;
    expect([no.code, no.retryAfterMs! > 0]).toEqual(["NOT_ALLOWED", true]);
  });

  it("keeps the messages when another device signs this one out, and deletes them when the person signs out here", async () => {
    await befriend();
    await alice.send(bob.party, { kind: "text", text: "Mine" });
    await alice.signOut();
    expect(await a.store.list("")).toEqual([]);
    await bob.sync();
    const b2 = await new Browser(world, "10.1.0.9").signIn("2", "Bob");
    await b2.removeDevice(bob.deviceId);
    await until(() => bob.ended);
    expect(texts(bob, alice.party)).toEqual(["< Mine"]);
    await expect(bob.rename("X")).rejects.toEqual(refused("UNAUTHORIZED"));
  });

  it("stops trying for a suspended account", async () => {
    await world.db.batch([{ sql: "INSERT INTO suspended (provider, sub_hash, at) SELECT provider, sub_hash, 1 FROM accounts WHERE id = ?1", params: [alice.party] }]);
    await world.accounts.clean();
    await until(() => alice.me!.suspended);
    await until(() => alice.connection === "off");
  });
});
