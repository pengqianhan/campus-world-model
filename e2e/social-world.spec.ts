import { type BrowserContext, type Page, expect, test } from "@playwright/test";
import { createVenueServer } from "../scripts/venue/server.ts";
import { randomBoothAppearance } from "../src/shared/appearance.ts";
import { expectRealRender, holdRoomNotice, open, roomSockets, shot } from "./helpers.ts";

test("zero-gate campus landing, 1-screen Booth Studio with residential exclusion, 2-tab Plaza & Vibe Coding Club", async ({ page }) => {
  await page.addInitScript(() => {
    if (location.origin.startsWith("http")) {
      localStorage.setItem("campus-venue:url", "http://127.0.0.1:9");
    }
  });
  await open(page, "");

  // Opening the campus drops straight in without a blocking onboarding wizard.
  const studio = page.locator(".identity-wizard");
  await expect(studio).toHaveCount(0);
  await expect(page.locator("#social-sidebar")).toBeVisible();

  // Verify 2-tab Plaza | Feed layout with real-or-absent Vibe Coding Club & zero fake demo people.
  await expect(page.locator("#social-sidebar .social-tab")).toHaveCount(2);
  await expect(page.locator("#social-sidebar .soc-badge-demo")).toHaveCount(0);
  await expect(page.locator("#social-sidebar")).toContainText("Vibe Coding Club");
  await expect(page.locator("#social-sidebar .social-connect-card")).toBeVisible();

  // Open 1-screen Studio via bottom-left Identity Capsule -> switch to Org -> pick Street cart -> name & URL -> Place on 3D map.
  await page.locator("#identity-capsule button").first().click();
  await expect(studio).toBeVisible();
  await studio.getByRole("button", { name: "Org", exact: true }).click();
  await expect(studio.locator(".studio-preview-canvas canvas")).toBeVisible();
  await studio.getByRole("button", { name: "Street cart", exact: true }).click();
  await studio.getByRole("textbox", { name: "Display name" }).fill("Indie Builders Booth");
  await studio.getByRole("textbox", { name: "Homepage URL" }).fill("https://github.com/pengqianhan/vibecoding-app-store");
  await expect(studio.getByRole("textbox", { name: "Tags" })).toHaveCount(0);

  // Place on 3D map -> verify banner & residential building presence -> Cancel back to Studio -> Save look.
  await studio.getByRole("button", { name: /Place on 3D map/i }).click();
  const banner = page.locator(".placement-banner");
  await expect(banner).toBeVisible();

  const homeResult = await page.evaluate(() => {
    const s = window.__scene as unknown as {
      buildings: Map<string, { center: [number, number]; floors: { noPlan?: string }[] }>;
    };
    for (const b of s.buildings.values()) {
      if (b.floors.some((f) => f.noPlan === "residential" || f.noPlan === "childcare")) {
        return b.center;
      }
    }
    return null;
  });
  expect(homeResult).not.toBeNull();

  await banner.getByRole("button", { name: /Cancel/i }).click();
  await expect(studio).toBeVisible();
  await studio.getByRole("button", { name: "Save look", exact: true }).click();
  await expect(studio).toHaveCount(0);

  // Verify the stationary booth renders in 3D + Identity Capsule, while the Plaza excludes self.
  await expect(page.locator("#identity-capsule")).toContainText("Indie Builders Booth");
  await expect(page.locator("#social-sidebar")).toBeVisible();
  await expect(page.locator("#social-sidebar")).not.toContainText("Indie Builders Booth");
  // No one has written to this visitor, so the Social button carries no unread badge; the Plaza says who is about.
  await expect(page.locator("#social-toggle .soc-unread")).toHaveCount(0);
  await expect(page.locator("#social-online")).toContainText("2 orgs");
  await expect(page.locator('[data-label^="venue:"]')).not.toHaveCount(0);
  await expectRealRender(page);

  // Open Vibe Coding Club card, verify clickable homepage link & single Go there button, and message the booth.
  await page.locator("#social-sidebar").getByText("Vibe Coding Club").first().click();
  await expect(page.locator(".entity-card")).toBeVisible();
  await expect(page.locator(".entity-actions button")).toHaveCount(1);
  await expect(page.locator(".entity-actions button")).toHaveText("Go there");
  await expect(page.locator('[data-testid="entity-homepage-link"]')).toHaveAttribute(
    "href",
    "https://vibecoding-app-store.pages.dev/",
  );
  await page.locator(".entity-reply-form input").fill("Where can I see member projects?");
  await page.locator('.entity-reply-form button[type="submit"]').click();
  await expect(page.locator(".entity-thread-list")).toContainText("vibecoding-app-store");
  // Nobody runs the booth: it is not online, the note says a message goes nowhere, and the answer is marked as automatic.
  await expect(page.locator(".entity-presence-line")).toHaveText("Offline");
  await expect(page.locator(".entity-immobile-note")).toContainText("not delivered");
  await expect(page.locator(".thread-msg:not(.is-mine) .thread-msg-note")).toHaveText("Automatic reply");
  await expect(page.locator(".thread-msg.is-mine .thread-msg-note")).toHaveCount(0);
  await shot(page, "social-vibe-coding-club");
});

test("a message to this visitor shows as a red unread badge on Social and on its sender, until it is read", async ({ page }) => {
  await page.addInitScript(() => {
    if (location.origin.startsWith("http")) localStorage.setItem("campus-venue:url", "http://127.0.0.1:9");
    if (sessionStorage.getItem("seeded")) return;
    sessionStorage.setItem("seeded", "1");
    const now = Date.now();
    const club = "vibe-coding-club";
    localStorage.setItem("campus.social.v1", JSON.stringify({
      customThreads: {
        [club]: [
          { id: "m1", threadId: club, fromId: "local-self", fromName: "Visitor", fromRole: "human", toId: club, text: "Hi", ts: now - 9000, kind: "chat" },
          { id: "m2", threadId: club, fromId: club, fromName: "Vibe Coding Club", fromRole: "org", toId: "local-self", text: "Welcome", ts: now - 8000, kind: "chat" },
          { id: "m3", threadId: club, fromId: club, fromName: "Vibe Coding Club", fromRole: "org", toId: "local-self", text: "Meetup on Friday", ts: now - 7000, kind: "chat" },
        ],
      },
    }));
    // Read up to the first message only: the club's two replies are unread.
    localStorage.setItem("campus.social.read.v1", JSON.stringify({ [club]: now - 9000 }));
  });
  await open(page, "");
  const sidebar = page.locator("#social-sidebar");
  if (!(await sidebar.isVisible())) await page.locator("#social-toggle").click();
  await expect(page.locator("#social-toggle .soc-unread")).toHaveText("2");
  const clubCard = sidebar.locator(".social-list-card").filter({ hasText: "Vibe Coding Club" });
  await expect(clubCard.locator(".soc-unread")).toHaveText("2");
  await expect(page.locator("#social-toggle")).toHaveAttribute("aria-label", /2 unread messages/);
  await clubCard.click();
  await expect(page.locator(".entity-thread-list")).toContainText("Meetup on Friday");
  await expect(page.locator(".soc-unread")).toHaveCount(0);
  // Read stays read across a reload.
  await page.reload();
  await expect(page.locator("#social-sidebar")).toBeVisible();
  await expect(page.locator(".soc-unread")).toHaveCount(0);
});

test("bilingual Chinese UI, unified TopBar without Go-to duplicate, Search walk-to, and 1-page AgentConnect", async ({ page }) => {
  // The longest walk of the specs, in the walker view, which software WebGL on CI's two cores draws slowly: it took
  // 1.6 min on 2026-12-16 and more than its 3 min from that evening on, every step slower (a screenshot alone 36 s).
  test.slow();
  await open(page, "?lang=zh&light=day&time=preview&date=2026-03-20&t=15:00");

  await expect(page.locator(".identity-wizard")).toHaveCount(0);
  await expect(page.locator("select.lang")).toHaveCount(0);
  await expect(page.locator(".topbar .chip")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");
  await expect(page.locator("#view-mode-walk")).toContainText("校园漫游");

  // Open Settings popover -> verify time/weather summary & switch language -> verify persistence -> switch back to Chinese.
  await page.locator("#settings-button").click();
  const settingsMenu = page.locator("#settings-menu");
  await expect(settingsMenu).toBeVisible();
  await expect(settingsMenu.locator("#settings-time-btn")).toContainText("15:00");
  await expect(settingsMenu.locator('[data-lang="en"]')).toHaveText("English");
  await expect(settingsMenu.locator('[data-lang="zh"]')).toHaveText("中文");
  await settingsMenu.locator('[data-lang="en"]').click();
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.locator("#view-mode-walk")).toContainText("Street Walk");
  expect(await page.evaluate(() => localStorage.getItem("campus.lang.v1"))).toBe("en");
  await settingsMenu.locator('[data-lang="zh"]').click();
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");
  await expect(page.locator("#view-mode-walk")).toContainText("校园漫游");
  await settingsMenu.locator("#settings-time-btn").click();
  await expect(settingsMenu).toHaveCount(0);
  await expect(page.locator("#social-sidebar")).toHaveCount(0);
  await expect(page.locator(".time-panel")).toBeVisible();
  await page.locator(".time-panel .head-close, .time-panel .panel-head button").first().click();
  await expect(page.locator(".time-panel")).toHaveCount(0);
  await page.locator("#social-toggle").click();
  await expect(page.locator("#social-sidebar")).toBeVisible();

  // Switch into Street Walk view via TopBar without launching any game HUD or duplicate #walker-more Go-to button.
  await page.locator("#view-mode-walk").click();
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });
  await expect(page.locator("#walker-panel")).toBeVisible();
  await expect(page.locator("#game-panel")).toHaveCount(0);
  await expect(page.locator("#game-radar")).toHaveCount(0);
  await expect(page.locator("#walker-more")).toHaveCount(0);

  // Verify unified 40px pill heights & 999px radii across desktop TopBar controls.
  const topbarMetrics = await page.locator(".topbar > *:not(.topbar-spacer)").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return { height: r.height, radius: s.borderTopLeftRadius };
    }),
  );
  for (const m of topbarMetrics) {
    expect(Math.abs(m.height - 40)).toBeLessThanOrEqual(1);
    expect(m.radius).toBe("999px");
  }

  // Collapse the Social drawer: in Street Walk the top bar keeps #social-toggle and drops the gear, whose
  // settings are on the Esc menu's Settings page; no #topbar-more or #walker-wander.
  await page.locator("#social-close").click();
  const toggleBtn = page.locator("#social-toggle");
  await expect(toggleBtn).toBeVisible();
  await expect(page.locator("#settings-button")).toHaveCount(0);
  await expect(page.locator("#topbar-more")).toHaveCount(0);
  await expect(page.locator("#walker-wander")).toHaveCount(0);
  await shot(page, "social-walk-collapsed");

  // Esc opens the menu; its Settings page holds the panels switch and the GitHub link (no Wander item).
  await page.keyboard.press("Escape");
  await page.locator("#walk-menu-tab-settings").click();
  const walkSettings = page.locator("#walk-menu");
  await expect(walkSettings).toBeVisible();
  await expect(walkSettings.locator("#walker-wander")).toHaveCount(0);
  await expect(walkSettings.locator("#walk-menu-hud")).toBeVisible();
  await expect(walkSettings.locator("#walk-menu-repo")).toHaveAttribute("href", "https://github.com/pengqianhan/campus-world-model");
  await page.keyboard.press("Escape");
  await expect(walkSettings).toHaveCount(0);

  // Use Search in Walk mode to walk toward building 109 (General Library) instead of a duplicate Go-to dropdown.
  await page.locator("#search-button").click();
  await page.locator("#search-input").fill("109");
  await page.locator('[data-result="109"]').first().click();
  await expect(page.locator("#search-input")).toHaveCount(0);
  await expect
    .poll(async () => ((await page.evaluate(() => window.__walker!.run("list"))) as { walkers: { walking: boolean }[] }).walkers[0]!.walking)
    .toBe(true);

  await toggleBtn.click();
  await expect(page.locator("#social-sidebar")).toBeVisible();

  // Exit back to 3D Map: the campus sits in the site name's capsule at the top left, one 40 px row;
  // the Identity Capsule keeps the bottom-left corner to itself.
  await page.locator("#view-mode-map").click();
  const [groupBox, statusBox, capsuleBox] = await Promise.all([
    page.locator(".brand-group").boundingBox(),
    page.locator("#status-toggle").boundingBox(),
    page.locator("#identity-capsule").boundingBox(),
  ]);
  expect(Math.abs(groupBox!.height - 40)).toBeLessThanOrEqual(1);
  expect(statusBox!.y).toBeGreaterThanOrEqual(groupBox!.y);
  expect(statusBox!.y + statusBox!.height).toBeLessThanOrEqual(groupBox!.y + groupBox!.height);
  expect(Math.abs(capsuleBox!.height - 40)).toBeLessThanOrEqual(1);
  expect(capsuleBox!.x).toBeLessThan(30);
  expect(capsuleBox!.y).toBeGreaterThan(groupBox!.y + 200);
  await page.locator("#view-mode-walk").click();
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });

  // Open single-page Universal Agent pairing modal from bottom-left Identity Capsule (no Browser Hosted tab) and test all 5 client targets.
  await page.locator("#identity-capsule button").nth(1).click();
  const modal = page.locator(".agent-modal");
  await expect(modal).toBeVisible();
  await expect(modal.locator(".agent-modal-tabs")).toHaveCount(0);
  await expect(modal.locator('[data-testid="natural-snippet-code"]')).toContainText("/skill.md");
  await expect(modal.locator('[data-testid="mcp-snippet-code"]')).toContainText("/mcp?world=uoa&room=main");
  await expect(modal.locator('[data-testid="skill-copy-btn"]')).toBeVisible();

  await modal.locator('[data-mcp-target="claude"]').click();
  await expect(modal.locator('[data-testid="mcp-snippet-code"]')).toContainText("claude mcp add --transport http world-venue");

  await modal.locator('[data-mcp-target="codex"]').click();
  await expect(modal.locator('[data-testid="mcp-snippet-code"]')).toContainText("codex mcp add world-venue --url");

  await modal.locator('[data-mcp-target="antigravity"]').click();
  await expect(modal.locator('[data-testid="mcp-snippet-code"]')).toContainText('"serverUrl"');

  await modal.locator('[data-mcp-target="cursor"]').click();
  await expect(modal.locator('[data-testid="mcp-snippet-code"]')).toContainText('"url"');

  await modal.locator('[data-mcp-target="personal"]').click();
  await modal.locator(".agent-modal-head button").click();
  await expect(modal).toHaveCount(0);

  // Open Vibe Coding Club card, verify single 前往身边 button, send a question, and render live reply.
  await page.locator("#social-sidebar").getByText("Vibe Coding Club").first().click();
  await expect(page.locator(".entity-actions button")).toHaveCount(1);
  await expect(page.locator(".entity-actions button")).toHaveText("前往身边");
  await page.locator(".entity-reply-form input").fill("有推荐的作品吗？");
  await page.locator('.entity-reply-form button[type="submit"]').click();
  await expect(page.locator(".entity-thread-list")).toContainText("vibecoding-app-store");
  await expectRealRender(page);
  await shot(page, "social-walk-zh");
});

test("mobile 390x844 keeps topbar single-row, collapses social drawer, and avoids overlaps", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "?light=day&time=preview&date=2026-03-20&t=15:00");

  await expect(page.locator("#social-toggle")).toBeVisible();
  await expect(page.locator("#identity-capsule")).toBeVisible();
  expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(390);

  await page.locator("#social-toggle").click();
  await expect(page.locator("#social-sidebar")).toBeVisible();
  await page.waitForTimeout(420);
  await shot(page, "social-mobile");
});

test("break-ui: long unbreakable text does not overflow social drawer or entity cards", async ({ page }) => {
  await open(page, "?light=day&time=preview&date=2026-03-20&t=15:00");

  // Switch to Feed tab (nth(1)) and post a worst-case unbreakable URL.
  await page.locator("#social-sidebar .social-tab").nth(1).click();
  const longUrl = "https://campus-agents.northwind-industries-holdings.example.com/sessions/thread/0193c98d-long-identifier";
  await page.locator("#social-sidebar textarea").fill(`Contact: bartholomew.fitzgerald@northwind-industries-holdings.example.com ${longUrl}`);
  await page.locator(".social-composer-submit").click();

  const overflow = await page.locator("#social-sidebar").evaluate((el) => {
    const body = el.querySelector(".social-body")!;
    return { sidebarW: el.scrollWidth - el.clientWidth, bodyW: body.scrollWidth - body.clientWidth };
  });
  expect(overflow.sidebarW).toBeLessThanOrEqual(1);
  expect(overflow.bodyW).toBeLessThanOrEqual(1);

  // Switch to Plaza tab (nth(0)), open Vibe Coding Club card, post an unbreakable message, and verify zero horizontal overflow.
  await page.locator("#social-sidebar .social-tab").nth(0).click();
  await page.locator("#social-sidebar").getByText("Vibe Coding Club").first().click();
  await page.locator(".entity-reply-form input").fill(longUrl);
  await page.locator('.entity-reply-form button[type="submit"]').click();
  const cardOverflow = await page.locator(".entity-card").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(cardOverflow).toBeLessThanOrEqual(1);
});

test("redesigned 9-character 1-screen Studio & in-world campus vehicles with [F] boarding and jet-flight", async ({ page }) => {
  await open(page, "?walk=1&view=follow&light=day&time=preview&date=2026-03-20&t=15:00");
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });
  await expect(page.locator("#game-panel")).toHaveCount(0);
  await expect(page.locator("#game-radar")).toHaveCount(0);
  await expect(page.locator("#topbar-ride")).toHaveCount(0);

  // Verify single-row TopBar pills stay aligned at y=12, height=40.
  const topbarMetrics = await page.locator(".topbar > *:not(.topbar-spacer)").evaluateAll((els) =>
    els.map((el) => {
      const r = el.getBoundingClientRect();
      const s = getComputedStyle(el);
      return { id: el.id || el.className, y: r.y, height: r.height, radius: s.borderTopLeftRadius };
    }),
  );
  for (const m of topbarMetrics) {
    expect(Math.abs(m.height - 40), m.id).toBeLessThanOrEqual(1);
    expect(Math.abs(m.y - 12), m.id).toBeLessThanOrEqual(2);
    expect(m.radius, m.id).toBe("999px");
  }

  // Open 1-screen Studio directly, check the 9 preset characters and tall full-body preview canvas.
  await page.locator("#identity-capsule button").first().click();
  const studio = page.locator(".identity-wizard");
  await expect(studio).toBeVisible();

  await expect(studio.locator(".studio-preset-card")).toHaveCount(9);
  await expect(studio.getByRole("button", { name: "Classic Male", exact: true })).toHaveCount(0);
  await expect(studio.getByRole("button", { name: "Slim Female", exact: true })).toHaveCount(0);
  await expect(studio.getByRole("button", { name: "Cute Chibi", exact: true })).toHaveCount(0);
  const canvasBox = await studio.locator(".studio-preview-canvas").boundingBox();
  expect(canvasBox?.height ?? 0).toBeGreaterThanOrEqual(360);

  // Pick the Hoodie Girl (a drawn student) and save directly.
  await studio.locator('[data-preset-id="hoodieGirl"]').click();
  await studio.getByRole("button", { name: "Save look", exact: true }).click();
  await expect(studio).toHaveCount(0);

  await expect
    .poll(() =>
      page.evaluate(() => {
        const s = window.__scene as unknown as { walkers: { figure(n: string): { appearance: Record<string, unknown>; ready: boolean } | undefined } };
        const f = s.walkers.figure("Walker");
        return f?.ready ? f.appearance : undefined;
      }),
    )
    .toMatchObject({ bodyId: "hoodie" });

  // Re-open Studio, expand custom .vrm/.glb drawer, upload a custom local model -> save -> verify persistence, then test conditional gear swatches, headgear mutual exclusion, and the Track Boy preset.
  await page.locator("#identity-capsule button").first().click();
  await expect(studio).toBeVisible();
  await expect(studio.locator('[data-testid="accessory-accent-row"]')).toHaveCount(0);
  await studio.locator(".studio-custom-summary").click();
  await studio.locator('[data-testid="vrm-file-input"]').setInputFiles("public/models/student.glb");
  await expect(studio.locator('[data-testid="vrm-clear-custom"]')).toBeVisible();
  await studio.getByRole("button", { name: "Save look", exact: true }).click();
  await expect(studio).toHaveCount(0);

  await expect
    .poll(() =>
      page.evaluate(() => {
        const s = window.__scene as unknown as { walkers: { figure(n: string): { appearance: Record<string, unknown>; ready: boolean } | undefined } };
        const f = s.walkers.figure("Walker");
        return f?.ready ? f.appearance : undefined;
      }),
    )
    .toMatchObject({ bodyId: "vrm", vrmUrl: "idb://custom-avatar" });

  await page.locator("#identity-capsule button").first().click();
  await expect(studio).toBeVisible();
  await studio.getByRole("button", { name: "Cap", exact: true }).click();
  await expect(studio.locator('[data-testid="accessory-accent-row"]')).toBeVisible();
  await studio.getByRole("button", { name: "Headphones", exact: true }).click();
  await expect(studio.getByRole("button", { name: "Cap", exact: true })).not.toHaveClass(/is-active/);
  await studio.locator('[data-preset-id="trackBoy"]').click();
  await studio.getByRole("button", { name: "Save look", exact: true }).click();
  await expect(studio).toHaveCount(0);

  await expect
    .poll(() =>
      page.evaluate(() => {
        const s = window.__scene as unknown as { walkers: { figure(n: string): { appearance: Record<string, unknown>; ready: boolean } | undefined } };
        const f = s.walkers.figure("Walker");
        return f?.ready ? f.appearance : undefined;
      }),
    )
    .toMatchObject({ bodyId: "track" });

  // Move beside the Quad Mark-IV Exo-Suit Mecha ([-41, 211]), see [F] board prompt, press F to board & Space to jet-fly.
  await page.evaluate(() => {
    const s = window.__scene as unknown as { walkers: { teleport(n: string, at: [number, number]): void } };
    s.walkers.teleport("Walker", [-41, 211]);
  });
  await expect(page.locator("#campus-ride-prompt")).toBeVisible();
  await page.keyboard.press("f");
  await expect.poll(async () => ((await page.evaluate(() => window.__walker!.run("list"))) as { walkers: { ride: string }[] }).walkers[0]!.ride).toBe("mecha");
  await expect(page.locator("#campus-ride-exit")).toBeVisible();

  await page.locator("canvas").first().focus();
  await page.keyboard.down(" ");
  await expect
    .poll(async () => ((await page.evaluate(() => window.__walker!.run("list"))) as { walkers: { altitude?: number }[] }).walkers[0]!.altitude ?? 0, {
      timeout: 8000,
    })
    .toBeGreaterThan(1.5);
  await page.keyboard.up(" ");
  await expectRealRender(page);
  await shot(page, "social-mecha-flight");

  // Press F to land & exit Exo-Suit back on foot, then move beside GT Sports Coupe ([-31, 226]) and press F to drive.
  await page.keyboard.press("f");
  await expect.poll(async () => ((await page.evaluate(() => window.__walker!.run("list"))) as { walkers: { ride: string }[] }).walkers[0]!.ride).toBe("walk");

  await page.evaluate(() => {
    const s = window.__scene as unknown as { walkers: { teleport(n: string, at: [number, number]): void } };
    s.walkers.teleport("Walker", [-31, 226]);
  });
  await expect(page.locator("#campus-ride-prompt")).toBeVisible();
  await page.keyboard.press("f");
  await expect.poll(async () => ((await page.evaluate(() => window.__walker!.run("list"))) as { walkers: { ride: string }[] }).walkers[0]!.ride).toBe("car");

  await page.keyboard.press("f");
  await expect.poll(async () => ((await page.evaluate(() => window.__walker!.run("list"))) as { walkers: { ride: string }[] }).walkers[0]!.ride).toBe("walk");
});

/** Runs with a Venue server of this test's own. */
async function withVenue(run: (url: string) => Promise<void>): Promise<void> {
  const server = createVenueServer({ host: "127.0.0.1", port: 0 });
  const { url } = await server.listen();
  try {
    await run(url);
  } finally {
    await server.close();
  }
}
/** Every page of `target` joins the server at `url`. */
const useVenue = (target: Page | BrowserContext, url: string) =>
  target.addInitScript((u) => {
    if (location.origin.startsWith("http")) localStorage.setItem("campus-venue:url", u);
  }, url);

test("the map joins no live room, but for a booth placed there; Street Walk joins it and says who sees the visitor; the map leaves it", async ({ browser }) => {
  // A walker view beside another page, which software WebGL on CI's two cores draws slowly.
  test.slow();
  await withVenue(async (url) => {
    const viewport = { width: 1100, height: 700 };
    const ctxA = await browser.newContext({ viewport });
    const ctxB = await browser.newContext({ viewport });
    try {
      await useVenue(ctxA, url);
      await useVenue(ctxB, url);
      await holdRoomNotice(ctxA);
      await holdRoomNotice(ctxB);
      await ctxB.addInitScript((appearance) => {
        if (!location.origin.startsWith("http")) return;
        const booth = { id: "booth-1", name: "Indie Builders", role: "org", presence: "offline-anchor", movable: false, at: [-38, 214], heading: 0, bio: "", tags: [], appearance, menuItems: [] };
        localStorage.setItem("campus.social.v1", JSON.stringify({ myIdentity: booth, placedAnchors: [], likedPostIds: [], customPosts: [], customThreads: {} }));
      }, randomBoothAppearance(2));
      const visitor = await ctxA.newPage();
      const booth = await ctxB.newPage();
      const visitorSockets = roomSockets(visitor);
      const boothSockets = roomSockets(booth);
      const side = visitor.locator("#social-sidebar");
      const boothSide = booth.locator("#social-sidebar");

      // The booth's owner looks at the map: the booth is in the room, and the page says so.
      await open(booth, "?light=day&time=preview&date=2026-03-20&t=15:00");
      await expect(booth.locator("#room-notice")).toContainText("Indie Builders");
      await expect(booth.locator("#room-notice")).toContainText("also while you look at the map");
      await expect(booth.locator("#identity-capsule .capsule-live-dot")).toBeVisible();
      expect(boothSockets()).toEqual({ opened: 1, open: 1 });
      await shot(booth, "social-booth-notice");

      // A visitor looks at the map: in no room, seen by nobody, and told where people are rather than that nobody is there.
      await open(visitor, "?lang=zh&light=day&time=preview&date=2026-03-20&t=15:00");
      await visitor.waitForTimeout(1000);
      expect(visitorSockets().opened).toBe(0);
      await expect(visitor.locator("#identity-capsule .capsule-live-dot")).toHaveCount(0);
      await expect(visitor.locator("#room-notice")).toHaveCount(0);
      await expect(side).toContainText("你在看地图");
      await expect(side).not.toContainText("暂无其他访客");
      await expect(side).not.toContainText("Indie Builders");
      await expect(visitor.locator("#social-online")).toHaveText("1 个组织");
      await expect(boothSide).toContainText("No other visitors or Agents online yet");
      await expect(booth.locator("#social-walk-in")).toHaveCount(0);
      await shot(visitor, "social-map-not-joined");

      // The Plaza's own way in. The notice names the visitor and says what others see; it blocks nothing.
      await side.locator("#social-walk-in").click();
      await expect(visitor.locator("#walker-panel")).toBeVisible();
      await expect(visitor.locator("#walk-loader")).toHaveCount(0, { timeout: 60_000 });
      const notice = visitor.locator("#room-notice");
      await expect(notice).toContainText("Visitor");
      await expect(notice).toContainText("名字、形象和位置");
      await expect(visitor.locator("#identity-capsule .capsule-live-dot")).toBeVisible();
      await expect(visitor.locator("#social-online")).toContainText("1 人在线 · 2 个组织");
      await expect(side).toContainText("Indie Builders");
      await expect(boothSide).toContainText("1 online");
      expect(visitorSockets()).toEqual({ opened: 1, open: 1 });
      await shot(visitor, "social-room-notice");
      await notice.locator("button").click();
      await expect(notice).toHaveCount(0);

      // The visitor changes character (Track Boy) and name -> the booth's owner sees "Alex" live in the sidebar and the 3D scene.
      await visitor.locator("#identity-capsule button").first().click();
      const studio = visitor.locator(".identity-wizard");
      await expect(studio).toBeVisible();
      await studio.locator('[data-preset-id="trackBoy"]').click();
      await studio.getByRole("textbox", { name: "名称" }).fill("Alex");
      await studio.getByRole("button", { name: "保存外观", exact: true }).click();
      await expect(studio).toHaveCount(0);
      await expect(boothSide).toContainText("Alex");
      await expect(booth.locator('[data-label^="venue:"]', { hasText: "Alex" })).toHaveCount(1);

      // The booth, in the room, writes to Alex from the map -> it arrives, once.
      await boothSide.getByText("Alex").first().click();
      await booth.locator(".entity-reply-form input").fill("你好 Alex！");
      await booth.locator('.entity-reply-form button[type="submit"]').click();
      await expect(booth.locator(".entity-thread-list .thread-msg")).toHaveCount(1);
      await expect(booth.locator(".entity-thread-list")).toContainText("你好 Alex！");
      await expect(booth.locator(".thread-msg-note")).toHaveCount(0);

      // Alex goes back to the map before reading it: the booth stops seeing Alex, and Alex is told where to read it.
      await expect(side.locator(".social-list-card .soc-unread")).toHaveText("1");
      await visitor.locator("#view-mode-map").click();
      await expect(boothSide).not.toContainText("Alex");
      await expect(booth.locator('[data-label^="venue:"]', { hasText: "Alex" })).toHaveCount(0);
      await expect(side).toContainText("读他们的消息");
      await expect(side).not.toContainText("Indie Builders");
      await expect(visitor.locator("#identity-capsule .capsule-live-dot")).toHaveCount(0);
      expect(visitorSockets().open).toBe(0);

      // Back in Street Walk, the booth is there with the message that was not read.
      await visitor.locator("#view-mode-walk").click();
      await expect(visitor.locator("#walk-loader")).toHaveCount(0, { timeout: 60_000 });
      await side.getByText("Indie Builders").first().click();
      await expect(visitor.locator(".entity-thread-list")).toContainText("你好 Alex！");
      expect(boothSockets()).toEqual({ opened: 1, open: 1 });

      // From the map nobody can be written to: the open conversation closes, and the Plaza says where to go.
      await visitor.locator("#view-mode-map").click();
      await expect(visitor.locator(".entity-reply-form")).toHaveCount(0);
      await expect(side).toContainText("你在看地图");
    } finally {
      await ctxA.close();
      await ctxB.close();
    }
  });
});

test("Study Quest is the same walk: it joins the live room and says so", async ({ page }) => {
  test.slow();
  await withVenue(async (url) => {
    await useVenue(page, url);
    await holdRoomNotice(page);
    const sockets = roomSockets(page);
    await open(page, "?game=1&light=day&time=preview&date=2026-03-20&t=15:00");
    await expect(page.locator("#game-panel")).toBeVisible({ timeout: 45_000 });
    await expect(page.locator("#room-notice")).toContainText("Visitor");
    expect(sockets()).toEqual({ opened: 1, open: 1 });
    await shot(page, "social-game-notice");
  });
});

test("a post or a server address on the map says what happens to it there", async ({ page }) => {
  await open(page, "?light=day&time=preview&date=2026-03-20&t=15:00");
  // The feed: a post made on the map goes to nobody.
  await page.locator("#social-sidebar .social-tab").nth(1).click();
  await expect(page.locator("#social-post-reach")).toContainText("stays in this browser");
  // The Agent dialog: on the map its button goes into Street Walk, which joins the server named.
  await page.locator("#identity-capsule button").nth(1).click();
  const join = page.locator("#venue-connect");
  await expect(join).toHaveText("Connect in Street Walk");
  await shot(page, "social-agent-dialog-map");
  await withVenue(async (url) => {
    const sockets = roomSockets(page);
    await page.locator(".venue-url-row input").fill(url);
    await join.click();
    await expect(page.locator(".agent-modal")).toHaveCount(0);
    await expect(page.locator("#walker-panel")).toBeVisible();
    await expect.poll(() => sockets()).toEqual({ opened: 1, open: 1 });
    await expect(page.locator("#social-post-reach")).toContainText("within 25 m");
  });
});
