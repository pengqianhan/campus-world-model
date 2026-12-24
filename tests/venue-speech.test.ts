// Speech is for everyone within hearing when it is said: nobody else gets it, then or later, and it has no addressee.
import { describe, expect, it } from "vitest";
import {
  HEAR_RADIUS_M,
  VENUE_PROTOCOL,
  parseClientMessage,
  type ListenResponse,
  type VenueErrorMessage,
  type VenueEvent,
} from "../src/shared/venue.ts";
import { RoomConnection, answerInRoom } from "../src/shared/venueHost.ts";
import { VenueRoom, type JoinedSession } from "../src/shared/venueRoom.ts";

const WORDS = "Meet at 3?";

function setup() {
  let now = 1_000_000;
  const room = new VenueRoom({ school: "uoa", room: "main", now: () => now });
  const join = (name: string, east: number, kind = "human"): JoinedSession => {
    const res = room.join({ name, kind, at: [east, 0] });
    if (!res.ok) throw new Error(res.error.message);
    return res.value;
  };
  /** Everything this participant is streamed from now on. */
  const stream = (who: JoinedSession): VenueEvent[] => {
    const out: VenueEvent[] = [];
    room.subscribe(who.sessionId, (ev) => out.push(ev));
    return out;
  };
  const backlog = (who: JoinedSession): ListenResponse | undefined => {
    let heard: ListenResponse | undefined;
    room.listen(who.sessionId, 0, (res) => (heard = res))();
    return heard;
  };
  return { room, join, stream, backlog, pass: (ms: number) => (now += ms) };
}

const has = (value: unknown) => JSON.stringify(value ?? null).includes(WORDS);

describe("who hears a say", () => {
  it("is nobody who comes near after it, by any way in", () => {
    const { room, join, stream, backlog, pass } = setup();
    const alice = join("Alice", 0);
    const far = join("Far", HEAR_RADIUS_M + 1);
    const toFar = stream(far);
    let waiting: ListenResponse | undefined;
    room.listen(far.sessionId, room.currentSeq, (res) => (waiting = res));

    expect(room.say(alice.sessionId, WORDS).ok).toBe(true);
    expect(waiting).toBeUndefined();
    pass(3000);
    expect(room.pose(far.sessionId, [2, 0], 0).ok).toBe(true);
    const late = join("Late", 1);

    for (const who of [far, late]) {
      expect([who.self.name, has(room.observe(who.sessionId)), has(backlog(who))]).toEqual([who.self.name, false, false]);
    }
    expect([has(toFar), has(waiting), has(late.welcome), has(late.snapshot)]).toEqual([false, false, false, false]);
    // Everyone else's last words come without them too.
    expect(late.welcome.participants.filter((p) => p.lastSay)).toEqual([]);
  });

  it("is everyone who was near, also after they walked away", () => {
    const { room, join, stream, backlog, pass } = setup();
    const alice = join("Alice", 0);
    const near = join("Near", HEAR_RADIUS_M);
    const toNear = stream(near);
    room.say(alice.sessionId, WORDS);
    expect(toNear.map((ev) => [ev.kind, ev.text, ev.untrusted])).toEqual([["say", WORDS, true]]);
    pass(3000);
    room.pose(near.sessionId, [HEAR_RADIUS_M + 7, 0], 0);
    expect(has(backlog(near))).toBe(true);
    const seen = room.observe(near.sessionId);
    if (!seen.ok) throw new Error("no answer");
    expect(has(seen.value.recentEvents)).toBe(true);
    // And the speaker sees their own.
    const own = room.observe(alice.sessionId);
    if (!own.ok) throw new Error("no answer");
    expect(own.value.self.lastSay?.text).toBe(WORDS);
  });

  it("does not pass to a new participant, even when the random part of the ids repeats", () => {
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
});

describe("a say with 'to'", () => {
  it("is refused in words and said to nobody, over WebSocket, HTTP and MCP", async () => {
    const { room, join, stream } = setup();
    const bob = join("Bob", 5);
    const toBob = stream(bob);
    const says = () => toBob.filter((ev) => ev.kind === "say");

    for (const to of [bob.self.id, "Bob", "", 7, [bob.self.id]]) {
      expect(parseClientMessage({ type: "say", text: WORDS, to })).toMatchObject({ ok: false, code: "NOT_ALLOWED" });
    }

    const sent: { type: string }[] = [];
    const alice = new RoomConnection({ room, address: "venue.test/ws", send: (text) => sent.push(JSON.parse(text)), close: () => {} });
    await alice.receive(JSON.stringify({ type: "join", protocol: VENUE_PROTOCOL, name: "Alice", at: [0, 0] }));
    await alice.receive(JSON.stringify({ type: "say", text: WORDS, to: bob.self.id }));
    expect(sent.map((m) => m.type)).toEqual(["welcome", "error"]);
    expect(sent[1]).toMatchObject({ code: "NOT_ALLOWED", message: expect.stringContaining("everyone within 25 m hears it") });

    const agent = join("Agent", 3, "agent");
    const http = await answerInRoom(
      room,
      new Request("http://venue.test/api/v2/worlds/uoa/main/say", {
        method: "POST",
        headers: { Authorization: `Bearer ${agent.token}` },
        body: JSON.stringify({ text: WORDS, to: bob.self.id }),
      }),
    );
    expect([http.status, ((await http.json()) as VenueErrorMessage).code]).toEqual([403, "NOT_ALLOWED"]);

    const mcp = await answerInRoom(
      room,
      new Request("http://venue.test/mcp", {
        method: "POST",
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "venue_say", arguments: { text: WORDS, to: "Bob", sessionToken: agent.token } } }),
      }),
    );
    const { result } = (await mcp.json()) as { result: { isError?: boolean; content: { text: string }[] } };
    expect(result.isError).toBe(true);
    expect(result.content[0]!.text).toContain("NOT_ALLOWED");

    expect(says()).toEqual([]);
    // A refused say costs nothing: two may still be said at once.
    for (const text of ["one", "two"]) await alice.receive(JSON.stringify({ type: "say", text }));
    expect(says().map((ev) => ev.text)).toEqual(["one", "two"]);
  });
});
