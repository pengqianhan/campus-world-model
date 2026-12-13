import { beforeEach, describe, expect, it, vi } from "vitest";
import { encodeRing, type Pt } from "../src/shared/geo.ts";
import { appearanceKey, defaultAppearance, randomBoothAppearance, randomPersonAppearance } from "../src/shared/appearance.ts";
import { HOME_EXCLUSION_M, validateSocialSpot, type SocialEntity } from "../src/shared/social.ts";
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

  it("saves local identity, updates appearance storage, and exposes built-in demo entities", () => {
    const me: SocialEntity = {
      id: "user-alex",
      name: "Alex",
      role: "human",
      presence: "human-online",
      movable: true,
      at: [-40, 215],
      heading: 0.5,
      bio: "Exploring the quad",
      tags: ["cs", "coffee"],
      appearance: randomPersonAppearance(12),
      menuItems: [],
    };
    social.saveMyIdentity(me);

    expect(social.myIdentity.value?.id).toBe("user-alex");
    expect(social.wizardOpen.value).toBe(false);
    expect(storageMap.get(social.SOCIAL_STORAGE_KEY)).toContain("user-alex");
    expect(storageMap.get(appearanceKey)).toBeDefined();

    const ids = social.socialEntities.value.map((e) => e.id);
    expect(ids).toContain("demo-boba-shop");
    expect(ids).toContain("demo-ai-club");
    expect(ids).toContain("demo-agent-milo");
    expect(ids).toContain("demo-agent-suki");
    expect(ids).toContain("user-alex");
  });

  it("records business card exchange and thread entry", () => {
    social.saveMyIdentity({
      id: "user-sam",
      name: "Sam",
      role: "human",
      presence: "human-online",
      movable: true,
      at: [0, 0],
      heading: 0,
      bio: "",
      tags: [],
      appearance: defaultAppearance,
      menuItems: [],
    });

    social.exchangeCard("demo-agent-milo");

    const milo = social.socialEntities.value.find((e) => e.id === "demo-agent-milo");
    expect(milo?.cardExchanged).toBe(true);
    const thread = social.socialThreads.value["demo-agent-milo"] ?? [];
    expect(thread.some((m) => m.kind === "card-exchange" && m.fromName === "Sam")).toBe(true);
  });

  it("generates demo shop replies and stores offline inbox notes via sendEntityMessage", () => {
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

    social.sendEntityMessage("demo-boba-shop", "Is Brown Sugar Boba available?", "menu-inquiry");
    const bobaThread = social.socialThreads.value["demo-boba-shop"] ?? [];
    expect(bobaThread.some((m) => m.kind === "menu-inquiry" && m.text.includes("Brown Sugar Boba"))).toBe(true);
    expect(bobaThread.some((m) => m.fromId === "demo-boba-shop" && m.text.includes("Demo"))).toBe(true);

    // Place an offline anchor booth and message it -> stored as offline inbox message
    social.startPlacementOnMap({
      id: "offline-coffee-cart",
      name: "Quiet Coffee Cart",
      role: "org",
      presence: "offline-anchor",
      movable: false,
      at: [60, 60],
      heading: 0,
      bio: "Open weekdays",
      tags: ["coffee"],
      appearance: randomBoothAppearance(5),
      menuItems: [],
    });
    expect(social.confirmPlacementAt([60, 60])).toBe(true);

    social.sendEntityMessage("offline-coffee-cart", "Saving an offline note for tomorrow morning");
    const offlineThread = social.socialThreads.value["offline-coffee-cart"] ?? [];
    expect(offlineThread).toHaveLength(1);
    expect(offlineThread[0]?.kind).toBe("inbox");
    expect(offlineThread[0]?.text).toBe("Saving an offline note for tomorrow morning");
  });

  it("dispatches user's Personal Agent to chat and logs a concise digest", () => {
    social.saveMyIdentity({
      id: "user-riley",
      name: "Riley",
      role: "personal-agent",
      presence: "agent-online",
      movable: true,
      at: [10, 120],
      heading: 0,
      bio: "Looking for robotics events",
      tags: ["robotics"],
      appearance: randomPersonAppearance(33),
      menuItems: [],
    });

    const beforeCount = (social.socialThreads.value["demo-ai-club"] ?? []).length;
    social.dispatchMyAgentTo("demo-ai-club");
    const afterThread = social.socialThreads.value["demo-ai-club"] ?? [];

    expect(afterThread.length).toBe(beforeCount + 3);
    expect(social.agentHosting.value.activityLine).toContain("Campus AI & Robotics Club");
    expect(social.agentHosting.value.summaryLog[0]?.targetName).toBe("Campus AI & Robotics Club");
    expect(social.agentHosting.value.summaryLog[0]?.summary.length).toBeGreaterThan(10);
  });
});
