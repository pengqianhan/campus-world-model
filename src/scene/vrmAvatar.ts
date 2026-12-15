// Open-standard VRM 0.x / 1.0 and rigged CC0 GLB avatar loader, animator, and accessory fitter.
import {
  AnimationClip,
  AnimationMixer,
  Bone,
  Box3,
  Euler,
  Group,
  Material,
  Matrix4,
  Mesh,
  MeshStandardMaterial,
  Object3D,
  Quaternion,
  SkinnedMesh,
  Vector3,
} from "three";
import { GLTFLoader, type GLTF } from "three/examples/jsm/loaders/GLTFLoader.js";
import { VRMLoaderPlugin, VRMUtils, type VRM, type VRMHumanBoneName } from "@pixiv/three-vrm";
import { DEFAULT_VRM_ID, LOCAL_VRM_URI, sanitizeVrmUrl, type Appearance } from "../shared/appearance.ts";
import { MAX_VRM_BYTES, loadLocalVrm, validateVrmBuffer } from "../app/vrmStorage.ts";
import { DECK } from "./rides.ts";
import type { StylizedRig } from "./stylizedFigures.ts";

/** The same shape as a stylized rig, so `Figure` drives both alike. */
export type VrmRig = StylizedRig;

const MAX_BUFFER_CACHE = 16;
const REMOTE_TIMEOUT_MS = 15_000;
const WALK_CYCLE = 1.4;
const RUN_CYCLE = 2.8;
const RUN_FROM = 3.0;
const RUN_AT = 3.5;

const bufferCache = new Map<string, Promise<ArrayBuffer>>();

function setCachedBuffer(url: string, promise: Promise<ArrayBuffer>): void {
  if (bufferCache.size >= MAX_BUFFER_CACHE) {
    const oldest = bufferCache.keys().next().value;
    if (oldest !== undefined) bufferCache.delete(oldest);
  }
  bufferCache.set(url, promise);
}

async function fetchRemoteVrm(url: string): Promise<ArrayBuffer> {
  let pending = bufferCache.get(url);
  if (!pending) {
    pending = (async () => {
      const ac = new AbortController();
      const timer = setTimeout(() => ac.abort(), REMOTE_TIMEOUT_MS);
      try {
        const res = await fetch(url, { signal: ac.signal });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const buf = await res.arrayBuffer();
        if (buf.byteLength > MAX_VRM_BYTES) throw new Error("VRM exceeds 25 MB limit");
        const check = validateVrmBuffer(buf);
        if (!check.ok) throw new Error(check.error);
        return buf;
      } finally {
        clearTimeout(timer);
      }
    })();
    pending.catch(() => {
      bufferCache.delete(url);
    });
    setCachedBuffer(url, pending);
  }
  return pending;
}

/** Where the built-in avatars are served, and the resource path their GLBs load against. */
function builtinAvatarDir(): string {
  return `${import.meta.env.BASE_URL}models/avatars/`;
}

function builtinAvatarUrl(look: Appearance): string {
  return `${builtinAvatarDir()}${look.vrmId ?? DEFAULT_VRM_ID}.glb`;
}

async function resolveVrmBuffer(look: Appearance): Promise<{ buffer: ArrayBuffer; resourcePath: string }> {
  const builtinUrl = builtinAvatarUrl(look);
  const customUrl = sanitizeVrmUrl(look.vrmUrl, { allowLocalIdb: true });

  if (customUrl === LOCAL_VRM_URI) {
    try {
      const localBuf = await loadLocalVrm();
      if (localBuf && validateVrmBuffer(localBuf).ok) {
        return { buffer: localBuf, resourcePath: import.meta.env.BASE_URL };
      }
    } catch (err) {
      console.warn("Failed to load local custom avatar, falling back to built-in avatar:", err);
    }
  } else if (customUrl) {
    try {
      const remoteBuf = await fetchRemoteVrm(customUrl);
      const slash = customUrl.lastIndexOf("/");
      const resourcePath = slash > 8 ? customUrl.slice(0, slash + 1) : import.meta.env.BASE_URL;
      return { buffer: remoteBuf, resourcePath };
    } catch (err) {
      console.warn(`Failed to load custom avatar URL (${customUrl}), falling back to built-in avatar:`, err);
    }
  }

  const builtinBuf = await fetchRemoteVrm(builtinUrl);
  return { buffer: builtinBuf, resourcePath: builtinAvatarDir() };
}

function createVrmLoader(): GLTFLoader {
  const loader = new GLTFLoader();
  loader.register((parser) => new VRMLoaderPlugin(parser));
  return loader;
}

const _e = new Euler(0, 0, 0, "XYZ");
const _q = new Quaternion();
const _v1 = new Vector3();
const _v2 = new Vector3();
const _v3 = new Vector3();
const _s1 = new Vector3();
const _m1 = new Matrix4();
const _box = new Box3();
const _subBox = new Box3();

const FINGER_BONES: readonly [VRMHumanBoneName, -1 | 1][] = [
  ["leftIndexProximal", -1],
  ["leftIndexIntermediate", -1],
  ["leftMiddleProximal", -1],
  ["leftMiddleIntermediate", -1],
  ["leftRingProximal", -1],
  ["leftRingIntermediate", -1],
  ["leftLittleProximal", -1],
  ["leftLittleIntermediate", -1],
  ["rightIndexProximal", 1],
  ["rightIndexIntermediate", 1],
  ["rightMiddleProximal", 1],
  ["rightMiddleIntermediate", 1],
  ["rightRingProximal", 1],
  ["rightRingIntermediate", 1],
  ["rightLittleProximal", 1],
  ["rightLittleIntermediate", 1],
];

function computeSkinnedBounds(root: Object3D): Box3 {
  _box.makeEmpty();
  root.updateMatrixWorld(true);
  root.traverse((obj) => {
    if (!obj.visible || !(obj instanceof Mesh)) return;
    const mat = Array.isArray(obj.material) ? obj.material[0] : obj.material;
    if ((mat as { isOutline?: boolean } | undefined)?.isOutline) return;
    if (obj instanceof SkinnedMesh) {
      obj.skeleton?.update();
      obj.computeBoundingBox();
      if (obj.boundingBox && !obj.boundingBox.isEmpty()) {
        _subBox.copy(obj.boundingBox).applyMatrix4(obj.matrixWorld);
        _box.union(_subBox);
        return;
      }
    }
    _subBox.setFromObject(obj);
    if (!_subBox.isEmpty()) _box.union(_subBox);
  });
  return _box;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

interface MeasuredPoint {
  x: number;
  y: number;
  z: number;
  matName: string;
}

interface MeasuredRegion {
  points: MeasuredPoint[];
  allBox: Box3;
  skinBox: Box3;
  eyeBox: Box3;
}

function measureBoneRegion(
  rigRoot: Group,
  targetBone: Object3D,
  opts?: { yFraction?: [number, number] },
): MeasuredRegion {
  rigRoot.updateMatrixWorld(true);
  const boneSet = new Set<Object3D>();
  targetBone.traverse((child) => boneSet.add(child));

  const rawPoints: MeasuredPoint[] = [];
  const p = new Vector3();

  rigRoot.traverse((obj) => {
    if (!(obj instanceof Mesh) || !obj.visible) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    const firstMat = mats[0] as { isOutline?: boolean } | undefined;
    if (firstMat?.isOutline) return;

    const posAttr = obj.geometry.getAttribute("position");
    if (!posAttr) return;

    const groups =
      obj.geometry.groups.length > 0
        ? obj.geometry.groups
        : [
            {
              start: 0,
              count: obj.geometry.index ? obj.geometry.index.count : posAttr.count,
              materialIndex: 0,
            },
          ];
    const matOfVert = new Array<string>(posAttr.count).fill(mats[0]?.name ?? "");
    const idxAttr = obj.geometry.index;
    for (const g of groups) {
      const mname = mats[g.materialIndex]?.name ?? mats[0]?.name ?? "";
      for (let k = g.start; k < g.start + g.count; k++) {
        const vi = idxAttr ? idxAttr.getX(k) : k;
        if (vi >= 0 && vi < matOfVert.length) matOfVert[vi] = mname;
      }
    }

    if (obj instanceof SkinnedMesh && obj.skeleton) {
      obj.skeleton.update();
      const boneIdxSet = new Set<number>();
      obj.skeleton.bones.forEach((b, idx) => {
        if (boneSet.has(b)) boneIdxSet.add(idx);
      });
      if (boneIdxSet.size === 0) return;
      const skinIndex = obj.geometry.getAttribute("skinIndex");
      const skinWeight = obj.geometry.getAttribute("skinWeight");
      if (!skinIndex || !skinWeight) return;

      for (let i = 0; i < posAttr.count; i++) {
        let w = 0;
        for (let c = 0; c < 4; c++) {
          if (boneIdxSet.has(skinIndex.getComponent(i, c))) {
            w += skinWeight.getComponent(i, c);
          }
        }
        if (w < 0.35) continue;
        p.fromBufferAttribute(posAttr, i);
        obj.applyBoneTransform(i, p);
        p.applyMatrix4(obj.matrixWorld);
        rigRoot.worldToLocal(p);
        rawPoints.push({ x: p.x, y: p.y, z: p.z, matName: matOfVert[i] ?? "" });
      }
      return;
    }

    if (boneSet.has(obj)) {
      for (let i = 0; i < posAttr.count; i++) {
        p.fromBufferAttribute(posAttr, i).applyMatrix4(obj.matrixWorld);
        rigRoot.worldToLocal(p);
        rawPoints.push({ x: p.x, y: p.y, z: p.z, matName: matOfVert[i] ?? "" });
      }
    }
  });

  let points = rawPoints;
  if (opts?.yFraction && rawPoints.length > 0) {
    let minY = Infinity;
    let maxY = -Infinity;
    for (const pt of rawPoints) {
      if (pt.y < minY) minY = pt.y;
      if (pt.y > maxY) maxY = pt.y;
    }
    const span = maxY - minY;
    const lo = minY + span * opts.yFraction[0];
    const hi = minY + span * opts.yFraction[1];
    const filtered = rawPoints.filter((pt) => pt.y >= lo && pt.y <= hi);
    if (filtered.length > 0) points = filtered;
  }

  const allBox = new Box3();
  const skinBox = new Box3();
  const eyeBox = new Box3();
  for (const pt of points) {
    p.set(pt.x, pt.y, pt.z);
    allBox.expandByPoint(p);
    if (/^(skin|face|head)/i.test(pt.matName)) skinBox.expandByPoint(p);
    if (/^eyes?$/i.test(pt.matName)) eyeBox.expandByPoint(p);
  }
  return { points, allBox, skinBox, eyeBox };
}

function slicePointsBox(
  points: readonly MeasuredPoint[],
  yMin: number,
  yMax: number,
  zMax?: number,
): Box3 {
  const box = new Box3();
  const p = new Vector3();
  for (const pt of points) {
    if (pt.y < yMin || pt.y > yMax) continue;
    if (zMax !== undefined && pt.z > zMax) continue;
    box.expandByPoint(p.set(pt.x, pt.y, pt.z));
  }
  return box;
}

function toBoneLocalMatrix(
  targetBone: Object3D,
  rigRoot: Group,
  pos: Vector3,
  scaleX: number,
  scaleY = scaleX,
  scaleZ = scaleX,
): Matrix4 {
  const targetWorld = _m1.compose(pos, new Quaternion(), _s1.set(scaleX, scaleY, scaleZ));
  return new Matrix4()
    .copy(targetBone.matrixWorld)
    .invert()
    .multiply(rigRoot.matrixWorld)
    .multiply(targetWorld);
}

function assignHeadAlignments(
  rigRoot: Group,
  rawHead: Object3D,
  vrm?: VRM,
): void {
  rigRoot.updateMatrixWorld(true);
  rawHead.updateMatrixWorld(true);
  const headOrigin = rigRoot.worldToLocal(rawHead.getWorldPosition(_v1));
  const region = measureBoneRegion(rigRoot, rawHead);
  const { points, allBox, skinBox, eyeBox } = region;

  const isChibiMesh = Boolean(rigRoot.getObjectByName("head-mesh"));
  let headMinY = headOrigin.y - 0.02;
  let headMaxY = headOrigin.y + 0.24;
  let headHeight = 0.26;
  let headWidth = 0.22;
  let faceCenterX = headOrigin.x;
  let crownCenterX = headOrigin.x;
  let crownCenterZ = headOrigin.z;
  let crownWidth = 0.21;
  let crownDepth = 0.23;
  let faceWidth = 0.20;
  let templeWidth = 0.22;
  let eyeY = headOrigin.y + 0.12;
  let frontZ = headOrigin.z - 0.11;

  if (!allBox.isEmpty()) {
    headMinY = Math.max(allBox.min.y, headOrigin.y - 0.04);
    headMaxY = allBox.max.y;
    headHeight = Math.max(0.18, headMaxY - headMinY);
    headWidth = clamp(allBox.max.x - allBox.min.x, 0.16, 0.96);

    const isWideHead = isChibiMesh || headWidth > 0.38;

    // 1. Locate exact eye height & face front (-Z is front in rigRoot space).
    const leftEye = vrm?.humanoid.getRawBoneNode("leftEye");
    const rightEye = vrm?.humanoid.getRawBoneNode("rightEye");
    if (leftEye && rightEye) {
      const le = rigRoot.worldToLocal(leftEye.getWorldPosition(_v2));
      const re = rigRoot.worldToLocal(rightEye.getWorldPosition(_v3));
      eyeY = (le.y + re.y) * 0.5;
      frontZ = Math.min(le.z, re.z) - 0.022;
    } else if (!eyeBox.isEmpty()) {
      eyeY = (eyeBox.min.y + eyeBox.max.y) * 0.5;
      frontZ = eyeBox.min.z - 0.010;
    } else {
      // Kenney chibi faces sit ~39% up the painted capsule; Quaternius Robot visor sits ~55% up.
      eyeY = headMinY + headHeight * (isChibiMesh ? 0.39 : isWideHead ? 0.54 : 0.52);
      const eyeSlice = slicePointsBox(
        points,
        eyeY - headHeight * 0.14,
        eyeY + headHeight * 0.14,
      );
      frontZ = (eyeSlice.isEmpty() ? allBox.min.z : eyeSlice.min.z) - 0.010;
    }

    // 2. Measure face slice around eye height (prefer front half so ponytails/ears don't skew width).
    const faceZLimit = (skinBox.isEmpty() ? headOrigin.z : (skinBox.min.z + skinBox.max.z) * 0.5) + 0.04;
    const faceSlice = slicePointsBox(
      points,
      eyeY - Math.max(0.045, headHeight * 0.14),
      eyeY + Math.max(0.045, headHeight * 0.14),
      faceZLimit,
    );
    if (!faceSlice.isEmpty()) {
      faceWidth = clamp(faceSlice.max.x - faceSlice.min.x, 0.15, 0.94);
      faceCenterX = (faceSlice.min.x + faceSlice.max.x) * 0.5;
      frontZ = Math.min(frontZ, faceSlice.min.z - 0.006);
    }

    // 3. Measure upper-cranium slice (58%-86% avoids mid-head ears & top-tip buns).
    const crownSlice = slicePointsBox(
      points,
      headMinY + headHeight * 0.58,
      headMinY + headHeight * 0.86,
    );
    if (!crownSlice.isEmpty()) {
      crownWidth = clamp(crownSlice.max.x - crownSlice.min.x, 0.16, 0.92);
      crownCenterX = (crownSlice.min.x + crownSlice.max.x) * 0.5;
      // Clamp back-of-head Z using forehead + skull aspect so long ponytails never pull hats backwards.
      const backZ = Math.min(crownSlice.max.z, frontZ + crownWidth * 1.08);
      crownDepth = clamp(backZ - frontZ, 0.16, 0.90);
      crownCenterZ = (frontZ + backZ) * 0.5;
    }

    // 4. Measure temple width across eye/ear band for headphones & antenna.
    const midSlice = slicePointsBox(
      points,
      eyeY - Math.max(0.04, headHeight * 0.1),
      eyeY + Math.max(0.08, headHeight * 0.22),
      faceZLimit + 0.06,
    );
    templeWidth = midSlice.isEmpty()
      ? Math.max(faceWidth, crownWidth)
      : clamp(midSlice.max.x - midSlice.min.x, faceWidth * 0.95, 0.96);
  }

  const isWideHead = isChibiMesh || crownWidth > 0.36;

  // --- Hat alignment (canonical brim/band rests at y = 0.218, inner width 0.272) ---
  const hatScaleXZ = clamp(Math.max(crownWidth, crownDepth * 0.92) / 0.272, 0.72, 2.55);
  const hatScaleY = hatScaleXZ <= 1.12 ? hatScaleXZ : 1.12 + (hatScaleXZ - 1.12) * 0.42;
  const bandY = isWideHead
    ? headMaxY - Math.min(0.115, headHeight * 0.16)
    : Math.min(headMaxY - 0.052, eyeY + 0.062);
  rawHead.userData.hatAlign = toBoneLocalMatrix(
    rawHead,
    rigRoot,
    _v1.set(crownCenterX, bandY - 0.218 * hatScaleY, crownCenterZ),
    hatScaleXZ,
    hatScaleY,
    hatScaleXZ,
  );

  // --- Glasses alignment (canonical lenses at y = 0.148, z = -0.135, frame span 0.226) ---
  const glassesScaleX = clamp(
    (isChibiMesh ? faceWidth * 0.88 : faceWidth * 1.02) / 0.226,
    0.72,
    2.45,
  );
  const glassesScaleY =
    glassesScaleX <= 1.15 ? glassesScaleX : 1.15 + (glassesScaleX - 1.15) * 0.48;
  const glassesScaleZ = clamp(crownDepth / 0.225, 0.74, 2.25);
  rawHead.userData.glassesAlign = toBoneLocalMatrix(
    rawHead,
    rigRoot,
    _v1.set(
      faceCenterX,
      eyeY - 0.148 * glassesScaleY,
      frontZ + 0.135 * glassesScaleZ,
    ),
    glassesScaleX,
    glassesScaleY,
    glassesScaleZ,
  );

  // --- Headset alignment (canonical earcups at x = ±0.152, y = 0.145, headband top y = 0.312) ---
  const hsScaleXZ = clamp(templeWidth / 0.292, 0.74, 2.65);
  const earY = eyeY - 0.008;
  const hsScaleY = clamp(Math.max(0.11, headMaxY + 0.014 - earY) / 0.155, 0.74, 2.55);
  rawHead.userData.headsetAlign = toBoneLocalMatrix(
    rawHead,
    rigRoot,
    _v1.set(crownCenterX, earY - 0.155 * hsScaleY, crownCenterZ + 0.006 * hsScaleXZ),
    hsScaleXZ,
    hsScaleY,
    hsScaleXZ,
  );

  rawHead.userData.gearAlign = rawHead.userData.glassesAlign;
}

function buildRigHandAlign(
  rigRoot: Group,
  rawRightHand: Object3D,
  isChibi: boolean,
  fingerTip?: Object3D | null,
): Matrix4 {
  rigRoot.updateMatrixWorld(true);
  rawRightHand.updateMatrixWorld(true);
  const wrist = rigRoot.worldToLocal(rawRightHand.getWorldPosition(_v1));
  const yFraction: [number, number] | undefined = /arm-right/i.test(rawRightHand.name)
    ? [0, 0.30]
    : undefined;
  const region = measureBoneRegion(rigRoot, rawRightHand, { yFraction });

  let anchorX: number;
  let anchorY: number;
  let anchorZ: number;
  if (!region.allBox.isEmpty()) {
    const cx = (region.allBox.min.x + region.allBox.max.x) * 0.5;
    const outerSign = cx >= 0 ? 1 : -1;
    anchorX = outerSign >= 0 ? region.allBox.max.x + 0.012 : region.allBox.min.x - 0.012;
    anchorY = (region.allBox.min.y + region.allBox.max.y) * 0.5 - 0.008;
    anchorZ = region.allBox.min.z - 0.016;
  } else if (fingerTip) {
    const fp = rigRoot.worldToLocal(fingerTip.getWorldPosition(_v2));
    const palm = _v3.copy(wrist).lerp(fp, 0.55);
    const outerSign = palm.x >= 0 ? 1 : -1;
    anchorX = palm.x + outerSign * 0.022;
    anchorY = palm.y - 0.006;
    anchorZ = palm.z - 0.020;
  } else {
    const outerSign = wrist.x >= 0 ? 1 : -1;
    anchorX = wrist.x + outerSign * 0.022;
    anchorY = wrist.y - 0.045;
    anchorZ = wrist.z - 0.020;
  }

  const propScale = isChibi ? 1.05 : 0.92;
  return toBoneLocalMatrix(
    rawRightHand,
    rigRoot,
    _v1.set(anchorX, anchorY, anchorZ),
    propScale,
  );
}

function findBoneOrRigNode(root: Object3D, patterns: readonly RegExp[]): Object3D | undefined {
  for (const pat of patterns) {
    let hit: Object3D | undefined;
    root.traverse((obj) => {
      if (!hit && obj instanceof Bone && pat.test(obj.name)) hit = obj;
    });
    if (hit) return hit;
  }
  for (const pat of patterns) {
    let hit: Object3D | undefined;
    root.traverse((obj) => {
      if (!hit && !(obj instanceof Mesh) && pat.test(obj.name)) hit = obj;
    });
    if (hit) return hit;
  }
  return undefined;
}

function pickAnimClip(clips: readonly AnimationClip[], patterns: readonly RegExp[]): AnimationClip | undefined {
  for (const pat of patterns) {
    const found = clips.find((c) => pat.test(c.name));
    if (found) return found;
  }
  return undefined;
}

function disposeGlbScene(root: Object3D): void {
  root.traverse((obj) => {
    if (obj instanceof Mesh) {
      obj.geometry.dispose();
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const m of mats) {
        if (!m) continue;
        const std = m as MeshStandardMaterial;
        std.map?.dispose();
        std.normalMap?.dispose();
        std.roughnessMap?.dispose();
        (m as Material).dispose();
      }
    }
  });
}

/**
 * The rig's root in Figure's -Z forward, +Y up frame, with `scene` (facing +Z, as source GLBs and
 * VRMs after rotateVRM0 do) turned half round inside it.
 */
function wrapRig(scene: Object3D): Group {
  const rigRoot = new Group();
  rigRoot.name = "stylized-rig";
  const turnGroup = new Group();
  turnGroup.rotation.y = Math.PI;
  turnGroup.add(scene);
  rigRoot.add(turnGroup);
  return rigRoot;
}

/**
 * Scales `scene` so the rig stands `wantHeight(rawHeight)` tall, feet on y = 0; a rig shorter than
 * `minRawHeight` (or with no bounds) is left as it is.
 */
function fitRigHeight(rigRoot: Object3D, scene: Object3D, minRawHeight: number, wantHeight: (rawHeight: number) => number): void {
  const rawBounds = computeSkinnedBounds(rigRoot);
  if (rawBounds.isEmpty()) return;
  const rawHeight = rawBounds.max.y - rawBounds.min.y;
  if (!(rawHeight > minRawHeight)) return;
  scene.scale.multiplyScalar(wantHeight(rawHeight) / rawHeight);
  const scaledBounds = computeSkinnedBounds(rigRoot);
  if (!scaledBounds.isEmpty() && Number.isFinite(scaledBounds.min.y)) {
    scene.position.y -= scaledBounds.min.y;
  }
}

/** Shrinks the head to nothing, or brings it back to its rest scale. */
function headScaler(rawHead: Object3D, restHeadScale: Vector3): (visible: boolean) => void {
  return (visible) => {
    rawHead.scale.copy(restHeadScale).multiplyScalar(visible ? 1 : 1e-3);
  };
}

function buildAnimatedGlbRig(gltf: GLTF, look: Appearance): VrmRig {
  const sceneRoot = gltf.scene;
  const rigRoot = wrapRig(sceneRoot);

  sceneRoot.traverse((node) => {
    node.userData.noPick = true;
    node.userData.noAO = true;
    if (node instanceof Mesh) {
      node.frustumCulled = false;
      node.castShadow = true;
      node.receiveShadow = false;
      node.raycast = () => {};
      const mats = Array.isArray(node.material) ? node.material : [node.material];
      for (const m of mats) {
        if (m instanceof MeshStandardMaterial) {
          m.roughness = Math.max(m.roughness, 0.72);
          m.metalness = Math.min(m.metalness, 0.08);
        }
      }
    }
  });

  const clips = gltf.animations ?? [];
  const mixer = new AnimationMixer(sceneRoot);
  const idleClip =
    pickAnimClip(clips, [/^(.*\|)?(.*_)?idle(_neutral)?$/i, /standing/i, /static/i]) ?? clips[0];
  const walkClip =
    pickAnimClip(clips, [/^(.*\|)?(.*_)?walk(ing)?$/i]) ?? idleClip;
  const runClip =
    pickAnimClip(clips, [/^(.*\|)?(.*_)?(run|running|sprint)$/i]) ?? walkClip;

  const idleAction = idleClip ? mixer.clipAction(idleClip) : undefined;
  const walkAction = walkClip && walkClip !== idleClip ? mixer.clipAction(walkClip) : undefined;
  const runAction =
    runClip && runClip !== walkClip && runClip !== idleClip ? mixer.clipAction(runClip) : undefined;

  if (idleAction) {
    idleAction.setEffectiveWeight(1);
    idleAction.play();
  }
  if (walkAction) {
    walkAction.setEffectiveWeight(0);
    walkAction.play();
  }
  if (runAction) {
    runAction.setEffectiveWeight(0);
    runAction.play();
  }

  // Apply initial idle pose before measuring bounds so bind-pose crouch/T-pose normalizes cleanly.
  mixer.update(0);
  const isChibi =
    Boolean(sceneRoot.getObjectByName("head-mesh")) ||
    (!look.vrmUrl && /^vrm-[1-6]$/.test(look.vrmId ?? ""));
  const isRobot = !look.vrmUrl && look.vrmId === "vrm-7";
  fitRigHeight(rigRoot, sceneRoot, 0.15, () => (isChibi ? 1.36 : isRobot ? 1.56 : 1.68));

  const rawHips =
    findBoneOrRigNode(sceneRoot, [/^hips$/i, /^torso$/i, /^root$/i]) ?? sceneRoot;
  const rawHead = findBoneOrRigNode(sceneRoot, [/^head$/i]) ?? rawHips;
  const rawRightHand =
    findBoneOrRigNode(sceneRoot, [
      /^palmr$/i,
      /^palm[12]r$/i,
      /^palm\.r$/i,
      /^hand\.r$/i,
      /^righthand$/i,
      /^middlehandr$/i,
      /^arm-right$/i,
      /^lowerarm\.?r$/i,
    ]) ?? rawHips;
  const rawRightFinger = findBoneOrRigNode(sceneRoot, [
    /^fingersr$/i,
    /^middlehandr$/i,
    /^indexr$/i,
  ]);
  const restHeadScale = rawHead.scale.clone();

  let hipsMount = findBoneOrRigNode(rigRoot, [/^Hips$/]);
  if (!hipsMount) {
    hipsMount = new Object3D();
    hipsMount.name = "Hips";
    rawHips.add(hipsMount);
  }

  assignHeadAlignments(rigRoot, rawHead);
  rawRightHand.userData.gearAlign = buildRigHandAlign(rigRoot, rawRightHand, isChibi, rawRightFinger);

  let lastT: number | undefined;

  return {
    root: rigRoot,
    hips: hipsMount,
    head: rawHead,
    rightHand: rawRightHand,

    pose(moving: number, speed: number, t: number, onScooter: boolean): void {
      const dt = lastT === undefined ? 0 : clamp(t - lastT, 0, 1);
      lastT = t;
      rigRoot.position.y = onScooter ? DECK : 0;

      const m = onScooter ? 0 : clamp(moving, 0, 1);
      const runBlend = clamp((speed - RUN_FROM) / (RUN_AT - RUN_FROM), 0, 1);

      if (idleAction && walkAction && runAction) {
        idleAction.setEffectiveWeight(1 - m);
        walkAction.setEffectiveWeight(m * (1 - runBlend));
        runAction.setEffectiveWeight(m * runBlend);
      } else if (idleAction && walkAction) {
        idleAction.setEffectiveWeight(1 - m);
        walkAction.setEffectiveWeight(m);
      } else if (idleAction) {
        idleAction.setEffectiveWeight(1);
      }

      if (walkAction) {
        walkAction.timeScale = clamp(Math.max(0.8, speed) / 1.45, 0.65, 2.2);
      }
      if (runAction) {
        runAction.timeScale = clamp(Math.max(2.5, speed) / 3.8, 0.75, 2.2);
      }

      if (dt > 0) {
        mixer.update(dt);
      }
    },

    setHeadVisible: headScaler(rawHead, restHeadScale),

    dispose(): void {
      mixer.stopAllAction();
      rigRoot.removeFromParent();
      disposeGlbScene(sceneRoot);
    },
  };
}

/** Loads, normalizes, and returns an animated VRM or rigged CC0 GLB avatar compatible with `Figure`. */
export async function loadVrmRig(look: Appearance): Promise<VrmRig> {
  let { buffer, resourcePath } = await resolveVrmBuffer(look);
  const loader = createVrmLoader();

  let gltf;
  try {
    gltf = await loader.parseAsync(buffer.slice(0), resourcePath);
  } catch (err) {
    if (!look.vrmUrl) throw err;
    console.warn("Custom avatar parseAsync failed, falling back to built-in avatar:", err);
    buffer = await fetchRemoteVrm(builtinAvatarUrl(look));
    gltf = await loader.parseAsync(buffer.slice(0), builtinAvatarDir());
  }

  const vrm = gltf.userData.vrm as VRM | undefined;
  if (!vrm) {
    return buildAnimatedGlbRig(gltf, look);
  }

  try {
    VRMUtils.removeUnnecessaryVertices(gltf.scene);
    VRMUtils.combineSkeletons(gltf.scene);
  } catch {
    // Some community VRMs omit bind-pose skins on decorative meshes; continue safely.
  }
  VRMUtils.rotateVRM0(vrm);

  const rigRoot = wrapRig(vrm.scene);

  vrm.scene.traverse((node) => {
    node.userData.noPick = true;
    // Exclude VRM MToon meshes and inverted-hull outlines from street/effects.ts SSAO dark halos.
    node.userData.noAO = true;
    if (node instanceof Mesh) {
      node.frustumCulled = false;
      const mat = Array.isArray(node.material) ? node.material[0] : node.material;
      const isOutline = !!(mat as { isOutline?: boolean } | undefined)?.isOutline;
      node.castShadow = !isOutline;
      node.receiveShadow = false;
      node.raycast = () => {};
    }
  });

  const isVrm0 = vrm.meta?.metaVersion === "0";
  const norm = vrm.humanoid;
  const setNormEuler = (boneName: VRMHumanBoneName, rx: number, ry: number, rz: number): void => {
    const node = norm.getNormalizedBoneNode(boneName);
    if (!node) return;
    _q.setFromEuler(_e.set(rx, ry, rz, "XYZ"));
    if (isVrm0) {
      node.quaternion.set(-_q.x, _q.y, -_q.z, _q.w);
    } else {
      node.quaternion.copy(_q);
    }
  };

  const hipsNorm = norm.getNormalizedBoneNode("hips");
  const baseHipsPos = hipsNorm ? hipsNorm.position.clone() : new Vector3();
  const setHipsOffset = (dx: number, dy: number, dz: number): void => {
    if (!hipsNorm) return;
    hipsNorm.position.set(
      baseHipsPos.x + (isVrm0 ? -dx : dx),
      baseHipsPos.y + dy,
      baseHipsPos.z + (isVrm0 ? -dz : dz),
    );
  };

  // Apply relaxed A-pose before computing bounds so height & ground soles fit standing height cleanly.
  const applyRestPose = (): void => {
    setHipsOffset(0, 0, 0);
    setNormEuler("spine", 0, 0, 0);
    setNormEuler("chest", 0, 0, 0);
    setNormEuler("upperChest", 0, 0, 0);
    setNormEuler("neck", 0, 0, 0);
    setNormEuler("head", 0, 0, 0);
    setNormEuler("leftUpperArm", -0.05, 0, -1.16);
    setNormEuler("rightUpperArm", -0.05, 0, 1.16);
    setNormEuler("leftLowerArm", 0, -0.16, 0);
    setNormEuler("rightLowerArm", 0, 0.16, 0);
    setNormEuler("leftHand", 0, 0, -0.06);
    setNormEuler("rightHand", 0, 0, 0.06);
    setNormEuler("leftUpperLeg", 0, 0, 0.03);
    setNormEuler("rightUpperLeg", 0, 0, -0.03);
    setNormEuler("leftLowerLeg", 0.04, 0, 0);
    setNormEuler("rightLowerLeg", 0.04, 0, 0);
    setNormEuler("leftFoot", -0.04, 0, 0);
    setNormEuler("rightFoot", -0.04, 0, 0);
    for (const [fingerName, side] of FINGER_BONES) {
      setNormEuler(fingerName, 0, 0, side * 0.22);
    }
    norm.update();
    vrm.nodeConstraintManager?.update();
  };

  applyRestPose();
  fitRigHeight(rigRoot, vrm.scene, 0.2, (rawHeight) =>
    rawHeight < 0.8 || rawHeight > 2.15 ? 1.68 : clamp(rawHeight, 1.44, 1.76),
  );

  const rawHips = norm.getRawBoneNode("hips") ?? vrm.scene;
  const rawHead = norm.getRawBoneNode("head") ?? rawHips;
  const rawRightHand = norm.getRawBoneNode("rightHand") ?? rawHips;
  const restHeadScale = rawHead.scale.clone();

  // Guarantee unique per-instance Hips lookup for findBodyRoot in figureGear.ts.
  let hipsMount = rigRoot.getObjectByName("Hips");
  if (!hipsMount) {
    hipsMount = new Object3D();
    hipsMount.name = "Hips";
    rawHips.add(hipsMount);
  }

  const vrmFinger =
    norm.getRawBoneNode("rightMiddleProximal") ?? norm.getRawBoneNode("rightIndexProximal");
  assignHeadAlignments(rigRoot, rawHead, vrm);
  rawRightHand.userData.gearAlign = buildRigHandAlign(rigRoot, rawRightHand, false, vrmFinger);

  let lastT: number | undefined;
  let lastOnScooter = false;
  let walkPhase = 0;

  return {
    root: rigRoot,
    hips: hipsMount,
    head: rawHead,
    rightHand: rawRightHand,

    pose(moving: number, speed: number, t: number, onScooter: boolean): void {
      const dt = lastT === undefined ? 0 : clamp(t - lastT, 0, 1);
      const resetPhysics = lastT === undefined || t - lastT > 0.4 || onScooter !== lastOnScooter;
      lastT = t;
      lastOnScooter = onScooter;

      if (onScooter) {
        rigRoot.position.y = DECK;
        setHipsOffset(0, -0.02, 0.02);
        setNormEuler("spine", -0.06, 0, 0);
        setNormEuler("chest", -0.04, 0, 0);
        setNormEuler("upperChest", 0, 0, 0);
        setNormEuler("neck", 0.05, 0, 0);
        setNormEuler("head", 0.04, 0, 0);
        setNormEuler("leftUpperArm", -0.82, 0, -0.95);
        setNormEuler("rightUpperArm", -0.82, 0, 0.95);
        setNormEuler("leftLowerArm", 0, -0.36, 0);
        setNormEuler("rightLowerArm", 0, 0.36, 0);
        setNormEuler("leftHand", 0, 0, -0.1);
        setNormEuler("rightHand", 0, 0, 0.1);
        setNormEuler("leftUpperLeg", -0.18, 0.08, 0.04);
        setNormEuler("leftLowerLeg", 0.24, 0, 0);
        setNormEuler("leftFoot", -0.06, 0, 0);
        setNormEuler("rightUpperLeg", 0.18, -0.06, -0.04);
        setNormEuler("rightLowerLeg", 0.18, 0, 0);
        setNormEuler("rightFoot", -0.12, 0, 0);
      } else {
        rigRoot.position.y = 0;
        const m = clamp(moving, 0, 1);
        const runBlend = clamp((speed - RUN_FROM) / (RUN_AT - RUN_FROM), 0, 1);
        const stride = WALK_CYCLE + (RUN_CYCLE - WALK_CYCLE) * runBlend;
        if (m > 0.02 && dt > 0) {
          walkPhase += (dt * clamp(speed, 0.4, 7.5)) / stride;
        }
        const a = walkPhase * Math.PI * 2;
        const sL = Math.sin(a);
        const sR = Math.sin(a + Math.PI);
        const cL = Math.cos(a);
        const cR = Math.cos(a + Math.PI);

        const legAmp = (0.46 + 0.24 * runBlend) * m;
        const armAmp = (0.36 + 0.26 * runBlend) * m;
        const breath = Math.sin(t * 2.1) * 0.016 * (1 - m * 0.5);
        const hipsBob = (Math.abs(Math.sin(a)) * 0.032 - 0.012) * m;
        const pelvicYaw = Math.cos(a) * 0.07 * m;
        const forwardPitch = (0.04 + 0.10 * runBlend) * m;

        setHipsOffset(0, hipsBob, 0);
        setNormEuler("hips", 0, pelvicYaw, Math.sin(a) * 0.025 * m);
        setNormEuler("spine", -forwardPitch * 0.55 - breath, -pelvicYaw * 0.55, 0);
        setNormEuler("chest", -forwardPitch * 0.45 + breath, -pelvicYaw * 0.45, 0);
        setNormEuler("upperChest", 0, 0, 0);
        setNormEuler("neck", forwardPitch * 0.45, pelvicYaw * 0.25, 0);
        setNormEuler("head", forwardPitch * 0.35 + breath * 0.5, 0, 0);

        // VRM 1.0: negative rx swings arm/thigh forward toward +Z; positive rx bends knee backward.
        setNormEuler("leftUpperArm", -0.05 + armAmp * sL, 0, -1.16);
        setNormEuler("rightUpperArm", -0.05 + armAmp * sR, 0, 1.16);
        const elbowBase = 0.16 + 0.32 * runBlend * m;
        setNormEuler("leftLowerArm", 0, -(elbowBase + Math.max(0, -sL) * 0.34 * m), 0);
        setNormEuler("rightLowerArm", 0, elbowBase + Math.max(0, -sR) * 0.34 * m, 0);
        setNormEuler("leftHand", 0, 0, -0.06);
        setNormEuler("rightHand", 0, 0, 0.06);

        const swingL = legAmp * sL;
        const swingR = legAmp * sR;
        const kneeL = 0.04 + (0.28 + 0.36 * runBlend) * m * Math.max(0, cL + 0.25);
        const kneeR = 0.04 + (0.28 + 0.36 * runBlend) * m * Math.max(0, cR + 0.25);
        setNormEuler("leftUpperLeg", -swingL, 0, 0.03);
        setNormEuler("rightUpperLeg", -swingR, 0, -0.03);
        setNormEuler("leftLowerLeg", kneeL, 0, 0);
        setNormEuler("rightLowerLeg", kneeR, 0, 0);
        setNormEuler("leftFoot", clamp(swingL * 0.45 - kneeL * 0.45, -0.42, 0.35), 0, 0);
        setNormEuler("rightFoot", clamp(swingR * 0.45 - kneeR * 0.45, -0.42, 0.35), 0, 0);
      }

      for (const [fingerName, side] of FINGER_BONES) {
        setNormEuler(fingerName, 0, 0, side * 0.22);
      }

      // Natural periodic blink without touching Figure.changed (preserves still-frame rendering).
      if (vrm.expressionManager) {
        const blinkCycle = t % 4.2;
        const blinkWeight =
          blinkCycle < 0.16 ? Math.sin((blinkCycle / 0.16) * Math.PI) : 0;
        vrm.expressionManager.setValue("blink", blinkWeight);
        vrm.expressionManager.update();
      }

      norm.update();
      vrm.nodeConstraintManager?.update();
      if (dt > 1e-4) {
        if (resetPhysics) vrm.springBoneManager?.reset();
        vrm.springBoneManager?.update(Math.min(dt, 0.05));
      }
    },

    setHeadVisible: headScaler(rawHead, restHeadScale),

    dispose(): void {
      rigRoot.removeFromParent();
      VRMUtils.deepDispose(vrm.scene);
    },
  };
}
