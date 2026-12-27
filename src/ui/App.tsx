// Page layout and the pieces that are always present.
import "./social.css";
import { effect } from "@preact/signals";
import { useEffect } from "preact/hooks";
import { t } from "../app/i18n.ts";
import { ABOUT_HREF } from "./common.tsx";
import { data, goHome, loadError, marker, night, panel, selBuilding, selRoom, webglFailed } from "../app/state.ts";
import { startMouseLook } from "../app/mouseLook.ts";
import { cancelPlacement, connectModalOpen, placementMode, sidebarOpen, studioOpen } from "../app/social.ts";
import { AgentConnectModal } from "./AgentConnectModal.tsx";
import { StatusPanel, stripOpen } from "./CampusStatus.tsx";
import { BuildingView } from "./BuildingView.tsx";
import { IdentityCapsule } from "./IdentityCapsule.tsx";
import { IdentityWizard } from "./IdentityWizard.tsx";
import { RoomNotice } from "./RoomNotice.tsx";
import { SceneHost } from "./SceneHost.tsx";
import { SearchPanel } from "./SearchPanel.tsx";
import { SettingsPopover } from "./SettingsPopover.tsx";
import { SocialSidebar } from "./SocialSidebar.tsx";
import { TimePanel } from "./TimePanel.tsx";
import { TopBar, WalkFab } from "./TopBar.tsx";
import { WalkHint } from "./WalkHint.tsx";
import { WalkerPanel } from "./WalkerPanel.tsx";
import { WalkMenu } from "./WalkMenu.tsx";
import { WalkLoader } from "./WalkLoader.tsx";
import { hudHidden, startWalkerKeys, walkLoading, walkMenu, walkerMenuOpen, walkerOn, walkerView } from "../app/walker.ts";
import { gameMenu, gameOn, gamePlaying, setMenu, togglePause } from "../app/gameState.ts";

/** Bottom left: the visitor's own capsule (the campus moved up beside the site name). */
function CampusDock({ showCapsule }: { showCapsule: boolean }) {
  if (!showCapsule || selBuilding.value) return null;
  return (
    <div class="campus-dock">
      <IdentityCapsule />
    </div>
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
          // Esc shuts what is open over the walk first: a dialog, the cover, a menu, a panel.
          if (connectModalOpen.value) {
            connectModalOpen.value = false;
            return;
          }
          if (studioOpen.value) {
            studioOpen.value = false;
            return;
          }
          if (placementMode.value.active) {
            cancelPlacement();
            return;
          }
          // Then it opens the Street Walk menu and shuts it again (WalkMenu.tsx); the way back to the map is on it.
          if (walkMenu.value) {
            walkMenu.value = undefined;
            return;
          }
          if (walkLoading.value) {
            walkLoading.value = false;
            return;
          }
          if (walkerMenuOpen.value) {
            walkerMenuOpen.value = false;
            return;
          }
          if (stripOpen.value) {
            stripOpen.value = false;
            return;
          }
          if (panel.value !== "none") {
            panel.value = "none";
            return;
          }
          walkMenu.value = "map";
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
    const stopLook = startMouseLook();
    // Opening a building or starting a walk shuts the campus panel; it opens again from the capsule.
    const stopStrip = effect(() => {
      if (selBuilding.value || walkerOn.value) stripOpen.value = false;
    });
    return () => {
      stopStrip();
      stopKeys();
      stopLook();
      window.removeEventListener("keydown", onKey);
    };
  }, []);

  const loaded = !!data.value;
  const dark = night.value > 0.5;
  const gaming = gameOn.value;
  return (
    <div
      class={`app ${selBuilding.value ? "in-building" : "in-campus"} ${dark ? "is-night" : "is-day"} panel-${panel.value} ${walkerOn.value ? `walking walker-${walkerView.value}` : ""} ${gaming ? "gaming" : ""} ${sidebarOpen.value && !gaming ? "has-social-sidebar" : ""} ${stripOpen.value ? "has-status-open" : ""} ${walkerOn.value && hudHidden.value ? "hud-is-hidden" : ""} ${walkerOn.value && walkMenu.value && !gaming ? `walk-menu-on-${walkMenu.value}` : ""}`}
      data-social-theme={dark ? "dark" : "light"}
    >
      <SceneHost />
      {!gaming && <TopBar />}
      {!gaming && <WalkFab />}
      {!gaming && <WalkHint />}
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
      {!gaming && <StatusPanel />}
      <CampusDock showCapsule={!gaming} />
      <BuildingView />
      {panel.value === "search" && !gaming && <SearchPanel />}
      {panel.value === "time" && !gaming && <TimePanel />}
      <WalkerPanel />
      {!gaming && <WalkMenu />}
      {!gaming && <WalkLoader />}
      <RoomNotice />
      {!gaming && <SocialSidebar />}
      {!gaming && <IdentityWizard />}
      {!gaming && <AgentConnectModal />}
      {!gaming && <SettingsPopover />}
      <Attribution />
    </div>
  );
}
