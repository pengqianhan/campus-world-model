// The pages at the root of the Cloudflare site (docs/schools/DESIGN.md, section 7), all static HTML:
// - index.html, the root. Since 2026-12-16 (the maintainer; PROGRESS.md, "Decisions", One map a campus) a visitor
//   does not choose here: a script in its head sends them on to the campus they last opened, or to the first on the
//   list (ROOT_SCRIPT). What it shows is the list of campuses, for search engines, for a browser that runs no
//   script, and for a visitor who asked for it (?all, the "All schools" link on each map).
// - about/index.html, About: the unofficial notice, and for each school its sources with their licences and what
//   its map does not show (scripts/lib/about.ts). Its anchors are the schools' ids, /about/#<id>.
// - 404.html, the page an unknown path gets, with status 404: the list of campuses again.
// Each school's line comes from its meta.json and its words, and every other text from the picker.* keys of
// src/i18n/locales/en.json. A school's `reo`, shown under its name, is its name in te reo Māori as the school gives
// it on its own site: the University of Auckland's and AUT's home pages, read on 2026-10-27 through
// scripts/research/polite.mjs, robots.txt first ("Waipapa Taumata Rau", the University's title and logo, its home
// page redirecting once; "Te Wānanga Aronui o Tāmaki Makau Rau", AUT's welcome), and VUW's pages as
// docs/schools/vuw.md quotes them, its copyright page in the recon of 2026-10-22 ("Te Herenga Waka"), UC's own text
// as docs/schools/uc.md quotes it ("Te Whare Wānanga o Waitaha"), and the title of Massey's home page as
// docs/schools/massey.md quotes it ("Te Kunenga ki Pūrehuroa"). scripts/build-root.ts writes the pages in the
// deploy jobs; tests/picker.test.ts checks them.
import fs from "node:fs";
import path from "node:path";
import type { Words } from "../../src/shared/school.ts";
import { LANDMARK_LIDAR, LAST_SCHOOL_KEY, LINZ_ELEVATION_CREDIT, REPO } from "../../src/app/links.ts";
import type { Meta } from "../../src/shared/types.ts";
import { lookupWords, overlayWords } from "../../src/shared/words.ts";
import { ICON_BOXES, ICON_PATHS } from "../../src/ui/icons.ts";
import { type SchoolAbout, aboutBodyHtml } from "./about.ts";
import { SITE_NAME, type SitemapEntry, headTags, isoDate, jsonLd, siteUrl } from "./seo.ts";

/** A school on the list, with what its line and its section of About are made from. */
export interface PickerSchool {
  id: string;
  /** The school's words: src/i18n/locales/en.json with its overlay laid over it, as its page's head has them. */
  words: Words;
  /** Its published meta.json. */
  meta: Meta;
  /** What its section of About is made from (scripts/lib/about.ts, loadSchoolAbout). */
  about: SchoolAbout;
}

/** How much of a school the site shows, in the forms of docs/schools/DESIGN.md, section 2. */
export type Form = "floors" | "roomCodes" | "buildings";

/**
 * A school's form, from its meta.json. A layer with no verdict is the school's own and usable: the
 * University of Auckland's meta.json gives none. Indoor data that is not usable leaves the
 * buildings only; usable indoor data with floor-plan shapes is floors and rooms, and without them
 * rooms by code.
 */
export function schoolForm(meta: Meta): Form {
  if ((meta.layers?.indoor ?? "usable") !== "usable") return "buildings";
  if (meta.coverage.planShapes > 0) return "floors";
  if (meta.coverage.rooms > 0) return "roomCodes";
  return "buildings";
}

/** The date of a school's campus snapshot: that of its first source, the one its buildings come from (scripts/build-data.ts puts it first). */
export function campusSnapshot(meta: Meta): string {
  const date = meta.sources[0]?.snapshotDate;
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`meta.json gives no campus snapshot date as YYYY-MM-DD: ${JSON.stringify(date)}`);
  return date;
}

/** The words of a school as its page's head has them (vite.config.ts): the shared English words with its overlay, if it has one. */
export function schoolWords(root: string, id: string, shared: Words): Words {
  const overlay = path.join(root, "src", "schools", id, "locales", "en.json");
  return overlayWords(shared, fs.existsSync(overlay) ? (JSON.parse(fs.readFileSync(overlay, "utf8")) as Words) : undefined);
}

/** Text made safe for HTML, in an element or in a quoted attribute. */
export function escapeHtml(text: string): string {
  return text.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;").replace(/'/g, "&#39;");
}

/** The text of a key, which must exist, with each {name} filled in. */
export function word(words: Words, key: string, params: Record<string, string> = {}): string {
  const text = lookupWords(words, key);
  if (text === undefined) throw new Error(`src/i18n/locales/en.json has no text for "${key}"`);
  return text.replace(/\{(\w+)\}/g, (all, name: string) => params[name] ?? all);
}

/** A date such as 2026-10-13 in long form, "13 October 2026", in the words' own locale (_meta.intl). */
function longDate(date: string, shared: Words): string {
  const [y, m, d] = date.split("-").map(Number) as [number, number, number];
  const locale = lookupWords(shared, "_meta.intl") ?? "en-NZ";
  return new Intl.DateTimeFormat(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

/** The facts each school's line shows, as plain text, in the order they are shown. */
export function schoolLine(school: PickerSchool, shared: Words) {
  const date = campusSnapshot(school.meta);
  return {
    id: school.id,
    href: `/${school.id}/`,
    site: word(school.words, "app.title"),
    name: word(shared, `picker.schools.${school.id}.name`),
    reo: lookupWords(shared, `picker.schools.${school.id}.reo`),
    city: word(shared, `picker.schools.${school.id}.city`),
    form: word(shared, `picker.form.${schoolForm(school.meta)}`),
    date,
    snapshot: word(shared, "picker.snapshot", { date: longDate(date, shared) }),
    /** The picture on its card: its map as it opens, docs/thumbs/<id>.jpg (scripts/research/thumbs.mjs), at the site's /thumbs/. */
    thumb: `/thumbs/${school.id}.jpg`,
    /** Whether its map shows class times: its timetable is loaded (schedule.json), as About tells it. */
    timetable: school.about.schedule.available,
  };
}

/** The country of this site's schools: the list is grouped by country, for when a school elsewhere joins. */
export const OWN_COUNTRY = "New Zealand";

/**
 * The script in the root's head (the maintainer, 2026-12-16), run before anything is drawn:
 * 1. An address from before /about/ (#about, #about-<id>, which school pages and search engines still give) goes to
 *    About, to that school's section.
 * 2. ?all, the "All schools" link on each map, stays: the page shows the list.
 * 3. Otherwise the visitor goes on to the campus they last opened, as its page noted it in localStorage
 *    (LAST_SCHOOL_KEY, src/main.ts), if it is still on the list, or to the first on the list.
 * The page is hidden while it goes, so the list does not flash.
 */
export function rootScript(ids: readonly string[]): string {
  return `(function(){var ids=${JSON.stringify(ids)};var go=function(to){document.documentElement.className+=" going";location.replace(to)};` +
    `var m=/^#about(?:-([a-z][a-z0-9-]*))?$/.exec(location.hash);if(m){go("/about/"+(m[1]?"#"+m[1]:""));return}` +
    `if(/(^|&)all(=|&|$)/.test(location.search.slice(1)))return;` +
    `var id=null;try{id=localStorage.getItem(${JSON.stringify(LAST_SCHOOL_KEY)})}catch(e){}` +
    `if(ids.indexOf(id)<0)id=ids[0];go("/"+id+"/")})();`;
}

// The project's palette (src/ui/styles.css and src/scene/palette.ts): the map's sky and ground
// behind, the panels' ink, and the accent #ffb454. No university's colours and no logo.
export const STYLE = `
:root{--ink:#0f1b25;--panel:#14222e;--text:#eef3f6;--muted:#a3b3bf;--accent:#ffb454;--accent-ink:#a65400;--card:#ffffff;--line:#d3dde3;--sky:#dfe8ec;--ground:#e9e5da;--edge:#8b7b62;
--font:"Segoe UI Variable Text","Segoe UI",system-ui,-apple-system,"Helvetica Neue","Noto Sans",Arial,sans-serif;
--font-display:"Iowan Old Style","Palatino Linotype",Palatino,"Book Antiqua",Georgia,"Noto Serif",serif}
*{box-sizing:border-box}
html{background:var(--sky)}
html.going body{visibility:hidden}
body{margin:0;min-height:100vh;background:linear-gradient(180deg,var(--sky) 0%,var(--ground) 100%);color:var(--ink);font:16px/1.5 var(--font)}
main{max-width:56rem;margin:0 auto;padding:56px 16px 48px}
h1{margin:0 0 8px;font:600 2.25rem/1.15 var(--font-display);overflow-wrap:anywhere}
.lead{margin:0 0 16px;color:#33424d}
.notice{margin:0;padding:10px 14px;border-left:4px solid var(--accent);border-radius:8px;background:rgba(255,255,255,.6);font-size:.9375rem}
.schools{display:grid;grid-template-columns:repeat(auto-fill,minmax(16rem,1fr));gap:12px;margin:12px 0 0;padding:0;list-style:none}
.schools>li{position:relative;padding:16px 18px;border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--ink);box-shadow:0 4px 16px rgba(15,27,37,.06)}
.schools>li:hover{border-color:var(--accent);box-shadow:0 6px 22px rgba(15,27,37,.12)}
.schools>li:focus-within{outline:2px solid var(--accent);outline-offset:3px}
.site{margin:0 0 2px;color:var(--accent-ink);font:600 .75rem/1.3 var(--font);letter-spacing:.06em;text-transform:uppercase}
.schools h3{margin:0 0 6px;font:600 1.25rem/1.25 var(--font-display);overflow-wrap:anywhere}
.schools h3 a{color:inherit;text-decoration:none}
.schools h3 a::before{content:"";position:absolute;inset:0;border-radius:12px}
.schools h3 a:focus{outline:none}
.country{margin:32px 0 0;font:600 1.5rem/1.2 var(--font-display)}
.reo{margin:-2px 0 6px;color:#33424d;font:1rem/1.3 var(--font-display);overflow-wrap:anywhere}
.facts{display:flex;flex-wrap:wrap;gap:2px 14px;margin:0;color:#4a5a66;font-size:.875rem}
.masthead{display:flex;flex-wrap:wrap-reverse;align-items:center;justify-content:space-between;gap:8px 20px;margin:0 0 8px}
.masthead h1{margin:0}
.top{display:flex;align-items:center;gap:4px;margin-left:auto}
.top a{display:inline-flex;align-items:center;justify-content:center;min-width:40px;min-height:40px;padding:0 10px;border-radius:10px;color:#33424d;font:600 .9375rem/1 var(--font);text-decoration:none}
.top a:hover{background:rgba(255,255,255,.6);color:var(--ink)}
.top a:focus-visible{outline:2px solid var(--ink);outline-offset:2px}
.top svg{width:22px;height:22px}
@media (max-width:560px){main{padding-top:20px}}
.credits{margin:0 0 16px;font-size:.9375rem;color:#33424d}
.credits ul{margin:0;padding-left:18px}
.credits p{margin:6px 0 0}
.schools-data small{display:block;margin:2px 0 0;font-size:.8125rem;color:#4a5a66}
.schools-data td>div+div{margin-top:8px}
.schools-data td:last-child{width:30%}
.credits a,.lead a,.schools-data a,.about-school a{color:#0b4f7c}
.schools-data{width:100%;border-collapse:collapse;font-size:.9375rem;background:rgba(255,255,255,.6);border-radius:12px;overflow:hidden}
.schools-data th,.schools-data td{padding:8px 12px;text-align:left;vertical-align:top;border-bottom:1px solid rgba(0,0,0,.06)}
.schools-data thead th{font-weight:600;color:#33424d}
.schools-data tbody th{font-weight:600;white-space:nowrap}
main>h2,.credits h2{margin:24px 0 8px;font:600 1.25rem/1.25 var(--font-display)}
.about-school{margin:6px 0;padding:8px 14px;border-radius:10px;background:rgba(255,255,255,.6);font-size:.9375rem}
.about-school summary{cursor:pointer;font-weight:600}
.about-school ul{margin:6px 0 0;padding-left:18px}
.about-school p{margin:6px 0 0}
@media (max-width:640px){.schools-data tbody th{white-space:normal}.schools-data th,.schools-data td{padding:6px 8px}}
html.select{background:var(--panel)}
.select body{background:radial-gradient(120% 80% at 50% 0%,#1d3242 0%,var(--panel) 55%,var(--ink) 100%);color:var(--text)}
.select main{max-width:76rem}
.select .lead{color:var(--muted)}
.select .notice{border-left-color:var(--accent);background:rgba(255,255,255,.05);color:var(--muted)}
.select .top a{color:var(--muted)}
.select .top a:hover{background:rgba(255,255,255,.08);color:var(--text)}
.select .top a:focus-visible{outline-color:var(--accent)}
.select .country{color:var(--text)}
.select .schools{grid-template-columns:repeat(auto-fill,minmax(17rem,1fr));gap:16px}
.select .schools>li{padding:0;overflow:hidden;border-color:rgba(255,255,255,.08);background:#1a2a37;color:var(--text);box-shadow:0 6px 24px rgba(0,0,0,.25);transition:transform .15s ease-out,border-color .15s ease-out}
.select .schools>li:hover{border-color:var(--accent);box-shadow:0 10px 32px rgba(0,0,0,.35);transform:translateY(-3px)}
.select .thumb{display:block;width:100%;height:auto;aspect-ratio:16/10;object-fit:cover;background:#2a3b48}
.select .info{padding:12px 16px 16px}
.select .site{color:var(--accent)}
.select .reo{color:var(--muted)}
.select .facts{color:var(--muted)}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin:10px 0 0;padding:0;list-style:none}
.tags li{padding:2px 9px;border-radius:999px;background:rgba(255,255,255,.08);color:var(--muted);font-size:.75rem;font-weight:600}
.tags li.on{background:rgba(255,180,84,.18);color:#ffd08f}
.pictures{margin:24px 0 0;color:var(--muted);font-size:.8125rem}
.pictures a{color:#9fd0ff}
@media (prefers-reduced-motion:reduce){.select .schools>li{transition:none}.select .schools>li:hover{transform:none}}
`.trim();

/** The GitHub mark, as the app draws it (src/ui/icons.ts). */
const github = () =>
  `<svg viewBox="${ICON_BOXES.github}" aria-hidden="true" focusable="false"><path d="${ICON_PATHS.github}" fill="currentColor"/></svg>`;

/**
 * The keys of the site's questions and answers, picker.faq.<key>, in their order. Since 2026-11-21 (the maintainer)
 * the page no longer shows them; llms.txt still gives them to AI assistants.
 */
export const FAQ_KEYS = ["what", "shows", "add", "room", "sources", "official", "mistake"] as const;

/** The site's questions, each with its answer, as plain text. */
export function faq(shared: Words): { q: string; a: string }[] {
  return FAQ_KEYS.map((k) => ({ q: word(shared, `picker.faq.${k}.q`), a: word(shared, `picker.faq.${k}.a`) }));
}

/** The root's structured data (scripts/lib/seo.ts): the site and the list of its campuses, in the words the page shows. */
function rootJsonLd(shared: Words, schools: PickerSchool[]): object {
  return {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "WebSite",
        name: SITE_NAME,
        url: siteUrl(),
        description: word(shared, "picker.description"),
        inLanguage: lookupWords(shared, "_meta.intl") ?? "en-NZ",
      },
      {
        "@type": "ItemList",
        name: word(shared, "picker.listLabel"),
        itemListElement: schools.map((s, i) => {
          const l = schoolLine(s, shared);
          return { "@type": "ListItem", position: i + 1, name: `${l.site}: ${l.name}`, url: siteUrl(`${l.id}/`) };
        }),
      },
    ],
  };
}

/** The list of campuses, grouped by country: each school a card linking to its map. */
function schoolList(shared: Words, schools: PickerSchool[]): string {
  const e = escapeHtml;
  const card = (school: PickerSchool) => {
    const s = schoolLine(school, shared);
    // The picture says nothing the card's words do not, so it is left out of what a screen reader reads.
    return [
      `<li data-school="${e(s.id)}">`,
      `<img class="thumb" src="${e(s.thumb)}" width="640" height="400" alt="" loading="lazy" decoding="async">`,
      `<div class="info">`,
      `<p class="site">${e(s.site)}</p>`,
      `<h3><a href="${e(s.href)}">${e(s.name)}</a></h3>`,
      s.reo ? `<p class="reo" lang="mi">${e(s.reo)}</p>` : "",
      `<p class="facts"><span>${e(s.city)}</span><span>${e(s.snapshot)}</span></p>`,
      `<ul class="tags"><li>${e(s.form)}</li>${s.timetable ? `<li class="on">${e(word(shared, "picker.timetable"))}</li>` : ""}</ul>`,
      `</div>`,
      `</li>`,
    ].join("");
  };
  return [
    `<section id="schools" aria-label="${e(word(shared, "picker.listLabel"))}">`,
    `<h2 class="country">${e(OWN_COUNTRY)}</h2>`,
    `<ul class="schools" aria-label="${e(OWN_COUNTRY)}">`,
    ...schools.map(card),
    `</ul>`,
    // The pictures are the maps, drawn from OpenStreetMap and LINZ data: their credits are About's.
    `<p class="pictures">${e(word(shared, "picker.pictures"))} <a href="/about/#shared">${e(word(shared, "picker.picturesLink"))}</a></p>`,
    `</section>`,
  ].join("\n");
}

/** What a page is: its words, what its head adds, and what it shows under its heading. */
interface PageParts {
  documentTitle: string;
  description: string;
  heading: string;
  /** Head tags beside the shared ones: its address and structured data, or that it is not to be indexed. */
  head: string;
  /** The bar's first link: to About, or from About back to the list. */
  nav: { id: string; href: string; text: string };
  body: string;
  /** The map-select look, dark like the map's panels: the root, ?all and the page for an unknown path. About is not. */
  select?: boolean;
}

function page(shared: Words, p: PageParts): string {
  const e = escapeHtml;
  return `<!doctype html>
<html lang="en"${p.select ? ` class="select"` : ""}>
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="theme-color" content="${p.select ? "#14222e" : "#dfe8ec"}">
<meta name="description" content="${e(p.description)}">
<meta property="og:title" content="${e(p.documentTitle)}">
<meta property="og:description" content="${e(p.description)}">
<meta property="og:type" content="website">
${p.head}
<link rel="icon" type="image/svg+xml" href="/favicon.svg">
<title>${e(p.documentTitle)}</title>
<style>${STYLE}</style>
</head>
<body>
<main>
<header class="masthead">
<h1>${e(p.heading)}</h1>
<nav class="top" aria-label="${e(word(shared, "picker.navLabel"))}">
<a id="${e(p.nav.id)}" href="${e(p.nav.href)}">${e(p.nav.text)}</a>
<a id="repo-link" href="${e(REPO)}" rel="noopener noreferrer" aria-label="${e(word(shared, "about.repo"))}" title="${e(word(shared, "about.repo"))}">${github()}</a>
</nav>
</header>
${p.body}
</main>
</body>
</html>
`;
}

/**
 * The root, index.html, and the page for an unknown path, 404.html, for the schools on the list in its order, and
 * About, about/index.html. The root's head carries the script that sends a visitor on (rootScript); the page for
 * an unknown path asks not to be indexed and runs nothing.
 */
export function pickerPages(schools: PickerSchool[], shared: Words): { index: string; notFound: string; about: string } {
  if (schools.length === 0) throw new Error("the root needs one school or more");
  const e = escapeHtml;
  const ids = schools.map((s) => s.id);
  const aboutNav = { id: "about-link", href: "/about/", text: word(shared, "nav.about") };
  const listBody = (lead: string) => [`<p class="lead">${e(lead)}</p>`, `<p class="notice">${e(word(shared, "picker.notice"))}</p>`, schoolList(shared, schools)].join("\n");
  const index = page(shared, {
    documentTitle: word(shared, "picker.documentTitle"),
    description: word(shared, "picker.description"),
    heading: word(shared, "picker.heading"),
    head: [
      `<script>${rootScript(ids)}</script>`,
      headTags({ url: siteUrl(), image: siteUrl("og.jpg"), imageAlt: word(shared, "picker.imageAlt") }),
      jsonLd(rootJsonLd(shared, schools)),
    ].join("\n"),
    nav: aboutNav,
    body: listBody(word(shared, "picker.lead")),
    select: true,
  });
  const notFound = page(shared, {
    documentTitle: word(shared, "picker.notFound.documentTitle"),
    description: word(shared, "picker.description"),
    heading: word(shared, "picker.notFound.heading"),
    head: `<meta name="robots" content="noindex">`,
    nav: aboutNav,
    body: listBody(word(shared, "picker.notFound.lead")),
    select: true,
  });
  const links = { repo: REPO, landmarkLidar: LANDMARK_LIDAR, linzElevationCredit: LINZ_ELEVATION_CREDIT };
  const about = page(shared, {
    documentTitle: word(shared, "picker.about.documentTitle"),
    description: word(shared, "picker.about.lead"),
    heading: word(shared, "picker.about.heading"),
    head: headTags({ url: siteUrl("about/"), image: siteUrl("og.jpg"), imageAlt: word(shared, "picker.imageAlt") }),
    nav: { id: "schools-link", href: "/?all", text: word(shared, "picker.about.back") },
    body: [
      `<p class="lead">${e(word(shared, "picker.about.lead"))} <a href="${e(REPO)}" rel="noopener noreferrer">${e(word(shared, "about.repo"))}</a></p>`,
      aboutBodyHtml(schools.map((s) => ({ id: s.id, site: word(s.words, "app.title"), words: s.words, about: s.about })), shared, links),
    ].join("\n"),
  });
  return { index, notFound, about };
}

/** A school as the maps' own list of campuses has it (schools.json, src/ui/SchoolsPanel.tsx): its text in each language the site has words in. */
export interface SchoolsJsonEntry {
  id: string;
  href: string;
  site: string;
  reo?: string;
  thumb: string;
  timetable: boolean;
  text: Record<string, { name: string; city: string; form: string }>;
}

/**
 * schools.json, at the site's root: the list of campuses for the maps' own panel, in the order of the root's list.
 * `languages` are the locale files' words by their code (en, zh); a language whose words lack a school's name,
 * city or form falls back to English for it.
 */
export function schoolsJson(schools: PickerSchool[], shared: Words, languages: Record<string, Words>): { schools: SchoolsJsonEntry[] } {
  return {
    schools: schools.map((school) => {
      const s = schoolLine(school, shared);
      const form = schoolForm(school.meta);
      const text = Object.fromEntries(
        Object.entries(languages).map(([code, w]) => {
          const or = (key: string, fallback: string) => lookupWords(w, key) ?? fallback;
          return [code, { name: or(`picker.schools.${s.id}.name`, s.name), city: or(`picker.schools.${s.id}.city`, s.city), form: or(`picker.form.${form}`, s.form) }];
        }),
      );
      return { id: s.id, href: s.href, site: s.site, ...(s.reo ? { reo: s.reo } : {}), thumb: s.thumb, timetable: s.timetable, text };
    }),
  };
}

/**
 * The pages of the sitemap: the root and About, dated by the newest school's data, then each school's page and the
 * pages under it, its building list and its buildings' pages (buildingPagePaths in scripts/lib/building-pages.ts),
 * dated by its meta.json's generatedAt.
 */
export function sitemapEntries(schools: PickerSchool[], pagesUnder: Record<string, string[]>): SitemapEntry[] {
  const pages = schools.flatMap((s) => {
    const lastmod = isoDate(s.meta.generatedAt);
    const under = pagesUnder[s.id];
    if (!under) throw new Error(`no pages given under ${s.id}`);
    return [`${s.id}/`, ...under.map((p) => `${s.id}/${p}`)].map((p) => ({ url: siteUrl(p), lastmod }));
  });
  const newest = pages.map((p) => p.lastmod).sort().at(-1);
  return [{ url: siteUrl(), lastmod: newest }, { url: siteUrl("about/"), lastmod: newest }, ...pages];
}

/**
 * llms.txt (llmstxt.org): the site in Markdown for AI assistants. What it is, each school's map with its line from
 * the root, the site's questions with their answers (which no page shows), the addresses that open a place on a
 * map, and the links to About and the source code. Every text comes from the picker.* words.
 */
export function llmsTxt(schools: PickerSchool[], shared: Words): string {
  const maps = schools.map((school) => {
    const s = schoolLine(school, shared);
    const name = s.reo ? `${s.name} (${s.reo})` : s.name;
    return `- [${s.site}](${siteUrl(`${s.id}/`)}): ${name}, ${s.city}. ${s.form}. ${s.snapshot}. [${word(shared, "picker.llms.buildings")}](${siteUrl(`${s.id}/buildings/`)})`;
  });
  const [what, ...rest] = faq(shared);
  return [
    `# ${word(shared, "picker.heading")}`,
    "",
    `> ${word(shared, "picker.description")}`,
    "",
    what!.a,
    "",
    `## ${word(shared, "picker.llms.mapsTitle")}`,
    "",
    ...maps,
    "",
    `## ${word(shared, "picker.faqTitle")}`,
    "",
    ...rest.flatMap(({ q, a }) => [`### ${q}`, "", a, ""]),
    `## ${word(shared, "picker.llms.linksTitle")}`,
    "",
    ...["linkBuilding", "linkFloor", "linkRoom"].map((k) => `- ${word(shared, `picker.llms.${k}`)}`),
    "",
    `## ${word(shared, "picker.llms.moreTitle")}`,
    "",
    `- [${word(shared, "picker.llms.about")}](${siteUrl("about/")})`,
    `- [${word(shared, "picker.llms.repo")}](${REPO})`,
    "",
  ].join("\n");
}
