import { describe, expect, it } from "vitest";
import { concat, fromBase64Url, isId, newId, sha256, toBase64Url, utf8, type Bytes } from "../src/shared/venue2/bytes.ts";
import { cardIdOf, inviteHash, newCard, openCard, parseInvite } from "../src/shared/venue2/card.ts";
import {
  REQUEST_WINDOW_MS,
  authorization,
  connectText,
  hasDeviceCrypto,
  isDevice,
  keyIdOf,
  newDevice,
  openStatement,
  parseAuthorization,
  signStatement,
  signText,
  verifyRequest,
  verifyText,
  type OwnDevice,
} from "../src/shared/venue2/device.ts";
import { hpkeOpen, hpkeSeal } from "../src/shared/venue2/hpke.ts";
import {
  MAX_READERS,
  MAX_SEALED_BYTES,
  MAX_TEXT_CHARS,
  charCount,
  messageHash,
  openMessage,
  openReported,
  parseContent,
  parseHead,
  parseRequest,
  parseSealed,
  sealMessage,
  verifyMessage,
  type Content,
  type OwnReader,
  type SealedMessage,
} from "../src/shared/venue2/message.ts";
import { safetyCode } from "../src/shared/venue2/safety.ts";
import vectors from "../src/shared/venue2/vectors.json" with { type: "json" };

const hex = (s: string): Bytes => Uint8Array.from(s.match(/../g)!, (x) => parseInt(x, 16));
const x25519 = (d: string, x: string) => crypto.subtle.importKey("jwk", { kty: "OKP", crv: "X25519", d, x }, { name: "X25519" }, false, ["deriveBits"]);
const NOW = 1_798_110_000_000;

async function published(d: { id: string; sign: string; box: string; signPrivate: string; boxPrivate: string }): Promise<OwnDevice> {
  return {
    id: d.id,
    sign: d.sign,
    box: d.box,
    signKey: await crypto.subtle.importKey("jwk", { kty: "OKP", crv: "Ed25519", d: d.signPrivate, x: d.sign }, "Ed25519", false, ["sign"]),
    boxKey: await x25519(d.boxPrivate, d.box),
  };
}

const seal = (device: OwnDevice, readers: { id: string; box: string }[], content: Content, over: { from?: string; conv?: string } = {}) =>
  sealMessage({ device, from: over.from ?? "person_alice", conv: over.conv ?? "c_1", to: "person_bob", readers, content, now: NOW });
/** Opens with these devices as the only ones of the party that the message says it is from. */
const open = (m: SealedMessage, reader: OwnReader, party: string, devices: OwnDevice[]) =>
  openMessage(m, reader, (h) => (h.from === party ? (devices.find((d) => d.id === h.key)?.sign ?? null) : null));

describe("HPKE (RFC 9180)", () => {
  const v = vectors.hpke;
  it("seals to the published ciphertext and opens it", async () => {
    const pair = {
      publicKey: await crypto.subtle.importKey("raw", hex(v.pkEm), { name: "X25519" }, true, []),
      privateKey: await x25519(toBase64Url(hex(v.skEm)), toBase64Url(hex(v.pkEm))),
    };
    const sealed = await hpkeSeal(hex(v.pkRm), hex(v.info), hex(v.pt), hex(v.aad), pair);
    expect(sealed.enc).toEqual(hex(v.pkEm));
    expect(sealed.ct).toEqual(hex(v.ct));
    const reader = await x25519(toBase64Url(hex(v.skRm)), toBase64Url(hex(v.pkRm)));
    expect(await hpkeOpen(reader, hex(v.pkRm), sealed, hex(v.info), hex(v.aad))).toEqual(hex(v.pt));
  });

  it("does not open under another use, and refuses a key of small order", async () => {
    const me = await newDevice();
    const box = fromBase64Url(me.box, 32)!;
    const sealed = await hpkeSeal(box, utf8("one"), utf8("secret"));
    await expect(hpkeOpen(me.boxKey, box, sealed, utf8("two"))).rejects.toThrow();
    await expect(hpkeSeal(new Uint8Array(32), utf8("one"), utf8("secret"))).rejects.toThrow();
  });
});

describe("base64url and ids", () => {
  it("has one text for one value", () => {
    expect(fromBase64Url("AA")).toEqual(Uint8Array.of(0));
    // The last bits of "AB" are not zero: the same byte, written another way.
    for (const bad of ["AB", "AA==", "A", "A+", "A A", "é", 5, null, undefined]) expect(fromBase64Url(bad), String(bad)).toBeNull();
    expect(fromBase64Url("AA", 2)).toBeNull();
    expect(toBase64Url(Uint8Array.of(251, 255))).toBe("-_8");
    expect(concat(utf8("a"), utf8("b"))).toEqual(utf8("ab"));
  });

  it("makes ids of 16 random bytes behind their prefix", () => {
    const id = newId("m");
    expect(isId(id, "m")).toBe(true);
    expect(isId(id, "k")).toBe(false);
    expect(isId("m_short", "m")).toBe(false);
    expect(newId("m")).not.toBe(id);
  });
});

describe("a device", () => {
  it("has an id made from its keys, and private halves that cannot be taken out", async () => {
    expect(await hasDeviceCrypto()).toBe(true);
    const [a, b] = await Promise.all([newDevice(), newDevice()]);
    expect(await isDevice(a)).toBe(true);
    expect(await isDevice({ ...a, box: b.box })).toBe(false);
    expect(await isDevice({ ...a, sign: "short" })).toBe(false);
    for (const key of [a.signKey, a.boxKey]) {
      expect(key.extractable).toBe(false);
      await expect(crypto.subtle.exportKey("pkcs8", key)).rejects.toThrow();
    }
  });

  it("signs a request that holds for its method, address, body and time only", async () => {
    const [a, b] = await Promise.all([newDevice(), newDevice()]);
    const body = utf8('{"name":"Alice"}');
    const auth = parseAuthorization(await authorization(a, "POST", "venue.example/api/v2/me?x=1", body, NOW))!;
    expect(auth.key).toBe(a.id);
    const ok = (over: { sign?: string; method?: string; path?: string; body?: Bytes; now?: number; ts?: number }) =>
      verifyRequest({ ...auth, ts: over.ts ?? auth.ts }, over.sign ?? a.sign, over.method ?? "POST", over.path ?? "venue.example/api/v2/me?x=1", over.body ?? body, over.now ?? NOW);
    expect(await ok({})).toBe(true);
    expect(await ok({ method: "post" })).toBe(true);
    expect(await ok({ now: NOW + REQUEST_WINDOW_MS })).toBe(true);
    expect(await ok({ now: NOW - REQUEST_WINDOW_MS })).toBe(true);
    expect(await ok({ now: NOW + REQUEST_WINDOW_MS + 1 })).toBe(false);
    expect(await ok({ now: NOW - REQUEST_WINDOW_MS - 1 })).toBe(false);
    expect(await ok({ ts: NOW + 1 })).toBe(false);
    expect(await ok({ method: "DELETE" })).toBe(false);
    expect(await ok({ path: "/api/v2/me?x=2" })).toBe(false);
    expect(await ok({ body: utf8("{}") })).toBe(false);
    expect(await ok({ sign: b.sign })).toBe(false);
    for (const bad of [null, "", "Bearer x", "Venue key=k_x, ts=1, sig=x", `${await authorization(a, "GET", "/", body, NOW)} `]) {
      expect(parseAuthorization(bad), String(bad)).toBeNull();
    }
  });

  it("signs statements that do not pass as another kind, or as another key's", async () => {
    const [a, b] = await Promise.all([newDevice(), newDevice()]);
    const s = await signStatement(a, "device", { id: "d_1", key: b.id });
    expect(await openStatement(s, "device", a.sign)).toEqual({ type: "device", id: "d_1", key: b.id });
    expect(await openStatement(s, "grant", a.sign)).toBeNull();
    expect(await openStatement(s, "device", b.sign)).toBeNull();
    expect(await openStatement({ ...s, head: toBase64Url(utf8('{"type":"device","id":"d_2"}')) }, "device", a.sign)).toBeNull();
    // A statement whose own words name another kind than the one it was signed as.
    const lying = await signStatement(a, "device", { type: "grant" });
    expect(await openStatement(lying, "device", a.sign)).toBeNull();
  });
});

describe("a private message", () => {
  const TEXT = "周四下午三点，图书馆门口见？ 🙂";
  const text: Content = { kind: "text", text: TEXT };

  it("opens on each device it was sealed for, and nowhere else", async () => {
    const [a1, a2, b1, b2, eve] = await Promise.all([newDevice(), newDevice(), newDevice(), newDevice(), newDevice()]);
    const m = await seal(a1, [a2, b1, b2], text);
    for (const reader of [a2, b1, b2]) {
      const got = await open(m, reader, "person_alice", [a1, a2]);
      expect(got.ok && got.content).toEqual(text);
    }
    expect(await open(m, eve, "person_alice", [a1, a2])).toEqual({ ok: false, why: "not-for-this-key" });
    const seen = JSON.stringify(m) + atob(m.head.replace(/-/g, "+").replace(/_/g, "/"));
    expect(seen).not.toContain("图书馆");
    expect(parseHead(m.head)).toMatchObject({ id: m.id, conv: "c_1", from: "person_alice", key: a1.id, to: ["person_bob"], sentAt: NOW });
  });

  it("is refused when anything in it was changed", async () => {
    const [a, b] = await Promise.all([newDevice(), newDevice()]);
    const m = await seal(a, [b], text);
    const flip = (s: string) => (s[20] === "A" ? `${s.slice(0, 20)}B${s.slice(21)}` : `${s.slice(0, 20)}A${s.slice(21)}`);
    expect(await open({ ...m, box: flip(m.box) }, b, "person_alice", [a])).toEqual({ ok: false, why: "signature" });
    expect(await open({ ...m, sig: flip(m.sig) }, b, "person_alice", [a])).toEqual({ ok: false, why: "signature" });
    const head = toBase64Url(utf8(JSON.stringify({ v: "world-venue/2", ...parseHead(m.head)!, sentAt: NOW + 1 })));
    expect(await open({ ...m, head }, b, "person_alice", [a])).toEqual({ ok: false, why: "signature" });
    expect(await open({ ...m, head: "e30" }, b, "person_alice", [a])).toEqual({ ok: false, why: "malformed" });
  });

  it("is refused from a key that was not the sender's", async () => {
    const [a, b, eve] = await Promise.all([newDevice(), newDevice(), newDevice()]);
    const forged = await seal(eve, [b], text);
    expect(await open(forged, b, "person_alice", [a])).toEqual({ ok: false, why: "signature" });
  });

  it("cannot be signed again as someone else's own words", async () => {
    const [a, b, eve] = await Promise.all([newDevice(), newDevice(), newDevice()]);
    const m = await seal(a, [b], text);
    const head = toBase64Url(utf8(JSON.stringify({ v: "world-venue/2", ...parseHead(m.head)!, from: "person_eve", key: eve.id })));
    const sig = toBase64Url(await crypto.subtle.sign("Ed25519", eve.signKey, utf8(`world-venue/2 message\n${head}.${m.box}`)));
    expect(await verifyMessage({ head, box: m.box, sig }, eve.sign)).toBe(true);
    expect(await open({ head, box: m.box, sig }, b, "person_eve", [eve])).toEqual({ ok: false, why: "damaged" });
  });

  it("is refused when its sender ties it to another key than the one it is sealed with", async () => {
    const [a, b] = await Promise.all([newDevice(), newDevice()]);
    const m = await seal(a, [b], text);
    // The sender seals the box again under a head with another commitment, so every signature and seal is right.
    const messageKey = new Uint8Array(32).fill(7);
    const key = await crypto.subtle.importKey("raw", messageKey, "AES-GCM", false, ["encrypt"]);
    const was = parseHead(m.head)!;
    const wrapped = await hpkeSeal(fromBase64Url(b.box, 32)!, utf8(`world-venue/2 wrap\n${was.id}\n${a.id}\n${b.id}`), messageKey);
    const build = async (commit: string) => {
      const keys = [{ key: b.id, enc: toBase64Url(wrapped.enc), ct: toBase64Url(wrapped.ct) }];
      const head = toBase64Url(utf8(JSON.stringify({ v: "world-venue/2", ...was, commit, keys })));
      const box = toBase64Url(await crypto.subtle.encrypt({ name: "AES-GCM", iv: new Uint8Array(12), additionalData: utf8(head) }, key, utf8('{"kind":"text","text":"x"}')));
      return { head, box, sig: await signText(a, `world-venue/2 message\n${head}.${box}`) };
    };
    const right = toBase64Url(await sha256(concat(utf8("world-venue/2 commit\n"), messageKey)));
    expect((await open(await build(right), b, "person_alice", [a])).ok).toBe(true);
    expect(await open(await build(was.commit), b, "person_alice", [a])).toEqual({ ok: false, why: "damaged" });
  });

  it("has a new id, key and box each time, for the same words too", async () => {
    const [a, b] = await Promise.all([newDevice(), newDevice()]);
    const [one, two] = [await seal(a, [b], text), await seal(a, [b], text)];
    expect(two.id).not.toBe(one.id);
    expect(two.box).not.toBe(one.box);
    expect(parseHead(two.head)!.commit).not.toBe(parseHead(one.head)!.commit);
    expect(await messageHash(two)).not.toBe(await messageHash(one));
  });

  it("proves in a report what was signed, and opens no other message", async () => {
    const [a, b, eve] = await Promise.all([newDevice(), newDevice(), newDevice()]);
    const m = await seal(a, [b], text);
    const other = await seal(a, [b], { kind: "text", text: "another" });
    const got = await open(m, b, "person_alice", [a]);
    if (!got.ok) throw new Error(got.why);
    const reported = await openReported(m, got.messageKey, a.sign);
    expect(reported.ok && reported.content).toEqual(text);
    expect(await openReported(other, got.messageKey, a.sign)).toEqual({ ok: false, why: "damaged" });
    expect(await openReported(m, got.messageKey, eve.sign)).toEqual({ ok: false, why: "signature" });
    expect(await openReported(m, toBase64Url(new Uint8Array(32)), a.sign)).toEqual({ ok: false, why: "damaged" });
  });

  it("fits the limit at its longest: 2,000 characters to every device", async () => {
    const [me, ...readers] = await Promise.all(Array.from({ length: 12 }, newDevice));
    const long = await seal(me!, readers, { kind: "text", text: "字".repeat(MAX_TEXT_CHARS) });
    const { id: _, ...sent } = long;
    expect(JSON.stringify(sent).length).toBeLessThan(MAX_SEALED_BYTES);
    expect(parseSealed(long)).toEqual(sent);
    expect(parseSealed({ ...sent, box: "A".repeat(MAX_SEALED_BYTES) })).toBeNull();
    expect(parseSealed({ head: sent.head, box: sent.box })).toBeNull();
    const needs = Array.from({ length: 20 }, () => "字".repeat(200));
    await expect(seal(me!, readers, { kind: "text", text: "字".repeat(MAX_TEXT_CHARS), needs })).rejects.toThrow("too long");
    await expect(seal(me!, [], text)).rejects.toThrow();
    await expect(seal(me!, await Promise.all(Array.from({ length: MAX_READERS + 1 }, newDevice)), text)).rejects.toThrow();
  });

  it("takes an envelope only when every field is right", async () => {
    const [a, b] = await Promise.all([newDevice(), newDevice()]);
    const good = { v: "world-venue/2", ...parseHead((await seal(a, [b], text)).head)! };
    const head = (over: Record<string, unknown>) => parseHead(toBase64Url(utf8(JSON.stringify({ ...good, ...over }))));
    expect(head({})).not.toBeNull();
    for (const over of [
      { v: "world-venue/1" },
      { id: "m_1" },
      { key: "person_x" },
      { conv: "c 1" },
      { from: "" },
      { to: [] },
      { to: "person_bob" },
      { sentAt: "now" },
      { sentAt: -1 },
      { commit: "x" },
      { keys: [] },
      { keys: [good.keys[0], good.keys[0]] },
      { keys: [{ ...good.keys[0], ct: "AA" }] },
    ]) {
      expect(head(over), JSON.stringify(over)).toBeNull();
    }
  });
});

describe("what a message says", () => {
  const hash = toBase64Url(new Uint8Array(32));

  it("knows its kinds and drops fields it does not know", () => {
    expect(parseContent({ kind: "text", text: "hi", extra: 1, basis: "record" })).toEqual({ kind: "text", text: "hi", basis: "record" });
    expect(parseContent({ kind: "propose", what: "Study", start: NOW, end: NOW + 1, place: { world: "uoa", label: "Library", at: [1, 2] } })).toEqual({
      kind: "propose",
      what: "Study",
      start: NOW,
      end: NOW + 1,
      place: { world: "uoa", label: "Library", at: [1, 2] },
    });
    expect(parseContent({ kind: "accept", proposal: hash })).toEqual({ kind: "accept", proposal: hash });
    expect(parseContent({ kind: "done" })).toEqual({ kind: "done" });
  });

  it("refuses what is not one of them", () => {
    for (const bad of [
      null,
      "text",
      { kind: "text" },
      { kind: "text", text: "  " },
      { kind: "text", text: "字".repeat(MAX_TEXT_CHARS + 1) },
      { kind: "text", text: "hi", basis: "trust me" },
      { kind: "picture", text: "hi" },
      { kind: "propose", what: "Study", start: "Thursday" },
      { kind: "propose", what: "Study", start: NOW, end: NOW },
      { kind: "propose", what: "Study", start: NOW, place: { world: "../x", label: "y" } },
      { kind: "accept", proposal: "yes" },
    ]) {
      expect(parseContent(bad), JSON.stringify(bad)?.slice(0, 80)).toBeNull();
    }
  });

  it("counts characters, not UTF-16 units", () => {
    expect(charCount("🙂字a")).toBe(3);
    expect(parseContent({ kind: "text", text: "🙂".repeat(MAX_TEXT_CHARS) })).not.toBeNull();
    expect(parseRequest({ kind: "request", text: "🙂".repeat(80) })).not.toBeNull();
    expect(parseRequest({ kind: "request", text: "🙂".repeat(81) })).toBeNull();
    expect(parseRequest({ kind: "text", text: "hi" })).toBeNull();
  });
});

describe("a contact card", () => {
  it("opens a request on each of its owner's devices, and on no other", async () => {
    const [mine, phone, bob] = await Promise.all([newDevice(), newDevice(), newDevice()]);
    const card = await newCard([mine, phone]);
    const request = await sealMessage({ device: bob, from: "person_bob", conv: card.id, to: card.id, readers: [card], content: { kind: "request", text: "一起学日语？" }, now: NOW });
    for (const d of [mine, phone]) {
      const got = await openMessage(request, (await openCard(card, d))!, () => bob.sign);
      expect(got.ok && parseRequest(got.content)?.text).toBe("一起学日语？");
    }
    expect(await openCard(card, bob)).toBeNull();
    // Someone who names their own key on it still has nothing that opens.
    expect(await openCard({ ...card, sealed: card.sealed.map((s) => ({ ...s, key: bob.id })) }, bob)).toBeNull();
  });

  it("travels in a link after the #", async () => {
    const card = await newCard([await newDevice()]);
    expect(parseInvite(inviteHash(card))).toEqual({ id: card.id, box: card.box });
    for (const bad of ["", "#add=", `#add=${card.id}`, `#add=${card.id}.short`, `${inviteHash(card)}x`]) expect(parseInvite(bad), bad).toBeNull();
  });
});

describe("the safety code", () => {
  it("is the same on both sides, and another when a key was put in between", async () => {
    const [a, b, eve] = (await Promise.all([newDevice(), newDevice(), newDevice()])).map((d) => d.id) as [string, string, string];
    const alice = { party: "person_alice", keys: [a] };
    const bob = { party: "person_bob", keys: [b] };
    const code = await safetyCode(alice, bob);
    expect(code.join("")).toMatch(/^\d{60}$/);
    expect(code).toHaveLength(12);
    expect(await safetyCode(bob, alice)).toEqual(code);
    expect(await safetyCode({ ...alice, keys: [a, eve] }, bob)).not.toEqual(code);
    // The server tells Alice that Bob also has Eve's key, and Bob that Alice has it.
    expect(await safetyCode(alice, { ...bob, keys: [b, eve] })).not.toEqual(await safetyCode({ ...alice, keys: [a, eve] }, bob));
  });
});

describe("the published test data (src/shared/venue2/vectors.json)", () => {
  it("holds for this implementation", async () => {
    const alice = await published(vectors.devices.alice);
    const phone = await published(vectors.devices.alicePhone);
    const bob = await published(vectors.devices.bob);
    for (const d of [alice, phone, bob]) expect(await keyIdOf(d)).toBe(d.id);

    for (const reader of [phone, bob]) {
      const got = await open(vectors.message.sealed, reader, "person_alice", [alice]);
      expect(got.ok && parseContent(got.content)).toEqual(vectors.message.content);
    }
    expect(await messageHash(vectors.message.sealed)).toBe(vectors.message.hash);

    const card = (await openCard(vectors.card.card, bob))!;
    expect(await cardIdOf(vectors.card.proof)).toBe(vectors.card.card.id);
    const request = await openMessage(vectors.card.request, card, () => alice.sign);
    expect(request.ok && request.content).toEqual(vectors.card.content);

    const r = vectors.request;
    expect(await authorization(alice, r.method, r.address, utf8(r.body), r.ts)).toBe(r.authorization);
    expect(await verifyRequest(parseAuthorization(r.authorization)!, alice.sign, r.method, r.address, utf8(r.body), r.ts)).toBe(true);
    const c = vectors.connect;
    expect(await verifyText(alice.sign, c.sig, connectText(c.host, c.path, c.nonce))).toBe(true);
    expect(await openStatement(vectors.statement.signed, vectors.statement.type, alice.sign)).toMatchObject({ key: phone.id });
    expect((await safetyCode(vectors.safety.a, vectors.safety.b)).join(" ")).toBe(vectors.safety.code);
  });
});
