// Contact cards (docs/venue-protocol-v2.md, 6.1): a way to be reached that does not say who you are. A card is a random
// id and a key pair of its own; the private half is sealed to each of its owner's devices and kept with the card.
import { VENUE2, concat, fromBase64Url, isId, randomBytes, sha256, toBase64Url, utf8, type Bytes } from "./bytes.ts";
import type { OwnDevice } from "./device.ts";
import { hpkeOpen, hpkeSeal } from "./hpke.ts";
import type { OwnReader, Reader, WrappedKey } from "./message.ts";

export interface ContactCard extends Reader {
  /** The card's private key, 32 raw bytes, sealed to each of the owner's devices. */
  sealed: WrappedKey[];
}

function cardInfo(card: string, device: string): Bytes {
  return utf8(`${VENUE2} card\n${card}\n${device}`);
}

/**
 * A card's id is the hash of a random number that only its owner's device and the server see. Whoever has a link to a
 * card knows its id and its key. Without this they could make a card that looks the same once the first is deleted, and
 * the next person who follows the link would become their friend. Null when `proof` is no such number.
 */
export async function cardIdOf(proof: unknown): Promise<string | null> {
  const bytes = fromBase64Url(proof, 32);
  return bytes && `a_${toBase64Url((await sha256(concat(utf8(`${VENUE2} card id\n`), bytes))).slice(0, 16))}`;
}

/** `proof` goes to the server once, with the new card, and to nobody else. */
export async function newCard(own: readonly Reader[]): Promise<ContactCard & { proof: string }> {
  const proof = toBase64Url(randomBytes(32));
  const id = (await cardIdOf(proof))!;
  const pair = (await crypto.subtle.generateKey({ name: "X25519" }, true, ["deriveBits"])) as CryptoKeyPair;
  const box = toBase64Url(await crypto.subtle.exportKey("raw", pair.publicKey));
  // Web Crypto gives a private X25519 key's 32 bytes as the "d" of a JWK only.
  const secret = fromBase64Url((await crypto.subtle.exportKey("jwk", pair.privateKey)).d, 32)!;
  const sealed = await Promise.all(
    own.map(async (d): Promise<WrappedKey> => {
      const s = await hpkeSeal(fromBase64Url(d.box, 32)!, cardInfo(id, d.id), secret);
      return { key: d.id, enc: toBase64Url(s.enc), ct: toBase64Url(s.ct) };
    }),
  );
  return { id, box, sealed, proof };
}

/** The card as a reader, for the owner's device; null when it was not sealed for this device. */
export async function openCard(card: ContactCard, device: OwnDevice): Promise<OwnReader | null> {
  const mine = card.sealed.find((s) => s.key === device.id);
  const enc = fromBase64Url(mine?.enc, 32);
  const ct = fromBase64Url(mine?.ct, 48);
  if (!enc || !ct) return null;
  try {
    const secret = await hpkeOpen(device.boxKey, fromBase64Url(device.box, 32)!, { enc, ct }, cardInfo(card.id, device.id));
    const boxKey = await crypto.subtle.importKey(
      "jwk",
      { kty: "OKP", crv: "X25519", d: toBase64Url(secret), x: card.box },
      { name: "X25519" },
      false,
      ["deriveBits"],
    );
    return { id: card.id, box: card.box, boxKey };
  } catch {
    return null;
  }
}

/** What follows the `#` of an invitation link. The browser does not send it to any server. */
export function inviteHash(card: Reader): string {
  return `#add=${card.id}.${card.box}`;
}

export function parseInvite(hash: string): Reader | null {
  const m = /^#?add=(a_[A-Za-z0-9_-]{22})\.([A-Za-z0-9_-]{43})$/.exec(hash);
  return m && isId(m[1], "a") && fromBase64Url(m[2], 32) ? { id: m[1]!, box: m[2]! } : null;
}
