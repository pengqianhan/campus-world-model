import { signal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { gameOn } from "../app/gameState.ts";
import { chooseLang, formatDate, lang, languages, t } from "../app/i18n.ts";
import { REPO } from "../app/links.ts";
import { sidebarOpen } from "../app/social.ts";
import { data, panel, shown, status, timeMode } from "../app/state.ts";
import { hudHidden, walkerOn } from "../app/walker.ts";
import { formatMinutes } from "../shared/time.ts";
import { Icon } from "./common.tsx";
import { statusLine, toggle } from "./TopBar.tsx";
import { weather } from "./weather.ts";

export const settingsOpen = signal(false);

export function SettingsPopover() {
  const open = settingsOpen.value;
  const panelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Element | null;
      if (panelRef.current?.contains(target)) return;
      if (target?.closest("#settings-button")) return;
      settingsOpen.value = false;
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        settingsOpen.value = false;
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [open]);

  // In Street Walk the Esc menu's Settings page stands in for this one (WalkMenu.tsx), so it shuts as a walk starts.
  const walkMode = walkerOn.value && !gameOn.value;
  useEffect(() => {
    if (walkMode && settingsOpen.peek()) settingsOpen.value = false;
  }, [walkMode]);
  if (!open || walkMode) return null;

  const w = shown.value;
  const s = status.value;
  const preview = timeMode.value === "preview";
  const wx = weather.value;
  const canHideHud = walkerOn.value && !gameOn.value && !!data.value;

  return (
    <div id="settings-menu" ref={panelRef} class="settings-popover" role="dialog" aria-label={t("nav.settings")}>
      <div class="settings-head">
        <div class="settings-title">
          <Icon name="settings" size={15} />
          <span>{t("nav.settings")}</span>
        </div>
        <button
          type="button"
          id="settings-close"
          class="settings-close-btn"
          aria-label={t("nav.close")}
          title={t("nav.close")}
          onClick={() => (settingsOpen.value = false)}
        >
          <Icon name="close" size={14} />
        </button>
      </div>

      <div class="settings-section">
        <div class="settings-label">
          <Icon name="clock" size={14} />
          <span>{t("nav.time")}</span>
        </div>
        <button
          type="button"
          id="settings-time-btn"
          class={`settings-time-btn chip ${preview ? "preview" : ""}`}
          aria-pressed={panel.value === "time"}
          aria-label={`${t("nav.time")}: ${formatDate(w.date)} ${formatMinutes(w.minutes)} · ${statusLine()}`}
          disabled={!data.value}
          onClick={() => {
            settingsOpen.value = false;
            sidebarOpen.value = false;
            toggle("time");
          }}
        >
          <span class="settings-time-main">
            <span class="chip-mode">{preview ? t("time.preview") : t("time.now")}</span>
            <span class="chip-time">{formatMinutes(w.minutes)}</span>
            {!preview && wx && (
              <span class="chip-weather" title={`${t("weather.label")}: ${t(`weather.${wx.kind}`)} · ${t("weather.source")}`}>
                {Math.round(wx.temperature)}°
              </span>
            )}
            <Icon name="arrow" size={13} />
          </span>
          <span class="settings-time-sub">
            <span class="chip-date">{formatDate(w.date)}</span>
            {s?.phase === "teaching" && s.week && !s.holiday && (
              <span class="chip-week">{t("time.chipWeek", { week: s.week })}</span>
            )}
          </span>
        </button>
      </div>

      <div class="settings-divider" />

      <div class="settings-section">
        <div class="settings-label">
          <Icon name="globe" size={14} />
          <span>{t("nav.language")}</span>
        </div>
        <div class="settings-lang-list" role="group" aria-label={t("nav.language")}>
          {languages.map((item) => {
            const active = lang.value === item.code;
            return (
              <button
                key={item.code}
                type="button"
                class={`settings-lang-btn${active ? " is-active" : ""}`}
                data-lang={item.code}
                aria-pressed={active}
                onClick={() => chooseLang(item.code)}
              >
                <span>{item.name}</span>
              </button>
            );
          })}
        </div>
      </div>

      <div class="settings-divider" />

      <div class="settings-actions">
        {canHideHud && (
          <button
            type="button"
            id="settings-hud-btn"
            class="settings-action-item"
            onClick={() => {
              hudHidden.value = !hudHidden.value;
              settingsOpen.value = false;
            }}
          >
            <Icon name={hudHidden.value ? "eyeOff" : "eye"} size={15} />
            <span>{t(hudHidden.value ? "walker.hud.show" : "walker.hud.hide")}</span>
            <kbd class="settings-kbd">H</kbd>
          </button>
        )}
        <a
          id="repo-link"
          class="settings-action-item"
          href={REPO}
          target="_blank"
          rel="noopener noreferrer"
          onClick={() => (settingsOpen.value = false)}
        >
          <Icon name="github" size={15} />
          <span>{t("about.repo")}</span>
        </a>
      </div>
    </div>
  );
}
