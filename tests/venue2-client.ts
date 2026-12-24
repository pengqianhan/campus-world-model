// A signed-in person as the tests of the accounts server use one, with stand-ins for Google and GitHub. The stand-ins
// check what the real ones check: the secret, the address to return to, PKCE, and that a code works once.
import { toBase64Url, sha256, utf8 } from "../src/shared/venue2/bytes.ts";
import { newCard } from "../src/shared/venue2/card.ts";
import { authorization, connectText, newDevice, signStatement, signText, type OwnDevice } from "../src/shared/venue2/device.ts";
import { sealMessage, type Content, type Reader, type SealedMessage } from "../src/shared/venue2/message.ts";
import { VenueAccounts, type AccountsOptions } from "../src/shared/venue2/server/accounts.ts";
import { LiveHub, type LiveSocket } from "../src/shared/venue2/server/live.ts";
import type { ProviderId } from "../src/shared/venue2/server/login.ts";
import { openLocalDb, type LocalDb } from "../scripts/venue/db.ts";

export const API = "https://venue.example/api/v2";
export const PAGE = "https://campusworldmodel.com/uoa/";
export const APPS = { google: { clientId: "google-app", clientSecret: "google-secret" }, github: { clientId: "github-app", clientSecret: "github-secret" } };

export interface Answer {
  status: number;
  /** Read field by field; a wrong shape fails the test that reads it. */
  body: any;
}

/** Google and GitHub, as far as a login meets them. */
export class Providers {
  private readonly codes = new Map<string, { provider: ProviderId; subject: string; challenge: string; redirect: string; nonce: string }>();
  readonly asked: string[] = [];
  /** Changes the claims of Google's next ID tokens. */
  claims: Record<string, unknown> = {};
  now: () => number = () => 0;

  /** The visitor says yes at the provider's page. Gives the address they are sent back to. */
  approve(authorize: string, subject: string): string {
    const url = new URL(authorize);
    const q = (k: string) => url.searchParams.get(k) ?? "";
    const provider: ProviderId = url.hostname === "accounts.google.com" ? "google" : "github";
    if (q("client_id") !== APPS[provider].clientId || q("code_challenge_method") !== "S256") throw new Error("the provider refuses this app");
    const code = `code-${this.codes.size}`;
    this.codes.set(code, { provider, subject, challenge: q("code_challenge"), redirect: q("redirect_uri"), nonce: q("nonce") });
    return `${q("redirect_uri")}?${new URLSearchParams({ code, state: q("state") })}`;
  }

  readonly fetch: typeof fetch = async (input, init) => {
    const url = String(input);
    this.asked.push(url);
    const headers = new Headers(init?.headers);
    if (url === "https://api.github.com/user") {
      const subject = /^Bearer token-(\d+)$/.exec(headers.get("Authorization") ?? "")?.[1];
      if (!subject || !headers.get("User-Agent")) return Response.json({ message: "Bad credentials" }, { status: 401 });
      return Response.json({ id: Number(subject), login: "someone", email: "someone@example.com", name: "Some One" });
    }
    const provider = url === "https://oauth2.googleapis.com/token" ? "google" : url === "https://github.com/login/oauth/access_token" ? "github" : null;
    const form = new URLSearchParams(String(init?.body));
    const grant = this.codes.get(form.get("code") ?? "");
    this.codes.delete(form.get("code") ?? "");
    const right =
      provider !== null &&
      grant?.provider === provider &&
      form.get("client_secret") === APPS[provider].clientSecret &&
      form.get("redirect_uri") === grant.redirect &&
      toBase64Url(await sha256(utf8(form.get("code_verifier") ?? ""))) === grant.challenge;
    if (!right) return Response.json({ error: "invalid_grant" }, { status: 400 });
    if (provider === "github") return Response.json({ access_token: `token-${grant.subject}`, token_type: "bearer", scope: "" });
    const claims = {
      iss: "https://accounts.google.com",
      aud: APPS.google.clientId,
      sub: grant.subject,
      nonce: grant.nonce,
      exp: this.now() / 1000 + 3600,
      email: "someone@example.com",
      ...this.claims,
    };
    return Response.json({ id_token: `e30.${toBase64Url(utf8(JSON.stringify(claims)))}.sig`, access_token: "unused" });
  };
}

/** A server on its own database, with a clock that the test moves. */
export class World {
  now = Date.UTC(2026, 11, 24, 3, 0, 0);
  readonly db: LocalDb;
  readonly live = new LiveHub();
  readonly providers = new Providers();
  readonly accounts: VenueAccounts;
  private people = 0;
  private meanwhile: { what: string; run: () => Promise<unknown>; after?: true } | null = null;

  constructor(options: Partial<AccountsOptions> = {}) {
    this.db = openLocalDb();
    this.providers.now = () => this.now;
    this.accounts = new VenueAccounts({
      db: {
        batch: async (statements) => {
          const now = this.meanwhile && statements.some((s) => s.sql.includes(this.meanwhile!.what)) ? this.meanwhile : null;
          if (now) this.meanwhile = null;
          if (now && !now.after) await now.run();
          const found = await this.db.batch(statements);
          if (now?.after) await now.run();
          return found;
        },
      },
      login: { secret: "a secret for the tests, 32 characters or more", apps: APPS, sites: ["https://campusworldmodel.com"] },
      live: this.live,
      now: () => this.now,
      fetch: this.providers.fetch,
      ...options,
    });
  }

  /**
   * Lets something else happen between what the server read and the write that has these words in it, once. Two requests
   * sent at once would meet there only now and then.
   */
  justBefore(what: string, run: () => Promise<unknown>): void {
    this.meanwhile = { what, run };
  }

  /** The same, between the answer of the database and what the server does with it. */
  justAfter(what: string, run: () => Promise<unknown>): void {
    this.meanwhile = { what, run, after: true };
  }

  async ask(method: string, path: string, body?: unknown, device?: OwnDevice, over: { ts?: number; ip?: string; host?: string } = {}): Promise<Answer> {
    const raw = body === undefined ? "" : JSON.stringify(body);
    const url = new URL(API + path);
    const headers = new Headers({ "Content-Type": "application/json" });
    if (device) headers.set("Authorization", await authorization(device, method, (over.host ?? url.host) + url.pathname + url.search, utf8(raw), over.ts ?? this.now));
    const response = await this.accounts.handle(new Request(url, { method, headers, ...(raw ? { body: raw } : {}) }), over.ip ?? `10.0.0.${this.people}`);
    const text = await response.text();
    return { status: response.status, body: text.startsWith("{") ? JSON.parse(text) : { text, location: response.headers.get("Location") } };
  }

  /** Opens a request now and holds its body back until `send`, as a slow or a cunning client can. */
  async askSlowly(method: string, path: string, body: unknown, device: OwnDevice): Promise<{ send: () => Promise<Answer> }> {
    const raw = utf8(JSON.stringify(body));
    const url = new URL(API + path);
    let arrive!: () => void;
    const stream = new ReadableStream<Uint8Array>({
      start: (c) => {
        arrive = () => (c.enqueue(raw), c.close());
      },
    });
    const headers = { Authorization: await authorization(device, method, url.host + url.pathname + url.search, raw, this.now) };
    const answer = this.accounts.handle(new Request(url, { method, headers, body: stream, duplex: "half" } as RequestInit), "10.0.1.1");
    // The server has taken the request up and waits for the body.
    await new Promise((resolve) => setTimeout(resolve, 5));
    return {
      send: async () => {
        arrive();
        const response = await answer;
        return { status: response.status, body: await response.json() };
      },
    };
  }

  /** Goes to the provider and back. Gives the one-time code that the page finds after its `#`. */
  async codeFor(device: OwnDevice, subject: string, provider: ProviderId = "github"): Promise<string> {
    const { sign, box } = device;
    const started = await this.ask("POST", "/login/start", { provider, sign, box, returnTo: PAGE });
    if (started.status !== 200) throw new Error(JSON.stringify(started));
    const back = new URL(this.providers.approve(started.body.url, subject));
    const answer = await this.ask("GET", back.pathname.replace("/api/v2", "") + back.search);
    const found = /#login=([\w-]+)$/.exec(answer.body.location ?? "");
    if (!found) throw new Error(JSON.stringify(answer));
    return found[1]!;
  }

  /** Signs a new device in. The same subject again is another device of the same person. */
  async person(name: string, subject = String(1000 + this.people)): Promise<Person> {
    this.people++;
    // No two devices are added at the same moment, so that their order is known.
    this.now++;
    const device = await newDevice();
    const done = await this.ask("POST", "/login/finish", { code: await this.codeFor(device, subject), name, label: "Test" }, device);
    if (done.status !== 200) throw new Error(JSON.stringify(done));
    return new Person(this, device, done.body.party, name, subject);
  }

  /** Two people who are friends, with the conversation they write in. */
  async friends(a: Person, b: Person): Promise<string> {
    const card = await a.card();
    const { id } = (await b.request(card, "hi")).body;
    await a.ask("POST", `/requests/${id}/accept`);
    return (await a.ask("POST", "/conversations", { with: b.party })).body.id;
  }
}

export class Person {
  readonly heard: { type: string; [key: string]: unknown }[] = [];
  socket: (LiveSocket & { closed: boolean }) | null = null;
  private readonly world: World;
  readonly device: OwnDevice;
  readonly party: string;
  readonly name: string;
  readonly subject: string;

  constructor(world: World, device: OwnDevice, party: string, name: string, subject: string) {
    this.world = world;
    this.device = device;
    this.party = party;
    this.name = name;
    this.subject = subject;
  }

  ask(method: string, path: string, body?: unknown): Promise<Answer> {
    return this.world.ask(method, path, body, this.device);
  }

  /** Makes a contact card for this device and gives what others see of it. */
  async card(kind: "walk" | "link" = "walk"): Promise<Reader> {
    const card = await newCard([this.device]);
    const made = await this.ask("POST", "/contacts", { ...card, kind });
    if (made.status !== 200) throw new Error(JSON.stringify(made));
    return { id: card.id, box: card.box };
  }

  async request(card: Reader, text: string): Promise<Answer> {
    const { id: _, ...sealed } = await sealMessage({
      device: this.device,
      from: this.party,
      conv: card.id,
      to: card.id,
      readers: [card],
      content: { kind: "request", text },
      now: this.world.now,
    });
    return this.ask("POST", "/requests", sealed);
  }

  /** Every device of the conversation except this one, as the server gives them now. */
  async readers(conv: string): Promise<Reader[]> {
    const { parties } = (await this.ask("GET", `/conversations/${conv}/keys`)).body;
    return parties.flatMap((p: { devices: (Reader & { endedAt?: number })[] }) => p.devices).filter((d: Reader & { endedAt?: number }) => d.endedAt === undefined && d.id !== this.device.id);
  }

  async seal(conv: string, to: string, readers: readonly Reader[], content: Content): Promise<SealedMessage> {
    const { id: _, ...sealed } = await sealMessage({ device: this.device, from: this.party, conv, to, readers, content, now: this.world.now });
    return sealed;
  }

  async write(conv: string, to: Person, text: string): Promise<Answer> {
    return this.ask("POST", "/messages", await this.seal(conv, to.party, await this.readers(conv), { kind: "text", text }));
  }

  async confirm(key: string): Promise<Answer> {
    return this.ask("PUT", `/devices/${key}/confirm`, await signStatement(this.device, "device", { id: "d_1", owner: this.party, key, at: this.world.now }));
  }

  /** Opens `/live`, as a host does it. */
  async connect(): Promise<void> {
    const { nonce } = this.world.accounts.greeting();
    const address = "venue.example/api/v2/live";
    const answer = JSON.stringify({ type: "connect", key: this.device.id, sig: await signText(this.device, connectText(address, "", nonce)) });
    const who = await this.world.accounts.connect(answer, nonce, address);
    if (!who) throw new Error("not let in");
    const socket = {
      ...who,
      closed: false,
      send: (text: string) => void this.heard.push(JSON.parse(text)),
      close: () => {
        socket.closed = true;
      },
    };
    this.socket = socket;
    await this.world.accounts.arrived(socket);
  }

  /** What was heard since the last call. */
  news(): { type: string; [key: string]: unknown }[] {
    return this.heard.splice(0);
  }
}
