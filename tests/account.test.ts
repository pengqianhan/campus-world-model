// The door to friends and private messages (src/app/account.ts): what of it is in the page before anyone signs in.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const kept = new Map<string, string>();
vi.stubGlobal("localStorage", {
  getItem: (key: string) => kept.get(key) ?? null,
  setItem: (key: string, value: string) => void kept.set(key, value),
  removeItem: (key: string) => void kept.delete(key),
  key: () => null,
  length: 0,
});
vi.stubGlobal("window", { innerWidth: 1200, location: { hostname: "localhost", search: "" }, addEventListener: () => {} });
// Somebody comes back from a login.
const code = "c".repeat(43);
vi.stubGlobal("location", { hash: `#login=${code}`, pathname: "/uoa/", search: "?walk=1", origin: "https://campusworldmodel.com" });
const replaceState = vi.fn();
vi.stubGlobal("history", { replaceState });
let health: unknown;
const asked = vi.fn(async () => Response.json(health));
vi.stubGlobal("fetch", asked);

const ui = { arrive: vi.fn(), walkContact: vi.fn(async () => ({ card: "a_card", key: "k", sign: async () => "" })), restart: vi.fn() };
// The first try to fetch the messages' code fails.
let tries = 0;
vi.mock("../src/ui/Messages.tsx", () => {
  if (tries++ === 0) throw new Error("Failed to fetch dynamically imported module");
  return ui;
});
let walkContact: () => Promise<unknown>;
vi.mock("../src/app/venue.ts", async (real) => ({ ...(await real<object>()), setWalkContact: (f: typeof walkContact) => (walkContact = f) }));

const account = await import("../src/app/account.ts");
const social = await import("../src/app/social.ts");
const { deviceLabel } = await import("../src/app/messages.ts");

describe("the server that the accounts are on", () => {
  it.each([
    ["https://venue.example.com", "https://venue.example.com"],
    ["wss://venue.example.com/ws", "https://venue.example.com"],
    ["ws://localhost:8787", "http://localhost:8787"],
    ["localhost:8787", "http://localhost:8787"],
    ["https://venue.example.com:8443/base", "https://venue.example.com:8443"],
    ["", ""],
    ["https://", ""],
  ])("of %s is %s", (url, origin) => expect(account.serverOrigin(url)).toBe(origin));
});

describe("the Messages tab", () => {
  it("shows only where the server has a login, or for who is signed in", () => {
    expect(account.messagesOffered.value).toBe(false);
    account.accountProviders.value = [];
    expect(account.messagesOffered.value).toBe(false);
    account.accountProviders.value = ["github"];
    expect(account.messagesOffered.value).toBe(true);
    account.accountProviders.value = undefined;
    account.setSignedIn(true);
    expect(account.messagesOffered.value).toBe(true);
    account.setSignedIn(false);
  });
});

describe("a page that starts", () => {
  it("takes the login's code out of the address, and gives it to the messages", async () => {
    account.startAccount();
    expect(replaceState).toHaveBeenCalledWith(null, "", "/uoa/?walk=1");
    await expect(account.loadMessages()).rejects.toThrow();
    expect(ui.arrive).not.toHaveBeenCalled();
    // The visitor opens the tab again, and the code is not lost.
    await account.loadMessages();
    expect(ui.arrive.mock.calls).toEqual([[{ code }]]);
  });

  it("offers no login of a server that speaks another version", async () => {
    social.sidebarOpen.value = false;
    for (const [protocol, offered] of [["world-venue/1", []], ["world-venue/2", ["github"]]] as const) {
      health = { protocol, accounts: ["github"] };
      account.accountServer.value = `https://${protocol.at(-1)}.example`;
      social.sidebarOpen.value = true;
      expect(account.accountProviders.value).toBeUndefined();
      await vi.waitFor(() => expect(account.accountProviders.value).toEqual(offered));
      social.sidebarOpen.value = false;
    }
  });

  it("says that the server gave no answer only when it gave none", async () => {
    account.accountServer.value = "https://silent.example";
    asked.mockRejectedValueOnce(new TypeError("Failed to fetch"));
    social.sidebarOpen.value = true;
    expect(account.accountProviders.value).toBeUndefined();
    await vi.waitFor(() => expect(account.accountProviders.value).toBeNull());
    social.sidebarOpen.value = false;
  });

  it("follows the visitor to another server while the first is still connecting", async () => {
    const venue = await import("../src/app/venue.ts");
    venue.venueUrl.value = "https://one.example";
    venue.venueStatus.value = "connecting";
    expect(account.accountServer.value).toBe("https://one.example");
    venue.venueUrl.value = "https://two.example";
    venue.venueStatus.value = "connected";
    expect(account.accountServer.value).toBe("https://two.example");
    venue.venueUrl.value = "https://three.example";
    await walkContact();
    expect(account.accountServer.value).toBe("https://three.example");
    venue.venueStatus.value = "disconnected";
  });

  describe("a walk that waits for its contact card", () => {
    // A hundredth of the time, so that nobody waits 5 seconds here.
    const real = globalThis.setTimeout;
    beforeEach(() => {
      vi.stubGlobal("setTimeout", (f: (...a: unknown[]) => void, ms = 0, ...a: unknown[]) => real(f, ms / 100, ...a));
      account.setSignedIn(true);
    });
    afterEach(() => {
      vi.stubGlobal("setTimeout", real);
      account.setSignedIn(false);
    });

    it("has the card that came while the page stood still", async () => {
      let asked = false;
      ui.walkContact.mockImplementationOnce(async () => {
        asked = true;
        for (let turn = 0; turn < 3; turn++) await new Promise((resolve) => real(resolve, 1));
        return { card: "a_card", key: "k", sign: async () => "" };
      });
      const waiting = walkContact();
      while (!asked) await Promise.resolve();
      await new Promise((resolve) => real(resolve, 0));
      // Drawing the walk for the first time can take a slow computer longer than the whole wait.
      for (const end = performance.now() + 100; performance.now() < end; );
      expect(await waiting).toMatchObject({ card: "a_card" });
    });

    it("goes on without one when the server does not answer", async () => {
      ui.walkContact.mockImplementationOnce(() => new Promise(() => {}));
      expect(await walkContact()).toBeNull();
    });
  });

  it("gives a walk a contact card only for who is signed in and has not switched it off", async () => {
    expect(await walkContact()).toBeNull();
    account.setSignedIn(true);
    expect(await walkContact()).toMatchObject({ card: "a_card" });
    account.setWalkCardOn(false);
    expect(await walkContact()).toBeNull();
    account.setWalkCardOn(true);
    expect(await walkContact()).toMatchObject({ card: "a_card" });
    account.setSignedIn(false);
  });
});

describe("a device's label", () => {
  it.each([
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36", "Chrome on Windows"],
    ["Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Safari/537.36 Edg/140.0.0.0", "Edge on Windows"],
    ["Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1", "Safari on iPhone"],
    ["Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/140.0.0.0 Mobile Safari/537.36", "Chrome on Android"],
    ["Mozilla/5.0 (X11; Linux x86_64; rv:140.0) Gecko/20100101 Firefox/140.0", "Firefox on Linux"],
    ["something else", "Browser"],
  ])("%s", (agent, label) => expect(deviceLabel(agent)).toBe(label));
});
