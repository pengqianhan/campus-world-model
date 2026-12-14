// Remote Campus Venue participants (mobile humans/agents and stationary booths) rendered in 3D.
import {
  CylinderGeometry,
  Group,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  type Raycaster,
} from "three";
import { parseAppearance, type Appearance } from "../shared/appearance.ts";
import type { Pt } from "../shared/geo.ts";
import type { ActorKind, EmoteKind, Participant } from "../shared/venue.ts";
import { buildBoothMesh, disposeBoothGroup } from "./boothBuild.ts";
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
/** Maximum characters rendered in a floating 3D speech bubble. */
const MAX_BUBBLE_CHARS = 48;

let sharedPickGeo: CylinderGeometry | undefined;
let sharedPickMat: MeshBasicMaterial | undefined;

function createAvatarPickMesh(id: string): Mesh {
  if (!sharedPickGeo) {
    sharedPickGeo = new CylinderGeometry(0.45, 0.45, 1.85, 8);
    sharedPickGeo.translate(0, 0.925, 0);
  }
  sharedPickMat ??= new MeshBasicMaterial({ visible: false });
  const mesh = new Mesh(sharedPickGeo, sharedPickMat);
  mesh.name = "avatar-pick-proxy";
  mesh.castShadow = false;
  mesh.receiveShadow = false;
  mesh.userData.noPick = false;
  mesh.userData.noAO = true;
  mesh.userData.venuePickId = id;
  mesh.userData.venueEntityId = id;
  return mesh;
}

export interface VenueAvatarHost {
  groundAt(x: number, y: number): number;
  rain(): number;
  ringColour(): number;
  onPick?(id: string): void;
}

interface RemoteAvatar {
  id: string;
  name: string;
  kind: ActorKind;
  isOrg: boolean;
  root: Group;
  figure?: Figure;
  boothGroup?: Group;
  clerk?: Figure;
  pickMeshes: Object3D[];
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

function truncateBubble(text: string): string {
  if (text.length <= MAX_BUBBLE_CHARS) return text;
  return `${text.slice(0, MAX_BUBBLE_CHARS - 1).trimEnd()}…`;
}

function orgBadge(a: Appearance): string {
  const emblem = a.booth?.emblemId;
  if (emblem === "club" || emblem === "book") return "Club";
  if (emblem === "boba" || emblem === "coffee") return "Shop";
  return "Booth";
}

function labelMeta(
  kind: ActorKind,
  appearance: Appearance,
): { className: string; sub?: string; nameLift: number; sayBase: number } {
  if (appearance.entityKind === "org") {
    return {
      className: "lbl-walker lbl-venue-org",
      sub: orgBadge(appearance),
      nameLift: 3.3,
      sayBase: 4.15,
    };
  }
  if (kind === "agent") {
    return {
      className: "lbl-walker lbl-venue-agent",
      sub: "[Agent]",
      nameLift: 2.25,
      sayBase: 3.65,
    };
  }
  return {
    className: "lbl-walker lbl-venue-human",
    sub: undefined,
    nameLift: 2.25,
    sayBase: 3.35,
  };
}

function appearanceSignature(a: Appearance): string {
  const p = a.palette;
  const booth = a.booth
    ? `${a.booth.structureId}|${a.booth.awningId}|${a.booth.emblemId}|${a.booth.primaryColor}|${a.booth.secondaryColor}|${a.booth.hasClerk ? 1 : 0}`
    : "";
  return [
    a.entityKind ?? "person",
    a.bodyId,
    a.vrmId ?? "",
    a.vrmUrl ?? "",
    a.hairId,
    a.topId,
    a.bottomId,
    a.shoesId,
    a.backId,
    p.skin,
    p.clothes,
    p.hair ?? "",
    p.bottom ?? "",
    p.accent ?? "",
    a.hatId ?? "",
    a.glassesId ?? "",
    a.headsetId ?? "",
    a.handPropId ?? "",
    booth,
  ].join("|");
}

function collectBoothPickMeshes(boothGroup: Group, id: string): Object3D[] {
  const pickMeshes: Object3D[] = [];
  boothGroup.userData.venuePickId = id;
  boothGroup.userData.venueEntityId = id;
  boothGroup.traverse((node) => {
    if (node instanceof Mesh && !node.userData.noPick) {
      node.userData.noPick = false;
      node.userData.venuePickId = id;
      node.userData.venueEntityId = id;
      pickMeshes.push(node);
    }
  });
  return pickMeshes;
}

export class VenueAvatars {
  readonly group = new Group();
  private avatars = new Map<string, RemoteAvatar>();
  private now = 0;
  private dirty = false;
  private onPickCb?: (id: string) => void;
  /** Bumped whenever labels must be rebuilt (avatar joined, left, renamed, or spoke). */
  labelsVersion = 0;

  constructor(private host: VenueAvatarHost) {
    this.group.userData.noPick = true;
  }

  get size(): number {
    return this.avatars.size;
  }

  /** Registers a callback invoked when a participant's label is clicked. */
  setOnPick(cb: ((id: string) => void) | undefined): void {
    this.onPickCb = cb;
  }

  /** True when avatar state changed since the last step and needs a frame rendered. */
  hasDirty(): boolean {
    return this.dirty;
  }

  /** Raycasts against all remote avatars and stationary booths, returning the closest participant ID or null. */
  pickAtRay(raycaster: Raycaster): string | null {
    const targets: Object3D[] = [];
    for (const av of this.avatars.values()) {
      for (const m of av.pickMeshes) targets.push(m);
    }
    if (targets.length === 0) return null;
    const hits = raycaster.intersectObjects(targets, false);
    return (hits[0]?.object.userData.venuePickId as string | undefined) ?? null;
  }

  /** Reconciles the 3D remote avatars and stationary booths against the latest Venue participants. */
  sync(participants: readonly Participant[]): void {
    const keep = new Set<string>();
    for (const p of participants) {
      keep.add(p.id);
      const existing = this.avatars.get(p.id);
      const headingDeg = radToDeg(p.heading);
      const appearance = parseAppearance(p.appearance);
      const isOrg = appearance.entityKind === "org";
      const sig = appearanceSignature(appearance);

      if (!existing || existing.isOrg !== isOrg) {
        if (existing) this.disposeEntry(existing);
        const av = this.createEntry(p, appearance, headingDeg, sig, existing?.speech);
        this.avatars.set(p.id, av);
        this.group.add(av.root);
        this.place(av, appearance);
        if (p.emote && p.emote.untilMs > Date.now()) {
          av.lastEmoteUntilMs = p.emote.untilMs;
          this.triggerEmote(av, p.emote.kind);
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
          if (existing.isOrg) {
            existing.at = [p.at[0], p.at[1]];
            existing.headingDeg = headingDeg;
            this.place(existing, appearance);
          }
          this.dirty = true;
        }
        if (existing.appearanceJson !== sig) {
          existing.appearanceJson = sig;
          this.updateAppearance(existing, appearance);
          this.updateLabelSpec(existing, p.name, p.kind, appearance);
          this.place(existing, appearance);
          this.dirty = true;
          this.labelsVersion++;
        } else if (existing.name !== p.name || existing.kind !== p.kind) {
          this.updateLabelSpec(existing, p.name, p.kind, appearance);
          this.place(existing, appearance);
          this.dirty = true;
          this.labelsVersion++;
        }
        if (p.emote && p.emote.untilMs > existing.lastEmoteUntilMs && p.emote.untilMs > Date.now()) {
          existing.lastEmoteUntilMs = p.emote.untilMs;
          this.triggerEmote(existing, p.emote.kind);
          this.dirty = true;
        }
      }
    }

    for (const [id, av] of this.avatars) {
      if (keep.has(id)) continue;
      this.disposeEntry(av);
      this.avatars.delete(id);
      this.dirty = true;
      this.labelsVersion++;
    }
  }

  /** Updates a remote participant's target position and heading (radians). */
  updatePose(id: string, at: Pt, headingRad: number): void {
    const av = this.avatars.get(id);
    if (!av) return;
    const deg = radToDeg(headingRad);
    av.targetAt = [at[0], at[1]];
    av.targetHeadingDeg = deg;
    if (av.isOrg) {
      av.at = [at[0], at[1]];
      av.headingDeg = deg;
      this.place(av);
    }
    this.dirty = true;
  }

  /** Plays a procedural emote animation on a remote participant's avatar or booth clerk. */
  playEmote(id: string, kind: EmoteKind): void {
    const av = this.avatars.get(id);
    if (!av) return;
    this.triggerEmote(av, kind);
    this.dirty = true;
  }

  /** Displays a floating speech bubble above a remote participant's avatar or booth. */
  showSpeech(id: string, text: string): void {
    const av = this.avatars.get(id);
    const clean = text.replace(/\s+/g, " ").trim().slice(0, 240);
    if (!av || !clean) return;
    const durationMs = Math.min(12_000, 3500 + clean.length * 65);
    const base = this.now > 0 ? this.now : performance.now();
    av.speech = { text: clean, until: base + durationMs };
    const truncated = truncateBubble(clean);
    av.sayLabel.text = truncated;
    av.sayLabel.title = truncated !== clean ? clean : undefined;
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
      if (av.isOrg) {
        if (av.clerk) {
          av.clerk.setUmbrella(false);
          av.clerk.pose(0, 0, now / 1000);
          if (av.clerk.takeChanged()) changed = true;
        }
      } else if (av.figure) {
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
      }

      if (av.speech && av.speech.until <= now) {
        av.speech = undefined;
        av.sayLabel.text = "";
        av.sayLabel.title = undefined;
        this.labelsVersion++;
        changed = true;
      }
    }
    return changed;
  }

  /** Re-places every remote avatar and booth on the terrain after ground data arrives or updates. */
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

  /** Removes and disposes all remote avatars and booths. */
  clear(): void {
    if (this.avatars.size === 0) return;
    for (const av of this.avatars.values()) {
      this.disposeEntry(av);
    }
    this.avatars.clear();
    this.dirty = true;
    this.labelsVersion++;
  }

  private createEntry(
    p: Participant,
    appearance: Appearance,
    headingDeg: number,
    sig: string,
    carriedSpeech?: { text: string; until: number },
  ): RemoteAvatar {
    const isOrg = appearance.entityKind === "org";
    const meta = labelMeta(p.kind, appearance);
    const stagger = speechStagger(p.id);

    const nameLabel: LabelSpec = {
      id: `venue:${p.id}`,
      x: 0,
      y: 0,
      z: 0,
      text: p.name,
      sub: meta.sub,
      priority: 8.5e6,
      className: meta.className,
      onClick: () => (this.onPickCb ?? this.host.onPick)?.(p.id),
    };
    const truncated = carriedSpeech ? truncateBubble(carriedSpeech.text) : "";
    const sayLabel: LabelSpec = {
      id: `venue-say:${p.id}`,
      x: 0,
      y: 0,
      z: 0,
      text: truncated,
      title: carriedSpeech && truncated !== carriedSpeech.text ? carriedSpeech.text : undefined,
      priority: 9.8e6,
      className: "lbl-say lbl-venue-say",
    };

    if (isOrg) {
      const root = new Group();
      root.userData.venuePickId = p.id;
      root.userData.venueEntityId = p.id;
      const boothGroup = buildBoothMesh(appearance);
      const pickMeshes = collectBoothPickMeshes(boothGroup, p.id);
      root.add(boothGroup);

      let clerk: Figure | undefined;
      if (appearance.booth?.hasClerk !== false) {
        clerk = this.createClerk(p.id, appearance);
        root.add(clerk.root);
      }

      return {
        id: p.id,
        name: p.name,
        kind: p.kind,
        isOrg: true,
        root,
        boothGroup,
        clerk,
        pickMeshes,
        appearanceJson: sig,
        at: [p.at[0], p.at[1]],
        targetAt: [p.at[0], p.at[1]],
        headingDeg,
        targetHeadingDeg: headingDeg,
        height: 0,
        moving: 0,
        pace: 0,
        speech: carriedSpeech,
        sayLift: meta.sayBase + stagger,
        lastEmoteUntilMs: 0,
        nameLabel,
        sayLabel,
      };
    }

    const ring = p.kind === "agent" ? AGENT_RING_COLOUR : this.host.ringColour();
    const figure = new Figure(ring);
    figure.setAppearance(appearance);
    figure.root.userData.venuePickId = p.id;
    figure.root.userData.venueEntityId = p.id;
    const pickProxy = createAvatarPickMesh(p.id);
    figure.root.add(pickProxy);

    return {
      id: p.id,
      name: p.name,
      kind: p.kind,
      isOrg: false,
      root: figure.root,
      figure,
      pickMeshes: [pickProxy],
      appearanceJson: sig,
      at: [p.at[0], p.at[1]],
      targetAt: [p.at[0], p.at[1]],
      headingDeg,
      targetHeadingDeg: headingDeg,
      height: 0,
      moving: 0,
      pace: 0,
      speech: carriedSpeech,
      sayLift: meta.sayBase + stagger,
      lastEmoteUntilMs: 0,
      nameLabel,
      sayLabel,
    };
  }

  private createClerk(id: string, appearance: Appearance): Figure {
    const clerk = new Figure(AGENT_RING_COLOUR);
    clerk.setRingVisible(false);
    clerk.setAppearance({ ...appearance, entityKind: "person" });
    clerk.root.position.set(0, 0, 0.35);
    clerk.root.userData.venuePickId = id;
    clerk.root.userData.venueEntityId = id;
    return clerk;
  }

  private updateAppearance(av: RemoteAvatar, appearance: Appearance): void {
    if (!av.isOrg) {
      av.figure?.setAppearance(appearance);
      return;
    }
    if (av.boothGroup) {
      av.root.remove(av.boothGroup);
      disposeBoothGroup(av.boothGroup);
    }
    const boothGroup = buildBoothMesh(appearance);
    av.boothGroup = boothGroup;
    av.pickMeshes = collectBoothPickMeshes(boothGroup, av.id);
    av.root.add(boothGroup);

    const wantClerk = appearance.booth?.hasClerk !== false;
    if (wantClerk && !av.clerk) {
      av.clerk = this.createClerk(av.id, appearance);
      av.root.add(av.clerk.root);
    } else if (!wantClerk && av.clerk) {
      av.root.remove(av.clerk.root);
      av.clerk.dispose();
      av.clerk = undefined;
    } else if (wantClerk && av.clerk) {
      av.clerk.setAppearance({ ...appearance, entityKind: "person" });
    }
  }

  private updateLabelSpec(
    av: RemoteAvatar,
    name: string,
    kind: ActorKind,
    appearance: Appearance,
  ): void {
    const meta = labelMeta(kind, appearance);
    av.name = name;
    av.kind = kind;
    av.sayLift = meta.sayBase + speechStagger(av.id);
    av.nameLabel.text = name;
    av.nameLabel.sub = meta.sub;
    av.nameLabel.className = meta.className;
  }

  private triggerEmote(av: RemoteAvatar, kind: EmoteKind): void {
    if (av.isOrg) {
      av.clerk?.play("wave");
    } else {
      av.figure?.play(kind);
    }
  }

  private disposeEntry(av: RemoteAvatar): void {
    this.group.remove(av.root);
    av.figure?.dispose();
    av.clerk?.dispose();
    if (av.boothGroup) disposeBoothGroup(av.boothGroup);
  }

  private place(av: RemoteAvatar, appearance?: Appearance): void {
    av.height = this.host.groundAt(av.at[0], av.at[1]) + GROUND_PAINT;
    av.root.position.set(av.at[0], av.height, -av.at[1]);
    if (av.isOrg) {
      av.root.rotation.y = (-av.headingDeg * Math.PI) / 180;
    } else {
      av.figure?.setHeading(av.headingDeg);
    }
    const nameLift = av.isOrg ? 3.3 : appearance?.entityKind === "org" ? 3.3 : 2.25;
    av.nameLabel.x = av.at[0];
    av.nameLabel.y = av.height + nameLift;
    av.nameLabel.z = -av.at[1];
    av.sayLabel.x = av.at[0];
    av.sayLabel.y = av.height + av.sayLift;
    av.sayLabel.z = -av.at[1];
  }
}
