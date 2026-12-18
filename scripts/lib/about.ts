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

/** The licences About names, each linked to its text, as CC BY asks ("a URI or hyperlink to the licence"). */
export const LICENCE_LINKS = {
  odbl: "https://opendatacommons.org/licenses/odbl/1-0/",
  ccBy3Nz: "https://creativecommons.org/licenses/by/3.0/nz/",
  ccBy4: "https://creativecommons.org/licenses/by/4.0/",
  openMeteo: "https://open-meteo.com/en/licence",
};

/**
 * The limit that says why a layer is absent (about.limits.*), keyed by the layer: what the strip's and the building
 * card's "Why?" links open (src/ui/CampusStatus.tsx, src/ui/BuildingView.tsx).
 */
const LAYER_LIMIT: Partial<Record<Layer, string>> = { timetable: "about.limits.timetable", indoor: "about.limits.rooms", calendar: "about.limits.calendar", subjects: "about.limits.subjects" };

/** A sentence ended with one stop, whether or not its text has one. */
const sentence = (text: string) => e(/[.!?]$/.test(text.trim()) ? text.trim() : `${text.trim()}.`);

/** What About is made from for one school. */
export interface AboutSchool {
  id: string;
  /** Its site's name, "UoA World Model". */
  site: string;
  words: Words;
  about: SchoolAbout;
}

/** Whether a source is the ground's heights, which every map in New Zealand takes from LINZ and About credits once. */
const isTerrain = (s: Meta["sources"][number]) => /Elevation|Terrain/i.test(s.name);
/** Whether a source is OpenStreetMap, which every map uses and About credits once. */
const isOsm = (s: Meta["sources"][number]) => /^OpenStreetMap\b/.test(s.name);

/**
 * The layers a school's map does not show, each with the reason its words give: the layers its data says are
 * absent, and its class times where none are loaded though it has them (the University of Auckland's, until they
 * are published).
 */
export function missingLayers(a: SchoolAbout): Layer[] {
  const absent = absentLayers(a.meta);
  return !a.schedule.available && !absent.includes("timetable") ? ["timetable", ...absent] : absent;
}

/**
 * About's body, under its lead (the maintainer, 2026-12-16: as short as a mature project's About). Its parts:
 * - one line of credits for what every map is built from (OpenStreetMap and LINZ's ground heights, with their
 *   licences and OpenStreetMap's copyright page);
 * - one table, a row a school: its own sources, linked, and the layers its map does not show. The ground's heights
 *   of a school whose tiles hold another source than the first school's (School.terrain) are among its own;
 * - "Why some data is missing": for each school that lacks a layer, a closed <details> with the reason for each and
 *   any other credit its landmarks name. Its contents carry the school's id, the anchor its map's "Why?" and
 *   attribution link to (/about/#<id>), so the browser opens it when the address points there.
 * How the maps are made, coverage and privacy are on GitHub.
 */
export function aboutBodyHtml(schools: AboutSchool[], words: Words, links: AboutLinks): string {
  const terrain = schools[0]?.about.meta.sources.find(isTerrain);
  const lic = (href: string, key: string) => link(href, word(words, `picker.about.licence.${key}`));
  const credits = [
    `<section class="credits" id="shared"><h2>${e(word(words, "picker.about.creditsHeading"))}</h2><ul>`,
    `<li class="osm-attribution">${e(word(words, "picker.about.osmCredit"))} ${link("https://www.openstreetmap.org/copyright", word(words, "about.osmLink"))} · ${lic(LICENCE_LINKS.odbl, "odbl")}</li>`,
    terrain ? `<li class="terrain-credit">${link(terrain.url, terrain.name)}: ${sentence(terrain.licence)} ${lic(LICENCE_LINKS.ccBy3Nz, "ccBy3Nz")}</li>` : "",
    `<li class="weather-credit">${e(word(words, "picker.about.weatherCredit"))} ${link("https://open-meteo.com/", "Open-Meteo")} · ${lic(LICENCE_LINKS.openMeteo, "ccBy4")}</li>`,
    `</ul><p>${e(word(words, "picker.about.universities"))}</p></section>`,
  ].join("");
  const layer = (l: Layer) => e(word(words, `picker.about.layers.${l}`));
  const rows = schools.map(({ id, site, words: w, about: a }) => {
    // each of its own sources with its holder's notice, kept as the source gives it
    const own = a.meta.sources.filter((s) => !(isTerrain(s) && s.name === terrain?.name) && !isOsm(s)).map((s) => `${link(s.url, s.name)}<small>${sentence(s.licence)}</small>`);
    const L = a.landmarks;
    if (L.detailed.length + L.measured.length > 0) {
      own.push(
        `${link(links.landmarkLidar, word(words, "picker.about.lidarName"))}<small class="landmark-lidar">${e(word(words, "picker.about.lidarCredit"))} ` +
          `${lic(LICENCE_LINKS.ccBy4, "ccBy4")} · ${link(links.linzElevationCredit, word(w, "about.landmarksCredit"))}</small>`,
      );
    }
    // any other source a landmark's sizes come from, with its own licence
    for (const x of L.credits) own.push(`<small class="landmark-credit">${e(word(w, "about.landmarksOtherSource", { buildings: list(w, x.buildings), credit: x.credit }))}</small>`);
    const missing = missingLayers(a);
    const gap = missing.length ? `<a href="#${e(id)}">${missing.map(layer).join(", ")}</a>` : e(word(words, "picker.about.nothingMissing"));
    return `<tr data-school="${e(id)}"${missing.length ? "" : ` id="${e(id)}"`}><th scope="row">${e(site)}</th><td>${own.length ? own.map((x) => `<div>${x}</div>`).join("") : e(word(words, "picker.about.osmOnly"))}</td><td>${gap}</td></tr>`;
  });
  const table = [
    `<table class="schools-data">`,
    `<thead><tr><th scope="col">${e(word(words, "picker.about.campus"))}</th><th scope="col">${e(word(words, "picker.about.own"))}</th><th scope="col">${e(word(words, "picker.about.missing"))}</th></tr></thead>`,
    `<tbody>${rows.join("")}</tbody>`,
    `</table>`,
  ].join("");
  const whys = schools.flatMap(({ id, site, words: w, about: a }) => {
    const missing = missingLayers(a);
    if (!missing.length) return [];
    const reasons = missing.map((l) => `<li data-layer="${l}">${e(word(w, LAYER_LIMIT[l]!))}</li>`).join("");
    return [`<details class="about-school" data-school="${e(id)}"><summary>${e(site)}</summary><div id="${e(id)}"><ul class="limits">${reasons}</ul></div></details>`];
  });
  return [credits, table, whys.length ? `<h2>${e(word(words, "picker.about.why"))}</h2>` : "", ...whys].filter(Boolean).join("\n");
}
