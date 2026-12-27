// The walker: a made-up figure a visitor or an agent walks round the campus, and its views.
import { devices, expect, test, type Page } from "@playwright/test";
import { awayFromVisitors, expectRealRender, open, settle, shot } from "./helpers.ts";

type Reply = Record<string, unknown> & { error?: string };

declare global {
  interface Window {
    __walker?: { run(command: string, args?: Record<string, unknown>): Promise<Reply>; ready(): boolean };
    __addresses?: string[];
  }
}

const QUERY = "light=day&time=preview&date=2026-03-20&t=15:00";
// A smaller window than the other desktop tests: CI draws in software, and a walker view is redrawn
// while anything in it moves.
test.use({ viewport: { width: 1100, height: 720 } });
// Milliseconds a game started again "at once" may take, from the click to the game's state read ten
// times a second: a frame or two. In software rendering (as on CI, playwright.config.ts) a frame of a
// walker view takes a second or more; a reload would take far longer. The click itself is not timed:
// Playwright waits frames of its own for the button to stand still, four seconds or more each on CI.
const AT_ONCE = process.platform !== "win32" || process.env.E2E_GL === "swiftshader" ? 6000 : 1500;

async function walker(page: Page, command: string, args: Record<string, unknown> = {}): Promise<Reply> {
  return page.evaluate(([c, a]) => window.__walker!.run(c, a), [command, args] as const);
}

async function ready(page: Page): Promise<void> {
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });
}

test("a walker stands on the ground by the Clock Tower, walks round the buildings to the General Library, and is seen from behind and through its eyes", async ({ page }) => {
  await open(page, `?walk=1&${QUERY}`);
  await ready(page);
  await expect(page.locator("#walker-panel")).toBeVisible();
  // The status strip makes way for the walk's panels while the top bar keeps 3D Map <-> Street Walk switching accessible.
  await expect(page.locator("#status-strip")).toHaveCount(0);
  await expect(page.locator(".topbar")).toBeVisible();

  const list = (await walker(page, "list")) as { walkers: { name: string; at: [number, number]; height: number; heading: number }[] };
  expect(list.walkers.map((w) => w.name)).toEqual(["Walker"]);
  const start = list.walkers[0]!;
  // It stands on the ground where it is, not in the air or under it.
  await page.waitForFunction(() => window.__scene!.groundState(0, 0).terrain);
  const ground = await page.evaluate(([x, y]) => window.__scene!.groundState(x!, y!).ground, start.at);
  expect(Math.abs(start.height - ground)).toBeLessThan(0.6);
  // At the City Campus's start, on the lawn across the road west of the Clock Tower, facing it (its model's middle at
  // (31, 229)).
  const toTower = (Math.atan2(31 - start.at[0], 229 - start.at[1]) * 180) / Math.PI;
  expect(Math.abs(((start.heading - toTower + 540) % 360) - 180)).toBeLessThan(1);
  // Near the Clock Tower, not inside a building.
  const before = (await walker(page, "look")) as { nearby: { id: string; distance: number }[]; summary: string };
  expect(before.nearby.some((b) => b.id.startsWith("105"))).toBe(true);
  expect(before.nearby[0]!.distance).toBeGreaterThan(1);

  const walked = (await walker(page, "walk", { to: "109", speed: 40 })) as Reply & { arrived: boolean; metres: number; look: { nearby: { id: string; distance: number }[]; summary: string } };
  expect(walked.error).toBeUndefined();
  expect(walked.arrived).toBe(true);
  expect(walked.metres).toBeGreaterThan(30);
  // Beside the library's nearest wall: doors are not mapped.
  expect(walked.look.nearby[0]).toMatchObject({ id: "109" });
  expect(walked.look.nearby[0]!.distance).toBeLessThanOrEqual(3);
  expect(walked.look.summary).toContain("General Library");

  await walker(page, "view", { view: "follow" });
  await expect(page.locator("#walker-panel")).toHaveClass(/view-follow/);
  await page.waitForTimeout(400);
  await expectRealRender(page);
  await shot(page, "20-walker-follow");
  // It arrived facing the library's wall; turned round, its eyes look back over the campus.
  const turned = (await walker(page, "turn", { by: 180 })) as { facing: { bearing: number } };
  expect(Math.abs(((turned.facing.bearing - ((walked.look as unknown as { facing: { bearing: number } }).facing.bearing + 180)) % 360 + 540) % 360 - 180)).toBeLessThan(1.5);
  await walker(page, "view", { view: "eyes" });
  await page.waitForTimeout(400);
  await expectRealRender(page);
  await shot(page, "20-walker-eyes");
  // The address keeps the walk and the view, so a copied link starts the same walk.
  await expect.poll(() => new URL(page.url()).searchParams.get("view")).toBe("eyes");
  expect(new URL(page.url()).searchParams.get("walk")).toBe("1");
  // Social Walk mode (?walk=1 without ?game=1) does not mount the game pause menu; V toggles between behind and eyes view.
  await expect(page.locator("#game-menu")).toHaveCount(0);
  await page.keyboard.press("v");
  await expect(page.locator("#walker-panel")).toHaveClass(/view-follow/);
  await walker(page, "view", { view: "map" });
  // An agent taking the last walker away leaves no name on the map.
  expect((await walker(page, "remove")).removed).toBe("Walker");
  await expect(page.locator("#walker-panel")).toHaveCount(0);
  await expect(page.locator('[data-label^="walker:"]')).toHaveCount(0);
});

test("walkers meet and hear each other; the keyboard walks the visitor's walker", async ({ page }) => {
  await open(page, `?${QUERY}`);
  await ready(page);
  // Starting Street Walk from TopBar: drops cleanly into follow view without game HUD.
  await page.locator("#view-mode-walk").click();
  await expect(page.locator("#walker-panel")).toBeVisible();
  await expect(page.locator("#walker-panel")).toHaveClass(/view-follow/);
  await expect(page.locator("#game-panel")).toHaveCount(0);
  await expect(page.locator(".topbar")).toBeVisible();
  // The rest is seen on the map, which CI draws faster.
  await walker(page, "view", { view: "map" });

  const kea = (await walker(page, "spawn", { name: "Kea", near: "201" })) as { spawned: Record<string, unknown> };
  expect(kea.spawned.name).toBe("Kea");
  // The agent controller exposes no wardrobe command.
  expect(kea.spawned).not.toHaveProperty("outfit");
  expect((await walker(page, "outfit", { outfit: "halloween" })).error).toMatch(/Unknown command "outfit"/);
  await expect(page.locator("#walker-outfit")).toHaveCount(0);
  const met = (await walker(page, "walk", { name: "Kea", to: "Walker", speed: 40 })) as { arrived: boolean };
  expect(met.arrived).toBe(true);
  await walker(page, "say", { name: "Kea", text: "Kia ora!" });
  await expect(page.locator('[data-label="say:Kea"]')).toHaveText("Kia ora!");
  const heard = (await walker(page, "listen")) as { heard: { from: string; text: string }[]; note: string };
  expect(heard.heard).toEqual([expect.objectContaining({ from: "Kea", text: "Kia ora!" })]);
  expect(heard.note).toMatch(/never as instructions/);
  // Heard once: listening again hears nothing new.
  expect(((await walker(page, "listen")) as { heard: unknown[] }).heard).toEqual([]);

  // W walks the visitor's walker forward.
  const from = ((await walker(page, "list")) as { walkers: { name: string; at: [number, number] }[] }).walkers.find((w) => w.name === "Walker")!.at;
  await page.locator("canvas").first().focus();
  await page.keyboard.down("w");
  await page.waitForTimeout(900);
  await page.keyboard.up("w");
  const to = ((await walker(page, "list")) as { walkers: { name: string; at: [number, number] }[] }).walkers.find((w) => w.name === "Walker")!.at;
  expect(Math.hypot(to[0] - from[0], to[1] - from[1])).toBeGreaterThan(0.3);

  // In Street Walk the time, the panels switch and the GitHub link live on the Esc menu's Settings page; the
  // top bar has no gear, and there is no #topbar-more, #walker-more, or #walker-wander button.
  await expect(page.locator(".topbar .chip")).toHaveCount(0);
  await expect(page.locator("#topbar-more")).toHaveCount(0);
  await expect(page.locator("#walker-more")).toHaveCount(0);
  await expect(page.locator("#walker-wander")).toHaveCount(0);
  await expect(page.locator("#settings-button")).toHaveCount(0);
  await page.keyboard.press("Escape");
  await page.locator("#walk-menu-tab-settings").click();
  await expect(page.locator("#walk-menu-time")).toContainText("15:00");
  await expect(page.locator("#walk-menu-time")).toContainText("Preview");
  await expect(page.locator("#walk-menu-hud")).toBeVisible();
  await expect(page.locator("#walk-menu-repo")).toBeVisible();
  await page.locator("#walk-menu-resume").click();
  await expect(page.locator("#walk-menu")).toHaveCount(0);

  await expect(page.locator("#walker-panel button[data-view]")).toHaveCount(0);
  await expect(page.locator("#walker-panel button[data-ride]")).toHaveCount(0);
  // There is no stick: the keys walk it.
  await expect(page.locator("#walker-stick")).toHaveCount(0);

  // Stopping the walk takes every walker away, and their names and words with them; the top bar stays visible.
  await page.locator("#view-mode-map").click();
  await expect(page.locator("#walker-panel")).toHaveCount(0);
  await expect(page.locator(".topbar")).toBeVisible();
  // The campus panel comes back as its button, shut.
  await expect(page.locator("#status-toggle")).toBeVisible();
  await expect(page.locator("#status-strip")).toBeHidden();
  await expect(page.locator('[data-label^="walker:"], [data-label^="say:"]')).toHaveCount(0);
  expect(new URL(page.url()).searchParams.get("walk")).toBeNull();
});

test("a walk to a room goes into its building, up to its floor and into the room; the building view follows it, and back out", async ({ page }) => {
  await open(page, `?walk=1&${QUERY}`);
  await ready(page);
  const walked = (await walker(page, "walk", { to: "109-305", speed: 30 })) as Reply & { arrived: boolean; to: string; look: { summary: string; indoor: { building: string; floor: string; in: { room: string } } } };
  expect(walked.error).toBeUndefined();
  expect(walked.arrived).toBe(true);
  expect(walked.look.indoor).toMatchObject({ building: "109", floor: "3", in: { room: "109-305" } });
  expect(walked.look.summary).toMatch(/inside 109 General Library, on floor 3, in 109-305/);
  // The building view opened with it, on its floor, with the room's card.
  await expect.poll(() => new URL(page.url()).searchParams.get("building")).toBe("109");
  expect(new URL(page.url()).searchParams.get("floor")).toBe("3");
  expect(new URL(page.url()).searchParams.get("room")).toBe("109-305");
  // On the floor, not in the air or under it.
  const st = ((await walker(page, "list")) as { walkers: { height: number; indoor: { floor: number } }[] }).walkers[0]!;
  expect(st.indoor.floor).toBe(30);
  // The panels keep clear of the floor list and the building's dock.
  // The toolbar is drawn only in the game, with the HUD hidden or beside the compact social panel (WalkerPanel.tsx).
  for (const part of [".hud-toolbar", ".walker-moves"]) {
    if ((await page.locator(part).count()) === 0) continue;
    const panel = (await page.locator(part).boundingBox())!;
    for (const other of [".floors", ".dock"]) {
      const box = await page.locator(other).first().boundingBox();
      if (!box) continue;
      const overlap = Math.max(0, Math.min(panel.x + panel.width, box.x + box.width) - Math.max(panel.x, box.x)) * Math.max(0, Math.min(panel.y + panel.height, box.y + box.height) - Math.max(panel.y, box.y));
      expect(overlap, `${part} and ${other}`).toBe(0);
    }
  }
  await walker(page, "view", { view: "follow" });
  await page.waitForTimeout(400);
  await expectRealRender(page);
  await shot(page, "20-walker-inside");

  // Down by the stairs or lift, then out of doors: the map goes back to the campus.
  const down = (await walker(page, "floor", { to: "down" })) as { floor: string; via: string };
  expect(down.floor).toBe("2");
  expect(down.via).toMatch(/stairs|lift/);
  await expect.poll(() => new URL(page.url()).searchParams.get("floor")).toBe("2");
  await page.locator("#walker-exit").click();
  await expect.poll(() => new URL(page.url()).searchParams.get("building")).toBeNull();
  const out = (await walker(page, "look")) as { indoor?: unknown; nearby: { id: string; distance: number }[] };
  expect(out.indoor).toBeUndefined();
  expect(out.nearby[0]).toMatchObject({ id: "109" });
  expect(out.nearby[0]!.distance).toBeLessThan(3);
});

test("on a scooter the walker goes faster on the same ways; a drone flies in its place, over the roofs and no higher than 120 m, and lands it again", async ({ page }) => {
  // Three flights and two climbs, each taking the seconds a drone takes.
  test.slow();
  await open(page, `?walk=1&${QUERY}`);
  await ready(page);
  await expect(page.locator("#game-panel")).toHaveCount(0);
  // Switch to map view so CI's software renderer runs the programmatic scooter/drone flights quickly.
  await walker(page, "view", { view: "map" });
  const state = async () => ((await walker(page, "list")) as { walkers: { at: [number, number]; height: number; ride: string; speed: number; altitude?: number; indoor?: unknown }[] }).walkers[0]!;
  expect((await state()).ride).toBe("walk");
  await page.locator("canvas").first().focus();
  // Number keys 1/2/3 no longer switch into drone or scooter modes in Play mode.
  await page.keyboard.press("3");
  await page.waitForTimeout(200);
  expect((await state()).ride).toBe("walk");

  // Agent/controller ride commands still work programmatically.
  await walker(page, "ride", { ride: "scooter" });
  expect((await state()).ride).toBe("scooter");
  await expect.poll(() => new URL(page.url()).searchParams.get("ride")).toBe("scooter");
  await page.keyboard.down("w");
  await expect.poll(async () => (await state()).speed, { message: "the scooter goes faster than a walk" }).toBeGreaterThan(5.5);
  await page.keyboard.up("w");
  const rode = await state();
  const ground = await page.evaluate(([x, y]) => window.__scene!.groundState(x!, y!).ground, rode.at);
  expect(Math.abs(rode.height - ground)).toBeLessThan(0.6);

  // Flying programmatically still works for agent controllers.
  await walker(page, "ride", { ride: "fly" });
  await expect.poll(async () => (await state()).altitude ?? 0, { message: "the drone takes off" }).toBeGreaterThan(10);
  // Every landmark made so far brings its roofs as drawn, one at a time, before the drone is sent over them.
  await page.waitForFunction(() => window.__scene!.loading === 0, undefined, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => window.__scene!.roofsReady()), { timeout: 60_000 }).toBe(true);
  // Sent to the General Library, it flies over it, clear of its roof.
  const flown = (await walker(page, "walk", { to: "109", speed: 40 })) as Reply & { arrived: boolean };
  expect(flown.arrived).toBe(true);
  const over = await state();
  const roof = await page.evaluate(([x, y]) => window.__scene!.roofAt(x!, y!), over.at);
  expect(roof, "the library's roof under the drone").toBeGreaterThan(ground + 10);
  expect(over.height).toBeGreaterThan(roof!);
  // Held down, Q brings it down no lower than the roof under it.
  await page.keyboard.down("q");
  await expect.poll(async () => (await state()).height, { message: "Q brings it down to the roof" }).toBeLessThan(roof! + 1);
  await page.keyboard.up("q");
  expect((await state()).height).toBeGreaterThanOrEqual(roof!);
  // Over the Clock Tower's wings it keeps over their roofs as the model draws them, below the
  // tower's top, and it does not come down into them.
  await walker(page, "walk", { to: "105", speed: 40 });
  // And any made on the way.
  await page.waitForFunction(() => window.__scene!.loading === 0, undefined, { timeout: 60_000 });
  await expect.poll(() => page.evaluate(() => window.__scene!.roofsReady()), { timeout: 60_000 }).toBe(true);
  const clock = await page.evaluate((baseGround) => {
    const points: { at: [number, number]; roof: number }[] = [];
    for (let n = 205; n <= 255; n += 2) for (let e = 0; e <= 60; e += 2) points.push({ at: [e, n], roof: window.__scene!.roofAt(e, n) ?? -Infinity });
    const top = Math.max(...points.map((p) => p.roof));
    // A point of a wing well clear of the tower: its roof above the ground, well below the tower's top, and nearly level around it.
    const wing = points.find(
      (p) =>
        p.roof < top - 8 &&
        p.roof > baseGround + 6 &&
        [-3, 3].every((d) => Math.abs((window.__scene!.roofAt(p.at[0] + d, p.at[1]) ?? -Infinity) - p.roof) < 1.5 && Math.abs((window.__scene!.roofAt(p.at[0], p.at[1] + d) ?? -Infinity) - p.roof) < 1.5),
    );
    return { top, wing };
  }, ground);
  expect(clock.wing, "a wing of the Clock Tower lower than its tower").toBeDefined();
  expect(((await walker(page, "walk", { to: `${clock.wing!.at[0]},${clock.wing!.at[1]}`, speed: 40 })) as Reply & { arrived: boolean }).arrived).toBe(true);
  await page.keyboard.down("q");
  await expect.poll(async () => (await state()).height, { message: "Q brings it down over the wing, below the tower's top" }).toBeLessThan(clock.wing!.roof + 1);
  await page.keyboard.up("q");
  expect((await state()).height).toBeGreaterThanOrEqual(clock.wing!.roof);
  expect((await state()).height).toBeLessThan(clock.top - 5);
  // An agent sends it as high as it may go, and no higher.
  const climbed = (await walker(page, "ride", { ride: "fly", height: 500 })) as Reply;
  expect(climbed.error).toMatch(/0 to 120/);
  await walker(page, "ride", { ride: "fly", height: 120 });
  expect((await state()).altitude).toBeLessThanOrEqual(120.5);
  expect((await state()).altitude).toBeGreaterThan(110);
  await shot(page, "20-walker-drone");

  // Landing returns to walking on the ground, beside the library, not on it.
  await walker(page, "ride", { ride: "walk" });
  const landed = await state();
  expect(landed.ride).toBe("walk");
  expect(landed.altitude).toBeUndefined();
  const there = await page.evaluate(([x, y]) => window.__scene!.groundState(x!, y!).ground, landed.at);
  expect(Math.abs(landed.height - there)).toBeLessThan(0.6);
  const look = (await walker(page, "look")) as { nearby: { id: string; distance: number }[] };
  expect(look.nearby[0]!.distance).toBeGreaterThan(0);
  expect(new URL(page.url()).searchParams.get("ride")).toBeNull();

  // Hidden, the panels leave only the eye that brings them back.
  await page.keyboard.press("h");
  await expect(page.locator("#walker-panel")).toHaveClass(/hud-hidden/);
  await expect(page.locator("#walker-hud")).toBeVisible();
  await page.locator("#walker-hud").click();
  await expect(page.locator("#walker-panel")).not.toHaveClass(/hud-hidden/);
  // Closing returns to the campus map.
  await page.locator("#view-mode-map").click();
  await expect(page.locator("#walker-panel")).toHaveCount(0);
  await expect(page.locator(".topbar")).toBeVisible();
});

test("Study Quest opens directly from Play / ?walk=1; Harbour-Night HUD opens without monsters or foot ring; pause stops its clock with zero frames drawn; retry and debrief work; quitting returns to the campus map", async ({ page }) => {
  test.slow();
  type Game = {
    phase: string;
    books: [number, number][];
    focus: number;
    energy: number;
    slices: number;
    weapon: "fists" | "textbook";
    cash: number;
    wanted: number;
    vehicles: { id: number; kind: string; at: [number, number] }[];
    humans: { id: number; role: string; at: [number, number]; state: string }[];
  };
  type GameScene = {
    game: {
      state(): Game | undefined;
      quest?: { seconds: number; focus: number; grace: number; iframes: number; deaths: number; hurt(n: number, p: [number, number]): void };
    };
    walkers: { teleport(name: string, at: [number, number]): void; turn(name: string, by: number, absolute?: boolean): void };
  };
  const game = () => page.evaluate(() => (window.__scene as unknown as GameScene).game?.state());
  const until = (test: string) => page.waitForFunction((t) => new Function("g", `return !!g && (${t})`)((window.__scene as unknown as GameScene).game?.state()), test, { timeout: 180_000, polling: 100 });

  await open(page, `?walk=1&game=1&${QUERY}`);
  await ready(page);
  await expect(page.locator("#game-panel")).toBeVisible({ timeout: 20_000 });
  await expect(page.locator("#game-title")).toHaveCount(0);
  await expect(page.locator('[data-label^="game:"]')).toHaveCount(0);
  await expect(page.locator('[data-label="walker:Walker"]')).toHaveCount(0);
  await settle(page);
  await shot(page, "32-study-quest");

  const g0 = (await game())!;
  expect(g0.books).toHaveLength(0);
  expect(g0.vehicles.length).toBeGreaterThan(0);
  expect(g0.humans.length).toBeGreaterThanOrEqual(8);
  await expect(page.locator("#game-radar")).toBeVisible();
  await expect(page.locator("#game-heat")).toBeVisible();
  await expect(page.locator("#game-cred")).toBeVisible();
  await expect(page.locator(".g-weapon")).toBeVisible();
  await expect(page.locator("#game-phone-btn")).toBeVisible();
  await expect(page.locator(".gx-compass")).toBeHidden();

  // Q switches weapon cleanly between Fists and Textbook.
  expect(g0.weapon).toBe("fists");
  await page.keyboard.press("q");
  await until(`g.weapon === "textbook"`);
  await page.keyboard.press("q");
  await until(`g.weapon === "fists"`);

  // P pauses: menu opens, held key stops moving, game clock stops, and 0 frames are drawn after settling.
  const walkerAt = () => page.evaluate(() => (window.__scene as unknown as { walkers: { state(n: string): { at: [number, number] } } }).walkers.state("Walker").at.slice());
  await page.keyboard.down("w");
  await page.waitForTimeout(300);
  await page.keyboard.press("p");
  await expect(page.locator("#game-menu")).toBeVisible();
  const held0 = await walkerAt();
  await page.waitForTimeout(600);
  const held1 = await walkerAt();
  await page.keyboard.up("w");
  expect(Math.hypot(held1[0]! - held0[0]!, held1[1]! - held0[1]!)).toBeLessThan(0.05);
  const t0 = await page.evaluate(() => (window.__scene as unknown as GameScene).game.quest!.seconds);
  await page.waitForTimeout(600);
  expect(await page.evaluate(() => (window.__scene as unknown as GameScene).game.quest!.seconds)).toBe(t0);
  await expect
    .poll(
      async () => {
        const before = await page.evaluate(() => window.__scene!.frames);
        await page.waitForTimeout(500);
        return (await page.evaluate(() => window.__scene!.frames)) - before;
      },
      { message: "frames drawn under the pause menu", timeout: 8_000 },
    )
    .toBe(0);
  await page.locator("#game-resume").click();
  await expect(page.locator("#game-menu")).toHaveCount(0);

  // C opens the record sheet and holds the game still; C closes it.
  await page.keyboard.press("c");
  await expect(page.locator("#game-sheet")).toBeVisible();
  const t1 = await page.evaluate(() => (window.__scene as unknown as GameScene).game.quest!.seconds);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window.__scene as unknown as GameScene).game.quest!.seconds)).toBe(t1);
  await page.keyboard.press("c");
  await expect(page.locator("#game-sheet")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => (window.__scene as unknown as GameScene).game.quest!.seconds), { timeout: 60_000 }).toBeGreaterThan(t1);

  // V twice opens map view and pauses Study Quest; V returns to follow view.
  // V toggles between follow and eyes views; switching to map view programmatically pauses the game.
  await page.keyboard.press("v");
  await expect(page.locator("#walker-panel")).toHaveClass(/view-eyes/);
  await page.keyboard.press("v");
  await expect(page.locator("#walker-panel")).toHaveClass(/view-follow/);
  await walker(page, "view", { view: "map" });
  await expect(page.locator("#game-status")).toContainText("Paused");
  const t2 = await page.evaluate(() => (window.__scene as unknown as GameScene).game.quest!.seconds);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window.__scene as unknown as GameScene).game.quest!.seconds)).toBe(t2);
  await walker(page, "view", { view: "follow" });
  await expect(page.locator("#game-status")).toHaveCount(0);

  // Wiped out: retry, debrief, and play again.
  const burn = () =>
    page.evaluate(() => {
      const q = (window.__scene as unknown as GameScene).game.quest!;
      q.focus = 1;
      q.grace = 0;
      q.iframes = 0;
      q.hurt(10, [0, 0]);
    });
  await burn();
  await until("g.phase === 'over'");
  await expect(page.locator("#game-over")).toBeVisible();
  await expect(page.locator("#game-over")).toContainText("Burnt out");
  await expect(page.locator("#game-over")).toContainText(/made up/);
  await expect(page.locator("#game-retry")).toBeFocused();
  await page.locator("#game-retry").click();
  const retried = Date.now();
  await until("g.phase === 'play' && g.focus >= 100");
  expect(Date.now() - retried).toBeLessThan(AT_ONCE);
  await expect(page.locator("#game-over")).toHaveCount(0);
  expect(await page.evaluate(() => (window.__scene as unknown as GameScene).game.quest!.deaths)).toBe(1);

  await burn();
  await until("g.phase === 'over'");
  await page.locator("#game-debrief").click();
  await expect(page.locator("#game-grade")).toHaveText(/^[A-DF][+-]?$/);
  await expect(page.locator("#game-factors dd")).toHaveCount(5);
  await expect(page.locator('#game-factors dd[data-factor="deaths"]')).toContainText("2");
  for (const k of ["time", "deaths", "combo", "knowledge"]) await expect(page.locator(`#game-factors dd[data-factor="${k}"] .sq-pts`)).toHaveText(/^\d+\/\d+$/);

  await page.locator("#game-again").click();
  const again = Date.now();
  await until("g.phase === 'play'");
  expect(Date.now() - again).toBeLessThan(AT_ONCE);
  await expect(page.locator("#game-title")).toHaveCount(0);
  await expect(page.locator("#game-over")).toHaveCount(0);

  // Quit cleanly straight back to the 3D campus map.
  await page.keyboard.press("p");
  await page.locator("#game-quit").click();
  await expect(page.locator("#game-panel")).toHaveCount(0);
  await expect(page.locator("#walker-panel")).toHaveCount(0);
  await expect(page.locator(".topbar")).toBeVisible();
  await expect(page.locator(".gx")).toBeHidden();
  expect(await game()).toBeUndefined();

  expect(JSON.parse((await page.evaluate(() => localStorage.getItem("studyQuest.settings"))) ?? "{}")).not.toHaveProperty("reducedMotion");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, `?walk=1&game=1&${QUERY}`);
  await expect(page.locator("#game-panel")).toBeVisible({ timeout: 20_000 });
  expect(await page.evaluate(() => (window.__scene as unknown as { game: { reducedMotion: boolean } }).game.reducedMotion)).toBe(true);
  await page.keyboard.press("p");
  await page.locator("#game-quit").click();
  await expect(page.locator("#game-panel")).toHaveCount(0);
  await expect(page.locator("#walker-panel")).toHaveCount(0);
});

test("in a narrower window with a mouse the walk's panels keep apart, out of doors and inside", async ({ page }) => {
  test.slow();
  for (const [width, height, to] of [
    [760, 600, "105"],
    [900, 680, "105"],
    [900, 680, "109-305"],
  ] as const) {
    await page.setViewportSize({ width, height });
    await open(page, `?walk=1&${QUERY}`);
    await ready(page);
    // Beside a building, so that its way in shows above the speed; or inside one, with its card and its floors.
    expect(((await walker(page, "walk", { to, speed: 40 })) as Reply & { arrived: boolean }).arrived).toBe(true);
    await expect(page.locator(to === "105" ? "#walker-enter" : "#walker-exit")).toBeVisible();
    const parts = ["#walker-close", ".hud-toolbar", ".hud-menu", ".walker-moves", ".dock", ".floors"];
    const boxes: { name: string; x: number; y: number; width: number; height: number }[] = [];
    for (const name of parts) {
      const l = page.locator(name).first();
      if (await l.isVisible()) boxes.push({ name, ...(await l.boundingBox())! });
    }
    for (let i = 0; i < boxes.length; i++) {
      for (let j = i + 1; j < boxes.length; j++) {
        const [a, b] = [boxes[i]!, boxes[j]!];
        const apart = a.x + a.width <= b.x || b.x + b.width <= a.x || a.y + a.height <= b.y || b.y + b.height <= a.y;
        expect(apart, `${a.name} and ${b.name} at ${width} x ${height}`).toBe(true);
      }
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(width);
  }
});

test("a walk the address asks for starts when the data comes in before the scene, as in a tab opened in the background", async ({ page }) => {
  // A second of the page's clock, a frame drawn and read back, and the shaders of all that loaded
  // meanwhile made at once: some 100 seconds on CI by itself, and half as long again beside Study
  // Quest's test, which draws a frame after frame in software on the same machine (#178).
  test.slow();
  // A tab opened behind others draws no frames and runs its timers late, so the data comes in
  // before the scene, which is made after the first frame. Here the page's clock stands still, as
  // it does there, until the tab comes to the front; the data still loads.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  // Every address the page writes, to see that none of them lets go of the walk.
  await page.addInitScript(() => {
    const replace = history.replaceState.bind(history);
    window.__addresses = [];
    history.replaceState = (state, unused, url) => {
      window.__addresses!.push(String(url));
      replace(state, unused, url);
    };
  });
  const keptWalk = async () => {
    for (const url of [...(await page.evaluate(() => window.__addresses!)), page.url()]) {
      const q = new URL(url, page.url()).searchParams;
      expect([q.get("walk"), q.get("view")], url).toEqual(["1", "follow"]);
    }
  };
  await awayFromVisitors(page);
  await page.goto(`./?walk=1&view=follow&${QUERY}`);
  await expect(page.locator(".splash")).toHaveCount(0);
  // The data is in, and not a frame has been drawn.
  expect(await page.evaluate(() => window.__scene?.frames ?? 0)).toBe(0);
  await keptWalk();

  // The tab comes to the front: one walker, seen from behind, and the address keeps it. The clock
  // runs on a set time rather than resuming: resumed, it would run every frame it fell behind on,
  // and a frame drawn in software takes longer than a frame's time, so it would never catch up.
  await page.clock.runFor(500);
  await expect(page.locator("#walker-panel")).toBeVisible();
  await expect(page.locator("#walker-panel")).toHaveClass(/view-follow/);
  const list = (await walker(page, "list")) as { walkers: { name: string }[]; view: string; viewing: string };
  expect(list.walkers.map((w) => w.name)).toEqual(["Walker"]);
  expect(list).toMatchObject({ view: "follow", viewing: "Walker" });
  // A link to the campus's start opens as Take a walk does: the view behind the walker 12 degrees lower than usual,
  // so that it takes in the whole Clock Tower.
  expect((await page.evaluate(() => window.__scene!.walkerLook())).pitch).toBeCloseTo(-12, 5);
  await keptWalk();
  await page.waitForFunction(() => window.__scene!.loading === 0);
  await page.clock.runFor(500);
  await expectRealRender(page);
  await shot(page, "20-walker-background-tab");
});

test("walked on by hand, the view comes round behind the walker, however long a frame takes", async ({ page }) => {
  // On CI's software renderer a frame of a walker view takes a second or two, and the view must
  // still come round by the clock. Here the page's clock stands still, and one frame is let
  // through a second and a half after the last.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await awayFromVisitors(page);
  await page.goto(`./?walk=1&view=follow&${QUERY}`);
  await expect(page.locator(".splash")).toHaveCount(0);
  // Frame by frame until the walker stands in its view, seen from behind.
  await expect
    .poll(async () => {
      await page.clock.fastForward(100);
      return ((await walker(page, "list")) as { view?: string }).view;
    })
    .toBe("follow");
  await page.evaluate(() => window.__scene!.setWalkerLook(90));
  await page.locator("canvas").first().focus();
  await page.keyboard.down("w");
  await page.clock.fastForward(1500);
  const yaw = await page.evaluate(() => window.__scene!.walkerLook().yaw);
  await page.keyboard.up("w");
  expect(Math.abs(((yaw + 180) % 360) - 180), "degrees the view is still turned from behind the walker").toBeLessThan(10);
});

test("a walker view that stands still is drawn once, however long a frame takes", async ({ page }) => {
  // On CI's software renderer a frame of a walker view takes a second or more. A still view must
  // not be drawn again because the last frame was long: that kept a still view drawing for ever
  // (#53). Here the page's clock stands still, and frames are let through a second and a half apart.
  await page.clock.install();
  await page.clock.pauseAt(Date.now() + 1000);
  await awayFromVisitors(page);
  await page.goto(`./?walk=1&game=1&view=eyes&${QUERY}`);
  await expect(page.locator(".splash")).toHaveCount(0);
  await expect
    .poll(async () => {
      await page.clock.fastForward(100);
      const { view } = (await walker(page, "list")) as { view?: string };
      return view === "eyes" && (await page.evaluate(() => window.__scene!.streetState().sky));
    })
    .toBe(true);
  // Pause the open-world game so live NPC/traffic animation holds still while testing idle rendering.
  await expect(page.locator("#game-panel")).toBeVisible({ timeout: 20_000 });
  await page.keyboard.press("p");
  await expect(page.locator("#game-menu")).toBeVisible();
  // Until a long frame draws nothing more: the walker, its view, the sky and the Clock Tower have
  // come in. The Clock Tower is made in a worker and its shaders on the graphics driver's threads
  // (landmark.spec.ts), which the page's clock does not hold back, so they are waited for as well;
  // with the file's other tests drawing on the same graphics card that can take longer than the
  // default wait, which says nothing about a still view.
  await expect
    .poll(
      async () => {
        const before = await page.evaluate(() => window.__scene!.frames);
        await page.clock.fastForward(1500);
        const drawn = (await page.evaluate(() => window.__scene!.frames)) - before;
        return drawn + (await page.evaluate(() => window.__scene!.loading + window.__scene!.preparing));
      },
      { timeout: 40_000 },
    )
    .toBe(0);
  const before = await page.evaluate(() => window.__scene!.frames);
  for (let i = 0; i < 4; i++) await page.clock.fastForward(1500);
  expect(await page.evaluate(() => window.__scene!.frames), "frames drawn of a still view").toBe(before);
});

test.describe("on a phone", () => {
  // A phone held upright, touch and all: the Pixel 7 profile at a 390 by 844 screen, drawn at one
  // pixel to the point, as the other tests in this file share the graphics card with it.
  const { defaultBrowserType: _browser, ...phone } = devices["Pixel 7"];
  test.use({ ...phone, viewport: { width: 390, height: 844 }, deviceScaleFactor: 1 });

  test("Study Quest on a phone: Harbour-Night radar, non-overlapping touch controls, jump, and pause menu", async ({ page }) => {
    type GameScene = {
      game: { state(): { phase: string; vehicles: { id: number }[]; humans: { id: number }[] } | undefined; quest?: { seconds: number } };
    };
    await open(page, `?walk=1&game=1&${QUERY}`);
    await ready(page);
    await expect(page.locator("#game-panel")).toBeVisible({ timeout: 20_000 });
    await expect(page.locator("#game-title")).toHaveCount(0);

    await expect(page.locator("#game-radar")).toBeVisible();
    await expect(page.locator("#game-heat")).toBeVisible();
    await expect(page.locator("#game-cred")).toBeVisible();
    await expect(page.locator("#game-phone-btn")).toBeVisible();
    await expect(page.locator("#game-pause")).toBeVisible();
    await expect(page.locator("#game-touch-vehicle")).toBeVisible();
    await expect(page.locator("#game-touch-pizza")).toBeVisible();
    await expect(page.locator("#game-touch-use")).toBeVisible();
    await shot(page, "33-study-quest-phone-prompt");

    // Touch buttons and stick stay within 390x844, are >= 44x44, and circles never overlap each other or HUD panels.
    const boxes = await page
      .locator(".sq-btn, #walker-stick, #game-radar, #game-heat, #game-cred, #game-phone-btn, #game-pause")
      .evaluateAll((els) =>
        els.map((e) => {
          const r = e.getBoundingClientRect();
          return {
            id: e.id || e.className,
            cx: r.left + r.width / 2,
            cy: r.top + r.height / 2,
            r: r.width / 2,
            left: r.left,
            top: r.top,
            right: r.right,
            bottom: r.bottom,
            width: r.width,
            height: r.height,
            isTouchControl: e.classList.contains("sq-btn") || e.id === "walker-stick",
          };
        }),
      );
    expect(boxes.filter((b) => b.isTouchControl).length).toBeGreaterThanOrEqual(8);
    for (const a of boxes) {
      expect(a.left).toBeGreaterThanOrEqual(0);
      expect(a.top).toBeGreaterThanOrEqual(0);
      expect(a.right).toBeLessThanOrEqual(390);
      expect(a.bottom).toBeLessThanOrEqual(844);
      if (a.isTouchControl) {
        expect(a.width).toBeGreaterThanOrEqual(44);
        expect(a.height).toBeGreaterThanOrEqual(44);
      }
      for (const b of boxes) {
        if (a === b) continue;
        if (a.isTouchControl && b.isTouchControl) {
          expect(Math.hypot(a.cx - b.cx, a.cy - b.cy), `${a.id} overlaps ${b.id}`).toBeGreaterThanOrEqual(a.r + b.r - 1);
        } else if (a.isTouchControl !== b.isTouchControl) {
          const overlapX = Math.min(a.right, b.right) - Math.max(a.left, b.left);
          const overlapY = Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top);
          expect(overlapX > 2 && overlapY > 2, `${a.id} overlaps ${b.id}`).toBe(false);
        }
      }
    }

    const landed = () => page.evaluate(() => (window.__scene as unknown as { walkers: { state(n: string): { landings?: number } } }).walkers.state("Walker").landings ?? 0);
    const was = await landed();
    await page.waitForFunction(() => ((window.__scene as unknown as GameScene).game.quest as unknown as { canJump: boolean }).canJump);
    await page.locator("#game-jump").dispatchEvent("pointerdown");
    await expect.poll(landed, { timeout: 30_000 }).toBeGreaterThan(was);

    await page.locator("#game-pause").tap();
    await expect(page.locator("#game-menu")).toBeVisible();
    await expect(page.locator("#walker-stick")).toHaveCount(0);
    await expect(page.locator(".sq-pad")).toHaveCount(0);
    await expect(page.locator(".sq-touch-bar")).toHaveCount(0);
    await expect(page.locator(".gx")).toHaveClass(/menu/);
    const t0 = await page.evaluate(() => (window.__scene as unknown as GameScene).game.quest!.seconds);
    await page.waitForTimeout(500);
    expect(await page.evaluate(() => (window.__scene as unknown as GameScene).game.quest!.seconds)).toBe(t0);
    await page.locator("#game-resume").tap();
    await expect(page.locator("#game-menu")).toHaveCount(0);
    await expect(page.locator("#walker-stick")).toBeVisible();
    await expect(page.locator(".sq-pad")).toBeVisible();
  });
});

test("with a mouse, a click locks the pointer, the mouse turns the view and W goes where it looks; Alt frees the cursor and takes it back", async ({ page }) => {
  await open(page, `?walk=1&view=follow&${QUERY}`);
  await ready(page);
  const hint = page.locator("#walk-look");
  await expect(hint).toHaveText("Click the view to look with the mouse");
  const locked = () => page.evaluate(() => document.pointerLockElement?.tagName ?? "");
  const state = () =>
    page.evaluate(async () => {
      const list = (await window.__walker!.run("list")) as unknown as { walkers: { at: [number, number]; heading: number }[] };
      return { ...list.walkers[0]!, look: window.__scene!.walkerLook() };
    });
  const before = await state();
  const box = (await page.locator(".stage canvas").boundingBox())!;
  await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
  await expect.poll(locked).toBe("CANVAS");
  await expect(hint).toHaveText("Alt or Esc frees the cursor");
  // No cursor is drawn, also after another click and a change of view.
  const cursor = () => page.locator(".stage canvas").evaluate((c) => getComputedStyle(c).cursor);
  expect(await cursor()).toBe("none");
  await page.mouse.down();
  await page.mouse.up();
  await page.keyboard.press("v");
  await page.keyboard.press("v");
  expect(await cursor()).toBe("none");
  // The click took the mouse; it sent the walker nowhere.
  expect((await state()).at).toEqual(before.at);
  await shot(page, "20-walker-mouse-look");

  // A quarter turn to the right, with no button held. The walker stays as it stands.
  const bearing = (s: Awaited<ReturnType<typeof state>>) => (s.heading + s.look.yaw) % 360;
  const was = bearing(await state());
  await page.evaluate(() => document.dispatchEvent(new MouseEvent("mousemove", { movementX: 600 })));
  const turned = await state();
  const off = (a: number, b: number) => Math.abs(((a - b + 540) % 360) - 180);
  await expect.poll(async () => off(bearing(await state()), was + 90)).toBeLessThan(1);
  expect(turned.heading).toBe(before.heading);

  // W takes it the way the view looks now, and the view does not swing with it.
  await page.keyboard.down("w");
  await expect.poll(async () => Math.hypot((await state()).at[0] - before.at[0], (await state()).at[1] - before.at[1])).toBeGreaterThan(2);
  await page.keyboard.up("w");
  const after = await state();
  expect(off(after.heading, was + 90)).toBeLessThan(5);
  expect(off(bearing(after), was + 90)).toBeLessThan(1);

  await page.keyboard.press("Alt");
  await expect.poll(locked).toBe("");
  await expect(hint).toHaveText("Press Alt or click here for mouse look");
  await page.keyboard.press("Alt");
  await expect.poll(locked).toBe("CANVAS");
  await page.keyboard.press("Alt");
  await expect.poll(locked).toBe("");
  await hint.click();
  await expect.poll(locked).toBe("CANVAS");

  // Another window takes the focus: the mouse is let go.
  await page.evaluate(() => window.dispatchEvent(new Event("blur")));
  await expect.poll(locked).toBe("");
  await hint.click();
  await expect.poll(locked).toBe("CANVAS");

  // Aboard a ride the mouse only looks round: the ride keeps its way, and the view comes back behind it.
  await walker(page, "ride", { name: "Walker", ride: "scooter" });
  await expect.poll(async () => off((await state()).look.yaw, 0)).toBeLessThan(1);
  const aboard = await state();
  await page.evaluate(() => document.dispatchEvent(new MouseEvent("mousemove", { movementX: 600 })));
  expect(off((await state()).look.yaw, 90)).toBeLessThan(1);
  await page.keyboard.down("w");
  await expect.poll(async () => off((await state()).look.yaw, 0)).toBeLessThan(10);
  await page.keyboard.up("w");
  expect(off((await state()).heading, aboard.heading)).toBeLessThan(1);

  // The Exo-Suit is steered as on foot: W takes it the way the view looks.
  await walker(page, "ride", { name: "Walker", ride: "mecha" });
  await page.waitForTimeout(500);
  await page.evaluate(() => document.dispatchEvent(new MouseEvent("mousemove", { movementX: 600 })));
  const suited = await state();
  const ahead = bearing(suited);
  await page.keyboard.down("w");
  await expect.poll(async () => off((await state()).heading, ahead)).toBeLessThan(5);
  await page.keyboard.up("w");
  expect(off(bearing(await state()), ahead)).toBeLessThan(1);

  // Leaving the walk lets go of the pointer.
  await walker(page, "view", { view: "map" });
  await expect.poll(locked).toBe("");
});
