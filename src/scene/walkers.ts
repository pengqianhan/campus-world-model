import { localAppearance } from "../shared/appearance.ts";
// The walkers on the map: made-up figures that a visitor steers with the keyboard, or that an
// agent steers through the page (src/app/walker.ts). Each walks on the ground, round buildings,
// along the ways planned by the walking map, and can say things that other walkers near it hear.
// It can ride a scooter the same ways, faster, or fly a drone in its place over the roofs
// (rides.ts). Nothing here is about a real person or where one is.
import { CircleGeometry, Group, Mesh, MeshBasicMaterial, RingGeometry } from "three";
import type { Pt } from "../shared/geo.ts";
import { JUMP, keepCircle, latchView, newLatch, newMotion, pressJump, stepJump, stepMotion, stickBearing, turnBetween, type Latch, type Motion } from "../shared/locomotion.ts";
import type { RoofMap } from "../shared/roofmap.ts";
import { WalkMap, type WalkPlan } from "../shared/walkmap.ts";
import type { WalkGrid } from "../shared/walkpath.ts";
import { cellOf } from "../shared/walkpath.ts";
import { EYE_HEIGHT, Figure } from "./figure.ts";
import type { LabelSpec } from "./labels.ts";
import { DECK, DRONE_MIDDLE, DRONE_REACH, Drone, Scooter, type Ride, type SocialCarKind } from "./rides.ts";
import type { VehicleActor } from "./gameModels.ts";

export type { Ride, SocialCarKind } from "./rides.ts";

/** Metres a second: an easy walk. A figure that strolls by itself keeps to it, and turns are measured against it. */
export const WALK_SPEED = 1.4;
/**
 * Metres a second the visitor's own walker goes on foot in Street Walk: a jog with the keys, a
 * sprint with Shift or the stick pushed all the way, and backwards. Faster than a person walks, so
 * that a campus is crossed in a game's time.
 */
export const FOOT_JOG = 4.8;
export const FOOT_SPRINT = 7.6;
export const FOOT_BACK = 2.4;
/** The fastest an agent may ask for, metres a second: time sped up, not a run. */
export const MAX_SPEED = 40;
/** Degrees a second a walker turns towards where it is going. */
const TURN_RATE = 400;
/**
 * Steered by the stick, how the figure comes round to the way the walker faces: an easing of this
 * rate a second, at least `YAW_MIN` and at most `YAW_MAX` degrees a second (a blow's turn to its foe
 * takes about a tenth of a second).
 */
const YAW_EASE = 22;
const YAW_MIN = 120;
const YAW_MAX = 1400;
/** Metres within which a walker hears what another says, out of doors. */
export const HEAR_RANGE = 25;
/**
 * Metres the paint of paths and streets lies over the ground (see CampusScene.setContext), where a
 * walker's feet stand. The walker views lay all of the ground there (street/ground.ts).
 */
export const GROUND_PAINT = 0.25;
/** Box of walkable ground kept round a walker steered by hand, metres; rebuilt near its edge. */
const LOCAL_BOX = 160;
/** Metres a second at most on the scooter: about 43 km/h, faster than a real electric scooter is let go. */
export const SCOOTER_TOP = 12;
/** Metres a second each second the scooter speeds up, slows when it brakes, and slows when let go. */
const SCOOTER_ACCEL = 4.2;
const SCOOTER_BRAKE = 8.5;
const SCOOTER_COAST = 3;
/** Metres a second at most in a campus car/bus (about 130 km/h), and how fast it speeds up, brakes, and coasts. */
export const CAR_TOP = 36;
const CAR_ACCEL = 13;
const CAR_BRAKE = 28;
const CAR_COAST = 7;
/** Metres a second at most in the Exo-Suit mecha, and its ground/flight rates. */
export const MECHA_TOP = 22;
const MECHA_ACCEL = 17;
const MECHA_BRAKE = 30;
const MECHA_COAST = 11;
export const MECHA_CLIMB = 10;
const MECHA_CLIMB_ACCEL = 20;
/**
 * Metres at most that one step of steering by hand goes before the ground is asked about again:
 * under the 1 m cells of the walking grid, so that a car flat out does not step over a wall.
 */
const DRIVE_STEP = 0.6;

let gameModelsMod: typeof import("./gameModels.ts") | undefined;
let gameModelsPromise: Promise<typeof import("./gameModels.ts")> | undefined;
function loadGameModels(): Promise<typeof import("./gameModels.ts")> {
  if (gameModelsMod) return Promise.resolve(gameModelsMod);
  return (gameModelsPromise ??= import("./gameModels.ts").then((m) => (gameModelsMod = m)));
}
/** Runs `attach` now if gameModels.ts has loaded, else once it has; a failed load is dropped. */
function withGameModels(attach: (mod: typeof import("./gameModels.ts")) => void): void {
  if (gameModelsMod) attach(gameModelsMod);
  else void loadGameModels().then(attach).catch(() => {});
}
/**
 * Metres above the ground a drone flies at most: 120 m, the most New Zealand's rules for small
 * drones allow without an approval (Civil Aviation Rules, Part 101).
 */
export const DRONE_CEILING = 120;
/** Metres above the ground a drone rises to when it takes off. */
export const TAKE_OFF = 12;
/** Metres a second the drone flies at most, flown by hand or flying itself: about 94 km/h. */
export const DRONE_TOP = 26;
/** Metres a second the drone climbs or comes down at most, and how fast its speeds change. */
export const DRONE_CLIMB = 8;
const DRONE_ACCEL = 11;
/** Degrees a second a walker driven under mouse-look comes round to the way the keys point. */
const TOWARD_RATE = 360;
/** Metres the drone's skids keep above whatever is under them. */
const DRONE_CLEAR = 0.25;
/** Metres a flight to a place keeps over the highest roof on its way. */
const CRUISE_OVER = 10;

/** What the scene lends the walkers: the ground, the walking map, and the open floor. */
export interface WalkerHost {
  groundAt(x: number, y: number): number;
  walkMap(): WalkMap | undefined;
  /** Height to stand at inside a building, on a floor; undefined when unknown. */
  floorTop(building: string, floor: number): number | undefined;
  /** Whether a point is on a floor of a building, for a walker steered by hand indoors. */
  insideFloor(building: string, floor: number, p: Pt): boolean;
  /** How high the buildings reach, for a drone; undefined until the map has them. */
  roofs(): RoofMap | undefined;
  /** 0-1: how hard it is raining where the walkers are. */
  rain(): number;
  ringColour(): number;
  /**
   * The bearing the view of this walker looks along, for a stick read against the camera; undefined
   * when no camera follows it (the stick is then read against the way it faces).
   */
  viewYaw?(name: string): number | undefined;
  /** True on software renderers or mobile devices so procedural vehicles use basic-tier materials. */
  lite?: () => boolean;
}

export interface Speech {
  from: string;
  text: string;
  /** ms since the page loaded, as performance.now gives it. */
  at: number;
  where: Pt;
  indoor?: { building: string; floor: number };
}

/** Where a walk ends and how it went. */
export interface WalkResult {
  arrived: boolean;
  /** Why it stopped short: another command, or no way on foot. */
  reason?: string;
  metres: number;
  seconds: number;
}

interface Walk {
  points: Pt[];
  leg: number;
  speed: number;
  metres: number;
  startedAt: number;
  resolve: (r: WalkResult) => void;
}

interface Flight {
  /** Where it flies, metres east and north; none to rise or come down where it is. */
  to?: Pt;
  /** The height it flies at, metres above sea level. */
  alt: number;
  /**
   * Rising or coming down where it is: metres above the ground to stop at. The ground may arrive
   * after the flight starts (a walk the address asks for), so `alt` follows it.
   */
  above?: number;
  /** Descend back to walkable ground on arrival (Exo-Suit click-to-fly). */
  land?: boolean;
  speed: number;
  metres: number;
  startedAt: number;
  resolve?: (r: WalkResult) => void;
}

export interface WalkerState {
  name: string;
  at: Pt;
  /** Height of the feet above sea level, metres; flying, of the drone's skids. */
  height: number;
  heading: number;
  indoor?: { building: string; floor: number };
  walking: boolean;
  saying?: string;
  /** On foot, on a scooter, or flying a drone in its place. */
  ride: Ride;
  /** Metres a second it goes, over the ground. */
  speed: number;
  /** Flying: metres the drone is above the ground under it. */
  altitude?: number;
  /** Feet its figure has put down so far, on foot (see Figure.footfalls). */
  footfalls?: number;
  /** Steered by the game's stick: metres its feet are off the ground (a jump), and its jumps and landings so far, and how hard the last landing was (0-1). */
  air?: number;
  jumps?: number;
  landings?: number;
  hard?: number;
}

class Walker {
  figure: Figure;
  at: Pt;
  heading: number;
  height = 0;
  indoor?: { building: string; floor: number };
  walk?: Walk;
  moving = 0;
  /** Metres a second it is going at, smoothed, for the figure's walk or run. */
  pace = 0;
  /** What it says, for `ms` from the first frame that shows it (`until` is set then). */
  speech?: { text: string; ms: number; until?: number };
  heardUpTo = 0;
  /** Steering by hand: metres a second forward, degrees a second of turn, and flying, metres a second up. */
  drive = { forward: 0, turn: 0, climb: 0 };
  /** Driven forward under mouse-look, the way to go: degrees clockwise of where the view looks. */
  toward?: number;
  /** Share of the pace steered by hand that it keeps on foot: under 1 while a game slows it. */
  paceScale = 1;
  ride: Ride = "walk";
  /** On the scooter and flying: metres a second it goes on, which it keeps for a while when let go. */
  speed = 0;
  /** Flying: metres a second it climbs (negative: comes down). */
  climb = 0;
  /** Flying: the height of the drone's skids (or airborne Exo-Suit), metres above sea level. */
  alt = 0;
  drone?: Drone;
  carKind: SocialCarKind = "sports";
  carColorIdx = 0;
  mechaStyle = 0;
  mechaAirborne = false;
  boardedRideId?: string;
  carReqId = 0;
  mechaReqId = 0;
  disposed = false;
  carMount?: { group: Group; actor: VehicleActor; kind: SocialCarKind; styleIdx: number; wheelSpin: number };
  mechaMount?: { group: Group; actor: VehicleActor; styleIdx: number; wheelSpin: number };
  /** A flight it makes by itself: to a height, or to a place. Steering by hand ends it. */
  flight?: Flight;
  /**
   * Taking off: metres above the ground it rises to, while it can be steered round by hand all the
   * same; and who waits for it to get there. Climbing or coming down by hand ends it.
   */
  lift?: { above: number; done: (() => void)[] };
  /** Degrees a second it turns, smoothed: the scooter leans into it, the drone banks. */
  turnRate = 0;
  /** The ground under it when it was last placed, metres: a drone keeps its height over the ground when the ground arrives. */
  groundRef = 0;
  /** When the steering by hand was last added up, ms (performance.now). */
  driveFrom = 0;
  /**
   * Steered as in an action game (the game's stick, keys and pad): the stick, x right and y up the
   * screen, each -1 to 1, and metres a second with it pushed all the way. Undefined: steered by the
   * walk's own controls, forward and round.
   */
  stick?: { x: number; y: number; top: number; live?: boolean };
  /** The camera's bearing the stick is read against, held while it is held one way (locomotion.ts). */
  latch: Latch = newLatch();
  /** Its legs' way and speed over the ground, steered by the stick (locomotion.ts). */
  motion: Motion = newMotion();
  /** Whether it may leave the ground now (the game says: not in a blow, a dodge or a stagger). */
  jumpable = true;
  /** Locked on: the foe it faces, metres east and north; it steps round it. */
  face?: Pt;
  /** The bearing the stick asks for now; undefined when it is let go. */
  want?: number;
  /** Its place, as an array of its own that steering by the stick writes in place. */
  own: Pt = [0, 0];
  /** The way the figure is drawn facing: it comes round to `heading` quickly, not in one frame, steered by the stick. */
  yaw = 0;
  /** Metres a second to its right and ahead, smoothed, and their change, for the figure's legs and lean. */
  local = { x: 0, z: 0, ax: 0, az: 0 };
  nameLabel: LabelSpec;
  sayLabel: LabelSpec;

  constructor(
    readonly name: string,
    at: Pt,
    heading: number,
    ring: number,
  ) {
    this.at = at;
    this.heading = heading;
    this.yaw = heading;
    this.figure = new Figure(ring, name === "Walker" ? localAppearance() : undefined);
    this.nameLabel = { id: `walker:${name}`, x: 0, y: 0, z: 0, text: name, priority: 9e6, className: "lbl-walker" };
    this.sayLabel = { id: `say:${name}`, x: 0, y: 0, z: 0, text: "", priority: 1e7, className: "lbl-say" };
  }
}

export interface CampusRideSpec {
  id: string;
  ride: Exclude<Ride, "walk">;
  carKind?: SocialCarKind;
  styleIdx: number;
  at: Pt;
  heading: number;
}

export interface NearbyCampusRide {
  id: string;
  ride: Exclude<Ride, "walk">;
  carKind?: SocialCarKind;
  styleIdx: number;
  distance: number;
}

interface ParkedRideEntry {
  spec: CampusRideSpec;
  at: Pt;
  heading: number;
  boardRadius: number;
  occupiedBy?: string;
  group: Group;
  ring: Mesh;
  pad?: Mesh;
  scooter?: Scooter;
  drone?: Drone;
  actor?: VehicleActor;
  disposed: boolean;
}

export class WalkerWorld {
  readonly group = new Group();
  private parkedGroup = new Group();
  private walkers = new Map<string, Walker>();
  private parked = new Map<string, ParkedRideEntry>();
  private said: Speech[] = [];
  private local?: { grid: WalkGrid; box: [number, number, number, number] };
  private now = 0;
  private dirty = false;
  /** Bumped when labels must be rebuilt (a walker came, went, or spoke). */
  labelsVersion = 0;

  constructor(private host: WalkerHost) {
    this.group.userData.noPick = true;
    this.parkedGroup.userData.noPick = true;
    this.group.add(this.parkedGroup);
  }

  get size(): number {
    return this.walkers.size;
  }

  names(): string[] {
    return [...this.walkers.keys()];
  }

  has(name: string): boolean {
    return this.walkers.has(name);
  }

  /** Puts a walker on the map, facing `heading`. Replaces one of the same name. */
  spawn(name: string, at: Pt, heading: number): WalkerState {
    this.remove(name);
    const w = new Walker(name, at, heading, this.host.ringColour());
    w.heardUpTo = this.now;
    this.walkers.set(name, w);
    this.group.add(w.figure.root);
    this.place(w);
    this.labelsVersion++;
    return this.state(name)!;
  }

  remove(name: string): boolean {
    const w = this.walkers.get(name);
    if (!w) return false;
    w.disposed = true;
    w.carReqId++;
    w.mechaReqId++;
    this.releaseParkedFor(name);
    this.cancel(w, "removed");
    this.endLift(w);
    this.group.remove(w.figure.root);
    w.figure.dispose();
    if (w.drone) {
      this.group.remove(w.drone.root);
      w.drone.dispose();
    }
    this.disposeMount(w, "carMount");
    this.disposeMount(w, "mechaMount");
    this.walkers.delete(name);
    this.labelsVersion++;
    return true;
  }

  private disposeMount(w: Walker, key: "carMount" | "mechaMount"): void {
    const mount = w[key];
    if (!mount) return;
    this.group.remove(mount.group);
    mount.actor.dispose();
    w[key] = undefined;
  }

  /** A vehicle actor turned to face -Z in an unpickable group, added to the world. */
  private addVehicleGroup(
    mod: typeof import("./gameModels.ts"),
    kind: SocialCarKind | "mecha",
    styleIdx: number,
    visible: boolean,
  ): { group: Group; actor: VehicleActor } {
    const actor = mod.createVehicleActor(kind, undefined, styleIdx, this.host.lite?.() ?? false);
    const group = new Group();
    group.userData.noPick = true;
    // createVehicleActor faces +Z; WalkerWorld faces -Z (north) at heading 0.
    actor.root.rotation.y = Math.PI;
    group.add(actor.root);
    group.visible = visible;
    this.group.add(group);
    return { group, actor };
  }

  private ensureCarMount(w: Walker): void {
    if (w.carMount && w.carMount.kind === w.carKind) {
      if (w.carMount.styleIdx !== w.carColorIdx) {
        w.carMount.styleIdx = w.carColorIdx;
        w.carMount.actor.setStyle?.(w.carColorIdx);
      }
      w.carMount.group.visible = w.ride === "car";
      this.dirty = true;
      return;
    }
    this.disposeMount(w, "carMount");
    const reqId = ++w.carReqId;
    const kind = w.carKind;
    const styleIdx = w.carColorIdx;
    withGameModels((mod) => {
      if (w.disposed || w.carReqId !== reqId) return;
      const { group, actor } = this.addVehicleGroup(mod, kind, styleIdx, w.ride === "car");
      w.carMount = { group, actor, kind, styleIdx, wheelSpin: 0 };
      this.place(w);
      this.dirty = true;
    });
  }

  private ensureMechaMount(w: Walker): void {
    if (w.mechaMount) {
      if (w.mechaMount.styleIdx !== w.mechaStyle) {
        w.mechaMount.styleIdx = w.mechaStyle;
        w.mechaMount.actor.setStyle?.(w.mechaStyle);
      }
      w.mechaMount.group.visible = w.ride === "mecha";
      this.dirty = true;
      return;
    }
    const reqId = ++w.mechaReqId;
    const styleIdx = w.mechaStyle;
    withGameModels((mod) => {
      if (w.disposed || w.mechaReqId !== reqId) return;
      const { group, actor } = this.addVehicleGroup(mod, "mecha", styleIdx, w.ride === "mecha");
      w.mechaMount = { group, actor, styleIdx, wheelSpin: 0 };
      this.place(w);
      this.dirty = true;
    });
  }

  state(name: string): WalkerState | undefined {
    const w = this.walkers.get(name);
    if (!w) return undefined;
    return {
      name: w.name,
      at: [Math.round(w.at[0] * 10) / 10, Math.round(w.at[1] * 10) / 10],
      height: Math.round(w.height * 10) / 10,
      heading: Math.round(w.heading),
      indoor: w.indoor ? { ...w.indoor } : undefined,
      walking: !!w.walk || !!w.flight?.to,
      saying: w.speech && (w.speech.until === undefined || w.speech.until > this.now) ? w.speech.text : undefined,
      ride: w.ride,
      speed: Math.round(w.pace * 10) / 10,
      altitude:
        w.ride === "fly" || (w.ride === "mecha" && w.mechaAirborne)
          ? Math.round((w.alt - this.host.groundAt(w.at[0], w.at[1])) * 10) / 10
          : undefined,
      footfalls: w.ride === "walk" ? w.figure.footfalls : undefined,
      ...(w.stick ? { air: Math.round(this.airOf(w) * 1000) / 1000, jumps: w.motion.jumps, landings: w.motion.landings, hard: w.motion.hard } : {}),
    };
  }

  /** Metres the walker's feet are off the ground under them: a jump's height, 0 on the ground. */
  private airOf(w: Walker): number {
    return w.motion.air ? Math.max(0, w.motion.y - (w.groundRef + GROUND_PAINT)) : 0;
  }

  /**
   * Jumps, steered by the game's stick, on foot and out of doors: kept a moment until it can
   * (locomotion.ts JUMP.buffer). False when it cannot jump at all where it is.
   */
  jump(name: string): boolean {
    const w = this.walkers.get(name);
    if (!w || !w.stick || w.ride !== "walk" || w.indoor || w.walk) return false;
    this.driveUntil(w, performance.now());
    pressJump(w.motion);
    return true;
  }

  /** Whether the walker may leave the ground now (the game: not in a blow, a dodge or a stagger). */
  setJumpable(name: string, can: boolean): void {
    const w = this.walkers.get(name);
    if (w) w.jumpable = can;
  }

  /**
   * The point, heading and height a camera follows: `eye`, where it sees from (the walker's eyes,
   * or the drone's camera), and `aim`, the height a camera behind it looks at.
   */
  pose(name: string): { at: Pt; heading: number; height: number; indoor: boolean; ride: Ride; eye: number; aim: number; air: number; pace: number } | undefined {
    const w = this.walkers.get(name);
    if (!w) return undefined;
    const lift = w.ride === "scooter" || w.figure.isGameScooter ? DECK : 0;
    const flying = w.ride === "fly";
    const base = w.ride === "mecha" ? (w.mechaAirborne ? w.alt : w.height) : w.height;
    return {
      at: w.at,
      heading: w.heading,
      height: w.height,
      indoor: !!w.indoor,
      ride: w.ride,
      pace: w.pace,
      eye: flying
        ? w.alt + DRONE_MIDDLE - 0.1
        : w.ride === "car"
          ? w.height + (w.carKind === "bus" ? 2.15 : 1.35)
          : w.ride === "mecha"
            ? base + 2.15
            : w.height + lift + EYE_HEIGHT,
      aim: flying
        ? w.alt + DRONE_MIDDLE
        : w.ride === "car"
          ? w.height + (w.carKind === "bus" ? 1.85 : 1.15)
          : w.ride === "mecha"
            ? base + 1.65
            : w.height + lift + 1.35,
      air: this.airOf(w),
    };
  }

  /** How the walker gets about. */
  rideOf(name: string): Ride | undefined {
    return this.walkers.get(name)?.ride;
  }

  /** The drone flown in a walker's place, while it flies. */
  droneOf(name: string): Drone | undefined {
    const w = this.walkers.get(name);
    return w?.ride === "fly" ? w.drone : undefined;
  }

  /** The vehicle or Exo-Suit group mounted for `name`, while riding a car or Exo-Suit. */
  vehicleGroupOf(name: string): Group | undefined {
    const w = this.walkers.get(name);
    if (!w) return undefined;
    if (w.ride === "car") return w.carMount?.group;
    if (w.ride === "mecha") return w.mechaMount?.group;
    return undefined;
  }

  /** Sets the social vehicle model (`sports`, `sedan`, `suv`, `pickup`, `taxi`, `bus`) and optional fleet style index. */
  setCarKind(name: string, kind: SocialCarKind, styleIdx?: number): void {
    const w = this.walkers.get(name);
    if (!w) return;
    w.carKind = kind;
    if (styleIdx !== undefined) w.carColorIdx = styleIdx;
    if (w.ride === "car") this.ensureCarMount(w);
    else if (w.carMount && w.carMount.kind !== kind) this.disposeMount(w, "carMount");
  }

  /** Sets the Exo-Suit armor trim (`0..3`). */
  setMechaStyle(name: string, styleIdx: number): void {
    const w = this.walkers.get(name);
    if (!w) return;
    w.mechaStyle = styleIdx;
    if (w.ride === "mecha") this.ensureMechaMount(w);
    else if (w.mechaMount) {
      w.mechaMount.styleIdx = styleIdx;
      w.mechaMount.actor.setStyle?.(styleIdx);
    }
  }

  /** Sets the parked campus vehicles/Exo-Suits placed around walkable outdoor streets and plazas. */
  setParkedRides(specs: CampusRideSpec[]): void {
    this.clearParkedRides();
    for (const spec of specs) {
      const group = new Group();
      group.userData.noPick = true;
      const boardRadius = spec.ride === "car" ? 4.8 : 4.0;
      const ringRadius = spec.ride === "car" ? (spec.carKind === "bus" ? 3.4 : 2.5) : spec.ride === "mecha" ? 1.55 : 1.1;
      const ringGeo = new RingGeometry(ringRadius - 0.14, ringRadius, 36);
      ringGeo.rotateX(-Math.PI / 2);
      const ringColor = spec.ride === "mecha" ? 0xf59e0b : spec.ride === "fly" ? 0x6ed3c8 : 0xeab308;
      const ringMat = new MeshBasicMaterial({ color: ringColor, transparent: true, opacity: 0.65, depthWrite: false });
      const ring = new Mesh(ringGeo, ringMat);
      ring.position.y = 0.04;
      ring.renderOrder = 2;
      ring.userData.noPick = true;
      group.add(ring);

      const entry: ParkedRideEntry = {
        spec,
        at: [spec.at[0], spec.at[1]],
        heading: spec.heading,
        boardRadius,
        group,
        ring,
        disposed: false,
      };

      if (spec.ride === "scooter") {
        const scooter = new Scooter();
        scooter.root.userData.noPick = true;
        group.add(scooter.root);
        entry.scooter = scooter;
      } else if (spec.ride === "fly") {
        const padGeo = new CircleGeometry(0.68, 24);
        padGeo.rotateX(-Math.PI / 2);
        const padMat = new MeshBasicMaterial({ color: 0x1e2c3a, transparent: true, opacity: 0.85, depthWrite: false });
        const pad = new Mesh(padGeo, padMat);
        pad.position.y = 0.025;
        pad.userData.noPick = true;
        group.add(pad);
        entry.pad = pad;
        const drone = new Drone();
        drone.root.position.y = 0.04;
        drone.root.userData.noPick = true;
        group.add(drone.root);
        entry.drone = drone;
      } else {
        const modelKind = spec.ride === "mecha" ? "mecha" : (spec.carKind ?? "sports");
        const styleIdx = spec.styleIdx;
        withGameModels((mod) => {
          if (entry.disposed) return;
          const actor = mod.createVehicleActor(modelKind, undefined, styleIdx, this.host.lite?.() ?? false);
          actor.root.rotation.y = Math.PI;
          actor.root.traverse((o) => {
            o.userData.noPick = true;
          });
          group.add(actor.root);
          entry.actor = actor;
          this.placeParkedEntry(entry);
          this.dirty = true;
        });
      }

      this.placeParkedEntry(entry);
      this.parkedGroup.add(group);
      this.parked.set(spec.id, entry);
    }
    this.dirty = true;
  }

  /** Shows or hides all parked campus vehicles (e.g. hidden during Study Quest or map mode). */
  setParkedRidesVisible(visible: boolean): void {
    if (this.parkedGroup.visible !== visible) {
      this.parkedGroup.visible = visible;
      this.dirty = true;
    }
  }

  /** Where the parked campus vehicles stand that nobody rides, for the Street Walk minimap; none while they are hidden. */
  parkedRides(): { at: Pt; ride: Exclude<Ride, "walk"> }[] {
    if (!this.parkedGroup.visible) return [];
    return [...this.parked.values()].filter((e) => !e.occupiedBy).map((e) => ({ at: e.at, ride: e.spec.ride }));
  }

  /** Nearest unoccupied parked campus vehicle within boarding reach of `name`, if on foot outdoors. */
  nearestParkedRide(name: string): NearbyCampusRide | undefined {
    if (!this.parkedGroup.visible) return undefined;
    const w = this.walkers.get(name);
    if (!w || w.indoor || w.ride !== "walk") return undefined;
    let best: NearbyCampusRide | undefined;
    for (const entry of this.parked.values()) {
      if (entry.occupiedBy) continue;
      const dist = Math.hypot(entry.at[0] - w.at[0], entry.at[1] - w.at[1]);
      if (dist <= entry.boardRadius && (!best || dist < best.distance)) {
        best = {
          id: entry.spec.id,
          ride: entry.spec.ride,
          carKind: entry.spec.carKind,
          styleIdx: entry.spec.styleIdx,
          distance: Math.round(dist * 10) / 10,
        };
      }
    }
    return best;
  }

  /** Boards the nearest (or specified) parked campus vehicle in place, switching `name` into it. */
  boardParkedRide(name: string, id?: string): NearbyCampusRide | undefined {
    const w = this.walkers.get(name);
    if (!w || w.indoor || w.ride !== "walk") return undefined;
    const near = id ? undefined : this.nearestParkedRide(name);
    const targetId = id ?? near?.id;
    const entry = targetId ? this.parked.get(targetId) : undefined;
    if (!entry || entry.occupiedBy) return undefined;
    this.releaseParkedFor(name);
    entry.occupiedBy = name;
    entry.group.visible = false;
    w.boardedRideId = entry.spec.id;
    w.at = [entry.at[0], entry.at[1]];
    w.heading = entry.heading;
    w.yaw = entry.heading;
    if (entry.spec.ride === "car") {
      this.setCarKind(name, entry.spec.carKind ?? "sports", entry.spec.styleIdx);
    } else if (entry.spec.ride === "mecha") {
      this.setMechaStyle(name, entry.spec.styleIdx);
    }
    this.setRide(name, entry.spec.ride);
    this.dirty = true;
    return {
      id: entry.spec.id,
      ride: entry.spec.ride,
      carKind: entry.spec.carKind,
      styleIdx: entry.spec.styleIdx,
      distance: 0,
    };
  }

  /** Exits the currently boarded vehicle/Exo-Suit/drone, parking it on ground here and stepping beside it. */
  exitParkedRide(name: string): boolean {
    const w = this.walkers.get(name);
    if (!w || w.ride === "walk") return false;
    const airborne = w.ride === "fly" || (w.ride === "mecha" && w.mechaAirborne);
    const map = this.host.walkMap();
    const landed: Pt = (airborne ? map?.openNear(w.at, 60)?.at : undefined) ?? [w.at[0], w.at[1]];
    const parkAt: Pt = [landed[0], landed[1]];
    const parkHeading = w.heading;
    if (w.boardedRideId) {
      const entry = this.parked.get(w.boardedRideId);
      if (entry) {
        entry.at = parkAt;
        entry.heading = parkHeading;
        entry.occupiedBy = undefined;
        entry.group.visible = true;
        this.placeParkedEntry(entry);
      }
      w.boardedRideId = undefined;
    }
    this.setRide(name, "walk");
    const rad = ((parkHeading - 90) * Math.PI) / 180;
    const side: Pt = [parkAt[0] + Math.sin(rad) * 1.85, parkAt[1] + Math.cos(rad) * 1.85];
    w.at = map?.freeNear(side, 8) ?? parkAt;
    this.place(w);
    this.dirty = true;
    return true;
  }

  private clearParkedRides(): void {
    for (const entry of this.parked.values()) {
      entry.disposed = true;
      this.parkedGroup.remove(entry.group);
      entry.ring.geometry.dispose();
      (entry.ring.material as MeshBasicMaterial).dispose();
      if (entry.pad) {
        entry.pad.geometry.dispose();
        (entry.pad.material as MeshBasicMaterial).dispose();
      }
      entry.scooter?.dispose();
      entry.drone?.dispose();
      entry.actor?.dispose();
    }
    this.parked.clear();
  }

  private releaseParkedFor(name: string): void {
    const w = this.walkers.get(name);
    const boardedId = w?.boardedRideId;
    for (const entry of this.parked.values()) {
      if (entry.occupiedBy === name || entry.spec.id === boardedId) {
        entry.occupiedBy = undefined;
        entry.group.visible = true;
        this.placeParkedEntry(entry);
      }
    }
    if (w) w.boardedRideId = undefined;
  }

  private placeParkedEntry(entry: ParkedRideEntry): void {
    const y = this.host.groundAt(entry.at[0], entry.at[1]) + GROUND_PAINT;
    entry.group.position.set(entry.at[0], y, -entry.at[1]);
    entry.group.rotation.y = (-entry.heading * Math.PI) / 180;
  }

  /**
   * Gets about another way: on foot, on the scooter, driving a car/bus, in the Exo-Suit, or
   * flying a drone in its place, which takes off from where it stands and rises to TAKE_OFF.
   * Out of the air it lands: the walker stands on the free ground nearest the point under it.
   * Out of doors only (walker.ts takes it out first).
   */
  setRide(name: string, ride: Ride): WalkerState | undefined {
    const w = this.walkers.get(name);
    if (!w) return undefined;
    if (ride === "walk" && w.boardedRideId) this.releaseParkedFor(name);
    if (ride === w.ride) return this.state(name);
    this.cancel(w, "changed how it goes");
    w.drive = { forward: 0, turn: 0, climb: 0 };
    w.speed = 0;
    w.climb = 0;
    const was = w.ride;
    const wasAirborne = was === "fly" || (was === "mecha" && w.mechaAirborne);
    w.ride = ride;
    w.mechaAirborne = false;
    if (w.drone) w.drone.root.visible = ride === "fly";
    if (w.carMount) w.carMount.group.visible = ride === "car";
    if (w.mechaMount) {
      w.mechaMount.group.visible = ride === "mecha";
    }
    if (was === "fly") this.endLift(w);
    if (wasAirborne && ride !== "fly") {
      // It lands where there is room round the walker, facing the way that is open furthest.
      const open = this.host.walkMap()?.openNear(w.at, 60);
      if (open) {
        w.at = open.at;
        w.heading = open.heading;
      }
    }
    if (ride === "fly") {
      if (!w.drone) {
        w.drone = new Drone();
        this.group.add(w.drone.root);
      }
      w.drone.root.visible = true;
      w.alt = wasAirborne ? Math.max(w.alt, this.floorUnder(w.at)) : w.height;
      const above = Math.max(TAKE_OFF, w.alt - this.host.groundAt(w.at[0], w.at[1]));
      w.lift = { above, done: [] };
    } else if (ride === "car") {
      this.ensureCarMount(w);
    } else if (ride === "mecha") {
      w.alt = w.height;
      this.ensureMechaMount(w);
    }
    w.figure.setRide(ride);
    if (ride === "car" || ride === "mecha") w.figure.root.visible = false;
    this.place(w);
    this.labelsVersion++;
    return this.state(name);
  }

  /** Resolves when a drone taking off has got to its height (at once when it is not taking off). */
  airborne(name: string): Promise<void> {
    const w = this.walkers.get(name);
    if (!w?.lift) return Promise.resolve();
    const lift = w.lift;
    return new Promise((done) => lift.done.push(done));
  }

  /** Flies the drone up or down to `metres` above the ground where it is. Resolves when it gets there or is stopped. */
  climbTo(name: string, metres: number): Promise<WalkResult> {
    const w = this.walkers.get(name);
    if (!w || w.ride !== "fly") return Promise.resolve({ arrived: false, reason: !w ? "no such walker" : "it is not flying", metres: 0, seconds: 0 });
    this.cancel(w, "another command");
    this.endLift(w);
    w.drive = { forward: 0, turn: 0, climb: 0 };
    w.speed = 0;
    const above = Math.min(DRONE_CEILING, Math.max(0, metres));
    return new Promise((resolve) => {
      w.flight = { alt: this.host.groundAt(w.at[0], w.at[1]) + above, above, speed: 0, metres: 0, startedAt: this.now, resolve };
    });
  }

  /**
   * Flies the drone or airborne Exo-Suit straight to a point: up to a height over every roof on the
   * way, across, and there it hovers (or lands if `land` is true for Exo-Suit).
   */
  flyTo(name: string, to: Pt, speed: number, land = false): Promise<WalkResult> {
    const w = this.walkers.get(name);
    if (!w || (w.ride !== "fly" && w.ride !== "mecha")) {
      return Promise.resolve({ arrived: false, reason: !w ? "no such walker" : "it is not flying", metres: 0, seconds: 0 });
    }
    this.cancel(w, "another command");
    this.endLift(w);
    w.drive = { forward: 0, turn: 0, climb: 0 };
    if (w.ride === "mecha" && !w.mechaAirborne) {
      w.mechaAirborne = true;
      w.alt = Math.max(w.alt, w.height);
    }
    const roofs = this.host.roofs();
    const ground = (p: Pt) => this.host.groundAt(p[0], p[1]);
    const over = Math.max(ground(w.at), ground(to), roofs?.along(w.at, to) ?? -Infinity) + CRUISE_OVER;
    const ceiling = Math.min(ground(w.at), ground(to)) + DRONE_CEILING;
    const alt = Math.min(ceiling, Math.max(w.alt, over));
    const top = w.ride === "mecha" ? MECHA_TOP : DRONE_TOP;
    return new Promise((resolve) => {
      w.flight = { to: [to[0], to[1]], alt, land, speed: Math.max(0.5, Math.min(top, speed)), metres: 0, startedAt: this.now, resolve };
    });
  }

  figure(name: string): Figure | undefined {
    return this.walkers.get(name)?.figure;
  }

  /** Walks along a planned way. Resolves when the walker gets there or is stopped. */
  follow(name: string, plan: WalkPlan, speed: number): Promise<WalkResult> {
    const w = this.walkers.get(name);
    if (!w) return Promise.resolve({ arrived: false, reason: "no such walker", metres: 0, seconds: 0 });
    // A drone (or jet-flying Exo-Suit) does not keep to the ground: it flies to the end of the way.
    if (w.ride === "fly" || (w.ride === "mecha" && w.mechaAirborne)) {
      return this.flyTo(name, plan.points[plan.points.length - 1] ?? w.at, speed, w.ride === "mecha");
    }
    this.cancel(w, "another command");
    w.drive = { forward: 0, turn: 0, climb: 0 };
    w.speed = 0;
    const cap = w.ride === "scooter" ? SCOOTER_TOP : w.ride === "car" ? CAR_TOP : w.ride === "mecha" ? MECHA_TOP : MAX_SPEED;
    return new Promise((resolve) => {
      w.walk = {
        points: plan.points.slice(),
        leg: 1,
        speed: Math.max(0.3, Math.min(cap, speed)),
        metres: 0,
        startedAt: this.now,
        resolve,
      };
      if (plan.points.length < 2) this.finish(w, true);
    });
  }

  /** Plans and walks to a point out of doors. */
  walkTo(name: string, to: Pt, speed: number): Promise<WalkResult> {
    const w = this.walkers.get(name);
    const map = this.host.walkMap();
    if (!w || !map) return Promise.resolve({ arrived: false, reason: !w ? "no such walker" : "the map is still loading", metres: 0, seconds: 0 });
    const plan = map.planTo(w.at, to);
    if (!plan) return Promise.resolve({ arrived: false, reason: "there is no way there on foot", metres: 0, seconds: 0 });
    return this.follow(name, plan, speed);
  }

  /** Plans and walks to the ground beside a University building. */
  walkToBuilding(name: string, building: string, speed: number): Promise<WalkResult> {
    const w = this.walkers.get(name);
    const map = this.host.walkMap();
    if (!w || !map) return Promise.resolve({ arrived: false, reason: !w ? "no such walker" : "the map is still loading", metres: 0, seconds: 0 });
    const plan = map.planToBuilding(w.at, building);
    if (!plan) return Promise.resolve({ arrived: false, reason: "there is no way there on foot", metres: 0, seconds: 0 });
    return this.follow(name, plan, speed);
  }

  /** Stops a walk in progress, and a scooter or a drone where it is. */
  stop(name: string): void {
    const w = this.walkers.get(name);
    if (w) {
      this.cancel(w, "stopped");
      this.endLift(w);
      w.drive = { forward: 0, turn: 0, climb: 0 };
      w.speed = 0;
      w.climb = 0;
    }
  }

  /**
   * Turns on the spot, by degrees (positive to the right), or to face a bearing. Steered by the stick,
   * the figure comes round to it over a moment, unless `snap`.
   */
  turn(name: string, by: number, absolute = false, snap = false): void {
    const w = this.walkers.get(name);
    if (!w) return;
    w.heading = (((absolute ? by : w.heading + by) % 360) + 360) % 360;
    w.motion.heading = w.heading;
    if (snap || !w.stick) w.yaw = w.heading;
    this.show(w);
  }

  /**
   * Steering as in an action game, for the game's stick, keys and pad: the stick `x` to the right
   * and `y` up the screen (each -1 to 1), read against the camera, and `top` metres a second with
   * it pushed all the way. Let go (0, 0), it slows to a stop. Steering by `steer` ends it.
   */
  steerStick(name: string, x: number, y: number, top: number, live = false): void {
    const w = this.walkers.get(name);
    if (!w) return;
    this.driveUntil(w, performance.now());
    if (x || y) this.cancel(w, "steered by hand");
    if (!w.stick) {
      w.motion = newMotion(w.heading);
      w.latch = newLatch();
      w.yaw = w.heading;
    }
    w.drive = { forward: 0, turn: 0, climb: 0 };
    w.stick = { x, y, top, live };
    // Let go, it asks for no way at once: a walker already still is not steered again to clear it,
    // and a blow struck then would aim the way the stick last pointed.
    if (!x && !y) w.want = undefined;
  }

  /** Locked on: the walker faces the foe at `at` and steps round it; undefined lets go. */
  setFace(name: string, at: Pt | undefined): void {
    const w = this.walkers.get(name);
    if (!w) return;
    w.face = at ? [at[0], at[1]] : undefined;
  }

  /**
   * The bearing the walker's steering asks it to go along, for the game: the stick's, read against
   * the camera; the walk's own controls, ahead or back; undefined when nothing is held.
   */
  intent(name: string): number | undefined {
    const w = this.walkers.get(name);
    if (!w) return undefined;
    if (w.stick) return w.want;
    if (w.drive.forward > 0) return w.heading;
    if (w.drive.forward < 0) return (w.heading + 180) % 360;
    return undefined;
  }

  /** Whether the walker is steered by the stick as in an action game, and how fast it goes, metres a second. */
  stickPace(name: string): number | undefined {
    const w = this.walkers.get(name);
    return w?.stick ? Math.hypot(w.motion.vx, w.motion.vy) : undefined;
  }

  /** Metres a second a walker is steered forward by hand (negative back); 0 when it is not. */
  handForward(name: string): number {
    return this.walkers.get(name)?.drive.forward ?? 0;
  }

  /**
   * Steering by hand, for the keyboard and the thumb stick: metres a second forward (negative back),
   * degrees a second of turn, and flying, metres a second up (negative down). On the scooter and in
   * the air these are what it speeds up or slows to.
   */
  steer(name: string, forward: number, turn: number, climb = 0, toward?: number): void {
    const w = this.walkers.get(name);
    if (!w) return;
    // A key held until now counts for all the time it was held, though no frame was drawn meanwhile.
    this.driveUntil(w, performance.now());
    if (forward || turn || climb) this.cancel(w, "steered by hand");
    // Climbing or coming down by hand takes over from a take-off; going round does not.
    if (climb) this.endLift(w);
    w.drive = { forward, turn, climb: w.ride === "fly" || w.ride === "mecha" ? climb : 0 };
    w.toward = toward;
    if (w.stick) {
      w.stick = undefined;
      w.want = undefined;
      w.motion = newMotion(w.heading);
      w.yaw = w.heading;
    }
  }

  /** Whether steering by hand still moves it: held, or let go of a scooter or a drone still going. */
  private driven(w: Walker): boolean {
    return !!(w.drive.forward || w.drive.turn || w.drive.climb || w.speed || w.climb || w.lift || (w.stick && (w.stick.x || w.stick.y || w.motion.vx || w.motion.vy || w.motion.pivot || this.turningToFace(w) || w.motion.air || w.motion.windup > 0 || w.motion.buffer > 0)));
  }

  /** Locked on and not yet facing its foe. */
  private turningToFace(w: Walker): boolean {
    const to = w.face ? this.exactBearing(w.at, w.face) : undefined;
    return to !== undefined && Math.abs(turnBetween(w.heading, to)) > 0.5;
  }

  /** A take-off ends: at its height, taken over, or landed. Whoever waited for it goes on. */
  private endLift(w: Walker): void {
    const lift = w.lift;
    if (!lift) return;
    w.lift = undefined;
    for (const done of lift.done) done();
  }

  /**
   * Adds up the steering by hand from when it was last added up to `t` (ms), in steps of a tenth
   * of a second at most and of DRIVE_STEP metres at most, so that neither a slow frame nor a fast
   * ride can carry the walker through a wall or a tree.
   */
  private driveUntil(w: Walker, t: number): number {
    const span = w.driveFrom && this.driven(w) ? Math.min(2, Math.max(0, (t - w.driveFrom) / 1000)) : 0;
    w.driveFrom = Math.max(w.driveFrom, t);
    let travelled = 0;
    const rose = w.alt;
    for (let left = span; left > 1e-6; ) {
      // The pace it has, or is asked for: it gets no faster than these within one step.
      const pace = Math.max(Math.abs(w.speed), Math.abs(w.drive.forward), w.stick ? w.stick.top * JUMP.boost : 0);
      const dt = Math.min(0.1, left, pace > DRIVE_STEP * 10 ? DRIVE_STEP / pace : 0.1);
      travelled += this.drive(w, dt);
      left -= dt;
    }
    if (travelled > 0 || w.alt !== rose) this.place(w);
    return travelled;
  }

  /**
   * Pushes a walker on foot or on the scooter by a few metres, east and north, as far as free ground
   * lets it: a dodge in a game, or a blow it takes. It stops at a wall. Returns the metres it went.
   */
  shove(name: string, dx: number, dy: number): number {
    const w = this.walkers.get(name);
    const len = Math.hypot(dx, dy);
    if (!w || w.ride === "fly" || (w.ride === "mecha" && w.mechaAirborne) || w.walk || len < 1e-4) return 0;
    const steps = Math.ceil(len / 0.25);
    let went = 0;
    for (let i = 0; i < steps; i++) {
      const next: Pt = [w.at[0] + dx / steps, w.at[1] + dy / steps];
      if (!this.passable(w, next)) break;
      w.at = next;
      went += len / steps;
    }
    if (went > 0) this.place(w);
    return went;
  }

  /** Sets the share of its pace on foot that a walker keeps (1: all of it). */
  setPaceScale(name: string, k: number): void {
    const w = this.walkers.get(name);
    if (w) w.paceScale = k;
  }

  /** Moves a walker straight to a point, without walking: into or out of a building. */
  teleport(name: string, at: Pt, indoor?: { building: string; floor: number }): void {
    const w = this.walkers.get(name);
    if (!w) return;
    this.cancel(w, "moved");
    w.at = [at[0], at[1]];
    w.indoor = indoor ? { ...indoor } : undefined;
    if (indoor) w.mechaAirborne = false;
    w.speed = 0;
    if (w.ride === "fly" || (w.ride === "mecha" && w.mechaAirborne)) w.alt = Math.max(w.alt, this.floorUnder(w.at));
    this.place(w);
  }

  /** Puts a walker on a floor of the building it is in, at the same spot. */
  setIndoor(name: string, indoor: { building: string; floor: number } | undefined): void {
    const w = this.walkers.get(name);
    if (!w) return;
    w.indoor = indoor ? { ...indoor } : undefined;
    this.place(w);
  }

  /** Says something: shown over the walker's head, and heard by walkers near it. */
  say(name: string, text: string): Speech | undefined {
    const w = this.walkers.get(name);
    const clean = text.replace(/\s+/g, " ").trim().slice(0, 200);
    if (!w || !clean) return undefined;
    // Shown for its time from the first frame that draws it, which on a slow screen may be a while.
    w.speech = { text: clean, ms: Math.min(15000, 3500 + clean.length * 70) };
    w.sayLabel.text = clean;
    const s: Speech = { from: name, text: clean, at: this.now, where: [w.at[0], w.at[1]], indoor: w.indoor ? { ...w.indoor } : undefined };
    this.said.push(s);
    if (this.said.length > 500) this.said.splice(0, this.said.length - 500);
    this.labelsVersion++;
    return s;
  }

  /** What other walkers said near this one since it last listened. */
  listen(name: string): Speech[] {
    const w = this.walkers.get(name);
    if (!w) return [];
    const heard = this.said.filter((s) => {
      if (s.from === name || s.at <= w.heardUpTo) return false;
      const sameFloor = !!s.indoor && !!w.indoor && s.indoor.building === w.indoor.building && s.indoor.floor === w.indoor.floor;
      const bothOut = !s.indoor && !w.indoor;
      return (bothOut || sameFloor) && Math.hypot(s.where[0] - w.at[0], s.where[1] - w.at[1]) <= HEAR_RANGE;
    });
    w.heardUpTo = this.now;
    return heard;
  }

  /** Name and speech labels, at the walkers' heads. */
  labels(): LabelSpec[] {
    const out: LabelSpec[] = [];
    for (const w of this.walkers.values()) {
      out.push(w.nameLabel);
      if (w.speech && (w.speech.until === undefined || w.speech.until > this.now)) out.push(w.sayLabel);
    }
    return out;
  }

  /**
   * Moves every walker on by `dt` seconds. Returns true when anything moved or changed, so that
   * the scene draws a frame.
   */
  step(dt: number, now: number): boolean {
    this.now = now;
    let changed = this.dirty;
    this.dirty = false;
    const rain = this.host.rain();
    for (const w of this.walkers.values()) {
      const was = { x: w.at[0], y: w.at[1], h: w.heading, m: w.moving, a: w.alt, air: w.mechaAirborne };
      let travelled = 0;
      if (w.walk || w.flight) {
        travelled = w.walk ? this.advance(w, dt) : this.flyOn(w, dt);
        // Steered by hand after it, it goes on from now, not from before it.
        w.driveFrom = now;
      } else travelled = this.driveUntil(w, now);
      this.legs(w, was.x, was.y, dt);
      const target = travelled > 0 ? 1 : 0;
      w.moving += (target - w.moving) * Math.min(1, dt * 6);
      if (Math.abs(w.moving) < 0.01) w.moving = 0;
      if (dt > 0) w.pace += (travelled / dt - w.pace) * Math.min(1, dt * 8);
      if (travelled === 0 && w.moving === 0) w.pace = 0;
      if (dt > 0) w.turnRate += ((((w.heading - was.h + 540) % 360) - 180) / dt - w.turnRate) * Math.min(1, dt * 6);
      // Come to rest, it is at rest: a rate dwindling for ever would lean the rider or bank the drone a hair each frame.
      if (Math.abs(w.turnRate) < 0.5) w.turnRate = 0;
      w.figure.setUmbrella(rain > 0 && !w.indoor && w.ride === "walk" && !w.figure.isGameScooter);
      if (travelled > 0 || w.moving > 0 || w.alt !== was.a || w.mechaAirborne !== was.air || w.motion.air || w.motion.land < 1) this.place(w);
      // Steered by the stick, the figure comes round to the way it faces over a moment: a blow's turn
      // to its foe is a quick whip, not a jump from one frame to the next.
      if (w.stick) {
        const d = turnBetween(w.yaw, w.heading);
        const step = Math.sign(d) * Math.min(Math.abs(d), Math.max(Math.abs(d) * (1 - Math.exp(-dt * YAW_EASE)), Math.min(Math.abs(d), YAW_MIN * dt)), YAW_MAX * dt);
        if (step) {
          w.yaw = (((w.yaw + step) % 360) + 360) % 360;
          changed = true;
        }
      } else w.yaw = w.heading;
      this.show(w);
      w.figure.setGait(w.local.x, w.local.z, w.local.ax, w.local.az, w.stick ? w.turnRate : 0, w.motion.pivot, !!w.stick, !!w.stick && !!w.face);
      w.figure.setAir(w.stick ? this.airOf(w) : 0, w.motion.vy3, w.motion.air, w.motion.windup, w.motion.land, w.motion.hard, w.motion.kind);
      w.figure.pose(w.moving, w.pace, now / 1000);
      w.figure.rideOn(travelled, w.pace, w.turnRate, dt);
      if (w.ride === "fly" && w.drone) {
        // It turns on the spot as well as on the way.
        w.drone.root.rotation.y = (-w.heading * Math.PI) / 180;
        // Leaning and banking draw a frame; a drone hovering still is drawn once.
        if (w.drone.fly(dt, w.pace * Math.sign(w.speed || 1), w.turnRate)) changed = true;
      } else if (w.ride === "car" && w.carMount) {
        w.carMount.group.rotation.y = (-w.heading * Math.PI) / 180;
        const signedSpeed = w.walk ? w.pace : w.speed !== 0 ? Math.sign(w.speed) * w.pace : 0;
        const steer = Math.max(-0.45, Math.min(0.45, -w.turnRate * 0.004));
        if (dt > 0) w.carMount.wheelSpin = (w.carMount.wheelSpin + (signedSpeed * dt) / 0.36) % (Math.PI * 2);
        const braking = w.drive.forward * w.speed < -0.1 || (w.drive.forward < 0 && w.speed >= -0.1) || (w.drive.forward === 0 && Math.abs(w.speed) > 0.4);
        const pitch = w.drive.forward > Math.abs(w.speed) + 0.5 ? -0.02 : braking && signedSpeed > 0.5 ? 0.025 : 0;
        const roll = Math.max(-0.07, Math.min(0.07, -w.turnRate * 0.0007 * Math.min(1, Math.abs(signedSpeed) / 5 + 0.25)));
        w.carMount.actor.update(steer, w.carMount.wheelSpin, braking, false, now / 1000, {
          pitch,
          roll,
          reversing: signedSpeed < -0.2,
        });
      } else if (w.ride === "mecha" && w.mechaMount) {
        w.mechaMount.group.rotation.y = (-w.heading * Math.PI) / 180;
        const signedSpeed = w.walk ? w.pace : w.speed !== 0 ? Math.sign(w.speed) * w.pace : 0;
        const steer = Math.max(-0.45, Math.min(0.45, -w.turnRate * 0.004));
        if (dt > 0) w.mechaMount.wheelSpin = (w.mechaMount.wheelSpin + (Math.abs(signedSpeed) * dt) / 0.42) % (Math.PI * 2);
        const groundY = this.host.groundAt(w.at[0], w.at[1]) + GROUND_PAINT;
        const aboveGround = Math.max(0, w.alt - groundY);
        const flying = w.mechaAirborne && aboveGround > 0.35;
        const thrust = w.drive.climb > 0 ? 1 : flying ? (w.pace > 0.2 ? 0.65 : 0.45) : w.pace > 0.2 ? 0.25 : 0;
        // Positive pitch rotates +Y toward +Z in mechaSuit.ts (forward superman lean).
        const pitch = w.mechaAirborne ? Math.max(-0.25, Math.min(0.45, signedSpeed * 0.028)) : Math.max(-0.08, Math.min(0.14, signedSpeed * 0.01));
        const roll = Math.max(-0.28, Math.min(0.28, w.turnRate * 0.0025));
        w.mechaMount.actor.update(steer, w.mechaMount.wheelSpin, w.drive.forward < 0 && w.speed > 0.2, false, now / 1000, {
          altitude: w.mechaAirborne ? aboveGround : 0,
          flying,
          thrust,
          speed: w.pace,
          pitch,
          roll,
        });
        if (w.mechaAirborne) changed = true;
      }
      if (w.figure.takeChanged()) changed = true;
      if (w.speech && w.speech.until === undefined) w.speech.until = now + w.speech.ms;
      else if (w.speech && w.speech.until! <= now) {
        w.speech = undefined;
        this.labelsVersion++;
      }
      if (was.x !== w.at[0] || was.y !== w.at[1] || was.h !== w.heading || was.m !== w.moving || was.a !== w.alt || was.air !== w.mechaAirborne || w.motion.air || w.motion.windup > 0) changed = true;
    }
    return changed;
  }

  /**
   * Puts every walker back on the ground, after the ground or the buildings changed. One that now
   * stands inside something (the surroundings arrived after it) steps out to the nearest free ground.
   */
  refresh(): void {
    this.local = undefined;
    const map = this.host.walkMap();
    for (const w of this.walkers.values()) {
      if (w.ride === "fly" || (w.ride === "mecha" && w.mechaAirborne)) {
        // The ground came in (or changed) under a drone or airborne Exo-Suit: it keeps its height over it.
        const rise = this.host.groundAt(w.at[0], w.at[1]) - w.groundRef;
        w.alt = Math.max(w.alt + rise, this.floorUnder(w.at));
        if (w.flight && w.flight.above === undefined) w.flight.alt += rise;
      } else if (!w.indoor && !w.walk && map && !this.walkable(w, w.at)) {
        const free = map.freeNear(w.at, 40);
        if (free) w.at = free;
      }
      this.place(w);
    }
    for (const entry of this.parked.values()) {
      if (map) {
        const free = map.freeNear(entry.at, 20);
        if (free) entry.at = free;
      }
      this.placeParkedEntry(entry);
    }
  }

  /** Takes every walker off the map. */
  clear(): void {
    for (const name of this.names()) this.remove(name);
    this.clearParkedRides();
  }

  /** Whether any walker is on the move. */
  get busy(): boolean {
    for (const w of this.walkers.values()) if (w.walk || w.flight || this.driven(w) || w.moving > 0 || w.ride === "fly" || (w.ride === "mecha" && w.mechaAirborne)) return true;
    return false;
  }

  private advance(w: Walker, dt: number): number {
    const walk = w.walk!;
    let budget = walk.speed * dt;
    let travelled = 0;
    while (budget > 0 && walk.leg < walk.points.length) {
      const [tx, ty] = walk.points[walk.leg]!;
      const dx = tx - w.at[0];
      const dy = ty - w.at[1];
      const d = Math.hypot(dx, dy);
      if (d > 1e-6) this.faceTowards(w, (Math.atan2(dx, dy) * 180) / Math.PI, dt, walk.speed);
      if (d <= budget) {
        w.at = [tx, ty];
        budget -= d;
        travelled += d;
        walk.leg++;
      } else {
        w.at = [w.at[0] + (dx / d) * budget, w.at[1] + (dy / d) * budget];
        travelled += budget;
        budget = 0;
      }
    }
    walk.metres += travelled;
    if (walk.leg >= walk.points.length) this.finish(w, true);
    return travelled;
  }

  /**
   * Steers by hand for `dt` seconds. On foot the walker goes at once at the pace it is given; the
   * scooter speeds up to it and slows down, and rolls on a while when let go; the drone speeds up
   * and slows the same way, and climbs and comes down too.
   */
  private drive(w: Walker, dt: number): number {
    if (w.stick && w.ride === "walk") return this.driveStick(w, dt);
    if (w.drive.turn) {
      w.heading = (((w.heading + w.drive.turn * dt) % 360) + 360) % 360;
      this.show(w);
    } else if (w.toward !== undefined && w.drive.forward) {
      const view = this.host.viewYaw?.(w.name);
      if (view !== undefined) {
        const off = turnBetween(w.heading, view + w.toward);
        w.heading = (((w.heading + Math.sign(off) * Math.min(Math.abs(off), TOWARD_RATE * dt)) % 360) + 360) % 360;
        this.show(w);
      }
    }
    let pace = w.drive.forward * (w.ride === "walk" ? w.paceScale : 1);
    if (w.ride === "scooter") {
      const want = w.drive.forward;
      const rate = !want ? SCOOTER_COAST : want * w.speed < 0 || Math.abs(want) < Math.abs(w.speed) ? SCOOTER_BRAKE : SCOOTER_ACCEL;
      w.speed = approach(w.speed, want, rate * dt);
      pace = w.speed;
    } else if (w.ride === "car") {
      const want = w.drive.forward;
      const rate = !want ? CAR_COAST : want * w.speed < 0 || Math.abs(want) < Math.abs(w.speed) ? CAR_BRAKE : CAR_ACCEL;
      w.speed = approach(w.speed, want, rate * dt);
      pace = w.speed;
    } else if (w.ride === "mecha") {
      const want = w.drive.forward;
      const rate = !want ? (w.mechaAirborne ? CAR_COAST : MECHA_COAST) : want * w.speed < 0 || Math.abs(want) < Math.abs(w.speed) ? MECHA_BRAKE : MECHA_ACCEL;
      w.speed = approach(w.speed, want, rate * dt);
      pace = w.speed;
      if (w.drive.climb > 0) {
        if (!w.mechaAirborne) {
          w.mechaAirborne = true;
          w.alt = Math.max(w.alt, w.height);
        }
        w.climb = approach(w.climb, w.drive.climb, MECHA_CLIMB_ACCEL * dt);
        this.rise(w, w.climb * dt);
      } else if (w.mechaAirborne) {
        w.climb = approach(w.climb, w.drive.climb, MECHA_CLIMB_ACCEL * dt);
        if (w.climb) this.rise(w, w.climb * dt);
        const groundLevel = this.host.groundAt(w.at[0], w.at[1]) + GROUND_PAINT;
        if (w.drive.climb <= 0 && w.climb <= 0 && this.walkable(w, w.at)) this.landMecha(w, groundLevel);
      }
    } else if (w.ride === "fly") {
      w.speed = approach(w.speed, w.drive.forward, DRONE_ACCEL * dt);
      if (w.lift) {
        // Taking off: up to its height over the ground, slowing as it comes to it. Beside a roof
        // that stands higher (it took off by a wall), it is up already, at the roof.
        const want = this.host.groundAt(w.at[0], w.at[1]) + w.lift.above;
        const dz = want - w.alt;
        w.climb = Math.max(-DRONE_CLIMB, Math.min(DRONE_CLIMB, dz * 2));
        if (this.floorUnder(w.at) >= want - 0.02) {
          this.rise(w, 0);
          w.climb = 0;
          this.endLift(w);
        } else if (Math.abs(dz) <= Math.max(0.02, Math.abs(w.climb) * dt)) {
          this.rise(w, dz);
          w.climb = 0;
          this.endLift(w);
        } else this.rise(w, w.climb * dt);
      } else {
        w.climb = approach(w.climb, w.drive.climb, DRONE_ACCEL * dt);
        this.rise(w, w.climb * dt);
      }
      pace = w.speed;
    }
    if (!pace) return 0;
    const rad = (w.heading * Math.PI) / 180;
    const d = pace * dt;
    const next: Pt = [w.at[0] + Math.sin(rad) * d, w.at[1] + Math.cos(rad) * d];
    if (!this.passable(w, next)) {
      // Slide along the wall: try the two directions either side.
      for (const off of [35, -35, 70, -70]) {
        const r2 = ((w.heading + off) * Math.PI) / 180;
        const alt: Pt = [w.at[0] + Math.sin(r2) * d * 0.6, w.at[1] + Math.cos(r2) * d * 0.6];
        if (this.passable(w, alt)) {
          w.at = alt;
          return Math.abs(d) * 0.6;
        }
      }
      // Into a wall head on, a scooter or a drone stops dead.
      w.speed = 0;
      return 0;
    }
    w.at = next;
    return Math.abs(d);
  }

  /**
   * Steers by the stick for `dt` seconds (locomotion.ts): read against the camera, or locked on
   * against the line to the foe, so that up goes at it and a side held goes round it on a circle.
   */
  private driveStick(w: Walker, dt: number): number {
    const st = w.stick!;
    const view = this.host.viewYaw?.(w.name) ?? w.heading;
    const face = w.face ? this.exactBearing(w.at, w.face) : undefined;
    // Under mouse-look (`live`) the way follows the camera as it turns, so nothing is latched.
    const read = st.live ? view : latchView(w.latch, st.x, st.y, view);
    const asked = stickBearing(st.x, st.y, face ?? read, _asked);
    w.want = asked.bearing;
    w.motion.heading = w.heading;
    _ask.want = asked.bearing;
    _ask.speed = asked.amount * st.top * w.paceScale;
    _ask.face = face;
    const speed = stepMotion(w.motion, _ask, dt);
    w.heading = w.motion.heading;
    // The jump and the fall, over the ground where it stands (indoors it does not leave the floor).
    if (!w.indoor) {
      const ground = this.host.groundAt(w.at[0], w.at[1]) + GROUND_PAINT;
      if (stepJump(w.motion, dt, ground, w.jumpable, st.top)) w.figure.changedNow();
    }
    if (speed < 1e-4) return 0;
    // Written in place, into an array of its own: no new array a step.
    if (w.at !== w.own) {
      w.own[0] = w.at[0];
      w.own[1] = w.at[1];
      w.at = w.own;
    }
    const next = _next;
    next[0] = w.at[0] + w.motion.vx * dt;
    next[1] = w.at[1] + w.motion.vy * dt;
    if (w.face && asked.bearing !== undefined) keepCircle(w.at, next, w.face, next);
    if (!this.passable(w, next)) {
      // Along the wall: the step's part east, or north, whichever is free.
      const ny = next[1];
      next[1] = w.at[1];
      if (!this.passable(w, next)) {
        next[0] = w.at[0];
        next[1] = ny;
        if (!this.passable(w, next)) {
          w.motion.vx = 0;
          w.motion.vy = 0;
          return 0;
        }
      }
    }
    const d = Math.hypot(next[0] - w.at[0], next[1] - w.at[1]);
    w.at[0] = next[0];
    w.at[1] = next[1];
    return d;
  }

  private exactBearing(from: Pt, to: Pt): number | undefined {
    const dx = to[0] - from[0];
    const dy = to[1] - from[1];
    if (Math.hypot(dx, dy) < 0.3) return undefined;
    return ((((Math.atan2(dx, dy) * 180) / Math.PI) % 360) + 360) % 360;
  }

  /**
   * Its legs' way and speed in the figure's own frame (to its right, and ahead), smoothed, and how
   * they change, from where it was at the start of the frame: a push from the game (a dodge, a blow's
   * lunge) is not a step and is not counted.
   */
  private legs(w: Walker, x0: number, y0: number, dt: number): void {
    const L = w.local;
    if (dt <= 0) return;
    let vx = (w.at[0] - x0) / dt;
    let vy = (w.at[1] - y0) / dt;
    if (w.stick && w.ride === "walk") {
      // The steering's own velocity: the frame's step may be cut by a wall.
      const m = Math.hypot(vx, vy);
      const s = Math.hypot(w.motion.vx, w.motion.vy);
      if (s > 1e-4 && m > 1e-4) ((vx = (w.motion.vx / s) * m), (vy = (w.motion.vy / s) * m));
    }
    const r = (w.yaw * Math.PI) / 180;
    const ahead = vx * Math.sin(r) + vy * Math.cos(r);
    const right = vx * Math.cos(r) - vy * Math.sin(r);
    const k = Math.min(1, dt * 12);
    const nx = L.x + (right - L.x) * k;
    const nz = L.z + (ahead - L.z) * k;
    const ka = Math.min(1, dt * 8);
    L.ax += ((nx - L.x) / dt - L.ax) * ka;
    L.az += ((nz - L.z) / dt - L.az) * ka;
    L.x = Math.abs(nx) < 1e-3 ? 0 : nx;
    L.z = Math.abs(nz) < 1e-3 ? 0 : nz;
    if (Math.abs(L.ax) < 1e-3) L.ax = 0;
    if (Math.abs(L.az) < 1e-3) L.az = 0;
  }

  /** The figure turned to the way it is drawn facing. */
  private show(w: Walker): void {
    w.figure.setHeading(w.stick ? w.yaw : w.heading);
  }

  /** Whether a walker can go onto a point: on foot, scooter, car, or grounded Exo-Suit, free ground; flying, any point it clears. */
  private passable(w: Walker, p: Pt): boolean {
    return w.ride === "fly" || (w.ride === "mecha" && w.mechaAirborne) ? this.floorUnder(p) <= w.alt + 0.05 : this.walkable(w, p);
  }

  /**
   * The lowest the drone's skids may be over a point, metres above sea level: clear of the ground
   * and of every roof within the reach of its rotors.
   */
  private floorUnder(p: Pt): number {
    const roof = this.host.roofs()?.near(p, DRONE_REACH);
    return Math.max(this.host.groundAt(p[0], p[1]), roof ?? -Infinity) + DRONE_CLEAR;
  }

  /** The mecha touches down if it is within 0.18 m of `groundLevel`; true if it did. */
  private landMecha(w: Walker, groundLevel: number): boolean {
    if (w.alt <= groundLevel + 0.18) {
      w.mechaAirborne = false;
      w.alt = groundLevel;
      w.climb = 0;
      return true;
    }
    return false;
  }

  /** Raises the drone by `dz` metres (negative: lowers it), between what is under it and the ceiling. */
  private rise(w: Walker, dz: number): void {
    const floor = this.floorUnder(w.at);
    const ceiling = this.host.groundAt(w.at[0], w.at[1]) + DRONE_CEILING;
    const alt = Math.min(Math.max(floor, ceiling), Math.max(floor, w.alt + dz));
    // Held at the floor or the ceiling, it stops climbing or coming down.
    if ((alt === floor && w.climb < 0) || (alt <= ceiling && w.alt + dz > ceiling && w.climb > 0)) w.climb = 0;
    w.alt = alt;
  }

  /**
   * A flight the drone makes by itself for `dt` seconds: up or down to its height first, then
   * straight across, slowing as it comes in. Returns the metres it went over the ground.
   */
  private flyOn(w: Walker, dt: number): number {
    const f = w.flight!;
    if (f.above !== undefined) f.alt = Math.max(this.floorUnder(w.at), this.host.groundAt(w.at[0], w.at[1]) + f.above);
    const dz = f.alt - w.alt;
    w.climb = Math.max(-DRONE_CLIMB, Math.min(DRONE_CLIMB, dz * 2));
    const before = w.alt;
    // Close to its height it comes to it exactly, rather than ever more slowly.
    const there = Math.abs(dz) <= Math.max(0.02, Math.abs(w.climb) * dt);
    this.rise(w, there ? dz : w.climb * dt);
    // Held under its height by a roof or the ceiling, it goes on from where it is.
    const held = dt > 0 && Math.abs(dz) > 1e-3 && Math.abs(w.alt - before) < 1e-4;
    const level = Math.abs(f.alt - w.alt) < 1 || held;
    if (!f.to) {
      w.speed = 0;
      if (Math.abs(f.alt - w.alt) < 0.03 || held) this.finishFlight(w, true);
      return 0;
    }
    // A roof on the way that came in after the flight was planned (a landmark's model) raises it.
    const roof = this.host.roofs()?.along(w.at, f.to);
    if (roof !== undefined && roof + CRUISE_OVER > f.alt) {
      const ceiling = Math.min(this.host.groundAt(w.at[0], w.at[1]), this.host.groundAt(f.to[0], f.to[1])) + DRONE_CEILING;
      f.alt = Math.max(f.alt, Math.min(ceiling, roof + CRUISE_OVER));
    }
    if (!level) return 0;
    const dx = f.to[0] - w.at[0];
    const dy = f.to[1] - w.at[1];
    const d = Math.hypot(dx, dy);
    if (d < 0.3) {
      w.speed = 0;
      if (f.land && w.ride === "mecha" && this.walkable(w, w.at)) {
        const groundLevel = this.host.groundAt(w.at[0], w.at[1]) + GROUND_PAINT;
        if (this.landMecha(w, groundLevel)) {
          this.finishFlight(w, true);
          return 0;
        }
        w.climb = -MECHA_CLIMB;
        this.rise(w, w.climb * dt);
        if (this.landMecha(w, groundLevel)) this.finishFlight(w, true);
        return 0;
      }
      w.climb = 0;
      this.finishFlight(w, true);
      return 0;
    }
    this.faceTowards(w, (Math.atan2(dx, dy) * 180) / Math.PI, dt, f.speed);
    w.speed = approach(w.speed, Math.min(f.speed, d * 1.2 + 0.5), DRONE_ACCEL * dt);
    const step = Math.min(d, w.speed * dt);
    const next: Pt = [w.at[0] + (dx / d) * step, w.at[1] + (dy / d) * step];
    if (!this.passable(w, next)) {
      w.speed = 0;
      this.finishFlight(w, false, "something stands in the way higher than it can fly");
      return 0;
    }
    w.at = next;
    f.metres += step;
    return step;
  }

  private finishFlight(w: Walker, arrived: boolean, reason?: string): void {
    const f = w.flight;
    if (!f) return;
    w.flight = undefined;
    w.climb = 0;
    f.resolve?.({ arrived, reason, metres: Math.round(f.metres), seconds: Math.round((this.now - f.startedAt) / 100) / 10 });
  }

  /** Whether a walker steered by hand may step onto a point: free ground out of doors, the floor indoors. */
  private walkable(w: Walker, p: Pt): boolean {
    if (w.indoor) return this.host.insideFloor(w.indoor.building, w.indoor.floor, p);
    const map = this.host.walkMap();
    if (!map) return true;
    const box = this.local?.box;
    const margin = 30;
    if (!box || p[0] < box[0] + margin || p[1] < box[1] + margin || p[0] > box[2] - margin || p[1] > box[3] - margin) {
      const half = LOCAL_BOX / 2;
      const b: [number, number, number, number] = [p[0] - half, p[1] - half, p[0] + half, p[1] + half];
      this.local = { grid: map.grid(b, 1), box: b };
    }
    const g = this.local!.grid;
    const [c, r] = cellOf(g, p);
    if (c < 0 || r < 0 || c >= g.cols || r >= g.rows) return false;
    return g.cost[r * g.cols + c]! !== Infinity;
  }

  private faceTowards(w: Walker, target: number, dt: number, speed: number): void {
    const diff = ((target - w.heading + 540) % 360) - 180;
    // A walker sped up turns faster too, so it never cuts a corner wide.
    const max = TURN_RATE * dt * Math.max(1, speed / WALK_SPEED);
    w.heading = (w.heading + Math.max(-max, Math.min(max, diff)) + 360) % 360;
    this.show(w);
  }

  private finish(w: Walker, arrived: boolean, reason?: string): void {
    const walk = w.walk;
    if (!walk) return;
    w.walk = undefined;
    walk.resolve({ arrived, reason, metres: Math.round(walk.metres), seconds: Math.round((this.now - walk.startedAt) / 100) / 10 });
  }

  private cancel(w: Walker, reason: string): void {
    if (w.walk) this.finish(w, false, reason);
    if (w.flight) this.finishFlight(w, false, reason);
  }

  /** Puts the figure where the walker is: on the ground, or on the floor it is on; flying, the drone where it flies. */
  private place(w: Walker): void {
    const inside = w.indoor ? this.host.floorTop(w.indoor.building, w.indoor.floor) : undefined;
    // Out of doors the feet stand on the paint of paths and streets, which lies a little over the ground.
    w.groundRef = this.host.groundAt(w.at[0], w.at[1]);
    w.height = inside ?? w.groundRef + GROUND_PAINT;
    // In a jump the feet are where the jump has them; on the ground the jump starts from the ground.
    if (w.stick && w.ride === "walk" && inside === undefined && w.motion.air) w.height = Math.max(w.height, w.motion.y);
    else if (!w.motion.air) w.motion.y = w.height;
    w.figure.root.position.set(w.at[0], w.height, -w.at[1]);
    this.show(w);
    if (w.ride === "fly" && w.drone) {
      w.height = w.alt;
      w.drone.root.position.set(w.at[0], w.alt, -w.at[1]);
      w.drone.root.rotation.y = (-w.heading * Math.PI) / 180;
    } else if (w.ride === "car" && w.carMount) {
      w.carMount.group.position.set(w.at[0], w.height, -w.at[1]);
      w.carMount.group.rotation.y = (-w.heading * Math.PI) / 180;
    } else if (w.ride === "mecha") {
      if (w.mechaAirborne) w.height = w.alt;
      if (w.mechaMount) {
        w.mechaMount.group.position.set(w.at[0], w.height, -w.at[1]);
        w.mechaMount.group.rotation.y = (-w.heading * Math.PI) / 180;
      }
    }
    const over =
      w.ride === "fly"
        ? -1.4
        : w.ride === "scooter"
          ? DECK
          : w.ride === "car"
            ? w.carKind === "bus"
              ? 1.1
              : 0.25
            : w.ride === "mecha"
              ? 0.65
              : 0;
    for (const [label, up] of [
      [w.nameLabel, 2.25],
      [w.sayLabel, 2.9],
    ] as const) {
      label.x = w.at[0];
      label.y = w.height + up + over;
      label.z = -w.at[1];
    }
  }
}

const _asked: { bearing?: number; amount: number } = { amount: 0 };
const _ask: { want?: number; speed: number; face?: number } = { speed: 0 };
const _next: Pt = [0, 0];

/** `v` moved towards `to` by at most `step`. */
function approach(v: number, to: number, step: number): number {
  return v < to ? Math.min(to, v + step) : Math.max(to, v - step);
}
