import { afterEach, describe, expect, it, vi } from "vitest";
import { sha256, toBase64Url, utf8 } from "../src/shared/venue2/bytes.ts";
import { newCard, openCard, type ContactCard } from "../src/shared/venue2/card.ts";
import { connectText, newDevice, openStatement, signStatement, signText } from "../src/shared/venue2/device.ts";
import { openMessage, openReported, parseHead } from "../src/shared/venue2/message.ts";
import { LIMITS } from "../src/shared/venue2/server/accounts.ts";
import type { Db } from "../src/shared/venue2/server/db.ts";
import { rows, sql } from "../src/shared/venue2/server/db.ts";
import { showReports, type ReportRow } from "../scripts/venue/reports.ts";
import { PAGE, World, type Person } from "./venue2-client.ts";

const DAY = 24 * 60 * 60_000;
const count = async (db: Db, table: string) => (await rows(db, sql(`SELECT count(*) AS n FROM ${table}`)))[0]!.n;

afterEach(() => vi.restoreAllMocks());

async function twoFriends() {
  const w = new World();
  const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
  return { w, alice, bob, conv: await w.friends(alice, bob) };
}

describe("login", () => {
  for (const provider of ["github", "google"] as const) {
    it(`with ${provider}: makes an account, and finds it again on another device`, async () => {
      const w = new World();
      const [one, two] = [await newDevice(), await newDevice()];
      const first = await w.ask("POST", "/login/finish", { code: await w.codeFor(one, "42", provider), name: "Alice", label: "Chrome" }, one);
      expect(first).toMatchObject({ status: 200, body: { name: "Alice", created: true, device: { id: one.id, confirmed: true } } });
      const second = await w.ask("POST", "/login/finish", { code: await w.codeFor(two, "42", provider), name: "Someone" }, two);
      expect(second.body).toMatchObject({ party: first.body.party, name: "Alice", created: false, device: { confirmed: false } });
      const other = await newDevice();
      const third = await w.ask("POST", "/login/finish", { code: await w.codeFor(other, "43", provider), name: "Bob" }, other);
      expect(third.body.party).not.toBe(first.body.party);
      // Nothing that says who this is at the provider: not the account id, not the email address, not the name.
      const kept = JSON.stringify(await rows(w.db, sql("SELECT * FROM accounts")));
      for (const secret of ['"42"', "someone", "Some One", "@"]) expect(kept).not.toContain(secret);
    });
  }

  it("asks Google for the account id only, and GitHub for no permission", async () => {
    const w = new World();
    const { sign, box } = await newDevice();
    const start = async (provider: string) => new URL((await w.ask("POST", "/login/start", { provider, sign, box, returnTo: PAGE })).body.url).searchParams;
    const google = await start("google");
    expect(google.get("scope")).toBe("openid");
    expect(google.get("redirect_uri")).toBe("https://venue.example/api/v2/login/callback/google");
    const github = await start("github");
    expect(github.has("scope")).toBe(false);
    // The verifier travels sealed: with it in the clear PKCE would hold nothing.
    for (const q of [google, github]) expect(atob(q.get("state")!.split(".")[1]!.replace(/-/g, "+").replace(/_/g, "/"))).not.toContain("verifier");
  });

  it("returns to the server's own sites only", async () => {
    const w = new World();
    const { sign, box } = await newDevice();
    const start = (returnTo: unknown) => w.ask("POST", "/login/start", { provider: "github", sign, box, returnTo });
    expect((await start("https://campusworldmodel.com/nju/?room=1#x")).status).toBe(200);
    for (const bad of [
      "https://evil.example/",
      "https://campusworldmodel.com.evil.example/",
      "https://campusworldmodel.com@evil.example/",
      "http://campusworldmodel.com/",
      "https://user:pass@campusworldmodel.com/",
      "javascript:alert(1)",
      "/uoa/",
      undefined,
    ]) {
      expect((await start(bad)).status, String(bad)).toBe(400);
    }
    const github = new World({
      login: { secret: "x".repeat(32), apps: { github: { clientId: "a", clientSecret: "b" } }, sites: ["https://someone.github.io/map"] },
    });
    const at = (returnTo: string) => github.ask("POST", "/login/start", { provider: "github", sign, box, returnTo });
    expect((await at("https://someone.github.io/map/")).status).toBe(200);
    expect((await at("https://someone.github.io/mapped/")).status).toBe(400);
    expect((await github.ask("POST", "/login/start", { provider: "google", sign, box, returnTo: "https://someone.github.io/map/" })).status).toBe(400);
  });

  it("cannot be finished by a device that did not start it", async () => {
    const w = new World();
    const [mine, thief] = [await newDevice(), await newDevice()];
    const code = await w.codeFor(mine, "42");
    expect((await w.ask("POST", "/login/finish", { code, name: "Eve" }, thief)).status).toBe(401);
    // Eve's keys under the id of the key that started it.
    expect((await w.ask("POST", "/login/finish", { code, name: "Eve" }, { ...thief, id: mine.id })).status).toBe(401);
    expect((await w.ask("POST", "/login/finish", { code, name: "Alice" })).status).toBe(401);
    expect(await count(w.db, "accounts")).toBe(0);
    expect((await w.ask("POST", "/login/finish", { code, name: "Alice" }, mine)).status).toBe(200);
  });

  it("gives a code that works once, for five minutes, and is not stored as it is", async () => {
    const w = new World();
    const device = await newDevice();
    const code = await w.codeFor(device, "42");
    expect(JSON.stringify(await rows(w.db, sql("SELECT * FROM logins")))).not.toContain(code);
    const finish = () => w.ask("POST", "/login/finish", { code, name: "Alice" }, device);
    const both = await Promise.all([finish(), finish()]);
    expect(both.map((r) => r.status)).toContain(200);
    expect(await count(w.db, "accounts")).toBe(1);
    expect(await count(w.db, "devices")).toBe(1);
    expect(await count(w.db, "logins")).toBe(0);
    expect((await w.ask("POST", "/login/finish", { code, name: "Eve" }, await newDevice())).status).toBe(401);
    const late = await newDevice();
    const old = await w.codeFor(late, "43");
    w.now += 5 * 60_000 + 1;
    expect((await w.ask("POST", "/login/finish", { code: old, name: "Late" }, late)).status).toBe(401);
  });

  it("goes back to the page with a reason when the provider says no", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const w = new World();
    const { sign, box } = await newDevice();
    const start = async (provider: string) => (await w.ask("POST", "/login/start", { provider, sign, box, returnTo: PAGE })).body.url as string;
    const state = encodeURIComponent(new URL(await start("github")).searchParams.get("state")!);
    const callback = (query: string, provider = "github") => w.ask("GET", `/login/callback/${provider}?${query}`);
    expect((await callback(`error=access_denied&state=${state}`)).body.location).toBe(`${PAGE}#login-error=cancelled`);
    expect((await callback(`code=wrong&state=${state}`)).body.location).toBe(`${PAGE}#login-error=provider`);
    for (const bad of [`code=x`, `code=x&state=${state.slice(0, -4)}AAAA`, `code=x&state=a.b`]) expect((await callback(bad)).status).toBe(400);
    // A login that began at GitHub does not end at Google.
    expect((await callback(`code=x&state=${state}`, "google")).status).toBe(400);
    w.now += 10 * 60_000 + 1;
    expect((await callback(`error=access_denied&state=${state}`)).status).toBe(400);
  });

  it("believes Google's token only when it is for this login", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const w = new World();
    const device = await newDevice();
    for (const claims of [{ aud: "another-app" }, { nonce: "another" }, { iss: "https://evil.example" }, { exp: 1 }, { sub: "" }]) {
      w.providers.claims = claims;
      await expect(w.codeFor(device, "42", "google"), JSON.stringify(claims)).rejects.toThrow("login-error=provider");
    }
    w.providers.claims = {};
    expect(await w.codeFor(device, "42", "google")).toMatch(/^[\w-]{43}$/);
  });

  it("holds one address to 12 logins a minute", async () => {
    const w = new World();
    const { sign, box } = await newDevice();
    const start = (ip: string) => w.ask("POST", "/login/start", { provider: "github", sign, box, returnTo: PAGE }, undefined, { ip });
    for (let i = 0; i < LIMITS.loginsPerMinute; i++) expect((await start("1.2.3.4")).status).toBe(200);
    expect(await start("1.2.3.4")).toMatchObject({ status: 429, body: { code: "RATE_LIMITED", retryAfterMs: 60_000 } });
    expect((await start("1.2.3.5")).status).toBe(200);
    w.now += 60_001;
    expect((await start("1.2.3.4")).status).toBe(200);
  });

  it("refuses a name that looks like a school, and lets the person choose another", async () => {
    const w = new World();
    const device = await newDevice();
    const code = await w.codeFor(device, "42");
    expect((await w.ask("POST", "/login/finish", { code, name: "AUT Official" }, device)).body.code).toBe("NAME_REFUSED");
    expect((await w.ask("POST", "/login/finish", { code, name: "Alice" }, device)).status).toBe(200);
    expect((await w.ask("PATCH", "/me", { name: "官方" }, device)).body.code).toBe("NAME_REFUSED");
    expect((await w.ask("PATCH", "/me", { name: "Alice L" }, device)).body.name).toBe("Alice L");
  });
});

describe("a login that is finished again", () => {
  it("gives the answer again when the first one was lost", async () => {
    const w = new World();
    const device = await newDevice();
    const code = await w.codeFor(device, "42");
    const finish = (d = device) => w.ask("POST", "/login/finish", { code, name: "Alice" }, d);
    const first = await finish();
    expect(first.status).toBe(200);
    expect(await finish()).toMatchObject({ status: 200, body: { party: first.body.party, device: { id: device.id } } });
    expect((await finish({ ...(await newDevice()), id: device.id })).status).toBe(401);
    expect(await count(w.db, "devices")).toBe(1);
  });

  it("takes no keys that a device has already", async () => {
    const w = new World();
    const alice = await w.person("Alice");
    const finish = async (subject: string, more = {}) => w.ask("POST", "/login/finish", { code: await w.codeFor(alice.device, subject), name: "Bob", ...more }, alice.device);
    expect((await finish("9001")).status).toBe(400);
    expect(await count(w.db, "accounts")).toBe(1);
    const carol = await w.person("Carol", "9002");
    await carol.connect();
    expect((await finish("9002", { replace: carol.device.id })).status).toBe(400);
    expect((await carol.ask("GET", "/me")).status).toBe(200);
    expect(carol.socket!.closed).toBe(false);
  });
});

describe("signed requests", () => {
  it("are for one server: another one cannot pass them on", async () => {
    const w = new World();
    const alice = await w.person("Alice");
    expect((await w.ask("DELETE", "/me", undefined, alice.device, { host: "venue.evil.example" })).status).toBe(401);
    expect((await alice.ask("GET", "/me")).status).toBe(200);
  });

  it("are at most 1,000 at once and 10,000 a day for an account, however many devices ask", async () => {
    const w = new World();
    const [alice, phone, bob] = [await w.person("Alice", "42"), await w.person("Alice", "42"), await w.person("Bob")];
    // The clock stands still: all of these come at once.
    for (let i = 0; i < LIMITS.callsAtOnce / 2; i++) await Promise.all([alice.ask("GET", "/nothing-here"), phone.ask("GET", "/friends")]);
    for (let i = 0; i < LIMITS.callsAtOnce / 2; i++) await alice.ask("GET", "/friends");
    const over = await alice.ask("GET", "/friends");
    expect(over).toMatchObject({ status: 429, body: { code: "RATE_LIMITED" } });
    expect((await phone.ask("GET", "/friends")).status).toBe(429);
    expect((await bob.ask("GET", "/friends")).status).toBe(200);
    w.now += over.body.retryAfterMs;
    expect((await alice.ask("GET", "/friends")).status).toBe(200);
    expect((await alice.ask("GET", "/friends")).status).toBe(429);
  });

  it("are refused without a right signature, or from a clock that is far off", async () => {
    const w = new World();
    const alice = await w.person("Alice");
    expect((await alice.ask("GET", "/me")).status).toBe(200);
    expect((await w.ask("GET", "/me")).status).toBe(401);
    expect((await w.ask("GET", "/me", undefined, await newDevice())).status).toBe(401);
    // Another key under Alice's id: ids are no secret, every friend has them.
    const eve = { ...(await newDevice()), id: alice.device.id };
    for (const [method, path] of [["GET", "/me"], ["GET", "/messages"], ["DELETE", "/me"]] as const) expect((await w.ask(method, path, undefined, eve)).status, path).toBe(401);
    expect((await alice.ask("GET", "/me")).status).toBe(200);
    const late = await w.ask("GET", "/me", undefined, alice.device, { ts: w.now - 5 * 60_000 - 1 });
    expect(late).toMatchObject({ status: 401, body: { serverTime: w.now } });
    expect((await alice.ask("GET", "/nothing")).status).toBe(404);
  });

  it("are refused when they are too large, before they are read to the end", async () => {
    const w = new World();
    const alice = await w.person("Alice");
    let read = 0;
    const endless = new ReadableStream({
      pull(c) {
        read++;
        c.enqueue(new Uint8Array(1024));
      },
    });
    const request = new Request("https://venue.example/api/v2/me", {
      method: "PATCH",
      body: endless,
      duplex: "half",
      headers: { Authorization: `Venue key=${alice.device.id}, ts=${w.now}, sig=${"A".repeat(86)}` },
    } as RequestInit);
    expect((await w.accounts.handle(request)).status).toBe(400);
    expect(read).toBeLessThan(10);
  });
});

describe("devices", () => {
  it("are at most five, and a sixth login replaces the one that the person picks", async () => {
    const w = new World();
    const all = [];
    for (let i = 0; i < LIMITS.devices; i++) all.push(await w.person("Alice", "42"));
    const sixth = await newDevice();
    const code = await w.codeFor(sixth, "42");
    const full = await w.ask("POST", "/login/finish", { code }, sixth);
    expect(full).toMatchObject({ status: 429, body: { code: "QUOTA" } });
    expect(full.body.devices.map((d: { id: string }) => d.id)).toEqual(all.map((p) => p.device.id));
    expect((await w.ask("POST", "/login/finish", { code, replace: "k_nothing" }, sixth)).status).toBe(429);
    expect((await w.ask("POST", "/login/finish", { code, replace: all[2]!.device.id }, sixth)).status).toBe(200);
    expect((await all[2]!.ask("GET", "/me")).status).toBe(401);
    expect((await all[1]!.ask("GET", "/me")).body.devices.filter((d: { endedAt?: number }) => d.endedAt === undefined)).toHaveLength(5);
  });

  it("stay at most five when several log in at the same moment", async () => {
    const w = new World();
    for (let i = 0; i < LIMITS.devices - 1; i++) await w.person("Alice", "42");
    const [one, two] = [await newDevice(), await newDevice()];
    const [codeOne, codeTwo] = [await w.codeFor(one, "42"), await w.codeFor(two, "42")];
    w.justBefore("INSERT INTO devices", async () => expect((await w.ask("POST", "/login/finish", { code: codeTwo }, two)).status).toBe(200));
    expect((await w.ask("POST", "/login/finish", { code: codeOne }, one)).status).toBe(429);
    expect((await rows(w.db, sql("SELECT count(*) AS n FROM devices WHERE ended_at IS NULL")))[0]!.n).toBe(LIMITS.devices);
  });

  it("are confirmed by a device from before, with a statement that the others can check", async () => {
    const w = new World();
    const old = await w.person("Alice", "42");
    const fresh = await w.person("Alice", "42");
    const next = await w.person("Alice", "42");
    expect((await fresh.confirm(next.device.id)).body.code).toBe("NOT_ALLOWED");
    expect((await fresh.confirm(fresh.device.id)).body.code).toBe("NOT_ALLOWED");
    expect((await old.confirm(fresh.device.id)).status).toBe(200);
    const shown = (await next.ask("GET", "/me")).body.devices.find((d: { id: string }) => d.id === fresh.device.id);
    expect(shown.confirmed).toBe(true);
    expect(await openStatement(shown.confirmation, "device", old.device.sign)).toMatchObject({ key: fresh.device.id, owner: old.party });
    // A statement about another device or another account, of another kind, or by another key confirms nothing.
    const put = (type: string, fields: object, by = old) =>
      signStatement(by.device, type, { owner: old.party, key: next.device.id, ...fields }).then((s) => old.ask("PUT", `/devices/${next.device.id}/confirm`, s));
    for (const wrong of [put("device", { key: fresh.device.id }), put("device", { owner: "person_x" }), put("grant", {}), put("device", {}, fresh)]) {
      expect((await wrong).status).toBe(400);
    }
    const stranger = await w.person("Bob");
    expect((await old.confirm(stranger.device.id)).status).toBe(404);
  });

  it("are not confirmed by themselves while there are several", async () => {
    const w = new World();
    const [phone, laptop, thief] = [await w.person("Alice", "42"), await w.person("Alice", "42"), await w.person("Alice", "42")];
    const bob = await w.person("Bob");
    const conv = await w.friends(laptop, bob);
    expect((await thief.ask("DELETE", `/devices/${phone.device.id}`)).status).toBe(200);
    const devices = (await laptop.ask("GET", "/me")).body.devices.filter((d: { endedAt?: number }) => d.endedAt === undefined);
    expect(devices.map((d: { id: string; confirmed: boolean }) => [d.id, d.confirmed])).toEqual([
      [laptop.device.id, false],
      [thief.device.id, false],
    ]);
    // So the laptop need not seal a copy for it.
    const onlyBob = [{ id: bob.device.id, box: bob.device.box }];
    expect((await laptop.ask("POST", "/messages", await laptop.seal(conv, bob.party, onlyBob, { kind: "text", text: "x" }))).status).toBe(200);
    expect((await thief.confirm(laptop.device.id)).status).toBe(403);
    expect((await laptop.ask("DELETE", `/devices/${thief.device.id}`)).status).toBe(200);
    expect((await laptop.ask("GET", "/me")).body.devices.find((d: { id: string }) => d.id === laptop.device.id).confirmed).toBe(true);
  });

  it("end no earlier than the last message they sent", async () => {
    const { w, alice, bob, conv } = await twoFriends();
    const phone = await w.person("Alice", alice.subject);
    let at = 0;
    w.justBefore("UPDATE devices SET ended_at", async () => {
      w.now += 20;
      at = (await phone.write(conv, bob, "on its way")).body.at;
    });
    await alice.ask("DELETE", `/devices/${phone.device.id}`);
    const list = (await bob.ask("GET", `/conversations/${conv}/keys`)).body.parties.flatMap((p: { devices: object[] }) => p.devices);
    expect(at).toBe(w.now);
    expect(list.find((d: { id: string }) => d.id === phone.device.id).endedAt).toBeGreaterThanOrEqual(at);
  });

  it("can be removed, and the last one left needs nobody to confirm it", async () => {
    const w = new World();
    const lost = await w.person("Alice", "42");
    const fresh = await w.person("Alice", "42");
    expect((await fresh.ask("DELETE", `/devices/${lost.device.id}`)).status).toBe(200);
    expect((await lost.ask("GET", "/me")).status).toBe(401);
    const me = (await fresh.ask("GET", "/me")).body;
    expect(me.devices.find((d: { id: string }) => d.id === fresh.device.id).confirmed).toBe(true);
    const bob = await w.person("Bob");
    expect((await bob.ask("DELETE", `/devices/${fresh.device.id}`)).status).toBe(404);
    // The key of a removed device stays for 7 days: messages it signed have to be checked.
    expect(me.devices).toHaveLength(2);
    w.now += 7 * DAY + 1;
    await w.accounts.clean();
    expect((await fresh.ask("GET", "/me")).body.devices).toHaveLength(1);
  });
});

describe("contact cards and friend requests", () => {
  it("make two people friends without saying who someone is before that", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const card = await alice.card();
    // What Bob can ask about the card.
    expect((await bob.ask("GET", `/contacts/${card.id}`)).body).toEqual({ id: card.id, box: card.box });
    const sent = await bob.request(card, "一起学日语？");
    expect(Object.keys(sent.body).sort()).toEqual(["at", "id"]);

    const { requests } = (await alice.ask("GET", "/requests")).body;
    expect(requests).toHaveLength(1);
    const [r] = requests;
    expect(r.from).toMatchObject({ party: bob.party, name: "Bob", devices: [{ id: bob.device.id, sign: bob.device.sign }] });
    const reader = (await openCard(r.card as ContactCard, alice.device))!;
    const opened = await openMessage(r.message, reader, (h) => r.from.devices.find((d: { id: string }) => d.id === h.key)?.sign ?? null);
    expect(opened.ok && opened.content).toEqual({ kind: "request", text: "一起学日语？" });

    // Only the one it was sent to can answer it.
    expect((await bob.ask("POST", `/requests/${r.id}/accept`)).status).toBe(404);
    expect((await alice.ask("POST", `/requests/${r.id}/accept`)).body).toMatchObject({ party: bob.party, name: "Bob" });
    expect((await alice.ask("POST", `/requests/${r.id}/accept`)).status).toBe(404);
    expect((await alice.ask("GET", "/friends")).body.friends).toMatchObject([{ party: bob.party, name: "Bob" }]);
    expect((await bob.ask("GET", "/friends")).body.friends).toMatchObject([{ party: alice.party, name: "Alice" }]);
    expect((await alice.ask("GET", "/requests")).body.requests).toEqual([]);
  });

  it("end without a word when they are declined", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    await bob.connect();
    const { id } = (await bob.request(await alice.card(), "hi")).body;
    bob.news();
    expect((await alice.ask("POST", `/requests/${id}/decline`)).status).toBe(200);
    expect(bob.news()).toEqual([]);
    expect((await bob.ask("GET", "/friends")).body.friends).toEqual([]);
  });

  it("work for a day on the walk and a week by link, and a request can still be opened after that", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const [walk, link] = [await alice.card("walk"), await alice.card("link")];
    w.now += DAY - 1;
    await bob.request(walk, "in time");
    w.now += 2;
    expect((await bob.request(walk, "too late")).status).toBe(404);
    expect((await bob.ask("GET", `/contacts/${walk.id}`)).status).toBe(404);
    expect((await bob.ask("GET", `/contacts/${link.id}`)).status).toBe(200);
    await w.accounts.clean();
    const [r] = (await alice.ask("GET", "/requests")).body.requests;
    expect(await openCard(r.card, alice.device)).not.toBeNull();
    w.now += 7 * DAY;
    expect((await alice.ask("GET", "/requests")).body.requests).toEqual([]);
    expect((await alice.ask("POST", `/requests/${r.id}/accept`)).status).toBe(404);
    await w.accounts.clean();
    expect([await count(w.db, "cards"), await count(w.db, "requests")]).toEqual([0, 0]);
  });

  it("belong to who made them, also when they are over and deleted", async () => {
    const w = new World();
    const [alice, eve, bob] = [await w.person("Alice"), await w.person("Alice"), await w.person("Bob")];
    const link = await alice.card("link");
    await alice.ask("DELETE", `/contacts/${link.id}`);
    await w.accounts.clean();
    expect(await count(w.db, "cards")).toBe(0);
    // Eve has the link. She makes a card that looks the same to whoever follows it.
    const own = await newCard([eve.device]);
    const same = { ...own, ...link, kind: "link" };
    expect((await eve.ask("POST", "/contacts", same)).status).toBe(400);
    expect((await eve.ask("POST", "/contacts", { ...same, proof: undefined })).status).toBe(400);
    expect((await bob.ask("GET", `/contacts/${link.id}`)).status).toBe(404);
  });

  it("give the same answer when the same card is sent again", async () => {
    const w = new World();
    const alice = await w.person("Alice");
    const card = { ...(await newCard([alice.device])), kind: "walk" };
    const first = await alice.ask("POST", "/contacts", card);
    w.now += 1000;
    expect(await alice.ask("POST", "/contacts", card)).toEqual(first);
    expect(first.status).toBe(200);
  });

  it("do not tell the sender that a request was answered", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const card = await alice.card("link");
    const sealed = await bob.seal(card.id, card.id, [card], { kind: "request", text: "hi" } as never);
    const send = () => bob.ask("POST", "/requests", sealed);
    const first = await send();
    expect(first.status).toBe(200);
    w.now += 60_000;
    expect(await send()).toEqual(first);
    await alice.ask("POST", `/requests/${first.body.id}/decline`);
    const again = async () => {
      expect(await send()).toEqual(first);
      expect((await alice.ask("GET", "/requests")).body.requests).toEqual([]);
      expect((await alice.ask("POST", `/requests/${first.body.id}/accept`)).status).toBe(404);
    };
    await again();
    // The words are gone; what is left is that a request was there.
    expect(JSON.stringify(await rows(w.db, sql("SELECT head, box, sig FROM requests")))).toBe('[{"head":"","box":"","sig":""}]');
    await alice.ask("DELETE", `/contacts/${card.id}`);
    await w.accounts.clean();
    await again();
    w.now += 7 * DAY;
    await w.accounts.clean();
    expect([await count(w.db, "cards"), await count(w.db, "requests")]).toEqual([0, 0]);
  });

  it("carry no more than 80 characters can need", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const card = await alice.card();
    const send = async (text: string) => (await bob.ask("POST", "/requests", await bob.seal(card.id, card.id, [card], { kind: "request", text } as never))).status;
    for (const sign of ["a", "\u0001", "\u{1F680}", "\uD800", '"']) expect(await send(sign.repeat(80)), JSON.stringify(sign)).toBe(200);
    expect(await send("a".repeat(600))).toBe(400);
  });

  it("can be cancelled by the owner only", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const card = await alice.card("link");
    expect((await bob.ask("DELETE", `/contacts/${card.id}`)).status).toBe(404);
    expect((await alice.ask("DELETE", `/contacts/${card.id}`)).status).toBe(200);
    expect((await bob.request(card, "hi")).status).toBe(404);
  });

  it("are refused to oneself, under another name, and beyond 20 a day", async () => {
    const w = new World();
    const [alice, bob, eve] = [await w.person("Alice"), await w.person("Bob"), await w.person("Eve")];
    const card = await alice.card();
    expect((await alice.request(card, "me")).body.code).toBe("NOT_ALLOWED");
    const { id: _, ...asBob } = { id: 0, ...(await eve.seal(card.id, card.id, [card], { kind: "text", text: "x" })) };
    expect((await bob.ask("POST", "/requests", asBob)).status).toBe(400);
    const sent = await Promise.all(Array.from({ length: LIMITS.requestsPerDay + 5 }, () => bob.request(card, "hi")));
    expect(sent.filter((r) => r.status === 200)).toHaveLength(LIMITS.requestsPerDay);
    expect(sent.find((r) => r.status !== 200)!.body).toMatchObject({ code: "QUOTA", retryAfterMs: DAY - (w.now % DAY) });
    w.now += DAY;
    expect((await bob.request(await alice.card(), "hi")).status).toBe(200);
  });

  it("are not stored when the card was cancelled or the day used up after the server looked", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const card = await alice.card();
    w.justBefore("INSERT INTO requests", () => alice.ask("DELETE", `/contacts/${card.id}`));
    expect((await bob.request(card, "hi")).status).toBe(404);
    const next = await alice.card();
    w.justBefore("INSERT INTO requests", () =>
      rows(w.db, sql("INSERT INTO counters (account, day, requests) VALUES (?1, ?2, ?3)", bob.party, Math.floor(w.now / DAY), LIMITS.requestsPerDay)),
    );
    expect((await bob.request(next, "hi")).body.code).toBe("QUOTA");
    expect(await count(w.db, "requests")).toBe(0);
  });

  it("are at most 50 cards at once", async () => {
    const w = new World();
    const alice = await w.person("Alice");
    for (let i = 0; i < LIMITS.liveCards; i++) await alice.card();
    await expect(alice.card()).rejects.toThrow("QUOTA");
    w.now += DAY + 1;
    await alice.card();
  });
});

describe("private messages", () => {
  const pair = twoFriends;
  const inbox = async (p: Person, after = 0) => (await p.ask("GET", `/messages?after=${after}`)).body.messages as { seq: number; at: number; head: string; box: string; sig: string }[];
  const read = async (p: Person, m: { head: string; box: string; sig: string }, from: Person) => {
    const got = await openMessage(m, p.device, (h) => (h.from === from.party && h.key === from.device.id ? from.device.sign : null));
    return got.ok ? (got.content as { text: string }).text : got.why;
  };

  it("reach the friend, and the sender's other devices, and the server cannot read them", async () => {
    const { w, alice, bob, conv } = await pair();
    const phone = await w.person("Alice", alice.subject);
    const sent = await alice.write(conv, bob, "图书馆门口见");
    expect(sent).toMatchObject({ status: 200, body: { at: w.now } });
    for (const p of [bob, phone]) {
      const [m] = await inbox(p);
      expect(await read(p, m!, alice)).toBe("图书馆门口见");
    }
    expect(await inbox(bob, sent.body.seq)).toEqual([]);
    const all = JSON.stringify(await rows(w.db, sql("SELECT * FROM messages")));
    expect(all).not.toContain("图书馆");
    expect(all).not.toContain(toBase64Url(utf8("图书馆")).slice(0, 8));
  });

  it("have one conversation for two friends, also when both open it at once", async () => {
    const w = new World();
    const [alice, bob, eve] = [await w.person("Alice"), await w.person("Bob"), await w.person("Eve")];
    const { id } = (await bob.request(await alice.card(), "hi")).body;
    expect((await bob.ask("POST", "/conversations", { with: alice.party })).body.code).toBe("NOT_ALLOWED");
    await alice.ask("POST", `/requests/${id}/accept`);
    const opened = await Promise.all([alice, bob, alice, bob].map((p) => p.ask("POST", "/conversations", { with: p === alice ? bob.party : alice.party })));
    expect(new Set(opened.map((r) => r.body.id)).size).toBe(1);
    expect((await bob.ask("GET", "/conversations")).body.conversations).toEqual([{ id: opened[0]!.body.id, with: { party: alice.party, name: "Alice" }, createdAt: w.now }]);
    // Someone else sees nothing of it.
    const conv = opened[0]!.body.id;
    expect((await eve.ask("GET", `/conversations/${conv}/keys`)).status).toBe(404);
    const reader = { id: bob.device.id, box: bob.device.box };
    expect((await eve.ask("POST", "/messages", await eve.seal(conv, bob.party, [reader], { kind: "text", text: "x" }))).status).toBe(404);
  });

  it("are stored once when the same one is sent again", async () => {
    const { w, alice, bob, conv } = await pair();
    const sealed = await alice.seal(conv, bob.party, await alice.readers(conv), { kind: "text", text: "once" });
    const send = () => alice.ask("POST", "/messages", sealed);
    let meanwhile = null;
    w.justBefore("INSERT INTO messages", async () => {
      w.now += 1000;
      meanwhile = await send();
    });
    const first = await send();
    expect(first.status).toBe(200);
    expect(meanwhile).toEqual(first);
    w.now += 1000;
    expect(await send()).toEqual(first);
    expect(await inbox(bob)).toHaveLength(1);
    expect((await alice.ask("GET", "/me")).body.today.messages).toBe(1);
    // Someone else's id is no way to learn about it.
    expect((await bob.ask("POST", "/messages", sealed)).status).toBe(400);
  });

  it("are not stored when a device was added or removed, and the answer has the new list", async () => {
    const { w, alice, bob, conv } = await pair();
    const readers = await alice.readers(conv);
    const phone = await w.person("Bob", bob.subject);
    const stale = await alice.ask("POST", "/messages", await alice.seal(conv, bob.party, readers, { kind: "text", text: "x" }));
    expect(stale).toMatchObject({ status: 409, body: { code: "KEYS_CHANGED" } });
    const theirs = stale.body.parties.find((p: { party: string }) => p.party === bob.party);
    expect(theirs.devices.map((d: { id: string }) => d.id)).toEqual([bob.device.id, phone.device.id]);
    expect(await inbox(bob)).toEqual([]);
    expect((await alice.write(conv, bob, "x")).status).toBe(200);
    // A device that was removed does not get what comes after, and its key stays on the list with both times.
    const both = await alice.readers(conv);
    await bob.ask("DELETE", `/devices/${phone.device.id}`);
    expect((await alice.ask("POST", "/messages", await alice.seal(conv, bob.party, both, { kind: "text", text: "y" }))).body.code).toBe("KEYS_CHANGED");
    const list = (await alice.ask("GET", `/conversations/${conv}/keys`)).body.parties.flatMap((p: { devices: object[] }) => p.devices);
    expect(list.find((d: { id: string }) => d.id === phone.device.id)).toMatchObject({ addedAt: w.now, endedAt: w.now });
  });

  it("are not stored when something changed after the server looked", async () => {
    const { w, alice, bob, conv } = await pair();
    const during = async (run: () => Promise<unknown>) => {
      const sealed = await alice.seal(conv, bob.party, await alice.readers(conv), { kind: "text", text: "x" });
      w.justBefore("INSERT INTO messages", run);
      return (await alice.ask("POST", "/messages", sealed)).body.code;
    };
    const day = Math.floor(w.now / DAY);
    let phone: Person;
    expect(await during(async () => (phone = await w.person("Bob", bob.subject)))).toBe("KEYS_CHANGED");
    // One went and one came: as many as before, and not the same.
    expect(
      await during(async () => {
        await bob.ask("DELETE", `/devices/${phone.device.id}`);
        await w.person("Bob", bob.subject);
      }),
    ).toBe("KEYS_CHANGED");
    const use = (n: number) => rows(w.db, sql("INSERT INTO counters (account, day, messages) VALUES (?1, ?2, ?3) ON CONFLICT DO UPDATE SET messages = ?3", alice.party, day, n));
    expect(await during(() => use(LIMITS.messagesPerDay))).toBe("QUOTA");
    await use(0);
    expect(await during(() => bob.ask("DELETE", `/friends/${alice.party}`))).toBe("NOT_ALLOWED");
    expect(await count(w.db, "messages")).toBe(0);
  });

  it("need no copy for a device of one's own that is not confirmed yet, and then need one", async () => {
    const { w, alice, bob, conv } = await pair();
    const fresh = await w.person("Alice", alice.subject);
    const onlyBob = (await alice.readers(conv)).filter((r) => r.id === bob.device.id);
    const send = async () => (await alice.ask("POST", "/messages", await alice.seal(conv, bob.party, onlyBob, { kind: "text", text: "x" }))).status;
    expect(await send()).toBe(200);
    await alice.confirm(fresh.device.id);
    expect(await send()).toBe(409);
  });

  it("are never sealed for a key that no one in the conversation has", async () => {
    const { alice, bob, conv } = await pair();
    const extra = await newDevice();
    const sealed = await alice.seal(conv, bob.party, [...(await alice.readers(conv)), extra], { kind: "text", text: "x" });
    expect((await alice.ask("POST", "/messages", sealed)).body.code).toBe("KEYS_CHANGED");
  });

  it("say so when the friend is gone, or is signed in nowhere", async () => {
    const { alice, bob, conv } = await pair();
    const readers = await alice.readers(conv);
    await bob.ask("DELETE", `/devices/${bob.device.id}`);
    const nobody = await alice.ask("POST", "/messages", await alice.seal(conv, bob.party, readers, { kind: "text", text: "x" }));
    expect(nobody.body).toMatchObject({ code: "NOT_ALLOWED", message: expect.stringContaining("no device") });
    await alice.ask("DELETE", `/friends/${bob.party}`);
    const over = await alice.ask("POST", "/messages", await alice.seal(conv, bob.party, readers, { kind: "text", text: "x" }));
    expect(over.body).toMatchObject({ code: "NOT_ALLOWED", message: expect.stringContaining("friends") });
  });

  it("leave a former friend nothing to follow once the last one is deleted", async () => {
    const { w, alice, bob, conv } = await pair();
    await alice.write(conv, bob, "hello");
    await alice.ask("DELETE", `/friends/${bob.party}`);
    // Bob has a message that he may still have to check.
    expect((await bob.ask("GET", `/conversations/${conv}/keys`)).status).toBe(200);
    expect((await bob.ask("GET", "/conversations")).body.conversations).toHaveLength(1);
    w.now += 7 * DAY + 1;
    await alice.ask("PATCH", "/me", { name: "New name" });
    expect((await bob.ask("GET", `/conversations/${conv}/keys`)).status).toBe(404);
    expect((await bob.ask("GET", "/conversations")).body.conversations).toEqual([]);
  });

  it("go to one party in this version", async () => {
    const { alice, bob, conv } = await pair();
    const sealed = await alice.seal(conv, bob.party, await alice.readers(conv), { kind: "text", text: "x" });
    const head = toBase64Url(utf8(JSON.stringify({ v: "world-venue/2", ...parseHead(sealed.head)!, to: [bob.party, "person_x"] })));
    const sig = await signText(alice.device, `world-venue/2 message\n${head}.${sealed.box}`);
    expect((await alice.ask("POST", "/messages", { ...sealed, head, sig })).body.code).toBe("UNSUPPORTED_CAPABILITY");
  });

  it("are at most 500 a day for all of a person's devices, also when they come at once", async () => {
    const { w, alice, bob, conv } = await pair();
    await rows(w.db, sql("INSERT INTO counters (account, day, messages) VALUES (?1, ?2, ?3)", alice.party, Math.floor(w.now / DAY), LIMITS.messagesPerDay - 3));
    const readers = await alice.readers(conv);
    const sealed = await Promise.all(Array.from({ length: 8 }, () => alice.seal(conv, bob.party, readers, { kind: "text", text: "x" })));
    const sent = await Promise.all(sealed.map((m) => alice.ask("POST", "/messages", m)));
    expect(sent.filter((r) => r.status === 200)).toHaveLength(3);
    expect(sent.filter((r) => r.body.code === "QUOTA")).toHaveLength(5);
    expect(await inbox(bob)).toHaveLength(3);
    expect((await bob.write(conv, alice, "mine is my own")).status).toBe(200);
  });

  it("come in pages, in order", async () => {
    const { w, alice, bob, conv } = await pair();
    const one = await alice.seal(conv, bob.party, await alice.readers(conv), { kind: "text", text: "x" });
    for (let i = 0; i < LIMITS.page + 5; i++) {
      await rows(
        w.db,
        sql("INSERT INTO messages (id, conv, sender, at, withheld, head, box, sig) VALUES (?1, ?2, ?3, ?4, 0, ?5, ?6, ?7)", `m${i}`, conv, alice.party, w.now, one.head, one.box, one.sig),
      );
    }
    const page = (await bob.ask("GET", "/messages?after=0")).body;
    expect([page.messages.length, page.more]).toEqual([LIMITS.page, true]);
    const rest = (await bob.ask("GET", `/messages?after=${page.messages.at(-1).seq}`)).body;
    expect([rest.messages.length, rest.more]).toEqual([5, false]);
    for (const bad of ["-1", "x", "1.5"]) expect((await bob.ask("GET", `/messages?after=${bad}`)).status).toBe(400);
  });

  it("take the record of the conversation with them when the two are no longer friends", async () => {
    const { w, alice, bob, conv } = await pair();
    await alice.write(conv, bob, "Hello");
    const left = async () => (await w.accounts.clean(), count(w.db, "conversations"));
    expect(await left()).toBe(1);
    await alice.ask("DELETE", `/friends/${bob.party}`);
    expect(await left()).toBe(1);
    w.now += 7 * DAY + 1;
    expect(await left()).toBe(0);
    // Friends keep theirs without a message.
    const cleo = await w.person("Cleo");
    await w.friends(alice, cleo);
    expect(await left()).toBe(1);
  });

  it("are gone after 7 days, and a number is never given twice", async () => {
    const { w, alice, bob, conv } = await pair();
    const old = (await alice.write(conv, bob, "old")).body.seq;
    w.now += 3 * DAY;
    await alice.write(conv, bob, "newer");
    w.now += 4 * DAY + 1;
    // Not given out from the moment its time is over, also before the cleaning comes round.
    expect(await inbox(bob)).toHaveLength(1);
    await w.accounts.clean();
    expect(await count(w.db, "messages")).toBe(1);
    w.now += 7 * DAY;
    await w.accounts.clean();
    expect(await count(w.db, "messages")).toBe(0);
    expect((await alice.write(conv, bob, "after")).body.seq).toBeGreaterThan(old + 1);
  });

  it("are not given to a device that was added after them", async () => {
    const { w, alice, bob, conv } = await pair();
    await alice.write(conv, bob, "before");
    w.now += 1000;
    const phone = await w.person("Bob", bob.subject);
    expect(await inbox(phone)).toEqual([]);
    await alice.write(conv, bob, "after");
    expect(await inbox(phone)).toHaveLength(1);
    // Also not one from the same millisecond: what counts is which came first.
    w.now--;
    const tablet = await w.person("Bob", bob.subject);
    expect(await inbox(tablet)).toEqual([]);
  });

  it("are refused while the server has used up its own day", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const { w, alice } = await pair();
    const full: Db = {
      batch: () => Promise.reject(new Error("Your account has exceeded D1's free tier daily row write limit. Upgrade to a paid plan or wait until tomorrow (midnight UTC) to continue.")),
    };
    const busy = new World({ db: full });
    busy.now = w.now;
    expect(await busy.ask("GET", "/me", undefined, alice.device)).toMatchObject({ status: 503, body: { code: "BUSY", retryAfterMs: DAY - (w.now % DAY) } });
  });
});

describe("a block", () => {
  it("cannot be told from the outside", async () => {
    const w = new World();
    const [alice, bob, carol] = [await w.person("Alice"), await w.person("Bob"), await w.person("Carol")];
    const [withAlice, withCarol] = [await w.friends(alice, bob), await w.friends(carol, bob)];
    // Both are offline to Bob; one of them has blocked him.
    await alice.ask("POST", "/blocks", { party: bob.party });
    /** The answer without what is different for any two people. */
    const shape = (r: { status: number; body: unknown }, p: Person) =>
      JSON.parse(JSON.stringify(r).replaceAll(p.party, "P").replaceAll(p.name, "N").replaceAll(p.device.id, "K").replaceAll(p.device.sign, "S").replaceAll(p.device.box, "B").replace(/"(addedAt|createdAt|at)":\d+/g, '"$1":0'));
    const same = async (ask: (p: Person, conv: string) => Promise<{ status: number; body: { id?: string; seq?: number } }>) => {
      const [a, c] = [shape(await ask(alice, withAlice), alice), shape(await ask(carol, withCarol), carol)];
      for (const r of [a, c]) {
        if (r.body.id) r.body.id = "id";
        if (r.body.seq) r.body.seq = 1;
      }
      expect(a).toEqual(c);
      return a;
    };
    expect((await same((p, conv) => bob.write(conv, p, "hello"))).status).toBe(200);
    await same((_, conv) => bob.ask("GET", `/conversations/${conv}/keys`));
    await same((p) => bob.ask("POST", "/conversations", { with: p.party }));
    await same(async (p) => bob.request(await p.card(), "again"));
    const friends = (await bob.ask("GET", "/friends")).body.friends;
    expect(friends.map((f: object) => ({ ...f, party: "", name: "", since: 0 }))).toEqual(Array(2).fill({ party: "", name: "", since: 0, blocked: false, state: "offline" }));
    // A list of devices that is out of date is answered the same way too.
    for (const p of [alice, carol]) await w.person(p.name, p.subject);
    const stale = await same(async (p, conv) => {
      const r = await bob.ask("POST", "/messages", await bob.seal(conv, p.party, [{ id: p.device.id, box: p.device.box }], { kind: "text", text: "x" }));
      return { status: r.status, body: { code: r.body.code } as object };
    });
    expect(stale).toEqual({ status: 409, body: { code: "KEYS_CHANGED" } });

    // Alice gets none of it, and Bob's other device does.
    expect((await alice.ask("GET", "/messages")).body.messages).toEqual([]);
    expect((await alice.ask("GET", "/requests")).body.requests).toEqual([]);
    expect((await carol.ask("GET", "/messages")).body.messages).toHaveLength(1);
    expect((await bob.ask("GET", "/messages")).body.messages).toHaveLength(2);
  });

  it("makes the one who blocked look offline, at once and from then on", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const conv = await w.friends(alice, bob);
    await alice.connect();
    await bob.connect();
    const state = async () => (await bob.ask("GET", "/friends")).body.friends[0].state;
    expect(await state()).toBe("here");
    bob.news();
    await alice.ask("POST", "/blocks", { party: bob.party });
    expect(bob.news()).toEqual([{ type: "presence", party: alice.party, state: "offline" }]);
    expect(await state()).toBe("offline");
    await w.accounts.departed(alice.socket!);
    await alice.connect();
    expect(bob.news()).toEqual([]);
    // Nothing of what Bob sends shows on Alice's side, not even that something came.
    alice.news();
    await bob.write(conv, alice, "hello?");
    await bob.request(await alice.card(), "hello?");
    expect(alice.news()).toEqual([]);
    await alice.ask("DELETE", `/blocks/${bob.party}`);
    expect(bob.news()).toEqual([{ type: "presence", party: alice.party, state: "here" }]);
  });

  it("is not told by an 'offline' that nobody else would get", async () => {
    const { w, alice, bob } = await twoFriends();
    await bob.connect();
    bob.news();
    const block = () => alice.ask("POST", "/blocks", { party: bob.party });
    // Alice is not connected.
    await block();
    await block();
    await alice.ask("DELETE", `/blocks/${bob.party}`);
    expect(bob.news()).toEqual([]);
    await alice.connect();
    await block();
    await block();
    await w.accounts.departed(alice.socket!);
    expect(bob.news().map((n) => n.state)).toEqual(["here", "offline"]);
  });

  it("that comes while the person arrives leaves them offline", async () => {
    const { w, alice, bob } = await twoFriends();
    await bob.connect();
    bob.news();
    let block: Promise<unknown> | null = null;
    w.justAfter("SELECT f.friend FROM friends f", async () => {
      block = alice.ask("POST", "/blocks", { party: bob.party });
      await new Promise((r) => setTimeout(r, 20));
    });
    await alice.connect();
    await block;
    expect(["", "offline"]).toContain(bob.news().at(-1)?.state ?? "");
  });

  it("takes a waiting request away, and what was sent meanwhile does not come back", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const card = await alice.card();
    const { id } = (await bob.request(card, "hi")).body;
    expect((await alice.ask("POST", "/blocks", { party: bob.party })).status).toBe(200);
    expect((await alice.ask("GET", "/requests")).body.requests).toEqual([]);
    expect((await alice.ask("POST", `/requests/${id}/accept`)).status).toBe(404);
    expect((await alice.ask("GET", "/me")).body.blocks).toMatchObject([{ party: bob.party, name: "Bob" }]);
    await alice.ask("DELETE", `/blocks/${bob.party}`);
    expect((await alice.ask("GET", "/requests")).body.requests).toEqual([]);
    expect((await bob.request(card, "hi again")).status).toBe(200);
    expect((await alice.ask("GET", "/requests")).body.requests).toHaveLength(1);
  });
});

describe("a report", () => {
  it("shows the maintainer the chosen messages and proves who signed them", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const conv = await w.friends(alice, bob);
    await bob.write(conv, alice, "bad words");
    const [m] = (await alice.ask("GET", "/messages")).body.messages;
    const got = await openMessage(m, alice.device, () => bob.device.sign);
    if (!got.ok) throw new Error(got.why);
    const report = (messages: unknown[], party = bob.party) => alice.ask("POST", "/reports", { party, reason: "insult", messages });
    expect((await report([{ ...m, messageKey: got.messageKey }])).body.verified).toBe(true);
    const [kept] = await rows(w.db, sql("SELECT * FROM reports"));
    const [shown] = JSON.parse(kept!.messages as string);
    const opened = await openReported(shown, shown.messageKey, shown.sign);
    expect(opened.ok && opened.content).toEqual({ kind: "text", text: "bad words" });

    // What the maintainer sees in the terminal.
    const page = await showReports([kept as unknown as ReportRow]);
    for (const part of [alice.party, bob.party, "insult", "signed by the reported party", "bad words"]) expect(page).toContain(part);
    const changed = JSON.stringify([{ ...shown, sig: "A".repeat(86) }]);
    expect(await showReports([{ ...(kept as unknown as ReportRow), messages: changed, reason: "x\u001b[2J\u202ey" }])).toMatch(/reason: x\uFFFD\[2J\uFFFDy[^]*does not open: signature/);

    // A key that does not open it, words that Bob did not sign, and a message that he did not write.
    expect((await report([{ ...m, messageKey: toBase64Url(await sha256(utf8("x"))) }])).status).toBe(400);
    expect((await report([{ ...m, sig: "A".repeat(86), messageKey: got.messageKey }])).status).toBe(400);
    const own = await alice.seal(conv, bob.party, await alice.readers(conv), { kind: "text", text: "mine" });
    expect((await report([{ ...own, messageKey: got.messageKey }])).status).toBe(400);
    expect((await report([])).status).toBe(400);
  });

  it("stays when both accounts are gone, until 30 days after it was dealt with", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const conv = await w.friends(alice, bob);
    await bob.write(conv, alice, "bad words");
    const [m] = (await alice.ask("GET", "/messages")).body.messages;
    const got = await openMessage(m, alice.device, () => bob.device.sign);
    const send = () => alice.ask("POST", "/reports", { party: bob.party, reason: "insult", messages: [{ ...m, messageKey: got.ok && got.messageKey }] });
    await bob.ask("DELETE", `/devices/${bob.device.id}`);
    expect((await send()).body.verified).toBe(true);
    w.now += 7 * DAY + 1;
    await w.accounts.clean();
    // Bob's key is gone by now, so nobody can say that he signed it.
    expect((await send()).body.verified).toBe(false);
    await alice.ask("DELETE", "/me");
    await w.accounts.clean();
    expect(await count(w.db, "reports")).toBe(2);
    await rows(w.db, sql("UPDATE reports SET done_at = ?1", w.now));
    w.now += 30 * DAY;
    await w.accounts.clean();
    expect(await count(w.db, "reports")).toBe(0);
  });
});

describe("a request whose body comes late", () => {
  const late = async (minutes: number) => {
    const w = new World();
    const alice = await w.person("Alice");
    const patch = await w.askSlowly("PATCH", "/me", { name: "Alice L" }, alice.device);
    const device = await newDevice();
    const finish = await w.askSlowly("POST", "/login/finish", { code: await w.codeFor(device, "42"), name: "Bob" }, device);
    w.now += minutes * 60_000;
    return [await patch.send(), await finish.send()];
  };

  it("is taken within 5 minutes of its signature", async () => {
    expect((await late(4)).map((r) => r.status)).toEqual([200, 200]);
  });

  it("is refused after that, and so is a login whose code is over", async () => {
    expect((await late(6)).map((r) => r.body.code)).toEqual(["UNAUTHORIZED", "UNAUTHORIZED"]);
  });
});

describe("an account", () => {
  it("leaves nothing behind when it is deleted", async () => {
    const w = new World();
    const [alice, bob, carol] = [await w.person("Alice"), await w.person("Bob"), await w.person("Carol")];
    const conv = await w.friends(alice, bob);
    await alice.write(conv, bob, "from me");
    await bob.write(conv, alice, "to me");
    await alice.request(await carol.card(), "hi");
    await carol.request(await alice.card(), "hi");
    await alice.ask("POST", "/blocks", { party: carol.party });
    await bob.connect();
    await alice.connect();
    bob.news();
    const hash = (await rows(w.db, sql("SELECT sub_hash FROM accounts WHERE id = ?1", alice.party)))[0]!.sub_hash as string;
    expect((await alice.ask("DELETE", "/me")).status).toBe(200);

    // Every table there is, so that a new one cannot be forgotten here.
    const tables = await rows(w.db, sql("SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite_%'"));
    expect(tables.length).toBeGreaterThan(10);
    const midnight = Math.ceil(w.now / DAY) * DAY;
    const traces = async () => {
      const found: string[] = [];
      for (const { name } of tables) {
        const left = JSON.stringify(await rows(w.db, sql(`SELECT * FROM ${name}`)));
        for (const trace of [alice.party, alice.device.id, alice.device.sign, hash]) if (left.includes(trace)) found.push(`${name} ${trace}`);
      }
      return found;
    };
    // The login's hash alone, and nothing that says which account it had, until the day's limits start again.
    expect(await traces()).toEqual([`deleted ${hash}`]);
    expect(await rows(w.db, sql("SELECT * FROM deleted"))).toEqual([{ provider: "github", sub_hash: hash, until: midnight }]);
    expect(alice.socket!.closed).toBe(true);
    expect(w.live.online(alice.party)).toBe(false);
    expect(bob.news().map((n) => n.type)).toContain("friends");
    expect((await alice.ask("GET", "/me")).status).toBe(401);
    expect((await bob.ask("GET", "/friends")).body.friends).toEqual([]);
    w.now = midnight;
    await w.accounts.clean();
    expect(await traces()).toEqual([]);
    // The same login makes a new account, with nothing of the old one.
    const back = await w.person("Alice", alice.subject);
    expect(back.party).not.toBe(alice.party);
  });

  it("that was deleted is not made again on the same day, so the day's limits hold", async () => {
    const w = new World();
    const alice = await w.person("Alice", "42");
    const again = async (subject = "42", provider: "github" | "google" = "github") => {
      const device = await newDevice();
      return w.ask("POST", "/login/finish", { code: await w.codeFor(device, subject, provider), name: "Alice" }, device);
    };
    await alice.ask("DELETE", "/me");
    const refused = await again();
    expect(refused).toMatchObject({ status: 403, body: { code: "NOT_ALLOWED", retryAfterMs: DAY - (w.now % DAY) } });
    expect(refused.body.message).toContain("deleted today");
    expect(await count(w.db, "accounts")).toBe(0);
    // Nobody else is held: another person, or the same number at the other provider.
    expect((await again("43")).status).toBe(200);
    expect((await again("42", "google")).status).toBe(200);

    // To the last millisecond of the day, also when the cleaning runs. Then at once, also when it has not run.
    const midnight = Math.ceil(w.now / DAY) * DAY;
    w.now = midnight - 1;
    await w.accounts.clean();
    expect((await again()).body).toMatchObject({ code: "NOT_ALLOWED", retryAfterMs: 1 });
    // This moves the clock on by the last millisecond.
    const back = await w.person("Alice", "42");
    expect(w.now).toBe(midnight);
    // A second deletion, before the first one's row was cleaned away, holds for its own day.
    expect((await back.ask("DELETE", "/me")).status).toBe(200);
    expect((await again()).body).toMatchObject({ code: "NOT_ALLOWED", retryAfterMs: DAY - (w.now % DAY) });
  });

  it("is deleted on the day the request is complete, not on the day it was opened", async () => {
    const w = new World();
    const alice = await w.person("Alice", "42");
    const midnight = Math.ceil(w.now / DAY) * DAY;
    w.now = midnight - 1000;
    const slow = await w.askSlowly("DELETE", "/me", {}, alice.device);
    w.now = midnight + 1000;
    expect((await slow.send()).status).toBe(200);
    expect(await rows(w.db, sql("SELECT until FROM deleted"))).toEqual([{ until: midnight + DAY }]);
    await expect(w.person("Alice", "42")).rejects.toThrow("deleted today");
  });

  it("that is suspended can sign out", async () => {
    const w = new World();
    const bob = await w.person("Bob");
    await rows(w.db, sql("INSERT INTO suspended (provider, sub_hash, at) SELECT provider, sub_hash, ?2 FROM accounts WHERE id = ?1", bob.party, w.now));
    expect((await bob.ask("DELETE", `/devices/${bob.device.id}`)).status).toBe(200);
    expect((await bob.ask("GET", "/me")).status).toBe(401);
  });

  it("that is suspended can see and delete itself, and cannot come back", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const conv = await w.friends(alice, bob);
    const readers = await bob.readers(conv);
    await rows(w.db, sql("INSERT INTO suspended (provider, sub_hash, at) SELECT provider, sub_hash, ?2 FROM accounts WHERE id = ?1", bob.party, w.now));
    expect((await bob.ask("POST", "/messages", await bob.seal(conv, alice.party, readers, { kind: "text", text: "x" }))).body.code).toBe("NOT_ALLOWED");
    expect((await bob.ask("GET", "/friends")).body.code).toBe("NOT_ALLOWED");
    expect((await bob.ask("GET", "/me")).body.suspended).toBe(true);
    await expect(bob.connect()).rejects.toThrow("not let in");
    expect((await bob.ask("DELETE", "/me")).status).toBe(200);
    await expect(w.person("Bob", bob.subject)).rejects.toThrow("suspended");
  });
});

describe("live", () => {
  it("tells the person's other devices what this one did", async () => {
    const w = new World();
    const [phone, laptop, bob] = [await w.person("Alice", "42"), await w.person("Alice", "42"), await w.person("Bob")];
    await laptop.connect();
    laptop.news();
    const after = async (run: () => Promise<unknown>) => (await run(), laptop.news().map((n) => n.type));
    expect(await after(() => phone.ask("PATCH", "/me", { name: "Alice L" }))).toContain("me");
    let card = await phone.card("link");
    expect(laptop.news().map((n) => n.type)).toEqual(["me"]);
    const { id } = (await bob.request(card, "hi")).body;
    laptop.news();
    expect(await after(() => phone.ask("POST", `/requests/${id}/decline`))).toEqual(["request"]);
    expect(await after(() => phone.ask("DELETE", `/contacts/${card.id}`))).toEqual(["me"]);
    card = await phone.card("link");
    laptop.news();
    const next = (await bob.request(card, "hi")).body.id;
    laptop.news();
    expect((await after(() => phone.ask("POST", `/requests/${next}/accept`))).sort()).toEqual(["friends", "request"]);
    expect(await after(() => phone.ask("POST", "/blocks", { party: bob.party }))).toContain("me");
  });

  it("ends for a suspended account, at its next request or at the cleaning", async () => {
    const { w, alice, bob } = await twoFriends();
    const suspend = (p: Person) => rows(w.db, sql("INSERT INTO suspended (provider, sub_hash, at) SELECT provider, sub_hash, 1 FROM accounts WHERE id = ?1", p.party));
    await bob.connect();
    await alice.connect();
    bob.news();
    await suspend(alice);
    await alice.ask("GET", "/friends");
    expect([alice.socket!.closed, bob.news().map((n) => n.state)]).toEqual([true, ["offline"]]);
    await suspend(bob);
    await w.accounts.clean();
    expect(bob.socket!.closed).toBe(true);
  });

  it("keeps ten connections for a device, and closes the oldest for one more", async () => {
    const { alice, bob } = await twoFriends();
    await bob.connect();
    bob.news();
    const all = [];
    for (let i = 0; i <= LIMITS.connections; i++) {
      await alice.connect();
      all.push(alice.socket!);
    }
    expect(all.map((s) => s.closed)).toEqual([true, ...Array(LIMITS.connections).fill(false)]);
    expect(bob.news()).toHaveLength(1);
  });

  it("lets in a device that signs this connection's nonce, and no other", async () => {
    const w = new World();
    const alice = await w.person("Alice");
    const { nonce, text } = w.accounts.greeting();
    expect(JSON.parse(text)).toEqual({ type: "nonce", nonce });
    const at = "venue.example/api/v2/live";
    const answer = async (signed: string, key = alice.device.id) => JSON.stringify({ type: "connect", key, sig: await signText(alice.device, signed) });
    expect(await w.accounts.connect(await answer(connectText(at, "", nonce)), nonce, at)).toEqual({ account: alice.party, key: alice.device.id });
    expect(await w.accounts.connect(await answer(connectText(at, "", "another")), nonce, at)).toBeNull();
    expect(await w.accounts.connect(await answer(connectText("evil.example/api/v2/live", "", nonce)), nonce, at)).toBeNull();
    expect(await w.accounts.connect(await answer(connectText(at, "", nonce), (await newDevice()).id), nonce, at)).toBeNull();
    for (const bad of ["", "null", "[]", "{}", "ping"]) expect(await w.accounts.connect(bad, nonce, at), bad).toBeNull();
  });

  it("tells both sides what happened, and friends who is here", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    await alice.connect();
    expect(alice.news()).toEqual([{ type: "ready" }]);
    const { id } = (await bob.request(await alice.card(), "hi")).body;
    expect(alice.news()).toEqual([{ type: "request" }]);
    await bob.connect();
    // Not friends yet: Alice does not learn that Bob is here.
    expect(alice.news()).toEqual([]);
    bob.news();
    await alice.ask("POST", `/requests/${id}/accept`);
    expect(bob.news()).toEqual([{ type: "friends" }]);
    const conv = (await alice.ask("POST", "/conversations", { with: bob.party })).body.id;
    const phone = await w.person("Alice", alice.subject);
    expect(bob.news()).toEqual([{ type: "devices", party: alice.party }]);
    alice.news();
    const { seq } = (await phone.write(conv, bob, "hello")).body;
    // The sender's other device hears of it too.
    expect([alice.news(), bob.news()]).toEqual([[{ type: "message", seq }], [{ type: "message", seq }]]);
    await phone.connect();
    await w.accounts.departed(phone.socket!);
    // One of two devices came and went: Alice was here all the time.
    expect(bob.news()).toEqual([]);
    await w.accounts.departed(alice.socket!);
    expect(bob.news()).toEqual([{ type: "presence", party: alice.party, state: "offline" }]);
  });

  it("ends for a device that is removed", async () => {
    const w = new World();
    const [old, fresh] = [await w.person("Alice", "42"), await w.person("Alice", "42")];
    await old.connect();
    await fresh.connect();
    await fresh.ask("DELETE", `/devices/${old.device.id}`);
    expect([old.socket!.closed, fresh.socket!.closed]).toEqual([true, false]);
    expect(w.live.online(fresh.party)).toBe(true);
  });
});

describe("a contact card shown in a room", () => {
  it("is its owner's while it works, when a signed-in device of theirs signed for this connection", async () => {
    const w = new World();
    const [alice, bob] = [await w.person("Alice"), await w.person("Bob")];
    const card = (await alice.card()).id;
    const address = "venue.example/ws?world=uoa&room=main";
    const shows = async (who: Person, over: { nonce?: string; address?: string } = {}) =>
      w.accounts.ownsCard({
        card,
        key: who.device.id,
        sig: await signText(who.device, connectText(over.address ?? address, "", over.nonce ?? "nonce")),
        nonce: "nonce",
        address,
      });
    expect(await shows(alice)).toBe(true);
    expect(await shows(await w.person("Alice", alice.subject))).toBe(true);
    expect(await shows(bob)).toBe(false);
    expect(await shows(alice, { nonce: "another" })).toBe(false);
    expect(await shows(alice, { address: "venue.example/ws?world=uoa&room=quad" })).toBe(false);

    const suspended = "provider, sub_hash, 1 FROM accounts WHERE id = ?1";
    await rows(w.db, sql(`INSERT INTO suspended (provider, sub_hash, at) SELECT ${suspended}`, alice.party));
    expect(await shows(alice)).toBe(false);
    await rows(w.db, sql("DELETE FROM suspended"));
    w.now += DAY - 10;
    expect(await shows(alice)).toBe(true);
    w.now += 10;
    expect(await shows(alice)).toBe(false);
  });
});
