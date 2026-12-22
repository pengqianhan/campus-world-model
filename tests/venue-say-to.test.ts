// A say with an addressee reaches that one participant and nobody else, over every way into a room.
import { afterEach, describe, expect, it } from "vitest";
import { createVenueServer, type VenueServerHandle } from "../scripts/venue/server.ts";
import {
  HEAR_RADIUS_M,
  parseClientMessage,
  type JoinResponse,
  type ListenResponse,
  type ObserveResult,
  type ServerMessage,
  type VenueEvent,
} from "../src/shared/venue.ts";
import { handleMcpRequest } from "../src/shared/venueMcp.ts";
import { VenueRoom, type JoinedSession } from "../src/shared/venueRoom.ts";

const SECRET = "Meet at 3?";

function setup() {
  let now = 1_000_000;
  const room = new VenueRoom({ school: "uoa", room: "test", now: () => now });
  const join = (name: string, east: number, kind = "human"): JoinedSession => {
    const res = room.join({ name, kind, at: [east, 0] });
    if (!res.ok) throw new Error(res.error.message);
    return res.value;
  };
  /** Every say this participant is streamed from now on. */
  const hears = (who: JoinedSession): VenueEvent[] => {
    const out: VenueEvent[] = [];
    room.subscribe(who.sessionId, (ev) => {
      if (ev.kind === "say") out.push(ev);
    });
    return out;
  };
  return { room, join, hears, pass: (ms: number) => (now += ms) };
}

describe("a say addressed to one participant", () => {
  it("reaches the addressee at any distance and the sender, and no bystander", () => {
    const { room, join, hears } = setup();
    const alice = join("Alice", 0);
    const bob = join("Bob", 500);
    const eve = join("Eve", HEAR_RADIUS_M - 15);
    const [toAlice, toBob, toEve] = [hears(alice), hears(bob), hears(eve)];
    let eveHeard: ListenResponse | undefined;
    room.listen(eve.sessionId, room.currentSeq, (res) => (eveHeard = res));

    expect(room.say(alice.sessionId, SECRET, bob.self.id).ok).toBe(true);

    expect(toBob.map((ev) => [ev.from?.id, ev.to, ev.text])).toEqual([[alice.self.id, bob.self.id, SECRET]]);
    expect(toAlice).toHaveLength(1);
    expect(toEve).toEqual([]);
    expect(eveHeard).toBeUndefined();
    room.listen(eve.sessionId, 0, (res) => (eveHeard = res));
    expect(JSON.stringify(eveHeard)).not.toContain(SECRET);
    expect(JSON.stringify(room.observe(eve.sessionId))).not.toContain(SECRET);
  });

  it("is not kept as the sender's last say, so whoever joins later does not see it", () => {
    const { room, join, pass } = setup();
    const alice = join("Alice", 0);
    const bob = join("Bob", 500);
    expect(room.say(alice.sessionId, "Kia ora, everyone").ok).toBe(true);
    pass(5000);
    expect(room.say(alice.sessionId, SECRET, bob.self.id).ok).toBe(true);

    const late = join("Mallory", 5);
    expect(late.welcome.participants.find((p) => p.name === "Alice")?.lastSay?.text).toBe("Kia ora, everyone");
    expect(JSON.stringify([late.welcome, late.snapshot, room.observe(late.sessionId)])).not.toContain(SECRET);
    let backlog: ListenResponse | undefined;
    room.listen(late.sessionId, 0, (res) => (backlog = res));
    expect(JSON.stringify(backlog)).not.toContain(SECRET);
  });

  it("does not go to someone who takes the addressee's name after they leave", () => {
    const { room, join, hears } = setup();
    const alice = join("Alice", 0);
    const bob = join("Bob", 500);
    room.leave(bob.sessionId);
    const other = join("Bob", 5, "agent");
    expect(other.self.name).toBe("Bob");
    const toOther = hears(other);

    for (const to of ["Bob", bob.self.id]) {
      const res = room.say(alice.sessionId, SECRET, to);
      expect(res.ok).toBe(false);
      if (!res.ok) expect(res.error).toMatchObject({ code: "NOT_FOUND", to });
    }
    expect(toOther).toEqual([]);
  });

  it("is refused, and never said aloud, for a name, an id that is not here, the sender or something that is no id", () => {
    const { room, join, hears } = setup();
    const alice = join("Alice", 0);
    const bob = join("Bob", 5);
    const toBob = hears(bob);
    const refusal = (to: unknown): string => {
      const res = room.say(alice.sessionId, SECRET, to);
      if (res.ok) throw new Error(`delivered to ${String(to)}`);
      return res.error.message;
    };
    expect(refusal("Bob")).toMatch(/participant id, not a name/);
    expect(refusal("p_00000000zz")).toMatch(/nobody with the id/);
    expect(refusal(alice.self.id)).toMatch(/your own id/);
    for (const bad of ["", "  ", 7, {}, [bob.self.id]]) {
      expect(refusal(bad)).toMatch(/must be a participant id/);
      expect(parseClientMessage({ type: "say", text: SECRET, to: bad }).ok).toBe(false);
    }
    expect(toBob).toEqual([]);
    expect(room.getParticipant(alice.self.id)?.lastSay).toBeUndefined();

    // A refused say costs nothing: two may still be said at once, aloud with no `to` or a null one.
    expect(room.say(alice.sessionId, "one").ok).toBe(true);
    expect(room.say(alice.sessionId, "two", null).ok).toBe(true);
    expect(toBob.map((ev) => ev.text)).toEqual(["one", "two"]);
  });

  it("never finds an old id on a new participant, even when the random part repeats", () => {
    const room = new VenueRoom({ random: () => 0.5, ipJoinMax: 1000 });
    const seen = new Set<string>();
    for (let i = 0; i < 200; i++) {
      const res = room.join({ name: "Bob", kind: "human", at: [0, 0] });
      if (!res.ok) throw new Error(res.error.message);
      seen.add(res.value.self.id);
      room.leave(res.value.sessionId);
    }
    expect(seen.size).toBe(200);
  });

  it("over MCP: only the addressee's listen returns it, and a name comes back as an error", async () => {
    const { room, join } = setup();
    const alice = join("Alice", 0);
    const call = async (name: string, args: Record<string, unknown>) => {
      const res = await handleMcpRequest(
        room,
        new Request("http://venue.test/mcp", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args } }),
        }),
      );
      return ((await res.json()) as { result: { isError?: boolean; content: { text: string }[] } }).result;
    };
    const joinBot = async (name: string, at: number[]) =>
      JSON.parse((await call("venue_join", { name, at })).content[0]!.text) as { sessionToken: string; self: { id: string } };
    const bob = await joinBot("BobBot", [400, 0]);
    const eve = await joinBot("EveBot", [5, 0]);

    expect(room.say(alice.sessionId, SECRET, bob.self.id).ok).toBe(true);
    const heard = async (token: string) =>
      (await call("venue_listen", { waitSeconds: 0, since: 0, sessionToken: token })).content[0]!.text;
    expect(await heard(bob.sessionToken)).toContain(SECRET);
    expect(await heard(eve.sessionToken)).not.toContain(SECRET);
    expect((await call("venue_observe", { sessionToken: eve.sessionToken })).content[0]!.text).not.toContain(SECRET);

    const byName = await call("venue_say", { text: "Yes", to: "Alice", sessionToken: bob.sessionToken });
    expect(byName.isError).toBe(true);
    expect(byName.content[0]!.text).toContain("participant id, not a name");
    expect((await call("venue_say", { text: "Yes", to: alice.self.id, sessionToken: bob.sessionToken })).isError).toBeUndefined();
  });
});

describe("a say addressed to one participant, over the network", () => {
  let handle: VenueServerHandle | null = null;
  const sockets: WebSocket[] = [];

  afterEach(async () => {
    for (const ws of sockets.splice(0)) ws.close();
    await handle?.close();
    handle = null;
  });

  it("stays between the two over REST and WebSocket, and a refusal names who it did not reach", async () => {
    handle = createVenueServer({ host: "127.0.0.1", port: 0 });
    const { url, port } = await handle.listen();
    const base = `${url}/api/v1/worlds/uoa/main`;
    const rest = async <T>(path: string, token?: string, body?: unknown): Promise<{ status: number; json: T }> => {
      const res = await fetch(`${base}/${path}`, {
        method: body ? "POST" : "GET",
        headers: { "Content-Type": "application/json", ...(token ? { Authorization: `Bearer ${token}` } : {}) },
        ...(body ? { body: JSON.stringify(body) } : {}),
      });
      return { status: res.status, json: (await res.json()) as T };
    };
    const bob = (await rest<JoinResponse>("join", undefined, { name: "Bob", kind: "agent", at: [500, 0] })).json;
    const eve = (await rest<JoinResponse>("join", undefined, { name: "Eve", kind: "agent", at: [5, 0] })).json;

    const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?world=uoa&room=main`);
    sockets.push(ws);
    const inbox: ServerMessage[] = [];
    ws.addEventListener("message", (ev) => inbox.push(JSON.parse(String(ev.data)) as ServerMessage));
    await new Promise((resolve) => ws.addEventListener("open", resolve));
    const got = async (pred: (m: ServerMessage) => boolean): Promise<ServerMessage> => {
      for (let i = 0; i < 200; i++) {
        const hit = inbox.find(pred);
        if (hit) return hit;
        await new Promise((r) => setTimeout(r, 10));
      }
      throw new Error("no such message");
    };
    ws.send(JSON.stringify({ type: "join", name: "Alice", kind: "human", at: [0, 0] }));
    const welcome = await got((m) => m.type === "welcome");
    if (welcome.type !== "welcome") throw new Error("no welcome");
    expect(welcome.self.capabilities).toContain("say_to_id");

    // The browser's way in: WebSocket to an Agent on REST.
    ws.send(JSON.stringify({ type: "say", text: SECRET, to: bob.self.id }));
    await got((m) => m.type === "event" && m.kind === "say" && m.to === bob.self.id);
    expect(JSON.stringify((await rest<ListenResponse>("listen?since=0&wait=0.05", bob.token)).json)).toContain(SECRET);
    expect(JSON.stringify((await rest<ListenResponse>("listen?since=0&wait=0.05", eve.token)).json)).not.toContain(SECRET);
    expect(JSON.stringify((await rest<ObserveResult>("observe", eve.token)).json)).not.toContain(SECRET);

    ws.send(JSON.stringify({ type: "say", text: SECRET, to: "Bob" }));
    expect(await got((m) => m.type === "error")).toMatchObject({ code: "NOT_FOUND", to: "Bob" });

    // And back: REST to the browser, by id only.
    expect((await rest("act", bob.token, { type: "say", text: "Yes, at 3", to: "Alice" })).status).toBe(404);
    expect((await rest("act", bob.token, { type: "say", text: "Yes, at 3", to: "" })).status).toBe(400);
    expect((await rest("act", bob.token, { type: "say", text: "Yes, at 3", to: welcome.self.id })).status).toBe(200);
    expect(await got((m) => m.type === "event" && m.kind === "say" && m.from?.id === bob.self.id)).toMatchObject({
      to: welcome.self.id,
      text: "Yes, at 3",
    });
  });
});
