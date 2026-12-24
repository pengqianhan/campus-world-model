// The state of the Messages tab (src/app/messages.ts) around the login: what the page says after signing out, and what a
// reload or somebody else's link in the middle of a login does.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { inviteHash, parseInvite } from "../src/shared/venue2/card.ts";
import { type MemoryStore } from "../src/shared/venue2/client/store.ts";
import { Browser, SERVER, until } from "./venue2-browser.ts";
import { World } from "./venue2-client.ts";

const world = new World();
// The page reads the real clock.
world.now = Date.now();
const visitor = new Browser(world, "10.1.0.1");
const store: MemoryStore = visitor.store;

const assign = vi.fn();
vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 });
vi.stubGlobal("window", { innerWidth: 1200, location: { hostname: "localhost", search: "" }, addEventListener: () => {} });
vi.stubGlobal("location", { origin: "https://campusworldmodel.com", pathname: "/uoa/", search: "", hash: "", assign });
vi.stubGlobal("fetch", visitor.fetch);
vi.stubGlobal(
  "WebSocket",
  class {
    static readonly OPEN = 1;
    readonly readyState = 1;
    private readonly on = new Map<string, (e: object) => void>();
    private readonly line;
    constructor(url: string) {
      this.line = visitor.openLive(url, { message: (data) => this.on.get("message")?.({ data }), close: (code) => this.on.get("close")?.({ code }) });
    }
    addEventListener(name: string, f: (e: object) => void): void {
      this.on.set(name, f);
    }
    send(text: string): void {
      this.line.send(text);
    }
    close(): void {
      this.line.close();
    }
  },
);
vi.mock("../src/app/accountStore.ts", () => ({ openStore: async () => store }));

const account = await import("../src/app/account.ts");
account.accountServer.value = SERVER;
const page = await import("../src/app/messages.ts");

/** To the provider and back. Gives the code in the address. */
async function login(name: string): Promise<string> {
  await page.signIn("github", name);
  const back = await visitor.fetch(world.providers.approve(assign.mock.lastCall![0], "77"));
  return /#login=([\w-]+)$/.exec(back.headers.get("Location")!)![1]!;
}

describe("the page around a login", () => {
  beforeAll(() => vi.waitFor(() => expect(page.stage.value.at).toBe("out")));

  it("says after signing out that everything is deleted, and nothing of an earlier login", async () => {
    await page.arrive({ code: await login("Cleo") });
    const bob = await new Browser(world, "10.1.0.2").signIn("2", "Bob");
    await bob.requestFriend(parseInvite(inviteHash(await page.mine()!.makeCard("link")))!, "Hi");
    await until(() => page.mine()!.requests.length === 1);
    await page.mine()!.accept(page.mine()!.requests[0]!.id);
    await page.sendTo(bob.party, { kind: "text", text: "Secret" }, () => {});
    // The server's notice that this device is signed out is here before its answer.
    vi.stubGlobal("fetch", async (...a: Parameters<typeof fetch>) => {
      const answer = await visitor.fetch(...a);
      if (a[1]?.method === "DELETE") await vi.waitFor(() => expect(page.stage.value.at).toBe("out"));
      return answer;
    });
    await page.signOut();
    vi.stubGlobal("fetch", visitor.fetch);
    expect(page.stage.value).toMatchObject({ at: "out", problem: expect.stringContaining("deleted") });
    expect([page.leftBehind.value, await store.list("")]).toEqual([false, []]);
  });

  it("goes on with a login that a reload interrupted", async () => {
    const code = await login("Cleo");
    const { fetch } = visitor;
    // The server signs the device in, and the answer never reaches the page.
    vi.stubGlobal("fetch", async (...a: Parameters<typeof fetch>) => (await fetch(...a), new Promise(() => {})));
    page.restart();
    await vi.waitFor(() => expect(page.stage.value.at).toBe("out"));
    void page.arrive({ code });
    await vi.waitFor(async () => expect((await store.list<{ code?: string }>("")).some((x) => x.code === code)).toBe(true));
    vi.stubGlobal("fetch", fetch);
    page.restart();
    await vi.waitFor(() => expect(page.stage.value.at).toBe("in"));
    await until(() => page.mine()!.loaded);
    expect(page.mine()!.me!.devices.filter((d) => d.endedAt === undefined)).toHaveLength(1);
    await page.signOut();
  });

  it("does not end a login that is on its way because of a link with another code", async () => {
    const code = await login("Cleo");
    await page.arrive({ code: "x" });
    expect(page.stage.value.at).toBe("out");
    await page.arrive({ code });
    expect(page.stage.value.at).toBe("in");
  });
});
