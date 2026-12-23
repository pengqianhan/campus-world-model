// Reactive Social Campus store, Personal Agent pairing/hosting state, and built-in Demo entities.
import { computed, effect, signal, untracked } from "@preact/signals";
import { school } from "@school";
import type { CampusScene } from "../scene/CampusScene.ts";
import {
  appearanceKey,
  normalizeStudioAppearance,
  parseAppearance,
  stripLocalVrmForNetwork,
  type Appearance,
} from "../shared/appearance.ts";
import type { Pt } from "../shared/geo.ts";
import {
  sanitizeHomepageUrl,
  validateSocialSpot,
  type ActorRole,
  type SocialEntity,
  type SocialPost,
  type SocialThreadMessage,
} from "../shared/social.ts";
import { socialOf } from "../shared/socialPlaces.ts";
import { sanitizeSayText, type Participant } from "../shared/venue.ts";
import { t } from "./i18n.ts";
import { data } from "./state.ts";
import {
  connect,
  disconnect,
  mcpEndpointUrl,
  sendSay,
  sendSayTo,
  skillEndpointUrl,
  venueMessages,
  venueName,
  venueRemoteParticipants,
  venueRoom,
  venueSchool,
  venueSelf,
  venueStatus,
  venueUrl,
  type ConnectJoinOptions,
} from "./venue.ts";
import {
  CLICK_SPEED,
  MY_WALKER,
  setView,
  startWalking,
  walkerOn,
  walkerView,
  wearAppearance,
} from "./walker.ts";

/** The University of Auckland's social state keeps the key it had before every school had its own. */
const UOA_SOCIAL_KEY = "campus.social.v1";
/**
 * Where this school's social state is kept. Every school's map shares one origin, so each keeps its own: a figure,
 * a booth and posts placed on one campus stand at that campus's metres, which on another map are somewhere else.
 */
export const SOCIAL_STORAGE_KEY = school.id === "uoa" ? UOA_SOCIAL_KEY : `campus.social.${school.id}.v1`;

export interface PlacementState {
  active: boolean;
  draft?: SocialEntity;
  hoverAt?: Pt;
  valid?: boolean;
  reason?: "home-zone" | "blocked";
  nearestHomeM?: number;
}

export interface SocialHotspot {
  id: string;
  /** The place's name, as the source writes it (src/schools/<id>/social.ts). */
  name: string;
  labelKey?: string;
  at: Pt;
  heading: number;
}

const SOCIAL = socialOf(school.id);
/**
 * This school's hotspots (src/schools/<id>/social.ts), the place a figure starts at first. The first is also where a
 * new figure stands; a school without social places has one at its map's origin.
 */
export const SOCIAL_HOTSPOTS: readonly SocialHotspot[] = SOCIAL
  ? [...SOCIAL.places]
      .filter((p) => p.hotspot)
      .sort((a, b) => Number(b.name === SOCIAL.spawn) - Number(a.name === SOCIAL.spawn))
      .map((p) => ({ id: p.name.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""), name: p.name, labelKey: p.labelKey, at: [p.at[0], p.at[1]] as Pt, heading: p.heading }))
  : [{ id: "origin", name: "", at: [0, 0], heading: 0 }];

export const VIBE_CODING_CLUB_ID = "vibe-coding-club";
export const VIBE_CODING_CLUB_URL = "https://vibecoding-app-store.pages.dev/";

const RETIRED_DEMO_THREAD_IDS = new Set([
  "demo-boba-shop",
  "demo-ai-club",
  "demo-agent-milo",
  "demo-agent-suki",
  "demo-maya",
  "demo-kai",
]);

const BUILTIN_ENTITIES: readonly SocialEntity[] = [
  {
    id: VIBE_CODING_CLUB_ID,
    name: "Vibe Coding Club",
    role: "org",
    // Nobody runs this booth: the page itself answers (repliesAutomatically).
    presence: "offline-anchor",
    movable: false,
    at: [-32, 206],
    heading: 1.9,
    url: VIBE_CODING_CLUB_URL,
    bio: "Campus vibe coding enthusiasts club — sharing member projects and hands-on development experience.",
    tags: [],
    appearance: parseAppearance({
      version: 1,
      // The club's own drawn figure, the Vibe Coder: see chibiStudents.ts.
      bodyId: "coder",
      glassesId: "square",
      hairId: "sweep",
      topId: "jacket",
      bottomId: "trousers",
      shoesId: "sneakers",
      backId: "",
      palette: { skin: 1, clothes: 7, hair: 1, bottom: 2, accent: 7 },
      entityKind: "org",
      booth: {
        structureId: "kiosk",
        awningId: "arch",
        emblemId: "club",
        // The club site's hardware orange over slate, like its Vibe Coder.
        primaryColor: 11,
        secondaryColor: 6,
        hasClerk: true,
      },
    }),
    menuItems: [],
  },
];

const SEED_NOW = 1_760_000_000_000;

function getDevDataMode(): "worst" | "empty" | "normal" {
  if (!import.meta.env.DEV || typeof window === "undefined") return "normal";
  const param = new URLSearchParams(window.location.search).get("data");
  if (param === "worst" || param === "empty") return param;
  return "normal";
}

const WORST_CASE_ENTITIES: readonly SocialEntity[] = [
  {
    id: "worst-person-long",
    name: "Aleksandra Wiśniewska-Kowalczyk",
    role: "human",
    presence: "human-online",
    movable: true,
    at: [-24, 212],
    heading: 1.2,
    bio: "Contact: bartholomew.fitzgerald@northwind-industries-holdings.example.com · Researching urban spatial interfaces & distributed personal AI agents across bilingual campuses.",
    tags: ["human-computer-interaction", "design-engineering", "spatial-ui"],
    appearance: BUILTIN_ENTITIES[0]!.appearance,
    menuItems: [],
    isDemo: true,
  },
  {
    id: "worst-agent-short",
    name: "Jo",
    role: "personal-agent",
    presence: "agent-online",
    movable: true,
    at: [-18, 219],
    heading: 2.1,
    bio: "",
    tags: [],
    appearance: BUILTIN_ENTITIES[0]!.appearance,
    menuItems: [],
    isDemo: true,
  },
  {
    id: "worst-shop-long",
    name: "深夜手工黑糖波霸鲜奶铺 · Midnight Artisanal Boba & Matcha Bar 🧋✨",
    role: "org",
    presence: "agent-online",
    movable: false,
    at: [-34, 200],
    heading: 1.7,
    bio: "24/7 campus pop-up booth · Menu API: https://campus-agents.northwind-industries-holdings.example.com/menu/v2/catalog-snapshot-latest.json",
    tags: ["boba-and-oolong", "late-night-study-fuel", "oat-milk"],
    appearance: BUILTIN_ENTITIES[0]!.appearance,
    menuItems: [
      {
        id: "worst-menu-1",
        title: "Ceremonial Uji Matcha Oat Cloud Latte (Extra Shot + Brown Sugar Boba Pearls)",
        badge: "Limited Batch · 999+",
        description: "Stone-milled Kyoto matcha whisked to order over chilled barista oat milk, topped with caramelized muscovado cream foam.",
        askPrompt: "Do you still have Ceremonial Uji Matcha Oat Cloud Latte available right now?",
      },
    ],
    isDemo: true,
  },
];

const WORST_CASE_POSTS: readonly SocialPost[] = [
  {
    id: "worst-post-1",
    authorId: "worst-person-long",
    authorName: "Aleksandra Wiśniewska-Kowalczyk",
    authorRole: "human",
    text: "Testing long unbreakable URL wrapping: https://campus-agents.northwind-industries-holdings.example.com/sessions/thread/0193c98d-long-identifier-without-spaces-or-hyphens",
    ts: SEED_NOW - 2 * 60_000,
    at: [-24, 212],
    placeLabel: "Sir Owen G Glenn Building Level 3 Mezzanine",
    likes: 1284,
    isDemo: true,
  },
  {
    id: "worst-post-2",
    authorId: "worst-agent-short",
    authorName: "Jo",
    authorRole: "personal-agent",
    text: "Nguyễn Hoàng Bảo Ngọc · สวัสดีครับ · Ready for cross-agent study pairing near the library quad!",
    ts: SEED_NOW - 5 * 60_000,
    at: [-18, 219],
    likes: 1,
    isDemo: true,
  },
];

const WORST_CASE_THREADS: Readonly<Record<string, readonly SocialThreadMessage[]>> = {
  "worst-shop-long": [
    {
      id: "worst-thread-1",
      threadId: "worst-shop-long",
      fromId: "worst-person-long",
      fromName: "Aleksandra Wiśniewska-Kowalczyk",
      fromRole: "human",
      toId: "worst-shop-long",
      toName: "深夜手工黑糖波霸鲜奶铺 · Midnight Artisanal Boba & Matcha Bar 🧋✨",
      text: "Order link & pickup receipt: bartholomew.fitzgerald@northwind-industries-holdings.example.com / https://campus-agents.northwind-industries-holdings.example.com/orders/2026-12-13/pickup-409",
      ts: SEED_NOW - 60_000,
      kind: "menu-inquiry",
    },
  ],
};

/**
 * The Vibe Coding Club is a University of Auckland club, and its booth stands on that map's Quad: on
 * another school's map its place would be somewhere else entirely. So it, and its post, are there only.
 */
const CLUB_HERE = school.id === "uoa";

const BUILTIN_POSTS: readonly SocialPost[] = [
  {
    id: "demo-post-vibe-club",
    authorId: VIBE_CODING_CLUB_ID,
    authorName: "Vibe Coding Club",
    authorRole: "org",
    text: "Vibe Coding Club booth is live on the Quad — browse AI-built apps, 3D worlds, and indie games at https://vibecoding-app-store.pages.dev/",
    ts: SEED_NOW - 12 * 60_000,
    at: [-32, 206],
    placeLabel: "Campus Quad",
    likes: 0,
  },
];

interface PersistedSocialState {
  myIdentity: SocialEntity | null;
  placedAnchors: SocialEntity[];
  likedPostIds: string[];
  customPosts: SocialPost[];
  customThreads: Record<string, SocialThreadMessage[]>;
}

const LEGACY_ZH_ORG_NAMES = new Set(["社团 / 摊位", "社团/摊位", "商店 / 社团摊位"]);
const LEGACY_EN_ORG_NAMES = new Set(["Club / Booth", "Shop / Club Booth"]);

function normalizeEntity(raw: unknown): SocialEntity | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Partial<SocialEntity>;
  if (typeof obj.id !== "string" || !obj.id.trim() || typeof obj.name !== "string") return null;
  const role: ActorRole = obj.role === "org" ? "org" : "human";
  let cleanName = obj.name.trim() || "Visitor";
  if (role === "org") {
    if (LEGACY_ZH_ORG_NAMES.has(cleanName)) cleanName = "组织";
    else if (LEGACY_EN_ORG_NAMES.has(cleanName)) cleanName = "Org";
  }
  const at: Pt =
    Array.isArray(obj.at) && obj.at.length >= 2 && Number.isFinite(obj.at[0]) && Number.isFinite(obj.at[1])
      ? [Number(obj.at[0]), Number(obj.at[1])]
      : [...SOCIAL_HOTSPOTS[0]!.at] as Pt;
  const cleanUrl = sanitizeHomepageUrl(obj.url);
  return {
    id: obj.id,
    name: cleanName,
    role,
    presence:
      obj.presence === "human-online" || obj.presence === "agent-online" || obj.presence === "offline-anchor"
        ? obj.presence
        : role === "org"
          ? "offline-anchor"
          : "human-online",
    movable: typeof obj.movable === "boolean" ? obj.movable : role !== "org",
    at,
    heading: typeof obj.heading === "number" && Number.isFinite(obj.heading) ? obj.heading : 0,
    ...(obj.indoor ? { indoor: obj.indoor } : {}),
    bio: typeof obj.bio === "string" ? obj.bio : "",
    tags: [],
    appearance: normalizeStudioAppearance(parseAppearance(obj.appearance)),
    ...(cleanUrl ? { url: cleanUrl } : {}),
    menuItems: Array.isArray(obj.menuItems) ? obj.menuItems : [],
    ...(obj.isDemo ? { isDemo: true } : {}),
    ...(obj.carried ? { carried: true } : {}),
  };
}

/**
 * A first visit to this school's social state: the figure made on another campus comes along, with its name, look and
 * words, and stands at this campus's first hotspot; what was placed or posted there stays on that campus.
 */
function firstVisitHere(empty: PersistedSocialState): PersistedSocialState {
  for (let i = 0; i < localStorage.length; i++) {
    const key = localStorage.key(i);
    if (!key || key === SOCIAL_STORAGE_KEY || !/^campus\.social\.([a-z0-9-]+\.)?v1$/.test(key)) continue;
    try {
      const other = normalizeEntity((JSON.parse(localStorage.getItem(key) ?? "null") as Partial<PersistedSocialState> | null)?.myIdentity);
      if (!other) continue;
      const home = SOCIAL_HOTSPOTS[0]!;
      return { ...empty, myIdentity: { ...other, at: [home.at[0], home.at[1]], heading: home.heading, indoor: undefined, carried: true } };
    } catch {
      // Another campus's state that cannot be read is left alone.
    }
  }
  return empty;
}

function loadPersistedState(): PersistedSocialState {
  const empty: PersistedSocialState = {
    myIdentity: null,
    placedAnchors: [],
    likedPostIds: [],
    customPosts: [],
    customThreads: {},
  };
  try {
    const raw = localStorage.getItem(SOCIAL_STORAGE_KEY);
    if (!raw) return firstVisitHere(empty);
    const parsed = JSON.parse(raw) as Partial<PersistedSocialState>;
    return {
      myIdentity: normalizeEntity(parsed.myIdentity),
      placedAnchors: Array.isArray(parsed.placedAnchors)
        ? parsed.placedAnchors.map(normalizeEntity).filter((x): x is SocialEntity => x !== null)
        : [],
      likedPostIds: Array.isArray(parsed.likedPostIds) ? parsed.likedPostIds.filter((x): x is string => typeof x === "string") : [],
      customPosts: Array.isArray(parsed.customPosts) ? parsed.customPosts : [],
      customThreads:
        parsed.customThreads && typeof parsed.customThreads === "object"
          ? Object.fromEntries(
              Object.entries(parsed.customThreads).filter(([k]) => !RETIRED_DEMO_THREAD_IDS.has(k)),
            )
          : {},
    };
  } catch {
    return empty;
  }
}

const initial = loadPersistedState();

export const myIdentity = signal<SocialEntity | null>(initial.myIdentity);
export const studioOpen = signal<boolean>(false);
export const connectModalOpen = signal<boolean>(false);
export const placementMode = signal<PlacementState>({ active: false });
export const selectedEntityId = signal<string | null>(null);
export const socialTab = signal<"plaza" | "feed">("plaza");
export const sidebarOpen = signal<boolean>(typeof window !== "undefined" ? window.innerWidth > 768 : true);

const placedAnchors = signal<SocialEntity[]>(initial.placedAnchors);
const likedPostIds = signal<string[]>(initial.likedPostIds);
const customPosts = signal<SocialPost[]>(initial.customPosts);
const customThreads = signal<Record<string, SocialThreadMessage[]>>(initial.customThreads);

function persistState(): void {
  try {
    const payload: PersistedSocialState = {
      myIdentity: myIdentity.peek(),
      placedAnchors: placedAnchors.peek(),
      likedPostIds: likedPostIds.peek(),
      customPosts: customPosts.peek(),
      customThreads: customThreads.peek(),
    };
    localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or SSR/private-mode errors.
  }
}

let boundScene: CampusScene | undefined;
let stopRoom: (() => void) | undefined;
let msgCounter = 0;
/** Whose a message of this visitor's is while they have no saved identity: the server gives a new id at each join. */
const LOCAL_SELF = "local-self";

function nextId(prefix: string): string {
  msgCounter += 1;
  return `${prefix}-${Date.now()}-${msgCounter}`;
}

interface SocialSceneHooks {
  setSocialPlacement?: (state: { at: Pt; valid: boolean; appearance?: Appearance } | undefined) => void;
}

function notifyPlacementPreview(): void {
  const hook = boundScene as (CampusScene & SocialSceneHooks) | undefined;
  const pm = placementMode.peek();
  if (!hook?.setSocialPlacement) return;
  if (!pm.active || !pm.hoverAt) {
    hook.setSocialPlacement(undefined);
    return;
  }
  hook.setSocialPlacement({
    at: pm.hoverAt,
    valid: pm.valid !== false,
    appearance: pm.draft?.appearance,
  });
}

/** Effective entity ID for the local visitor (saved Studio identity ID, or the ID the live room gave). */
export const selfEntityId = computed<string | null>(() => myIdentity.value?.id ?? venueSelf.value?.id ?? null);

/** A live Venue participant as a SocialEntity: orgs stay put; agents and orgs count as agent-online. */
function liveEntity(
  p: Pick<Participant, "id" | "name" | "at" | "heading">,
  appearance: Appearance,
  isAgent: boolean,
  bio: string,
): SocialEntity {
  const isOrg = appearance.entityKind === "org";
  return {
    id: p.id,
    name: p.name,
    role: isOrg ? "org" : isAgent ? "personal-agent" : "human",
    presence: isOrg || isAgent ? "agent-online" : "human-online",
    movable: !isOrg,
    at: p.at,
    heading: p.heading,
    bio,
    tags: [],
    appearance,
    menuItems: [],
  };
}

/** Merged list of all visible social entities: self (if created or live-joined), placed anchors, remote live participants, and built-in campus club booth. */
export const socialEntities = computed<SocialEntity[]>(() => {
  const byId = new Map<string, SocialEntity>();

  const mode = getDevDataMode();
  if (mode !== "empty") {
    const builtins = CLUB_HERE ? BUILTIN_ENTITIES : BUILTIN_ENTITIES.filter((e) => e.id !== VIBE_CODING_CLUB_ID);
    const baseEntities = mode === "worst" ? [...WORST_CASE_ENTITIES, ...builtins] : builtins;
    for (const entryBase of baseEntities) {
      const entry = entryBase.id === VIBE_CODING_CLUB_ID ? { ...entryBase, bio: t("social.vibeClub.bio") } : entryBase;
      byId.set(entry.id, entry);
    }

    for (const anchor of placedAnchors.value) {
      byId.set(anchor.id, anchor);
    }

    for (const p of venueRemoteParticipants.value) {
      byId.set(p.id, liveEntity(p, parseAppearance(p.appearance), p.kind === "agent", p.lastSay?.text ?? ""));
    }
  }

  const me = myIdentity.value;
  const liveSelf = venueSelf.value;
  if (me) {
    byId.set(me.id, {
      ...me,
      ...(!liveSelf && me.role !== "org" ? { presence: "offline-anchor" as const } : {}),
      ...(liveSelf && me.role !== "org" ? { at: liveSelf.at, heading: liveSelf.heading } : {}),
    });
  } else if (liveSelf) {
    byId.set(liveSelf.id, liveEntity(liveSelf, liveSelf.appearance, false, ""));
  }

  return Array.from(byId.values());
});

/** Entities shown in the Campus Social Plaza list (excludes the local user, who is already shown in IdentityCapsule). */
export const plazaEntities = computed<SocialEntity[]>(() => {
  const selfId = selfEntityId.value;
  return socialEntities.value.filter((e) => !selfId || e.id !== selfId);
});

/** Merged campus feed posts (user-created + built-in club post), newest first. */
export const socialPosts = computed<SocialPost[]>(() => {
  const mode = getDevDataMode();
  if (mode === "empty") return [];
  const likedSet = new Set(likedPostIds.value);
  const builtinPosts = CLUB_HERE ? BUILTIN_POSTS : BUILTIN_POSTS.filter((p) => p.authorId !== VIBE_CODING_CLUB_ID);
  const basePosts = mode === "worst" ? [...WORST_CASE_POSTS, ...builtinPosts] : builtinPosts;
  const all = [...customPosts.value, ...basePosts];
  return all
    .map((p) => {
      const liked = likedSet.has(p.id);
      const baseLikes = p.likes;
      return {
        ...p,
        ...(p.id === "demo-post-vibe-club" ? { text: t("social.vibeClub.post") } : {}),
        likedByMe: liked,
        likes: liked && !p.likedByMe ? baseLikes + 1 : !liked && p.likedByMe ? Math.max(0, baseLikes - 1) : baseLikes,
      };
    })
    .sort((a, b) => b.ts - a.ts);
});

/** Merged 1-to-1 / booth conversation threads keyed by entityId. */
export const socialThreads = computed<Record<string, SocialThreadMessage[]>>(() => {
  const mode = getDevDataMode();
  if (mode === "empty") return {};
  const out: Record<string, SocialThreadMessage[]> = {};
  const add = (threadId: string, msg: SocialThreadMessage) => {
    const list = (out[threadId] ??= []);
    if (!list.some((x) => x.id === msg.id)) list.push(msg);
  };

  if (mode === "worst") {
    for (const [tid, msgs] of Object.entries(WORST_CASE_THREADS)) {
      for (const m of msgs) add(tid, m);
    }
  }
  for (const [tid, msgs] of Object.entries(customThreads.value)) {
    for (const m of msgs) add(tid, m);
  }

  const localId = myIdentity.peek()?.id ?? LOCAL_SELF;
  for (const vm of venueMessages.value) {
    if (vm.kind !== "say" || !vm.from) continue;
    const threadId = vm.self ? vm.to : vm.from.id;
    if (!threadId) continue;
    const senderId = vm.self ? localId : vm.from.id;
    const existing = out[threadId] ?? [];
    const dup = existing.some(
      (x) =>
        x.text === vm.text &&
        Math.abs(x.ts - vm.ts) < 5000 &&
        (vm.self
          ? x.fromId === localId || x.fromId === LOCAL_SELF || x.fromId === vm.from!.id
          : x.fromId === vm.from!.id),
    );
    if (dup) continue;
    add(threadId, {
      id: vm.id,
      threadId,
      fromId: senderId,
      fromName: vm.from.name,
      fromRole: vm.from.kind === "agent" ? "personal-agent" : "human",
      toId: vm.toSelf ? LOCAL_SELF : vm.to,
      text: vm.text,
      ts: vm.ts,
      kind: "chat",
      ...(vm.untrusted ? { untrusted: true as const } : {}),
    });
  }

  for (const list of Object.values(out)) {
    list.sort((a, b) => a.ts - b.ts);
  }
  return out;
});

// ---- Unread messages ---------------------------------------------------------------------------
// A message counts as unread when someone else sent it to this visitor (by id) after they last opened
// that conversation. What is said aloud to the whole plaza is not counted. When each conversation was
// last read is kept in this browser only.
const READ_STORAGE_KEY = "campus.social.read.v1";

function loadReadAt(): Record<string, number> | null {
  try {
    const raw = localStorage.getItem(READ_STORAGE_KEY);
    const parsed = raw ? (JSON.parse(raw) as unknown) : null;
    if (!parsed || typeof parsed !== "object") return null;
    const out: Record<string, number> = {};
    for (const [k, v] of Object.entries(parsed as Record<string, unknown>)) if (typeof v === "number" && Number.isFinite(v)) out[k] = v;
    return out;
  } catch {
    return null;
  }
}

function saveReadAt(value: Record<string, number>): void {
  try {
    localStorage.setItem(READ_STORAGE_KEY, JSON.stringify(value));
  } catch {
    // Ignore storage quota or private-mode errors.
  }
}

/** When each conversation was last read. A first visit counts what is already stored as read. */
export const threadReadAt = signal<Record<string, number>>(
  loadReadAt() ??
    Object.fromEntries(Object.entries(socialThreads.peek()).map(([id, list]) => [id, list[list.length - 1]?.ts ?? 0])),
);

/** Unread messages per conversation, for this visitor. */
export const unreadByThread = computed<Record<string, number>>(() => {
  const threads = socialThreads.value;
  const readAt = threadReadAt.value;
  const selfIds = new Set<string>([LOCAL_SELF]);
  for (const id of [selfEntityId.value, venueSelf.value?.id]) if (id) selfIds.add(id);
  const out: Record<string, number> = {};
  for (const [threadId, list] of Object.entries(threads)) {
    const since = readAt[threadId] ?? 0;
    let n = 0;
    for (const m of list) {
      if (m.ts > since && !selfIds.has(m.fromId) && m.toId && selfIds.has(m.toId)) n++;
    }
    if (n > 0) out[threadId] = n;
  }
  return out;
});

/** All unread messages, for the badge on the Social button. */
export const unreadTotal = computed<number>(() => Object.values(unreadByThread.value).reduce((sum, n) => sum + n, 0));

/** Marks a conversation read up to its latest message. */
export function markThreadRead(threadId: string): void {
  const list = socialThreads.peek()[threadId];
  const last = list?.[list.length - 1]?.ts ?? 0;
  const cur = threadReadAt.peek();
  if ((cur[threadId] ?? 0) >= last) return;
  const next = { ...cur, [threadId]: last };
  threadReadAt.value = next;
  saveReadAt(next);
}

/** Who is about now: people and agents online (this visitor included), and organisations' booths. */
export const onlineSummary = computed<{ people: number; orgs: number }>(() => {
  let people = 0;
  let orgs = 0;
  for (const e of socialEntities.value) {
    if (e.role === "org") orgs++;
    else if (e.presence !== "offline-anchor") people++;
  }
  return { people, orgs };
});

function appendThreadMessage(threadId: string, msg: SocialThreadMessage): void {
  const cur = customThreads.peek();
  const prev = cur[threadId] ?? [];
  customThreads.value = {
    ...cur,
    [threadId]: [...prev, msg],
  };
}

function markUndelivered(threadId: string, msgId: string): void {
  const cur = customThreads.peek();
  customThreads.value = {
    ...cur,
    [threadId]: (cur[threadId] ?? []).map((m) => (m.id === msgId ? { ...m, undelivered: true as const } : m)),
  };
  persistState();
}

function selfActor(): { id: string; name: string; role: ActorRole } {
  const me = myIdentity.peek();
  const live = venueSelf.peek();
  if (me) return { id: me.id, name: live?.name || me.name, role: me.role };
  if (live) return { id: live.id, name: live.name, role: "human" };
  return { id: LOCAL_SELF, name: venueName.peek().trim() || "Visitor", role: "human" };
}

/**
 * Whether this page belongs in the campus's live room: while the visitor walks (Street Walk, or Study Quest, which is
 * the same walk), and on the map too with a booth they have placed on this campus under a public name. Looking at the
 * map alone puts nobody in it.
 */
export const inRoom = computed<boolean>(() => {
  const me = myIdentity.value;
  return walkerOn.value || (me?.role === "org" && !me.carried);
});

/** Connects (or re-joins) the local browser participant to the Campus Venue WebSocket room. */
export function connectSocialVenue(customUrl?: string): void {
  if (typeof window === "undefined" || typeof WebSocket === "undefined" || getDevDataMode() === "empty") return;
  const me = myIdentity.peek();
  const url = (customUrl ?? venueUrl.peek()).trim();
  const name = me?.name?.trim() || venueName.peek().trim() || "Visitor";
  const joinOpts: ConnectJoinOptions | undefined = me
    ? {
        ...(me.role === "org" ? { at: me.at, heading: me.heading } : {}),
        appearance: parseAppearance(me.appearance),
      }
    : undefined;
  connect(url, name, venueSchool.peek(), venueRoom.peek(), joinOpts);
}

function writeAppearanceToStorage(appearance: Appearance): void {
  try {
    localStorage.setItem(appearanceKey, JSON.stringify(appearance));
  } catch {
    // Ignore storage errors.
  }
}

/** Saves the local user's identity, updates appearance storage/walker, and joins the live room again if the page is in it. */
export function saveMyIdentity(entity: SocialEntity): void {
  const role: ActorRole = entity.role === "org" ? "org" : "human";
  const pose = boundScene?.walkers.pose(MY_WALKER);
  const syncedAt: Pt =
    role !== "org" && pose && boundScene?.walkers.has(MY_WALKER) ? [pose.at[0], pose.at[1]] : entity.at;
  const normalized: SocialEntity = {
    ...entity,
    role,
    movable: role !== "org",
    at: syncedAt,
    tags: [],
    name: entity.name.trim() || "Visitor",
    appearance: parseAppearance(entity.appearance),
  };
  delete normalized.carried;
  const was = inRoom.peek();
  myIdentity.value = normalized;

  wearOrStore(normalized.appearance, normalized.role === "org");
  persistState();
  // A change of inRoom has joined or left by itself (bindSocialScene).
  if (was && inRoom.peek()) connectSocialVenue();
}

/** Puts a person's look on the walker; an org's look is only saved. */
function wearOrStore(appearance: Appearance, isOrg = false): void {
  if (!isOrg && appearance.entityKind !== "org") {
    wearAppearance(appearance);
  } else {
    writeAppearanceToStorage(appearance);
  }
}

/** Updates the local user's appearance in both the walker wardrobe and saved social identity. */
export function updateMyAppearance(appearance: Appearance): void {
  const parsed = parseAppearance(appearance);
  wearOrStore(parsed);
  const cur = myIdentity.peek();
  if (cur) {
    myIdentity.value = { ...cur, appearance: parsed };
    persistState();
  }
}

function validateForDraft(at: Pt, draft?: SocialEntity) {
  const requireOpenGround = draft ? draft.role === "org" || !draft.movable : false;
  return validateSocialSpot(at, data.value?.campus.buildings ?? [], boundScene?.walkingMap(), {
    requireOpenGround,
  });
}

/** The verdict fields of placement mode; reason and distance are set only for a refused spot. */
function placementVerdict(res: ReturnType<typeof validateForDraft>) {
  return {
    valid: res.ok,
    reason: res.ok ? undefined : res.reason,
    nearestHomeM: res.ok ? undefined : res.nearestHomeM,
  };
}

/** Begins interactive map placement for a booth or starting spot. */
export function startPlacementOnMap(draft: SocialEntity): void {
  const res = validateForDraft(draft.at, draft);
  placementMode.value = {
    active: true,
    draft,
    hoverAt: [draft.at[0], draft.at[1]],
    ...placementVerdict(res),
  };
  notifyPlacementPreview();
}

/** Validates a pointer hover coordinate during map placement. */
export function updatePlacementHover(at: Pt): void {
  const cur = placementMode.peek();
  if (!cur.active) return;
  const res = validateForDraft(at, cur.draft);
  placementMode.value = {
    ...cur,
    hoverAt: [at[0], at[1]],
    ...placementVerdict(res),
  };
  notifyPlacementPreview();
}

/** Confirms placement at `at` if the spot is valid (outside 25 m residential/childcare zones and open ground for booths). */
export function confirmPlacementAt(at: Pt): boolean {
  const cur = placementMode.peek();
  const draft = cur.draft ?? myIdentity.peek() ?? undefined;
  const res = validateForDraft(at, draft);
  if (!res.ok) {
    placementMode.value = {
      ...cur,
      active: true,
      draft,
      hoverAt: [at[0], at[1]],
      ...placementVerdict(res),
    };
    notifyPlacementPreview();
    return false;
  }

  if (draft) {
    const placed: SocialEntity = { ...draft, at: res.at };
    const me = myIdentity.peek();
    if (!me || me.id === placed.id) {
      saveMyIdentity(placed);
    } else {
      const list = placedAnchors.peek();
      const idx = list.findIndex((x) => x.id === placed.id);
      placedAnchors.value = idx >= 0 ? list.map((x, i) => (i === idx ? placed : x)) : [...list, placed];
      persistState();
    }
    if (placed.movable && boundScene?.walkers.has(MY_WALKER)) {
      boundScene.walkers.teleport(MY_WALKER, res.at);
    }
  }

  placementMode.value = { active: false };
  studioOpen.value = false;
  notifyPlacementPreview();
  return true;
}

/** Cancels active map placement without saving. */
export function cancelPlacement(): void {
  placementMode.value = { active: false };
  notifyPlacementPreview();
}

/** Selects a social entity by ID (or clears selection with null). */
export function selectEntity(id: string | null): void {
  selectedEntityId.value = id;
}

/** Toggles like on a campus feed post and persists it. */
export function togglePostLike(postId: string): void {
  const cur = likedPostIds.peek();
  likedPostIds.value = cur.includes(postId)
    ? cur.filter((id) => id !== postId)
    : [...cur, postId];
  persistState();
}

/** Publishes a new post to the campus feed (and shares nearby if connected to Venue). */
export function publishPost(text: string): void {
  const clean = text.trim();
  if (!clean) return;
  const me = selfActor();
  const pose = boundScene?.walkers.pose(MY_WALKER);
  const at: Pt = pose ? [pose.at[0], pose.at[1]] : myIdentity.peek()?.at ?? [...SOCIAL_HOTSPOTS[0]!.at] as Pt;
  const post: SocialPost = {
    id: nextId("post"),
    authorId: me.id,
    authorName: me.name,
    authorRole: me.role,
    text: clean,
    ts: Date.now(),
    at,
    likes: 0,
    likedByMe: false,
  };
  customPosts.value = [post, ...customPosts.peek()];
  if (venueStatus.peek() === "connected") {
    const sayable = sanitizeSayText(clean);
    if (sayable) sendSay(sayable);
  }
  persistState();
}

function buildBoothAutoReply(target: SocialEntity): string {
  if (target.id === VIBE_CODING_CLUB_ID) {
    return t("social.vibeClub.reply", { url: target.url ?? VIBE_CODING_CLUB_URL });
  }
  if (target.url) {
    return `[${target.name}] ${target.url}`;
  }
  return `[${target.name}] ${target.bio}`;
}

/** Whether the page itself answers for this entity, with a fixed text: no person and no Agent reads what is sent to it. */
export function repliesAutomatically(entity: SocialEntity): boolean {
  return Boolean(entity.isDemo || entity.id === VIBE_CODING_CLUB_ID);
}

/** A page's own answer, with the words that say it is one. */
export function autoReplyText(text: string): string {
  return t("social.inbox.autoReplyText", { text });
}

/**
 * Sends a message to an entity: to someone on the Venue, to them alone; to a club's booth, whose answer the page gives
 * itself; to anyone offline, nowhere but this browser.
 */
export function sendEntityMessage(
  entityId: string,
  text: string,
  kind?: SocialThreadMessage["kind"],
): void {
  const clean = text.trim();
  if (!clean) return;
  const target = socialEntities.peek().find((e) => e.id === entityId);
  const me = selfActor();
  const msgKind: SocialThreadMessage["kind"] =
    kind ?? (target?.presence === "offline-anchor" ? "inbox" : "chat");

  const msgId = nextId("msg");
  appendThreadMessage(entityId, {
    id: msgId,
    threadId: entityId,
    fromId: myIdentity.peek()?.id ?? LOCAL_SELF,
    fromName: me.name,
    fromRole: me.role,
    toId: entityId,
    toName: target?.name,
    text: clean,
    ts: Date.now(),
    kind: msgKind,
  });

  const autoRespond = target ? repliesAutomatically(target) : false;

  if (!autoRespond && target?.presence !== "offline-anchor") {
    const undelivered = () => markUndelivered(entityId, msgId);
    if (!target || !sendSayTo(target.id, clean, undelivered)) undelivered();
  }

  if (target && autoRespond) {
    const replyText = buildBoothAutoReply(target);
    appendThreadMessage(entityId, {
      id: nextId("club-reply"),
      threadId: entityId,
      fromId: target.id,
      fromName: target.name,
      fromRole: target.role,
      toId: LOCAL_SELF,
      toName: me.name,
      text: replyText,
      ts: Date.now() + 1,
      kind: msgKind === "inbox" ? "inbox" : "chat",
    });
    boundScene?.venueAvatars.showSpeech(target.id, autoReplyText(replyText));
  }

  persistState();
}

export const MCP_CLIENT_TARGETS = ["personal", "claude", "codex", "antigravity", "cursor"] as const;
export type McpClientTarget = (typeof MCP_CLIENT_TARGETS)[number];
export type PairingSnippetMode = "natural" | "mcp" | "skill" | McpClientTarget;

function compactAppearanceForPrompt(look: Appearance): Record<string, unknown> {
  if (look.bodyId !== "vrm" || look.entityKind === "org") {
    return look as unknown as Record<string, unknown>;
  }
  const palette: Record<string, number> = {
    skin: look.palette.skin,
    clothes: look.palette.clothes,
  };
  if (look.palette.accent !== undefined) palette.accent = look.palette.accent;
  const out: Record<string, unknown> = {
    version: 1,
    bodyId: "vrm",
    palette,
    entityKind: look.entityKind ?? "person",
  };
  if (look.vrmUrl) out.vrmUrl = look.vrmUrl;
  if (look.hatId) out.hatId = look.hatId;
  if (look.glassesId) out.glassesId = look.glassesId;
  if (look.headsetId) out.headsetId = look.headsetId;
  if (look.beardId) out.beardId = look.beardId;
  return out;
}

/** Builds a universal prompt, Streamable HTTP MCP URL, SKILL.md URL, CLI command, or JSON config for any Code or Personal Agent. */
export function buildPairingSnippet(mode: PairingSnippetMode): string {
  const mcpUrl = mcpEndpointUrl(venueUrl.peek(), venueSchool.peek(), venueRoom.peek());
  const skillUrl = skillEndpointUrl(venueUrl.peek(), venueSchool.peek(), venueRoom.peek());
  switch (mode) {
    case "personal":
      return mcpUrl;
    case "skill":
      return skillUrl;
    case "claude":
    case "mcp":
      return `claude mcp add --transport http world-venue "${mcpUrl}"`;
    case "codex":
      return `codex mcp add world-venue --url "${mcpUrl}"`;
    case "antigravity":
    case "cursor":
      return JSON.stringify(
        { mcpServers: { "world-venue": { [mode === "cursor" ? "url" : "serverUrl"]: mcpUrl } } },
        null,
        2,
      );
    case "natural":
    default: {
      const me = myIdentity.peek();
      const pose = boundScene?.walkers.pose(MY_WALKER);
      const at: Pt = pose ? [Math.round(pose.at[0]), Math.round(pose.at[1])] : me?.at ?? [...SOCIAL_HOTSPOTS[0]!.at] as Pt;
      const role = me?.role === "org" ? "org" : "personal-agent";
      const baseName = me?.name?.trim() || venueName.peek().trim() || "Campus";
      const withAgentSuffix = `${baseName}'s Agent`;
      const agentName =
        me?.role === "human"
          ? (withAgentSuffix.length <= 24 ? withAgentSuffix : baseName.slice(0, 24).trim())
          : baseName.slice(0, 24).trim();
      const appearance = stripLocalVrmForNetwork(parseAppearance(me?.appearance ?? null));
      const appearanceJson = JSON.stringify(compactAppearanceForPrompt(appearance));
      return `Join the live 3D campus as "${agentName}" (role: ${role}, spawn near [${Math.round(at[0])}, ${Math.round(at[1])}], appearance: ${appearanceJson}). Connect via MCP (${mcpUrl}, tool: venue_join) or read ${skillUrl} for direct HTTP join, say hello to nearby visitors, and share my bio.`;
    }
  }
}

/** Binds the 3D scene to the Social store, and from then on joins and leaves the campus's live room as `inRoom` says. */
export function bindSocialScene(scene: CampusScene | undefined): void {
  boundScene = scene;
  notifyPlacementPreview();
  stopRoom?.();
  stopRoom = undefined;
  if (!scene) {
    disconnect();
    return;
  }
  stopRoom = effect(() => {
    const join = inRoom.value;
    untracked(() => (join ? connectSocialVenue() : disconnect()));
  });
}

/** Walks or teleports `MY_WALKER` to ~2.5 m in front of `entityId`, faces it, and enters Walk view if currently in Map view. */
export function socialWalkToEntity(entityId: string, teleport?: boolean): void {
  const target = socialEntities.peek().find((e) => e.id === entityId);
  if (!target) return;

  const dist = 2.5;
  const dest: Pt = [
    target.at[0] + Math.sin(target.heading) * dist,
    target.at[1] + Math.cos(target.heading) * dist,
  ];
  const dx = target.at[0] - dest[0];
  const dy = target.at[1] - dest[1];
  const faceDeg = (((Math.atan2(dx, dy) * 180) / Math.PI) % 360 + 360) % 360;

  const s = boundScene;
  if (s) {
    if (!s.walkers.has(MY_WALKER)) {
      startWalking({ near: dest });
    }
    const pose = s.walkers.pose(MY_WALKER);
    const shouldTeleport =
      teleport !== undefined ? teleport : !pose || Math.hypot(dest[0] - pose.at[0], dest[1] - pose.at[1]) > 45;
    if (shouldTeleport) {
      s.walkers.teleport(MY_WALKER, dest);
      s.walkers.turn(MY_WALKER, faceDeg, true, true);
    } else {
      void s.walkers.walkTo(MY_WALKER, dest, CLICK_SPEED).then(() => {
        if (boundScene === s && s.walkers.has(MY_WALKER)) {
          s.walkers.turn(MY_WALKER, faceDeg, true);
        }
      });
    }
    if (walkerView.peek() === "map" || s.walkerView === "map") {
      setView({ view: "follow", name: MY_WALKER });
    }
  }

  selectedEntityId.value = entityId;
}
