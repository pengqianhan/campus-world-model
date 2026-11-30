# Student wardrobe

Open `student.blend` in Blender 5.2.3. The master contains the fitted student, a packed 1024 × 1024 colour atlas, the wardrobe and the Quaternius armature. The default outfit has a side sweep, crewneck, straight trousers, sneakers and a backpack. The Action Editor has the idle, walk and run actions. The game adds the standing pose, umbrella grip, jumps and scooter pose.

## Export

From the repository root run

```sh
blender -b art/avatar/student.blend --python-exit-code 1 --python scripts/avatar/export.py
npm run build
```

The exporter writes `public/models/student.glb`. It copies the original joint hierarchy, inverse bind matrices and motion tracks from `public/models/walker.glb`. Each vertex has up to four weights. UV0 samples the embedded atlas. UV1 identifies the palette slot. The runtime selects parts and merges them into one skinned surface. It shares the atlas and outfit geometry, and gives each actor its own bones and animation mixer. The occlusion pass follows the same selected surface. The lite crowd uses the shared rigid limb meshes.

The face details are part of the approved texture. The cropped hairstyle has a separate scalp underneath. Both tops cover the torso. The fitting surface `coveredTorso` stays in the master. The backpack and straps appear together.

## Add a third top

1. Duplicate the `crew` object in its rest pose. Give the duplicate a unique name such as `pullover`. Set its `avatar_part` property to this name. Keep its `palette_slot` set to `top`, its UV map, vertex groups and armature modifier. Shape the neckline, cuffs and hem. Hide the alternative garment in the default master view.
2. Add the ID to `catalogue.topId` in `src/shared/appearance.ts` and its label under `wardrobe.parts` in `src/i18n/locales/en.json`. To give it to NPCs, update the stable style selection and the lite silhouette in `gameModels.ts`.
3. Export and build. Open **Walk → Go to → Appearance** and select the new top. Check both hairstyles, the backpack on and off, locomotion and the umbrella grip. Run the appearance tests and repeat the crowd measurement.

## Measure

Build the site and start `npm run preview -- --host 127.0.0.1 --port 4187 --strictPort`. Run these commands separately on macOS with Playwright Chromium installed.

```sh
node scripts/avatar/measure.mjs swiftshader
node scripts/avatar/measure.mjs gpu
```

Each run saves desktop and emulated phone screenshots and JSON under `.walker/measurements`. The fixture places ten humans ahead of the Study Quest player and counts their projected torso centres. Walk uses the same place and camera with no NPCs. The first 40 draw intervals warm up the page. The next 60 give the median and 95th percentile. The JSON includes the renderer, viewport, actual pixel ratio, tier, camera, light, draw calls and triangles.

## Sources and rights

Codex ImageGen made the original fictional reference. The approved front input has SHA-256 `013a3aa4dc057f1efbbe3fd575cfd3788e2908592f2b4cde131923b64b3b34ee`. The adopted textured candidate came from Tripo Studio H3.1 Ultra. Its source GLB has SHA-256 `5f72b95e9a147e3b6fe1d54d60cc65507342740bad37deb485ee2083cb41545b`. Blender simplified its default body and garments to 8,500 triangles before accessories. The earlier P1 fitting study supplied the wardrobe accessories. The fitting, skin weights, hairstyle and garment variants are local edits.

Credit **Campus World Model contributors** for the student mesh, texture, wardrobe and editable master. These assets are licensed under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The Studio terms permit modification, distribution and licensing of paid outputs under section 5.2.2. [Tripo Studio terms](https://www.tripo3d.ai/terms)

Quaternius made the skeleton and three locomotion clips in *Animated Human* and released them under CC0 1.0. The umbrella and gameplay poses use the project's code. [Animated Human](https://opengameart.org/content/animated-human-low-poly) · [CC0](https://creativecommons.org/publicdomain/zero/1.0/)
