// Nine round-headed chibi students drawn from code alone, facing -Z with feet at y = 0:
// in ancient costume, "ruqun" (Hanfu Girl) and "scholar" (Scholar Boy); in modern clothes, "hoodie"
// (Hoodie Girl), "varsity" (Varsity Boy), "gown" (Graduate Girl), "track" (Track Boy), "overalls"
// (Overalls Girl), "raincoat" (Raincoat Boy) and "labcoat" (Lab Coat Boy). A tenth, "coder" (the Vibe Coder), stands
// only at the Vibe Coding Club's booth. They share one skeleton, face painter and gait;
// clothes, hair and what they carry differ.
// The build follows the maintainer's own procedural characters (open-sky-mirage-world, MIT): smooth lofted
// garments, flat ribbon locks, a face painted onto the head. Their WebGPU node materials become WebGL
// Lambert materials here, with the face, hair sheen and hem embroidery painted into small canvases.
// Original designs: no character, costume or colouring from any show.
import {
  BoxGeometry,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  DoubleSide,
  Euler,
  Color,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshLambertMaterial,
  Object3D,
  Quaternion,
  SRGBColorSpace,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
  type Texture,
} from "three";
import type { BeardFit } from "./figureGear.ts";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import type { StylizedRig } from "./stylizedFigures.ts";
import { DECK } from "./rides.ts";

const TAU = Math.PI * 2;
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const clamp = (v: number, lo: number, hi: number): number => Math.min(hi, Math.max(lo, v));

export type StudentKind = "ruqun" | "scholar" | "hoodie" | "varsity" | "gown" | "track" | "overalls" | "raincoat" | "labcoat" | "coder";

// Three heads tall, in character units; the model scale brings the crown to about 1.5 m (about 1.65 m to the top of the futou).
const MODEL_SCALE: Record<StudentKind, number> = { ruqun: 1.07, scholar: 1.05, hoodie: 1.07, varsity: 1.08, gown: 1.05, track: 1.08, overalls: 1.04, raincoat: 1.06, labcoat: 1.07, coder: 1.07 };
const HIPS_Y = 0.5, NECK_Y = 0.365, HEAD_HEIGHT = 0.54, HEAD_MID = HEAD_HEIGHT / 2, HEAD_SCALE = 0.9;
const SHOULDER_Y = 0.27;
const THIGH = 0.24, SHIN = 0.26, TOE = 0.136, HEEL = 0.076;
const RX = 0.285 * 1.03, RZ = 0.25; // skull radii: a soft, slightly round face

const C = {
  skin: "#f8d5bf",
  ru: "#d6e6f2", // short jacket: pale sky
  ruDeep: "#a9c4d8",
  trim: "#3f7f86", // collar and cuffs: deep teal
  inner: "#fbf7ee",
  skirtTop: "#8fcbb6", // chest-high skirt: jade, deepening toward the hem
  skirtHem: "#3f8a7f",
  hemBand: "#e3c072",
  hemThread: "#fff7e2",
  sash: "#e8735f", // coral chest ribbon and shoes
  shawl: "#fde9dc", // pibo: pale peach gauze
  sole: "#f2e6d0",
  hair: "#2b2127",
  hairDeep: "#171116",
  hairLight: "#8a7a88",
  gold: "#d9b56a",
  jade: "#7cc4a8",
  mark: "#d8434f", // huadian on the forehead
};

// The Poetry Club student: wine-red round-collar robe, black futou and boots, a gold-plaqued belt.
const M = {
  skin: "#f3cfb4",
  robe: "#7d3a42",
  robeDeep: "#5a2730",
  inner: "#f4efe4",
  trousers: "#e9e1d0",
  belt: "#26201f",
  gold: "#d9b56a",
  futou: "#1d1a1f",
  boots: "#211d1f",
  sole: "#e8dfcf",
  fan: "#efe2c2",
  fanRib: "#9a7148",
  hair: "#231c1f",
  hairDeep: "#120e10",
  hairLight: "#77707c",
};

// The Hoodie Girl: oversized lilac hoodie, khaki wide-leg cargo trousers, chunky white sneakers, mint scrunchie.
const H = {
  skin: "#f9d8c4",
  hoodie: "#c3b1e1",
  hoodieDeep: "#a896cc",
  rib: "#b3a1d8",
  string: "#f6f3ec",
  cargo: "#c9b48c",
  cargoDeep: "#a99569",
  sneaker: "#f6f4ef",
  sole: "#e1dbd0",
  accent: "#7fd1b9",
  hair: "#3b2a25",
  hairDeep: "#22171a",
  hairLight: "#9a7f74",
};

// The Varsity Boy: navy varsity jacket with cream sleeves (no lettering), white tee, light jeans, white sneakers.
const V = {
  skin: "#efc6a6",
  jacket: "#2f3f68",
  jacketDeep: "#222e4c",
  sleeve: "#eee4cf",
  cream: "#efe6d2",
  snap: "#d8d2c4",
  tee: "#f7f6f2",
  jeans: "#7f9fc6",
  jeansDeep: "#62819f",
  sneaker: "#f5f4ef",
  sole: "#e1dbd0",
  patch: "#d9a441",
  hair: "#2b211d",
  hairDeep: "#16100d",
  hairLight: "#80706a",
};

// The Graduate Girl: black gown with bell sleeves, a gold stole, a mortarboard with its tassel, a rolled diploma.
const G = {
  skin: "#f6d0b8",
  gown: "#2a2730",
  gownDeep: "#1a181e",
  stole: "#e2b34a",
  blouse: "#f4efe6",
  tights: "#3a3236",
  shoes: "#3a2e2c",
  board: "#1c1a20",
  scroll: "#f3ead6",
  ribbon: "#c8463f",
  hair: "#4a2f25",
  hairDeep: "#2a1a14",
  hairLight: "#a88070",
};

// The Track Boy: teal tracksuit with a single white stripe, red sweatband, running shoes on orange soles.
const T = {
  skin: "#e6b48f",
  jacket: "#2a9d8f",
  jacketDeep: "#1f7a6f",
  stripe: "#f4f1ea",
  pants: "#3b4048",
  pantsDeep: "#2c3036",
  shoe: "#f5f4ef",
  sole: "#f28c38",
  band: "#e4574c",
  hair: "#2a1f1a",
  hairDeep: "#150f0c",
  hairLight: "#7d6a60",
};

// The Overalls Girl: red-and-white striped tee, denim dungaree shorts, white socks, red canvas shoes, space buns.
const O = {
  skin: "#f8d3bd",
  teeA: "#f7f3ea",
  teeB: "#d9534f",
  denim: "#5d7fb5",
  denimDeep: "#48669a",
  button: "#e0b04a",
  sock: "#f7f3ea",
  shoe: "#d9534f",
  sole: "#f3efe6",
  hair: "#7a4a2c",
  hairDeep: "#4a2a18",
  hairLight: "#c48c64",
};

// The Raincoat Boy: yellow raincoat with toggles, grey trousers, navy rain boots, a furled blue umbrella.
const R = {
  skin: "#f1c9aa",
  coat: "#f2c94c",
  coatDeep: "#d6aa2a",
  toggle: "#7a5a3a",
  pants: "#4a5160",
  boots: "#2f4a6b",
  bootsSole: "#1f2f45",
  umbrella: "#3d7dd8",
  handle: "#6b4a30",
  hair: "#5a3b28",
  hairDeep: "#331f14",
  hairLight: "#a5806a",
};

// The Lab Coat Boy: an open white lab coat over a blue shirt and navy tie, a pen in the pocket, a flask.
const LC = {
  skin: "#f3cdb0",
  coat: "#f4f5f1",
  coatDeep: "#d5dad6",
  shirt: "#9cc2e4",
  tie: "#2f4a6b",
  pants: "#4a4f5a",
  shoes: "#6b4a33",
  sole: "#3a2a1e",
  pen: "#3d7dd8",
  glass: "#a9d6e0",
  liquid: "#4fcf8f",
  hair: "#2e2420",
  hairDeep: "#17110e",
  hairLight: "#80695c",
};

// The Vibe Coder, the Vibe Coding Club's own figure: an open charcoal zip hoodie over an off-white tee with an
// orange </> on the chest (the club's hardware orange), headphones round the neck, a stickered laptop, joggers and
// white high-tops on orange soles.
const K = {
  skin: "#f1c9a8",
  hoodie: "#2e3138",
  hoodieDeep: "#1e2025",
  tee: "#efeee9",
  code: "#ff6e00",
  led: "#ff3529",
  joggers: "#454a54",
  joggersDeep: "#33373f",
  sneaker: "#f4f3ee",
  sole: "#ff6e00",
  laptop: "#c9cdd3",
  laptopDeep: "#9a9fa8",
  phones: "#efede7",
  band: "#26282d",
  hair: "#211b18",
  hairDeep: "#100c0b",
  hairLight: "#6e625b",
};

interface Pal { skin: string; hair: string; hairDeep: string; hairLight: string }
const PALS: Record<StudentKind, Pal> = { ruqun: C, scholar: M, hoodie: H, varsity: V, gown: G, track: T, overalls: O, raincoat: R, labcoat: LC, coder: K };

/** What tells the two faces apart. */
interface FaceLook {
  blush: number;
  eyeRy: number;
  iris: [string, string, string];
  browWidth: number;
  browArch: number;
  browY: number;
  flick: number;
  huadian: boolean;
}
const FACE: Record<StudentKind, FaceLook> = {
  ruqun: { blush: 0.5, eyeRy: 0.066, iris: ["#3d2218", "#5b3524", "#e0a56c"], browWidth: 0.0085, browArch: 0.014, browY: 0.302, flick: 1, huadian: true },
  scholar: { blush: 0.18, eyeRy: 0.058, iris: ["#241c18", "#3f2e24", "#b98d5e"], browWidth: 0.012, browArch: 0.006, browY: 0.292, flick: 0.4, huadian: false },
  hoodie: { blush: 0.42, eyeRy: 0.066, iris: ["#2c1f2a", "#4f3346", "#c58fa3"], browWidth: 0.009, browArch: 0.012, browY: 0.3, flick: 0.9, huadian: false },
  varsity: { blush: 0.15, eyeRy: 0.056, iris: ["#1f1814", "#3b2a20", "#a57b52"], browWidth: 0.0125, browArch: 0.004, browY: 0.29, flick: 0.35, huadian: false },
  gown: { blush: 0.38, eyeRy: 0.064, iris: ["#22263a", "#3f4a6e", "#9fb4d8"], browWidth: 0.0088, browArch: 0.012, browY: 0.3, flick: 0.85, huadian: false },
  track: { blush: 0.22, eyeRy: 0.058, iris: ["#1d1712", "#3a2a1e", "#b08550"], browWidth: 0.0135, browArch: 0.003, browY: 0.288, flick: 0.3, huadian: false },
  overalls: { blush: 0.52, eyeRy: 0.068, iris: ["#25301f", "#4a5a32", "#b5c27a"], browWidth: 0.0085, browArch: 0.013, browY: 0.304, flick: 0.95, huadian: false },
  labcoat: { blush: 0.2, eyeRy: 0.06, iris: ["#1c2230", "#34405a", "#8ea6c8"], browWidth: 0.012, browArch: 0.005, browY: 0.292, flick: 0.4, huadian: false },
  coder: { blush: 0.16, eyeRy: 0.06, iris: ["#1d1915", "#3a2e24", "#a8845a"], browWidth: 0.0125, browArch: 0.006, browY: 0.292, flick: 0.35, huadian: false },
  raincoat: { blush: 0.3, eyeRy: 0.062, iris: ["#2a1d15", "#55392a", "#c8925e"], browWidth: 0.011, browArch: 0.008, browY: 0.296, flick: 0.4, huadian: false },
};

/** Hip height that keeps the lower sole on the ground. */
function legReach(thighSwing: number, kneeBend: number): number {
  const shin = thighSwing + kneeBend;
  const foot = shin > 0 ? TOE * Math.sin(shin) : HEEL * Math.sin(-shin);
  return THIGH * Math.cos(thighSwing) + SHIN * Math.cos(shin) + foot;
}

type Ring = [number, number, number, number?];

/** Catmull-Rom resampling, so a few hand-picked rings give a smooth silhouette. */
function smoothRings(rings: Ring[], perSpan = 4): Ring[] {
  if (rings.length < 3) return rings;
  const out: Ring[] = [];
  for (let k = 0; k < rings.length - 1; k++) {
    const p0 = rings[Math.max(k - 1, 0)]!, p1 = rings[k]!, p2 = rings[k + 1]!, p3 = rings[Math.min(k + 2, rings.length - 1)]!;
    for (let s = 0; s < perSpan; s++) {
      const t = s / perSpan;
      out.push(p1.map((_, c) => {
        const a = p0[c] ?? 0, b = p1[c] ?? 0, d = p2[c] ?? 0, e = p3[c] ?? 0;
        return 0.5 * (2 * b + (d - a) * t + (2 * a - 5 * b + 4 * d - e) * t * t + (3 * b - a - 3 * d + e) * t * t * t);
      }) as Ring);
    }
  }
  out.push(rings[rings.length - 1]!);
  return out;
}

function finish(positions: number[], colors: number[], uvs: number[], indices: number[]): BufferGeometry {
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(positions, 3));
  g.setAttribute("color", new Float32BufferAttribute(colors, 3));
  g.setAttribute("uv", new Float32BufferAttribute(uvs, 2));
  g.setIndex(indices);
  g.computeVertexNormals();
  return g;
}

interface LoftOpts { segments?: number; start?: number; arc?: number; pleats?: number; pleatCount?: number; perSpan?: number; shade?: number }

/**
 * Surface of revolution through rings of [y, radiusX, radiusZ, offsetZ?], seam at the back with welded normals.
 * uv.y runs along the rings; pleats fold the cloth more toward the last ring, shaded in the vertex colours.
 */
function loft(rings: Ring[], { segments = 40, start = Math.PI, arc = TAU, pleats = 0, pleatCount = 10, perSpan = 4, shade = 0.34 }: LoftOpts = {}): BufferGeometry {
  const dense = smoothRings(rings, perSpan), positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  const n = dense.length, full = Math.abs(arc - TAU) < 1e-4;
  for (let j = 0; j < n; j++) {
    const [y, rx, rz, z = 0] = dense[j]!, t = j / (n - 1);
    for (let i = 0; i <= segments; i++) {
      const a = start + (arc * i) / segments;
      const wave = Math.cos(a * pleatCount);
      const fold = 1 + pleats * Math.pow(t, 1.15) * wave;
      positions.push(Math.sin(a) * rx * fold, y, Math.cos(a) * rz * fold + z);
      const ao = pleats ? 1 - shade * Math.pow(t, 1.1) * (0.5 - 0.5 * wave) : 1;
      colors.push(ao, ao, ao);
      uvs.push(i / segments, t);
    }
  }
  const outward = dense[0]![0] > dense[n - 1]![0];
  for (let j = 0; j < n - 1; j++) for (let i = 0; i < segments; i++) {
    const a = j * (segments + 1) + i, b = a + segments + 1;
    if (outward) indices.push(a, b, a + 1, b, b + 1, a + 1);
    else indices.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = finish(positions, colors, uvs, indices);
  if (full) weldSeam(g, n, segments + 1);
  return g;
}

/** Averages the normals of the first and last column of a rows x cols grid, hiding the seam. */
function weldSeam(g: BufferGeometry, rows: number, cols: number): void {
  const normal = g.getAttribute("normal");
  for (let j = 0; j < rows; j++) {
    const a = j * cols, b = a + cols - 1;
    const nx = normal.getX(a) + normal.getX(b), ny = normal.getY(a) + normal.getY(b), nz = normal.getZ(a) + normal.getZ(b);
    const len = Math.hypot(nx, ny, nz) || 1;
    normal.setXYZ(a, nx / len, ny / len, nz / len);
    normal.setXYZ(b, nx / len, ny / len, nz / len);
  }
}

interface RibbonOpts { width?: number; thick?: number; outFrom?: [number, number, number]; taper?: boolean; rootWidth?: number; steps?: number; sides?: number; rootShade?: number; tipStart?: number; tipPower?: number }

/** Flat tube: wide along the surface, thin along `outFrom`. Tapered it is a hair lock, untapered a strap. */
function ribbon(points: [number, number, number][], { width = 0.03, thick = 0.012, outFrom = [0, HEAD_MID, 0], taper = true, rootWidth = 0.55, steps = 16, sides = 10, rootShade = 0.68, tipStart = 0.62, tipPower = 0.5 }: RibbonOpts = {}): BufferGeometry {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(...p)));
  const center = new Vector3(...outFrom), positions: number[] = [], colors: number[] = [], uvs: number[] = [], indices: number[] = [];
  const T = new Vector3(), R = new Vector3(), B = new Vector3(), N = new Vector3(), P = new Vector3();
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    curve.getPointAt(t, P);
    curve.getTangentAt(t, T);
    R.copy(P).sub(center).normalize();
    B.crossVectors(T, R).normalize();
    N.crossVectors(B, T).normalize();
    let w = width, h = thick;
    if (taper) {
      const grow = lerp(rootWidth, 1, Math.sin((Math.min(t / 0.4, 1) * Math.PI) / 2));
      const tip = t > tipStart ? Math.pow(Math.max(1 - (t - tipStart) / (1 - tipStart), 0), tipPower) : 1;
      w = width * grow * tip;
      h = thick * grow * Math.max(tip, 0.25);
    }
    for (let j = 0; j <= sides; j++) {
      const a = (TAU * j) / sides, cs = Math.cos(a), sn = Math.sin(a);
      positions.push(P.x + B.x * cs * w + N.x * sn * h, P.y + B.y * cs * w + N.y * sn * h, P.z + B.z * cs * w + N.z * sn * h);
      const ao = lerp(rootShade, 1, Math.min(t / 0.22, 1)) * (0.86 + 0.14 * Math.max(sn, 0));
      colors.push(ao, ao, ao);
      uvs.push(t, j / sides);
    }
  }
  for (let i = 0; i < steps; i++) for (let j = 0; j < sides; j++) {
    const a = i * (sides + 1) + j, b = a + sides + 1;
    indices.push(a, b, a + 1, a + 1, b, b + 1);
  }
  return finish(positions, colors, uvs, indices);
}

/** Gives a stock three.js shape the colour attribute the merged meshes share. */
function withColour(g: BufferGeometry): BufferGeometry {
  const n = g.getAttribute("position").count;
  g.setAttribute("color", new Float32BufferAttribute(new Float32Array(n * 3).fill(1), 3));
  return g;
}

/** Multiplies the vertex colours by `tint`, so one material can carry many colours. */
function tinted(g: BufferGeometry, tint: string): BufferGeometry {
  const c = new Color(tint), col = g.getAttribute("color");
  for (let i = 0; i < col.count; i++) col.setXYZ(i, col.getX(i) * c.r, col.getY(i) * c.g, col.getZ(i) * c.b);
  return g;
}

/** Adds a soft rim light to a Lambert material: the cartoon read of the original node materials. */
function withRim(m: MeshLambertMaterial, tint: string, strength: number): MeshLambertMaterial {
  const rim = new Color(tint).multiplyScalar(strength);
  m.onBeforeCompile = (s) => {
    s.uniforms.uRim = { value: rim };
    s.fragmentShader = s.fragmentShader
      .replace("#include <common>", "#include <common>\nuniform vec3 uRim;")
      .replace(
        "#include <opaque_fragment>",
        "outgoingLight += uRim * pow(1.0 - saturate(dot(normal, normalize(vViewPosition))), 2.8);\n#include <opaque_fragment>",
      );
  };
  m.customProgramCacheKey = () => `student-rim-${rim.getHexString()}`;
  return m;
}

// ---- Painted textures --------------------------------------------------------------------------

function canvas(size: number): [HTMLCanvasElement, CanvasRenderingContext2D] | undefined {
  if (typeof document === "undefined") return undefined; // unit tests build the rig without a DOM
  const el = document.createElement("canvas");
  el.width = el.height = size;
  const ctx = el.getContext("2d");
  return ctx ? [el, ctx] : undefined;
}

function texture(el: HTMLCanvasElement): Texture {
  const t = new CanvasTexture(el);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// The face canvas spans head-local x in [-FACE_W, FACE_W] and y in [0, HEAD_HEIGHT].
const FACE_W = 0.3, FACE_PX = 512;
const fx = (x: number): number => (x / (2 * FACE_W) + 0.5) * FACE_PX;
const fy = (y: number): number => (1 - y / HEAD_HEIGHT) * FACE_PX;
const fs = (d: number): number => (d / (2 * FACE_W)) * FACE_PX;

/** Paints the face: blush, big glossy eyes (or closed lids), brows, nose, mouth and a huadian. */
function paintFace(open: boolean, P: Pal, L: FaceLook): Texture | undefined {
  const made = canvas(FACE_PX);
  if (!made) return undefined;
  const [el, g] = made;
  g.fillStyle = P.skin;
  g.fillRect(0, 0, FACE_PX, FACE_PX);
  const eyeX = 0.108 * 1.03, eyeY = 0.2, eyeRx = 0.052, eyeRy = L.eyeRy;
  for (const side of [-1, 1]) {
    // Blush: low and wide.
    const bx = fx(side * 0.17 * 1.03), by = fy(0.128);
    const blush = g.createRadialGradient(bx, by, 0, bx, by, fs(0.07));
    blush.addColorStop(0, `rgba(245,143,134,${L.blush})`);
    blush.addColorStop(1, "rgba(245,143,134,0)");
    g.fillStyle = blush;
    g.save();
    g.translate(bx, by);
    g.scale(1, 0.55);
    g.translate(-bx, -by);
    g.fillRect(bx - fs(0.08), by - fs(0.08), fs(0.16), fs(0.16));
    g.restore();

    const ex = fx(side * eyeX), ey = fy(eyeY), rx = fs(eyeRx), ry = fs(eyeRy);
    g.save();
    g.translate(ex, ey);
    g.rotate(-side * 0.02); // outer corners lifted a touch
    if (open) {
      g.fillStyle = "#fffaf3";
      g.beginPath();
      g.ellipse(0, 0, rx, ry, 0, 0, TAU);
      g.fill();
      g.save();
      g.clip();
      const iris = g.createLinearGradient(0, -ry, 0, ry);
      iris.addColorStop(0, L.iris[0]);
      iris.addColorStop(0.45, L.iris[1]);
      iris.addColorStop(1, L.iris[2]);
      g.fillStyle = iris;
      g.beginPath();
      g.ellipse(0, fs(0.002), rx * 0.9, ry * 1.02, 0, 0, TAU);
      g.fill();
      g.fillStyle = "#140e12";
      g.beginPath();
      g.ellipse(0, -fs(0.004), rx * 0.47, ry * 0.52, 0, 0, TAU);
      g.fill();
      // Upper lid shadow.
      const lid = g.createLinearGradient(0, -ry, 0, -ry * 0.2);
      lid.addColorStop(0, "rgba(26,20,40,0.55)");
      lid.addColorStop(1, "rgba(26,20,40,0)");
      g.fillStyle = lid;
      g.fillRect(-rx, -ry, rx * 2, ry);
      g.restore();
      g.fillStyle = "#ffffff";
      g.beginPath();
      g.ellipse(-rx * 0.32, -ry * 0.34, rx * 0.34, ry * 0.28, 0, 0, TAU);
      g.fill();
      g.globalAlpha = 0.92;
      g.beginPath();
      g.ellipse(rx * 0.3, ry * 0.28, rx * 0.13, ry * 0.1, 0, 0, TAU);
      g.fill();
      g.globalAlpha = 1;
      // Upper lash: a crescent thick on top, thinning to the corners, flicked out at the tail.
      g.fillStyle = P.hairDeep;
      g.beginPath();
      g.ellipse(0, fs(0.004), rx + fs(0.006), ry + fs(0.007), 0, Math.PI * 1.08, Math.PI * 1.92);
      g.ellipse(0, fs(0.008), rx * 1.0, ry, 0, Math.PI * 1.92, Math.PI * 1.08, true);
      g.fill();
      g.beginPath();
      g.moveTo(side * rx * 0.92, -ry * 0.35);
      g.quadraticCurveTo(side * (rx + fs(0.016 * L.flick)), -ry * 0.62, side * (rx + fs(0.02 * L.flick)), -ry * (0.45 + 0.33 * L.flick));
      g.lineTo(side * rx * 0.8, -ry * 0.6);
      g.fill();
      g.strokeStyle = "rgba(162,105,95,0.5)";
      g.lineWidth = fs(0.003);
      g.beginPath();
      g.ellipse(0, ry * 0.15, rx * 0.42, ry * 0.95, 0, Math.PI * 0.35, Math.PI * 0.65);
      g.stroke();
    } else {
      // Closed: a soft downward arc with the same flick.
      g.strokeStyle = P.hairDeep;
      g.lineCap = "round";
      g.lineWidth = fs(0.007);
      g.beginPath();
      g.ellipse(0, -ry * 0.2, rx * 1.02, ry * 0.42, 0, Math.PI * 0.05, Math.PI * 0.95);
      g.stroke();
    }
    g.restore();

    // Brow: thin and arched (willow-leaf), or straighter and bolder.
    g.strokeStyle = P.hair;
    g.lineCap = "round";
    g.lineWidth = fs(L.browWidth);
    g.beginPath();
    const by0 = fy(L.browY);
    g.moveTo(fx(side * (eyeX - 0.036)), by0 + fs(0.002));
    g.quadraticCurveTo(fx(side * eyeX), by0 - fs(L.browArch), fx(side * (eyeX + 0.04)), by0 + fs(0.006 - L.browArch * 0.3));
    g.stroke();
  }
  // Nose: a soft dot.
  g.fillStyle = "rgba(208,106,102,0.42)";
  g.beginPath();
  g.ellipse(fx(0), fy(0.124), fs(0.0075), fs(0.005), 0, 0, TAU);
  g.fill();
  // Mouth: a small upward curve.
  g.strokeStyle = "#c9605e";
  g.lineWidth = fs(0.0055);
  g.lineCap = "round";
  g.beginPath();
  g.moveTo(fx(-0.017), fy(0.09));
  g.quadraticCurveTo(fx(0), fy(0.079), fx(0.017), fy(0.09));
  g.stroke();
  // Huadian: three small petals between the brows.
  g.fillStyle = C.mark;
  if (L.huadian) for (const a of [-0.5, 0, 0.5]) {
    g.save();
    g.translate(fx(0), fy(0.352));
    g.rotate(a);
    g.beginPath();
    g.ellipse(0, -fs(0.008), fs(0.0042), fs(0.0095), 0, 0, TAU);
    g.fill();
    g.restore();
  }
  return texture(el);
}

/** Scalp: dark-to-mid gradient with a jagged "angel ring" highlight across the crown. */
function paintHairCap(P: Pal): Texture | undefined {
  const made = canvas(256);
  if (!made) return undefined;
  const [el, g] = made;
  const grad = g.createLinearGradient(0, 256, 0, 0); // uv.y: 0 at the crown, 1 at the hairline
  grad.addColorStop(0, P.hairDeep);
  grad.addColorStop(0.55, P.hair);
  grad.addColorStop(1, P.hairDeep);
  g.fillStyle = grad;
  g.fillRect(0, 0, 256, 256);
  g.fillStyle = P.hairLight;
  g.globalAlpha = 0.3;
  g.beginPath();
  for (let i = 0; i <= 256; i++) {
    const a = (i / 256) * TAU, y = 256 * (1 - 0.5 - Math.sin(a * 4) * 0.012);
    const h = 6 * (0.7 + 0.3 * Math.sin(a * 26));
    if (i === 0) g.moveTo(i, y - h);
    else g.lineTo(i, y - h);
  }
  for (let i = 256; i >= 0; i--) {
    const a = (i / 256) * TAU, y = 256 * (1 - 0.5 - Math.sin(a * 4) * 0.012);
    g.lineTo(i, y + 4);
  }
  g.fill();
  return texture(el);
}

/** Hanging hair: uv.x runs root to tip, with a sheen band a third of the way down. */
function paintHairFlow(P: Pal): Texture | undefined {
  const made = canvas(128);
  if (!made) return undefined;
  const [el, g] = made;
  const grad = g.createLinearGradient(0, 0, 128, 0);
  grad.addColorStop(0, P.hair);
  grad.addColorStop(1, P.hairDeep);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const sheen = g.createLinearGradient(0, 0, 128, 0);
  sheen.addColorStop(0.18, "rgba(138,122,136,0)");
  sheen.addColorStop(0.3, "rgba(138,122,136,0.5)");
  sheen.addColorStop(0.44, "rgba(138,122,136,0)");
  g.fillStyle = sheen;
  g.fillRect(0, 0, 128, 128);
  return texture(el);
}

/** Skirt: one colour deepening toward the hem, then a band of embroidered lozenges between two stitch lines. */
function paintSkirt(topColour: string, hemColour: string, band: string, thread: string): Texture | undefined {
  const made = canvas(512);
  if (!made) return undefined;
  const [el, g] = made;
  const H = 512, bandTop = 0.88;
  const grad = g.createLinearGradient(0, H, 0, 0); // canvas bottom is uv.y = 0, the waist
  grad.addColorStop(0, topColour);
  grad.addColorStop(0.15, topColour);
  grad.addColorStop(1, hemColour);
  g.fillStyle = grad;
  g.fillRect(0, 0, 512, H);
  const top = H * (1 - 1), bottom = H * (1 - bandTop); // band from uv.y 0.88 to 1
  g.fillStyle = band;
  g.fillRect(0, top, 512, bottom - top);
  const span = bottom - top, repeat = 22, cell = 512 / repeat;
  g.fillStyle = thread;
  for (let k = 0; k < repeat; k++) {
    const cx = (k + 0.5) * cell, cy = top + span / 2;
    g.beginPath();
    g.moveTo(cx, cy - span * 0.3);
    g.lineTo(cx + cell * 0.3, cy);
    g.lineTo(cx, cy + span * 0.3);
    g.lineTo(cx - cell * 0.3, cy);
    g.closePath();
    g.fill();
    g.fillStyle = band;
    g.beginPath();
    g.arc(cx, cy, span * 0.08, 0, TAU);
    g.fill();
    g.fillStyle = thread;
  }
  g.fillRect(0, top + span * 0.06, 512, 1.5);
  g.fillRect(0, top + span * 0.92, 512, 1.5);
  return texture(el);
}

/** Horizontal stripes along uv.y: a striped tee on the torso, rings round the sleeves. */
function paintStripes(a: string, b: string, bands: number): Texture | undefined {
  const made = canvas(64);
  if (!made) return undefined;
  const [el, g] = made;
  for (let k = 0; k < bands; k++) {
    g.fillStyle = k % 2 ? b : a;
    g.fillRect(0, (k * 64) / bands, 64, 64 / bands + 1);
  }
  return texture(el);
}

// ---- The rig -----------------------------------------------------------------------------------

/** Builds one of the four students. Colours are part of each design, so the studio palette does not change them. */
export function createStudentRig(kind: StudentKind): StylizedRig {
  const P = PALS[kind];
  const geos: BufferGeometry[] = [];
  const mats: Material[] = [];
  const texs: Texture[] = [];
  const own = <M extends Material>(m: M): M => (mats.push(m), m);
  const tex = (t: Texture | undefined): Texture | null => (t ? (texs.push(t), t) : null);

  const lit = own(withRim(new MeshLambertMaterial({ vertexColors: true }), "#fff1dc", 0.14));
  const faceOpen = tex(paintFace(true, P, FACE[kind])), faceShut = tex(paintFace(false, P, FACE[kind]));
  const face = own(withRim(new MeshLambertMaterial({ map: faceOpen, color: faceOpen ? "#ffffff" : P.skin }), "#ffd9c4", 0.12));
  const hairCap = own(withRim(new MeshLambertMaterial({ vertexColors: true, map: tex(paintHairCap(P)), color: "#ffffff" }), P.hairLight, 0.16));
  const hairFlow = own(withRim(new MeshLambertMaterial({ vertexColors: true, map: tex(paintHairFlow(P)), color: "#ffffff" }), P.hairLight, 0.16));
  // The shawl is sheer: light, and a little see-through.
  const gauze = own(withRim(new MeshLambertMaterial({ vertexColors: true, side: DoubleSide, transparent: true, opacity: 0.78 }), "#fff6ea", 0.2));
  const skirtTop = kind === "ruqun" ? C.skirtTop : kind === "gown" ? G.gown : M.robe;
  const skirtMap = tex(
    kind === "ruqun" ? paintSkirt(C.skirtTop, C.skirtHem, C.hemBand, C.hemThread)
      : kind === "scholar" ? paintSkirt(M.robe, M.robeDeep, M.robeDeep, M.gold)
        : kind === "gown" ? paintSkirt(G.gown, G.gownDeep, G.gownDeep, G.gown)
          : undefined,
  );
  const stripeMap = kind === "overalls" ? tex(paintStripes(O.teeA, O.teeB, 12)) : null;
  const stripes = own(withRim(new MeshLambertMaterial({ vertexColors: true, map: stripeMap, color: stripeMap ? "#ffffff" : O.teeA }), "#fff1dc", 0.14));
  const skirtMat = own(withRim(new MeshLambertMaterial({ vertexColors: true, map: skirtMap, color: skirtMap ? "#ffffff" : skirtTop, side: DoubleSide }), "#fff1dc", 0.14));
  // Without a DOM the hair keeps its colour through the vertex tint instead of the painted map.
  const hairTint = (g: BufferGeometry): BufferGeometry => (hairCap.map ? g : tinted(g, P.hair));

  // Parts collected per (joint, material) and merged into one mesh each.
  const batches = new Map<Object3D, Map<Material, BufferGeometry[]>>();
  const add = (parent: Object3D, g: BufferGeometry, m: Material = lit): void => {
    let byMat = batches.get(parent);
    if (!byMat) batches.set(parent, (byMat = new Map()));
    const list = byMat.get(m) ?? [];
    list.push(g);
    byMat.set(m, list);
  };
  const solid = (parent: Object3D, g: BufferGeometry, tint: string): void => add(parent, tinted(g, tint));
  const sphereBase = withColour(new SphereGeometry(1, 20, 14));
  const placed = (g: BufferGeometry, pos: [number, number, number], scale: [number, number, number], rot: [number, number, number] = [0, 0, 0]): BufferGeometry =>
    g.applyMatrix4(new Matrix4().compose(new Vector3(...pos), new Quaternion().setFromEuler(new Euler(...rot)), new Vector3(...scale)));
  const orb = (parent: Object3D, pos: [number, number, number], scale: [number, number, number], tint: string, rot?: [number, number, number]): void =>
    solid(parent, placed(sphereBase.clone(), pos, scale, rot), tint);
  const ring = (parent: Object3D, pos: [number, number, number], radius: number, tube: number, tint: string, rot: [number, number, number]): void =>
    solid(parent, placed(withColour(new TorusGeometry(radius, tube, 10, 40)), pos, [1, 1, 1], rot), tint);
  const joint = (parent: Object3D, name: string, pos: [number, number, number]): Group => {
    const j = new Group();
    j.name = name;
    j.position.set(...pos);
    parent.add(j);
    return j;
  };
  const strap = (parent: Object3D, points: [number, number, number][], width: number, thick: number, tint: string, outFrom: [number, number, number]): void =>
    solid(parent, ribbon(points, { width, thick, outFrom, taper: false, rootShade: 1 }), tint);

  // ---- Skeleton --------------------------------------------------------------------------------
  const root = new Group();
  root.name = "stylized-rig";
  const model = joint(root, "student-model", [0, 0, 0]);
  model.rotation.y = Math.PI; // built facing +Z like its source; the site's figures face -Z
  model.scale.setScalar(MODEL_SCALE[kind]);
  const motion = joint(model, "motion", [0, 0, 0]);
  const hips = joint(motion, "Hips", [0, HIPS_Y, 0]);
  const torso = joint(hips, "Spine", [0, 0, 0]);
  const chestOut: [number, number, number] = [0, 0.12, 0];

  // The torso under everything, and the upper sleeves.
  const top = { ruqun: C.ru, scholar: M.robe, hoodie: H.hoodie, varsity: V.tee, gown: G.gown, track: T.jacket, overalls: O.teeA, raincoat: R.coat, labcoat: LC.shirt, coder: K.tee }[kind];
  const upperSleeve = kind === "varsity" ? V.sleeve : kind === "labcoat" ? LC.coat : kind === "coder" ? K.hoodie : top;
  // Painted parts take their colour from their own map, so they go in white.
  const cloth = (parent: Object3D, g: BufferGeometry, tint: string): void =>
    kind === "overalls" && tint === O.teeA ? add(parent, g, stripes) : solid(parent, g, tint);
  cloth(torso, loft([[0.355, 0.03, 0.03], [0.33, 0.08, 0.07], [0.285, 0.142, 0.1], [0.2, 0.158, 0.116], [0.1, 0.15, 0.115], [0, 0.138, 0.108], [-0.05, 0.138, 0.108]]), top);
  solid(torso, loft([[0.42, 0.05, 0.05], [0.3, 0.058, 0.056]], { segments: 18 }), P.skin);

  interface Leg { sign: number; thigh: Group; knee: Group }
  interface Arm { sign: number; arm: Group; elbow: Group; hand: Group }
  const legs: Leg[] = [], arms: Arm[] = [];
  for (const sign of [-1, 1]) {
    const thigh = joint(hips, sign > 0 ? "left-thigh" : "right-thigh", [sign * 0.078, 0, 0]);
    const knee = joint(thigh, "knee", [0, -0.24, 0]);
    if (kind === "ruqun" || kind === "scholar") {
      solid(thigh, loft([[0.02, 0.066, 0.066], [-0.12, 0.062, 0.064], [-0.25, 0.052, 0.054]], { segments: 18 }), kind === "ruqun" ? C.inner : M.trousers);
    }
    if (kind === "hoodie") {
      // Wide-leg cargo trousers with a patch pocket on each thigh, over chunky sneakers.
      solid(thigh, loft([[0.02, 0.072, 0.072], [-0.12, 0.07, 0.072], [-0.25, 0.068, 0.07]], { segments: 18 }), H.cargo);
      orb(thigh, [sign * 0.068, -0.13, 0.0], [0.009, 0.04, 0.034], H.cargoDeep);
      solid(knee, loft([[0.0, 0.068, 0.07], [-0.1, 0.072, 0.074], [-0.18, 0.078, 0.08]], { segments: 18 }), H.cargo);
      orb(knee, [0, -0.212, 0.03], [0.066, 0.048, 0.106], H.sneaker);
      orb(knee, [0, -0.247, 0.03], [0.073, 0.02, 0.112], H.sole);
      orb(knee, [0, -0.2, -0.062], [0.02, 0.022, 0.01], H.accent);
    } else if (kind === "varsity") {
      // Straight light jeans with a rolled cuff, over low white sneakers.
      solid(thigh, loft([[0.02, 0.066, 0.066], [-0.12, 0.062, 0.064], [-0.25, 0.055, 0.056]], { segments: 18 }), V.jeans);
      solid(knee, loft([[0.0, 0.055, 0.056], [-0.1, 0.053, 0.054], [-0.17, 0.056, 0.058]], { segments: 18 }), V.jeans);
      solid(knee, loft([[-0.16, 0.06, 0.062], [-0.185, 0.06, 0.062]], { segments: 18, perSpan: 1 }), V.jeansDeep);
      orb(knee, [0, -0.212, 0.03], [0.064, 0.044, 0.102], V.sneaker);
      orb(knee, [0, -0.245, 0.03], [0.069, 0.015, 0.106], V.sole);
      orb(knee, [sign * 0.058, -0.214, 0.03], [0.008, 0.013, 0.058], V.jacket);
    } else if (kind === "gown") {
      // Dark tights and low flats under the gown.
      solid(thigh, loft([[0.02, 0.06, 0.06], [-0.12, 0.056, 0.058], [-0.25, 0.048, 0.05]], { segments: 18 }), G.tights);
      solid(knee, loft([[0.0, 0.048, 0.05], [-0.1, 0.044, 0.046], [-0.2, 0.046, 0.048]], { segments: 18 }), G.tights);
      orb(knee, [0, -0.214, 0.028], [0.058, 0.036, 0.098], G.shoes);
      orb(knee, [0, -0.244, 0.028], [0.062, 0.012, 0.1], G.gownDeep);
    } else if (kind === "track") {
      // Joggers with a stripe down the outside, gathered into ribbed cuffs; running shoes on orange soles.
      solid(thigh, loft([[0.02, 0.068, 0.068], [-0.12, 0.064, 0.066], [-0.25, 0.056, 0.058]], { segments: 18 }), T.pants);
      strap(thigh, [[sign * 0.07, 0.0, 0], [sign * 0.067, -0.12, 0], [sign * 0.058, -0.25, 0]], 0.01, 0.003, T.stripe, [0, -0.12, 0]);
      solid(knee, loft([[0.0, 0.056, 0.058], [-0.1, 0.05, 0.052], [-0.15, 0.045, 0.047]], { segments: 18 }), T.pants);
      strap(knee, [[sign * 0.058, 0.0, 0], [sign * 0.052, -0.08, 0], [sign * 0.047, -0.14, 0]], 0.009, 0.003, T.stripe, [0, -0.07, 0]);
      solid(knee, loft([[-0.14, 0.048, 0.05], [-0.18, 0.046, 0.048]], { segments: 18, perSpan: 1 }), T.pantsDeep);
      orb(knee, [0, -0.212, 0.03], [0.064, 0.045, 0.104], T.shoe);
      orb(knee, [0, -0.246, 0.03], [0.069, 0.017, 0.108], T.sole);
      orb(knee, [0, -0.205, -0.06], [0.018, 0.022, 0.01], T.sole);
    } else if (kind === "overalls") {
      // Bare legs below denim shorts, white socks and red canvas shoes.
      solid(thigh, loft([[0.02, 0.062, 0.062], [-0.12, 0.058, 0.06], [-0.25, 0.05, 0.052]], { segments: 18 }), O.skin);
      solid(thigh, loft([[0.03, 0.074, 0.074], [-0.07, 0.076, 0.076], [-0.1, 0.077, 0.077]], { segments: 18 }), O.denim);
      solid(thigh, loft([[-0.088, 0.078, 0.078], [-0.1, 0.078, 0.078]], { segments: 18, perSpan: 1 }), O.denimDeep);
      solid(knee, loft([[0.0, 0.05, 0.052], [-0.1, 0.046, 0.048], [-0.12, 0.047, 0.049]], { segments: 18 }), O.skin);
      solid(knee, loft([[-0.11, 0.05, 0.052], [-0.19, 0.051, 0.053]], { segments: 18 }), O.sock);
      orb(knee, [0, -0.212, 0.03], [0.062, 0.042, 0.1], O.shoe);
      orb(knee, [0, -0.245, 0.03], [0.066, 0.015, 0.104], O.sole);
      orb(knee, [0, -0.222, 0.1], [0.04, 0.022, 0.025], O.sole);
    } else if (kind === "labcoat") {
      // Charcoal trousers and brown leather shoes.
      solid(thigh, loft([[0.02, 0.066, 0.066], [-0.12, 0.062, 0.064], [-0.25, 0.055, 0.057]], { segments: 18 }), LC.pants);
      solid(knee, loft([[0.0, 0.055, 0.057], [-0.1, 0.051, 0.053], [-0.19, 0.05, 0.052]], { segments: 18 }), LC.pants);
      orb(knee, [0, -0.212, 0.03], [0.06, 0.042, 0.102], LC.shoes);
      orb(knee, [0, -0.245, 0.03], [0.064, 0.013, 0.106], LC.sole);
    } else if (kind === "coder") {
      // Joggers gathered into ribbed cuffs over white high-tops on orange soles.
      solid(thigh, loft([[0.02, 0.068, 0.068], [-0.12, 0.065, 0.067], [-0.25, 0.058, 0.06]], { segments: 18 }), K.joggers);
      solid(knee, loft([[0.0, 0.058, 0.06], [-0.1, 0.054, 0.056], [-0.14, 0.05, 0.052]], { segments: 18 }), K.joggers);
      solid(knee, loft([[-0.13, 0.05, 0.052], [-0.16, 0.048, 0.05]], { segments: 18, perSpan: 1 }), K.joggersDeep);
      solid(knee, loft([[-0.15, 0.05, 0.053], [-0.2, 0.056, 0.06]], { segments: 18 }), K.sneaker);
      orb(knee, [0, -0.212, 0.03], [0.064, 0.046, 0.104], K.sneaker);
      orb(knee, [0, -0.246, 0.03], [0.069, 0.017, 0.108], K.sole);
      orb(knee, [sign * 0.056, -0.205, 0.035], [0.008, 0.016, 0.05], K.hoodie);
    } else if (kind === "raincoat") {
      // Grey trousers tucked into tall navy rain boots.
      solid(thigh, loft([[0.02, 0.066, 0.066], [-0.12, 0.062, 0.064], [-0.25, 0.056, 0.058]], { segments: 18 }), R.pants);
      solid(knee, loft([[0.01, 0.064, 0.066], [-0.12, 0.062, 0.064], [-0.2, 0.063, 0.066]], { segments: 18 }), R.boots);
      solid(knee, loft([[0.012, 0.068, 0.07], [-0.006, 0.068, 0.07]], { segments: 18, perSpan: 1 }), R.bootsSole);
      orb(knee, [0, -0.212, 0.032], [0.07, 0.048, 0.106], R.boots);
      orb(knee, [0, -0.247, 0.032], [0.074, 0.017, 0.11], R.bootsSole);
    } else if (kind === "ruqun") {
      solid(knee, loft([[0.0, 0.052, 0.054], [-0.1, 0.05, 0.052], [-0.2, 0.05, 0.054]], { segments: 18 }), C.inner);
      // Cloud-toe shoes: a rounded slipper with an upturned curl at the toe.
      orb(knee, [0, -0.214, 0.03], [0.062, 0.04, 0.1], C.sash);
      orb(knee, [0, -0.245, 0.03], [0.066, 0.014, 0.104], C.sole);
      ring(knee, [0, -0.2, 0.115], 0.022, 0.009, C.sash, [0, Math.PI / 2, 0]);
    } else {
      // Black boots to mid-shin, a squared toe and a pale sole.
      solid(knee, loft([[-0.06, 0.058, 0.06], [-0.13, 0.056, 0.058], [-0.2, 0.057, 0.062]], { segments: 18 }), M.boots);
      orb(knee, [0, -0.212, 0.032], [0.066, 0.044, 0.104], M.boots);
      orb(knee, [0, -0.245, 0.032], [0.07, 0.014, 0.108], M.sole);
      solid(knee, loft([[0.0, 0.052, 0.054], [-0.07, 0.05, 0.052]], { segments: 18 }), M.trousers);
    }
    legs.push({ sign, thigh, knee });

    const arm = joint(torso, sign > 0 ? "left-shoulder" : "right-shoulder", [sign * 0.158, SHOULDER_Y, 0]);
    if (kind === "overalls") {
      // Short sleeves to mid upper arm, then a bare arm.
      cloth(arm, loft([[0.03, 0.066, 0.066], [-0.04, 0.067, 0.067], [-0.09, 0.066, 0.066]], { segments: 20 }), O.teeA);
      solid(arm, loft([[-0.06, 0.05, 0.05], [-0.17, 0.047, 0.047]], { segments: 18 }), O.skin);
    } else {
      orb(arm, [0, -0.006, 0], [0.066, 0.064, 0.066], upperSleeve);
      solid(arm, loft([[0.01, 0.063, 0.063], [-0.08, 0.064, 0.064], [-0.17, 0.064, 0.066]], { segments: 20 }), upperSleeve);
    }
    if (kind === "track") strap(arm, [[sign * 0.068, 0.0, 0], [sign * 0.067, -0.09, 0], [sign * 0.067, -0.17, 0]], 0.011, 0.003, T.stripe, [0, -0.08, 0]);
    const elbow = joint(arm, "elbow", [0, -0.15, 0]);
    if (kind === "ruqun") {
      // Wide hanging sleeves (guangxiu) that deepen toward the back, with a teal cuff.
      solid(elbow, loft([[0.03, 0.064, 0.068], [-0.08, 0.08, 0.11, -0.02], [-0.17, 0.088, 0.15, -0.045], [-0.21, 0.09, 0.155, -0.05]], { segments: 24 }), C.ruDeep);
      solid(elbow, loft([[-0.18, 0.091, 0.153, -0.046], [-0.215, 0.093, 0.158, -0.05]], { segments: 24, perSpan: 1 }), C.trim);
    } else if (kind === "scholar") {
      // Narrow sleeves gathered at a darker cuff.
      solid(elbow, loft([[0.03, 0.062, 0.062], [-0.08, 0.06, 0.06], [-0.15, 0.054, 0.055]], { segments: 20 }), M.robe);
      solid(elbow, loft([[-0.14, 0.057, 0.058], [-0.178, 0.055, 0.056]], { segments: 20, perSpan: 1 }), M.robeDeep);
    } else if (kind === "gown") {
      // Long bell sleeves of the gown.
      solid(elbow, loft([[0.03, 0.064, 0.066], [-0.08, 0.08, 0.088, -0.01], [-0.17, 0.094, 0.1, -0.02], [-0.2, 0.096, 0.102, -0.02]], { segments: 24 }), G.gown);
    } else if (kind === "track") {
      solid(elbow, loft([[0.03, 0.062, 0.062], [-0.08, 0.06, 0.06], [-0.14, 0.055, 0.056]], { segments: 20 }), T.jacket);
      strap(elbow, [[sign * 0.064, 0.02, 0], [sign * 0.061, -0.06, 0], [sign * 0.056, -0.13, 0]], 0.011, 0.003, T.stripe, [0, -0.06, 0]);
      solid(elbow, loft([[-0.13, 0.05, 0.052], [-0.175, 0.048, 0.05]], { segments: 20, perSpan: 1 }), T.jacketDeep);
    } else if (kind === "overalls") {
      solid(elbow, loft([[0.03, 0.047, 0.047], [-0.08, 0.044, 0.044], [-0.16, 0.04, 0.04]], { segments: 18 }), O.skin);
    } else if (kind === "labcoat") {
      solid(elbow, loft([[0.03, 0.064, 0.064], [-0.08, 0.064, 0.066], [-0.15, 0.063, 0.065]], { segments: 20 }), LC.coat);
      solid(elbow, loft([[-0.145, 0.052, 0.054], [-0.17, 0.05, 0.052]], { segments: 20, perSpan: 1 }), LC.shirt);
    } else if (kind === "coder") {
      solid(elbow, loft([[0.03, 0.064, 0.066], [-0.08, 0.065, 0.067], [-0.15, 0.061, 0.063]], { segments: 20 }), K.hoodie);
      solid(elbow, loft([[-0.14, 0.052, 0.054], [-0.18, 0.05, 0.052]], { segments: 20, perSpan: 1 }), K.hoodieDeep);
    } else if (kind === "raincoat") {
      solid(elbow, loft([[0.03, 0.066, 0.066], [-0.08, 0.066, 0.068], [-0.15, 0.064, 0.066]], { segments: 20 }), R.coat);
      solid(elbow, loft([[-0.14, 0.06, 0.062], [-0.17, 0.059, 0.061]], { segments: 20, perSpan: 1 }), R.coatDeep);
    } else if (kind === "hoodie") {
      // Long, loose sleeves that reach over the wrists into ribbed cuffs.
      solid(elbow, loft([[0.03, 0.064, 0.066], [-0.08, 0.066, 0.068], [-0.15, 0.062, 0.064]], { segments: 20 }), H.hoodie);
      solid(elbow, loft([[-0.14, 0.052, 0.054], [-0.185, 0.049, 0.051]], { segments: 20, perSpan: 1 }), H.rib);
    } else {
      // Cream sleeves into navy knit cuffs with a cream stripe.
      solid(elbow, loft([[0.03, 0.062, 0.062], [-0.08, 0.06, 0.06], [-0.14, 0.056, 0.057]], { segments: 20 }), V.sleeve);
      solid(elbow, loft([[-0.135, 0.052, 0.053], [-0.178, 0.05, 0.051]], { segments: 20, perSpan: 1 }), V.jacketDeep);
      solid(elbow, loft([[-0.15, 0.0528, 0.0538], [-0.158, 0.0528, 0.0538]], { segments: 20, perSpan: 1 }), V.cream);
    }
    const hand = joint(elbow, sign > 0 ? "LeftHand" : "RightHand", [0, -0.195, 0]);
    orb(hand, [0, -0.012, 0.003], [0.042, 0.048, 0.038], P.skin);
    orb(hand, [-sign * 0.03, 0.004, 0.022], [0.016, 0.026, 0.016], P.skin, [0, 0, -sign * 0.5]);
    if (sign < 0) joint(hand, "RightHandIndex1", [0, -0.06, 0]);
    if (kind === "scholar" && sign > 0) {
      // A closed folding fan held upright in the left hand: bamboo guards, paper between, a short tassel.
      const fan = joint(hand, "fan", [0, -0.012, 0.03]);
      fan.rotation.set(0.9, 0, 0.15);
      solid(fan, loft([[0.11, 0.007, 0.012], [-0.06, 0.013, 0.018], [-0.075, 0.011, 0.014]], { segments: 12 }), M.fan);
      for (const z of [-0.016, 0.016]) orb(fan, [0, 0.02, z], [0.01, 0.095, 0.004], M.fanRib);
      orb(fan, [0, -0.07, 0], [0.008, 0.008, 0.008], M.gold);
      strap(fan, [[0, -0.075, 0], [0.004, -0.1, 0.004], [0.006, -0.13, 0.006]], 0.004, 0.003, M.robeDeep, [0, -0.1, -1]);
    }
    if (kind === "gown" && sign > 0) {
      // A rolled diploma tied with a red ribbon.
      const scroll = joint(hand, "diploma", [0, -0.012, 0.03]);
      scroll.rotation.set(1.2, 0, 0.2);
      solid(scroll, loft([[0.1, 0.017, 0.017], [-0.1, 0.017, 0.017]], { segments: 14, perSpan: 1 }), G.scroll);
      solid(scroll, loft([[0.012, 0.0185, 0.0185], [-0.012, 0.0185, 0.0185]], { segments: 14, perSpan: 1 }), G.ribbon);
    }
    if (kind === "labcoat" && sign > 0) {
      // A conical flask with green liquid, held by the neck.
      const flask = joint(hand, "flask", [0, -0.03, 0.04]);
      flask.scale.setScalar(1.3);
      solid(flask, loft([[0.035, 0.012, 0.012], [-0.01, 0.013, 0.013], [-0.05, 0.034, 0.034], [-0.085, 0.048, 0.048], [-0.095, 0.046, 0.046]], { segments: 18 }), LC.glass);
      solid(flask, loft([[-0.058, 0.04, 0.04], [-0.085, 0.049, 0.049], [-0.096, 0.047, 0.047]], { segments: 18 }), LC.liquid);
      solid(flask, loft([[0.045, 0.014, 0.014], [0.032, 0.014, 0.014]], { segments: 14, perSpan: 1 }), LC.coatDeep);
    }
    if (kind === "coder" && sign > 0) {
      // A closed laptop carried at the side, its lid stickered: an orange </> badge and a red dot.
      const laptop = joint(hand, "laptop", [sign * 0.034, -0.05, 0.02]);
      laptop.rotation.set(0.12, 0, 0);
      solid(laptop, placed(withColour(new BoxGeometry(0.024, 0.19, 0.27)), [0, 0, 0], [1, 1, 1]), K.laptop);
      solid(laptop, placed(withColour(new BoxGeometry(0.026, 0.012, 0.272)), [0, 0.092, 0], [1, 1, 1]), K.laptopDeep);
      orb(laptop, [sign * 0.013, -0.01, 0.05], [0.002, 0.034, 0.034], K.code);
      orb(laptop, [sign * 0.0145, -0.01, 0.05], [0.002, 0.024, 0.024], K.tee);
      orb(laptop, [sign * 0.013, 0.04, -0.06], [0.002, 0.018, 0.018], K.led);
      orb(laptop, [sign * 0.013, -0.05, -0.05], [0.002, 0.016, 0.03], K.hoodie);
    }
    if (kind === "raincoat" && sign > 0) {
      // A furled umbrella held like a walking stick: crook handle, shaft, the canopy strapped tight to a point.
      const brolly = joint(hand, "umbrella", [0, -0.01, 0.03]);
      brolly.rotation.set(-0.05, 0, -0.24 * sign);
      ring(brolly, [0, 0.03, 0.025], 0.025, 0.007, R.handle, [0, Math.PI / 2, 0]);
      solid(brolly, loft([[0.03, 0.007, 0.007], [-0.42, 0.006, 0.006]], { segments: 10, perSpan: 1 }), R.handle);
      solid(brolly, loft([[-0.06, 0.012, 0.012], [-0.12, 0.034, 0.034], [-0.3, 0.024, 0.024], [-0.4, 0.008, 0.008]], { segments: 16, pleats: 0.12, pleatCount: 8 }), R.umbrella);
      solid(brolly, loft([[-0.17, 0.036, 0.036], [-0.19, 0.036, 0.036]], { segments: 16, perSpan: 1 }), R.umbrella);
    }
    if (kind === "ruqun") {
      // Pibo: the gauze shawl drops from the elbow in a long, softly waving tail beside the sleeve.
      add(elbow, tinted(ribbon([[sign * 0.075, 0.03, 0.04], [sign * 0.1, -0.1, 0.03], [sign * 0.088, -0.22, 0.01], [sign * 0.108, -0.34, -0.01], [sign * 0.096, -0.47, -0.025]], { width: 0.03, thick: 0.003, outFrom: [sign * 0.1, -0.2, -1], rootWidth: 0.7, rootShade: 0.92, tipStart: 0.9, tipPower: 0.7, steps: 24 }), C.shawl), gauze);
    }
    arms.push({ sign, arm, elbow, hand });
  }

  // ---- Garments --------------------------------------------------------------------------------
  const skirt = joint(hips, "skirt", [0, 0.03, 0]);
  if (kind === "ruqun") {
  // Chest-high skirt (qixiong ruqun): the bodice rises to just under the arms, then falls as one bell.
  const bodice = loft([[0.236, 0.15, 0.112], [0.16, 0.163, 0.124], [0.06, 0.156, 0.12], [-0.03, 0.15, 0.116]], { segments: 48 });
  const uv = bodice.getAttribute("uv");
  for (let i = 0; i < uv.count; i++) uv.setY(i, 0.02); // the waist colour of the skirt, all over
  add(torso, bodice, skirtMat);
  const HEM = 0.46;
  add(skirt, loft([[0, 0.152, 0.118], [-HEM * 0.3, 0.182, 0.146], [-HEM * 0.68, 0.224, 0.18], [-HEM, 0.262, 0.21]], { segments: 96, pleats: 0.07, pleatCount: 14 }), skirtMat);

  // Cross collar over a white inner layer, the right side over the left.
  strap(torso, [[0, 0.326, 0.064], [0, 0.29, 0.096], [0, 0.245, 0.112]], 0.04, 0.004, C.inner, chestOut);
  for (const sign of [1, -1]) {
    strap(torso, [[sign * 0.064, 0.338, 0.036], [sign * 0.058, 0.3, 0.09], [-sign * 0.01, 0.25, 0.122], [-sign * 0.05, 0.226, 0.13]], 0.017, 0.006, C.trim, chestOut);
  }
  // Coral ribbon round the chest, tied in a bow, its two tails falling past the knees.
  solid(torso, loft([[0.244, 0.158, 0.12], [0.23, 0.161, 0.123], [0.216, 0.158, 0.12]], { segments: 48, perSpan: 2 }), C.sash);
  orb(torso, [0.0, 0.23, 0.128], [0.02, 0.017, 0.012], C.sash);
  for (const s of [-1, 1]) {
    solid(torso, ribbon([[s * 0.008, 0.232, 0.13], [s * 0.046, 0.252, 0.126], [s * 0.07, 0.226, 0.118]], { width: 0.016, thick: 0.005, outFrom: [0, 0.2, 0], rootShade: 0.9 }), C.sash);
    strap(torso, [[s * 0.01, 0.222, 0.132], [s * 0.022, 0.1, 0.15], [s * 0.03, -0.1, 0.185], [s * 0.036, -0.26, 0.22]], 0.011, 0.003, C.sash, [0, 0, 0]);
  }
  // Jade pendant on a cord from the sash.
  strap(torso, [[0.05, 0.215, 0.128], [0.06, 0.12, 0.15], [0.066, 0.02, 0.172]], 0.003, 0.003, C.gold, [0, 0.1, 0]);
  orb(torso, [0.066, 0.004, 0.176], [0.016, 0.02, 0.008], C.jade);
  // The shawl crosses behind the back from shoulder to shoulder.
  add(torso, tinted(ribbon([[0.17, 0.3, 0.0], [0.12, 0.24, -0.11], [0, 0.2, -0.14], [-0.12, 0.24, -0.11], [-0.17, 0.3, 0.0]], { width: 0.034, thick: 0.004, outFrom: [0, 0.2, 0], taper: false, rootShade: 1 }), C.shawl), gauze);
  } else if (kind === "scholar") {
    // Round-collar robe (yuanlingpao): one piece from the shoulders to the boots, a slit at each side.
    const HEM = 0.43;
    add(skirt, loft([[0, 0.15, 0.116], [-HEM * 0.35, 0.17, 0.136], [-HEM * 0.72, 0.19, 0.155], [-HEM, 0.205, 0.168]], { segments: 96, pleats: 0.035, pleatCount: 9 }), skirtMat);
    // Round collar, closed with a button on the right shoulder; a white under-collar shows at the throat.
    solid(torso, loft([[0.345, 0.07, 0.066], [0.325, 0.082, 0.078], [0.305, 0.08, 0.076]], { segments: 36, perSpan: 2 }), M.robeDeep);
    solid(torso, loft([[0.352, 0.058, 0.055], [0.338, 0.064, 0.06]], { segments: 30, perSpan: 1 }), M.inner);
    strap(torso, [[-0.058, 0.33, 0.06], [-0.094, 0.29, 0.088], [-0.118, 0.23, 0.1]], 0.008, 0.004, M.robeDeep, chestOut);
    orb(torso, [-0.07, 0.326, 0.068], [0.009, 0.009, 0.007], M.gold);
    // Diexie belt: black leather set with gold plaques, two thongs hanging a small pouch at the right hip.
    const beltRing = (top: number, bottom: number, tint: string, r: number): void =>
      solid(hips, loft([[top, 0.148 + r, 0.118 + r], [(top + bottom) / 2, 0.15 + r, 0.12 + r], [bottom, 0.148 + r, 0.118 + r]], { segments: 48, perSpan: 2 }), tint);
    beltRing(0.05, 0.016, M.belt, 0.008);
    for (let k = -3; k <= 3; k++) {
      const a = k * 0.42;
      orb(hips, [Math.sin(a) * 0.162, 0.033, Math.cos(a) * 0.131], [0.011, 0.012, 0.004], M.gold, [0, a, 0]);
    }
    orb(hips, [0, 0.033, 0.134], [0.022, 0.016, 0.008], M.gold);
    for (const x of [-0.11, -0.135]) strap(hips, [[x, 0.02, 0.09], [x - 0.004, -0.04, 0.104], [x - 0.006, -0.09, 0.112]], 0.004, 0.002, M.belt, [0, 0, 0]);
    solid(hips, placed(loft([[0.0, 0.018, 0.01], [-0.03, 0.03, 0.016], [-0.06, 0.028, 0.015], [-0.07, 0.012, 0.006]], { segments: 14 }), [-0.128, -0.085, 0.118], [1, 1, 1]), M.belt);
  } else if (kind === "gown") {
    // Graduation gown: a white blouse collar, the gown falling to mid-shin, a gold stole round the neck.
    add(skirt, loft([[0, 0.155, 0.12], [-0.36 * 0.3, 0.182, 0.146], [-0.36 * 0.68, 0.208, 0.166], [-0.36, 0.228, 0.182]], { segments: 96, pleats: 0.06, pleatCount: 12 }), skirtMat);
    solid(torso, loft([[0.335, 0.088, 0.078], [0.285, 0.152, 0.11], [0.2, 0.168, 0.126], [0.1, 0.16, 0.125], [0.0, 0.148, 0.118], [-0.03, 0.148, 0.118]], { segments: 48, start: 0.3, arc: TAU - 0.6 }), G.gown);
    for (const sgn of [1, -1]) strap(torso, [[sgn * 0.05, 0.34, 0.05], [sgn * 0.03, 0.3, 0.105], [sgn * 0.004, 0.26, 0.12]], 0.02, 0.004, G.blouse, chestOut);
    for (const sgn of [-1, 1]) strap(torso, [[sgn * 0.07, 0.345, -0.02], [sgn * 0.08, 0.31, 0.08], [sgn * 0.072, 0.2, 0.135], [sgn * 0.066, 0.03, 0.14]], 0.032, 0.006, G.stole, chestOut);
    strap(torso, [[-0.07, 0.345, -0.02], [-0.04, 0.35, -0.07], [0.04, 0.35, -0.07], [0.07, 0.345, -0.02]], 0.03, 0.006, G.stole, [0, 0.2, 0]);
  } else if (kind === "track") {
    // Zipped track jacket: stand collar, a white zip line, ribbed hem.
    solid(torso, loft([[0.345, 0.068, 0.064], [0.315, 0.08, 0.074]], { segments: 30, perSpan: 1 }), T.jacketDeep);
    strap(torso, [[0, 0.335, 0.07], [0, 0.25, 0.118], [0, 0.12, 0.118], [0, -0.03, 0.11]], 0.005, 0.003, T.stripe, chestOut);
    orb(torso, [0.008, 0.3, 0.104], [0.007, 0.014, 0.005], T.stripe);
    solid(skirt, loft([[0.0, 0.152, 0.12], [-0.04, 0.155, 0.122]], { segments: 48 }), T.jacket);
    solid(skirt, loft([[-0.03, 0.157, 0.124], [-0.065, 0.153, 0.12]], { segments: 48, perSpan: 1 }), T.jacketDeep);
  } else if (kind === "overalls") {
    // Dungarees: bib and pocket in front, straps over the shoulders, gold buttons; shorts from the waist.
    solid(torso, loft([[0.22, 0.163, 0.124], [0.1, 0.158, 0.124], [-0.05, 0.146, 0.116]], { segments: 20, start: -0.78, arc: 1.56 }), O.denim);
    solid(torso, loft([[0.17, 0.165, 0.127], [0.1, 0.161, 0.127]], { segments: 12, start: -0.36, arc: 0.72, perSpan: 2 }), O.denimDeep);
    for (const sgn of [-1, 1]) {
      strap(torso, [[sgn * 0.075, 0.215, 0.124], [sgn * 0.088, 0.3, 0.1], [sgn * 0.09, 0.348, 0.0], [sgn * 0.08, 0.3, -0.105], [sgn * 0.065, 0.12, -0.124]], 0.022, 0.005, O.denim, chestOut);
      orb(torso, [sgn * 0.075, 0.205, 0.128], [0.011, 0.011, 0.006], O.button);
    }
    solid(skirt, loft([[0.0, 0.15, 0.118], [-0.06, 0.16, 0.128], [-0.1, 0.164, 0.13]], { segments: 48 }), O.denim);
  } else if (kind === "labcoat") {
    // An open lab coat over a shirt and tie: lapels, a chest pocket with a pen, tails to above the knee.
    solid(torso, loft([[0.335, 0.088, 0.078], [0.285, 0.152, 0.11], [0.2, 0.168, 0.126], [0.1, 0.16, 0.125], [0.0, 0.148, 0.118], [-0.03, 0.148, 0.118]], { segments: 48, start: 0.36, arc: TAU - 0.72 }), LC.coat);
    for (const sgn of [-1, 1]) strap(torso, [[sgn * 0.06, 0.34, 0.05], [sgn * 0.055, 0.27, 0.115], [sgn * 0.048, 0.18, 0.13], [sgn * 0.045, 0.08, 0.128]], 0.03, 0.006, LC.coatDeep, chestOut);
    for (const sgn of [-1, 1]) strap(torso, [[sgn * 0.045, 0.345, 0.03], [sgn * 0.022, 0.32, 0.1], [sgn * 0.004, 0.3, 0.112]], 0.018, 0.004, LC.shirt, chestOut);
    strap(torso, [[0, 0.3, 0.114], [0, 0.24, 0.124], [0, 0.16, 0.124], [0, 0.11, 0.12]], 0.022, 0.005, LC.tie, chestOut);
    orb(torso, [0, 0.302, 0.114], [0.014, 0.011, 0.008], LC.tie);
    orb(torso, [-0.095, 0.21, 0.13], [0.032, 0.028, 0.006], LC.coatDeep);
    strap(torso, [[-0.105, 0.25, 0.134], [-0.105, 0.21, 0.136]], 0.006, 0.006, LC.pen, chestOut);
    add(skirt, tinted(loft([[0, 0.158, 0.124], [-0.12, 0.178, 0.146], [-0.25, 0.194, 0.162]], { segments: 72, start: 0.36, arc: TAU - 0.72 }), LC.coat));
    solid(skirt, loft([[0, 0.148, 0.118], [-0.03, 0.15, 0.12]], { segments: 30, start: -0.36, arc: 0.72 }), LC.shirt);
    for (const sgn of [-1, 1]) solid(skirt, loft([[-0.06, 0.183, 0.152], [-0.12, 0.185, 0.155]], { segments: 10, start: sgn * 1.15 - 0.28, arc: 0.56 }), LC.coatDeep);
  } else if (kind === "coder") {
    // An open zip hoodie: two zipper edges, an orange pull, the hood rolled behind the neck, orange drawstrings.
    const open = 0.5;
    solid(torso, loft([[0.335, 0.09, 0.08], [0.285, 0.156, 0.114], [0.2, 0.172, 0.13], [0.1, 0.165, 0.129], [0.0, 0.152, 0.122], [-0.03, 0.152, 0.122]], { segments: 48, start: open, arc: TAU - 2 * open }), K.hoodie);
    for (const sgn of [-1, 1]) {
      const a = sgn * open;
      const at = (y: number, rx: number, rz: number): [number, number, number] => [Math.sin(a) * rx, y, Math.cos(a) * rz];
      strap(torso, [at(0.32, 0.1, 0.09), at(0.26, 0.158, 0.118), at(0.17, 0.17, 0.131), at(0.06, 0.162, 0.129), at(-0.02, 0.153, 0.124)], 0.012, 0.005, K.hoodieDeep, chestOut);
      strap(torso, [[sgn * 0.058, 0.335, 0.075], [sgn * 0.066, 0.3, 0.108], [sgn * 0.07, 0.265, 0.124]], 0.005, 0.004, K.code, chestOut);
      orb(torso, [sgn * 0.07, 0.258, 0.126], [0.007, 0.012, 0.007], K.code);
    }
    orb(torso, [Math.sin(open) * 0.164, 0.1, Math.cos(open) * 0.133], [0.006, 0.014, 0.005], K.code);
    ring(torso, [0, 0.33, -0.035], 0.085, 0.03, K.hoodieDeep, [Math.PI / 2 - 0.45, 0, 0]);
    orb(torso, [0, 0.29, -0.125], [0.12, 0.085, 0.065], K.hoodie);
    // </> on the tee, in the club's orange.
    const z = 0.122, glyph = (pts: [number, number][]): void =>
      strap(torso, pts.map(([x, y]) => [x, y, z + 0.004 * (1 - (x / 0.06) ** 2)] as [number, number, number]), 0.011, 0.003, K.code, chestOut);
    for (const sgn of [-1, 1]) {
      glyph([[sgn * 0.03, 0.222], [sgn * 0.052, 0.192]]);
      glyph([[sgn * 0.052, 0.192], [sgn * 0.03, 0.162]]);
    }
    glyph([[0.012, 0.224], [-0.012, 0.16]]);
    // Over-ear headphones resting round the neck.
    strap(torso, [[0.088, 0.335, 0.035], [0.075, 0.37, -0.04], [0, 0.39, -0.08], [-0.075, 0.37, -0.04], [-0.088, 0.335, 0.035]], 0.018, 0.008, K.band, [0, 0.3, 0]);
    for (const sgn of [-1, 1]) {
      orb(torso, [sgn * 0.092, 0.32, 0.045], [0.026, 0.044, 0.044], K.phones);
      orb(torso, [sgn * 0.114, 0.32, 0.045], [0.006, 0.026, 0.026], K.code);
    }
    // The tee shows between the open hems; a ribbed hem round the hoodie.
    solid(skirt, loft([[0.0, 0.152, 0.12], [-0.05, 0.154, 0.122]], { segments: 48 }), K.tee);
    solid(skirt, loft([[0.0, 0.16, 0.128], [-0.03, 0.162, 0.13]], { segments: 48, start: open, arc: TAU - 2 * open }), K.hoodie);
    solid(skirt, loft([[-0.025, 0.164, 0.132], [-0.065, 0.16, 0.128]], { segments: 48, start: open, arc: TAU - 2 * open, perSpan: 1 }), K.hoodieDeep);
  } else if (kind === "raincoat") {
    // Raincoat to mid-thigh: a placket of wooden toggles, the hood down behind the neck, a flared skirt.
    add(skirt, tinted(loft([[0, 0.156, 0.122], [-0.12, 0.182, 0.148], [-0.2, 0.198, 0.162]], { segments: 72, pleats: 0.03, pleatCount: 8 }), R.coat));
    solid(skirt, loft([[-0.185, 0.2, 0.164], [-0.205, 0.199, 0.163]], { segments: 72, perSpan: 1 }), R.coatDeep);
    strap(torso, [[0, 0.33, 0.07], [0, 0.25, 0.12], [0, 0.1, 0.12], [0, -0.0, 0.112]], 0.018, 0.004, R.coatDeep, chestOut);
    strap(skirt, [[0, 0.0, 0.124], [0, -0.1, 0.142], [0, -0.19, 0.162]], 0.018, 0.004, R.coatDeep, [0, -0.1, 0]);
    for (const y of [0.27, 0.17, 0.07]) orb(torso, [0, y, 0.128], [0.016, 0.006, 0.006], R.toggle);
    orb(skirt, [0, -0.06, 0.142], [0.016, 0.006, 0.006], R.toggle);
    ring(torso, [0, 0.33, -0.035], 0.085, 0.03, R.coatDeep, [Math.PI / 2 - 0.45, 0, 0]);
    orb(torso, [0, 0.29, -0.125], [0.12, 0.09, 0.065], R.coat);
    for (const sgn of [-1, 1]) solid(skirt, loft([[-0.05, 0.19, 0.152], [-0.07, 0.19, 0.152]], { segments: 10, start: sgn * 1.25 - 0.3, arc: 0.6, perSpan: 1 }), R.coatDeep);
  } else if (kind === "hoodie") {
    // Oversized hoodie: a roomy body to below the hips, a ribbed hem, a kangaroo pocket.
    solid(torso, loft([[0.33, 0.1, 0.085], [0.28, 0.168, 0.128], [0.18, 0.18, 0.136], [0.08, 0.175, 0.134], [-0.01, 0.168, 0.13]]), H.hoodie);
    solid(torso, loft([[0.11, 0.18, 0.14], [0.02, 0.176, 0.138]], { segments: 18, start: -0.62, arc: 1.24, perSpan: 2 }), H.hoodieDeep);
    solid(skirt, loft([[0.0, 0.17, 0.132], [-0.05, 0.174, 0.136], [-0.07, 0.172, 0.134]], { segments: 48 }), H.hoodie);
    solid(skirt, loft([[-0.06, 0.175, 0.137], [-0.095, 0.17, 0.132]], { segments: 48, perSpan: 1 }), H.rib);
    // The hood falls in a soft roll behind the neck; two drawstrings hang in front.
    ring(torso, [0, 0.33, -0.035], 0.085, 0.03, H.hoodieDeep, [Math.PI / 2 - 0.45, 0, 0]);
    orb(torso, [0, 0.3, -0.125], [0.12, 0.085, 0.065], H.hoodie);
    for (const sgn of [-1, 1]) {
      strap(torso, [[sgn * 0.035, 0.335, 0.08], [sgn * 0.038, 0.28, 0.122], [sgn * 0.042, 0.22, 0.14]], 0.004, 0.003, H.string, chestOut);
      orb(torso, [sgn * 0.042, 0.212, 0.141], [0.006, 0.012, 0.006], H.string);
    }
  } else {
    // Plain varsity jacket, open over a white tee: knit collar, hem and cuffs, snaps down both edges.
    solid(torso, loft([[0.335, 0.088, 0.078], [0.285, 0.152, 0.11], [0.2, 0.168, 0.126], [0.1, 0.16, 0.125], [0.0, 0.148, 0.118], [-0.03, 0.148, 0.118]], { segments: 48, start: 0.32, arc: TAU - 0.64 }), V.jacket);
    solid(torso, loft([[0.345, 0.07, 0.066], [0.318, 0.088, 0.08], [0.3, 0.1, 0.086]], { segments: 36, start: 0.5, arc: TAU - 1.0, perSpan: 2 }), V.jacketDeep);
    solid(torso, loft([[0.327, 0.081, 0.075], [0.32, 0.086, 0.079]], { segments: 36, start: 0.5, arc: TAU - 1.0, perSpan: 1 }), V.cream);
    for (const sgn of [-1, 1]) {
      const a = sgn * 0.34;
      for (const y of [0.25, 0.18, 0.11, 0.04]) orb(torso, [Math.sin(a) * 0.168, y, Math.cos(a) * 0.129], [0.008, 0.008, 0.005], V.snap);
    }
    // A small plain round patch on the left chest.
    orb(torso, [0.09, 0.2, 0.124], [0.022, 0.022, 0.006], V.cream);
    orb(torso, [0.09, 0.2, 0.129], [0.011, 0.011, 0.004], V.patch);
    solid(skirt, loft([[0.0, 0.152, 0.12], [-0.05, 0.154, 0.122]], { segments: 48 }), V.tee);
    solid(skirt, loft([[0.0, 0.158, 0.126], [-0.03, 0.16, 0.128]], { segments: 48, start: 0.32, arc: TAU - 0.64 }), V.jacket);
    solid(skirt, loft([[-0.025, 0.162, 0.13], [-0.065, 0.158, 0.126]], { segments: 48, start: 0.32, arc: TAU - 0.64, perSpan: 1 }), V.jacketDeep);
    solid(skirt, loft([[-0.04, 0.1625, 0.1305], [-0.048, 0.1625, 0.1305]], { segments: 48, start: 0.32, arc: TAU - 0.64, perSpan: 1 }), V.cream);
  }

  // ---- Head and painted face -------------------------------------------------------------------
  const head = joint(torso, "Head", [0, NECK_Y, 0]);
  head.scale.setScalar(HEAD_SCALE);
  const headRings: Ring[] = [];
  for (let k = 0; k <= 34; k++) {
    const v = -1 + (2 * k) / 34, y = HEAD_MID + v * HEAD_MID;
    const round = Math.sqrt(Math.max(1 - v * v, 0));
    const cheek = 1 + 0.05 * Math.exp(-((v + 0.36) ** 2) / 0.07);
    const chin = v < -0.42 ? 1 - 0.12 * (-v - 0.42) ** 1.8 : 1;
    headRings.push([y, Math.max(RX * round * cheek * chin, 0.0015), Math.max(RZ * round * (v < -0.42 ? 1 - 0.1 * (-v - 0.42) : 1), 0.0015)]);
  }
  const faceGeo = loft(headRings, { segments: 56, perSpan: 1 });
  // Project the face straight on; the back of the head takes the skin at the canvas edges.
  const fpos = faceGeo.getAttribute("position"), fuv = faceGeo.getAttribute("uv");
  for (let i = 0; i < fpos.count; i++) {
    const x = fpos.getX(i), y = fpos.getY(i), z = fpos.getZ(i);
    const u = z > 0.04 ? clamp(x / (2 * FACE_W) + 0.5, 0.01, 0.99) : x >= 0 ? 0.995 : 0.005;
    fuv.setXY(i, u, y / HEAD_HEIGHT);
  }
  add(head, faceGeo, face);
  for (const sign of [-1, 1]) {
    orb(head, [sign * RX * 0.985, 0.215, -0.01], [0.022, 0.037, 0.024], P.skin);
    if (kind === "ruqun") orb(head, [sign * RX * 1.0, 0.17, 0.0], [0.007, 0.007, 0.007], C.jade); // stud earrings
  }

  const skull = (a: number, y: number, off = 0.02): [number, number, number] => {
    const v = clamp((y - HEAD_MID) / HEAD_MID, -1, 1), r = Math.sqrt(Math.max(1 - v * v, 0));
    return [Math.sin(a) * r * (RX + off), y, Math.cos(a) * r * (RZ + off)];
  };

  // ---- Hair ------------------------------------------------------------------------------------
  // Shell: hairline high at the front, falling behind the ears; parted in the middle.
  const lineAt = (a: number): number => {
    const f = Math.cos(a);
    return lerp(0.18, f > 0 ? 0.405 : 0.04, Math.pow(Math.abs(f), f > 0 ? 1.6 : 1.1));
  };
  const cols = 72, rows = 16, capP: number[] = [], capC: number[] = [], capUV: number[] = [], capI: number[] = [];
  for (let j = 0; j <= rows; j++) for (let i = 0; i <= cols; i++) {
    const a = -Math.PI + (TAU * i) / cols, t = j / rows;
    const off = 0.018 + (0.016 * (1 - Math.cos(a))) / 2;
    const phiEnd = Math.acos(clamp((lineAt(a) - HEAD_MID) / (HEAD_MID + off), -1, 1));
    const phi = phiEnd * t, r = Math.sin(phi);
    const lift = 1 + 0.035 * Math.exp(-((phi - 0.75) ** 2) / 0.3);
    capP.push(Math.sin(a) * r * (RX + off) * lift, HEAD_MID + Math.cos(phi) * (HEAD_MID + off) * lift, Math.cos(a) * r * (RZ + off) * lift);
    const parting = 1 - 0.4 * Math.exp(-(a * a) / 0.006) * Math.max(Math.cos(a), 0);
    const edge = lerp(1, 0.78, Math.pow(t, 4));
    capC.push(parting * edge, parting * edge, parting * edge);
    capUV.push(i / cols, t);
  }
  for (let j = 0; j < rows; j++) for (let i = 0; i < cols; i++) {
    const a = j * (cols + 1) + i, b = a + cols + 1;
    capI.push(a, b, a + 1, b, b + 1, a + 1);
  }
  const cap = finish(capP, capC, capUV, capI);
  weldSeam(cap, rows + 1, cols + 1);
  add(head, hairTint(cap), hairCap);

  const lock = (parent: Object3D, points: [number, number, number][], opts: RibbonOpts, m: Material = hairCap): void => add(parent, hairTint(ribbon(points, opts)), m);
  const sway: Group[] = [];
  if (kind === "ruqun") {
  // Centre-parted fringe that sweeps aside, leaving the brow and the huadian clear.
  const fringeLock = (a0: number, a1: number, tipY: number, width: number): void =>
    lock(head, [skull(a0 * 0.4, HEAD_HEIGHT - 0.012, 0.03), skull(lerp(a0, a1, 0.3), 0.47, 0.032), skull(lerp(a0, a1, 0.72), 0.385, 0.031), skull(a1, tipY, 0.022)], { width, thick: 0.013 });
  for (const s of [-1, 1]) {
    fringeLock(s * 0.06, s * 0.42, 0.33, 0.054);
    fringeLock(s * 0.24, s * 0.7, 0.3, 0.05);
    // A fine wisp by each cheek.
    lock(head, [skull(s * 0.55, 0.5, 0.03), skull(s * 0.95, 0.36, 0.032), [Math.sin(s * 1.02) * (RX + 0.026), 0.17, Math.cos(s * 1.02) * (RZ + 0.03)], [Math.sin(s * 1.02) * (RX + 0.014), 0.02, Math.cos(s * 1.02) * (RZ + 0.016)]], { width: 0.026, thick: 0.01 });
  }

  // Long hair down the back, on a swaying joint.
  const tail = joint(head, "long-hair", [0, 0.3, -0.17]);
  sway.push(tail);
  for (let k = 0; k < 8; k++) {
    const u = ((k / 7) * 2 - 1) * 1.25, top = skull(Math.PI + u, 0.29, 0.03);
    const x0 = top[0], z0 = top[2] + 0.17, endY = -0.66;
    lock(tail, [[x0 * 0.9, 0.02, z0], [x0 * 1.1, endY * 0.27, z0 - 0.012], [x0 * 1.02, endY * 0.68, z0 - 0.004], [x0 * 0.78, endY + (k % 2) * 0.035, z0 + 0.03]],
      { width: 0.058, thick: 0.019, outFrom: [0, -0.2, 0.4], rootWidth: 0.9, rootShade: 0.78, tipStart: 0.62 }, hairFlow);
  }

  // Double loops (shuanghuan): two standing coils of hair on the crown, each wound with a coral cord.
  for (const s of [-1, 1]) {
    lock(head, [skull(s * 0.25, 0.5, 0.03), [s * 0.08, 0.6, -0.04], [s * 0.15, 0.7, -0.05], [s * 0.2, 0.64, -0.05], [s * 0.14, 0.58, -0.04]], { width: 0.05, thick: 0.03, outFrom: [s * 0.14, 0.64, -0.3], rootWidth: 0.9, rootShade: 0.8, tipStart: 0.8 }, hairFlow);
    ring(head, [s * 0.15, 0.645, -0.045], 0.058, 0.024, C.hair, [0, 0, s * 0.35]);
    ring(head, [s * 0.098, 0.6, -0.045], 0.03, 0.008, C.sash, [Math.PI / 2, 0, s * 0.6]);
  }
  orb(head, [0, 0.57, -0.06], [0.09, 0.05, 0.08], C.hair);

  // Buyao: a gold hairpin through the right loop, a flower at its head and three strands of beads that swing.
  const pin = new Group();
  pin.position.set(-0.13, 0.6, 0.02);
  pin.rotation.set(0, 0, 0.35);
  head.add(pin);
  strap(pin, [[0.06, -0.02, 0], [0, 0, 0], [-0.06, 0.02, 0]], 0.004, 0.004, C.gold, [0, -1, 0]);
  for (let k = 0; k < 5; k++) {
    const a = (k * TAU) / 5;
    orb(pin, [-0.06 + Math.cos(a) * 0.014, 0.02 + Math.sin(a) * 0.014, 0.004], [0.011, 0.011, 0.005], C.gold);
  }
  orb(pin, [-0.06, 0.02, 0.008], [0.007, 0.007, 0.005], C.sash);
  const beads = joint(pin, "buyao", [-0.06, 0.006, 0]);
  sway.push(beads);
  for (const [k, x] of [-0.012, 0, 0.012].entries()) {
    strap(beads, [[x, 0, 0], [x, -0.04, 0], [x, -0.075 - k * 0.012, 0]], 0.0016, 0.0016, C.gold, [x, -0.04, -1]);
    orb(beads, [x, -0.08 - k * 0.012, 0], [0.008, 0.009, 0.008], k === 1 ? C.jade : C.gold);
  }
  } else if (kind === "scholar") {
    // Short side-swept fringe and sideburns below the futou.
    const fringeLock = (a0: number, a1: number, tipY: number, width: number): void =>
      lock(head, [skull(a0, 0.43, 0.034), skull(lerp(a0, a1, 0.5), 0.4, 0.033), skull(a1, tipY, 0.024)], { width, thick: 0.012 });
    fringeLock(-0.5, -0.2, 0.33, 0.05);
    fringeLock(-0.2, 0.18, 0.32, 0.054);
    fringeLock(0.1, 0.46, 0.335, 0.05);
    fringeLock(0.4, 0.72, 0.31, 0.046);
    for (const s of [-1, 1]) lock(head, [skull(s * 0.85, 0.43, 0.03), skull(s * 1.0, 0.3, 0.03), skull(s * 1.05, 0.16, 0.022)], { width: 0.03, thick: 0.01 });
    // Futou: a black cloth cap over a raised knot, tipped back a little, with two soft tails behind.
    const futou = joint(head, "futou", [0, 0, -0.01]);
    futou.rotation.x = -0.12;
    solid(futou, loft([[0.6, 0.012, 0.012], [0.585, 0.13, 0.12], [0.535, 0.245, 0.222], [0.47, 0.3, 0.268], [0.405, 0.312, 0.28]], { segments: 48 }), M.futou);
    solid(futou, loft([[0.43, 0.313, 0.282], [0.405, 0.314, 0.283]], { segments: 48, perSpan: 1 }), "#2c282f");
    orb(futou, [0, 0.64, -0.08], [0.1, 0.12, 0.1], M.futou);
    orb(futou, [0, 0.555, -0.205], [0.06, 0.035, 0.03], M.futou);
    const tails = joint(futou, "futou-tails", [0, 0.56, -0.24]);
    sway.push(tails);
    for (const s of [-1, 1]) {
      solid(tails, ribbon([[s * 0.02, 0, 0], [s * 0.06, -0.06, -0.04], [s * 0.09, -0.2, -0.06], [s * 0.1, -0.38, -0.05], [s * 0.1, -0.52, -0.02]], { width: 0.034, thick: 0.005, outFrom: [s * 0.04, -0.1, 1], rootWidth: 1, rootShade: 0.9, tipStart: 0.85, tipPower: 0.8 }), M.futou);
    }
  } else if (kind === "gown") {
    // Long straight hair under a mortarboard with a gold tassel.
    const fringeLock = (a0: number, a1: number, tipY: number, width: number): void =>
      lock(head, [skull(a0 * 0.4, 0.5, 0.034), skull(lerp(a0, a1, 0.35), 0.45, 0.034), skull(lerp(a0, a1, 0.75), 0.38, 0.031), skull(a1, tipY, 0.022)], { width, thick: 0.013 });
    for (const [a0, a1, tip] of [[-0.3, -0.75, 0.3], [-0.05, -0.42, 0.33], [0.15, 0.3, 0.34], [0.3, 0.7, 0.3]] as const) fringeLock(a0, a1, tip, 0.056);
    for (const s of [-1, 1]) lock(head, [skull(s * 0.7, 0.46, 0.03), skull(s * 1.0, 0.33, 0.032), [Math.sin(s * 1.05) * (RX + 0.024), 0.1, Math.cos(s * 1.05) * (RZ + 0.028)], [Math.sin(s * 1.05) * (RX + 0.012), -0.08, Math.cos(s * 1.05) * (RZ + 0.016)]], { width: 0.03, thick: 0.011 });
    const tail = joint(head, "long-hair", [0, 0.3, -0.17]);
    sway.push(tail);
    for (let k = 0; k < 8; k++) {
      const u = ((k / 7) * 2 - 1) * 1.25, topAt = skull(Math.PI + u, 0.29, 0.03);
      const x0 = topAt[0], z0 = topAt[2] + 0.17, endY = -0.5;
      lock(tail, [[x0 * 0.9, 0.02, z0], [x0 * 1.1, endY * 0.3, z0 - 0.012], [x0 * 1.02, endY * 0.7, z0 - 0.004], [x0 * 0.85, endY + (k % 2) * 0.03, z0 + 0.025]],
        { width: 0.058, thick: 0.019, outFrom: [0, -0.2, 0.4], rootWidth: 0.9, rootShade: 0.78, tipStart: 0.62 }, hairFlow);
    }
    const cap = joint(head, "mortarboard", [0, 0, -0.01]);
    cap.rotation.x = -0.1;
    solid(cap, loft([[0.6, 0.012, 0.012], [0.585, 0.13, 0.12], [0.53, 0.245, 0.222], [0.46, 0.298, 0.266]], { segments: 48 }), G.board);
    solid(cap, placed(withColour(new BoxGeometry(0.5, 0.022, 0.5)), [0, 0.612, 0], [1, 1, 1], [0, Math.PI / 4, 0]), G.board);
    orb(cap, [0, 0.626, 0], [0.016, 0.008, 0.016], G.stole);
    strap(cap, [[0, 0.626, 0], [0.12, 0.627, 0.05], [0.205, 0.622, 0.09], [0.215, 0.56, 0.1], [0.215, 0.49, 0.1]], 0.005, 0.004, G.stole, [0.1, 0.4, 0.05]);
    orb(cap, [0.215, 0.475, 0.1], [0.012, 0.03, 0.012], G.stole);
  } else if (kind === "track") {
    // Spiky short hair pushed up by a red sweatband.
    const band = Array.from({ length: 25 }, (_, k) => skull(-Math.PI + (k * TAU) / 24, 0.39, 0.045));
    strap(head, band, 0.034, 0.014, T.band, [0, 0.39, 0]);
    for (const a of [-0.7, -0.35, 0, 0.35, 0.7, 1.4, -1.4, 2.2, -2.2, 3.0]) {
      lock(head, [skull(a, 0.42, 0.03), skull(a * 0.9, 0.5, 0.05), [Math.sin(a) * 0.13, 0.62, Math.cos(a) * 0.12 + 0.03]], { width: 0.07, thick: 0.022, outFrom: [0, 0.3, 0], tipStart: 0.45, tipPower: 0.8 });
    }
    for (const s of [-1, 1]) lock(head, [skull(s * 0.95, 0.38, 0.03), skull(s * 1.05, 0.28, 0.03), skull(s * 1.08, 0.18, 0.022)], { width: 0.028, thick: 0.011 });
    for (let k = 0; k < 7; k++) {
      const a = Math.PI + ((k / 6) * 2 - 1) * 1.2;
      lock(head, [skull(a, 0.34, 0.03), skull(a, 0.2, 0.032), skull(a, 0.11, 0.022)], { width: 0.056, thick: 0.014 });
    }
  } else if (kind === "overalls") {
    // Blunt bangs, a chin-length bob behind, and two space buns.
    [-0.66, -0.44, -0.22, 0, 0.22, 0.44, 0.66].forEach((a, i) =>
      lock(head, [skull(a * 0.33, HEAD_HEIGHT - 0.012, 0.03), skull(a * 0.82, 0.47, 0.032), skull(a, 0.38, 0.031), skull(a, 0.3 + (i % 2) * 0.008, 0.022)], { width: 0.064, thick: 0.014 }));
    for (let k = 0; k < 11; k++) {
      const a = Math.PI + ((k / 10) * 2 - 1) * 2.1;
      lock(head, [skull(a, 0.4, 0.03), skull(a, 0.22, 0.034), skull(a, 0.08, 0.03)], { width: 0.07, thick: 0.016, tipStart: 0.8 });
    }
    for (const s of [-1, 1]) {
      orb(head, [s * 0.17, 0.56, -0.04], [0.085, 0.08, 0.085], O.hair);
      ring(head, [s * 0.15, 0.5, -0.04], 0.06, 0.012, O.teeB, [Math.PI / 2, 0, s * 0.5]);
    }
  } else if (kind === "labcoat") {
    // A neat side parting: the fringe swept to one side, short at the back and sides.
    for (const [a0, a1, tip] of [[0.5, 0.05, 0.42], [0.42, -0.25, 0.39], [0.32, -0.55, 0.36], [0.2, -0.85, 0.32], [0.62, 0.85, 0.36]] as const) {
      lock(head, [skull(a0 * 0.5, HEAD_HEIGHT - 0.015, 0.03), skull(lerp(a0, a1, 0.4), 0.48, 0.034), skull(lerp(a0, a1, 0.8), 0.43, 0.031), skull(a1, tip, 0.022)], { width: 0.07, thick: 0.016 });
    }
    for (const s of [-1, 1]) lock(head, [skull(s * 0.95, 0.4, 0.03), skull(s * 1.05, 0.3, 0.03), skull(s * 1.08, 0.2, 0.022)], { width: 0.03, thick: 0.011 });
    for (let k = 0; k < 9; k++) {
      const a = Math.PI + ((k / 8) * 2 - 1) * 1.5;
      lock(head, [skull(a, 0.42, 0.03), skull(a, 0.26, 0.033), skull(a, 0.14, 0.022)], { width: 0.062, thick: 0.015 });
    }
  } else if (kind === "raincoat") {
    // Soft curls: little clusters over the brow, the crown and down to the nape.
    const curl = (a: number, y: number, r: number): void => {
      const [x, cy, z] = skull(a, y, 0.012);
      orb(head, [x, cy, z], [r, r * 0.9, r], R.hair);
    };
    for (const [i, a] of [-0.75, -0.45, -0.15, 0.15, 0.45, 0.75].entries()) curl(a, 0.41 + (i % 2) * 0.02, 0.052);
    for (let k = 0; k < 12; k++) curl((k / 12) * TAU, 0.47, 0.066);
    for (let k = 0; k < 6; k++) curl((k / 6) * TAU + 0.3, 0.52, 0.06);
    for (let k = 0; k < 9; k++) curl(Math.PI + ((k / 8) * 2 - 1) * 1.4, 0.36, 0.064);
    for (let k = 0; k < 8; k++) curl(Math.PI + ((k / 7) * 2 - 1) * 1.25, 0.25, 0.062);
    for (let k = 0; k < 6; k++) curl(Math.PI + ((k / 5) * 2 - 1) * 1.0, 0.14, 0.056);
    for (const s of [-1, 1]) curl(s * 1.15, 0.34, 0.045);
  } else if (kind === "hoodie") {
    // Curtain bangs parted in the middle, a wisp by each cheek, and a high ponytail in a mint scrunchie.
    const fringeLock = (a0: number, a1: number, tipY: number, width: number): void =>
      lock(head, [skull(a0 * 0.4, HEAD_HEIGHT - 0.012, 0.03), skull(lerp(a0, a1, 0.3), 0.47, 0.032), skull(lerp(a0, a1, 0.72), 0.38, 0.031), skull(a1, tipY, 0.022)], { width, thick: 0.013 });
    for (const s of [-1, 1]) {
      fringeLock(s * 0.05, s * 0.36, 0.31, 0.056);
      fringeLock(s * 0.2, s * 0.62, 0.27, 0.052);
      lock(head, [skull(s * 0.6, 0.48, 0.03), skull(s * 0.98, 0.33, 0.032), [Math.sin(s * 1.04) * (RX + 0.022), 0.16, Math.cos(s * 1.04) * (RZ + 0.026)], [Math.sin(s * 1.04) * (RX + 0.012), 0.08, Math.cos(s * 1.04) * (RZ + 0.014)]], { width: 0.024, thick: 0.009 });
    }
    orb(head, [0, 0.555, -0.19], [0.056, 0.05, 0.052], H.hair);
    ring(head, [0, 0.55, -0.205], 0.046, 0.018, H.accent, [0.4, 0, 0]);
    const tail = joint(head, "ponytail", [0, 0.55, -0.21]);
    sway.push(tail);
    [-0.045, -0.015, 0.015, 0.045].forEach((x, k) => lock(tail, [
      [x * 0.25, 0, 0], [x * 0.7, 0.04, -0.08], [x * 1.2, -0.03, -0.16], [x * 1.25, -0.36, -0.19], [x * 0.7, -0.68 + (k % 2) * 0.04, -0.13],
    ], { width: 0.058, thick: 0.04, outFrom: [0, -0.15, 0.35], rootWidth: 0.6, rootShade: 0.78 }, hairFlow));
  } else {
    // Short, tousled hair: a side-swept fringe, tufts on the crown, sideburns and a tidy nape.
    const fringeLock = (a0: number, a1: number, tipY: number, width: number): void =>
      lock(head, [skull(a0 * 0.4, HEAD_HEIGHT - 0.012, 0.034), skull(lerp(a0, a1, 0.35), 0.47, 0.036), skull(lerp(a0, a1, 0.75), 0.4, 0.033), skull(a1, tipY, 0.024)], { width, thick: 0.016 });
    [-0.62, -0.34, -0.08, 0.18, 0.44].forEach((a, i) => fringeLock(a * 0.6, a * 1.15 + 0.12, 0.345 + (i % 2) * 0.016, 0.056));
    for (const a of [-0.9, -0.3, 0.35, 0.95, 2.3, 3.0, -2.4]) {
      lock(head, [skull(a, 0.45, 0.032), skull(a * 0.85, 0.52, 0.045), [Math.sin(a) * 0.1, 0.575, Math.cos(a) * 0.085]], { width: 0.07, thick: 0.022, outFrom: [0, 0.3, 0], tipStart: 0.5 });
    }
    for (const s of [-1, 1]) lock(head, [skull(s * 0.85, 0.43, 0.03), skull(s * 1.0, 0.3, 0.03), skull(s * 1.05, 0.17, 0.022)], { width: 0.03, thick: 0.011 });
    for (let k = 0; k < 7; k++) {
      const a = Math.PI + ((k / 6) * 2 - 1) * 1.2;
      lock(head, [skull(a, 0.34, 0.03), skull(a, 0.2, 0.032), skull(a * 0.98 + Math.PI * 0.02, 0.1, 0.022)], { width: 0.056, thick: 0.014 });
    }
  }

  // ---- Merge: one mesh per joint and material ----------------------------------------------------
  for (const [parent, byMat] of batches) {
    for (const [m, parts] of byMat) {
      const g = parts.length === 1 ? parts[0] : mergeGeometries(parts);
      if (!g) throw new Error(`the ${kind} student did not merge`);
      if (parts.length > 1) for (const p of parts) p.dispose();
      geos.push(g);
      const mesh = new Mesh(g, m);
      mesh.castShadow = true;
      mesh.receiveShadow = false;
      mesh.userData.noPick = true;
      mesh.raycast = () => {};
      parent.add(mesh);
    }
  }
  sphereBase.dispose();
  root.traverse((o) => { o.userData.noPick = true; });

  // Hats and glasses are drawn for a life-size head: scale them up to this one and lower the glasses to its eyes.
  root.updateMatrixWorld(true);
  const headAt = root.worldToLocal(head.getWorldPosition(new Vector3()));
  const gearFit = (lift: number, k: number): Matrix4 =>
    head.matrixWorld.clone().invert().multiply(root.matrixWorld)
      .multiply(new Matrix4().makeTranslation(headAt.x, headAt.y + lift, headAt.z))
      .multiply(new Matrix4().makeScale(k, k, k));
  head.userData.gearAlign = gearFit(-0.04, 1.95);
  head.userData.glassesAlign = gearFit(-0.11, 1.95);
  // A beard lies on this face: the canonical mouth (y 0.083) goes to the painted mouth (y 0.087), the
  // jaw spreads out to the cheeks, and each tuft sits on the head's surface, turned to face out from it.
  const ringAt = (y: number): Ring => {
    const k = clamp(((y - HEAD_MID) / HEAD_MID + 1) * 17, 0, 33.999), i = Math.floor(k), f = k - i;
    const r0 = headRings[i]!, r1 = headRings[i + 1]!;
    return [y, lerp(r0[1], r1[1], f), lerp(r0[2], r1[2], f)];
  };
  const beardFit: BeardFit = ([x, y]) => {
    const fy = y >= 0.083 ? 0.087 + (y - 0.083) * 1.9 : 0.087 + (y - 0.083) * 0.95;
    const [, rx, rz] = ringAt(fy);
    // Higher up the jaw, the beard reaches out towards the ears.
    const fx = clamp(-x * (1.75 + Math.max(0, y - 0.083) * 9), -rx * 0.97, rx * 0.97);
    const s = fx / rx, fz = rz * Math.sqrt(1 - s * s);
    // The moustache keeps to the small painted mouth; tufts round the jaw grow to read at this size.
    const onLip = Math.abs(y - 0.083) < 0.008;
    return { at: [fx, fy, fz - 0.004], scale: onLip ? 1.45 : 2.1, yaw: Math.asin(s) * (rx / rz > 1 ? 1 : rx / rz) };
  };
  head.userData.beardFit = beardFit;

  // ---- Animation -------------------------------------------------------------------------------
  const rightHand = arms.find((a) => a.sign < 0)!.hand;
  let phase = 0, lastT: number | undefined, headVisible = true, eyesOpen = true;

  const pose = (moving: number, speed: number, t: number, onScooter: boolean): void => {
    const dt = lastT === undefined ? 0 : clamp(t - lastT, 0, 0.15);
    lastT = t;
    const m = onScooter ? 0 : clamp(moving, 0, 1);
    const runK = clamp((speed - 2.6) / 1.4, 0, 1);
    if (m > 0.02) phase += dt * lerp(8, 12.5, runK) * (0.4 + 0.6 * m);

    // Blink twice in a while.
    const beat = (t + 1.7) % 4.3;
    const shut = beat < 0.14 || (beat > 1.5 && beat < 1.64);
    if (faceOpen && faceShut && shut === eyesOpen) {
      eyesOpen = !shut;
      face.map = eyesOpen ? faceOpen : faceShut;
    }

    root.position.y = onScooter ? DECK : 0;
    const breathe = Math.sin(t * 2.1);
    const swingK = lerp(0.2, 0.22, runK), liftK = lerp(0.62, 0.65, runK);
    let reach = 0;
    for (const { sign, thigh, knee } of legs) {
      const s = m > 0.02 ? Math.sin(phase) * sign : 0;
      const swing = -s * swingK * m;
      const through = m > 0.02 ? Math.max(0, Math.cos(phase) * sign) : 0;
      const lift = through * through * liftK * m;
      reach = Math.max(reach, legReach(swing, lift));
      if (onScooter) {
        thigh.rotation.set(sign > 0 ? -0.12 : 0.1, 0, 0);
        knee.rotation.set(0.12, 0, 0);
      } else {
        thigh.rotation.set(swing, 0, 0);
        knee.rotation.set(lift, 0, 0);
      }
    }
    hips.position.y = m > 0.02 ? reach : HIPS_Y;
    motion.position.y = runK * m * Math.abs(Math.cos(phase)) * 0.035;
    motion.rotation.set(0, 0, m * Math.sin(phase) * lerp(0.035, 0.05, runK));
    torso.rotation.set(runK * m * 0.16 + (onScooter ? 0.05 : 0), m * Math.sin(phase) * 0.07, 0);
    torso.scale.y = 1 + (1 - m) * breathe * 0.008;
    head.rotation.set(
      m > 0.02 ? Math.abs(Math.sin(phase)) * 0.025 - runK * 0.1 : Math.sin(t * 0.9) * 0.012,
      m > 0.02 || onScooter ? 0 : Math.sin(t * 0.55) * 0.09,
      m > 0.02 || onScooter ? 0 : Math.sin(t * 0.7) * 0.022,
    );

    const stride = Math.sin(phase) * lerp(0.48, 0.68, runK) * m;
    for (const { sign, arm, elbow } of arms) {
      if (onScooter) {
        arm.rotation.set(-0.95, 0, sign * 0.08);
        elbow.rotation.set(-0.55, 0, 0);
      } else {
        arm.rotation.set(stride * sign * 0.6 + (1 - m) * 0.03, 0, sign * (0.24 + (1 - m) * breathe * 0.012));
        elbow.rotation.set(-lerp(0.05, 0.3, m), 0, 0);
      }
    }

    // A bell skirt or robe gives the striding knees room and sways a little; a jacket or hoodie hem only sways.
    const bell = kind === "ruqun" || kind === "scholar" || kind === "gown" || kind === "raincoat" || kind === "labcoat";
    const sz = !bell ? 1 : onScooter ? 1.2 : lerp(1, lerp(1.36, 1.5, runK), m);
    skirt.scale.set(bell && onScooter ? 1.15 : 1, bell && onScooter ? 0.8 : 1, sz);
    skirt.rotation.set(runK * m * 0.04 + (m > 0.02 ? Math.sin(phase * 2) * 0.018 : Math.sin(t * 1.7) * 0.006), 0, -m * Math.sin(phase) * 0.03);

    sway.forEach((p, i) => {
      const trail = lerp(0, lerp(0.14, 0.34, runK), m);
      const flutter = m > 0.02 ? Math.sin(t * 12 + i) * 0.035 : Math.sin(t * 1.8 + i) * 0.018;
      p.rotation.set(trail + flutter, 0, Math.sin(t * 2.3 + i) * 0.02);
    });
  };

  pose(0, 0, 0, false);

  return {
    root,
    hips,
    head,
    rightHand,
    pose,
    setHeadVisible(visible: boolean): void {
      headVisible = visible;
      head.visible = headVisible;
      head.scale.setScalar(headVisible ? HEAD_SCALE : 1e-3);
    },
    dispose(): void {
      root.removeFromParent();
      for (const g of geos) g.dispose();
      for (const m of mats) m.dispose();
      for (const t of texs) t.dispose();
    },
  };
}
