import { expect, test } from "@playwright/test";
import { open, shot } from "./helpers.ts";
import { appearanceKey, type Appearance } from "../src/shared/appearance.ts";
import type { CampusScene } from "../src/scene/CampusScene.ts";

test("the local wardrobe survives a reload, a second walker and a Study Quest visit", async ({ page }) => {
  await open(page, "?walk=-12,214&view=follow&light=day&time=preview&date=2026-03-20&t=15:00");
  const menu = page.locator("#walker-more");
  await menu.click();
  await page.getByText("Appearance", { exact: true }).click();
  await page.getByRole("combobox", { name: "Top", exact: true }).selectOption("jacket");
  await page.getByRole("combobox", { name: "Backpack", exact: true }).selectOption("");
  await page.getByRole("combobox", { name: "Hair", exact: true }).selectOption("crop");
  await page.getByLabel("Skin tone").selectOption("3");
  await page.reload();
  await page.waitForFunction(() => (window.__scene as unknown as CampusScene)?.walkers.figure("Walker")?.ready);
  const read = () => page.evaluate(() => (window.__scene as unknown as CampusScene).walkers.figure("Walker")?.appearance);
  expect(await read()).toMatchObject({ topId: "jacket", hairId: "crop", backId: "", palette: { skin: 3 } });
  await page.evaluate(() => {
    (window.__scene as unknown as CampusScene).walkers.spawn("Peer", [-11, 216], 145);
  });
  await page.waitForFunction(() => (window.__scene as unknown as CampusScene).walkers.figure("Peer")?.ready);
  const separate = await page.evaluate(() => {
    const world = (window.__scene as unknown as CampusScene).walkers;
    const peer = world.figure("Peer")!;
    const before = peer.appearance;
    peer.setAppearance({ ...before, topId: "retired", hairId: "sweep", palette: { skin: 2, clothes: 1 } });
    return { peer: peer.appearance, differentBones: peer.root.getObjectByName("Hips") !== world.figure("Walker")!.root.getObjectByName("Hips") };
  });
  expect(separate).toMatchObject({ peer: { topId: "crew", backId: "pack", palette: { skin: 2 } }, differentBones: true });
  const player = await read();
  expect(player?.palette.skin).toBe(3);
  await page.locator('#walker-panel [data-view="eyes"]').click();
  await shot(page, "avatar-eyes");
  await page.locator('#walker-panel [data-view="follow"]').click();
  await shot(page, "avatar-follow");
  await page.locator("#walker-game").click();
  await page.locator("#game-title").click();
  await expect(page.locator("#game-radar")).toBeVisible();
  expect(await read()).toEqual(player);
  await page.keyboard.press("p");
  await page.locator("#game-quit").click();
  await expect(page.locator("#walker-panel")).toBeVisible();
  expect(await read()).toEqual(player);
  expect(await page.evaluate(key => JSON.parse(localStorage.getItem(key)!) as Appearance, appearanceKey)).toEqual(player);
});
