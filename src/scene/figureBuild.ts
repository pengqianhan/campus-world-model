// The base body, all garments and all rig instances use the same bind transforms.
import { AnimationMixer, Bone, Box3, BufferAttribute, BufferGeometry, CanvasTexture, Color, ConeGeometry, CylinderGeometry,
  DoubleSide, Float32BufferAttribute, Mesh, MeshBasicMaterial, MeshLambertMaterial, Object3D,
  RingGeometry, SkinnedMesh, SphereGeometry, type Texture, Vector3, type AnimationClip } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { clone } from "three/examples/jsm/utils/SkeletonUtils.js";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { HUMAN_PALETTES, type Appearance } from "../shared/appearance.ts";

const LOOK = { umbrella: "#2c6aa8", umbrellaFrame: "#3a3d42", umbrellaHandle: "#5a4030" };
const UMBRELLA = { radius: 0.62, rise: 0.22, ribs: 8, sag: 0.05, shaft: 0.8 };
export interface BodyAsset {
  scene: Object3D;
  atlas: Texture;
  clips: AnimationClip[];
  parts: Map<string, BufferGeometry>;
}
/** Switch between the unified Tripo walker ("tripo") and the shared student wardrobe ("student", also used by NPCs). */
export const WALKER_MODEL: "tripo" | "student" = "student";

let body: Promise<BodyAsset> | undefined;
let tripoBody: Promise<BodyAsset> | undefined;
export function loadBody(): Promise<BodyAsset> {
  body ??= new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/student.glb`).then(gltf => {
    const parts = new Map<string, BufferGeometry>();
    const meshes: SkinnedMesh[] = [];
    gltf.scene.traverse(node => {
      if (node instanceof SkinnedMesh) {
        node.geometry.setAttribute("wardrobeSlot", node.geometry.getAttribute("uv1"));
        node.geometry.deleteAttribute("uv1");
        parts.set(node.userData.avatarPart, node.geometry);
        meshes.push(node);
      }
    });
    // Parts use identical mesh transforms and joint indices. Keep one skin per actor.
    for (const mesh of meshes.slice(1)) mesh.removeFromParent();
    const atlas = (meshes[0]!.material as MeshLambertMaterial).map!;
    return { scene: gltf.scene, atlas, clips: gltf.animations, parts };
  }).catch(error => { body = undefined; throw error; });
  return body;
}

export function loadTripoBody(): Promise<BodyAsset> {
  tripoBody ??= new GLTFLoader().loadAsync(`${import.meta.env.BASE_URL}models/walker-tripo.glb`).then(gltf => {
    const parts = new Map<string, BufferGeometry>();
    let first: SkinnedMesh | undefined;
    gltf.scene.traverse(node => {
      if (node instanceof SkinnedMesh) {
        if (!first) {
          first = node;
          parts.set("body", node.geometry);
        } else {
          node.removeFromParent();
        }
      }
    });
    if (!first) throw new Error("walker-tripo.glb has no SkinnedMesh");
    const idleClip = gltf.animations.find(c => c.name === "idle");
    if (idleClip) {
      const mixer = new AnimationMixer(gltf.scene);
      const act = mixer.clipAction(idleClip);
      act.play();
      mixer.update(0);
      gltf.scene.updateMatrixWorld(true);
      first.computeBoundingBox();
      const box = new Box3().setFromObject(gltf.scene);
      const rawHeight = box.max.y - box.min.y;
      if (rawHeight > 0.5) {
        gltf.scene.scale.multiplyScalar(1.72 / rawHeight);
        gltf.scene.updateMatrixWorld(true);
        first.computeBoundingBox();
        const fitted = new Box3().setFromObject(gltf.scene);
        if (Math.abs(fitted.min.y) > 0.005) {
          gltf.scene.position.y -= fitted.min.y;
        }
      }
      mixer.stopAllAction();
    }
    const atlas = (first.material as MeshLambertMaterial).map!;
    return { scene: gltf.scene, atlas, clips: gltf.animations, parts };
  }).catch(error => { tripoBody = undefined; throw error; });
  return tripoBody;
}

export function loadWalkerBody(): Promise<BodyAsset> {
  return WALKER_MODEL === "student" ? loadBody() : loadTripoBody();
}

const outfits = new Map<string, BufferGeometry>();
const materials = new Map<string, MeshLambertMaterial>();
export interface RoleGear { cap?: boolean; hiVisVest?: boolean; clipboard?: boolean }
function paletteIndex(n: number | undefined, fallback: number): number {
  if (typeof n === "number" && Number.isInteger(n) && n >= 0 && n < HUMAN_PALETTES.length) return n;
  return fallback;
}

export function applyAppearance(asset: BodyAsset, mesh: SkinnedMesh, look: Appearance, gear?: RoleGear) {
  if (!asset.parts.has("face")) {
    const unified = asset.parts.get("body");
    if (unified) mesh.geometry = unified;
    const clothesIdx = paletteIndex(look.palette.clothes, 0);
    const tripoKey = `walker-tripo:${clothesIdx}`;
    let material = materials.get(tripoKey);
    if (!material) {
      const tint = new Color(0xffffff).lerp(new Color(HUMAN_PALETTES[clothesIdx]!.top), 0.3);
      material = new MeshLambertMaterial({ map: asset.atlas, color: tint });
      materials.set(tripoKey, material);
    }
    mesh.material = material;
    return;
  }
  const fem = look.bodyId === "feminine";
  const has = (n: string): boolean => asset.parts.has(n);
  const faceName = fem && has("faceFem") ? "faceFem" : "face";
  const femTop = `${look.topId}Fem`;
  const topName = fem && has(femTop) ? femTop : look.topId;
  const hairName = has(look.hairId) ? look.hairId : "sweep";

  const names = [faceName, "hands", hairName, topName, look.shoesId];
  if (look.bottomId === "skirt" || look.bottomId === "shorts") {
    names.push(has(look.bottomId) ? look.bottomId : "trousers");
    if (has("bareLegs")) names.push("bareLegs");
    else names.push("ankles");
  } else {
    names.push(fem && has("trousersFem") ? "trousersFem" : "trousers", "ankles");
  }
  if (hairName === "crop") names.push("scalp");
  if (look.backId) names.push("pack", "strapL", "strapR");
  if (look.topId === "jacket" && !fem) names.push("jacketCollar");
  if (gear?.cap) names.push("cap");
  if (gear?.hiVisVest) names.push("vest");
  if (gear?.clipboard) names.push("clipboard");
  const key = names.join("/");
  let geometry = outfits.get(key);
  if (!geometry) {
    const pieces = names.map(name => {
      const part = asset.parts.get(name);
      if (!part) throw new Error(`Missing wardrobe part: ${name}`);
      return part;
    });
    geometry = mergeGeometries(pieces)!;
    outfits.set(key, geometry);
  }
  const skinIdx = paletteIndex(look.palette.skin, 0);
  const clothesIdx = paletteIndex(look.palette.clothes, 0);
  const hairIdx = paletteIndex(look.palette.hair, clothesIdx);
  const bottomIdx = paletteIndex(look.palette.bottom, clothesIdx);
  const accentIdx = paletteIndex(look.palette.accent, clothesIdx);
  const paletteKey = `${skinIdx}/${clothesIdx}/${hairIdx}/${bottomIdx}/${accentIdx}/${gear ? "npc" : "walker"}`;
  let material = materials.get(paletteKey);
  if (!material) {
    const skinPal = HUMAN_PALETTES[skinIdx]!;
    const topPal = HUMAN_PALETTES[clothesIdx]!;
    const hairPal = HUMAN_PALETTES[hairIdx]!;
    const bottomPal = HUMAN_PALETTES[bottomIdx]!;
    const accentPal = HUMAN_PALETTES[accentIdx]!;
    const colors = [skinPal.skin, hairPal.hair, topPal.top, bottomPal.bottom, bottomPal.shoes,
      accentPal.pack, "#3a2c29", bottomPal.sole, "#c6d148", "#dbd9c9"];
    const base = HUMAN_PALETTES[0]!;
    const defaults = [base.skin, base.hair, base.top, base.bottom, base.shoes,
      base.pack, colors[6]!, base.sole, colors[8]!, colors[9]!];
    const tints = colors.map((value, i) => {
      const c = new Color(value);
      const ref = new Color(defaults[i]!);
      return new Vector3(c.r / ref.r, c.g / ref.g, c.b / ref.b);
    });
    material = new MeshLambertMaterial({ map: asset.atlas });
    // UV1 identifies a wardrobe slot. Tint the shared atlas before lighting.
    material.onBeforeCompile = shader => {
      shader.uniforms.wardrobeTints = { value: tints };
      shader.vertexShader = "attribute vec2 wardrobeSlot; uniform vec3 wardrobeTints[10]; varying vec3 wardrobeTint;\n" +
        shader.vertexShader.replace("#include <begin_vertex>",
          "#include <begin_vertex>\nwardrobeTint = wardrobeTints[int(wardrobeSlot.x * 10.0)];");
      shader.fragmentShader = "varying vec3 wardrobeTint;\n" + shader.fragmentShader.replace("#include <map_fragment>",
        "#include <map_fragment>\ndiffuseColor.rgb *= wardrobeTint;");
    };
    material.customProgramCacheKey = () => "student-wardrobe-v1";
    materials.set(paletteKey, material);
  }
  mesh.geometry = geometry;
  mesh.material = material;
}

export function createAvatar(asset: BodyAsset, look: Appearance, gear?: RoleGear) {
  const root = clone(asset.scene);
  const mesh = root.getObjectByProperty("isSkinnedMesh", true) as SkinnedMesh;
  const bones = new Map<string, Bone>();
  root.traverse(node => {
    node.userData.noPick = true;
    if (node instanceof Bone) bones.set(node.name, node);
  });
  mesh.frustumCulled = false;
  applyAppearance(asset, mesh, look, gear);
  return { root, mesh, bones, mixer: new AnimationMixer(root) };
}

let shadow: Mesh | undefined;
export function makeBlot() {
  if (!shadow) {
    const geometry = new RingGeometry(.001,.45,24);
    geometry.rotateX(-Math.PI/2);
    shadow = new Mesh(geometry, new MeshBasicMaterial({ color: 0, map: blotTexture(), transparent: true, depthWrite: false }));
    shadow.position.y = .04;
    shadow.renderOrder = 1;
    shadow.userData.noPick = true;
  }
  return shadow.clone();
}
let canopyMesh: Mesh | undefined;
export function makeGear() {
  canopyMesh ??= new Mesh(umbrella(), new MeshLambertMaterial({ vertexColors:true, side:DoubleSide }));
  return { umbrella: canopyMesh.clone(), blot: makeBlot() };
}
export type Gear = ReturnType<typeof makeGear>;
/** A round shade, darkest in the middle, for the blot under the feet. */
function blotTexture(): CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = canvas.height = 64;
  const g = canvas.getContext("2d")!;
  const shade = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  shade.addColorStop(0, "rgba(255,255,255,0.4)");
  shade.addColorStop(0.45, "rgba(255,255,255,0.26)");
  shade.addColorStop(1, "rgba(255,255,255,0)");
  g.fillStyle = shade;
  g.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

function umbrella(): BufferGeometry {
  const U = UMBRELLA;
  const length = U.shaft + U.rise + 0.02;
  const crook = new Vector3(0.035, -0.05, 0);
  const parts = [
    paintCorners(canopy(U.radius, U.rise, U.ribs, U.sag).translate(0, U.shaft, 0), LOOK.umbrella),
    paintCorners(new CylinderGeometry(0.008, 0.008, length, 6).translate(0, length / 2 - 0.05, 0), LOOK.umbrellaFrame),
    paintCorners(new ConeGeometry(0.012, 0.07, 6).translate(0, U.shaft + U.rise + 0.05, 0), LOOK.umbrellaFrame),
    paintCorners(sweep(arc(crook, 0.035, Math.PI, 2 * Math.PI), crook, 0.02, 0.02), LOOK.umbrellaHandle),
  ];
  for (let k = 0; k < U.ribs; k++) {
    const a = (k / U.ribs) * Math.PI * 2;
    parts.push(paintCorners(new SphereGeometry(0.013, 6, 4).translate(Math.cos(a) * U.radius, U.shaft, Math.sin(a) * U.radius), LOOK.umbrellaFrame));
  }
  return merged(parts);
}

/** One geometry of `parts`, which are then disposed of. */
export function merged(parts: BufferGeometry[]): BufferGeometry {
  const g = mergeGeometries(parts);
  for (const p of parts) p.dispose();
  if (!g) throw new Error("the walker's gear did not merge");
  return g;
}

/**
 * `shape` with every corner coloured alike, for a mesh coloured by its corners: without its UVs and
 * unindexed, so that any of them merge.
 */
export function paintCorners(shape: BufferGeometry, colour: string | number): BufferGeometry {
  const g = shape.index ? shape.toNonIndexed() : shape;
  if (g !== shape) shape.dispose();
  if (!g.getAttribute("normal")) g.computeVertexNormals();
  const c = new Color(colour);
  const n = g.getAttribute("position").count;
  const rgb = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) c.toArray(rgb, i * 3);
  g.setAttribute("color", new BufferAttribute(rgb, 3));
  g.deleteAttribute("uv");
  return g;
}

/** Points on a circle round `centre` in its x-y plane, from angle `from` to `to`. */
function arc(centre: Vector3, radius: number, from: number, to: number, steps = 12): Vector3[] {
  return Array.from({ length: steps + 1 }, (_, i) => {
    const a = from + ((to - from) * i) / steps;
    return centre.clone().add(new Vector3(Math.cos(a) * radius, Math.sin(a) * radius, 0));
  });
}

/**
 * A flat band through `points`: `width` across, `thick` through, its flat side facing away from
 * `centre`. Open at both ends.
 */
function sweep(points: Vector3[], centre: Vector3, width: number, thick: number): BufferGeometry {
  const position: number[] = [];
  const index: number[] = [];
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  points.forEach((p, i) => {
    const along = points[Math.min(points.length - 1, i + 1)]!.clone().sub(points[Math.max(0, i - 1)]!).normalize();
    const out = p.clone().sub(centre);
    out.addScaledVector(along, -out.dot(along)).normalize();
    const across = new Vector3().crossVectors(along, out).normalize();
    for (const [a, b] of corners) {
      const c = p.clone().addScaledVector(across, (a * width) / 2).addScaledVector(out, (b * thick) / 2);
      position.push(c.x, c.y, c.z);
    }
  });
  for (let i = 0; i + 1 < points.length; i++) {
    for (let k = 0; k < 4; k++) {
      const a = i * 4 + k;
      const b = i * 4 + ((k + 1) % 4);
      index.push(a, b, b + 4, a, b + 4, a + 4);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/**
 * An umbrella's canopy, its tip at (0, rise, 0) and its edge round the origin: domed, each of its
 * `ribs` panels sagging `sag` metres between ribs, most at the edge.
 */
function canopy(radius: number, rise: number, ribs: number, sag: number): BufferGeometry {
  const around = ribs * 6;
  const rings = 6;
  const position: number[] = [];
  const index: number[] = [];
  for (let i = 0; i <= rings; i++) {
    const u = i / rings;
    for (let j = 0; j <= around; j++) {
      const a = (j / around) * Math.PI * 2;
      const between = (1 - Math.cos(ribs * a)) / 2;
      const r = radius * u * (1 - 0.05 * between * u);
      position.push(r * Math.cos(a), rise * (1 - u * u) - sag * between * u * u, r * Math.sin(a));
    }
  }
  for (let i = 0; i < rings; i++) {
    for (let j = 0; j < around; j++) {
      const a = i * (around + 1) + j;
      const b = a + around + 1;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const g = new BufferGeometry();
  g.setAttribute("position", new Float32BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}
