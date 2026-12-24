// Private messages of world-venue/2 (docs/venue-protocol-v2.md, 5): one random key for each message, sealed to each
// device that may read it, the whole signed by the sender's device. The server stores and passes on what it cannot read.
import { VENUE2, concat, fromBase64Url, fromUtf8, isId, jsonOf, newId, randomBytes, sha256, toBase64Url, utf8, type Bytes } from "./bytes.ts";
import { signText, verifyText, type OwnDevice } from "./device.ts";
import { hpkeOpen, hpkeSeal } from "./hpke.ts";

export const MAX_TEXT_CHARS = 2000;
export const MAX_REQUEST_CHARS = 80;
/** A sealed message as sent, in bytes of JSON. */
export const MAX_SEALED_BYTES = 16 * 1024;
/** Five devices on each side and an assistant on each side, with room to spare. */
export const MAX_READERS = 16;

/** A message as it travels and as the server keeps it. */
export interface SealedMessage {
  head: string;
  box: string;
  sig: string;
}

/** The message's key, sealed to one reader. */
export interface WrappedKey {
  key: string;
  enc: string;
  ct: string;
}

export interface MessageHead {
  id: string;
  conv: string;
  /** The party that wrote it, and which of its keys signed it. */
  from: string;
  key: string;
  to: string[];
  /** The sender's clock. The server gives the time it took the message beside it. */
  sentAt: number;
  commit: string;
  keys: WrappedKey[];
}

/** Who can read a message: a device, or a contact card (card.ts) by its id. */
export interface Reader {
  id: string;
  box: string;
}

/** A reader's own side, with the private half. */
export interface OwnReader extends Reader {
  boxKey: CryptoKey;
}

/** On what basis an assistant speaks (7.5). */
export type Basis = "owner" | "record" | "window" | "assistant";

export interface Place {
  world: string;
  label: string;
  at?: [number, number];
}

export type Content =
  | { kind: "text"; text: string; needs?: string[]; refers?: true; basis?: Basis }
  | { kind: "propose"; what: string; start: number; end?: number; place?: Place; replaces?: string; basis?: Basis }
  | { kind: "accept" | "decline"; proposal: string; text?: string; basis?: Basis }
  | { kind: "done"; text?: string; basis?: Basis };

/** What a friend request holds. */
export interface RequestContent {
  kind: "request";
  text: string;
}

/** Characters as a person counts them on this page: code points, so that an emoji or a rare Han character is one. */
export function charCount(text: string): number {
  let n = 0;
  for (const _ of text) n++;
  return n;
}

// ---- What is inside ----------------------------------------------------------------------------------------------

const BASES: readonly unknown[] = ["owner", "record", "window", "assistant"];
/** Milliseconds a date can hold. */
const MAX_TIME = 8.64e15;

function isText(value: unknown, max: number): value is string {
  return typeof value === "string" && value.trim().length > 0 && charCount(value) <= max;
}

function isTime(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value > 0 && value <= MAX_TIME;
}

function isHash(value: unknown): value is string {
  return fromBase64Url(value, 32) !== null;
}

function parsePlace(raw: unknown): Place | null {
  if (!raw || typeof raw !== "object") return null;
  const { world, label, at } = raw as Record<string, unknown>;
  if (typeof world !== "string" || !/^[a-z0-9_-]{1,32}$/.test(world) || !isText(label, 120)) return null;
  if (at === undefined) return { world, label };
  if (!Array.isArray(at) || at.length !== 2 || !at.every((n) => typeof n === "number" && Number.isFinite(n))) return null;
  return { world, label, at: [at[0] as number, at[1] as number] };
}

/**
 * What a message says, checked field by field, or null when it is not a kind this version knows or a field is wrong.
 * It comes from someone else's device: nothing in it is taken as it is.
 */
export function parseContent(raw: unknown): Content | null {
  if (!raw || typeof raw !== "object") return null;
  const c = raw as Record<string, unknown>;
  if (c.basis !== undefined && !BASES.includes(c.basis)) return null;
  const basis = c.basis === undefined ? {} : { basis: c.basis as Basis };
  if (c.text !== undefined && !isText(c.text, MAX_TEXT_CHARS)) return null;
  const text = c.text === undefined ? {} : { text: c.text as string };
  switch (c.kind) {
    case "text": {
      if (c.text === undefined) return null;
      if (c.needs !== undefined && (!Array.isArray(c.needs) || c.needs.length > 20 || !c.needs.every((n) => isText(n, 200)))) return null;
      if (c.refers !== undefined && c.refers !== true) return null;
      return {
        kind: "text",
        text: c.text as string,
        ...(c.needs === undefined ? {} : { needs: c.needs as string[] }),
        ...(c.refers === true ? { refers: true as const } : {}),
        ...basis,
      };
    }
    case "propose": {
      if (!isText(c.what, 200) || !isTime(c.start)) return null;
      if (c.end !== undefined && !(isTime(c.end) && c.end > c.start)) return null;
      if (c.replaces !== undefined && !isHash(c.replaces)) return null;
      const place = c.place === undefined ? undefined : parsePlace(c.place);
      if (place === null) return null;
      return {
        kind: "propose",
        what: c.what,
        start: c.start,
        ...(c.end === undefined ? {} : { end: c.end as number }),
        ...(place ? { place } : {}),
        ...(c.replaces === undefined ? {} : { replaces: c.replaces as string }),
        ...basis,
      };
    }
    case "accept":
    case "decline":
      return isHash(c.proposal) ? { kind: c.kind, proposal: c.proposal, ...text, ...basis } : null;
    case "done":
      return { kind: "done", ...text, ...basis };
    default:
      return null;
  }
}

export function parseRequest(raw: unknown): RequestContent | null {
  const c = raw as Record<string, unknown> | null;
  if (!c || typeof c !== "object" || c.kind !== "request" || typeof c.text !== "string" || charCount(c.text) > MAX_REQUEST_CHARS) return null;
  return { kind: "request", text: c.text };
}

// ---- Sealing and opening -----------------------------------------------------------------------------------------

/** The nonce of the message's own key, which seals one message only. */
const ONCE = new Uint8Array(12);

function wrapInfo(id: string, sender: string, reader: string): Bytes {
  return utf8(`${VENUE2} wrap\n${id}\n${sender}\n${reader}`);
}

async function commitTo(messageKey: Bytes): Promise<string> {
  return toBase64Url(await sha256(concat(utf8(`${VENUE2} commit\n`), messageKey)));
}

export function signedText(m: Pick<SealedMessage, "head" | "box">): string {
  return `${VENUE2} message\n${m.head}.${m.box}`;
}

export interface SealInput {
  device: OwnDevice;
  /** The party that writes: the account the device belongs to. */
  from: string;
  conv: string;
  to: string;
  /** The receiver's devices, and the sender's own others. */
  readers: readonly Reader[];
  content: Content | RequestContent;
  now: number;
}

/**
 * Seals and signs a message. Every call makes a new id and a new key, also for the same words again: the fixed nonce is
 * safe only because of that.
 */
export async function sealMessage(input: SealInput): Promise<SealedMessage & { id: string }> {
  const id = newId("m");
  const messageKey = randomBytes(32);
  const readers = [...new Map(input.readers.map((r) => [r.id, r])).values()];
  if (readers.length === 0 || readers.length > MAX_READERS) throw new Error("a message needs 1 to 16 readers");
  const keys = await Promise.all(
    readers.map(async (r): Promise<WrappedKey> => {
      const box = fromBase64Url(r.box, 32);
      if (!box) throw new Error("bad public key");
      const wrapped = await hpkeSeal(box, wrapInfo(id, input.device.id, r.id), messageKey);
      return { key: r.id, enc: toBase64Url(wrapped.enc), ct: toBase64Url(wrapped.ct) };
    }),
  );
  const fields: MessageHead = {
    id,
    conv: input.conv,
    from: input.from,
    key: input.device.id,
    to: [input.to],
    sentAt: input.now,
    commit: await commitTo(messageKey),
    keys,
  };
  const head = toBase64Url(utf8(JSON.stringify({ v: VENUE2, ...fields })));
  const aes = await crypto.subtle.importKey("raw", messageKey, "AES-GCM", false, ["encrypt"]);
  const box = toBase64Url(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: ONCE, additionalData: utf8(head) }, aes, utf8(JSON.stringify(input.content))),
  );
  const sig = await signText(input.device, signedText({ head, box }));
  // 2,000 characters always fit; a long list of `needs` beside them may not.
  if (sealedSize({ head, box, sig }) > MAX_SEALED_BYTES) throw new RangeError("the message is too long");
  return { id, head, box, sig };
}

function sealedSize(m: SealedMessage): number {
  return JSON.stringify({ head: m.head, box: m.box, sig: m.sig }).length;
}

function isWrappedKey(raw: unknown): raw is WrappedKey {
  const k = raw as Record<string, unknown> | null;
  return (
    !!k &&
    typeof k === "object" &&
    (isId(k.key, "k") || isId(k.key, "a")) &&
    fromBase64Url(k.enc, 32) !== null &&
    fromBase64Url(k.ct, 48) !== null
  );
}

const PARTY_RE = /^[a-z]{1,16}_[A-Za-z0-9_-]{1,64}$/;

/** The envelope, checked, or null. It is what the server reads too: it opens nothing. */
export function parseHead(head: unknown): MessageHead | null {
  if (typeof head !== "string") return null;
  const h = jsonOf(head);
  if (!h || h.v !== VENUE2 || !isId(h.id, "m") || !isId(h.key, "k")) return null;
  if (typeof h.conv !== "string" || !PARTY_RE.test(h.conv) || typeof h.from !== "string" || !PARTY_RE.test(h.from)) return null;
  if (!Array.isArray(h.to) || h.to.length === 0 || h.to.length > 100 || !h.to.every((p) => typeof p === "string" && PARTY_RE.test(p))) return null;
  if (!isTime(h.sentAt) || !isHash(h.commit)) return null;
  if (!Array.isArray(h.keys) || h.keys.length === 0 || h.keys.length > MAX_READERS || !h.keys.every(isWrappedKey)) return null;
  if (new Set(h.keys.map((k) => k.key)).size !== h.keys.length) return null;
  return {
    id: h.id,
    conv: h.conv,
    from: h.from,
    key: h.key,
    to: h.to as string[],
    sentAt: h.sentAt,
    commit: h.commit,
    keys: h.keys.map(({ key, enc, ct }) => ({ key, enc, ct })),
  };
}

/** The three parts of a sealed message out of anything, or null. */
export function parseSealed(raw: unknown): SealedMessage | null {
  const m = raw as Record<string, unknown> | null;
  if (!m || typeof m !== "object" || typeof m.head !== "string" || typeof m.box !== "string" || typeof m.sig !== "string") return null;
  const sealed = { head: m.head, box: m.box, sig: m.sig };
  return sealedSize(sealed) > MAX_SEALED_BYTES ? null : sealed;
}

/** Whether the key `sign` signed exactly this head and box. */
export function verifyMessage(m: SealedMessage, sign: string): Promise<boolean> {
  return verifyText(sign, m.sig, signedText(m));
}

/** `SHA-256(head + "." + box)`: how a yes, a no and another time name the proposal they answer. */
export async function messageHash(m: Pick<SealedMessage, "head" | "box">): Promise<string> {
  return toBase64Url(await sha256(utf8(`${m.head}.${m.box}`)));
}

export type OpenFailure = "malformed" | "signature" | "not-for-this-key" | "damaged";

export type Opened =
  | { ok: true; head: MessageHead; content: unknown; /** The one key of this one message, for a report. */ messageKey: string }
  | { ok: false; why: OpenFailure };

async function openWithKey(m: SealedMessage, head: MessageHead, messageKey: Bytes): Promise<Opened> {
  // Without this one box could open to two texts under two keys, one for the reader and one for a report.
  if ((await commitTo(messageKey)) !== head.commit) return { ok: false, why: "damaged" };
  try {
    const aes = await crypto.subtle.importKey("raw", messageKey, "AES-GCM", false, ["decrypt"]);
    const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: ONCE, additionalData: utf8(m.head) }, aes, fromBase64Url(m.box) ?? new Uint8Array(0));
    return { ok: true, head, content: JSON.parse(fromUtf8(new Uint8Array(plain))) as unknown, messageKey: toBase64Url(messageKey) };
  } catch {
    return { ok: false, why: "damaged" };
  }
}

/**
 * Opens a message for one reader. `signOf` gives the signing key that a key id had for that party when the server took
 * the message, or null: a message by a key that did not belong to its `from` is refused.
 */
export async function openMessage(m: SealedMessage, reader: OwnReader, signOf: (head: MessageHead) => string | null): Promise<Opened> {
  const head = parseHead(m.head);
  if (!head) return { ok: false, why: "malformed" };
  const sign = signOf(head);
  if (!sign || !(await verifyMessage(m, sign))) return { ok: false, why: "signature" };
  const wrapped = head.keys.find((k) => k.key === reader.id);
  if (!wrapped) return { ok: false, why: "not-for-this-key" };
  try {
    const messageKey = await hpkeOpen(
      reader.boxKey,
      fromBase64Url(reader.box, 32)!,
      { enc: fromBase64Url(wrapped.enc, 32)!, ct: fromBase64Url(wrapped.ct, 48)! },
      wrapInfo(head.id, head.key, reader.id),
    );
    return await openWithKey(m, head, messageKey);
  } catch {
    return { ok: false, why: "damaged" };
  }
}

/** Opens a reported message with the one key the reporter gave: proof of what the holder of `sign` signed. */
export async function openReported(m: SealedMessage, messageKey: string, sign: string): Promise<Opened> {
  const head = parseHead(m.head);
  const key = fromBase64Url(messageKey, 32);
  if (!head || !key) return { ok: false, why: "malformed" };
  if (!(await verifyMessage(m, sign))) return { ok: false, why: "signature" };
  return openWithKey(m, head, key);
}
