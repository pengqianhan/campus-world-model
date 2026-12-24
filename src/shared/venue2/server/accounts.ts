// Accounts, friends and private messages of world-venue/2 (docs/venue-protocol-v2.md, 4 to 6, 8 and 9). It runs wherever
// there is a `Request`: in the Worker's Durable Object and in the local server. It never sees a private key or the words
// of a message.
import { LIMITS } from "../limits.ts";
import { fromBase64Url, fromUtf8, isId, newId, randomBytes, toBase64Url, type Bytes } from "../bytes.ts";
import { cardIdOf } from "../card.ts";
import { connectText, keyIdOf, openStatement, parseAuthorization, verifyRequest, verifyText, REQUEST_WINDOW_MS } from "../device.ts";
import {
  MAX_REQUEST_CHARS,
  MAX_SEALED_BYTES,
  openReported,
  parseHead,
  parseSealed,
  verifyMessage,
  type MessageHead,
  type SealedMessage,
  type WrappedKey,
} from "../message.ts";
import { MAX_NAME_CHARS, cleanName } from "../names.ts";
import { first, rows, sql, type Db, type Row, type Statement } from "./db.ts";
import { API_HEADERS, Refusal, json, readBody, refusal } from "./http.ts";
import type { LiveHub, LiveSocket, Presence } from "./live.ts";
import {
  CODE_TTL_MS,
  STATE_TTL_MS,
  accountHash,
  authorizeUrl,
  codeHash,
  isProvider,
  openState,
  returnPage,
  sealState,
  subjectOf,
  type LoginConfig,
  type OAuthApp,
  type ProviderId,
} from "./login.ts";

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

/** The numbers of section 10. */
export { LIMITS };

const SMALL_BODY = 4 * 1024;
const MESSAGE_BODY = MAX_SEALED_BYTES + 1024;
/** 80 characters of 6 bytes, as JSON writes the worst of them, with the rest of the content and the tag, in base64url. */
const REQUEST_BOX_CHARS = 700;
const REPORT_BODY = LIMITS.messagesPerReport * MESSAGE_BODY;

export interface AccountsOptions {
  db: Db;
  login: LoginConfig;
  live: LiveHub;
  now?: () => number;
  /** For the calls to Google and GitHub. */
  fetch?: typeof fetch;
}

/** What shows a room that a contact card is a visitor's: one of its owner's devices signed the room's nonce. */
export interface CardProof {
  card: string;
  key: string;
  sig: string;
  nonce: string;
  /** The host with the path and the query that the client connected to. */
  address: string;
}

/** The signed-in device that sent a request. */
interface Caller {
  account: string;
  name: string;
  provider: ProviderId;
  createdAt: number;
  suspended: boolean;
  key: string;
  sign: string;
  box: string;
  /** The last message before this device was added. */
  afterSeq: number;
  confirmed: boolean;
}

interface Call {
  caller: Caller;
  url: URL;
  body: Record<string, unknown>;
  now: number;
  /** The parts of the path that the route names. */
  args: string[];
}

type Handler = (call: Call) => Promise<unknown>;

/** A pair of parties and their devices, read at one moment. */
interface ConversationState {
  other: string;
  friends: boolean;
  /** The one who asks comes first. */
  names: Map<string, string>;
  devices: Row[];
  sentToday: number;
  stored: Row | null;
}

export class VenueAccounts {
  private readonly db: Db;
  private readonly login: LoginConfig;
  private readonly live: LiveHub;
  private readonly now: () => number;
  private readonly fetcher: typeof fetch;
  private readonly logins = new Map<string, number[]>();
  private readonly calls = new Map<string, { left: number; at: number }>();
  private readonly turns = new Map<string, Promise<void>>();
  private readonly routes: readonly { method: string; path: RegExp; run: Handler; maxBody?: number; suspended?: true }[];

  constructor(options: AccountsOptions) {
    this.db = options.db;
    this.login = options.login;
    this.live = options.live;
    this.now = options.now ?? Date.now;
    // Called bare, as the platform's own fetch wants it.
    this.fetcher = options.fetch ?? ((input, init) => fetch(input, init));
    const route = (method: string, path: string, run: Handler, more: { maxBody?: number; suspended?: true } = {}) => ({
      method,
      path: new RegExp(`^${path.replace(/:\w+/g, "([A-Za-z0-9_-]{1,100})")}$`),
      run: run.bind(this),
      ...more,
    });
    this.routes = [
      route("GET", "/me", this.getMe, { suspended: true }),
      route("PATCH", "/me", this.patchMe),
      route("DELETE", "/me", this.deleteMe, { suspended: true }),
      route("PUT", "/devices/:key/confirm", this.confirmDevice),
      // A suspended person can sign out: the messages in a shared computer's browser go with it.
      route("DELETE", "/devices/:key", this.removeDevice, { suspended: true }),
      route("POST", "/contacts", this.addCard),
      route("GET", "/contacts/:id", this.getCard),
      route("DELETE", "/contacts/:id", this.cancelCard),
      route("GET", "/requests", this.getRequests),
      route("POST", "/requests", this.postRequest, { maxBody: MESSAGE_BODY }),
      route("POST", "/requests/:id/accept", this.acceptRequest),
      route("POST", "/requests/:id/decline", this.declineRequest),
      route("GET", "/friends", this.getFriends),
      route("DELETE", "/friends/:party", this.removeFriend),
      route("GET", "/conversations", this.getConversations),
      route("POST", "/conversations", this.openConversation),
      route("GET", "/conversations/:id/keys", this.getKeys),
      route("GET", "/messages", this.getMessages),
      route("POST", "/messages", this.postMessage, { maxBody: MESSAGE_BODY }),
      route("POST", "/blocks", this.addBlock),
      route("DELETE", "/blocks/:party", this.removeBlock),
      route("POST", "/reports", this.postReport, { maxBody: REPORT_BODY }),
    ];
  }

  /** Answers a request to `/api/v2/...`, except `/live`, which the host upgrades. */
  async handle(request: Request, ip = ""): Promise<Response> {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: API_HEADERS });
    try {
      return await this.route(request, new URL(request.url), ip);
    } catch (error) {
      if (error instanceof Refusal) return refusal(error);
      const message = error instanceof Error ? error.message : String(error);
      console.error(`[accounts] ${request.method} failed: ${message}`);
      // Cloudflare's words when the free plan's rows for the day are used up.
      if (/exceeded .*daily/i.test(message)) {
        return refusal(new Refusal("BUSY", "The server has reached its own limit for today. Nothing was sent.", { retryAfterMs: DAY - (this.now() % DAY) }));
      }
      return refusal(new Refusal("BUSY", "The server could not do this. Nothing was sent. Try again."));
    }
  }

  private async route(request: Request, url: URL, ip: string): Promise<Response> {
    const path = url.pathname.replace(/^\/api\/v2/, "");
    if (path === "/login/start" && request.method === "POST") return json(await this.startLogin(request, url, ip));
    if (path === "/login/finish" && request.method === "POST") return json(await this.finishLogin(request, url, ip));
    const callback = /^\/login\/callback\/(\w+)$/.exec(path);
    if (callback && request.method === "GET") return this.providerAnswered(url, callback[1]!, ip);

    for (const r of this.routes) {
      const m = r.method === request.method ? r.path.exec(path) : null;
      if (!m) continue;
      const { caller, body, now } = await this.signedIn(request, url, r.maxBody ?? SMALL_BODY);
      if (caller.suspended) await this.endLive(caller.account);
      if (caller.suspended && !r.suspended) throw new Refusal("NOT_ALLOWED", SUSPENDED);
      return json(await r.run({ caller, url, body: parseBody(body), now, args: m.slice(1) }));
    }
    throw new Refusal("NOT_FOUND", `There is no ${request.method} ${url.pathname}.`);
  }

  // ---- Who is asking ---------------------------------------------------------------------------------------------

  private async signedIn(request: Request, url: URL, maxBody: number): Promise<{ caller: Caller; body: Bytes; now: number }> {
    const auth = parseAuthorization(request.headers.get("Authorization"));
    if (!auth) throw new Refusal("UNAUTHORIZED", "Sign in first.");
    const body = await readBody(request, maxBody);
    // Only now: who holds a body back over midnight would otherwise be counted on the day before.
    const now = this.now();
    checkClock(auth.ts, now);
    const caller = await this.callerOf(auth.key);
    if (!caller || !(await verifyRequest(auth, caller.sign, request.method, url.host + url.pathname + url.search, body, now))) {
      throw new Refusal("UNAUTHORIZED", "This device is not signed in.");
    }
    this.limitCalls(caller.account, now);
    return { caller, body, now };
  }

  /** Slows an account whose program runs wild. */
  private limitCalls(account: string, now: number): void {
    const each = DAY / LIMITS.callsPerDay;
    const left = callsLeft(this.calls.get(account), now);
    if (left < 1) throw new Refusal("RATE_LIMITED", "Too many requests from this account. Wait a little.", { retryAfterMs: Math.ceil((1 - left) * each) });
    this.calls.set(account, { left: left - 1, at: now });
  }

  private async callerOf(key: string): Promise<Caller | null> {
    const r = await first(
      this.db,
      sql(
        `SELECT d.key, d.sign, d.box, d.after_seq, d.confirmed, a.id, a.name, a.provider, a.created_at,
                EXISTS (SELECT 1 FROM suspended s WHERE s.provider = a.provider AND s.sub_hash = a.sub_hash) AS suspended
         FROM devices d JOIN accounts a ON a.id = d.account WHERE d.key = ?1 AND d.ended_at IS NULL`,
        key,
      ),
    );
    if (!r) return null;
    return {
      account: r.id as string,
      name: r.name as string,
      provider: r.provider as ProviderId,
      createdAt: r.created_at as number,
      suspended: r.suspended === 1,
      key,
      sign: r.sign as string,
      box: r.box as string,
      afterSeq: r.after_seq as number,
      confirmed: r.confirmed === 1,
    };
  }

  // ---- Login (4.1) -----------------------------------------------------------------------------------------------

  /** Holds each step of a login to a number for each IP address. The address stays in memory. */
  private limitLogins(step: string, ip: string): void {
    const now = this.now();
    for (const [k, times] of this.logins) if (times.at(-1)! <= now - MINUTE) this.logins.delete(k);
    const key = `${step} ${ip}`;
    const recent = (this.logins.get(key) ?? []).filter((t) => t > now - MINUTE);
    if (recent.length >= LIMITS.loginsPerMinute) {
      throw new Refusal("RATE_LIMITED", "Too many logins from this address. Wait a minute.", { retryAfterMs: recent[0]! + MINUTE - now });
    }
    this.logins.set(key, [...recent, now]);
  }

  private appOf(provider: unknown): { provider: ProviderId; app: OAuthApp } {
    const app = isProvider(provider) ? this.login.apps[provider] : undefined;
    if (!app) throw new Refusal("INVALID_MESSAGE", "Choose Google or GitHub.");
    return { provider: provider as ProviderId, app };
  }

  private async startLogin(request: Request, url: URL, ip: string): Promise<{ url: string }> {
    this.limitLogins("start", ip);
    const body = parseBody(await readBody(request, SMALL_BODY));
    const { provider, app } = this.appOf(body.provider);
    const { sign, box } = body as { sign: string; box: string };
    if (!(await keyIdOf({ sign, box }))) throw new Refusal("INVALID_MESSAGE", "The device's keys are not two public keys.");
    const returnTo = returnPage(body.returnTo, this.login.sites);
    if (!returnTo) throw new Refusal("INVALID_MESSAGE", "This server does not return to that page.");
    const state = {
      provider,
      sign,
      box,
      returnTo,
      verifier: toBase64Url(randomBytes(32)),
      nonce: toBase64Url(randomBytes(16)),
      expires: this.now() + STATE_TTL_MS,
    };
    return { url: await authorizeUrl(app, state, await sealState(this.login.secret, state), callbackOf(url, provider)) };
  }

  private async providerAnswered(url: URL, providerName: string, ip: string): Promise<Response> {
    this.limitLogins("callback", ip);
    const { provider, app } = this.appOf(providerName);
    const now = this.now();
    const state = await openState(this.login.secret, url.searchParams.get("state"), now);
    if (!state || state.provider !== provider) {
      const words = "This sign-in link is no longer valid. Go back to the map and sign in again.\n";
      return new Response(words, { status: 400, headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" } });
    }
    const code = url.searchParams.get("code");
    if (!code) return backTo(state.returnTo, "login-error=cancelled");
    let subject: string;
    try {
      subject = await subjectOf(app, state, code, callbackOf(url, provider), now, this.fetcher);
    } catch (error) {
      console.error(`[accounts] ${provider} login failed: ${error instanceof Error ? error.message : String(error)}`);
      return backTo(state.returnTo, "login-error=provider");
    }
    const once = toBase64Url(randomBytes(32));
    await rows(
      this.db,
      sql(
        "INSERT INTO logins (code_hash, provider, sub_hash, key, sign, box, expires_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7)",
        await codeHash(once),
        provider,
        await accountHash(this.login.secret, provider, subject),
        (await keyIdOf(state))!,
        state.sign,
        state.box,
        now + CODE_TTL_MS,
      ),
    );
    return backTo(state.returnTo, `login=${once}`);
  }

  /** Adds the device to the account. Signed by the key that started the login, which no other page has. */
  private async finishLogin(request: Request, url: URL, ip: string): Promise<unknown> {
    this.limitLogins("finish", ip);
    const auth = parseAuthorization(request.headers.get("Authorization"));
    const raw = await readBody(request, SMALL_BODY);
    const now = this.now();
    if (auth) checkClock(auth.ts, now);
    const body = parseBody(raw);
    const hash = typeof body.code === "string" ? await codeHash(body.code) : "";
    const login = await first(this.db, sql("SELECT * FROM logins WHERE code_hash = ?1 AND expires_at > ?2", hash, now));
    const signed = async (sign: string) => auth !== null && (await verifyRequest(auth, sign, "POST", url.host + url.pathname + url.search, raw, now));
    // The first answer may have been lost on the way: the login is used up, and its device is signed in.
    const before = !login && auth ? await this.callerOf(auth.key) : null;
    if (before && !before.suspended && (await signed(before.sign))) return loggedIn(before, false);
    if (!login || auth?.key !== login.key || !(await signed(login.sign as string))) {
      throw new Refusal("UNAUTHORIZED", "This login is over, or another page started it. Sign in again.");
    }
    const { provider, sub_hash: subHash, key } = login as Record<string, string>;
    const [held, known, used, gone] = await this.db.batch([
      sql("SELECT 1 FROM suspended WHERE provider = ?1 AND sub_hash = ?2", provider!, subHash!),
      sql(
        `SELECT a.id, d.key, d.label, d.added_at FROM accounts a LEFT JOIN devices d ON d.account = a.id AND d.ended_at IS NULL
         WHERE a.provider = ?1 AND a.sub_hash = ?2 ORDER BY d.added_at`,
        provider!,
        subHash!,
      ),
      sql("SELECT account FROM devices WHERE key = ?1", key!),
      sql("SELECT until FROM deleted WHERE provider = ?1 AND sub_hash = ?2 AND until > ?3", provider!, subHash!, now),
    ]);
    if (held!.length) throw new Refusal("NOT_ALLOWED", SUSPENDED);
    if (gone!.length) {
      throw new Refusal("NOT_ALLOWED", "Your account was deleted today. You can make a new one after midnight UTC.", {
        retryAfterMs: (gone![0]!.until as number) - now,
      });
    }
    if (used!.length) throw new Refusal("INVALID_MESSAGE", "A device has these keys already. Make new ones for each login.");
    const isNew = known!.length === 0;
    const current = known!.filter((d) => d.key !== null);
    const replace = current.some((d) => d.key === body.replace) ? (body.replace as string) : null;
    if (current.length >= LIMITS.devices && !replace) {
      throw new Refusal("QUOTA", `An account has at most ${LIMITS.devices} devices. Choose one to replace.`, {
        devices: current.map((d) => ({ id: d.key, label: d.label, addedAt: d.added_at })),
      });
    }
    const name = isNew ? nameOf(body.name) : "";
    const label = typeof body.label === "string" ? body.label.replace(/[\p{C}\s]+/gu, " ").trim().slice(0, LIMITS.labelChars) : "";
    const account = isNew ? newId("person") : (known![0]!.id as string);

    const statements: Statement[] = [];
    if (isNew) {
      statements.push(
        sql(
          `INSERT INTO accounts (id, provider, sub_hash, name, created_at) SELECT ?1, provider, sub_hash, ?2, ?3 FROM logins WHERE code_hash = ?4
           ON CONFLICT DO NOTHING`,
          account,
          name,
          now,
          hash,
        ),
      );
    }
    if (replace) {
      statements.push(
        sql(
          `UPDATE devices SET ended_at = ${ENDS_NOW} WHERE key = ?2 AND account = ?3 AND ended_at IS NULL AND EXISTS (SELECT 1 FROM logins WHERE code_hash = ?4)`,
          now,
          replace,
          account,
          hash,
        ),
      );
    }
    statements.push(
      // A first device has no other that could confirm it.
      sql(
        `INSERT INTO devices (key, account, sign, box, label, added_at, after_seq, confirmed)
         SELECT l.key, a.id, l.sign, l.box, ?2, ?3, (SELECT coalesce(max(seq), 0) FROM messages), NOT EXISTS (SELECT 1 FROM devices o WHERE o.account = a.id AND o.ended_at IS NULL)
         FROM logins l JOIN accounts a ON a.provider = l.provider AND a.sub_hash = l.sub_hash
         WHERE l.code_hash = ?1 AND (SELECT count(*) FROM devices o WHERE o.account = a.id AND o.ended_at IS NULL) < ?4
         ON CONFLICT DO NOTHING RETURNING account`,
        hash,
        label,
        now,
        LIMITS.devices,
      ),
      sql("DELETE FROM logins WHERE code_hash = ?1 AND EXISTS (SELECT 1 FROM devices WHERE key = ?2)", hash, key!),
    );
    await this.db.batch(statements);
    const caller = await this.callerOf(key!);
    // Another login took the fifth place meanwhile.
    if (!caller) throw new Refusal("QUOTA", "This device could not be added. Sign in again.");
    if (replace) await this.endLive(caller.account, replace);
    await this.tellDevicesChanged(caller.account, caller.key);
    return loggedIn(caller, isNew);
  }

  // ---- Me and my devices (4.2) -----------------------------------------------------------------------------------

  private async getMe({ caller, now }: Call): Promise<unknown> {
    const [devices, cards, blocks, today] = await this.db.batch([
      sql("SELECT * FROM devices WHERE account = ?1 ORDER BY added_at", caller.account),
      sql("SELECT id, kind, box, sealed, created_at, expires_at FROM cards WHERE account = ?1 AND expires_at > ?2", caller.account, now),
      sql("SELECT b.blocked, b.at, a.name FROM blocks b JOIN accounts a ON a.id = b.blocked WHERE b.owner = ?1", caller.account),
      sql("SELECT messages, requests FROM counters WHERE account = ?1 AND day = ?2", caller.account, dayOf(now)),
    ]);
    return {
      party: caller.account,
      name: caller.name,
      provider: caller.provider,
      createdAt: caller.createdAt,
      suspended: caller.suspended,
      devices: devices!.map((d) => ({
        ...deviceOf(d),
        label: d.label,
        confirmed: d.confirmed === 1,
        ...(d.confirm_head === null ? {} : { confirmation: { by: d.confirmed_by, head: d.confirm_head, sig: d.confirm_sig } }),
      })),
      cards: cards!.map((c) => ({ ...cardOf(c), kind: c.kind, createdAt: c.created_at, expiresAt: c.expires_at })),
      blocks: blocks!.map((b) => ({ party: b.blocked, name: b.name, at: b.at })),
      today: { messages: today![0]?.messages ?? 0, requests: today![0]?.requests ?? 0 },
    };
  }

  private async patchMe({ caller, body }: Call): Promise<unknown> {
    const name = nameOf(body.name);
    await rows(this.db, sql("UPDATE accounts SET name = ?1 WHERE id = ?2", name, caller.account));
    await this.tellFriends(caller.account, { type: "friends" });
    this.live.send(caller.account, { type: "me" }, caller.key);
    return { party: caller.account, name };
  }

  /**
   * Everything of the account goes with its row. Reports stay, and so does a suspension. The login's hash stays for the
   * rest of the day: a new account at once would start the day's limits again.
   */
  private async deleteMe({ caller, now }: Call): Promise<unknown> {
    const friends = await rows(this.db, sql("SELECT friend FROM friends WHERE account = ?1", caller.account));
    await this.db.batch([
      sql(
        `INSERT INTO deleted (provider, sub_hash, until) SELECT provider, sub_hash, ?2 FROM accounts WHERE id = ?1
         ON CONFLICT (provider, sub_hash) DO UPDATE SET until = excluded.until`,
        caller.account,
        (dayOf(now) + 1) * DAY,
      ),
      sql("DELETE FROM logins WHERE (provider, sub_hash) = (SELECT provider, sub_hash FROM accounts WHERE id = ?1)", caller.account),
      sql("DELETE FROM accounts WHERE id = ?1", caller.account),
    ]);
    for (const f of friends) this.live.send(f.friend as string, { type: "friends" });
    await this.endLive(caller.account);
    return { deleted: true };
  }

  private async confirmDevice({ caller, body, args: [key] }: Call): Promise<unknown> {
    if (!caller.confirmed) throw new Refusal("NOT_ALLOWED", "Confirm it on a device you had before this one.");
    const { head, sig } = body as { head: string; sig: string };
    const said = await openStatement({ head, sig }, "device", caller.sign);
    if (!said || said.key !== key || said.owner !== caller.account) throw new Refusal("INVALID_MESSAGE", "The statement does not confirm this device.");
    // Also one that is confirmed: whoever confirmed it may be gone, and then this device's word counts for the others.
    const done = await first(
      this.db,
      sql(
        `UPDATE devices SET confirmed = 1, confirmed_by = ?1, confirm_head = ?2, confirm_sig = ?3
         WHERE key = ?4 AND account = ?5 AND ended_at IS NULL RETURNING key`,
        caller.key,
        head,
        sig,
        key!,
        caller.account,
      ),
    );
    if (!done) throw new Refusal("NOT_FOUND", "There is no such device to confirm.");
    this.live.send(caller.account, { type: "devices", party: caller.account });
    return { id: key, confirmed: true };
  }

  /** Removes one of the account's devices, or signs this one out. */
  private async removeDevice({ caller, now, args: [key] }: Call): Promise<unknown> {
    const [ended] = await this.db.batch([
      sql(`UPDATE devices SET ended_at = ${ENDS_NOW} WHERE key = ?2 AND account = ?3 AND ended_at IS NULL RETURNING key`, now, key!, caller.account),
      // The only device left has no other that could confirm it. While there are several, none is confirmed by itself:
      // the new one may be a thief's.
      sql(
        `UPDATE devices SET confirmed = 1 WHERE account = ?1 AND ended_at IS NULL AND confirmed = 0
           AND (SELECT count(*) FROM devices WHERE account = ?1 AND ended_at IS NULL) = 1`,
        caller.account,
      ),
    ]);
    if (!ended!.length) throw new Refusal("NOT_FOUND", "There is no such device.");
    await this.endLive(caller.account, key);
    await this.tellDevicesChanged(caller.account);
    return { id: key, removed: true };
  }

  // ---- Contact cards and requests (6) ----------------------------------------------------------------------------

  private async addCard({ caller, body, now }: Call): Promise<unknown> {
    const { id, box, kind } = body as Record<string, string>;
    const sealed = body.sealed as WrappedKey[];
    const whole =
      isId(id, "a") &&
      fromBase64Url(box, 32) !== null &&
      (kind === "walk" || kind === "link") &&
      Array.isArray(sealed) &&
      sealed.length > 0 &&
      sealed.length <= LIMITS.devices &&
      sealed.every((s) => s && isId(s.key, "k") && fromBase64Url(s.enc, 32) && fromBase64Url(s.ct, 48));
    if (!whole || id !== (await cardIdOf(body.proof))) throw new Refusal("INVALID_MESSAGE", "This is not a contact card.");
    const expiresAt = now + (kind === "walk" ? LIMITS.walkCardMs : LIMITS.linkCardMs);
    const made = await first(
      this.db,
      sql(
        `INSERT INTO cards (id, account, kind, box, sealed, created_at, expires_at) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7
         WHERE (SELECT count(*) FROM cards WHERE account = ?2 AND expires_at > ?6) < ?8 ON CONFLICT DO NOTHING RETURNING id`,
        id!,
        caller.account,
        kind!,
        box!,
        JSON.stringify(sealed.map(({ key, enc, ct }) => ({ key, enc, ct }))),
        now,
        expiresAt,
        LIMITS.liveCards,
      ),
    );
    if (!made) {
      // The same card again, because the first answer was lost.
      const there = await first(this.db, sql("SELECT expires_at FROM cards WHERE id = ?1 AND account = ?2 AND expires_at > ?3", id!, caller.account, now));
      if (there) return { id, expiresAt: there.expires_at };
      throw new Refusal("QUOTA", `An account has at most ${LIMITS.liveCards} contact cards at once.`);
    }
    this.live.send(caller.account, { type: "me" }, caller.key);
    return { id, expiresAt };
  }

  /** What anyone signed in may see of a card: how to seal a request to it, and not whose it is. */
  private async getCard({ now, args: [id] }: Call): Promise<unknown> {
    const card = await first(this.db, sql("SELECT id, box FROM cards WHERE id = ?1 AND expires_at > ?2", id!, now));
    if (!card) throw new Refusal("NOT_FOUND", CARD_OVER);
    return { id: card.id, box: card.box };
  }

  /** The card stops working. A request that waits on it can still be opened, so its row goes with the last of them. */
  private async cancelCard({ caller, now, args: [id] }: Call): Promise<unknown> {
    const done = await first(
      this.db,
      sql("UPDATE cards SET expires_at = ?1 WHERE id = ?2 AND account = ?3 AND expires_at > ?1 RETURNING id", now, id!, caller.account),
    );
    if (!done) throw new Refusal("NOT_FOUND", CARD_OVER);
    this.live.send(caller.account, { type: "me" }, caller.key);
    return { id, cancelled: true };
  }

  private async postRequest({ caller, body, now }: Call): Promise<unknown> {
    const { sealed, head } = await this.ownMessage(body, caller);
    const card = head.conv;
    if (!isId(card, "a") || head.to.length !== 1 || head.to[0] !== card || head.keys.length !== 1 || head.keys[0]!.key !== card) {
      throw new Refusal("INVALID_MESSAGE", "A friend request is sealed to one contact card.");
    }
    if (sealed.box.length > REQUEST_BOX_CHARS) throw new Refusal("INVALID_MESSAGE", `A friend request has at most ${MAX_REQUEST_CHARS} characters.`);
    const day = dayOf(now);
    const read = async () => {
      const [cards, stored, today] = await this.db.batch([
        sql("SELECT account FROM cards WHERE id = ?1 AND expires_at > ?2", card, now),
        sql("SELECT sender, at FROM requests WHERE id = ?1", head.id),
        sql("SELECT requests FROM counters WHERE account = ?1 AND day = ?2", caller.account, day),
      ]);
      return { owner: cards![0]?.account as string | undefined, stored: stored![0], today: (today![0]?.requests as number | undefined) ?? 0 };
    };
    const check = (s: Awaited<ReturnType<typeof read>>) => {
      if (s.stored?.sender === caller.account) return { id: head.id, at: s.stored.at };
      if (s.stored) throw new Refusal("INVALID_MESSAGE", "This id is taken.");
      if (!s.owner) throw new Refusal("NOT_FOUND", CARD_OVER);
      if (s.owner === caller.account) throw new Refusal("NOT_ALLOWED", "This is your own contact card.");
      if (s.today >= LIMITS.requestsPerDay) throw overDay(`You can send ${LIMITS.requestsPerDay} friend requests a day.`, now);
      return null;
    };
    const before = await read();
    const already = check(before);
    if (already) return already;
    const [stored] = await this.db.batch([
      sql(
        `INSERT INTO requests (id, card, sender, receiver, at, withheld, head, box, sig)
         SELECT ?1, c.id, ?3, c.account, ?4, EXISTS (SELECT 1 FROM blocks b WHERE b.owner = c.account AND b.blocked = ?3), ?5, ?6, ?7
         FROM cards c WHERE c.id = ?2 AND c.expires_at > ?4
           AND coalesce((SELECT requests FROM counters WHERE account = ?3 AND day = ?8), 0) < ?9
         ON CONFLICT DO NOTHING RETURNING receiver, withheld`,
        head.id,
        card,
        caller.account,
        now,
        sealed.head,
        sealed.box,
        sealed.sig,
        day,
        LIMITS.requestsPerDay,
      ),
      countOne("requests", caller.account, day, head.id, now),
    ]);
    const kept = stored![0];
    if (!kept) return check(await read()) ?? tryAgain();
    if (kept.withheld === 0) this.live.send(kept.receiver as string, { type: "request" });
    return { id: head.id, at: now };
  }

  private async getRequests({ caller, now }: Call): Promise<unknown> {
    const since = now - LIMITS.keepMs;
    const [found, devices] = await this.db.batch([
      sql(
        `SELECT r.id, r.at, r.sender, a.name, r.head, r.box, r.sig, c.id AS card, c.box AS card_box, c.sealed
         FROM requests r JOIN accounts a ON a.id = r.sender JOIN cards c ON c.id = r.card
         WHERE r.receiver = ?1 AND r.withheld = 0 AND r.answered = 0 AND r.at > ?2 ORDER BY r.at`,
        caller.account,
        since,
      ),
      sql(
        "SELECT * FROM devices WHERE account IN (SELECT sender FROM requests WHERE receiver = ?1 AND withheld = 0 AND answered = 0 AND at > ?2)",
        caller.account,
        since,
      ),
    ]);
    return {
      requests: found!.map((r) => ({
        id: r.id,
        at: r.at,
        expiresAt: (r.at as number) + LIMITS.keepMs,
        from: { party: r.sender, name: r.name, devices: devices!.filter((d) => d.account === r.sender).map(deviceOf) },
        card: cardOf({ id: r.card!, box: r.card_box!, sealed: r.sealed! }),
        message: { head: r.head, box: r.box, sig: r.sig },
      })),
    };
  }

  private async acceptRequest({ caller, now, args: [id] }: Call): Promise<unknown> {
    const wanted = "SELECT sender FROM requests WHERE id = ?1 AND receiver = ?2 AND withheld = 0 AND answered = 0 AND at > ?3";
    const since = now - LIMITS.keepMs;
    const [sender] = await this.db.batch([
      sql(`SELECT a.id, a.name FROM accounts a WHERE a.id = (${wanted})`, id!, caller.account, since),
      sql(`INSERT INTO friends (account, friend, since) SELECT ?2, sender, ?4 FROM (${wanted}) WHERE true ON CONFLICT DO NOTHING`, id!, caller.account, since, now),
      sql(`INSERT INTO friends (account, friend, since) SELECT sender, ?2, ?4 FROM (${wanted}) WHERE true ON CONFLICT DO NOTHING`, id!, caller.account, since, now),
      // Whatever else the two asked each other is answered too.
      sql(`UPDATE requests SET ${ANSWERED} WHERE sender = ?2 AND receiver = (${wanted})`, id!, caller.account, since),
      sql(`UPDATE requests SET ${ANSWERED} WHERE receiver = ?2 AND sender = (${wanted})`, id!, caller.account, since),
    ]);
    const friend = sender![0];
    if (!friend) throw new Refusal("NOT_FOUND", REQUEST_OVER);
    const party = friend.id as string;
    this.live.send(party, { type: "friends" });
    this.live.send(caller.account, { type: "request" }, caller.key);
    this.live.send(caller.account, { type: "friends" }, caller.key);
    return { party, name: friend.name, since: now, state: await this.stateFor(caller.account, party) };
  }

  /** The sender is not told. */
  private async declineRequest({ caller, args: [id] }: Call): Promise<unknown> {
    const done = await first(
      this.db,
      sql(`UPDATE requests SET ${ANSWERED} WHERE id = ?1 AND receiver = ?2 AND withheld = 0 AND answered = 0 RETURNING id`, id!, caller.account),
    );
    if (!done) throw new Refusal("NOT_FOUND", REQUEST_OVER);
    this.live.send(caller.account, { type: "request" }, caller.key);
    return { id, declined: true };
  }

  // ---- Friends ---------------------------------------------------------------------------------------------------

  private async getFriends({ caller }: Call): Promise<unknown> {
    const found = await rows(
      this.db,
      sql(
        `SELECT f.friend, f.since, a.name,
                EXISTS (SELECT 1 FROM blocks b WHERE b.owner = f.account AND b.blocked = f.friend) AS blocked,
                EXISTS (SELECT 1 FROM blocks b WHERE b.owner = f.friend AND b.blocked = f.account) AS hidden
         FROM friends f JOIN accounts a ON a.id = f.friend WHERE f.account = ?1 ORDER BY f.since`,
        caller.account,
      ),
    );
    return {
      friends: found.map((f) => ({
        party: f.friend,
        name: f.name,
        since: f.since,
        blocked: f.blocked === 1,
        // Someone who blocked the caller looks offline, and the answer says nothing more.
        state: f.hidden === 0 && this.live.online(f.friend as string) ? "here" : "offline",
      })),
    };
  }

  private async removeFriend({ caller, args: [party] }: Call): Promise<unknown> {
    const [mine] = await this.db.batch([
      sql("DELETE FROM friends WHERE account = ?1 AND friend = ?2 RETURNING friend", caller.account, party!),
      sql("DELETE FROM friends WHERE account = ?2 AND friend = ?1", caller.account, party!),
    ]);
    if (!mine!.length) throw new Refusal("NOT_FOUND", "This is not a friend of yours.");
    this.live.send(party!, { type: "friends" });
    this.live.send(caller.account, { type: "friends" }, caller.key);
    return { party, removed: true };
  }

  // ---- Conversations and messages (5) ----------------------------------------------------------------------------

  /** With friends, and with former friends while a message is left that may have to be checked. */
  private async getConversations({ caller, now }: Call): Promise<unknown> {
    const found = await rows(
      this.db,
      sql(
        `SELECT * FROM (
           SELECT c.id, c.created_at, o.id AS party, o.name FROM conversations c JOIN accounts o ON o.id = c.b WHERE c.a = ?1
           UNION ALL
           SELECT c.id, c.created_at, o.id AS party, o.name FROM conversations c JOIN accounts o ON o.id = c.a WHERE c.b = ?1
         ) x WHERE EXISTS (SELECT 1 FROM friends WHERE account = ?1 AND friend = x.party)
           OR EXISTS (SELECT 1 FROM messages WHERE conv = x.id AND at > ?2)`,
        caller.account,
        now - LIMITS.keepMs,
      ),
    );
    return { conversations: found.map((c) => ({ id: c.id, with: { party: c.party, name: c.name }, createdAt: c.created_at })) };
  }

  /** The conversation of two friends, made the first time one of them asks for it. */
  private async openConversation({ caller, body, now }: Call): Promise<unknown> {
    const party = partyOf(body.with, caller);
    const [a, b] = caller.account < party ? [caller.account, party] : [party, caller.account];
    const friends = "EXISTS (SELECT 1 FROM friends WHERE account = ?1 AND friend = ?2)";
    const [, found] = await this.db.batch([
      sql(
        `INSERT INTO conversations (id, a, b, created_at) SELECT ?3, ?1, ?2, ?4
         WHERE ${friends} AND NOT EXISTS (SELECT 1 FROM conversations WHERE a = ?1 AND b = ?2)`,
        a,
        b,
        newId("c"),
        now,
      ),
      sql(
        `SELECT c.id, c.created_at, o.name FROM conversations c JOIN accounts o ON o.id = ?3
         WHERE c.a = ?1 AND c.b = ?2 AND ${friends} ORDER BY c.created_at, c.id LIMIT 1`,
        a,
        b,
        party,
      ),
    ]);
    const c = found![0];
    if (!c) throw new Refusal("NOT_ALLOWED", NOT_FRIENDS);
    return { id: c.id, with: { party, name: c.name }, createdAt: c.created_at };
  }

  private async getKeys({ caller, now, args: [id] }: Call): Promise<unknown> {
    const state = await this.conversation(id!, caller.account, now);
    // A former friend needs the keys for as long as there are messages to check with them, and then learns no more.
    const needed =
      state && (state.friends || (await first(this.db, sql("SELECT 1 FROM messages WHERE conv = ?1 AND at > ?2 LIMIT 1", id!, now - LIMITS.keepMs))));
    if (!needed) throw new Refusal("NOT_FOUND", NO_CONVERSATION);
    return { parties: partiesOf(state) };
  }

  private async conversation(id: string, account: string, now: number, message = ""): Promise<ConversationState | null> {
    const pair = "SELECT a FROM conversations WHERE id = ?1 UNION ALL SELECT b FROM conversations WHERE id = ?1";
    const [found, devices, stored, today] = await this.db.batch([
      sql(
        `SELECT o.id, o.name, EXISTS (SELECT 1 FROM friends WHERE account = ?2 AND friend = o.id) AS friends FROM accounts o WHERE o.id IN (${pair})`,
        id,
        account,
      ),
      sql(`SELECT * FROM devices WHERE account IN (${pair}) ORDER BY added_at`, id),
      sql("SELECT seq, at, sender FROM messages WHERE id = ?1", message),
      sql("SELECT messages FROM counters WHERE account = ?1 AND day = ?2", account, dayOf(now)),
    ]);
    const other = found!.find((p) => p.id !== account);
    const own = found!.find((p) => p.id === account);
    if (!other || !own) return null;
    return {
      other: other.id as string,
      friends: other.friends === 1,
      names: new Map([own, other].map((p) => [p.id as string, p.name as string])),
      devices: devices!,
      sentToday: (today![0]?.messages as number | undefined) ?? 0,
      stored: stored![0] ?? null,
    };
  }

  private async postMessage({ caller, body, now }: Call): Promise<unknown> {
    const { sealed, head } = await this.ownMessage(body, caller);
    if (head.to.length > 1) throw new Refusal("UNSUPPORTED_CAPABILITY", "A message goes to one party.");
    const read = async () => {
      const state = await this.conversation(head.conv, caller.account, now, head.id);
      if (!state) throw new Refusal("NOT_FOUND", NO_CONVERSATION);
      return state;
    };
    const state = await read();
    const already = this.mayStore(state, head, caller, now);
    if (already) return already;

    const current = state.devices.filter((d) => d.ended_at === null).map((d) => d.key as string);
    const day = dayOf(now);
    const [stored] = await this.db.batch([
      // What `mayStore` found is asked again here: a device, a friendship or the last free place can be gone by now.
      sql(
        `INSERT INTO messages (id, conv, sender, at, withheld, head, box, sig)
         SELECT ?1, c.id, ?3, ?4, EXISTS (SELECT 1 FROM blocks b WHERE b.owner = ?5 AND b.blocked = ?3), ?6, ?7, ?8
         FROM conversations c WHERE c.id = ?2
           AND EXISTS (SELECT 1 FROM friends WHERE account = ?3 AND friend = ?5)
           AND coalesce((SELECT messages FROM counters WHERE account = ?3 AND day = ?9), 0) < ?10
           AND (SELECT count(*) FROM devices WHERE account IN (?3, ?5) AND ended_at IS NULL) = ?11
           AND (SELECT count(*) FROM devices WHERE key IN (SELECT value FROM json_each(?12)) AND ended_at IS NULL) = ?11
         ON CONFLICT DO NOTHING RETURNING seq, withheld`,
        head.id,
        head.conv,
        caller.account,
        now,
        state.other,
        sealed.head,
        sealed.box,
        sealed.sig,
        day,
        LIMITS.messagesPerDay,
        current.length,
        JSON.stringify(current),
      ),
      countOne("messages", caller.account, day, head.id, now),
    ]);
    const kept = stored![0];
    if (!kept) return this.mayStore(await read(), head, caller, now) ?? tryAgain();
    const event = { type: "message", seq: kept.seq as number } as const;
    this.live.send(caller.account, event, caller.key);
    if (kept.withheld === 0) this.live.send(state.other, event);
    return { id: head.id, seq: kept.seq, at: now };
  }

  /** Throws why this message cannot be stored. Gives the first answer again when it is stored already, or null. */
  private mayStore(s: ConversationState, head: MessageHead, caller: Caller, now: number): { id: string; seq: unknown; at: unknown } | null {
    // The same message again, because the first answer was lost on the way: it is stored once and answered twice.
    if (s.stored?.sender === caller.account) return { id: head.id, seq: s.stored.seq, at: s.stored.at };
    if (s.stored) throw new Refusal("INVALID_MESSAGE", "This id is taken.");
    if (head.to[0] !== s.other) throw new Refusal("INVALID_MESSAGE", "The message is not to the other party of this conversation.");
    if (!s.friends) throw new Refusal("NOT_ALLOWED", NOT_FRIENDS);
    const current = s.devices.filter((d) => d.ended_at === null && d.key !== caller.key);
    if (!current.some((d) => d.account === s.other)) {
      throw new Refusal("NOT_ALLOWED", "The other person is signed in on no device, so nothing can be sealed for them.");
    }
    const sealedTo = new Set(head.keys.map((k) => k.key));
    // The sender's own device that is not confirmed yet may be left out, and may be there.
    const missing = current.some((d) => !sealedTo.has(d.key as string) && (d.account === s.other || d.confirmed === 1));
    const known = new Set(current.map((d) => d.key as string));
    if (missing || [...sealedTo].some((k) => !known.has(k))) {
      throw new Refusal("KEYS_CHANGED", "The devices in this conversation have changed. Seal the message again.", { parties: partiesOf(s) });
    }
    if (s.sentToday >= LIMITS.messagesPerDay) throw overDay(`You can send ${LIMITS.messagesPerDay} messages a day.`, now);
    return null;
  }

  private async getMessages({ caller, url, now }: Call): Promise<unknown> {
    const after = Number(url.searchParams.get("after") ?? "0");
    if (!Number.isSafeInteger(after) || after < 0) throw new Refusal("INVALID_MESSAGE", "'after' is the number of the last message you have.");
    const found = await rows(
      this.db,
      // Nothing from before this device: it is not sealed for it, and reading over it would cost rows.
      sql(
        `SELECT seq, at, head, box, sig FROM messages
         WHERE conv IN (SELECT id FROM conversations WHERE a = ?1 UNION ALL SELECT id FROM conversations WHERE b = ?1)
           AND seq > ?2 AND at >= ?3 AND (withheld = 0 OR sender = ?1) ORDER BY seq LIMIT ?4`,
        caller.account,
        Math.max(after, caller.afterSeq),
        now - LIMITS.keepMs,
        LIMITS.page + 1,
      ),
    );
    return { messages: found.slice(0, LIMITS.page), more: found.length > LIMITS.page };
  }

  /** A message out of a request's body, checked to be the caller's own. */
  private async ownMessage(body: Record<string, unknown>, caller: Caller): Promise<{ sealed: SealedMessage; head: MessageHead }> {
    const sealed = parseSealed(body);
    const head = sealed && parseHead(sealed.head);
    if (!sealed || !head) throw new Refusal("INVALID_MESSAGE", "This is not a sealed message.");
    if (head.from !== caller.account || head.key !== caller.key || !(await verifyMessage(sealed, caller.sign))) {
      throw new Refusal("INVALID_MESSAGE", "The message is not signed by this device for its own account.");
    }
    return { sealed, head };
  }

  // ---- Safety (8) ------------------------------------------------------------------------------------------------

  private async addBlock({ caller, body, now }: Call): Promise<unknown> {
    const party = partyOf(body.party, caller);
    await this.inTurn(caller.account, async () => {
      const [made, , there] = await this.db.batch([
        sql(
          "INSERT INTO blocks (owner, blocked, at) SELECT ?1, id, ?3 FROM accounts WHERE id = ?2 ON CONFLICT DO NOTHING RETURNING blocked",
          caller.account,
          party,
          now,
        ),
        sql("UPDATE requests SET withheld = 1 WHERE sender = ?2 AND receiver = ?1", caller.account, party),
        sql("SELECT 1 FROM blocks WHERE owner = ?1 AND blocked = ?2", caller.account, party),
      ]);
      if (!there!.length) throw new Refusal("NOT_FOUND", "There is no such account.");
      if (made!.length) await this.tellPresence(caller.account, party, "offline");
    });
    this.tellOwnOthers(caller);
    return { party, blocked: true };
  }

  private async removeBlock({ caller, args: [party] }: Call): Promise<unknown> {
    await this.inTurn(caller.account, async () => {
      const gone = await first(this.db, sql("DELETE FROM blocks WHERE owner = ?1 AND blocked = ?2 RETURNING blocked", caller.account, party!));
      if (!gone) throw new Refusal("NOT_FOUND", "This account is not blocked.");
      await this.tellPresence(caller.account, party!, "here");
    });
    this.tellOwnOthers(caller);
    return { party, blocked: false };
  }

  /**
   * Keeps the messages that the reporter chose, each with its one key, for the maintainer. The signature is checked now,
   * because the key it needs is deleted 7 days after its device ended.
   */
  private async postReport({ caller, body, now }: Call): Promise<unknown> {
    const party = partyOf(body.party, caller);
    const reason = typeof body.reason === "string" ? body.reason.trim() : "";
    const given = Array.isArray(body.messages) ? (body.messages as Record<string, unknown>[]) : [];
    if (!reason || [...reason].length > LIMITS.reasonChars) throw new Refusal("INVALID_MESSAGE", `Say why, in at most ${LIMITS.reasonChars} characters.`);
    if (given.length === 0 || given.length > LIMITS.messagesPerReport) {
      throw new Refusal("INVALID_MESSAGE", `Choose 1 to ${LIMITS.messagesPerReport} messages.`);
    }
    const devices = await rows(this.db, sql("SELECT key, sign FROM devices WHERE account = ?1", party));
    const messages = [];
    for (const g of given) {
      const sealed = parseSealed(g);
      const head = sealed && parseHead(sealed.head);
      const messageKey = g?.messageKey;
      if (!sealed || !head || head.from !== party || !head.to.some((t) => t === caller.account || isId(t, "a")) || typeof messageKey !== "string") {
        throw new Refusal("INVALID_MESSAGE", "This is not a message from that party to you.");
      }
      const sign = devices.find((d) => d.key === head.key)?.sign as string | undefined;
      if (sign && !(await openReported(sealed, messageKey, sign)).ok) {
        throw new Refusal("INVALID_MESSAGE", "The key does not open this message, or that party did not sign it.");
      }
      messages.push({ ...sealed, messageKey, sign: sign ?? null, verified: sign !== undefined });
    }
    const id = newId("r");
    const day = dayOf(now);
    const [stored] = await this.db.batch([
      sql(
        `INSERT INTO reports (id, reporter, reported, reason, messages, at) SELECT ?1, ?2, ?3, ?4, ?5, ?6
         WHERE coalesce((SELECT reports FROM counters WHERE account = ?2 AND day = ?7), 0) < ?8 RETURNING id`,
        id,
        caller.account,
        party,
        reason,
        JSON.stringify(messages),
        now,
        day,
        LIMITS.reportsPerDay,
      ),
      countOne("reports", caller.account, day, id, now),
    ]);
    if (!stored!.length) throw overDay(`You can send ${LIMITS.reportsPerDay} reports a day.`, now);
    return { id, verified: messages.every((m) => m.verified) };
  }

  // ---- Live (9.2) ------------------------------------------------------------------------------------------------

  /** What a new connection to `/api/v2/live` is sent first. The host keeps the nonce with the socket. */
  greeting(): { nonce: string; text: string } {
    const nonce = toBase64Url(randomBytes(16));
    return { nonce, text: JSON.stringify({ type: "nonce", nonce }) };
  }

  /** Reads the client's answer to the nonce: who it is, or null. `address` is the host with the path and query. */
  async connect(answer: string, nonce: string, address: string): Promise<{ account: string; key: string } | null> {
    let said: Record<string, unknown>;
    try {
      said = JSON.parse(answer) as Record<string, unknown>;
    } catch {
      return null;
    }
    if (said?.type !== "connect" || !isId(said.key, "k")) return null;
    const caller = await this.signer(said.key, said.sig, nonce, address);
    return caller && { account: caller.account, key: caller.key };
  }

  /** Whether a visitor of a room may show this contact card. The room gets a yes or a no, never whose card it is. */
  async ownsCard({ card, key, sig, nonce, address }: CardProof): Promise<boolean> {
    const caller = await this.signer(key, sig, nonce, address);
    if (!caller) return false;
    return (await first(this.db, sql("SELECT 1 FROM cards WHERE id = ?1 AND account = ?2 AND expires_at > ?3", card, caller.account, this.now()))) !== null;
  }

  /** The signed-in device that signed the nonce of a connection to this address. */
  private async signer(key: string, sig: unknown, nonce: string, address: string): Promise<Caller | null> {
    const caller = await this.callerOf(key);
    return caller && !caller.suspended && (await verifyText(caller.sign, sig, connectText(address, "", nonce))) ? caller : null;
  }

  /**
   * What makes a person look here or offline to a friend runs one after the other for each person. Otherwise a block that
   * comes while friends are being told could be followed by "here".
   */
  private inTurn(account: string, run: () => Promise<void>): Promise<void> {
    const mine = (this.turns.get(account) ?? Promise.resolve()).then(run);
    const settled = mine.catch(() => {});
    this.turns.set(account, settled);
    void settled.then(() => {
      if (this.turns.get(account) === settled) this.turns.delete(account);
    });
    return mine;
  }

  /** The host has a signed-in connection: it is told that it is ready, and friends that this person is here. */
  arrived(socket: LiveSocket): Promise<void> {
    return this.inTurn(socket.account, async () => {
      const isFirst = this.live.add(socket);
      try {
        // Asked again now that the connection can be found: whoever removes the device from here on ends it.
        const caller = await this.callerOf(socket.key);
        if (!caller || caller.suspended) {
          this.live.remove(socket);
          socket.close();
          return;
        }
        const [oldest, ...more] = this.live.of(socket.account, socket.key);
        if (more.length >= LIMITS.connections) {
          this.live.remove(oldest!);
          oldest!.close();
        }
        socket.send(JSON.stringify({ type: "ready" }));
        if (isFirst) await this.tellFriends(socket.account, { type: "presence", party: socket.account, state: "here" });
      } catch (error) {
        this.live.remove(socket);
        throw error;
      }
    });
  }

  departed(socket: LiveSocket): Promise<void> {
    return this.inTurn(socket.account, async () => {
      if (this.live.remove(socket)) await this.tellFriends(socket.account, { type: "presence", party: socket.account, state: "offline" });
    });
  }

  /** Ends the connections of an account, or of one of its devices. It is offline at once, whatever the other end does. */
  private async endLive(account: string, key?: string): Promise<void> {
    for (const s of this.live.of(account, key)) {
      s.close();
      await this.departed(s);
    }
  }

  /** Friends, without those that this account blocked: to them it looks offline all the time. */
  private async tellFriends(account: string, event: Parameters<LiveHub["send"]>[1]): Promise<void> {
    const hide = event.type === "presence" ? "AND NOT EXISTS (SELECT 1 FROM blocks b WHERE b.owner = f.account AND b.blocked = f.friend)" : "";
    const found = await rows(this.db, sql(`SELECT f.friend FROM friends f WHERE f.account = ?1 ${hide}`, account));
    for (const f of found) this.live.send(f.friend as string, event);
  }

  private async tellDevicesChanged(account: string, exceptKey?: string): Promise<void> {
    this.live.send(account, { type: "devices", party: account }, exceptKey);
    await this.tellFriends(account, { type: "devices", party: account });
  }

  /** The blocks and the friends of the person who did something changed: their other devices ask again. */
  private tellOwnOthers(caller: Caller): void {
    this.live.send(caller.account, { type: "me" }, caller.key);
    this.live.send(caller.account, { type: "friends" }, caller.key);
  }

  /** For a block made or taken back. While the person is not here it changes nothing, and telling would give it away. */
  private async tellPresence(account: string, friend: string, state: Presence): Promise<void> {
    if (!this.live.online(account)) return;
    const friends = await first(this.db, sql("SELECT 1 FROM friends WHERE account = ?1 AND friend = ?2", account, friend));
    if (friends) this.live.send(friend, { type: "presence", party: account, state });
  }

  private async stateFor(viewer: string, party: string): Promise<Presence> {
    const hidden = await first(this.db, sql("SELECT 1 FROM blocks WHERE owner = ?1 AND blocked = ?2", party, viewer));
    return !hidden && this.live.online(party) ? "here" : "offline";
  }

  // ---- Keeping (8.2) ---------------------------------------------------------------------------------------------

  /** Deletes what is past its time. The host calls it every hour; until then nothing past its time is given out. */
  async clean(): Promise<void> {
    const now = this.now();
    const old = now - LIMITS.keepMs;
    for (const [account, c] of this.calls) if (callsLeft(c, now) >= LIMITS.callsAtOnce) this.calls.delete(account);
    // CROSS JOIN: start from the few that are suspended, not from all accounts.
    const suspended = await rows(this.db, sql("SELECT a.id FROM suspended s CROSS JOIN accounts a ON a.provider = s.provider AND a.sub_hash = s.sub_hash"));
    for (const a of suspended) await this.endLive(a.id as string);
    await this.db.batch([
      // Numbers grow with time, so this reads only what it deletes.
      sql("DELETE FROM messages WHERE seq < coalesce((SELECT seq FROM messages WHERE at > ?1 ORDER BY seq LIMIT 1), ?2)", old, Number.MAX_SAFE_INTEGER),
      // Who had a conversation with whom goes with its last message, when the two are friends no more.
      sql(
        `DELETE FROM conversations WHERE NOT EXISTS (SELECT 1 FROM friends f WHERE f.account = conversations.a AND f.friend = conversations.b)
         AND NOT EXISTS (SELECT 1 FROM messages m WHERE m.conv = conversations.id)`,
      ),
      sql("DELETE FROM requests WHERE at <= ?1", old),
      sql("DELETE FROM cards WHERE expires_at <= ?1 AND NOT EXISTS (SELECT 1 FROM requests r WHERE r.card = cards.id)", now),
      sql("DELETE FROM logins WHERE expires_at <= ?1", now),
      sql("DELETE FROM deleted WHERE until <= ?1", now),
      sql("DELETE FROM devices WHERE ended_at <= ?1", old),
      sql("DELETE FROM counters WHERE day < ?1", dayOf(now)),
      sql("DELETE FROM reports WHERE done_at <= ?1", now - LIMITS.reportKeepMs),
    ]);
  }
}

// ---- Small things --------------------------------------------------------------------------------------------------

const SUSPENDED = "This account is suspended.";
const CARD_OVER = "This contact card no longer works.";
const REQUEST_OVER = "This request is over.";
const NOT_FRIENDS = "You can write only to friends.";
const NO_CONVERSATION = "There is no such conversation.";

function dayOf(now: number): number {
  return Math.floor(now / DAY);
}

function overDay(message: string, now: number): Refusal {
  return new Refusal("QUOTA", message, { retryAfterMs: DAY - (now % DAY) });
}

function tryAgain(): never {
  throw new Refusal("BUSY", "Something changed at the same moment. Nothing was sent. Try again.");
}

function parseBody(raw: Bytes): Record<string, unknown> {
  if (raw.length === 0) return {};
  try {
    const value = JSON.parse(fromUtf8(raw)) as unknown;
    if (value && typeof value === "object" && !Array.isArray(value)) return value as Record<string, unknown>;
  } catch {
    // Said below.
  }
  throw new Refusal("INVALID_MESSAGE", "The body is not a JSON object.");
}

function nameOf(raw: unknown): string {
  const clean = cleanName(raw);
  if ("name" in clean) return clean.name;
  if (clean.problem === "refused") throw new Refusal("NAME_REFUSED", "A name may not look like a school's or like an official one.");
  throw new Refusal("INVALID_MESSAGE", `A name has 1 to ${MAX_NAME_CHARS} characters.`);
}

function partyOf(raw: unknown, caller: Caller): string {
  if (!isId(raw, "person")) throw new Refusal("INVALID_MESSAGE", "This is not a person's id.");
  if (raw === caller.account) throw new Refusal("INVALID_MESSAGE", "This is your own id.");
  return raw;
}

function callbackOf(url: URL, provider: ProviderId): string {
  return `${url.origin}/api/v2/login/callback/${provider}`;
}

function backTo(page: string, hash: string): Response {
  return new Response(null, { status: 302, headers: { Location: `${page}#${hash}`, "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" } });
}

/**
 * Counts one row that the statement before it in the batch stored at this moment. Two copies of one message in the same
 * millisecond count as two: that costs their sender one of 500, and nothing is stored twice.
 */
function countOne(what: "messages" | "requests" | "reports", account: string, day: number, id: string, at: number): Statement {
  return sql(
    `INSERT INTO counters (account, day, ${what}) SELECT ?1, ?2, 1 WHERE EXISTS (SELECT 1 FROM ${what} WHERE id = ?3 AND at = ?4)
     ON CONFLICT (account, day) DO UPDATE SET ${what} = ${what} + 1`,
    account,
    day,
    id,
    at,
  );
}

/** ?1, or the time of the last message when that is later: a message has to be from before its device ended. */
const ENDS_NOW = "max(?1, coalesce((SELECT at FROM messages ORDER BY seq DESC LIMIT 1), 0))";

const ANSWERED = "answered = 1, head = '', box = '', sig = ''";

/** The page sets its clock by the answer and asks again. */
function checkClock(ts: number, now: number): void {
  if (Math.abs(now - ts) > REQUEST_WINDOW_MS) {
    throw new Refusal("UNAUTHORIZED", "This device's clock is more than 5 minutes from the server's.", { serverTime: now });
  }
}

/** The store of requests that an account has at this moment. */
function callsLeft(c: { left: number; at: number } | undefined, now: number): number {
  return c ? Math.min(LIMITS.callsAtOnce, c.left + ((now - c.at) * LIMITS.callsPerDay) / DAY) : LIMITS.callsAtOnce;
}

function loggedIn(caller: Caller, created: boolean): unknown {
  return { party: caller.account, name: caller.name, device: { id: caller.key, sign: caller.sign, box: caller.box, confirmed: caller.confirmed }, created };
}

function deviceOf(d: Row): Record<string, unknown> {
  return { id: d.key, sign: d.sign, box: d.box, addedAt: d.added_at, ...(d.ended_at === null ? {} : { endedAt: d.ended_at }) };
}

function cardOf(c: Row): Record<string, unknown> {
  return { id: c.id, box: c.box, sealed: JSON.parse(c.sealed as string) as unknown };
}

function partiesOf(s: ConversationState): unknown[] {
  return [...s.names].map(([party, name]) => ({ party, name, devices: s.devices.filter((d) => d.account === party).map(deviceOf) }));
}
