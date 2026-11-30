export interface HumanPalette {
  skin: string;
  hair: string;
  brows: string;
  top: string;
  bottom: string;
  shoes: string;
  sole: string;
  pack: string;
}

/** 12 realistic non-university palettes: 8 students, 1 barista, 1 food-vendor, 2 Campus Security. */
export const HUMAN_PALETTES: readonly HumanPalette[] = [
  { skin: "#ca9a71", hair: "#382d2b", brows: "#5c402c", top: "#52647f", bottom: "#756c62", shoes: "#37383b", sole: "#dad5ca", pack: "#445e56" },
  { skin: "#e0b38d", hair: "#5a3d28", brows: "#6b4b34", top: "#6b705c", bottom: "#2b2f36", shoes: "#d2cec4", sole: "#f0ede6", pack: "#3d4c41" },
  { skin: "#8d583b", hair: "#1a1412", brows: "#241b17", top: "#9e4d3b", bottom: "#262830", shoes: "#2c3038", sole: "#d8d4ca", pack: "#383e48" },
  { skin: "#d6a47e", hair: "#7a5838", brows: "#6e4e34", top: "#c79a63", bottom: "#2d3b4e", shoes: "#42464f", sole: "#e6e1d6", pack: "#4a5869" },
  { skin: "#ab724e", hair: "#211915", brows: "#2f231d", top: "#4f5661", bottom: "#3b352e", shoes: "#25282e", sole: "#cfc9be", pack: "#594a3c" },
  { skin: "#e4be9c", hair: "#3d2d22", brows: "#543e2f", top: "#733f4a", bottom: "#242830", shoes: "#3c4048", sole: "#e2ded5", pack: "#343b45" },
  { skin: "#72432b", hair: "#171210", brows: "#201916", top: "#3f6356", bottom: "#282c34", shoes: "#d0ccc2", sole: "#ece8e0", pack: "#2d453c" },
  { skin: "#cfa078", hair: "#594537", brows: "#634e3e", top: "#8c7a6b", bottom: "#2b323d", shoes: "#2c2f36", sole: "#d5d0c5", pack: "#454b54" },
  // 8: Barista
  { skin: "#c48d62", hair: "#2a1f18", brows: "#4a3628", top: "#4a372d", bottom: "#23252b", shoes: "#1e2024", sole: "#3a3d42", pack: "#3c322c" },
  // 9: Slice Co. food vendor
  { skin: "#d8a67d", hair: "#35261c", brows: "#4f392a", top: "#292c32", bottom: "#1e2126", shoes: "#191b1f", sole: "#30333a", pack: "#3b3f46" },
  // 10-11: Campus Security dark-navy uniform
  { skin: "#c89062", hair: "#241b15", brows: "#3d2e24", top: "#1a2538", bottom: "#141c29", shoes: "#16181c", sole: "#2a2e35", pack: "#1a2538" },
  { skin: "#915d3e", hair: "#181311", brows: "#221b18", top: "#1a2538", bottom: "#141c29", shoes: "#16181c", sole: "#2a2e35", pack: "#1a2538" },
];

export const catalogue = {
  bodyId: ["student"],
  hairId: ["sweep", "crop"],
  topId: ["crew", "jacket"],
  bottomId: ["trousers"],
  shoesId: ["sneakers"],
  backId: ["pack", ""],
} as const;
export type Appearance = { [K in keyof typeof catalogue]: typeof catalogue[K][number] } & {
  version: 1; palette: { skin: number; clothes: number };
};
export const defaultAppearance: Appearance = {
  version: 1, bodyId: "student", hairId: "sweep", topId: "crew", bottomId: "trousers",
  shoesId: "sneakers", backId: "pack", palette: { skin: 0, clothes: 0 },
};

export function parseAppearance(input: unknown): Appearance {
  const obj = input && typeof input === "object" ? input as Partial<Appearance> : {};
  const value = obj.version === 1 ? obj : {};
  function id<K extends keyof typeof catalogue>(k: K): Appearance[K] {
    return (catalogue[k] as readonly unknown[]).includes(value[k]) ? value[k]! : defaultAppearance[k];
  }
  function color(n: unknown) {
    return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < HUMAN_PALETTES.length ? n : 0;
  }
  return { version: 1, bodyId: id("bodyId"), hairId: id("hairId"), topId: id("topId"), bottomId: id("bottomId"),
    shoesId: id("shoesId"), backId: id("backId"), palette: { skin: color(value.palette?.skin), clothes: color(value.palette?.clothes) } };
}

export const appearanceKey = "campus.walker.appearance";
export function localAppearance(): Appearance {
  try { return parseAppearance(JSON.parse(localStorage.getItem(appearanceKey) ?? "null")); }
  catch { return parseAppearance(null); }
}

export function npcAppearance(style: number, palette: number, backpack: boolean): Appearance {
  const seed = Math.abs(Math.trunc(style));
  return { ...defaultAppearance, topId: seed % 2 ? "jacket" : "crew", hairId: seed % 3 ? "crop" : "sweep",
    backId: backpack ? "pack" : "", palette: { skin: palette, clothes: palette } };
}
