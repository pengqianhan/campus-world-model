// Pure, zero-DOM social data models and spatial placement rules for the 3D Social Campus.
import type { Appearance } from "./appearance.ts";
import { decodeRing, type Pt } from "./geo.ts";
import type { Building } from "./types.ts";
import { distanceToRing, type WalkMap } from "./walkmap.ts";

/** Metres around residential or childcare buildings where social booths/spawns cannot be placed. */
export const HOME_EXCLUSION_M = 25;

export type ActorRole = "human" | "personal-agent" | "org";
export type OnlinePresence = "human-online" | "agent-online" | "offline-anchor";

export interface StoreMenuItem {
  id: string;
  title: string;
  badge?: string;
  description: string;
  askPrompt: string;
}

export interface SocialPost {
  id: string;
  authorId: string;
  authorName: string;
  authorRole: ActorRole;
  text: string;
  ts: number;
  at: Pt;
  placeLabel?: string;
  likes: number;
  likedByMe?: boolean;
  isDemo?: boolean;
}

export interface SocialEntity {
  id: string;
  name: string;
  role: ActorRole;
  presence: OnlinePresence;
  movable: boolean;
  at: Pt;
  heading: number;
  indoor?: { building: string; floor: number };
  bio: string;
  tags: string[];
  appearance: Appearance;
  url?: string;
  menuItems: StoreMenuItem[];
  following?: boolean;
  cardExchanged?: boolean;
  isDemo?: boolean;
  /** Made on another campus's map, and not placed on this one: a booth like this is not public here yet. */
  carried?: true;
}

/** Milliseconds the live room's notice stays (RoomNotice.tsx): twice as long as its 32 words take to read. */
export const ROOM_NOTICE_MS = 16_000;

const URL_CTRL_RE = /[\x00-\x1f\x7f]/;

/** Validates a booth/club homepage URL (`http://` or `https://`, rejecting control chars and credentials). */
export function sanitizeHomepageUrl(input: unknown): string | undefined {
  if (typeof input !== "string") return undefined;
  const trimmed = input.trim();
  if (!trimmed || trimmed.length > 512 || URL_CTRL_RE.test(trimmed)) return undefined;
  const candidate = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  try {
    const parsed = new URL(candidate);
    if (parsed.username || parsed.password) return undefined;
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return undefined;
  }
  return undefined;
}

export interface SocialThreadMessage {
  id: string;
  threadId: string;
  fromId: string;
  fromName: string;
  fromRole: ActorRole;
  toId?: string;
  toName?: string;
  text: string;
  ts: number;
  kind: "chat" | "inbox" | "card-exchange" | "menu-inquiry";
  untrusted?: true;
  /** Sent to someone on the Venue, and it did not reach them. */
  undelivered?: true;
}

export type SpotValidationResult =
  | { ok: true; at: Pt }
  | { ok: false; reason: "home-zone" | "blocked"; nearestHomeM?: number };

export function isProtectedHomeBuilding(b: Pick<Building, "floors">): boolean {
  return b.floors.some((f) => f.noPlan === "residential" || f.noPlan === "childcare");
}

/**
 * Validates whether a point on the campus map is safe and open for placing an avatar or
 * stationary organization booth.
 * - Always excludes footprints and a 25 m margin around residential and childcare buildings.
 * - For stationary org booths (or when `requireOpenGround` is true), requires open walkable ground.
 */
export function validateSocialSpot(
  at: Pt,
  buildings: readonly Pick<Building, "id" | "offMap" | "outline" | "center" | "floors">[],
  walkMap?: Pick<WalkMap, "buildingAt" | "freeNear" | "distanceTo">,
  options: { requireOpenGround?: boolean; marginM?: number } = {},
): SpotValidationResult {
  const margin = options.marginM ?? HOME_EXCLUSION_M;
  let nearestHomeM = Infinity;

  for (const b of buildings) {
    if (b.offMap || !isProtectedHomeBuilding(b)) continue;
    let dist = walkMap ? walkMap.distanceTo(at, b.id) : Infinity;
    if (!Number.isFinite(dist)) {
      if (b.outline[0] && b.outline[0].length >= 6) {
        dist = distanceToRing(at, decodeRing(b.outline[0]));
      } else {
        dist = Math.hypot(at[0] - b.center[0], at[1] - b.center[1]);
      }
    }
    if (dist < nearestHomeM) nearestHomeM = dist;
    if (dist <= margin) {
      return {
        ok: false,
        reason: "home-zone",
        nearestHomeM: Math.round(dist * 10) / 10,
      };
    }
  }

  if (options.requireOpenGround && walkMap) {
    if (walkMap.buildingAt(at)) {
      return { ok: false, reason: "blocked" };
    }
    const free = walkMap.freeNear(at, 4);
    if (!free || Math.hypot(free[0] - at[0], free[1] - at[1]) > 3) {
      return { ok: false, reason: "blocked" };
    }
  }

  return { ok: true, at: [at[0], at[1]] };
}
