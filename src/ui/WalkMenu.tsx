// The Street Walk menu Esc opens: a bar across the top with Map, Settings and Controls (Q and E go from
// one to the next), where the walker is, Resume, and the way back to the 3D map. Esc again, or Resume,
// shuts it. The walk keeps going under it; only the keys let go, so the walker stops.
import { useEffect, useRef } from "preact/hooks";
import { chooseLang, formatDate, lang, languages, t } from "../app/i18n.ts";
import { REPO } from "../app/links.ts";
import { panel, shown, timeMode } from "../app/state.ts";
import { MY_WALKER, closeMenuMap, hudHidden, minimapState, openMenuMap, refreshMenuMap, setView, stopWalking, walkMenu, walkerOn, walkerStatus, walkerView, zoomMenuMap, type WalkMenuTab } from "../app/walker.ts";
import { formatMinutes } from "../shared/time.ts";
import { Icon } from "./common.tsx";
import { isLite } from "./SceneHost.tsx";
import { KeyList } from "./WalkKeys.tsx";

const TABS: readonly WalkMenuTab[] = ["map", "settings", "controls"];
/** The key that shuts the menu, as a keyboard has it. */
const ESC = "Esc";
const ALT = "Alt";

/** Moves to the next tab (1) or the one before (-1), round the end. */
function stepTab(by: 1 | -1): void {
  const now = walkMenu.peek();
  if (!now) return;
  walkMenu.value = TABS[(TABS.indexOf(now) + by + TABS.length) % TABS.length];
}

/**
 * The Map tab: the walk's own world seen from the air, the walker in the middle and its route on the
 * ground (walker.ts, openMenuMap). A drag moves it, the wheel or the buttons zoom, and a click sends the
 * walker there and shuts the menu. Leaving the tab brings the view down to the walk again.
 */
function MenuMap() {
  useEffect(() => {
    openMenuMap();
    const timer = window.setInterval(refreshMenuMap, 500);
    return () => {
      window.clearInterval(timer);
      closeMenuMap();
    };
  }, []);
  return (
    <div class="walk-menu-map" id="walk-menu-map">
      <p class="walk-menu-map-note">{t("walkHud.menu.mapNote")}</p>
      <div class="walk-menu-map-key">
        <span>
          <i class="is-you" />
          {t("walkHud.menu.you")}
        </span>
        <span>
          <i class="is-route" />
          {t("walkHud.menu.route")}
        </span>
      </div>
      <div class="walk-menu-map-tools">
        <div class="walk-menu-zoom" role="group" aria-label={t("walkHud.menu.zoom")}>
          <button type="button" id="walk-menu-zoom-in" aria-label={t("walkHud.menu.zoomIn")} title={t("walkHud.menu.zoomIn")} onClick={() => zoomMenuMap(0.7)}>
            <Icon name="plus" size={16} />
          </button>
          <button type="button" id="walk-menu-zoom-out" aria-label={t("walkHud.menu.zoomOut")} title={t("walkHud.menu.zoomOut")} onClick={() => zoomMenuMap(1 / 0.7)}>
            <Icon name="minus" size={16} />
          </button>
        </div>
        <button type="button" class="walk-menu-recentre" aria-label={t("walkHud.menu.recentre")} title={t("walkHud.menu.recentre")} onClick={() => zoomMenuMap(1, true)}>
          <Icon name="pin" size={16} />
        </button>
      </div>
    </div>
  );
}

/** A choice of two or more, drawn as the site's own segmented switch (the 3D Map / Street Walk one). */
function Segmented<T extends string>({ label, options, value, pick, ids }: { label: string; options: { id: T; text: string }[]; value: T; pick: (v: T) => void; ids?: (v: T) => string }) {
  return (
    <div class="walk-menu-seg" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.id} type="button" id={ids?.(o.id)} data-lang={ids ? undefined : o.id} class={value === o.id ? "is-on" : undefined} aria-pressed={value === o.id} onClick={() => pick(o.id)}>
          {o.text}
        </button>
      ))}
    </div>
  );
}

function MenuSettings() {
  const w = shown.value;
  const preview = timeMode.value === "preview";
  const view = walkerView.value === "eyes" ? "eyes" : "follow";
  const hidden = hudHidden.value;
  return (
    <div class="walk-menu-list">
      <section class="walk-menu-group" aria-labelledby="walk-menu-group-walk">
        <h3 id="walk-menu-group-walk">{t("nav.walkMode")}</h3>
        <div class="walk-menu-row">
          <span class="walk-menu-row-label">{t("walkHud.menu.view")}</span>
          <Segmented
            label={t("walkHud.menu.view")}
            value={view}
            options={[
              { id: "follow", text: t("walkHud.menu.behind") },
              { id: "eyes", text: t("walkHud.menu.eyes") },
            ]}
            ids={(v) => `walk-menu-view-${v}`}
            pick={(v) => setView({ view: v, name: MY_WALKER })}
          />
        </div>
        <div class="walk-menu-row">
          <span class="walk-menu-row-label">
            {t("walkHud.menu.panels")}
            <kbd class="walk-menu-hint">H</kbd>
          </span>
          <button
            type="button"
            id="walk-menu-hud"
            class="walk-menu-switch"
            role="switch"
            aria-checked={!hidden}
            aria-pressed={hidden}
            aria-label={t(hidden ? "walker.hud.show" : "walker.hud.hide")}
            onClick={() => (hudHidden.value = !hudHidden.value)}
          >
            <span />
          </button>
        </div>
      </section>
      <section class="walk-menu-group" aria-labelledby="walk-menu-group-general">
        <h3 id="walk-menu-group-general">{t("walkHud.menu.general")}</h3>
        <div class="walk-menu-row">
          <span class="walk-menu-row-label">{t("nav.language")}</span>
          <Segmented label={t("nav.language")} value={lang.value} options={languages.map((l) => ({ id: l.code, text: l.name }))} pick={(c) => chooseLang(c)} />
        </div>
        <button
          type="button"
          id="walk-menu-time"
          class="walk-menu-row is-link"
          onClick={() => {
            walkMenu.value = undefined;
            panel.value = "time";
          }}
        >
          <span class="walk-menu-row-label">{t("walkHud.menu.time")}</span>
          <span class="walk-menu-row-value">
            {preview ? t("time.preview") : t("time.now")} · {formatDate(w.date)} {formatMinutes(w.minutes)}
          </span>
          <Icon name="arrow" size={14} />
        </button>
      </section>
      <section class="walk-menu-group" aria-labelledby="walk-menu-group-about">
        <h3 id="walk-menu-group-about">{t("walkHud.menu.about")}</h3>
        <a id="walk-menu-repo" class="walk-menu-row is-link" href={REPO} target="_blank" rel="noopener noreferrer">
          <span class="walk-menu-row-label">
            <Icon name="github" size={16} />
            {t("about.repo")}
          </span>
          <span class="walk-menu-row-value">{REPO.replace(/^https:\/\//, "")}</span>
          <Icon name="arrow" size={14} />
        </a>
      </section>
    </div>
  );
}

function MenuControls() {
  const touch = isLite();
  return (
    <div class="walk-menu-controls">
      {touch && <p class="walk-menu-note">{t("walkHud.menu.touchNote")}</p>}
      <section class="walk-menu-group">
        <h3>{t("walkHud.menu.onFoot")}</h3>
        <KeyList ride="walk" />
        <ul class="walk-keys">
          <li>
            <span class="walk-keys-caps">
              <kbd>{t(touch ? "walkHud.menu.drag" : "walkHud.menu.mouse")}</kbd>
            </span>
            <span class="walk-keys-does">{t("walkHud.keys.look")}</span>
          </li>
          {!touch && (
            <li>
              <span class="walk-keys-caps">
                <kbd>{ALT}</kbd>
              </span>
              <span class="walk-keys-does">{t("walkHud.keys.cursor")}</span>
            </li>
          )}
          <li>
            <span class="walk-keys-caps">
              <kbd>{t("walkHud.menu.click")}</kbd>
            </span>
            <span class="walk-keys-does">{t("walkHud.keys.go")}</span>
          </li>
        </ul>
      </section>
      <section class="walk-menu-group">
        <h3>
          {t("ride.scooter")} · {t("ride.car_sports")} · {t("ride.car_bus")}
        </h3>
        <KeyList ride="car" />
      </section>
      <section class="walk-menu-group">
        <h3>{t("ride.mecha")}</h3>
        <KeyList ride="mecha" />
      </section>
      <section class="walk-menu-group">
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
    <div class={`walk-menu is-${tab}`} id="walk-menu" role="dialog" aria-modal="true" aria-label={t("walkHud.menu.title")}>
      <div class="walk-menu-bar" ref={bar}>
        <div class="walk-menu-where">
          <Icon name="walkLine" size={16} />
          <span class="walk-menu-brand">{t("nav.walkMode")}</span>
          {place && <span class="walk-menu-place">{place}</span>}
        </div>
        <div class="walk-menu-tabs">
          <kbd class="walk-menu-hint walk-menu-qe" title={t("walkHud.menu.switchTabs")} aria-hidden="true">
            Q
          </kbd>
          <nav class="walk-menu-seg is-tabs" role="tablist" aria-label={t("walkHud.menu.title")}>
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
          </nav>
          <kbd class="walk-menu-hint walk-menu-qe" title={t("walkHud.menu.switchTabs")} aria-hidden="true">
            E
          </kbd>
        </div>
        <div class="walk-menu-end">
          <button type="button" id="walk-menu-exit" class="walk-menu-btn" onClick={() => stopWalking()}>
            <Icon name="map" size={15} />
            <span>{t("walkHud.menu.exit")}</span>
          </button>
          <button type="button" id="walk-menu-resume" class="walk-menu-btn is-primary" onClick={() => (walkMenu.value = undefined)}>
            <span>{t("walkHud.menu.resume")}</span>
            <kbd class="walk-menu-hint">{ESC}</kbd>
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
