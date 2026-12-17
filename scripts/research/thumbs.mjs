// The pictures on the map-select cards (scripts/lib/picker.ts): each school's map as it opens, in daylight, with
// the interface and the walkers hidden, 640 x 400. Lay out the site as the deploy jobs do (each school at
// <site>/<id>/), serve it, and shoot; the pictures go to docs/thumbs/<id>.jpg, which scripts/build-root.ts copies
// to the site's /thumbs/. Every request to another origin is aborted, as in scripts/research/map-vantages.mjs.
//
//   node scripts/research/thumbs.mjs <site address> <id> [<id> ...]
//
// The site address is the root, for example http://localhost:4291/.
import path from "node:path";
import { chromium } from "@playwright/test";

const [site, ...ids] = process.argv.slice(2);
if (!site || ids.length === 0) {
  console.error("usage: thumbs.mjs <site address> <id> [<id> ...]");
  process.exit(2);
}
const out = path.resolve(import.meta.dirname, "..", "..", "docs", "thumbs");
const T = "light=day&time=preview&date=2026-03-20&t=15:00";
const gl = process.platform === "win32" ? ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"] : ["--use-angle=swiftshader", "--enable-unsafe-swiftshader"];

async function settle(page) {
  await page.waitForFunction(() => !!window.__scene && window.__scene.frames > 2, undefined, { timeout: 120_000 });
  await page.waitForFunction(() => !document.querySelector(".splash"), undefined, { timeout: 120_000 });
  await page.waitForFunction(() => !window.__scene.animating && !window.__scene.loading && !window.__scene.preparing, undefined, { timeout: 120_000 });
  await page.waitForTimeout(400);
}

const browser = await chromium.launch({ args: gl });
try {
  for (const id of ids) {
    // 1280 x 800 frames the map as a laptop sees it; the picture is taken at half that.
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 }, deviceScaleFactor: 0.5 });
    const origin = new URL(site).origin;
    await page.route("**/*", (route) => (new URL(route.request().url()).origin === origin ? route.continue() : route.abort()));
    await page.goto(new URL(`${id}/?${T}`, site).href);
    await settle(page);
    const frames = await page.evaluate(() => {
      const s = window.__scene;
      s.renderer.domElement.setAttribute("data-thumb", "");
      const style = document.createElement("style");
      style.textContent = "body * { visibility: hidden !important; } canvas[data-thumb] { visibility: visible !important; }";
      document.head.append(style);
      s.walkers.group.visible = false;
      s.needsRender = true;
      return s.frames;
    });
    await page.waitForFunction((f) => window.__scene.frames > f, frames, { timeout: 120_000 });
    await settle(page);
    await page.screenshot({ path: path.join(out, `${id}.jpg`), type: "jpeg", quality: 78 });
    await page.close();
    console.log(`${id}: shot`);
  }
} finally {
  await browser.close();
}
