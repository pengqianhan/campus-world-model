// The door to friends and private messages (docs/venue-protocol-v2.md, 4 to 6 and 8), small enough for the first
// download. The rest, src/app/messages.ts and src/ui/Messages.tsx, is fetched when it is needed: by a visitor who is
// signed in here, who comes back from a login or by an invitation link, or who opens the Messages tab.
import { computed, effect, signal, untracked } from "@preact/signals";
import type { Reader } from "../shared/venue2/message.ts";
import { serverInfo } from "../shared/venue2/client/info.ts";
import { VENUE_PROTOCOL } from "../shared/venue.ts";
import { selectEntity, sidebarOpen, socialTab } from "./social.ts";
import { setWalkContact, venueStatus, venueUrl } from "./venue.ts";

type MessagesUi = typeof import("../ui/Messages.tsx");

const SIGNED_IN_KEY = "campus-account:signed-in:";
const WALK_CARD_KEY = "campus-account:walk-card";
/** How long a walk waits for its contact card before it joins the room without one: so many steps of so long. */
const CARD_WAIT = { steps: 20, ms: 250 };

/** What the address brought: the end of a login, or an invitation. */
export type Arrival = { code: string } | { failed: "cancelled" | "provider" } | { invite: string };

function readFlag(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeFlag(key: string, value: string | null): void {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Storage refused: the account's own store then says that it cannot be used here.
  }
}

/** The origin of a Venue address, as the account's requests need it. Accounts live at the server's root. */
export function serverOrigin(url: string): string {
  const http = url.trim().replace(/^ws/i, "http");
  const whole = /^[a-z]+:\/\//i.test(http) ? http : `http://${http}`;
  return URL.canParse(whole) ? new URL(whole).origin : "";
}

/** The Venue server this page's accounts are on: the one whose rooms it joins. */
export const accountServer = signal(serverOrigin(venueUrl.peek()));
/** The logins that the server offers. Undefined: it has not said yet. Null: it gave no answer. */
export const accountProviders = signal<string[] | null | undefined>(undefined);
export const signedIn = signal(readFlag(SIGNED_IN_KEY + accountServer.peek()) !== null);
/** Messages that nobody has read here, and friend requests that wait. */
export const accountUnread = signal(0);
/** Whether people met on the walk can ask this visitor to be friends. */
export const walkCardOn = signal(readFlag(WALK_CARD_KEY) !== "off");
export const messagesUi = signal<MessagesUi | undefined>(undefined);
const arrived = signal<Arrival | null>(null);
/** The arrival that the messages have not taken yet, because their code is not here. */
let toHandOver: Arrival | null = null;

/** The Messages tab shows where the server has accounts, and for who is signed in or came for it. */
export const messagesOffered = computed(() => signedIn.value || arrived.value !== null || (accountProviders.value?.length ?? 0) > 0);

export function setSignedIn(on: boolean): void {
  writeFlag(SIGNED_IN_KEY + accountServer.peek(), on ? "1" : null);
  signedIn.value = on;
}

export function setWalkCardOn(on: boolean): void {
  writeFlag(WALK_CARD_KEY, on ? null : "off");
  walkCardOn.value = on;
}

let loading: Promise<MessagesUi> | undefined;
export function loadMessages(): Promise<MessagesUi> {
  loading ??= import("../ui/Messages.tsx").then(
    (ui) => {
      messagesUi.value = ui;
      if (toHandOver) void ui.arrive(toHandOver);
      toHandOver = null;
      return ui;
    },
    (error: unknown) => {
      loading = undefined;
      throw error;
    },
  );
  return loading;
}

/** Opens the Messages tab, with a friend request to a walker's contact card when there is one. */
export function openMessages(ask?: { card: string | Reader; name?: string }): void {
  selectEntity(null);
  socialTab.value = "messages";
  sidebarOpen.value = true;
  void loadMessages().then(
    (ui) => ask && ui.askFriend(ask),
    () => {},
  );
}

function readAddress(): void {
  const { hash, pathname, search } = location;
  const login = /^#login=([A-Za-z0-9_-]{1,200})$/.exec(hash);
  const failed = /^#login-error=(cancelled|provider)$/.exec(hash);
  const arrival: Arrival | null = login
    ? { code: login[1]! }
    : failed
      ? { failed: failed[1] as "cancelled" | "provider" }
      : hash.startsWith("#add=")
        ? { invite: hash }
        : null;
  if (!arrival) return;
  // A code works once, and an invitation is nobody else's business: neither stays in the address or the history.
  history.replaceState(null, "", pathname + search);
  arrived.value = arrival;
  socialTab.value = "messages";
  sidebarOpen.value = true;
  const ui = messagesUi.peek();
  if (ui) return void ui.arrive(arrival);
  toHandOver = arrival;
  void loadMessages().catch(() => {});
}

let asked: string | null = null;
/** Asks the server once whether it has accounts. A server that gave no answer is asked again at the next occasion. */
async function askServer(): Promise<void> {
  const server = accountServer.peek();
  if (asked === server) return;
  asked = server;
  accountProviders.value = undefined;
  const info = server ? await serverInfo(server) : null;
  if (accountServer.peek() !== server) return;
  if (!info) asked = null;
  accountProviders.value = info && (info.protocol === VENUE_PROTOCOL ? info.accounts : []);
}

/** Follows the visitor to another Venue server: each has accounts of its own. */
function followServer(): void {
  const server = serverOrigin(venueUrl.peek());
  if (server === accountServer.peek()) return;
  accountServer.value = server;
  accountProviders.value = undefined;
  accountUnread.value = 0;
  signedIn.value = readFlag(SIGNED_IN_KEY + server) !== null;
  messagesUi.peek()?.restart();
}

/**
 * The wait for a contact card. In steps, because the page stands still while a slow computer draws the walk for the
 * first time: that can take longer than the whole wait, and the answer that came meanwhile is read only after it.
 */
async function cardWait(): Promise<null> {
  for (let step = 0; step < CARD_WAIT.steps; step++) await new Promise((resolve) => setTimeout(resolve, CARD_WAIT.ms));
  return null;
}

/** Reads the address before the map writes it anew, and wakes the rest for who is signed in here. Call once. */
export function startAccount(): void {
  readAddress();
  window.addEventListener("hashchange", readAddress);
  if (signedIn.peek()) void loadMessages().catch(() => {});
  setWalkContact(async () => {
    followServer();
    if (!signedIn.peek() || !walkCardOn.peek()) return null;
    const ui = await loadMessages();
    return Promise.race([ui.walkContact(), cardWait()]);
  });
  effect(() => {
    const status = venueStatus.value;
    const open = sidebarOpen.value;
    untracked(() => {
      // While one server still answers, another address can be chosen: the status then stays "connecting".
      if (status === "connecting" || status === "connected") followServer();
      if (open || status === "connected") void askServer();
    });
  });
}
