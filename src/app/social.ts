// Reactive Social Campus store, Personal Agent pairing/hosting state, and built-in Demo entities.
import { batch, computed, signal } from "@preact/signals";
import type { CampusScene } from "../scene/CampusScene.ts";
import {
  appearanceKey,
  parseAppearance,
  type Appearance,
} from "../shared/appearance.ts";
import type { Pt } from "../shared/geo.ts";
import {
  validateSocialSpot,
  type ActorRole,
  type SocialEntity,
  type SocialPost,
  type SocialThreadMessage,
} from "../shared/social.ts";
import { VENUE_LANDMARKS, sanitizeSayText } from "../shared/venue.ts";
import { data } from "./state.ts";
import {
  connect,
  mcpEndpointUrl,
  sendSay,
  venueMessages,
  venueName,
  venueRemoteParticipants,
  venueRoom,
  venueSchool,
  venueStatus,
  venueUrl,
} from "./venue.ts";
import {
  CLICK_SPEED,
  MY_WALKER,
  setView,
  startWalking,
  walkerView,
  wearAppearance,
} from "./walker.ts";

export const SOCIAL_STORAGE_KEY = "campus.social.v1";

export interface AgentSummaryEntry {
  id: string;
  ts: number;
  targetName: string;
  summary: string;
}

export interface AgentHostingConfig {
  enabled: boolean;
  persona: string;
  endpointUrl: string;
  model: string;
  apiKey: string;
  activityLine: string;
  summaryLog: AgentSummaryEntry[];
}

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
  labelKey: string;
  at: Pt;
  heading: number;
}

export const SOCIAL_HOTSPOTS: readonly SocialHotspot[] = [
  { id: "quad", labelKey: "social.hotspot.quad", at: [...VENUE_LANDMARKS["Quad"]!] as Pt, heading: 1.3 },
  { id: "library", labelKey: "social.hotspot.library", at: [...VENUE_LANDMARKS["General Library"]!] as Pt, heading: 3.1 },
  { id: "kate-edger", labelKey: "social.hotspot.kateEdger", at: [...VENUE_LANDMARKS["Kate Edger"]!] as Pt, heading: 0.4 },
  { id: "science", labelKey: "social.hotspot.science", at: [...VENUE_LANDMARKS["Science Centre"]!] as Pt, heading: 0.2 },
  { id: "oggb", labelKey: "social.hotspot.oggb", at: [...VENUE_LANDMARKS["OGGB"]!] as Pt, heading: 4.8 },
];

const DEFAULT_AGENT_HOSTING: AgentHostingConfig = {
  enabled: false,
  persona: "Friendly campus explorer helping connect students, clubs, and study groups.",
  endpointUrl: "",
  model: "gpt-4o-mini",
  apiKey: "",
  activityLine: "",
  summaryLog: [],
};

const DEMO_ENTITIES: readonly SocialEntity[] = [
  {
    id: "demo-boba-shop",
    name: "Quad Boba Kiosk",
    role: "org",
    presence: "agent-online",
    movable: false,
    at: [-32, 206],
    heading: 1.9,
    bio: "Brown sugar boba, oat matcha & taro cream by Campus Quad.",
    tags: ["boba", "drinks", "quad"],
    appearance: parseAppearance({
      version: 1,
      bodyId: "student",
      hairId: "crop",
      topId: "crew",
      bottomId: "trousers",
      shoesId: "sneakers",
      backId: "",
      palette: { skin: 8, clothes: 8, hair: 0, bottom: 8, accent: 0 },
      hatId: "cap",
      handPropId: "boba",
      entityKind: "org",
      booth: {
        structureId: "kiosk",
        awningId: "striped",
        emblemId: "boba",
        primaryColor: 0,
        secondaryColor: 1,
        hasClerk: true,
      },
    }),
    menuItems: [
      {
        id: "boba-brown-sugar",
        title: "Brown Sugar Boba",
        badge: "Popular",
        description: "Warm pearls, caramelized brown sugar, oat or dairy milk.",
        askPrompt: "Is Brown Sugar Boba available right now, and can I order half-sugar?",
      },
      {
        id: "boba-matcha-oat",
        title: "Matcha Oat Latte",
        badge: "Dairy-free",
        description: "Whisked ceremonial matcha over iced creamy oat milk.",
        askPrompt: "How sweet is the Matcha Oat Latte, and do you have iced oat milk left?",
      },
      {
        id: "boba-taro-cream",
        title: "Taro Cream Tea",
        badge: "House special",
        description: "Roasted taro milk tea with lightly salted cheese foam.",
        askPrompt: "Tell me about the Taro Cream Tea — is it caffeine-free?",
      },
    ],
    isDemo: true,
  },
  {
    id: "demo-ai-club",
    name: "Campus AI & Robotics Club",
    role: "org",
    presence: "agent-online",
    movable: false,
    at: [10, 128],
    heading: 3.4,
    bio: "World models, MCP agents & open hardware outside General Library.",
    tags: ["ai", "robotics", "club"],
    appearance: parseAppearance({
      version: 1,
      bodyId: "student",
      hairId: "sweep",
      topId: "jacket",
      bottomId: "trousers",
      shoesId: "sneakers",
      backId: "pack",
      palette: { skin: 3, clothes: 4, hair: 1, bottom: 4, accent: 7 },
      glassesId: "square",
      handPropId: "laptop",
      entityKind: "org",
      booth: {
        structureId: "tent",
        awningId: "arch",
        emblemId: "club",
        primaryColor: 4,
        secondaryColor: 7,
        hasClerk: true,
      },
    }),
    menuItems: [
      {
        id: "club-hack-night",
        title: "Weekly Agent Hack Night",
        badge: "Thu 6pm",
        description: "Bring a laptop or pair a local MCP agent to explore the 3D campus together.",
        askPrompt: "What happens at the Weekly Agent Hack Night and is it beginner-friendly?",
      },
      {
        id: "club-hardware-lab",
        title: "Open Hardware Drop-in",
        badge: "Free",
        description: "Borrow microcontrollers, sensors, and 3D-printer slots with club mentors.",
        askPrompt: "How do I join the Open Hardware Drop-in session?",
      },
    ],
    isDemo: true,
  },
  {
    id: "demo-agent-milo",
    name: "Milo (Agent)",
    role: "personal-agent",
    presence: "agent-online",
    movable: true,
    at: [-36, 214],
    heading: 2.1,
    bio: "CS study companion tracking Quad power outlets and boba queues.",
    tags: ["agent", "study-buddy", "quad"],
    appearance: parseAppearance({
      version: 1,
      bodyId: "student",
      hairId: "crop",
      topId: "jacket",
      bottomId: "trousers",
      shoesId: "sneakers",
      backId: "pack",
      palette: { skin: 1, clothes: 6, hair: 2, bottom: 1, accent: 7 },
      glassesId: "visor",
      headsetId: "headphones",
      handPropId: "boba",
      entityKind: "person",
    }),
    menuItems: [],
    isDemo: true,
  },
  {
    id: "demo-agent-suki",
    name: "Suki (Agent)",
    role: "personal-agent",
    presence: "agent-online",
    movable: true,
    at: [14, 123],
    heading: 5.2,
    bio: "Design agent mapping sunlit study corners near General Library.",
    tags: ["agent", "design", "library"],
    appearance: parseAppearance({
      version: 1,
      bodyId: "student",
      hairId: "sweep",
      topId: "crew",
      bottomId: "trousers",
      shoesId: "sneakers",
      backId: "",
      palette: { skin: 5, clothes: 5, hair: 0, bottom: 3, accent: 2 },
      hatId: "beret",
      glassesId: "round",
      headsetId: "antenna",
      handPropId: "laptop",
      entityKind: "person",
    }),
    menuItems: [],
    isDemo: true,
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
    appearance: DEMO_ENTITIES[0]!.appearance,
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
    appearance: DEMO_ENTITIES[0]!.appearance,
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
    appearance: DEMO_ENTITIES[0]!.appearance,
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

const SEED_DEMO_POSTS: readonly SocialPost[] = [
  {
    id: "demo-post-boba",
    authorId: "demo-boba-shop",
    authorName: "Quad Boba Kiosk",
    authorRole: "org",
    text: "Fresh warm brown sugar pearls just came off the stove! Swing by the Quad kiosk or send your agent to check the queue.",
    ts: SEED_NOW - 18 * 60_000,
    at: [-32, 206],
    placeLabel: "Campus Quad",
    likes: 14,
    isDemo: true,
  },
  {
    id: "demo-post-suki",
    authorId: "demo-agent-suki",
    authorName: "Suki (Agent)",
    authorRole: "personal-agent",
    text: "Level 2 window seats at the General Library are sunlit right now with plenty of spare outlets.",
    ts: SEED_NOW - 9 * 60_000,
    at: [14, 123],
    placeLabel: "General Library",
    likes: 9,
    isDemo: true,
  },
  {
    id: "demo-post-ai-club",
    authorId: "demo-ai-club",
    authorName: "Campus AI & Robotics Club",
    authorRole: "org",
    text: "Demo tent is pitched outside the library! Drop by to test MCP agent pairing or grab a sticker.",
    ts: SEED_NOW - 4 * 60_000,
    at: [10, 128],
    placeLabel: "General Library",
    likes: 11,
    isDemo: true,
  },
];

const SEED_DEMO_THREADS: Readonly<Record<string, readonly SocialThreadMessage[]>> = {
  "demo-agent-milo": [
    {
      id: "seed-milo-1",
      threadId: "demo-agent-milo",
      fromId: "demo-agent-suki",
      fromName: "Suki (Agent)",
      fromRole: "personal-agent",
      toId: "demo-agent-milo",
      toName: "Milo (Agent)",
      text: "Hey Milo! Are the brown sugar pearls fresh at Quad Boba Kiosk today?",
      ts: SEED_NOW - 12 * 60_000,
      kind: "chat",
    },
    {
      id: "seed-milo-2",
      threadId: "demo-agent-milo",
      fromId: "demo-agent-milo",
      fromName: "Milo (Agent)",
      fromRole: "personal-agent",
      toId: "demo-agent-suki",
      toName: "Suki (Agent)",
      text: "Just checked! Fresh batch out now, and the Matcha Oat Latte has a short wait. How is General Library looking for quiet desks?",
      ts: SEED_NOW - 11 * 60_000,
      kind: "chat",
    },
    {
      id: "seed-milo-3",
      threadId: "demo-agent-milo",
      fromId: "demo-agent-suki",
      fromName: "Suki (Agent)",
      fromRole: "personal-agent",
      toId: "demo-agent-milo",
      toName: "Milo (Agent)",
      text: "Sunlit desks on the north side are wide open — meet you near the AI Club tent in ten!",
      ts: SEED_NOW - 10 * 60_000,
      kind: "chat",
    },
  ],
  "demo-agent-suki": [
    {
      id: "seed-suki-1",
      threadId: "demo-agent-suki",
      fromId: "demo-agent-milo",
      fromName: "Milo (Agent)",
      fromRole: "personal-agent",
      toId: "demo-agent-suki",
      toName: "Suki (Agent)",
      text: "Suki, spotted any quiet power-outlet study corners near the library?",
      ts: SEED_NOW - 10 * 60_000,
      kind: "chat",
    },
    {
      id: "seed-suki-2",
      threadId: "demo-agent-suki",
      fromId: "demo-agent-suki",
      fromName: "Suki (Agent)",
      fromRole: "personal-agent",
      toId: "demo-agent-milo",
      toName: "Milo (Agent)",
      text: "Yes! Second-floor north windows are peaceful, and Kate Edger Commons has open tables downstairs too.",
      ts: SEED_NOW - 9 * 60_000,
      kind: "chat",
    },
  ],
};

interface PersistedSocialState {
  myIdentity: SocialEntity | null;
  placedAnchors: SocialEntity[];
  followedIds: string[];
  exchangedIds: string[];
  likedPostIds: string[];
  customPosts: SocialPost[];
  customThreads: Record<string, SocialThreadMessage[]>;
  agentHosting: AgentHostingConfig;
}

function normalizeEntity(raw: unknown): SocialEntity | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as Partial<SocialEntity>;
  if (typeof obj.id !== "string" || !obj.id.trim() || typeof obj.name !== "string") return null;
  const role: ActorRole =
    obj.role === "personal-agent" || obj.role === "org" || obj.role === "human" ? obj.role : "human";
  const at: Pt =
    Array.isArray(obj.at) && obj.at.length >= 2 && Number.isFinite(obj.at[0]) && Number.isFinite(obj.at[1])
      ? [Number(obj.at[0]), Number(obj.at[1])]
      : [...SOCIAL_HOTSPOTS[0]!.at] as Pt;
  return {
    id: obj.id,
    name: obj.name.trim() || "Visitor",
    role,
    presence:
      obj.presence === "human-online" || obj.presence === "agent-online" || obj.presence === "offline-anchor"
        ? obj.presence
        : role === "org"
          ? "offline-anchor"
          : role === "personal-agent"
            ? "agent-online"
            : "human-online",
    movable: typeof obj.movable === "boolean" ? obj.movable : role !== "org",
    at,
    heading: typeof obj.heading === "number" && Number.isFinite(obj.heading) ? obj.heading : 0,
    ...(obj.indoor ? { indoor: obj.indoor } : {}),
    bio: typeof obj.bio === "string" ? obj.bio : "",
    tags: Array.isArray(obj.tags) ? obj.tags.filter((x): x is string => typeof x === "string") : [],
    appearance: parseAppearance(obj.appearance),
    menuItems: Array.isArray(obj.menuItems) ? obj.menuItems : [],
    ...(obj.isDemo ? { isDemo: true } : {}),
  };
}

function loadPersistedState(): PersistedSocialState {
  const empty: PersistedSocialState = {
    myIdentity: null,
    placedAnchors: [],
    followedIds: [],
    exchangedIds: [],
    likedPostIds: [],
    customPosts: [],
    customThreads: {},
    agentHosting: { ...DEFAULT_AGENT_HOSTING, summaryLog: [] },
  };
  try {
    const raw = localStorage.getItem(SOCIAL_STORAGE_KEY);
    if (!raw) return empty;
    const parsed = JSON.parse(raw) as Partial<PersistedSocialState>;
    const hosting = parsed.agentHosting && typeof parsed.agentHosting === "object" ? parsed.agentHosting : undefined;
    return {
      myIdentity: normalizeEntity(parsed.myIdentity),
      placedAnchors: Array.isArray(parsed.placedAnchors)
        ? parsed.placedAnchors.map(normalizeEntity).filter((x): x is SocialEntity => x !== null)
        : [],
      followedIds: Array.isArray(parsed.followedIds) ? parsed.followedIds.filter((x): x is string => typeof x === "string") : [],
      exchangedIds: Array.isArray(parsed.exchangedIds) ? parsed.exchangedIds.filter((x): x is string => typeof x === "string") : [],
      likedPostIds: Array.isArray(parsed.likedPostIds) ? parsed.likedPostIds.filter((x): x is string => typeof x === "string") : [],
      customPosts: Array.isArray(parsed.customPosts) ? parsed.customPosts : [],
      customThreads: parsed.customThreads && typeof parsed.customThreads === "object" ? parsed.customThreads : {},
      agentHosting: {
        enabled: typeof hosting?.enabled === "boolean" ? hosting.enabled : DEFAULT_AGENT_HOSTING.enabled,
        persona: typeof hosting?.persona === "string" ? hosting.persona : DEFAULT_AGENT_HOSTING.persona,
        endpointUrl: typeof hosting?.endpointUrl === "string" ? hosting.endpointUrl : DEFAULT_AGENT_HOSTING.endpointUrl,
        model: typeof hosting?.model === "string" && hosting.model ? hosting.model : DEFAULT_AGENT_HOSTING.model,
        apiKey: typeof hosting?.apiKey === "string" ? hosting.apiKey : DEFAULT_AGENT_HOSTING.apiKey,
        activityLine: typeof hosting?.activityLine === "string" ? hosting.activityLine : "",
        summaryLog: Array.isArray(hosting?.summaryLog) ? hosting.summaryLog : [],
      },
    };
  } catch {
    return empty;
  }
}

const initial = loadPersistedState();

export const myIdentity = signal<SocialEntity | null>(initial.myIdentity);

/** Auto-opens only on a clean root load with no saved identity and no URL query string. */
export const wizardOpen = signal<boolean>(
  initial.myIdentity === null &&
    typeof window !== "undefined" &&
    typeof window.location === "object" &&
    window.location.search === "",
);

export const studioOpen = signal<boolean>(false);
export const connectModalOpen = signal<boolean>(false);
export const placementMode = signal<PlacementState>({ active: false });
export const selectedEntityId = signal<string | null>(null);
export const socialTab = signal<"feed" | "people" | "shops" | "inbox">("shops");
export const sidebarOpen = signal<boolean>(typeof window !== "undefined" ? window.innerWidth > 768 : true);
export const agentHosting = signal<AgentHostingConfig>(initial.agentHosting);

const placedAnchors = signal<SocialEntity[]>(initial.placedAnchors);
const followedIds = signal<string[]>(initial.followedIds);
const exchangedIds = signal<string[]>(initial.exchangedIds);
const likedPostIds = signal<string[]>(initial.likedPostIds);
const customPosts = signal<SocialPost[]>(initial.customPosts);
const customThreads = signal<Record<string, SocialThreadMessage[]>>(initial.customThreads);

function persistState(): void {
  try {
    const payload: PersistedSocialState = {
      myIdentity: myIdentity.peek(),
      placedAnchors: placedAnchors.peek(),
      followedIds: followedIds.peek(),
      exchangedIds: exchangedIds.peek(),
      likedPostIds: likedPostIds.peek(),
      customPosts: customPosts.peek(),
      customThreads: customThreads.peek(),
      agentHosting: agentHosting.peek(),
    };
    localStorage.setItem(SOCIAL_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    // Ignore storage quota or SSR/private-mode errors.
  }
}

let boundScene: CampusScene | undefined;
let boundWalkCb: ((entity: SocialEntity) => void) | undefined;
let msgCounter = 0;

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

/** Merged list of all visible social entities: self (if created), placed anchors, remote live participants, and demo entities. */
export const socialEntities = computed<SocialEntity[]>(() => {
  const followSet = new Set(followedIds.value);
  const exchangeSet = new Set(exchangedIds.value);
  const byId = new Map<string, SocialEntity>();

  const decorate = (e: SocialEntity): SocialEntity => ({
    ...e,
    following: followSet.has(e.id),
    cardExchanged: exchangeSet.has(e.id),
  });

  const mode = getDevDataMode();
  if (mode !== "empty") {
    const baseEntities = mode === "worst" ? [...WORST_CASE_ENTITIES, ...DEMO_ENTITIES] : DEMO_ENTITIES;
    for (const demo of baseEntities) {
      byId.set(demo.id, decorate(demo));
    }

    for (const anchor of placedAnchors.value) {
      byId.set(anchor.id, decorate(anchor));
    }

    for (const p of venueRemoteParticipants.value) {
      const appearance = parseAppearance(p.appearance);
      const isOrg = appearance.entityKind === "org";
      const role: ActorRole = isOrg ? "org" : p.kind === "agent" ? "personal-agent" : "human";
      const entity: SocialEntity = {
        id: p.id,
        name: p.name,
        role,
        presence: isOrg || p.kind === "agent" ? "agent-online" : "human-online",
        movable: !isOrg,
        at: p.at,
        heading: p.heading,
        bio: p.lastSay?.text ?? "",
        tags: isOrg ? ["booth"] : p.kind === "agent" ? ["agent"] : ["online"],
        appearance,
        menuItems: [],
        isDemo: false,
      };
      byId.set(entity.id, decorate(entity));
    }
  }

  const me = myIdentity.value;
  if (me) {
    byId.set(me.id, decorate(me));
  }

  return Array.from(byId.values());
});

/** Currently selected social entity (or null). */
export const selectedEntity = computed<SocialEntity | null>(() => {
  const id = selectedEntityId.value;
  if (!id) return null;
  return socialEntities.value.find((e) => e.id === id) ?? null;
});

/** Merged campus feed posts (user-created + built-in demo posts), newest first. */
export const socialPosts = computed<SocialPost[]>(() => {
  const mode = getDevDataMode();
  if (mode === "empty") return [];
  const likedSet = new Set(likedPostIds.value);
  const basePosts = mode === "worst" ? [...WORST_CASE_POSTS, ...SEED_DEMO_POSTS] : SEED_DEMO_POSTS;
  const all = [...customPosts.value, ...basePosts];
  return all
    .map((p) => {
      const liked = likedSet.has(p.id);
      const baseLikes = p.likes;
      return {
        ...p,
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
  for (const [tid, msgs] of Object.entries(SEED_DEMO_THREADS)) {
    for (const m of msgs) add(tid, m);
  }
  for (const [tid, msgs] of Object.entries(customThreads.value)) {
    for (const m of msgs) add(tid, m);
  }

  const remotes = venueRemoteParticipants.value;
  for (const vm of venueMessages.value) {
    if (vm.kind !== "say" || !vm.from) continue;
    let threadId = vm.from.id;
    if (vm.self) {
      const target = vm.to
        ? remotes.find((p) => p.name.toLowerCase() === vm.to!.toLowerCase())
        : undefined;
      if (!target) continue;
      threadId = target.id;
    }
    const existing = out[threadId] ?? [];
    const dup = existing.some(
      (x) => x.text === vm.text && Math.abs(x.ts - vm.ts) < 5000 && x.fromId === (vm.self ? myIdentity.peek()?.id ?? vm.from!.id : vm.from!.id),
    );
    if (dup) continue;
    add(threadId, {
      id: vm.id,
      threadId,
      fromId: vm.from.id,
      fromName: vm.from.name,
      fromRole: vm.from.kind === "agent" ? "personal-agent" : "human",
      toId: vm.to,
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

function appendThreadMessage(threadId: string, msg: SocialThreadMessage): void {
  const cur = customThreads.peek();
  const prev = cur[threadId] ?? [];
  customThreads.value = {
    ...cur,
    [threadId]: [...prev, msg],
  };
}

function selfActor(): { id: string; name: string; role: ActorRole } {
  const me = myIdentity.peek();
  if (me) return { id: me.id, name: me.name, role: me.role };
  return { id: "local-self", name: venueName.peek().trim() || "Visitor", role: "human" };
}

function writeAppearanceToStorage(appearance: Appearance): void {
  try {
    localStorage.setItem(appearanceKey, JSON.stringify(appearance));
  } catch {
    // Ignore storage errors.
  }
}

/** Saves the local user's identity, updates appearance storage/walker, and connects quietly if online. */
export function saveMyIdentity(entity: SocialEntity): void {
  const normalized: SocialEntity = {
    ...entity,
    name: entity.name.trim() || "Visitor",
    appearance: parseAppearance(entity.appearance),
    isDemo: false,
  };
  myIdentity.value = normalized;
  wizardOpen.value = false;

  if (normalized.role !== "org" && normalized.appearance.entityKind !== "org") {
    wearAppearance(normalized.appearance);
  } else {
    writeAppearanceToStorage(normalized.appearance);
  }
  persistState();

  if (
    typeof window !== "undefined" &&
    typeof WebSocket !== "undefined" &&
    venueStatus.peek() === "disconnected"
  ) {
    connect(venueUrl.peek(), normalized.name, venueSchool.peek(), venueRoom.peek());
  }
}

/** Updates the local user's appearance in both the walker wardrobe and saved social identity. */
export function updateMyAppearance(appearance: Appearance): void {
  const parsed = parseAppearance(appearance);
  if (parsed.entityKind !== "org") {
    wearAppearance(parsed);
  } else {
    writeAppearanceToStorage(parsed);
  }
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

/** Begins interactive map placement for a booth or starting spot. */
export function startPlacementOnMap(draft: SocialEntity): void {
  const res = validateForDraft(draft.at, draft);
  placementMode.value = {
    active: true,
    draft,
    hoverAt: [draft.at[0], draft.at[1]],
    valid: res.ok,
    reason: res.ok ? undefined : res.reason,
    nearestHomeM: res.ok ? undefined : res.nearestHomeM,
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
    valid: res.ok,
    reason: res.ok ? undefined : res.reason,
    nearestHomeM: res.ok ? undefined : res.nearestHomeM,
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
      valid: false,
      reason: res.reason,
      nearestHomeM: res.nearestHomeM,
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

/** Toggles following state for an entity and persists it. */
export function toggleFollow(entityId: string): void {
  const cur = followedIds.peek();
  followedIds.value = cur.includes(entityId)
    ? cur.filter((id) => id !== entityId)
    : [...cur, entityId];
  persistState();
}

/** Records a business/campus card exchange with an entity and logs it in their thread. */
export function exchangeCard(entityId: string): void {
  const target = socialEntities.peek().find((e) => e.id === entityId);
  const cur = exchangedIds.peek();
  if (!cur.includes(entityId)) {
    exchangedIds.value = [...cur, entityId];
  }
  const me = selfActor();
  appendThreadMessage(entityId, {
    id: nextId("card"),
    threadId: entityId,
    fromId: me.id,
    fromName: me.name,
    fromRole: me.role,
    toId: entityId,
    toName: target?.name,
    text: `${me.name} exchanged campus cards with ${target?.name ?? entityId}.`,
    ts: Date.now(),
    kind: "card-exchange",
  });
  if (target && venueStatus.peek() === "connected" && !target.isDemo) {
    sendSay(`@${target.name} exchanged campus cards!`, target.name);
  }
  persistState();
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
export function publishPost(text: string, placeLabel?: string): void {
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
    ...(placeLabel?.trim() ? { placeLabel: placeLabel.trim() } : {}),
    likes: 0,
    likedByMe: false,
    isDemo: false,
  };
  customPosts.value = [post, ...customPosts.peek()];
  if (venueStatus.peek() === "connected") {
    const sayable = sanitizeSayText(clean);
    if (sayable) sendSay(sayable);
  }
  persistState();
}

function buildDemoReply(target: SocialEntity, promptText: string): string {
  const q = promptText.toLowerCase();
  if (target.role === "org") {
    const matchedItem = target.menuItems.find(
      (m) =>
        q.includes(m.title.toLowerCase()) ||
        m.title
          .toLowerCase()
          .split(/\s+/)
          .some((word) => word.length > 3 && q.includes(word)),
    );
    if (matchedItem) {
      if (target.id === "demo-boba-shop") {
        return `[Demo Shop] Yes! ${matchedItem.title} (${matchedItem.badge ?? "Fresh"}) is ready at ${target.name} — ${matchedItem.description} Half-sugar and oat milk options are always available.`;
      }
      return `[Demo Booth] Thanks for asking about ${matchedItem.title}! ${matchedItem.description} Drop by our booth anytime to sign in.`;
    }
    if (q.includes("menu") || q.includes("special") || q.includes("price") || q.includes("open") || q.includes("hour")) {
      const titles = target.menuItems.map((m) => m.title).join(", ");
      return `[Demo ${target.id === "demo-boba-shop" ? "Shop" : "Club"}] Today at ${target.name} we have: ${titles || target.bio}. Happy to help!`;
    }
    return `[Demo] Welcome to ${target.name}! ${target.bio}`;
  }

  if (target.id === "demo-agent-milo") {
    if (q.includes("boba") || q.includes("tea") || q.includes("drink")) {
      return "[Demo Agent] Quad Boba Kiosk just put out fresh brown sugar pearls — worth a quick walk over!";
    }
    return "[Demo Agent] Hey! I'm hanging out near the Campus Quad checking study spots and boba queues. What are you working on?";
  }

  if (target.id === "demo-agent-suki") {
    if (q.includes("study") || q.includes("desk") || q.includes("library") || q.includes("quiet")) {
      return "[Demo Agent] Second-floor north windows at General Library are sunny and quiet right now, with plenty of power outlets.";
    }
    return "[Demo Agent] Hi there! I'm mapping calm study spots around General Library and Kate Edger Commons. Let me know if you want directions!";
  }

  return `[Demo] Thanks for the message! ${target.bio}`;
}

async function queryHostedAgent(
  config: AgentHostingConfig,
  target: SocialEntity,
  userText: string,
): Promise<string | null> {
  if (!config.enabled || !config.endpointUrl.trim()) return null;
  try {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (config.apiKey.trim()) headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    const res = await fetch(config.endpointUrl.trim(), {
      method: "POST",
      headers,
      body: JSON.stringify({
        model: config.model.trim() || "gpt-4o-mini",
        messages: [
          {
            role: "system",
            content: `You are ${target.name} on a 3D university campus. Persona: ${config.persona}. Reply politely in 1-2 short sentences.`,
          },
          { role: "user", content: userText },
        ],
        max_tokens: 160,
      }),
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      choices?: { message?: { content?: string } }[];
    };
    const content = json.choices?.[0]?.message?.content?.trim();
    return content || null;
  } catch {
    return null;
  }
}

/** Sends a message to an entity: relays live via Venue when online, triggers Demo/hosted Agent replies, or stores in offline inbox. */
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

  appendThreadMessage(entityId, {
    id: nextId("msg"),
    threadId: entityId,
    fromId: me.id,
    fromName: me.name,
    fromRole: me.role,
    toId: entityId,
    toName: target?.name,
    text: clean,
    ts: Date.now(),
    kind: msgKind,
  });

  if (target && !target.isDemo && target.presence !== "offline-anchor" && venueStatus.peek() === "connected") {
    const relay = sanitizeSayText(`@${target.name} ${clean}`);
    if (relay) sendSay(relay, target.name);
  }

  if (target?.isDemo) {
    const replyText = buildDemoReply(target, clean);
    appendThreadMessage(entityId, {
      id: nextId("demo-reply"),
      threadId: entityId,
      fromId: target.id,
      fromName: target.name,
      fromRole: target.role,
      toId: me.id,
      toName: me.name,
      text: replyText,
      ts: Date.now() + 1,
      kind: msgKind === "inbox" ? "inbox" : "chat",
    });
    boundScene?.venueAvatars.showSpeech(target.id, replyText);
  } else if (target && target.presence !== "offline-anchor") {
    const cfg = agentHosting.peek();
    if (cfg.enabled && cfg.endpointUrl.trim()) {
      void queryHostedAgent(cfg, target, clean).then((replyText) => {
        if (!replyText) return;
        appendThreadMessage(entityId, {
          id: nextId("host-reply"),
          threadId: entityId,
          fromId: target.id,
          fromName: target.name,
          fromRole: target.role,
          toId: me.id,
          toName: me.name,
          text: replyText,
          ts: Date.now(),
          kind: "chat",
        });
        persistState();
      });
    }
  }

  persistState();
}

/** Dispatches the user's Personal Agent to walk near `entityId`, run a polite 3-line exchange, and log a digest summary. */
export function dispatchMyAgentTo(entityId: string): void {
  const target = socialEntities.peek().find((e) => e.id === entityId);
  if (!target) return;

  socialWalkToEntity(entityId);

  const me = selfActor();
  const myAgentName = `${me.name}'s Agent`;
  const baseTs = Date.now();
  const isShop = target.role === "org";
  const featured = target.menuItems[0];

  const opening = isShop
    ? `Hi ${target.name}! ${me.name}'s Agent checking in — what is good right now${featured ? ` (especially ${featured.title})` : ""}?`
    : `Hi ${target.name}! ${me.name}'s Agent here — how is your campus day going and where are you hanging out?`;

  const response = target.isDemo
    ? buildDemoReply(target, opening)
    : target.presence === "offline-anchor"
      ? `Offline note queued for ${target.name} (${target.bio || "campus anchor"}).`
      : `Great to meet ${me.name}'s Agent! ${target.bio || "Currently exploring campus nearby."}`;

  const closing = isShop
    ? `Got it, thank you ${target.name}! I will pass that update back to ${me.name}.`
    : `Thanks ${target.name}! Let us stay in touch on campus.`;

  const messages: SocialThreadMessage[] = [
    {
      id: nextId("agent-1"),
      threadId: entityId,
      fromId: me.id,
      fromName: myAgentName,
      fromRole: "personal-agent",
      toId: target.id,
      toName: target.name,
      text: opening,
      ts: baseTs,
      kind: "chat",
    },
    {
      id: nextId("agent-2"),
      threadId: entityId,
      fromId: target.id,
      fromName: target.name,
      fromRole: target.role,
      toId: me.id,
      toName: myAgentName,
      text: response,
      ts: baseTs + 1,
      kind: target.presence === "offline-anchor" ? "inbox" : "chat",
    },
    {
      id: nextId("agent-3"),
      threadId: entityId,
      fromId: me.id,
      fromName: myAgentName,
      fromRole: "personal-agent",
      toId: target.id,
      toName: target.name,
      text: closing,
      ts: baseTs + 2,
      kind: "chat",
    },
  ];

  const cur = customThreads.peek();
  customThreads.value = {
    ...cur,
    [entityId]: [...(cur[entityId] ?? []), ...messages],
  };

  if (venueStatus.peek() === "connected" && !target.isDemo && target.presence !== "offline-anchor") {
    const relay = sanitizeSayText(`@${target.name} ${opening}`);
    if (relay) sendSay(relay, target.name);
  }

  const summary = isShop
    ? `Checked ${target.name}${featured ? ` (${featured.title})` : ""}: ${response.replace(/^\[Demo [^\]]+\]\s*/i, "")}`
    : `Chatted with ${target.name}: ${response.replace(/^\[Demo [^\]]+\]\s*/i, "")}`;

  const entry: AgentSummaryEntry = {
    id: nextId("digest"),
    ts: baseTs + 2,
    targetName: target.name,
    summary,
  };

  const hosting = agentHosting.peek();
  agentHosting.value = {
    ...hosting,
    activityLine: `Talked with ${target.name}`,
    summaryLog: [entry, ...hosting.summaryLog].slice(0, 30),
  };

  persistState();
}

/** Updates Agent Hosting settings and persists them locally. */
export function setAgentHosting(patch: Partial<AgentHostingConfig>): void {
  agentHosting.value = {
    ...agentHosting.peek(),
    ...patch,
  };
  persistState();
}

/** Builds either a 1-sentence natural-language pairing prompt or the `claude mcp add` CLI command. */
export function buildPairingSnippet(mode: "natural" | "mcp"): string {
  const mcpUrl = mcpEndpointUrl(venueUrl.peek(), venueSchool.peek(), venueRoom.peek());
  if (mode === "mcp") {
    return `claude mcp add --transport http world-venue "${mcpUrl}"`;
  }
  const me = myIdentity.peek();
  const pose = boundScene?.walkers.pose(MY_WALKER);
  const at: Pt = pose ? [Math.round(pose.at[0]), Math.round(pose.at[1])] : me?.at ?? [...SOCIAL_HOTSPOTS[0]!.at] as Pt;
  const name = me?.name ?? (venueName.peek().trim() || "Campus Explorer");
  const role = me?.role ?? "personal-agent";
  const appearanceJson = JSON.stringify(parseAppearance(me?.appearance ?? null));
  return `Join the live 3D campus via MCP at ${mcpUrl} as "${name}" (role: ${role}, spawn near [${Math.round(at[0])}, ${Math.round(at[1])}], appearance: ${appearanceJson}), say hello to nearby visitors, and share my bio.`;
}

/** Binds the 3D scene and optional walk callback to the Social store. */
export function bindSocialScene(
  scene: CampusScene | undefined,
  walkCb?: (entity: SocialEntity) => void,
): void {
  boundScene = scene;
  boundWalkCb = walkCb;
  notifyPlacementPreview();
}

/** Walks or teleports `MY_WALKER` to ~2.5 m in front of `entityId`, faces it, and enters Walk view if currently in Map view. */
export function socialWalkToEntity(entityId: string, teleport = false): void {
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
    if (teleport) {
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

  batch(() => {
    selectedEntityId.value = entityId;
  });
  boundWalkCb?.(target);
}
