// Procedural, vertex-coloured modular accessories mounted to Figure bones.
import {
  Bone,
  BoxGeometry,
  BufferGeometry,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
} from "three";
import {
  type Appearance,
  type BeardId,
  type GlassesId,
  type HandPropId,
  type HatId,
  type HeadsetId,
} from "../shared/appearance.ts";
import { merged, paintCorners, paletteAt } from "./figureBuild.ts";

const solidGeoCache = new Map<string, BufferGeometry>();
const glowGeoCache = new Map<string, BufferGeometry>();

let sharedSolidMat: MeshLambertMaterial | undefined;
let sharedGlowMat: MeshBasicMaterial | undefined;

function solidMat(): MeshLambertMaterial {
  sharedSolidMat ??= new MeshLambertMaterial({ vertexColors: true });
  return sharedSolidMat;
}

function glowMat(): MeshBasicMaterial {
  sharedGlowMat ??= new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  return sharedGlowMat;
}

function accentColour(look: Appearance): string {
  return paletteAt(look.palette.accent, look.palette.clothes).pack;
}

function topColour(look: Appearance): string {
  return paletteAt(look.palette.clothes, 0).top;
}

/** The merged geometry `build` makes, made once per key in `cache`. */
function cachedGeo(cache: Map<string, BufferGeometry>, key: string, build: () => BufferGeometry[]): BufferGeometry {
  let g = cache.get(key);
  if (!g) {
    g = merged(build());
    cache.set(key, g);
  }
  return g;
}

function buildHatGeometry(id: Exclude<HatId, "">, accent: string, primary: string): BufferGeometry {
  return cachedGeo(solidGeoCache, `hat:${id}:${accent}:${primary}`, () => {
    switch (id) {
      case "cap": {
        const crown = new SphereGeometry(0.154, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.54);
        crown.scale(1, 0.88, 1.05);
        crown.translate(0, 0.205, 0.006);
        const button = new CylinderGeometry(0.014, 0.014, 0.012, 8);
        button.translate(0, 0.342, 0.006);
        const brim = new CylinderGeometry(0.148, 0.156, 0.012, 16, 1, false, -Math.PI * 0.36, Math.PI * 0.72);
        brim.rotateY(Math.PI);
        brim.scale(1, 1, 1.48);
        brim.rotateX(0.08);
        brim.translate(0, 0.212, -0.055);
        return [
          paintCorners(crown, accent),
          paintCorners(button, primary),
          paintCorners(brim, accent),
        ];
      }
      case "beanie": {
        const dome = new SphereGeometry(0.154, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.56);
        dome.scale(1, 0.98, 1.04);
        dome.translate(0, 0.205, 0.006);
        const cuff = new TorusGeometry(0.146, 0.024, 8, 18);
        cuff.rotateX(Math.PI / 2);
        cuff.scale(1, 1, 1.05);
        cuff.translate(0, 0.21, 0.006);
        const pom = new SphereGeometry(0.036, 10, 8);
        pom.translate(0, 0.37, 0.01);
        return [
          paintCorners(dome, accent),
          paintCorners(cuff, primary),
          paintCorners(pom, "#f1ede4"),
        ];
      }
      case "sunhat": {
        const brim = new CylinderGeometry(0.222, 0.228, 0.013, 20);
        brim.translate(0, 0.225, 0.005);
        const crown = new CylinderGeometry(0.118, 0.15, 0.095, 16);
        crown.translate(0, 0.278, 0.005);
        const ribbon = new CylinderGeometry(0.146, 0.153, 0.022, 16);
        ribbon.translate(0, 0.242, 0.005);
        return [
          paintCorners(brim, "#dfc492"),
          paintCorners(crown, "#e5cd9f"),
          paintCorners(ribbon, accent),
        ];
      }
      case "gradcap": {
        const skull = new CylinderGeometry(0.142, 0.152, 0.078, 16);
        skull.translate(0, 0.245, 0.005);
        const board = new BoxGeometry(0.32, 0.015, 0.32);
        board.rotateY(Math.PI * 0.25);
        board.rotateX(-0.04);
        board.translate(0, 0.295, 0.005);
        const button = new CylinderGeometry(0.015, 0.015, 0.014, 8);
        button.translate(0, 0.307, 0.005);
        const cord = new BoxGeometry(0.14, 0.008, 0.01);
        cord.translate(0.07, 0.305, 0.005);
        const tassel = new CylinderGeometry(0.01, 0.018, 0.095, 8);
        tassel.translate(0.142, 0.255, 0.005);
        return [
          paintCorners(skull, "#21252d"),
          paintCorners(board, "#262a33"),
          paintCorners(button, "#eab308"),
          paintCorners(cord, "#eab308"),
          paintCorners(tassel, "#eab308"),
        ];
      }
      case "beret": {
        const band = new CylinderGeometry(0.146, 0.148, 0.026, 16);
        band.translate(0, 0.215, 0.006);
        const puff = new SphereGeometry(0.168, 16, 10);
        puff.scale(1.06, 0.38, 1.08);
        puff.rotateZ(-0.2);
        puff.translate(0.018, 0.265, 0.008);
        const stem = new CylinderGeometry(0.008, 0.01, 0.025, 6);
        stem.rotateZ(-0.2);
        stem.translate(0.03, 0.328, 0.008);
        return [
          paintCorners(band, "#242730"),
          paintCorners(puff, accent),
          paintCorners(stem, "#242730"),
        ];
      }
    }
  });
}

function buildGlassesParts(
  id: Exclude<GlassesId, "">,
  accent: string,
): { solid: BufferGeometry; glow?: BufferGeometry } {
  const solid = cachedGeo(solidGeoCache, `glasses:solid:${id}:${accent}`, () => {
    const parts: BufferGeometry[] = [];
    const templeColor = "#242933";
    const addTemples = (y: number) => {
      for (const side of [-1, 1]) {
        const arm = new BoxGeometry(0.01, 0.01, 0.125);
        arm.translate(side * 0.112, y, -0.072);
        parts.push(paintCorners(arm, templeColor));
      }
    };
    switch (id) {
      case "round": {
        for (const side of [-1, 1]) {
          const rim = new TorusGeometry(0.034, 0.0055, 6, 14);
          rim.translate(side * 0.052, 0.145, -0.135);
          parts.push(paintCorners(rim, "#2b2f36"));
        }
        const bridge = new BoxGeometry(0.038, 0.008, 0.008);
        bridge.translate(0, 0.148, -0.135);
        parts.push(paintCorners(bridge, "#2b2f36"));
        addTemples(0.148);
        break;
      }
      case "square": {
        for (const side of [-1, 1]) {
          const cx = side * 0.054;
          const top = new BoxGeometry(0.068, 0.01, 0.012);
          top.translate(cx, 0.172, -0.135);
          const bot = new BoxGeometry(0.064, 0.01, 0.012);
          bot.translate(cx, 0.124, -0.135);
          const inner = new BoxGeometry(0.01, 0.056, 0.012);
          inner.translate(cx - side * 0.029, 0.148, -0.135);
          const outer = new BoxGeometry(0.01, 0.056, 0.012);
          outer.translate(cx + side * 0.029, 0.148, -0.135);
          parts.push(
            paintCorners(top, accent),
            paintCorners(bot, accent),
            paintCorners(inner, accent),
            paintCorners(outer, accent),
          );
        }
        const bridge = new BoxGeometry(0.044, 0.01, 0.012);
        bridge.translate(0, 0.158, -0.135);
        parts.push(paintCorners(bridge, accent));
        addTemples(0.156);
        break;
      }
      case "sunglasses": {
        for (const side of [-1, 1]) {
          const lens = new BoxGeometry(0.072, 0.046, 0.012);
          lens.translate(side * 0.054, 0.148, -0.136);
          parts.push(paintCorners(lens, "#161920"));
        }
        const brow = new BoxGeometry(0.215, 0.012, 0.014);
        brow.translate(0, 0.168, -0.136);
        parts.push(paintCorners(brow, "#282c34"));
        addTemples(0.162);
        break;
      }
      case "visor": {
        for (const side of [-1, 1]) {
          const pod = new BoxGeometry(0.02, 0.044, 0.068);
          pod.translate(side * 0.124, 0.148, -0.098);
          parts.push(paintCorners(pod, "#1e293b"));
        }
        const topRail = new BoxGeometry(0.228, 0.01, 0.02);
        topRail.translate(0, 0.172, -0.136);
        parts.push(paintCorners(topRail, "#1e293b"));
        break;
      }
    }
    return parts;
  });

  if (id === "visor") {
    const glow = cachedGeo(glowGeoCache, "glasses:glow:visor", () => {
      const band = new CylinderGeometry(0.138, 0.138, 0.044, 16, 1, false, -Math.PI * 0.34, Math.PI * 0.68);
      band.rotateY(Math.PI);
      band.translate(0, 0.148, -0.012);
      const front = new BoxGeometry(0.18, 0.04, 0.014);
      front.translate(0, 0.148, -0.142);
      return [paintCorners(band, "#2dd4bf"), paintCorners(front, "#5eead4")];
    });
    return { solid, glow };
  }
  return { solid };
}

const BEARD = "#3b2a22";

/** One flattened ellipsoid of beard: centre, radii, tilt about z (the face's forward axis). */
type Tuft = { at: [number, number, number]; r: [number, number, number]; tilt: number };

/**
 * Where a head wants a beard tuft drawn for a canonical one: a head whose face is not the
 * glasses-frame face (the round-headed students) sets this on its Head bone as `userData.beardFit`.
 * It returns the tuft's centre, a scale for its radii and the turn about y that lays it on the face.
 */
export type BeardFit = (at: [number, number, number]) => { at: [number, number, number]; scale: number; yaw: number };

/** The tufts of a beard in the glasses frame: eyes at y 0.148, the face front at z -0.135, the head's front towards -z. */
function beardTufts(id: Exclude<BeardId, "">): Tuft[] {
  const out: Tuft[] = [];
  const moustache = (thick: number): void => {
    for (const side of [-1, 1]) out.push({ at: [side * 0.026, 0.083, -0.137], r: [0.03, thick, 0.012], tilt: side * -0.28 });
  };
  switch (id) {
    case "moustache":
      moustache(0.011);
      break;
    case "goatee":
      moustache(0.008);
      out.push({ at: [0, 0.03, -0.128], r: [0.026, 0.03, 0.016], tilt: 0 });
      for (const side of [-1, 1]) out.push({ at: [side * 0.04, 0.058, -0.127], r: [0.007, 0.024, 0.008], tilt: side * 0.25 });
      break;
    case "fullbeard": {
      moustache(0.012);
      // Sideburn to sideburn round the jaw, fullest at the chin: overlapping tufts along the jawline.
      const jaw = [
        [0.108, 0.13, -0.065, 0.016],
        [0.104, 0.098, -0.085, 0.019],
        [0.09, 0.066, -0.104, 0.022],
        [0.066, 0.042, -0.119, 0.024],
        [0.034, 0.03, -0.127, 0.026],
        [0, 0.026, -0.129, 0.027],
      ] as const;
      for (let i = 0; i < jaw.length; i++) {
        for (const f of i < jaw.length - 1 ? [0, 0.5] : [0]) {
          const p = jaw[i]!, q = jaw[Math.min(i + 1, jaw.length - 1)]!;
          const [x, y, z, r] = p.map((v, k) => v + (q[k]! - v) * f) as [number, number, number, number];
          out.push({ at: [x, y, z], r: [r, r * 1.15, r * 0.55], tilt: 0 });
          if (x) out.push({ at: [-x, y, z], r: [r, r * 1.15, r * 0.55], tilt: 0 });
        }
      }
      break;
    }
  }
  return out;
}

/** A beard's geometry: in the glasses frame, or laid on a head's own face through `fit` (cached under `fitKey`). */
function buildBeardGeometry(id: Exclude<BeardId, "">, fit?: BeardFit, fitKey = ""): BufferGeometry {
  return cachedGeo(solidGeoCache, `beard:${id}:${fitKey}`, () =>
    beardTufts(id).map(({ at, r, tilt }) => {
      const g = new SphereGeometry(1, 12, 8);
      g.scale(r[0], r[1], r[2]);
      g.rotateZ(tilt);
      if (fit) {
        // The face-fitted frame looks towards +z, so the canonical tuft turns round to face it.
        const placed = fit(at);
        g.scale(placed.scale, placed.scale, placed.scale);
        g.rotateY(Math.PI + placed.yaw);
        g.translate(...placed.at);
      } else {
        g.translate(at[0], at[1], at[2]);
      }
      return paintCorners(g, BEARD);
    }),
  );
}

function buildHeadsetParts(
  id: Exclude<HeadsetId, "">,
  accent: string,
): { solid: BufferGeometry; glow?: BufferGeometry } {
  const solid = cachedGeo(solidGeoCache, `headset:solid:${id}:${accent}`, () => {
    const parts: BufferGeometry[] = [];
    switch (id) {
      case "headphones": {
        const band = new TorusGeometry(0.156, 0.012, 6, 18, Math.PI);
        band.translate(0, 0.155, 0.004);
        parts.push(paintCorners(band, "#282c34"));
        for (const side of [-1, 1]) {
          const cup = new CylinderGeometry(0.046, 0.046, 0.032, 12);
          cup.rotateZ(Math.PI / 2);
          cup.translate(side * 0.152, 0.136, -0.004);
          const cap = new CylinderGeometry(0.034, 0.034, 0.038, 12);
          cap.rotateZ(Math.PI / 2);
          cap.translate(side * 0.155, 0.136, -0.004);
          parts.push(paintCorners(cup, "#1f2329"), paintCorners(cap, accent));
        }
        break;
      }
      case "antenna": {
        const band = new TorusGeometry(0.152, 0.01, 6, 16, Math.PI);
        band.translate(0, 0.155, 0.004);
        parts.push(paintCorners(band, "#1e293b"));
        for (const side of [-1, 1]) {
          const stalk = new CylinderGeometry(0.0055, 0.008, 0.11, 6);
          stalk.rotateZ(-side * 0.18);
          stalk.translate(side * 0.082, 0.34, 0.004);
          parts.push(paintCorners(stalk, "#334155"));
        }
        break;
      }
    }
    return parts;
  });

  if (id === "antenna") {
    const glow = cachedGeo(glowGeoCache, "headset:glow:antenna", () => {
      const parts: BufferGeometry[] = [];
      for (const side of [-1, 1]) {
        const orb = new SphereGeometry(0.019, 10, 8);
        orb.translate(side * 0.092, 0.398, 0.004);
        parts.push(paintCorners(orb, "#2dd4bf"));
      }
      return parts;
    });
    return { solid, glow };
  }
  return { solid };
}

function buildHandPropGeometry(id: Exclude<HandPropId, "">, accent: string): BufferGeometry {
  return cachedGeo(solidGeoCache, `hand:${id}:${accent}`, () => {
    switch (id) {
      case "boba": {
        const cup = new CylinderGeometry(0.044, 0.032, 0.135, 12);
        cup.translate(0, 0.015, 0);
        const pearls = new CylinderGeometry(0.033, 0.031, 0.028, 12);
        pearls.translate(0, -0.038, 0);
        const lid = new CylinderGeometry(0.046, 0.046, 0.016, 12);
        lid.translate(0, 0.088, 0);
        const dome = new SphereGeometry(0.043, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.5);
        dome.translate(0, 0.092, 0);
        const straw = new CylinderGeometry(0.006, 0.006, 0.185, 6);
        straw.rotateZ(0.18);
        straw.translate(0.01, 0.085, 0);
        return [
          paintCorners(cup, "#e7ccb0"),
          paintCorners(pearls, "#2b1d17"),
          paintCorners(lid, "#f8fafc"),
          paintCorners(dome, "#f1f5f9"),
          paintCorners(straw, accent),
        ];
      }
      case "coffee": {
        const cup = new CylinderGeometry(0.042, 0.03, 0.125, 12);
        cup.translate(0, 0.012, 0);
        const sleeve = new CylinderGeometry(0.039, 0.035, 0.052, 12);
        sleeve.translate(0, 0.01, 0);
        const lid = new CylinderGeometry(0.044, 0.045, 0.018, 12);
        lid.translate(0, 0.082, 0);
        return [
          paintCorners(cup, "#f5f1ea"),
          paintCorners(sleeve, accent),
          paintCorners(lid, "#252930"),
        ];
      }
      case "laptop": {
        // Carried tucked vertically like a slim laptop/tablet sleeve alongside the right hand.
        const body = new BoxGeometry(0.028, 0.21, 0.165);
        body.translate(0.003, -0.025, -0.01);
        const screenEdge = new BoxGeometry(0.018, 0.19, 0.155);
        screenEdge.translate(0.009, -0.025, -0.01);
        const clasp = new BoxGeometry(0.032, 0.028, 0.045);
        clasp.translate(0.003, 0.055, -0.01);
        return [
          paintCorners(body, "#94a3b8"),
          paintCorners(screenEdge, "#334155"),
          paintCorners(clasp, accent),
        ];
      }
      case "book": {
        // Held vertically under/beside the right hand (spine forward, pages facing back) so it never slices the thigh.
        const cover = new BoxGeometry(0.036, 0.205, 0.15);
        cover.translate(0.004, -0.028, -0.01);
        const pages = new BoxGeometry(0.026, 0.194, 0.142);
        pages.translate(0.004, -0.028, -0.002);
        const spine = new BoxGeometry(0.038, 0.207, 0.018);
        spine.translate(0.004, -0.028, -0.078);
        return [
          paintCorners(cover, accent),
          paintCorners(pages, "#f5f0e4"),
          paintCorners(spine, "#27303f"),
        ];
      }
      case "clipboard": {
        const board = new BoxGeometry(0.014, 0.22, 0.16);
        board.translate(0.002, -0.028, -0.01);
        const paper = new BoxGeometry(0.008, 0.188, 0.138);
        paper.translate(0.007, -0.032, -0.01);
        const clip = new BoxGeometry(0.018, 0.024, 0.058);
        clip.translate(0.005, 0.068, -0.01);
        return [
          paintCorners(board, "#8b6443"),
          paintCorners(paper, "#f8fafc"),
          paintCorners(clip, "#94a3b8"),
        ];
      }
    }
  });
}

function getBone(bones: Map<string, Bone> | ((name: string) => Bone), name: string): Bone | undefined {
  if (typeof bones === "function") {
    try {
      return bones(name);
    } catch {
      return undefined;
    }
  }
  return bones.get(name);
}

function findBodyRoot(hips?: Bone): Object3D | undefined {
  let cur: Object3D | null | undefined = hips;
  while (cur) {
    if (cur.name === "walker" || cur.name === "stylized-rig") return cur;
    if (cur.name === "WalkerRig") return cur.parent ?? cur;
    cur = cur.parent;
  }
  return hips?.parent?.parent?.parent ?? undefined;
}

const _v = new Vector3();
const _ws = new Vector3();
const _m = new Matrix4();

function fallbackAlignMatrix(bone: Bone): Matrix4 {
  bone.updateMatrixWorld(true);
  bone.getWorldScale(_v);
  if (_v.x > 1.3 || (_v.x > 1e-4 && _v.x < 0.5)) {
    return new Matrix4().makeScale(1 / _v.x, 1 / _v.y, 1 / _v.z);
  }
  return new Matrix4().identity();
}

function getBoneAlignMatrix(
  bones: Map<string, Bone> | ((name: string) => Bone),
  targetBone: Bone,
  offset?: Vector3,
): Matrix4 {
  const bodyRoot = findBodyRoot(getBone(bones, "Hips") ?? targetBone);
  if (bodyRoot) {
    bodyRoot.updateMatrixWorld(true);
    targetBone.updateMatrixWorld(true);
    targetBone.getWorldPosition(_v);
    bodyRoot.worldToLocal(_v);
    if (offset) _v.add(offset);
    _m.makeTranslation(_v.x, _v.y, _v.z);
    return new Matrix4()
      .copy(targetBone.matrixWorld)
      .invert()
      .multiply(bodyRoot.matrixWorld)
      .multiply(_m);
  }
  return fallbackAlignMatrix(targetBone);
}

function getHeadAlignMatrix(bones: Map<string, Bone> | ((name: string) => Bone), headBone: Bone): Matrix4 {
  const cached = headBone.userData.gearAlign as Matrix4 | undefined;
  if (cached) return cached;

  const align = getBoneAlignMatrix(bones, headBone);
  // Only cache when Head is at normal scale (not shrunk for first-person eyes view).
  if (headBone.scale.x > 0.1) headBone.userData.gearAlign = align;
  return align;
}

function getHandAlignMatrix(bones: Map<string, Bone> | ((name: string) => Bone), handBone: Bone): Matrix4 {
  const cached = handBone.userData.gearAlign as Matrix4 | undefined;
  if (cached) return cached;

  const bodyRoot = findBodyRoot(getBone(bones, "Hips") ?? handBone);
  if (bodyRoot) {
    bodyRoot.updateMatrixWorld(true);
    handBone.updateMatrixWorld(true);
    const wrist = bodyRoot.worldToLocal(handBone.getWorldPosition(new Vector3()));
    const indexBone = getBone(bones, "RightHandIndex1");
    const indexPos = indexBone
      ? bodyRoot.worldToLocal(indexBone.getWorldPosition(new Vector3()))
      : wrist.clone().add(new Vector3(0, -0.08, 0));
    const palm = wrist.clone().lerp(indexPos, 0.55);
    _m.makeTranslation(palm.x - 0.022, palm.y - 0.008, palm.z - 0.028);
    const align = new Matrix4()
      .copy(handBone.matrixWorld)
      .invert()
      .multiply(bodyRoot.matrixWorld)
      .multiply(_m);
    handBone.userData.gearAlign = align;
    return align;
  }
  return fallbackAlignMatrix(handBone);
}

function prepareAccessoryNode(
  node: Object3D,
  mount: "head" | "hand",
  align: Matrix4,
  parent?: Object3D,
  localNudge?: [number, number, number],
): void {
  align.decompose(node.position, node.quaternion, node.scale);
  if (parent) {
    parent.updateMatrixWorld(true);
    const parentScale = parent.getWorldScale(_ws).x;
    if (parentScale > 5 && node.scale.x * parentScale > 5) {
      node.scale.divideScalar(parentScale);
    }
  }
  if (localNudge) {
    _v.set(localNudge[0], localNudge[1], localNudge[2]).multiply(node.scale).applyQuaternion(node.quaternion);
    node.position.add(_v);
  }
  node.userData.mount = mount;
  node.userData.noPick = true;
  node.traverse((child) => {
    child.userData.noPick = true;
    child.userData.noAO = true;
    if (child instanceof Mesh) {
      child.castShadow = false;
      child.receiveShadow = false;
      child.raycast = () => {};
    }
  });
}

function makePartNode(solid: BufferGeometry, glow?: BufferGeometry): Object3D {
  if (!glow) {
    return new Mesh(solid, solidMat());
  }
  const group = new Group();
  group.add(new Mesh(solid, solidMat()), new Mesh(glow, glowMat()));
  return group;
}

/** Disposes/detaches temporary accessory Object3Ds from their mounted bones. */
export function disposeAccessoryMeshes(list: Object3D[]): void {
  for (const obj of list) {
    obj.traverse((child) => {
      if (child instanceof Mesh) {
        const mats = Array.isArray(child.material) ? child.material : [child.material];
        for (const m of mats) {
          if (m && m !== sharedSolidMat && m !== sharedGlowMat) {
            (m as Material).dispose();
          }
        }
      }
    });
    obj.removeFromParent();
  }
}

/**
 * Rebuilds and attaches the modular hat, glasses, beard, headset, and hand prop meshes
 * for `look` onto `Figure` bones, returning the updated active accessory list.
 */
export function updateFigureAccessories(
  bones: Map<string, Bone> | ((name: string) => Bone),
  look: Appearance,
  current: Object3D[],
  markStencilFn?: () => void,
): Object3D[] {
  disposeAccessoryMeshes(current);

  const next: Object3D[] = [];
  const accent = accentColour(look);
  const primary = topColour(look);
  const isTripo = look.bodyId === "tripo";

  const headBone = getBone(bones, "Head");
  if (headBone) {
    const headAlign = getHeadAlignMatrix(bones, headBone);
    const hatAlign = (headBone.userData.hatAlign as Matrix4 | undefined) ?? headAlign;
    const glassesAlign = (headBone.userData.glassesAlign as Matrix4 | undefined) ?? headAlign;
    const headsetAlign = (headBone.userData.headsetAlign as Matrix4 | undefined) ?? headAlign;
    if (look.hatId) {
      const hatMesh = new Mesh(buildHatGeometry(look.hatId, accent, primary), solidMat());
      prepareAccessoryNode(hatMesh, "head", hatAlign, headBone, isTripo ? [0, -0.032, 0.012] : undefined);
      headBone.add(hatMesh);
      next.push(hatMesh);
    }
    if (look.glassesId) {
      const { solid, glow } = buildGlassesParts(look.glassesId, accent);
      const glassesNode = makePartNode(solid, glow);
      prepareAccessoryNode(glassesNode, "head", glassesAlign, headBone, isTripo ? [0, -0.022, -0.014] : undefined);
      headBone.add(glassesNode);
      next.push(glassesNode);
    }
    if (look.beardId) {
      const fit = headBone.userData.beardFit as BeardFit | undefined;
      const beard = new Mesh(buildBeardGeometry(look.beardId, fit, fit ? "face" : ""), solidMat());
      if (fit) prepareAccessoryNode(beard, "head", new Matrix4(), headBone);
      else prepareAccessoryNode(beard, "head", glassesAlign, headBone, isTripo ? [0, -0.022, -0.014] : undefined);
      headBone.add(beard);
      next.push(beard);
    }
    if (look.headsetId) {
      const { solid, glow } = buildHeadsetParts(look.headsetId, accent);
      const headsetNode = makePartNode(solid, glow);
      prepareAccessoryNode(headsetNode, "head", headsetAlign, headBone);
      headBone.add(headsetNode);
      next.push(headsetNode);
    }
  }

  const handBone = getBone(bones, "RightHand");
  if (handBone && look.handPropId) {
    const handAlign = getHandAlignMatrix(bones, handBone);
    const propMesh = new Mesh(buildHandPropGeometry(look.handPropId, accent), solidMat());
    prepareAccessoryNode(propMesh, "hand", handAlign, handBone);
    handBone.add(propMesh);
    next.push(propMesh);
  }

  markStencilFn?.();
  return next;
}
