import { describe, expect, it } from "vitest";
import { defaultAppearance, npcAppearance, parseAppearance } from "../src/shared/appearance.ts";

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
});
