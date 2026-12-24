// The page's own side of accounts and private messages (src/shared/venue2/client/) against the real server code: two
// people with a browser each, and what each of them sees.
import { beforeEach, describe, expect, it } from "vitest";
import { inviteHash, parseInvite } from "../src/shared/venue2/card.ts";
import { Api, ApiError } from "../src/shared/venue2/client/api.ts";
import { serverInfo } from "../src/shared/venue2/client/info.ts";
import { finishLogin, loadSession, startLogin, startedLogin } from "../src/shared/venue2/client/login.ts";
import { Messenger, type LiveHandlers, type LiveLine } from "../src/shared/venue2/client/messenger.ts";
import { MemoryStore } from "../src/shared/venue2/client/store.ts";
import { proposalState, type MessageItem } from "../src/shared/venue2/client/thread.ts";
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
      changed: () => {},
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
  });

  it("stores a message once when the answer is lost, and says so when it was not sent", async () => {
    await befriend();
    a.lose = "/messages";
    await expect(alice.send(bob.party, { kind: "text", text: "Hello" })).rejects.toEqual(refused("OFFLINE"));
    const item = messages(alice, bob.party)[0]!;
    expect([item.state, item.why]).toEqual(["failed", "OFFLINE"]);
    await alice.sendAgain(bob.party, item.id);
    expect(messages(alice, bob.party)[0]!.state).toBeUndefined();
    await until(() => messages(bob, alice.party).length === 1);
    await bob.sync();
    expect(texts(bob, alice.party)).toEqual(["< Hello"]);

    a.offline = true;
    await expect(alice.send(bob.party, { kind: "text", text: "Lost" })).rejects.toEqual(refused("OFFLINE"));
    await alice.discard(bob.party, messages(alice, bob.party)[1]!.id);
    a.offline = false;
    expect(texts(await a.load(), bob.party)).toEqual(["> Hello"]);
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

describe("safety and leaving", () => {
  it("blocks without telling, and reports the chosen messages with a proof", async () => {
    await befriend();
    await bob.send(alice.party, { kind: "text", text: "Something bad" });
    await until(() => alice.unread(bob.party) === 1);
    expect(await alice.report(bob.party, "Threats", [messages(alice, bob.party)[0]!.id])).toBe(true);
    await alice.block(bob.party);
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
