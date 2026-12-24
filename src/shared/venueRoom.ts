import {
  AGENT_LOOP_QUIET_MS,
  EMOTE_DURATION_MS,
  HEAR_RADIUS_M,
  IDLE_TTL_MS,
  IP_JOIN_MAX,
  IP_JOIN_WINDOW_MS,
  MAX_AGENT_BACK_TO_BACK,
  MAX_MESSAGE_BYTES,
  MAX_NAME_CHARS,
  MAX_ROOM_PARTICIPANTS,
  MAX_SAY_CHARS,
  MAX_WALK_DISTANCE_M,
  SAY_BURST,
  SAY_COOLDOWN_MS,
  VENUE_CAPABILITIES,
  VENUE_PROTOCOL,
  WALK_SPEED_DEFAULT,
  WALK_SPEED_MAX,
  WALK_SPEED_MIN,
  bearingDeg,
  bearingRad,
  distanceM,
  isPayloadWithinLimit,
  joinName,
  normalizeHeading,
  normalizeVenueId,
  parseActorKind,
  parseAppearance,
  parseCompassHeading,
  parseEmoteKind,
  parseHeading,
  parsePt,
  resolveLandmark,
  sanitizeSayText,
  sanitizeTarget,
  type ActorKind,
  type Appearance,
  type EventSender,
  type ListenResponse,
  type NearbyLandmark,
  type NearbyParticipant,
  type ObserveResult,
  type Participant,
  type Pt,
  type VenueErrorCode,
  type VenueErrorMessage,
  type VenueEvent,
  type VenueLimits,
  type WalkToResult,
  type WelcomeMessage,
} from "./venue.ts";
import { landmarksOf, spawnOf } from "./socialPlaces.ts";

export interface VenueRoomOptions {
  school?: string;
  room?: string;
  now?: () => number;
  random?: () => number;
  maxParticipants?: number;
  idleTtlMs?: number;
  hearRadiusM?: number;
  sayCooldownMs?: number;
  sayBurst?: number;
  maxAgentBackToBack?: number;
  agentLoopQuietMs?: number;
  eventBufferSize?: number;
  ipJoinWindowMs?: number;
  ipJoinMax?: number;
  maxMessageBytes?: number;
}

export interface JoinInput {
  name?: unknown;
  kind?: unknown;
  near?: unknown;
  at?: unknown;
  heading?: unknown;
  appearance?: unknown;
  /** The id of a contact card that the caller has shown to be this visitor's. */
  contact?: string;
  ip?: string | null;
}

export type RoomResult<T> = { ok: true; value: T } | { ok: false; error: VenueErrorMessage };

export interface JoinedSession {
  sessionId: string;
  token: string;
  self: Participant;
  welcome: WelcomeMessage;
  snapshot: ObserveResult;
}

interface ActiveWalk {
  to: Pt;
  speedMps: number;
  lastStepMs: number;
  faceOnArrival?: Pt;
}

interface InternalParticipant {
  participant: Participant;
  token: string;
  lastSeenMs: number;
  sayTokens: number;
  lastSayRefillMs: number;
  /** Who heard `participant.lastSay`. */
  lastSayHeard?: ReadonlySet<string>;
  walk?: ActiveWalk;
}

interface StoredEvent {
  event: VenueEvent;
  originAt?: Pt;
  prevAt?: Pt;
  senderId?: string;
  targetOnlyId?: string;
  /** On a say: the speaker and everyone within hearing when it was said. Nobody else gets its words, now or later. */
  heard?: ReadonlySet<string>;
}

interface SayRecord {
  at: Pt;
  kind: ActorKind;
  ts: number;
}

interface Waiter {
  participantId: string;
  sinceSeq: number;
  resolve: (res: ListenResponse) => void;
}

type StreamSubscriber = (event: VenueEvent) => void;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function makeError(code: VenueErrorCode, message: string, retryAfterMs?: number): VenueErrorMessage {
  return retryAfterMs !== undefined
    ? { type: "error", code, message, retryAfterMs }
    : { type: "error", code, message };
}

function randomHex(bytes: number, customRandom?: () => number): string {
  if (!customRandom && typeof globalThis.crypto?.getRandomValues === "function") {
    const arr = new Uint8Array(bytes);
    globalThis.crypto.getRandomValues(arr);
    let out = "";
    for (const b of arr) out += b.toString(16).padStart(2, "0");
    return out;
  }
  const rng = customRandom ?? Math.random;
  let out = "";
  for (let i = 0; i < bytes; i++) {
    out += Math.floor(rng() * 256)
      .toString(16)
      .padStart(2, "0");
  }
  return out;
}

/**
 * Pure, runtime-agnostic Campus Venue room state machine (`world-venue/2`, section 3).
 * Uses zero Node-only APIs so it runs identically in Node.js and Cloudflare Durable Objects.
 */
export class VenueRoom {
  readonly school: string;
  readonly room: string;
  readonly hearRadiusM: number;
  readonly sayCooldownMs: number;
  readonly sayBurst: number;
  readonly maxAgentBackToBack: number;
  readonly agentLoopQuietMs: number;
  readonly idleTtlMs: number;
  readonly maxParticipants: number;
  readonly ipJoinWindowMs: number;
  readonly ipJoinMax: number;
  readonly maxMessageBytes: number;
  /** The school's places by name (src/shared/socialPlaces.ts): none for a school without any. */
  readonly landmarks: Readonly<Record<string, Pt>>;

  private readonly now: () => number;
  private readonly customRandom?: () => number;
  private readonly random: () => number;
  private readonly eventBufferSize: number;

  private seq = 0;
  private joinCounter = 0;
  private idCounter = 0;
  private readonly participants = new Map<string, InternalParticipant>();
  private readonly tokenToId = new Map<string, string>();
  private readonly events: StoredEvent[] = [];
  private readonly sayHistory: SayRecord[] = [];
  private readonly ipJoinTimestamps = new Map<string, number[]>();
  private readonly subscribers = new Map<string, Set<StreamSubscriber>>();
  private readonly waiters = new Set<Waiter>();

  constructor(options: VenueRoomOptions = {}) {
    this.school = normalizeVenueId(options.school, "uoa");
    this.room = normalizeVenueId(options.room, "main");
    this.landmarks = landmarksOf(this.school);
    this.now = options.now ?? (() => Date.now());
    this.customRandom = options.random;
    this.random = options.random ?? (() => Math.random());
    this.maxParticipants = options.maxParticipants ?? MAX_ROOM_PARTICIPANTS;
    this.idleTtlMs = options.idleTtlMs ?? IDLE_TTL_MS;
    this.hearRadiusM = options.hearRadiusM ?? HEAR_RADIUS_M;
    this.sayCooldownMs = options.sayCooldownMs ?? SAY_COOLDOWN_MS;
    this.sayBurst = options.sayBurst ?? SAY_BURST;
    this.maxAgentBackToBack = options.maxAgentBackToBack ?? MAX_AGENT_BACK_TO_BACK;
    this.agentLoopQuietMs = options.agentLoopQuietMs ?? AGENT_LOOP_QUIET_MS;
    this.eventBufferSize = options.eventBufferSize ?? 200;
    this.ipJoinWindowMs = options.ipJoinWindowMs ?? IP_JOIN_WINDOW_MS;
    this.ipJoinMax = options.ipJoinMax ?? IP_JOIN_MAX;
    this.maxMessageBytes = options.maxMessageBytes ?? MAX_MESSAGE_BYTES;
  }

  get currentSeq(): number {
    return this.seq;
  }

  get size(): number {
    return this.participants.size;
  }

  get hasActiveWalks(): boolean {
    for (const entry of this.participants.values()) {
      if (entry.walk) return true;
    }
    return false;
  }

  getLimits(): VenueLimits {
    return {
      hearRadiusM: this.hearRadiusM,
      sayCooldownMs: this.sayCooldownMs,
      maxSayChars: MAX_SAY_CHARS,
      maxAgentBackToBack: this.maxAgentBackToBack,
    };
  }

  /** Checks and records a join attempt for an IP address against the sliding window cap. */
  checkIpJoin(ip: string | null | undefined): RoomResult<void> {
    if (!ip) return { ok: true, value: undefined };
    const key = ip.trim();
    if (!key) return { ok: true, value: undefined };

    const nowMs = this.now();
    const cutoff = nowMs - this.ipJoinWindowMs;
    const prev = this.ipJoinTimestamps.get(key) ?? [];
    const recent = prev.filter((ts) => ts > cutoff);

    if (recent.length >= this.ipJoinMax) {
      this.ipJoinTimestamps.set(key, recent);
      const oldest = recent[0] ?? nowMs;
      const retryAfterMs = Math.max(1, oldest + this.ipJoinWindowMs - nowMs);
      const sec = (retryAfterMs / 1000).toFixed(1);
      return {
        ok: false,
        error: makeError("RATE_LIMITED", `Too many joins from this IP. Please wait ${sec}s.`, retryAfterMs),
      };
    }

    recent.push(nowMs);
    this.ipJoinTimestamps.set(key, recent);
    return { ok: true, value: undefined };
  }

  /** Validates that an incoming HTTP/WS payload size does not exceed `maxMessageBytes`. */
  checkPayloadSize(byteLength: number): RoomResult<void> {
    if (isPayloadWithinLimit(byteLength, this.maxMessageBytes)) {
      return { ok: true, value: undefined };
    }
    return {
      ok: false,
      error: makeError("INVALID_MESSAGE", `Payload exceeds ${this.maxMessageBytes} bytes.`),
    };
  }

  resolveToken(token: string | null | undefined): string | null {
    if (!token) return null;
    return this.tokenToId.get(token) ?? null;
  }

  getParticipant(id: string): Participant | null {
    const entry = this.participants.get(id);
    return entry ? this.cloneParticipant(entry.participant, id) : null;
  }

  /** Everyone here, as one of them may see them: with the last words of those whom `receiver` heard. */
  listParticipants(receiver?: string): Participant[] {
    const out: Participant[] = [];
    for (const entry of this.participants.values()) {
      out.push(this.cloneParticipant(entry.participant, receiver));
    }
    return out;
  }

  touch(participantId: string): boolean {
    const entry = this.participants.get(participantId);
    if (!entry) return false;
    entry.lastSeenMs = this.now();
    return true;
  }

  subscribe(participantId: string, fn: StreamSubscriber): () => void {
    let set = this.subscribers.get(participantId);
    if (!set) {
      set = new Set();
      this.subscribers.set(participantId, set);
    }
    set.add(fn);
    return () => {
      const current = this.subscribers.get(participantId);
      if (!current) return;
      current.delete(fn);
      if (current.size === 0) this.subscribers.delete(participantId);
    };
  }

  join(input: JoinInput): RoomResult<JoinedSession> {
    this.pruneIdle();
    if (input.ip) {
      const ipCheck = this.checkIpJoin(input.ip);
      if (!ipCheck.ok) return ipCheck;
    }
    if (this.participants.size >= this.maxParticipants) {
      return { ok: false, error: makeError("ROOM_FULL", `Room is full (max ${this.maxParticipants}).`) };
    }

    if (input.kind === "org") {
      return { ok: false, error: makeError("NOT_ALLOWED", "Organisations cannot join this Venue yet. Join as 'human' or 'agent'.") };
    }
    const nowMs = this.now();
    const kind = parseActorKind(input.kind, "human");
    const asked = joinName(input.name, kind === "agent" ? "Agent" : "Visitor");
    const name = asked === null ? null : this.deduplicateName(asked);
    // Looked at again with its number, which can cut the end off a long name.
    if (name === null || joinName(name, name) === null) {
      return { ok: false, error: makeError("NAME_REFUSED", "A name may not look like a school's or like an official one.") };
    }
    // The counter keeps an id from ever being given out twice while the room runs: what was heard belongs to an id.
    const id = `p_${randomHex(4, this.customRandom)}${(++this.idCounter).toString(36)}`;
    let token = randomHex(16, this.customRandom);
    while (this.tokenToId.has(token)) {
      token = `${(++this.joinCounter).toString(16).padStart(4, "0")}${randomHex(14, this.customRandom)}`;
    }

    const explicitAt = parsePt(input.at);
    const explicitHeading = parseHeading(input.heading);
    const spawned = explicitAt ? { at: explicitAt, heading: undefined } : this.spawnNear(sanitizeTarget(input.near));
    const at = spawned.at;
    const heading = explicitHeading ?? spawned.heading ?? normalizeHeading(this.random() * Math.PI * 2);
    const appearance = this.resolveAppearance(input.appearance);

    const participant: Participant = {
      id,
      name,
      kind,
      at,
      heading,
      appearance,
      ...(input.contact ? { contact: input.contact } : {}),
      capabilities: [...VENUE_CAPABILITIES],
    };

    this.participants.set(id, {
      participant,
      token,
      lastSeenMs: nowMs,
      sayTokens: this.sayBurst,
      lastSayRefillMs: nowMs,
    });
    this.tokenToId.set(token, id);

    this.emitEvent(
      {
        kind: "join",
        from: this.asSender(participant),
        at: [participant.at[0], participant.at[1]],
        heading: participant.heading,
        participant: this.cloneParticipant(participant),
      },
      { originAt: participant.at, senderId: id },
    );

    const self = this.cloneParticipant(participant, id);
    const welcome: WelcomeMessage = {
      type: "welcome",
      protocol: VENUE_PROTOCOL,
      school: this.school,
      room: this.room,
      self,
      participants: this.listParticipants(id),
      seq: this.seq,
      limits: this.getLimits(),
    };
    const snapshot = this.buildObserve(participant);

    return { ok: true, value: { sessionId: id, token, self, welcome, snapshot } };
  }

  leave(participantId: string): boolean {
    const entry = this.participants.get(participantId);
    if (!entry) return false;
    this.participants.delete(participantId);
    this.tokenToId.delete(entry.token);
    this.subscribers.delete(participantId);

    for (const waiter of this.waiters) {
      if (waiter.participantId === participantId) {
        this.waiters.delete(waiter);
        waiter.resolve({ events: [], nextSeq: this.seq, quiet: true });
      }
    }

    const p = entry.participant;
    this.emitEvent(
      {
        kind: "leave",
        from: this.asSender(p),
        at: [p.at[0], p.at[1]],
      },
      { originAt: p.at, senderId: p.id },
    );
    return true;
  }

  pose(participantId: string, rawAt: unknown, rawHeading: unknown): RoomResult<VenueEvent> {
    const entry = this.participants.get(participantId);
    if (!entry) return { ok: false, error: makeError("NOT_FOUND", "Participant not found.") };

    const at = parsePt(rawAt);
    const heading = parseHeading(rawHeading);
    if (!at || heading === null) {
      return { ok: false, error: makeError("INVALID_MESSAGE", "pose requires finite 'at: [x, y]' and 'heading'.") };
    }

    const prevAt: Pt = [entry.participant.at[0], entry.participant.at[1]];
    entry.walk = undefined;
    entry.participant.at = at;
    entry.participant.heading = heading;
    entry.lastSeenMs = this.now();

    const ev = this.emitEvent(
      {
        kind: "pose",
        from: this.asSender(entry.participant),
        at: [at[0], at[1]],
        heading,
      },
      { originAt: at, prevAt, senderId: participantId },
    );
    return { ok: true, value: ev };
  }

  /** Says `rawText` aloud. Everyone within hearing now gets it, and nobody else later. */
  say(participantId: string, rawText: unknown): RoomResult<VenueEvent> {
    const entry = this.participants.get(participantId);
    if (!entry) return { ok: false, error: makeError("NOT_FOUND", "Participant not found.") };

    const text = sanitizeSayText(rawText);
    if (!text) return { ok: false, error: makeError("INVALID_MESSAGE", "say requires non-empty 'text'.") };

    const nowMs = this.now();
    entry.lastSeenMs = nowMs;

    // 1. Per-participant say rate limit (token bucket: 1 / 2s, burst 2)
    const elapsed = Math.max(0, nowMs - entry.lastSayRefillMs);
    entry.sayTokens = Math.min(this.sayBurst, entry.sayTokens + elapsed / this.sayCooldownMs);
    entry.lastSayRefillMs = nowMs;

    if (entry.sayTokens < 1) {
      const retryAfterMs = Math.ceil((1 - entry.sayTokens) * this.sayCooldownMs);
      const sec = (retryAfterMs / 1000).toFixed(1);
      const msg = `Please wait ${sec}s before speaking again.`;
      this.emitEvent(
        { kind: "guardrail", code: "RATE_LIMITED", message: msg },
        { targetOnlyId: participantId },
      );
      return { ok: false, error: makeError("RATE_LIMITED", msg, retryAfterMs) };
    }

    // 2. Agent-to-Agent consecutive turn guard (6 turns within 25m without human say or 60s quiet)
    this.pruneSayHistory(nowMs);
    if (entry.participant.kind === "agent") {
      const consecutive = this.countConsecutiveAgentSaysNear(entry.participant.at, nowMs);
      if (consecutive >= this.maxAgentBackToBack) {
        const msg = `Agent-to-Agent turn limit (${this.maxAgentBackToBack}) reached nearby. Wait for a human to speak or ${Math.round(this.agentLoopQuietMs / 1000)}s of quiet.`;
        this.emitEvent(
          { kind: "guardrail", code: "AGENT_LOOP_GUARD", message: msg },
          { targetOnlyId: participantId },
        );
        return { ok: false, error: makeError("AGENT_LOOP_GUARD", msg) };
      }
    }

    entry.sayTokens -= 1;
    this.sayHistory.push({
      at: [entry.participant.at[0], entry.participant.at[1]],
      kind: entry.participant.kind,
      ts: nowMs,
    });

    const heard = new Set([participantId]);
    for (const [id, other] of this.participants) {
      if (distanceM(other.participant.at, entry.participant.at) <= this.hearRadiusM) heard.add(id);
    }
    entry.participant.lastSay = { text, atMs: nowMs };
    entry.lastSayHeard = heard;

    const ev = this.emitEvent(
      {
        kind: "say",
        from: this.asSender(entry.participant),
        at: [entry.participant.at[0], entry.participant.at[1]],
        text,
        untrusted: true,
      },
      { originAt: entry.participant.at, senderId: participantId, heard },
    );
    return { ok: true, value: ev };
  }

  emote(participantId: string, rawKind: unknown): RoomResult<VenueEvent> {
    const entry = this.participants.get(participantId);
    if (!entry) return { ok: false, error: makeError("NOT_FOUND", "Participant not found.") };

    const kind = parseEmoteKind(rawKind);
    if (!kind) {
      return { ok: false, error: makeError("INVALID_MESSAGE", "Invalid emote kind.") };
    }

    const nowMs = this.now();
    entry.lastSeenMs = nowMs;
    entry.participant.emote = { kind, untilMs: nowMs + EMOTE_DURATION_MS };

    const ev = this.emitEvent(
      {
        kind: "emote",
        from: this.asSender(entry.participant),
        at: [entry.participant.at[0], entry.participant.at[1]],
        emote: kind,
      },
      { originAt: entry.participant.at, senderId: participantId },
    );
    return { ok: true, value: ev };
  }

  turnTo(participantId: string, rawFace: unknown): RoomResult<VenueEvent> {
    const entry = this.participants.get(participantId);
    if (!entry) return { ok: false, error: makeError("NOT_FOUND", "Participant not found.") };

    const heading = this.resolveFaceHeading(entry.participant, rawFace);
    if (heading === null) {
      return { ok: false, error: makeError("NOT_FOUND", `Could not resolve turn target '${String(rawFace)}'.`) };
    }

    entry.lastSeenMs = this.now();
    entry.participant.heading = heading;

    const ev = this.emitEvent(
      {
        kind: "turn",
        from: this.asSender(entry.participant),
        at: [entry.participant.at[0], entry.participant.at[1]],
        heading,
      },
      { originAt: entry.participant.at, senderId: participantId },
    );
    return { ok: true, value: ev };
  }

  walkTo(participantId: string, rawTo: unknown, rawSpeed?: unknown): RoomResult<WalkToResult> {
    const entry = this.participants.get(participantId);
    if (!entry) return { ok: false, error: makeError("NOT_FOUND", "Participant not found.") };

    const resolved = this.resolveWalkDestination(entry.participant, rawTo);
    if (!resolved) {
      return {
        ok: false,
        error: makeError("NOT_FOUND", `Could not resolve walk destination '${String(rawTo)}'.`),
      };
    }

    const nowMs = this.now();
    entry.lastSeenMs = nowMs;

    const speedNum = typeof rawSpeed === "number" && Number.isFinite(rawSpeed) ? rawSpeed : WALK_SPEED_DEFAULT;
    const speedMps = Math.max(WALK_SPEED_MIN, Math.min(WALK_SPEED_MAX, speedNum));
    const dist = distanceM(entry.participant.at, resolved.to);

    if (dist > MAX_WALK_DISTANCE_M) {
      return {
        ok: false,
        error: makeError(
          "INVALID_MESSAGE",
          `Walk destination is ${round1(dist)}m away, exceeding the ${MAX_WALK_DISTANCE_M}m per-command limit.`,
        ),
      };
    }

    const dest: Pt = [round1(resolved.to[0]), round1(resolved.to[1])];
    if (dist <= 0.1) {
      entry.walk = undefined;
      if (resolved.faceOnArrival) {
        entry.participant.heading = bearingRad(entry.participant.at, resolved.faceOnArrival);
        this.emitEvent(
          {
            kind: "turn",
            from: this.asSender(entry.participant),
            at: [entry.participant.at[0], entry.participant.at[1]],
            heading: entry.participant.heading,
          },
          { originAt: entry.participant.at, senderId: participantId },
        );
      }
      return {
        ok: true,
        value: {
          destination: dest,
          ...(resolved.targetName ? { targetName: resolved.targetName } : {}),
          distanceM: 0,
          speedMps: round1(speedMps),
          etaSeconds: 0,
          arrived: true,
        },
      };
    }

    const heading = bearingRad(entry.participant.at, dest);
    entry.participant.heading = heading;
    entry.walk = {
      to: dest,
      speedMps,
      lastStepMs: nowMs,
      faceOnArrival: resolved.faceOnArrival,
    };

    this.emitEvent(
      {
        kind: "pose",
        from: this.asSender(entry.participant),
        at: [entry.participant.at[0], entry.participant.at[1]],
        heading,
      },
      { originAt: entry.participant.at, prevAt: entry.participant.at, senderId: participantId },
    );

    return {
      ok: true,
      value: {
        destination: dest,
        ...(resolved.targetName ? { targetName: resolved.targetName } : {}),
        distanceM: round1(dist),
        speedMps: round1(speedMps),
        etaSeconds: round1(dist / speedMps),
        arrived: false,
      },
    };
  }

  stop(participantId: string): RoomResult<{ stopped: boolean; at: Pt; heading: number }> {
    const entry = this.participants.get(participantId);
    if (!entry) return { ok: false, error: makeError("NOT_FOUND", "Participant not found.") };

    const nowMs = this.now();
    entry.lastSeenMs = nowMs;
    const hadWalk = Boolean(entry.walk);
    entry.walk = undefined;

    if (hadWalk) {
      this.emitEvent(
        {
          kind: "pose",
          from: this.asSender(entry.participant),
          at: [entry.participant.at[0], entry.participant.at[1]],
          heading: entry.participant.heading,
        },
        { originAt: entry.participant.at, prevAt: entry.participant.at, senderId: participantId },
      );
    }

    return {
      ok: true,
      value: {
        stopped: hadWalk,
        at: [entry.participant.at[0], entry.participant.at[1]],
        heading: entry.participant.heading,
      },
    };
  }

  /**
   * Advances all active walks to `nowMs` (defaults to `this.now()`), broadcasting smooth `pose` events.
   * Runtime-agnostic so Node.js (`setInterval`) and Cloudflare Durable Objects can drive it identically.
   */
  tickWalks(nowMs = this.now()): number {
    let stepped = 0;
    for (const [id, entry] of this.participants) {
      const walk = entry.walk;
      if (!walk) continue;
      const dtSec = Math.max(0, (nowMs - walk.lastStepMs) / 1000);
      if (dtSec <= 0) continue;

      const p = entry.participant;
      const prevAt: Pt = [p.at[0], p.at[1]];
      const rem = distanceM(p.at, walk.to);
      const stepDist = walk.speedMps * dtSec;

      if (stepDist >= rem || rem <= 0.05) {
        p.at = [round1(walk.to[0]), round1(walk.to[1])];
        if (walk.faceOnArrival) {
          p.heading = bearingRad(p.at, walk.faceOnArrival);
        }
        entry.walk = undefined;
      } else {
        const frac = stepDist / rem;
        p.at = [
          round1(p.at[0] + (walk.to[0] - p.at[0]) * frac),
          round1(p.at[1] + (walk.to[1] - p.at[1]) * frac),
        ];
        p.heading = bearingRad(p.at, walk.to);
        walk.lastStepMs = nowMs;
      }

      entry.lastSeenMs = nowMs;
      stepped++;
      this.emitEvent(
        {
          kind: "pose",
          from: this.asSender(p),
          at: [p.at[0], p.at[1]],
          heading: p.heading,
        },
        { originAt: p.at, prevAt, senderId: id },
      );
    }
    return stepped;
  }

  observe(participantId: string): RoomResult<ObserveResult> {
    this.pruneIdle();
    const entry = this.participants.get(participantId);
    if (!entry) return { ok: false, error: makeError("NOT_FOUND", "Participant not found.") };
    entry.lastSeenMs = this.now();
    return { ok: true, value: this.buildObserve(entry.participant) };
  }

  /**
   * Registers a long-poll listener for `participantId` starting after `sinceSeq`.
   * If relevant events already exist, `onResult` is called synchronously and a no-op cancel is returned.
   * Otherwise `onResult` fires on the first relevant event; call the returned function to cancel on timeout.
   */
  listen(participantId: string, sinceSeq: number, onResult: (res: ListenResponse) => void): () => void {
    this.pruneIdle();
    const entry = this.participants.get(participantId);
    if (!entry) {
      onResult({ events: [], nextSeq: this.seq, quiet: true });
      return () => {};
    }
    entry.lastSeenMs = this.now();

    const backlog = this.collectListenEvents(entry.participant, sinceSeq);
    if (backlog.length > 0) {
      const nextSeq = backlog[backlog.length - 1]!.seq;
      onResult({ events: backlog, nextSeq, quiet: false });
      return () => {};
    }

    const waiter: Waiter = { participantId, sinceSeq, resolve: onResult };
    this.waiters.add(waiter);
    return () => {
      this.waiters.delete(waiter);
    };
  }

  /** `listen` as a promise: it ends with the first events, after `waitMs`, or when `signal` says that nobody waits. */
  listenFor(participantId: string, sinceSeq: number, waitMs: number, signal?: AbortSignal): Promise<ListenResponse> {
    return new Promise((resolve) => {
      let timer: ReturnType<typeof setTimeout> | undefined;
      let cancel: (() => void) | undefined;
      let settled = false;
      const finish = (res: ListenResponse) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        signal?.removeEventListener("abort", quiet);
        cancel?.();
        resolve(res);
      };
      const quiet = () => finish({ events: [], nextSeq: this.seq, quiet: true });
      cancel = this.listen(participantId, sinceSeq, finish);
      if (settled) return;
      if (waitMs <= 0 || signal?.aborted) return quiet();
      signal?.addEventListener("abort", quiet);
      timer = setTimeout(quiet, waitMs);
    });
  }

  pruneIdle(): string[] {
    const nowMs = this.now();
    const removed: string[] = [];
    for (const [id, entry] of this.participants) {
      if (nowMs - entry.lastSeenMs > this.idleTtlMs) {
        removed.push(id);
      }
    }
    for (const id of removed) {
      this.leave(id);
    }

    // Prune stale IP join tracking buckets
    const ipCutoff = nowMs - this.ipJoinWindowMs;
    for (const [ip, timestamps] of this.ipJoinTimestamps) {
      const active = timestamps.filter((ts) => ts > ipCutoff);
      if (active.length === 0) this.ipJoinTimestamps.delete(ip);
      else this.ipJoinTimestamps.set(ip, active);
    }

    return removed;
  }

  private buildObserve(self: Participant): ObserveResult {
    const nearby: NearbyParticipant[] = [];
    for (const other of this.participants.values()) {
      if (other.participant.id === self.id) continue;
      const dist = distanceM(self.at, other.participant.at);
      if (dist <= this.hearRadiusM) {
        nearby.push({
          ...this.cloneParticipant(other.participant, self.id),
          distanceM: round1(dist),
          bearingDeg: bearingDeg(self.at, other.participant.at),
        });
      }
    }
    nearby.sort((a, b) => a.distanceM - b.distanceM);

    const landmarks: NearbyLandmark[] = Object.entries(this.landmarks)
      .map(([name, at]) => ({
        name,
        at: [at[0], at[1]] as Pt,
        distanceM: round1(distanceM(self.at, at)),
        bearingDeg: bearingDeg(self.at, at),
      }))
      .sort((a, b) => a.distanceM - b.distanceM);

    const recent: VenueEvent[] = [];
    for (let i = this.events.length - 1; i >= 0 && recent.length < 10; i--) {
      const stored = this.events[i]!;
      if (stored.event.kind === "pose") continue;
      const personalized = this.personalizeForRecipient(stored, self, true);
      if (personalized) recent.push(personalized);
    }
    recent.reverse();

    return {
      school: this.school,
      room: this.room,
      self: this.cloneParticipant(self, self.id),
      nearby,
      landmarks,
      recentEvents: recent,
      seq: this.seq,
    };
  }

  private collectListenEvents(self: Participant, sinceSeq: number): VenueEvent[] {
    const out: VenueEvent[] = [];
    for (const stored of this.events) {
      if (stored.event.seq <= sinceSeq) continue;
      const ev = this.personalizeForListen(stored, self);
      if (ev) out.push(ev);
    }
    return out;
  }

  private emitEvent(
    payload: Omit<VenueEvent, "type" | "seq" | "ts">,
    meta: { originAt?: Pt; prevAt?: Pt; senderId?: string; targetOnlyId?: string; heard?: ReadonlySet<string> },
  ): VenueEvent {
    const event: VenueEvent = {
      type: "event",
      seq: ++this.seq,
      ts: this.now(),
      ...payload,
    };

    const stored: StoredEvent = {
      event,
      originAt: meta.originAt ? [meta.originAt[0], meta.originAt[1]] : undefined,
      prevAt: meta.prevAt ? [meta.prevAt[0], meta.prevAt[1]] : undefined,
      senderId: meta.senderId,
      targetOnlyId: meta.targetOnlyId,
      heard: meta.heard,
    };

    this.events.push(stored);
    if (this.events.length > this.eventBufferSize) {
      this.events.splice(0, this.events.length - this.eventBufferSize);
    }

    for (const [pid, subs] of this.subscribers) {
      const recipient = this.participants.get(pid)?.participant;
      if (!recipient) continue;
      const delivered = this.personalizeForRecipient(stored, recipient, false);
      if (!delivered) continue;
      for (const fn of subs) fn(delivered);
    }

    for (const waiter of [...this.waiters]) {
      if (event.seq <= waiter.sinceSeq) continue;
      const recipient = this.participants.get(waiter.participantId)?.participant;
      if (!recipient) {
        this.waiters.delete(waiter);
        continue;
      }
      const delivered = this.personalizeForListen(stored, recipient);
      if (!delivered) continue;
      this.waiters.delete(waiter);
      waiter.resolve({ events: [delivered], nextSeq: delivered.seq, quiet: false });
    }

    return event;
  }

  private personalizeForRecipient(stored: StoredEvent, recipient: Participant, forObserve: boolean): VenueEvent | null {
    const { event, originAt, senderId, targetOnlyId, heard } = stored;
    if (targetOnlyId) {
      return targetOnlyId === recipient.id ? { ...event } : null;
    }

    const isSender = senderId === recipient.id;
    const dist = originAt ? distanceM(recipient.at, originAt) : undefined;
    if (heard) {
      if (!heard.has(recipient.id)) return null;
    } else if (event.kind === "emote" || event.kind === "turn") {
      if (!isSender && dist !== undefined && dist > this.hearRadiusM) return null;
    }
    if (forObserve && event.kind === "pose") return null;

    return dist !== undefined ? { ...event, distanceM: round1(dist) } : { ...event };
  }

  private personalizeForListen(stored: StoredEvent, recipient: Participant): VenueEvent | null {
    const { event, originAt, prevAt, senderId, targetOnlyId, heard } = stored;
    if (targetOnlyId) {
      return targetOnlyId === recipient.id ? { ...event } : null;
    }
    if (senderId === recipient.id) return null;

    const dist = originAt ? distanceM(recipient.at, originAt) : undefined;
    if (event.kind === "pose") {
      if (!originAt || !prevAt || dist === undefined) return null;
      const prevDist = distanceM(recipient.at, prevAt);
      if (!(prevDist > this.hearRadiusM && dist <= this.hearRadiusM)) return null;
      return { ...event, distanceM: round1(dist) };
    }

    if (heard) {
      if (!heard.has(recipient.id)) return null;
    } else if (event.kind === "emote" || event.kind === "turn") {
      if (dist === undefined || dist > this.hearRadiusM) return null;
    }

    return dist !== undefined ? { ...event, distanceM: round1(dist) } : { ...event };
  }

  private pruneSayHistory(nowMs: number): void {
    const cutoff = nowMs - this.agentLoopQuietMs;
    while (this.sayHistory.length > 0 && this.sayHistory[0]!.ts <= cutoff) {
      this.sayHistory.shift();
    }
  }

  private countConsecutiveAgentSaysNear(at: Pt, nowMs: number): number {
    let count = 0;
    let lastTs = nowMs;
    for (let i = this.sayHistory.length - 1; i >= 0; i--) {
      const rec = this.sayHistory[i]!;
      if (distanceM(rec.at, at) > this.hearRadiusM) continue;
      if (lastTs - rec.ts >= this.agentLoopQuietMs) break;
      if (rec.kind === "human") break;
      count++;
      lastTs = rec.ts;
    }
    return count;
  }

  private resolveFaceHeading(self: Participant, rawFace: unknown): number | null {
    if (typeof rawFace === "number" && Number.isFinite(rawFace)) {
      return normalizeHeading((rawFace * Math.PI) / 180);
    }
    if (typeof rawFace !== "string") return null;
    const trimmed = rawFace.trim();
    if (!trimmed) return null;

    const asNum = Number(trimmed);
    if (Number.isFinite(asNum)) {
      return normalizeHeading((asNum * Math.PI) / 180);
    }

    const compass = parseCompassHeading(trimmed);
    if (compass !== null) return compass;

    const lower = trimmed.toLowerCase();
    for (const other of this.participants.values()) {
      if (other.participant.id === self.id) continue;
      if (other.participant.id === trimmed || other.participant.name.toLowerCase() === lower) {
        return bearingRad(self.at, other.participant.at);
      }
    }

    const landmark = resolveLandmark(trimmed, this.landmarks);
    if (landmark) {
      return bearingRad(self.at, landmark.at);
    }
    return null;
  }

  private findParticipantByRef(ref: string, excludeId?: string): Participant | null {
    const trimmed = ref.trim();
    if (!trimmed) return null;
    const lower = trimmed.toLowerCase();
    for (const other of this.participants.values()) {
      if (excludeId && other.participant.id === excludeId) continue;
      if (other.participant.id === trimmed || other.participant.name.toLowerCase() === lower) {
        return other.participant;
      }
    }
    return null;
  }

  private resolveWalkDestination(
    self: Participant,
    rawTo: unknown,
  ): { to: Pt; targetName?: string; faceOnArrival?: Pt } | null {
    const pt = parsePt(rawTo);
    if (pt) return { to: pt };
    if (typeof rawTo !== "string") return null;

    const target = this.findParticipantByRef(rawTo, self.id);
    if (target) {
      const standoffM = 2.5;
      const d = distanceM(self.at, target.at);
      if (d <= standoffM) {
        return { to: [self.at[0], self.at[1]], targetName: target.name, faceOnArrival: [target.at[0], target.at[1]] };
      }
      // Approach along the vector from target toward self so we stop ~2.5m in front of them
      const ux = (self.at[0] - target.at[0]) / d;
      const uy = (self.at[1] - target.at[1]) / d;
      return {
        to: [target.at[0] + ux * standoffM, target.at[1] + uy * standoffM],
        targetName: target.name,
        faceOnArrival: [target.at[0], target.at[1]],
      };
    }

    const landmark = resolveLandmark(rawTo, this.landmarks);
    if (landmark) {
      return { to: landmark.at, targetName: landmark.name };
    }
    return null;
  }

  private spawnNear(near?: string): { at: Pt; heading?: number } {
    if (near) {
      const target = this.findParticipantByRef(near);
      if (target) {
        // Spawn ~3.5m in front of the participant along their heading direction, facing them
        const fwdX = Math.sin(target.heading);
        const fwdY = Math.cos(target.heading);
        const rightX = fwdY;
        const rightY = -fwdX;
        const lateral = (this.random() - 0.5) * 1.2;
        const at: Pt = [
          round1(target.at[0] + fwdX * 3.5 + rightX * lateral),
          round1(target.at[1] + fwdY * 3.5 + rightY * lateral),
        ];
        return { at, heading: bearingRad(at, target.at) };
      }
    }
    // By the place asked for, or the school's own spawn (its library where the source names one); a school without
    // places starts at its map's origin.
    const base = (near ? resolveLandmark(near, this.landmarks)?.at : undefined) ?? spawnOf(this.school);
    const angle = this.random() * Math.PI * 2;
    const radius = 1.5 + this.random() * 3.0;
    return { at: [round1(base[0] + Math.cos(angle) * radius), round1(base[1] + Math.sin(angle) * radius)] };
  }

  private resolveAppearance(raw: unknown): Appearance {
    if (raw !== undefined) return parseAppearance(raw);
    const paletteIdx = this.joinCounter++ % 8;
    return parseAppearance({
      version: 1,
      bodyId: "student",
      hairId: paletteIdx % 2 === 0 ? "sweep" : "crop",
      topId: paletteIdx % 3 === 0 ? "jacket" : "crew",
      bottomId: "trousers",
      shoesId: "sneakers",
      backId: "pack",
      palette: { skin: paletteIdx, clothes: paletteIdx },
    });
  }

  private deduplicateName(base: string): string {
    const taken = new Set<string>();
    for (const entry of this.participants.values()) {
      taken.add(entry.participant.name.toLowerCase());
    }
    if (!taken.has(base.toLowerCase())) return base;
    for (let n = 2; n < 1000; n++) {
      const suffix = ` ${n}`;
      const candidate = `${[...base].slice(0, MAX_NAME_CHARS - suffix.length).join("").trim()}${suffix}`;
      if (!taken.has(candidate.toLowerCase())) return candidate;
    }
    return `${[...base].slice(0, MAX_NAME_CHARS - 5).join("")}_${randomHex(2, this.customRandom)}`;
  }

  private asSender(p: Participant): EventSender {
    return { id: p.id, name: p.name, kind: p.kind };
  }

  /** A copy as `receiver` may see it: with the last words only when they heard them. */
  private cloneParticipant(p: Participant, receiver?: string): Participant {
    const nowMs = this.now();
    const heard = receiver !== undefined && this.participants.get(p.id)?.lastSayHeard?.has(receiver);
    const emote = p.emote && p.emote.untilMs > nowMs ? { ...p.emote } : undefined;
    return {
      id: p.id,
      name: p.name,
      kind: p.kind,
      at: [p.at[0], p.at[1]],
      heading: p.heading,
      appearance: { ...p.appearance, palette: { ...p.appearance.palette } },
      ...(emote ? { emote } : {}),
      ...(p.lastSay && heard ? { lastSay: { ...p.lastSay } } : {}),
      ...(p.contact ? { contact: p.contact } : {}),
      capabilities: [...p.capabilities],
    };
  }
}
