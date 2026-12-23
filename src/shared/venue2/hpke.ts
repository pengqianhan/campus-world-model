// Hybrid Public Key Encryption, RFC 9180, base mode, one message for each key: DHKEM(X25519, HKDF-SHA256),
// HKDF-SHA256 and AES-256-GCM. tests/venue2-crypto.test.ts checks it against the RFC authors' published test data.
import { concat, utf8, type Bytes } from "./bytes.ts";

const NONE = new Uint8Array(0);
const VERSION = utf8("HPKE-v1");
const KEM_X25519 = 0x0020;
const KDF_SHA256 = 0x0001;
const AEAD_AES_256_GCM = 0x0002;

function u16(n: number): Bytes {
  return Uint8Array.of(n >> 8, n & 255);
}

const KEM_SUITE = concat(utf8("KEM"), u16(KEM_X25519));
const HPKE_SUITE = concat(utf8("HPKE"), u16(KEM_X25519), u16(KDF_SHA256), u16(AEAD_AES_256_GCM));

async function hmac(key: Bytes, data: Bytes): Promise<Bytes> {
  // HKDF's empty salt is a block of zeros; Web Crypto takes no empty key.
  const k = await crypto.subtle.importKey("raw", key.length ? key : new Uint8Array(32), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return new Uint8Array(await crypto.subtle.sign("HMAC", k, data));
}

function labeledExtract(suite: Bytes, salt: Bytes, label: string, ikm: Bytes): Promise<Bytes> {
  return hmac(salt, concat(VERSION, suite, utf8(label), ikm));
}

async function labeledExpand(suite: Bytes, prk: Bytes, label: string, info: Bytes, length: number): Promise<Bytes> {
  const full = concat(u16(length), VERSION, suite, utf8(label), info);
  let block: Bytes = NONE;
  let out: Bytes = NONE;
  for (let i = 1; out.length < length; i++) {
    block = await hmac(prk, concat(block, full, Uint8Array.of(i)));
    out = concat(out, block);
  }
  return out.slice(0, length);
}

function publicKey(raw: Bytes): Promise<CryptoKey> {
  return crypto.subtle.importKey("raw", raw, { name: "X25519" }, true, []);
}

async function sharedSecret(privateKey: CryptoKey, other: Bytes, enc: Bytes, reader: Bytes): Promise<Bytes> {
  const dh = new Uint8Array(await crypto.subtle.deriveBits({ name: "X25519", public: await publicKey(other) }, privateKey, 256));
  // RFC 9180, 7.1.4: a point of small order gives zeros, which any third party would know. Web Crypto has to refuse
  // it already; this holds where one does not.
  if (dh.every((b) => b === 0)) throw new Error("bad public key");
  return labeledExpand(KEM_SUITE, await labeledExtract(KEM_SUITE, NONE, "eae_prk", dh), "shared_secret", concat(enc, reader), 32);
}

async function keyAndNonce(secret: Bytes, info: Bytes, use: "encrypt" | "decrypt"): Promise<{ key: CryptoKey; nonce: Bytes }> {
  const context = concat(
    Uint8Array.of(0),
    await labeledExtract(HPKE_SUITE, NONE, "psk_id_hash", NONE),
    await labeledExtract(HPKE_SUITE, NONE, "info_hash", info),
  );
  const prk = await labeledExtract(HPKE_SUITE, secret, "secret", NONE);
  const raw = await labeledExpand(HPKE_SUITE, prk, "key", context, 32);
  return {
    key: await crypto.subtle.importKey("raw", raw, "AES-GCM", false, [use]),
    nonce: await labeledExpand(HPKE_SUITE, prk, "base_nonce", context, 12),
  };
}

export interface Sealed {
  /** The sender's one-time public key. */
  enc: Bytes;
  ct: Bytes;
}

/**
 * Seals `plain` so that only the holder of `reader`'s private half opens it. `info` binds it to its use: it does not open
 * under another. `oneTime` is for the published test data only; every real call makes its own.
 */
export async function hpkeSeal(reader: Bytes, info: Bytes, plain: Bytes, aad: Bytes = NONE, oneTime?: CryptoKeyPair): Promise<Sealed> {
  const pair = oneTime ?? ((await crypto.subtle.generateKey({ name: "X25519" }, false, ["deriveBits"])) as CryptoKeyPair);
  const enc = new Uint8Array(await crypto.subtle.exportKey("raw", pair.publicKey));
  const { key, nonce } = await keyAndNonce(await sharedSecret(pair.privateKey, reader, enc, reader), info, "encrypt");
  return { enc, ct: new Uint8Array(await crypto.subtle.encrypt({ name: "AES-GCM", iv: nonce, additionalData: aad }, key, plain)) };
}

/** Opens what `hpkeSeal` sealed for this key pair under the same `info` and `aad`. Throws when it does not open. */
export async function hpkeOpen(privateKey: CryptoKey, ownPublic: Bytes, sealed: Sealed, info: Bytes, aad: Bytes = NONE): Promise<Bytes> {
  const { key, nonce } = await keyAndNonce(await sharedSecret(privateKey, sealed.enc, sealed.enc, ownPublic), info, "decrypt");
  return new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce, additionalData: aad }, key, sealed.ct));
}
