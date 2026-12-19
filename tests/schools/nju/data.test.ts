// Nanjing University's published data (docs/schools/DESIGN.md, section 8): its three campuses in the
// Buildings form, from the OpenStreetMap snapshots of its areas by the rule in its descriptor, and its
// semester dates from the calendar transcribed by hand. The snapshots and public/data/nju/ come from
// the maintainer's own fetch and build: until they are in the repository, this file has nothing to read.
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { makeProjector, pointInRing, ringArea, ringCentroid, type Ring } from "../../../src/shared/geo.ts";
import type { AcademicCalendar, CampusData, Meta, Schedule } from "../../../src/shared/types.ts";
import type { Words } from "../../../src/shared/school.ts";
import { HOMES, HOME_NAME, PARCEL_NAME, school } from "../../../src/schools/nju/school.ts";
import { DEFAULT_HEIGHT, decide } from "../../../scripts/lib/osm-buildings.ts";
import { outerRings, type OsmElement } from "../../../scripts/lib/context.ts";
import { loadSchoolAbout } from "../../../scripts/lib/about.ts";
import { schoolLine, schoolWords } from "../../../scripts/lib/picker.ts";

const read = <T>(file: string): T => JSON.parse(fs.readFileSync(`public/data/nju/${file}`, "utf8")) as T;
const campus = read<CampusData>("campus.json");
const meta = read<Meta>("meta.json");
const rule = school.osmBuildings!;
const project = makeProjector(school.origin);

/** Every element of each area's snapshot, by area id, and all of them by element. */
const byArea = new Map<string, OsmElement[]>();
const elements = new Map<string, OsmElement>();
for (const area of [school.areas.central, ...school.areas.remote]) {
  const list = (JSON.parse(fs.readFileSync(`data/raw/${area.osm}`, "utf8")) as { elements: OsmElement[] }).elements;
  byArea.set(area.id, list);
  for (const e of list) if (!elements.has(`${e.type}/${e.id}`)) elements.set(`${e.type}/${e.id}`, e);
}

/** The grounds of each campus, by area id, in the frame of the descriptor's origin. */
const grounds = new Map(
  rule.campuses.map((c) => {
    const e = byArea.get(c.area)!.find((x) => `${x.type}/${x.id}` === c.grounds)!;
    return [c.area, outerRings(e, project)[0]!] as const;
  }),
);
/** Whether the middle of an element's outline lies inside the grounds of a campus, and which. */
const groundsOf = (e: OsmElement): string | undefined => {
  const outer = outerRings(e, project)[0];
  if (!outer || outer.length < 3) return undefined;
  const mid = ringCentroid(outer);
  return [...grounds].find(([, ring]) => pointInRing(mid, ring))?.[0];
};

/**
 * OpenStreetMap's "Accommodation" values of `building` (https://wiki.openstreetmap.org/wiki/Key:building),
 * kept here apart from the descriptor's list, so that taking a value out of HOMES fails a test.
 */
const ACCOMMODATION = ["apartments", "barracks", "bungalow", "cabin", "detached", "annexe", "dormitory", "farm", "ger", "hotel", "house",
  "houseboat", "residential", "semidetached_house", "static_caravan", "stilt_house", "terrace", "tree_house", "trullo"];

const ring = (flat: number[]): Ring => {
  const r: Ring = [];
  for (let i = 0; i < flat.length; i += 2) r.push([flat[i]! / 10, flat[i + 1]! / 10]);
  return r;
};

const published = () =>
  fs
    .readdirSync("public/data/nju", { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => fs.readFileSync(`${f.parentPath}/${f.name}`, "utf8"))
    .join("\n");

describe("Nanjing University's buildings", () => {
  it("are drawn in the frame of the descriptor's origin, all on the map, on three campuses", () => {
    expect(campus.origin).toEqual(school.origin);
    expect(campus.floorHeight).toBe(3.6);
    expect(campus.campuses.map((c) => [c.id, c.area, c.onMap])).toEqual([
      ["xianlin", undefined, true],
      ["gulou", "gulou", true],
      ["pukou", "pukou", true],
    ]);
    for (const c of campus.campuses) expect(c.buildingCount, c.id).toBe(campus.buildings.filter((b) => b.campus === c.id).length);
    expect(campus.buildings.filter((b) => b.offMap).map((b) => b.id)).toEqual([]);
    expect(meta.coverage).toMatchObject({ buildings: 169, buildingsOnMap: 169, buildingsExcluded: 167, rooms: 0, indexedRooms: 0, subjects: 0, sessions: 0 });
    expect(campus.buildings.filter((b) => b.campus === "xianlin").length).toBe(82);
    expect(campus.buildings.filter((b) => b.campus === "gulou").length).toBe(77);
    expect(campus.buildings.filter((b) => b.campus === "pukou").length).toBe(10);
  });

  it("each trace to an element the rule takes, inside its own campus's grounds, named as OpenStreetMap names it", () => {
    for (const b of campus.buildings) {
      const e = elements.get(b.osm!);
      expect(e, `${b.id}: ${b.osm}`).toBeDefined();
      const tags = e!.tags ?? {};
      expect(decide(rule, tags)?.take, b.id).toBe(true);
      expect(groundsOf(e!), b.id).toBe(rule.campuses.find((c) => c.id === b.campus)!.area);
      // OpenStreetMap gives none of them a building code, so none is made up: the id names the element.
      expect(b.ref, b.id).toBeUndefined();
      expect(b.id).toBe(b.osm!.replace("/", "-").toUpperCase());
      expect(b.sourceText, b.id).toBe(tags.name);
      expect(b.name.en, b.id).toBe(tags.name);
    }
  });

  it("take every named building inside the grounds that the rule takes, and nothing outside them", () => {
    const taken = new Set(campus.buildings.map((b) => b.osm));
    const excluded = new Map((campus.buildingExclusions ?? []).map((x) => [x.osm, x]));
    for (const [osm, e] of elements) {
      const verdict = decide(rule, e.tags ?? {});
      if (!verdict || groundsOf(e) === undefined) {
        expect(taken.has(osm) || excluded.has(osm), osm).toBe(false);
        continue;
      }
      if (verdict.take) expect(taken.has(osm) || excluded.get(osm)?.reason.startsWith("Its outline in the snapshot is"), osm).toBe(true);
      else expect(excluded.get(osm)?.reason, osm).toBe(verdict.reason);
    }
    for (const x of campus.buildingExclusions ?? []) {
      expect(x.reason.length, x.osm).toBeGreaterThan(0);
      expect(x.sourceText.length, x.osm).toBeGreaterThan(0);
      expect(taken.has(x.osm), x.osm).toBe(false);
    }
    // The only building with an operator tag is the library; it is taken by its name and its place, as every other is.
    const operated = [...elements.values()].filter((e) => e.tags?.building && e.tags.operator);
    expect(operated.map((e) => `${e.type}/${e.id}`)).toEqual(["relation/14737621"]);
    expect(taken.has("relation/14737621")).toBe(true);
  });

  it("leave homes, guest houses and childcare to the surroundings, with no name anywhere in the published data", () => {
    expect([...HOMES].sort()).toEqual([...ACCOMMODATION].sort());
    const text = published();
    const blank = [...elements.values()].filter(
      (e) =>
        e.tags?.building &&
        (ACCOMMODATION.includes(e.tags.building) || /^(childcare|kindergarten)$/.test(e.tags.amenity ?? "") || HOME_NAME.test(e.tags.name ?? "") || /幼儿园|托儿所/.test(e.tags.name ?? "")),
    );
    expect(blank.filter((e) => groundsOf(e)).length).toBeGreaterThan(70);
    for (const e of blank) {
      expect(decide(rule, e.tags ?? {})?.take, `${e.type}/${e.id}`).not.toBe(true);
      const name = e.tags?.name;
      if (!name) continue;
      expect(text, name).not.toContain(JSON.stringify(name));
    }
    // The staff housing inside the Gulou grounds, by the names the recon gives.
    for (const name of ["南秀村", "华龙楼"]) expect(campus.buildings.some((b) => b.name.en.includes(name)), name).toBe(false);
  });

  it("leave the parcel lockers and collection points to the surroundings, with no name", () => {
    const parcels = [...elements.values()].filter((e) => e.tags?.building && PARCEL_NAME.test(e.tags.name ?? "") && groundsOf(e));
    expect(parcels.map((e) => e.tags!.name).sort()).toEqual(["15栋快递自提柜", "6栋快递自提柜", "勇园快递站", "菜根谭快递站", "菜鸟驿站"].sort());
    for (const e of parcels) {
      expect(decide(rule, e.tags ?? {})?.take, `${e.type}/${e.id}`).toBe(false);
      expect(campus.buildings.some((b) => b.osm === `${e.type}/${e.id}`), e.tags!.name).toBe(false);
    }
  });

  it("stand at the height the rule gives, with its source, and have no floors or rooms", () => {
    for (const b of campus.buildings) {
      const tags = elements.get(b.osm!)!.tags ?? {};
      if (tags.height) expect(b.heightSource, b.id).toBe("osm-height");
      else if (tags["building:levels"]) {
        expect(b.heightSource, b.id).toBe("osm-levels");
        // parseFloat, as the adapter reads it: 大气科学学院 gives "5;4", taken as 5.
        expect(b.height, b.id).toBeCloseTo(parseFloat(tags["building:levels"]) * campus.floorHeight, 1);
      } else {
        expect(b.heightSource, b.id).toBe("estimated");
        const large = ringArea(ring(b.outline[0]!)) > DEFAULT_HEIGHT.largeFrom;
        expect(b.height, b.id).toBe(large ? DEFAULT_HEIGHT.large : DEFAULT_HEIGHT.small);
      }
      expect(b.floors, b.id).toEqual([]);
      expect(b.roomCount, b.id).toBe(0);
    }
    expect(campus.buildings.filter((b) => b.heightSource === "osm-height").length).toBe(2);
    expect(campus.buildings.filter((b) => b.heightSource === "osm-levels").length).toBe(41);
    expect(campus.buildings.filter((b) => b.heightSource === "estimated").length).toBe(126);
    expect(campus.rooms).toEqual([]);
  });

  it("have the surroundings and the ground of each area", () => {
    for (const area of school.areas.remote) {
      expect(fs.existsSync(`public/data/nju/context/${area.id}.json`), area.id).toBe(true);
      expect(fs.existsSync(`public/data/nju/terrain/${area.id}.json`), area.id).toBe(true);
    }
    expect(fs.existsSync("public/data/nju/context.json")).toBe(true);
    expect(fs.existsSync("public/data/nju/terrain/central.json")).toBe(true);
  });
});

describe("the rule on OpenStreetMap's tags", () => {
  const take = (tags: Record<string, string>) => decide(rule, tags)?.take;

  it("takes a named building; its place decides whose it is, in buildOsmCampus", () => {
    expect(take({ building: "yes", name: "逸夫楼" })).toBe(true);
    expect(take({ building: "university", name: "文学院" })).toBe(true);
    // A ground floor numbered 0 stands on the ground.
    expect(take({ building: "yes", "building:min_level": "0", name: "一座楼" })).toBe(true);
  });

  it("leaves out what it cannot name, homes, guest houses, childcare, what is not built and what does not stand on the ground", () => {
    expect(decide(rule, { building: "yes" })?.reason).toMatch(/^No name/);
    for (const name of ["学生宿舍10幢", "学生公寓18幢", "外教公寓", "南园3舍", "南秀村1幢", "南大招待所", "南苑宾馆"]) expect(decide(rule, { building: "yes", name })?.reason, name).toMatch(/^A building people live or stay in/);
    for (const home of HOMES) expect(take({ building: home, name: "一座楼" }), home).toBe(false);
    expect(decide(rule, { building: "yes", tourism: "guest_house", name: "一座楼" })?.reason).toMatch(/^A building people live or stay in/);
    expect(decide(rule, { building: "yes", name: "南京大学幼儿园" })?.reason).toMatch(/^A childcare centre/);
    expect(decide(rule, { building: "yes", amenity: "kindergarten", name: "一座楼" })?.reason).toMatch(/^A childcare centre/);
    expect(decide(rule, { building: "construction", name: "新楼" })?.reason).toMatch(/under construction/);
    expect(take({ building: "ruins", name: "旧楼" })).toBe(false);
    expect(take({ building: "yes", name: "连廊", man_made: "bridge" })).toBe(false);
    expect(decide(rule, { building: "yes", name: "连廊", "building:min_level": "2" })?.reason).toMatch(/^It starts above the ground/);
  });
});

describe("Nanjing University's dates and absent layers", () => {
  it("give the two semesters and the summer school of 2026-2027 as the calendar does, on China's clocks", () => {
    const calendar = read<AcademicCalendar>("calendar.json");
    expect(calendar.available).toBeUndefined();
    expect(calendar.timezone).toBe("Asia/Shanghai");
    expect(calendar.terms.map((t) => [t.kind, t.start, t.lecturesEnd, t.end, t.exams?.start, t.exams?.end])).toEqual([
      ["semester", "2026-08-24", "2026-12-27", "2027-01-10", "2026-12-28", "2027-01-10"],
      ["semester", "2027-02-22", "2027-06-20", "2027-07-04", "2027-06-21", "2027-07-04"],
      ["summer", "2027-07-05", "2027-08-01", "2027-08-01", undefined, undefined],
    ]);
    // No holiday is listed: the calendar leaves them to a notice that was not read, and its file says so.
    expect(calendar.holidays).toEqual([]);
    expect(calendar.notes.join(" ")).toMatch(/a holiday shows as an ordinary day/);
  });

  it("write the timetable, courses and rooms empty, never left out", () => {
    const schedule = read<Schedule>("schedule.json");
    expect(schedule.available).toBe(false);
    expect([schedule.terms, schedule.courses, schedule.sessions, schedule.exclusions]).toEqual([[], [], [], []]);
    expect(read<unknown[]>("subjects.json")).toEqual([]);
    expect(read<object>("rooms-index.json")).toEqual({});
    expect(fs.existsSync("public/data/nju/plans")).toBe(false);
  });

  it("carry the descriptor's verdicts, and the sources are OpenStreetMap, the SRTM ground and the calendar", () => {
    expect(meta.layers).toEqual(school.layers);
    expect(meta.sources.map((s) => s.id)).toEqual(["osm", "terrain", "nju-calendar"]);
    expect(meta.sources[1]).toMatchObject({ name: school.terrain!.name, licence: school.terrain!.licence });
    expect(meta.sources[2]).toMatchObject({ url: "https://jw.nju.edu.cn/qxnjxxl/list.htm" });
    for (const s of meta.sources) expect(s.snapshotDate, s.id).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("Nanjing University on the list and in About", () => {
  const shared = JSON.parse(fs.readFileSync("src/i18n/locales/en.json", "utf8")) as Words;
  const about = loadSchoolAbout(process.cwd(), "public/data/nju", "nju");

  it("has its line, under China", () => {
    const line = schoolLine({ id: "nju", words: schoolWords(process.cwd(), "nju", shared), meta, about }, shared);
    expect(line).toMatchObject({ site: "NJU World Model", name: "Nanjing University", reo: undefined, city: "Nanjing", country: "China", form: "Buildings only", timetable: false });
  });
});
