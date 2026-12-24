// Login with Google or GitHub (docs/venue-protocol-v2.md, 4.1). It answers one question, which account is this, and
// asks the provider for its account id only: no email address and no name.
import { VENUE2, fromBase64Url, fromUtf8, randomBytes, sha256, toBase64Url, utf8, type Bytes } from "../bytes.ts";

export const PROVIDERS = ["google", "github"] as const;
export type ProviderId = (typeof PROVIDERS)[number];

export interface OAuthApp {
  clientId: string;
  clientSecret: string;
}

export interface LoginConfig {
  /** At least 32 characters. It keys the account hashes: if it is lost, nobody can sign in to an old account. */
  secret: string;
  apps: Partial<Record<ProviderId, OAuthApp>>;
  /** The pages a login may return to, each with its path: "https://example.com/map". */
  sites: readonly string[];
}

/** The settings of a server with accounts, by the names that the Worker's secrets and the local server's environment use. */
export interface LoginSettings {
  VENUE_SECRET?: string;
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GITHUB_CLIENT_ID?: string;
  GITHUB_CLIENT_SECRET?: string;
}

/** Reads the settings. Null while they are not all there: then the server offers no accounts. */
export function loginConfigOf(settings: LoginSettings, sites: readonly string[]): LoginConfig | null {
  const { VENUE_SECRET: secret, GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GITHUB_CLIENT_ID, GITHUB_CLIENT_SECRET } = settings;
  if (!secret || secret.length < 32) return null;
  const apps: LoginConfig["apps"] = {};
  if (GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET) apps.google = { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET };
  if (GITHUB_CLIENT_ID && GITHUB_CLIENT_SECRET) apps.github = { clientId: GITHUB_CLIENT_ID, clientSecret: GITHUB_CLIENT_SECRET };
  return Object.keys(apps).length > 0 ? { secret, apps, sites } : null;
}

/** The providers a visitor can sign in with. None means that there are no accounts. */
export function providersOf(login: LoginConfig | null | undefined): ProviderId[] {
  return PROVIDERS.filter((p) => login?.apps[p]);
}

export const STATE_TTL_MS = 10 * 60_000;
export const CODE_TTL_MS = 5 * 60_000;

/** What a login that was started has to remember. It travels sealed, as OAuth's `state`: the server stores nothing. */
export interface LoginState {
  provider: ProviderId;
  /** The public keys that started it. Only they can finish it. */
  sign: string;
  box: string;
  returnTo: string;
  verifier: string;
  nonce: string;
  expires: number;
}

export function isProvider(value: unknown): value is ProviderId {
  return PROVIDERS.includes(value as ProviderId);
}

async function hmac(secret: string, text: string): Promise<Bytes> {
  const key = await crypto.subtle.importKey("raw", utf8(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", key, utf8(text)));
}

/** What the server keeps in place of the provider's account id. */
export async function accountHash(secret: string, provider: ProviderId, subject: string): Promise<string> {
  return toBase64Url(await hmac(secret, `${VENUE2} account\n${provider}\n${subject}`));
}

export async function codeHash(code: string): Promise<string> {
  return toBase64Url(await sha256(utf8(`${VENUE2} login\n${code}`)));
}

async function stateKey(secret: string, use: "encrypt" | "decrypt"): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", await hmac(secret, `${VENUE2} state`), "AES-GCM", false, [use]);
}

export async function sealState(secret: string, state: LoginState): Promise<string> {
  const iv = randomBytes(12);
  const sealed = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await stateKey(secret, "encrypt"), utf8(JSON.stringify(state)));
  return `${toBase64Url(iv)}.${toBase64Url(sealed)}`;
}

/** The state, or null when this server did not seal it or its time is over. */
export async function openState(secret: string, text: string | null, now: number): Promise<LoginState | null> {
  const [ivText, sealedText] = (text ?? "").split(".");
  const iv = fromBase64Url(ivText, 12);
  const sealed = fromBase64Url(sealedText);
  if (!iv || !sealed) return null;
  try {
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv }, await stateKey(secret, "decrypt"), sealed);
    const state = JSON.parse(fromUtf8(new Uint8Array(plain))) as LoginState;
    return state.expires > now ? state : null;
  } catch {
    return null;
  }
}

/**
 * The page to go back to, without its hash, or null when it is not one of the server's own sites. Without this a link
 * could take somebody's login to a page of the link's maker.
 */
export function returnPage(returnTo: unknown, sites: readonly string[]): string | null {
  if (typeof returnTo !== "string" || returnTo.length > 2000 || !URL.canParse(returnTo)) return null;
  const page = new URL(returnTo);
  page.hash = "";
  if (page.username || page.password) return null;
  const known = sites.some((site) => {
    const base = new URL(site);
    const path = base.pathname.replace(/\/$/, "");
    return page.origin === base.origin && (page.pathname === path || page.pathname.startsWith(`${path}/`));
  });
  return known ? page.href : null;
}

const GOOGLE = { authorize: "https://accounts.google.com/o/oauth2/v2/auth", token: "https://oauth2.googleapis.com/token" };
const GITHUB = {
  authorize: "https://github.com/login/oauth/authorize",
  token: "https://github.com/login/oauth/access_token",
  user: "https://api.github.com/user",
};

/** The provider's address that asks the visitor. */
export async function authorizeUrl(app: OAuthApp, state: LoginState, sealed: string, callback: string): Promise<string> {
  const url = new URL(state.provider === "google" ? GOOGLE.authorize : GITHUB.authorize);
  const set = (fields: Record<string, string>) => {
    for (const [k, v] of Object.entries(fields)) url.searchParams.set(k, v);
  };
  set({
    client_id: app.clientId,
    redirect_uri: callback,
    response_type: "code",
    state: sealed,
    code_challenge: toBase64Url(await sha256(utf8(state.verifier))),
    code_challenge_method: "S256",
  });
  // GitHub is asked for no scope at all. Its public account id is what a token without a scope can read.
  if (state.provider === "google") set({ scope: "openid", nonce: state.nonce, prompt: "select_account" });
  return url.href;
}

async function answer(response: Response): Promise<Record<string, unknown>> {
  const body = (await response.json()) as unknown;
  if (!response.ok || !body || typeof body !== "object") throw new Error(`the provider answered ${response.status}`);
  return body as Record<string, unknown>;
}

/** The provider's id of the account that signed in. Throws when the provider does not confirm one. */
export async function subjectOf(app: OAuthApp, state: LoginState, code: string, callback: string, now: number, fetcher: typeof fetch): Promise<string> {
  const google = state.provider === "google";
  const token = await answer(
    await fetcher(google ? GOOGLE.token : GITHUB.token, {
      method: "POST",
      headers: { Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        grant_type: "authorization_code",
        client_id: app.clientId,
        client_secret: app.clientSecret,
        code,
        redirect_uri: callback,
        code_verifier: state.verifier,
      }).toString(),
    }),
  );
  if (google) return googleSubject(token.id_token, app.clientId, state.nonce, now);
  if (typeof token.access_token !== "string") throw new Error("GitHub gave no token");
  const user = await answer(
    await fetcher(GITHUB.user, {
      headers: { Accept: "application/vnd.github+json", Authorization: `Bearer ${token.access_token}`, "User-Agent": "world-venue" },
    }),
  );
  // The number, never the login name: a name can be given up and taken by someone else.
  if (typeof user.id !== "number" || !Number.isSafeInteger(user.id)) throw new Error("GitHub gave no account id");
  return String(user.id);
}

/**
 * Reads `sub` from Google's ID token. It came straight from Google's own address over TLS, which OpenID Connect Core
 * (3.1.3.7) accepts in place of checking its signature; the other checks stand.
 */
function googleSubject(idToken: unknown, clientId: string, nonce: string, now: number): string {
  const part = typeof idToken === "string" ? fromBase64Url(idToken.split(".")[1]) : null;
  if (!part) throw new Error("Google gave no ID token");
  const claims = JSON.parse(fromUtf8(part)) as Record<string, unknown>;
  const issuer = claims.iss === "https://accounts.google.com" || claims.iss === "accounts.google.com";
  const fresh = typeof claims.exp === "number" && claims.exp * 1000 > now;
  if (!issuer || claims.aud !== clientId || claims.nonce !== nonce || !fresh) throw new Error("Google's ID token is not for this login");
  if (typeof claims.sub !== "string" || claims.sub === "") throw new Error("Google gave no account id");
  return claims.sub;
}
