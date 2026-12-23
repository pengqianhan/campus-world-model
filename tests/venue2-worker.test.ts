import { describe, expect, it } from "vitest";
import worker from "../cloudflare/venue-worker/src/index.ts";
import type { ExecutionContext, VenueWorkerEnv } from "../cloudflare/venue-worker/src/cf-types.d.ts";

// What a deployment from `main` does before the maintainer has made the database and registered the logins. The rest of
// the Worker needs Cloudflare's runtime.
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
    get: () => ({
      fetch: async (request: Request) => {
        reached.push(`${name} ${new URL(request.url).pathname}`);
        return new Response("there");
      },
    }),
  });
  return { env: { VENUE_ROOM: namespace("room"), VENUE_ACCOUNTS: namespace("accounts"), ...settings } as unknown as VenueWorkerEnv, reached };
}

const ask = (env: VenueWorkerEnv, path: string, method = "GET") => worker.fetch(new Request(`https://venue.example${path}`, { method }), env, {} as ExecutionContext);

describe("the Worker", () => {
  it("offers accounts only when everything they need is set, and the rooms work either way", async () => {
    const without = (key: keyof VenueWorkerEnv) => ({ ...SET, [key]: undefined });
    for (const settings of [{}, without("DB"), without("VENUE_SECRET"), without("GITHUB_CLIENT_ID"), without("GITHUB_CLIENT_SECRET"), { ...SET, VENUE_SECRET: "short" }]) {
      const { env, reached } = envWith(settings);
      const answer = await ask(env, "/api/v2/me");
      expect([answer.status, ((await answer.json()) as { code: string }).code]).toEqual([501, "UNSUPPORTED_CAPABILITY"]);
      expect(((await (await ask(env, "/health")).json()) as { accounts: string[] }).accounts).toEqual([]);
      expect(reached).toEqual([]);
      await ask(env, "/api/v1/worlds/uoa/main/observe");
      expect(reached).toEqual(["room /api/v1/worlds/uoa/main/observe"]);
    }
    const { env, reached } = envWith(SET);
    expect(((await (await ask(env, "/health")).json()) as { accounts: string[] }).accounts).toEqual(["github"]);
    await ask(env, "/api/v2/me");
    expect(reached).toEqual(["accounts /api/v2/me"]);
  });

  it("lets a page of another origin use every method of /api/v2", async () => {
    const answer = await ask(envWith(SET).env, "/api/v2/me", "OPTIONS");
    expect(answer.status).toBe(204);
    expect(answer.headers.get("Access-Control-Allow-Origin")).toBe("*");
    for (const method of ["GET", "POST", "PUT", "PATCH", "DELETE"]) expect(answer.headers.get("Access-Control-Allow-Methods")).toContain(method);
  });
});
