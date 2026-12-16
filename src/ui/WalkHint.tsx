// A visitor's first look at a map: a bubble under Street Walk saying what it is for (the maintainer, 2026-12-16).
// It shows once for the whole site, on whichever map is opened first, and goes at the first touch, click or key,
// which it lets through to whatever was meant. It takes no clicks of its own and does not move.
import { useEffect, useState } from "preact/hooks";
import { t } from "../app/i18n.ts";
import { data, selBuilding } from "../app/state.ts";
import { walkerOn } from "../app/walker.ts";

/** The localStorage key under which the site notes that the bubble has been seen, on any of its maps. */
export const WALK_HINT_KEY = "campus.walkHint.v1";

function seen(): boolean {
  try {
    return localStorage.getItem(WALK_HINT_KEY) === "1";
  } catch {
    return true;
  }
}

/** The Street Walk control on screen: the switch in the top bar, or on a phone the button under it. */
function anchor(): DOMRect | null {
  for (const id of ["view-mode-walk", "walk-fab"]) {
    const el = document.getElementById(id);
    const r = el?.getBoundingClientRect();
    if (r && r.width > 0 && r.height > 0) return r;
  }
  return null;
}

export function WalkHint() {
  const [gone, setGone] = useState(seen);
  const [at, setAt] = useState<DOMRect | null>(null);
  const ready = !!data.value && !walkerOn.value && !selBuilding.value;

  useEffect(() => {
    if (gone || !ready) return;
    const place = () => setAt(anchor());
    const dismiss = () => {
      try {
        localStorage.setItem(WALK_HINT_KEY, "1");
      } catch {
        // Storage refused: the bubble goes for this visit only.
      }
      setGone(true);
    };
    const frame = requestAnimationFrame(place);
    window.addEventListener("resize", place);
    document.addEventListener("pointerdown", dismiss, { capture: true, passive: true });
    document.addEventListener("keydown", dismiss, { capture: true });
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener("resize", place);
      document.removeEventListener("pointerdown", dismiss, { capture: true });
      document.removeEventListener("keydown", dismiss, { capture: true });
    };
  }, [gone, ready]);

  // Street Walk opened some other way (a link, the address) counts as seen.
  useEffect(() => {
    if (walkerOn.value && !gone) {
      try {
        localStorage.setItem(WALK_HINT_KEY, "1");
      } catch {
        // as above
      }
      setGone(true);
    }
  }, [walkerOn.value, gone]);

  if (gone || !ready || !at) return null;
  const width = 240;
  const centre = at.left + at.width / 2;
  const left = Math.max(8, Math.min(window.innerWidth - width - 8, centre - width / 2));
  return (
    <div class="walk-hint" id="walk-hint" role="status" style={{ top: `${at.bottom + 10}px`, left: `${left}px`, width: `${width}px`, "--arrow": `${centre - left}px` }}>
      {t("walkHint.text")}
    </div>
  );
}
