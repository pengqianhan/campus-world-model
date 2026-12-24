// Browser client for the rooms of the World Venue protocol (world-venue/2, docs/venue-protocol-v2.md, section 3).
// Works identically in Map mode, Walk mode, and Study Quest.
import { batch, computed, signal } from "@preact/signals";
import { school } from "@school";
import type { CampusScene } from "../scene/CampusScene.ts";
import { localAppearance, stripLocalVrmForNetwork, type Appearance } from "../shared/appearance.ts";
import type { Pt } from "../shared/geo.ts";
import {
  HEAR_RADIUS_M,
  MAX_AGENT_BACK_TO_BACK,
  MAX_SAY_CHARS,
  SAY_COOLDOWN_MS,
  VENUE_PROTOCOL,
  distanceM,
  normalizeVenueId,
  sanitizeName,
  sanitizeSayText,
  type ActorKind,
  type ClientMessage,
  type EmoteKind,
  type Participant,
  type ServerMessage,
  type VenueErrorCode,
  type VenueEvent,
  type VenueLimits,
} from "../shared/venue.ts";
import { MY_WALKER } from "./walker.ts";

const ENV_VENUE_URL = (import.meta.env.VITE_VENUE_URL as string | undefined)?.trim().replace(/\/+$/, "");
export const DEFAULT_VENUE_URL = ENV_VENUE_URL || "http://localhost:8787";
const URL_STORAGE_KEY = "campus-venue:url";
const NAME_STORAGE_KEY = "campus-venue:name";
const MAX_MESSAGES = 120;
const POSE_MIN_INTERVAL_MS = 100; // <= 10 Hz
const HEARTBEAT_MS = 30_000;

export type VenueStatus = "disconnected" | "connecting" | "connected" | "error";

export interface VenueChatMessage {
  id: string;
  seq: number;
  ts: number;
  kind: "say" | "join" | "leave" | "emote" | "guardrail" | "system";
  from?: { id: string; name: string; kind: ActorKind };
  text: string;
  distanceM?: number;
  untrusted?: true;
  self?: boolean;
}

/**
 * Why the room did not take this page in, when another try would end the same: it speaks another version of the
 * protocol, or it does not take the visitor's name.
 */
export type VenueProblem = "version" | "name";

/** What a signed-in visitor joins with (src/app/account.ts): a contact card, and the device that shows it is theirs. */
export interface WalkContact {
  card: string;
  key: string;
  sign: (host: string, pathAndQuery: string, nonce: string) => Promise<string>;
}

export type RelativeDir = "ahead" | "right" | "behind" | "left";

export interface NearbyVenueParticipant {
  participant: Participant;
  distanceM: number;
  direction: RelativeDir;
}

function relativeDirection(selfAt: Pt, selfHeadingRad: number, targetAt: Pt): RelativeDir {
  const bearingRad = Math.atan2(targetAt[0] - selfAt[0], targetAt[1] - selfAt[1]);
  const diffDeg = ((((bearingRad - selfHeadingRad) * 180) / Math.PI) % 360 + 540) % 360 - 180;
  if (Math.abs(diffDeg) <= 45) return "ahead";
  if (diffDeg > 45 && diffDeg < 135) return "right";
  if (diffDeg < -45 && diffDeg > -135) return "left";
  return "behind";
}

function isLoopbackHost(hostname: string): boolean {
  const h = hostname.toLowerCase();
  return h === "localhost" || h === "127.0.0.1" || h === "[::1]" || h === "::1";
}

function isLoopbackUrl(raw: string): boolean {
  try {
    return isLoopbackHost(new URL(raw).hostname);
  } catch {
    return false;
  }
}

/**
 * Picks the initial Venue URL for the UI. If the build has a public `VITE_VENUE_URL`
 * and the page is not served from localhost, ignore a stale loopback URL left over
 * in `localStorage` from earlier failed or local clicks.
 */
export function resolveInitialVenueUrl(
  stored: string | null,
  envUrl: string | undefined,
  pageHostname: string,
): string {
  const cleanEnv = envUrl?.trim().replace(/\/+$/, "");
  const fallback = cleanEnv || "http://localhost:8787";
  const cleanStored = stored?.trim().replace(/\/+$/, "");
  if (!cleanStored) return fallback;
  if (cleanEnv && !isLoopbackHost(pageHostname) && isLoopbackUrl(cleanStored)) {
    return cleanEnv;
  }
  return cleanStored;
}

function readInitialVenueUrl(): string {
  try {
    const stored = localStorage.getItem(URL_STORAGE_KEY);
    const host = typeof window !== "undefined" ? window.location.hostname : "";
    return resolveInitialVenueUrl(stored, ENV_VENUE_URL, host);
  } catch {
    return DEFAULT_VENUE_URL;
  }
}

function readStorage(key: string, fallback: string): string {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

function writeStorage(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Ignore storage errors (private browsing, quota).
  }
}

export const venueStatus = signal<VenueStatus>("disconnected");
export const venueError = signal<string | null>(null);
export const venueProblem = signal<VenueProblem | null>(null);
export const venueSelf = signal<Participant | null>(null);
/** Walkers this visitor has hidden. Everyone gets a new id at each join, so it holds for the walker's stay. */
const hiddenIds = signal<ReadonlySet<string>>(new Set());
export const venueParticipants = signal<Participant[]>([]);
export const venueMessages = signal<VenueChatMessage[]>([]);
export const venueUrl = signal<string>(readInitialVenueUrl());
export const venueName = signal<string>(readStorage(NAME_STORAGE_KEY, ""));
export const venueSchool = signal<string>(school.id);
export const venueRoom = signal<string>("main");
export const venueLimits = signal<VenueLimits>({
  hearRadiusM: HEAR_RADIUS_M,
  sayCooldownMs: SAY_COOLDOWN_MS,
  maxSayChars: MAX_SAY_CHARS,
  maxAgentBackToBack: MAX_AGENT_BACK_TO_BACK,
});

/** The others in the room, without those this visitor has hidden. */
export const venueRemoteParticipants = computed<Participant[]>(() => {
  const selfId = venueSelf.value?.id;
  return venueParticipants.value.filter((p) => p.id !== selfId && !hiddenIds.value.has(p.id));
});

/** Takes a walker and their words out of this page. They are not told, and the others still see them. */
export function hideVenueParticipant(id: string): void {
  hiddenIds.value = new Set([...hiddenIds.peek(), id]);
  venueMessages.value = venueMessages.peek().filter((m) => m.from?.id !== id);
}

/** Remote participants currently within hearing radius (<= 25 m). */
export const venueNearbyParticipants = computed<NearbyVenueParticipant[]>(() => {
  const me = venueSelf.value;
  const radius = venueLimits.value.hearRadiusM;
  if (!me) return [];
  const out: NearbyVenueParticipant[] = [];
  for (const p of venueRemoteParticipants.value) {
    const d = distanceM(me.at, p.at);
    if (d <= radius) {
      out.push({
        participant: p,
        distanceM: Math.round(d * 10) / 10,
        direction: relativeDirection(me.at, me.heading, p.at),
      });
    }
  }
  return out.sort((a, b) => a.distanceM - b.distanceM);
});

export interface ConnectJoinOptions {
  at?: Pt;
  heading?: number;
  appearance?: Appearance;
}

let boundScene: CampusScene | undefined;
let ws: WebSocket | null = null;
let heartbeatTimer = 0;
let reconnectTimer = 0;
let reconnectAttempts = 0;
let wantConnected = false;
let lastConnectArgs: {
  url: string;
  name: string;
  schoolId: string;
  room: string;
  joinOpts?: ConnectJoinOptions;
} | null = null;
let lastPoseSentMs = 0;
let lastPoseAt: Pt | null = null;
let lastPoseHeading: number | null = null;
let localMsgSeq = 0;
/** How many times this page has begun to join. The server's count of events can begin again, so a message's id has both. */
let joins = 0;
/** The room `venueMessages` were heard in. */
let messagesFrom = "";
let walkContact: (() => Promise<WalkContact | null>) | undefined;
/** The card the page is joining with, until the room has answered. */
let joiningWith: WalkContact | null = null;
/** Whether the room of the open socket has taken the page in. */
let takenIn = false;

/** Who gives the contact card to join with. It answers null for a visitor who is not signed in. */
export function setWalkContact(give: () => Promise<WalkContact | null>): void {
  walkContact = give;
}

/** Connects the Venue client to the active 3D scene. Called by CampusScene. */
export function bindVenueScene(scene: CampusScene | undefined): void {
  boundScene = scene;
}

/** Converts an http(s) or ws(s) Venue URL into the WebSocket endpoint URL. */
export function buildVenueWsUrl(baseUrl: string, schoolId: string, room: string): string {
  const trimmed = baseUrl.trim().replace(/\/+$/, "");
  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const parsed = new URL(withScheme);
  if (parsed.protocol === "http:") parsed.protocol = "ws:";
  else if (parsed.protocol === "https:") parsed.protocol = "wss:";
  else if (parsed.protocol !== "ws:" && parsed.protocol !== "wss:") {
    throw new Error(`Unsupported Venue URL scheme: ${parsed.protocol}`);
  }
  parsed.pathname = `${parsed.pathname.replace(/\/+$/, "")}/ws`;
  parsed.searchParams.set("school", normalizeVenueId(schoolId, school.id));
  parsed.searchParams.set("room", normalizeVenueId(room, "main"));
  return parsed.toString();
}

/** `<http(s)Base>/<leaf>?world=...&room=...`, after `strip` takes any known leaf off the base path. */
function httpEndpointUrl(baseUrl: string, schoolId: string, room: string, leaf: string, strip: RegExp): string {
  const trimmed = (baseUrl.trim() || DEFAULT_VENUE_URL).replace(/\/+$/, "");
  const withScheme = /^[a-z]+:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`;
  const cleanWorld = normalizeVenueId(schoolId, school.id);
  const cleanRoom = normalizeVenueId(room, "main");
  try {
    const parsed = new URL(withScheme);
    if (parsed.protocol === "ws:") parsed.protocol = "http:";
    else if (parsed.protocol === "wss:") parsed.protocol = "https:";
    const basePath = parsed.pathname.replace(strip, "");
    parsed.pathname = `${basePath}/${leaf}`;
    parsed.searchParams.set("world", cleanWorld);
    parsed.searchParams.set("room", cleanRoom);
    return parsed.toString();
  } catch {
    return `${DEFAULT_VENUE_URL}/${leaf}?world=${encodeURIComponent(cleanWorld)}&room=${encodeURIComponent(cleanRoom)}`;
  }
}

/** Returns the Streamable HTTP Remote MCP endpoint URL for a Venue server (`<http(s)Base>/mcp?world=...&room=...`). */
export function mcpEndpointUrl(baseUrl: string, schoolId = school.id, room = "main"): string {
  return httpEndpointUrl(baseUrl, schoolId, room, "mcp", /\/+(?:ws|mcp)?$/i);
}

/** Returns the Agent Skill Markdown URL for a Venue server (`<http(s)Base>/skill.md?world=...&room=...`). */
export function skillEndpointUrl(baseUrl: string, schoolId = school.id, room = "main"): string {
  return httpEndpointUrl(baseUrl, schoolId, room, "skill.md", /\/+(?:ws|mcp|skill\.md)?$/i);
}

function sendRaw(msg: ClientMessage): boolean {
  if (!ws || ws.readyState !== WebSocket.OPEN) return false;
  ws.send(JSON.stringify(msg));
  return true;
}

function appendMessage(msg: VenueChatMessage): void {
  const next = [...venueMessages.peek(), msg];
  venueMessages.value = next.length > MAX_MESSAGES ? next.slice(next.length - MAX_MESSAGES) : next;
}

function localWalkerPose(): { at: Pt; heading: number } | undefined {
  const s = boundScene;
  if (!s) return undefined;
  const pose = s.walkers.pose(s.viewedWalker ?? MY_WALKER) ?? s.walkers.pose(MY_WALKER);
  if (!pose) return undefined;
  return { at: [pose.at[0], pose.at[1]], heading: (pose.heading * Math.PI) / 180 };
}

function clearHeartbeat(): void {
  if (heartbeatTimer) {
    window.clearInterval(heartbeatTimer);
    heartbeatTimer = 0;
  }
}

function clearReconnectTimer(): void {
  if (reconnectTimer) {
    window.clearTimeout(reconnectTimer);
    reconnectTimer = 0;
  }
}

function closeActiveSocket(sendLeave: boolean): void {
  const socket = ws;
  ws = null;
  clearHeartbeat();
  lastPoseAt = null;
  lastPoseHeading = null;
  if (socket) {
    try {
      if (sendLeave && socket.readyState === WebSocket.OPEN) {
        socket.send(JSON.stringify({ type: "leave" } satisfies ClientMessage));
      }
      socket.close();
    } catch {
      // Ignore close errors.
    }
  }
}

function upsertParticipant(p: Participant): void {
  const list = venueParticipants.peek();
  const idx = list.findIndex((x) => x.id === p.id);
  if (idx >= 0) {
    const next = list.slice();
    next[idx] = p;
    venueParticipants.value = next;
  } else {
    venueParticipants.value = [...list, p];
  }
  if (venueSelf.peek()?.id === p.id) {
    venueSelf.value = p;
  }
}

function removeParticipant(id: string): void {
  const list = venueParticipants.peek();
  if (!list.some((x) => x.id === id)) return;
  venueParticipants.value = list.filter((x) => x.id !== id);
}

function patchParticipant(id: string, patch: Partial<Participant>): void {
  const list = venueParticipants.peek();
  const idx = list.findIndex((x) => x.id === id);
  if (idx < 0) return;
  const updated: Participant = { ...list[idx]!, ...patch };
  const next = list.slice();
  next[idx] = updated;
  venueParticipants.value = next;
  if (venueSelf.peek()?.id === id) {
    venueSelf.value = updated;
  }
}

function handleEvent(ev: VenueEvent): void {
  const selfId = venueSelf.peek()?.id;
  if ((ev.kind === "say" || ev.kind === "emote") && ev.from && hiddenIds.peek().has(ev.from.id)) return;
  switch (ev.kind) {
    case "join": {
      if (ev.participant) {
        upsertParticipant(ev.participant);
        if (ev.participant.id !== selfId) {
          appendMessage({
            id: `ev-${joins}-${ev.seq}`,
            seq: ev.seq,
            ts: ev.ts,
            kind: "join",
            from: { id: ev.participant.id, name: ev.participant.name, kind: ev.participant.kind },
            text: "joined the campus venue",
          });
        }
      }
      break;
    }
    case "leave": {
      const id = ev.from?.id;
      if (id) {
        removeParticipant(id);
        if (id !== selfId && ev.from) {
          appendMessage({
            id: `ev-${joins}-${ev.seq}`,
            seq: ev.seq,
            ts: ev.ts,
            kind: "leave",
            from: ev.from,
            text: "left the campus venue",
          });
        }
      }
      break;
    }
    case "pose": {
      const id = ev.from?.id;
      if (id && ev.at && ev.heading !== undefined) {
        patchParticipant(id, { at: ev.at, heading: ev.heading });
        if (id !== selfId) {
          boundScene?.venueAvatars.updatePose(id, ev.at, ev.heading);
        }
      }
      break;
    }
    case "turn": {
      const id = ev.from?.id;
      if (id && ev.heading !== undefined) {
        const cur = venueParticipants.peek().find((p) => p.id === id);
        patchParticipant(id, { heading: ev.heading });
        if (id !== selfId && cur) {
          boundScene?.venueAvatars.updatePose(id, ev.at ?? cur.at, ev.heading);
        }
      }
      break;
    }
    case "emote": {
      const id = ev.from?.id;
      if (id && ev.emote) {
        if (id !== selfId) {
          boundScene?.venueAvatars.playEmote(id, ev.emote);
        }
        appendMessage({
          id: `ev-${joins}-${ev.seq}`,
          seq: ev.seq,
          ts: ev.ts,
          kind: "emote",
          from: ev.from,
          text: `*${ev.emote}*`,
          distanceM: ev.distanceM,
          self: id === selfId,
        });
      }
      break;
    }
    case "say": {
      if (ev.text && ev.from) {
        if (ev.from.id !== selfId) {
          boundScene?.venueAvatars.showSpeech(ev.from.id, ev.text);
        }
        appendMessage({
          id: `ev-${joins}-${ev.seq}`,
          seq: ev.seq,
          ts: ev.ts,
          kind: "say",
          from: ev.from,
          text: ev.text,
          distanceM: ev.distanceM,
          untrusted: ev.untrusted,
          self: ev.from.id === selfId,
        });
      }
      break;
    }
    case "guardrail": {
      appendMessage({
        id: `ev-${joins}-${ev.seq}`,
        seq: ev.seq,
        ts: ev.ts,
        kind: "guardrail",
        text: ev.message ?? ev.code ?? "Venue guardrail triggered.",
      });
      break;
    }
  }
}

function handleServerMessage(msg: ServerMessage): void {
  switch (msg.type) {
    case "welcome": {
      reconnectAttempts = 0;
      joiningWith = null;
      takenIn = true;
      batch(() => {
        venueStatus.value = "connected";
        venueError.value = null;
        venueSchool.value = msg.school;
        venueRoom.value = msg.room;
        venueSelf.value = msg.self;
        venueParticipants.value = msg.participants;
        venueLimits.value = msg.limits;
      });
      appendMessage({
        id: `sys-${++localMsgSeq}`,
        seq: msg.seq,
        ts: Date.now(),
        kind: "system",
        text: `Connected as ${msg.self.name} (${msg.school}/${msg.room})`,
      });
      // Immediately send live walker pose if the local walker is already active (except for stationary booths).
      if (msg.self.appearance.entityKind !== "org") {
        const pose = localWalkerPose();
        if (pose) {
          lastPoseSentMs = 0;
          sendPose(pose.at, pose.heading);
        }
      }
      break;
    }
    case "event": {
      handleEvent(msg);
      break;
    }
    case "nonce": {
      void answerNonce(msg.nonce);
      break;
    }
    case "error": {
      venueError.value = msg.message;
      if (!takenIn) {
        notTakenIn(msg.code);
        break;
      }
      appendMessage({
        id: `err-${++localMsgSeq}`,
        seq: 0,
        ts: Date.now(),
        kind: "guardrail",
        text: msg.message,
      });
      break;
    }
    case "pong":
      break;
  }
}

/** Shows the room that the contact card is this visitor's. */
async function answerNonce(nonce: string): Promise<void> {
  const contact = joiningWith;
  const socket = ws;
  if (!contact || !socket) return;
  const { host, pathname, search } = new URL(socket.url);
  const sig = await contact.sign(host, pathname + search, nonce);
  if (ws === socket) sendRaw({ type: "connect", key: contact.key, sig });
}

/** The room refused the join. */
function notTakenIn(code: VenueErrorCode): void {
  if (joiningWith && code === "NOT_ALLOWED") {
    // The card ended, or this server cannot check it: the walk goes on without one.
    joiningWith = null;
    sendJoin(null);
    return;
  }
  // A room of version 1 does not know this page's version, and says so as INVALID_MESSAGE.
  const problem: VenueProblem | null = code === "NAME_REFUSED" ? "name" : code === "UPGRADE_REQUIRED" || code === "INVALID_MESSAGE" ? "version" : null;
  if (problem) {
    wantConnected = false;
    clearReconnectTimer();
    closeActiveSocket(false);
    batch(() => {
      venueProblem.value = problem;
      venueStatus.value = "error";
    });
    return;
  }
  // Full, or too many joins: the close starts the wait for the next try.
  ws?.close();
}

function sendJoin(contact: WalkContact | null): void {
  if (!lastConnectArgs) return;
  const { name, joinOpts } = lastConnectArgs;
  const pose = localWalkerPose();
  const look = stripLocalVrmForNetwork(joinOpts?.appearance ?? localAppearance());
  const isOrg = look.entityKind === "org";
  joiningWith = contact;
  sendRaw({
    type: "join",
    protocol: VENUE_PROTOCOL,
    name,
    kind: "human",
    at: isOrg ? joinOpts?.at : (pose?.at ?? joinOpts?.at),
    heading: isOrg ? joinOpts?.heading : (pose?.heading ?? joinOpts?.heading),
    appearance: look,
    ...(contact ? { contact: contact.card } : {}),
  });
}

/** Connects to a Venue server's room over WebSocket. */
export function connect(
  url: string,
  name: string,
  schoolId = school.id,
  room = "main",
  joinOpts?: ConnectJoinOptions,
): void {
  clearReconnectTimer();
  closeActiveSocket(true);
  const cleanUrl = (url.trim() || DEFAULT_VENUE_URL).replace(/\/+$/, "");
  const cleanName = sanitizeName(name, "Visitor");
  const cleanSchool = normalizeVenueId(schoolId, school.id);
  const cleanRoom = normalizeVenueId(room, "main");

  writeStorage(URL_STORAGE_KEY, cleanUrl);
  writeStorage(NAME_STORAGE_KEY, cleanName);

  let wsUrl: string;
  let socket: WebSocket;
  try {
    wsUrl = buildVenueWsUrl(cleanUrl, cleanSchool, cleanRoom);
    // It refuses some addresses at once, such as a plain ws: one from an https: page.
    socket = new WebSocket(wsUrl);
  } catch (err) {
    wantConnected = false;
    lastConnectArgs = null;
    batch(() => {
      venueUrl.value = cleanUrl;
      venueName.value = cleanName;
      venueStatus.value = "error";
      venueProblem.value = null;
      venueError.value = err instanceof Error ? err.message : "Invalid Venue URL.";
    });
    return;
  }

  wantConnected = true;
  lastConnectArgs = { url: cleanUrl, name: cleanName, schoolId: cleanSchool, room: cleanRoom, joinOpts };
  joins += 1;
  // The page leaves the room for the map and joins it again: what was said there stays, until it joins another room.
  const sameRoom = messagesFrom === wsUrl;
  messagesFrom = wsUrl;

  batch(() => {
    venueUrl.value = cleanUrl;
    venueName.value = cleanName;
    venueSchool.value = cleanSchool;
    venueRoom.value = cleanRoom;
    venueStatus.value = "connecting";
    venueError.value = null;
    venueProblem.value = null;
    if (!sameRoom) venueMessages.value = [];
  });

  ws = socket;
  takenIn = false;

  socket.addEventListener("open", async () => {
    if (ws !== socket) return;
    const contact = walkContact ? await walkContact().catch(() => null) : null;
    if (ws !== socket) return;
    sendJoin(contact);
    clearHeartbeat();
    heartbeatTimer = window.setInterval(() => {
      sendRaw({ type: "ping" });
    }, HEARTBEAT_MS);
  });

  socket.addEventListener("message", (event) => {
    if (ws !== socket || typeof event.data !== "string") return;
    try {
      const parsed = JSON.parse(event.data) as ServerMessage;
      if (parsed && typeof parsed === "object" && "type" in parsed) {
        handleServerMessage(parsed);
      }
    } catch {
      // Ignore malformed server frame.
    }
  });

  socket.addEventListener("error", () => {
    if (ws !== socket) return;
    venueError.value = "Could not connect to Venue server.";
    if (venueStatus.peek() !== "connected") {
      venueStatus.value = "error";
    }
  });

  socket.addEventListener("close", () => {
    if (ws !== socket) return;
    ws = null;
    clearHeartbeat();
    lastPoseAt = null;
    lastPoseHeading = null;
    batch(() => {
      if (venueStatus.peek() !== "error") {
        venueStatus.value = "disconnected";
      }
      venueSelf.value = null;
      venueParticipants.value = [];
    });
    if (wantConnected && lastConnectArgs && typeof window !== "undefined" && reconnectAttempts < 8) {
      const delayMs = Math.min(15_000, 2500 * Math.pow(2, Math.min(reconnectAttempts, 3)));
      reconnectAttempts += 1;
      const args = lastConnectArgs;
      reconnectTimer = window.setTimeout(() => {
        if (!wantConnected || ws !== null) return;
        connect(args.url, args.name, args.schoolId, args.room, args.joinOpts);
      }, delayMs);
    }
  });
}

/** Cleanly disconnects from the Campus Venue server and removes remote avatars. */
export function disconnect(): void {
  wantConnected = false;
  reconnectAttempts = 0;
  lastConnectArgs = null;
  clearReconnectTimer();
  closeActiveSocket(true);
  batch(() => {
    venueStatus.value = "disconnected";
    venueError.value = null;
    venueProblem.value = null;
    venueSelf.value = null;
    venueParticipants.value = [];
  });
}

/** Says something aloud: everyone within 25 m hears it. */
export function sendSay(text: string): boolean {
  const clean = sanitizeSayText(text);
  if (!clean) return false;
  const ok = sendRaw({ type: "say", text: clean });
  if (ok && boundScene?.walkers.has(MY_WALKER)) {
    boundScene.walkers.say(MY_WALKER, clean);
  }
  return ok;
}

/** Triggers a short procedural emote (`wave`, `nod`, `cheer`, `think`, `shrug`). */
export function sendEmote(kind: EmoteKind): boolean {
  const ok = sendRaw({ type: "emote", kind });
  if (ok) {
    boundScene?.walkers.figure(MY_WALKER)?.play(kind);
  }
  return ok;
}

/** Turns the local walker (if active) to face a remote participant's position. */
export function faceVenueParticipant(at: Pt): boolean {
  const s = boundScene;
  if (!s) return false;
  const name = s.viewedWalker && s.walkers.has(s.viewedWalker) ? s.viewedWalker : s.walkers.has(MY_WALKER) ? MY_WALKER : undefined;
  if (!name) return false;
  const pose = s.walkers.pose(name);
  if (!pose) return false;
  const dx = at[0] - pose.at[0];
  const dy = at[1] - pose.at[1];
  if (Math.hypot(dx, dy) < 0.05) return false;
  const deg = (((Math.atan2(dx, dy) * 180) / Math.PI) % 360 + 360) % 360;
  s.walkers.turn(name, deg, true, true);
  if (s.walkerView !== "map") {
    s.setWalkerLook(0, 0);
  }
  lastPoseSentMs = 0;
  sendPose(pose.at, (deg * Math.PI) / 180);
  return true;
}

/** Syncs the local player's position and heading (radians) to the Venue server, throttled to <= 10 Hz. */
export function sendPose(at: Pt, headingRad: number): void {
  if (venueStatus.peek() !== "connected") return;
  const me = venueSelf.peek();
  if (me?.appearance.entityKind === "org") return;
  const now = performance.now();
  if (now - lastPoseSentMs < POSE_MIN_INTERVAL_MS) return;

  const moved = !lastPoseAt || Math.hypot(at[0] - lastPoseAt[0], at[1] - lastPoseAt[1]) >= 0.05;
  const turned = lastPoseHeading === null || Math.abs(headingRad - lastPoseHeading) >= 0.02;
  if (!moved && !turned) return;

  lastPoseSentMs = now;
  lastPoseAt = [at[0], at[1]];
  lastPoseHeading = headingRad;

  if (me) {
    venueSelf.value = { ...me, at: [at[0], at[1]], heading: headingRad };
  }
  sendRaw({ type: "pose", at: [at[0], at[1]], heading: headingRad });
}
