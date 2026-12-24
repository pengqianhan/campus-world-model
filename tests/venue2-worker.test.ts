import { afterEach, describe, expect, it, vi } from "vitest";
import worker, { VenueAccountsDO, VenueRoomDO } from "../cloudflare/venue-worker/src/index.ts";
import type { DurableObjectState, ExecutionContext, VenueWorkerEnv } from "../cloudflare/venue-worker/src/cf-types.d.ts";
import { openLocalDb } from "../scripts/venue/db.ts";
import { newId } from "../src/shared/venue2/bytes.ts";
import { connectText, newDevice, signText } from "../src/shared/venue2/device.ts";
import { sql } from "../src/shared/venue2/server/db.ts";
import { VENUE_PROTOCOL } from "../src/shared/venue.ts";

// What a deployment from `main` does before the maintainer has made the database and registered the logins, and how the
// Worker's objects reach each other. The rest needs Cloudflare's runtime.
const SET: Partial<VenueWorkerEnv> = {
  DB: { prepare: () => expect.fail("asked the database"), batch: () => expect.fail("asked the database") },
  VENUE_SECRET: "a secret for the tests, 32 characters or more",
  GITHUB_CLIENT_ID: "app",
  GITHUB_CLIENT_SECRET: "app-secret",
};

function envWith(settings: Partial<VenueWorkerEnv>): { env: VenueWorkerEnv; reached: string[] } {
  const reached: string[] = [];
  const namespace = (name: string) => ({
    idFromName: (id: string) => ({ toString: () => id }),
    get: (id: object) => ({
      fetch: async (request: Request) => {
        reached.push(`${name} ${id} ${new URL(request.url).pathname}`);
        return new Response("there");
      },
    }),
  });
  return { env: { VENUE_ROOM: namespace("room"), VENUE_ACCOUNTS: namespace("accounts"), ...settings } as unknown as VenueWorkerEnv, reached };
}

const ask = (env: VenueWorkerEnv, path: string, method = "GET") => worker.fetch(new Request(`https://venue.example${path}`, { method }), env, {} as ExecutionContext);

afterEach(() => vi.unstubAllGlobals());

describe("the Worker", () => {
  it("offers accounts only when everything they need is set, and the rooms work either way", async () => {
    const without = (key: keyof VenueWorkerEnv) => ({ ...SET, [key]: undefined });
    for (const settings of [{}, without("DB"), without("VENUE_SECRET"), without("GITHUB_CLIENT_ID"), without("GITHUB_CLIENT_SECRET"), { ...SET, VENUE_SECRET: "short" }]) {
      const { env, reached } = envWith(settings);
      const answer = await ask(env, "/api/v2/me");
      expect([answer.status, ((await answer.json()) as { code: string }).code]).toEqual([501, "UNSUPPORTED_CAPABILITY"]);
      expect(await (await ask(env, "/health")).json()).toMatchObject({ protocol: VENUE_PROTOCOL, accounts: [] });
      expect(reached).toEqual([]);
      await ask(env, "/api/v2/worlds/uoa/quad/observe");
      await ask(env, "/ws?world=vuw");
      expect(reached).toEqual(["room uoa:quad /api/v2/worlds/uoa/quad/observe", "room vuw:main /ws"]);
    }
    const { env, reached } = envWith(SET);
    expect(await (await ask(env, "/health")).json()).toMatchObject({ accounts: ["github"] });
    for (const path of ["/api/v2/me", "/api/v2/worlds/uoa/main/observe", "/api/v2/worlds"]) await ask(env, path);
    expect(reached).toEqual(["accounts accounts /api/v2/me", "room uoa:main /api/v2/worlds/uoa/main/observe", "accounts accounts /api/v2/worlds"]);
  });

  it("brings nobody to version 1, nor to the address where a room asks the accounts", async () => {
    const { env, reached } = envWith(SET);
    for (const path of ["/api/v1/worlds/uoa/main/observe", "/api/v1/rooms/uoa/main/join"]) expect((await ask(env, path)).status).toBe(410);
    for (const path of ["/owns-card", "//owns-card", "/api/v2/../../owns-card", "/api/v2/%2e%2e/%2e%2e/owns-card"]) {
      expect([path, (await ask(env, path, "POST")).status]).toEqual([path, 404]);
    }
    expect(reached).toEqual([]);
  });

  it("lets a page of another origin use every method of /api/v2", async () => {
    const { env, reached } = envWith(SET);
    const answer = await ask(env, "/api/v2/me", "OPTIONS");
    expect(reached).toEqual([]);
    expect(answer.status).toBe(204);
    expect(answer.headers.get("Access-Control-Allow-Origin")).toBe("*");
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) expect(answer.headers.get("Access-Control-Allow-Methods")).toContain(method);
  });

  it("has a room ask the accounts whose contact card it is", async () => {
    // As much of the runtime as the two objects touch.
    const said: { type: string; code?: string; nonce?: string; self?: { contact?: string } }[] = [];
    let receive!: (event: { data: string }) => void;
    const inRoom = {
      accept: () => {},
      send: (text: string) => void said.push(JSON.parse(text)),
      close: () => {},
      addEventListener: (type: string, listener: typeof receive) => {
        if (type === "message") receive = listener;
      },
    };
    vi.stubGlobal("WebSocketPair", function () {
      return { 0: {}, 1: inRoom };
    });
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
    const PlatformResponse = Response;
    vi.stubGlobal("Response", function (body: BodyInit | null, init?: ResponseInit) {
      return new PlatformResponse(body, init?.status === 101 ? {} : init);
    });

    const local = openLocalDb();
    const state = { setWebSocketAutoResponse: () => {}, getWebSockets: () => [], storage: { getAlarm: async () => 1 } } as unknown as DurableObjectState;
    const env = {
      ...SET,
      DB: {
        prepare: (text: string) => ({ bind: (...params: (string | number | null)[]) => ({ sql: text, params }) }),
        batch: async (statements: { sql: string; params: (string | number | null)[] }[]) => (await local.batch(statements)).map((results) => ({ results })),
      },
    } as unknown as VenueWorkerEnv;
    const accounts = new VenueAccountsDO(state, env);
    env.VENUE_ACCOUNTS = { idFromName: (name) => ({ toString: () => name }), get: () => ({ fetch: (input, init) => accounts.fetch(new Request(input, init)) }) };

    const [mine, others] = [newId("a"), newId("a")];
    const device = await newDevice();
    const party = newId("person");
    const later = Date.now() + 60_000;
    await local.batch([
      sql("INSERT INTO accounts (id, provider, sub_hash, name, created_at) VALUES (?1, 'github', 'x', 'Mia', 0), ('person_other', 'github', 'y', 'Kai', 0)", party),
      sql("INSERT INTO devices (key, account, sign, box, label, added_at, after_seq, confirmed) VALUES (?1, ?2, ?3, ?4, '', 0, 0, 1)", device.id, party, device.sign, device.box),
      sql("INSERT INTO cards (id, account, kind, box, sealed, created_at, expires_at) VALUES (?1, ?2, 'walk', 'b', '[]', 0, ?4), (?3, 'person_other', 'walk', 'b', '[]', 0, ?4)", mine, party, others, later),
    ]);

    const address = "venue.example/ws?world=uoa&room=main";
    const room = new VenueRoomDO(state, env);
    await room.fetch(new Request(`https://${address}`, { headers: { Upgrade: "websocket" } }));
    const show = async (contact: string) => {
      said.length = 0;
      receive({ data: JSON.stringify({ type: "join", protocol: VENUE_PROTOCOL, name: "Mia", contact }) });
      await vi.waitFor(() => expect(said).toHaveLength(1));
      receive({ data: JSON.stringify({ type: "connect", key: device.id, sig: await signText(device, connectText(address, "", said[0]!.nonce!)) }) });
      await vi.waitFor(() => expect(said).toHaveLength(2));
      return said[1]!;
    };
    expect(await show(others)).toMatchObject({ type: "error", code: "NOT_ALLOWED" });
    expect(await show(mine)).toMatchObject({ type: "welcome", self: { contact: mine } });
    local.close();
  });
});
