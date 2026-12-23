// Every school's acceptance but the University of Auckland's (docs/schools/DESIGN.md, section 8):
// run with SCHOOL=<id>, which serves the school's own build at /<id>/. The tests read what to
// expect from the school's own files: its published data (data/meta.json, data/campus.json, from
// the page's own address) and its words (src/schools/<id>/locales/en.json).
import fs from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import type { Words } from "../../src/shared/school.ts";
import type { Building, CampusData, Layer, Meta } from "../../src/shared/types.ts";
import { createVenueServer } from "../../scripts/venue/server.ts";
import { socialOf } from "../../src/shared/socialPlaces.ts";
import { lookupWords, overlayWords } from "../../src/shared/words.ts";
import { bodyRequests, expectRealRender, holdRoomNotice, open, openStrip, params, roomSockets, settle, shot } from "../helpers.ts";

const SCHOOL = process.env.SCHOOL || "uoa";
const DAY = "?light=day&time=preview&date=2026-03-20&t=15:00";

/** The school's words, src/schools/<id>/locales/en.json. */
const words = JSON.parse(fs.readFileSync(`src/schools/${SCHOOL}/locales/en.json`, "utf8")) as {
  app: { title: string; documentTitle: string };
  about: { unofficial: string; limits: Record<string, string> };
};

/** Every text as the page shows it: the school's words over the shared ones (src/shared/words.ts). */
const texts = overlayWords(JSON.parse(fs.readFileSync("src/i18n/locales/en.json", "utf8")) as Words, words as unknown as Words);
const text = (key: string) => lookupWords(texts, key)!;

async function published<T>(page: Page, file: string): Promise<T> {
  return page.evaluate((f) => fetch(`data/${f}`).then((r) => r.json()), file) as Promise<T>;
}

/** The code a building is known by (buildingCode in src/ui/common.tsx): none for a building from OpenStreetMap with no ref. */
const code = (b: Building) => b.ref ?? (b.osm ? "" : b.id);
/** What its label shows first: its code, else its name. */
const shown = (b: Building) => code(b) || b.name.en;

/**
 * How many of a campus's buildings are asked to carry a label: more than half of them, but of no more
 * than 52. Labels give way to each other where they would overlap, so not every one shows at once,
 * and a view holds about 40 building labels apart: Otago's Dunedin campus, 94 buildings, shows 27 to
 * 42 as it is framed wider or closer, and Nanjing University's Gulou campus, 78, about 27. So a campus
 * of more than 52 buildings is asked for more than 26 (as many as VUW's Kelburn, 52, has). For every
 * other campus this is the half it was asked for before.
 */
const asked = (buildings: number) => Math.min(buildings, 52) / 2;

test.beforeEach(() => {
  test.skip(SCHOOL === "uoa", "the University of Auckland has its own specs");
});

test(`${SCHOOL}: the page loads at /${SCHOOL}/ and the canvas is a real picture`, async ({ page }) => {
  await open(page, DAY);
  expect(new URL(page.url()).pathname).toBe(`/${SCHOOL}/`);
  await expect(page).toHaveTitle(words.app.documentTitle);
  await expect(page.locator(".brand-name")).toHaveText(words.app.title);
  await expectRealRender(page, 12);
  await shot(page, `schools-${SCHOOL}-day`);
});

test(`${SCHOOL}: the page names its one address and its picture, and says in its HTML what the map shows`, async ({ page, request }) => {
  await open(page, DAY);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://campusworldmodel.com/${SCHOOL}/`);
  await expect(page.locator('meta[property="og:image"]')).toHaveAttribute("content", `https://campusworldmodel.com/${SCHOOL}/og.jpg`);
  const picture = await request.get("og.jpg");
  expect(picture.ok()).toBe(true);
  expect(picture.headers()["content-type"]).toMatch(/^image\/jpeg/);
  const data = JSON.parse((await page.locator('script[type="application/ld+json"]').textContent())!) as Record<string, unknown>;
  expect(data).toMatchObject({ "@type": "WebApplication", name: words.app.title, url: `https://campusworldmodel.com/${SCHOOL}/` });
  const meta = await published<Meta>(page, "meta.json");
  const html = await (await request.get("")).text();
  expect(html).toContain('<section id="summary" class="sr-only" aria-labelledby="summary-title">');
  expect(html).toContain(`Buildings on the map: ${meta.coverage.buildingsOnMap.toLocaleString("en-NZ")}.`);
  const box = (await page.locator("#summary").boundingBox())!;
  expect(box.width * box.height).toBeLessThanOrEqual(1);
});

test(`${SCHOOL}: the building list names every building, and each opens on the 3D map`, async ({ page }) => {
  await open(page, DAY);
  const campus = await published<CampusData>(page, "campus.json");
  await page.goto("buildings/");
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://campusworldmodel.com/${SCHOOL}/buildings/`);
  const links = await page.locator("main li a").evaluateAll((els) => els.map((a) => a.getAttribute("href")));
  for (const b of campus.buildings) expect(links, b.id).toContain(`../?building=${encodeURIComponent(b.id)}`);
  const first = [...campus.buildings].find((b) => !b.offMap)!;
  await page.locator(`main li a[href="../?building=${encodeURIComponent(first.id)}"]`).first().click();
  await settle(page);
  expect(new URL(page.url()).searchParams.get("building")).toBe(first.id);
  await expect(page.locator("#building-bar")).toContainText(first.name.en);
});

test(`${SCHOOL}: the main buildings carry labels with their codes`, async ({ page }) => {
  await open(page, DAY);
  const campus = await published<CampusData>(page, "campus.json");
  // The buildings of the central area, which the map opens on; a campus in an area of its own
  // (`area`) has its own test below.
  const onMap = campus.buildings.filter((b) => !b.offMap && !b.area);
  // The labels laid out on screen ("on"), by the code (or the name) each shows first.
  const labels = await page.locator(".lbl-building.on").evaluateAll((els) => els.map((el) => el.querySelector("b")?.textContent ?? ""));
  const labelled = onMap.filter((b) => labels.includes(shown(b)));
  expect(labelled.length, `labelled: ${labelled.map(shown).join(", ")}`).toBeGreaterThan(asked(onMap.length));
  // The tallest buildings stand above the rest, so their labels show.
  for (const b of [...onMap].sort((a, z) => z.height - a.height).slice(0, 3)) expect(labelled.map(shown), `${shown(b)}`).toContain(shown(b));
});

test(`${SCHOOL}: Street Walk starts on open ground beside the school's own first place (src/schools/<id>/social.ts), facing it`, async ({ page }) => {
  const social = socialOf(SCHOOL)!;
  const asked = bodyRequests(page);
  await open(page, DAY);
  await page.locator("#view-mode-walk").click();
  const walker = () =>
    page.evaluate(() => (window.__scene! as unknown as { walkers: { state(n: string): { at: [number, number] } | undefined } }).walkers.state("Walker")?.at.slice());
  await expect.poll(walker).toBeTruthy();
  const at = (await walker()) as [number, number];
  // on the walker's own open ground, within a few metres of the place the file gives, never at the campus's middle
  expect(Math.hypot(at[0] - social.walkStart.at[0], at[1] - social.walkStart.at[1])).toBeLessThan(10);
  await expectRealRender(page, 12);
  // The cover over a starting walk (WalkLoader.tsx) lifts once its buildings are in, before the picture is taken.
  await expect(page.locator("#walk-loader")).toHaveCount(0, { timeout: 45_000 });
  // A visitor's own figure is drawn from code, so neither the map nor the walk downloads the 2 MB body.
  expect(asked()).toBe(0);
  await shot(page, `schools-${SCHOOL}-walk-start`);
});

test(`${SCHOOL}: the map joins no live room; Street Walk joins this school's, says so, and the map leaves it`, async ({ page }) => {
  const server = createVenueServer({ host: "127.0.0.1", port: 0 });
  const { url } = await server.listen();
  try {
    await page.addInitScript((u) => {
      if (location.origin.startsWith("http")) localStorage.setItem("campus-venue:url", u);
    }, url);
    await holdRoomNotice(page);
    const sockets = roomSockets(page);
    await open(page, DAY);
    await page.waitForTimeout(1000);
    expect(sockets().opened).toBe(0);
    await expect(page.locator("#social-sidebar")).toContainText("You are looking at the map");
    await shot(page, `schools-${SCHOOL}-social-map`);
    await page.locator("#social-walk-in").click();
    await expect(page.locator("#walk-loader")).toHaveCount(0, { timeout: 45_000 });
    await expect(page.locator("#room-notice")).toContainText("your name, your look and where you are");
    expect(sockets()).toEqual({ opened: 1, open: 1 });
    await shot(page, `schools-${SCHOOL}-room-notice`);
    await page.locator("#view-mode-map").click();
    await expect.poll(() => sockets().open).toBe(0);
    await expect(page.locator("#room-notice")).toHaveCount(0);
  } finally {
    await server.close();
  }
});

test(`${SCHOOL}: the campus panel links back to the page of every school's map`, async ({ page }) => {
  await open(page, DAY);
  // the root this page is served from (the Cloudflare site and its previews serve a school at /<id>/), or the site's
  const home = new URL(page.url()).pathname.startsWith(`/${SCHOOL}/`) ? "/" : "https://campusworldmodel.com/";
  // shut, the row at the foot of the screen has no link (the maintainer, 2026-11-11: in the panel only)
  await expect(page.locator(".campus-dock a")).toHaveCount(0);
  // open: after the campuses
  await openStrip(page);
  const link = page.locator(".campus-tabs #all-schools");
  await expect(link).toBeVisible();
  await expect(link).toHaveAttribute("href", `${home}?all`);
});

test(`${SCHOOL}: each campus in an area of its own opens from the campus picker, with its buildings labelled`, async ({ page }) => {
  await open(page, DAY);
  const campus = await published<CampusData>(page, "campus.json");
  const remote = campus.campuses.filter((c) => c.onMap && c.area);
  test.skip(remote.length === 0, "the school has no campus away from the central area");
  for (const c of remote) {
    await openStrip(page);
    await page.locator("#campus-more").selectOption(c.id);
    await settle(page);
    expect(params(page).get("campus")).toBe(c.id);
    const own = campus.buildings.filter((b) => b.campus === c.id && !b.offMap);
    const labels = await page.locator(".lbl-building.on").evaluateAll((els) => els.map((el) => el.querySelector("b")?.textContent ?? ""));
    const labelled = own.filter((b) => labels.includes(shown(b)));
    expect(labelled.length, `${c.id}, labelled: ${labelled.map(shown).join(", ")}`).toBeGreaterThan(asked(own.length));
    await expectRealRender(page, 12);
    await shot(page, `schools-${SCHOOL}-campus-${c.id}`);
  }
});

test(`${SCHOOL}: each absent layer says why, in the status strip and the time panel, and links to its reason in About`, async ({ page }) => {
  await open(page, DAY);
  const meta = await published<Meta>(page, "meta.json");
  const absent = (Object.entries(meta.layers ?? {}) as [Layer, string][]).filter(([, v]) => v !== "usable").map(([l]) => l);
  test.skip(absent.length === 0, "every layer is usable");

  await openStrip(page);
  const strip = page.locator("#status-absent");
  await expect(strip).toBeVisible();
  for (const layer of absent) await expect(strip).toContainText(text(`status.layer.${layer}`));
  // About, with each reason, is on the page at the site's root (tests/picker.test.ts).
  await expect(strip.getByRole("link", { name: "Why?" })).toHaveAttribute("href", `/about/#${SCHOOL}`);

  if (absent.includes("calendar")) {
    // The time is in Settings (SettingsPopover.tsx), as on the University of Auckland's map.
    await page.locator("#settings-button").click();
    await page.locator("#settings-menu #settings-time-btn").click();
    await expect(page.locator("#no-calendar-note")).toHaveText(words.about.limits.calendar!);
    await expect(page.locator(".time-panel .status-line")).toHaveText(text("time.noCalendar"));
    // No term, break or teaching day is named, and none is offered.
    await expect(page.locator("#preview-teaching-day")).toHaveCount(0);
    await shot(page, `schools-${SCHOOL}-time`);
  }
});

test(`${SCHOOL}: a building opens on its card, framed, with how its height was found and its source`, async ({ page }) => {
  await open(page, DAY);
  const campus = await published<CampusData>(page, "campus.json");
  const meta = await published<Meta>(page, "meta.json");
  const b = [...campus.buildings].filter((x) => !x.offMap).sort((a, z) => z.height - a.height)[0]!;
  await open(page, `${DAY}&building=${encodeURIComponent(b.id)}`);
  const bar = page.locator("#building-bar");
  if (code(b)) await expect(bar.locator(".building-id b")).toHaveText(code(b));
  else await expect(bar.locator(".building-id b")).toHaveCount(0);
  await expect(bar).toContainText(b.name.en);
  if (b.floors.length === 0) {
    await expect(page.locator(".floors")).toHaveCount(0);
    await expect(bar).toContainText(`${b.height} m high`);
    await expect(page.locator("#height-note")).toContainText({ "floor-count": "floors", "osm-height": "height tag", "osm-levels": "number of levels", estimated: "Height estimated" }[b.heightSource]);
  }
  if (b.osm) await expect(page.locator("#building-source a")).toHaveAttribute("href", `https://www.openstreetmap.org/${b.osm}`);
  // A building with no code is not said to have one.
  if (b.osm && !code(b)) await expect(page.locator("#building-source a")).not.toContainText("code");
  if (meta.layers?.indoor && meta.layers.indoor !== "usable") await expect(page.locator("#no-indoor-note")).toHaveText(words.about.limits.rooms!);
  await shot(page, `schools-${SCHOOL}-building`);
  // Framed: the building stands on screen, closer than in the campus view.
  const point = await page.evaluate((id) => window.__scene!.screenPoint("building", id), b.id);
  expect(point, "a point of the building on screen").toBeDefined();
  const zoom = (await page.evaluate(() => window.__scene!.cameraState())).zoom;
  await open(page, DAY);
  expect(zoom).toBeGreaterThan((await page.evaluate(() => window.__scene!.cameraState())).zoom);
});

test(`${SCHOOL}: search finds a building by its name and by its code`, async ({ page }) => {
  await open(page, DAY);
  const campus = await published<CampusData>(page, "campus.json");
  // A building whose name does not hold its code, so the two searches differ; or one with no code.
  const b = campus.buildings.find((x) => !x.offMap && (!code(x) || (x.name.en !== code(x) && !x.name.en.startsWith(code(x)))))!;
  await page.locator("#search-button").click();
  const input = page.locator("#search-input");
  for (const query of [b.name.en, code(b)].filter(Boolean)) {
    await input.fill(query);
    await expect(page.locator(".results li.type-building", { hasText: b.name.en }).first(), query).toBeVisible();
  }
  await page.locator(".results li.type-building", { hasText: b.name.en }).first().locator("button.result-main").click();
  await expect(page).toHaveURL(new RegExp(`[?&]building=${encodeURIComponent(b.id)}(&|$)`));
  if (code(b)) await expect(page.locator("#building-bar .building-id b")).toHaveText(code(b));
  else await expect(page.locator("#building-bar .building-id b")).toHaveCount(0);
});

test(`${SCHOOL}: ?lang= falls back to English, in the school's words`, async ({ page }) => {
  await open(page, "?lang=zz");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator(".brand-name")).toHaveText(words.app.title);
  await expect(page).toHaveTitle(words.app.documentTitle);
});

test(`${SCHOOL}: on a phone the top bar holds the name, Search and Settings side by side, down to 360 px, with the source link and the time in Settings`, async ({ page }) => {
  const campus = { buildings: [] as Building[] };
  for (const width of [390, 360]) {
    await page.setViewportSize({ width, height: 780 });
    await open(page, "?light=day");
    if (!campus.buildings.length) campus.buildings = (await published<CampusData>(page, "campus.json")).buildings;
    const b = campus.buildings.find((x) => !x.offMap)!;
    for (const query of ["?light=day", `?light=day&building=${encodeURIComponent(b.id)}`]) {
      await open(page, query);
      expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
      const boxes = await page.locator(".topbar > *:not(.topbar-spacer)").evaluateAll((els) =>
        els
          .map((el) => el.getBoundingClientRect())
          .filter((r) => r.width > 0)
          .map((r) => ({ left: r.left, right: r.right, width: r.width })),
      );
      // The name (with its campus) or, inside a building, the way back; Search; Settings.
      expect(boxes.length).toBe(3);
      expect(boxes[0]!.left).toBeGreaterThanOrEqual(0);
      expect(boxes.at(-1)!.right, `${width} px, ${query}`).toBeLessThanOrEqual(width);
      for (let i = 1; i < boxes.length; i++) expect(boxes[i]!.left, `${width} px, ${query}, item ${i}`).toBeGreaterThanOrEqual(boxes[i - 1]!.right);
      for (const box of boxes) expect(box.width).toBeGreaterThanOrEqual(36);
      // The source link and the time are reachable inside Settings.
      await page.locator("#settings-button").click();
      await expect(page.locator("#settings-menu #repo-link")).toBeVisible();
      await expect(page.locator("#settings-menu #settings-time-btn")).toBeVisible();
      await page.locator("#settings-close").click();
    }
  }
  await open(page, "?light=day");
  await shot(page, `schools-${SCHOOL}-phone-360`);
});
