// Procedural stylized avatars ("bot", "chibi", "voxel") facing -Z with feet at y = 0.
import {
  BoxGeometry,
  BufferGeometry,
  Color,
  CylinderGeometry,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  Quaternion,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
} from "three";
import { RoundedBoxGeometry } from "three/examples/jsm/geometries/RoundedBoxGeometry.js";
import { HUMAN_PALETTES, isDrawnBody, type Appearance } from "../shared/appearance.ts";
import { merged, paintCorners, paletteAt } from "./figureBuild.ts";
import { DECK } from "./rides.ts";
import { createStudentRig } from "./chibiStudents.ts";

export type StylizedBodyId = "bot" | "chibi" | "voxel";

export interface StylizedRig {
  root: Group;
  hips: Object3D;
  head: Object3D;
  rightHand: Object3D;
  pose(moving: number, speed: number, t: number, onScooter: boolean): void;
  setHeadVisible(visible: boolean): void;
  dispose(): void;
}

interface PaletteSet {
  skin: string;
  hair: string;
  brows: string;
  top: string;
  bottom: string;
  shoes: string;
  sole: string;
  pack: string;
}

interface RigJoints {
  root: Group;
  hips: Group;
  torso: Group;
  head: Group;
  leftArm: Group;
  leftForeArm: Group;
  rightArm: Group;
  rightForeArm: Group;
  rightHand: Group;
  leftLeg: Group;
  leftShin: Group;
  rightLeg: Group;
  rightShin: Group;
  baseHipsY: number;
  scooterReach: { armX: number; armZ: number; foreX: number };
}

function resolveColours(look: Appearance): PaletteSet {
  const skinIdx = typeof look.palette.skin === "number" && look.palette.skin >= 0 && look.palette.skin < HUMAN_PALETTES.length
    ? look.palette.skin
    : 0;
  const clothesIdx = typeof look.palette.clothes === "number" && look.palette.clothes >= 0 && look.palette.clothes < HUMAN_PALETTES.length
    ? look.palette.clothes
    : 0;
  const skinPal = paletteAt(skinIdx, 0);
  const topPal = paletteAt(clothesIdx, 0);
  const hairPal = paletteAt(look.palette.hair, clothesIdx);
  const bottomPal = paletteAt(look.palette.bottom, clothesIdx);
  const accentPal = paletteAt(look.palette.accent, clothesIdx);
  return {
    skin: skinPal.skin,
    hair: hairPal.hair,
    brows: hairPal.brows,
    top: topPal.top,
    bottom: bottomPal.bottom,
    shoes: bottomPal.shoes,
    sole: bottomPal.sole,
    pack: accentPal.pack,
  };
}

function shade(hex: string, factor: number): string {
  const c = new Color(hex);
  c.multiplyScalar(factor);
  return `#${c.getHexString()}`;
}

function mixHex(a: string, b: string, k: number): string {
  return `#${new Color(a).lerp(new Color(b), k).getHexString()}`;
}

function markNoPick(obj: Object3D): void {
  obj.userData.noPick = true;
  obj.traverse((child) => {
    child.userData.noPick = true;
    if (child instanceof Mesh) {
      child.receiveShadow = false;
      child.raycast = () => {};
    }
  });
}

function box(w: number, h: number, d: number, x = 0, y = 0, z = 0, r = 0.015): BufferGeometry {
  const g = r > 0 ? new RoundedBoxGeometry(w, h, d, 2, Math.min(r, w * 0.45, h * 0.45, d * 0.45)) : new BoxGeometry(w, h, d);
  if (x || y || z) g.translate(x, y, z);
  return g;
}

function cyl(rt: number, rb: number, h: number, seg = 12, x = 0, y = 0, z = 0): BufferGeometry {
  const g = new CylinderGeometry(rt, rb, h, seg);
  if (x || y || z) g.translate(x, y, z);
  return g;
}

function sph(r: number, segW = 14, segH = 10, sx = 1, sy = 1, sz = 1, x = 0, y = 0, z = 0): BufferGeometry {
  const g = new SphereGeometry(r, segW, segH);
  if (sx !== 1 || sy !== 1 || sz !== 1) g.scale(sx, sy, sz);
  if (x || y || z) g.translate(x, y, z);
  return g;
}

class RigBuilder {
  readonly geos: BufferGeometry[] = [];
  readonly mats: Material[] = [];
  readonly litMat = new MeshLambertMaterial({ vertexColors: true });
  private glowMatVal?: MeshBasicMaterial;

  constructor() {
    this.mats.push(this.litMat);
  }

  private glowMat(): MeshBasicMaterial {
    if (!this.glowMatVal) {
      this.glowMatVal = new MeshBasicMaterial({ vertexColors: true, toneMapped: false });
      this.mats.push(this.glowMatVal);
    }
    return this.glowMatVal;
  }

  addLit(parent: Object3D, parts: BufferGeometry[]): void {
    if (parts.length === 0) return;
    const g = merged(parts);
    this.geos.push(g);
    const m = new Mesh(g, this.litMat);
    m.castShadow = true;
    m.receiveShadow = false;
    m.userData.noPick = true;
    m.raycast = () => {};
    parent.add(m);
  }

  addGlow(parent: Object3D, parts: BufferGeometry[]): void {
    if (parts.length === 0) return;
    const g = merged(parts);
    this.geos.push(g);
    const m = new Mesh(g, this.glowMat());
    m.castShadow = false;
    m.receiveShadow = false;
    m.userData.noPick = true;
    m.userData.noAO = true;
    m.raycast = () => {};
    parent.add(m);
  }
}

function makeSkeleton(baseHipsY: number, torsoY: number, headY: number, armX: number, armY: number, foreY: number, handY: number, legX: number, legY: number, shinY: number, scooterReach: { armX: number; armZ: number; foreX: number }): RigJoints {
  const root = new Group();
  root.name = "stylized-rig";

  const hips = new Group();
  hips.name = "Hips";
  hips.position.y = baseHipsY;
  root.add(hips);

  const torso = new Group();
  torso.name = "Spine";
  torso.position.y = torsoY;
  hips.add(torso);

  const head = new Group();
  head.name = "Head";
  head.position.y = headY;
  torso.add(head);

  const leftArm = new Group();
  leftArm.position.set(-armX, armY, 0);
  torso.add(leftArm);
  const leftForeArm = new Group();
  leftForeArm.position.y = foreY;
  leftArm.add(leftForeArm);

  const rightArm = new Group();
  rightArm.position.set(armX, armY, 0);
  torso.add(rightArm);
  const rightForeArm = new Group();
  rightForeArm.position.y = foreY;
  rightArm.add(rightForeArm);

  const rightHand = new Group();
  rightHand.name = "RightHand";
  rightHand.position.y = handY;
  rightForeArm.add(rightHand);

  const rightIndex = new Group();
  rightIndex.name = "RightHandIndex1";
  rightIndex.position.y = -0.06;
  rightHand.add(rightIndex);

  const leftLeg = new Group();
  leftLeg.position.set(-legX, legY, 0);
  hips.add(leftLeg);
  const leftShin = new Group();
  leftShin.position.y = shinY;
  leftLeg.add(leftShin);

  const rightLeg = new Group();
  rightLeg.position.set(legX, legY, 0);
  hips.add(rightLeg);
  const rightShin = new Group();
  rightShin.position.y = shinY;
  rightLeg.add(rightShin);

  return {
    root,
    hips,
    torso,
    head,
    leftArm,
    leftForeArm,
    rightArm,
    rightForeArm,
    rightHand,
    leftLeg,
    leftShin,
    rightLeg,
    rightShin,
    baseHipsY,
    scooterReach,
  };
}

/** Cyber Bot Android (~1.72 m): sleek ceramic shell, dark visor with glowing LED eyes, chest core, articulated ball joints. */
function buildCyberBot(b: RigBuilder, look: Appearance, c: PaletteSet): RigJoints {
  const j = makeSkeleton(0.88, 0.06, 0.50, 0.235, 0.40, -0.26, -0.25, 0.105, -0.02, -0.40, {
    armX: 0.74,
    armZ: 0.0,
    foreX: 0.22,
  });

  const shell = "#edf1f7";
  const shellShade = "#d7dee9";
  const titanium = "#262f3d";
  const visorDark = "#0d131c";
  const ledCyan = "#38f0e4";
  const ledGlow = mixHex(ledCyan, c.pack, 0.3);

  // Pelvis & hip chassis
  const pelvisParts: BufferGeometry[] = [
    paintCorners(box(0.28, 0.13, 0.18, 0, 0, 0, 0.03), titanium),
    paintCorners(box(0.30, 0.055, 0.195, 0, 0.04, 0, 0.02), c.bottom),
  ];
  if (look.bottomId === "skirt") {
    // Sleek flared tactical waist skirt panels
    const kilt = cyl(0.165, 0.235, 0.28, 12, 0, -0.10, 0);
    kilt.scale(1.12, 1, 0.84);
    pelvisParts.push(paintCorners(kilt, c.bottom));
    pelvisParts.push(paintCorners(box(0.31, 0.04, 0.20, 0, 0.02, 0, 0.015), c.pack));
  }
  b.addLit(j.hips, pelvisParts);

  // Torso armor + chest core
  const ringBezel = new CylinderGeometry(0.054, 0.054, 0.024, 14);
  ringBezel.rotateX(Math.PI / 2);
  ringBezel.translate(0, 0.33, -0.116);
  const torsoParts: BufferGeometry[] = [
    paintCorners(box(0.24, 0.12, 0.165, 0, 0.07, 0, 0.025), titanium),
    paintCorners(box(0.35, 0.33, 0.225, 0, 0.28, 0, 0.055), shell),
    paintCorners(box(0.28, 0.20, 0.238, 0, 0.31, -0.004, 0.035), c.top),
    paintCorners(ringBezel, titanium),
    paintCorners(cyl(0.044, 0.054, 0.08, 12, 0, 0.465, 0), titanium),
  ];
  if (look.topId === "jacket") {
    // Armored high tech collar + side lapel fins
    const collar = new CylinderGeometry(0.11, 0.125, 0.08, 14, 1, false, -Math.PI * 0.72, Math.PI * 1.44);
    collar.translate(0, 0.47, 0.01);
    torsoParts.push(paintCorners(collar, c.top));
    for (const sx of [-1, 1]) {
      torsoParts.push(paintCorners(box(0.055, 0.24, 0.245, sx * 0.145, 0.30, -0.004, 0.015), c.pack));
    }
  } else if (look.topId === "cardigan") {
    torsoParts.push(
      paintCorners(box(0.11, 0.19, 0.242, 0, 0.30, -0.006, 0.02), "#f5f1e8"),
      paintCorners(box(0.042, 0.22, 0.246, -0.075, 0.30, -0.005, 0.012), shade(c.top, 0.86)),
      paintCorners(box(0.042, 0.22, 0.246, 0.075, 0.30, -0.005, 0.012), shade(c.top, 0.86)),
    );
  } else {
    torsoParts.push(paintCorners(box(0.18, 0.045, 0.19, 0, 0.445, 0, 0.02), shellShade));
  }
  if (look.backId === "pack") {
    // Sleek cyber battery / thruster module
    torsoParts.push(
      paintCorners(box(0.25, 0.32, 0.12, 0, 0.29, 0.165, 0.03), shellShade),
      paintCorners(box(0.19, 0.22, 0.05, 0, 0.31, 0.22, 0.02), c.pack),
    );
    for (const sx of [-1, 1]) {
      torsoParts.push(paintCorners(cyl(0.036, 0.046, 0.09, 10, sx * 0.07, 0.13, 0.19), titanium));
    }
  }
  b.addLit(j.torso, torsoParts);

  const torsoGlow: BufferGeometry[] = [];
  const coreDisk = new CylinderGeometry(0.038, 0.038, 0.028, 14);
  coreDisk.rotateX(Math.PI / 2);
  coreDisk.translate(0, 0.33, -0.119);
  torsoGlow.push(paintCorners(coreDisk, ledGlow));
  if (look.backId === "pack") {
    torsoGlow.push(paintCorners(box(0.12, 0.028, 0.02, 0, 0.36, 0.242, 0.008), ledGlow));
  }
  b.addGlow(j.torso, torsoGlow);

  // Head: sleek helmet + dark glossy visor + glowing LED eyes & ear antennas
  const headParts: BufferGeometry[] = [
    paintCorners(box(0.256, 0.245, 0.26, 0, 0.14, 0.004, 0.075), shell),
    paintCorners(box(0.21, 0.095, 0.055, 0, 0.145, -0.108, 0.024), visorDark),
    paintCorners(box(0.16, 0.022, 0.18, 0, 0.258, 0.01, 0.01), c.top),
  ];
  for (const sx of [-1, 1]) {
    const ear = new CylinderGeometry(0.042, 0.042, 0.028, 12);
    ear.rotateZ(Math.PI / 2);
    ear.translate(sx * 0.132, 0.14, 0.005);
    const fin = box(0.02, 0.11, 0.036, sx * 0.138, 0.225, 0.025, 0.008);
    fin.rotateX(-0.22);
    headParts.push(paintCorners(ear, c.pack), paintCorners(fin, titanium));
  }
  b.addLit(j.head, headParts);

  const headGlow: BufferGeometry[] = [];
  for (const sx of [-1, 1]) {
    headGlow.push(paintCorners(box(0.042, 0.026, 0.014, sx * 0.048, 0.148, -0.132, 0.007), ledCyan));
    headGlow.push(paintCorners(sph(0.013, 8, 6, 1, 1, 1, sx * 0.138, 0.278, 0.04), ledGlow));
  }
  b.addGlow(j.head, headGlow);

  // Arms & legs
  for (const [side, arm, fore] of [[-1, j.leftArm, j.leftForeArm], [1, j.rightArm, j.rightForeArm]] as const) {
    b.addLit(arm, [
      paintCorners(sph(0.056, 10, 8, 1, 1, 1, 0, 0, 0), titanium),
      paintCorners(box(0.11, 0.10, 0.125, side * 0.01, 0.02, 0, 0.03), c.top),
      paintCorners(box(0.095, 0.20, 0.10, 0, -0.14, 0, 0.025), shell),
    ]);
    b.addLit(fore, [
      paintCorners(sph(0.046, 10, 8, 1, 1, 1, 0, 0, 0), titanium),
      paintCorners(box(0.092, 0.21, 0.095, 0, -0.12, 0, 0.025), shellShade),
      paintCorners(box(0.08, 0.09, 0.085, 0, -0.26, 0, 0.02), titanium),
    ]);
  }

  for (const [leg, shin] of [[j.leftLeg, j.leftShin], [j.rightLeg, j.rightShin]] as const) {
    b.addLit(leg, [
      paintCorners(sph(0.06, 10, 8, 1, 1, 1, 0, 0, 0), titanium),
      paintCorners(box(0.125, 0.32, 0.135, 0, -0.19, 0, 0.035), look.bottomId === "shorts" ? shellShade : c.bottom),
      paintCorners(box(0.11, 0.08, 0.11, 0, -0.36, 0, 0.02), titanium),
    ]);
    const shinTone = look.bottomId === "trousers" ? c.bottom : shell;
    b.addLit(shin, [
      paintCorners(sph(0.054, 10, 8, 1, 1, 1, 0, 0, 0), titanium),
      paintCorners(box(0.115, 0.30, 0.125, 0, -0.17, 0, 0.03), shinTone),
      // Cyber boots
      paintCorners(box(0.13, 0.095, 0.22, 0, -0.395, -0.03, 0.028), c.shoes),
      paintCorners(box(0.136, 0.034, 0.23, 0, -0.443, -0.03, 0.012), c.sole),
    ]);
  }

  return j;
}

function buildChibiHair(c: PaletteSet, hairId: Appearance["hairId"]): BufferGeometry[] {
  const h = c.hair;
  const hd = shade(h, 0.88);
  const parts: BufferGeometry[] = [
    // Smooth back/top hair dome sitting over skull
    paintCorners(sph(0.218, 16, 12, 1.0, 0.96, 0.96, 0, 0.22, 0.02), h),
    paintCorners(sph(0.212, 14, 10, 0.98, 0.85, 0.72, 0, 0.14, 0.085), hd),
  ];

  switch (hairId) {
    case "sweep": {
      parts.push(
        paintCorners(sph(0.15, 12, 8, 1.15, 0.55, 0.52, -0.045, 0.31, -0.115), h),
        paintCorners(sph(0.10, 10, 8, 1.1, 0.65, 0.55, 0.095, 0.295, -0.115), h),
      );
      break;
    }
    case "crop": {
      parts.push(
        paintCorners(sph(0.17, 12, 8, 1.1, 0.42, 0.45, 0, 0.325, -0.105), h),
        paintCorners(sph(0.07, 8, 6, 0.8, 1.1, 0.6, -0.16, 0.22, -0.06), hd),
        paintCorners(sph(0.07, 8, 6, 0.8, 1.1, 0.6, 0.16, 0.22, -0.06), hd),
      );
      break;
    }
    case "bob": {
      parts.push(paintCorners(box(0.29, 0.085, 0.08, 0, 0.31, -0.145, 0.03), h));
      for (const sx of [-1, 1]) {
        parts.push(paintCorners(sph(0.082, 10, 8, 0.78, 1.85, 1.05, sx * 0.175, 0.12, -0.02), h));
      }
      break;
    }
    case "ponytail": {
      parts.push(
        paintCorners(sph(0.125, 12, 8, 1.05, 0.52, 0.48, -0.055, 0.31, -0.115), h),
        paintCorners(sph(0.125, 12, 8, 1.05, 0.52, 0.48, 0.055, 0.31, -0.115), h),
      );
      const tie = new TorusGeometry(0.048, 0.016, 8, 14);
      tie.rotateX(0.4);
      tie.translate(0, 0.30, 0.21);
      parts.push(paintCorners(tie, c.pack));
      parts.push(
        paintCorners(sph(0.088, 12, 8, 0.9, 1.25, 0.9, 0, 0.23, 0.27), h),
        paintCorners(sph(0.072, 10, 8, 0.85, 1.35, 0.85, 0, 0.08, 0.29), hd),
      );
      break;
    }
    case "longwave": {
      parts.push(
        paintCorners(sph(0.12, 10, 8, 1.05, 0.55, 0.48, -0.065, 0.31, -0.12), h),
        paintCorners(sph(0.12, 10, 8, 1.05, 0.55, 0.48, 0.065, 0.31, -0.12), h),
        // Flowing wavy back & side curtains
        paintCorners(sph(0.205, 12, 10, 1.08, 1.4, 0.62, 0, 0.02, 0.155), hd),
      );
      for (const sx of [-1, 1]) {
        parts.push(paintCorners(sph(0.082, 10, 8, 0.82, 2.2, 0.9, sx * 0.185, 0.03, 0.01), h));
      }
      break;
    }
    case "buns": {
      parts.push(
        paintCorners(sph(0.115, 10, 8, 1.0, 0.55, 0.48, -0.06, 0.31, -0.12), h),
        paintCorners(sph(0.115, 10, 8, 1.0, 0.55, 0.48, 0.06, 0.31, -0.12), h),
      );
      for (const sx of [-1, 1]) {
        const ring = new TorusGeometry(0.062, 0.015, 8, 14);
        ring.rotateX(Math.PI / 2 - 0.15);
        ring.rotateZ(-sx * 0.35);
        ring.translate(sx * 0.165, 0.375, 0.03);
        parts.push(
          paintCorners(ring, c.pack),
          paintCorners(sph(0.095, 12, 8, 1, 0.94, 1, sx * 0.18, 0.42, 0.035), h),
        );
      }
      break;
    }
    case "curls": {
      parts.push(
        paintCorners(sph(0.215, 14, 10, 1.06, 0.96, 1.02, 0, 0.27, 0.02), h),
        paintCorners(sph(0.145, 12, 8, 1.08, 0.92, 0.92, 0, 0.40, -0.01), h),
        paintCorners(sph(0.175, 12, 8, 1.04, 0.96, 0.78, 0, 0.21, 0.13), hd),
      );
      for (const [cx, cy, cz, r] of [
        [-0.17, 0.31, -0.02, 0.105],
        [0.17, 0.31, -0.02, 0.105],
        [-0.15, 0.21, 0.09, 0.095],
        [0.15, 0.21, 0.09, 0.095],
        [-0.08, 0.42, -0.08, 0.092],
        [0.08, 0.42, -0.08, 0.092],
      ] as const) {
        parts.push(paintCorners(sph(r, 10, 8, 1, 1, 1, cx, cy, cz), h));
      }
      break;
    }
  }
  return parts;
}

/** Cute Chibi (~1.48 m, ~2.5-head-tall rounded silhouette) with expressive eyes, blush, hairstyles & skirt/shorts/trousers. */
function buildChibi(b: RigBuilder, look: Appearance, c: PaletteSet): RigJoints {
  const j = makeSkeleton(0.48, 0.03, 0.45, 0.19, 0.36, -0.17, -0.16, 0.085, -0.02, -0.20, {
    armX: 1.48,
    armZ: -0.08,
    foreX: 0.25,
  });

  // Scale head accessories (hats, glasses, headsets) to match the big cute chibi head cleanly.
  j.head.userData.gearAlign = new Matrix4().compose(new Vector3(0, -0.02, 0), new Quaternion(), new Vector3(1.48, 1.48, 1.48));

  // Hips + Skirt / Shorts / Trousers pelvis
  const hipsParts: BufferGeometry[] = [
    paintCorners(sph(0.145, 14, 10, 1.15, 0.72, 0.92, 0, 0.01, 0), c.bottom),
  ];
  if (look.bottomId === "skirt") {
    const skirtShade = shade(c.bottom, 0.85);
    hipsParts.push(
      paintCorners(cyl(0.145, 0.245, 0.23, 16, 0, -0.08, 0), c.bottom),
      paintCorners(cyl(0.15, 0.152, 0.045, 16, 0, 0.025, 0), skirtShade),
    );
    for (let i = 0; i < 10; i++) {
      const a = (i / 10) * Math.PI * 2;
      const pleat = box(0.028, 0.21, 0.024, 0, -0.085, 0, 0.008);
      pleat.rotateX(-0.36);
      pleat.rotateY(a);
      pleat.translate(Math.sin(a) * 0.19, 0, Math.cos(a) * 0.19);
      hipsParts.push(paintCorners(pleat, i % 2 === 0 ? c.bottom : skirtShade));
    }
  }
  b.addLit(j.hips, hipsParts);

  // Cute rounded torso
  const torsoParts: BufferGeometry[] = [
    paintCorners(sph(0.155, 14, 10, 1.05, 1.28, 0.82, 0, 0.21, 0), c.top),
    paintCorners(cyl(0.068, 0.08, 0.08, 12, 0, 0.43, 0), c.skin),
  ];
  if (look.topId === "jacket") {
    torsoParts.push(
      paintCorners(box(0.085, 0.25, 0.05, 0, 0.22, -0.112, 0.018), "#f5f1e8"),
      paintCorners(cyl(0.105, 0.115, 0.06, 12, 0, 0.40, 0.005), shade(c.top, 0.88)),
      paintCorners(box(0.032, 0.24, 0.04, -0.055, 0.21, -0.116, 0.01), c.pack),
      paintCorners(box(0.032, 0.24, 0.04, 0.055, 0.21, -0.116, 0.01), c.pack),
    );
  } else if (look.topId === "cardigan") {
    torsoParts.push(
      paintCorners(box(0.095, 0.25, 0.052, 0, 0.23, -0.112, 0.018), "#f5f1e8"),
      paintCorners(box(0.03, 0.24, 0.044, -0.056, 0.22, -0.116, 0.01), shade(c.top, 0.84)),
      paintCorners(box(0.03, 0.24, 0.044, 0.056, 0.22, -0.116, 0.01), shade(c.top, 0.84)),
      paintCorners(box(0.28, 0.04, 0.21, 0, 0.05, 0, 0.014), shade(c.top, 0.85)),
    );
  } else {
    torsoParts.push(paintCorners(cyl(0.095, 0.105, 0.038, 12, 0, 0.39, 0), mixHex(c.top, "#ffffff", 0.28)));
  }
  if (look.backId === "pack") {
    torsoParts.push(
      paintCorners(box(0.22, 0.26, 0.12, 0, 0.21, 0.145, 0.045), c.pack),
      paintCorners(box(0.17, 0.12, 0.05, 0, 0.15, 0.20, 0.025), shade(c.pack, 0.86)),
      paintCorners(box(0.18, 0.04, 0.04, 0, 0.31, 0.18, 0.015), shade(c.pack, 0.82)),
    );
  }
  b.addLit(j.torso, torsoParts);

  // Big cute expressive head + blush + eyes + hair
  const headParts: BufferGeometry[] = [
    paintCorners(sph(0.205, 18, 14, 1.0, 0.95, 0.93, 0, 0.21, 0), c.skin),
    paintCorners(sph(0.034, 8, 6, 0.6, 1, 0.8, -0.202, 0.19, 0.01), c.skin),
    paintCorners(sph(0.034, 8, 6, 0.6, 1, 0.8, 0.202, 0.19, 0.01), c.skin),
    // Soft blush ovals & tiny smile
    paintCorners(sph(0.032, 8, 6, 1.25, 0.62, 0.35, -0.115, 0.148, -0.165), "#f29ca8"),
    paintCorners(sph(0.032, 8, 6, 1.25, 0.62, 0.35, 0.115, 0.148, -0.165), "#f29ca8"),
    paintCorners(box(0.036, 0.009, 0.012, 0, 0.125, -0.18, 0.004), "#8c5048"),
    // Glossy dark anime eyes & white sparkles
    ...[-1, 1].flatMap((sx) => [
      paintCorners(sph(0.034, 10, 8, 0.88, 1.18, 0.42, sx * 0.078, 0.198, -0.18), "#19161c"),
      paintCorners(sph(0.011, 6, 6, 1, 1, 0.6, sx * 0.078 - 0.008, 0.214, -0.192), "#ffffff"),
      paintCorners(box(0.056, 0.012, 0.014, sx * 0.078, 0.246, -0.175, 0.005), c.brows),
    ]),
    ...buildChibiHair(c, look.hairId),
  ];
  b.addLit(j.head, headParts);

  // Cute stubby arms & mitten hands
  for (const [arm, fore] of [[j.leftArm, j.leftForeArm], [j.rightArm, j.rightForeArm]] as const) {
    b.addLit(arm, [
      paintCorners(sph(0.062, 10, 8, 1, 1, 1, 0, -0.01, 0), c.top),
      paintCorners(cyl(0.054, 0.048, 0.16, 10, 0, -0.09, 0), c.top),
    ]);
    b.addLit(fore, [
      paintCorners(cyl(0.046, 0.042, 0.13, 10, 0, -0.06, 0), c.skin),
      paintCorners(sph(0.048, 10, 8, 1, 1, 1, 0, -0.15, 0), c.skin),
    ]);
  }

  // Cute legs + sneakers
  for (const [leg, shin] of [[j.leftLeg, j.leftShin], [j.rightLeg, j.rightShin]] as const) {
    const legUpper = look.bottomId === "trousers" ? c.bottom : look.bottomId === "shorts" ? c.bottom : c.skin;
    const legLower = look.bottomId === "trousers" ? c.bottom : c.skin;
    b.addLit(leg, [
      paintCorners(cyl(0.064, 0.058, 0.19, 10, 0, -0.09, 0), legUpper),
    ]);
    b.addLit(shin, [
      paintCorners(cyl(0.054, 0.048, 0.15, 10, 0, -0.07, 0), legLower),
      paintCorners(sph(0.068, 10, 8, 0.92, 0.68, 1.38, 0, -0.195, -0.025), c.shoes),
      paintCorners(box(0.12, 0.036, 0.185, 0, -0.242, -0.025, 0.016), c.sole),
    ]);
  }

  return j;
}

function buildVoxelHair(c: PaletteSet, hairId: Appearance["hairId"]): BufferGeometry[] {
  const h = c.hair;
  const hd = shade(h, 0.86);
  const parts: BufferGeometry[] = [
    // Crisp blocky cap covering top & back of voxel head (head cube is 0.255 x 0.25 x 0.25 centered at y=0.14)
    paintCorners(box(0.275, 0.05, 0.272, 0, 0.258, 0.004, 0.012), h),
    paintCorners(box(0.272, 0.22, 0.048, 0, 0.145, 0.118, 0.01), hd),
  ];

  switch (hairId) {
    case "sweep": {
      parts.push(
        paintCorners(box(0.18, 0.065, 0.055, -0.045, 0.23, -0.122, 0.01), h),
        paintCorners(box(0.10, 0.042, 0.05, 0.085, 0.242, -0.122, 0.01), h),
        paintCorners(box(0.042, 0.14, 0.22, -0.125, 0.18, 0.01, 0.01), hd),
        paintCorners(box(0.042, 0.14, 0.22, 0.125, 0.18, 0.01, 0.01), hd),
      );
      break;
    }
    case "crop": {
      parts.push(
        paintCorners(box(0.255, 0.045, 0.045, 0, 0.24, -0.12, 0.01), h),
        paintCorners(box(0.038, 0.11, 0.20, -0.125, 0.19, 0.015, 0.01), hd),
        paintCorners(box(0.038, 0.11, 0.20, 0.125, 0.19, 0.015, 0.01), hd),
      );
      break;
    }
    case "bob": {
      parts.push(paintCorners(box(0.268, 0.052, 0.052, 0, 0.235, -0.124, 0.01), h));
      for (const sx of [-1, 1]) {
        parts.push(paintCorners(box(0.05, 0.24, 0.22, sx * 0.132, 0.125, 0.015, 0.012), h));
      }
      parts.push(paintCorners(box(0.278, 0.09, 0.058, 0, 0.03, 0.115, 0.012), hd));
      break;
    }
    case "ponytail": {
      parts.push(
        paintCorners(box(0.24, 0.048, 0.048, 0, 0.242, -0.12, 0.01), h),
        paintCorners(box(0.04, 0.12, 0.20, -0.125, 0.185, 0.015, 0.01), hd),
        paintCorners(box(0.04, 0.12, 0.20, 0.125, 0.185, 0.015, 0.01), hd),
        paintCorners(box(0.075, 0.065, 0.055, 0, 0.215, 0.155, 0.01), c.pack),
        paintCorners(box(0.095, 0.14, 0.085, 0, 0.175, 0.205, 0.014), h),
        paintCorners(box(0.078, 0.16, 0.075, 0, 0.035, 0.215, 0.012), hd),
      );
      break;
    }
    case "longwave": {
      parts.push(
        paintCorners(box(0.12, 0.055, 0.05, -0.07, 0.236, -0.12, 0.01), h),
        paintCorners(box(0.12, 0.055, 0.05, 0.07, 0.236, -0.12, 0.01), h),
        paintCorners(box(0.278, 0.26, 0.075, 0, -0.02, 0.125, 0.014), hd),
      );
      for (const sx of [-1, 1]) {
        parts.push(paintCorners(box(0.052, 0.32, 0.14, sx * 0.132, 0.07, 0.04, 0.012), h));
      }
      break;
    }
    case "buns": {
      parts.push(
        paintCorners(box(0.12, 0.05, 0.048, -0.065, 0.238, -0.12, 0.01), h),
        paintCorners(box(0.12, 0.05, 0.048, 0.065, 0.238, -0.12, 0.01), h),
      );
      for (const sx of [-1, 1]) {
        parts.push(
          paintCorners(box(0.092, 0.03, 0.092, sx * 0.11, 0.288, 0.02, 0.008), c.pack),
          paintCorners(box(0.105, 0.098, 0.105, sx * 0.115, 0.34, 0.02, 0.016), h),
        );
      }
      break;
    }
    case "curls": {
      parts.push(
        paintCorners(box(0.32, 0.13, 0.30, 0, 0.31, 0.02, 0.022), h),
        paintCorners(box(0.26, 0.08, 0.26, 0, 0.39, 0.01, 0.02), h),
        paintCorners(box(0.30, 0.17, 0.11, 0, 0.20, 0.13, 0.018), hd),
      );
      for (const sx of [-1, 1]) {
        parts.push(
          paintCorners(box(0.07, 0.16, 0.24, sx * 0.155, 0.24, 0.02, 0.016), h),
          paintCorners(box(0.09, 0.08, 0.11, sx * 0.10, 0.34, -0.09, 0.014), h),
        );
      }
      break;
    }
  }
  return parts;
}

/** Voxel Craft (~1.68 m): crisp beveled blocky craft character with square voxel eyes, brows, hairstyles & outfits. */
function buildVoxelCraft(b: RigBuilder, look: Appearance, c: PaletteSet): RigJoints {
  const j = makeSkeleton(0.80, 0.02, 0.58, 0.26, 0.52, -0.26, -0.25, 0.085, -0.02, -0.36, {
    armX: 0.78,
    armZ: 0.06,
    foreX: 0.20,
  });

  // Pelvis + Skirt / Shorts / Trousers hips
  const hipsParts: BufferGeometry[] = [
    paintCorners(box(0.35, 0.11, 0.21, 0, 0.01, 0, 0.014), c.bottom),
  ];
  if (look.bottomId === "skirt") {
    const skirtShade = shade(c.bottom, 0.85);
    hipsParts.push(
      paintCorners(box(0.39, 0.07, 0.24, 0, 0.01, 0, 0.012), skirtShade),
      paintCorners(box(0.43, 0.13, 0.27, 0, -0.07, 0, 0.014), c.bottom),
      paintCorners(box(0.47, 0.13, 0.30, 0, -0.18, 0, 0.014), skirtShade),
    );
  }
  b.addLit(j.hips, hipsParts);

  // Blocky torso
  const torsoParts: BufferGeometry[] = [
    paintCorners(box(0.38, 0.56, 0.215, 0, 0.28, 0, 0.018), c.top),
    paintCorners(box(0.12, 0.05, 0.12, 0, 0.57, 0, 0.01), c.skin),
  ];
  if (look.topId === "jacket") {
    torsoParts.push(
      paintCorners(box(0.13, 0.44, 0.035, 0, 0.29, -0.104, 0.01), "#f5f1e8"),
      paintCorners(box(0.24, 0.06, 0.23, 0, 0.54, 0.005, 0.012), shade(c.top, 0.85)),
      paintCorners(box(0.04, 0.44, 0.035, -0.08, 0.29, -0.106, 0.008), c.pack),
      paintCorners(box(0.04, 0.44, 0.035, 0.08, 0.29, -0.106, 0.008), c.pack),
    );
  } else if (look.topId === "cardigan") {
    torsoParts.push(
      paintCorners(box(0.14, 0.46, 0.038, 0, 0.30, -0.104, 0.01), "#f5f1e8"),
      paintCorners(box(0.045, 0.46, 0.036, -0.082, 0.30, -0.106, 0.008), shade(c.top, 0.84)),
      paintCorners(box(0.045, 0.46, 0.036, 0.082, 0.30, -0.106, 0.008), shade(c.top, 0.84)),
      paintCorners(box(0.39, 0.045, 0.225, 0, 0.03, 0, 0.01), shade(c.top, 0.84)),
    );
  } else {
    torsoParts.push(
      paintCorners(box(0.18, 0.035, 0.18, 0, 0.555, -0.005, 0.008), mixHex(c.top, "#ffffff", 0.25)),
      paintCorners(box(0.39, 0.045, 0.225, 0, 0.03, 0, 0.01), shade(c.top, 0.85)),
    );
  }
  if (look.backId === "pack") {
    torsoParts.push(
      paintCorners(box(0.30, 0.36, 0.14, 0, 0.30, 0.175, 0.018), c.pack),
      paintCorners(box(0.24, 0.14, 0.05, 0, 0.20, 0.25, 0.012), shade(c.pack, 0.86)),
      paintCorners(box(0.05, 0.48, 0.245, -0.11, 0.32, 0.01, 0.008), shade(c.pack, 0.84)),
      paintCorners(box(0.05, 0.48, 0.245, 0.11, 0.32, 0.01, 0.008), shade(c.pack, 0.84)),
    );
  }
  b.addLit(j.torso, torsoParts);

  // Crisp voxel head + square eyes & brows + hair
  const headParts: BufferGeometry[] = [
    paintCorners(box(0.255, 0.25, 0.25, 0, 0.14, 0, 0.018), c.skin),
    ...[-1, 1].flatMap((sx) => [
      // White sclera + dark pupil/iris + voxel brow
      paintCorners(box(0.052, 0.034, 0.01, sx * 0.052, 0.145, -0.125, 0.003), "#f8fafc"),
      paintCorners(box(0.028, 0.032, 0.014, sx * 0.046, 0.145, -0.127, 0.003), "#1e2430"),
      paintCorners(box(0.056, 0.014, 0.012, sx * 0.052, 0.176, -0.126, 0.003), c.brows),
    ]),
    paintCorners(box(0.048, 0.014, 0.01, 0, 0.088, -0.125, 0.003), shade(c.skin, 0.72)),
    ...buildVoxelHair(c, look.hairId),
  ];
  b.addLit(j.head, headParts);

  // Blocky arms & hands
  for (const [arm, fore] of [[j.leftArm, j.leftForeArm], [j.rightArm, j.rightForeArm]] as const) {
    b.addLit(arm, [
      paintCorners(box(0.125, 0.26, 0.125, 0, -0.11, 0, 0.016), c.top),
    ]);
    b.addLit(fore, [
      paintCorners(box(0.118, 0.16, 0.118, 0, -0.08, 0, 0.014), look.topId === "jacket" ? c.top : c.skin),
      paintCorners(box(0.112, 0.12, 0.112, 0, -0.21, 0, 0.014), c.skin),
    ]);
  }

  // Blocky legs & sneakers
  for (const [leg, shin] of [[j.leftLeg, j.leftShin], [j.rightLeg, j.rightShin]] as const) {
    const legUpper = look.bottomId === "trousers" ? c.bottom : look.bottomId === "shorts" ? c.bottom : c.skin;
    const legLower = look.bottomId === "trousers" ? c.bottom : c.skin;
    b.addLit(leg, [
      paintCorners(box(0.14, 0.34, 0.145, 0, -0.18, 0, 0.016), legUpper),
    ]);
    b.addLit(shin, [
      paintCorners(box(0.132, 0.29, 0.138, 0, -0.16, 0, 0.014), legLower),
      paintCorners(box(0.142, 0.085, 0.225, 0, -0.355, -0.032, 0.015), c.shoes),
      paintCorners(box(0.148, 0.035, 0.235, 0, -0.402, -0.032, 0.008), c.sole),
    ]);
  }

  return j;
}

/** Instantiates a procedural stylized character rig ("bot", "chibi", or "voxel"). */
export function createStylizedRig(look: Appearance): StylizedRig {
  if (isDrawnBody(look.bodyId)) return createStudentRig(look.bodyId === "hanfu" ? "ruqun" : look.bodyId);
  const b = new RigBuilder();
  const colours = resolveColours(look);
  const bodyId = look.bodyId === "chibi" || look.bodyId === "voxel" ? look.bodyId : "bot";

  const joints = bodyId === "chibi"
    ? buildChibi(b, look, colours)
    : bodyId === "voxel"
      ? buildVoxelCraft(b, look, colours)
      : buildCyberBot(b, look, colours);
  markNoPick(joints.root);

  let phase = 0;
  let lastT: number | undefined;
  let headVisible = true;

  const pose = (moving: number, speed: number, t: number, onScooter: boolean): void => {
    const dt = lastT === undefined ? 0 : Math.max(0, Math.min(0.15, t - lastT));
    lastT = t;

    const m = onScooter ? 0 : Math.max(0, Math.min(1, moving));
    const runK = Math.max(0, Math.min(1, (speed - 2.6) / 1.4));
    // Past a run (4 m/s) to a sprint (7.6 m/s) the legs go quicker still, so that the feet keep nearer to the ground's pace.
    const sprintK = Math.max(0, Math.min(1, (speed - 4) / 3.6));
    const cadence = (4.2 + runK * 4.4 + sprintK * 3.4) * (0.4 + 0.6 * m);
    if (m > 0.02) phase += dt * cadence;

    joints.root.position.y = onScooter ? DECK : 0;

    if (onScooter) {
      joints.hips.position.y = joints.baseHipsY - 0.02;
      joints.hips.rotation.set(0, 0, 0);
      joints.torso.rotation.set(-0.08, 0, 0);
      joints.head.rotation.set(0.06, 0, 0);

      joints.leftLeg.rotation.set(0.16, 0, 0.03);
      joints.leftShin.rotation.set(-0.22, 0, 0);
      joints.rightLeg.rotation.set(-0.14, 0, -0.03);
      joints.rightShin.rotation.set(-0.10, 0, 0);

      const { armX, armZ, foreX } = joints.scooterReach;
      joints.leftArm.rotation.set(armX, 0, armZ);
      joints.leftForeArm.rotation.set(foreX, 0, 0);
      joints.rightArm.rotation.set(armX, 0, -armZ);
      joints.rightForeArm.rotation.set(foreX, 0, 0);
      return;
    }

    const breathe = (1 - m) * Math.sin(t * 2.1);
    const swing = Math.sin(phase);
    const cosSwing = Math.cos(phase);
    const legAmp = (0.52 + 0.42 * runK) * m;
    const armAmp = (0.44 + 0.44 * runK) * m;
    const bob = Math.abs(swing) * (0.024 + 0.03 * runK) * m + breathe * 0.006;

    joints.hips.position.y = joints.baseHipsY + bob;
    joints.hips.rotation.set(0, cosSwing * 0.06 * m, 0);
    joints.torso.rotation.set(-(0.03 + 0.13 * runK) * m + breathe * 0.015, -cosSwing * 0.08 * m, 0);
    joints.head.rotation.set((0.02 + 0.08 * runK) * m, Math.sin(t * 0.9) * 0.03 * (1 - m), 0);

    // Opposite-phase leg stride with backward-only knee bend (-X)
    const lAngle = swing * legAmp;
    const rAngle = -swing * legAmp;
    const kneeMax = 0.55 + 0.48 * runK;
    joints.leftLeg.rotation.set(lAngle, 0, -0.02);
    joints.leftShin.rotation.set(-Math.max(0, -swing) * kneeMax * m, 0, 0);
    joints.rightLeg.rotation.set(rAngle, 0, 0.02);
    joints.rightShin.rotation.set(-Math.max(0, swing) * kneeMax * m, 0, 0);

    // Opposite-phase arm swing with natural forward elbow bend (+X)
    const elbowBase = 0.24 + 0.62 * runK * m;
    joints.leftArm.rotation.set(-swing * armAmp, 0, -0.08 - breathe * 0.02);
    joints.leftForeArm.rotation.set(elbowBase + Math.max(0, -swing) * 0.35 * m, 0, 0);
    joints.rightArm.rotation.set(swing * armAmp, 0, 0.08 + breathe * 0.02);
    joints.rightForeArm.rotation.set(elbowBase + Math.max(0, swing) * 0.35 * m, 0, 0);
  };

  pose(0, 0, 0, false);

  return {
    root: joints.root,
    hips: joints.hips,
    head: joints.head,
    rightHand: joints.rightHand,
    pose,
    setHeadVisible(visible: boolean): void {
      headVisible = visible;
      joints.head.visible = headVisible;
      joints.head.scale.setScalar(headVisible ? 1 : 1e-3);
    },
    dispose(): void {
      joints.root.removeFromParent();
      for (const g of b.geos) g.dispose();
      for (const m of b.mats) m.dispose();
    },
  };
}
