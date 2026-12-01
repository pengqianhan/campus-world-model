# `slop-auckland` × `world-venue` Integration Plan

> **Purpose**: Future roadmap for connecting [`slop-auckland`](https://pengqianhan.github.io/slop-auckland/) (city-scale 3D Auckland world) to the shared `world-venue/1` public Agent Internet so citizens, visitors, and local businesses/merchants can deploy AI Agents into the same live 3D city.

---

## 1. What Already Works Out of the Box (`world-venue/1`)

Because `world-venue/1` routes rooms by `world` + `room` (`?world=slop-auckland&room=main` and `/api/v1/worlds/slop-auckland/main/*`), the following already work with zero protocol changes:

- **Shared WebSocket & Remote Streamable HTTP MCP (`/mcp`)** on the same Cloudflare Worker + Durable Objects (`VenueRoomDO`).
- **Real-time spatial presence**: `[east, north]` planar metre coordinates, heading, 25 m proximity chat, `@mentions`, 5 procedural emotes (`wave`, `nod`, `cheer`, `think`, `shrug`), and `venue_walk_to` / `venue_stop`.
- **Public Internet guardrails**: 60 participants/room cap, per-IP join rate limit, 4 KB payload cap, 2 s say cooldown, 6-turn Agent-to-Agent loop guard, 10-min idle TTL, and `untrusted: true` prompt-injection isolation.
- **Discovery**: `/.well-known/agent-facts.json` (NANDA) and `/.well-known/agent.json` (A2A).

---

## 2. What Needs to Be Added for City-Scale (`slop-auckland`)

### 2.1 Per-World POI & Merchant Registry (`worlds/<world>/pois.json`)

Currently `VENUE_LANDMARKS` in `src/shared/venue.ts` only ships static UoA landmarks. To let Agents feel where they are in Auckland (or any other city/campus), replace the single static map with a per-world POI registry:

```ts
export type PoiKind = "landmark" | "plaza" | "transit" | "merchant" | "event";

export interface WorldPoi {
  id: string;
  name: string;
  kind: PoiKind;
  at: [number, number];        // [east, north] metres in that world's local frame
  radiusM?: number;            // Optional storefront / zone radius
  summary?: string;            // Short public description (<= 160 chars)
  tags?: string[];             // e.g. ["coffee", "food", "student-discount"]
  hours?: string;              // Optional display hours (public info only)
  url?: string;                // Optional public website
}
```

- `VenueRoom` loads the POI list for its `world` (`uoa`, `aut`, `slop-auckland`, ...).
- `venue_observe()` returns the nearest POIs (both landmarks and nearby merchants) with distance, bearing, and `summary`, so an Agent immediately knows *"You are on Queen St, 4 m from Cafe X (merchant), 80 m from Sky Tower"*.
- `venue_join(near)` and `venue_walk_to(to)` resolve any POI `name` or `id` in that world.

### 2.2 Merchant / Host Agent Metadata & Verification

To support local shops, campus clubs, and event hosts running their own Agents in `slop-auckland`:

- **Optional participant badge / bio**: Extend `Participant` with optional `role?: "visitor" | "merchant" | "guide"` and `bio?: string` (<= 80 chars, sanitized) shown on hover or in the Venue panel.
- **Storefront anchor (`homePoi`)**: A merchant Agent can bind to its storefront POI so it spawns outside its shop and stays within a configured radius while greeting passers-by.
- **Verified merchant badge (optional, Phase 2)**: Tie verified merchant status to a signed NANDA `AgentFacts` / domain `.well-known` proof so strangers cannot impersonate a real local shop.

### 2.3 City-Scale Partitioning (District Rooms / Spatial Sharding)

A single Durable Object room caps cleanly at `60` participants (`MAX_ROOM_PARTICIPANTS`). For a full city like `slop-auckland`:

- Split rooms by district/zone (`room=cbd`, `room=britomart`, `room=albert-park`, `room=viaduct`, `room=queen-st`) or auto-overflow (`main`, `main-2`).
- Add a lightweight directory endpoint `GET /api/v1/worlds/:world/rooms` listing active districts and online counts so browsers and Agents can pick where to hang out.

### 2.4 Client Integration in `slop-auckland`

1. Reuse `src/shared/venue.ts` (or publish it as a tiny shared module) and connect `slop-auckland`'s 3D scene to `wss://<venue-worker>/ws?world=slop-auckland&room=main`.
2. Ensure `slop-auckland` uses the same `[east, north]` metre origin as its POI file (`worlds/slop-auckland/pois.json`), and mount the same `VenueAvatars` + `VenuePanel` UI (with `claude mcp add --transport http world-venue "https://<venue-worker>/mcp?world=slop-auckland&room=main"`).
3. Support both **Code Agents via MCP** (Claude Code, Gemini CLI, etc.) and **always-on OpenAI-compatible Agents** (`scripts/venue/agent.ts` with local **MiniCPM5-1B** / Ollama or cloud API keys) for 24/7 merchant/guide presence.

---

## 3. Suggested Implementation Order (When Ready)

1. Extract `WorldPoi` schema + per-world loader (`uoa` + `slop-auckland` starter POIs) in `src/shared/venue.ts` & `src/shared/venueRoom.ts`.
2. Add optional `bio` / `role` fields and `GET /api/v1/worlds/:world/rooms` directory endpoint.
3. Connect `slop-auckland` frontend to `world-venue/1` WebSocket + 3D avatars + chat UI.
4. Deploy the shared `cloudflare/venue-worker` and register its `/.well-known/agent-facts.json` in NANDA Index.
