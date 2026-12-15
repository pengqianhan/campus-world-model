// Procedural, merged vertex-coloured stationary booths, rooftop emblems, and placement ghosts.
import {
  BoxGeometry,
  BufferGeometry,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  type Material,
} from "three";
import {
  BOOTH_PALETTES,
  parseBoothAppearance,
  type Appearance,
  type BoothAppearance,
  type BoothAwningId,
  type BoothEmblemId,
  type BoothStructureId,
} from "../shared/appearance.ts";
import { merged, paintCorners } from "./figureBuild.ts";

const BOOTH_RING_COLOUR = 0x177e75;
/** Where a booth's clerk stands: out front at its left corner, in full view rather than hidden by the counter. */
export const CLERK_SPOT: readonly [number, number, number] = [-1.5, 0, -0.85];
const VALID_GHOST_COLOUR = 0x22c55e;
const INVALID_GHOST_COLOUR = 0xef4444;

interface PaletteSet {
  primary: string;
  secondary: string;
  trim: string;
}

function boothColours(booth: BoothAppearance): PaletteSet {
  const pri = BOOTH_PALETTES[booth.primaryColor] ?? BOOTH_PALETTES[0]!;
  const sec = BOOTH_PALETTES[booth.secondaryColor] ?? BOOTH_PALETTES[1]!;
  return {
    primary: pri.primary,
    secondary: sec.secondary,
    trim: sec.trim,
  };
}

function addStructureParts(
  parts: BufferGeometry[],
  structureId: BoothStructureId,
  c: PaletteSet,
): { roofY: number } {
  const counterTop = "#f7f3eb";
  switch (structureId) {
    case "kiosk": {
      const floor = new BoxGeometry(2.2, 0.08, 1.8);
      floor.translate(0, 0.04, 0);
      const frontWall = new BoxGeometry(2.06, 0.88, 0.42);
      frontWall.translate(0, 0.52, -0.62);
      const fascia = new BoxGeometry(2.08, 0.22, 0.44);
      fascia.translate(0, 0.72, -0.63);
      const counter = new BoxGeometry(2.24, 0.08, 0.58);
      counter.translate(0, 0.98, -0.6);
      const backWall = new BoxGeometry(2.12, 2.16, 0.14);
      backWall.translate(0, 1.14, 0.78);
      parts.push(
        paintCorners(floor, c.trim),
        paintCorners(frontWall, c.primary),
        paintCorners(fascia, c.secondary),
        paintCorners(counter, counterTop),
        paintCorners(backWall, c.primary),
      );
      for (const sx of [-1, 1]) {
        const sideWall = new BoxGeometry(0.12, 0.88, 1.24);
        sideWall.translate(sx * 0.98, 0.52, 0.12);
        parts.push(paintCorners(sideWall, c.primary));
        for (const sz of [-1, 1]) {
          const post = new BoxGeometry(0.11, 2.22, 0.11);
          post.translate(sx * 1.0, 1.15, sz * 0.76);
          parts.push(paintCorners(post, c.trim));
        }
      }
      return { roofY: 2.26 };
    }

    case "cart": {
      const body = new BoxGeometry(1.84, 0.72, 1.12);
      body.translate(0, 0.64, -0.16);
      const stripe = new BoxGeometry(1.86, 0.2, 1.14);
      stripe.translate(0, 0.74, -0.16);
      const counter = new BoxGeometry(2.06, 0.08, 1.32);
      counter.translate(0, 1.04, -0.16);
      const axle = new CylinderGeometry(0.04, 0.04, 2.14, 8);
      axle.rotateZ(Math.PI / 2);
      axle.translate(0, 0.32, -0.16);
      const handle = new CylinderGeometry(0.03, 0.03, 1.1, 8);
      handle.rotateZ(Math.PI / 2);
      handle.translate(0, 0.96, 0.7);
      parts.push(
        paintCorners(body, c.primary),
        paintCorners(stripe, c.secondary),
        paintCorners(counter, counterTop),
        paintCorners(axle, c.trim),
        paintCorners(handle, c.trim),
      );
      for (const sx of [-1, 1]) {
        const wheel = new CylinderGeometry(0.32, 0.32, 0.09, 16);
        wheel.rotateZ(Math.PI / 2);
        wheel.translate(sx * 1.0, 0.32, -0.16);
        const hub = new CylinderGeometry(0.12, 0.12, 0.11, 10);
        hub.rotateZ(Math.PI / 2);
        hub.translate(sx * 1.0, 0.32, -0.16);
        const leg = new BoxGeometry(0.08, 0.28, 0.08);
        leg.translate(sx * 0.78, 0.14, -0.62);
        const bar = new BoxGeometry(0.05, 0.05, 0.32);
        bar.translate(sx * 0.52, 0.96, 0.54);
        parts.push(
          paintCorners(wheel, c.trim),
          paintCorners(hub, c.secondary),
          paintCorners(leg, c.trim),
          paintCorners(bar, c.trim),
        );
        for (const sz of [-0.74, 0.42]) {
          const post = new BoxGeometry(0.075, 1.24, 0.075);
          post.translate(sx * 0.94, 1.66, sz);
          parts.push(paintCorners(post, c.trim));
        }
      }
      return { roofY: 2.28 };
    }

    case "tent": {
      const tableTop = new BoxGeometry(1.88, 0.07, 0.72);
      tableTop.translate(0, 0.9, -0.48);
      const cloth = new BoxGeometry(1.84, 0.84, 0.68);
      cloth.translate(0, 0.45, -0.48);
      const runner = new BoxGeometry(0.76, 0.86, 0.71);
      runner.translate(0, 0.45, -0.48);
      parts.push(
        paintCorners(tableTop, counterTop),
        paintCorners(cloth, c.primary),
        paintCorners(runner, c.secondary),
      );
      for (const sx of [-1, 1]) {
        for (const sz of [-1, 1]) {
          const pole = new CylinderGeometry(0.042, 0.042, 2.24, 8);
          pole.translate(sx * 1.02, 1.12, sz * 0.8);
          const foot = new BoxGeometry(0.14, 0.04, 0.14);
          foot.translate(sx * 1.02, 0.02, sz * 0.8);
          parts.push(paintCorners(pole, "#cbd5e1"), paintCorners(foot, c.trim));
        }
      }
      return { roofY: 2.24 };
    }

    case "counter": {
      const base = new BoxGeometry(2.2, 0.07, 1.72);
      base.translate(0, 0.035, 0);
      const frontDesk = new BoxGeometry(2.14, 0.9, 0.48);
      frontDesk.translate(0, 0.52, -0.58);
      const top = new BoxGeometry(2.24, 0.08, 0.62);
      top.translate(0, 0.99, -0.58);
      const trimBand = new BoxGeometry(2.16, 0.16, 0.5);
      trimBand.translate(0, 0.84, -0.59);
      const header = new BoxGeometry(2.18, 0.16, 0.18);
      header.translate(0, 2.18, 0.64);
      parts.push(
        paintCorners(base, c.trim),
        paintCorners(frontDesk, c.primary),
        paintCorners(top, counterTop),
        paintCorners(trimBand, c.secondary),
        paintCorners(header, c.secondary),
      );
      for (const sx of [-1, 1]) {
        const wing = new BoxGeometry(0.42, 0.9, 0.94);
        wing.translate(sx * 0.88, 0.52, 0.12);
        const wingTop = new BoxGeometry(0.48, 0.08, 0.98);
        wingTop.translate(sx * 0.88, 0.99, 0.12);
        const backPost = new BoxGeometry(0.12, 2.22, 0.14);
        backPost.translate(sx * 0.96, 1.15, 0.64);
        const brace = new BoxGeometry(0.1, 0.1, 1.38);
        brace.translate(sx * 0.96, 2.22, -0.02);
        parts.push(
          paintCorners(wing, c.primary),
          paintCorners(wingTop, counterTop),
          paintCorners(backPost, c.trim),
          paintCorners(brace, c.trim),
        );
      }
      return { roofY: 2.26 };
    }
  }
}

function addAwningParts(
  parts: BufferGeometry[],
  awningId: BoothAwningId,
  roofY: number,
  c: PaletteSet,
): number {
  switch (awningId) {
    case "striped": {
      const count = 9;
      const span = 2.34;
      const slatW = span / count;
      for (let i = 0; i < count; i++) {
        const x = -span / 2 + slatW * (i + 0.5);
        const slat = new BoxGeometry(slatW + 0.005, 0.1, 2.04);
        slat.rotateX(0.12);
        slat.translate(x, roofY + 0.1, -0.08);
        parts.push(paintCorners(slat, i % 2 === 0 ? c.primary : c.secondary));
      }
      const ridge = new BoxGeometry(2.38, 0.12, 0.24);
      ridge.translate(0, roofY + 0.22, 0.78);
      parts.push(paintCorners(ridge, c.trim));
      return roofY + 0.28;
    }

    case "scalloped": {
      const deck = new BoxGeometry(2.32, 0.14, 1.98);
      deck.rotateX(0.1);
      deck.translate(0, roofY + 0.1, -0.06);
      parts.push(paintCorners(deck, c.primary));
      const count = 7;
      const span = 2.24;
      const r = span / (count * 2);
      for (let i = 0; i < count; i++) {
        const x = -span / 2 + r * (i * 2 + 1);
        const cyl = new CylinderGeometry(r, r, 0.1, 10);
        cyl.rotateX(Math.PI / 2);
        cyl.translate(x, roofY - 0.04, -1.03);
        parts.push(paintCorners(cyl, i % 2 === 0 ? c.secondary : c.primary));
      }
      return roofY + 0.24;
    }

    case "flat": {
      const slab = new BoxGeometry(2.38, 0.16, 2.04);
      slab.translate(0, roofY + 0.1, -0.06);
      const fascia = new BoxGeometry(2.44, 0.09, 2.1);
      fascia.translate(0, roofY + 0.14, -0.06);
      parts.push(paintCorners(slab, c.primary), paintCorners(fascia, c.secondary));
      return roofY + 0.2;
    }

    case "arch": {
      const vault = new CylinderGeometry(1.18, 1.18, 1.98, 18, 1, false, -Math.PI / 2, Math.PI);
      // Turned so the half-shell arches up over the booth (rotateX(+PI/2) hung it below like a bowl).
      vault.rotateX(-Math.PI / 2);
      vault.scale(1, 0.36, 1);
      vault.translate(0, roofY + 0.04, -0.05);
      const frontRib = new CylinderGeometry(1.21, 1.21, 0.14, 18, 1, false, -Math.PI / 2, Math.PI);
      frontRib.rotateX(-Math.PI / 2);
      frontRib.scale(1, 0.38, 1);
      frontRib.translate(0, roofY + 0.04, -0.99);
      parts.push(paintCorners(vault, c.primary), paintCorners(frontRib, c.secondary));
      return roofY + 0.46;
    }
  }
}

function addEmblemParts(
  parts: BufferGeometry[],
  emblemId: BoothEmblemId,
  baseY: number,
  c: PaletteSet,
): void {
  const ez = -0.22;
  const plinth = new CylinderGeometry(0.28, 0.34, 0.08, 14);
  plinth.translate(0, baseY + 0.04, ez);
  parts.push(paintCorners(plinth, c.trim));
  const y0 = baseY + 0.08;

  switch (emblemId) {
    case "boba": {
      const cup = new CylinderGeometry(0.24, 0.16, 0.5, 16);
      cup.translate(0, y0 + 0.25, ez);
      const lid = new CylinderGeometry(0.255, 0.255, 0.055, 16);
      lid.translate(0, y0 + 0.51, ez);
      const dome = new SphereGeometry(0.23, 14, 8, 0, Math.PI * 2, 0, Math.PI * 0.5);
      dome.translate(0, y0 + 0.53, ez);
      const straw = new CylinderGeometry(0.032, 0.032, 0.52, 8);
      straw.rotateZ(0.22);
      straw.translate(0.05, y0 + 0.58, ez);
      parts.push(
        paintCorners(cup, "#ebd0b3"),
        paintCorners(lid, "#f8fafc"),
        paintCorners(dome, "#f1f5f9"),
        paintCorners(straw, c.secondary),
      );
      for (let i = 0; i < 6; i++) {
        const a = (i / 6) * Math.PI * 2;
        const pearl = new SphereGeometry(0.044, 8, 6);
        pearl.translate(Math.cos(a) * 0.11, y0 + 0.06, ez + Math.sin(a) * 0.11);
        parts.push(paintCorners(pearl, "#261a15"));
      }
      break;
    }

    case "coffee": {
      const saucer = new CylinderGeometry(0.28, 0.2, 0.04, 16);
      saucer.translate(0, y0 + 0.02, ez);
      const mug = new CylinderGeometry(0.22, 0.16, 0.42, 16);
      mug.translate(0, y0 + 0.24, ez);
      const sleeve = new CylinderGeometry(0.21, 0.185, 0.18, 16);
      sleeve.translate(0, y0 + 0.23, ez);
      const coffee = new CylinderGeometry(0.19, 0.19, 0.03, 14);
      coffee.translate(0, y0 + 0.44, ez);
      const handle = new TorusGeometry(0.11, 0.032, 8, 12);
      handle.translate(0.22, y0 + 0.25, ez);
      parts.push(
        paintCorners(saucer, "#f1ece3"),
        paintCorners(mug, "#faf7f2"),
        paintCorners(sleeve, c.secondary),
        paintCorners(coffee, "#4a2f1d"),
        paintCorners(handle, "#faf7f2"),
      );
      for (let i = 0; i < 3; i++) {
        const steam = new SphereGeometry(0.055 - i * 0.008, 8, 6);
        steam.translate((i - 1) * 0.07, y0 + 0.56 + i * 0.08, ez);
        parts.push(paintCorners(steam, "#f8fafc"));
      }
      break;
    }

    case "book": {
      const stand = new BoxGeometry(0.14, 0.16, 0.14);
      stand.translate(0, y0 + 0.08, ez);
      parts.push(paintCorners(stand, c.trim));
      for (const side of [-1, 1]) {
        const cover = new BoxGeometry(0.32, 0.04, 0.42);
        cover.rotateZ(side * 0.34);
        cover.translate(side * 0.16, y0 + 0.22, ez);
        const pages = new BoxGeometry(0.29, 0.055, 0.38);
        pages.rotateZ(side * 0.34);
        pages.translate(side * 0.155, y0 + 0.255, ez);
        parts.push(paintCorners(cover, c.secondary), paintCorners(pages, "#f5f0e4"));
      }
      break;
    }

    case "club": {
      const mast = new CylinderGeometry(0.03, 0.036, 0.72, 8);
      mast.translate(-0.14, y0 + 0.36, ez);
      const pennant = new ConeGeometry(0.22, 0.52, 4);
      pennant.rotateZ(-Math.PI / 2);
      pennant.scale(1, 0.78, 0.22);
      pennant.translate(0.13, y0 + 0.52, ez);
      const starA = new BoxGeometry(0.16, 0.16, 0.08);
      starA.translate(-0.14, y0 + 0.76, ez);
      const starB = new BoxGeometry(0.16, 0.16, 0.08);
      starB.rotateZ(Math.PI / 4);
      starB.translate(-0.14, y0 + 0.76, ez);
      parts.push(
        paintCorners(mast, c.trim),
        paintCorners(pennant, c.secondary),
        paintCorners(starA, "#f59e0b"),
        paintCorners(starB, "#f59e0b"),
      );
      break;
    }

    case "info": {
      const stem = new CylinderGeometry(0.045, 0.055, 0.22, 8);
      stem.translate(0, y0 + 0.11, ez);
      const badge = new CylinderGeometry(0.32, 0.32, 0.1, 18);
      badge.rotateX(Math.PI / 2);
      badge.translate(0, y0 + 0.44, ez);
      const face = new CylinderGeometry(0.26, 0.26, 0.115, 18);
      face.rotateX(Math.PI / 2);
      face.translate(0, y0 + 0.44, ez);
      const iStem = new BoxGeometry(0.08, 0.2, 0.14);
      iStem.translate(0, y0 + 0.36, ez);
      const iDot = new CylinderGeometry(0.048, 0.048, 0.14, 10);
      iDot.rotateX(Math.PI / 2);
      iDot.translate(0, y0 + 0.55, ez);
      parts.push(
        paintCorners(stem, c.trim),
        paintCorners(badge, c.secondary),
        paintCorners(face, "#f8fafc"),
        paintCorners(iStem, c.secondary),
        paintCorners(iDot, c.secondary),
      );
      break;
    }

    case "megaphone": {
      const stand = new CylinderGeometry(0.04, 0.05, 0.24, 8);
      stand.translate(0, y0 + 0.12, ez + 0.06);
      const cone = new CylinderGeometry(0.075, 0.25, 0.5, 14);
      cone.rotateX(Math.PI / 2 - 0.14);
      cone.translate(0, y0 + 0.34, ez - 0.02);
      const mouth = new TorusGeometry(0.24, 0.032, 8, 16);
      mouth.rotateX(-0.14);
      mouth.translate(0, y0 + 0.38, ez - 0.26);
      const backCap = new SphereGeometry(0.082, 10, 8);
      backCap.translate(0, y0 + 0.3, ez + 0.22);
      parts.push(
        paintCorners(stand, c.trim),
        paintCorners(cone, c.secondary),
        paintCorners(mouth, "#f8fafc"),
        paintCorners(backCap, c.trim),
      );
      break;
    }
  }
}

function buildBoothGeometry(look: Appearance): BufferGeometry {
  const booth = parseBoothAppearance(look.booth);
  const c = boothColours(booth);
  const parts: BufferGeometry[] = [];
  const { roofY } = addStructureParts(parts, booth.structureId, c);
  const emblemBaseY = addAwningParts(parts, booth.awningId, roofY, c);
  addEmblemParts(parts, booth.emblemId, emblemBaseY, c);
  return merged(parts);
}

/**
 * Builds a low-draw-call merged vertex-coloured stationary booth group (~2.2 m x 1.8 m, ~2.6 m tall)
 * facing `-Z`, complete with rooftop emblem and ground presence ring.
 */
export function buildBoothMesh(look: Appearance): Group {
  const group = new Group();
  group.name = "booth-root";

  const bodyMesh = new Mesh(
    buildBoothGeometry(look),
    new MeshLambertMaterial({ vertexColors: true }),
  );
  bodyMesh.name = "booth-body";
  bodyMesh.castShadow = true;
  bodyMesh.receiveShadow = true;

  const ringGeo = new RingGeometry(1.38, 1.56, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMesh = new Mesh(
    ringGeo,
    new MeshBasicMaterial({
      color: BOOTH_RING_COLOUR,
      transparent: true,
      opacity: 0.78,
      depthWrite: false,
    }),
  );
  ringMesh.name = "booth-ring";
  ringMesh.position.y = 0.06;
  ringMesh.renderOrder = 2;
  ringMesh.userData.noPick = true;
  ringMesh.userData.noAO = true;

  group.add(bodyMesh, ringMesh);
  return group;
}

/**
 * Builds a translucent green (valid) or red (invalid) ground footprint ring and booth silhouette
 * for interactive map placement.
 */
export function buildPlacementGhost(look: Appearance, valid: boolean): Group {
  const colour = valid ? VALID_GHOST_COLOUR : INVALID_GHOST_COLOUR;
  const group = new Group();
  group.name = "booth-ghost";

  const ringGeo = new RingGeometry(1.32, 1.54, 36);
  ringGeo.rotateX(-Math.PI / 2);
  const ringMesh = new Mesh(
    ringGeo,
    new MeshBasicMaterial({
      color: colour,
      side: DoubleSide,
      transparent: true,
      opacity: 0.85,
      depthWrite: false,
    }),
  );
  ringMesh.position.y = 0.06;

  const ghostMat = new MeshBasicMaterial({
    color: colour,
    transparent: true,
    opacity: 0.32,
    depthWrite: false,
  });
  const bodyMesh = new Mesh(buildBoothGeometry(look), ghostMat);

  group.add(ringMesh, bodyMesh);
  group.traverse((node) => {
    node.userData.noPick = true;
    node.userData.noAO = true;
    if (node instanceof Mesh) {
      node.castShadow = false;
      node.receiveShadow = false;
      node.raycast = () => {};
    }
  });
  return group;
}

/** Disposes geometries and materials owned by a booth or placement ghost group. */
export function disposeBoothGroup(group: Group): void {
  group.traverse((node) => {
    if (node instanceof Mesh) {
      node.geometry.dispose();
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) (m as Material | undefined)?.dispose();
    }
  });
  group.clear();
}
