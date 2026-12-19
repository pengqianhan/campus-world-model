// The pages at the Cloudflare site's root (docs/schools/DESIGN.md, section 7), as scripts/build-root.ts writes them
// from the list, each school's meta.json and words: the root, which sends a visitor on to a campus and lists them
// all; the page for an unknown path; and, since 2026-12-16, About at /about/, one short section a school
// (scripts/lib/about.ts).
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { locales } from "../src/app/i18n.ts";
import type { Words } from "../src/shared/school.ts";
import type { CampusData, Meta } from "../src/shared/types.ts";
import { LANDMARK_LIDAR, LAST_SCHOOL_KEY, LINZ_ELEVATION_CREDIT, REPO, SITE, aboutHref, homeHref, schoolsHref } from "../src/app/links.ts";
import { lookupWords, wordKeys } from "../src/shared/words.ts";
import { LICENCE_LINKS, loadSchoolAbout, longDate, missingLayers } from "../scripts/lib/about.ts";
import { type PickerSchool, OWN_COUNTRY, escapeHtml, llmsTxt, pickerPages, rootScript, schoolForm, schoolLine, schoolWords, sitemapEntries } from "../scripts/lib/picker.ts";
import { parseSchoolList } from "../scripts/lib/school-list.ts";
import { robotsTxt, sitemapXml } from "../scripts/lib/seo.ts";
import { buildingPagePaths } from "../scripts/lib/building-pages.ts";

const root = process.cwd();
const shared = JSON.parse(fs.readFileSync("src/i18n/locales/en.json", "utf8")) as Words;
const ids = parseSchoolList(fs.readFileSync(".github/schools.json", "utf8"));
const meta = (id: string) => JSON.parse(fs.readFileSync(path.join("public", "data", id, "meta.json"), "utf8")) as Meta;
const aboutOf = (id: string) => loadSchoolAbout(root, path.join("public", "data", id), id);
const schools: PickerSchool[] = ids.map((id) => ({ id, words: schoolWords(root, id, shared), meta: meta(id), about: aboutOf(id) }));
const pages = pickerPages(schools, shared);

/** The links of the list, in order. */
const links = (html: string) => [...html.matchAll(/<li data-school="([^"]*)">.*?<a href="([^"]*)">/g)].map((m) => [m[1], m[2]]);

/** The page without its scripts: its structured data, of a type no browser runs, and the root's one inline script. */
const withoutScripts = (html: string) => html.replace(/<script type="application\/ld\+json">[^<]*<\/script>/g, "").replace(/<script>[\s\S]*?<\/script>/, "");

/** Undoes escapeHtml. */
const unescape = (text: string) =>
  text.replace(/&#39;/g, "'").replace(/&quot;/g, '"').replace(/&gt;/g, ">").replace(/&lt;/g, "<").replace(/&amp;/g, "&");

/**
 * Every text a page shows: the text between its tags (its style left out) and the words of its
 * description, title and list label. Text that sits next to other text with no tag between is one.
 */
function shownTexts(html: string): string[] {
  const body = withoutScripts(html).replace(/<style>[\s\S]*?<\/style>/g, "");
  const between = [...body.matchAll(/>([^<]+)</g)].map((m) => unescape(m[1]!).trim()).filter(Boolean);
  const attrs = [...body.matchAll(/(?:name="description"|property="og:(?:title|description)") content="([^"]*)"|aria-label="([^"]*)"/g)].map((m) => unescape(m[1] ?? m[2]!));
  return [...between, ...attrs];
}

/** Every text the root and the page for an unknown path may show: each picker.* text, and each school's facts from its meta.json and words. */
function allowedTexts(): Set<string> {
  const bar = ["nav.about", "about.repo"];
  const picker = [...wordKeys(shared).filter((k) => k.startsWith("picker.")), ...bar].map((k) => lookupWords(shared, k)!);
  const facts = schools.flatMap((s) => {
    const line = schoolLine(s, shared);
    return [line.site, line.name, line.city, line.country, line.form, line.snapshot, ...(line.reo ? [line.reo] : [])];
  });
  return new Set([...picker, ...facts, OWN_COUNTRY]);
}

/**
 * Runs the root's script as a browser would, with an address and what localStorage holds (or a storage that
 * refuses), and gives where it sends the visitor, or undefined where it stays.
 */
function sendsTo(address: string, stored?: string | null | "refused"): string | undefined {
  const url = new URL(address, "https://campusworldmodel.com/");
  let to: string | undefined;
  const location = { hash: url.hash, search: url.search, replace: (x: string) => (to = x) };
  const localStorage = {
    getItem: (key: string) => {
      if (stored === "refused") throw new Error("SecurityError");
      return key === LAST_SCHOOL_KEY ? (stored ?? null) : null;
    },
  };
  const document = { documentElement: { className: "" } };
  new Function("location", "localStorage", "document", rootScript(ids))(location, localStorage, document);
  if (to) expect(document.documentElement.className.split(" ")).toContain("going");
  return to;
}

describe("the root and the page for an unknown path", () => {
  for (const [page, html] of Object.entries({ "index.html": pages.index, "404.html": pages.notFound })) {
    it(`${page} lists every school on the list, in its order, each linking to its path`, () => {
      expect(ids.length).toBeGreaterThan(1);
      expect(links(html)).toEqual(ids.map((id) => [id, `/${id}/`]));
    });

    it(`${page} shows only texts from picker.*, each school's words or its meta.json`, () => {
      const allowed = allowedTexts();
      const texts = shownTexts(html);
      expect(texts.length).toBeGreaterThan(5);
      for (const text of texts) expect(allowed.has(text), text).toBe(true);
    });

    it(`${page} says it is unofficial, in its title and in the notice, and links to About and the source code`, () => {
      expect(html).toContain(`<title>${escapeHtml(lookupWords(shared, page === "404.html" ? "picker.notFound.documentTitle" : "picker.documentTitle")!)}</title>`);
      expect(html).toMatch(/<title>[^<]*unofficial[^<]*<\/title>/);
      expect(html).toContain(escapeHtml("An unofficial student project. Not affiliated with any university."));
      expect(html).toContain('<a id="about-link" href="/about/">About</a>');
      expect(html).toContain(`<a id="repo-link" href="${escapeHtml(REPO)}" rel="noopener noreferrer" aria-label="Source code on GitHub"`);
      expect(html).toMatch(/<a id="repo-link"[^>]*><svg viewBox="-2 -2 28 28"[^>]*><path d="M12 \.297/);
    });

    it(`${page} names no campus world made by others, and has no globe`, () => {
      expect(html).not.toMatch(/worlds\/|tsinghua|globe/i);
    });
  }

  it("the root runs one inline script, before anything is drawn; the page for an unknown path runs none and is not indexed", () => {
    expect(pages.index.match(/<script>/g)).toHaveLength(1);
    expect(pages.index.indexOf("<script>")).toBeLessThan(pages.index.indexOf("<body>"));
    expect(withoutScripts(pages.index)).not.toMatch(/<script|javascript:|\bon[a-z]+=|<canvas|<iframe|<object|<embed/i);
    expect(withoutScripts(pages.notFound)).toBe(pages.notFound);
    expect(pages.notFound).not.toMatch(/<script/);
    expect(pages.notFound).toContain('<meta name="robots" content="noindex">');
    expect(pages.index).not.toContain("noindex");
  });

  it("the root sends a first visitor to the first campus on the list, and anyone else to the campus they last opened", () => {
    expect(ids[0]).toBe("uoa");
    expect(sendsTo("/")).toBe("/uoa/");
    expect(sendsTo("/", "vuw")).toBe("/vuw/");
    expect(sendsTo("/", "lincoln")).toBe("/lincoln/");
    // a campus no longer on the list, or anything else in storage, is not followed
    expect(sendsTo("/", "nowhere")).toBe("/uoa/");
    expect(sendsTo("/", "//evil.example")).toBe("/uoa/");
    expect(sendsTo("/", "refused")).toBe("/uoa/");
  });

  it("the root stays and shows the list when asked to (?all), and sends an address from before /about/ there", () => {
    expect(sendsTo("/?all", "vuw")).toBeUndefined();
    expect(sendsTo("/?x=1&all", "vuw")).toBeUndefined();
    expect(sendsTo("/?allx", "vuw")).toBe("/vuw/");
    expect(sendsTo("/#about-vuw")).toBe("/about/#vuw");
    expect(sendsTo("/#about-uoa", "aut")).toBe("/about/#uoa");
    expect(sendsTo("/#about")).toBe("/about/");
    expect(sendsTo("/#about-close", "aut")).toBe("/about/#close");
    expect(sendsTo("/#elsewhere", "aut")).toBe("/aut/");
  });

  it("names each school with its full name, its city, its form, its campus snapshot and its site", () => {
    const uoa = schoolLine(schools.find((s) => s.id === "uoa")!, shared);
    expect(uoa).toMatchObject({ site: "UoA World Model", name: "University of Auckland", reo: "Waipapa Taumata Rau", city: "Auckland", form: "Buildings, floors and rooms" });
    expect(uoa.snapshot).toBe(`Campus snapshot: ${new Intl.DateTimeFormat("en-NZ", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${meta("uoa").sources[0]!.snapshotDate}T00:00:00Z`))}`);
    const line = (id: string) => schoolLine(schools.find((s) => s.id === id)!, shared);
    expect(line("aut")).toMatchObject({ site: "AUT World Model", name: "Auckland University of Technology", reo: "Te Wānanga Aronui o Tāmaki Makau Rau", form: "Buildings only" });
    expect(line("vuw")).toMatchObject({ name: "Victoria University of Wellington", reo: "Te Herenga Waka" });
    // Otago's bilingual name, as its recon gives it ("University of Otago | Ōtākou Whakaihu Waka"), split as VUW's is
    expect(line("otago")).toMatchObject({ name: "University of Otago", reo: "Ōtākou Whakaihu Waka" });
    expect(line("uc")).toMatchObject({ name: "University of Canterbury", reo: "Te Whare Wānanga o Waitaha" });
    expect(line("massey")).toMatchObject({ name: "Massey University", reo: "Te Kunenga ki Pūrehuroa" });
    // Waikato's and Lincoln's lines have no name in te reo Māori: their recons give none, and their own sites are closed to this project.
    expect(line("waikato")).toMatchObject({ site: "Waikato World Model", name: "The University of Waikato", reo: undefined, city: "Hamilton", form: "Buildings only" });
    expect(line("lincoln")).toMatchObject({ site: "Lincoln World Model", name: "Lincoln University", reo: undefined, city: "Lincoln", form: "Buildings only" });
    // Nanjing University stands under its own country, China, after New Zealand's schools.
    expect(line("nju")).toMatchObject({ site: "NJU World Model", name: "Nanjing University", reo: undefined, city: "Nanjing", country: "China", form: "Buildings only" });
    expect(pages.index.indexOf('<li data-school="nju">')).toBeGreaterThan(pages.index.indexOf('<h2 class="country">China</h2>'));
    // each school's name in te reo Māori stands under its English name, marked as te reo Māori
    expect(pages.index).toContain('<p class="reo" lang="mi">Waipapa Taumata Rau</p>');
    expect(pages.index).toContain("<h1>Campus World Model</h1>");
    expect(pages.index).toContain(`<h2 class="country">${OWN_COUNTRY}</h2>`);
    expect(pages.notFound).toContain("<h1>No page at this address</h1>");
  });

  it("groups the cards by country, New Zealand's schools first, and a school elsewhere under its own country", () => {
    expect(pages.index.match(/<h2 class="country">/g)).toHaveLength(new Set(schools.map((s) => schoolLine(s, shared).country)).size);
    const words = JSON.parse(JSON.stringify(shared)) as { picker: { schools: Record<string, Record<string, string>> } };
    words.picker.schools.lincoln!.country = "Elsewhere";
    const html = pickerPages(schools, words as unknown as Words).index;
    const headings = [...html.matchAll(/<h2 class="country">([^<]*)<\/h2>\n<ul class="schools" aria-label="([^"]*)">/g)].map((m) => [m[1], m[2]]);
    expect(headings).toEqual([[OWN_COUNTRY, OWN_COUNTRY], ["Elsewhere", "Elsewhere"], ["China", "China"]]);
    expect(html.indexOf('<li data-school="lincoln">')).toBeGreaterThan(html.indexOf('<h2 class="country">Elsewhere</h2>'));
    expect(html.indexOf('<li data-school="waikato">')).toBeLessThan(html.indexOf('<h2 class="country">Elsewhere</h2>'));
  });

  it("reads the form from meta.json's layers and coverage", () => {
    const base = meta("uoa");
    expect(schoolForm(base)).toBe("floors");
    expect(schoolForm({ ...base, layers: { indoor: "needs-permission" } })).toBe("buildings");
    expect(schoolForm({ ...base, coverage: { ...base.coverage, planShapes: 0 } })).toBe("roomCodes");
    expect(schoolForm({ ...base, coverage: { ...base.coverage, planShapes: 0, rooms: 0 } })).toBe("buildings");
  });

  it("shows each school as a card with its map's picture, and marks class times only where the timetable is loaded", () => {
    for (const id of ids) {
      const card = pages.index.match(new RegExp(`<li data-school="${id}">.*?</li></ul></div></li>`))![0];
      expect(card).toContain(`<img class="thumb" src="/thumbs/${id}.jpg" width="640" height="400" alt="" loading="lazy"`);
      expect(fs.existsSync(path.join("docs", "thumbs", `${id}.jpg`))).toBe(true);
      // no school's timetable is loaded today, so no card says it has class times
      expect(aboutOf(id).schedule.available).toBe(false);
      expect(card).not.toContain('class="on"');
    }
    const withTimes: PickerSchool = { ...schools[0]!, about: { ...schools[0]!.about, schedule: { available: true, snapshotDate: "2026-12-01" } } };
    expect(schoolLine(withTimes, shared).timetable).toBe(true);
    expect(pickerPages([withTimes], shared).index).toContain('<li class="on">Class times</li>');
    // the pictures are the maps, so the list credits them, at About's credits
    expect(pages.index).toContain('<a href="/about/#shared">Credits and licences</a>');
    expect(pages.about).toContain('id="shared"');
    // the list's pages wear the map-select look; About does not
    expect(pages.index).toMatch(/^<!doctype html>\n<html lang="en" class="select">/);
    expect(pages.notFound).toMatch(/^<!doctype html>\n<html lang="en" class="select">/);
    expect(pages.about).toMatch(/^<!doctype html>\n<html lang="en">/);
  });

  it("escapes every text", () => {
    const evil = '<script>alert("x")</script> & \'';
    const words = JSON.parse(JSON.stringify(shared)) as { picker: { schools: Record<string, { name: string }> }; app: { title: string } };
    words.picker.schools.uoa!.name = evil;
    (words.picker.schools.uoa as { reo?: string }).reo = evil;
    const html = pickerPages([{ id: "uoa", words: { ...shared, app: { title: evil } }, meta: meta("uoa"), about: aboutOf("uoa") }], words as unknown as Words).index;
    expect(withoutScripts(html)).not.toContain("<script");
    expect(html).toContain(escapeHtml(evil));
    // in the structured data, as JSON with each "<" written <
    const ld = /<script type="application\/ld\+json">([^<]*)<\/script>/.exec(html)![1]!;
    expect(ld).not.toContain("<");
    expect((JSON.parse(ld) as { "@graph": { itemListElement?: { name: string }[] }[] })["@graph"][1]!.itemListElement![0]!.name).toContain(evil);
  });

  it("stops on a school with no words or no campus snapshot", () => {
    expect(() => pickerPages([{ id: "nowhere", words: shared, meta: meta("uoa"), about: aboutOf("uoa") }], shared)).toThrow(/picker\.schools\.nowhere\.name/);
    expect(() => pickerPages([{ id: "uoa", words: shared, meta: { ...meta("uoa"), sources: [] }, about: aboutOf("uoa") }], shared)).toThrow(/snapshot/);
    expect(() => pickerPages([], shared)).toThrow();
  });

  it("leaves its words out of the app, which never shows them", () => {
    expect(lookupWords(shared, "picker.heading")).toBeDefined();
    expect((locales.en as Record<string, unknown>).picker).toBeUndefined();
    expect(Object.keys(locales.en!)).toEqual(Object.keys(shared).filter((k) => k !== "picker"));
  });

  it("is written by the workflow's script next to the schools laid out in the site", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "build-root-"));
    try {
      for (const id of ids) {
        fs.mkdirSync(path.join(dir, id, "data"), { recursive: true });
        for (const f of ["meta.json", "schedule.json", "campus.json"]) fs.copyFileSync(path.join("public", "data", id, f), path.join(dir, id, "data", f));
      }
      execFileSync(process.execPath, ["scripts/build-root.ts", ".github/schools.json", dir], { stdio: "pipe" });
      expect(fs.readFileSync(path.join(dir, "index.html"), "utf8")).toBe(pages.index);
      expect(fs.readFileSync(path.join(dir, "404.html"), "utf8")).toBe(pages.notFound);
      expect(fs.readFileSync(path.join(dir, "about", "index.html"), "utf8")).toBe(pages.about);
      expect(fs.readFileSync(path.join(dir, "favicon.svg"))).toEqual(fs.readFileSync(path.join("public", "favicon.svg")));
      // no page for a world made by others, and no globe
      expect(fs.existsSync(path.join(dir, "worlds"))).toBe(false);
      expect(fs.existsSync(path.join(dir, "globe"))).toBe(false);
      // and what search engines and AI assistants read (scripts/lib/seo.ts)
      expect(fs.readFileSync(path.join(dir, "og.jpg"))).toEqual(fs.readFileSync(path.join("docs", "og", "home.jpg")));
      const pagesUnder = Object.fromEntries(ids.map((id) => [id, buildingPagePaths({ campus: JSON.parse(fs.readFileSync(path.join("public", "data", id, "campus.json"), "utf8")) as CampusData })]));
      expect(fs.readFileSync(path.join(dir, "sitemap.xml"), "utf8")).toBe(sitemapXml(sitemapEntries(schools, pagesUnder)));
      expect(fs.readFileSync(path.join(dir, "robots.txt"), "utf8")).toBe(robotsTxt());
      expect(fs.readFileSync(path.join(dir, "llms.txt"), "utf8")).toBe(llmsTxt(schools, shared));
      // and each card's picture
      for (const id of ids) expect(fs.readFileSync(path.join(dir, "thumbs", `${id}.jpg`))).toEqual(fs.readFileSync(path.join("docs", "thumbs", `${id}.jpg`)));

      // A school on the list that was not laid out stops it.
      fs.rmSync(path.join(dir, ids.at(-1)!), { recursive: true });
      expect(() => execFileSync(process.execPath, ["scripts/build-root.ts", ".github/schools.json", dir], { stdio: "pipe" })).toThrow();
    } finally {
      fs.rmSync(dir, { recursive: true, force: true });
    }
  });
});

describe("About, at /about/ since 2026-12-16", () => {
  /** The row of a school in About's table. */
  const row = (id: string) => pages.about.match(new RegExp(`<tr data-school="${id}">[\\s\\S]*?</tr>`))![0];
  /** A school's folded reasons, or undefined where it has none. */
  const why = (id: string) => pages.about.match(new RegExp(`<details class="about-school" data-school="${id}">[\\s\\S]*?</details>`))?.[0];
  const words = (id: string) => schools.find((s) => s.id === id)!.words;

  it("is short, as a project's About is: its notice, its licence, its credits, one table and the reasons folded away", () => {
    expect(pages.about).toMatch(/<title>About[^<]*unofficial[^<]*<\/title>/);
    const lead = lookupWords(shared, "picker.about.lead")!;
    expect(lead).toMatch(/unofficial student project[\s\S]*MIT[\s\S]*No university made, endorsed or checks these maps/);
    expect(pages.about).toContain(escapeHtml(lead));
    expect(pages.about).toContain('<link rel="canonical" href="https://campusworldmodel.com/about/">');
    expect(pages.about).toContain('<a id="schools-link" href="/?all">All campuses</a>');
    expect(pages.about).toContain(`<a id="repo-link" href="${escapeHtml(REPO)}"`);
    expect(pages.about).not.toMatch(/<script|javascript:|\bon[a-z]+=/i);
    expect(pages.about).not.toMatch(/class="coverage"|tsinghua|slop-cities|<time/i);
    // what shows before anything is unfolded, less the licence notices the sources ask for, stays under 2,000 characters
    const shown = pages.about.replace(/<style>[\s\S]*?<\/style>/, "").replace(/<script[\s\S]*?<\/script>/g, "").replace(/(<details[^>]*>\s*<summary>[^<]*<\/summary>)[\s\S]*?<\/details>/g, "$1").replace(/<section class="credits"[\s\S]*?<\/section>/, "").replace(/<small[^>]*>[\s\S]*?<\/small>/g, "").replace(/<[^>]+>/g, "");
    expect(shown.length).toBeLessThan(2000);
    // a row a school, in the list's order
    expect([...pages.about.matchAll(/<tr data-school="([^"]*)">/g)].map((m) => m[1])).toEqual(ids);
  });

  it("credits what every map is built from as its licence asks: holder, licence linked to its text, and the source", () => {
    const credits = pages.about.match(/<section class="credits" id="shared">[\s\S]*?<\/section>/)![0];
    // OpenStreetMap: its credit, its copyright page and the ODbL, which the data derived from it keeps
    expect(credits).toContain("© OpenStreetMap contributors");
    expect(credits).toContain('<a href="https://www.openstreetmap.org/copyright" rel="noopener noreferrer">');
    expect(credits).toContain(`<a href="${LICENCE_LINKS.odbl}" rel="noopener noreferrer">ODbL 1.0</a>`);
    expect(credits).toContain("derives from it is under the same licence");
    // the ground: the notice its source gives, whole (LINZ and the New Zealand Government; Mapzen/Tilezen, USGS and NOAA), and CC BY 3.0 NZ
    const terrain = meta("uoa").sources.find((x) => /Elevation|Terrain/.test(x.name))!;
    expect(credits).toContain(`<a href="${escapeHtml(terrain.url)}" rel="noopener noreferrer">${escapeHtml(terrain.name)}</a>`);
    expect(credits).toContain(escapeHtml(terrain.licence));
    for (const holder of ["Land Information New Zealand and the New Zealand Government", "Mapzen/Tilezen", "U.S. Geological Survey", "U.S. NOAA"]) expect(credits, holder).toContain(holder);
    expect(credits).toContain(`<a href="${LICENCE_LINKS.ccBy3Nz}" rel="noopener noreferrer">CC BY 3.0 NZ</a>`);
    // the weather the maps show, from Open-Meteo, under CC BY 4.0
    expect(credits).toContain('<a href="https://open-meteo.com/" rel="noopener noreferrer">Open-Meteo</a>');
    expect(credits).toContain(`<a href="${LICENCE_LINKS.openMeteo}" rel="noopener noreferrer">CC BY 4.0</a>`);
    // the code's licence does not cover the data
    expect(credits).toContain("that licence does not cover the data");
    // every school with the same terrain source has the same licence, so one credit covers them all
    for (const id of ids) {
      const t = meta(id).sources.find((x) => /Elevation|Terrain/.test(x.name));
      if (t?.name === terrain.name) expect(t.licence, id).toBe(terrain.licence);
    }
  });

  it("credits the ground's heights of a school with another source in its own row, and leaves the shared credit as it is", () => {
    const lincoln = schools.find((s) => s.id === "lincoln")!;
    const srtm = { id: "terrain", name: "SRTM, via the AWS Terrain Tiles", url: "https://registry.opendata.aws/terrain-tiles/", licence: "Public domain", snapshotDate: "2026-12-12", provides: "The height of the ground under the map" };
    const elsewhere: PickerSchool = { ...lincoln, about: { ...lincoln.about, meta: { ...lincoln.meta, sources: lincoln.meta.sources.map((x) => (x.id === "terrain" ? srtm : x)) } } };
    const about = pickerPages([schools[0]!, elsewhere], shared).about;
    const r = about.match(/<tr data-school="lincoln">.*?<\/tr>/)![0];
    expect(r).toContain(`<a href="${escapeHtml(srtm.url)}" rel="noopener noreferrer">${escapeHtml(srtm.name)}</a><small>Public domain.</small>`);
    expect(about.match(/<section class="credits" id="shared">[\s\S]*?<\/section>/)![0]).toBe(pages.about.match(/<section class="credits" id="shared">[\s\S]*?<\/section>/)![0]);
    // a school with the first school's source keeps it out of its row
    expect(row("lincoln")).not.toContain("terrain-tiles");
  });

  for (const id of ids) {
    it(`${id}: its row links to each of its own sources and names what its map does not show; its reasons open from /about/#${id}`, () => {
      const r = row(id);
      expect(r).toContain(`<th scope="row">${escapeHtml(lookupWords(words(id), "app.title")!)}</th>`);
      for (const src of meta(id).sources.filter((s) => !/^OpenStreetMap\b|Elevation|Terrain/.test(s.name))) {
        expect(src.url).toMatch(/^https:\/\//);
        expect(r).toContain(`<a href="${escapeHtml(src.url)}" rel="noopener noreferrer">${escapeHtml(src.name)}</a><small>${escapeHtml(src.licence.replace(/\.?$/, "."))}</small>`);
      }
      const missing = missingLayers(aboutOf(id));
      for (const l of missing) expect(r).toContain(escapeHtml(lookupWords(shared, `picker.about.layers.${l}`)!));
      const key = { indoor: "rooms", timetable: "timetable", calendar: "calendar", subjects: "subjects" } as Record<string, string>;
      if (missing.length) {
        expect(r).toContain(`<a href="#${id}">`);
        const w = why(id)!;
        // the anchor inside the closed details, so a browser opens it when the address points there
        expect(w).toMatch(new RegExp(`^<details class="about-school" data-school="${id}"><summary>[^<]*</summary><div id="${id}">`));
        for (const l of missing) expect(w).toContain(`<li data-layer="${l}">${escapeHtml(lookupWords(words(id), `about.limits.${key[l]}`)!)}</li>`);
      }
      // every school's map is reachable at /about/#<id>
      expect(pages.about).toContain(`id="${id}"`);
    });
  }

  it("the University of Auckland's row credits the LiDAR as CC BY asks, and the other source some sizes come from, in view", () => {
    const r = row("uoa");
    expect(r).toContain(`<a href="${escapeHtml(LANDMARK_LIDAR)}" rel="noopener noreferrer">Auckland Part 1 LiDAR point cloud (2024)</a>`);
    for (const text of ["Woolpert", "Regional Software Holdings Limited", "OpenTopography", "Land Information New Zealand", "Creative Commons Attribution 4.0 International", "measured from it by a program"]) expect(r, text).toContain(text);
    expect(r).toContain(`<a href="${LICENCE_LINKS.ccBy4}" rel="noopener noreferrer">CC BY 4.0</a>`);
    expect(r).toContain(`<a href="${escapeHtml(LINZ_ELEVATION_CREDIT)}" rel="noopener noreferrer">`);
    const about = aboutOf("uoa");
    expect(about.landmarks.credits.flatMap((c) => c.buildings)).toContain("820 Kenneth Myers Centre");
    const credits = [...r.matchAll(/<small class="landmark-credit">(.*?)<\/small>/g)].map((m) => m[1]!);
    expect(credits).toHaveLength(about.landmarks.credits.length);
    for (const [k, c] of about.landmarks.credits.entries()) expect(credits[k]).toContain(escapeHtml(c.credit));
    expect(why("uoa")).toContain("No class times yet");
    for (const id of ids.filter((x) => x !== "uoa")) expect(row(id)).not.toContain(escapeHtml(LANDMARK_LIDAR));
  });

  it("a date that is not one is shown as it is", () => {
    expect(longDate("2026-10-13", shared)).toBe("13 October 2026");
    expect(longDate("", shared)).toBe("");
    expect(longDate("soon", shared)).toBe("soon");
  });

  it("a school's page links to its section at /about/ on the root it is served from, or on campusworldmodel.com from any other copy", () => {
    expect(aboutHref("/uoa/", "uoa")).toBe("/about/#uoa");
    expect(aboutHref("/aut/", "aut")).toBe("/about/#aut");
    // The GitHub Pages copy, at /campus-world-model/, has no root of its own.
    expect(aboutHref("/campus-world-model/", "uoa")).toBe(`${SITE}about/#uoa`);
    expect(SITE).toBe("https://campusworldmodel.com/");
  });

  it("a school's page links back to the list of every campus, which the root shows when asked (?all)", () => {
    expect(homeHref("/uoa/", "uoa")).toBe("/");
    expect(homeHref("/campus-world-model/", "uoa")).toBe(SITE);
    expect(schoolsHref("/vuw/", "vuw")).toBe("/?all");
    expect(schoolsHref("/campus-world-model/", "uoa")).toBe(`${SITE}?all`);
    expect(sendsTo(schoolsHref("/vuw/", "vuw"), "vuw")).toBeUndefined();
  });
});
