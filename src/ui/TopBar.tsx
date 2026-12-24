// The bar across the top: site name (click to return to the campus) with the campus beside it, 3D Map / Street Walk toggle,
// Search, social toggle, and Settings. About is at the site's root since 2026-11-10 (the maintainer);
// the attribution links there.
import { pick, t, tn } from "../app/i18n.ts";
import { accountUnread } from "../app/account.ts";
import { sidebarOpen } from "../app/social.ts";
import { data, goHome, panel, selBuilding, status, timeMode, type PanelId } from "../app/state.ts";
import { gameOn } from "../app/gameState.ts";
import { stopWalking, walkMenu, walkerOn } from "../app/walker.ts";
import { CampusToggle } from "./CampusStatus.tsx";
import { Icon, IconButton, noCalendar } from "./common.tsx";
import { isLite } from "./SceneHost.tsx";
import { settingsOpen } from "./SettingsPopover.tsx";
import { enterStreetWalk, useCompactSocialBar } from "./SocialSidebar.tsx";
import { UnreadBadge } from "./UnreadBadge.tsx";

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

/**
 * On a phone, where the top bar has no room for the 3D Map / Street Walk switch, Street Walk is a
 * button of its own under the bar, in the accent colour, so it is the first thing to try.
 */
export function WalkFab() {
  if (!data.value || walkerOn.value || selBuilding.value) return null;
  return (
    <button type="button" id="walk-fab" class="walk-fab" onClick={() => enterStreetWalk()}>
      <Icon name="walkLine" size={16} />
      <span>{t("nav.walkMode")}</span>
    </button>
  );
}

export function TopBar() {
  const preview = timeMode.value === "preview";
  const compactSocial = useCompactSocialBar();
  const unread = accountUnread.value;
  const walkMode = walkerOn.value && !gameOn.value;

  return (
    <header class="topbar">
      {/* One capsule at the top left: the site name (back to the campus) and, beside it, the campus with its panel. */}
      <div class="brand-group">
        <button type="button" class="brand" onClick={() => goHome()} title={t("nav.home")} aria-label={`${t("app.title")} — ${t("nav.home")}`}>
          {/* A name longer than every one that fits a 390 px phone at 16 px (Otago World Model, 17
              characters) is drawn smaller on phones (styles.css, .brand-name.long). DESIGN.md, section 6,
              asks such a name for a shorter form there; this keeps it whole instead (a judgement in #114). */}
          <span class={t("app.title").length > 17 ? "brand-name long" : "brand-name"}>{t("app.title")}</span>
          <span class="brand-tag">{t("app.tagline")}</span>
        </button>
        <CampusToggle />
      </div>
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
              if (!walkerOn.value) enterStreetWalk();
            }}
          >
            <Icon name="walkLine" size={15} />
            <span class="view-switch-label">{t("nav.walkMode")}</span>
          </button>
        </div>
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
      {!compactSocial && data.value && !selBuilding.value && (
        <button
          type="button"
          id="social-toggle"
          class={`btn topbar-social-btn${sidebarOpen.value ? " is-open" : ""}`}
          aria-expanded={sidebarOpen.value}
          aria-controls="social-sidebar"
          aria-label={unread > 0 ? `${t(sidebarOpen.value ? "social.close" : "social.open")}, ${tn("social.unread", unread)}` : t(sidebarOpen.value ? "social.close" : "social.open")}
          onClick={() => {
            const next = !sidebarOpen.value;
            if (next && panel.value === "time") panel.value = "none";
            sidebarOpen.value = next;
          }}
        >
          <Icon name="users" size={15} />
          <span>{t("social.short")}</span>
          <UnreadBadge count={unread} />
        </button>
      )}
      {/* In Street Walk the settings are on the Esc menu's Settings page: no gear where Esc opens it, and on a
          phone, which has no Esc, the gear opens that page. */}
      {!(walkMode && !isLite()) && (
      <button
        type="button"
        id="settings-button"
        class={`btn square topbar-settings-btn${settingsOpen.value ? " is-open" : ""}${preview ? " is-preview" : ""}`}
        aria-expanded={walkMode ? walkMenu.value === "settings" : settingsOpen.value}
        aria-controls={walkMode ? "walk-menu" : "settings-menu"}
        aria-label={t("nav.settings")}
        title={t("nav.settings")}
        onClick={() => {
          if (walkMode) {
            walkMenu.value = "settings";
            return;
          }
          if (!settingsOpen.value && panel.value === "time") panel.value = "none";
          settingsOpen.value = !settingsOpen.value;
        }}
      >
        <Icon name="settings" size={17} />
      </button>
      )}
    </header>
  );
}
