// Requests to a Venue server's /api/v2 (docs/venue-protocol-v2.md, 4.2 and 9), signed by this device's key.
import { utf8 } from "../bytes.ts";
import { authorization, type OwnDevice } from "../device.ts";

/** A no from the server, in its own code, or OFFLINE when no answer came. */
export class ApiError extends Error {
  readonly code: string;
  readonly extra: Record<string, unknown>;
  constructor(code: string, message: string, extra: Record<string, unknown> = {}) {
    super(message);
    this.code = code;
    this.extra = extra;
  }
  /** How long until it is worth another try, when the server said so. */
  get retryAfterMs(): number | undefined {
    return typeof this.extra.retryAfterMs === "number" ? this.extra.retryAfterMs : undefined;
  }
}

export class Api {
  /** The server's origin, such as "https://venue.example". A server under a path is not supported. */
  readonly server: string;
  private readonly fetcher: typeof fetch;
  private readonly clock: () => number;
  /** How far this device's clock is from the server's, once the server has said so. */
  private offset = 0;

  constructor(server: string, options: { fetch?: typeof fetch; now?: () => number } = {}) {
    this.server = new URL(server).origin;
    this.fetcher = options.fetch ?? ((input, init) => fetch(input, init));
    this.clock = options.now ?? Date.now;
  }

  /** This device's own clock. What only this device looks at is measured with it: the server cannot move it. */
  ownNow(): number {
    return this.clock();
  }

  now(): number {
    return this.clock() + this.offset;
  }

  async call<T>(method: string, path: string, body?: unknown, device?: OwnDevice): Promise<T> {
    try {
      return await this.once<T>(method, path, body, device);
    } catch (error) {
      const time = error instanceof ApiError ? error.extra.serverTime : undefined;
      if (typeof time !== "number") throw error;
      this.offset = time - this.clock();
      return this.once<T>(method, path, body, device);
    }
  }

  private async once<T>(method: string, path: string, body?: unknown, device?: OwnDevice): Promise<T> {
    const url = new URL(`${this.server}/api/v2${path}`);
    const raw = body === undefined ? "" : JSON.stringify(body);
    const headers: Record<string, string> = raw ? { "Content-Type": "application/json" } : {};
    if (device) headers.Authorization = await authorization(device, method, url.host + url.pathname + url.search, utf8(raw), this.now());
    let response: Response;
    let answer: Record<string, unknown>;
    try {
      response = await this.fetcher(url.href, { method, headers, ...(raw ? { body: raw } : {}), credentials: "omit" });
      answer = (await response.json()) as Record<string, unknown>;
    } catch {
      throw new ApiError("OFFLINE", "The server did not answer.");
    }
    if (!response.ok) {
      const { code, message, ...extra } = answer ?? {};
      throw new ApiError(typeof code === "string" ? code : "OFFLINE", typeof message === "string" ? message : `The server answered ${response.status}.`, extra);
    }
    return answer as T;
  }
}
