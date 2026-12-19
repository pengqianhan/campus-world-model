// Where people meet on each school's map (src/schools/<id>/social.ts, src/shared/socialPlaces.ts): every school the
// site holds has its own places, each named as its source writes it and standing on open ground beside it. So does a
// school that has a descriptor and waits for the maintainer to put it on the list (.github/schools.json).
import fs from "node:fs";
import { describe, expect, it } from "vitest";
import { parseSchoolList } from "../scripts/lib/school-list.ts";
import { makeProjector, pointInRing, type Pt, type Ring } from "../src/shared/geo.ts";
import type { School } from "../src/shared/school.ts";
import { SOCIAL_SCHOOLS, landmarksOf, socialOf, spawnOf } from "../src/shared/socialPlaces.ts";
import type { CampusData } from "../src/shared/types.ts";

const ids = parseSchoolList(fs.readFileSync(".github/schools.json", "utf8"));
const descriptors = import.meta.glob<School>("../src/schools/*/school.ts", { eager: true, import: "school" });
const descriptor = (id: string) => descriptors[`../src/schools/${id}/school.ts`]!;
const readJson = <T>(file: string): T => JSON.parse(fs.readFileSync(file, "utf8")) as T;

/** Outlines in campus.json and context.json are in tenths of a metre. */
const tenths = (flat: readonly number[]): Ring => {
  const r: Ring = [];
  for (let i = 0; i < flat.length; i += 2) r.push([flat[i]! / 10, flat[i + 1]! / 10]);
  return r;
};
const segDist = (p: Pt, a: Pt, b: Pt) => {
  const dx = b[0] - a[0];
  const dy = b[1] - a[1];
  const t = Math.max(0, Math.min(1, ((p[0] - a[0]) * dx + (p[1] - a[1]) * dy) / (dx * dx + dy * dy || 1)));
  return Math.hypot(p[0] - a[0] - t * dx, p[1] - a[1] - t * dy);
};
const ringDist = (p: Pt, r: Ring) => {
  let d = Infinity;
  for (let i = 0, j = r.length - 1; i < r.length; j = i++) d = Math.min(d, segDist(p, r[j]!, r[i]!));
  return d;
};

describe("social places", () => {
  it("are there for every school the site holds, and for no school without a descriptor", () => {
    for (const id of ids) expect(SOCIAL_SCHOOLS, id).toContain(id);
    for (const id of SOCIAL_SCHOOLS) expect(descriptors[`../src/schools/${id}/school.ts`], id).toBeDefined();
  });

  for (const id of SOCIAL_SCHOOLS) {
    describe(id, () => {
      const social = socialOf(id)!;
      // Read in each test, so a school whose data is not built yet fails its own tests and no other school's.
      const campus = () => readJson<CampusData>(`public/data/${id}/campus.json`);

      it("start a figure at a place of its own, on the campus its map opens on, beside its library where the source names one", () => {
        const opens = campus().campuses.find((c) => c.id === social.campus);
        expect(opens?.onMap).toBe(true);
        const names = social.places.map((p) => p.name);
        expect(new Set(names).size).toBe(names.length);
        expect(names).toContain(social.spawn);
        expect(spawnOf(id)).toEqual(landmarksOf(id)[social.spawn]);
        const spawn = social.places.find((p) => p.name === social.spawn)!;
        // The University of Auckland keeps the Quad, where its figures started before every school had places.
        if (id !== "uoa" && social.places.some((p) => p.kind === "library")) expect(spawn.kind).toBe("library");
        expect(social.places.filter((p) => p.hotspot).length).toBeGreaterThan(0);
        // every place, and the start of Street Walk, within a walk of the campus's middle, never on another campus
        for (const at of [...social.places.map((p) => p.at), social.walkStart.at]) {
          expect(Math.hypot(at[0] - opens!.center[0], at[1] - opens!.center[1])).toBeLessThan(700);
        }
      });

      // The University of Auckland's places are kept as they were, most at a building's middle (src/schools/uoa/social.ts).
      it.skipIf(id === "uoa")("stand on open ground beside the element their name comes from", () => {
        const context = readJson<{ buildings: { p: number[] }[] }>(`public/data/${id}/context.json`);
        const walls: Ring[] = [...campus().buildings.flatMap((b) => b.outline.map(tenths)), ...context.buildings.map((b) => tenths(b.p))];
        const raw = readJson<{ elements: { type: string; id: number; tags?: Record<string, string>; geometry?: { lat: number; lon: number }[]; members?: { role: string; geometry?: { lat: number; lon: number }[] }[] }[] }>(
          `data/raw/${descriptor(id).areas.central.osm}`,
        );
        const project = makeProjector(campus().origin);
        for (const place of social.places) {
          for (const wall of walls) {
            expect(pointInRing(place.at, wall), `${place.name} inside a building`).toBe(false);
            expect(ringDist(place.at, wall), `${place.name} against a wall`).toBeGreaterThan(3);
          }
          const [type, n] = place.source.split("/");
          const el = raw.elements.find((e) => e.type === type && String(e.id) === n);
          expect(el?.tags?.name, place.source).toBe(place.name);
          const rings = (el!.geometry ? [el!.geometry] : el!.members!.filter((m) => m.role === "outer" && m.geometry).map((m) => m.geometry!)).map((g) => g.map((q) => project(q.lon, q.lat)));
          if (place.kind === "open-space") expect(rings.some((r) => pointInRing(place.at, r)), `${place.name} not on it`).toBe(true);
          else expect(Math.min(...rings.map((r) => ringDist(place.at, r))), `${place.name} too far`).toBeLessThan(15);
        }
      });
    });
  }
});
