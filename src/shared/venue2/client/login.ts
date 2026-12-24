// Signing in (docs/venue-protocol-v2.md, 4.1). The device's keys are made before the visitor leaves for Google or GitHub
// and are kept here meanwhile: only they can finish the login when the visitor comes back.
import { newDevice, type OwnDevice } from "../device.ts";
import type { Reader } from "../message.ts";
import type { ProviderId } from "../server/login.ts";
import { Api, ApiError } from "./api.ts";
import type { Store } from "./store.ts";

export interface Session {
  device: OwnDevice;
  party: string;
}

/** What the visitor was about to do when the login took them away. */
export interface Intent {
  /** Ask the owner of this contact card to be a friend: an id from the walk, or the whole card from a link. */
  card?: string | Reader;
  /** The name that owner had on the walk. */
  name?: string;
}

interface Started {
  device: OwnDevice;
  name: string;
  label: string;
  intent: Intent;
  /** By this device's own clock. */
  at: number;
  /** What came back from the provider. It is kept until the login ends, so that a reload does not lose it. */
  code?: string;
}

/** The provider's page and the way back take minutes at most: the server's own seal on them ends after 10. */
const STARTED_MS = 60 * 60_000;
const HOSTS: Record<ProviderId, string> = { google: "accounts.google.com", github: "github.com" };

const startedKey = (server: string) => `started|${server}`;
const sessionKey = (server: string) => `session|${server}`;

export function loadSession(store: Store, server: string): Promise<Session | undefined> {
  return store.get<Session>(sessionKey(server));
}

export function endSession(store: Store, server: string): Promise<void> {
  return store.put({ [sessionKey(server)]: undefined });
}

/** Gives the provider's address to send the visitor to. */
export async function startLogin(
  api: Api,
  store: Store,
  input: { provider: ProviderId; name: string; label: string; returnTo: string; intent?: Intent },
): Promise<string> {
  const device = await newDevice();
  const { url } = await api.call<{ url: string }>("POST", "/login/start", {
    provider: input.provider,
    sign: device.sign,
    box: device.box,
    returnTo: input.returnTo,
  });
  // The server names the address, and a visitor can name the server.
  if (!URL.canParse(url) || new URL(url).protocol !== "https:" || new URL(url).host !== HOSTS[input.provider]) {
    throw new ApiError("INVALID_MESSAGE", "The server did not name the provider's own page.");
  }
  const started: Started = { device, name: input.name, label: input.label, intent: input.intent ?? {}, at: api.ownNow() };
  await store.put({ [startedKey(api.server)]: started });
  return url;
}

async function started(api: Api, store: Store): Promise<Started | undefined> {
  const found = await store.get<Started>(startedKey(api.server));
  return found && api.ownNow() - found.at < STARTED_MS ? found : undefined;
}

/** The login that this browser started and has not finished. */
export async function startedLogin(api: Api, store: Store): Promise<{ intent: Intent; name: string } | undefined> {
  const found = await started(api, store);
  return found && { intent: found.intent, name: found.name };
}

/** The code of a login that came back, when the page went away before the login ended. */
export async function interruptedLogin(api: Api, store: Store): Promise<string | undefined> {
  return (await started(api, store))?.code;
}

/**
 * Signs this device in with the code that came back. Throws UNAUTHORIZED when this browser did not start a login: the
 * code is somebody else's. `replace` names the device that goes when the account has five.
 */
export async function finishLogin(
  api: Api,
  store: Store,
  code: string,
  change: { name?: string; replace?: string } = {},
): Promise<{ session: Session; intent: Intent }> {
  const login = await started(api, store);
  if (!login) throw new ApiError("UNAUTHORIZED", "This browser did not start this login.");
  const { device, label, intent } = login;
  await store.put({ [startedKey(api.server)]: { ...login, code } });
  const body = { code, name: change.name ?? login.name, label, ...(change.replace ? { replace: change.replace } : {}) };
  const send = () => api.call<{ party: string }>("POST", "/login/finish", body, device);
  // The answer can be lost on the way. The same request gets it again.
  const done = await send().catch(async (error: unknown) => {
    if (error instanceof ApiError && error.code === "OFFLINE") return send();
    // Somebody else's code, which a link can bring here: the login that this browser started waits on for its own.
    if (error instanceof ApiError && error.code === "UNAUTHORIZED") {
      await store.put({ [startedKey(api.server)]: { ...login, code: login.code === code ? undefined : login.code } });
    }
    throw error;
  });
  const session: Session = { device, party: done.party };
  await store.put({ [sessionKey(api.server)]: session, [startedKey(api.server)]: undefined });
  return { session, intent };
}

export function dropLogin(store: Store, server: string): Promise<void> {
  return store.put({ [startedKey(server)]: undefined });
}
