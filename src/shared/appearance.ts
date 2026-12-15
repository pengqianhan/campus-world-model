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

export interface BoothPalette {
  id: string;
  primary: string;
  secondary: string;
  trim: string;
}

/** 16 non-university palettes: 8 students, 1 barista, 1 food-vendor, 2 Campus Security, 4 fashion/pastel styles. */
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
  // 12-15: Vibrant fashion & pastel palettes
  { skin: "#e2b698", hair: "#d8ae5e", brows: "#9c7b3e", top: "#e06c88", bottom: "#2c3242", shoes: "#f3eee8", sole: "#dad5ca", pack: "#e8b89a" },
  { skin: "#d9b092", hair: "#c2c8da", brows: "#7b8094", top: "#7c5cc4", bottom: "#252636", shoes: "#ecebf2", sole: "#d8d8e4", pack: "#b494e8" },
  { skin: "#ca936c", hair: "#5c3928", brows: "#462b1e", top: "#38a895", bottom: "#27313d", shoes: "#f1efe9", sole: "#d5e8e2", pack: "#5ed4c6" },
  { skin: "#edd0b6", hair: "#a2462d", brows: "#7a3421", top: "#e3c384", bottom: "#38323e", shoes: "#3b3540", sole: "#efe8dc", pack: "#f0a858" },
];

/** 12 neutral, vibrant non-university storefront/booth palettes. */
export const BOOTH_PALETTES: readonly BoothPalette[] = [
  { id: "milk-tea", primary: "#f2dfcc", secondary: "#c87a4b", trim: "#5b3b28" },
  { id: "matcha", primary: "#ddebd8", secondary: "#4f8b67", trim: "#2d4c3b" },
  { id: "taro", primary: "#ebe3f5", secondary: "#8468ad", trim: "#463761" },
  { id: "peach", primary: "#fbe3d9", secondary: "#d86b52", trim: "#6e3226" },
  { id: "sky", primary: "#e0edf4", secondary: "#4881a8", trim: "#25455c" },
  { id: "espresso", primary: "#e9dfd5", secondary: "#6b4c39", trim: "#332219" },
  { id: "citrus", primary: "#fbf0d2", secondary: "#d98926", trim: "#6b4312" },
  { id: "teal-lab", primary: "#dcf2ef", secondary: "#1e8880", trim: "#134e4a" },
  { id: "berry", primary: "#f6dfe8", secondary: "#b84f73", trim: "#5c2539" },
  { id: "mint", primary: "#e2f5eb", secondary: "#39966f", trim: "#1c4d39" },
  { id: "oat", primary: "#f0ece1", secondary: "#8c7a62", trim: "#453b2e" },
  { id: "slate", primary: "#e5e9ee", secondary: "#495a6b", trim: "#242f3a" },
];

/** The bundled CC0 characters kept from the original twelve; their files keep their first numbers. */
export const VRM_IDS = ["vrm-2", "vrm-3", "vrm-6", "vrm-7", "vrm-12"] as const;
export type VrmId = (typeof VRM_IDS)[number];
/** The bundled character a VRM look falls back to when it names none, or one no longer bundled. */
export const DEFAULT_VRM_ID: VrmId = "vrm-2";

/** URI marker referencing a user-uploaded .vrm binary stored locally in IndexedDB. */
export const LOCAL_VRM_URI = "idb://custom-avatar" as const;

/** Body styles selectable in Appearance Studio: 5 curated CC0 rigs and custom VRM/GLB, the site's own Tripo walker, and four students drawn from code (two in ancient costume, two in modern clothes). */
export const STUDIO_BODY_IDS = ["vrm", "tripo", "hanfu", "scholar", "hoodie", "varsity"] as const;
export type StudioBodyId = (typeof STUDIO_BODY_IDS)[number];

/** Eight distinct accessory colour palette indices (excludes duplicate skin/uniform swatches). */
export const STUDIO_ACCENT_INDICES = [0, 3, 6, 12, 13, 14, 15, 2] as const;

export const catalogue = {
  bodyId: ["vrm", "student", "feminine", "tripo", "bot", "chibi", "voxel", "hanfu", "scholar", "hoodie", "varsity"],
  hairId: ["sweep", "crop", "bob", "ponytail", "longwave", "buns", "curls"],
  topId: ["crew", "jacket", "cardigan"],
  bottomId: ["trousers", "skirt", "shorts"],
  shoesId: ["sneakers"],
  backId: ["pack", ""],
} as const;

export const accessoryCatalogue = {
  hatId: ["", "cap", "beanie", "sunhat", "gradcap", "beret"],
  glassesId: ["", "round", "square", "sunglasses", "visor"],
  headsetId: ["", "headphones", "earpiece", "antenna"],
  handPropId: ["", "boba", "coffee", "laptop", "book", "clipboard"],
} as const;

export const boothCatalogue = {
  structureId: ["kiosk", "cart", "tent", "counter"],
  awningId: ["striped", "scalloped", "flat", "arch"],
  emblemId: ["boba", "coffee", "book", "club", "info", "megaphone"],
} as const;

export type HatId = (typeof accessoryCatalogue.hatId)[number];
export type GlassesId = (typeof accessoryCatalogue.glassesId)[number];
export type HeadsetId = (typeof accessoryCatalogue.headsetId)[number];
export type HandPropId = (typeof accessoryCatalogue.handPropId)[number];

export type BoothStructureId = (typeof boothCatalogue.structureId)[number];
export type BoothAwningId = (typeof boothCatalogue.awningId)[number];
export type BoothEmblemId = (typeof boothCatalogue.emblemId)[number];

export interface BoothAppearance {
  structureId: BoothStructureId;
  awningId: BoothAwningId;
  emblemId: BoothEmblemId;
  primaryColor: number;
  secondaryColor: number;
  hasClerk: boolean;
}

export const defaultBoothAppearance: BoothAppearance = {
  structureId: "kiosk",
  awningId: "striped",
  emblemId: "boba",
  primaryColor: 0,
  secondaryColor: 1,
  hasClerk: true,
};

export interface AppearancePalette {
  skin: number;
  clothes: number;
  hair?: number;
  bottom?: number;
  accent?: number;
}

export type Appearance = { [K in keyof typeof catalogue]: (typeof catalogue)[K][number] } & {
  version: 1;
  palette: AppearancePalette;
  vrmId?: VrmId;
  vrmUrl?: string;
  hatId?: HatId;
  glassesId?: GlassesId;
  headsetId?: HeadsetId;
  handPropId?: HandPropId;
  entityKind?: "person" | "org";
  booth?: BoothAppearance;
};

export const defaultAppearance: Appearance = {
  version: 1,
  bodyId: "student",
  hairId: "sweep",
  topId: "crew",
  bottomId: "trousers",
  shoesId: "sneakers",
  backId: "pack",
  palette: { skin: 0, clothes: 0 },
};

export interface CharacterPreset {
  id: string;
  appearance: Appearance;
}

/** A VRM starter look: sneakers, no back item, every palette slot set, a person. */
function preset(
  id: string,
  vrmId: VrmId,
  hairId: Appearance["hairId"],
  topId: Appearance["topId"],
  bottomId: Appearance["bottomId"],
  [skin, clothes, hair, bottom, accent]: [number, number, number, number, number],
): CharacterPreset {
  return {
    id,
    appearance: {
      version: 1,
      bodyId: "vrm",
      vrmId,
      hairId,
      topId,
      bottomId,
      shoesId: "sneakers",
      backId: "",
      palette: { skin, clothes, hair, bottom, accent },
      entityKind: "person",
    },
  };
}

/** 5 curated CC0 starter characters (3 Kenney chibi figurines, a Quaternius robot and a Quaternius modern cartoon character), then the site's own walker. */
export const CHARACTER_PRESETS: readonly CharacterPreset[] = [
  preset("bobaGirl", "vrm-2", "ponytail", "jacket", "skirt", [5, 12, 3, 5, 12]),
  preset("artGirl", "vrm-3", "longwave", "cardigan", "skirt", [2, 15, 5, 3, 15]),
  preset("voxelMaker", "vrm-6", "curls", "jacket", "shorts", [2, 14, 4, 0, 15]),
  preset("cyberBot", "vrm-7", "crop", "jacket", "trousers", [1, 14, 1, 1, 14]),
  preset("sunnyScholar", "vrm-12", "sweep", "crew", "shorts", [0, 7, 1, 2, 7]),
  // The site's own walker (models/walker-tripo.glb, the visitor's figure before the CC0 rigs), kept as a choice; the CC0 characters stay first.
  { id: "campusWalker", appearance: { ...defaultAppearance, bodyId: "tripo", backId: "", entityKind: "person" } },
  // Four original students drawn from code (src/scene/chibiStudents.ts), fixed designs like the walker:
  // two in ancient costume, two in modern clothes.
  { id: "hanfuGirl", appearance: { ...defaultAppearance, bodyId: "hanfu", backId: "", entityKind: "person" } },
  { id: "scholarBoy", appearance: { ...defaultAppearance, bodyId: "scholar", backId: "", entityKind: "person" } },
  { id: "hoodieGirl", appearance: { ...defaultAppearance, bodyId: "hoodie", backId: "", entityKind: "person" } },
  { id: "varsityBoy", appearance: { ...defaultAppearance, bodyId: "varsity", backId: "", entityKind: "person" } },
];

function validColor(n: unknown, max: number, fallback = 0): number {
  return typeof n === "number" && Number.isInteger(n) && n >= 0 && n < max ? n : fallback;
}

export function parseBoothAppearance(input: unknown): BoothAppearance {
  const obj = input && typeof input === "object" ? (input as Partial<BoothAppearance>) : {};
  function id<K extends keyof typeof boothCatalogue>(k: K): BoothAppearance[K] {
    return (boothCatalogue[k] as readonly unknown[]).includes(obj[k]) ? obj[k]! : defaultBoothAppearance[k];
  }
  return {
    structureId: id("structureId"),
    awningId: id("awningId"),
    emblemId: id("emblemId"),
    primaryColor: validColor(obj.primaryColor, BOOTH_PALETTES.length, defaultBoothAppearance.primaryColor),
    secondaryColor: validColor(obj.secondaryColor, BOOTH_PALETTES.length, defaultBoothAppearance.secondaryColor),
    hasClerk: typeof obj.hasClerk === "boolean" ? obj.hasClerk : defaultBoothAppearance.hasClerk,
  };
}

const VRM_URL_CTRL_RE = /[\x00-\x1f\x7f]/;

/** Validates a custom `.vrm` URL: allows `idb://custom-avatar` locally, `https://`, or loopback `http://`. */
export function sanitizeVrmUrl(input: unknown, opts?: { allowLocalIdb?: boolean }): string | undefined {
  if (typeof input !== "string") return undefined;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 512 || VRM_URL_CTRL_RE.test(trimmed)) return undefined;
  if (trimmed === LOCAL_VRM_URI) {
    return opts?.allowLocalIdb === false ? undefined : LOCAL_VRM_URI;
  }
  try {
    const url = new URL(trimmed);
    if (url.username || url.password) return undefined;
    const host = url.hostname.toLowerCase();
    const isLoopback = host === "localhost" || host === "127.0.0.1";
    if (url.protocol === "https:" || (url.protocol === "http:" && isLoopback)) {
      return url.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

/** Strips browser-local `idb://custom-avatar` URIs before broadcasting appearance over Venue. */
export function stripLocalVrmForNetwork(look: Appearance): Appearance {
  if (!look.vrmUrl) return look;
  const networkUrl = sanitizeVrmUrl(look.vrmUrl, { allowLocalIdb: false });
  if (networkUrl) {
    return networkUrl === look.vrmUrl ? look : { ...look, vrmUrl: networkUrl };
  }
  const rest = { ...look };
  delete rest.vrmUrl;
  return rest;
}

export function parseAppearance(input: unknown): Appearance {
  const obj = input && typeof input === "object" ? (input as Partial<Appearance>) : {};
  const value = obj.version === 1 ? obj : {};
  function id<K extends keyof typeof catalogue>(k: K): Appearance[K] {
    return (catalogue[k] as readonly unknown[]).includes(value[k]) ? value[k]! : defaultAppearance[k];
  }
  function opt<K extends keyof typeof accessoryCatalogue>(k: K): (typeof accessoryCatalogue)[K][number] | undefined {
    const v = value[k];
    return v && (accessoryCatalogue[k] as readonly unknown[]).includes(v)
      ? (v as (typeof accessoryCatalogue)[K][number])
      : undefined;
  }

  const palette: AppearancePalette = {
    skin: validColor(value.palette?.skin, HUMAN_PALETTES.length),
    clothes: validColor(value.palette?.clothes, HUMAN_PALETTES.length),
  };
  for (const k of ["hair", "bottom", "accent"] as const) {
    const n = validColor(value.palette?.[k], HUMAN_PALETTES.length, -1);
    if (n >= 0) palette[k] = n;
  }

  const out: Appearance = {
    version: 1,
    bodyId: id("bodyId"),
    hairId: id("hairId"),
    topId: id("topId"),
    bottomId: id("bottomId"),
    shoesId: id("shoesId"),
    backId: id("backId"),
    palette,
  };

  const vrmId = (VRM_IDS as readonly unknown[]).includes(value.vrmId) ? (value.vrmId as VrmId) : undefined;
  if (out.bodyId === "vrm") {
    out.vrmId = vrmId ?? DEFAULT_VRM_ID;
  } else if (vrmId) {
    out.vrmId = vrmId;
  }
  const vrmUrl = sanitizeVrmUrl(value.vrmUrl, { allowLocalIdb: true });
  if (vrmUrl) out.vrmUrl = vrmUrl;

  for (const k of ["hatId", "glassesId", "headsetId", "handPropId"] as const) {
    const v = opt(k);
    if (v) (out as Record<typeof k, string>)[k] = v;
  }

  if (value.entityKind === "org") {
    out.entityKind = "org";
    out.booth = parseBoothAppearance(value.booth);
  } else if (value.entityKind === "person") {
    out.entityKind = "person";
  }

  return out;
}

/** Upgrades retired body styles to CC0 default and strips retired Studio hand props. */
export function normalizeStudioAppearance(a: Appearance): Appearance {
  const { handPropId: _retiredProp, ...rest } = a;
  if (rest.entityKind !== "org" && !(STUDIO_BODY_IDS as readonly string[]).includes(rest.bodyId)) {
    return { ...rest, bodyId: "vrm", vrmId: rest.vrmId ?? DEFAULT_VRM_ID };
  }
  return rest;
}

export const appearanceKey = "campus.walker.appearance";
export function localAppearance(): Appearance {
  try {
    return normalizeStudioAppearance(parseAppearance(JSON.parse(localStorage.getItem(appearanceKey) ?? "null")));
  } catch {
    return normalizeStudioAppearance(parseAppearance(null));
  }
}

export function npcAppearance(style: number, palette: number, backpack: boolean): Appearance {
  const seed = Math.abs(Math.trunc(style));
  return {
    ...defaultAppearance,
    topId: seed % 2 ? "jacket" : "crew",
    hairId: seed % 3 ? "crop" : "sweep",
    backId: backpack ? "pack" : "",
    palette: { skin: palette, clothes: palette },
  };
}

function seededRand(seed: number): () => number {
  let s = (Math.abs(Math.trunc(seed)) || 1) % 2147483647;
  if (s <= 0) s = 1337;
  return () => {
    s = (s * 48271) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

/** Generates a varied combinatorial person/agent appearance (the bundled CC0 characters + non-conflicting props). */
export function randomPersonAppearance(seed = Math.floor(Math.random() * 1_000_000)): Appearance {
  const r = seededRand(seed);
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(r() * arr.length)]!;
  const hatId = r() < 0.45 ? pick(accessoryCatalogue.hatId) : "";
  const glassesId = r() < 0.45 ? pick(accessoryCatalogue.glassesId) : "";
  const rawHeadset = r() < 0.35 ? pick(accessoryCatalogue.headsetId) : "";
  // Avoid overlapping over-head headphones/antenna with a hat.
  const headsetId = hatId && (rawHeadset === "headphones" || rawHeadset === "antenna") ? "" : rawHeadset;
  const accentIdx = pick(STUDIO_ACCENT_INDICES);

  const out: Appearance = {
    version: 1,
    bodyId: "vrm",
    vrmId: pick(VRM_IDS),
    hairId: pick(catalogue.hairId),
    topId: pick(catalogue.topId),
    bottomId: pick(catalogue.bottomId),
    shoesId: "sneakers",
    backId: "",
    palette: {
      skin: Math.floor(r() * 8),
      clothes: Math.floor(r() * HUMAN_PALETTES.length),
      hair: Math.floor(r() * HUMAN_PALETTES.length),
      bottom: Math.floor(r() * HUMAN_PALETTES.length),
      accent: accentIdx,
    },
    entityKind: "person",
  };
  if (hatId) out.hatId = hatId;
  if (glassesId) out.glassesId = glassesId;
  if (headsetId) out.headsetId = headsetId;
  return out;
}

/** Generates a varied combinatorial stationary booth appearance for an organization or shop. */
export function randomBoothAppearance(seed = Math.floor(Math.random() * 1_000_000)): Appearance {
  const r = seededRand(seed);
  const pick = <T>(arr: readonly T[]): T => arr[Math.floor(r() * arr.length)]!;
  const person = randomPersonAppearance(seed + 97);
  const primaryColor = Math.floor(r() * BOOTH_PALETTES.length);
  const secondaryColor = Math.floor(r() * BOOTH_PALETTES.length);
  return {
    ...person,
    entityKind: "org",
    booth: {
      structureId: pick(boothCatalogue.structureId),
      awningId: pick(boothCatalogue.awningId),
      emblemId: pick(boothCatalogue.emblemId),
      primaryColor,
      secondaryColor,
      hasClerk: r() > 0.15,
    },
  };
}
