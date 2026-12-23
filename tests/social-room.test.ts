// When the page is in a campus's live room: in Street Walk, or with a booth placed on that campus, and never
// because a map was opened.
import fs from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { defaultAppearance, randomBoothAppearance } from "../src/shared/appearance.ts";
import type { SocialEntity } from "../src/shared/social.ts";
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

/** The server's end of each socket the page opens. */
class FakeSocket extends EventTarget {
  static OPEN = 1;
  static all: FakeSocket[] = [];
  readyState = 1;
  sent: ClientMessage[] = [];
  constructor() {
    super();
    FakeSocket.all.push(this);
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
  join(): Extract<ClientMessage, { type: "join" }> | undefined {
    return this.sent.find((m) => m.type === "join");
  }
}
vi.stubGlobal("WebSocket", FakeSocket);

const social = await import("../src/app/social.ts");
const venue = await import("../src/app/venue.ts");
const { walkerOn } = await import("../src/app/walker.ts");

const scene = {
  walkerView: "map" as const,
  walkers: { has: () => false, pose: () => undefined },
};
const open = () => FakeSocket.all.filter((s) => s.readyState === 1);
const person = (id: string, name: string): Participant => ({
  id,
  name,
  kind: "human",
  at: [0, 0],
  heading: 0,
  appearance: defaultAppearance,
  capabilities: ["say", "say_to_id"],
});
/** The server takes the newest socket in as `id`, with Bob there. */
function welcome(id: string, seq = 1): FakeSocket {
  const ws = FakeSocket.all.at(-1)!;
  ws.dispatchEvent(new Event("open"));
  const self = person(id, ws.join()?.name ?? "Visitor");
  ws.answer({
    type: "welcome",
    protocol: "world-venue/1",
    school: "uoa",
    room: "main",
    self,
    participants: [self, person("p_bob", "Bob")],
    seq,
    limits: { hearRadiusM: 25, sayCooldownMs: 2000, maxSayChars: 240, maxAgentBackToBack: 6 },
  });
  return ws;
}
const figure = (over: Partial<SocialEntity>): SocialEntity => ({
  id: "me",
  name: "Alex",
  role: "human",
  presence: "human-online",
  movable: true,
  at: [-32, 206],
  heading: 0,
  bio: "",
  tags: [],
  appearance: defaultAppearance,
  menuItems: [],
  ...over,
});
const booth = (over: Partial<SocialEntity> = {}) =>
  figure({ id: "booth", name: "Indie Lab", role: "org", presence: "offline-anchor", movable: false, appearance: randomBoothAppearance(2), ...over });

describe("being in the live room", () => {
  beforeEach(() => {
    FakeSocket.all = [];
    social.bindSocialScene(scene as never);
  });
  afterEach(() => {
    walkerOn.value = false;
    social.bindSocialScene(undefined);
    social.myIdentity.value = null;
    vi.restoreAllMocks();
  });

  it("does not begin when a map opens, nor when a visitor saves a look there", () => {
    expect(FakeSocket.all).toHaveLength(0);
    social.saveMyIdentity(figure({}));
    expect(FakeSocket.all).toHaveLength(0);
  });

  it("begins with Street Walk and ends with it, so that others stop seeing the visitor", () => {
    walkerOn.value = true;
    expect(open()).toHaveLength(1);
    const ws = welcome("p_1");
    expect(social.socialEntities.value.map((e) => e.name)).toContain("Bob");
    walkerOn.value = false;
    expect(ws.sent.at(-1)).toEqual({ type: "leave" });
    expect(open()).toHaveLength(0);
    expect(venue.venueStatus.value).toBe("disconnected");
    expect(social.socialEntities.value.map((e) => e.name)).not.toContain("Bob");
  });

  it("joins again under the new name when it is changed in the walk, with one socket open", () => {
    walkerOn.value = true;
    welcome("p_1");
    social.saveMyIdentity(figure({ name: "Alex" }));
    expect(open()).toHaveLength(1);
    expect(welcome("p_2").join()?.name).toBe("Alex");
  });

  it("holds on the map for a booth placed there, until its owner is a visitor again", () => {
    social.saveMyIdentity(booth());
    expect(open()).toHaveLength(1);
    expect(welcome("p_1").join()).toMatchObject({ name: "Indie Lab", at: [-32, 206] });
    walkerOn.value = true;
    walkerOn.value = false;
    expect(open()).toHaveLength(1);
    expect(FakeSocket.all).toHaveLength(1);
    social.saveMyIdentity(figure({}));
    expect(open()).toHaveLength(0);
  });

  it("does not begin on the map for a booth that was placed on another campus", async () => {
    store.clear();
    store.set("campus.social.vuw.v1", JSON.stringify({ myIdentity: booth() }));
    vi.resetModules();
    const fresh = await import("../src/app/social.ts");
    fresh.bindSocialScene(scene as never);
    expect(fresh.myIdentity.value?.name).toBe("Indie Lab");
    expect(FakeSocket.all).toHaveLength(0);
    // something else saved here does not make it placed here
    fresh.togglePostLike("demo-post-vibe-club");
    vi.resetModules();
    const again = await import("../src/app/social.ts");
    again.bindSocialScene(scene as never);
    expect(FakeSocket.all).toHaveLength(0);
    // placing it does
    again.saveMyIdentity(again.myIdentity.value!);
    expect(open()).toHaveLength(1);
    again.bindSocialScene(undefined);
    store.clear();
  });

  it("shows the visitor's own figure as offline while the page is not in the room", () => {
    social.saveMyIdentity(figure({}));
    const own = () => social.socialEntities.value.find((e) => e.id === "me")?.presence;
    expect(own()).toBe("offline-anchor");
    walkerOn.value = true;
    welcome("p_1");
    expect(own()).toBe("human-online");
  });

  it("keeps a conversation, and what is unread in it, over a visit to the map", () => {
    vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    walkerOn.value = true;
    const first = welcome("p_1");
    social.sendEntityMessage("p_bob", "Lunch at one?");
    const bob = { id: "p_bob", name: "Bob", kind: "human" as const };
    first.answer({ type: "event", kind: "say", seq: 2, ts: 1_800_000_001_000, from: bob, text: "Yes", to: "p_1", untrusted: true });
    expect(social.unreadTotal.value).toBe(1);
    walkerOn.value = false;
    expect(social.unreadTotal.value).toBe(1);
    walkerOn.value = true;
    // The server gives a new id at each join; its count of events may have begun again.
    welcome("p_2").answer({ type: "event", kind: "say", seq: 2, ts: 1_800_000_009_000, from: bob, text: "See you there", to: "p_2", untrusted: true });
    const thread = social.socialThreads.value.p_bob ?? [];
    expect(thread.map((m) => m.text)).toEqual(["Lunch at one?", "Yes", "See you there"]);
    // The visitor's own words are still theirs under the new id.
    expect(thread[0]!.fromId).toBe("local-self");
    expect(social.unreadTotal.value).toBe(2);
  });

  it("over, a message to someone who was there is marked as not delivered, and is not sent", () => {
    walkerOn.value = true;
    const ws = welcome("p_1");
    walkerOn.value = false;
    const sent = ws.sent.length;
    social.sendEntityMessage("p_bob", "Are you still there?");
    const mine = social.socialThreads.value.p_bob?.find((m) => m.text === "Are you still there?");
    expect(mine).toMatchObject({ fromId: "local-self", undelivered: true });
    expect(ws.sent.length).toBe(sent);
    expect(open()).toHaveLength(0);
  });
});

describe("what the site says about it", () => {
  const files = ["src/i18n/locales/en.json", "src/i18n/locales/zh.json"].concat(
    fs.readdirSync("src/schools").flatMap((id) => {
      const file = `src/schools/${id}/locales/en.json`;
      return fs.existsSync(file) ? [file] : [];
    }),
  );
  const strings = (node: unknown): string[] => (typeof node === "string" ? [node] : Object.values(node as object).flatMap(strings));
  it.each(files)("%s does not say that a walk stays in the browser", (file) => {
    const words = JSON.parse(fs.readFileSync(file, "utf8")) as { about: { privacy: string; limits: { walker: string } } };
    const claims = strings(words).filter(
      (s) =>
        /nothing (about where it goes )?leaves (your browser|it)|a walk with the walker stays/i.test(s) ||
        /(操作数据|移动记录|所有数据).{0,4}留在本地浏览器/.test(s),
    );
    expect(claims).toEqual([]);
    for (const text of [words.about.privacy, words.about.limits.walker]) expect(text).toMatch(/live room|实时房间/);
  });
});
