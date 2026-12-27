import { type BrowserContext, expect, type Page, type WebSocket } from "@playwright/test";
import fs from "node:fs";
import path from "node:path";
import { ROOM_NOTICE_MS } from "../src/shared/social.ts";
import type { Meta } from "../src/shared/types.ts";
import type { Words } from "../src/shared/school.ts";
import { loadSchoolAbout } from "../scripts/lib/about.ts";
import { pickerPages, schoolWords } from "../scripts/lib/picker.ts";
import { parseSchoolList } from "../scripts/lib/school-list.ts";

export const SHOTS = path.join("e2e", "screenshots");

interface SceneHandle {
  frames: number;
  animating: boolean;
  loading: number;
  /** Landmark forms whose shaders are still being made, with the page's timers. */
  preparing: number;
  planShapes: number;
  planPoint(): { x: number; y: number } | undefined;
  spaceAt(x: number, y: number): { text: string; kind: string } | undefined;
  spaceFloors(): { kind: string; colour: number }[];
  groundState(x: number, y: number, building?: string): { terrain: boolean; ground: number; base?: number; low?: number; meshY?: number };
  /** The highest roof over a point, metres above sea level, as a drone keeps over it. */
  roofAt(east: number, north: number): number | undefined;
  /** Whether every landmark made so far has brought its roofs as drawn (they come one at a time). */
  roofsReady(): boolean;
  buildingsAcross(ax: number, ay: number, bx: number, by: number, height: number): string[];
  openFloorAcross(ax: number, ay: number, bx: number, by: number, above: number): string[];
  showCampus(center: [number, number], span: number, animate?: boolean): void;
  pinOutline(): { text: string; kind: string; icon?: string } | undefined;
  lightState(): {
    azimuth: number;
    elevation: number;
    weather?: { cloud: number; wet: number; fog: number };
    fog: boolean;
    deciduous: number;
    deciduousTrees: number;
  };
  streetState(): {
    active: boolean;
    tier: "full" | "basic" | "off";
    passes: string[];
    sky: boolean;
    exposure: number;
    /** How many buildings wear the walker views' facades: University buildings, and the surrounding city's one mesh. */
    facades: { university: number; city: number };
    /** How many of the ground's meshes and layers of paint wear the walker views' surfaces, and whether one is water. */
    ground: { surfaces: number; water: boolean };
    /** How many of the map's trees the walker views draw again, and how many cards of leaves are drawn round the camera. */
    trees: { street: number; cards: number };
  };
  /**
   * Each landmark (landmarks/): the buildings it draws in place of their blocks, the form drawn now
   * ("none" while the blocks are drawn), the forms made so far, and each building's wall colour in the light form.
   */
  landmarkState(): { name: string; buildings: string[]; form: "light" | "full" | "none"; made: ("light" | "full")[]; walls: Record<string, number> }[];
  floorWalls(): { planWallFaces: number; rooms: number; walledRooms: number; outerWalls: boolean; windowsBelow: boolean };
  openFloorBox(): { left: number; top: number; right: number; bottom: number } | undefined;
  probe(): { width: number; height: number; distinctColours: number; samples: number };
  cameraState(): { azimuth: number; polar: number; zoom: number; target: [number, number, number] };
  walkerLook(): { yaw: number; pitch: number };
  screenPoint(kind: "building" | "room", id: string): { x: number; y: number } | undefined;
  /** Looks round in the walker view, degrees from straight ahead. */
  setWalkerLook(yaw: number, pitch?: number): void;
}

declare global {
  interface Window {
    __scene?: SceneHandle;
  }
}

/**
 * Opens a path relative to the site root and waits until the 3D scene has drawn and settled. `firstFrames` is how long
 * the first frames may take; see settle.
 */
export async function open(page: Page, query = "", firstFrames = 30_000): Promise<void> {
  await awayFromVisitors(page);
  await page.goto(`./${query}`);
  await settle(page, firstFrames);
}

/**
 * How many times the page has asked for the walkers' rigged body, models/student.glb (2 MB), from this
 * call on. A figure drawn from code, as a visitor's own is, does without it.
 */
export function bodyRequests(page: Page): () => number {
  let asked = 0;
  page.on("request", (r) => {
    if (new URL(r.url()).pathname.endsWith("/models/student.glb")) asked++;
  });
  return () => asked;
}

/**
 * Pointer lock kept inside the page. Headless Chromium on Windows confines the real mouse of whoever
 * runs the tests to a corner of their screen, and can leave it there after the browser has gone.
 */
async function fakePointerLock(page: Page): Promise<void> {
  await page.addInitScript(() => {
    let held: Element | null = null;
    const change = (to: Element | null) => {
      if (held === to) return;
      held = to;
      setTimeout(() => document.dispatchEvent(new Event("pointerlockchange")));
    };
    Object.defineProperty(Document.prototype, "pointerLockElement", { configurable: true, get: () => held });
    Element.prototype.requestPointerLock = function (this: Element) {
      change(this);
      return Promise.resolve();
    };
    Document.prototype.exitPointerLock = () => change(null);
  });
}

/**
 * A walk joins the campus's live room. A page that names no server of its own gets one that cannot exist, so that a
 * run against the deployed site never stands among its visitors. For a test that starts a walk without open().
 */
export async function awayFromVisitors(page: Page): Promise<void> {
  // Every test that walks comes through here, and a click on a walk locks the pointer.
  await fakePointerLock(page);
  await page.addInitScript(() => {
    if (location.origin.startsWith("http") && !localStorage.getItem("campus-venue:url")) localStorage.setItem("campus-venue:url", "https://venue.invalid");
  });
}

/**
 * Keeps the live room's notice on the screen until OK is pressed or the page leaves the room. By itself it goes after
 * 16 s, and software WebGL on CI's two cores can take longer than that to draw the first frames after it: the test
 * then looked for a notice that had come and gone.
 */
export async function holdRoomNotice(target: Page | BrowserContext): Promise<void> {
  await target.addInitScript((stay) => {
    const real = window.setTimeout;
    window.setTimeout = ((run: TimerHandler, ms?: number, ...args: unknown[]) => (ms === stay ? 0 : real(run, ms, ...args))) as typeof window.setTimeout;
  }, ROOM_NOTICE_MS);
}

/** The live room's sockets the page has opened from this call on, and how many of them are open now. */
export function roomSockets(page: Page): () => { opened: number; open: number } {
  const all: WebSocket[] = [];
  page.on("websocket", (ws) => {
    if (new URL(ws.url()).pathname.endsWith("/ws")) all.push(ws);
  });
  return () => ({ opened: all.length, open: all.filter((ws) => !ws.isClosed()).length });
}

/**
 * Waits for data, the first frames, and any camera animation to finish. The first frames get `firstFrames` (30 s):
 * longer where they compile every shader again, as fog does, which software WebGL on CI's two cores can take
 * well over that for (the page paints nothing meanwhile).
 */
export async function settle(page: Page, firstFrames = 30_000): Promise<void> {
  await page.waitForFunction(() => !!window.__scene && window.__scene.frames > 2, undefined, { timeout: firstFrames });
  await expect(page.locator(".splash")).toHaveCount(0);
  await page.waitForFunction(() => !window.__scene!.animating && !window.__scene!.loading && !window.__scene!.preparing);
  // Let label layout and the last frame land.
  await page.waitForTimeout(250);
}

/**
 * Fails unless the canvas holds a real picture. Headless WebGL can "work" and still draw nothing,
 * so the scene is re-rendered and sampled on a grid.
 */
export async function expectRealRender(page: Page, minColours = 12): Promise<void> {
  const probe = await page.evaluate(() => window.__scene!.probe());
  expect(probe.width).toBeGreaterThan(100);
  expect(probe.distinctColours, `distinct colours in ${probe.samples} samples`).toBeGreaterThan(minColours);
}

/** Opens the campus panel, which starts shut as a button with the campus's name. */
export async function openStrip(page: Page): Promise<void> {
  const strip = page.locator("#status-strip");
  if (await strip.isVisible()) return;
  await page.locator("#status-toggle").click();
  await expect(strip).toBeVisible();
}

export async function shot(page: Page, name: string): Promise<void> {
  fs.mkdirSync(SHOTS, { recursive: true });
  await page.screenshot({ path: path.join(SHOTS, `${name}.png`) });
}

export function params(page: Page): URLSearchParams {
  return new URL(page.url()).searchParams;
}

/**
 * A timetable that is obviously not real, used to exercise the timetable features end to end.
 * It is served only inside the test browser; the published site never contains it.
 */
export function fixtureSchedule() {
  const session = (course: number, day: number, start: number, end: number, room: string, floor: number, component = "LEC") => ({
    course,
    term: "1265",
    component,
    section: "T01",
    day,
    start,
    end,
    startDate: "2026-07-20",
    endDate: "2026-10-23",
    sourceText: room,
    room,
    building: room.split("-")[0],
    floor,
    campus: "city",
    precision: "room",
  });
  return {
    version: 1,
    generatedAt: "2026-10-13T00:00:00.000Z",
    available: true,
    snapshotDate: "2026-10-13",
    terms: ["1265"],
    courses: [
      { code: "TESTFIX 101", subject: "TESTFIX", catalogNbr: "101", title: { en: "Fixture Course One (not a real course)" } },
      { code: "TESTFIX 202", subject: "TESTFIX", catalogNbr: "202", title: { en: "Fixture Course Two (not a real course)" } },
    ],
    sessions: [
      session(0, 2, 600, 660, "303-G23", 0),
      session(0, 4, 600, 660, "303-G23", 0),
      session(1, 2, 630, 720, "303-G20", 0),
      session(1, 2, 840, 900, "303-G23", 0, "TUT"),
    ],
    exclusions: [],
  };
}

export async function withFixtureSchedule(page: Page): Promise<void> {
  await withFixtureCalendar(page);
  await page.route("**/data/schedule.json", (route) => route.fulfill({ json: fixtureSchedule() }));
}

/**
 * The University of Auckland's 2026 dates as a test fixture, served only inside the test browser: the
 * site shows no school's dates (AGENTS.md, Real or absent), and these keep the teaching weeks, breaks
 * and Preview's teaching day under test.
 */
export async function withFixtureCalendar(page: Page): Promise<void> {
  const calendar = JSON.parse(fs.readFileSync("tests/fixtures/uoa-calendar-2026.json", "utf8")) as unknown;
  await page.route("**/data/calendar.json", (route) => route.fulfill({ json: calendar }));
  // With dates of its own the school no longer says it shows none: its meta loses those verdicts.
  await page.route("**/data/meta.json", async (route) => {
    const meta = (await (await route.fetch()).json()) as Meta;
    const layers = { ...meta.layers };
    delete layers.calendar;
    delete layers.subjects;
    await route.fulfill({ json: { ...meta, layers } });
  });
}

/**
 * About, at the site's /about/ since 2026-12-16 (at its root from 2026-11-10). On the Cloudflare site, the one it
 * serves. Anywhere else (a local build, the GitHub Pages copy) the server serves one school's site
 * only, so the page is built as scripts/build-root.ts builds it, from every school's published data in
 * the checkout, and served at site-root/about/ beside it.
 */
export async function openAbout(page: Page, hash = ""): Promise<void> {
  const live = process.env.E2E_BASE_URL?.match(/^https:\/\/campusworldmodel\.com\//);
  if (live) {
    await page.goto(`${live[0]}about/${hash}`);
    return;
  }
  const root = process.cwd();
  const shared = JSON.parse(fs.readFileSync("src/i18n/locales/en.json", "utf8")) as Words;
  const schools = parseSchoolList(fs.readFileSync(".github/schools.json", "utf8")).map((id) => ({
    id,
    words: schoolWords(root, id, shared),
    meta: JSON.parse(fs.readFileSync(path.join("public", "data", id, "meta.json"), "utf8")) as Meta,
    about: loadSchoolAbout(root, path.join("public", "data", id), id),
  }));
  const html = pickerPages(schools, shared).about;
  await page.route("**/site-root/about/", (route) => route.fulfill({ contentType: "text/html; charset=utf-8", body: html }));
  await page.goto(`site-root/about/${hash}`);
}
