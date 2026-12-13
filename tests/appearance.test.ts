import { describe, expect, it } from "vitest";
import {
  BOOTH_PALETTES,
  HUMAN_PALETTES,
  accessoryCatalogue,
  boothCatalogue,
  defaultAppearance,
  defaultBoothAppearance,
  npcAppearance,
  parseAppearance,
  randomBoothAppearance,
  randomPersonAppearance,
} from "../src/shared/appearance.ts";

describe("local appearance v1", () => {
  it("keeps an empty backpack slot and valid colours through JSON", () => {
    const look = { ...defaultAppearance, backId: "", palette: { skin: 2, clothes: 4 } };
    expect(parseAppearance(JSON.parse(JSON.stringify(look)))).toEqual(look);
  });
  it("defaults retired or hostile IDs per slot and rejects unsupported versions", () => {
    expect(parseAppearance({ ...defaultAppearance, topId: "retired", hairId: "crop", shoesId: "https://example.invalid/mesh",
      palette: { skin: -1, clothes: 1.5 } })).toEqual({ ...defaultAppearance, hairId: "crop" });
    expect(parseAppearance({ version: 2, backId: "" })).toEqual(defaultAppearance);
    expect(parseAppearance(null)).toEqual(defaultAppearance);
  });
  it("produces independent, stable role choices", () => {
    const a = npcAppearance(3, 1, false);
    const b = npcAppearance(2, 2, true);
    expect(a.topId).not.toBe(b.topId);
    a.palette.skin = 4;
    expect(b.palette.skin).toBe(2);
    expect(npcAppearance(3, 1, false).palette.skin).toBe(1);
  });

  it("preserves valid accessories and drops invalid or empty accessory slots", () => {
    const parsed = parseAppearance({
      ...defaultAppearance,
      hatId: "beret",
      glassesId: "visor",
      headsetId: "headphones",
      handPropId: "boba",
    });
    expect(parsed.hatId).toBe("beret");
    expect(parsed.glassesId).toBe("visor");
    expect(parsed.headsetId).toBe("headphones");
    expect(parsed.handPropId).toBe("boba");

    const sanitized = parseAppearance({
      ...defaultAppearance,
      hatId: "crown-of-doom",
      glassesId: "",
      headsetId: "laser",
      handPropId: undefined,
    });
    expect(sanitized.hatId).toBeUndefined();
    expect(sanitized.glassesId).toBeUndefined();
    expect(sanitized.headsetId).toBeUndefined();
    expect(sanitized.handPropId).toBeUndefined();
  });

  it("supports independent palette channels (hair, bottom, accent) and rejects out-of-range values", () => {
    const parsed = parseAppearance({
      ...defaultAppearance,
      palette: { skin: 1, clothes: 2, hair: 3, bottom: 4, accent: 5 },
    });
    expect(parsed.palette).toEqual({ skin: 1, clothes: 2, hair: 3, bottom: 4, accent: 5 });

    const sanitized = parseAppearance({
      ...defaultAppearance,
      palette: { skin: 0, clothes: 1, hair: -1, bottom: HUMAN_PALETTES.length, accent: 2.5 },
    });
    expect(sanitized.palette).toEqual({ skin: 0, clothes: 1 });
  });

  it("parses entityKind 'org' and sanitizes booth sub-appearance", () => {
    const validBooth = parseAppearance({
      ...defaultAppearance,
      entityKind: "org",
      booth: {
        structureId: "tent",
        awningId: "arch",
        emblemId: "club",
        primaryColor: 3,
        secondaryColor: 7,
        hasClerk: false,
      },
    });
    expect(validBooth.entityKind).toBe("org");
    expect(validBooth.booth).toEqual({
      structureId: "tent",
      awningId: "arch",
      emblemId: "club",
      primaryColor: 3,
      secondaryColor: 7,
      hasClerk: false,
    });

    const fallbackBooth = parseAppearance({
      ...defaultAppearance,
      entityKind: "org",
      booth: {
        structureId: "castle",
        awningId: "invalid",
        emblemId: "nope",
        primaryColor: 999,
        secondaryColor: -4,
      },
    });
    expect(fallbackBooth.entityKind).toBe("org");
    expect(fallbackBooth.booth).toEqual(defaultBoothAppearance);
  });

  it("generates deterministic, valid combinatorial person appearances", () => {
    const p1 = randomPersonAppearance(42);
    const p1Again = randomPersonAppearance(42);
    const p2 = randomPersonAppearance(999);
    expect(p1).toEqual(p1Again);
    expect(p1.entityKind).toBe("person");
    expect(parseAppearance(p1)).toEqual(p1);
    expect(p1).not.toEqual(p2);
    if (p1.hatId) expect(accessoryCatalogue.hatId).toContain(p1.hatId);
    if (p1.glassesId) expect(accessoryCatalogue.glassesId).toContain(p1.glassesId);
    if (p1.headsetId) expect(accessoryCatalogue.headsetId).toContain(p1.headsetId);
    if (p1.handPropId) expect(accessoryCatalogue.handPropId).toContain(p1.handPropId);
  });

  it("generates deterministic, valid stationary booth appearances", () => {
    const b1 = randomBoothAppearance(77);
    const b1Again = randomBoothAppearance(77);
    const b2 = randomBoothAppearance(888);
    expect(b1).toEqual(b1Again);
    expect(b1.entityKind).toBe("org");
    expect(b1.booth).toBeDefined();
    expect(boothCatalogue.structureId).toContain(b1.booth!.structureId);
    expect(boothCatalogue.awningId).toContain(b1.booth!.awningId);
    expect(boothCatalogue.emblemId).toContain(b1.booth!.emblemId);
    expect(b1.booth!.primaryColor).toBeGreaterThanOrEqual(0);
    expect(b1.booth!.primaryColor).toBeLessThan(BOOTH_PALETTES.length);
    expect(b1.booth!.secondaryColor).toBeGreaterThanOrEqual(0);
    expect(b1.booth!.secondaryColor).toBeLessThan(BOOTH_PALETTES.length);
    expect(typeof b1.booth!.hasClerk).toBe("boolean");
    expect(parseAppearance(b1)).toEqual(b1);
    expect(b1.booth).not.toEqual(b2.booth);
  });
});
