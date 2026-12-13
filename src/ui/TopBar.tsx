// The bar across the top: site name (click to return to the campus), the language menu once there are two, the
// source code, Search, and the time chip. About is at the site's root since 2026-11-10 (the maintainer); the
// attribution links there.
import { useEffect, useRef, useState } from "preact/hooks";
import { gameOn } from "../app/gameState.ts";
import { formatDate, pick, t } from "../app/i18n.ts";
import { REPO } from "../app/links.ts";
import { sidebarOpen, socialEntities } from "../app/social.ts";
import { data, goHome, panel, selBuilding, shown, status, timeMode, type PanelId } from "../app/state.ts";
import { MY_WALKER, hudHidden, setView, startLook, startWalking, stopWalking, walkerMenuOpen, walkerOn } from "../app/walker.ts";
import { formatMinutes } from "../shared/time.ts";
import { Icon, IconButton, noCalendar } from "./common.tsx";
import { useCompactSocialBar } from "./SocialSidebar.tsx";
import { weather } from "./weather.ts";

export function toggle(id: PanelId): void {
  panel.value = panel.value === id ? "none" : id;
}

/** One-line description of where the shown date falls in the academic year. */
export function statusLine(): string {
  const s = status.value;
  if (!s) return "";
  // A school whose data has no semester dates has no place in the year to give.
  if (data.value && noCalendar(data.value)) return t("time.noCalendar");
  if (s.holiday) return t("time.holiday", { name: pick(s.holiday) });
  const term = pick(s.term?.name);
  switch (s.phase) {
    case "teaching":
      return s.week ? t("time.phase.teaching", { term, week: s.week }) : term;
    case "break":
      return t("time.phase.break", { term, name: pick(s.breakName) });
    case "studyBreak":
      return t("time.phase.studyBreak", { term });
    case "exams":
      return t("time.phase.exams", { term });
    default:
      return t("time.phase.betweenTerms");
  }
}

export function TopBar() {
  const w = shown.value;
  const s = status.value;
  const preview = timeMode.value === "preview";
  const wx = weather.value;
  const compactSocial = useCompactSocialBar();
  const socialCount = socialEntities.value.length;
  const desktopWalkBar = !compactSocial && walkerOn.value && !gameOn.value && !!data.value;
  const [moreOpen, setMoreOpen] = useState(false);
  const moreWrapRef = useRef<HTMLDivElement>(null);
  const goToOpen = walkerMenuOpen.value;

  useEffect(() => {
    if (!desktopWalkBar || goToOpen) setMoreOpen(false);
  }, [desktopWalkBar, goToOpen]);

  useEffect(() => {
    if (!moreOpen) return;
    const onPointerDown = (e: PointerEvent) => {
      if (!moreWrapRef.current?.contains(e.target as Node)) setMoreOpen(false);
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.stopPropagation();
        setMoreOpen(false);
      }
    };
    window.addEventListener("pointerdown", onPointerDown);
    window.addEventListener("keydown", onKeyDown, true);
    return () => {
      window.removeEventListener("pointerdown", onPointerDown);
      window.removeEventListener("keydown", onKeyDown, true);
    };
  }, [moreOpen]);
  return (
    <header class="topbar">
      <button type="button" class="brand" onClick={() => goHome()} title={t("nav.home")} aria-label={`${t("app.title")} — ${t("nav.home")}`}>
        {/* A name longer than every one that fits a 390 px phone at 16 px (Otago World Model, 17
            characters) is drawn smaller on phones (styles.css, .brand-name.long). DESIGN.md, section 6,
            asks such a name for a shorter form there; this keeps it whole instead (a judgement in #114). */}
        <span class={t("app.title").length > 17 ? "brand-name long" : "brand-name"}>{t("app.title")}</span>
        <span class="brand-tag">{t("app.tagline")}</span>
      </button>
      {selBuilding.value && (
        <button type="button" class="btn back" onClick={() => goHome()}>
          <Icon name="back" />
          <span>{t("nav.backToCampus")}</span>
        </button>
      )}
      <div class="topbar-spacer" />
      {data.value && (
        <div class="view-switch" id="view-mode-toggle" role="group" aria-label={t("nav.switchViewHint")} title={t("nav.switchViewHint")}>
          <button
            type="button"
            id="view-mode-map"
            class={`view-switch-btn${!walkerOn.value ? " is-active" : ""}`}
            aria-pressed={!walkerOn.value}
            onClick={() => {
              if (walkerOn.value) stopWalking();
            }}
          >
            <Icon name="map" size={15} />
            <span class="view-switch-label">{t("nav.mapMode")}</span>
          </button>
          <button
            type="button"
            id="view-mode-walk"
            class={`view-switch-btn${walkerOn.value ? " is-active" : ""}`}
            aria-pressed={walkerOn.value}
            onClick={() => {
              if (!walkerOn.value) {
                panel.value = "none";
                const reply = startWalking();
                setView({ view: "follow", name: MY_WALKER, ...startLook(reply) });
              }
            }}
          >
            <Icon name="walkLine" size={15} />
            <span class="view-switch-label">{t("nav.walkMode")}</span>
          </button>
        </div>
      )}
      {desktopWalkBar ? (
        <button
          type="button"
          class="btn hud-toolbar topbar-goto-btn"
          id="walker-more"
          aria-expanded={goToOpen}
          aria-controls="walker-menu"
          aria-label={t("walker.more")}
          title={t("walker.more")}
          onClick={() => {
            setMoreOpen(false);
            walkerMenuOpen.value = !goToOpen;
          }}
        >
          <Icon name="pin" size={15} />
          <span class="btn-text">{t("walker.goTo")}</span>
          <Icon name="chevronDown" size={14} />
        </button>
      ) : (
        <a class="btn square" id="repo-link" href={REPO} target="_blank" rel="noopener noreferrer" aria-label={t("about.repo")} title={t("about.repo")}>
          <Icon name="github" />
        </a>
      )}
      <IconButton
        id="search-button"
        icon="search"
        label={t("nav.search")}
        text={t("nav.search")}
        class="topbar-search hide-text-xs"
        pressed={panel.value === "search"}
        onClick={() => toggle("search")}
      />
      <button
        type="button"
        class={`btn chip ${preview ? "preview" : ""}`}
        aria-pressed={panel.value === "time"}
        aria-label={`${t("nav.time")}: ${formatDate(w.date)} ${formatMinutes(w.minutes)} · ${statusLine()}`}
        onClick={() => toggle("time")}
        disabled={!data.value}
      >
        <span class="chip-mode">{preview ? t("time.preview") : t("time.now")}</span>
        <span class="chip-date">{formatDate(w.date)}</span>
        <span class="chip-time">{formatMinutes(w.minutes)}</span>
        {s?.phase === "teaching" && s.week && !s.holiday && <span class="chip-week">{t("time.chipWeek", { week: s.week })}</span>}
        {!preview && wx && (
          <span class="chip-weather" title={`${t("weather.label")}: ${t(`weather.${wx.kind}`)} · ${t("weather.source")}`}>
            {Math.round(wx.temperature)}°
          </span>
        )}
      </button>
      {!compactSocial && data.value && !selBuilding.value && (
        <button
          type="button"
          id="social-toggle"
          class={`btn topbar-social-btn${sidebarOpen.value ? " is-open" : ""}`}
          aria-expanded={sidebarOpen.value}
          aria-controls="social-sidebar"
          aria-label={t(sidebarOpen.value ? "social.close" : "social.open")}
          onClick={() => (sidebarOpen.value = !sidebarOpen.value)}
        >
          <Icon name="users" size={15} />
          <span>{t("social.title")}</span>
          <span class="social-toggle-count">{socialCount}</span>
        </button>
      )}
      {desktopWalkBar && (
        <div class="topbar-more-wrap" ref={moreWrapRef}>
          <button
            type="button"
            id="topbar-more"
            class={`btn square topbar-more-btn${moreOpen ? " is-open" : ""}`}
            aria-expanded={moreOpen}
            aria-haspopup="menu"
            aria-controls="topbar-more-menu"
            aria-label={t("nav.more")}
            title={t("nav.more")}
            onClick={() => {
              const next = !moreOpen;
              if (next) walkerMenuOpen.value = false;
              setMoreOpen(next);
            }}
          >
            <Icon name="more" size={18} />
          </button>
          {moreOpen && (
            <div id="topbar-more-menu" class="topbar-more-menu" role="menu">
              <button
                type="button"
                role="menuitem"
                id="topbar-more-hud"
                class="topbar-more-item"
                onClick={() => {
                  hudHidden.value = !hudHidden.value;
                  setMoreOpen(false);
                }}
              >
                <Icon name={hudHidden.value ? "eyeOff" : "eye"} size={16} />
                <span>{t(hudHidden.value ? "walker.hud.show" : "walker.hud.hide")}</span>
                <kbd class="topbar-more-kbd">H</kbd>
              </button>
              <a
                role="menuitem"
                id="repo-link"
                class="topbar-more-item"
                href={REPO}
                target="_blank"
                rel="noopener noreferrer"
                onClick={() => setMoreOpen(false)}
              >
                <Icon name="github" size={16} />
                <span>{t("about.repo")}</span>
              </a>
            </div>
          )}
        </div>
      )}
    </header>
  );
}
