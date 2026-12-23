import { expect, test } from "@playwright/test";
import { bodyRequests, open, shot } from "./helpers.ts";
import { appearanceKey, type Appearance } from "../src/shared/appearance.ts";
import type { CampusScene } from "../src/scene/CampusScene.ts";

test("the modular wardrobe & accessories survive a reload, a second walker, and view toggles without game HUD", async ({ page }) => {
  const asked = bodyRequests(page);
  await open(page, "?walk=-12,214&view=follow&light=day&time=preview&date=2026-03-20&t=15:00");
  await expect(page.locator("#game-radar")).toHaveCount(0);
  await page.locator("#identity-capsule button").first().click();
  const studio = page.locator(".identity-wizard");
  await expect(studio).toBeVisible();
  await studio.locator('[data-preset-id="overallsGirl"]').click();
  await studio.getByRole("button", { name: "Beret", exact: true }).click();
  await studio.getByRole("button", { name: "Tech visor", exact: true }).click();
  await studio.getByRole("button", { name: "Goatee", exact: true }).click();
  await expect(studio.getByText("Hand prop", { exact: true })).toHaveCount(0);
  await studio.getByRole("button", { name: "Save look", exact: true }).click();
  await expect(studio).toHaveCount(0);

  await page.reload();
  await page.waitForFunction(() => (window.__scene as unknown as CampusScene)?.walkers.figure("Walker")?.ready);
  const read = () => page.evaluate(() => (window.__scene as unknown as CampusScene).walkers.figure("Walker")?.appearance);
  expect(await read()).toMatchObject({
    bodyId: "overalls",
    hatId: "beret",
    glassesId: "visor",
    beardId: "goatee",
  });
  // The walker, the booth's clerk and the studio's figure are drawn from code: none of them asks for the
  // 2 MB body. A second walker wears it, and asks for it then.
  expect(asked()).toBe(0);
  await page.evaluate(() => {
    (window.__scene as unknown as CampusScene).walkers.spawn("Peer", [-11, 216], 145);
  });
  await page.waitForFunction(() => (window.__scene as unknown as CampusScene).walkers.figure("Peer")?.ready);
  expect(asked()).toBe(1);
  const separate = await page.evaluate(() => {
    const world = (window.__scene as unknown as CampusScene).walkers;
    const peer = world.figure("Peer")!;
    const before = peer.appearance;
    peer.setAppearance({ ...before, bodyId: "student", topId: "retired", hairId: "sweep", palette: { skin: 2, clothes: 1 } });
    return { peer: peer.appearance, differentBones: peer.root.getObjectByName("Hips") !== world.figure("Walker")!.root.getObjectByName("Hips") };
  });
  expect(separate).toMatchObject({ peer: { bodyId: "student", topId: "crew", backId: "pack", palette: { skin: 2 } }, differentBones: true });
  const player = await read();
  expect(player?.bodyId).toBe("overalls");
  await expect(page.locator("#game-radar")).toHaveCount(0);
  await page.keyboard.press("v");
  await expect(page.locator("#walker-panel")).toHaveClass(/view-eyes/);
  await shot(page, "avatar-eyes");
  await page.keyboard.press("v");
  await expect(page.locator("#walker-panel")).toHaveClass(/view-follow/);
  await shot(page, "avatar-follow");
  expect(await read()).toEqual(player);
  await page.locator("#view-mode-map").click();
  await expect(page.locator("#walker-panel")).toHaveCount(0);
  await expect(page.locator(".topbar")).toBeVisible();
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as Appearance, appearanceKey)).toEqual(player);
});
