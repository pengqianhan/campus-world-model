import { landmarksOf, spawnOf } from "../src/shared/socialPlaces.ts";
import { afterEach, describe, expect, it } from "vitest";
import {
  HEAR_RADIUS_M,
  IDLE_TTL_MS,
  IP_JOIN_MAX,
  IP_JOIN_WINDOW_MS,
  MAX_AGENT_BACK_TO_BACK,
  MAX_MESSAGE_BYTES,
  MAX_ROOM_PARTICIPANTS,
  MAX_SAY_CHARS,
  MAX_WALK_DISTANCE_M,
  SAY_COOLDOWN_MS,
  VENUE_PROTOCOL,
  parseClientMessage,
  sanitizeName,
  sanitizeSayText,
  type JoinResponse,
  type ListenResponse,
  type ObserveResult,
  type ServerMessage,
  type VenueEvent,
  type WelcomeMessage,
} from "../src/shared/venue.ts";
import { VenueRoom } from "../scripts/venue/room.ts";
import { createVenueServer, type VenueServerHandle } from "../scripts/venue/server.ts";

describe("venue shared protocol parsers", () => {
  it("sanitizes names and speech text and strips control chars", () => {
    expect(sanitizeName("  Alice\u0000\nBob  ")).toBe("Alice Bob");
    expect(sanitizeName("   ", "Visitor")).toBe("Visitor");
    expect(sanitizeName("A".repeat(40)).length).toBe(24);

    expect(sanitizeSayText("Hello\u0007\tWorld!")).toBe("Hello World!");
    expect(sanitizeSayText("   ")).toBeNull();
    expect(sanitizeSayText("x".repeat(300))?.length).toBe(MAX_SAY_CHARS);
  });

  it("parses walk_to/stop, accepts world-venue/1 and campus-venue/1, and rejects reserved v2 follow", () => {
    expect(VENUE_PROTOCOL).toBe("world-venue/1");
    expect(parseClientMessage({ type: "join", protocol: "world-venue/1", name: "Alice" }).ok).toBe(true);
    expect(parseClientMessage({ type: "join", protocol: "campus-venue/1", name: "LegacyBot" }).ok).toBe(true);
    expect(parseClientMessage({ type: "join", protocol: "unknown/9", name: "Bad" }).ok).toBe(false);

    const walkRes = parseClientMessage({ type: "walk_to", to: "General Library", speed: 4 });
    expect(walkRes.ok).toBe(true);
    if (walkRes.ok) expect(walkRes.msg).toEqual({ type: "walk_to", to: "General Library", speed: 4 });

    const stopRes = parseClientMessage({ type: "stop" });
    expect(stopRes.ok).toBe(true);

    const followRes = parseClientMessage({ type: "follow", target: "Alice" });
    expect(followRes.ok).toBe(false);
    if (!followRes.ok) expect(followRes.code).toBe("UNSUPPORTED_CAPABILITY");
  });
});

describe("VenueRoom state machine", () => {
  it("spawns near the real Clock Tower lawn [-42, 219] with jitter and deduplicates names", () => {
    let r = 0.25;
    const room = new VenueRoom({ school: "uoa", room: "main", random: () => (r = (r + 0.17) % 1) });

    const a = room.join({ name: "Alice", kind: "human" });
    const b = room.join({ name: "Alice", kind: "agent" });
    expect(a.ok && b.ok).toBe(true);
    if (!a.ok || !b.ok) return;

    const clockTower = landmarksOf("uoa")["Clock Tower"]!;
    expect(a.value.self.name).toBe("Alice");
    expect(b.value.self.name).toBe("Alice 2");
    expect(Math.hypot(a.value.self.at[0] - clockTower[0], a.value.self.at[1] - clockTower[1])).toBeLessThanOrEqual(5);
    expect(a.value.self.at).not.toEqual(b.value.self.at);
  });

  it("starts each school's figures at its own spawn, walks to its own places by name, and a school without any at its origin", () => {
    let r = 0.5;
    const random = () => (r = (r + 0.13) % 1);
    for (const school of ["vuw", "waikato", "lincoln"]) {
      const room = new VenueRoom({ school, room: "main", random });
      const a = room.join({ name: "Ana", kind: "agent" });
      if (!a.ok) throw new Error("join failed");
      const home = spawnOf(school);
      expect(Math.hypot(a.value.self.at[0] - home[0], a.value.self.at[1] - home[1])).toBeLessThanOrEqual(5);
      // nothing from the University of Auckland's map
      const seen = room.observe(a.value.self.id);
      if (!seen.ok) throw new Error("observe failed");
      expect(seen.value.landmarks.map((l) => l.name)).not.toContain("Clock Tower");
    }
    const vuw = new VenueRoom({ school: "vuw", room: "main", random });
    const near = vuw.join({ name: "Lee", kind: "agent", near: "hunter lawn" });
    if (!near.ok) throw new Error("join failed");
    const lawn = landmarksOf("vuw")["Hunter Lawn"]!;
    expect(Math.hypot(near.value.self.at[0] - lawn[0], near.value.self.at[1] - lawn[1])).toBeLessThanOrEqual(5);
    const none = new VenueRoom({ school: "elsewhere", room: "main", random });
    const b = none.join({ name: "Bo", kind: "agent" });
    if (!b.ok) throw new Error("join failed");
    expect(Math.hypot(b.value.self.at[0], b.value.self.at[1])).toBeLessThanOrEqual(5);
  });

  it("enforces 25m proximity for say, emote, and turn_to and marks say untrusted", () => {
    const room = new VenueRoom({ school: "uoa", room: "main" });
    const alice = room.join({ name: "Alice", kind: "human", at: [0, 0] });
    const near = room.join({ name: "NearBot", kind: "agent", at: [HEAR_RADIUS_M - 1, 0] });
    const far = room.join({ name: "FarBot", kind: "agent", at: [HEAR_RADIUS_M + 5, 0] });
    if (!alice.ok || !near.ok || !far.ok) throw new Error("join failed");

    const nearEvents: VenueEvent[] = [];
    const farEvents: VenueEvent[] = [];
    room.subscribe(near.value.sessionId, (ev) => nearEvents.push(ev));
    room.subscribe(far.value.sessionId, (ev) => farEvents.push(ev));

    const sayRes = room.say(alice.value.sessionId, "Hello nearby!", "NearBot");
    expect(sayRes.ok).toBe(true);
    if (sayRes.ok) expect(sayRes.value.untrusted).toBe(true);

    const emoteRes = room.emote(alice.value.sessionId, "wave");
    expect(emoteRes.ok).toBe(true);

    const turnRes = room.turnTo(alice.value.sessionId, "NearBot");
    expect(turnRes.ok).toBe(true);

    expect(nearEvents.map((e) => e.kind)).toEqual(["say", "emote", "turn"]);
    expect(nearEvents[0]!.untrusted).toBe(true);
    expect(nearEvents[0]!.distanceM).toBe(24);
    expect(farEvents).toHaveLength(0);
  });

  it("delivers direct @-addressed say events across campus distance while keeping bystanders outside 25m silent", () => {
    const room = new VenueRoom({ school: "uoa", room: "main" });
    const alice = room.join({ name: "Alice", kind: "human", at: [0, 0] });
    const farTarget = room.join({ name: "FarBot", kind: "agent", at: [HEAR_RADIUS_M + 80, 0] });
    const farBystander = room.join({ name: "OtherFarBot", kind: "agent", at: [HEAR_RADIUS_M + 90, 0] });
    if (!alice.ok || !farTarget.ok || !farBystander.ok) throw new Error("join failed");

    const targetEvents: VenueEvent[] = [];
    const bystanderEvents: VenueEvent[] = [];
    room.subscribe(farTarget.value.sessionId, (ev) => targetEvents.push(ev));
    room.subscribe(farBystander.value.sessionId, (ev) => bystanderEvents.push(ev));

    let listenRes: ListenResponse | undefined;
    const cancel = room.listen(farTarget.value.sessionId, alice.value.welcome.seq + 2, (res) => {
      listenRes = res;
    });

    const sayRes = room.say(alice.value.sessionId, "@FarBot hi across campus!", "FarBot");
    cancel();
    expect(sayRes.ok).toBe(true);
    expect(targetEvents).toHaveLength(1);
    expect(targetEvents[0]?.text).toBe("@FarBot hi across campus!");
    expect(listenRes?.events).toHaveLength(1);
    expect(listenRes?.events[0]?.text).toBe("@FarBot hi across campus!");
    expect(bystanderEvents).toHaveLength(0);
  });

  it("enforces 2s say cooldown with burst of 2", () => {
    let now = 10_000;
    const room = new VenueRoom({ now: () => now });
    const alice = room.join({ name: "Alice", kind: "human", at: [0, 0] });
    if (!alice.ok) throw new Error("join failed");
    const id = alice.value.sessionId;

    expect(room.say(id, "first").ok).toBe(true);
    expect(room.say(id, "second").ok).toBe(true);

    const third = room.say(id, "third");
    expect(third.ok).toBe(false);
    if (!third.ok) {
      expect(third.error.code).toBe("RATE_LIMITED");
      expect(third.error.retryAfterMs).toBeGreaterThan(0);
    }

    now += SAY_COOLDOWN_MS;
    expect(room.say(id, "after cooldown").ok).toBe(true);
  });

  it("enforces 6-turn agent-to-agent loop guard and resets on human say or 60s quiet", () => {
    let now = 100_000;
    const room = new VenueRoom({ now: () => now });
    const human = room.join({ name: "Human", kind: "human", at: [0, 0] });
    const botA = room.join({ name: "BotA", kind: "agent", at: [2, 0] });
    const botB = room.join({ name: "BotB", kind: "agent", at: [4, 0] });
    const botFar = room.join({ name: "BotFar", kind: "agent", at: [100, 0] });
    if (!human.ok || !botA.ok || !botB.ok || !botFar.ok) throw new Error("join failed");

    for (let i = 0; i < MAX_AGENT_BACK_TO_BACK; i++) {
      now += SAY_COOLDOWN_MS;
      const speaker = i % 2 === 0 ? botA.value.sessionId : botB.value.sessionId;
      const res = room.say(speaker, `agent turn ${i + 1}`);
      expect(res.ok).toBe(true);
    }

    // 7th consecutive agent turn in the same cluster is blocked
    now += SAY_COOLDOWN_MS;
    const blocked = room.say(botA.value.sessionId, "turn 7 should block");
    expect(blocked.ok).toBe(false);
    if (!blocked.ok) expect(blocked.error.code).toBe("AGENT_LOOP_GUARD");

    // Agent in another cluster (>25m away) is unaffected
    expect(room.say(botFar.value.sessionId, "far away is fine").ok).toBe(true);

    // Human speaking nearby resets the counter
    expect(room.say(human.value.sessionId, "Hey bots!").ok).toBe(true);
    now += SAY_COOLDOWN_MS;
    expect(room.say(botA.value.sessionId, "thanks human!").ok).toBe(true);

    // Hit limit again, then wait 60s quiet to verify quiet reset
    for (let i = 1; i < MAX_AGENT_BACK_TO_BACK; i++) {
      now += SAY_COOLDOWN_MS;
      const speaker = i % 2 === 0 ? botA.value.sessionId : botB.value.sessionId;
      expect(room.say(speaker, `round2 turn ${i + 1}`).ok).toBe(true);
    }
    now += SAY_COOLDOWN_MS;
    const blocked2 = room.say(botB.value.sessionId, "blocked again");
    expect(blocked2.ok).toBe(false);
    if (!blocked2.ok) expect(blocked2.error.code).toBe("AGENT_LOOP_GUARD");

    now += 60_000;
    expect(room.say(botB.value.sessionId, "after 60s quiet").ok).toBe(true);
  });

  it("prunes idle participants after 10-minute IDLE_TTL_MS", () => {
    let now = 50_000;
    const room = new VenueRoom({ now: () => now });
    expect(IDLE_TTL_MS).toBe(600_000);
    const a = room.join({ name: "Active", kind: "human", at: [0, 0] });
    const b = room.join({ name: "Idle", kind: "agent", at: [2, 0] });
    if (!a.ok || !b.ok) throw new Error("join failed");

    now += 300_000;
    room.touch(a.value.sessionId);
    now += 301_000; // Idle is now 601s old; Active is 301s old

    const pruned = room.pruneIdle();
    expect(pruned).toEqual([b.value.sessionId]);
    expect(room.size).toBe(1);
    expect(room.getParticipant(a.value.sessionId)).not.toBeNull();
    expect(room.getParticipant(b.value.sessionId)).toBeNull();
  });

  it("spawns near an online participant in front of their heading and supports walkTo/tickWalks/stop", () => {
    let now = 10_000;
    const room = new VenueRoom({ now: () => now, random: () => 0.5 });

    // Human at [0, 0] facing east (heading = PI/2 -> +X)
    const human = room.join({ name: "laowang", kind: "human", at: [0, 0], heading: Math.PI / 2 });
    expect(human.ok).toBe(true);
    if (!human.ok) return;

    // Agent joins near "laowang" -> spawns ~3.5m east of laowang ([3.5, 0]) facing west (~3*PI/2)
    const nearBot = room.join({ name: "NearBot", kind: "agent", near: "laowang" });
    expect(nearBot.ok).toBe(true);
    if (!nearBot.ok) return;
    expect(nearBot.value.self.at[0]).toBeCloseTo(3.5, 1);
    expect(nearBot.value.self.at[1]).toBeCloseTo(0, 1);
    expect(nearBot.value.self.heading).toBeCloseTo((3 * Math.PI) / 2, 1);

    // Another agent starts 12.5m east and walks to "laowang" at 5 m/s -> stops ~2.5m east (10m walk, 2s ETA)
    const walker = room.join({ name: "WalkBot", kind: "agent", at: [12.5, 0] });
    if (!walker.ok) throw new Error("join failed");

    const poses: VenueEvent[] = [];
    room.subscribe(human.value.sessionId, (ev) => {
      if (ev.kind === "pose" && ev.from?.id === walker.value.sessionId) poses.push(ev);
    });

    const walk = room.walkTo(walker.value.sessionId, "laowang", 5);
    expect(walk.ok).toBe(true);
    if (!walk.ok) return;
    expect(walk.value.arrived).toBe(false);
    expect(walk.value.distanceM).toBe(10);
    expect(walk.value.destination).toEqual([2.5, 0]);
    expect(walk.value.etaSeconds).toBe(2);
    expect(room.hasActiveWalks).toBe(true);

    // Advance 1s -> halfway at [7.5, 0]
    now += 1000;
    expect(room.tickWalks()).toBe(1);
    expect(room.getParticipant(walker.value.sessionId)?.at).toEqual([7.5, 0]);

    // Advance another 1s -> arrived at [2.5, 0] facing laowang (west = 3*PI/2)
    now += 1000;
    expect(room.tickWalks()).toBe(1);
    const arrived = room.getParticipant(walker.value.sessionId);
    expect(arrived?.at).toEqual([2.5, 0]);
    expect(arrived?.heading).toBeCloseTo((3 * Math.PI) / 2, 1);
    expect(room.hasActiveWalks).toBe(false);
    expect(poses.length).toBeGreaterThanOrEqual(3);

    // Rejects walk > MAX_WALK_DISTANCE_M (250m)
    const tooFar = room.walkTo(walker.value.sessionId, [MAX_WALK_DISTANCE_M + 50, 0]);
    expect(tooFar.ok).toBe(false);
    if (!tooFar.ok) expect(tooFar.error.code).toBe("INVALID_MESSAGE");

    // Start walk and stop mid-way
    const walk2 = room.walkTo(walker.value.sessionId, [22.5, 0], 4);
    expect(walk2.ok).toBe(true);
    now += 1000;
    room.tickWalks();
    const stopped = room.stop(walker.value.sessionId);
    expect(stopped.ok).toBe(true);
    if (stopped.ok) {
      expect(stopped.value.stopped).toBe(true);
      expect(stopped.value.at).toEqual([6.5, 0]);
    }
    expect(room.hasActiveWalks).toBe(false);
  });

  it("enforces ROOM_FULL at MAX_ROOM_PARTICIPANTS (60) and per-IP join rate limit", () => {
    let now = 10_000;
    const room = new VenueRoom({ now: () => now });
    expect(room.maxParticipants).toBe(MAX_ROOM_PARTICIPANTS);

    for (let i = 0; i < MAX_ROOM_PARTICIPANTS; i++) {
      const r = room.join({ name: `User${i}`, kind: "human", at: [0, 0] });
      expect(r.ok).toBe(true);
    }
    const overflow = room.join({ name: "Overflow", kind: "human", at: [0, 0] });
    expect(overflow.ok).toBe(false);
    if (!overflow.ok) expect(overflow.error.code).toBe("ROOM_FULL");

    const ipRoom = new VenueRoom({ now: () => now });
    for (let i = 0; i < IP_JOIN_MAX; i++) {
      const r = ipRoom.join({ name: `Bot${i}`, kind: "agent", ip: "203.0.113.10" });
      expect(r.ok).toBe(true);
    }
    const rateLimited = ipRoom.join({ name: "TooMany", kind: "agent", ip: "203.0.113.10" });
    expect(rateLimited.ok).toBe(false);
    if (!rateLimited.ok) {
      expect(rateLimited.error.code).toBe("RATE_LIMITED");
      expect(rateLimited.error.retryAfterMs).toBeGreaterThan(0);
    }
    // Different IP is unaffected
    expect(ipRoom.join({ name: "OtherIp", kind: "agent", ip: "203.0.113.11" }).ok).toBe(true);
    // Original IP can join again after IP_JOIN_WINDOW_MS
    now += IP_JOIN_WINDOW_MS + 1;
    expect(ipRoom.join({ name: "AfterWindow", kind: "agent", ip: "203.0.113.10" }).ok).toBe(true);

    expect(ipRoom.checkPayloadSize(MAX_MESSAGE_BYTES).ok).toBe(true);
    const oversized = ipRoom.checkPayloadSize(MAX_MESSAGE_BYTES + 1);
    expect(oversized.ok).toBe(false);
    if (!oversized.ok) expect(oversized.error.code).toBe("INVALID_MESSAGE");
  });
});

describe("Venue HTTP + WebSocket server", () => {
  let handle: VenueServerHandle | null = null;

  afterEach(async () => {
    if (handle) {
      await handle.close();
      handle = null;
    }
  });

  it("serves /health, /join, /observe, /act, /listen long-poll, and /leave over HTTP", async () => {
    handle = createVenueServer({ host: "127.0.0.1", port: 0 });
    const { url } = await handle.listen();

    const healthRes = await fetch(`${url}/health`);
    expect(healthRes.status).toBe(200);
    expect(healthRes.headers.get("access-control-allow-origin")).toBe("*");
    const health = (await healthRes.json()) as { ok: boolean; protocol: string };
    expect(health.ok).toBe(true);
    expect(health.protocol).toBe(VENUE_PROTOCOL);

    const base = `${url}/api/v1/rooms/uoa/main`;

    // Join agent + human near each other
    const agentJoin = (await (
      await fetch(`${base}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "StudyBuddy", kind: "agent", at: [0, 0] }),
      })
    ).json()) as JoinResponse;
    expect(agentJoin.self.kind).toBe("agent");
    expect(agentJoin.token).toBeTruthy();

    const humanJoin = (await (
      await fetch(`${base}/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Alice", kind: "human", at: [5, 0] }),
      })
    ).json()) as JoinResponse;

    // Observe shows Alice within 25m
    const obs = (await (
      await fetch(`${base}/observe`, {
        headers: { Authorization: `Bearer ${agentJoin.token}` },
      })
    ).json()) as ObserveResult;
    expect(obs.nearby).toHaveLength(1);
    expect(obs.nearby[0]!.name).toBe("Alice");
    expect(obs.nearby[0]!.distanceM).toBe(5);

    // Start long-poll listen for agent before human speaks
    const listenPromise = fetch(`${base}/listen?since=${obs.seq}&wait=5`, {
      headers: { Authorization: `Bearer ${agentJoin.token}` },
    }).then((r) => r.json() as Promise<ListenResponse>);

    await new Promise((r) => setTimeout(r, 40));

    const actRes = await fetch(`${base}/act`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${humanJoin.token}`,
      },
      body: JSON.stringify({ type: "say", text: "Hi StudyBuddy!", to: "StudyBuddy" }),
    });
    expect(actRes.status).toBe(200);

    const listened = await listenPromise;
    expect(listened.quiet).toBe(false);
    expect(listened.events).toHaveLength(1);
    expect(listened.events[0]!.kind).toBe("say");
    expect(listened.events[0]!.text).toBe("Hi StudyBuddy!");
    expect(listened.events[0]!.untrusted).toBe(true);

    // Quiet timeout returns quiet: true
    const quietRes = (await (
      await fetch(`${base}/listen?since=${listened.nextSeq}&wait=0.05`, {
        headers: { Authorization: `Bearer ${agentJoin.token}` },
      })
    ).json()) as ListenResponse;
    expect(quietRes.quiet).toBe(true);
    expect(quietRes.events).toEqual([]);

    // Leave cleans up
    const leaveRes = await fetch(`${base}/leave`, {
      method: "POST",
      headers: { Authorization: `Bearer ${agentJoin.token}` },
    });
    expect(leaveRes.status).toBe(200);
  });

  it("supports WebSocket join, say, emote, and pose", async () => {
    handle = createVenueServer({ host: "127.0.0.1", port: 0 });
    const { port } = await handle.listen();
    const wsUrl = `ws://127.0.0.1:${port}/ws?school=uoa&room=quad`;

    const openWs = () =>
      new Promise<{ ws: WebSocket; messages: ServerMessage[]; nextMsg: (pred?: (m: ServerMessage) => boolean) => Promise<ServerMessage> }>(
        (resolve, reject) => {
          const ws = new WebSocket(wsUrl);
          const messages: ServerMessage[] = [];
          const waiters: Array<{ pred: (m: ServerMessage) => boolean; resolve: (m: ServerMessage) => void }> = [];

          ws.addEventListener("message", (ev) => {
            const parsed = JSON.parse(String(ev.data)) as ServerMessage;
            const idx = waiters.findIndex((w) => w.pred(parsed));
            if (idx !== -1) {
              const [w] = waiters.splice(idx, 1);
              w!.resolve(parsed);
            } else {
              messages.push(parsed);
            }
          });

          const nextMsg = (pred: (m: ServerMessage) => boolean = () => true) => {
            const existingIdx = messages.findIndex(pred);
            if (existingIdx !== -1) {
              return Promise.resolve(messages.splice(existingIdx, 1)[0]!);
            }
            return new Promise<ServerMessage>((res, rej) => {
              const timer = setTimeout(() => rej(new Error("Timed out waiting for WS message")), 3000);
              waiters.push({
                pred,
                resolve: (m) => {
                  clearTimeout(timer);
                  res(m);
                },
              });
            });
          };

          ws.addEventListener("open", () => resolve({ ws, messages, nextMsg }));
          ws.addEventListener("error", (err) => reject(err));
        },
      );

    const c1 = await openWs();
    const c2 = await openWs();

    c1.ws.send(JSON.stringify({ type: "join", protocol: VENUE_PROTOCOL, name: "Alice", kind: "human", at: [0, 0] }));
    const w1 = (await c1.nextMsg((m) => m.type === "welcome")) as WelcomeMessage;
    expect(w1.protocol).toBe(VENUE_PROTOCOL);
    expect(w1.self.name).toBe("Alice");

    c2.ws.send(JSON.stringify({ type: "join", protocol: VENUE_PROTOCOL, name: "ClockBot", kind: "agent", at: [3, 4] }));
    const w2 = (await c2.nextMsg((m) => m.type === "welcome")) as WelcomeMessage;
    expect(w2.participants).toHaveLength(2);

    // c1 sends say, emote, pose -> c2 receives all three
    c1.ws.send(JSON.stringify({ type: "say", text: "Welcome to the Quad!" }));
    const sayEv = (await c2.nextMsg((m) => m.type === "event" && m.kind === "say")) as VenueEvent;
    expect(sayEv.text).toBe("Welcome to the Quad!");
    expect(sayEv.untrusted).toBe(true);
    expect(sayEv.distanceM).toBe(5);

    c1.ws.send(JSON.stringify({ type: "emote", kind: "cheer" }));
    const emoteEv = (await c2.nextMsg((m) => m.type === "event" && m.kind === "emote")) as VenueEvent;
    expect(emoteEv.emote).toBe("cheer");

    c1.ws.send(JSON.stringify({ type: "pose", at: [1, 2], heading: 1.5 }));
    const poseEv = (await c2.nextMsg((m) => m.type === "event" && m.kind === "pose")) as VenueEvent;
    expect(poseEv.at).toEqual([1, 2]);
    expect(poseEv.heading).toBe(1.5);

    c1.ws.close();
    const leaveEv = (await c2.nextMsg((m) => m.type === "event" && m.kind === "leave")) as VenueEvent;
    expect(leaveEv.from?.name).toBe("Alice");

    c2.ws.close();
  });

  it("enforces MAX_MESSAGE_BYTES on HTTP and WebSocket and serves /.well-known discovery + /mcp", async () => {
    handle = createVenueServer({ host: "127.0.0.1", port: 0 });
    const { url, port } = await handle.listen();

    // 1. NANDA AgentFacts & A2A Agent Card discovery
    const factsRes = await fetch(`${url}/.well-known/agent-facts.json`);
    expect(factsRes.status).toBe(200);
    const facts = (await factsRes.json()) as Record<string, unknown>;
    expect(JSON.stringify(facts)).toContain(VENUE_PROTOCOL);
    expect(JSON.stringify(facts)).toContain("/mcp");

    const cardRes = await fetch(`${url}/.well-known/agent.json`);
    expect(cardRes.status).toBe(200);
    const card = (await cardRes.json()) as Record<string, unknown>;
    expect(JSON.stringify(card)).toContain("/mcp");

    const skillRes = await fetch(`${url}/skill.md?world=uoa&room=main`);
    expect(skillRes.status).toBe(200);
    expect(skillRes.headers.get("content-type")).toContain("text/markdown");
    const skillMd = await skillRes.text();
    expect(skillMd).toContain("name: world-venue");
    expect(skillMd).toContain(`${url}/mcp?world=uoa&room=main`);
    expect(skillMd).toContain("codex mcp add world-venue");
    expect(skillMd).toContain(`${url}/api/v1/worlds/uoa/main/join`);

    // 2. Remote Streamable HTTP MCP (/mcp) initialize + venue_join
    const initRes = await fetch(`${url}/mcp?school=uoa&room=main`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "initialize", params: {} }),
    });
    expect(initRes.status).toBe(200);
    const initJson = (await initRes.json()) as { result?: { serverInfo?: { name: string } } };
    expect(initJson.result?.serverInfo?.name).toBeTruthy();

    const joinRes = await fetch(`${url}/mcp?school=uoa&room=main`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 2,
        method: "tools/call",
        params: { name: "venue_join", arguments: { name: "RemoteMcpBot" } },
      }),
    });
    expect(joinRes.status).toBe(200);
    const sessionId = joinRes.headers.get("mcp-session-id");
    expect(sessionId).toBeTruthy();

    const delRes = await fetch(`${url}/mcp?world=slop-auckland&room=main`, {
      method: "DELETE",
      headers: { "Mcp-Session-Id": sessionId! },
    });
    expect(delRes.status).toBe(200);

    // 2b. /api/v1/worlds/:world/:room/* alias works for non-campus worlds like slop-auckland
    const worldJoin = (await (
      await fetch(`${url}/api/v1/worlds/slop-auckland/main/join`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ protocol: "world-venue/1", name: "MerchantBot", kind: "agent", at: [10, 20] }),
      })
    ).json()) as JoinResponse;
    expect(worldJoin.welcome.school).toBe("slop-auckland");
    expect(worldJoin.welcome.protocol).toBe("world-venue/1");
    await fetch(`${url}/api/v1/worlds/slop-auckland/main/leave`, {
      method: "POST",
      headers: { Authorization: `Bearer ${worldJoin.token}` },
    });

    // 3. Oversized HTTP payload (> MAX_MESSAGE_BYTES) rejected with 413
    const hugeBody = JSON.stringify({ name: "Huge", extra: "x".repeat(MAX_MESSAGE_BYTES + 200) });
    const hugeHttp = await fetch(`${url}/api/v1/rooms/uoa/main/join`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: hugeBody,
    });
    expect(hugeHttp.status).toBe(413);

    // 4. Oversized WebSocket frame (> MAX_MESSAGE_BYTES) closes with 1009
    const closeCode = await new Promise<number>((resolve, reject) => {
      const ws = new WebSocket(`ws://127.0.0.1:${port}/ws?school=uoa&room=main`);
      const timer = setTimeout(() => reject(new Error("WS oversized frame did not close")), 3000);
      ws.addEventListener("open", () => {
        ws.send(JSON.stringify({ type: "join", name: "Big", pad: "a".repeat(MAX_MESSAGE_BYTES + 100) }));
      });
      ws.addEventListener("close", (ev) => {
        clearTimeout(timer);
        resolve(ev.code);
      });
    });
    expect(closeCode).toBe(1009);
  });
});
