// A signed-in device: friends, requests and private messages of world-venue/2 (docs/venue-protocol-v2.md, 5, 6 and 8).
// It seals and opens everything here and tells its owner when something changed. The page and the tests give it a
// store, a clock, `fetch` and a way to open the live connection.
import { newCard, openCard, type ContactCard } from "../card.ts";
import { connectText, isDevice, openStatement, signStatement, signText, type DeviceKeys, type OwnDevice, type Statement } from "../device.ts";
import { newId } from "../bytes.ts";
import {
  messageHash,
  openMessage,
  parseContent,
  parseHead,
  parseRequest,
  sealMessage,
  type Content,
  type MessageHead,
  type Reader,
  type RequestContent,
  type SealedMessage,
} from "../message.ts";
import { safetyCode } from "../safety.ts";
import type { LiveEvent, Presence } from "../server/live.ts";
import { Api, ApiError } from "./api.ts";
import { endSession, type Session } from "./login.ts";
import type { Store } from "./store.ts";
import { inOrder, unreadCount, type Item, type MessageItem } from "./thread.ts";

interface ServerDevice extends DeviceKeys {
  addedAt: number;
  endedAt?: number;
}

interface Party {
  party: string;
  name: string;
  devices: ServerDevice[];
}

export interface MyDevice extends ServerDevice {
  label: string;
  confirmed: boolean;
  confirmation?: Statement & { by: string };
}

export interface MyCard extends ContactCard {
  kind: "walk" | "link";
  createdAt: number;
  expiresAt: number;
}

export interface Me {
  party: string;
  name: string;
  provider: string;
  createdAt: number;
  suspended: boolean;
  devices: MyDevice[];
  cards: MyCard[];
  blocks: { party: string; name: string; at: number }[];
  today: { messages: number; requests: number };
}

export interface Friend {
  party: string;
  name: string;
  since: number;
  blocked: boolean;
  state: Presence;
}

export interface FriendRequest {
  id: string;
  at: number;
  expiresAt: number;
  party: string;
  name: string;
  /** Null when it cannot be opened on this device, or was not signed by who the server says it is from. */
  text: string | null;
  keys: string[];
}

/** What this device remembers of another person. */
interface Peer {
  party: string;
  name: string;
  /** The ids of their devices, as last seen. Absent until this device has looked. */
  keys?: string[];
  /** The two compared the safety code. */
  compared?: true;
  /** Their devices changed after that: nothing is sent until the person says it is all right. */
  hold?: true;
}

export type Connection = "off" | "connecting" | "on";

export interface LiveLine {
  send(text: string): void;
  close(): void;
}

export interface LiveHandlers {
  message(text: string): void;
  close(code: number): void;
}

export interface MessengerOptions {
  api: Api;
  store: Store;
  session: Session;
  openLive: (url: string, on: LiveHandlers) => LiveLine;
  /** Called after anything that a view shows has changed. */
  changed: () => void;
  /** Called when the stored messages changed, so that the site's other tabs can read them again. */
  stored?: () => void;
  /** For the tests. */
  wait?: (run: () => void, ms: number) => () => void;
}

/** Close codes of `/live` (9.2). */
const NOT_SIGNED_IN = 4401;
const PING_MS = 30_000;
const RETRY_MS = [2_000, 5_000, 15_000, 60_000];

function later(run: () => void, ms: number): () => void {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
}

export class Messenger {
  me: Me | null = null;
  friends: Friend[] = [];
  requests: FriendRequest[] = [];
  connection: Connection = "off";
  /** This device was signed out elsewhere, or the account is gone. */
  ended = false;
  /** Friends and requests have been read once. */
  loaded = false;
  readonly party: string;

  private readonly api: Api;
  private readonly store: Store;
  private readonly device: OwnDevice;
  private readonly options: MessengerOptions;
  private readonly root: string;
  private readonly items = new Map<string, Map<string, Item>>();
  private readonly peers = new Map<string, Peer>();
  private readonly readAt = new Map<string, number>();
  private readonly conversations = new Map<string, string>();
  /** The parties of a conversation as the server last gave them. */
  private readonly keys = new Map<string, Party[]>();
  /** The person's own devices that this one seals to: 4.2, "Your own devices are told too". */
  private trusted: string[] = [];
  private cursor = 0;
  private line: LiveLine | null = null;
  private wanted = false;
  private tries = 0;
  private stopTimer: (() => void) | null = null;
  private stopPing: (() => void) | null = null;
  private syncing: Promise<void> | null = null;
  private again = false;

  constructor(options: MessengerOptions) {
    this.options = options;
    this.api = options.api;
    this.store = options.store;
    this.device = options.session.device;
    this.party = options.session.party;
    this.root = `m|${this.api.server}|${this.party}|`;
  }

  // ---- Start and stop ----------------------------------------------------------------------------------------------

  /** Reads what this device has. Nothing is asked of the server. */
  async open(): Promise<void> {
    await this.reread();
    this.trusted = (await this.store.get<string[]>(`${this.root}trusted`)) ?? [];
    this.cursor = (await this.store.get<number>(`${this.root}cursor`)) ?? 0;
    this.options.changed();
  }

  /** Reads the stored messages again: another tab of the site wrote some. */
  async reread(): Promise<void> {
    const [items, peers, reads] = await Promise.all([
      this.store.list<{ party: string; item: Item }>(`${this.root}i|`),
      this.store.list<Peer>(`${this.root}p|`),
      this.store.list<{ party: string; at: number }>(`${this.root}r|`),
    ]);
    // Only a message that was not sent can be taken away again.
    const there = new Set(items.map((i) => i.item.id));
    for (const thread of this.items.values()) {
      for (const i of [...thread.values()]) if (i.kind === "message" && i.state === "failed" && !there.has(i.id)) thread.delete(i.id);
    }
    for (const { party, item } of items) this.thread(party).set(item.id, item);
    for (const p of peers) this.peers.set(p.party, p);
    for (const r of reads) this.readAt.set(r.party, r.at);
    this.options.changed();
  }

  /** Opens the live connection and keeps it open until `stop`. */
  start(): void {
    this.wanted = true;
    if (!this.line && !this.stopTimer) this.dial();
  }

  stop(): void {
    this.wanted = false;
    this.stopTimer?.();
    this.stopTimer = null;
    this.hangUp();
    this.connection = "off";
    this.options.changed();
  }

  private hangUp(): void {
    this.stopPing?.();
    this.stopPing = null;
    const line = this.line;
    this.line = null;
    line?.close();
  }

  private dial(): void {
    const address = `${this.api.server.replace(/^http/, "ws")}/api/v2/live`;
    this.connection = "connecting";
    this.options.changed();
    let line: LiveLine | null = null;
    const mine = () => line === null || this.line === line;
    line = this.options.openLive(address, {
      message: (text) => {
        if (mine()) void this.heard(text, address).catch(() => this.hangUpAndRetry());
      },
      close: (code) => {
        if (!mine()) return;
        this.line = null;
        void this.closed(code);
      },
    });
    this.line = line;
  }

  private hangUpAndRetry(): void {
    this.hangUp();
    this.retry();
  }

  private async closed(code: number): Promise<void> {
    this.stopPing?.();
    this.stopPing = null;
    if (code === NOT_SIGNED_IN) {
      // Signed out elsewhere, suspended, or only one connection too many: the server's own answer says which.
      try {
        await this.refreshMe();
      } catch (error) {
        if (this.ended || !(error instanceof ApiError)) return;
      }
      if (this.me?.suspended) return this.stop();
    }
    this.retry();
  }

  private retry(): void {
    if (!this.wanted || this.ended || this.stopTimer) return;
    this.connection = "connecting";
    this.options.changed();
    const ms = RETRY_MS[Math.min(this.tries++, RETRY_MS.length - 1)]!;
    this.stopTimer = (this.options.wait ?? later)(() => {
      this.stopTimer = null;
      this.dial();
    }, ms);
  }

  private ping(): void {
    this.stopPing = (this.options.wait ?? later)(() => {
      this.line?.send("ping");
      this.ping();
    }, PING_MS);
  }

  private async heard(text: string, address: string): Promise<void> {
    if (text === "pong") return;
    const event = JSON.parse(text) as LiveEvent | { type: "nonce"; nonce: string };
    switch (event.type) {
      case "nonce": {
        const url = new URL(address);
        const sig = await this.signConnect(url.host, url.pathname + url.search, event.nonce);
        this.line?.send(JSON.stringify({ type: "connect", key: this.device.id, sig }));
        return;
      }
      case "ready":
        this.connection = "on";
        this.stopPing?.();
        this.ping();
        await this.refresh();
        this.tries = 0;
        return;
      case "message":
        return this.sync();
      case "request":
        return this.refreshRequests();
      case "friends":
        return this.refreshFriends();
      case "me":
        await this.refreshMe();
        return;
      case "devices":
        if (event.party === this.party) return this.refreshMe();
        return this.refreshKeys(event.party);
      case "presence":
        this.friends = this.friends.map((f) => (f.party === event.party ? { ...f, state: event.state } : f));
        this.options.changed();
        return;
    }
  }

  // ---- What the server knows ---------------------------------------------------------------------------------------

  private async ask<T>(method: string, path: string, body?: unknown): Promise<T> {
    if (this.ended) throw new ApiError("UNAUTHORIZED", "This device is signed out.");
    try {
      return await this.api.call<T>(method, path, body, this.device);
    } catch (error) {
      if (error instanceof ApiError && error.code === "UNAUTHORIZED") {
        this.ended = true;
        this.stop();
        await endSession(this.store, this.api.server);
        this.options.changed();
      }
      throw error;
    }
  }

  /** Everything, after a time without a connection. */
  async refresh(): Promise<void> {
    await this.refreshMe();
    await Promise.all([this.refreshFriends(), this.refreshRequests(), this.sync()]);
    this.loaded = true;
    await this.sendWaiting();
    this.options.changed();
  }

  async refreshMe(): Promise<void> {
    const me = await this.ask<Me>("GET", "/me");
    // Under the id of a trusted device, a key of the server's own would open what is sealed to that device.
    me.devices = await genuine(me.devices);
    await this.trustOwn(me);
    this.me = me;
    this.options.changed();
  }

  /**
   * Which of the person's own devices this one seals to. The first time it takes those that the server calls confirmed.
   * After that only a statement signed by one it trusts adds another, so the server alone cannot.
   */
  private async trustOwn(me: Me): Promise<void> {
    const current = me.devices.filter((d) => d.endedAt === undefined);
    const known = this.trusted.length > 0;
    const trusted = new Set(known ? this.trusted.filter((k) => current.some((d) => d.id === k)) : [this.device.id]);
    for (let grew = true; grew; ) {
      grew = false;
      for (const d of current) {
        if (trusted.has(d.id)) continue;
        const by = d.confirmation && trusted.has(d.confirmation.by) ? me.devices.find((o) => o.id === d.confirmation!.by) : undefined;
        const said = by && (await openStatement(d.confirmation!, "device", by.sign));
        if (known ? said && said.key === d.id && said.owner === this.party : d.confirmed) {
          trusted.add(d.id);
          grew = true;
        }
      }
    }
    this.trusted = [...trusted];
    await this.store.put({ [`${this.root}trusted`]: this.trusted });
  }

  /** The person's other devices that wait for a yes on this one. */
  newDevices(): MyDevice[] {
    return (this.me?.devices ?? []).filter((d) => d.endedAt === undefined && !this.trusted.includes(d.id));
  }

  /** Whether another device has confirmed this one, or it is the only one. */
  get confirmed(): boolean {
    return this.me?.devices.find((d) => d.id === this.device.id)?.confirmed ?? true;
  }

  get deviceId(): string {
    return this.device.id;
  }

  /** This device's signature of a room's or `/live`'s nonce (4.2). */
  signConnect(host: string, pathAndQuery: string, nonce: string): Promise<string> {
    return signText(this.device, connectText(host, pathAndQuery, nonce));
  }

  async refreshFriends(): Promise<void> {
    const { friends } = await this.ask<{ friends: Friend[] }>("GET", "/friends");
    this.friends = friends;
    for (const f of friends) await this.remember(f.party, { name: f.name });
    this.options.changed();
  }

  async refreshRequests(): Promise<void> {
    const { requests } = await this.ask<{
      requests: { id: string; at: number; expiresAt: number; from: Party; card: ContactCard; message: SealedMessage }[];
    }>("GET", "/requests");
    this.requests = await Promise.all(
      requests.map(async (r) => ({
        id: r.id,
        at: r.at,
        expiresAt: r.expiresAt,
        party: r.from.party,
        name: r.from.name,
        text: await this.openRequest(r.card, r.message, r.from),
        keys: current(r.from.devices).map((d) => d.id),
      })),
    );
    this.options.changed();
  }

  private async openRequest(card: ContactCard, message: SealedMessage, from: Party): Promise<string | null> {
    const reader = await openCard(card, this.device);
    if (!reader) return null;
    const devices = await genuine(from.devices);
    const opened = await openMessage(message, reader, (head) =>
      head.from === from.party && head.conv === card.id ? (devices.find((d) => d.id === head.key)?.sign ?? null) : null,
    );
    return opened.ok ? (parseRequest(opened.content)?.text ?? null) : null;
  }

  /** The conversation with a friend, made when there is none. */
  private async conversationWith(party: string): Promise<string> {
    const known = this.conversations.get(party);
    if (known) return known;
    const { id } = await this.ask<{ id: string }>("POST", "/conversations", { with: party });
    this.conversations.set(party, id);
    return id;
  }

  private async fetchKeys(conv: string): Promise<Party[]> {
    const { parties } = await this.ask<{ parties: Party[] }>("GET", `/conversations/${conv}/keys`);
    return this.takeKeys(conv, parties);
  }

  private async takeKeys(conv: string, given: Party[]): Promise<Party[]> {
    // A key under another key's id would open the way to a key in between.
    const parties = await Promise.all(given.map(async (p) => ({ ...p, devices: await genuine(p.devices) })));
    this.keys.set(conv, parties);
    for (const p of parties) if (p.party !== this.party) await this.sawDevices(p);
    return parties;
  }

  private async refreshKeys(party: string): Promise<void> {
    const conv = this.conversations.get(party);
    if (conv) await this.fetchKeys(conv);
    // Without a conversation there is nothing to tell yet: its first use looks at the keys.
  }

  /** Friends are told (4.2): a change of devices is a line in the conversation, whoever made it. */
  private async sawDevices(p: Party): Promise<void> {
    const now = current(p.devices).map((d) => d.id).sort();
    const before = this.peers.get(p.party)?.keys;
    const changed = before !== undefined && before.join() !== now.join();
    if (changed) {
      const times = p.devices.flatMap((d) => (before.includes(d.id) ? (d.endedAt ?? []) : d.addedAt));
      const at = times.length > 0 ? Math.max(...times) : this.api.now();
      await this.keep(p.party, { kind: "devices", id: `n|${at}|${now.join()}`, at });
    }
    await this.remember(p.party, { name: p.name, keys: now, ...(changed && this.peers.get(p.party)?.compared ? { hold: true } : {}) });
    if (changed) this.options.changed();
  }

  private async remember(party: string, what: Partial<Peer>): Promise<void> {
    const before = this.peers.get(party);
    const after: Peer = { name: "", ...before, ...what, party };
    if (before && JSON.stringify(before) === JSON.stringify(after)) return;
    this.peers.set(party, after);
    await this.store.put({ [`${this.root}p|${party}`]: after });
  }

  // ---- Conversations -----------------------------------------------------------------------------------------------

  private thread(party: string): Map<string, Item> {
    let t = this.items.get(party);
    if (!t) this.items.set(party, (t = new Map()));
    return t;
  }

  private async keep(party: string, item: Item, more: Record<string, unknown> = {}): Promise<void> {
    this.thread(party).set(item.id, item);
    await this.store.put({ [`${this.root}i|${party}|${item.id}`]: { party, item }, ...more });
    this.options.stored?.();
  }

  conversation(party: string): Item[] {
    return inOrder(this.items.get(party)?.values() ?? []);
  }

  /** Everyone there is something to read from, friend or not. */
  correspondents(): string[] {
    return [...this.items.entries()].filter(([, t]) => [...t.values()].some((i) => i.kind === "message")).map(([party]) => party);
  }

  nameOf(party: string): string {
    return this.friends.find((f) => f.party === party)?.name ?? this.peers.get(party)?.name ?? "";
  }

  unread(party: string): number {
    if (this.friends.find((f) => f.party === party)?.blocked) return 0;
    return unreadCount(this.items.get(party)?.values() ?? [], this.readAt.get(party) ?? 0);
  }

  async markRead(party: string): Promise<void> {
    let last = 0;
    for (const i of this.items.get(party)?.values() ?? []) if (i.kind === "message" && !i.mine) last = Math.max(last, i.at);
    if (last <= (this.readAt.get(party) ?? 0)) return;
    this.readAt.set(party, last);
    await this.store.put({ [`${this.root}r|${party}`]: { party, at: last } });
    this.options.stored?.();
    this.options.changed();
  }

  /** The person looks at a conversation: the newest keys say whether its notices are up to date. */
  async look(party: string): Promise<void> {
    if (this.friends.some((f) => f.party === party)) await this.fetchKeys(await this.conversationWith(party));
  }

  /** Fetches what arrived. Calls while one runs make it run once more, not at the same time. */
  sync(): Promise<void> {
    if (this.syncing) {
      this.again = true;
      return this.syncing;
    }
    this.syncing = (async () => {
      try {
        do {
          this.again = false;
          await this.fetchMessages();
        } while (this.again);
      } finally {
        this.syncing = null;
      }
    })();
    return this.syncing;
  }

  private async fetchMessages(): Promise<void> {
    for (let more = true; more; ) {
      const page = await this.ask<{ messages: (SealedMessage & { seq: number; at: number })[]; more: boolean }>("GET", `/messages?after=${this.cursor}`);
      // One look at the keys of each conversation for each page: what changed since the last look is in it.
      const fresh = new Map<string, Party[] | null>();
      for (const m of page.messages) {
        await this.arrived(m, fresh);
        this.cursor = m.seq;
      }
      if (page.messages.length > 0) {
        await this.store.put({ [`${this.root}cursor`]: this.cursor });
        this.options.changed();
      }
      more = page.more;
    }
  }

  private async arrived(m: SealedMessage & { seq: number; at: number }, fresh: Map<string, Party[] | null>): Promise<void> {
    const head = parseHead(m.head);
    if (!head || head.to.length !== 1) return;
    const mine = head.from === this.party;
    const party = mine ? head.to[0]! : head.from;
    if (!mine && head.to[0] !== this.party) return;
    const before = this.thread(party).get(head.id);
    if (before) {
      // This device's own message, or one that another tab opened.
      if (before.kind === "message" && before.seq === undefined) await this.keep(party, sentItem(before, m.seq, m.at));
      return;
    }
    if (!fresh.has(head.conv)) fresh.set(head.conv, await this.keysOrNone(head.conv));
    const parties = fresh.get(head.conv);
    if (parties?.map((p) => p.party).sort().join() !== [party, this.party].sort().join()) return;
    this.conversations.set(party, head.conv);
    // The key has to have been this person's when the server took the message (5.1).
    const signOf = (h: MessageHead) =>
      parties.find((p) => p.party === h.from)?.devices.find((d) => d.id === h.key && d.addedAt <= m.at && (d.endedAt === undefined || m.at <= d.endedAt))?.sign ?? null;
    const sealed = { head: m.head, box: m.box, sig: m.sig };
    const opened = await openMessage(sealed, this.device, signOf);
    if (!opened.ok && (opened.why === "signature" || opened.why === "malformed")) return;
    const content = opened.ok ? parseContent(opened.content) : null;
    const unread = opened.ok ? (content ? undefined : ("unknown-kind" as const)) : opened.why === "damaged" ? ("damaged" as const) : ("not-for-this-device" as const);
    await this.keep(party, {
      kind: "message",
      id: head.id,
      seq: m.seq,
      at: m.at,
      mine,
      content,
      ...(unread ? { unread } : {}),
      hash: await messageHash(sealed),
      sealed,
      ...(opened.ok ? { messageKey: opened.messageKey } : {}),
    });
  }

  private async keysOrNone(conv: string): Promise<Party[] | null> {
    try {
      return await this.fetchKeys(conv);
    } catch (error) {
      // The other account was deleted at this moment, and its messages with it.
      if (error instanceof ApiError && error.code === "NOT_FOUND") return null;
      throw error;
    }
  }

  // ---- Writing -----------------------------------------------------------------------------------------------------

  /** Their devices changed after the two compared the safety code: sending waits for a yes. */
  held(party: string): boolean {
    return this.peers.get(party)?.hold === true;
  }

  /**
   * Seals and sends. The message stands in the conversation at once, when `kept` is called, and says so when it was not
   * sent. An error before that leaves nothing behind.
   */
  async send(party: string, content: Content, kept?: () => void): Promise<void> {
    const conv = await this.conversationWith(party);
    const item = await this.seal(party, conv, content);
    await this.keep(party, item);
    this.options.changed();
    kept?.();
    await this.post(party, item);
  }

  /** Sends a message that was not sent again, with the same id: the server stores it once. */
  async sendAgain(party: string, id: string): Promise<void> {
    const item = this.thread(party).get(id);
    if (item?.kind !== "message" || item.state !== "failed") return;
    await this.post(party, item);
  }

  /** Takes a message that was not sent out of the conversation. */
  async discard(party: string, id: string): Promise<void> {
    const item = this.thread(party).get(id);
    if (item?.kind !== "message" || item.state !== "failed") return;
    this.thread(party).delete(id);
    await this.store.put({ [`${this.root}i|${party}|${id}`]: undefined });
    this.options.stored?.();
    this.options.changed();
  }

  /** What was on its way when the page closed. */
  private async sendWaiting(): Promise<void> {
    for (const [party, thread] of this.items) {
      for (const i of inOrder(thread.values())) {
        if (i.kind === "message" && i.state === "sending") await this.post(party, i).catch(() => {});
      }
    }
  }

  private async seal(party: string, conv: string, content: Content): Promise<MessageItem> {
    const parties = this.keys.get(conv) ?? (await this.fetchKeys(conv));
    // Asked after the keys are here: they may be what tells of the change.
    if (this.held(party)) throw new ApiError("HELD", "Their devices changed after you compared the safety code.");
    const devices = (who: string) => current(parties.find((p) => p.party === who)?.devices ?? []);
    const readers = [...devices(party), ...devices(this.party).filter((d) => d.id !== this.device.id && this.trusted.includes(d.id))];
    if (devices(party).length === 0) throw new ApiError("NO_DEVICE", "The other person is signed in on no device.");
    const now = this.api.now();
    let sealed: SealedMessage & { id: string };
    try {
      sealed = await sealMessage({ device: this.device, from: this.party, conv, to: party, readers, content, now });
    } catch (error) {
      if (error instanceof RangeError) throw new ApiError("TOO_LONG", error.message);
      throw error;
    }
    const { id, ...message } = sealed;
    return { kind: "message", id, at: now, mine: true, content, hash: await messageHash(message), sealed: message, state: "sending" };
  }

  private async post(party: string, item: MessageItem): Promise<void> {
    let sending: MessageItem = { ...item, state: "sending", why: undefined };
    for (let sealedAgain = false; ; sealedAgain = true) {
      try {
        const { seq, at } = await this.ask<{ seq: number; at: number }>("POST", "/messages", sending.sealed);
        await this.keep(party, sentItem(sending, seq, at));
        this.options.changed();
        return;
      } catch (error) {
        if (!(error instanceof ApiError)) throw error;
        let why = error.code;
        if (error.code === "KEYS_CHANGED" && Array.isArray(error.extra.parties) && sending.content) {
          const conv = parseHead(sending.sealed.head)!.conv;
          await this.takeKeys(conv, error.extra.parties as Party[]);
          if (this.held(party)) why = "HELD";
          else if (!sealedAgain) {
            // The server stored nothing. The same words get a new id and a new key.
            const next = await this.seal(party, conv, sending.content);
            this.thread(party).delete(sending.id);
            await this.keep(party, next, { [`${this.root}i|${party}|${sending.id}`]: undefined });
            sending = next;
            continue;
          }
        }
        await this.keep(party, { ...sending, state: "failed", why });
        this.options.changed();
        throw error;
      }
    }
  }

  // ---- Meeting (6) -------------------------------------------------------------------------------------------------

  private ownReaders(): Reader[] {
    const mine = (this.me?.devices ?? []).filter((d) => d.endedAt === undefined && this.trusted.includes(d.id));
    return mine.some((d) => d.id === this.device.id) ? mine : [this.device, ...mine];
  }

  /** A new contact card. A walk's stays 24 hours; a link's 7 days. */
  async makeCard(kind: "walk" | "link"): Promise<Reader> {
    const card = await newCard(this.ownReaders().map(({ id, box }) => ({ id, box })));
    await this.ask("POST", "/contacts", { ...card, kind });
    if (kind === "link") await this.refreshMe();
    return { id: card.id, box: card.box };
  }

  async cancelCard(id: string): Promise<void> {
    await this.ask("DELETE", `/contacts/${id}`);
    await this.refreshMe();
  }

  /** `card` is an id from the walk, or the whole card from a link. */
  async requestFriend(card: string | Reader, text: string): Promise<void> {
    const to = typeof card === "string" ? await this.ask<Reader>("GET", `/contacts/${card}`) : card;
    const content: RequestContent = { kind: "request", text };
    const { id: _, ...sealed } = await sealMessage({ device: this.device, from: this.party, conv: to.id, to: to.id, readers: [to], content, now: this.api.now() });
    await this.ask("POST", "/requests", sealed);
  }

  async accept(id: string): Promise<string> {
    const { party, name } = await this.ask<{ party: string; name: string }>("POST", `/requests/${id}/accept`);
    const keys = this.requests.find((r) => r.id === id)?.keys;
    await this.remember(party, { name, ...(keys ? { keys: [...keys].sort() } : {}) });
    await Promise.all([this.refreshFriends(), this.refreshRequests()]);
    return party;
  }

  async decline(id: string): Promise<void> {
    await this.ask("POST", `/requests/${id}/decline`);
    await this.refreshRequests();
  }

  async unfriend(party: string): Promise<void> {
    await this.ask("DELETE", `/friends/${party}`);
    await this.refreshFriends();
  }

  // ---- Safety (8) --------------------------------------------------------------------------------------------------

  async block(party: string): Promise<void> {
    await this.ask("POST", "/blocks", { party });
    await Promise.all([this.refreshMe(), this.refreshFriends(), this.refreshRequests()]);
  }

  async unblock(party: string): Promise<void> {
    await this.ask("DELETE", `/blocks/${party}`);
    await Promise.all([this.refreshMe(), this.refreshFriends(), this.refreshRequests()]);
  }

  /** The messages the reporter chose, each with its one key. Gives false when a signature could no longer be checked. */
  async report(party: string, reason: string, ids: readonly string[]): Promise<boolean> {
    const messages = ids.flatMap((id) => {
      const i = this.thread(party).get(id);
      return i?.kind === "message" && i.messageKey ? [{ ...i.sealed, messageKey: i.messageKey }] : [];
    });
    return (await this.ask<{ verified: boolean }>("POST", "/reports", { party, reason, messages })).verified;
  }

  /** The 60 digits, from the devices as the server gives them now. */
  async safetyCode(party: string): Promise<string[]> {
    const parties = await this.fetchKeys(await this.conversationWith(party));
    const side = (who: string) => ({ party: who, keys: current(parties.find((p) => p.party === who)?.devices ?? []).map((d) => d.id) });
    return safetyCode(side(this.party), side(party));
  }

  isCompared(party: string): boolean {
    return this.peers.get(party)?.compared === true;
  }

  /** The two compared the code, or the person says that the change is all right (`compared` false: it is not compared). */
  async setCompared(party: string, compared: boolean): Promise<void> {
    await this.remember(party, { compared: compared || undefined, hold: undefined });
    this.options.changed();
  }

  // ---- My account --------------------------------------------------------------------------------------------------

  async rename(name: string): Promise<void> {
    await this.ask("PATCH", "/me", { name });
    await this.refreshMe();
  }

  /** Says on this device that the other one is the person's own. */
  async confirmDevice(key: string): Promise<void> {
    const statement = await signStatement(this.device, "device", { id: newId("d"), owner: this.party, key, at: this.api.now() });
    await this.ask("PUT", `/devices/${key}/confirm`, statement);
    await this.refreshMe();
  }

  async removeDevice(key: string): Promise<void> {
    await this.ask("DELETE", `/devices/${key}`);
    await this.refreshMe();
  }

  /** Ends this device's keys here and on the server, with the messages kept in this browser. */
  async signOut(): Promise<void> {
    await this.ask("DELETE", `/devices/${this.device.id}`);
    await this.forget();
  }

  async deleteAccount(): Promise<void> {
    await this.ask("DELETE", "/me");
    await this.forget();
  }

  /** Deletes everything of this account from this browser. */
  async forget(): Promise<void> {
    this.ended = true;
    this.stop();
    await endSession(this.store, this.api.server);
    await this.store.clear(this.root);
    this.items.clear();
    this.options.stored?.();
    this.options.changed();
  }

  /** Everything the server has of this person, and the messages this browser can read. */
  async copy(): Promise<unknown> {
    const [me, friends] = await Promise.all([this.ask<Me>("GET", "/me"), this.ask<{ friends: Friend[] }>("GET", "/friends")]);
    const conversations = this.correspondents().map((party) => ({
      with: { party, name: this.nameOf(party) },
      messages: this.conversation(party).flatMap((i) => (i.kind === "message" ? [{ at: new Date(i.at).toISOString(), mine: i.mine, content: i.content }] : [])),
    }));
    return { me, ...friends, conversations };
  }
}

function current(devices: readonly ServerDevice[]): ServerDevice[] {
  return devices.filter((d) => d.endedAt === undefined);
}

async function genuine<D extends ServerDevice>(devices: readonly D[]): Promise<D[]> {
  const right = await Promise.all(devices.map((d) => isDevice(d)));
  return devices.filter((_, i) => right[i]);
}

function sentItem(item: MessageItem, seq: number, at: number): MessageItem {
  const { state: _, why: __, ...rest } = item;
  return { ...rest, seq, at };
}
