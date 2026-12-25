// A person's browser for the tests: its storage, its clock, its connection and its open tabs, against the server's real
// code (tests/venue2-client.ts).
import { Api } from "../src/shared/venue2/client/api.ts";
import { finishLogin, loadSession, startLogin } from "../src/shared/venue2/client/login.ts";
import { Messenger, type LiveHandlers, type LiveLine } from "../src/shared/venue2/client/messenger.ts";
import { MemoryStore } from "../src/shared/venue2/client/store.ts";
import type { LiveSocket } from "../src/shared/venue2/server/live.ts";
import { PAGE, type World } from "./venue2-client.ts";

export const SERVER = "https://venue.example";

export class Browser {
  readonly store = new MemoryStore();
  readonly api: Api;
  /** The answers that get lost on the way, by what the request's address has in it. */
  lose: string | null = null;
  offline = false;
  /** Holds a request back on its way out, for as long as it wants. */
  slow: ((method: string, path: string) => Promise<void> | void) | null = null;
  /** Lets the server lie: it gets each answer with the request's address, and gives what the browser gets instead. */
  bend: ((path: string, answer: any) => unknown) | null = null;
  /** How often the messenger said that a view has to be drawn again. */
  changes = 0;
  skew = 0;
  messenger!: Messenger;
  /** The site's open tabs, each with a messenger over the same store. */
  readonly tabs: Messenger[] = [];
  private sockets: { socket: LiveSocket | null; on: LiveHandlers }[] = [];
  private readonly timers = new Set<{ run: () => void; ms: number }>();
  private readonly world: World;
  private readonly ip: string;

  constructor(world: World, ip: string) {
    this.world = world;
    this.ip = ip;
    this.api = new Api(SERVER, { fetch: this.fetch, now: () => world.now + this.skew });
  }

  readonly fetch: typeof fetch = async (input, init) => {
    if (this.offline) throw new TypeError("Failed to fetch");
    await this.slow?.(init?.method ?? "GET", new URL(String(input)).pathname.replace("/api/v2", ""));
    const answer = await this.world.accounts.handle(new Request(input as string, init), this.ip);
    if (this.lose && String(input).includes(this.lose)) {
      this.lose = null;
      throw new TypeError("Failed to fetch");
    }
    if (this.bend && answer.ok) return Response.json(await this.bend(new URL(String(input)).pathname.replace("/api/v2", ""), await answer.json()));
    return answer;
  };

  readonly openLive = (url: string, on: LiveHandlers): LiveLine => {
    const { nonce, text } = this.world.accounts.greeting();
    const entry: { socket: LiveSocket | null; on: LiveHandlers } = { socket: null, on };
    this.sockets.push(entry);
    const address = new URL(url).host + new URL(url).pathname;
    queueMicrotask(() => on.message(text));
    return {
      send: (said) => {
        if (said === "ping") return on.message("pong");
        void this.world.accounts.connect(said, nonce, address).then(async (who) => {
          if (!who) return on.close(4401);
          entry.socket = { ...who, send: (t) => on.message(t), close: () => on.close(4401) };
          await this.world.accounts.arrived(entry.socket);
        });
      },
      close: () => {
        if (entry.socket) void this.world.accounts.departed(entry.socket);
      },
    };
  };

  /** Goes to the provider and back. */
  async code(subject: string, name: string): Promise<string> {
    const url = await startLogin(this.api, this.store, { provider: "github", name, label: "Test", returnTo: PAGE });
    const back = new URL(this.world.providers.approve(url, subject));
    const answer = await this.fetch(back.href);
    return /#login=([\w-]+)$/.exec(answer.headers.get("Location")!)![1]!;
  }

  async signIn(subject: string, name: string): Promise<Messenger> {
    this.world.now++;
    await finishLogin(this.api, this.store, await this.code(subject, name));
    return this.load();
  }

  /** The page opens again with what is stored. */
  async load(): Promise<Messenger> {
    for (const old of this.tabs.splice(0)) old.stop();
    return this.tab();
  }

  /** Another tab of the site. */
  async tab(): Promise<Messenger> {
    const session = (await loadSession(this.store, SERVER))!;
    const mine = new Messenger({
      api: this.api,
      store: this.store,
      session,
      openLive: this.openLive,
      changed: () => void this.changes++,
      stored: (what) => queueMicrotask(() => this.tabs.forEach((t) => t !== mine && void t.told(what))),
      wait: (run, ms) => {
        const timer = { run, ms };
        this.timers.add(timer);
        return () => this.timers.delete(timer);
      },
    });
    this.messenger = mine;
    this.tabs.push(mine);
    await mine.open();
    mine.start();
    await until(() => mine.loaded || mine.ended);
    return mine;
  }

  /** The connection drops without a word. */
  drop(): void {
    const last = this.sockets.at(-1)!;
    if (last.socket) void this.world.accounts.departed(last.socket);
    last.on.close(1006);
  }

  /** Lets the time for the next try come. */
  runTimers(): void {
    for (const t of [...this.timers]) {
      this.timers.delete(t);
      t.run();
    }
  }
}

export async function until(check: () => boolean | Promise<boolean>): Promise<void> {
  for (let i = 0; i < 400; i++) {
    if (await check()) return;
    await new Promise((resolve) => setTimeout(resolve, 5));
  }
  throw new Error(`it did not happen: ${check}`);
}
