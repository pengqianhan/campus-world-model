// Where people meet on each school's map (docs/schools/DESIGN.md, section 12, item 4): the
// places a visitor and an Agent can be sent to by name, which of them are hotspots, where a new
// figure starts, and where Street Walk starts. Each school's own list is data only, in
// src/schools/<id>/social.ts, so that the app, the local Venue server (scripts/venue/server.ts) and
// the Venue worker (cloudflare/venue-worker) all read the same list without the `@school` alias.
import type { Pt } from "./geo.ts";
import aut from "../schools/aut/social.ts";
import lincoln from "../schools/lincoln/social.ts";
import massey from "../schools/massey/social.ts";
import nju from "../schools/nju/social.ts";
import otago from "../schools/otago/social.ts";
import uc from "../schools/uc/social.ts";
import uoa from "../schools/uoa/social.ts";
import vuw from "../schools/vuw/social.ts";
import waikato from "../schools/waikato/social.ts";

/** What a place is for: a library, a student centre, open ground, or something else worth walking to. */
export type SocialPlaceKind = "library" | "student-centre" | "open-space" | "other";

/** A place a figure can be sent to by its name, in metres east and north in the school's map frame. */
export interface SocialPlace {
  /** The name an Agent gives to walk there (walk_to, join's `near`), as the source writes it. */
  name: string;
  kind: SocialPlaceKind;
  /** Where to stand: open ground beside the place, never inside a building's outline. */
  at: Pt;
  /** Which way a figure there faces, radians clockwise from north. */
  heading: number;
  /** The record the name comes from: an OpenStreetMap element (way/123) or a building id in campus.json. */
  source: string;
  /** Whether the app offers it as a hotspot, in the order the list gives. */
  hotspot?: boolean;
  /** The interface words' key for its label, where the site has words for it. */
  labelKey?: string;
}

/** A school's social places. */
export interface SchoolSocial {
  /** The campus the map opens on, where every place lies. */
  campus: string;
  /** The name of the place a figure starts at when nothing else is asked: the library where the source names one. */
  spawn: string;
  places: readonly SocialPlace[];
  /** Where Street Walk starts on the campus the map opens on, what it faces, and the view's pitch (walker.ts). */
  walkStart: { at: Pt; facing: Pt; pitch?: number };
}

const BY_SCHOOL: Readonly<Record<string, SchoolSocial>> = { uoa, aut, vuw, otago, uc, massey, waikato, lincoln, nju };

/** The schools that have social places. */
export const SOCIAL_SCHOOLS: readonly string[] = Object.keys(BY_SCHOOL);

/** A school's social places, or undefined for a school without any. */
export function socialOf(school: string): SchoolSocial | undefined {
  return BY_SCHOOL[school];
}

/** A school's places by name, for the Venue's landmarks: empty for a school without any. */
export function landmarksOf(school: string): Readonly<Record<string, Pt>> {
  return Object.fromEntries((BY_SCHOOL[school]?.places ?? []).map((p) => [p.name, [p.at[0], p.at[1]] as Pt]));
}

/** Where a figure starts on a school's map with nothing else asked: its spawn place, or the frame's origin. */
export function spawnOf(school: string): Pt {
  const s = BY_SCHOOL[school];
  const p = s?.places.find((x) => x.name === s.spawn);
  return p ? [p.at[0], p.at[1]] : [0, 0];
}
