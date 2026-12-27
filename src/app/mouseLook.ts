// Mouse-look in Street Walk, as in an action game: the pointer is locked at the middle of the screen,
// the mouse turns the view with no button held, and the walker goes where the view looks (the keys in
// walker.ts, the camera in CampusScene.ts). Alt frees the cursor for the panels and takes it back.
// The browser gives the lock only on a click or a key, and takes it away on Esc.
import { computed, effect } from "@preact/signals";
import type { CampusScene } from "../scene/CampusScene.ts";
import { gameOn } from "./gameState.ts";
import { lookFree, lookLocked, walkLoading, walkMenu, walkerOn, walkerView } from "./walker.ts";

/** A mouse or a trackpad is the main pointer: a touch screen keeps its thumb controls. */
const hasMouse = typeof window !== "undefined" && !!window.matchMedia?.("(pointer: fine)").matches;

/** Whether mouse-look can be on now: a walk on the screen, with a mouse, and nothing over it. */
export const lookAvailable = computed(() => hasMouse && walkerOn.value && walkerView.value !== "map" && !walkMenu.value && !walkLoading.value && !gameOn.value);

let scene: CampusScene | undefined;

/** Locks the pointer. Refused (no click or key behind it, or just after Esc), the hint stays up. */
export function requestLook(): void {
  if (!scene || !lookAvailable.peek()) return;
  try {
    // Older browsers answer with nothing, newer ones with a promise that may be refused.
    void Promise.resolve(scene.lookElement.requestPointerLock()).catch(() => {});
  } catch {
    // As above.
  }
}

function releaseLook(): void {
  if (scene && document.pointerLockElement === scene.lookElement) document.exitPointerLock();
}

/** Connects mouse-look to the scene. */
export function bindLookScene(s: CampusScene | undefined): void {
  releaseLook();
  if (scene) scene.onLookClick = undefined;
  scene = s;
  if (!s) return;
  s.onLookClick = () => {
    // With the cursor freed on purpose, a click on the view still sends the walker there.
    if (!lookAvailable.peek() || lookFree.peek()) return false;
    requestLook();
    return true;
  };
}

/** Listens for the lock, the mouse and Alt; returns how to stop. */
export function startMouseLook(): () => void {
  // What the browser holds now. Its event can come after a key or a move on a slow computer, so
  // those ask first and do not go by what the page last heard.
  const sync = () => {
    const locked = !!scene && document.pointerLockElement === scene.lookElement;
    // Granted after the visitor went to another window: the mouse is that window's.
    if (locked && !document.hasFocus()) return releaseLook();
    if (locked === lookLocked.peek()) return;
    scene?.setMouseLook(locked);
    if (locked) lookFree.value = false;
    lookLocked.value = locked;
  };
  const move = (e: MouseEvent) => {
    sync();
    if (lookLocked.peek()) scene?.turnMouseLook(e.movementX, e.movementY);
  };
  // Alt tapped by itself: with another key it is the browser's (Alt+Left), and it is left alone.
  let altAlone = false;
  const down = (e: KeyboardEvent) => {
    altAlone = e.key === "Alt" && !e.ctrlKey && !e.metaKey && lookAvailable.peek();
    // Stops Windows from moving the focus to the browser's menu.
    if (altAlone) e.preventDefault();
  };
  const up = (e: KeyboardEvent) => {
    if (e.key !== "Alt" || !lookAvailable.peek()) return;
    e.preventDefault();
    if (!altAlone) return;
    altAlone = false;
    sync();
    if (lookLocked.peek()) {
      lookFree.value = true;
      releaseLook();
    } else requestLook();
  };
  // The browser should let go of the pointer with the focus; some do not, and the mouse stays
  // held to this page while the visitor is in another window.
  const blur = () => {
    altAlone = false;
    releaseLook();
  };
  const hidden = () => document.hidden && releaseLook();
  document.addEventListener("pointerlockchange", sync);
  document.addEventListener("mousemove", move);
  window.addEventListener("keydown", down);
  window.addEventListener("keyup", up);
  window.addEventListener("blur", blur);
  document.addEventListener("visibilitychange", hidden);
  const stop = effect(() => {
    if (!lookAvailable.value) releaseLook();
    if (!walkerOn.value) lookFree.value = false;
  });
  return () => {
    stop();
    releaseLook();
    document.removeEventListener("pointerlockchange", sync);
    document.removeEventListener("mousemove", move);
    window.removeEventListener("keydown", down);
    window.removeEventListener("keyup", up);
    window.removeEventListener("blur", blur);
    document.removeEventListener("visibilitychange", hidden);
  };
}
