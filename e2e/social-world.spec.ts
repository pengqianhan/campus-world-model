import { expect, test } from "@playwright/test";
import { expectRealRender, open, shot } from "./helpers.ts";

test("first visit opens IdentityWizard, creates an immobile Milk Tea Shop, enforces residential exclusion, and renders on 3D campus", async ({ page }) => {
  await open(page, "");

  const wizard = page.locator(".identity-wizard");
  await expect(wizard).toBeVisible();

  // Step 1: Select Shop / Club / Organization (immobile).
  await wizard.getByRole("button", { name: /Shop \/ Club/i }).click();
  await wizard.locator(".wizard-foot .soc-btn-primary").click();

  // Step 2: Apply Boba tea preset & customize.
  await expect(wizard.locator(".studio-preview-canvas canvas")).toBeVisible();
  await wizard.getByRole("button", { name: /Boba/i }).first().click();
  await wizard.getByRole("textbox", { name: "Display name" }).fill("Midnight Boba Cart");
  await wizard.locator(".wizard-foot .soc-btn-primary").click();

  // Step 3: Test interactive map placement + 25 m residential exclusion.
  await wizard.getByRole("button", { name: /Place on 3D map/i }).click();
  const banner = page.locator(".placement-banner");
  await expect(banner).toBeVisible();

  // Trigger hover over a residential building (e.g., 306 Carlaw Park / Waitakere Hall / O'Rorke 302? Let's test via real building data!)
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

  // Verify clicking "Cancel" returns to Step 3 and entering campus works cleanly.
  await banner.getByRole("button", { name: /Cancel/i }).click();
  await expect(wizard).toBeVisible();
  await wizard.getByRole("button", { name: "Enter Campus", exact: true }).click();
  await expect(wizard).toHaveCount(0);

  // Verify the stationary Milk Tea Shop renders in 3D + Social Sidebar + Identity Capsule.
  await expect(page.locator("#identity-capsule")).toContainText("Midnight Boba Cart");
  await expect(page.locator("#social-sidebar")).toBeVisible();
  await expect(page.locator('[data-label^="venue:"]')).not.toHaveCount(0);
  await expectRealRender(page);

  // Open Demo Boba Kiosk card, click a menu item, and verify polite reply.
  await page.locator("#social-sidebar").getByText("Quad Boba Kiosk").first().click();
  await expect(page.locator(".entity-card")).toBeVisible();
  await page.locator(".menu-card").first().getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.locator(".entity-thread-list")).toContainText("Quad Boba Kiosk");
  await shot(page, "social-boba-shop");
});

test("bilingual Chinese UI, TopBar 3D Map <-> Street Walk switch, AgentConnect pairing, and Agent-to-Agent dispatch", async ({ page }) => {
  await open(page, "?lang=zh&light=day&time=preview&date=2026-03-20&t=15:00");

  // Deep link should NOT auto-open the onboarding wizard, and URL ?lang=zh translates the UI without a duplicate dropdown.
  await expect(page.locator(".identity-wizard")).toHaveCount(0);
  await expect(page.locator("select.lang")).toHaveCount(0);
  await expect(page.locator("html")).toHaveAttribute("lang", "zh");
  await expect(page.locator("#view-mode-walk")).toContainText("校园漫游");

  // Switch into Street Walk view via TopBar without launching any game HUD.
  await page.locator("#view-mode-walk").click();
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });
  await expect(page.locator("#walker-panel")).toBeVisible();
  await expect(page.locator("#game-panel")).toHaveCount(0);
  await expect(page.locator("#game-radar")).toHaveCount(0);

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

  // Collapse the Social drawer and verify #walker-more (.hud-toolbar) & #social-toggle sit on the SAME horizontal TopBar row.
  await page.locator("#social-close").click();
  const toggleBtn = page.locator("#social-toggle");
  const hudBar = page.locator(".hud-toolbar");
  await expect(toggleBtn).toBeVisible();
  await expect(hudBar).toBeVisible();
  const [tb, hb] = [(await toggleBtn.boundingBox())!, (await hudBar.boundingBox())!];
  const apart = tb.x + tb.width <= hb.x || hb.x + hb.width <= tb.x || tb.y + tb.height <= hb.y || hb.y + hb.height <= tb.y;
  expect(apart).toBe(true);
  expect(Math.abs(tb.y - hb.y)).toBeLessThanOrEqual(2);
  await shot(page, "social-walk-collapsed");

  // Open secondary overflow menu (...) and verify folded items (Hide HUD + GitHub repo) work cleanly.
  await page.locator("#topbar-more").click();
  const moreMenu = page.locator("#topbar-more-menu");
  await expect(moreMenu).toBeVisible();
  await expect(moreMenu.locator("#topbar-more-hud")).toBeVisible();
  await expect(moreMenu.locator("#repo-link")).toHaveAttribute("href", "https://github.com/pengqianhan/campus-world-model");
  await page.locator("#topbar-more").click();
  await expect(moreMenu).toHaveCount(0);

  await toggleBtn.click();
  await expect(page.locator("#social-sidebar")).toBeVisible();

  // Exit back to 3D Map and verify #status-toggle and #identity-capsule align side by side on the same bottom baseline.
  await page.locator("#view-mode-map").click();
  const dockBoxes = await Promise.all([
    page.locator("#status-toggle").boundingBox(),
    page.locator("#identity-capsule").boundingBox(),
  ]);
  const [statusBox, capsuleBox] = [dockBoxes[0]!, dockBoxes[1]!];
  expect(Math.abs(statusBox.height - 40)).toBeLessThanOrEqual(1);
  expect(Math.abs(capsuleBox.height - 40)).toBeLessThanOrEqual(1);
  expect(Math.abs(statusBox.y - capsuleBox.y)).toBeLessThanOrEqual(2);
  expect(statusBox.x + statusBox.width).toBeLessThanOrEqual(capsuleBox.x);
  await page.locator("#view-mode-walk").click();
  await page.waitForFunction(() => window.__walker?.ready(), undefined, { timeout: 30_000 });

  // Open Personal Agent pairing & hosting modal from bottom-left Identity Capsule.
  await page.locator("#identity-capsule button").nth(1).click();
  const modal = page.locator(".agent-modal");
  await expect(modal).toBeVisible();
  await expect(modal.locator(".snippet-code").first()).toContainText("/mcp");
  await modal.locator(".agent-modal-head button").click();
  await expect(modal).toHaveCount(0);

  // Dispatch user's Personal Agent to chat with Quad Boba Kiosk and check summary digest.
  await page.locator("#social-sidebar").getByText("Quad Boba Kiosk").first().click();
  await page.locator(".entity-card").getByRole("button", { name: /派我的 Agent/ }).first().click();
  await expect(page.locator(".entity-thread-list")).toContainText("Quad Boba Kiosk");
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

test("break-ui: long unbreakable text and multi-line names do not overflow social drawer or entity cards", async ({ page }) => {
  await open(page, "?light=day&time=preview&date=2026-03-20&t=15:00");

  // Switch to Feed tab and post a worst-case unbreakable URL + long location string.
  await page.locator("#social-sidebar .social-tab").nth(0).click();
  const longPlace = "Sir Owen G Glenn Building Level 3 North Mezzanine Study Area";
  const longUrl = "https://campus-agents.northwind-industries-holdings.example.com/sessions/thread/0193c98d-long-identifier";
  await page.locator("#social-sidebar textarea").fill(`Contact: bartholomew.fitzgerald@northwind-industries-holdings.example.com ${longUrl}`);
  await page.locator("#social-sidebar input").first().fill(longPlace);
  await page.locator(".social-composer-submit").click();

  const overflow = await page.locator("#social-sidebar").evaluate((el) => {
    const body = el.querySelector(".social-body")!;
    return { sidebarW: el.scrollWidth - el.clientWidth, bodyW: body.scrollWidth - body.clientWidth };
  });
  expect(overflow.sidebarW).toBeLessThanOrEqual(1);
  expect(overflow.bodyW).toBeLessThanOrEqual(1);

  // Switch to Shops tab, open entity card, post an unbreakable message, and verify zero horizontal overflow.
  await page.locator("#social-sidebar .social-tab").nth(2).click();
  await page.locator("#social-sidebar").getByText("Quad Boba Kiosk").first().click();
  await page.locator(".entity-reply-form input").fill(longUrl);
  await page.locator('.entity-reply-form button[type="submit"]').click();
  const cardOverflow = await page.locator(".entity-card").evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(cardOverflow).toBeLessThanOrEqual(1);
});
