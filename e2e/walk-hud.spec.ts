// Street Walk's own panels: the cover while it opens, the minimap, the keys beside a ride and aboard
// it, and the menu Esc opens.
import { expect, test, type Page } from "@playwright/test";
import { open } from "./helpers.ts";

type Reply = Record<string, unknown> & { error?: string };

const QUERY = "light=day&time=preview&date=2026-03-20&t=15:00";
// As walker.spec.ts: a smaller window, which CI draws faster in software.
test.use({ viewport: { width: 1100, height: 720 } });

async function walker(page: Page, command: string, args: Record<string, unknown> = {}): Promise<Reply> {
  return page.evaluate(([c, a]) => window.__walker!.run(c, a), [command, args] as const);
}

test("clicking Street Walk covers the view until its buildings are in, then shows the minimap", async ({ page }) => {
  await open(page, `?${QUERY}`);
  await page.locator("#view-mode-walk").click();
  const cover = page.locator("#walk-loader");
  await expect(cover).toBeVisible();
  await expect(cover.locator(".walk-loader-bar")).toBeVisible();
  // It lifts by itself, once nothing is left loading (or after 15 s at most).
  await expect(cover).toHaveCount(0, { timeout: 45_000 });
  await expect(page.locator("#walker-panel")).toBeVisible();
  await expect(page.locator("#walk-minimap canvas")).toBeVisible();
  // The minimap stands clear of the visitor's capsule under it.
  const map = (await page.locator("#walk-minimap").boundingBox())!;
  const capsule = await page.locator("#identity-capsule").boundingBox();
  if (capsule) expect(map.y + map.height).toBeLessThanOrEqual(capsule.y);
});

test("Esc lifts the cover at once, and a walk an address starts has none", async ({ page }) => {
  await open(page, `?${QUERY}`);
  await page.locator("#view-mode-walk").click();
  await expect(page.locator("#walk-loader")).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.locator("#walk-loader")).toHaveCount(0);
  // Still walking: Esc lifted the cover, it did not end the walk.
  await expect(page.locator("#walker-panel")).toBeVisible();

  await open(page, `?walk=1&${QUERY}`);
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });
  await expect(page.locator("#walker-panel")).toBeVisible();
  await expect(page.locator("#walk-loader")).toHaveCount(0);
});

test("beside the drone its keys show, with ascend and descend, and aboard all of them do", async ({ page }) => {
  await open(page, `?walk=1&${QUERY}`);
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });
  // The drone parked on the Quad (walker.ts, UOA_CITY_RIDES).
  await walker(page, "walk", { to: "-51,217", speed: 40 });
  const preview = page.locator("#campus-ride-prompt-keys");
  await expect(preview).toBeVisible();
  await expect(preview.locator('[data-does="ascend"]')).toBeVisible();
  await expect(preview.locator('[data-does="descend"]')).toBeVisible();
  await expect(page.locator("#campus-ride-prompt")).toContainText("F");

  await page.keyboard.press("f");
  const aboard = page.locator("#campus-ride-exit-keys");
  await expect(aboard).toBeVisible();
  for (const does of ["ascend", "descend", "fly", "turn", "boost"]) await expect(aboard.locator(`[data-does="${does}"]`)).toBeVisible();
  // F is on the pill beside the card, not twice.
  await expect(aboard.locator('[data-does="land"]')).toHaveCount(0);

  // Space climbs: held until the drone is higher, however long a frame takes (software rendering on CI).
  const altitude = async () => ((await walker(page, "list")) as { walkers: { altitude?: number }[] }).walkers[0]!.altitude ?? 0;
  const before = await altitude();
  await page.keyboard.down(" ");
  await expect.poll(altitude, { timeout: 30_000 }).toBeGreaterThan(before + 0.5);
  await page.keyboard.up(" ");

  await page.keyboard.press("f");
  await expect(aboard).toHaveCount(0);
});

test("the menu's map is drawn where the rise ends when a computer draws only two frames of it", async ({ page }) => {
  await open(page, `?walk=1&${QUERY}`);
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });
  // Two frames of the rise, then none until it is over; and how many were drawn when it was last seen on its way, and
  // after it. In software one frame can take as long as the rise, which is then over before the second.
  await page.evaluate(() => {
    const scene = window.__scene as unknown as { aerialOn: boolean; aerialSettled: boolean; frames: number };
    const rise: { during: number; after?: number } = { during: 0 };
    (window as unknown as { __rise: typeof rise }).__rise = rise;
    let rising = 0;
    let over = 0;
    const look = () => {
      if (!scene.aerialOn || !scene.aerialSettled) {
        rise.during = scene.frames;
        if (scene.aerialOn && ++rising === 2) for (const end = performance.now() + 900; performance.now() < end; );
      } else if (++over === 3) {
        rise.after = scene.frames;
        return;
      }
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
  await page.keyboard.press("Escape");
  const rise = await page.waitForFunction(() => {
    const { __rise } = window as unknown as { __rise?: { during: number; after?: number } };
    return __rise?.after === undefined ? undefined : __rise;
  });
  const { during, after } = (await rise.jsonValue())!;
  expect(after).toBeGreaterThan(during);
});

test("Esc opens the Street Walk menu: Map, Settings and Controls, Q and E between them, Esc to resume", async ({ page }) => {
  await open(page, `?walk=1&${QUERY}`);
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });
  await page.keyboard.press("Escape");
  const menu = page.locator("#walk-menu");
  await expect(menu).toBeVisible();
  await expect(page.locator("#walk-menu-tab-map")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator("#walk-menu-map")).toBeVisible();
  // The Map tab lifts the walker view into the air over the walker: the view stays the walk's own, so
  // nothing is drawn afresh and no cover comes up, going up or coming down.
  await expect(page.locator(".app")).toHaveClass(/\bwalker-follow\b/);
  await expect(page.locator(".app")).toHaveClass(/\bwalk-menu-on-map\b/);
  await expect(page.locator("#walk-menu-zoom-in")).toBeVisible();

  await page.keyboard.press("e");
  await expect(page.locator("#walk-menu-tab-settings")).toHaveAttribute("aria-selected", "true");
  await expect(page.locator(".app")).not.toHaveClass(/\bwalk-menu-on-map\b/);
  // Settings are here and only here in Street Walk: no gear in the top bar, and the source link is on this page.
  await expect(page.locator("#settings-button")).toHaveCount(0);
  await expect(page.locator("#walk-menu-repo")).toHaveAttribute("href", "https://github.com/pengqianhan/campus-world-model");
  await expect(page.locator("#walk-menu-hud")).toHaveAttribute("aria-checked", "true");
  await page.locator("#walk-menu-view-eyes").click();
  await expect(page.locator("#walker-panel")).toHaveClass(/view-eyes/);
  await page.keyboard.press("e");
  await expect(page.locator("#walk-menu-tab-controls")).toHaveAttribute("aria-selected", "true");
  await expect(menu.locator('[data-does="ascend"]').first()).toBeVisible();
  await page.keyboard.press("q");
  await page.keyboard.press("q");
  await expect(page.locator("#walk-menu-tab-map")).toHaveAttribute("aria-selected", "true");

  // Esc resumes the walk; it does not end it.
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(page.locator("#walker-panel")).toBeVisible();

  // A click on the menu's map sends the walker there, and the view comes down to the walk, with no cover.
  await page.keyboard.press("Escape");
  await expect(page.locator(".app")).toHaveClass(/\bwalk-menu-on-map\b/);
  // Once the camera has risen: a click while it glides up lands wherever it is looking on the way.
  await page.waitForFunction(() => (window.__scene as unknown as { aerialSettled?: boolean } | undefined)?.aerialSettled, undefined, { timeout: 30_000 });
  const box = (await page.locator("#walk-menu-map").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2 + 60, box.y + box.height / 2);
  await expect(menu).toHaveCount(0);
  // Ground sends it walking; a building asks, as a click on one in the walk does.
  await expect
    .poll(async () => ((await walker(page, "list")) as { walkers: { walking?: boolean }[] }).walkers[0]!.walking || (await page.locator("#walk-building-menu").count()) > 0)
    .toBe(true);
  await expect(page.locator(".app")).toHaveClass(/\bwalker-eyes\b/);
  await expect(page.locator("#walk-loader")).toHaveCount(0);

  // Back to 3D Map ends the walk.
  await page.keyboard.press("Escape");
  await page.locator("#walk-menu-exit").click();
  await expect(page.locator("#walker-panel")).toHaveCount(0);
});

test("the menu's map draws nothing while nothing moves, and asked for less motion the view cuts there", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, `?walk=1&${QUERY}`);
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });
  await page.keyboard.press("Escape");
  await page.waitForFunction(() => (window.__scene as unknown as { aerialOn?: boolean } | undefined)?.aerialOn, undefined, { timeout: 30_000 });
  // No glide: the camera is over the walker as soon as the map is up.
  expect(await page.evaluate(() => (window.__scene as unknown as { aerialSettled: boolean }).aerialSettled)).toBe(true);
  // Still, as on the walk: a frame is drawn only when the view or something in it changes.
  await page.waitForTimeout(1000);
  const drawn = await page.evaluate(async () => {
    const before = window.__scene!.frames;
    await new Promise((r) => setTimeout(r, 1500));
    return window.__scene!.frames - before;
  });
  expect(drawn).toBe(0);
  // A zoom draws again.
  const was = await page.evaluate(() => window.__scene!.frames);
  await page.locator("#walk-menu-zoom-in").click();
  await expect.poll(() => page.evaluate(() => window.__scene!.frames)).toBeGreaterThan(was);
});
