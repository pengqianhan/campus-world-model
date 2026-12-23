// Bytes for world-venue/2 (docs/venue-protocol-v2.md): UTF-8, base64url without padding, SHA-256.
// Only the platform's own Web Crypto, so the same code runs in a browser, in Node and in a Cloudflare Worker.

/** Bytes that Web Crypto takes: never over a SharedArrayBuffer. */
export type Bytes = Uint8Array<ArrayBuffer>;

export const VENUE2 = "world-venue/2";

const ENCODER = new TextEncoder();
const DECODER = new TextDecoder("utf-8", { fatal: true });

export function utf8(text: string): Bytes {
  return ENCODER.encode(text) as Bytes;
}

/** The text of UTF-8 bytes. Throws on bytes that are not UTF-8. */
export function fromUtf8(bytes: Bytes): string {
  return DECODER.decode(bytes);
}

export function concat(...parts: readonly Uint8Array[]): Bytes {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of parts) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

export function toBase64Url(bytes: Uint8Array | ArrayBuffer): string {
  const view = bytes instanceof Uint8Array ? bytes : new Uint8Array(bytes);
  let raw = "";
  for (const b of view) raw += String.fromCharCode(b);
  return btoa(raw).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * The bytes of base64url text, or null when it is not the one way to write them: padding, another alphabet, white
 * space and loose last bits are refused, so that one value cannot have two texts.
 */
export function fromBase64Url(text: unknown, length?: number): Bytes | null {
  if (typeof text !== "string" || !/^[A-Za-z0-9_-]*$/.test(text) || text.length % 4 === 1) return null;
  const raw = atob(text.replace(/-/g, "+").replace(/_/g, "/"));
  const out = Uint8Array.from(raw, (c) => c.charCodeAt(0));
  if (length !== undefined && out.length !== length) return null;
  return toBase64Url(out) === text ? out : null;
}

export async function sha256(bytes: Bytes): Promise<Bytes> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", bytes));
}

export function randomBytes(n: number): Bytes {
  return crypto.getRandomValues(new Uint8Array(n));
}

/** A new id: its prefix and 16 random bytes, such as "m_q0YB2l8mC3mWm0m2yq3cVg". */
export function newId(prefix: string): string {
  return `${prefix}_${toBase64Url(randomBytes(16))}`;
}

/** Whether `id` is an id made by `newId` with this prefix. */
export function isId(id: unknown, prefix: string): id is string {
  return typeof id === "string" && id.startsWith(`${prefix}_`) && fromBase64Url(id.slice(prefix.length + 1), 16) !== null;
}

/** The JSON object in base64url text, or null when it is not one. */
export function jsonOf(text: string): Record<string, unknown> | null {
  const bytes = fromBase64Url(text);
  if (!bytes) return null;
  try {
    const value = JSON.parse(fromUtf8(bytes)) as unknown;
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
