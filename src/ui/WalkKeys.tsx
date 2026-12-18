// The keys Street Walk answers to, for each way of getting about: shown as a card while riding,
// previewed beside a parked ride, and listed in full on the menu's Controls tab (WalkMenu.tsx).
// They are the keys startWalkerKeys (src/app/walker.ts) handles and no others.
import { t } from "../app/i18n.ts";
import type { Ride } from "../scene/walkers.ts";

/** One line of the card: the keys, and what they do (a walkHud.keys entry). */
export interface KeyRow {
  keys: string[];
  does: string;
  /** Climbing or coming down, which only the drone and the Exo-Suit do: drawn in the accent. */
  air?: boolean;
}

const MOVE: KeyRow = { keys: ["W", "S"], does: "move" };
const TURN: KeyRow = { keys: ["A", "D"], does: "turn" };
const UP: KeyRow = { keys: ["Space", "E"], does: "ascend", air: true };
const DOWN: KeyRow = { keys: ["Q", "C"], does: "descend", air: true };

/** The keys for each way of getting about, the most needed first. */
export const RIDE_KEYS: Record<Ride, KeyRow[]> = {
  walk: [MOVE, TURN, { keys: ["Shift"], does: "run" }, { keys: ["F"], does: "board" }, { keys: ["V"], does: "view" }, { keys: ["H"], does: "hud" }, { keys: ["Esc"], does: "menu" }],
  scooter: [{ keys: ["W"], does: "drive" }, { keys: ["S"], does: "reverse" }, { keys: ["A", "D"], does: "steer" }, { keys: ["Shift"], does: "boost" }, { keys: ["F"], does: "exit" }],
  car: [{ keys: ["W"], does: "drive" }, { keys: ["S"], does: "reverse" }, { keys: ["A", "D"], does: "steer" }, { keys: ["Shift"], does: "boost" }, { keys: ["F"], does: "exit" }],
  mecha: [UP, DOWN, MOVE, TURN, { keys: ["Shift"], does: "boost" }, { keys: ["F"], does: "exit" }],
  fly: [UP, DOWN, { keys: ["W", "S"], does: "fly" }, TURN, { keys: ["Shift"], does: "boost" }, { keys: ["F"], does: "land" }],
};

/** What the keys are called on the card: the arrows beside W A S D, Space as a word. */
function keyName(k: string): string {
  return k === "Space" ? t("walkHud.space") : k;
}

/**
 * The keys for a way of getting about, as a row of key caps and words; `only` keeps the first few, and
 * `skipF` leaves out F where the pill beside them already names it.
 */
export function KeyList({ ride, only, id, skipF }: { ride: Ride; only?: number; id?: string; skipF?: boolean }) {
  const all = skipF ? RIDE_KEYS[ride].filter((r) => !r.keys.includes("F")) : RIDE_KEYS[ride];
  const rows = only ? all.slice(0, only) : all;
  return (
    <ul class="walk-keys" id={id}>
      {rows.map((row) => (
        <li key={row.does} class={row.air ? "is-air" : undefined} data-does={row.does}>
          <span class="walk-keys-caps">
            {row.keys.flatMap((k, i) => [
              ...(i > 0 ? [<span key={`or${i}`} class="walk-keys-or">/</span>] : []),
              <kbd key={k}>{keyName(k)}</kbd>,
            ])}
          </span>
          <span class="walk-keys-does">{t(`walkHud.keys.${row.does}`)}</span>
        </li>
      ))}
    </ul>
  );
}
