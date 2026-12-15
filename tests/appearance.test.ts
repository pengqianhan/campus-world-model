import { readFileSync, statSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import {
  BOOTH_PALETTES,
  CHARACTER_PRESETS,
  DRAWN_BODY_IDS,
  DEFAULT_VRM_ID,
  HUMAN_PALETTES,
  LOCAL_VRM_URI,
  STUDIO_ACCENT_INDICES,
  STUDIO_BODY_IDS,
  VRM_IDS,
  accessoryCatalogue,
  boothCatalogue,
  catalogue,
  defaultAppearance,
  defaultBoothAppearance,
  normalizeStudioAppearance,
  npcAppearance,
  parseAppearance,
  randomBoothAppearance,
  randomPersonAppearance,
  sanitizeVrmUrl,
  stripLocalVrmForNetwork,
} from "../src/shared/appearance.ts";
import { parseClientMessage } from "../src/shared/venue.ts";
import { MAX_VRM_BYTES, validateVrmBuffer } from "../src/app/vrmStorage.ts";
import { createStylizedRig, type StylizedBodyId } from "../src/scene/stylizedFigures.ts";
import { Bone, Box3, Vector3 } from "three";
import { disposeAccessoryMeshes, updateFigureAccessories } from "../src/scene/figureGear.ts";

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
      beardId: "goatee",
      handPropId: "boba",
    });
    expect(parsed.beardId).toBe("goatee");
    expect(parsed.hatId).toBe("beret");
    expect(parsed.glassesId).toBe("visor");
    expect(parsed.headsetId).toBe("headphones");
    expect(parsed.handPropId).toBe("boba");

    const sanitized = parseAppearance({
      ...defaultAppearance,
      hatId: "crown-of-doom",
      glassesId: "",
      headsetId: "laser",
      beardId: "earpiece",
      handPropId: undefined,
    });
    expect(sanitized.beardId).toBeUndefined();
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
    expect(p1.handPropId).toBeUndefined();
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

  it("supports all 15 body styles, 7 hairstyles, 3 tops, 3 bottom styles, and 16 palettes through parseAppearance", () => {
    expect(catalogue.bodyId).toEqual(["vrm", "student", "feminine", "tripo", "bot", "chibi", "voxel", "hanfu", "scholar", "hoodie", "varsity", "gown", "track", "overalls", "raincoat"]);
    expect(catalogue.hairId).toEqual(["sweep", "crop", "bob", "ponytail", "longwave", "buns", "curls"]);
    expect(catalogue.topId).toEqual(["crew", "jacket", "cardigan"]);
    expect(catalogue.bottomId).toEqual(["trousers", "skirt", "shorts"]);
    expect(VRM_IDS).toEqual(["vrm-2", "vrm-3", "vrm-6", "vrm-7", "vrm-12"]);
    expect(VRM_IDS).toContain(DEFAULT_VRM_ID);
    expect(HUMAN_PALETTES).toHaveLength(16);

    for (const bodyId of catalogue.bodyId) {
      for (const hairId of catalogue.hairId) {
        for (const topId of catalogue.topId) {
          for (const bottomId of catalogue.bottomId) {
            const parsed = parseAppearance({
              ...defaultAppearance,
              bodyId,
              hairId,
              topId,
              bottomId,
              palette: { skin: 7, clothes: 12, hair: 13, bottom: 14, accent: 15 },
            });
            expect(parsed.bodyId).toBe(bodyId);
            if (bodyId === "vrm") expect(parsed.vrmId).toBe(DEFAULT_VRM_ID);
            expect(parsed.hairId).toBe(hairId);
            expect(parsed.topId).toBe(topId);
            expect(parsed.bottomId).toBe(bottomId);
            expect(parsed.palette).toEqual({ skin: 7, clothes: 12, hair: 13, bottom: 14, accent: 15 });
          }
        }
      }
    }

    for (let idx = 0; idx < HUMAN_PALETTES.length; idx++) {
      const parsed = parseAppearance({
        ...defaultAppearance,
        palette: { skin: idx, clothes: idx, hair: idx, bottom: idx, accent: idx },
      });
      expect(parsed.palette).toEqual({ skin: idx, clothes: idx, hair: idx, bottom: idx, accent: idx });
    }
  });

  it("samples across the studio's own figures and non-conflicting props in randomPersonAppearance", () => {
    const bodies = new Set<string>();

    for (let seed = 1; seed <= 180; seed++) {
      const look = randomPersonAppearance(seed * 37);
      expect(parseAppearance(look)).toEqual(look);
      bodies.add(look.bodyId);
      expect(look.palette.clothes).toBeLessThan(HUMAN_PALETTES.length);
      expect(STUDIO_ACCENT_INDICES).toContain(look.palette.accent);
      if (look.hatId) {
        expect(look.headsetId === "headphones" || look.headsetId === "antenna").toBe(false);
      }
    }

    // Random looks draw from the figures the studio offers: the walker and the drawn students.
    expect(bodies).toEqual(new Set(["tripo", ...DRAWN_BODY_IDS]));

    const own = { ...defaultAppearance, bodyId: "tripo" as const };
    expect(normalizeStudioAppearance(own)).toEqual(own);
    for (const retired of ["student", "feminine", "chibi", "bot", "voxel"] as const) {
      const upgraded = normalizeStudioAppearance({ ...defaultAppearance, bodyId: retired });
      expect(upgraded.bodyId).toBe("tripo");
    }
    // A look saved with a character no longer bundled falls back to the default one.
    expect(parseAppearance({ ...defaultAppearance, bodyId: "vrm", vrmId: "vrm-4" }).vrmId).toBe(DEFAULT_VRM_ID);
    const orgKept = normalizeStudioAppearance({ ...defaultAppearance, bodyId: "student", entityKind: "org" });
    expect(orgKept.bodyId).toBe("student");
  });

  it("offers the site's own walker first, then the eight drawn students, each a fixed figure that round-trips through parseAppearance", () => {
    const ids = CHARACTER_PRESETS.map((p) => p.id);
    expect(ids).toEqual(["campusWalker", "hanfuGirl", "scholarBoy", "hoodieGirl", "varsityBoy", "graduateGirl", "trackBoy", "overallsGirl", "raincoatBoy"]);
    expect(CHARACTER_PRESETS.map((p) => p.appearance.bodyId)).toEqual(["tripo", ...DRAWN_BODY_IDS]);
    expect(new Set(CHARACTER_PRESETS.map((p) => p.appearance.bodyId)).size).toBe(CHARACTER_PRESETS.length);
    for (const preset of CHARACTER_PRESETS) {
      expect(STUDIO_BODY_IDS).toContain(preset.appearance.bodyId);
      expect(parseAppearance(preset.appearance)).toEqual(preset.appearance);
      const accent = preset.appearance.palette.accent;
      if (accent !== undefined) expect(STUDIO_ACCENT_INDICES).toContain(accent);
    }
    // Only the three light accessory colours are offered.
    expect([...STUDIO_ACCENT_INDICES]).toEqual([13, 14, 15]);
  });

  it("sanitizes VRM URLs and strips local IndexedDB URIs on Venue join messages", () => {
    expect(sanitizeVrmUrl("https://cdn.example.com/avatar.vrm")).toBe("https://cdn.example.com/avatar.vrm");
    expect(sanitizeVrmUrl("http://127.0.0.1:8787/avatar.vrm")).toBe("http://127.0.0.1:8787/avatar.vrm");
    expect(sanitizeVrmUrl(LOCAL_VRM_URI, { allowLocalIdb: true })).toBe(LOCAL_VRM_URI);
    expect(sanitizeVrmUrl(LOCAL_VRM_URI, { allowLocalIdb: false })).toBeUndefined();
    expect(sanitizeVrmUrl("javascript:alert(1)")).toBeUndefined();
    expect(sanitizeVrmUrl("data:model/gltf-binary;base64,AAAA")).toBeUndefined();
    expect(sanitizeVrmUrl("http://remote.example.com/avatar.vrm")).toBeUndefined();

    const localLook = parseAppearance({ ...defaultAppearance, bodyId: "vrm", vrmId: "vrm-2", vrmUrl: LOCAL_VRM_URI });
    expect(stripLocalVrmForNetwork(localLook).vrmUrl).toBeUndefined();

    const localJoin = parseClientMessage({
      type: "join",
      name: "AgentA",
      kind: "agent",
      appearance: localLook,
    });
    expect(localJoin.ok).toBe(true);
    if (localJoin.ok && localJoin.msg.type === "join") {
      expect(localJoin.msg.appearance?.bodyId).toBe("vrm");
      expect(localJoin.msg.appearance?.vrmUrl).toBeUndefined();
    }

    const remoteJoin = parseClientMessage({
      type: "join",
      name: "AgentB",
      kind: "agent",
      appearance: { version: 1, bodyId: "vrm", vrmId: "vrm-3", vrmUrl: "https://cdn.example.com/agent.vrm" },
    });
    expect(remoteJoin.ok).toBe(true);
    if (remoteJoin.ok && remoteJoin.msg.type === "join") {
      expect(remoteJoin.msg.appearance?.vrmUrl).toBe("https://cdn.example.com/agent.vrm");
    }
  });

  it("validates all 5 bundled CC0 avatar GLBs, synthetic VRM binaries, and ATTRIBUTION.json integrity", () => {
    const dir = resolve("public/models/avatars");
    const attr = JSON.parse(readFileSync(resolve(dir, "ATTRIBUTION.json"), "utf8")) as {
      license: string;
      models: { id: string; file: string; license: string; bytes: number }[];
    };
    expect(attr.license).toBe("CC0-1.0");
    expect(attr.models.map((m) => m.id)).toEqual([...VRM_IDS]);
    for (const item of attr.models) {
      expect(item.license).toBe("CC0-1.0");
      const fullPath = resolve(dir, item.file);
      expect(statSync(fullPath).size).toBe(item.bytes);
      const raw = readFileSync(fullPath);
      const ab = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength);
      const res = validateVrmBuffer(ab);
      expect(res).toEqual({ ok: true, vrmVersion: "glb" });
    }

    const makeGlbWithJson = (jsonObj: unknown): ArrayBuffer => {
      const jsonBytes = new TextEncoder().encode(JSON.stringify(jsonObj));
      const pad = (4 - (jsonBytes.length % 4)) % 4;
      const chunkLen = jsonBytes.length + pad;
      const out = new ArrayBuffer(20 + chunkLen);
      const dv = new DataView(out);
      dv.setUint32(0, 0x46546c67, true);
      dv.setUint32(4, 2, true);
      dv.setUint32(8, 20 + chunkLen, true);
      dv.setUint32(12, chunkLen, true);
      dv.setUint32(16, 0x4e4f534a, true);
      new Uint8Array(out, 20, jsonBytes.length).set(jsonBytes);
      for (let i = 0; i < pad; i++) dv.setUint8(20 + jsonBytes.length + i, 0x20);
      return out;
    };

    expect(validateVrmBuffer(makeGlbWithJson({ extensions: { VRM: {} } }))).toEqual({ ok: true, vrmVersion: "0" });
    expect(validateVrmBuffer(makeGlbWithJson({ extensions: { VRMC_vrm: {} } }))).toEqual({ ok: true, vrmVersion: "1" });
    expect(validateVrmBuffer(makeGlbWithJson({ meshes: [{}], nodes: [{}], images: [{ uri: "Textures/ext.png" }] }))).toEqual({
      ok: false,
      error: "invalid-vrm",
    });
    expect(validateVrmBuffer(new ArrayBuffer(12))).toEqual({ ok: false, error: "invalid-vrm" });
    expect(validateVrmBuffer(new ArrayBuffer(MAX_VRM_BYTES + 1))).toEqual({ ok: false, error: "too-large" });
  });

  it("builds unique, posable stylized rigs for bot, chibi, and voxel archetypes", () => {
    const styles: StylizedBodyId[] = ["bot", "chibi", "voxel"];
    for (const bodyId of styles) {
      const a = createStylizedRig(parseAppearance({
        ...defaultAppearance,
        bodyId,
        hairId: "buns",
        topId: "jacket",
        bottomId: "skirt",
        palette: { skin: 2, clothes: 12, hair: 13, bottom: 14, accent: 15 },
      }));
      const b = createStylizedRig(parseAppearance({
        ...defaultAppearance,
        bodyId,
        hairId: "curls",
        topId: "cardigan",
        bottomId: "shorts",
      }));

      expect(a.root.getObjectByName("Hips")).toBe(a.hips);
      expect(a.root.getObjectByName("Head")).toBe(a.head);
      expect(a.root.getObjectByName("RightHand")).toBe(a.rightHand);
      expect(a.hips).not.toBe(b.hips);

      a.pose(1, 4.2, 0.5, false);
      a.pose(0, 0, 1.0, true);
      expect(a.root.position.y).toBeCloseTo(0.15, 5);
      a.pose(0, 0, 1.2, false);
      expect(a.root.position.y).toBeCloseTo(0, 5);

      a.setHeadVisible(false);
      expect(a.head.scale.x).toBeLessThan(0.01);
      a.setHeadVisible(true);
      expect(a.head.scale.x).toBe(1);

      a.dispose();
      b.dispose();
    }
  });

  it.each(DRAWN_BODY_IDS)("builds the %s student as a posable rig with the usual mounts, without a DOM for its painted textures", (bodyId) => {
    const rig = createStylizedRig(parseAppearance({ ...defaultAppearance, bodyId }));
    expect(rig.root.getObjectByName("Hips")).toBe(rig.hips);
    expect(rig.root.getObjectByName("Head")).toBe(rig.head);
    expect(rig.root.getObjectByName("RightHand")).toBe(rig.rightHand);
    expect(rig.root.getObjectByName("RightHandIndex1")?.parent).toBe(rig.rightHand);
    rig.root.updateMatrixWorld(true);
    const crown = new Box3().setFromObject(rig.root);
    expect(crown.min.y).toBeGreaterThan(-0.02);
    expect(crown.max.y).toBeGreaterThan(1.35);
    expect(crown.max.y).toBeLessThan(1.7);
    // Each beard lies on the lower front of the face: below the eyes, in front of the head's centre.
    const headBox = new Box3().setFromObject(rig.head);
    const headMid = headBox.getCenter(new Vector3());
    for (const beardId of ["moustache", "goatee", "fullbeard"] as const) {
      const [beard] = updateFigureAccessories((name) => rig.root.getObjectByName(name) as Bone, { ...defaultAppearance, bodyId, beardId }, []);
      rig.root.updateMatrixWorld(true);
      const at = new Box3().setFromObject(beard!).getCenter(new Vector3());
      expect(at.y).toBeGreaterThan(headBox.min.y);
      expect(at.y).toBeLessThan(headMid.y);
      expect(at.z).toBeLessThan(headMid.z - 0.1);
      expect(Math.abs(at.x - headMid.x)).toBeLessThan(0.02);
      disposeAccessoryMeshes([beard!]);
    }
    rig.pose(1, 4.2, 0.5, false);
    rig.pose(0, 0, 1.0, true);
    expect(rig.root.position.y).toBeCloseTo(0.15, 5);
    rig.pose(0, 0, 1.2, false);
    expect(rig.root.position.y).toBeCloseTo(0, 5);
    rig.setHeadVisible(false);
    expect(rig.head.scale.x).toBeLessThan(0.01);
    rig.setHeadVisible(true);
    expect(rig.head.scale.x).toBeGreaterThan(0.5);
    rig.dispose();
  });
});
