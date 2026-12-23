// Compact studio 3D turntable preview for avatars, accessories, and stationary booths.
import {
  Box3,
  CircleGeometry,
  Color,
  DirectionalLight,
  Group,
  HemisphereLight,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  RingGeometry,
  Scene,
  SkinnedMesh,
  SRGBColorSpace,
  WebGLRenderer,
} from "three";
import { parseAppearance, type Appearance } from "../shared/appearance.ts";
import { buildBoothMesh, CLERK_SPOT, disposeBoothGroup } from "./boothBuild.ts";
import { Figure } from "./figure.ts";

export interface AvatarPreviewController {
  setAppearance(next: Appearance): void;
  resetView(): void;
  dispose(): void;
}

const STUDIO_BACKDROP = 0x172431;
const FLOOR_COLOUR = 0x223344;
const PERSON_RING = 0x6ed3c8;

/**
 * Mounts an interactive drag-to-orbit studio WebGL preview onto `canvas`, rendering either a
 * modular person/agent `Figure` or a stationary organization booth with optional clerk.
 */
export function mountAvatarPreview(
  canvas: HTMLCanvasElement,
  initial: Appearance,
): AvatarPreviewController {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({
      canvas,
      antialias: true,
      stencil: true,
      powerPreference: "low-power",
    });
  } catch {
    return {
      setAppearance() {},
      resetView() {},
      dispose() {},
    };
  }

  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearColor(new Color(STUDIO_BACKDROP), 1);

  const scene = new Scene();
  scene.background = new Color(STUDIO_BACKDROP);

  const initWidth = Math.max(120, canvas.clientWidth || canvas.width || 280);
  const initHeight = Math.max(120, canvas.clientHeight || canvas.height || 380);
  renderer.setSize(initWidth, initHeight, false);

  const camera = new PerspectiveCamera(34, initWidth / initHeight, 0.1, 40);

  const hemi = new HemisphereLight(0xfff9f0, 0xbab3a6, 1.4);
  const keyLight = new DirectionalLight(0xfff6e8, 1.75);
  keyLight.position.set(2.8, 5.2, -3.6);
  const rimLight = new DirectionalLight(0xdce8f5, 0.7);
  rimLight.position.set(-3.2, 2.8, 3.0);
  scene.add(hemi, keyLight, rimLight);

  const floorGeo = new CircleGeometry(1.75, 40);
  floorGeo.rotateX(-Math.PI / 2);
  const floorMat = new MeshLambertMaterial({ color: FLOOR_COLOUR });
  const floor = new Mesh(floorGeo, floorMat);
  floor.position.y = -0.002;
  scene.add(floor);

  const stage = new Group();
  scene.add(stage);

  let personFigure: Figure | undefined;
  let boothRoot: Group | undefined;
  let boothGroup: Group | undefined;
  let clerkFigure: Figure | undefined;

  let targetDist = 3.25;
  let targetY = 0.9;
  let targetElev = 0.13;
  let curDist = 3.25;
  let curY = 0.9;
  let curElev = 0.13;

  let azimuth = 0.34;
  let userElevOffset = 0;
  let zoom = 1;
  let dragging = false;
  let lastX = 0;
  let lastY = 0;
  let disposed = false;
  let rafId = 0;
  let lastNow = performance.now();
  let framesRendered = 0;

  const measureBox = new Box3();
  const childBox = new Box3();

  // A booth fills its own width (2.2 m) and, with a clerk beside it, reaches out to CLERK_SPOT: fit both across the canvas.
  const frameBoothStage = (): void => {
    const halfV = (camera.fov * Math.PI) / 360;
    const halfW = clerkFigure ? Math.abs(CLERK_SPOT[0]) + 0.6 : 1.3;
    targetDist = Math.max(4.6, (halfW / (Math.tan(halfV) * camera.aspect)) * 1.15);
  };

  const framePersonStage = (snap: boolean): void => {
    if (!personFigure || disposed) return;
    personFigure.pose(0, 0, lastNow / 1000);
    stage.updateMatrixWorld(true);
    measureBox.makeEmpty();
    personFigure.root.traverse((obj) => {
      if (!obj.visible || !(obj instanceof Mesh)) return;
      if (obj.geometry instanceof RingGeometry || obj.renderOrder === 3) return;
      if (obj instanceof SkinnedMesh) obj.computeBoundingBox();
      childBox.setFromObject(obj);
      if (!childBox.isEmpty()) measureBox.union(childBox);
    });
    const minY = measureBox.isEmpty() ? 0 : Math.max(-0.08, Math.min(0, measureBox.min.y));
    const maxY = measureBox.isEmpty() ? 1.76 : Math.max(1.35, Math.min(2.6, measureBox.max.y));
    const spanY = Math.max(1.35, maxY - minY);
    const spanXZ = measureBox.isEmpty()
      ? 0.72
      : Math.max(0.65, Math.min(1.6, measureBox.max.x - measureBox.min.x, measureBox.max.z - measureBox.min.z));
    const halfV = (camera.fov * Math.PI) / 360;
    const distV = ((spanY * 0.5) / Math.tan(halfV)) * 1.24;
    const distH = ((spanXZ * 0.5) / (Math.tan(halfV) * Math.max(0.55, camera.aspect))) * 1.32;
    targetY = minY + spanY * 0.51;
    targetDist = Math.max(2.7, distV, distH);
    targetElev = 0.13;
    if (snap) {
      curDist = targetDist;
      curY = targetY;
      curElev = targetElev;
    }
  };

  const applyLook = (raw: Appearance, snapCamera = false): void => {
    if (disposed) return;
    const look = parseAppearance(raw);
    const isOrg = look.entityKind === "org";

    if (isOrg) {
      if (personFigure) {
        stage.remove(personFigure.root);
        personFigure.dispose();
        personFigure = undefined;
      }

      if (!boothRoot) {
        boothRoot = new Group();
        stage.add(boothRoot);
      }

      if (boothGroup) {
        boothRoot.remove(boothGroup);
        disposeBoothGroup(boothGroup);
      }
      boothGroup = buildBoothMesh(look);
      boothRoot.add(boothGroup);

      const wantClerk = look.booth?.hasClerk !== false;
      if (wantClerk) {
        const clerkLook: Appearance = { ...look, entityKind: "person" };
        if (clerkFigure) {
          clerkFigure.setAppearance(clerkLook);
        } else {
          clerkFigure = new Figure(PERSON_RING, clerkLook);
          clerkFigure.setRingVisible(false);
          clerkFigure.root.position.set(...CLERK_SPOT);
          boothRoot.add(clerkFigure.root);
        }
      } else if (clerkFigure) {
        boothRoot.remove(clerkFigure.root);
        clerkFigure.dispose();
        clerkFigure = undefined;
      }

      frameBoothStage();
      targetY = 1.35;
      targetElev = 0.26;
      floor.scale.setScalar(1.35);
    } else {
      if (boothRoot) {
        stage.remove(boothRoot);
        if (boothGroup) disposeBoothGroup(boothGroup);
        clerkFigure?.dispose();
        boothRoot = undefined;
        boothGroup = undefined;
        clerkFigure = undefined;
      }

      if (personFigure) {
        personFigure.setAppearance(look);
      } else {
        personFigure = new Figure(PERSON_RING, look);
        personFigure.setRingVisible(false);
        stage.add(personFigure.root);
      }
      floor.scale.setScalar(1);
      framePersonStage(snapCamera);
    }

    if (snapCamera) {
      curDist = targetDist;
      curY = targetY;
      curElev = targetElev;
    }
  };

  const resize = (): void => {
    if (disposed) return;
    const w = Math.max(120, canvas.clientWidth || canvas.width || 280);
    const h = Math.max(120, canvas.clientHeight || canvas.height || 380);
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (personFigure) framePersonStage(false);
    else if (boothRoot) frameBoothStage();
  };

  const ro = typeof ResizeObserver !== "undefined" ? new ResizeObserver(() => resize()) : undefined;
  ro?.observe(canvas);

  const onPointerDown = (e: PointerEvent): void => {
    dragging = true;
    lastX = e.clientX;
    lastY = e.clientY;
    canvas.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e: PointerEvent): void => {
    if (!dragging) return;
    const dx = e.clientX - lastX;
    const dy = e.clientY - lastY;
    lastX = e.clientX;
    lastY = e.clientY;
    azimuth -= dx * 0.011;
    userElevOffset = Math.max(-0.14, Math.min(0.75, userElevOffset + dy * 0.008));
  };

  const onPointerUp = (e: PointerEvent): void => {
    if (!dragging) return;
    dragging = false;
    canvas.releasePointerCapture?.(e.pointerId);
  };

  const onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    zoom = Math.max(0.7, Math.min(1.55, zoom + e.deltaY * 0.001));
  };

  canvas.addEventListener("pointerdown", onPointerDown);
  canvas.addEventListener("pointermove", onPointerMove);
  canvas.addEventListener("pointerup", onPointerUp);
  canvas.addEventListener("pointercancel", onPointerUp);
  canvas.addEventListener("wheel", onWheel, { passive: false });

  applyLook(initial, true);

  const tick = (now: number): void => {
    if (disposed) return;
    const dt = Math.max(0, Math.min(0.1, (now - lastNow) / 1000));
    lastNow = now;
    const alpha = 1 - Math.exp(-dt * 8);
    curDist += (targetDist - curDist) * alpha;
    curY += (targetY - curY) * alpha;
    curElev += (targetElev - curElev) * alpha;

    personFigure?.pose(0, 0, now / 1000);
    if (personFigure?.takeChanged()) framePersonStage(framesRendered < 5);
    clerkFigure?.pose(0, 0, now / 1000);

    const dist = curDist * zoom;
    const elev = Math.max(0.05, Math.min(1.15, curElev + userElevOffset));
    const horiz = Math.cos(elev) * dist;
    camera.position.set(
      Math.sin(azimuth) * horiz,
      curY + Math.sin(elev) * dist,
      -Math.cos(azimuth) * horiz,
    );
    camera.lookAt(0, curY, 0);
    renderer.render(scene, camera);
    framesRendered++;
    rafId = requestAnimationFrame(tick);
  };

  rafId = requestAnimationFrame(tick);

  return {
    setAppearance(next: Appearance): void {
      applyLook(next, false);
    },
    resetView(): void {
      azimuth = 0.34;
      userElevOffset = 0;
      zoom = 1;
      if (personFigure) framePersonStage(false);
    },
    dispose(): void {
      if (disposed) return;
      disposed = true;
      cancelAnimationFrame(rafId);
      ro?.disconnect();
      canvas.removeEventListener("pointerdown", onPointerDown);
      canvas.removeEventListener("pointermove", onPointerMove);
      canvas.removeEventListener("pointerup", onPointerUp);
      canvas.removeEventListener("pointercancel", onPointerUp);
      canvas.removeEventListener("wheel", onWheel);
      personFigure?.dispose();
      clerkFigure?.dispose();
      if (boothGroup) disposeBoothGroup(boothGroup);
      floorGeo.dispose();
      floorMat.dispose();
      renderer.dispose();
    },
  };
}
