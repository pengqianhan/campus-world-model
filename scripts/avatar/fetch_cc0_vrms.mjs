#!/usr/bin/env node
/**
 * Fetches 12 curated CC0-1.0 open-source characters (6 Kenney Mini Characters + 6 Quaternius
 * Animated Characters) into `public/models/avatars/vrm-1.glb` .. `vrm-12.glb` and records exact
 * attribution, hashes, sizes, and source URLs in `public/models/avatars/ATTRIBUTION.json`.
 *
 * Polite fetch: explicit User-Agent, >= 1150 ms delay between requests, no parallel scraping.
 */
import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();
const OUT_DIR = path.join(ROOT, "public", "models", "avatars");
const LEGACY_VRM_DIR = path.join(ROOT, "public", "models", "vrm");
const MAX_SINGLE_BYTES = Math.floor(4.5 * 1024 * 1024);
const MAX_TOTAL_BYTES = 25 * 1024 * 1024;
const PACE_MS = 1150;
const USER_AGENT = "UoA-World-Model-Asset-Fetcher/2.0 (https://github.com/uoa-world-model)";

const GLTF_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;
const BIN_CHUNK = 0x004e4942;

const KENNEY_COLORMAP_URL =
  "https://raw.githubusercontent.com/shorepine/kenney/main/3d/mini-characters/Textures/colormap.png";

const SLOTS = [
  // Direction 1: Chibi toy figures (Kenney Mini Characters 1, CC0-1.0)
  {
    id: "vrm-1",
    preset: "campusBoy",
    style: "chibi",
    sourceName: "Mini Character Male A",
    collection: "Kenney Mini Characters 1",
    creator: "Kenney (kenney.nl)",
    upstreamUrl: "https://kenney.nl/assets/mini-characters",
    url: "https://raw.githubusercontent.com/shorepine/kenney/main/3d/mini-characters/character-male-a.glb",
    embedColormap: true,
  },
  {
    id: "vrm-2",
    preset: "bobaGirl",
    style: "chibi",
    sourceName: "Mini Character Female E",
    collection: "Kenney Mini Characters 1",
    creator: "Kenney (kenney.nl)",
    upstreamUrl: "https://kenney.nl/assets/mini-characters",
    url: "https://raw.githubusercontent.com/shorepine/kenney/main/3d/mini-characters/character-female-e.glb",
    embedColormap: true,
  },
  {
    id: "vrm-3",
    preset: "artGirl",
    style: "chibi",
    sourceName: "Mini Character Female B",
    collection: "Kenney Mini Characters 1",
    creator: "Kenney (kenney.nl)",
    upstreamUrl: "https://kenney.nl/assets/mini-characters",
    url: "https://raw.githubusercontent.com/shorepine/kenney/main/3d/mini-characters/character-female-b.glb",
    embedColormap: true,
  },
  {
    id: "vrm-4",
    preset: "streetCrew",
    style: "chibi",
    sourceName: "Mini Character Male B",
    collection: "Kenney Mini Characters 1",
    creator: "Kenney (kenney.nl)",
    upstreamUrl: "https://kenney.nl/assets/mini-characters",
    url: "https://raw.githubusercontent.com/shorepine/kenney/main/3d/mini-characters/character-male-b.glb",
    embedColormap: true,
  },
  {
    id: "vrm-5",
    preset: "chibiPal",
    style: "chibi",
    sourceName: "Mini Character Female D",
    collection: "Kenney Mini Characters 1",
    creator: "Kenney (kenney.nl)",
    upstreamUrl: "https://kenney.nl/assets/mini-characters",
    url: "https://raw.githubusercontent.com/shorepine/kenney/main/3d/mini-characters/character-female-d.glb",
    embedColormap: true,
  },
  {
    id: "vrm-6",
    preset: "voxelMaker",
    style: "chibi",
    sourceName: "Mini Character Male D",
    collection: "Kenney Mini Characters 1",
    creator: "Kenney (kenney.nl)",
    upstreamUrl: "https://kenney.nl/assets/mini-characters",
    url: "https://raw.githubusercontent.com/shorepine/kenney/main/3d/mini-characters/character-male-d.glb",
    embedColormap: true,
  },

  // Direction 2: Modern stylized cartoon characters (Quaternius CC0 Packs)
  {
    id: "vrm-7",
    preset: "cyberBot",
    style: "modern",
    sourceName: "Animated Robot",
    collection: "Quaternius Animated Robot Pack",
    creator: "Quaternius (quaternius.com)",
    upstreamUrl: "https://quaternius.com",
    url: "https://huggingface.co/datasets/codepawl/quaternius-glb/resolve/main/engine/animatedrobot__Robot/animatedrobot__Robot.glb",
    embedColormap: false,
  },
  {
    id: "vrm-8",
    preset: "techLab",
    style: "modern",
    sourceName: "Smooth Female Sporty",
    collection: "Quaternius Animated Women Pack",
    creator: "Quaternius (quaternius.com)",
    upstreamUrl: "https://quaternius.com",
    url: "https://huggingface.co/datasets/codepawl/quaternius-glb/resolve/main/engine/animatedwomen__Smooth_Female_TankTop/animatedwomen__Smooth_Female_TankTop.glb",
    embedColormap: false,
  },
  {
    id: "vrm-9",
    preset: "curlyScholar",
    style: "modern",
    sourceName: "Smooth Female Casual",
    collection: "Quaternius Animated Women Pack",
    creator: "Quaternius (quaternius.com)",
    upstreamUrl: "https://quaternius.com",
    url: "https://huggingface.co/datasets/codepawl/quaternius-glb/resolve/main/engine/animatedwomen__Smooth_Female_Casual/animatedwomen__Smooth_Female_Casual.glb",
    embedColormap: false,
  },
  {
    id: "vrm-10",
    preset: "hoodieBoy",
    style: "modern",
    sourceName: "Smooth Male LongSleeve",
    collection: "Quaternius Animated Men Pack",
    creator: "Quaternius (quaternius.com)",
    upstreamUrl: "https://quaternius.com",
    url: "https://huggingface.co/datasets/codepawl/quaternius-glb/resolve/main/engine/animatedmen__Smooth_Male_LongSleeve/animatedmen__Smooth_Male_LongSleeve.glb",
    embedColormap: false,
  },
  {
    id: "vrm-11",
    preset: "streetGirl",
    style: "modern",
    sourceName: "Smooth Female Alternative",
    collection: "Quaternius Animated Women Pack",
    creator: "Quaternius (quaternius.com)",
    upstreamUrl: "https://quaternius.com",
    url: "https://huggingface.co/datasets/codepawl/quaternius-glb/resolve/main/engine/animatedwomen__Smooth_Female_Alternative/animatedwomen__Smooth_Female_Alternative.glb",
    embedColormap: false,
  },
  {
    id: "vrm-12",
    preset: "sunnyScholar",
    style: "modern",
    sourceName: "Smooth Male Casual",
    collection: "Quaternius Animated Men Pack",
    creator: "Quaternius (quaternius.com)",
    upstreamUrl: "https://quaternius.com",
    url: "https://huggingface.co/datasets/codepawl/quaternius-glb/resolve/main/engine/animatedmen__Smooth_Male_Casual/animatedmen__Smooth_Male_Casual.glb",
    embedColormap: false,
  },
];

let lastFetchAt = 0;

async function politeFetch(url) {
  const elapsed = Date.now() - lastFetchAt;
  if (elapsed < PACE_MS) {
    await new Promise((r) => setTimeout(r, PACE_MS - elapsed));
  }
  lastFetchAt = Date.now();
  const ac = new AbortController();
  const timer = setTimeout(() => ac.abort(), 30_000);
  try {
    const res = await fetch(url, {
      signal: ac.signal,
      headers: { "User-Agent": USER_AGENT },
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return Buffer.from(await res.arrayBuffer());
  } finally {
    clearTimeout(timer);
  }
}

function parseGlbChunks(buf) {
  if (buf.length < 28) throw new Error("Too short for glTF binary");
  if (buf.readUInt32LE(0) !== GLTF_MAGIC || buf.readUInt32LE(4) !== 2) {
    throw new Error("Invalid GLB magic or version");
  }
  const declaredLen = buf.readUInt32LE(8);
  if (declaredLen !== buf.length) {
    throw new Error(`GLB length mismatch (${declaredLen} vs ${buf.length})`);
  }
  const jsonLen = buf.readUInt32LE(12);
  if (buf.readUInt32LE(16) !== JSON_CHUNK || 20 + jsonLen > buf.length) {
    throw new Error("Missing JSON chunk");
  }
  const json = JSON.parse(buf.subarray(20, 20 + jsonLen).toString("utf8"));
  let bin = Buffer.alloc(0);
  const binOff = 20 + jsonLen;
  if (binOff + 8 <= buf.length) {
    const binLen = buf.readUInt32LE(binOff);
    if (buf.readUInt32LE(binOff + 4) === BIN_CHUNK && binOff + 8 + binLen <= buf.length) {
      bin = buf.subarray(binOff + 8, binOff + 8 + binLen);
    }
  }
  return { json, bin };
}

function embedTextureIntoGlb(glbBuf, imageBuf, mimeType) {
  const { json, bin } = parseGlbChunks(glbBuf);
  const existingPad = (4 - (bin.length % 4)) % 4;
  const alignedOffset = bin.length + existingPad;
  const imgPad = (4 - (imageBuf.length % 4)) % 4;
  const newBin = Buffer.concat([
    bin,
    Buffer.alloc(existingPad, 0),
    imageBuf,
    Buffer.alloc(imgPad, 0),
  ]);

  json.buffers = Array.isArray(json.buffers) && json.buffers.length > 0 ? json.buffers : [{}];
  delete json.buffers[0].uri;
  json.buffers[0].byteLength = newBin.length;

  json.bufferViews = Array.isArray(json.bufferViews) ? json.bufferViews : [];
  const bvIndex = json.bufferViews.length;
  json.bufferViews.push({
    buffer: 0,
    byteOffset: alignedOffset,
    byteLength: imageBuf.length,
  });

  json.images = Array.isArray(json.images) && json.images.length > 0 ? json.images : [{}];
  json.images[0] = {
    bufferView: bvIndex,
    mimeType,
    name: "colormap",
  };

  const jsonRaw = Buffer.from(JSON.stringify(json), "utf8");
  const jsonPad = (4 - (jsonRaw.length % 4)) % 4;
  const jsonChunk = Buffer.concat([jsonRaw, Buffer.alloc(jsonPad, 0x20)]);

  const totalLen = 12 + 8 + jsonChunk.length + 8 + newBin.length;
  const out = Buffer.alloc(totalLen);
  out.writeUInt32LE(GLTF_MAGIC, 0);
  out.writeUInt32LE(2, 4);
  out.writeUInt32LE(totalLen, 8);
  out.writeUInt32LE(jsonChunk.length, 12);
  out.writeUInt32LE(JSON_CHUNK, 16);
  jsonChunk.copy(out, 20);
  const binChunkStart = 20 + jsonChunk.length;
  out.writeUInt32LE(newBin.length, binChunkStart);
  out.writeUInt32LE(BIN_CHUNK, binChunkStart + 4);
  newBin.copy(out, binChunkStart + 8);
  return out;
}

function validateStandaloneGlb(buf) {
  if (buf.length < 1024 || buf.length > MAX_SINGLE_BYTES) {
    throw new Error(`Invalid size ${(buf.length / (1024 * 1024)).toFixed(2)} MB`);
  }
  const { json } = parseGlbChunks(buf);
  if (!Array.isArray(json.meshes) || json.meshes.length === 0) {
    throw new Error("GLB has no meshes");
  }
  if (!Array.isArray(json.animations) || json.animations.length === 0) {
    throw new Error("GLB has no animations");
  }
  for (const img of json.images ?? []) {
    if (img.uri) throw new Error(`External image URI remaining: ${img.uri}`);
  }
  for (const b of json.buffers ?? []) {
    if (b.uri) throw new Error(`External buffer URI remaining: ${b.uri}`);
  }
  return {
    animations: json.animations.map((a) => a.name).filter(Boolean),
  };
}

async function main() {
  fs.mkdirSync(OUT_DIR, { recursive: true });
  console.log("Fetching shared Kenney colormap texture...");
  const colormapBuf = await politeFetch(KENNEY_COLORMAP_URL);

  const models = [];
  let totalBytes = 0;

  for (const slot of SLOTS) {
    console.log(`Fetching ${slot.id} (${slot.preset} · ${slot.sourceName})...`);
    let buf = await politeFetch(slot.url);
    if (slot.embedColormap) {
      buf = embedTextureIntoGlb(buf, colormapBuf, "image/png");
    }
    const meta = validateStandaloneGlb(buf);
    const file = `${slot.id}.glb`;
    fs.writeFileSync(path.join(OUT_DIR, file), buf);
    const sha256 = crypto.createHash("sha256").update(buf).digest("hex");
    totalBytes += buf.length;
    models.push({
      id: slot.id,
      preset: slot.preset,
      style: slot.style,
      file,
      sourceName: slot.sourceName,
      collection: slot.collection,
      creator: slot.creator,
      license: "CC0-1.0",
      upstreamUrl: slot.upstreamUrl,
      sourceUrl: slot.url,
      bytes: buf.length,
      sha256,
      clips: meta.animations,
      fetchedAt: new Date().toISOString().slice(0, 10),
    });
    console.log(`  Saved ${file} (${(buf.length / 1024).toFixed(0)} KB, ${meta.animations.length} clips, CC0-1.0)`);
  }

  if (totalBytes > MAX_TOTAL_BYTES) {
    throw new Error(`Total size ${(totalBytes / (1024 * 1024)).toFixed(2)} MB exceeds 25 MB budget`);
  }

  if (fs.existsSync(LEGACY_VRM_DIR)) {
    fs.rmSync(LEGACY_VRM_DIR, { recursive: true, force: true });
    console.log("Removed obsolete public/models/vrm/ directory.");
  }

  fs.writeFileSync(
    path.join(OUT_DIR, "ATTRIBUTION.json"),
    `${JSON.stringify(
      {
        license: "CC0-1.0",
        totalBytes,
        sources: [
          "https://kenney.nl/assets/mini-characters",
          "https://quaternius.com",
        ],
        models,
      },
      null,
      2,
    )}\n`,
  );

  console.log(
    `Done! ${models.length} CC0 character GLBs verified and written to public/models/avatars/ (${(totalBytes / (1024 * 1024)).toFixed(2)} MB total).`,
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
