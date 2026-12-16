import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeRing, type Pt } from "../src/shared/geo.ts";
import { appearanceKey, defaultAppearance, randomBoothAppearance, randomPersonAppearance } from "../src/shared/appearance.ts";
import { HOME_EXCLUSION_M, sanitizeHomepageUrl, validateSocialSpot, type SocialEntity } from "../src/shared/social.ts";
import type { Building } from "../src/shared/types.ts";

const storageMap = new Map<string, string>();
const mockStorage = {
  getItem: (key: string) => storageMap.get(key) ?? null,
  setItem: (key: string, value: string) => {
    storageMap.set(key, value);
  },
  removeItem: (key: string) => {
    storageMap.delete(key);
  },
  clear: () => {
    storageMap.clear();
  },
};

vi.stubGlobal("localStorage", mockStorage);

const social = await import("../src/app/social.ts");

function makeBuilding(
  id: string,
  square: [number, number, number, number],
  noPlan?: "residential" | "childcare" | "unmapped",
): Pick<Building, "id" | "offMap" | "outline" | "center" | "floors"> {
  const [x0, y0, x1, y1] = square;
  return {
    id,
    offMap: false,
    outline: [encodeRing([[x0, y0], [x1, y0], [x1, y1], [x0, y1]])],
    center: [(x0 + x1) / 2, (y0 + y1) / 2],
    floors: [{ i: 0, name: "G", ...(noPlan ? { noPlan } : {}) }],
  };
}

describe("validateSocialSpot", () => {
  const residential = makeBuilding("RES1", [0, 0, 20, 20], "residential");
  const childcare = makeBuilding("CC1", [100, 0, 120, 20], "childcare");
  const lectureHall = makeBuilding("LEC1", [200, 0, 230, 30]);
  const buildings = [residential, childcare, lectureHall];

  it("blocks spots inside or within 25 m of residential and childcare buildings", () => {
    const insideRes = validateSocialSpot([10, 10], buildings);
    expect(insideRes.ok).toBe(false);
    if (!insideRes.ok) {
      expect(insideRes.reason).toBe("home-zone");
      expect(insideRes.nearestHomeM).toBe(0);
    }

    const nearRes = validateSocialSpot([35, 10], buildings); // 15 m east of RES1
    expect(nearRes.ok).toBe(false);
    if (!nearRes.ok) {
      expect(nearRes.reason).toBe("home-zone");
      expect(nearRes.nearestHomeM).toBeLessThanOrEqual(HOME_EXCLUSION_M);
    }

    const nearChildcare = validateSocialSpot([100, 40], buildings); // 20 m north of CC1
    expect(nearChildcare.ok).toBe(false);
    if (!nearChildcare.ok) {
      expect(nearChildcare.reason).toBe("home-zone");
      expect(nearChildcare.nearestHomeM).toBe(20);
    }
  });

  it("allows open plaza spots more than 25 m away from protected buildings", () => {
    const openPlaza = validateSocialSpot([60, 60], buildings);
    expect(openPlaza).toEqual({ ok: true, at: [60, 60] });
  });

  it("blocks building footprints and obstructed terrain when requireOpenGround is true", () => {
    const mockWalkMap = {
      distanceTo: (_at: Pt, _id: string) => Infinity,
      buildingAt: (at: Pt) => (at[0] >= 200 && at[0] <= 230 && at[1] >= 0 && at[1] <= 30 ? "LEC1" : undefined),
      freeNear: (at: Pt): Pt | undefined => (at[0] === 300 ? undefined : [at[0], at[1]]),
    };

    const insideFootprint = validateSocialSpot([215, 15], buildings, mockWalkMap, { requireOpenGround: true });
    expect(insideFootprint).toEqual({ ok: false, reason: "blocked" });

    const obstructed = validateSocialSpot([300, 100], buildings, mockWalkMap, { requireOpenGround: true });
    expect(obstructed).toEqual({ ok: false, reason: "blocked" });

    const openSpot = validateSocialSpot([60, 60], buildings, mockWalkMap, { requireOpenGround: true });
    expect(openSpot).toEqual({ ok: true, at: [60, 60] });
  });
});

describe("social store actions", () => {
  beforeEach(() => {
    storageMap.clear();
  });

  it("saves local identity, updates appearance storage, and exposes real-or-absent entities", () => {
    expect(social.socialTab.value).toBe("plaza");
    expect(social.studioOpen.value).toBe(false);

    const me: SocialEntity = {
      id: "user-alex",
      name: "Alex",
      role: "human",
      presence: "human-online",
      movable: true,
      at: [-40, 215],
      heading: 0.5,
      bio: "Exploring the quad",
      tags: [],
      appearance: randomPersonAppearance(12),
      menuItems: [],
    };
    social.saveMyIdentity(me);

    expect(social.myIdentity.value?.id).toBe("user-alex");
    expect(storageMap.get(social.SOCIAL_STORAGE_KEY)).toContain("user-alex");
    expect(storageMap.get(appearanceKey)).toBeDefined();

    const ids = social.socialEntities.value.map((e) => e.id);
    expect(ids).toContain("vibe-coding-club");
    expect(ids).not.toContain("demo-boba-shop");
    expect(ids).not.toContain("demo-ai-club");
    expect(ids).not.toContain("demo-agent-milo");
    expect(ids).not.toContain("demo-agent-suki");
    expect(ids).not.toContain("demo-maya");
    expect(ids).not.toContain("demo-kai");
    expect(ids).toContain("user-alex");
    expect(social.plazaEntities.value.map((e) => e.id)).not.toContain("user-alex");
    expect(social.plazaEntities.value.map((e) => e.id)).toContain("vibe-coding-club");

    const booths = social.socialEntities.value.filter((e) => e.role === "org");
    expect(booths).toHaveLength(1);
    expect(booths[0]?.url).toBe("https://github.com/pengqianhan/vibecoding-app-store");

    expect(sanitizeHomepageUrl("https://github.com/pengqianhan/vibecoding-app-store")).toBe(
      "https://github.com/pengqianhan/vibecoding-app-store",
    );
    expect(sanitizeHomepageUrl("github.com/pengqianhan/vibecoding-app-store")).toBe(
      "https://github.com/pengqianhan/vibecoding-app-store",
    );
    expect(sanitizeHomepageUrl("javascript:alert(1)")).toBeUndefined();
  });

  it("closes Studio on placement confirm, generates Vibe Coding Club replies, and stores offline inbox notes", () => {
    social.saveMyIdentity({
      id: "user-taylor",
      name: "Taylor",
      role: "human",
      presence: "human-online",
      movable: true,
      at: [-32, 208],
      heading: 0,
      bio: "",
      tags: [],
      appearance: defaultAppearance,
      menuItems: [],
    });

    social.sendEntityMessage("vibe-coding-club", "Where can I view member projects?");
    const clubThread = social.socialThreads.value["vibe-coding-club"] ?? [];
    expect(clubThread.some((m) => m.text.includes("Where can I view member projects?"))).toBe(true);
    expect(clubThread.some((m) => m.fromId === "vibe-coding-club" && m.text.includes("vibecoding-app-store"))).toBe(true);

    // Place an offline anchor booth -> studioOpen closes on confirm, messages store in offline inbox.
    social.studioOpen.value = true;
    social.startPlacementOnMap({
      id: "offline-coffee-cart",
      name: "Quiet Coffee Cart",
      role: "org",
      presence: "offline-anchor",
      movable: false,
      at: [60, 60],
      heading: 0,
      bio: "Open weekdays",
      tags: [],
      appearance: randomBoothAppearance(5),
      menuItems: [],
    });
    expect(social.confirmPlacementAt([60, 60])).toBe(true);
    expect(social.studioOpen.value).toBe(false);

    social.sendEntityMessage("offline-coffee-cart", "Saving an offline note for tomorrow morning");
    const offlineThread = social.socialThreads.value["offline-coffee-cart"] ?? [];
    expect(offlineThread).toHaveLength(1);
    expect(offlineThread[0]?.kind).toBe("inbox");
    expect(offlineThread[0]?.text).toBe("Saving an offline note for tomorrow morning");
  });

  it("walks smoothly to nearby entities and teleports when far (> 45 m)", async () => {
    const walkerMod = await import("../src/app/walker.ts");
    const prevView = walkerMod.walkerView.value;
    walkerMod.walkerView.value = "follow";

    const walkTo = vi.fn().mockResolvedValue({ arrived: true });
    const teleport = vi.fn();
    const turn = vi.fn();
    let curPose: Pt = [-32, 210];

    const mockScene = {
      walkerView: "follow" as const,
      walkers: {
        has: () => true,
        pose: () => ({ at: curPose, heading: 0, ground: 0 }),
        walkTo,
        teleport,
        turn,
      },
      setWalkerView: vi.fn(),
    };
    social.bindSocialScene(mockScene as never);
    try {
      social.socialWalkToEntity("vibe-coding-club");
      expect(walkTo).toHaveBeenCalledTimes(1);
      expect(teleport).not.toHaveBeenCalled();

      curPose = [80, 206];
      social.socialWalkToEntity("vibe-coding-club");
      expect(teleport).toHaveBeenCalledTimes(1);
      expect(turn).toHaveBeenCalledTimes(1);
    } finally {
      social.bindSocialScene(undefined);
      walkerMod.walkerView.value = prevView;
    }
  });

  it("builds multi-agent pairing snippets for Personal Agents, Claude Code, Codex, Antigravity, Cursor, and prompt mode", () => {
    const personal = social.buildPairingSnippet("personal");
    expect(personal).toMatch(/^https?:\/\/.*\/mcp\?world=uoa&room=main$/);

    const skillUrl = social.buildPairingSnippet("skill");
    expect(skillUrl).toMatch(/^https?:\/\/.*\/skill\.md\?world=uoa&room=main$/);

    expect(social.buildPairingSnippet("claude")).toContain(`claude mcp add --transport http world-venue "${personal}"`);
    expect(social.buildPairingSnippet("codex")).toContain(`codex mcp add world-venue --url "${personal}"`);

    const agJson = JSON.parse(social.buildPairingSnippet("antigravity")) as {
      mcpServers: { "world-venue": { serverUrl: string } };
    };
    expect(agJson.mcpServers["world-venue"].serverUrl).toBe(personal);

    const cursorJson = JSON.parse(social.buildPairingSnippet("cursor")) as {
      mcpServers: { "world-venue": { url: string } };
    };
    expect(cursorJson.mcpServers["world-venue"].url).toBe(personal);

    const prompt = social.buildPairingSnippet("natural");
    expect(prompt).toContain(personal);
    expect(prompt).toContain(skillUrl);
    expect(prompt).toContain("venue_join");
  });

  it("excludes self org booth from plazaEntities while keeping it in socialEntities, and migrates legacy default org names", async () => {
    const orgSelf: SocialEntity = {
      id: "org-self",
      name: "Indie Lab",
      role: "org",
      presence: "offline-anchor",
      movable: false,
      at: [-35, 212],
      heading: 0,
      bio: "",
      tags: [],
      appearance: randomBoothAppearance(2),
      menuItems: [],
    };
    social.saveMyIdentity(orgSelf);
    expect(social.socialEntities.value.map((e) => e.id)).toContain("org-self");
    expect(social.plazaEntities.value.map((e) => e.id)).not.toContain("org-self");

    storageMap.set(
      social.SOCIAL_STORAGE_KEY,
      JSON.stringify({
        myIdentity: { ...orgSelf, name: "社团 / 摊位" },
        placedAnchors: [{ ...orgSelf, id: "legacy-en-anchor", name: "Club / Booth" }],
        likedPostIds: [],
        customPosts: [],
        customThreads: {},
      }),
    );
    vi.resetModules();
    const reloaded = await import("../src/app/social.ts");
    expect(reloaded.myIdentity.value?.name).toBe("组织");
    expect(reloaded.socialEntities.value.find((e) => e.id === "legacy-en-anchor")?.name).toBe("Org");
  });
});
