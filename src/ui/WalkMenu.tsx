// The Street Walk menu Esc opens: a bar across the top with Map, Settings and Controls (Q and E go from
// one to the next), where the walker is, Resume, and the way back to the 3D map. Esc again, or Resume,
// shuts it. The walk keeps going under it; only the keys let go, so the walker stops.
import { useEffect, useRef } from "preact/hooks";
import { chooseLang, formatDate, lang, languages, t } from "../app/i18n.ts";
import { panel, shown, timeMode } from "../app/state.ts";
import { MY_WALKER, goToPoint, hudHidden, minimapState, setView, stopWalking, walkMenu, walkerOn, walkerStatus, walkerView, type WalkMenuTab } from "../app/walker.ts";
import { formatMinutes } from "../shared/time.ts";
import type { Pt } from "../shared/geo.ts";
import { Icon } from "./common.tsx";
import { isLite } from "./SceneHost.tsx";
import { KeyList } from "./WalkKeys.tsx";
import { drawWalkMap, fitCanvas } from "./WalkMinimap.tsx";

const TABS: readonly WalkMenuTab[] = ["map", "settings", "controls"];
/** The key that shuts the menu, as a keyboard has it. */
const ESC = "Esc";

/** Moves to the next tab (1) or the one before (-1), round the end. */
function stepTab(by: 1 | -1): void {
  const now = walkMenu.peek();
  if (!now) return;
  walkMenu.value = TABS[(TABS.indexOf(now) + by + TABS.length) % TABS.length];
}

/** Metres a pixel the menu's map opens at, and its nearest and furthest. */
const MAP_SCALE = { start: 0.7, min: 0.25, max: 4 };

/** The big map: the walker in the middle at first; the wheel zooms, a drag moves it, and a click sends the walker there. */
function MenuMap() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const view = useRef<{ centre: Pt | undefined; scale: number }>({ centre: undefined, scale: MAP_SCALE.start });
  const drag = useRef<{ x: number; y: number; moved: boolean } | undefined>(undefined);
  const redrawSoon = useRef<() => void>(() => undefined);
  useEffect(() => {
    let frame = 0;
    const draw = () => {
      frame = 0;
      const c = canvas.current;
      const me = minimapState();
      if (!c || !me) return;
      const fit = fitCanvas(c);
      view.current.centre ??= [me.at[0], me.at[1]];
      if (fit) drawWalkMap(fit.ctx, fit.w, fit.h, { centre: view.current.centre, scale: view.current.scale });
    };
    const again = () => {
      frame ||= requestAnimationFrame(draw);
    };
    draw();
    const timer = window.setInterval(again, 250);
    window.addEventListener("resize", again);
    redrawSoon.current = again;
    return () => {
      window.clearInterval(timer);
      window.removeEventListener("resize", again);
      cancelAnimationFrame(frame);
    };
  }, []);
  const redraw = () => redrawSoon.current();
  /** The point on the ground under a place on the canvas. */
  const groundAt = (e: { clientX: number; clientY: number }): Pt | undefined => {
    const c = canvas.current;
    const v = view.current;
    if (!c || !v.centre) return undefined;
    const r = c.getBoundingClientRect();
    return [v.centre[0] + (e.clientX - r.left - r.width / 2) * v.scale, v.centre[1] - (e.clientY - r.top - r.height / 2) * v.scale];
  };
  return (
    <div class="walk-menu-map">
      <canvas
        ref={canvas}
        id="walk-menu-map"
        aria-label={t("walkHud.menu.mapNote")}
        onWheel={(e) => {
          e.preventDefault();
          const v = view.current;
          v.scale = Math.min(MAP_SCALE.max, Math.max(MAP_SCALE.min, v.scale * Math.exp(e.deltaY * 0.0015)));
          redraw();
        }}
        onPointerDown={(e) => {
          drag.current = { x: e.clientX, y: e.clientY, moved: false };
          (e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId);
        }}
        onPointerMove={(e) => {
          const d = drag.current;
          const v = view.current;
          if (!d || !v.centre) return;
          const dx = e.clientX - d.x;
          const dy = e.clientY - d.y;
          if (!d.moved && Math.hypot(dx, dy) < 5) return;
          d.moved = true;
          v.centre = [v.centre[0] - dx * v.scale, v.centre[1] + dy * v.scale];
          d.x = e.clientX;
          d.y = e.clientY;
          redraw();
        }}
        onPointerUp={(e) => {
          const d = drag.current;
          drag.current = undefined;
          if (!d || d.moved) return;
          const at = groundAt(e);
          if (!at) return;
          walkMenu.value = undefined;
          goToPoint(at);
        }}
        onPointerCancel={() => (drag.current = undefined)}
      />
      <div class="walk-menu-map-key">
        <span>
          <i class="is-you" />
          {t("walkHud.menu.you")}
        </span>
        <span>
          <i class="is-route" />
          {t("walkHud.menu.route")}
        </span>
        <span>
          <i class="is-ride" />
          {t("walkHud.menu.rides")}
        </span>
        <button
          type="button"
          class="walk-menu-small"
          onClick={() => {
            view.current.centre = undefined;
            view.current.scale = MAP_SCALE.start;
            redraw();
          }}
        >
          <Icon name="pin" size={14} />
          {t("walkHud.menu.you")}
        </button>
      </div>
      <p class="walk-menu-note">{t("walkHud.menu.mapNote")}</p>
    </div>
  );
}

function MenuSettings() {
  const w = shown.value;
  const preview = timeMode.value === "preview";
  const view = walkerView.value;
  return (
    <div class="walk-menu-settings">
      <section>
        <h3>{t("walkHud.menu.view")}</h3>
        <div class="walk-menu-choice" role="group" aria-label={t("walkHud.menu.view")}>
          {(["follow", "eyes"] as const).map((v) => (
            <button key={v} type="button" id={`walk-menu-view-${v}`} aria-pressed={view === v} onClick={() => setView({ view: v, name: MY_WALKER })}>
              {t(v === "follow" ? "walkHud.menu.behind" : "walkHud.menu.eyes")}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>{t("walkHud.menu.panels")}</h3>
        <div class="walk-menu-choice" role="group" aria-label={t("walkHud.menu.panels")}>
          <button type="button" id="walk-menu-hud" aria-pressed={hudHidden.value} onClick={() => (hudHidden.value = !hudHidden.value)}>
            <Icon name={hudHidden.value ? "eyeOff" : "eye"} size={15} />
            {t(hudHidden.value ? "walker.hud.show" : "walker.hud.hide")}
            <kbd>H</kbd>
          </button>
        </div>
      </section>
      <section>
        <h3>{t("nav.language")}</h3>
        <div class="walk-menu-choice" role="group" aria-label={t("nav.language")}>
          {languages.map((item) => (
            <button key={item.code} type="button" data-lang={item.code} aria-pressed={lang.value === item.code} onClick={() => chooseLang(item.code)}>
              {item.name}
            </button>
          ))}
        </div>
      </section>
      <section>
        <h3>{t("walkHud.menu.time")}</h3>
        <div class="walk-menu-choice">
          <button
            type="button"
            id="walk-menu-time"
            onClick={() => {
              walkMenu.value = undefined;
              panel.value = "time";
            }}
          >
            <Icon name="clock" size={15} />
            {preview ? t("time.preview") : t("time.now")} · {formatDate(w.date)} {formatMinutes(w.minutes)}
          </button>
        </div>
      </section>
    </div>
  );
}

function MenuControls() {
  const touch = isLite();
  return (
    <div class="walk-menu-controls">
      {touch && <p class="walk-menu-note">{t("walkHud.menu.touchNote")}</p>}
      <section>
        <h3>{t("walkHud.menu.onFoot")}</h3>
        <KeyList ride="walk" />
        <ul class="walk-keys">
          <li>
            <span class="walk-keys-caps">
              <kbd>{t("walkHud.menu.drag")}</kbd>
            </span>
            <span class="walk-keys-does">{t("walkHud.keys.look")}</span>
          </li>
          <li>
            <span class="walk-keys-caps">
              <kbd>{t("walkHud.menu.click")}</kbd>
            </span>
            <span class="walk-keys-does">{t("walkHud.keys.go")}</span>
          </li>
        </ul>
      </section>
      <section>
        <h3>
          {t("ride.scooter")} · {t("ride.car_sports")} · {t("ride.car_bus")}
        </h3>
        <KeyList ride="car" />
      </section>
      <section>
        <h3>{t("ride.mecha")}</h3>
        <KeyList ride="mecha" />
      </section>
      <section>
        <h3>{t("ride.dronePad")}</h3>
        <KeyList ride="fly" />
      </section>
    </div>
  );
}

export function WalkMenu() {
  const tab = walkMenu.value;
  const bar = useRef<HTMLDivElement>(null);
  // Q and E go from tab to tab; focus goes into the menu as it opens.
  useEffect(() => {
    if (!tab) return;
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT")) return;
      if (e.ctrlKey || e.metaKey || e.altKey || e.repeat) return;
      const k = e.key.toLowerCase();
      if (k === "q") stepTab(-1);
      else if (k === "e") stepTab(1);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [!tab]);
  useEffect(() => {
    if (tab) bar.current?.querySelector<HTMLElement>(`[data-tab="${tab}"]`)?.focus({ preventScroll: true });
  }, [!tab]);
  if (!tab || !walkerOn.value) return null;
  const place = minimapState()?.indoor ? walkerStatus.value?.indoor : walkerStatus.value?.near;
  return (
    <div class="walk-menu" id="walk-menu" role="dialog" aria-modal="true" aria-label={t("walkHud.menu.title")}>
      <div class="walk-menu-bar" ref={bar}>
        <span class="walk-menu-brand">{t("nav.walkMode")}</span>
        <nav class="walk-menu-tabs" role="tablist" aria-label={t("walkHud.menu.title")}>
          <kbd class="walk-menu-qe" title={t("walkHud.menu.switchTabs")} aria-hidden="true">
            Q
          </kbd>
          {TABS.map((id) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`walk-menu-tab-${id}`}
              data-tab={id}
              aria-selected={tab === id}
              class={tab === id ? "is-on" : undefined}
              onClick={() => (walkMenu.value = id)}
            >
              {t(`walkHud.menu.${id}`)}
            </button>
          ))}
          <kbd class="walk-menu-qe" title={t("walkHud.menu.switchTabs")} aria-hidden="true">
            E
          </kbd>
        </nav>
        <div class="walk-menu-end">
          {place && <span class="walk-menu-place">{place}</span>}
          <button type="button" id="walk-menu-exit" class="walk-menu-btn is-ghost" onClick={() => stopWalking()}>
            {t("walkHud.menu.exit")}
          </button>
          <button type="button" id="walk-menu-resume" class="walk-menu-btn" onClick={() => (walkMenu.value = undefined)}>
            {t("walkHud.menu.resume")}
            <kbd>{ESC}</kbd>
          </button>
        </div>
      </div>
      <div class="walk-menu-body" role="tabpanel" aria-labelledby={`walk-menu-tab-${tab}`}>
        {tab === "map" && <MenuMap />}
        {tab === "settings" && <MenuSettings />}
        {tab === "controls" && <MenuControls />}
      </div>
    </div>
  );
}
