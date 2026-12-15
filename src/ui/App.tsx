// Page layout and the pieces that are always present.
import "./social.css";
import { effect, signal } from "@preact/signals";
import { useEffect, useRef } from "preact/hooks";
import { intlLocale, pick, t, tn } from "../app/i18n.ts";
import { ABOUT_HREF, HOME_HREF, Icon, absentLayers, campusName, noCodes, noIndoor } from "./common.tsx";
import { busyBuildings, data, goHome, loadError, marker, night, panel, selBuilding, selCampus, selRoom, sessionsNow, webglFailed } from "../app/state.ts";
import { sidebarOpen } from "../app/social.ts";
import { AgentConnectModal } from "./AgentConnectModal.tsx";
import { BuildingView } from "./BuildingView.tsx";
import { IdentityCapsule } from "./IdentityCapsule.tsx";
import { IdentityWizard } from "./IdentityWizard.tsx";
import { SceneHost } from "./SceneHost.tsx";
import { SearchPanel } from "./SearchPanel.tsx";
import { SettingsPopover } from "./SettingsPopover.tsx";
import { SocialSidebar } from "./SocialSidebar.tsx";
import { TimePanel, notTeachingReason, previewTeachingDay } from "./TimePanel.tsx";
import { TopBar, statusLine } from "./TopBar.tsx";
import { WalkerPanel } from "./WalkerPanel.tsx";
import { hudHidden, startWalkerKeys, stopWalking, walkerMenuOpen, walkerOn, walkerView } from "../app/walker.ts";
import { gameMenu, gameOn, gamePlaying, setMenu, togglePause } from "../app/gameState.ts";

/** Whether the campus panel is open. It starts shut, as a small button, so the map has the screen. */
const stripOpen = signal(false);

/** Opens a campus from the panel, which then shuts so the map can be seen. */
function chooseCampus(id: string): void {
  stripOpen.value = false;
  goHome(id);
}

/**
 * Campus-level summary: where we are in the academic year and what is timetabled right now, with
 * the campuses. Shut, it is a button with the campus's name, and the walk is
 * a button beside it.
 */
function StatusStrip({ showCapsule }: { showCapsule: boolean }) {
  const show = useRef<HTMLButtonElement>(null);
  const hide = useRef<HTMLButtonElement>(null);
  const open = stripOpen.value;
  const was = useRef(open);
  // Focus goes with the panel, for whoever is using the keyboard: into it, and back to its button.
  useEffect(() => {
    if (was.current === open) return;
    was.current = open;
    (open ? hide : show).current?.focus();
  }, [open]);
  const d = data.value;
  if (!d || selBuilding.value || walkerOn.value) {
    return showCapsule && !selBuilding.value ? (
      <div class="campus-dock">
        <IdentityCapsule />
      </div>
    ) : null;
  }
  const reason = notTeachingReason();
  const count = sessionsNow.value.length;
  // Campuses in areas of their own, away from the centre.
  const remote = d.campus.campuses.filter((c) => c.onMap && c.area);
  // The layers the school's data says are absent, one line for each kind of verdict; About says why.
  const absent = absentLayers(d);
  const list = new Intl.ListFormat(intlLocale(), { type: "conjunction" });
  const absentLines = (["needs-permission", "not-published"] as const)
    .map((verdict) => ({ verdict, layers: absent.filter((a) => a.verdict === verdict).map((a) => t(`status.layer.${a.layer}`)) }))
    .filter((g) => g.layers.length > 0);
  return (
    <>
      {!open && (
        <div class="campus-dock">
          <button
            type="button"
            class="status-toggle"
            id="status-toggle"
            ref={show}
            aria-expanded="false"
            aria-controls="status-strip"
            aria-label={t(noIndoor(d) ? "status.showBuildings" : "status.show", { campus: campusName(d, selCampus.value) })}
            title={t(noIndoor(d) ? "status.showBuildings" : "status.show", { campus: campusName(d, selCampus.value) })}
            onClick={() => (stripOpen.value = true)}
          >
            <Icon name="pin" size={16} />
            <span class="status-toggle-name">{campusName(d, selCampus.value)}</span>
            {count > 0 && <i class="status-toggle-count">{count}</i>}
            <Icon name="chevronUp" size={16} />
          </button>
          {showCapsule && <IdentityCapsule />}
        </div>
      )}
      <section class="status" id="status-strip" aria-live="polite" hidden={!open}>
        <div class="status-top">
          <p class="status-term">{statusLine()}</p>
          <button
            type="button"
            class="btn ghost status-hide"
            id="status-hide"
            ref={hide}
            aria-expanded="true"
            aria-controls="status-strip"
            aria-label={t("status.hide")}
            title={t("status.hide")}
            onClick={() => (stripOpen.value = false)}
          >
            <Icon name="chevronDown" />
          </button>
        </div>
        {absentLines.length > 0 ? (
          <p class="status-detail" id="status-absent">
            {absentLines.map((g) => (
              <span data-verdict={g.verdict}>{t(`status.absent.${g.verdict}`, { layers: list.format(g.layers) })} </span>
            ))}
            <a class="link" href={ABOUT_HREF}>
              {t("status.why")}
            </a>
          </p>
        ) : !d.schedule.available ? (
          <p class="status-detail">
            {t("status.noTimetable")}{" "}
            <a class="link" href={ABOUT_HREF}>
              {t("status.why")}
            </a>
          </p>
        ) : reason ? (
          <p class="status-detail">
            {reason}{" "}
            <button type="button" class="link" onClick={previewTeachingDay}>
              {t("time.jumpToTeaching")}
            </button>
          </p>
        ) : count === 0 ? (
          <p class="status-detail">{t("status.noneNow")}</p>
        ) : (
          <p class="status-detail">
            {tn("status.classes", count)} · {tn("status.buildings", busyBuildings.value.size)}
          </p>
        )}
        <p class="status-hint">{noIndoor(d) ? t(noCodes(d) ? "status.hintBuildingsNames" : "status.hintBuildings") : t("status.hintCampus")}</p>
        <div class="campus-tabs" role="group" aria-label={t("campus.label")}>
          {d.campus.campuses
            .filter((c) => c.onMap && !c.area)
            .map((c) => (
              <button type="button" class={c.id === selCampus.value ? "on" : ""} aria-pressed={c.id === selCampus.value} data-campus={c.id} onClick={() => chooseCampus(c.id)}>
                {pick(c.name)}
              </button>
            ))}
          {remote.length > 0 && (
            <label class={`campus-more ${remote.some((c) => c.id === selCampus.value) ? "on" : ""}`}>
              <span class="sr-only">{t("campus.more")}</span>
              <select
                id="campus-more"
                value={remote.some((c) => c.id === selCampus.value) ? selCampus.value : ""}
                onChange={(e) => {
                  const v = (e.target as HTMLSelectElement).value;
                  if (v) chooseCampus(v);
                }}
              >
                <option value="">{t("campus.more")}</option>
                {remote.map((c) => (
                  <option value={c.id}>{pick(c.name)}</option>
                ))}
              </select>
            </label>
          )}
          <a class="campus-home" id="all-schools" href={HOME_HREF} title={t("campus.allSchoolsTitle")}>
            {t("campus.allSchools")}
          </a>
        </div>
      </section>
    </>
  );
}

function Attribution() {
  return (
    <a class="attribution" id="attribution" href={ABOUT_HREF} title={t("attribution.open")}>
      {t("attribution.short")}
    </a>
  );
}

export function App() {
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const typing = !!target && (target.tagName === "INPUT" || target.tagName === "SELECT" || target.tagName === "TEXTAREA");
      if (e.key === "Escape") {
        // In Play mode Esc pauses the game (or closes a menu over it); while the game chunk is
        // still loading, Esc returns straight to the campus map.
        if (walkerOn.value) {
          if (typing) return;
          if (gameOn.value) {
            if (gamePlaying.value) {
              if (gameMenu.value !== "none") setMenu("none");
              else togglePause();
            }
            return;
          }
          if (walkerMenuOpen.value) {
            walkerMenuOpen.value = false;
            return;
          }
          stopWalking();
        } else if (panel.value !== "none") panel.value = "none";
        else if (stripOpen.value) stripOpen.value = false;
        else if (selRoom.value) {
          selRoom.value = undefined;
          marker.value = undefined;
        } else if (selBuilding.value) goHome();
      } else if (e.key === "/" && !typing && !e.ctrlKey && !e.metaKey && !walkerOn.value) {
        e.preventDefault();
        panel.value = "search";
      }
    };
    window.addEventListener("keydown", onKey);
    const stopKeys = startWalkerKeys();
    // Opening a building or taking a walk leaves the campus view; back there, the panel starts shut again.
    const stopStrip = effect(() => {
      if (selBuilding.value || walkerOn.value) stripOpen.value = false;
    });
    return () => {
      stopStrip();
      stopKeys();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const loaded = !!data.value;
  const dark = night.value > 0.5;
  const gaming = gameOn.value;
  return (
    <div
      class={`app ${selBuilding.value ? "in-building" : "in-campus"} ${dark ? "is-night" : "is-day"} panel-${panel.value} ${walkerOn.value ? `walking walker-${walkerView.value}` : ""} ${gaming ? "gaming" : ""} ${sidebarOpen.value && !gaming ? "has-social-sidebar" : ""} ${stripOpen.value ? "has-status-open" : ""} ${walkerOn.value && hudHidden.value ? "hud-is-hidden" : ""}`}
      data-social-theme={dark ? "dark" : "light"}
    >
      <SceneHost />
      {!gaming && <TopBar />}
      {!loaded && (
        <div class="splash" role="status">
          {loadError.value ? t("app.loadError") : t("app.loading")}
        </div>
      )}
      {webglFailed.value && (
        <div class="notice" role="alert" id="webgl-notice">
          {t("app.noWebgl")}
        </div>
      )}
      <StatusStrip showCapsule={!gaming} />
      <BuildingView />
      {panel.value === "search" && !gaming && <SearchPanel />}
      {panel.value === "time" && !gaming && <TimePanel />}
      <WalkerPanel />
      {!gaming && <SocialSidebar />}
      {!gaming && <IdentityWizard />}
      {!gaming && <AgentConnectModal />}
      {!gaming && <SettingsPopover />}
      <Attribution />
    </div>
  );
}
