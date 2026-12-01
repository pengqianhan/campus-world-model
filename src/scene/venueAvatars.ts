// Remote Campus Venue participants rendered in the 3D scene using the shared Figure builder.
import { Group } from "three";
import { parseAppearance, type Appearance } from "../shared/appearance.ts";
import type { Pt } from "../shared/geo.ts";
import type { ActorKind, EmoteKind, Participant } from "../shared/venue.ts";
import { Figure } from "./figure.ts";
import type { LabelSpec } from "./labels.ts";
import { GROUND_PAINT } from "./walkers.ts";

/** Teal ring colour to visually distinguish AI Agents from human participants. */
const AGENT_RING_COLOUR = 0x6ed3c8;
/** Distances larger than this snap instead of smoothly interpolating (e.g. spawn/teleport). */
const SNAP_DISTANCE_M = 30;
/** Exponential smoothing rates for position and heading interpolation. */
const POS_SMOOTH_RATE = 10;
const YAW_SMOOTH_RATE = 12;

export interface VenueAvatarHost {
  groundAt(x: number, y: number): number;
  rain(): number;
  ringColour(): number;
}

interface RemoteAvatar {
  id: string;
  name: string;
  kind: ActorKind;
  figure: Figure;
  appearanceJson: string;
  at: Pt;
  targetAt: Pt;
  headingDeg: number;
  targetHeadingDeg: number;
  height: number;
  moving: number;
  pace: number;
  speech?: { text: string; until: number };
  sayLift: number;
  lastEmoteUntilMs: number;
  nameLabel: LabelSpec;
  sayLabel: LabelSpec;
}

/** Deterministic small vertical stagger (0..0.45 m) so nearby speech bubbles don't collide in follow view. */
function speechStagger(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return (h % 3) * 0.22;
}

function radToDeg(rad: number): number {
  return (((rad * 180) / Math.PI) % 360 + 360) % 360;
}

function shortestAngleDiffDeg(fromDeg: number, toDeg: number): number {
  return ((toDeg - fromDeg + 540) % 360) - 180;
}

function appearanceSignature(a: Appearance): string {
  return `${a.bodyId}|${a.hairId}|${a.topId}|${a.bottomId}|${a.shoesId}|${a.backId}|${a.palette.skin}|${a.palette.clothes}`;
}

export class VenueAvatars {
  readonly group = new Group();
  private avatars = new Map<string, RemoteAvatar>();
  private now = 0;
  private dirty = false;
  /** Bumped whenever labels must be rebuilt (avatar joined, left, renamed, or spoke). */
  labelsVersion = 0;

  constructor(private host: VenueAvatarHost) {
    this.group.userData.noPick = true;
  }

  get size(): number {
    return this.avatars.size;
  }

  /** True when avatar state changed since the last step and needs a frame rendered. */
  hasDirty(): boolean {
    return this.dirty;
  }

  /** Reconciles the 3D remote avatars against the latest list of remote Venue participants. */
  sync(participants: readonly Participant[]): void {
    const keep = new Set<string>();
    for (const p of participants) {
      keep.add(p.id);
      const existing = this.avatars.get(p.id);
      const headingDeg = radToDeg(p.heading);
      const appearance = parseAppearance(p.appearance);
      const sig = appearanceSignature(appearance);

      if (!existing) {
        const ring = p.kind === "agent" ? AGENT_RING_COLOUR : this.host.ringColour();
        const figure = new Figure(ring);
        figure.setAppearance(appearance);
        const nameLabel: LabelSpec = {
          id: `venue:${p.id}`,
          x: 0,
          y: 0,
          z: 0,
          text: p.name,
          sub: p.kind === "agent" ? "[Agent]" : undefined,
          priority: 8.5e6,
          className: p.kind === "agent" ? "lbl-walker lbl-venue-agent" : "lbl-walker lbl-venue-human",
        };
        const sayLabel: LabelSpec = {
          id: `venue-say:${p.id}`,
          x: 0,
          y: 0,
          z: 0,
          text: "",
          priority: 9.8e6,
          className: "lbl-say lbl-venue-say",
        };
        const av: RemoteAvatar = {
          id: p.id,
          name: p.name,
          kind: p.kind,
          figure,
          appearanceJson: sig,
          at: [p.at[0], p.at[1]],
          targetAt: [p.at[0], p.at[1]],
          headingDeg,
          targetHeadingDeg: headingDeg,
          height: 0,
          moving: 0,
          pace: 0,
          sayLift: (p.kind === "agent" ? 3.65 : 3.35) + speechStagger(p.id),
          lastEmoteUntilMs: 0,
          nameLabel,
          sayLabel,
        };
        this.avatars.set(p.id, av);
        this.group.add(figure.root);
        this.place(av);
        if (p.emote && p.emote.untilMs > Date.now()) {
          av.lastEmoteUntilMs = p.emote.untilMs;
          av.figure.play(p.emote.kind);
        }
        this.dirty = true;
        this.labelsVersion++;
      } else {
        if (
          existing.targetAt[0] !== p.at[0] ||
          existing.targetAt[1] !== p.at[1] ||
          existing.targetHeadingDeg !== headingDeg
        ) {
          existing.targetAt = [p.at[0], p.at[1]];
          existing.targetHeadingDeg = headingDeg;
          this.dirty = true;
        }
        if (existing.appearanceJson !== sig) {
          existing.appearanceJson = sig;
          existing.figure.setAppearance(appearance);
          this.dirty = true;
        }
        if (existing.name !== p.name || existing.kind !== p.kind) {
          existing.name = p.name;
          existing.kind = p.kind;
          existing.sayLift = (p.kind === "agent" ? 3.65 : 3.35) + speechStagger(p.id);
          existing.nameLabel.text = p.name;
          existing.nameLabel.sub = p.kind === "agent" ? "[Agent]" : undefined;
          existing.nameLabel.className = p.kind === "agent" ? "lbl-walker lbl-venue-agent" : "lbl-walker lbl-venue-human";
          this.dirty = true;
          this.labelsVersion++;
        }
        if (p.emote && p.emote.untilMs > existing.lastEmoteUntilMs && p.emote.untilMs > Date.now()) {
          existing.lastEmoteUntilMs = p.emote.untilMs;
          existing.figure.play(p.emote.kind);
          this.dirty = true;
        }
      }
    }

    for (const [id, av] of this.avatars) {
      if (keep.has(id)) continue;
      this.group.remove(av.figure.root);
      av.figure.dispose();
      this.avatars.delete(id);
      this.dirty = true;
      this.labelsVersion++;
    }
  }

  /** Updates a remote participant's target position and heading (radians). */
  updatePose(id: string, at: Pt, headingRad: number): void {
    const av = this.avatars.get(id);
    if (!av) return;
    av.targetAt = [at[0], at[1]];
    av.targetHeadingDeg = radToDeg(headingRad);
    this.dirty = true;
  }

  /** Plays a procedural emote animation on a remote participant's avatar. */
  playEmote(id: string, kind: EmoteKind): void {
    const av = this.avatars.get(id);
    if (!av) return;
    av.figure.play(kind);
    this.dirty = true;
  }

  /** Displays a floating speech bubble above a remote participant's avatar. */
  showSpeech(id: string, text: string): void {
    const av = this.avatars.get(id);
    const clean = text.replace(/\s+/g, " ").trim().slice(0, 240);
    if (!av || !clean) return;
    const durationMs = Math.min(12_000, 3500 + clean.length * 65);
    const base = this.now > 0 ? this.now : performance.now();
    av.speech = { text: clean, until: base + durationMs };
    av.sayLabel.text = clean;
    this.dirty = true;
    this.labelsVersion++;
  }

  /** Advances interpolation, animation, and speech-bubble expiry. Returns true when a redraw is needed. */
  step(dt: number, now: number): boolean {
    this.now = now;
    let changed = this.dirty;
    this.dirty = false;
    if (this.avatars.size === 0) return changed;
    const rain = this.host.rain();
    const posAlpha = dt > 0 ? 1 - Math.exp(-dt * POS_SMOOTH_RATE) : 1;
    const yawAlpha = dt > 0 ? 1 - Math.exp(-dt * YAW_SMOOTH_RATE) : 1;

    for (const av of this.avatars.values()) {
      const dx = av.targetAt[0] - av.at[0];
      const dy = av.targetAt[1] - av.at[1];
      const dist = Math.hypot(dx, dy);
      let travelled = 0;

      if (dist > SNAP_DISTANCE_M) {
        av.at = [av.targetAt[0], av.targetAt[1]];
        changed = true;
      } else if (dist > 0.01) {
        const stepX = dx * posAlpha;
        const stepY = dy * posAlpha;
        av.at = [av.at[0] + stepX, av.at[1] + stepY];
        travelled = Math.hypot(stepX, stepY);
        changed = true;
      } else if (dist > 0) {
        av.at = [av.targetAt[0], av.targetAt[1]];
        changed = true;
      }

      const dYaw = shortestAngleDiffDeg(av.headingDeg, av.targetHeadingDeg);
      if (Math.abs(dYaw) > 0.25) {
        av.headingDeg = (((av.headingDeg + dYaw * yawAlpha) % 360) + 360) % 360;
        changed = true;
      } else if (Math.abs(dYaw) > 0) {
        av.headingDeg = av.targetHeadingDeg;
        changed = true;
      }

      const speed = dt > 0 ? travelled / dt : 0;
      const targetMoving = speed > 0.08 ? 1 : 0;
      av.moving += (targetMoving - av.moving) * Math.min(1, dt * 6);
      if (av.moving < 0.01) av.moving = 0;
      av.pace += (speed - av.pace) * Math.min(1, dt * 8);
      if (av.moving === 0 && speed < 0.05) av.pace = 0;

      if (av.moving > 0) changed = true;
      av.figure.setUmbrella(rain > 0);
      this.place(av);
      av.figure.pose(av.moving, av.pace, now / 1000);
      if (av.figure.takeChanged()) changed = true;

      if (av.speech && av.speech.until <= now) {
        av.speech = undefined;
        av.sayLabel.text = "";
        this.labelsVersion++;
        changed = true;
      }
    }
    return changed;
  }

  /** Re-places every remote avatar on the terrain after ground data arrives or updates. */
  refresh(): void {
    if (this.avatars.size === 0) return;
    for (const av of this.avatars.values()) this.place(av);
    this.dirty = true;
  }

  /** Nameplates and active speech bubbles for all remote participants. */
  labels(): LabelSpec[] {
    const out: LabelSpec[] = [];
    for (const av of this.avatars.values()) {
      out.push(av.nameLabel);
      if (av.speech && av.speech.until > this.now) out.push(av.sayLabel);
    }
    return out;
  }

  /** Removes and disposes all remote avatars. */
  clear(): void {
    if (this.avatars.size === 0) return;
    for (const av of this.avatars.values()) {
      this.group.remove(av.figure.root);
      av.figure.dispose();
    }
    this.avatars.clear();
    this.dirty = true;
    this.labelsVersion++;
  }

  private place(av: RemoteAvatar): void {
    av.height = this.host.groundAt(av.at[0], av.at[1]) + GROUND_PAINT;
    av.figure.root.position.set(av.at[0], av.height, -av.at[1]);
    av.figure.setHeading(av.headingDeg);
    av.nameLabel.x = av.at[0];
    av.nameLabel.y = av.height + 2.25;
    av.nameLabel.z = -av.at[1];
    av.sayLabel.x = av.at[0];
    av.sayLabel.y = av.height + av.sayLift;
    av.sayLabel.z = -av.at[1];
  }
}
