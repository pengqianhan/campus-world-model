// What the page does in a room of version 2: speech aloud, the join with a contact card, and what the room refuses.
import { afterEach, describe, expect, it, vi } from "vitest";
import { defaultAppearance } from "../src/shared/appearance.ts";
import type { ClientMessage, Participant, ServerMessage } from "../src/shared/venue.ts";

const store = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => store.get(key) ?? null,
  setItem: (key: string, value: string) => void store.set(key, value),
  removeItem: (key: string) => void store.delete(key),
  key: (i: number) => [...store.keys()][i] ?? null,
  get length() {
    return store.size;
  },
});
vi.stubGlobal("window", {
  innerWidth: 1200,
  location: { hostname: "localhost", search: "" },
  setInterval: () => 1,
  clearInterval: () => {},
  setTimeout: () => 1,
  clearTimeout: () => {},
});

/** A Venue server's end of the socket: what the page sent, and a way to answer it. */
class FakeSocket extends EventTarget {
  static OPEN = 1;
  static last: FakeSocket;
  readyState = 1;
  sent: ClientMessage[] = [];
  constructor(readonly url: string) {
    super();
    FakeSocket.last = this;
  }
  send(raw: string): void {
    this.sent.push(JSON.parse(raw) as ClientMessage);
  }
  close(): void {
    this.readyState = 3;
  }
  answer(msg: ServerMessage): void {
    this.dispatchEvent(new MessageEvent("message", { data: JSON.stringify(msg) }));
  }
  says(): ClientMessage[] {
    return this.sent.filter((m) => m.type === "say");
  }
  joins() {
    return this.sent.filter((m) => m.type === "join");
  }
}
vi.stubGlobal("WebSocket", FakeSocket);

const social = await import("../src/app/social.ts");
const venue = await import("../src/app/venue.ts");

const person = (id: string, name: string, capabilities: string[]): Participant => ({
  id,
  name,
  kind: "human",
  at: [0, 0],
  heading: 0,
  appearance: defaultAppearance,
  capabilities,
});

/** Opens a socket to the room, up to the page's join. */
async function open(): Promise<FakeSocket> {
  venue.connect("http://localhost:8787", "Me");
  const ws = FakeSocket.last;
  ws.dispatchEvent(new Event("open"));
  await vi.waitFor(() => expect(ws.joins()).toHaveLength(1));
  return ws;
}

function welcome(ws: FakeSocket): void {
  const capabilities = ["say"];
  const self = person("p_me", "Me", capabilities);
  ws.answer({
    type: "welcome",
    protocol: "world-venue/2",
    school: "uoa",
    room: "main",
    self,
    participants: [self, person("p_bob", "Bob", capabilities), person("p_ann", "Ann", capabilities)],
    seq: 1,
    limits: { hearRadiusM: 25, sayCooldownMs: 2000, maxSayChars: 240, maxAgentBackToBack: 6 },
  });
}

async function connect(): Promise<FakeSocket> {
  const ws = await open();
  welcome(ws);
  return ws;
}

const said = (seq: number, from: string, text: string): ServerMessage => ({
  type: "event",
  kind: "say",
  seq,
  ts: 1_800_000_000_000 + seq,
  from: { id: from, name: from, kind: "human" },
  text,
  untrusted: true,
});
const heard = () => social.socialPosts.value.filter((p) => p.heard).map((p) => [p.authorName, p.text]);

afterEach(() => {
  venue.disconnect();
  venue.venueMessages.value = [];
  venue.setWalkContact(async () => null);
});

describe("speech in the room", () => {
  it("is always aloud: a post that starts with @Name goes to everyone near", async () => {
    const ws = await connect();
    social.publishPost("@Bob is hosting a quiz tonight");
    expect(ws.says()).toEqual([{ type: "say", text: "@Bob is hosting a quiz tonight" }]);
  });

  it("shows what others said near this visitor in the feed, newest first, and not as posts to like", async () => {
    const ws = await connect();
    ws.answer(said(2, "p_bob", "Hello"));
    ws.answer(said(3, "p_ann", "Hi Bob"));
    ws.answer(said(4, "p_me", "My own words"));
    expect(heard()).toEqual([
      ["p_ann", "Hi Bob"],
      ["p_bob", "Hello"],
    ]);
  });

  it("takes a hidden walker and their words out of the page, also what they say later", async () => {
    const ws = await connect();
    ws.answer(said(2, "p_bob", "Buy my thing"));
    ws.answer(said(3, "p_ann", "Hello"));
    venue.hideVenueParticipant("p_bob");
    ws.answer(said(4, "p_bob", "Buy it now"));
    expect(heard()).toEqual([["p_ann", "Hello"]]);
    expect(venue.venueRemoteParticipants.value.map((p) => p.id)).toEqual(["p_ann"]);
    expect(social.socialEntities.value.map((e) => e.id)).not.toContain("p_bob");
  });

  it("still counts a hidden walker among those who can hear this visitor", async () => {
    await connect();
    expect(venue.venueHearers.value).toBe(2);
    venue.hideVenueParticipant("p_bob");
    expect(venue.venueHearers.value).toBe(2);
  });
});

describe("a room of another version", () => {
  it("is not joined, also when it takes the page in", async () => {
    const ws = await open();
    const self = person("p_me", "Me", []);
    ws.dispatchEvent(new MessageEvent("message", { data: JSON.stringify({ type: "welcome", protocol: "world-venue/1", school: "uoa", room: "main", self, participants: [self], seq: 1, limits: {} }) }));
    expect(venue.venueProblem.value).toBe("version");
    expect(venue.venueStatus.value).not.toBe("connected");
    expect(ws.readyState).toBe(3);
  });
});

describe("the join", () => {
  const contact = () => ({
    card: "card".padEnd(22, "a"),
    key: "key",
    sign: vi.fn(async (host: string, path: string, nonce: string) => `${host} ${path} ${nonce}`),
  });

  it("names version 2 and carries no card for a visitor who is not signed in", async () => {
    const ws = await open();
    expect(ws.joins()[0]).toMatchObject({ protocol: "world-venue/2", name: "Me", kind: "human" });
    expect(ws.joins()[0]).not.toHaveProperty("contact");
  });

  it("carries the card of who is signed in, and answers the room's nonce with a signature over its address", async () => {
    const mine = contact();
    venue.setWalkContact(async () => mine);
    const ws = await open();
    expect(ws.joins()[0]).toMatchObject({ contact: mine.card });
    ws.answer({ type: "nonce", nonce: "n1" });
    await vi.waitFor(() => expect(ws.sent.at(-1)).toEqual({ type: "connect", key: "key", sig: "localhost:8787 /ws?school=uoa&room=main n1" }));
    welcome(ws);
    expect(venue.venueStatus.value).toBe("connected");
  });

  it("goes on without the card when the room refuses it, on the same socket", async () => {
    venue.setWalkContact(async () => contact());
    const ws = await open();
    ws.answer({ type: "error", code: "NOT_ALLOWED", message: "This card has ended." });
    expect(ws.joins()).toHaveLength(2);
    expect(ws.joins()[1]).not.toHaveProperty("contact");
    welcome(ws);
    expect(venue.venueStatus.value).toBe("connected");
    expect(venue.venueProblem.value).toBeNull();
  });

  it("goes on without a card when none can be made", async () => {
    venue.setWalkContact(async () => Promise.reject(new Error("offline")));
    expect((await open()).joins()[0]).not.toHaveProperty("contact");
  });

  it.each([
    ["INVALID_MESSAGE", "version"], // what a room of version 1 says to this page
    ["UPGRADE_REQUIRED", "version"],
    ["NAME_REFUSED", "name"],
  ] as const)("stops at %s, says why, and does not try again and again", async (code, problem) => {
    const again = vi.spyOn(window, "setTimeout");
    const ws = await open();
    ws.answer({ type: "error", code, message: "No." });
    ws.dispatchEvent(new Event("close"));
    expect(venue.venueProblem.value).toBe(problem);
    expect(venue.venueStatus.value).toBe("error");
    expect(ws.readyState).toBe(3);
    expect(again).not.toHaveBeenCalled();
    // The next try, with another name or after a reload, begins clean.
    await connect();
    expect(venue.venueProblem.value).toBeNull();
    again.mockRestore();
  });

  it("an error in the room is not a refused join", async () => {
    const ws = await connect();
    ws.answer({ type: "error", code: "NOT_ALLOWED", message: "No." });
    ws.answer({ type: "error", code: "INVALID_MESSAGE", message: "No." });
    expect(ws.joins()).toHaveLength(1);
    expect(venue.venueStatus.value).toBe("connected");
    expect(venue.venueProblem.value).toBeNull();
  });
});

describe("the Vibe Coding Club's booth, which nobody runs", () => {
  it("is not shown as online, starts with no likes, and marks its answer as automatic", () => {
    const club = social.socialEntities.value.find((e) => e.id === social.VIBE_CODING_CLUB_ID)!;
    expect(club.presence).toBe("offline-anchor");
    expect(social.socialPosts.value.find((p) => p.authorId === club.id)?.likes).toBe(0);
    expect(social.repliesAutomatically(club)).toBe(true);
    expect(social.autoReplyText("Welcome!")).toBe("Automatic reply: Welcome!");
  });

  it("answers in the page, and nothing goes to the room; nobody else's booth or figure can be written to", async () => {
    const ws = await connect();
    const sent = ws.sent.length;
    social.askBooth(social.VIBE_CODING_CLUB_ID, "Where are the projects?");
    social.askBooth("p_bob", "Between us");
    expect(social.socialThreads.value[social.VIBE_CODING_CLUB_ID]?.map((m) => m.fromId === social.VIBE_CODING_CLUB_ID)).toEqual([false, true]);
    expect(social.socialThreads.value.p_bob).toBeUndefined();
    expect(ws.sent).toHaveLength(sent);
  });
});
