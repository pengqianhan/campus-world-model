// The HTTP side of /api/v2: errors as the protocol writes them, bounded bodies, and headers for pages of other origins.
import { concat, type Bytes } from "../bytes.ts";

export type ErrorCode =
  | "INVALID_MESSAGE"
  | "UNAUTHORIZED"
  | "NOT_ALLOWED"
  | "NAME_REFUSED"
  | "NOT_FOUND"
  | "KEYS_CHANGED"
  | "QUOTA"
  | "RATE_LIMITED"
  | "UNSUPPORTED_CAPABILITY"
  | "BUSY";

const STATUS: Record<ErrorCode, number> = {
  INVALID_MESSAGE: 400,
  UNAUTHORIZED: 401,
  NOT_ALLOWED: 403,
  NAME_REFUSED: 400,
  NOT_FOUND: 404,
  KEYS_CHANGED: 409,
  QUOTA: 429,
  RATE_LIMITED: 429,
  UNSUPPORTED_CAPABILITY: 501,
  BUSY: 503,
};

/** An answer that says no, and why. */
export class Refusal extends Error {
  readonly code: ErrorCode;
  readonly extra: Record<string, unknown>;
  constructor(code: ErrorCode, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
}

/** Any page may ask: there is no cookie, and every request that matters is signed by a key the page holds. */
export const API_HEADERS: Record<string, string> = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Max-Age": "86400",
  "Cache-Control": "no-store",
};

export function json(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), { status, headers: { ...API_HEADERS, "Content-Type": "application/json; charset=utf-8" } });
}

export function refusal(r: Refusal): Response {
  return json({ code: r.code, message: r.message, ...r.extra }, STATUS[r.code]);
}

/** The body's bytes, exactly as sent: the signature is over them. Reading stops at the limit. */
export async function readBody(request: Request, max: number): Promise<Bytes> {
  const reader = request.body?.getReader();
  if (!reader) return new Uint8Array(0);
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) return concat(...parts);
    size += value.length;
    if (size > max) {
      await reader.cancel();
      throw new Refusal("INVALID_MESSAGE", `The request is larger than ${max} bytes.`);
    }
    parts.push(value);
  }
}
