// The Messages tab's state: signing in, and a signed-in device's friends and messages (src/shared/venue2/client/).
// src/ui/Messages.tsx draws it. It is loaded with that file, not with the page (src/app/account.ts).
import { effect, signal } from "@preact/signals";
import { parseInvite } from "../shared/venue2/card.ts";
import { hasDeviceCrypto } from "../shared/venue2/device.ts";
import type { Content, Reader } from "../shared/venue2/message.ts";
import { Api, ApiError } from "../shared/venue2/client/api.ts";
import { dropLogin, finishLogin, interruptedLogin, loadSession, startLogin, startedLogin, type Intent, type Session } from "../shared/venue2/client/login.ts";
import { Messenger, type LiveHandlers, type LiveLine, type Told } from "../shared/venue2/client/messenger.ts";
import type { Store } from "../shared/venue2/client/store.ts";
import type { ProviderId } from "../shared/venue2/server/login.ts";
import { accountServer, accountUnread, setSignedIn, type Arrival } from "./account.ts";
import { openStore } from "./accountStore.ts";
import { has, intlLocale, t } from "./i18n.ts";
import { connectSocialVenue, inRoom } from "./social.ts";
import type { WalkContact } from "./venue.ts";

/** Where this browser stands: before the login, inside it, or signed in. */
export type Stage =
  | { at: "loading" }
  /** The browser cannot make the keys, or keeps nothing for this site. */
  | { at: "unsupported"; why: "keys" | "store" }
  | { at: "out"; problem?: string }
  /** Back from the provider. The code is still good for another name, another device to replace, or another try. */
  | { at: "finishing"; code: string }
  | { at: "name"; code: string; name: string; problem: string }
  | { at: "devices"; code: string; name: string; devices: FullDevice[] }
  | { at: "again"; code: string; name: string; problem: string }
  | { at: "in" };

export interface FullDevice {
  id: string;
  label: string;
  addedAt: number;
}

export type View =
  | { at: "home" }
  | { at: "chat"; party: string }
  | { at: "code"; party: string }
  | { at: "report"; party: string }
  | { at: "ask"; card: string | Reader; name?: string }
  | { at: "badLink" }
  | { at: "invite" }
  | { at: "account" }
  | { at: "privacy" };

export const stage = signal<Stage>({ at: "loading" });
/** Grows with every change in the messenger, so that what reads it draws again. */
export const turn = signal(0);
/** Messages of an account that is signed out are still in this browser. */
export const leftBehind = signal(false);
/** What the visitor came to do, until they are signed in. */
export const intent = signal<Intent>({});
const views = signal<View[]>([{ at: "home" }]);

let api = new Api("https://invalid.invalid");
let store: Store | null = null;
let messenger: Messenger | null = null;
interface TabNews {
  server: string;
  what: Told;
}

/** Other tabs of the site, which keep the same store. */
const tabs = typeof BroadcastChannel === "undefined" ? null : new BroadcastChannel("campus-account");
/** The contact card of this stay in a room. */
let stay: { card: string; at: number } | null = null;
/** What the login says after the person signed out or deleted the account here. */
let farewell: string | null = null;

export function view(): View {
  return views.value.at(-1)!;
}

export function go(to: View): void {
  views.value = [...views.peek(), to];
}

export function back(): void {
  if (views.peek().length > 1) views.value = views.peek().slice(0, -1);
}

export function home(): void {
  views.value = [{ at: "home" }];
}

/** The signed-in device. */
export function mine(): Messenger | null {
  return stage.value.at === "in" ? messenger : null;
}

/**
 * Draws a component again after each change of the messenger. Its fields are not signals, and a component whose props
 * are the same is not drawn again with its parent.
 */
export function useChanges(): void {
  void turn.value;
}

/** The words for a no: those of this action where it has its own, else the code's. */
export function problemWords(error: unknown, action?: string): string {
  const e = error instanceof ApiError ? error : new ApiError("OFFLINE", String(error));
  const own = action ? `account.errors.${action}_${e.code}` : "";
  const until = e.retryAfterMs === undefined ? "" : clockWords(Date.now() + e.retryAfterMs);
  if (own && has(own)) return t(own, { until });
  return has(`account.errors.${e.code}`) ? t(`account.errors.${e.code}`, { until }) : e.message;
}

/** A time in the reader's own time zone, with the day, and with the year when it is another one. */
export function clockWords(at: number, day = true): string {
  return new Intl.DateTimeFormat(intlLocale(), { ...(day ? dayParts(at) : {}), hour: "2-digit", minute: "2-digit" }).format(at);
}

export function dayWords(at: number): string {
  return new Intl.DateTimeFormat(intlLocale(), dayParts(at)).format(at);
}

function dayParts(at: number): Intl.DateTimeFormatOptions {
  const year = new Date(at).getFullYear() !== new Date().getFullYear();
  return { weekday: "short", day: "numeric", month: "short", ...(year ? { year: "numeric" } : {}) };
}

function openLive(url: string, on: LiveHandlers): LiveLine {
  const socket = new WebSocket(url);
  socket.addEventListener("message", (e) => {
    if (typeof e.data === "string") on.message(e.data);
  });
  socket.addEventListener("close", (e) => on.close(e.code));
  return {
    send: (text) => {
      if (socket.readyState === WebSocket.OPEN) socket.send(text);
    },
    close: () => socket.close(),
  };
}

function changed(): void {
  const m = messenger;
  if (!m) return;
  if (m.ended && stage.peek().at === "in") {
    leave(farewell ?? t("account.login.ended"));
    farewell = null;
    return;
  }
  const waiting = m.requests.length + m.newDevices().length;
  accountUnread.value = m.correspondents().reduce((sum, party) => sum + m.unread(party), waiting);
  turn.value++;
}

/** Back to the login. The messages stay in this browser, unless the messenger was told to forget them. */
function leave(problem: string): void {
  messenger = null;
  setSignedIn(false);
  accountUnread.value = 0;
  home();
  stage.value = { at: "out", problem };
  void lookForLeftovers();
  // On the walk the card goes too.
  stay = null;
  if (inRoom.peek()) connectSocialVenue();
}

async function lookForLeftovers(): Promise<void> {
  leftBehind.value = store !== null && (await store.list(`m|${api.server}|`)).length > 0;
}

/** Deletes the messages of an account that is signed out here. */
export async function forgetLeftovers(): Promise<void> {
  await store?.clear(`m|${api.server}|`);
  leftBehind.value = false;
}

async function enter(session: Session): Promise<void> {
  messenger = new Messenger({ api, store: store!, session, openLive, changed, stored: (what) => tabs?.postMessage({ server: api.server, what } satisfies TabNews) });
  await messenger.open();
  leftBehind.value = false;
  setSignedIn(true);
  stage.value = { at: "in" };
  messenger.start();
  if (intent.peek().card) {
    go({ at: "ask", card: intent.peek().card!, name: intent.peek().name });
    intent.value = {};
  }
}

async function begin(): Promise<void> {
  const server = accountServer.peek();
  stage.value = { at: "loading" };
  home();
  messenger?.stop();
  messenger = null;
  stay = null;
  api = new Api(server || "https://invalid.invalid");
  store = await openStore();
  if (!store || !(await hasDeviceCrypto())) {
    stage.value = { at: "unsupported", why: store ? "keys" : "store" };
    return;
  }
  const session = await loadSession(store, api.server);
  if (session) return enter(session);
  setSignedIn(false);
  const code = await interruptedLogin(api, store);
  if (code) return finish(code);
  stage.value = { at: "out" };
  await lookForLeftovers();
}

let ready = begin();

/** The visitor went to another Venue server. */
export function restart(): void {
  ready = ready.then(begin, begin);
}

/** Someone came back from a login, or by an invitation link. */
export async function arrive(arrival: Arrival): Promise<void> {
  await ready;
  if ("invite" in arrival) {
    const card = parseInvite(arrival.invite);
    if (card) askFriend({ card });
    else if (stage.peek().at === "out") stage.value = { at: "out", problem: t("account.ask.badLink") };
    else if (stage.peek().at === "in") views.value = [{ at: "home" }, { at: "badLink" }];
    return;
  }
  // Another tab may have finished the login already.
  if (stage.peek().at !== "out" || !store) return;
  const started = await startedLogin(api, store);
  if ("failed" in arrival) {
    intent.value = started?.intent ?? {};
    await dropLogin(store, api.server);
    stage.value = { at: "out", problem: t(`account.login.${arrival.failed}`) };
    return;
  }
  await finish(arrival.code);
}

/** Ends the login that this browser began. `change` answers what the server asked for. */
export async function finish(code: string, change: { name?: string; replace?: string } = {}): Promise<void> {
  stage.value = { at: "finishing", code };
  const name = change.name ?? (await startedLogin(api, store!))?.name ?? "";
  try {
    const done = await finishLogin(api, store!, code, { ...change, name });
    intent.value = done.intent;
    await enter(done.session);
  } catch (error) {
    if (!(error instanceof ApiError)) throw error;
    const problem = problemWords(error, "login");
    if (error.code === "NAME_REFUSED") stage.value = { at: "name", code, name, problem };
    else if (error.code === "QUOTA" && Array.isArray(error.extra.devices)) stage.value = { at: "devices", code, name, devices: error.extra.devices as FullDevice[] };
    else if (error.code === "OFFLINE" || error.code === "BUSY" || error.code === "RATE_LIMITED") stage.value = { at: "again", code, name, problem };
    else {
      if (error.code !== "UNAUTHORIZED") await dropLogin(store!, api.server);
      stage.value = { at: "out", problem: error.code === "NOT_ALLOWED" && error.retryAfterMs === undefined ? t("account.login.suspended") : problem };
    }
  }
}

/** Sends the visitor to Google or GitHub. */
export async function signIn(provider: ProviderId, name: string): Promise<void> {
  const url = await startLogin(api, store!, {
    provider,
    name,
    label: deviceLabel(navigator.userAgent),
    returnTo: location.origin + location.pathname + location.search,
    intent: intent.peek(),
  });
  location.assign(url);
}

/** "Chrome on Windows": what its owner tells this device by. */
export function deviceLabel(agent: string): string {
  const find = (names: [RegExp, string][]) => names.find(([sign]) => sign.test(agent))?.[1];
  const browser = find([[/Edg/, "Edge"], [/OPR\//, "Opera"], [/Firefox|FxiOS/, "Firefox"], [/Chrome|CriOS/, "Chrome"], [/Safari/, "Safari"]]) ?? "Browser";
  const system = find([[/iPhone/, "iPhone"], [/iPad/, "iPad"], [/Android/, "Android"], [/Windows/, "Windows"], [/Mac OS/, "Mac"], [/CrOS/, "ChromeOS"], [/Linux/, "Linux"]]);
  return system ? `${browser} on ${system}` : browser;
}

export async function signOut(): Promise<void> {
  farewell = t("account.login.signedOut");
  await messenger!.signOut().finally(() => (farewell = null));
  // The server's own notice may have shown the login before everything was deleted.
  await lookForLeftovers();
}

/** The next midnight UTC, until when the same login makes no new account. */
export function nextUtcDay(): number {
  const now = api.now();
  return now - (now % 86_400_000) + 86_400_000;
}

export async function deleteAccount(): Promise<void> {
  farewell = t("account.login.deleted", { until: clockWords(nextUtcDay()) });
  await messenger!.deleteAccount().finally(() => (farewell = null));
  await lookForLeftovers();
}

/** Opens a friend request to the owner of this card, after a login when there is none. */
export function askFriend(ask: { card: string | Reader; name?: string }): void {
  if (stage.peek().at === "in") {
    views.value = [{ at: "home" }, { at: "ask", ...ask }];
  } else intent.value = ask;
}

/** The address of an invitation to this map. */
export function inviteAddress(hash: string): string {
  return `${location.origin}${import.meta.env.BASE_URL}${hash}`;
}

export function sendTo(party: string, content: Content, kept: () => void): Promise<void> {
  return messenger!.send(party, content, kept);
}

/** One card for a stay in the room, however often the page joins during it. */
export async function walkContact(): Promise<WalkContact | null> {
  await ready;
  const m = messenger;
  if (!m || stage.peek().at !== "in") return null;
  if (!stay || Date.now() - stay.at > 20 * 60 * 60_000) stay = { card: (await m.makeCard("walk")).id, at: Date.now() };
  return { card: stay.card, key: m.deviceId, sign: (host, path, nonce) => m.signConnect(host, path, nonce) };
}

effect(() => {
  if (!inRoom.value) stay = null;
});

tabs?.addEventListener("message", (e) => {
  const { server, what } = e.data as TabNews;
  if (server === api.server) void messenger?.told(what).catch(() => {});
});
