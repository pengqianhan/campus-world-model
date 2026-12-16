// About, at the site's /about/ (scripts/lib/picker.ts): the maintainer moved it there from each school's page on
// 2026-11-10 and cut it short on 2026-12-16. Each school has a section of its own, in its own words (its overlay
// laid over src/i18n/locales/en.json), made from the files its site publishes: the unofficial notice, every source
// with its link and licence and the credits they ask for, and why each absent layer is absent. Static HTML: no script.
import fs from "node:fs";
import path from "node:path";
import type { Words } from "../../src/shared/school.ts";
import { type Building, type Layer, type Meta, buildingCode } from "../../src/shared/types.ts";
import { lookupWords } from "../../src/shared/words.ts";

/** What a school's About is made from, besides its words. */
export interface SchoolAbout {
  meta: Meta;
  /** Whether the school's timetable is loaded (its schedule.json), and the date of its snapshot. */
  schedule: { available: boolean; snapshotDate?: string };
  /** The height of a storey on its map (campus.json). */
  floorHeight: number;
  /** True when none of its buildings has a code: its buildings come from OpenStreetMap with no ref, as VUW's do. */
  noCodes: boolean;
  /** Its buildings drawn in detail and those measured, each "<code> <name>", and the other sources that measure some. */
  landmarks: { detailed: string[]; measured: string[]; credits: { credit: string; buildings: string[] }[] };
}

/** The layers in the order the site names them when they are absent (ABSENT_ORDER of src/ui/common.tsx). */
const ABSENT_ORDER: Layer[] = ["indoor", "timetable", "calendar", "subjects"];

/** The layers a school's data says it cannot show (Meta.layers). The University of Auckland gives none. */
export function absentLayers(meta: Meta): Layer[] {
  const layers = meta.layers ?? {};
  return ABSENT_ORDER.filter((layer) => layers[layer] && layers[layer] !== "usable");
}

const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, "utf8")) as T;

/** A building as About names it: its code and, unless its name only repeats the number, its name. */
function named(byId: Map<string, Building>, id: string): string {
  const b = byId.get(id);
  const name = b ? (b.name as Record<string, string>).en ?? Object.values(b.name)[0] ?? "" : "";
  return [id, /^Building \d/.test(name) ? "" : name].filter(Boolean).join(" ");
}

/**
 * A school's About inputs, from the folder its site publishes its data in (`<site>/<id>/data`, or
 * public/data/<id> before a build) and, for its landmarks, the repository's landmarks/ folder: the
 * placements that say `site: true` and the measured massings' data files, each of this school (a
 * placement without `school` is the University of Auckland's), as src/app/landmarks.ts finds them.
 */
export function loadSchoolAbout(root: string, dataDir: string, id: string): SchoolAbout {
  const meta = readJson<Meta>(path.join(dataDir, "meta.json"));
  const schedule = readJson<{ available: boolean; snapshotDate?: string }>(path.join(dataDir, "schedule.json"));
  const campus = readJson<{ floorHeight: number; buildings: Building[] }>(path.join(dataDir, "campus.json"));
  const byId = new Map(campus.buildings.map((b) => [b.id, b]));
  const dir = path.join(root, "landmarks");
  type Placement = { site?: boolean; school?: string; building: string; also?: string[]; credit?: string };
  const placed = fs
    .readdirSync(dir)
    .filter((name) => fs.existsSync(path.join(dir, name, "placement.json")))
    .sort()
    .map((name) => readJson<Placement>(path.join(dir, name, "placement.json")))
    .filter((p) => p.site === true && (p.school ?? "uoa") === id);
  const buildingsOf = (p: Placement) => [p.building, ...(p.also ?? [])];
  const measuredDir = path.join(dir, "measured", "buildings");
  const measured = (fs.existsSync(measuredDir) ? fs.readdirSync(measuredDir) : [])
    .filter((f) => f.endsWith(".json"))
    .map((f) => readJson<{ place: { school?: string; building: string } }>(path.join(measuredDir, f)).place)
    .filter((p) => (p.school ?? "uoa") === id)
    .map((p) => p.building)
    .sort((a, b) => (`measured/${a}` < `measured/${b}` ? -1 : 1));
  const credits = [...new Set(placed.map((p) => p.credit).filter((c): c is string => !!c))].map((credit) => ({
    credit,
    buildings: placed.filter((p) => p.credit === credit).flatMap(buildingsOf).map((b) => named(byId, b)),
  }));
  return {
    meta,
    schedule: { available: schedule.available, snapshotDate: schedule.snapshotDate },
    floorHeight: campus.floorHeight,
    noCodes: campus.buildings.length > 0 && campus.buildings.every((b) => !buildingCode(b)),
    landmarks: { detailed: placed.flatMap(buildingsOf).map((b) => named(byId, b)), measured: measured.map((b) => named(byId, b)), credits },
  };
}

/** Text made safe for HTML, in an element or in a quoted attribute. */
const e = (text: string) => text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");

/** The text of a key, which must exist, with each {name} filled in. */
function word(words: Words, key: string, params: Record<string, string | number> = {}): string {
  const text = lookupWords(words, key);
  if (text === undefined) throw new Error(`src/i18n/locales/en.json has no text for "${key}"`);
  return text.replace(/\{(\w+)\}/g, (all, name: string) => (params[name] !== undefined ? String(params[name]) : all));
}

const locale = (words: Words) => lookupWords(words, "_meta.intl") ?? "en-NZ";

/** A date such as 2026-10-13 in long form, "13 October 2026", as About shows it; anything else as it is. */
export function longDate(date: string, words: Words): string {
  const [y, m, d] = date.split("-").map(Number);
  if (!y || !m || !d) return date;
  return new Intl.DateTimeFormat(locale(words), { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

const list = (words: Words, items: string[]) => new Intl.ListFormat(locale(words), { type: "conjunction" }).format(items);
const link = (href: string, text: string) => `<a href="${e(href)}" rel="noopener noreferrer">${e(text)}</a>`;

/** The links of the LiDAR the landmarks are measured from and of LINZ's credit page (src/app/links.ts). */
export interface AboutLinks {
  repo: string;
  landmarkLidar: string;
  linzElevationCredit: string;
}

/**
 * The limit that says why a layer is absent (about.limits.*), keyed by the layer: what the strip's and the building
 * card's "Why?" links open (src/ui/CampusStatus.tsx, src/ui/BuildingView.tsx).
 */
const LAYER_LIMIT: Partial<Record<Layer, string>> = { timetable: "about.limits.timetable", indoor: "about.limits.rooms", calendar: "about.limits.calendar", subjects: "about.limits.subjects" };

/** A sentence ended with one stop, whether or not its text has one. */
const sentence = (text: string) => e(/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/**
 * The sources every school's map names (by name): said once at the top of About, with their licences and
 * OpenStreetMap's credit. `same` holds those that also provide the same thing everywhere (the ground's heights),
 * which a school's section then leaves out; the others (OpenStreetMap, which gives each school its own buildings)
 * stay in each section with what they give it, without their licence.
 */
export function sharedSources(metas: Meta[]): { all: Meta["sources"]; same: Set<string> } {
  const first = metas[0]?.sources ?? [];
  const all = first.filter((s) => metas.every((m) => m.sources.some((x) => x.name === s.name)));
  const same = new Set(all.filter((s) => metas.every((m) => m.sources.find((x) => x.name === s.name)!.provides === s.provides)).map((s) => s.name));
  return { all, same };
}

/** The top of About: the sources every map shares, with their licences, and OpenStreetMap's credit. */
export function sharedAboutHtml(words: Words, shared: { all: Meta["sources"]; same: Set<string> }): string {
  const items = shared.all.map((s) => `<li>${link(s.url, s.name)}${shared.same.has(s.name) ? `: ${sentence(s.provides)}` : ":"} ${sentence(s.licence)}</li>`).join("");
  return [
    `<section class="about-shared" id="shared">`,
    `<h2>${e(word(words, "picker.about.shared"))}</h2>`,
    `<ul class="sources">${items}<li class="osm-attribution">${e(word(words, "about.osm"))} ${link("https://www.openstreetmap.org/copyright", word(words, "about.osmLink"))}</li></ul>`,
    `</section>`,
  ].join("\n");
}

/**
 * One school's About, as an article headed by its site's name, its id the anchor its page links to (/about/#<id>).
 * Since 2026-12-16 (the maintainer) it is short: the school's unofficial notice; its sources, each with its link
 * and licence, and the credits their licences ask for (OpenStreetMap's, LINZ's for the landmarks' heights, and any
 * other a landmark names); and one line for each layer its map does not show, saying why. How the maps are made,
 * their coverage and the rest are on GitHub.
 */
export function schoolAboutHtml(id: string, site: string, words: Words, a: SchoolAbout, links: AboutLinks, shared = { all: [] as Meta["sources"], same: new Set<string>() }): string {
  const isShared = new Set(shared.all.map((s) => s.name));
  const sources = a.meta.sources
    .filter((s) => !shared.same.has(s.name))
    .map((s) => `<li>${link(s.url, s.name)}: ${sentence(s.provides)}${isShared.has(s.name) ? "" : ` ${sentence(s.licence)}`}</li>`)
    .join("");
  const L = a.landmarks;
  const landmarkCredits =
    L.detailed.length + L.measured.length > 0
      ? `<li class="landmark-lidar">${link(links.landmarkLidar, word(words, "about.landmarksLidar"))} · ${link(links.linzElevationCredit, word(words, "about.landmarksCredit"))}</li>` +
        L.credits.map((x) => `<li class="landmark-credit">${e(word(words, "about.landmarksOtherSource", { buildings: list(words, x.buildings), credit: x.credit }))}</li>`).join("")
      : "";
  // Each absent layer, and the timetable where none is loaded though the school has one (the University of
  // Auckland's, until its class times are published): the reason a map's "Why?" beside "no class times" opens.
  const absent = absentLayers(a.meta);
  const lines = absent.map((layer) => `<li data-layer="${layer}">${e(word(words, LAYER_LIMIT[layer]!))}</li>`);
  if (!a.schedule.available && !absent.includes("timetable")) lines.unshift(`<li>${e(word(words, "about.limits.timetable"))}</li>`);
  const missing = lines.length ? `<h3>${e(word(words, "picker.about.missing"))}</h3><ul class="limits">${lines.join("")}</ul>` : "";
  return [
    `<article class="about-school" id="${e(id)}" data-school="${e(id)}">`,
    `<h2>${e(site)}</h2>`,
    `<h3>${e(word(words, "picker.about.sources"))}</h3>`,
    `<ul class="sources">${sources}${landmarkCredits}</ul>`,
    missing,
    `</article>`,
  ].filter(Boolean).join("\n");
}
