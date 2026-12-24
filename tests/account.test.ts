// The door to friends and private messages (src/app/account.ts): what of it is in the page before anyone signs in.
import { describe, expect, it, vi } from "vitest";

vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => {}, removeItem: () => {}, key: () => null, length: 0 });
vi.stubGlobal("window", { innerWidth: 1200, location: { hostname: "localhost", search: "" }, addEventListener: () => {} });

const account = await import("../src/app/account.ts");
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
    account.accountProviders.value = null;
    account.setSignedIn(true);
    expect(account.messagesOffered.value).toBe(true);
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
