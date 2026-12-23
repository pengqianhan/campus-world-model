// A device's two key pairs, and what it signs (docs/venue-protocol-v2.md, 4.2): requests, connections and statements.
import { VENUE2, concat, fromBase64Url, isId, jsonOf, sha256, toBase64Url, utf8, type Bytes } from "./bytes.ts";

/** The public halves of a device's keys, as sent: base64url of 32 bytes each. */
export interface PublicKeys {
  sign: string;
  box: string;
}

/** A device as others know it. */
export interface DeviceKeys extends PublicKeys {
  id: string;
}

/** This device, with private halves that no script can take out. It can be kept in IndexedDB as it is. */
export interface OwnDevice extends DeviceKeys {
  signKey: CryptoKey;
  boxKey: CryptoKey;
}

/** How far a signed request's clock may be from the server's. */
export const REQUEST_WINDOW_MS = 5 * 60_000;

export async function keyIdOf(keys: PublicKeys): Promise<string | null> {
  const sign = fromBase64Url(keys.sign, 32);
  const box = fromBase64Url(keys.box, 32);
  if (!sign || !box) return null;
  return `k_${toBase64Url((await sha256(concat(utf8(`${VENUE2} key\n`), sign, box))).slice(0, 16))}`;
}

/** Whether `id` is made from these keys: whoever hands out keys cannot give one key another's id. */
export async function isDevice(device: DeviceKeys): Promise<boolean> {
  return isId(device.id, "k") && (await keyIdOf(device)) === device.id;
}

export async function newDevice(): Promise<OwnDevice> {
  const signPair = (await crypto.subtle.generateKey({ name: "Ed25519" }, false, ["sign", "verify"])) as CryptoKeyPair;
  const boxPair = (await crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"])) as CryptoKeyPair;
  const keys = {
    sign: toBase64Url(await crypto.subtle.exportKey("raw", signPair.publicKey)),
    box: toBase64Url(await crypto.subtle.exportKey("raw", boxPair.publicKey)),
  };
  return { ...keys, id: (await keyIdOf(keys))!, signKey: signPair.privateKey, boxKey: boxPair.privateKey };
}

/** Whether this platform has the two kinds of key: a browser without them cannot have private messages. */
export async function hasDeviceCrypto(): Promise<boolean> {
  try {
    await newDevice();
    return true;
  } catch {
    return false;
  }
}

export async function signText(device: OwnDevice, text: string): Promise<string> {
  return toBase64Url(await crypto.subtle.sign("Ed25519", device.signKey, utf8(text)));
}

/** Whether `sig` is this key's signature of `text`. Anything malformed is a no, never an error. */
export async function verifyText(sign: string, sig: unknown, text: string): Promise<boolean> {
  const key = fromBase64Url(sign, 32);
  const bytes = fromBase64Url(sig, 64);
  if (!key || !bytes) return false;
  try {
    return await crypto.subtle.verify("Ed25519", await crypto.subtle.importKey("raw", key, "Ed25519", false, ["verify"]), bytes, utf8(text));
  } catch {
    return false;
  }
}

// ---- Requests ----------------------------------------------------------------------------------------------------

async function requestText(method: string, address: string, ts: number, body: Bytes): Promise<string> {
  return `${VENUE2} request\n${method.toUpperCase()}\n${address}\n${ts}\n${toBase64Url(await sha256(body))}`;
}

/**
 * The Authorization header of a signed request. `address` is the host with the path and the query: a visitor can name
 * another server in the page, and that one must not be able to pass the request on. `body` is the bytes as sent.
 */
export async function authorization(device: OwnDevice, method: string, address: string, body: Bytes, ts: number): Promise<string> {
  return `Venue key=${device.id}, ts=${ts}, sig=${await signText(device, await requestText(method, address, ts, body))}`;
}

export interface ParsedAuthorization {
  key: string;
  ts: number;
  sig: string;
}

export function parseAuthorization(header: string | null | undefined): ParsedAuthorization | null {
  const m = /^Venue key=(k_[A-Za-z0-9_-]{22}), ts=(\d{1,15}), sig=([A-Za-z0-9_-]{86})$/.exec(header ?? "");
  return m ? { key: m[1]!, ts: Number(m[2]), sig: m[3]! } : null;
}

export async function verifyRequest(auth: ParsedAuthorization, sign: string, method: string, address: string, body: Bytes, now: number): Promise<boolean> {
  if (Math.abs(now - auth.ts) > REQUEST_WINDOW_MS) return false;
  return verifyText(sign, auth.sig, await requestText(method, address, auth.ts, body));
}

/** What a WebSocket's client signs: the address it asked for and the server's nonce. */
export function connectText(host: string, pathAndQuery: string, nonce: string): string {
  return `${VENUE2} connect\n${host}${pathAndQuery}\n${nonce}`;
}

// ---- Statements --------------------------------------------------------------------------------------------------

/** A signed statement: a permission, a device's confirmation and the like. `type` is under the signature too. */
export interface Statement {
  head: string;
  sig: string;
}

export async function signStatement(device: OwnDevice, type: string, fields: Record<string, unknown>): Promise<Statement> {
  const head = toBase64Url(utf8(JSON.stringify({ type, ...fields })));
  return { head, sig: await signText(device, `${VENUE2} ${type}\n${head}`) };
}

/** The fields of a statement of this type signed by this key, or null. */
export async function openStatement(statement: Statement, type: string, sign: string): Promise<Record<string, unknown> | null> {
  if (typeof statement.head !== "string" || !(await verifyText(sign, statement.sig, `${VENUE2} ${type}\n${statement.head}`))) return null;
  const fields = jsonOf(statement.head);
  return fields?.type === type ? fields : null;
}
