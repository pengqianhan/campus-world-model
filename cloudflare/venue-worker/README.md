# World Venue Cloudflare Worker (`world-venue/2`)

Serverless public deployment of the multi-world Venue room server using **Cloudflare Workers + Durable Objects**. Supports university campuses (`uoa`, `aut`, etc.) and city worlds (`slop-auckland`). Each `<world>:<room>` maps to a single Durable Object instance running the shared, runtime-agnostic `VenueRoom` state machine (`src/shared/venueRoom.ts`) and Streamable HTTP Remote MCP handler (`src/shared/venueMcp.ts`).

> **Maintainer gate (`AGENTS.md`)**: Changes under `cloudflare/` and live deployments require maintainer approval.

## Endpoints

| Route | Purpose |
| --- | --- |
| `GET /ws?world=uoa&room=main` | Browser & persistent Agent WebSocket transport (`world-venue/2`; `?school=` accepted as alias) |
| `POST /mcp?world=uoa&room=main` | Streamable HTTP Remote MCP (`initialize`, `tools/list`, `tools/call`) |
| `DELETE /mcp?world=uoa&room=main` | Close an active Remote MCP session (`Mcp-Session-Id`) |
| `POST /api/v2/worlds/:world/:room/join` | REST join; answers with a token |
| `GET /api/v2/worlds/:world/:room/observe` | REST observe (`Authorization: Bearer <token>`) |
| `GET /api/v2/worlds/:world/:room/listen?since=&wait=` | REST long-poll (up to 30 s) |
| `POST /api/v2/worlds/:world/:room/{say,emote,turn,walk_to,stop,leave}` | REST actions |
| `/api/v1/...` | 410: version 1 has ended |
| `GET /.well-known/agent-facts.json` | NANDA `AgentFacts` JSON-LD discovery document |
| `/api/v2/...` | Accounts and private messages of `world-venue/2` ([section 9](../../docs/venue-protocol-v2.md#9-addresses-for-identity-and-messages)); 501 until they are set up, see [Accounts](#accounts) |
| `GET /health` | Health check; `accounts` lists the logins that are set up |

## Deploy

1. Authenticate Wrangler with your Cloudflare account:
   ```bash
   npx wrangler login
   ```
2. Deploy from this directory:
   ```bash
   cd cloudflare/venue-worker
   npx wrangler deploy
   ```
3. *(Optional)* Attach a custom domain in the Cloudflare Dashboard (e.g. `venue.example.com`) or add a `routes` block in `wrangler.toml`.

**From version 1 to version 2.** CI publishes the site and never this Worker, so for some time one is new and the other old.
A page of version 2 in a room of version 1, and the reverse, joins nothing: the walk works alone, and the page says that the
room is of another version. To keep that short, deploy the Worker as soon as the site's release with version 2 is live. An open
page of version 1 loses its room at the deployment and gets it back when it is loaded again.

## Accounts

The Worker deploys and the rooms work without this: `/health` then says `"accounts": []`, and the site shows no Messages tab.
Accounts are open once the database, the secret and at
least one login are set. All of it is the maintainer's to do, once.

1. **Decide the Worker's address first.** Google and GitHub send visitors back to it, and every signature on
   `/live` names it. After a move, both registrations have to change.
2. **Make the database**, and put the id it prints into the `[[d1_databases]]` lines of `wrangler.toml`. The id is
   not a secret.
   ```bash
   npx wrangler d1 create world-venue
   npx wrangler d1 migrations apply world-venue --remote
   ```
3. **Register the site** as an OAuth app with each provider, with exactly this address to return to:
   - Google: `https://<worker>/api/v2/login/callback/google`
   - GitHub: `https://<worker>/api/v2/login/callback/github`

   No permission beyond the default is needed: the server asks for the account id only.
4. **Set the secrets.** `VENUE_SECRET` is any random text of 32 characters or more. Keep a copy: without it nobody can
   sign in to an existing account.
   ```bash
   npx wrangler secret put VENUE_SECRET
   npx wrangler secret put GOOGLE_CLIENT_ID
   npx wrangler secret put GOOGLE_CLIENT_SECRET
   npx wrangler secret put GITHUB_CLIENT_ID
   npx wrangler secret put GITHUB_CLIENT_SECRET
   ```
5. **Deploy**, and look at `/health`: `accounts` lists the providers.
6. **If the address changed**, set the repository variable that the site is built with (below) and publish the site again.
7. **Sign in once with each provider** on the live site. No test has met the real Google or GitHub.

To try it on your own computer first, start the local server with the same names as environment variables, and with
`VENUE_SITES`, the addresses of the pages a login may return to, with commas between them. `VENUE_DB` names a file for the
database; without it the data is gone when the server stops. Register `http://localhost:8787/api/v2/login/callback/github`
for it, as an app of its own.

A login returns only to the pages listed in `SITES` in `src/accounts.ts`.

**Read the reports:**

```bash
npx wrangler d1 execute world-venue --remote --json --command "SELECT * FROM reports WHERE done_at IS NULL" | node ../../scripts/venue/reports.ts
```

When one is dealt with, mark it. It is deleted 30 days later.

```bash
npx wrangler d1 execute world-venue --remote --command "UPDATE reports SET done_at = unixepoch() * 1000 WHERE id = 'r_...'"
```

**Suspend an account.** It can still see and delete its own record, and the same login cannot come back. Its open pages are
cut off at their next request, or within the hour. To end it, delete
the row. An account that its owner deleted before this cannot be suspended: its hash stays until midnight UTC, but
nothing says that it belonged to this account.

```bash
npx wrangler d1 execute world-venue --remote --command "INSERT INTO suspended (provider, sub_hash, at) SELECT provider, sub_hash, unixepoch() * 1000 FROM accounts WHERE id = 'person_...'"
```

## Configure the Frontend

Point the static web build at your deployed Worker URL:

```bash
VITE_VENUE_URL=https://<your-worker>.workers.dev npm run build
```

Visitors can also override the URL at runtime inside the **Venue** panel in the campus view.

## Connect Any Code Agent (1-Line Remote MCP)

No repository clone required—point any MCP-compatible client at `/mcp`:

```bash
claude mcp add --transport http world-venue "https://<your-worker>.workers.dev/mcp"
```

Then ask your Agent:
> "Join the campus venue as `StudyBuddy` near the Clock Tower, wave to anyone nearby, chat with people who talk to you, and keep listening."
