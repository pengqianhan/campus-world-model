// The cover over a Street Walk started from the map: the view goes to the walker under it, and it stays
// until the sky, the streets and the buildings near the walker are drawn and nothing is left loading or
// moving, so that the walk opens on the whole picture rather than on buildings still coming in. It gives
// way after a while whatever happens, and Esc or "Go now" lifts it at once. A walk an address or an
// agent starts has no cover (walker.ts, startUrlWalk and window.__walker).
import { useEffect, useState } from "preact/hooks";
import { t } from "../app/i18n.ts";
import { walkLoading, walkViewStage, walkerOn, walkerView } from "../app/walker.ts";
import { Icon } from "./common.tsx";

/** Milliseconds the cover stays at least, so that it does not flash. */
const AT_LEAST = 700;
/** Milliseconds after which it gives way, ready or not. */
const AT_MOST = 15_000;
/** Checks, a tenth of a second apart, that must find nothing loading or moving in a row. */
const STEADY = 5;
/** Milliseconds the cover takes to fade. */
const FADE = 320;

const STEPS = ["place", "look", "buildings", "settle"] as const;

export function WalkLoader() {
  const on = walkLoading.value && walkerOn.value;
  const [stage, setStage] = useState(0);
  const [fading, setFading] = useState(false);
  useEffect(() => {
    if (!on) return;
    setStage(0);
    setFading(false);
    const started = performance.now();
    let steady = 0;
    let done = false;
    let fadeTimer = 0;
    const finish = () => {
      if (done) return;
      done = true;
      setStage(STEPS.length);
      setFading(true);
      fadeTimer = window.setTimeout(() => (walkLoading.value = false), FADE);
    };
    // Timers, not frames: the page's frames are what is being waited for.
    const timer = window.setInterval(() => {
      const now = walkViewStage();
      setStage((was) => Math.max(was, now));
      steady = now === 3 ? steady + 1 : 0;
      const waited = performance.now() - started;
      // Sent back to the map (an agent, a link), there is no walker view to wait for.
      if ((steady >= STEADY && waited >= AT_LEAST) || waited >= AT_MOST || walkerView.peek() === "map") {
        window.clearInterval(timer);
        finish();
      }
    }, 100);
    return () => {
      window.clearInterval(timer);
      window.clearTimeout(fadeTimer);
    };
  }, [on]);
  if (!on) return null;
  const share = Math.min(1, (stage + (stage < STEPS.length ? 0.5 : 0)) / STEPS.length);
  const step = STEPS[Math.min(stage, STEPS.length - 1)]!;
  return (
    <div class={`walk-loader ${fading ? "is-fading" : ""}`} id="walk-loader" role="status" aria-live="polite" aria-busy={!fading}>
      <div class="walk-loader-card">
        <span class="walk-loader-mark" aria-hidden="true">
          <Icon name="walkLine" size={22} />
        </span>
        <span class="walk-loader-title">{t("walkHud.loading.title")}</span>
        <div class="walk-loader-bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(share * 100)}>
          <span style={{ width: `${share * 100}%` }} />
        </div>
        <span class="walk-loader-step">{fading ? t("walkHud.loading.ready") : t(`walkHud.loading.${step}`)}</span>
        <button type="button" class="walk-loader-skip" id="walk-loader-skip" onClick={() => (walkLoading.value = false)}>
          {t("walkHud.loading.skip")}
        </button>
        <span class="walk-loader-note">{t("walkHud.loading.note")}</span>
      </div>
    </div>
  );
}
