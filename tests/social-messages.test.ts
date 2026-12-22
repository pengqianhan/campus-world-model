// What the browser sends to one person, and what it says when a message did not reach them.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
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
  constructor() {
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

function connect(capabilities = ["say", "say_to_id"]): FakeSocket {
  venue.connect("http://localhost:8787", "Me");
  const ws = FakeSocket.last;
  const self = person("p_me", "Me", capabilities);
  ws.answer({
    type: "welcome",
    protocol: "world-venue/1",
    school: "uoa",
    room: "main",
    self,
    participants: [self, person("p_bob", "Bob", capabilities), person("p_ann", "Ann", capabilities)],
    seq: 1,
    limits: { hearRadiusM: 25, sayCooldownMs: 2000, maxSayChars: 240, maxAgentBackToBack: 6 },
  });
  return ws;
}

const said = (seq: number, from: string, text: string, to?: string): ServerMessage => ({
  type: "event",
  kind: "say",
  seq,
  ts: Date.now(),
  from: { id: from, name: from, kind: "human" },
  text,
  ...(to ? { to } : {}),
  untrusted: true,
});
const thread = (id: string) => (social.socialThreads.value[id] ?? []).map((m) => [m.text, m.undelivered ?? false]);

describe("messages to one person on the Venue", () => {
  beforeEach(() => vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000));
  afterEach(() => {
    venue.disconnect();
    vi.restoreAllMocks();
  });

  it("go to their id alone, with no name in the text", () => {
    const ws = connect();
    social.sendEntityMessage("p_bob", "Lunch at one?");
    expect(ws.says()).toEqual([{ type: "say", text: "Lunch at one?", to: "p_bob" }]);
    ws.answer(said(2, "p_me", "Lunch at one?", "p_bob"));
    expect(thread("p_bob")).toEqual([["Lunch at one?", false]]);
  });

  it("are marked when the server refuses them, and only those", () => {
    const ws = connect();
    social.sendEntityMessage("p_ann", "first");
    social.sendEntityMessage("p_ann", "second");
    social.sendEntityMessage("p_ann", "third");
    ws.answer(said(3, "p_me", "first", "p_ann"));
    ws.answer({ type: "error", code: "RATE_LIMITED", message: "Please wait 2.0s before speaking again.", to: "p_ann" });
    ws.answer(said(4, "p_me", "third", "p_ann"));
    expect(thread("p_ann")).toEqual([
      ["first", false],
      ["second", true],
      ["third", false],
    ]);
  });

  it("are not sent to a server that would let everyone near hear them", () => {
    const ws = connect(["say"]);
    social.sendEntityMessage("p_old", "to someone who left");
    social.sendEntityMessage("p_bob", "between us");
    expect(ws.says()).toEqual([]);
    expect(thread("p_bob").at(-1)).toEqual(["between us", true]);
    expect(thread("p_old").at(-1)).toEqual(["to someone who left", true]);
  });

  it("count as unread by this visitor's id, not by a name anyone may have", () => {
    const ws = connect();
    vi.mocked(Date.now).mockReturnValue(1_800_000_100_000);
    ws.answer(said(5, "p_zed", "for someone called Me", "Me"));
    expect(social.unreadByThread.value.p_zed).toBeUndefined();
    ws.answer(said(6, "p_zed", "for you", "p_me"));
    expect(social.unreadByThread.value.p_zed).toBe(1);
  });

  it("a post that starts with @Name is still said aloud", () => {
    const ws = connect();
    social.publishPost("@Bob is hosting a quiz tonight");
    expect(ws.says()).toEqual([{ type: "say", text: "@Bob is hosting a quiz tonight" }]);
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
});
