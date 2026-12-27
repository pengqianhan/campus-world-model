import { signal } from "@preact/signals";
import { Component } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { gameMenu, gameOn, gameOver, gameView, loadGame } from "../app/gameState.ts";
import { formatDate, t } from "../app/i18n.ts";
import { data, openBuilding, selBuilding, shown, timeMode } from "../app/state.ts";
import { formatMinutes } from "../shared/time.ts";
import {
  CLICK_SPEED,
  ENTER_REACH,
  MY_WALKER,
  PACE,
  paceOf,
  boardOrExitCampusRide,
  hudHidden,
  legacyGameRequested,
  nearbyCampusRide,
  rideAs,
  run,
  setView,
  steerByHand,
  stickByHand,
  stickSteers,
  stopWalking,
  teleportWalkerTo,
  walkBuildingChoice,
  walkDestinationFar,
  walkerCarKind,
  walkerGauge,
  walkerMenuOpen,
  walkerMechaStyle,
  walkerOn,
  walkerRide,
  walkerStatus,
  walkerView,
  wanderingNow,
  lookFree,
  lookLocked,
} from "../app/walker.ts";
import { lookAvailable, requestLook } from "../app/mouseLook.ts";
import type { Ride, SocialCarKind } from "../scene/rides.ts";
import { stripOpen } from "./CampusStatus.tsx";
import { Icon } from "./common.tsx";
import { KeyList } from "./WalkKeys.tsx";
import { WalkMinimap } from "./WalkMinimap.tsx";
import { isLite } from "./SceneHost.tsx";
import { useCompactSocialBar } from "./SocialSidebar.tsx";

/** Legacy Study Quest / GTA open-world mode is opt-in via ?game=1 so default Walk stays clean & social. */
function wantLegacyGame(): boolean {
  return typeof window !== "undefined" && new URLSearchParams(window.location.search).get("game") === "1";
}

const RIDE_ICON: Record<Exclude<Ride, "walk">, string> = {
  scooter: "scooter",
  car: "car",
  mecha: "mecha",
  fly: "drone",
};

function vehicleLabel(ride: Exclude<Ride, "walk">, carKind: SocialCarKind | undefined, styleIdx: number): string {
  if (ride === "car") return t(`ride.car_${carKind ?? "sports"}`);
  if (ride === "mecha") return `${t(`ride.mecha_${styleIdx}`)} ${t("ride.mecha")}`;
  if (ride === "fly") return t("ride.dronePad");
  return t("ride.scooter");
}

/**
 * The F-key pill to board a parked ride nearby, or to step off the current one, with the ride's keys under it:
 * a few of them beside a parked ride, as a preview, and all of them while riding. On a touch screen, where
 * there are no keys, the drone and the Exo-Suit get buttons to climb and come down instead.
 */
function rideBar(id: string, kind: "board" | "exit", vehicle: Exclude<Ride, "walk">, label: string, touch: boolean) {
  const air = vehicle === "fly" || vehicle === "mecha";
  return (
    <div class={`campus-ride-bar is-${kind}`}>
      {!touch && (
        <div class={`hud-card campus-ride-keys ${kind === "board" ? "is-preview" : ""}`} id={`${id}-keys`}>
          {kind === "board" && <span class="campus-ride-keys-head">{t("walkHud.preview", { vehicle: label })}</span>}
          <KeyList ride={vehicle} only={kind === "board" ? 3 : undefined} skipF />
        </div>
      )}
      {touch && kind === "exit" && air && <ClimbButtons />}
      {touch && kind === "board" && air && <span class="campus-ride-hint">{t("walkHud.touchAir")}</span>}
      <button type="button" id={id} class={`campus-ride-pill is-${kind}`} onClick={() => boardOrExitCampusRide()}>
        <Icon name={RIDE_ICON[vehicle]} size={16} />
        <span>{t(touch && kind === "board" ? "walkHud.boardTouch" : `ride.${kind}Prompt`, { vehicle: label })}</span>
        {!touch && <kbd>F</kbd>}
      </button>
    </div>
  );
}

/** Held, they climb or come down, as Space and Q do on a keyboard. */
function ClimbButtons() {
  const hold = (dir: 1 | -1) => ({
    onPointerDown: (e: PointerEvent) => {
      e.preventDefault();
      try {
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
      } catch {
        // Held all the same while the finger stays on it.
      }
      const pace = PACE[walkerRide.peek()];
      steerHand({ climb: "climb" in pace ? dir * pace.climb : 0 });
    },
    onPointerUp: () => steerHand({ climb: 0 }),
    onPointerCancel: () => steerHand({ climb: 0 }),
    onLostPointerCapture: () => steerHand({ climb: 0 }),
  });
  useEffect(() => () => steerHand({ climb: 0 }), []);
  return (
    <div class="campus-ride-climb" role="group" aria-label={t("walkHud.climbGroup")}>
      <button type="button" id="walk-climb-up" class="campus-ride-climb-btn" aria-label={t("walkHud.keys.ascend")} {...hold(1)}>
        <Icon name="chevronUp" size={18} />
        <span>{t("walkHud.keys.ascend")}</span>
      </button>
      <button type="button" id="walk-climb-down" class="campus-ride-climb-btn" aria-label={t("walkHud.keys.descend")} {...hold(-1)}>
        <Icon name="chevronDown" size={18} />
        <span>{t("walkHud.keys.descend")}</span>
      </button>
    </div>
  );
}

/** How to free the cursor under mouse-look; with it free, the way back. */
function LookHint() {
  if (lookLocked.value) {
    return (
      <p class="hud-card walk-look is-locked" id="walk-look" role="status">
        {t("walkHud.look.locked")}
      </p>
    );
  }
  return (
    <button type="button" class="hud-card hud-btn walk-look" id="walk-look" onClick={() => requestLook()}>
      {t(lookFree.value ? "walkHud.look.free" : "walkHud.look.start")}
    </button>
  );
}

/** Study Quest's panel (GameHud.tsx), loaded with the game the first time it is started. */
const gameHud = signal<typeof import("./GameHud.tsx") | undefined>(undefined);
let launching = false;

/**
 * Loads the game's code and its panel the first time, then starts a game for the visitor's walker,
 * with its title card or at once; false when there is no walker to play with or the code did not come.
 */
async function launchGame(touch: boolean, title: boolean): Promise<boolean> {
  if (launching) return true;
  launching = true;
  try {
    const [game, hud] = await Promise.all([loadGame(), import("./GameHud.tsx")]);
    gameHud.value = hud;
    // The buildings' names wait until the game ends, on every screen: the game's own marks lead the way.
    return game.startGame(MY_WALKER, true, touch, title);
  } catch {
    return false;
  } finally {
    launching = false;
  }
}

/**
 * The game's panel, drawn again only when the screen's kind changes: it follows the game by itself,
 * ten times a second, and is not drawn again with each refresh of the walk's own panels.
 */
class GameHudSlot extends Component<{ touch: boolean; failed: () => void; exit: () => void }> {
  shouldComponentUpdate(next: { touch: boolean }): boolean {
    return next.touch !== this.props.touch;
  }
  // Played again from the debrief: at once, with no title card.
  private again = () => {
    void launchGame(this.props.touch, false).then((ok) => ok || this.props.failed());
  };
  render() {
    const Hud = gameHud.value?.GameHud;
    return Hud ? <Hud touch={this.props.touch} again={this.again} exit={this.props.exit} /> : null;
  }
}
/** The keys the panels name, as a keyboard has them. */
const KEY = { hud: "H" } as const;

/** How far the stick must be pushed, as a share of its reach, before it does anything. */
const DEAD_ZONE = 0.18;
/** Metres a second with the stick pushed all the way up: on foot a run, as Shift gives; on the scooter and flying, flat out. */
const stickTop = (ride: Ride): number => paceOf(ride).fast;
/** Degrees a second with the stick pushed all the way to one side. */
const STICK_TURN = 120;
/** Share of the stick's reach that its knob travels. */
const KNOB_TRAVEL = 0.6;

/** -1 to 1 along one of the stick's axes, without the dead zone. */
function axis(v: number): number {
  const a = Math.abs(v);
  return a <= DEAD_ZONE ? 0 : (Math.sign(v) * (a - DEAD_ZONE)) / (1 - DEAD_ZONE);
}

/**
 * What the thumbs ask for: the stick forward (-1 to 1) and round (-1 to 1), the buttons up and down
 * (metres a second). Each sets its part; the stick's speeds are those of the way it gets about now,
 * so that held through a change of it, the stick goes on at the new pace.
 */
const hand = { forward: 0, turn: 0, climb: 0 };
function steerHand(part: Partial<typeof hand>): void {
  Object.assign(hand, part);
  const ride = walkerRide.peek();
  const f = hand.forward;
  // In the game, on foot: the way it points on the screen, a walk at a little tilt and a run at all of it.
  if (stickSteers()) {
    stickByHand(hand.turn, hand.forward, stickTop(ride));
    return;
  }
  // Squared, so that a little push to the side turns a little and the stick can hold a line.
  steerByHand(f > 0 ? f * stickTop(ride) : f * paceOf(ride).back, hand.turn * Math.abs(hand.turn) * STICK_TURN, hand.climb);
}

/**
 * A thumb stick, as in a game on a phone: pushed up the walker goes on, faster the further it goes;
 * pulled down it goes back; pushed to a side it turns. It steers as the keys do, and like them it
 * stops a walk to a place.
 */
function Stick({ onSteer }: { onSteer: () => void }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLSpanElement>(null);
  const finger = useRef<number | undefined>(undefined);
  // A stick let go of by the page (the walk closed under the thumb) stops the walker.
  useEffect(
    () => () => {
      if (finger.current !== undefined) steerHand({ forward: 0, turn: 0 });
    },
    [],
  );

  const push = (e: PointerEvent) => {
    const r = base.current!.getBoundingClientRect();
    const reach = r.width / 2;
    let x = (e.clientX - r.left - reach) / reach;
    let y = (e.clientY - r.top - reach) / reach;
    const m = Math.hypot(x, y);
    if (m > 1) {
      x /= m;
      y /= m;
    }
    if (knob.current) knob.current.style.transform = `translate(${x * reach * KNOB_TRAVEL}px, ${y * reach * KNOB_TRAVEL}px)`;
    steerHand({ forward: -axis(y), turn: axis(x) });
  };
  const release = (e: PointerEvent) => {
    if (e.pointerId !== finger.current) return;
    finger.current = undefined;
    base.current?.classList.remove("held");
    if (knob.current) knob.current.style.transform = "";
    steerHand({ forward: 0, turn: 0 });
  };

  return (
    <div class="hud-stick-wrap">
      <div
        class="walker-stick"
        id="walker-stick"
        ref={base}
        aria-hidden="true"
        onPointerDown={(e) => {
          if (finger.current !== undefined) return;
          finger.current = e.pointerId;
          // The thumb keeps the stick when it slides off it. A pointer the browser no longer knows cannot be kept.
          try {
            (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
          } catch {
            // Steered all the same, while it stays over the stick.
          }
          base.current?.classList.add("held");
          onSteer();
          push(e);
        }}
        onPointerMove={(e) => {
          if (e.pointerId === finger.current) push(e);
        }}
        onPointerUp={release}
        onPointerCancel={release}
        onLostPointerCapture={release}
      >
        <span class="walker-knob" ref={knob} />
      </div>
      <span class="hud-caption">{t("walker.stick")}</span>
    </div>
  );
}

/**
 * Pixels at the foot of the screen that the open building's dock covers, which the thumb controls
 * stand above; and whether it reaches across to the right-hand thumb too.
 */
function useDock(active: boolean): { lift: number; wide: boolean } {
  const building = selBuilding.value;
  const [dock, setDock] = useState({ lift: 0, wide: false });
  useEffect(() => {
    const el = active && building ? document.querySelector<HTMLElement>(".dock") : null;
    if (!el) {
      setDock({ lift: 0, wide: false });
      return;
    }
    const measure = () => {
      // The dock may have gone between a change of its size and this.
      if (!el.isConnected || !el.parentElement) return;
      const r = el.getBoundingClientRect();
      const app = el.parentElement.getBoundingClientRect();
      setDock({ lift: Math.max(0, Math.round(app.bottom - r.top)), wide: r.right > app.left + app.width * 0.6 });
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(el);
    return () => ro.disconnect();
  }, [building, active]);
  return dock;
}

export function WalkerPanel() {
  const touch = isLite();
  const compactSocial = useCompactSocialBar();
  const [to, setTo] = useState("");
  const [message, setMessage] = useState<string | undefined>(undefined);
  // The walk to a place, wandering, how to steer and that all of it is made up: a menu from the top
  // right, shut as a walk starts on every screen, so that the walk has the view; Go to opens it.
  const more = walkerMenuOpen.value;
  const setMore = (next: boolean) => {
    walkerMenuOpen.value = next;
  };
  const input = useRef<HTMLInputElement>(null);
  const dock = useDock(walkerOn.value);
  const on = walkerOn.value;
  useEffect(() => {
    if (!on) return;
    walkerMenuOpen.value = false;
    setMessage(undefined);
    if (walkerRide.peek() === "fly") rideAs("walk");
    if (walkerView.peek() === "map") setView({ view: "follow", name: MY_WALKER });
    if ((legacyGameRequested.peek() || wantLegacyGame()) && !gameOn.peek()) {
      void launchGame(touch, false).then((ok) => ok || setMessage(t("game.notReady")));
    }
  }, [on, touch]);
  useEffect(() => {
    if (more && !touch) requestAnimationFrame(() => input.current?.focus());
  }, [more, touch]);
  // Going into a building shuts the menu: the building's floors and card take that part of the screen.
  const inside = !!walkerStatus.value?.indoor;
  useEffect(() => {
    if (inside) setMore(false);
  }, [inside]);
  // A change of the way it gets about while the stick is held goes on at the new pace.
  const rideNow = walkerRide.value;
  useEffect(() => {
    if (hand.forward || hand.turn || hand.climb) steerHand({});
  }, [rideNow]);
  if (!walkerOn.value) return null;
  const status = walkerStatus.value;
  const view = walkerView.value;
  const ride = walkerRide.value;
  const hidden = hudHidden.value;
  const wandering = wanderingNow.value.has(MY_WALKER);
  const indoor = !!status?.indoor;
  const clock = shown.value;
  const preview = timeMode.value === "preview";
  const playing = gameOn.value;
  // A full menu over the game (the pause menu, the study record, the debrief) has the screen: the
  // stick and the game's buttons are not shown through it.
  const gameMenuUp = playing && (gameMenu.value !== "none" || gameOver.value);

  const act = async (command: string, args: Record<string, unknown>) => {
    const r = await run(command, { name: MY_WALKER, ...args });
    setMessage(r.error ? String(r.error) : undefined);
  };

  const go = async (e: Event) => {
    e.preventDefault();
    const where = to.trim();
    if (!where) return;
    // The menu shuts, so that the walk can be watched.
    setMore(false);
    const flyingNow = ride === "fly" || (ride === "mecha" && (walkerGauge.peek()?.altitude ?? 0) > 0.35);
    setMessage(t(flyingNow ? "walker.flying" : ride === "scooter" || ride === "car" ? "walker.riding" : "walker.walking"));
    const speed = ride === "walk" ? CLICK_SPEED : PACE[ride].forward;
    const r = await run("walk", { name: MY_WALKER, to: where, speed });
    if (r.error) setMessage(String(r.error));
    else setMessage(r.arrived ? t("walker.arrived", { place: String(r.to) }) : t("walker.stopped"));
  };

  const moves = indoor ? (
    <>
      <button type="button" id="walker-up" onClick={() => act("floor", { to: "up" })}>
        {t("walker.up")}
      </button>
      <button type="button" id="walker-down" onClick={() => act("floor", { to: "down" })}>
        {t("walker.down")}
      </button>
      <button type="button" id="walker-exit" onClick={() => act("exit", {})}>
        {t("walker.exit")}
      </button>
    </>
  ) : ride !== "fly" && !(ride === "mecha" && (walkerGauge.value?.altitude ?? 0) > 0.35) && status?.nearId && (status.nearMetres ?? Infinity) <= ENTER_REACH && (data.value?.buildingById.get(status.nearId)?.floors.length ?? 0) > 0 ? (
    // A building with no floors (the Buildings form) has nothing inside to stand on.
    <button type="button" id="walker-enter" onClick={() => act("enter", {})}>
      {t("walker.enter", { place: status.nearId })}
    </button>
  ) : undefined;

  // The time the view shows: now, or a preview of another time, as the top bar's chip says.
  const label = `${preview ? t("time.preview") : t("time.now")} ${formatDate(clock.date)} ${formatMinutes(clock.minutes)}`;
  const time = (
    <span class={`hud-time ${preview ? "preview" : ""}`} id="walker-time" role="img" aria-label={label} title={label}>
      <span class="hud-time-mode">{preview ? t("time.preview") : t("time.now")}</span>
      {preview && !touch && <span class="hud-time-date">{formatDate(clock.date)}</span>}
      <span class="hud-time-clock">{formatMinutes(clock.minutes)}</span>
    </span>
  );
  // Over the open building's card: the building controls, and on a touch screen the stick.
  const lift = dock.lift ? { "--hud-lift": `${dock.lift + 8}px`, ...(dock.wide ? { "--hud-lift-r": `${dock.lift + 8}px` } : {}) } : undefined;

  return (
    <section
      class={`hud view-${view} ride-${ride} ${touch ? "touch" : ""} ${hidden ? "hud-hidden" : ""} ${indoor ? "hud-indoor" : ""} ${playing ? "playing" : ""} ${gameMenuUp ? "game-menu" : ""}`}
      id="walker-panel"
      aria-label={t("walker.heading")}
      style={lift}
    >
      <header class="hud-corner hud-tl">
        <button type="button" class="hud-card hud-btn" id="walker-close" aria-label={t("walker.closeHint")} title={t("walker.closeHint")} onClick={stopWalking}>
          <Icon name="close" size={16} />
          <span class="hud-label">{t("walker.close")}</span>
        </button>
      </header>

      {!hidden && lookAvailable.value && <LookHint />}

      <div class="hud-corner hud-tr">
        {(playing || hidden || compactSocial) && (
          <div class="hud-card hud-toolbar">
            {playing && (
              <>
                {!touch && (
                  <>
                    {time}
                    <span class="hud-divider" aria-hidden="true" />
                  </>
                )}
                <button
                  type="button"
                  class="hud-tool"
                  id="walker-more"
                  aria-expanded={more}
                  aria-controls="walker-menu"
                  aria-label={t("walker.more")}
                  title={t("walker.more")}
                  onClick={() => setMore(!more)}
                >
                  <Icon name="pin" size={16} />
                  <span class="hud-label">{t("walker.goTo")}</span>
                  <Icon name="chevronDown" size={14} />
                </button>
                <span class="hud-divider" aria-hidden="true" />
              </>
            )}
            <button
              type="button"
              class="hud-tool hud-eye"
              id="walker-hud"
              aria-pressed={hidden}
              aria-label={t(hidden ? "walker.hud.show" : "walker.hud.hide")}
              title={t(hidden ? "walker.hud.show" : "walker.hud.hide")}
              onClick={() => (hudHidden.value = !hidden)}
            >
              <Icon name={hidden ? "eyeOff" : "eye"} size={18} />
              {!touch && <kbd>{KEY.hud}</kbd>}
            </button>
          </div>
        )}
        {playing && (
          <div class="hud-card hud-menu" id="walker-menu" hidden={!more}>
            <form class="walker-go" onSubmit={go}>
              <label class="sr-only" for="walker-to">
                {t("walker.goTo")}
              </label>
              <input id="walker-to" ref={input} value={to} placeholder={t("walker.goToPlaceholder")} onInput={(e) => setTo((e.target as HTMLInputElement).value)} autocomplete="off" />
              <button type="submit" class="btn primary">
                {t("walker.go")}
              </button>
            </form>
            <button
              type="button"
              class={`walker-wander ${wandering ? "on" : ""}`}
              id="walker-wander"
              aria-pressed={wandering}
              onClick={() => {
                if (!wandering) setMore(false);
                void run(wandering ? "stop" : "wander", { name: MY_WALKER });
              }}
            >
              {wandering ? t("walker.wanderStop") : t("walker.wander")}
            </button>
            <p class="walker-keys">{touch ? t("walker.keysTouch") : t("walker.keys")}</p>
            <p class="walker-note">{t("walker.note")}</p>
          </div>
        )}
      </div>

      {playing && <GameHudSlot touch={touch} failed={() => setMessage(t("game.notReady"))} exit={stopWalking} />}
      {touch && playing && !gameMenuUp && (
        <div class="sq-touch-bar" role="group" aria-label={t("game.skills")}>
          <button
            type="button"
            class={`sq-btn ${gameView.value?.gta?.vehicle ? "is-active" : ""}`}
            id="game-touch-vehicle"
            aria-label={t(gameView.value?.gta?.vehicle ? "game.touch.exit" : "game.legend.drive")}
            onPointerDown={(e) => {
              e.preventDefault();
              window.dispatchEvent(new KeyboardEvent("keydown", { key: "f", bubbles: true }));
            }}
          >
            <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
              <path d="M5 11l1.5-4.5A2 2 0 018.4 5h7.2a2 2 0 011.9 1.5L19 11v6a1 1 0 01-1 1h-1a1 1 0 01-1-1v-1H8v1a1 1 0 01-1 1H6a1 1 0 01-1-1v-6zm2.2-1h9.6l-.9-2.8a.6.6 0 00-.6-.4H8.7a.6.6 0 00-.6.4L7.2 10zM7.5 14a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4zm9 0a1.2 1.2 0 100-2.4 1.2 1.2 0 000 2.4z" fill="currentColor" />
            </svg>
          </button>
          <button
            type="button"
            class="sq-btn"
            id="game-touch-pizza"
            aria-label={t("game.touch.slice")}
            onPointerDown={(e) => {
              e.preventDefault();
              window.dispatchEvent(new KeyboardEvent("keydown", { key: "g", bubbles: true }));
            }}
          >
            <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
              <path d="M12 2C7.8 2 4.1 3.7 2 6.5L12 22 22 6.5C19.9 3.7 16.2 2 12 2zm0 3.2c2.8 0 5.3 1 7 2.6l-.9 1.4c-1.5-1.3-3.7-2-6.1-2s-4.6.7-6.1 2L5 7.8c1.7-1.6 4.2-2.6 7-2.6zm-2 6.3a1.5 1.5 0 110 3 1.5 1.5 0 010-3zm4 2a1.3 1.3 0 110 2.6 1.3 1.3 0 010-2.6z" fill="currentColor" />
            </svg>
          </button>
          <button
            type="button"
            class="sq-btn"
            id="game-touch-use"
            aria-label={t("game.touch.interact")}
            onPointerDown={(e) => {
              e.preventDefault();
              void loadGame().then((m) => m.gameInteract());
            }}
          >
            <svg viewBox="0 0 24 24" width={20} height={20} aria-hidden="true">
              <path d="M12 2a5 5 0 00-5 5c0 2.1 1.3 3.9 3.2 4.6V17H8l4 5 4-5h-2.2v-5.4A5 5 0 0017 7a5 5 0 00-5-5zm0 2.5A2.5 2.5 0 119.5 7 2.5 2.5 0 0112 4.5z" fill="currentColor" />
            </svg>
          </button>
        </div>
      )}

      <div class="hud-corner hud-bl">
        {!playing && walkBuildingChoice.value && (
          <div class="walk-building-menu" id="walk-building-menu" role="dialog" aria-label={t("walker.buildingChoice")}>
            <strong>{walkBuildingChoice.value.label}</strong>
            <div class="walk-building-actions">
              <button
                type="button"
                id="walk-building-door"
                class="soc-btn soc-btn-sm soc-btn-primary"
                onClick={() => {
                  const choice = walkBuildingChoice.value;
                  walkBuildingChoice.value = undefined;
                  if (!choice) return;
                  setMessage(t("walker.walking"));
                  void run("walk", { name: MY_WALKER, to: choice.id, speed: CLICK_SPEED }).then((r) => {
                    setMessage(r.error ? String(r.error) : r.arrived ? t("walker.arrived", { place: String(r.to) }) : t("walker.stopped"));
                  });
                }}
              >
                {t("walker.walkToDoor")}
              </button>
              {walkBuildingChoice.value.hasFloors && (
                <button
                  type="button"
                  id="walk-building-floors"
                  class="soc-btn soc-btn-sm"
                  onClick={() => {
                    const choice = walkBuildingChoice.value;
                    walkBuildingChoice.value = undefined;
                    if (!choice) return;
                    if (status?.nearId === choice.id && (status?.nearMetres ?? Infinity) <= ENTER_REACH) {
                      void act("enter", {});
                    } else {
                      stopWalking();
                      openBuilding(choice.id);
                    }
                  }}
                >
                  {t("walker.viewFloors")}
                </button>
              )}
              <button
                type="button"
                class="soc-btn soc-btn-sm soc-btn-ghost"
                onClick={() => (walkBuildingChoice.value = undefined)}
              >
                {t("nav.close")}
              </button>
            </div>
          </div>
        )}
        {!playing && walkDestinationFar.value && (
          <div class="walk-teleport-pill" id="walk-teleport-pill">
            <span>{t("walker.walking")}</span>
            <button
              type="button"
              class="soc-btn soc-btn-sm soc-btn-teal"
              onClick={() => {
                const far = walkDestinationFar.value;
                if (far) teleportWalkerTo(far.at);
              }}
            >
              {t("walker.teleportHere")}
            </button>
          </div>
        )}
        {message && (
          <p class="hud-card hud-message" id="walker-message" role="status">
            {message}
          </p>
        )}
        {touch && playing && !gameMenuUp && <Stick onSteer={() => setMessage(undefined)} />}
        {/* The campus panel, opened over the walk, has the top left on a phone: the minimap gives way. */}
        {!playing && !hidden && !indoor && !stripOpen.value && <WalkMinimap />}
      </div>

      {!playing && !hidden && !indoor && ride === "walk" && nearbyCampusRide.value &&
        rideBar(
          "campus-ride-prompt",
          "board",
          nearbyCampusRide.value.ride,
          vehicleLabel(nearbyCampusRide.value.ride, nearbyCampusRide.value.carKind, nearbyCampusRide.value.styleIdx),
          touch,
        )}

      {!playing && !hidden && !indoor && ride !== "walk" &&
        rideBar("campus-ride-exit", "exit", ride, vehicleLabel(ride, walkerCarKind.value, walkerMechaStyle.value), touch)}

      {moves && !gameMenuUp && (
        <div class="hud-corner hud-moves">
          <div class="walker-moves" role="group" aria-label={t("walker.moves")}>
            {moves}
          </div>
        </div>
      )}
    </section>
  );
}
