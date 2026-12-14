import { signal } from "@preact/signals";

export const MAX_VRM_BYTES = 25 * 1024 * 1024;

const DB_NAME = "campus-world-vrm";
const STORE_NAME = "avatars";
const CUSTOM_KEY = "custom";
const GLTF_MAGIC = 0x46546c67;
const JSON_CHUNK = 0x4e4f534a;

export interface LocalVrmRecord {
  buffer: ArrayBuffer;
  fileName: string;
  updatedAt: number;
}

export const localVrmMeta = signal<{ fileName: string; rev: number } | null>(null);

const memoryFallback = new Map<string, LocalVrmRecord>();
let revCounter = 0;

/** Validates that `buf` is a standalone glTF 2.0 binary (VRM 0.x, VRM 1.0, or rigged `.glb` avatar). */
export function validateVrmBuffer(
  buf: ArrayBuffer,
): { ok: true; vrmVersion: "0" | "1" | "glb" } | { ok: false; error: "too-large" | "invalid-vrm" } {
  if (buf.byteLength > MAX_VRM_BYTES) {
    return { ok: false, error: "too-large" };
  }
  if (buf.byteLength < 28) {
    return { ok: false, error: "invalid-vrm" };
  }
  const view = new DataView(buf);
  if (view.getUint32(0, true) !== GLTF_MAGIC || view.getUint32(4, true) !== 2) {
    return { ok: false, error: "invalid-vrm" };
  }
  const chunkLen = view.getUint32(12, true);
  const chunkType = view.getUint32(16, true);
  if (chunkType !== JSON_CHUNK || chunkLen < 2 || 20 + chunkLen > buf.byteLength) {
    return { ok: false, error: "invalid-vrm" };
  }
  try {
    const jsonText = new TextDecoder().decode(new Uint8Array(buf, 20, chunkLen));
    const parsed = JSON.parse(jsonText) as {
      extensions?: Record<string, unknown>;
      meshes?: unknown[];
      nodes?: unknown[];
      buffers?: { uri?: unknown }[];
      images?: { uri?: unknown }[];
    } | null;
    if (!parsed || typeof parsed !== "object") return { ok: false, error: "invalid-vrm" };
    if (parsed.extensions?.VRMC_vrm && typeof parsed.extensions.VRMC_vrm === "object") {
      return { ok: true, vrmVersion: "1" };
    }
    if (parsed.extensions?.VRM && typeof parsed.extensions.VRM === "object") {
      return { ok: true, vrmVersion: "0" };
    }
    const hasExternalUri = (items?: { uri?: unknown }[]) =>
      Array.isArray(items) && items.some((x) => typeof x?.uri === "string" && !x.uri.startsWith("data:"));
    if (
      Array.isArray(parsed.meshes) &&
      parsed.meshes.length > 0 &&
      Array.isArray(parsed.nodes) &&
      parsed.nodes.length > 0 &&
      !hasExternalUri(parsed.buffers) &&
      !hasExternalUri(parsed.images)
    ) {
      return { ok: true, vrmVersion: "glb" };
    }
    return { ok: false, error: "invalid-vrm" };
  } catch {
    return { ok: false, error: "invalid-vrm" };
  }
}

function openDb(): Promise<IDBDatabase | null> {
  if (typeof indexedDB === "undefined") return Promise.resolve(null);
  return new Promise((resolve) => {
    try {
      const req = indexedDB.open(DB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(STORE_NAME)) {
          db.createObjectStore(STORE_NAME);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function readRecord(): Promise<LocalVrmRecord | null> {
  const db = await openDb();
  if (!db) return memoryFallback.get(CUSTOM_KEY) ?? null;
  return new Promise((resolve) => {
    try {
      const tx = db.transaction(STORE_NAME, "readonly");
      const req = tx.objectStore(STORE_NAME).get(CUSTOM_KEY);
      req.onsuccess = () => resolve((req.result as LocalVrmRecord | undefined) ?? null);
      req.onerror = () => resolve(memoryFallback.get(CUSTOM_KEY) ?? null);
    } catch {
      resolve(memoryFallback.get(CUSTOM_KEY) ?? null);
    } finally {
      txSafeClose(db);
    }
  });
}

function txSafeClose(db: IDBDatabase): void {
  queueMicrotask(() => {
    try {
      db.close();
    } catch {
      // Ignore close race while transaction finishes
    }
  });
}

/** Reads IndexedDB metadata on Studio open so saved local filenames show immediately. */
export async function initLocalVrmMeta(): Promise<void> {
  const rec = await readRecord();
  if (rec) {
    revCounter = Math.max(revCounter, 1);
    localVrmMeta.value = { fileName: rec.fileName, rev: revCounter };
  } else {
    localVrmMeta.value = null;
  }
}

/** Saves a validated local `.vrm` ArrayBuffer into IndexedDB (with in-memory fallback). */
export async function saveLocalVrm(buf: ArrayBuffer, fileName: string): Promise<void> {
  const cleanName = fileName.trim().slice(0, 120) || "custom.vrm";
  const record: LocalVrmRecord = {
    buffer: buf.slice(0),
    fileName: cleanName,
    updatedAt: Date.now(),
  };
  memoryFallback.set(CUSTOM_KEY, record);
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).put(record, CUSTOM_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      } finally {
        txSafeClose(db);
      }
    });
  }
  revCounter += 1;
  localVrmMeta.value = { fileName: cleanName, rev: revCounter };
}

/** Loads the custom `.vrm` ArrayBuffer from IndexedDB (or in-memory fallback). */
export async function loadLocalVrm(): Promise<ArrayBuffer | null> {
  const rec = await readRecord();
  if (!rec) return null;
  return rec.buffer.slice(0);
}

/** Deletes any stored custom local `.vrm` binary. */
export async function clearLocalVrm(): Promise<void> {
  memoryFallback.delete(CUSTOM_KEY);
  const db = await openDb();
  if (db) {
    await new Promise<void>((resolve) => {
      try {
        const tx = db.transaction(STORE_NAME, "readwrite");
        tx.objectStore(STORE_NAME).delete(CUSTOM_KEY);
        tx.oncomplete = () => resolve();
        tx.onerror = () => resolve();
      } catch {
        resolve();
      } finally {
        txSafeClose(db);
      }
    });
  }
  localVrmMeta.value = null;
}
