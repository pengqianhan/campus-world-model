// The Street Walk minimap in the bottom-left corner, and the map on the Street Walk menu (WalkMenu.tsx):
// the campus's buildings and the roads round them, north up, with the way the visitor's walker has come,
// the rides parked about, and the walker as an arrow. Shapes only, from the data the scene already has;
// nothing is named on it, and the way it has come stays in this tab (walkerTrail).
import { useEffect, useRef } from "preact/hooks";
import { loadContext } from "../app/data.ts";
import { t } from "../app/i18n.ts";
import { data, selCampus } from "../app/state.ts";
import { minimapState, walkMenu, walkerTrail, walkerTrailVersion } from "../app/walker.ts";
import type { Pt } from "../shared/geo.ts";
import type { ContextData } from "../shared/types.ts";

/** One shape to draw: its points in metres and the box round them, to skip it when it is off the map. */
interface Shape {
  pts: Float32Array;
  minX: number;
  minY: number;
  maxX: number;
  maxY: number;
}
interface Layers {
  campus: string;
  buildings: Shape[];
  others: Shape[];
  roads: { shape: Shape; major: boolean }[];
}

/** A flat ring in decimetres as a shape in metres. */
function shapeOf(flat: readonly number[]): Shape {
  const pts = new Float32Array(flat.length);
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (let i = 0; i + 1 < flat.length; i += 2) {
    const x = flat[i]! / 10;
    const y = flat[i + 1]! / 10;
    pts[i] = x;
    pts[i + 1] = y;
    if (x < minX) minX = x;
    if (x > maxX) maxX = x;
    if (y < minY) minY = y;
    if (y > maxY) maxY = y;
  }
  return { pts, minX, minY, maxX, maxY };
}

let layers: Layers | undefined;
let pending: string | undefined;

/** The shapes for the campus shown, made once a campus; the roads and other buildings follow when its surroundings come. */
function layersNow(): Layers | undefined {
  const d = data.value;
  const campus = selCampus.peek();
  if (!d) return undefined;
  if (layers?.campus === campus) return layers;
  const area = d.campusById.get(campus)?.area;
  const made: Layers = {
    campus,
    buildings: d.campus.buildings.filter((b) => !b.offMap && b.outline[0] && (b.area ?? area) === area).map((b) => shapeOf(b.outline[0]!)),
    others: [],
    roads: [],
  };
  layers = made;
  if (pending !== campus) {
    pending = campus;
    void loadContext(area)
      .then((ctx: ContextData) => {
        if (layers !== made) return;
        made.others = ctx.buildings.map((b) => shapeOf(b.p));
        made.roads = ctx.roads.filter((r) => r.k !== "path" && r.k !== "steps").map((r) => ({ shape: shapeOf(r.p), major: r.k === "major" || r.k === "motorway" }));
      })
      .catch(() => {
        // The campus's own buildings are enough to find the way by.
      })
      .finally(() => {
        if (pending === campus) pending = undefined;
      });
  }
  return made;
}

/** Colours of the map, in the site's own dark glass: quiet greys, the accent only for the route. */
const INK = {
  ground: "#121b23",
  road: "rgba(255, 255, 255, 0.1)",
  major: "rgba(255, 255, 255, 0.17)",
  other: "rgba(255, 255, 255, 0.07)",
  building: "rgba(150, 178, 198, 0.3)",
  edge: "rgba(196, 218, 232, 0.32)",
  ride: "#6ed3c8",
  me: "#ffffff",
};

/** The accent, read once from the stylesheet. */
let routeInk = "";

/** How a map is drawn: its middle in metres, metres a pixel, and whether to draw the rides. */
export interface MapView {
  centre: Pt;
  scale: number;
}

/**
 * Draws the map into a canvas of `w` by `h` CSS pixels. North is up: x east to the right, y north up the page.
 */
export function drawWalkMap(ctx: CanvasRenderingContext2D, w: number, h: number, view: MapView): void {
  const { centre, scale } = view;
  const px = (x: number) => w / 2 + (x - centre[0]) / scale;
  const py = (y: number) => h / 2 - (y - centre[1]) / scale;
  const halfW = (w / 2) * scale;
  const halfH = (h / 2) * scale;
  const apart = (min: number, max: number, from: number, to: number) => from > max || min > to;
  const off = (s: Shape) => apart(s.minX, s.maxX, centre[0] - halfW, centre[0] + halfW) || apart(s.minY, s.maxY, centre[1] - halfH, centre[1] + halfH);
  const trace = (s: Shape, close: boolean) => {
    for (let i = 0; i + 1 < s.pts.length; i += 2) {
      const x = px(s.pts[i]!);
      const y = py(s.pts[i + 1]!);
      if (i) ctx.lineTo(x, y);
      else ctx.moveTo(x, y);
    }
    if (close) ctx.closePath();
  };
  const path = (s: Shape, close: boolean) => {
    ctx.beginPath();
    trace(s, close);
  };

  ctx.fillStyle = INK.ground;
  ctx.fillRect(0, 0, w, h);
  // The route in the site's accent, as the stylesheet gives it.
  routeInk ||= getComputedStyle(document.documentElement).getPropertyValue("--accent").trim() || "#ffb454";
  const l = layersNow();
  if (l) {
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    // Each kind of road as one path, so that where they meet they do not darken twice.
    for (const major of [false, true]) {
      ctx.beginPath();
      for (const r of l.roads) {
        if (r.major !== major || off(r.shape)) continue;
        trace(r.shape, false);
      }
      ctx.strokeStyle = major ? INK.major : INK.road;
      ctx.lineWidth = Math.max(1.5, (major ? 12 : 7) / scale);
      ctx.stroke();
    }
    ctx.fillStyle = INK.other;
    for (const s of l.others) {
      if (off(s)) continue;
      path(s, true);
      ctx.fill();
    }
    ctx.fillStyle = INK.building;
    ctx.strokeStyle = INK.edge;
    ctx.lineWidth = 0.75;
    for (const s of l.buildings) {
      if (off(s)) continue;
      path(s, true);
      ctx.fill();
      ctx.stroke();
    }
  }

  // The way it has come.
  ctx.strokeStyle = routeInk;
  ctx.lineWidth = Math.max(2, Math.min(4, 3 / Math.sqrt(scale)));
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (const run of walkerTrail()) {
    if (run.length < 2) continue;
    ctx.beginPath();
    run.forEach((p, i) => (i ? ctx.lineTo(px(p[0]), py(p[1])) : ctx.moveTo(px(p[0]), py(p[1]))));
    ctx.stroke();
  }

  const me = minimapState();
  if (!me) return;
  // The rides parked about, as small rings.
  ctx.strokeStyle = INK.ride;
  ctx.fillStyle = "rgba(110, 211, 200, 0.25)";
  ctx.lineWidth = 2;
  for (const r of me.rides) {
    ctx.beginPath();
    ctx.arc(px(r.at[0]), py(r.at[1]), 4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
  }
  // The walker: an arrow the way it faces (heading in degrees clockwise from north).
  const x = px(me.at[0]);
  const y = py(me.at[1]);
  const a = (me.heading * Math.PI) / 180;
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(a);
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(6.5, 7);
  ctx.lineTo(0, 3.5);
  ctx.lineTo(-6.5, 7);
  ctx.closePath();
  ctx.fillStyle = INK.me;
  ctx.strokeStyle = "#0b1620";
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.fill();
  ctx.restore();
}

/** Sizes a canvas's backing store to its CSS size at the screen's pixel ratio; returns the CSS size. */
export function fitCanvas(canvas: HTMLCanvasElement): { w: number; h: number; ctx: CanvasRenderingContext2D } | undefined {
  const ctx = canvas.getContext("2d");
  if (!ctx) return undefined;
  const w = canvas.clientWidth;
  const h = canvas.clientHeight;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr);
    canvas.height = Math.round(h * dpr);
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  return { w, h, ctx };
}

/** Metres a pixel on the minimap: about 90 metres from its middle to its edge. */
const MINI_SCALE = 1.1;
/** Milliseconds between the minimap's frames. */
const MINI_EVERY = 200;

/** The minimap: drawn by itself five times a second, not with the walk's panels; a click opens the menu's map. */
export function WalkMinimap() {
  const canvas = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    // Drawn again only when something on it changed: where the walker is and faces, its route, the
    // rides about, or the canvas's size. Under the menu, which hides it, not at all.
    let last = "";
    const draw = () => {
      const c = canvas.current;
      const me = minimapState();
      if (!c || !me || document.hidden || walkMenu.peek()) return;
      const key = `${me.at[0].toFixed(1)},${me.at[1].toFixed(1)},${Math.round(me.heading)},${walkerTrailVersion()},${me.rides.map((r) => `${r.at[0].toFixed(0)}:${r.at[1].toFixed(0)}`).join(";")},${c.clientWidth}x${c.clientHeight},${layersNow() ? 1 : 0}`;
      if (key === last) return;
      last = key;
      const fit = fitCanvas(c);
      if (fit) drawWalkMap(fit.ctx, fit.w, fit.h, { centre: me.at, scale: MINI_SCALE });
    };
    draw();
    const timer = window.setInterval(draw, MINI_EVERY);
    return () => window.clearInterval(timer);
  }, []);
  return (
    <button type="button" class="walk-minimap" id="walk-minimap" aria-label={`${t("walkHud.minimap")} · ${t("walkHud.minimapOpen")}`} title={t("walkHud.minimapOpen")} onClick={() => (walkMenu.value = "map")}>
      <canvas ref={canvas} aria-hidden="true" />
      <span class="walk-minimap-n" aria-hidden="true">
        N
      </span>
    </button>
  );
}
