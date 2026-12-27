// The 3D campus: an orthographic "architectural model" view of University buildings on a base of
// OpenStreetMap context, with a cut-away floor view for the selected building.
import {
  AmbientLight,
  BufferGeometry,
  DoubleSide,
  CanvasTexture,
  Color,
  DirectionalLight,
  EdgesGeometry,
  Float32BufferAttribute,
  Fog,
  Group,
  HalfFloatType,
  HemisphereLight,
  IcosahedronGeometry,
  InstancedMesh,
  LineBasicMaterial,
  LineLoop,
  LineSegments,
  MOUSE,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Object3D,
  OrthographicCamera,
  PCFShadowMap,
  PerspectiveCamera,
  Plane,
  Quaternion,
  PlaneGeometry,
  Raycaster,
  RepeatWrapping,
  SRGBColorSpace,
  Scene,
  SphereGeometry,
  CylinderGeometry,
  UnsignedByteType,
  Vector2,
  Vector3,
  WebGLRenderTarget,
  WebGLRenderer,
  type Material,
  type MeshStandardMaterial,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { Building, Campus, CampusData, ContextData, FlatRing, Floor, FloorPlans, Room, SpaceKind, SpaceType } from "../shared/types.ts";
import { drawnContext } from "../shared/types.ts";
import { decodeRing, interiorPoint, pointInRing } from "../shared/geo.ts";
import { groundLevel, massing, roofRims, withoutStrips } from "../shared/massing.ts";
import { MeshBuilder, drape, levelSlope, ringsBounds, type FacadeSpec } from "./geometry.ts";
import { SEA_PLANE, Terrain } from "./terrain.ts";
import { WALL_HEIGHT, buildInterior, disposeGroup, inset } from "./interior.ts";
import { LabelLayer, type LabelSpec } from "./labels.ts";
import type { GameWorld } from "./game.ts";
import { GROUND_PAINT, WalkerWorld } from "./walkers.ts";
import { VenueAvatars } from "./venueAvatars.ts";
import { buildPlacementGhost, disposeBoothGroup } from "./boothBuild.ts";
import { bindVenueScene, sendPose } from "../app/venue.ts";
import type { Appearance } from "../shared/appearance.ts";
import { WalkMap } from "../shared/walkmap.ts";
import { RoofMap, type RoofGrid, type RoofShape } from "../shared/roofmap.ts";
import { roofGrid } from "./roofgrid.ts";
import type { Ride } from "./rides.ts";
import { towardsAhead } from "../shared/walkerLook.ts";
import { LANE_DODGE, LANE_DODGE_UPRIGHT, bandPitch, clearOf, dodgeLane, frameFight, keepClear, type FightFrame, type FightShot } from "../shared/fightCamera.ts";
import { floorRings } from "../shared/indoor.ts";
import { DAY, NIGHT, ROOM_COLOURS, lerpColour, mixPalette, type Palette } from "./palette.ts";
import { StreetLook, type StreetState } from "./street/look.ts";
import { streetTier } from "./street/tier.ts";
import { PART, STYLE, STYLES, buildingSeed, cityStoreys, facadeCode, facadeStyle } from "./street/rules.ts";
import { GROUND, RAIL_WIDTH, ROAD_EDGE_WIDTH, ROAD_WIDTH, type GroundKind } from "./street/roads.ts";
import type { TreeSpec } from "./street/crowns.ts";
import { LANDMARKS, MEASURED } from "../app/landmarks.ts";
import { Landmark, standHeights, type Cover, type LandmarkForm, type MassingStyle } from "./landmarks.ts";
import { SHADOW_ONLY_LAYER } from "./layers.ts";

export interface Selection {
  building?: string;
  /** Floor index (Floor.i). */
  floor?: number;
  room?: string;
}

export type Pick = { type: "building"; id: string } | { type: "room"; code: string } | null;

/** How the scene is seen: the model from above, from behind a walker, or through its eyes. */
export type WalkerView = "map" | "follow" | "eyes";

/** A pin for a room that is known as a point but has no published outline. */
export interface PinSpec {
  /** [east, north] in metres. */
  at: [number, number];
  text: string;
  title?: string;
}

/** How many buildings wear the walker views' facades: the University's, and the city's mesh round them. */
export interface FacadeCount {
  university: number;
  city: number;
}

/** How much of the ground wears the walker views' surfaces: its meshes and its layers of paint, and whether there is water. */
export interface GroundCount {
  surfaces: number;
  water: boolean;
}

/** The walker views' trees: how many are planted, and how many cards of leaves are drawn round the camera. */
export interface TreeCount {
  street: number;
  cards: number;
}

/** Weather as the scene draws it, each 0-1. */
export interface SceneWeather {
  cloud: number;
  wet: number;
  fog: number;
}

/**
 * The bird's-eye view over the walker for the Street Walk menu's map: degrees it looks down, metres
 * from the camera to the point it looks at (at first, nearest and furthest), and ms to glide up or down.
 */
const AERIAL = { elevation: 58, distance: 320, near: 70, far: 900, glide: 650, fog: 0.2 };
/** The route ribbon on the Street Walk menu's map: metres across, and metres over the ground. */
const ROUTE_WIDTH = 2.2;
const ROUTE_LIFT = 0.45;
/** The middle of the shadow map over the three central campuses, in scene coordinates. */
const CENTRAL_SHADOW = new Vector3(130, 0, 500);
/** A camera move longer than this, in metres, goes to another area of the map and jumps. */
const JUMP_DISTANCE = 5000;

/**
 * Whether a campus gets a shadow map of its own, 1.6 km across round its middle, in place of the one
 * over the three central campuses: when it stands in an area of the map of its own (its own patch of
 * surroundings, which the central map may not reach), or far from the central campuses. `centre` is in
 * scene coordinates.
 */
export function ownShadow(centre: Vector3, ownArea: boolean): boolean {
  return ownArea || centre.distanceTo(CENTRAL_SHADOW) > JUMP_DISTANCE;
}

/**
 * The campus whose shadow map is drawn when no floor is open: that of the open building, if one is
 * open and on the map (a school in the Buildings form frames its buildings, which have no floors, under
 * their campus's map), which need not be the campus last shown (a building opened by search or a link
 * from another campus); otherwise `shown`, the campus last shown. Centres are in scene coordinates.
 */
export function shadowCampus(
  building: Building | undefined,
  campuses: readonly Campus[],
  shown: { centre: Vector3; ownArea: boolean },
): { centre: Vector3; ownArea: boolean } {
  const c = building && !building.offMap ? campuses.find((k) => k.id === building.campus) : undefined;
  return c?.onMap ? { centre: new Vector3(c.center[0], 0, -c.center[1]), ownArea: !!c.area } : shown;
}

/** The lowest the sun is drawn, degrees; a real sun lower than this casts shadows off the map. */
const SUN_MIN_ELEVATION = 10;
/**
 * The walker views' camera, vertical degrees and metres to its near plane. Through the eyes it sees
 * wider and nearer, as a person does; from behind it keeps the frame it had.
 */
const EYES_FOV = 64;
const EYES_NEAR = 0.2;
const FOLLOW_FOV = 55;
const FOLLOW_NEAR = 0.3;
/** Metres at most the view from behind falls back from its place as the walker goes on: what a car at 15 m/s left it. */
const FOLLOW_LAG = 2.2;
/** Where the view from behind starts, for each way of getting about: degrees up, and metres back. */
const FOLLOW: Record<Ride, { yaw: number; elevation: number; distance: number }> = {
  walk: { yaw: 0, elevation: 16, distance: 7.5 },
  scooter: { yaw: 0, elevation: 14, distance: 8.5 },
  car: { yaw: 0, elevation: 14, distance: 9.2 },
  mecha: { yaw: 0, elevation: 15, distance: 8.2 },
  fly: { yaw: 0, elevation: 14, distance: 5 },
};
/** The fight's camera: degrees it stands off the line from the foe through the walker, metres back it goes at most, and ms after a turn of the view by hand before it frames a foe not locked on to again. */
const FIGHT_OFFSET = 6;
/**
 * Seconds before a charging foe passes the walker that the fight's camera starts round to where the
 * charge will end, and how quickly it comes (as FIGHT's easing rates): it is there as the foe stops.
 */
const FIGHT_CHARGE_LEAD = 0.3;
// Upright on a phone the camera stands nearer the charge's line (LANE_DODGE_UPRIGHT): it waits until the foe is nearly by.
const FIGHT_CHARGE_LEAD_UPRIGHT = 0.15;
const FIGHT_CHARGE_RATE = 6;
const FIGHT_REACH = 26;
const FIGHT_HANDS_OFF = 2500;
/**
 * Metres the fight's camera keeps clear of a foe's body, at least; metres back from the walker it
 * stands while a foe charges (out of the way of the charge's end, which runs past the walker); and
 * degrees it may turn off the line from the foe to find open ground behind the walker, where a
 * wall would bring it in close.
 */
const FIGHT_CLEAR = 3.5;
/**
 * However the camera got where it is in a fight, metres it keeps at the least past the foe's drawn
 * edge (its middle out to FightFocus.body, the boss's skirt and arms), and over the ground from the
 * walker: the nearest a wall brings it in (1.2 m along the camera's slope).
 */
const FIGHT_INSIDE = 1;
const FIGHT_NEAR = 1.1;
const FIGHT_LANE_REACH = 11;
// Upright on a phone the camera stands less far off a charge's line (LANE_DODGE_UPRIGHT), so it goes further back instead.
const FIGHT_LANE_REACH_UPRIGHT = 16;
const FIGHT_WALL_TURN = [15, 30, 40] as const;
/** Metres the camera goes to the right while the walker strikes (over its shoulder), and the share of its distance it comes in as the boss changes phase. */
const SHOULDER = 1.35;
const FIGHT_PUSH_IN = 0.14;
// Upright on a phone the boss already fills the picture: in less, so that the walker stays in it.
const FIGHT_PUSH_IN_UPRIGHT = 0.08;
/** Degrees the fight's camera sees wider, upright on a phone and otherwise. */
const FIGHT_WIDEN_UPRIGHT = 10;
const FIGHT_WIDEN = 3;
/**
 * Metres at most the fight's camera rises when a wall behind the walker brings it in: enough to see
 * over the walker's shoulder to its foe, never so much that it looks straight down on it.
 */
const FIGHT_WALL_RISE = 2.2;
/**
 * The clear band the fight's camera frames in, shares of the picture's height from its top: the
 * top of it, the lowest the walker's feet go, the lowest the foe's go. Upright on a phone, the
 * boss's bar and the vitals take the top quarter, the stick and the buttons the foot, with the
 * walker between them.
 */
const FIGHT_BAND = [0.09, 0.76, 0.76] as const;
const FIGHT_BAND_UPRIGHT = [0.25, 0.86, 0.64] as const;
/** Degrees the view turns for each pixel the mouse moves under mouse-look; ms of rest before a vehicle's view comes back. */
const MOUSE_LOOK = { yaw: 0.15, pitch: 0.12, rest: 1000 } as const;
/** What steers itself, with A and D: the mouse only looks round from it. */
const isVehicle = (ride: Ride): boolean => ride === "scooter" || ride === "car" || ride === "fly";
/** Degrees the view through the eyes looks down at first: the drone's camera, more. */
const EYES_PITCH: Record<Ride, number> = { walk: -4, scooter: -4, car: -3, mecha: -5, fly: -14 };
/** Milliseconds at least between taking one landmark's roofs and the next's (roofMap). */
const GRID_GAP = 30;
/** Crowns of deciduous trees in April and May, in winter, and in early spring. */
const AUTUMN_LEAVES = 0xd38b3c;
const BARE_BRANCHES = 0x9a8a76;
const SPRING_LEAVES = 0xaed27f;

/** A palette under weather: cloud greys the sky and dims the sun, rain darkens the ground and streets. */
function weathered(p: Palette, w: SceneWeather | undefined, night: number): Palette {
  if (!w) return p;
  const overcast = lerpColour(0xc2c9cf, 0x17202a, night);
  const sky = (x: number) => lerpColour(x, overcast, 0.75 * Math.max(w.cloud, w.fog));
  const wet = (x: number) => lerpColour(x, 0x000000, 0.1 * w.wet);
  return {
    ...p,
    sky: sky(p.sky),
    fog: sky(p.fog),
    ground: wet(p.ground),
    road: Object.fromEntries(Object.entries(p.road).map(([k, v]) => [k, wet(v)])) as Palette["road"],
    roadEdge: wet(p.roadEdge),
    sunIntensity: p.sunIntensity * (1 - 0.6 * w.cloud),
    ambientIntensity: p.ambientIntensity * (1 + 0.15 * w.cloud),
  };
}

export interface SceneOptions {
  /** Lower-cost rendering for phones: no shadows, lower pixel ratio. */
  lite?: boolean;
  /** Text for building labels. */
  buildingLabel: (b: Building) => { text: string; sub?: string; title?: string };
  roomLabel: (r: Room) => { text: string; title?: string };
  /** Accessible name of the sign on a stair, lift or toilet. */
  signTitle?: (type: SpaceType) => string;
}

interface Tween {
  start: number;
  duration: number;
  step: (k: number) => void;
  done?: () => void;
}

const VIEW_HEIGHT = 1000; // metres visible vertically at zoom 1
const CAMERA_DISTANCE = 3200;
const ROAD_Y = { path: 0.12, steps: 0.12, service: 0.14, street: 0.16, major: 0.18, motorway: 0.2 } as const;
const AREA_Y = { park: 0.02, grass: 0.04, wood: 0.06, pitch: 0.08, water: 0.1 } as const;
/** Street edges lie under every carriageway and path, so that a junction stays clean. */
const ROAD_EDGE_Y = 0.11;
const RAIL_Y = 0.11;
/**
 * The order the walker views draw the ground in (street/ground.ts), between the buildings' depth
 * drawn first (renderOrder -1) and everything else (0): the paint, top layer first; then the ground
 * under it where no paint covers it, after its own depth on a graphics card, before the paint elsewhere.
 */
const PAINT_ORDER = -0.5;
const GROUND_ORDER_AFTER = -0.3;
const GROUND_ORDER_BEFORE = -0.9;
const SLAB = 0.35;
const ROOM_HEIGHT = 1.5;
/** Metres between window centres on University buildings. A drawing convention, like the storey height. */
const WINDOW_BAY = 3.2;
/** Walls are a step darker than the building colour so that terraces and setbacks read. Roofs have a material of their own. */
const ROOF_TINT = [1, 1, 1] as const;
const WALL_TINT = [0.96, 0.95, 0.93] as const;
/** Metres. A parapet round every roof that stands in the open: drawn by rule, like the windows. */
const RIM_HEIGHT = 0.9;
const RIM_TINT = [1.03, 1.03, 1.02] as const;
/** The ground storey is a tone darker than the storeys above it, as a base for the building to stand on. */
const PLINTH_TINT = [0.86, 0.85, 0.83] as const;
/** Metres. A room that can be selected is walled on its outline; this is how thick the walls are drawn. */
const ROOM_WALL = 0.22;
/**
 * The unnamed shapes of a floor plan are walled too, lower than the rooms that can be selected and
 * with walls of no thickness, round a floor a little above the slab. Heights in metres.
 */
const PLAN_WALL = 1.1;
const PLAN_FLOOR = 0.03;
const ROOM_HEIGHT_SELECTED = 3.0;
/**
 * In building view the open floor keeps its outer walls, cut at the height of the rooms so that
 * the lower part of the windows shows; metres high and thick. Drawn by rule, like the windows.
 */
const CUT_WALL = 1.5;
const CUT_WALL_THICKNESS = 0.3;
/** Share of the screen's width and height the open floor is framed to fill, beside the panels. */
const FLOOR_FILL = { wide: [0.56, 0.66], narrow: [0.84, 0.48] } as const;
/** How much of the ground shows over an open floor below it: the floor is seen through the ground. */
const GROUND_VEIL = 0.45;
/** How far the ground must rise above the open floor's slab, metres, for it to be drawn see-through over the floor. */
const HILL_COVER = 0.5;
/** The panes of the windows drawn on University building walls (makeWindowTexture), and of a landmark's light form. */
const WINDOW_PANE = "#93a3ab";
/**
 * The map draws a landmark (landmarks.ts) in place of its block where a metre of ground takes this
 * many pixels or more, about where its windows and pinnacles start to show. Further out the block is
 * drawn as before, and the landmark is not made at all until the camera first comes this near.
 */
const LANDMARK_PIXELS = 1.5;
/**
 * The same for a measured massing (landmarks/MASSING.md): nearer, where its storeys start to show
 * (a 3.2 m bay is 13 pixels wide). It has no details to show further out, fewer are drawn at once,
 * and on a screen 1440 by 900 the map's views of the whole campus and of its east (500 m across)
 * stay as they were. On a screen 1,440 pixels tall or more the 500 m view is near enough.
 */
const MEASURED_PIXELS = 4;
/** Metres from a walker view's camera within which a landmark is drawn in place of its block. */
const LANDMARK_REACH = 600;
/** The layer a block goes to while a landmark stands in its place: no camera draws it, and a click still finds it. */
const HIDDEN_LAYER = 1;

const easeInOut = (k: number) => (k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2);

/**
 * A room on the open floor, one unit high: walls on its outline round a floor that is in the
 * mesh's second material group, so that the two can take colours of their own.
 */
function roomShell(r: Room): BufferGeometry {
  const mb = new MeshBuilder();
  const inner = inset(decodeRing(r.poly), ROOM_WALL);
  if (inner) {
    const hole = inner.flatMap(([x, y]) => [Math.round(x * 10), Math.round(y * 10)]);
    mb.extrude([r.poly, hole], 0, 1);
    mb.flat(hole, 0.02, undefined, true);
  } else {
    // An outline too narrow or too ragged to wall is a solid block with a top in the floor's colour.
    mb.extrude([r.poly], 0, 1, undefined, undefined, true, { roofGroup: true });
  }
  return mb.build();
}

/** Deterministic pseudo-random generator so decorative scatter is identical on every load. */
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The middle of a flat ring's points, metres east and north. */
function ringMiddle(ring: FlatRing): [number, number] {
  let x = 0;
  let y = 0;
  const n = ring.length >> 1;
  for (let i = 0; i + 1 < ring.length; i += 2) {
    x += ring[i]!;
    y += ring[i + 1]!;
  }
  return [x / n / 10, y / n / 10];
}

/**
 * How the walker views draw a University building's walls (street/facade.ts): storeys a floor high,
 * as the map draws them, and bays WINDOW_BAY wide, or half that for a curtain wall's mullions.
 */
function universityFacade(b: Building, floorHeight: number, base: number): FacadeSpec {
  const seed = buildingSeed(b.center[0], b.center[1]);
  const style = facadeStyle(seed, { university: true, height: b.height, pitched: false });
  return {
    code: facadeCode(style, seed),
    storey: floorHeight,
    ground: floorHeight,
    top: 1e4,
    base,
    anchor: b.center,
    bay: style === STYLE.glass ? WINDOW_BAY / 2 : WINDOW_BAY,
    cap: PART.roof,
  };
}

/** An unnamed shape on the open floor, as published and in metres, with its type and a point inside it. */
interface PlanSpace {
  flat: FlatRing[];
  rings: [number, number][][];
  type: SpaceType;
  at: [number, number];
}

export class CampusScene {
  onPick?: (pick: Pick) => void;
  onHover?: (pick: Pick) => void;
  /**
   * An unnamed space on the open floor under the mouse, or tapped, with the page coordinates of
   * the pointer; null when there is none. Such a space is never selected.
   */
  onSpace?: (space: { type: SpaceType; x: number; y: number } | null) => void;

  private renderer: WebGLRenderer;
  private scene = new Scene();
  private camera: OrthographicCamera;
  private controls: OrbitControls;
  private hemi: HemisphereLight;
  private ambient: AmbientLight;
  private sun: DirectionalLight;
  private labels: LabelLayer;
  private container: HTMLElement;
  private opts: SceneOptions;

  private ground: Mesh;
  /** The map's material for the ground plane and the terrain's meshes. */
  private groundMaterial: MeshLambertMaterial;
  /** The map's paint on the ground (areas, roads, railways), each with what it is and how high the map lays it. */
  private groundLayers: Mesh[] = [];
  private contextGroup = new Group();
  private uniGroup = new Group();
  private detailGroup = new Group();
  private contextMaterials: { mat: MeshLambertMaterial; key: (p: Palette) => number }[] = [];
  /** The surrounding buildings, one mesh, and the map's material for it. */
  private cityBuildings?: { mesh: Mesh; map: MeshLambertMaterial };
  /**
   * The walker views' facades (street/facade.ts), made with the first walker view: one for the
   * city round the campus, one for each University building (for its tint), and two for the open
   * building's walls below the cut and round the open floor.
   */
  private streetMaterials = new Map<string, MeshStandardMaterial>();
  private cityMaterial?: MeshStandardMaterial;
  private openMaterials?: { below: MeshStandardMaterial; cut: MeshStandardMaterial };
  private trees?: Group;
  /** The map's trees as the walker views draw them again (street/trees.ts), and the ones they last planted. */
  private treeSpecs: TreeSpec[] = [];
  private treesPlanted?: TreeSpec[];
  private wallTexture: CanvasTexture;
  private glowTexture: CanvasTexture;

  private campus?: CampusData;
  private buildings = new Map<string, Building>();
  private roomsByBuilding = new Map<string, Room[]>();
  private roomsByCode = new Map<string, Room>();
  private buildingMeshes = new Map<string, Mesh>();
  private buildingEdges = new Map<string, LineSegments>();
  /** The landmarks, drawn in place of their buildings' blocks where the camera is near (landmarks.ts). */
  private landmarks: Landmark[] = [];
  /** The landmark that stands in place of a building's block, by building id. */
  private landmarkBlocks = new Map<string, Landmark>();
  /** Whether a walker view may draw a landmark's full form: on the full tier only (street/tier.ts). */
  private landmarkFull = false;
  private needsLandmarks = true;
  private roomMeshes = new Map<string, Mesh>();
  private plans = new Map<string, FloorPlans>();
  private planObjects: (Mesh | LineSegments)[] = [];
  private terrain?: Terrain;
  private terrainMeshes: Mesh[] = [];
  /** Where each University building stands on the ground, by id. */
  private bases = new Map<string, { base: number; low: number; high: number }>();
  /** Floor outlines without their strips (see withoutStrips), by the outline they were made from. */
  private cleanOutlines = new WeakMap<object, FlatRing[][]>();
  private lastContext?: ContextData;
  /**
   * Heights of the surrounding buildings' vertices as built, and of the ground under each, so
   * that they can sink to their footprints where they stand.
   */
  /** The unnamed shapes on the open floor; largest first. */
  private planSpaces: PlanSpace[] = [];
  /** The shape under the pin, outlined: the room the pin stands for, as the campus map draws it. */
  private pinShape?: SpaceType;
  /** The space last reported to `onSpace`. */
  private spaceShown?: SpaceType;
  private selectedOutline?: LineLoop;
  private interior?: Group;
  private pin?: PinSpec;
  private pinGroup = new Group();

  private palette: Palette = DAY;
  private night = 0;
  private sunDirection?: { azimuth: number; elevation: number };
  private weather?: SceneWeather;
  private month = 0;
  private deciduousMaterial?: MeshLambertMaterial;
  private selection: Selection = {};
  private hovered: Pick = null;
  private busy = new Map<string, number>();
  private badges = new Map<string, number>();

  private tweens: Tween[] = [];
  private needsRender = true;
  private needsLabels = true;
  private needsShadow = true;
  private raf = 0;
  private readonly basicTier: boolean;
  private gpuFence: WebGLSync | null = null;
  private gpuFenceAt = 0;
  private gpuReadyAt = 0;
  private width = 1;
  private height = 1;
  private raycaster = new Raycaster();
  private pointerDown?: { x: number; y: number; t: number };
  private disposed = false;

  /** The walkers on the map (walkers.ts). */
  readonly walkers: WalkerWorld;
  /** Remote Campus Venue participants (venueAvatars.ts). */
  readonly venueAvatars: VenueAvatars;
  /**
   * Study Quest's world, played with a walker (game.ts): made up, and off until the visitor starts
   * it. Its code comes in a chunk of its own and it is made the first time a game is asked for
   * (withGame), so that a visitor who never plays builds none of it.
   */
  game?: GameWorld;
  /** Where the game's marks over the picture go (gameOverlay.ts). */
  private gameOverlayParent?: HTMLElement;
  /** Floor outlines in metres, by building and floor, for walkers steered by hand indoors. */
  private floorRingCache = new Map<string, [number, number][][][]>();
  private walkMapCache?: WalkMap;
  /** How high the buildings reach, for a drone a walker flies; built when first wanted after the data changes. */
  private roofMapCache?: RoofMap;
  /** The roofs of each landmark's model as drawn, once a form of it has been made; null when it has no faces. */
  private landmarkGrids = new Map<Landmark, RoofGrid | null>();
  /** Each University building's blocks on its footing, for the roof map: its roofs as estimated. */
  private uniRoofs?: Map<string, RoofShape[]>;
  /** The surrounding buildings in the roof map. */
  private contextRoofs?: RoofShape[];
  /** The camera of the walker views: behind a walker, or at its eyes. */
  private persp = new PerspectiveCamera(FOLLOW_FOV, 1, FOLLOW_NEAR, 6000);
  /** The walker views' sky, light and effects (street/look.ts); off on the map. */
  private street: StreetLook;
  private view: WalkerView = "map";
  private viewWalker?: string;
  /** Degrees and metres, set by dragging and the wheel in the walker views. */
  private follow = { yaw: 0, elevation: 16, distance: 7.5 };
  private eyes = { yaw: 0, pitch: -4 };
  /** How the walker the view follows gets about, when the view last set its distance for it. */
  private viewRide?: Ride;
  private drag?: { x: number; y: number; moved: boolean };
  private lastFrame = 0;
  /** The walkers' labelsVersion the labels were last built for; a new world starts at 0, with none. */
  private walkerLabelsVersion = 0;
  private gameLabelsVersion = 0;
  private venueLabelsVersion = 0;
  /** A click in a walker view: on a University building, or on the ground at a point. */
  onWalkPick?: (pick: { building?: string; at?: [number, number] }) => void;

  /** A click on a remote/demo social avatar or stationary organization booth. */
  onSocialPick?: (entityId: string) => void;
  /** Pointer hover over ground during interactive map placement. */
  onPlacementHover?: (at: [number, number] | undefined) => void;
  /** Pointer click over ground during interactive map placement. Return true if handled. */
  onPlacementClick?: (at: [number, number]) => boolean;
  private placementGhost?: { group: Group; sig: string };
  /** A click with the mouse in a walker view while the game is on. */
  onGameClick?: (action: "strike" | "heavy") => void;

  constructor(container: HTMLElement, labelRoot: HTMLElement, opts: SceneOptions) {
    this.container = container;
    this.opts = opts;
    this.labels = new LabelLayer(labelRoot);

    // The stencil lets a hidden walker's shape show through what stands in front of it (figure.ts).
    // Where the walker views can afford it, the renderer keeps a half-float picture for them; on
    // the map it is never used, and the map is drawn straight to the screen as ever (street/tier.ts).
    const tier = streetTier(!!opts.lite);
    this.basicTier = tier === "basic";
    this.renderer = new WebGLRenderer({
      antialias: true,
      powerPreference: "high-performance",
      preserveDrawingBuffer: false,
      stencil: true,
      outputBufferType: tier === "full" ? HalfFloatType : UnsignedByteType,
    });
    this.renderer.outputColorSpace = SRGBColorSpace;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, opts.lite ? 1.5 : 2));
    this.renderer.shadowMap.enabled = !opts.lite;
    this.renderer.shadowMap.type = PCFShadowMap;
    this.renderer.shadowMap.autoUpdate = false;
    container.appendChild(this.renderer.domElement);
    // The accessible name is set by the host from the locale file.
    this.renderer.domElement.setAttribute("role", "img");

    this.camera = new OrthographicCamera(-500, 500, 500, -500, 10, 9000);
    this.camera.position.set(700, 2300, 2100);
    this.camera.zoom = 0.72;

    this.controls = new OrbitControls(this.camera, this.renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.12;
    this.controls.minZoom = 0.2;
    this.controls.maxZoom = 60;
    this.controls.minPolarAngle = (12 * Math.PI) / 180;
    this.controls.maxPolarAngle = (78 * Math.PI) / 180;
    this.controls.zoomToCursor = true;
    this.controls.screenSpacePanning = false;
    this.controls.mouseButtons = {
      LEFT: MOUSE.PAN,
      MIDDLE: MOUSE.DOLLY,
      RIGHT: MOUSE.ROTATE,
    };
    this.controls.panSpeed = 1.05;
    this.controls.rotateSpeed = 0.55;
    this.controls.target.set(130, 0, -30);
    this.setCameraAngles(-32, 52);
    this.controls.addEventListener("change", () => {
      this.needsRender = true;
      this.needsLabels = true;
      this.needsLandmarks = true;
      // The space under the pointer has moved away from it.
      this.showSpace(undefined);
    });

    this.hemi = new HemisphereLight(0xffffff, 0xb9b3a4, 1);
    this.ambient = new AmbientLight(0xffffff, 0.25);
    this.sun = new DirectionalLight(0xffffff, 2);
    this.sun.castShadow = !opts.lite;
    this.sun.shadow.mapSize.set(4096, 4096);
    this.sun.shadow.bias = -0.0004;
    this.sun.shadow.normalBias = 0.6;
    const sc = this.sun.shadow.camera;
    sc.left = -1300;
    sc.right = 1300;
    sc.top = 1500;
    sc.bottom = -1500;
    sc.near = 100;
    sc.far = 6000;
    this.scene.add(this.hemi, this.ambient, this.sun, this.sun.target);
    this.street = new StreetLook({
      renderer: this.renderer,
      scene: this.scene,
      camera: this.persp,
      lights: { sun: this.sun, hemi: this.hemi, ambient: this.ambient },
      tier,
      redraw: () => (this.needsRender = true),
      dress: () => this.dressBuildings(),
    });

    this.groundMaterial = new MeshLambertMaterial({ color: DAY.ground });
    this.ground = new Mesh(new PlaneGeometry(9000, 9000), this.groundMaterial);
    this.ground.rotation.x = -Math.PI / 2;
    this.ground.receiveShadow = true;
    this.scene.add(this.ground, this.contextGroup, this.uniGroup, this.detailGroup, this.pinGroup);
    this.walkers = new WalkerWorld({
      groundAt: (x, y) => this.groundAt(x, y),
      walkMap: () => this.walkMap(),
      floorTop: (id, i) => {
        const b = this.buildings.get(id);
        return b ? this.floorY(b, i) + SLAB + PLAN_FLOOR : undefined;
      },
      insideFloor: (id, i, p) => {
        const b = this.buildings.get(id);
        if (!b) return false;
        const key = `${id}:${i}`;
        let rings = this.floorRingCache.get(key);
        if (!rings) this.floorRingCache.set(key, (rings = floorRings(b, i)));
        return rings.some(([outer, ...holes]) => !!outer && pointInRing(p, outer) && !holes.some((h) => pointInRing(p, h)));
      },
      roofs: () => this.roofMap(),
      rain: () => this.weather?.wet ?? 0,
      ringColour: () => this.palette.accent,
      // The bearing the camera looks along, for the game's stick read against it.
      viewYaw: (name) => {
        if (name !== this.viewWalker || this.view === "map") return undefined;
        if (this.mouseYaw !== undefined) return this.mouseYaw;
        const d = this.persp.getWorldDirection(this._viewDir);
        if (Math.hypot(d.x, d.z) < 1e-4) return undefined;
        return (((Math.atan2(d.x, -d.z) * 180) / Math.PI) % 360 + 360) % 360;
      },
      lite: () => this.basicTier,
    });
    this.scene.add(this.walkers.group);
    this.venueAvatars = new VenueAvatars({
      groundAt: (x, y) => this.groundAt(x, y),
      rain: () => this.weather?.wet ?? 0,
      ringColour: () => this.palette.accent,
      onPick: (id) => this.onSocialPick?.(id),
    });
    this.scene.add(this.venueAvatars.group);
    bindVenueScene(this);
    this.gameOverlayParent = labelRoot.parentElement ?? undefined;

    // The buildings drawn in detail from code, and the measured massings, each made the first time
    // the camera comes near it.
    this.landmarkFull = tier === "full";
    for (const entry of [...LANDMARKS, ...MEASURED]) {
      const landmark = new Landmark(entry, {
        loading: (change) => (this.loading += change),
        prepare: (form) => this.prepareLandmark(form),
        ready: () => {
          this.needsLandmarks = true;
          this.needsShadow = true;
          this.needsRender = true;
          this.arrived++;
        },
        style: (id) => this.massingStyle(id),
        dress: (id, role) => this.blockMaterial(id, role),
      });
      this.landmarks.push(landmark);
      for (const id of landmark.buildings) this.landmarkBlocks.set(id, landmark);
      this.scene.add(landmark.group);
    }
    // A block that a landmark stands in place of is on a layer the cameras leave out; clicks still find it.
    this.raycaster.layers.enableAll();

    this.wallTexture = this.makeWindowTexture("#ffffff", WINDOW_PANE, { slab: "#ddd6c8", lintel: "#7d8d96", sill: "#e9e3d6" });
    this.glowTexture = this.makeWindowTexture("#000000", "#ffffff");
    this.applyPalette();

    const el = this.renderer.domElement;
    el.addEventListener("pointerdown", this.onPointerDown);
    el.addEventListener("pointerup", this.onPointerUp);
    el.addEventListener("pointercancel", this.onPointerCancel);
    el.addEventListener("pointermove", this.onPointerMove);
    el.addEventListener("pointerleave", this.onPointerLeave);
    el.addEventListener("contextmenu", (e) => e.preventDefault());
    el.addEventListener("wheel", this.onWheel, { passive: false });

    this.resize();
    this.raf = requestAnimationFrame(this.frame);
  }

  // -------------------------------------------------------------------------------------------
  // Data
  // -------------------------------------------------------------------------------------------

  setCampus(campus: CampusData): void {
    this.campus = campus;
    this.walkMapCache = undefined;
    this.roofMapCache = undefined;
    this.uniRoofs = undefined;
    this.buildings.clear();
    this.roomsByBuilding.clear();
    this.roomsByCode.clear();
    for (const b of campus.buildings) this.buildings.set(b.id, b);
    for (const r of campus.rooms) {
      this.roomsByCode.set(r.code, r);
      let list = this.roomsByBuilding.get(r.b);
      if (!list) this.roomsByBuilding.set(r.b, (list = []));
      list.push(r);
    }

    this.uniGroup.clear();
    this.buildingMeshes.clear();
    this.buildingEdges.clear();
    for (const b of campus.buildings) {
      if (b.offMap) continue;
      const mb = new MeshBuilder(true, true, true);
      const blocks = massing(b, campus.floorHeight);
      const facade = universityFacade(b, campus.floorHeight, 0);
      for (const block of blocks) {
        // Windows in every whole storey of the block, up to its roof.
        mb.facade = { ...facade, top: block.y1 };
        const wall = {
          storey: campus.floorHeight,
          bay: WINDOW_BAY,
          bottom: block.y0 > 0,
          roofGroup: true,
          plinth: block.y0 === 0 ? { top: campus.floorHeight, color: PLINTH_TINT } : undefined,
        };
        for (const poly of block.outline) mb.extrude(poly, block.y0, block.y1, ROOF_TINT, WALL_TINT, true, wall);
      }
      // On a slope, a footing from the ground floor down to the lowest corner. It goes under the
      // ground storey, not the whole footprint, which takes in what lies below ground.
      const { base, low } = this.footingOf(b);
      mb.facade = facade;
      if (base - low > 0.05) for (const poly of blocks[0]!.outline) mb.extrude(poly, low - base, 0, ROOF_TINT, PLINTH_TINT, false);
      // The creases of the blocks themselves, before the parapets go on: a parapet has no
      // thickness, and its two faces would read as creases everywhere.
      const creases = new EdgesGeometry(mb.build(), 35);
      const lines = Array.from(creases.getAttribute("position").array as Float32Array);
      creases.dispose();
      blocks.forEach((block, k) => {
        for (const [ax, ay, bx, by] of roofRims(block, blocks[k + 1])) {
          mb.fence(ax, ay, bx, by, block.y1, block.y1 + RIM_HEIGHT, RIM_TINT);
          lines.push(ax, block.y1 + RIM_HEIGHT, -ay, bx, block.y1 + RIM_HEIGHT, -by);
        }
      });
      const geometry = mb.build();
      const walls = new MeshLambertMaterial({
        color: 0xffffff,
        vertexColors: true,
        map: this.wallTexture,
        emissive: 0xffc56e,
        emissiveMap: this.glowTexture,
        emissiveIntensity: 0,
      });
      const mesh = new Mesh(geometry, [walls, new MeshLambertMaterial({ color: 0xffffff })]);
      mesh.userData.mapMaterial = mesh.material;
      // The building stands on its footing's base, the ground under its middle but at most FOOTING above its
      // lowest corner (Terrain.footing); squashing it keeps it there.
      mesh.position.y = this.baseOf(b);
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.pick = { type: "building", id: b.id } satisfies Pick;
      this.uniGroup.add(mesh);
      this.buildingMeshes.set(b.id, mesh);

      const edgeGeometry = new BufferGeometry();
      edgeGeometry.setAttribute("position", new Float32BufferAttribute(lines, 3));
      const edges = new LineSegments(edgeGeometry, new LineBasicMaterial({ color: 0, transparent: true, opacity: 0.55 }));
      edges.position.y = mesh.position.y;
      edges.userData.noPick = true;
      this.uniGroup.add(edges);
      this.buildingEdges.set(b.id, edges);
    }
    this.standLandmarks();
    this.layBlocks();
    this.dressBuildings();
    this.applyFocus();
    this.rebuildLabels();
    this.needsShadow = true;
    this.needsRender = true;
  }

  /**
   * Stands each landmark's y = 0 on the ground at its door, or, where landmarks stand side by side, on
   * the ground they share (standHeights).
   */
  private standLandmarks(): void {
    const outline = (id: string) => {
      const b = this.buildings.get(id);
      return b && !b.offMap && b.outline[0] ? decodeRing(b.outline[0]) : undefined;
    };
    const heights = standHeights(this.landmarks, outline, (x, y) => this.groundAt(x, y));
    this.landmarks.forEach((l, i) => l.stand(heights[i]!));
    // The landmarks' roofs stood where they stood: a drone's roof map takes them again.
    this.landmarkGrids.clear();
    this.roofMapCache = undefined;
    this.needsLandmarks = true;
  }

  /** Puts each block a landmark stands in place of on the hidden layer, and every other block on the cameras' layer. */
  private layBlocks(): void {
    for (const [id, mesh] of this.buildingMeshes) {
      const layer = this.landmarkBlocks.get(id)?.shown ? HIDDEN_LAYER : 0;
      mesh.traverse((o) => o.layers.set(layer));
    }
  }

  /**
   * Draws each landmark in place of its buildings' blocks where the camera is near it, in the form
   * the view takes, and asks for that form the first time. While a building is open every landmark
   * gives way to its blocks. In a walker view the light form stands in until the full one is made.
   */
  private updateLandmarks(): void {
    this.needsLandmarks = false;
    let changed = false;
    for (const l of this.landmarks) {
      const blocks = l.buildings.flatMap((id) => this.buildingMeshes.get(id) ?? []);
      // Every landmark gives way to its blocks while a building is open: its neighbours are then
      // footprints, which the blocks draw on their footings, as every other building's. A landmark drawn
      // from code was squashed about its own y = 0 until 2026-11-07, which on a slope could sink its
      // footprint under the drawn ground.
      const open = this.focus > 0;
      const want = this.buildingMeshes.has(l.buildings[0]!) && !open ? this.landmarkWanted(l) : undefined;
      if (want) l.want(want, () => this.landmarkCovers(l));
      let form: LandmarkForm | undefined;
      if (want && blocks.every((b) => b.visible)) form = want === "full" && l.has("full") ? "full" : l.has("light") ? "light" : undefined;
      if (l.show(form)) changed = true;
    }
    if (!changed) return;
    this.layBlocks();
    // The blocks' inked edges, and the shadows, change with them.
    this.applyFocus();
  }

  /**
   * Makes a landmark form's shaders before its first frame, on the graphics driver's own threads
   * where the browser allows it (KHR_parallel_shader_compile). Made in the frame, the full form's
   * stopped the page for half a second (measured 2026-10-21). In a walker view of the full tier the
   * scene is drawn into the renderer's half-float picture rather than the screen, so the shaders
   * are made for a picture: with no tone mapping, in the working colour space. A walker view's look
   * comes in a chunk of its own: shaders made before it is in place were made again in the first
   * frame that drew the form (0.56 to 0.77 s, a form made soon after a walker view opened from the
   * map, measured 2026-10-22), so they are made once a frame has been drawn with it (its sky sets
   * the environment then).
   */
  private prepareLandmark(form: Object3D): Promise<unknown> {
    // Counted until the frame after it is ready (frame): it is waited for with the page's timers,
    // which a tab in the background, or a test's clock, holds back.
    this.preparing++;
    return (this.street.loaded ?? Promise.resolve()).then(() => {
      const was = this.renderer.getRenderTarget();
      if (this.street.active && this.landmarkFull) this.renderer.setRenderTarget((this.picture ??= new WebGLRenderTarget(1, 1, { type: HalfFloatType })));
      const made = this.renderer.compileAsync(form, this.activeCamera, this.scene);
      this.renderer.setRenderTarget(was);
      return made;
    });
  }
  /** A picture like the one the full tier draws a walker view into, for making shaders for it. */
  private picture?: WebGLRenderTarget;

  /** The outlines of a landmark's buildings in its model's frame, for sorting its triangles by building. */
  private landmarkCovers(l: Landmark): Cover[] {
    return l.buildings.flatMap((id) => {
      const b = this.buildings.get(id);
      if (!b || b.offMap) return [];
      return [{ id, rings: b.outline.map((ring) => decodeRing(ring).map(([x, y]) => l.toModel(x, y))) }];
    });
  }

  /**
   * How a measured massing's walls are drawn: as its block's (setCampus), with the storeys spaced
   * to its measured walls by the shared model (landmarks/measured/model.js).
   */
  private massingStyle(id: string): MassingStyle | undefined {
    const b = this.buildings.get(id);
    if (!b || !this.campus) return undefined;
    return {
      facade: universityFacade(b, this.campus.floorHeight, 0),
      bay: WINDOW_BAY,
      rim: RIM_HEIGHT,
      tints: { roof: ROOF_TINT, wall: WALL_TINT, rim: RIM_TINT, plinth: PLINTH_TINT },
    };
  }

  /** The material a building's block draws its walls or its roofs with now: a measured massing takes the same. */
  private blockMaterial(id: string, role: "walls" | "roof"): Material | undefined {
    const m = this.buildingMeshes.get(id)?.material;
    if (!m) return undefined;
    return Array.isArray(m) ? m[role === "roof" ? 1 : 0] : m;
  }

  /** The form a landmark is drawn in from where the camera is now; none when it is far. */
  private landmarkWanted(l: Landmark): LandmarkForm | undefined {
    const [x, y] = l.centre;
    if (this.view === "map") {
      const zoom = this.camera.zoom;
      if ((this.height * zoom) / VIEW_HEIGHT < (l.measured ? MEASURED_PIXELS : LANDMARK_PIXELS)) return undefined;
      // Within a screen's width of the middle of the view.
      const t = this.controls.target;
      const reach = (VIEW_HEIGHT / zoom) * Math.max(1, this.width / this.height);
      return Math.hypot(t.x - x, -t.z - y) < reach ? "light" : undefined;
    }
    const at = this.persp.position;
    if (Math.hypot(at.x - x, -at.z - y) > LANDMARK_REACH) return undefined;
    // A measured massing has one form, in its block's materials: the walker views' facades here.
    return this.landmarkFull && !l.measured ? "full" : "light";
  }

  /** The floor plans of one building: the other spaces on its floors, drawn as shapes tinted by type. */
  setPlans(plans: FloorPlans): void {
    this.plans.set(plans.building, plans);
    if (this.selection.building !== plans.building) return;
    this.rebuildPlan();
    // The pin's outline and the signs on the floor come from the shapes.
    this.rebuildPin();
    this.rebuildLabels();
    this.needsShadow = true;
    this.needsRender = true;
  }

  setContext(ctx: ContextData): void {
    this.lastContext = ctx;
    this.walkMapCache = undefined;
    this.roofMapCache = undefined;
    this.contextRoofs = undefined;
    // A walker steered by hand keeps a grid of the ground round it: rebuild it with the surroundings.
    this.walkers.refresh();
    this.venueAvatars.refresh();
    this.game?.refresh();
    this.contextGroup.clear();
    this.contextMaterials = [];
    this.groundLayers = [];
    const terrain = this.terrain;
    // Paint on the ground follows it. Layers a few centimetres apart cannot keep their order over
    // a slope once each is split its own way, so on terrain they are lifted further and pulled
    // forward in depth, the later the more. Each also keeps the slope under it, which the map does
    // not draw and the walker views do (street/ground.ts), and the paint along a line keeps where
    // each point lies along it and across it.
    let layer = 0;
    const onGround = (geometry: BufferGeometry): BufferGeometry => {
      if (!terrain) return levelSlope(geometry);
      geometry.translate(0, 0.15 + layer * 0.04, 0);
      const draped = drape(geometry, (x, y) => terrain.height(x, y), 10, (x, y, out) => terrain.normal(x, y, out));
      geometry.dispose();
      return draped;
    };
    const add = (
      geometry: BufferGeometry,
      key: (p: Palette) => number,
      opts: { shadow?: boolean; receive?: boolean; vertexColors?: boolean; ground?: { kind: Exclude<GroundKind, "open">; y: number } } = {},
    ) => {
      const mat = new MeshLambertMaterial({ color: key(this.palette), vertexColors: !!opts.vertexColors });
      if (opts.ground && terrain) {
        layer++;
        mat.polygonOffset = true;
        mat.polygonOffsetFactor = -1 - layer * 0.5;
        mat.polygonOffsetUnits = -2 - layer * 2;
      }
      const mesh = new Mesh(opts.ground ? onGround(geometry) : geometry, mat);
      mesh.castShadow = !!opts.shadow;
      mesh.receiveShadow = opts.receive ?? true;
      mesh.userData.noPick = true;
      mesh.matrixAutoUpdate = false;
      if (opts.ground) {
        mesh.userData.mapMaterial = mat;
        mesh.userData.groundLayer = { kind: opts.ground.kind, lift: opts.ground.y + (terrain ? 0.15 + layer * 0.04 : 0) };
        this.groundLayers.push(mesh);
      }
      this.contextGroup.add(mesh);
      this.contextMaterials.push({ mat, key });
      return mesh;
    };

    for (const k of ["park", "grass", "wood", "pitch", "water"] as const) {
      const mb = new MeshBuilder();
      for (const a of ctx.areas) if (a.k === k) mb.flat(a.p, AREA_Y[k]);
      if (mb.vertexCount) add(mb.build(), (p) => p.area[k], { ground: { kind: k, y: AREA_Y[k] } });
    }
    {
      const mb = new MeshBuilder(false, false, false, true);
      for (const r of ctx.roads) if (r.k === "street" || r.k === "major" || r.k === "motorway") mb.ribbon(r.p, ROAD_WIDTH[r.k] + ROAD_EDGE_WIDTH, ROAD_EDGE_Y);
      if (mb.vertexCount) add(mb.build(), (p) => p.roadEdge, { ground: { kind: "edge", y: ROAD_EDGE_Y } });
    }
    for (const k of ["path", "steps", "service", "street", "major", "motorway"] as const) {
      const mb = new MeshBuilder(false, false, false, true);
      for (const r of ctx.roads) if (r.k === k) mb.ribbon(r.p, ROAD_WIDTH[k], ROAD_Y[k]);
      if (mb.vertexCount) add(mb.build(), (p) => p.road[k], { ground: { kind: k, y: ROAD_Y[k] } });
    }
    {
      const mb = new MeshBuilder(false, false, false, true);
      for (const r of ctx.rails) mb.ribbon(r, RAIL_WIDTH, RAIL_Y);
      if (mb.vertexCount) add(mb.build(), (p) => p.rail, { ground: { kind: "rail", y: RAIL_Y } });
    }
    {
      const mb = new MeshBuilder(true, false, true);
      const rand = mulberry32(7);
      for (const b of ctx.buildings) {
        const shade = 0.93 + rand() * 0.1;
        // A bridge whose base is not known is not drawn. It takes its shade all the same, so the
        // buildings after it keep theirs.
        if (!drawnContext(b)) continue;
        const foot = terrain ? terrain.footing(b.p) : { base: 0, low: 0, high: 0 };
        const g = foot.base;
        const base = b.b ?? 0;
        // The walker views draw its walls by rule (street/rules.ts): storeys from its height, a
        // style from where it stands.
        const middle = ringMiddle(b.p);
        const seed = buildingSeed(middle[0], middle[1]);
        const style = facadeStyle(seed, { university: false, height: b.h, pitched: !!b.roof });
        const storeys = cityStoreys(b.h, !b.roof);
        mb.facade = { code: facadeCode(style, seed), storey: storeys.storey, ground: storeys.ground, top: storeys.top, base: g, anchor: middle, bay: STYLES[style]!.bay, cap: PART.roof };
        mb.extrude([b.p], g + base, g + b.h, [shade, shade, shade], [shade * 0.97, shade * 0.97, shade * 0.97], !b.roof, { bottom: base > 0 });
        if (!base && g - foot.low > 0.05) mb.extrude([b.p], foot.low, g, undefined, [shade * 0.9, shade * 0.9, shade * 0.9], false);
        // A shaped roof is a tone darker than the walls it sits on.
        if (b.roof) mb.roof(b.p, g + b.h, b.roof, [shade * 0.88, shade * 0.88, shade * 0.9]);
      }
      const mesh = add(mb.build(), (p) => p.context, { shadow: true, vertexColors: true });
      this.cityBuildings = { mesh, map: mesh.material as MeshLambertMaterial };
    }
    this.buildTrees(ctx);
    this.dressBuildings();
    this.applyFocus();
    this.needsShadow = true;
    this.needsRender = true;
  }

  private buildTrees(ctx: ContextData): void {
    const pts: [number, number][] = [];
    for (let i = 0; i + 1 < ctx.trees.length; i += 2) pts.push([ctx.trees[i]! / 10, ctx.trees[i + 1]! / 10]);
    // Woodland polygons have no individual trees mapped, so scatter decorative ones inside them.
    const rand = mulberry32(42);
    for (const a of ctx.areas) {
      if (a.k !== "wood") continue;
      const ring: [number, number][] = [];
      for (let i = 0; i + 1 < a.p.length; i += 2) ring.push([a.p[i]! / 10, a.p[i + 1]! / 10]);
      let x0 = Infinity;
      let y0 = Infinity;
      let x1 = -Infinity;
      let y1 = -Infinity;
      for (const [x, y] of ring) {
        x0 = Math.min(x0, x);
        y0 = Math.min(y0, y);
        x1 = Math.max(x1, x);
        y1 = Math.max(y1, y);
      }
      const tries = Math.min(900, Math.round(((x1 - x0) * (y1 - y0)) / 110));
      for (let n = 0; n < tries; n++) {
        const x = x0 + rand() * (x1 - x0);
        const y = y0 + rand() * (y1 - y0);
        let inside = false;
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const p = ring[i]!;
          const q = ring[j]!;
          if (p[1] > y !== q[1] > y && x < ((q[0] - p[0]) * (y - p[1])) / (q[1] - p[1]) + p[0]) inside = !inside;
        }
        if (inside) pts.push([x, y]);
      }
    }
    // Trees OpenStreetMap tags as deciduous get crowns of their own, coloured by the season.
    const deciduous: [number, number][] = [];
    for (let i = 0; i + 1 < (ctx.deciduous ?? []).length; i += 2) deciduous.push([ctx.deciduous![i]! / 10, ctx.deciduous![i + 1]! / 10]);
    if (!pts.length && !deciduous.length) return;
    // A crown on a trunk, one unit tall and one wide before it is sized. The position of a mapped
    // tree is OpenStreetMap's; its size, shape and shade are drawn by rule, since nothing is known
    // of its kind. A cut gem of twenty faces reads as a crown at campus scale and costs little.
    const crownGeometry = new IcosahedronGeometry(0.5, 0);
    crownGeometry.scale(1, 0.84, 1);
    crownGeometry.translate(0, 0.6, 0);
    const crownMaterial = new MeshLambertMaterial({ color: this.palette.tree, flatShading: true });
    const crowns = new InstancedMesh(crownGeometry, crownMaterial, pts.length);
    const deciduousMaterial = new MeshLambertMaterial({ color: this.deciduousColour(this.palette), flatShading: true });
    const deciduousCrowns = new InstancedMesh(crownGeometry, deciduousMaterial, deciduous.length);
    // Phones leave the trunks out: under a crown they are a few pixels at most.
    const trunkGeometry = new CylinderGeometry(0.05, 0.07, 0.4, 5);
    trunkGeometry.translate(0, 0.2, 0);
    const trunkMaterial = new MeshLambertMaterial({ color: lerpColour(this.palette.tree, 0x5b4a3a, 0.75) });
    const trunks = this.opts.lite ? undefined : new InstancedMesh(trunkGeometry, trunkMaterial, pts.length + deciduous.length);
    const m = new Matrix4();
    const turn = new Matrix4();
    const shade = new Color();
    const vary = mulberry32(99);
    // The walker views draw each tree again where it stands, at its size, turn and shade (street/trees.ts).
    const specs: TreeSpec[] = [];
    [...pts, ...deciduous].forEach(([x, y], i) => {
      const width = 5.5 + vary() * 5;
      const height = width * (0.95 + vary() * 0.6);
      const angle = vary() * Math.PI * 2;
      const ground = this.groundAt(x, y);
      m.makeScale(width, height, width);
      m.multiply(turn.makeRotationY(angle));
      m.setPosition(x, ground, -y);
      trunks?.setMatrixAt(i, m);
      // Lighter and darker greens, and now and then one turned towards yellow.
      const light = 0.84 + vary() * 0.34;
      const yellow = vary() < 0.14 ? 0.1 + vary() * 0.14 : 0;
      if (i < pts.length) {
        crowns.setMatrixAt(i, m);
        crowns.setColorAt(i, shade.setRGB(light * (1 + yellow * 1.6), light * (1 + yellow * 0.5), light * (1 - yellow * 1.2)));
      } else {
        deciduousCrowns.setMatrixAt(i - pts.length, m);
        deciduousCrowns.setColorAt(i - pts.length, shade.setRGB(light, light, light));
      }
      specs.push({ x, y: ground, z: -y, width, height, turn: angle, shade: [shade.r, shade.g, shade.b], deciduous: i >= pts.length });
    });
    this.treeSpecs = specs;
    this.deciduousMaterial = deciduousMaterial;
    const group = new Group();
    for (const mesh of trunks ? [crowns, deciduousCrowns, trunks] : [crowns, deciduousCrowns]) {
      mesh.castShadow = !this.opts.lite && mesh !== trunks;
      mesh.receiveShadow = false;
      mesh.userData.noPick = true;
      group.add(mesh);
    }
    group.userData.noPick = true;
    group.matrixAutoUpdate = false;
    this.trees = group;
    this.contextGroup.add(group);
    this.contextMaterials.push({ mat: crownMaterial, key: (p) => p.tree });
    this.contextMaterials.push({ mat: deciduousMaterial, key: (p) => this.deciduousColour(p) });
    this.contextMaterials.push({ mat: trunkMaterial, key: (p) => lerpColour(p.tree, 0x5b4a3a, 0.75) });
  }

  /**
   * One window bay of one storey, repeated over University building walls: `base` with a window
   * of two lights in `pane`. With `trim` the storey also gets the edge of its floor slab along
   * the top, a shadow under the lintel and a sill; without, only the panes show, which is the
   * night glow. The tile is smoothed with distance, so that far walls take an even tone where
   * sharp pixels would shimmer. The windows are drawn by rule; nothing about a real facade is known.
   */
  private makeWindowTexture(base: string, pane: string, trim?: { slab: string; lintel: string; sill: string }): CanvasTexture {
    const size = 128;
    const c = document.createElement("canvas");
    c.width = size;
    c.height = size;
    const g = c.getContext("2d")!;
    g.fillStyle = base;
    g.fillRect(0, 0, size, size);
    // The canvas is drawn top down: its first rows are the top of the storey.
    const [x0, x1, y0, y1] = [18, 110, 30, 84];
    g.fillStyle = pane;
    g.fillRect(x0, y0, x1 - x0, y1 - y0);
    if (trim) {
      g.fillStyle = trim.slab;
      g.fillRect(0, 0, size, 6);
      g.fillStyle = trim.lintel;
      g.fillRect(x0, y0, x1 - x0, 7);
      g.fillStyle = trim.sill;
      g.fillRect(x0 - 4, y1, x1 - x0 + 8, 5);
    }
    // The mullion between the two lights.
    g.fillStyle = base;
    g.fillRect(size / 2 - 3, y0, 6, y1 - y0);
    const tex = new CanvasTexture(c);
    tex.wrapS = RepeatWrapping;
    tex.wrapT = RepeatWrapping;
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = this.renderer.capabilities.getMaxAnisotropy();
    return tex;
  }

  // -------------------------------------------------------------------------------------------
  // Selection and state
  // -------------------------------------------------------------------------------------------

  /** Rooms with a class in progress at the selected time: code -> number of sessions. */
  setBusyRooms(busy: Map<string, number>): void {
    this.busy = busy;
    this.styleRooms();
    this.rebuildLabels();
    this.needsRender = true;
  }

  /** Buildings with classes in progress: id -> count, shown as a badge on the label. */
  setBuildingBadges(badges: Map<string, number>): void {
    this.badges = badges;
    this.rebuildLabels();
  }

  setSelection(sel: Selection, animate = true): void {
    const prev = this.selection;
    this.selection = { ...sel };
    const buildingChanged = prev.building !== sel.building;
    const floorChanged = buildingChanged || prev.floor !== sel.floor;
    if (floorChanged) this.rebuildDetail();
    else this.styleRooms();
    this.rebuildPin();
    if (buildingChanged) this.fitShadow();
    this.applyFocusStyle(animate);
    this.rebuildLabels();
    if (buildingChanged || floorChanged || prev.room !== sel.room) this.frameSelection(animate);
    this.needsShadow = true;
    this.needsRender = true;
  }

  /** Shows or clears the pin for a room located only as a point on the selected floor. */
  setPin(pin: PinSpec | undefined, animate = true): void {
    this.pin = pin;
    this.rebuildPin();
    this.rebuildLabels();
    if (pin) this.frameSelection(animate);
    this.needsRender = true;
  }

  private rebuildPin(): void {
    for (const child of [...this.pinGroup.children]) {
      (child as Mesh).geometry.dispose();
      ((child as Mesh).material as MeshLambertMaterial).dispose();
    }
    this.pinGroup.clear();
    this.pinShape = undefined;
    const cur = this.currentFloor();
    if (!this.pin || !cur) return;
    const y = this.floorY(cur.b, cur.floor.i) + SLAB;
    // The pin stands on the shape the campus map draws for its room: outline it and tint its floor.
    const shape = this.planSpaceAt(this.pin.at);
    if (shape) {
      this.pinShape = shape.type;
      const fill = new MeshBuilder();
      fill.extrude(shape.flat, y + PLAN_FLOOR, y + PLAN_FLOOR + 0.02);
      const fillMesh = new Mesh(
        fill.build(),
        new MeshLambertMaterial({ color: lerpColour(this.palette.accent, this.palette.slab, 0.45), polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }),
      );
      fillMesh.receiveShadow = true;
      const top = y + PLAN_WALL + 0.06;
      const lines: number[] = [];
      for (const ring of shape.rings) {
        ring.forEach(([ax, ay], i) => {
          const [bx, by] = ring[(i + 1) % ring.length]!;
          lines.push(ax, top, -ay, bx, top, -by);
        });
      }
      const g = new BufferGeometry();
      g.setAttribute("position", new Float32BufferAttribute(lines, 3));
      const outline = new LineSegments(g, new LineBasicMaterial({ color: this.palette.accent }));
      fillMesh.userData.noPick = outline.userData.noPick = true;
      fillMesh.userData.role = "pinShape";
      this.pinGroup.add(fillMesh, outline);
    }
    const mat = new MeshLambertMaterial({ color: this.palette.accent });
    const stem = new Mesh(new CylinderGeometry(0.18, 0.18, 4, 8), mat);
    stem.position.set(this.pin.at[0], y + 2, -this.pin.at[1]);
    const head = new Mesh(new SphereGeometry(1.1, 16, 12), mat.clone());
    head.position.set(this.pin.at[0], y + 4.6, -this.pin.at[1]);
    stem.userData.noPick = head.userData.noPick = true;
    stem.castShadow = head.castShadow = true;
    this.pinGroup.add(stem, head);
  }

  /** 0 = day, 1 = night. */
  setNight(amount: number): void {
    const n = Math.max(0, Math.min(1, amount));
    if (Math.abs(n - this.night) < 0.005) return;
    this.night = n;
    this.applyPalette();
    this.restyle();
    this.styleRooms();
    this.rebuildDetailColours();
    this.rebuildPin();
    this.needsShadow = true;
    this.needsRender = true;
  }

  /**
   * The sun's real direction for the time shown, or none to keep the palette's. Below
   * `SUN_MIN_ELEVATION` it is held there, so that shadows stay on the map.
   */
  setSun(sun: { azimuth: number; elevation: number } | undefined): void {
    this.sunDirection = sun;
    this.placeSun();
    this.lightStreet();
    this.needsShadow = true;
    this.needsRender = true;
  }

  /**
   * The weather to draw: cloud dims the sun and greys the sky, wet darkens the ground and the
   * streets, fog hazes the distance. All 0-1; none is a clear day.
   */
  setWeather(w: SceneWeather | undefined): void {
    const same = (a?: SceneWeather, b?: SceneWeather) => a?.cloud === b?.cloud && a?.wet === b?.wet && a?.fog === b?.fog;
    if (same(w, this.weather)) return;
    this.weather = w;
    this.applyPalette();
    this.restyle();
    this.rebuildDetailColours();
    this.needsShadow = true;
    this.needsRender = true;
  }

  /** The month shown, 1-12: trees OpenStreetMap tags as deciduous turn and drop their leaves. */
  setSeason(month: number): void {
    if (month === this.month) return;
    this.month = month;
    if (this.deciduousMaterial) this.deciduousMaterial.color.setHex(this.deciduousColour(this.palette));
    this.street.setSeason(month);
    // In a walker view a bare tree casts the shadow of its boughs, not of its leaves.
    if (this.street.active) this.needsShadow = true;
    this.needsRender = true;
  }

  /** Crowns of deciduous trees through a southern-hemisphere year. */
  private deciduousColour(p: Palette): number {
    const m = this.month;
    const colour = m === 4 || m === 5 ? AUTUMN_LEAVES : m >= 6 && m <= 8 ? BARE_BRANCHES : m === 9 || m === 10 ? SPRING_LEAVES : p.tree;
    return lerpColour(colour, p.tree, this.night * 0.7);
  }

  /**
   * How far the colours go towards the night palette. The map's night is in its colours; a walker
   * view keeps the day's colours by night and makes the night with its light (street/look.ts).
   */
  private get mood(): number {
    return this.street.active ? 0 : this.night;
  }

  private applyPalette(): void {
    const p = (this.palette = weathered(mixPalette(DAY, NIGHT, this.mood), this.weather, this.mood));
    this.renderer.setClearColor(p.sky);
    this.sun.shadow.intensity = 1 - 0.7 * (this.weather?.cloud ?? 0);
    const fog = this.weather?.fog ?? 0;
    if (this.view !== "map") {
      // At a walker's height the map has an edge; haze it into the sky, closer in fog.
      this.scene.fog = new Fog(p.fog, 60 + 340 * (1 - fog), 220 + 1500 * (1 - fog));
    } else if (fog > 0) {
      // The camera keeps its distance; zooming changes only the frustum. Haze the far side of the view.
      const d = this.camera.position.distanceTo(this.controls.target);
      this.scene.fog = new Fog(p.fog, d - 300 - 900 * (1 - fog), d + 700 - 300 * fog);
    } else {
      this.scene.fog = null;
    }
    this.groundMaterial.color.setHex(p.ground);
    this.hemi.color.setHex(p.ambient);
    this.hemi.groundColor.setHex(p.ambientGround);
    this.hemi.intensity = p.ambientIntensity;
    this.ambient.intensity = 0.2 + this.night * 0.25;
    this.sun.color.setHex(p.sun);
    this.sun.intensity = p.sunIntensity;
    this.placeSun();
    for (const { mat, key } of this.contextMaterials) mat.color.setHex(key(p));
    this.container.style.setProperty("--scene-sky", `#${p.sky.toString(16).padStart(6, "0")}`);
    this.lightStreet();
  }

  /**
   * The walker views light the scene their own way, from the same sun, night and weather: over
   * the map's light and haze while one is open, and not at all on the map.
   */
  private lightStreet(): void {
    this.street.setLight({ sun: this.sunDirection, night: this.night, weather: this.weather });
  }

  private placeSun(): void {
    // A walker view's palette stays the day's (mood); its moon is still the night palette's.
    const p = this.street.active ? mixPalette(DAY, NIGHT, this.night) : this.palette;
    // By night the light is the palette's moon; by day the real sun, when the host gives one.
    const real = this.night < 0.5 ? this.sunDirection : undefined;
    const az = ((real?.azimuth ?? p.sunAzimuth) * Math.PI) / 180;
    const el = ((real ? Math.max(SUN_MIN_ELEVATION, real.elevation) : p.sunElevation) * Math.PI) / 180;
    const t = this.sun.target.position;
    t.copy(this.shadowCentre);
    const d = 3000;
    this.sun.position.set(t.x + Math.sin(az) * Math.cos(el) * d, Math.sin(el) * d, t.z - Math.cos(az) * Math.cos(el) * d);
    this.sun.target.updateMatrixWorld();
  }

  /**
   * Fits the shadow map to what is being looked at: round a walker; just the open building, when it
   * has floors, where the same texture then gives crisp shadows up close; else the campus of the open
   * building or the campus shown (shadowCampus), under its own map or the one over the three central
   * campuses.
   */
  private fitShadow(): void {
    const cur = this.currentFloor();
    const sc = this.sun.shadow.camera;
    const walker = this.view !== "map" && this.viewWalker ? this.walkers.pose(this.viewWalker) : undefined;
    if (walker) {
      // Crisp shadows round the walker; they follow it as it goes.
      this.shadowCentre.set(walker.at[0], 0, -walker.at[1]);
      sc.left = -170;
      sc.right = 170;
      sc.top = 170;
      sc.bottom = -170;
    } else if (cur) {
      const [x0, z0, x1, z1] = ringsBounds(cur.b.outline);
      const half = Math.max(110, Math.hypot(x1 - x0, z1 - z0) * 1.1);
      this.shadowCentre.set((x0 + x1) / 2, 0, (z0 + z1) / 2);
      sc.left = -half;
      sc.right = half;
      sc.top = half;
      sc.bottom = -half;
    } else {
      const b = this.selection.building ? this.buildings.get(this.selection.building) : undefined;
      const shown = shadowCampus(b, this.campus?.campuses ?? [], { centre: this.campusCentre, ownArea: this.campusOwnArea });
      if (ownShadow(shown.centre, shown.ownArea)) {
        // A campus in an area of its own: a few hundred metres across at most.
        this.shadowCentre.copy(shown.centre);
        sc.left = -800;
        sc.right = 800;
        sc.top = 800;
        sc.bottom = -800;
      } else {
        this.shadowCentre.copy(CENTRAL_SHADOW);
        sc.left = -1300;
        sc.right = 1300;
        sc.top = 1500;
        sc.bottom = -1500;
      }
    }
    sc.updateProjectionMatrix();
    this.placeSun();
    this.needsShadow = true;
  }
  private shadowCentre = CENTRAL_SHADOW.clone();
  /** The middle of the campus last shown, in scene coordinates. */
  private campusCentre = CENTRAL_SHADOW.clone();
  /** Whether the campus last shown stands in an area of the map of its own. */
  private campusOwnArea = false;

  /** Colours of the University building masses, depending on hover and whether they hold learning spaces. */
  private restyle(): void {
    const p = this.palette;
    for (const [id, mesh] of this.buildingMeshes) {
      const b = this.buildings.get(id)!;
      const [walls, roof] = mesh.userData.mapMaterial as [MeshLambertMaterial, MeshLambertMaterial];
      // An open building with no floors stays a block, so it takes the hover's tint to show it is open.
      const hovered = (this.hovered?.type === "building" && this.hovered.id === id) || (id === this.selection.building && b.floors.length === 0);
      // While a building is open its neighbours stay standing in 3D with a softer muted tone
      // so the target building and its cut-away floor stand out while preserving spatial context.
      const tone = (colour: number) => {
        const toned = lerpColour(colour, p.ground, 0.36 * this.focus);
        return hovered ? lerpColour(toned, p.hover, 0.55) : toned;
      };
      walls.color.setHex(tone(b.roomCount > 0 ? p.uniTeaching : p.uni));
      roof.color.setHex(tone(b.roomCount > 0 ? p.uniRoofTeaching : p.uniRoof));
      // Windows glow after dark, a little more in buildings that hold learning spaces.
      walls.emissiveIntensity = this.night * (1 - this.focus) * (b.roomCount > 0 ? 0.7 : 0.4);
      (this.buildingEdges.get(id)!.material as LineBasicMaterial).color.setHex(p.uniEdge);
      // In a walker view the walls are drawn by rule in their own colours, which a hover tints as
      // on the map; beside an open building they fade towards the ground and their rooms go dark.
      const street = this.streetMaterials.get(id);
      if (street) {
        street.color.setHex(hovered ? lerpColour(0xffffff, p.hover, 0.55) : 0xffffff);
        this.street.facades?.setAway(street, this.focus);
      }
      // A landmark's light form takes its block's colours: its walls and roofs, the panes of its
      // windows, which glow after dark as the block's do, and its openings a step darker.
      const light = this.landmarkBlocks.get(id)?.light(id);
      if (light) {
        const wall = tone(this.wallColour(b));
        light.walls.color.setHex(wall);
        light.roof.color.setHex(tone(this.roofColour(b)));
        light.glass.color.setHex(wall).multiply(this.pane);
        light.glass.emissiveIntensity = walls.emissiveIntensity;
        light.openings.color.setHex(lerpColour(wall, p.uniEdge, 0.5));
      }
    }
    if (this.cityMaterial) this.street.facades?.setAway(this.cityMaterial, this.focus);
  }

  /** The colour of the windows' panes, which a landmark's light form takes for its glass. */
  private pane = new Color(WINDOW_PANE);

  private wallColour(b: Building): number {
    return b.roomCount > 0 ? this.palette.uniTeaching : this.palette.uni;
  }

  private roofColour(b: Building): number {
    return b.roomCount > 0 ? this.palette.uniRoofTeaching : this.palette.uniRoof;
  }

  /** How bright the windows of an open building glow after dark. */
  private get openGlow(): number {
    return this.night * 0.55;
  }

  /** The walls of the open building: the window texture in the building's colour, lit after dark. */
  private facadeMaterial(b: Building): MeshLambertMaterial {
    return new MeshLambertMaterial({
      color: this.wallColour(b),
      vertexColors: true,
      map: this.wallTexture,
      emissive: 0xffc56e,
      emissiveMap: this.glowTexture,
      emissiveIntensity: this.openGlow,
    });
  }

  /**
   * In building view every other building sinks to its footprint, so the open floor is not
   * hidden behind its neighbours but the street layout stays readable.
   */
  private applyFocusStyle(animate = true): void {
    const target = this.selection.building && this.currentFloor() ? 1 : 0;
    const from = this.focus;
    const step = (k: number) => {
      this.focus = from + (target - from) * easeInOut(k);
      this.applyFocus();
    };
    this.tweens = this.tweens.filter((tw) => tw.step !== this.focusStep);
    if (!animate || from === target || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      this.focus = target;
      this.applyFocus();
      return;
    }
    this.focusStep = step;
    this.tweens.push({ start: performance.now(), duration: 520, step });
  }
  private focus = 0;
  private focusStep?: (k: number) => void;

  private applyFocus(): void {
    const selected = this.selection.building;
    for (const [id, mesh] of this.buildingMeshes) {
      const edges = this.buildingEdges.get(id)!;
      const isSelected = id === selected && this.focus > 0;
      mesh.visible = !isSelected;
      // Keep surrounding buildings standing in 3D so the user can immediately tell where the target building sits.
      edges.visible = !isSelected && this.view === "map" && !this.landmarkBlocks.get(id)?.shown;
      mesh.scale.y = 1;
      edges.scale.y = 1;
    }
    for (const l of this.landmarks) l.squash(1);
    // An open building takes its landmark away with its block.
    this.needsLandmarks = true;
    if (this.trees) this.trees.visible = true;
    this.detailGroup.visible = this.focus > 0;
    this.pinGroup.visible = this.focus > 0;
    this.restyle();
    this.needsShadow = true;
    this.needsRender = true;
  }

  // -------------------------------------------------------------------------------------------
  // Building detail: cut-away floor stack
  // -------------------------------------------------------------------------------------------

  /**
   * Height of a floor's slab in building view. The floor the building is entered at sits on the
   * ground, where the campus view stands it, and the floors below it lie under the ground.
   */
  private floorY(b: Building, i: number): number {
    return this.baseOf(b) + ((i - groundLevel(b)) / 10) * (this.campus?.floorHeight ?? 3.6);
  }

  /**
   * Whether the open floor lies below the ground, and is to be seen through it: a floor under the street
   * level, or a floor the hill covers on its uphill side (the ground rises above its slab by more than
   * HILL_COVER). The ground stays as the map has it; it is only drawn see-through over the floor.
   */
  private get openBelowGround(): boolean {
    const cur = this.focus > 0 ? this.currentFloor() : undefined;
    if (!cur) return false;
    if (cur.floor.i < groundLevel(cur.b)) return true;
    return this.footingOf(cur.b).high - this.floorY(cur.b, cur.floor.i) > HILL_COVER;
  }

  /** Height of the ground at a point, metres east and north; 0 until the terrain has come. */
  private groundAt(x: number, y: number): number {
    return this.terrain?.height(x, y) ?? 0;
  }

  /** What the walkers walk round and along, built when first wanted after the data changes. */
  private walkMap(): WalkMap | undefined {
    if (!this.campus) return undefined;
    this.walkMapCache ??= new WalkMap(this.campus.buildings, this.campus.floorHeight, this.lastContext);
    return this.walkMapCache;
  }

  /**
   * How high the buildings reach, as the map draws them: each University building's blocks on its
   * footing, up to the top of its parapet, or the top of the landmark drawn in its place where that
   * stands higher; and each surrounding building to the top of its roof.
   */
  private roofMap(): RoofMap | undefined {
    if (!this.campus) return undefined;
    // A landmark made since the map was built brings its roofs as drawn: one at a time, a few frames
    // apart, as the largest takes tens of milliseconds; until then its blocks' estimated roofs stand in.
    const now = performance.now();
    const fresh = now - this.gridAt >= GRID_GAP ? this.landmarks.find((l) => !this.landmarkGrids.has(l) && l.madeForm()) : undefined;
    if (fresh) {
      this.landmarkGrids.set(fresh, this.landmarkGrid(fresh));
      this.roofMapCache = undefined;
    }
    if (this.roofMapCache) return this.roofMapCache;
    if (!this.uniRoofs) {
      this.uniRoofs = new Map();
      for (const b of this.campus.buildings) {
        if (b.offMap) continue;
        const base = this.baseOf(b);
        const shapes: RoofShape[] = [];
        for (const block of massing(b, this.campus.floorHeight)) {
          for (const poly of block.outline) shapes.push({ rings: poly.map((ring) => decodeRing(ring)), top: base + block.y1 + RIM_HEIGHT });
        }
        this.uniRoofs.set(b.id, shapes);
      }
    }
    // A building a landmark draws whole has the landmark's roofs; one drawn in part keeps its block too.
    const grids: RoofGrid[] = [];
    const drawn = new Set<string>();
    for (const [l, grid] of this.landmarkGrids) {
      if (!grid) continue;
      grids.push(grid);
      if (!l.placement.part) for (const id of l.buildings) drawn.add(id);
    }
    const shapes: RoofShape[] = [];
    for (const [id, list] of this.uniRoofs) if (!drawn.has(id)) shapes.push(...list);
    this.contextRoofs ??= (this.lastContext?.buildings ?? []).filter(drawnContext).map((cb) => ({
      rings: [decodeRing(cb.p)],
      top: (this.terrain ? this.terrain.footing(cb.p).base : 0) + cb.h + (cb.roof?.h ?? 0),
    }));
    this.roofMapCache = new RoofMap([...shapes, ...this.contextRoofs], grids);
    // The next landmark waits from the end of this one, its roofs and the map made again.
    if (fresh) this.gridAt = performance.now();
    return this.roofMapCache;
  }

  /**
   * A landmark's roofs as it stands, its y = 0 on its ground and at its full height: an open
   * building squashes every landmark for a while (applyFocus), which its roofs do not keep.
   */
  private landmarkGrid(l: Landmark): RoofGrid | null {
    const form = l.madeForm();
    if (!form) return null;
    const was = l.group.scale.clone();
    l.group.scale.setScalar(l.placement.scale);
    const grid = roofGrid(form) ?? null;
    l.group.scale.copy(was);
    l.group.updateWorldMatrix(false, true);
    return grid;
  }
  /** When the last landmark's roofs were taken, ms (performance.now). */
  private gridAt = -Infinity;

  /** Whether every landmark made so far has brought its roofs as drawn; for tests. */
  roofsReady(): boolean {
    this.roofMap();
    return this.landmarks.every((l) => !l.madeForm() || this.landmarkGrids.has(l));
  }

  /** The highest roof over a point, metres above sea level, as a drone keeps over it; for tests. */
  roofAt(east: number, north: number): number | undefined {
    return this.roofMap()?.at([east, north]);
  }

  /** The ground a University building stands on (see Terrain.footing). */
  private baseOf(b: Building): number {
    return this.footingOf(b).base;
  }

  private footingOf(b: Building): { base: number; low: number; high: number } {
    if (!this.terrain) return { base: 0, low: 0, high: 0 };
    let f = this.bases.get(b.id);
    if (!f) this.bases.set(b.id, (f = this.terrain.footing(b.outline[0]!)));
    return f;
  }

  /**
   * The ground under the map. Rebuilds whatever stands on it: the University buildings, the
   * surroundings, and the open floor.
   */
  setTerrain(terrain: Terrain): void {
    this.terrain = terrain;
    this.bases.clear();
    for (const m of this.terrainMeshes) {
      this.scene.remove(m);
      m.geometry.dispose();
    }
    this.terrainMeshes = terrain.meshes().map((g) => {
      const m = new Mesh(g, this.groundMaterial);
      m.receiveShadow = true;
      m.userData.noPick = true;
      this.scene.add(m);
      return m;
    });
    this.ground.position.y = SEA_PLANE;
    // A walker view lays the plane where the walkers' feet are again (dressGround).
    this.ground.userData.mapY = undefined;
    this.dressGround();
    if (this.campus) this.setCampus(this.campus);
    if (this.lastContext) this.setContext(this.lastContext);
    this.walkers.refresh();
    this.venueAvatars.refresh();
    this.game?.refresh();
    if (this.selection.building) {
      this.rebuildDetail();
      this.rebuildPin();
      this.rebuildLabels();
      this.frameSelection(true);
    }
    this.needsShadow = true;
    this.needsRender = true;
  }

  private floorOutline(b: Building, index: number): FlatRing[][] {
    // A floor without its own outline repeats the one below it. A strip of floor no thicker than a
    // wall is left out, as it is from outside: the Southern Underpass's ground floor would otherwise
    // put a wall 40 m long down Symonds Street.
    let outline: FlatRing[][] | undefined;
    for (const f of b.floors) {
      if (f.outline) outline = f.outline;
      if (f.i === index) break;
    }
    const key = outline ?? b.outline;
    let clean = this.cleanOutlines.get(key);
    if (!clean) this.cleanOutlines.set(key, (clean = withoutStrips(outline ?? [b.outline])));
    return clean;
  }

  private currentFloor(): { b: Building; floor: Floor } | undefined {
    const b = this.selection.building ? this.buildings.get(this.selection.building) : undefined;
    if (!b || b.offMap) return undefined;
    const floor = b.floors.find((f) => f.i === this.selection.floor) ?? b.floors.find((f) => f.i >= 0) ?? b.floors[0];
    return floor ? { b, floor } : undefined;
  }

  private rebuildDetail(): void {
    for (const child of [...this.detailGroup.children]) {
      const m = child as Mesh;
      m.geometry?.dispose();
      // The walls' street facade is shared and kept; the map's materials are the mesh's own.
      const mat = (m.userData.mapMaterial as Material[] | undefined) ?? m.material;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
      else mat?.dispose();
    }
    if (this.interior) disposeGroup(this.interior);
    this.interior = undefined;
    this.detailGroup.clear();
    this.roomMeshes.clear();
    this.planObjects = [];
    this.selectedOutline = undefined;

    const cur = this.currentFloor();
    if (!cur) return;
    const { b, floor } = cur;
    const p = this.palette;
    const H = this.campus?.floorHeight ?? 3.6;
    const facade = { storey: H, bay: WINDOW_BAY, roofGroup: true };

    // The floors below the cut keep the building's walls and windows. Their roofs show where a
    // lower floor reaches out beyond the open one. Floors under the ground are drawn only when the
    // open floor is under it too, as in the campus view.
    const below = new MeshBuilder(true, true, true);
    below.facade = universityFacade(b, H, this.baseOf(b));
    const ground = groundLevel(b);
    for (const f of b.floors) {
      if (f.i >= floor.i) break;
      if (f.i < ground && floor.i >= ground) continue;
      const y = this.floorY(b, f.i);
      const next = b.floors.find((x) => x.i > f.i);
      const top = next ? this.floorY(b, next.i) : y + H;
      for (const poly of this.floorOutline(b, f.i)) below.extrude(poly, y, top, ROOF_TINT, WALL_TINT, true, facade);
    }
    if (below.vertexCount) {
      const geometry = below.build();
      const mesh = new Mesh(geometry, [this.facadeMaterial(b), new MeshLambertMaterial({ color: this.roofColour(b) })]);
      mesh.userData.mapMaterial = mesh.material;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.role = "below";
      mesh.userData.noPick = true;
      const edges = new LineSegments(new EdgesGeometry(geometry, 35), new LineBasicMaterial({ color: p.uniEdge, transparent: true, opacity: 0.45 }));
      edges.userData.role = "belowEdges";
      edges.userData.noPick = true;
      this.detailGroup.add(mesh, edges);
    }

    // The selected floor's slab.
    const y = this.floorY(b, floor.i);
    const slab = new MeshBuilder();
    for (const poly of this.floorOutline(b, floor.i)) slab.extrude(poly, y, y + SLAB);
    const slabMesh = new Mesh(slab.build(), new MeshLambertMaterial({ color: p.slab }));
    slabMesh.castShadow = true;
    slabMesh.receiveShadow = true;
    slabMesh.userData.role = "slab";
    slabMesh.userData.noPick = true;
    this.detailGroup.add(slabMesh);
    const slabEdges = new LineSegments(new EdgesGeometry(slabMesh.geometry, 35), new LineBasicMaterial({ color: p.uniEdge, transparent: true, opacity: 0.5 }));
    slabEdges.userData.role = "slabEdges";
    slabEdges.userData.noPick = true;
    this.detailGroup.add(slabEdges);

    // The open floor's own outer walls, cut at the height of the rooms.
    const cut = new MeshBuilder(true, true, true);
    // The tops of the cut walls are plain wall, not roof.
    cut.facade = { ...universityFacade(b, H, this.baseOf(b)), cap: PART.plain };
    const sy = y + SLAB;
    for (const [outer, ...holes] of this.floorOutline(b, floor.i)) {
      const inner = outer && inset(decodeRing(outer), CUT_WALL_THICKNESS);
      if (inner) {
        const ring = inner.flatMap(([x, z]) => [Math.round(x * 10), Math.round(z * 10)]);
        cut.extrude([outer!, ring], sy, sy + CUT_WALL, ROOF_TINT, WALL_TINT, true, facade);
      }
      // An outline that cannot be inset cleanly, and the rim of a courtyard, get walls of no thickness.
      for (const r of inner ? holes : [outer!, ...holes]) {
        for (let i = 0; i + 1 < r.length; i += 2) {
          const j = (i + 2) % r.length;
          cut.fence(r[i]! / 10, r[i + 1]! / 10, r[j]! / 10, r[j + 1]! / 10, sy, sy + CUT_WALL, WALL_TINT);
        }
      }
    }
    if (cut.vertexCount) {
      const walls = this.facadeMaterial(b);
      // Where a room or a shape meets the outer wall their faces coincide; the outer wall wins.
      walls.polygonOffset = true;
      walls.polygonOffsetFactor = -1;
      walls.polygonOffsetUnits = -1;
      const mesh = new Mesh(cut.build(), [walls, new MeshLambertMaterial({ color: lerpColour(p.accent, this.wallColour(b), 0.2) })]);
      mesh.userData.mapMaterial = mesh.material;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.role = "cut";
      mesh.userData.noPick = true;
      this.detailGroup.add(mesh);
    }
    // Highlight the selected building's outer perimeter in warm accent colour so it stands out among 3D neighbours.
    const hiLines: number[] = [];
    const hiY = sy + CUT_WALL + 0.12;
    for (const [outer] of this.floorOutline(b, floor.i)) {
      if (!outer || outer.length < 6) continue;
      for (let i = 0; i + 1 < outer.length; i += 2) {
        const j = (i + 2) % outer.length;
        hiLines.push(outer[i]! / 10, hiY, -outer[i + 1]! / 10, outer[j]! / 10, hiY, -outer[j + 1]! / 10);
      }
    }
    if (hiLines.length) {
      const hiGeom = new BufferGeometry();
      hiGeom.setAttribute("position", new Float32BufferAttribute(hiLines, 3));
      const hiOutline = new LineSegments(hiGeom, new LineBasicMaterial({ color: p.accent }));
      hiOutline.userData.role = "selectedOutline";
      hiOutline.userData.noPick = true;
      this.detailGroup.add(hiOutline);
    }
    this.rebuildPlan();

    // Rooms on the selected floor, walled on their outlines.
    for (const r of this.roomsByBuilding.get(b.id) ?? []) {
      if (r.f !== floor.i) continue;
      const mesh = new Mesh(roomShell(r), [new MeshLambertMaterial({ color: 0xffffff }), new MeshLambertMaterial({ color: 0xffffff })]);
      mesh.position.y = y + SLAB;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.pick = { type: "room", code: r.code } satisfies Pick;
      this.detailGroup.add(mesh);
      this.roomMeshes.set(r.code, mesh);
    }
    this.styleRooms();
    this.dressBuildings();
  }

  /**
   * A floor mesh for each group of space types and one set of walls and lines for every unnamed
   * shape on the open floor.
   */
  private rebuildPlan(): void {
    for (const o of this.planObjects) {
      this.detailGroup.remove(o);
      o.geometry.dispose();
      (o.material as MeshLambertMaterial | LineBasicMaterial).dispose();
    }
    this.planObjects = [];
    this.planSpaces = [];
    this.showSpace(undefined);
    const cur = this.currentFloor();
    const plan = cur && this.plans.get(cur.b.id);
    const shapes = plan?.floors[cur!.floor.i];
    if (!cur || !plan || !shapes?.length) return;
    const p = this.palette;
    const y = this.floorY(cur.b, cur.floor.i);
    const base = y + SLAB + PLAN_FLOOR;
    const top = y + SLAB + PLAN_WALL;
    const typeOf = plan.typeOf[cur.floor.i] ?? [];
    // One floor mesh for each group, so each takes its colour from the palette.
    const floors = new Map<SpaceKind, MeshBuilder>();
    const walls = new MeshBuilder();
    const lines: number[] = [];
    shapes.forEach((rings, k) => {
      const type = plan.types[typeOf[k]!] ?? { text: "", kind: "other" };
      const kind = type.kind;
      const decoded = rings.map(decodeRing);
      this.planSpaces.push({ flat: rings, rings: decoded, type, at: interiorPoint(decoded[0]!) });
      let mb = floors.get(kind);
      if (!mb) floors.set(kind, (mb = new MeshBuilder()));
      // From the underside of the slab, so a shape that overhangs the floor outline has a base.
      mb.extrude(rings, y, base);
      // Where two shapes share an edge their walls coincide; with one material that cannot show.
      for (const ring of rings) {
        for (let i = 0; i + 1 < ring.length; i += 2) {
          const j = (i + 2) % ring.length;
          const ax = ring[i]! / 10;
          const ay = ring[i + 1]! / 10;
          const bx = ring[j]! / 10;
          const by = ring[j + 1]! / 10;
          walls.fence(ax, ay, bx, by, base, top);
          lines.push(ax, top + 0.02, -ay, bx, top + 0.02, -by);
        }
      }
    });
    const floorMeshes = [...floors].map(([kind, mb]) => {
      const mesh = new Mesh(mb.build(), new MeshLambertMaterial({ color: p.space[kind] }));
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      mesh.userData.role = "plan";
      mesh.userData.kind = kind;
      mesh.userData.noPick = true;
      return mesh;
    });
    const wallMesh = new Mesh(walls.build(), new MeshLambertMaterial({ color: p.planWall }));
    wallMesh.castShadow = true;
    wallMesh.receiveShadow = true;
    wallMesh.userData.role = "planWalls";
    wallMesh.userData.noPick = true;
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(lines, 3));
    const edges = new LineSegments(g, new LineBasicMaterial({ color: p.planEdge, transparent: true, opacity: 0.6 }));
    edges.userData.role = "planEdges";
    edges.userData.noPick = true;
    this.planObjects = [...floorMeshes, wallMesh, edges];
    this.detailGroup.add(...floorMeshes, wallMesh, edges);
  }

  private rebuildDetailColours(): void {
    const p = this.palette;
    const b = this.currentFloor()?.b;
    for (const child of this.detailGroup.children) {
      const role = child.userData.role as string | undefined;
      if ((role === "below" || role === "cut") && b) {
        const [walls, top] = child.userData.mapMaterial as MeshLambertMaterial[];
        walls!.color.setHex(this.wallColour(b));
        walls!.emissiveIntensity = this.openGlow;
        top!.color.setHex(role === "below" ? this.roofColour(b) : lerpColour(p.accent, this.wallColour(b), 0.2));
      }
      if (role === "selectedOutline") ((child as LineSegments).material as LineBasicMaterial).color.setHex(p.accent);
      if (role === "belowEdges") ((child as LineSegments).material as LineBasicMaterial).color.setHex(p.uniEdge);
      if (role === "slab") ((child as Mesh).material as MeshLambertMaterial).color.setHex(p.slab);
      if (role === "slabEdges") ((child as LineSegments).material as LineBasicMaterial).color.setHex(p.uniEdge);
      if (role === "plan") ((child as Mesh).material as MeshLambertMaterial).color.setHex(p.space[child.userData.kind as SpaceKind]);
      if (role === "planWalls") ((child as Mesh).material as MeshLambertMaterial).color.setHex(p.planWall);
      if (role === "planEdges") ((child as LineSegments).material as LineBasicMaterial).color.setHex(p.planEdge);
    }
  }

  private styleRooms(): void {
    const p = this.palette;
    const cur = this.currentFloor();
    if (this.selectedOutline) {
      this.detailGroup.remove(this.selectedOutline);
      this.selectedOutline.geometry.dispose();
      this.selectedOutline = undefined;
    }
    if (this.interior) {
      this.detailGroup.remove(this.interior);
      disposeGroup(this.interior);
      this.interior = undefined;
    }
    for (const [code, mesh] of this.roomMeshes) {
      const room = this.roomsByCode.get(code)!;
      const selected = this.selection.room === code;
      const hovered = this.hovered?.type === "room" && this.hovered.code === code;
      const busy = (this.busy.get(code) ?? 0) > 0;
      const [day, night] = ROOM_COLOURS[room.kind];
      const kindColour = lerpColour(day, night, this.night);
      let colour = kindColour;
      // Rooms with a class in progress are saturated; free rooms are washed towards the slab colour.
      if (this.busy.size > 0 && !busy) colour = lerpColour(colour, p.slab, 0.55);
      if (hovered) colour = lerpColour(colour, 0xffffff, 0.3);
      if (selected) colour = p.accent;
      const [walls, floor] = mesh.material as MeshLambertMaterial[];
      walls!.color.setHex(colour);
      floor!.color.setHex(lerpColour(colour, p.slab, 0.6));
      mesh.scale.y = selected ? ROOM_HEIGHT_SELECTED : busy ? ROOM_HEIGHT * 1.35 : ROOM_HEIGHT;
      // The selected room opens up: its block is replaced by low walls and illustrative furniture.
      mesh.visible = !selected;

      if (selected && cur) {
        this.interior = buildInterior(room, mesh.position.y, kindColour, p.slab);
        this.detailGroup.add(this.interior);
        const pts: number[] = [];
        const top = mesh.position.y + WALL_HEIGHT + 0.04;
        for (let i = 0; i + 1 < room.poly.length; i += 2) pts.push(room.poly[i]! / 10, top, -room.poly[i + 1]! / 10);
        const g = new BufferGeometry();
        g.setAttribute("position", new Float32BufferAttribute(pts, 3));
        this.selectedOutline = new LineLoop(g, new LineBasicMaterial({ color: p.accent }));
        this.selectedOutline.userData.noPick = true;
        this.detailGroup.add(this.selectedOutline);
      }
    }
    this.needsShadow = true;
    this.needsRender = true;
  }

  // -------------------------------------------------------------------------------------------
  // Labels
  // -------------------------------------------------------------------------------------------

  private rebuildLabels(): void {
    if (!this.campus) return;
    const specs: LabelSpec[] = [];
    const cur = this.currentFloor();
    if (cur) {
      const { b, floor } = cur;
      const y = this.floorY(b, floor.i) + SLAB;
      for (const r of this.roomsByBuilding.get(b.id) ?? []) {
        if (r.f !== floor.i) continue;
        const selected = this.selection.room === r.code;
        const busy = this.busy.get(r.code) ?? 0;
        const l = this.opts.roomLabel(r);
        specs.push({
          id: `room:${r.code}`,
          x: r.c[0],
          y: y + (selected ? WALL_HEIGHT + 1.2 : ROOM_HEIGHT) + 0.4,
          z: -r.c[1],
          text: l.text,
          title: l.title,
          priority: (selected ? 1e6 : 0) + (busy ? 5e4 : 0) + r.area,
          className: `lbl-room kind-${r.kind}${selected ? " sel" : ""}${busy ? " busy" : ""}`,
          badge: busy || undefined,
          onClick: () => this.onPick?.({ type: "room", code: r.code }),
        });
      }
      // Signs on stairs, lifts and toilets. They give way to every room label, and lifts and
      // stairs to nothing else; a sign cannot be clicked, so a pointer goes through to the space.
      this.planSpaces.forEach((s, k) => {
        const icon = s.type.icon;
        if (!icon) return;
        specs.push({
          id: `sign:${b.id}:${floor.i}:${k}`,
          x: s.at[0],
          y: y + PLAN_WALL + 0.2,
          z: -s.at[1],
          text: "",
          title: this.opts.signTitle?.(s.type),
          priority: icon === "stairs" || icon === "lift" ? -1e5 : -2e5,
          className: `lbl-sign sign-${icon}`,
        });
      });
      if (this.pin) {
        specs.push({
          id: "pin",
          x: this.pin.at[0],
          y: y + 6,
          z: -this.pin.at[1],
          text: this.pin.text,
          title: this.pin.title,
          priority: 2e6,
          className: "lbl-room lbl-pin sel",
        });
      }
    } else {
      // From a walker's height only the buildings near it are labelled; the rest would crowd the horizon.
      const near = this.viewWalker ? this.walkers.pose(this.viewWalker)?.at : undefined;
      // A game keeps the walker's view clear: the buildings' names wait until it ends.
      const quiet = !!this.game?.on && this.game.quiet && this.view !== "map";
      for (const b of this.campus.buildings) {
        if (b.offMap || quiet) continue;
        if (near && Math.hypot(b.center[0] - near[0], b.center[1] - near[1]) > 260) continue;
        const l = this.opts.buildingLabel(b);
        const badge = this.badges.get(b.id);
        specs.push({
          id: `b:${b.id}`,
          x: b.center[0],
          y: this.baseOf(b) + b.height + 2,
          z: -b.center[1],
          text: l.text,
          sub: l.sub,
          title: l.title,
          priority: (badge ? 1e5 : 0) + b.roomCount * 100 + b.height,
          className: `lbl-building${b.roomCount ? " teach" : ""}${this.hovered?.type === "building" && this.hovered.id === b.id ? " hot" : ""}`,
          badge,
          onClick: () => this.onPick?.({ type: "building", id: b.id }),
        });
      }
    }
    // In a game its walker's own name is left off: it would sit on the villain it faces.
    const player = this.game?.on ? `walker:${this.game.player}` : undefined;
    for (const l of this.walkers.labels()) if (l.id !== player) specs.push(l);
    if (this.game) specs.push(...this.game.labels());
    specs.push(...this.venueAvatars.labels());
    this.labels.set(specs);
    this.needsLabels = true;
    this.needsRender = true;
  }

  /** Call when label text depends on something outside the scene (language change). */
  refreshLabels(): void {
    this.rebuildLabels();
  }

  // -------------------------------------------------------------------------------------------
  // Camera
  // -------------------------------------------------------------------------------------------

  private setCameraAngles(azimuthDeg: number, polarDeg: number): void {
    const az = (azimuthDeg * Math.PI) / 180;
    const po = (polarDeg * Math.PI) / 180;
    const t = this.controls.target;
    this.camera.position.set(
      t.x + CAMERA_DISTANCE * Math.sin(po) * Math.sin(az),
      t.y + CAMERA_DISTANCE * Math.cos(po),
      t.z + CAMERA_DISTANCE * Math.sin(po) * Math.cos(az),
    );
    this.camera.lookAt(t);
  }

  /** Moves the camera target and zoom, keeping the viewing angle. */
  flyTo(target: Vector3, zoom: number, animate = true): void {
    // Between areas of the map there is nothing drawn to fly over: jump.
    if (target.distanceTo(this.controls.target) > JUMP_DISTANCE) animate = false;
    // The ground is a square round what is shown; it follows a move to another area.
    if (Math.hypot(target.x - this.ground.position.x, target.z - this.ground.position.z) > 2000) {
      this.ground.position.set(target.x, 0, target.z);
      // In a walker view the plane stays where a walker's feet are, and goes back here after (dressGround).
      const plane = this.ground.userData as { mapY?: number };
      if (plane.mapY !== undefined) {
        plane.mapY = 0;
        this.ground.position.y += GROUND_PAINT;
      }
      this.needsShadow = true;
    }
    const fromT = this.controls.target.clone();
    const fromZ = this.camera.zoom;
    const offset = this.camera.position.clone().sub(this.controls.target);
    const z = Math.max(this.controls.minZoom, Math.min(this.controls.maxZoom, zoom));
    const apply = (k: number) => {
      const e = easeInOut(k);
      this.controls.target.lerpVectors(fromT, target, e);
      this.camera.position.copy(this.controls.target).add(offset);
      this.camera.zoom = Math.exp(Math.log(fromZ) + (Math.log(z) - Math.log(fromZ)) * e);
      this.camera.updateProjectionMatrix();
      this.needsRender = true;
      this.needsLabels = true;
      // A zoom alone moves no control, so nothing else says that the landmarks may now be near or far.
      this.needsLandmarks = true;
    };
    this.tweens = this.tweens.filter((t) => t.step !== this.cameraStep);
    if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      apply(1);
      return;
    }
    const dist = fromT.distanceTo(target);
    this.cameraStep = apply;
    this.tweens.push({ start: performance.now(), duration: Math.min(1400, 550 + dist * 0.9), step: apply });
  }
  private cameraStep?: (k: number) => void;

  /**
   * Shifts the picture inside the viewport so the point of interest is not hidden behind the
   * panels: fractions of the viewport, +x moves the map right and +y moves it up.
   */
  setViewShift(x: number, y: number, animate = true): void {
    const from = this.shift.clone();
    const to = new Vector2(x, y);
    if (from.equals(to)) return;
    const step = (k: number) => {
      this.shift.lerpVectors(from, to, easeInOut(k));
      this.applyViewShift();
    };
    this.tweens = this.tweens.filter((tw) => tw.step !== this.shiftStep);
    if (!animate || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      step(1);
      return;
    }
    this.shiftStep = step;
    this.tweens.push({ start: performance.now(), duration: 600, step });
  }
  private shift = new Vector2(0, 0);
  private shiftStep?: (k: number) => void;

  private applyViewShift(): void {
    const w = this.width;
    const h = this.height;
    if (this.shift.x === 0 && this.shift.y === 0) this.camera.clearViewOffset();
    else this.camera.setViewOffset(w, h, -this.shift.x * w, this.shift.y * h, w, h);
    this.camera.updateProjectionMatrix();
    this.needsRender = true;
    this.needsLabels = true;
  }

  /** Zoom at which a box of the given size (metres) fills `fill` of the viewport. */
  private zoomToFit(w: number, d: number, fill: number): number {
    const aspect = this.width / this.height;
    const size = Math.max(Math.hypot(w, d), 12);
    const byHeight = (VIEW_HEIGHT * fill) / size;
    const byWidth = (VIEW_HEIGHT * aspect * fill) / size;
    return Math.min(byHeight, byWidth);
  }

  /**
   * Where to look and how far to zoom so that the open floor, as the camera sees it from its
   * present angle, fills the share of the screen that the panels leave free.
   */
  private floorFrame(b: Building, floor: Floor): { centre: Vector3; zoom: number } {
    const y = this.floorY(b, floor.i);
    return this.outlineFrame(this.floorOutline(b, floor.i), y, [y, y + SLAB + CUT_WALL]);
  }

  /**
   * Where to look and how far to zoom so that outlines (polygons of rings, decimetres), stood
   * between the heights given, fill the share of the screen that the panels leave free; the centre
   * is moved along the line of sight to height `y`.
   */
  private outlineFrame(polys: FlatRing[][], y: number, heights: number[]): { centre: Vector3; zoom: number } {
    this.camera.updateMatrixWorld();
    const right = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 0);
    const up = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 1);
    const back = new Vector3().setFromMatrixColumn(this.camera.matrixWorld, 2);
    const across = [Infinity, -Infinity];
    const down = [Infinity, -Infinity];
    const v = new Vector3();
    for (const [outer] of polys) {
      for (let i = 0; outer && i + 1 < outer.length; i += 2) {
        for (const h of heights) {
          v.set(outer[i]! / 10, h, -outer[i + 1]! / 10);
          const a = v.dot(right);
          const d = v.dot(up);
          across[0] = Math.min(across[0]!, a);
          across[1] = Math.max(across[1]!, a);
          down[0] = Math.min(down[0]!, d);
          down[1] = Math.max(down[1]!, d);
        }
      }
    }
    // A very small floor is still shown with some of the street round it.
    const w = Math.max(across[1]! - across[0]!, 30);
    const h = Math.max(down[1]! - down[0]!, 22);
    const [fillW, fillH] = this.width <= 720 ? FLOOR_FILL.narrow : FLOOR_FILL.wide;
    const zoom = Math.min((VIEW_HEIGHT * fillH) / h, (VIEW_HEIGHT * (this.width / this.height) * fillW) / w);
    // The middle of the floor on screen, moved along the line of sight to the floor's height.
    const a = (across[0]! + across[1]!) / 2;
    const d = (down[0]! + down[1]!) / 2;
    const centre = right.multiplyScalar(a).add(up.multiplyScalar(d));
    centre.addScaledVector(back, (y - centre.y) / back.y);
    return { centre, zoom };
  }

  private frameSelection(animate: boolean): void {
    const cur = this.currentFloor();
    if (!cur) {
      // A building with no floors (a school in the Buildings form) is framed as its block.
      const b = this.selection.building ? this.buildings.get(this.selection.building) : undefined;
      if (b && !b.offMap && b.floors.length === 0) {
        const base = this.baseOf(b);
        const { centre, zoom } = this.outlineFrame([b.outline], base, [base, base + b.height]);
        this.flyTo(centre, zoom, animate);
      }
      return;
    }
    const { b, floor } = cur;
    const y = this.floorY(b, floor.i);
    const { centre, zoom: floorZoom } = this.floorFrame(b, floor);
    const room = this.selection.room ? this.roomsByCode.get(this.selection.room) : undefined;
    if (!room && this.pin) {
      this.flyTo(new Vector3(this.pin.at[0], y, -this.pin.at[1]), floorZoom * 1.4, animate);
      return;
    }
    if (room && room.b === b.id && room.f === floor.i) {
      const [x0, z0, x1, z1] = ringsBounds([room.poly]);
      // Zoom in on the room but keep enough of the floor in view to stay oriented.
      const roomZoom = this.zoomToFit(x1 - x0, z1 - z0, 0.42);
      this.flyTo(new Vector3(room.c[0], y, -room.c[1]), Math.max(floorZoom, Math.min(roomZoom, floorZoom * 3)), animate);
      return;
    }
    this.flyTo(centre, floorZoom, animate);
  }

  /** Shows a whole campus. `center` is [east, north] in metres; `ownArea`, that it stands in an area of the map of its own. */
  showCampus(center: [number, number], span: number, animate = true, ownArea = false): void {
    // The ground is foreshortened by the tilted camera, so height is the looser constraint.
    // On a portrait phone the campus cannot fit across, so frame its central strip instead.
    const aspect = this.width / this.height;
    const zoom = Math.min((VIEW_HEIGHT * aspect) / (span * 0.56), VIEW_HEIGHT / (span * 0.72));
    this.campusCentre.set(center[0], 0, -center[1]);
    this.campusOwnArea = ownArea;
    if (!this.currentFloor()) this.fitShadow();
    this.flyTo(new Vector3(center[0], this.groundAt(center[0], center[1]), -center[1]), zoom, animate);
  }

  // -------------------------------------------------------------------------------------------
  // Walkers
  // -------------------------------------------------------------------------------------------

  /** What the walkers walk round and along, for the walker commands. */
  walkingMap(): WalkMap | undefined {
    return this.walkMap();
  }

  /** The view now: from above, or behind or through the eyes of a walker. */
  get walkerView(): WalkerView {
    return this.view;
  }

  /** Which walker the walker views follow. */
  get viewedWalker(): string | undefined {
    return this.viewWalker;
  }

  /**
   * Switches between the model seen from above and the views that go with a walker: from behind
   * it, or through its eyes, in perspective at its height. Back on the map, the camera flies to
   * where the walker got to.
   */
  setWalkerView(view: WalkerView, name?: string): void {
    if (view !== "map" && (!name || !this.walkers.has(name))) view = "map";
    this.aerial = undefined;
    this.camGlide = undefined;
    this.street.setFogScale(1);
    const was = this.viewWalker;
    if (was) {
      this.walkers.figure(was)?.setHeadVisible(true);
      if (!this.game?.on) this.walkers.figure(was)?.setRingVisible(true);
      const drone = this.walkers.droneOf(was);
      if (drone) drone.root.visible = true;
      const veh = this.walkers.vehicleGroupOf(was);
      if (veh) veh.visible = true;
    }
    const from = this.view;
    this.view = view;
    this.viewWalker = view === "map" ? undefined : name;
    this.controls.enabled = view === "map";
    const ride = name ? this.walkers.rideOf(name) : undefined;
    if (view === "eyes") {
      this.walkers.figure(name!)?.setHeadVisible(false);
      this.walkers.figure(name!)?.setRingVisible(false);
      this.eyes = { yaw: 0, pitch: EYES_PITCH[ride ?? "walk"] };
    }
    if (view === "follow" && from !== "follow") this.follow = { ...FOLLOW[ride ?? "walk"] };
    this.viewRide = ride;
    if (view === "map" && from !== "map" && was) {
      const pose = this.walkers.pose(was);
      if (pose) this.flyTo(new Vector3(pose.at[0], pose.height, -pose.at[1]), Math.max(this.camera.zoom, 4), false);
    }
    this.renderer.domElement.style.cursor = view === "map" ? "" : "grab";
    this.persp.fov = view === "eyes" ? EYES_FOV : FOLLOW_FOV;
    this.persp.near = view === "eyes" ? EYES_NEAR : FOLLOW_NEAR;
    this.persp.updateProjectionMatrix();
    // The street look goes on before the palette, which then lights it (lightStreet).
    const mood = this.mood;
    if (view === "map") this.street.exit();
    else this.street.enter();
    this.dressBuildings();
    this.applyPalette();
    // By night the colours change with the view (mood): the open floor's too. applyFocus restyles the buildings.
    if (this.mood !== mood) {
      this.styleRooms();
      this.rebuildDetailColours();
      this.rebuildPin();
    }
    this.applyFocus();
    this.fitShadow();
    this.rebuildLabels();
    this.placeWalkerCamera(1, true);
    this.needsShadow = true;
    this.needsRender = true;
    this.needsLabels = true;
  }

  /**
   * The walker view's camera, following its walker: `dt` seconds since the last frame, or `snap`
   * to put it in place at once, as after a change of view.
   */
  private placeWalkerCamera(dt: number, snap = false): void {
    if (this.view === "map") return;
    if (this.aerial) {
      const pose = this.viewWalker ? this.walkers.pose(this.viewWalker) : undefined;
      if (!pose) {
        this.aerial = undefined;
        this.setWalkerView("map");
        return;
      }
      // From the air the walker's mount is drawn, whichever view it came from.
      const drone = this.walkers.droneOf(this.viewWalker!);
      if (drone) drone.root.visible = true;
      const veh = this.walkers.vehicleGroupOf(this.viewWalker!);
      if (veh) veh.visible = true;
      this.placeAerial(pose);
    } else this.placeWalkerView(dt, snap);
    const e = snap ? 1 : this.glideCamera();
    // The street's haze thins as the camera goes up, and comes back as it comes down.
    this.street.setFogScale(this.aerial ? 1 + (AERIAL.fog - 1) * e : AERIAL.fog + (1 - AERIAL.fog) * (this.camGlide ? e : 1));
  }

  private placeWalkerView(dt: number, snap: boolean): void {
    const pose = this.viewWalker ? this.walkers.pose(this.viewWalker) : undefined;
    if (!pose) {
      this.setWalkerView("map");
      return;
    }
    const [x, y] = pose.at;
    // On the scooter or in the air, the view stands back as far as suits it, and the drone's
    // camera looks down a little.
    if (pose.ride !== this.viewRide) {
      this.viewRide = pose.ride;
      this.follow = { ...this.follow, elevation: FOLLOW[pose.ride].elevation, distance: FOLLOW[pose.ride].distance };
      this.eyes = { ...this.eyes, pitch: EYES_PITCH[pose.ride] };
      // Boarding under mouse-look, the view goes behind the vehicle.
      if (this.mouseLooking && isVehicle(pose.ride)) this.follow.yaw = this.eyes.yaw = 0;
    }
    // Seen through the drone's, vehicle's, or Exo-Suit's camera, the mount itself is not drawn.
    const drone = this.walkers.droneOf(this.viewWalker!);
    if (drone) drone.root.visible = this.view !== "eyes";
    const veh = this.walkers.vehicleGroupOf(this.viewWalker!);
    if (veh) veh.visible = this.view !== "eyes";
    // Walked by hand, the view comes round to the way the walker goes, as in a game, unless a
    // finger or the mouse is turning it: so that forward on the stick is forward on the screen.
    // By the clock, so that it comes round on a renderer that takes a second or more a frame too.
    const vCam = this.game?.on ? this.game.vehicleCamera() : undefined;
    const flying = pose.ride === "fly" || !!vCam?.flying;
    // In a fight the view from behind comes round onto the line from the foe through the walker,
    // so that both are in the picture: always for a foe locked on to and for the boss, and for
    // others unless the visitor turned the view in the last moments.
    const focus = this.view === "follow" && !flying && !pose.indoor && this.game?.on ? this.game.fightFocus() : undefined;
    const fight = this.fight;
    let framing = false;
    if (focus) {
      const sep = Math.hypot(focus.at[0] - x, focus.at[1] - y);
      framing = focus.hard || (!this.drag && performance.now() - fight.turnedAt > FIGHT_HANDS_OFF);
      if (framing) {
        // Kept as a bearing, so that the walker turning to its blow does not swing the view with it;
        // a foe on top of the walker gives no line to stand on, and the view keeps the way it looks.
        const cur = fight.held ? fight.yaw : pose.heading + this.follow.yaw;
        if (!fight.held) fight.yawV = 0;
        fight.yaw = cur;
        if (sep > 1.5 || focus.lane !== undefined) {
          // Off the line of a charge, to the side it is on; and turned a little to open ground where
          // a wall behind the walker would bring it in against the walker's back. A charge about to
          // pass the walker is followed to where it will end, ahead of time: the view comes round as
          // the foe goes by, so that it is not left at the edge of the picture when it stops.
          const ahead = focus.lane !== undefined && focus.passIn < (this.persp.aspect < 1 ? FIGHT_CHARGE_LEAD_UPRIGHT : FIGHT_CHARGE_LEAD);
          const to = ahead ? focus.laneEnd : focus.at;
          const line = (Math.atan2(to[0] - x, to[1] - y) * 180) / Math.PI + FIGHT_OFFSET;
          const dodge = this.persp.aspect < 1 ? LANE_DODGE_UPRIGHT : LANE_DODGE;
          const want = ahead ? line : dodgeLane(line, focus.lane, cur, dodge) + (focus.lane === undefined ? this.fightWallTurn(x, y, line, dt) : 0);
          const off = ((((want - cur) % 360) + 540) % 360) - 180;
          // A spring held at its critical damping: it gathers speed and settles without a jerk at
          // either end, and comes round as far as an easing at `rate` does in the same time.
          const rate = ahead ? FIGHT_CHARGE_RATE : focus.lane !== undefined ? 7 : focus.hard ? 4 : 2.5;
          if (snap || dt >= 1) {
            fight.yaw += off;
            fight.yawV = 0;
          } else {
            const w = rate * 1.8;
            const e = Math.exp(-w * dt);
            const y0 = -off;
            const v0 = fight.yawV;
            const y1 = (y0 + (v0 + w * y0) * dt) * e;
            fight.yawV = (v0 - w * (v0 + w * y0) * dt) * e;
            fight.yaw += y1 - y0;
          }
        } else fight.yawV = 0;
        this.follow.yaw = (((fight.yaw - pose.heading) % 360) + 360) % 360;
      }
      // The foe framed glides from one to the next.
      const k = snap || dt >= 1 || fight.k < 0.01 ? 1 : 1 - Math.exp(-dt * 6);
      fight.at[0] += (focus.at[0] - fight.at[0]) * k;
      fight.at[1] += (focus.at[1] - fight.at[1]) * k;
      fight.foot += (focus.foot - fight.foot) * k;
      fight.top += (focus.top - fight.top) * k;
    }
    fight.held = framing;
    {
      const want = framing ? 1 : 0;
      fight.k = snap || dt >= 1 ? want : fight.k + (want - fight.k) * (1 - Math.exp(-dt * 3));
      if (fight.k < 0.002) fight.k = 0;
    }
    // A little wider in a fight, more on a phone held upright, where a big foe is wider than the picture.
    if (this.view === "follow") {
      const fov = FOLLOW_FOV + fight.k * (this.persp.aspect < 1 ? FIGHT_WIDEN_UPRIGHT : FIGHT_WIDEN);
      if (Math.abs(fov - this.persp.fov) > 0.01) {
        this.persp.fov = fov;
        this.persp.updateProjectionMatrix();
        this.needsRender = true;
        this.needsLabels = true;
      }
    }
    // Steered by the game's stick, the view comes round behind the walker as it runs on away from
    // it, less as it runs across the picture, and not at all as it runs at the camera: the stick is
    // read against the camera, and a view that swung round as the walker came towards it would
    // send it back the way it came.
    const stickPace = this.walkers.stickPace(this.viewWalker!);
    // The view from behind is kept as a turn from the way the walker faces. Steered by the game's
    // stick, the walker turning does not turn the view with it: it stays where it looks, and comes
    // round behind the walker only as below.
    if (stickPace !== undefined && !framing && !snap && this.view === "follow" && this.followHeading !== undefined) {
      const dh = ((((pose.heading - this.followHeading) % 360) + 540) % 360) - 180;
      this.follow.yaw = (((this.follow.yaw - dh) % 360) + 360) % 360;
    }
    this.followHeading = pose.heading;
    // Under mouse-look on foot or in the Exo-Suit the view keeps the bearing the mouse gave it, however the walker turns.
    if (this.mouseLooking && !isVehicle(pose.ride)) this.mouseYaw ??= this.viewBearing(pose.heading);
    else this.mouseYaw = undefined;
    if (this.mouseYaw !== undefined) this.follow.yaw = this.eyes.yaw = (((this.mouseYaw - pose.heading) % 360) + 360) % 360;
    const driving = !!this.game?.on && this.game.inVehicle();
    const swing = driving
      ? this.game!.vehicleMoving()
        ? 1
        : 0
      : stickPace === undefined
        ? this.walkers.handForward(this.viewWalker!) !== 0
          ? 1
          : 0
        : stickPace > 0.3
          ? ((1 + Math.cos(((this.view === "eyes" ? this.eyes.yaw : this.follow.yaw) * Math.PI) / 180)) / 2) ** 2
          : 0;
    // On a vehicle the view comes back behind it once the mouse has rested, as after a drag.
    const mouseHolds = this.mouseYaw !== undefined || performance.now() - this.mouseMovedAt < MOUSE_LOOK.rest;
    if (!framing && !snap && !this.drag && swing > 0 && !mouseHolds) {
      const k = Math.exp(-dt * 2.5 * swing);
      if (this.view === "eyes") this.eyes.yaw = towardsAhead(this.eyes.yaw, k);
      else this.follow.yaw = towardsAhead(this.follow.yaw, k);
    }
    if (this.view === "eyes") {
      const yaw = ((pose.heading + this.eyes.yaw) * Math.PI) / 180;
      const pitch = (this.eyes.pitch * Math.PI) / 180;
      const eyeY = pose.eye + (vCam?.lift ?? 0);
      this.persp.position.set(x, eyeY, -y);
      this.persp.lookAt(x + Math.sin(yaw) * Math.cos(pitch), eyeY + Math.sin(pitch), -y - Math.cos(yaw) * Math.cos(pitch));
    } else {
      const yaw = ((pose.heading + this.follow.yaw) * Math.PI) / 180;
      const up = (this.follow.elevation * Math.PI) / 180;
      const aimY = pose.aim + (vCam?.lift ?? 0);
      let d = vCam ? Math.max(this.follow.distance, vCam.distance) : this.follow.distance;
      // In a fight it stands back as far as it must for the walker and the whole of the foe: a boss is tall.
      if (focus && framing) {
        const ahead = (focus.at[0] - x) * Math.sin(yaw) + (focus.at[1] - y) * Math.cos(yaw);
        const half = (this.persp.fov * Math.PI) / 360;
        const shot = this.fightShot;
        shot.walkerFoot = pose.height;
        shot.walkerTop = pose.height + 1.9;
        shot.base = pose.aim + 0.15;
        shot.tanUp = Math.tan(up);
        shot.ahead = ahead;
        shot.foeFoot = focus.foot;
        shot.foeTop = focus.top;
        shot.foeHalf = focus.half;
        shot.halfFov = half;
        shot.tanHalfWide = Math.tan(half) * this.persp.aspect;
        // The clear band of the picture (shares of its height from the top): under the panels at
        // its top, and over the boss's bar; on a phone held upright, under the boss's bar and the
        // vitals, the walker between the stick and the buttons and the foe over them.
        const upright = this.persp.aspect < 1;
        shot.top = upright ? FIGHT_BAND_UPRIGHT[0] : FIGHT_BAND[0];
        shot.bottom = upright ? FIGHT_BAND_UPRIGHT[1] : FIGHT_BAND[1];
        shot.foeBottom = upright ? FIGHT_BAND_UPRIGHT[2] : FIGHT_BAND[2];
        shot.wide = upright ? 0.8 : 0.7;
        // Out of the way of a charge before it comes.
        shot.minReach = Math.max(Math.cos(up) * d, focus.lane !== undefined ? (upright ? FIGHT_LANE_REACH_UPRIGHT : FIGHT_LANE_REACH) : 0);
        shot.maxReach = FIGHT_REACH;
        const f = frameFight(shot, this.fightFrame);
        // Out at once nearly, for a foe that rushes in; back in slowly.
        const k = snap || dt >= 1 || fight.k < 0.01 ? 1 : 1 - Math.exp(-dt * (f.reach > fight.reach ? 12 : 1.2));
        fight.reach += (f.reach - fight.reach) * k;
        // A foe that cannot be framed with the walker from anywhere behind it (high on a roof over a
        // lane, or come round under the camera): the camera stays as near as when walking, turned to
        // the foe and pitched to keep the walker in the clear band (bandPitch), rather than going far
        // back and up to look down on the walker's head with the foe off the picture all the same.
        const fit = f.fits ? 1 : 0;
        fight.fit = snap || dt >= 1 ? fit : fight.fit + (fit - fight.fit) * (1 - Math.exp(-dt * 2));
      }
      // How far the framing applies: the fight's camera, as far as the walker and its foe fit.
      const fk = fight.k * fight.fit;
      if (fk > 0) d += (Math.max(d, fight.reach / Math.cos(up)) - d) * fk;
      // The game's nudges: in on the boss as it changes phase, and over the right shoulder while
      // the walker strikes, so that the swing is not hidden behind its body.
      const nudge = this.game?.on ? this.game.cameraNudge() : undefined;
      if (nudge && nudge.push > 0) d *= 1 - (this.persp.aspect < 1 ? FIGHT_PUSH_IN_UPRIGHT : FIGHT_PUSH_IN) * nudge.push;
      // A wall between the walker and the camera would hide it: the camera comes in front of the wall.
      let blocked = false;
      let reach = Math.cos(up) * d;
      const map = pose.indoor ? undefined : this.walkMap();
      const back: [number, number] = [x - Math.sin(yaw) * reach, y - Math.cos(yaw) * reach];
      // Never in a foe or right against it: out from its middle past its body, and a little more. This
      // comes before the walls, which still bring the camera in (and up) when they must; and the
      // camera goes there quickly, ahead of a foe that rushes at it.
      let pushed = false;
      if (focus && fight.k > 0) {
        const c = clearOf(back, focus.at, focus.body + FIGHT_CLEAR, this.fightClear);
        pushed = Math.hypot(c[0] - back[0], c[1] - back[1]) > 0.3;
        back[0] += (c[0] - back[0]) * fight.k;
        back[1] += (c[1] - back[1]) * fight.k;
        reach = Math.hypot(back[0] - x, back[1] - y);
        d = Math.max(d, reach / Math.cos(up));
      }
      const wantD = d;
      // A drone flies over the walls: what hides it is a roof, or the ground, higher than the line to the camera.
      const roofs = flying ? this.roofMap() : undefined;
      if (flying && reach > 1) {
        const n = Math.ceil(reach);
        for (let i = 1; i <= n; i++) {
          const t = i / n;
          const p: [number, number] = [x + (back[0] - x) * t, y + (back[1] - y) * t];
          const under = Math.max(this.groundAt(p[0], p[1]), roofs?.at(p) ?? -Infinity);
          if (under + 0.6 > aimY + 0.15 + Math.sin(up) * d * t) {
            d = Math.max(1.2, (t * reach - 0.6) / Math.cos(up));
            blocked = true;
            break;
          }
        }
      } else if (map && reach > 1) {
        const t = map.wallAlong([x, y], back);
        if (t !== undefined) {
          d = Math.max(1.2, (t * reach - 0.6) / Math.cos(up));
          blocked = true;
        }
      }
      let cy = aimY + 0.15 + Math.sin(up) * d;
      // In a fight, a wall that brings the camera in sends it up as well, to see over the walker to its foe.
      if (blocked && fk > 0) cy += Math.min(FIGHT_WALL_RISE, Math.max(0, wantD - d) * 0.6) * fk;
      const side = nudge ? nudge.side * SHOULDER : 0;
      // Along the line to the place behind the walker, as far as the walls let it go.
      const along = Math.cos(up) * d;
      const ux = reach > 1e-6 ? (back[0] - x) / reach : -Math.sin(yaw);
      const un = reach > 1e-6 ? (back[1] - y) / reach : -Math.cos(yaw);
      const cx = x + ux * along + Math.cos(yaw) * side;
      const cn = y + un * along - Math.sin(yaw) * side;
      // Never under the ground behind a walker on a slope, nor in a roof behind a drone.
      cy = Math.max(cy, this.groundAt(cx, cn) + 0.8, (roofs?.at([cx, cn]) ?? -Infinity) + 0.8);
      // It glides after the walker, but out from behind a wall at once.
      // The faster the walker or its ride goes, the quicker the glide: it is never left more than FOLLOW_LAG metres behind.
      const k = dt >= 1 || blocked ? 1 : 1 - Math.exp(-dt * (pushed ? 18 : Math.max(7, pose.pace / FOLLOW_LAG)));
      const want = this._camPoint.set(cx, cy, -cn);
      const mouseTurns = this.mouseYaw !== undefined || performance.now() - this.mouseMovedAt < MOUSE_LOOK.rest;
      const p = this.persp.position;
      if (k >= 1) p.copy(want);
      else if (fight.k > 0 || mouseTurns) {
        // Under mouse-look the bearing follows the mouse at once. In a fight its bearing round the walker is already eased (fight.yaw): it glides only in and
        // out and up and down, so that it is never left behind as it comes round quickly after a
        // charge, to catch up in one frame when a wall brings it in.
        const cb = Math.atan2(p.x - x, -p.z - y);
        const wb = Math.atan2(cx - x, cn - y);
        const turnBy = ((((wb - cb) % (2 * Math.PI)) + 3 * Math.PI) % (2 * Math.PI)) - Math.PI;
        const b = cb + turnBy * (mouseTurns ? 1 : k + (1 - k) * fight.k);
        const cd = Math.hypot(p.x - x, -p.z - y);
        const dd = cd + (Math.hypot(cx - x, cn - y) - cd) * k;
        p.set(x + Math.sin(b) * dd, p.y + (cy - p.y) * k, -(y + Math.cos(b) * dd));
      } else p.lerp(want, k);
      // Wherever the glide took it, never in the foe or on the walker: a lunge, a dodge or a knock
      // back next to the boss swings the line round fast, and the arc the camera comes round on can
      // cross the boss beside the walker.
      if (focus && fight.k > 0) {
        const c = this.fightClear;
        c[0] = p.x;
        c[1] = -p.z;
        const w = this._walkerAt;
        w[0] = x;
        w[1] = y;
        keepClear(c, w, focus.at, focus.body + FIGHT_INSIDE, FIGHT_NEAR, c);
        if (c[0] !== p.x || c[1] !== -p.z) {
          p.x = c[0];
          p.z = -c[1];
          p.y = Math.max(p.y, this.groundAt(c[0], c[1]) + 0.8);
        }
      }
      const look = this.fightLook.set(x + Math.sin(yaw) * 2 + Math.cos(yaw) * side * 0.35, aimY, -y - Math.cos(yaw) * 2 + Math.sin(yaw) * side * 0.35);
      if (fight.k > 0) {
        // Looking at the pitch that centres the walker and the foe from where the camera is now, so
        // that they stay framed while it glides, or when a wall has brought it in.
        const p = this.persp.position;
        let sy = Math.sin(yaw);
        let ny = Math.cos(yaw);
        // Towards the walker from where the camera is: moved off its line to keep clear of a foe, it
        // still looks at the walker, which stays in the middle of the picture.
        const hx = x - p.x;
        const hn = y + p.z;
        const hl = Math.hypot(hx, hn);
        if (hl > 0.5) (sy = hx / hl), (ny = hn / hl);
        const toWalker = Math.max(0.5, (x - p.x) * sy + (y + p.z) * ny);
        const ahead = (fight.at[0] - p.x) * sy + (fight.at[1] + p.z) * ny;
        const toFoe = Math.max(0.5, ahead);
        const a0 = Math.atan2(pose.height - p.y, toWalker);
        const a1 = Math.atan2(pose.height + 1.9 - p.y, toWalker);
        // A foe beside the camera or behind it cannot be in the picture: the walker alone sets the
        // pitch then, rather than the view tipping straight down after a foe at the camera's feet.
        const seen = ahead > Math.min(2, toWalker * 0.5);
        const b0 = seen ? Math.atan2(fight.foot - p.y, toFoe) : a0;
        const b1 = seen ? Math.atan2(fight.top - p.y, toFoe) : a1;
        const shot = this.fightShot;
        shot.halfFov = (this.persp.fov * Math.PI) / 360;
        const pitch = bandPitch(Math.max(a1, b1), Math.min(a0, a1), Math.min(b0, b1), shot).pitch;
        const c = Math.cos(pitch) * 10;
        look.lerp(this._camPoint.set(p.x + sy * c, p.y + Math.sin(pitch) * 10, p.z - ny * c), fight.k);
      }
      this.persp.lookAt(look);
    }
    // No crown between the camera and the walker or its foe while the fight's camera is on.
    const trees = this.street.trees;
    if (trees && (fight.k > 0 || fight.cut)) {
      trees.clearLine(fight.k, this.persp.position, pose.at, fight.at);
      fight.cut = fight.k > 0;
    }
    // A blow in the game shakes the view a little; it settles back on the walker by itself.
    if (this.game?.on) this.persp.position.add(this.game.shake(this.shakeBy));
    this.persp.updateMatrixWorld();
    // The shadows follow the walker round the map.
    if (Math.hypot(this.shadowCentre.x - x, this.shadowCentre.z + y) > 70) this.fitShadow();
    // Draw only when the view moved: a walker standing still in a still view costs nothing. Not
    // also after a long frame: where a frame takes a second (a software renderer), each frame drawn
    // for that reason made the next one long too, and a still view was drawn again for ever.
    const e = this.persp.matrixWorld.elements;
    const moved = !this.lastView || e.some((v, i) => Math.abs(v - this.lastView![i]!) > 1e-5);
    if (moved) {
      this.lastView = e.slice();
      this.needsRender = true;
      this.needsLabels = true;
      this.needsLandmarks = true;
    }
  }

  /** Makes Study Quest's world the first time it is asked for, from its own chunk (app/gameState.ts). */
  withGame(World: typeof GameWorld): GameWorld {
    if (this.game) return this.game;
    const game = new World({
      groundAt: (x, y) => this.groundAt(x, y),
      walkMap: () => this.walkMap(),
      roofs: () => this.roofMap(),
      buildings: () => this.campus?.buildings ?? [],
      walker: (name) => this.walkers.state(name),
      shove: (name, dx, dy) => this.walkers.shove(name, dx, dy),
      face: (name, bearing) => this.walkers.turn(name, bearing, true),
      paceScale: (name, k) => this.walkers.setPaceScale(name, k),
      camera: () => this.activeCamera,
      viewSize: () => ({ width: this.width, height: this.height }),
      act: (name, move, opts) => this.walkers.figure(name)?.play(move, opts),
      strafe: (name, at) => this.walkers.setFace(name, at),
      intent: (name) => this.walkers.intent(name),
      jump: (name) => this.walkers.jump(name),
      jumpable: (name, can) => this.walkers.setJumpable(name, can),
      pen: (name, on) => this.walkers.figure(name)?.setPen(on),
      ring: (name, on) => this.walkers.figure(name)?.setRingVisible(on),
      bodyVisible: (name, on) => {
        const fig = this.walkers.figure(name);
        if (!fig) return;
        fig.root.visible = on;
        fig.changedNow();
      },
      scooterPose: (name, on, speed, turnRate, dt) => {
        const fig = this.walkers.figure(name);
        if (!fig) return;
        fig.setGameScooter(on, speed, turnRate, dt);
        if (fig.takeChanged() || on) this.needsRender = true;
      },
      context: () => this.lastContext,
      lite: () => this.basicTier,
      drivePose: (name, at, heading) => {
        this.walkers.teleport(name, at);
        this.walkers.turn(name, heading, true, true);
        this.needsRender = true;
      },
      teleport: (name, at, heading) => {
        this.walkers.teleport(name, at);
        this.walkers.turn(name, heading, true, true);
        // The view comes with it at once, behind it, not gliding across the campus.
        if (this.viewWalker === name) {
          this.follow = { ...this.follow, yaw: 0 };
          this.placeWalkerCamera(1, true);
        }
        this.needsRender = true;
      },
    }, this.gameOverlayParent);
    this.scene.add(game.group);
    this.game = game;
    return game;
  }

  /** The walker view's camera matrix when last drawn. */
  private lastView?: number[];
  /**
   * The fight's camera (placeWalkerCamera): how far it has come in, 0-1; metres back it frames
   * from; the bearing it looks along and whether it held
   * it last frame; the foe framed, metres east and north, and its feet and top; when the visitor
   * last turned the view (performance.now); whether trees are left out of the picture now.
   */
  private fight = { k: 0, reach: 0, yaw: 0, yawV: 0, held: false, at: [0, 0] as [number, number], foot: 0, top: 0, turnedAt: -Infinity, cut: false, turn: 0, turnWant: 0, turnAt: 0, fit: 1 };
  private fightClear: [number, number] = [0, 0];
  private _viewDir = new Vector3();
  private _walkerAt: [number, number] = [0, 0];
  /** The way the walker followed faced at the last frame, degrees. */
  private followHeading?: number;

  /**
   * Degrees the fight's camera turns off the line from its foe (`line`, the bearing it would look
   * along) to stand on open ground: none while the ground behind the walker is clear for the
   * distance it stands back; otherwise the least turn of FIGHT_WALL_TURN that clears it, on the
   * side it turned last, looked for a few times a second and eased, so that it does not jump.
   */
  private fightWallTurn(x: number, y: number, line: number, dt: number): number {
    const f = this.fight;
    const map = this.walkMap();
    const now = performance.now();
    if (map && now - f.turnAt > 200) {
      f.turnAt = now;
      // Room for a fair shot: the walk's own distance and some, not the whole of a boss's pull-back.
      const reach = Math.max(this.follow.distance + 3, Math.min(f.reach, 14));
      const clear = (deg: number) => {
        const r = ((line + deg) * Math.PI) / 180;
        return map.wallAlong([x, y], [x - Math.sin(r) * reach, y - Math.cos(r) * reach]) ?? 1;
      };
      if (clear(0) >= 0.8) f.turnWant = 0;
      else if (f.turnWant === 0 || clear(f.turnWant) < 0.8) {
        // The least turn that clears it, the side turned to last first; else the clearest there is.
        const pref = Math.sign(f.turnWant) || 1;
        let best = f.turnWant;
        let bestClear = clear(best);
        search: for (const mag of FIGHT_WALL_TURN) {
          for (const sign of [pref, -pref]) {
            const c = clear(mag * sign);
            if (c >= 0.8) {
              best = mag * sign;
              break search;
            }
            if (c > bestClear + 0.1) (best = mag * sign), (bestClear = c);
          }
        }
        f.turnWant = best;
      }
    }
    f.turn += (f.turnWant - f.turn) * (dt >= 1 ? 1 : 1 - Math.exp(-dt * 2.5));
    return f.turn;
  }
  private fightFrame: FightFrame = { reach: 0, pitch: 0 };
  private fightShot: FightShot = {
    walkerFoot: 0,
    walkerTop: 0,
    base: 0,
    tanUp: 0,
    ahead: 0,
    foeFoot: 0,
    foeTop: 0,
    foeHalf: 0,
    halfFov: 0,
    tanHalfWide: 0,
    minReach: 0,
    maxReach: 0,
    top: FIGHT_BAND[0],
    bottom: FIGHT_BAND[1],
    foeBottom: FIGHT_BAND[2],
    wide: 0.7,
  };
  private fightLook = new Vector3();
  private _camPoint = new Vector3();
  private shakeBy = new Vector3();

  /** Whether the pointer is locked for mouse-look. */
  private mouseLooking = false;
  /**
   * Under mouse-look on foot or in the Exo-Suit, the bearing the walker view looks along, degrees.
   * Undefined without it, and on a vehicle, where the mouse looks round from the way it goes.
   */
  private mouseYaw?: number;
  /** When the mouse last turned the view, ms. */
  private mouseMovedAt = -Infinity;
  /** A mouse click on a walker view that nothing else took; true if it locked the pointer. */
  onLookClick?: () => boolean;

  /** The element that holds the pointer under mouse-look. */
  get lookElement(): HTMLElement {
    return this.renderer.domElement;
  }

  /** Starts mouse-look from where the walker view looks now, or ends it (app/mouseLook.ts). */
  setMouseLook(on: boolean): void {
    this.mouseLooking = on;
    const pose = on && this.view !== "map" && this.viewWalker ? this.walkers.pose(this.viewWalker) : undefined;
    this.mouseYaw = pose && !isVehicle(pose.ride) ? this.viewBearing(pose.heading) : undefined;
    this.drag = undefined;
    this.renderer.domElement.style.cursor = this.view === "map" ? "" : "grab";
    // A class, so that no cursor set on the canvas meanwhile (a click, a change of view) shows it.
    this.renderer.domElement.classList.toggle("mouse-look", on);
  }

  /** The bearing the walker view looks along, for a walker facing `heading`. */
  private viewBearing(heading: number): number {
    return (((heading + (this.view === "eyes" ? this.eyes.yaw : this.follow.yaw)) % 360) + 360) % 360;
  }

  /** Turns the view by the mouse's own movement, in pixels: right looks right, and up looks up. */
  turnMouseLook(dx: number, dy: number): void {
    if (!this.mouseLooking || this.aerial) return;
    // Taken at once, not at the next frame: a ride just boarded or left, and the view's new turn.
    const pose = this.viewWalker ? this.walkers.pose(this.viewWalker) : undefined;
    if (pose && isVehicle(pose.ride)) this.mouseYaw = undefined;
    else if (pose) this.mouseYaw ??= this.viewBearing(pose.heading);
    const turn = (deg: number) => (((deg + dx * MOUSE_LOOK.yaw) % 360) + 360) % 360;
    if (this.mouseYaw !== undefined) {
      this.mouseYaw = turn(this.mouseYaw);
      if (pose) this.follow.yaw = this.eyes.yaw = (((this.mouseYaw - pose.heading) % 360) + 360) % 360;
    }
    else if (this.view === "eyes") this.eyes.yaw = turn(this.eyes.yaw);
    else this.follow.yaw = turn(this.follow.yaw);
    this.mouseMovedAt = performance.now();
    if (this.view === "eyes") this.eyes.pitch = Math.max(-60, Math.min(50, this.eyes.pitch - dy * MOUSE_LOOK.pitch));
    else this.follow.elevation = Math.max(-5, Math.min(70, this.follow.elevation + dy * MOUSE_LOOK.pitch));
    this.needsRender = true;
    this.needsLabels = true;
  }

  /** Turns the walker view by a drag of the pointer, in pixels. */
  private turnWalkerView(dx: number, dy: number): void {
    if (this.aerial) {
      this.panAerial(dx, dy);
      return;
    }
    this.fight.turnedAt = performance.now();
    if (this.view === "eyes") {
      this.eyes.yaw = (((this.eyes.yaw + dx * 0.25) % 360) + 360) % 360;
      this.eyes.pitch = Math.max(-60, Math.min(50, this.eyes.pitch - dy * 0.2));
    } else if (this.view === "follow") {
      this.follow.yaw = (((this.follow.yaw - dx * 0.3) % 360) + 360) % 360;
      this.follow.elevation = Math.max(-5, Math.min(70, this.follow.elevation + dy * 0.2));
    }
    this.needsRender = true;
  }

  /** Looks round in the walker view, degrees from straight ahead: for agents and tests. */
  setWalkerLook(yaw: number, pitch = 0): void {
    if (this.view === "eyes") this.eyes = { yaw: ((yaw % 360) + 360) % 360, pitch: Math.max(-60, Math.min(50, pitch)) };
    else if (this.view === "follow") this.follow = { ...this.follow, yaw: ((yaw % 360) + 360) % 360, elevation: Math.max(-5, Math.min(70, 16 + pitch)) };
    this.placeWalkerCamera(1, true);
  }

  /** Where the walker view looks, degrees from straight ahead, as setWalkerLook takes it: for tests. */
  walkerLook(): { yaw: number; pitch: number } {
    return this.view === "eyes" ? { ...this.eyes } : { yaw: this.follow.yaw, pitch: this.follow.elevation - 16 };
  }

  private onWheel = (e: WheelEvent): void => {
    if (this.aerial) {
      e.preventDefault();
      this.aerialZoom(Math.exp(e.deltaY * 0.0012));
      return;
    }
    if (this.view !== "follow") return;
    e.preventDefault();
    this.follow.distance = Math.max(2.5, Math.min(40, this.follow.distance * Math.exp(e.deltaY * 0.0012)));
    this.needsRender = true;
  };

  private removePlacementGhost(group: Group): void {
    this.scene.remove(group);
    disposeBoothGroup(group);
  }

  /** Shows, updates, or clears the translucent placement ghost on the ground. */
  setPlacementGhost(look: Appearance | undefined, at?: [number, number], valid = true): void {
    if (!look || !at) {
      if (this.placementGhost) {
        this.removePlacementGhost(this.placementGhost.group);
        this.placementGhost = undefined;
        this.needsRender = true;
      }
      return;
    }
    const sig = `${valid ? 1 : 0}|${JSON.stringify(look)}`;
    if (!this.placementGhost || this.placementGhost.sig !== sig) {
      if (this.placementGhost) this.removePlacementGhost(this.placementGhost.group);
      const group = buildPlacementGhost(look, valid);
      this.scene.add(group);
      this.placementGhost = { group, sig };
    }
    const y = this.groundAt(at[0], at[1]) + GROUND_PAINT;
    this.placementGhost.group.position.set(at[0], y, -at[1]);
    this.needsRender = true;
  }

  private setRayFromClient(clientX: number, clientY: number): void {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.activeCamera);
  }

  /** Raycasts from screen coordinates onto the terrain or base ground plane, returning [east, north] metres. */
  groundRayAt(clientX: number, clientY: number): [number, number] | undefined {
    this.setRayFromClient(clientX, clientY);
    const hits = this.raycaster.intersectObjects([...this.terrainMeshes, this.ground], false);
    const hit = hits[0];
    if (!hit || hit.distance > 2500) return undefined;
    return [hit.point.x, -hit.point.z];
  }

  /** Where a click in a walker view sends the walker: a University building, or a point on the ground. */
  private walkPickAt(clientX: number, clientY: number): { building?: string; at?: [number, number] } | undefined {
    const { pick } = this.probeAt(clientX, clientY);
    if (pick?.type === "building") return { building: pick.id };
    return { at: this.groundRayAt(clientX, clientY) };
  }

  // -------------------------------------------------------------------------------------------
  // Picking
  // -------------------------------------------------------------------------------------------

  private pickAt(clientX: number, clientY: number): Pick {
    return this.probeAt(clientX, clientY).pick;
  }

  /**
   * What lies under a point of the page: a room or building to select, or else an unnamed space
   * on the open floor that is in front of any building there.
   */
  private probeAt(clientX: number, clientY: number): { pick: Pick; space?: SpaceType } {
    const rect = this.renderer.domElement.getBoundingClientRect();
    const ndc = new Vector2(((clientX - rect.left) / rect.width) * 2 - 1, -((clientY - rect.top) / rect.height) * 2 + 1);
    this.raycaster.setFromCamera(ndc, this.activeCamera);
    const targets: Object3D[] = [];
    for (const m of this.roomMeshes.values()) targets.push(m);
    for (const m of this.buildingMeshes.values()) if (m.visible) targets.push(m);
    const hits = this.raycaster.intersectObjects(targets, false);
    // Rooms sit inside the building being viewed, so prefer them over ghosted neighbours.
    const room = hits.find((h) => (h.object.userData.pick as Pick)?.type === "room");
    if (room) return { pick: room.object.userData.pick as Pick };
    const space = this.spaceUnderRay();
    if (space && !(hits[0] && hits[0].distance < space.distance)) return { pick: null, space: space.type };
    return { pick: (hits[0]?.object.userData.pick as Pick) ?? null };
  }

  /** The innermost unnamed shape on the open floor that the raycaster's ray meets. */
  private spaceUnderRay(): { type: SpaceType; distance: number } | undefined {
    const cur = this.currentFloor();
    if (!cur || !this.planSpaces.length) return undefined;
    const y = this.floorY(cur.b, cur.floor.i) + SLAB + PLAN_FLOOR;
    const hit = this.raycaster.ray.intersectPlane(new Plane(new Vector3(0, 1, 0), -y), new Vector3());
    const space = hit && this.planSpaceAt([hit.x, -hit.z]);
    return space ? { type: space.type, distance: this.raycaster.ray.origin.distanceTo(hit) } : undefined;
  }

  /** The innermost unnamed shape on the open floor holding a point, in metres. */
  private planSpaceAt(pt: [number, number]): PlanSpace | undefined {
    // Largest first, so the last shape holding the point is the one drawn on top.
    for (let k = this.planSpaces.length - 1; k >= 0; k--) {
      const [outer, ...holes] = this.planSpaces[k]!.rings;
      if (outer && pointInRing(pt, outer) && !holes.some((h) => pointInRing(pt, h))) return this.planSpaces[k];
    }
    return undefined;
  }

  private showSpace(type: SpaceType | undefined, clientX = 0, clientY = 0): void {
    if (!type && !this.spaceShown) return;
    this.spaceShown = type;
    this.onSpace?.(type ? { type, x: clientX, y: clientY } : null);
  }

  private onPointerDown = (e: PointerEvent): void => {
    if (this.view !== "map") {
      // The locked pointer has no place on the screen: it neither drags nor clicks.
      if (this.mouseLooking) return;
      // A drag turns the walker view; a click sends the walker.
      this.drag = { x: e.clientX, y: e.clientY, moved: false };
      this.renderer.domElement.setPointerCapture?.(e.pointerId);
      this.renderer.domElement.style.cursor = "grabbing";
      return;
    }
    this.pointerDown = { x: e.clientX, y: e.clientY, t: performance.now() };
  };

  private onPointerUp = (e: PointerEvent): void => {
    if (this.view !== "map") {
      const drag = this.drag;
      this.drag = undefined;
      this.renderer.domElement.style.cursor = "grab";
      // In the game, left-click throws a fast punch/swing and right-click throws a heavy knockdown blow.
      if (drag && !drag.moved && this.game?.on && e.pointerType === "mouse" && (e.button === 0 || e.button === 2)) {
        this.onGameClick?.(e.button === 0 ? "strike" : "heavy");
        return;
      }
      if (drag && !drag.moved && e.button === 0) {
        // From the air a click goes where it lands, a label's building or the ground, as on a map.
        if (!this.aerial && this.clickTaken(e)) return;
        if (!this.aerial && e.pointerType === "mouse" && this.onLookClick?.()) return;
        const pick = this.walkPickAt(e.clientX, e.clientY);
        if (pick && (pick.building || pick.at)) this.onWalkPick?.(pick);
      }
      return;
    }
    const d = this.pointerDown;
    this.pointerDown = undefined;
    if (!d || e.button !== 0) return;
    if (Math.hypot(e.clientX - d.x, e.clientY - d.y) > 6 || performance.now() - d.t > 600) return;
    if (this.clickTaken(e)) return;
    const { pick, space } = this.probeAt(e.clientX, e.clientY);
    // A tapped space says what it is; it is not selected.
    this.showSpace(space, e.clientX, e.clientY);
    if (pick) this.onPick?.(pick);
  };

  /**
   * A click taken, in this order, by a placement, a label, or a social avatar; true if one took it.
   * Leaves the raycaster aimed at the click when it gets as far as the avatars.
   */
  private clickTaken(e: PointerEvent): boolean {
    if (this.onPlacementClick) {
      const pt = this.groundRayAt(e.clientX, e.clientY);
      if (pt && this.onPlacementClick(pt)) return true;
    }
    const label = this.labelAt(e.clientX, e.clientY);
    if (label?.onClick) {
      label.onClick();
      return true;
    }
    this.setRayFromClient(e.clientX, e.clientY);
    const socialId = this.venueAvatars.pickAtRay(this.raycaster);
    if (socialId && this.onSocialPick) {
      this.onSocialPick(socialId);
      return true;
    }
    return false;
  }

  /** A touch the browser took over (a scroll, a system gesture) ends a drag, and selects nothing. */
  private onPointerCancel = (): void => {
    this.drag = undefined;
    this.pointerDown = undefined;
    if (this.view !== "map") this.renderer.domElement.style.cursor = "grab";
  };

  private labelAt(clientX: number, clientY: number): LabelSpec | undefined {
    const rect = this.renderer.domElement.getBoundingClientRect();
    return this.labels.hit(clientX - rect.left, clientY - rect.top);
  }

  private lastHoverCheck = 0;
  private onPointerMove = (e: PointerEvent): void => {
    if (this.view !== "map") {
      const drag = this.drag;
      if (!drag) return;
      const dx = e.clientX - drag.x;
      const dy = e.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 5) return;
      drag.moved = true;
      drag.x = e.clientX;
      drag.y = e.clientY;
      this.turnWalkerView(dx, dy);
      return;
    }
    if (e.pointerType !== "mouse" || this.pointerDown) return;
    const now = performance.now();
    if (now - this.lastHoverCheck < 40) return;
    this.lastHoverCheck = now;
    if (this.onPlacementHover) {
      this.setHovered(null);
      this.showSpace(undefined);
      this.onPlacementHover(this.groundRayAt(e.clientX, e.clientY));
      this.renderer.domElement.style.cursor = "crosshair";
      return;
    }
    const label = this.labelAt(e.clientX, e.clientY);
    this.labels.setHot(label?.onClick ? label.id : undefined);
    if (label?.onClick) {
      this.setHovered(null);
      this.showSpace(undefined);
      this.renderer.domElement.style.cursor = "pointer";
      return;
    }
    this.setRayFromClient(e.clientX, e.clientY);
    if (this.venueAvatars.pickAtRay(this.raycaster)) {
      this.setHovered(null);
      this.showSpace(undefined);
      this.renderer.domElement.style.cursor = "pointer";
      return;
    }
    const { pick, space } = this.probeAt(e.clientX, e.clientY);
    this.setHovered(pick);
    this.showSpace(space, e.clientX, e.clientY);
  };

  private onPointerLeave = (e: PointerEvent): void => {
    this.labels.setHot(undefined);
    this.setHovered(null);
    // A finger leaves as it lifts; what it tapped stays shown until the next tap or move.
    if (e.pointerType === "mouse") this.showSpace(undefined);
  };

  private setHovered(pick: Pick): void {
    this.renderer.domElement.style.cursor = pick ? "pointer" : "";
    const same =
      (pick === null && this.hovered === null) ||
      (pick?.type === "building" && this.hovered?.type === "building" && pick.id === this.hovered.id) ||
      (pick?.type === "room" && this.hovered?.type === "room" && pick.code === this.hovered.code);
    if (same) return;
    this.hovered = pick;
    this.renderer.domElement.style.cursor = pick ? "pointer" : "";
    this.restyle();
    this.styleRooms();
    this.onHover?.(pick);
    this.needsRender = true;
  }

  // -------------------------------------------------------------------------------------------
  // Frame loop
  // -------------------------------------------------------------------------------------------

  resize(): void {
    const w = Math.max(1, this.container.clientWidth);
    const h = Math.max(1, this.container.clientHeight);
    this.width = w;
    this.height = h;
    const aspect = w / h;
    this.camera.left = (-VIEW_HEIGHT * aspect) / 2;
    this.camera.right = (VIEW_HEIGHT * aspect) / 2;
    this.camera.top = VIEW_HEIGHT / 2;
    this.camera.bottom = -VIEW_HEIGHT / 2;
    this.renderer.setSize(w, h);
    this.persp.aspect = aspect;
    this.persp.updateProjectionMatrix();
    this.applyViewShift();
    this.needsRender = true;
    this.needsLabels = true;
    this.needsLandmarks = true;
  }

  private frame = (now: number): void => {
    if (this.disposed) return;
    this.raf = requestAnimationFrame(this.frame);
    // Walkers move by the clock, not by frames: on a slow renderer a frame can take a second, and
    // a walk must still take as long as it takes. A long gap (a hidden tab) counts as two seconds,
    // and a clock that goes back (a test's fake clock taking over) as none.
    const dt = this.lastFrame ? Math.max(0, Math.min(2, (now - this.lastFrame) / 1000)) : 0;
    this.lastFrame = now;
    if (this.tweens.length) {
      this.tweens = this.tweens.filter((t) => {
        const k = Math.min(1, (now - t.start) / t.duration);
        t.step(k);
        if (k >= 1) t.done?.();
        return k < 1;
      });
    }
    if (this.walkers.size && this.walkers.step(dt, now)) {
      this.needsRender = true;
      this.needsLabels = true;
    }
    if ((this.venueAvatars.size || this.venueAvatars.hasDirty()) && this.venueAvatars.step(dt, now)) {
      this.needsRender = true;
      this.needsLabels = true;
    }
    // Sync local walker position/heading to Campus Venue in both Walk mode and Study Quest (throttled in venue.ts).
    const localPose = this.walkers.pose(this.viewWalker ?? "Walker") ?? this.walkers.pose("Walker");
    if (localPose) sendPose(localPose.at, (localPose.heading * Math.PI) / 180);
    // Also when the last walker has just gone: its name and words come off the map with it.
    // The game after the walkers: it reads where its walker now stands.
    if (this.game?.on) this.game.mapView = this.view === "map";
    if (this.game?.on && this.game.step(dt, now)) {
      this.needsRender = true;
      this.needsLabels = true;
    }
    const gameLabels = this.game?.labelsVersion ?? 0;
    if (
      this.walkers.labelsVersion !== this.walkerLabelsVersion ||
      gameLabels !== this.gameLabelsVersion ||
      this.venueAvatars.labelsVersion !== this.venueLabelsVersion
    ) {
      this.walkerLabelsVersion = this.walkers.labelsVersion;
      this.gameLabelsVersion = gameLabels;
      this.venueLabelsVersion = this.venueAvatars.labelsVersion;
      this.rebuildLabels();
    }
    if (this.view === "map") this.controls.update();
    else this.placeWalkerCamera(dt);
    if (this.needsLandmarks) this.updateLandmarks();
    if (!this.needsRender) return;
    const trackGpu = this.basicTier && !!this.game?.on;
    const paceGpu = trackGpu && !this.game!.menuPaused && !this.game!.paused;
    if (this.gpuFence) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && !gl.isContextLost() && typeof gl.getSyncParameter === "function") {
        const busy = now - this.gpuFenceAt < 20_000 && gl.getSyncParameter(this.gpuFence, gl.SYNC_STATUS) === gl.UNSIGNALED;
        if (busy && paceGpu) return;
        gl.deleteSync(this.gpuFence);
        if (!busy) this.gpuReadyAt = now + 80;
      }
      this.gpuFence = null;
    }
    if (paceGpu && now < this.gpuReadyAt) return;
    this.needsRender = false;
    if (this.needsShadow && this.renderer.shadowMap.enabled) {
      this.renderer.shadowMap.needsUpdate = true;
      this.needsShadow = false;
    }
    this.draw();
    if (trackGpu) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && !gl.isContextLost() && typeof gl.fenceSync === "function") {
        this.gpuFence = gl.fenceSync(gl.SYNC_GPU_COMMANDS_COMPLETE, 0);
        this.gpuFenceAt = now;
        gl.flush();
      }
    }
    if (this.needsLabels) {
      this.needsLabels = false;
      this.labels.update(this.activeCamera, this.width, this.height);
    }
    this.frames++;
    this.preparing -= this.arrived;
    this.arrived = 0;
  };

  /** The camera the picture is drawn with. */
  private get activeCamera(): OrthographicCamera | PerspectiveCamera {
    return this.view === "map" ? this.camera : this.persp;
  }

  /** A frame of the scene, with an open floor below the ground drawn through it. */
  private draw(): void {
    // In a frame that draws the shadow map again, the camera lets through what only the shadow map
    // draws (layers.ts): three.js's shadow pass draws what the view camera's layers let through.
    const camera = this.activeCamera;
    const shadows = this.renderer.shadowMap.enabled && this.renderer.shadowMap.needsUpdate;
    if (shadows) camera.layers.enable(SHADOW_ONLY_LAYER);
    try {
      this.drawWith(camera);
    } finally {
      camera.layers.disable(SHADOW_ONLY_LAYER);
    }
  }

  private drawWith(camera: OrthographicCamera | PerspectiveCamera): void {
    // A walker view has a look of its own. From a walker's height the ground hides what lies under
    // it, as it does on a street, so the floor under the ground is not drawn through it there.
    if (this.street.active) {
      this.street.render();
      return;
    }
    this.renderer.render(this.scene, camera);
    if (!this.openBelowGround) return;
    // The open floor again, over the picture, and then the ground over that, see-through.
    const shown = this.scene.children.map((c) => c.visible);
    const only = (keep: (o: Object3D) => boolean) => this.scene.children.forEach((c, k) => (c.visible = shown[k]! && (keep(c) || (c as DirectionalLight).isLight === true)));
    this.renderer.autoClear = false;
    this.renderer.clearDepth();
    only((c) => c === this.detailGroup || c === this.pinGroup || c === this.walkers.group || c === this.venueAvatars.group);
    this.renderer.render(this.scene, camera);
    only((c) => c === this.ground || this.terrainMeshes.includes(c as Mesh));
    this.groundVeil.color.setHex(this.palette.ground);
    this.scene.overrideMaterial = this.groundVeil;
    this.renderer.render(this.scene, camera);
    this.scene.overrideMaterial = null;
    this.scene.children.forEach((c, k) => (c.visible = shown[k]!));
    this.renderer.autoClear = true;
  }
  /** The ground as it is drawn over a floor below it. */
  private groundVeil = new MeshBasicMaterial({ transparent: true, opacity: GROUND_VEIL, depthWrite: false });

  /** Number of frames drawn so far; lets tests wait for a real render. */
  frames = 0;

  /** Data requests the host is still waiting for; lets tests wait for the whole picture. */
  loading = 0;

  /**
   * Landmark forms being made ready to draw (prepareLandmark), until the frame after they are ready
   * is drawn; lets tests wait for the whole picture.
   */
  preparing = 0;
  /** Landmark forms ready since the last frame drawn. */
  private arrived = 0;

  /** Number of unnamed floor-plan shapes drawn on the open floor. For tests. */
  get planShapes(): number {
    const cur = this.currentFloor();
    return (this.planObjects.length && cur && this.plans.get(cur.b.id)?.floors[cur.floor.i]?.length) || 0;
  }

  /**
   * What stands on the open floor: wall faces round the unnamed shapes, and how many of the rooms
   * that can be selected are walled rather than drawn as solid blocks. For tests.
   */
  floorWalls(): { planWallFaces: number; rooms: number; walledRooms: number; outerWalls: boolean; windowsBelow: boolean } {
    const walls = this.planObjects.find((o) => o.userData.role === "planWalls") as Mesh | undefined;
    const rooms = [...this.roomMeshes.values()];
    const textured = (role: string) => {
      const mesh = this.detailGroup.children.find((o) => o.userData.role === role) as Mesh | undefined;
      return !!mesh && !!(mesh.userData.mapMaterial as MeshLambertMaterial[])[0]?.map;
    };
    return {
      outerWalls: textured("cut"),
      windowsBelow: textured("below"),
      planWallFaces: walls ? (walls.geometry.index?.count ?? 0) / 6 : 0,
      rooms: rooms.length,
      // A walled room's floor is in the second group and lies below its walls' top.
      walledRooms: rooms.filter((m) => {
        const g = m.geometry;
        const floor = g.groups[1];
        if (!floor) return false;
        const y = g.getAttribute("position").getY(g.index!.getX(floor.start));
        return y < 0.5;
      }).length,
    };
  }

  /** The box the open floor's outline takes up on the page, in CSS pixels. For tests. */
  openFloorBox(): { left: number; top: number; right: number; bottom: number } | undefined {
    const cur = this.currentFloor();
    if (!cur) return undefined;
    const rect = this.renderer.domElement.getBoundingClientRect();
    const y = this.floorY(cur.b, cur.floor.i) + SLAB;
    const box = { left: Infinity, top: Infinity, right: -Infinity, bottom: -Infinity };
    const v = new Vector3();
    for (const [outer] of this.floorOutline(cur.b, cur.floor.i)) {
      for (let i = 0; outer && i + 1 < outer.length; i += 2) {
        v.set(outer[i]! / 10, y, -outer[i + 1]! / 10).project(this.camera);
        const x = rect.left + (v.x * 0.5 + 0.5) * rect.width;
        const yy = rect.top + (-v.y * 0.5 + 0.5) * rect.height;
        box.left = Math.min(box.left, x);
        box.right = Math.max(box.right, x);
        box.top = Math.min(box.top, yy);
        box.bottom = Math.max(box.bottom, yy);
      }
    }
    return box;
  }

  /**
   * A point on the page where an unnamed floor-plan shape is drawn with no room, label or other
   * building in front of it. For tests.
   */
  planPoint(): { x: number; y: number } | undefined {
    const cur = this.currentFloor();
    const shapes = (this.planObjects.length && cur && this.plans.get(cur.b.id)?.floors[cur.floor.i]) || [];
    const rect = this.renderer.domElement.getBoundingClientRect();
    const v = new Vector3();
    for (const rings of shapes) {
      const c = interiorPoint(decodeRing(rings[0]!));
      v.set(c[0], this.floorY(cur!.b, cur!.floor.i) + SLAB + PLAN_FLOOR, -c[1]).project(this.camera);
      const p = { x: rect.left + (v.x * 0.5 + 0.5) * rect.width, y: rect.top + (-v.y * 0.5 + 0.5) * rect.height };
      if (document.elementFromPoint(p.x, p.y) !== this.renderer.domElement) continue;
      if (!this.pickAt(p.x, p.y) && !this.labelAt(p.x, p.y)) return p;
    }
    return undefined;
  }

  /** The type of the unnamed space at a point of the page, if one is there. For tests. */
  spaceAt(x: number, y: number): SpaceType | undefined {
    return this.probeAt(x, y).space;
  }

  /** The type of the shape outlined under the pin, if there is one. For tests. */
  pinOutline(): SpaceType | undefined {
    return this.pinShape;
  }

  /**
   * The ground at a point, metres east and north, and where a University building stands on it:
   * its floor and its lowest corner, and the height of its mesh. For tests.
   */
  groundState(x: number, y: number, building?: string): { terrain: boolean; ground: number; base?: number; low?: number; meshY?: number } {
    const b = building ? this.buildings.get(building) : undefined;
    return {
      terrain: !!this.terrain && this.terrainMeshes.length > 0,
      ground: this.groundAt(x, y),
      ...(b ? { ...this.footingOf(b), meshY: this.buildingMeshes.get(b.id)?.position.y } : {}),
    };
  }

  /**
   * The University buildings that a level line meets on its way from one point to another, metres
   * east and north, at a height in metres. For tests.
   */
  buildingsAcross(ax: number, ay: number, bx: number, by: number, height: number): string[] {
    const from = new Vector3(ax, height, -ay);
    const along = new Vector3(bx, height, -by).sub(from);
    const ray = new Raycaster(from, along.clone().normalize(), 0, along.length());
    ray.layers.enableAll();
    const hits = ray.intersectObjects([...this.buildingMeshes.values()], false);
    return [...new Set(hits.map((h) => (h.object.userData.pick as { id: string }).id))];
  }

  /**
   * What of the open floor in building view a level line meets on its way from one point to
   * another, metres east and north, at a height in metres over the floor's slab: the roles of the
   * meshes it passes through ("slab", "cut", "plan", ...). It looks both ways, as a wall of no
   * thickness has one face. For tests.
   */
  openFloorAcross(ax: number, ay: number, bx: number, by: number, above: number): string[] {
    const cur = this.currentFloor();
    if (!cur) return [];
    const height = this.floorY(cur.b, cur.floor.i) + above;
    const a = new Vector3(ax, height, -ay);
    const b = new Vector3(bx, height, -by);
    const meshes = this.detailGroup.children.filter((o): o is Mesh => o instanceof Mesh);
    const roles = [a, b].flatMap((from, k) => {
      const along = (k ? a : b).clone().sub(from);
      const ray = new Raycaster(from, along.clone().normalize(), 0, along.length());
      return ray.intersectObjects(meshes, false).map((h) => String(h.object.userData.role));
    });
    return [...new Set(roles)];
  }

  /**
   * The light as drawn: where the sun stands, degrees, the weather, and the colour of the crowns
   * of deciduous trees and how many there are. For tests.
   */
  lightState(): { azimuth: number; elevation: number; weather?: SceneWeather; fog: boolean; deciduous: number; deciduousTrees: number } {
    const d = this.sun.position.clone().sub(this.sun.target.position).normalize();
    const crowns = this.trees?.children.find((o) => (o as InstancedMesh).material === this.deciduousMaterial) as InstancedMesh | undefined;
    return {
      azimuth: ((Math.atan2(d.x, -d.z) * 180) / Math.PI + 360) % 360,
      elevation: (Math.asin(d.y) * 180) / Math.PI,
      weather: this.weather,
      fog: !!this.scene.fog,
      deciduous: this.deciduousMaterial?.color.getHex() ?? 0,
      deciduousTrees: crowns?.count ?? 0,
    };
  }

  /**
   * How the walker views are drawn now: tier, passes, sky and exposure, and how many buildings
   * wear the facades drawn by rule; "off" and none on the map. For tests.
   */
  streetState(): StreetState & { facades: FacadeCount; ground: GroundCount; trees: TreeCount } {
    const street = (m: Material | Material[]) => !Array.isArray(m) && m.name.startsWith("StreetFacade");
    const ground = (m: Material | Material[]) => !Array.isArray(m) && m.name.startsWith("StreetGround");
    const surfaces = [...this.terrainMeshes, this.ground, ...this.groundLayers].filter((m) => ground(m.material));
    return {
      ...this.street.state(),
      facades: {
        university: [...this.buildingMeshes.values()].filter((m) => street(m.material)).length,
        city: this.cityBuildings && street(this.cityBuildings.mesh.material) ? 1 : 0,
      },
      ground: {
        surfaces: surfaces.length,
        water: surfaces.some((m) => (m.material as Material).name === "StreetGround-water"),
      },
      trees: this.street.trees?.count() ?? { street: 0, cards: 0 },
    };
  }

  /**
   * Gives every building the walls of the view it is seen in: in a walker view the facades drawn by
   * rule (street/facade.ts), once they have loaded; on the map its own materials, as they were.
   */
  private dressBuildings(): void {
    const facades = this.street.facades;
    const first = !!facades && this.street.depthFirst;
    const city = this.cityBuildings;
    if (city) {
      city.mesh.material = facades ? (this.cityMaterial ??= facades.material("city")) : city.map;
      this.depthFirst(city.mesh, first);
    }
    for (const [id, mesh] of this.buildingMeshes) {
      let street = this.streetMaterials.get(id);
      if (facades && !street) this.streetMaterials.set(id, (street = facades.material("university")));
      mesh.material = facades && street ? street : (mesh.userData.mapMaterial as Material[]);
      this.depthFirst(mesh, first);
    }
    // The measured massings take their blocks' materials with them.
    for (const l of this.landmarks) l.redress();
    if (facades && !this.openMaterials) {
      const cut = facades.material("university");
      // Where a room or a shape meets the outer wall their faces coincide; the outer wall wins.
      cut.polygonOffset = true;
      cut.polygonOffsetFactor = -1;
      cut.polygonOffsetUnits = -1;
      this.openMaterials = { below: facades.material("university"), cut };
    }
    for (const child of this.detailGroup.children) {
      const role = child.userData.role as string | undefined;
      if (role !== "below" && role !== "cut") continue;
      const mesh = child as Mesh;
      const street = this.openMaterials?.[role];
      mesh.material = facades && street ? street : (mesh.userData.mapMaterial as Material[]);
      // The cut walls stand in front of what they meet; they are few, and drawn without a twin.
      this.depthFirst(mesh, first && role === "below");
    }
    this.dressGround();
    this.dressTrees();
    this.restyle();
    this.needsRender = true;
  }

  /**
   * Gives the trees the look of the view they are seen in: in a walker view, once it has loaded,
   * trees of bark and leaves drawn by rule where the map's stand (street/trees.ts), planted the
   * first time; on the map its own, as they were. Both stand in the map's group of trees, which
   * goes while a building is open.
   */
  private dressTrees(): void {
    const group = this.trees;
    const trees = this.street.trees;
    if (!group) return;
    if (trees && this.treesPlanted !== this.treeSpecs) {
      trees.plant(this.treeSpecs);
      this.treesPlanted = this.treeSpecs;
    }
    if (trees && trees.group.parent !== group) group.add(trees.group);
    // The shadows are drawn again only when the trees that cast them change.
    let changed = false;
    for (const child of group.children) {
      const show = child.name === "StreetTrees" ? !!trees : !trees;
      if (child.visible !== show) changed = true;
      child.visible = show;
    }
    if (changed) this.needsShadow = true;
  }

  /**
   * Gives the ground the materials of the view it is seen in: in a walker view, once they have
   * loaded, the ground drawn by rule (street/ground.ts), laid where a walker's feet stand; on the
   * map its own, as it was. In a walker view the terrain is lifted to the walker's feet, the paint
   * lowered to it in its shader, and the paint drawn top layer first, before the ground under it.
   */
  private dressGround(): void {
    const ground = this.street.ground;
    const twins = !!ground && this.street.depthFirst;
    for (const mesh of [...this.terrainMeshes, this.ground]) {
      mesh.material = ground ? ground.open : this.groundMaterial;
      // On a graphics card the ground's depth goes in first and its colour after the paint; elsewhere it is drawn before.
      mesh.renderOrder = !ground ? 0 : twins ? GROUND_ORDER_AFTER : GROUND_ORDER_BEFORE;
      if (mesh !== this.ground) {
        mesh.position.y = ground ? GROUND_PAINT : 0;
        this.depthFirst(mesh, twins);
      }
    }
    // The plane round the terrain goes back to exactly where the map had it.
    const plane = this.ground.userData as { mapY?: number };
    if (ground && plane.mapY === undefined) {
      plane.mapY = this.ground.position.y;
      this.ground.position.y += GROUND_PAINT;
    } else if (!ground && plane.mapY !== undefined) {
      this.ground.position.y = plane.mapY;
      plane.mapY = undefined;
    }
    for (const mesh of this.groundLayers) {
      const { kind, lift } = mesh.userData.groundLayer as { kind: Exclude<GroundKind, "open">; lift: number };
      mesh.material = ground ? ground.paint(kind, lift - GROUND_PAINT) : (mesh.userData.mapMaterial as Material);
      mesh.renderOrder = ground ? PAINT_ORDER - GROUND[kind] / 100 : 0;
      mesh.userData.noAO = !!ground;
    }
  }

  /**
   * In a walker view on a graphics card a building's walls are first drawn into the depth buffer
   * alone (StreetLook.depthFirst), so that the facades drawn after them shade only what is in
   * front: a street of buildings in no particular order would otherwise shade the walls behind as
   * well. The copy is a little further off than the walls, so that they always pass over it, and
   * it cannot be picked or cast a shadow.
   */
  private depthFirst(mesh: Mesh, on: boolean): void {
    let twin = mesh.userData.depthTwin as Mesh | undefined;
    if (on && !twin) {
      twin = new Mesh(mesh.geometry, this.depthOnly);
      twin.renderOrder = -1;
      twin.matrixAutoUpdate = false;
      twin.userData.noPick = true;
      twin.raycast = () => {};
      // On the hidden layer with a block that a landmark stands in place of (layBlocks).
      twin.layers.mask = mesh.layers.mask;
      mesh.add(twin);
      mesh.userData.depthTwin = twin;
    }
    if (twin) twin.visible = on;
  }
  private depthOnly = Object.assign(new MeshBasicMaterial({ colorWrite: false }), { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 1 });

  /**
   * Each landmark: the buildings it draws, the form drawn now ("none" while their blocks are drawn),
   * the forms made so far, and the colour of each building's walls in the light form. For tests.
   */
  landmarkState(): { name: string; buildings: string[]; form: LandmarkForm | "none"; made: LandmarkForm[]; walls: Record<string, number> }[] {
    return this.landmarks.map((l) => ({
      name: l.name,
      buildings: l.buildings,
      form: l.shown ?? "none",
      made: (["light", "full"] as const).filter((f) => l.has(f)),
      walls: Object.fromEntries(
        l.buildings.map((id) => [id, ((l.measured ? this.blockMaterial(id, "walls") : l.light(id)!.walls) as MeshLambertMaterial).color.getHex()]),
      ),
    }));
  }

  /** The groups whose floors are drawn on the open floor, each with its colour now. For tests. */
  spaceFloors(): { kind: SpaceKind; colour: number }[] {
    return this.planObjects
      .filter((o) => o.userData.role === "plan")
      .map((o) => ({ kind: o.userData.kind as SpaceKind, colour: ((o as Mesh).material as MeshLambertMaterial).color.getHex() }));
  }

  /**
   * Whether a walker view is open and drawn as it will be: with its street look in place where the tier has
   * one. For the cover over a starting Street Walk (WalkLoader.tsx).
   */
  get walkViewDrawn(): boolean {
    return this.view !== "map" && (!this.street.active || this.street.isDrawn);
  }

  private route?: Mesh;
  /** The bird's-eye view, while it is up: the point it looks at, as metres east and north of the walker, and metres off. */
  private aerial?: { dx: number; dy: number; distance: number };
  /** Where the camera stood when the view last went up or down, for the glide from there. */
  private camGlide?: { pos: Vector3; quat: Quaternion; start: number };
  private _glideQuat = new Quaternion();

  /**
   * Lifts the walker view into a bird's-eye view over the walker, north up, for the Street Walk menu's
   * map, or brings it back down. The street look stays as it is, so nothing is drawn afresh either way:
   * the camera glides between the two.
   */
  setAerial(on: boolean): void {
    if (this.view === "map" || on === !!this.aerial) return;
    // Asked for less motion, the view cuts there instead of gliding.
    const still = typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches;
    this.camGlide = still ? undefined : { pos: this.persp.position.clone(), quat: this.persp.quaternion.clone(), start: performance.now() };
    this.aerial = on ? { dx: 0, dy: 0, distance: AERIAL.distance } : undefined;
    this.aerialAt.x = Number.NaN;
    // Seen from the walker's eyes its head is not drawn; from the air it is, and its ring.
    const fig = this.viewWalker && this.view === "eyes" ? this.walkers.figure(this.viewWalker) : undefined;
    fig?.setHeadVisible(on);
    fig?.setRingVisible(on);
    if (!on && this.persp.fov !== (this.view === "eyes" ? EYES_FOV : FOLLOW_FOV)) {
      this.persp.fov = this.view === "eyes" ? EYES_FOV : FOLLOW_FOV;
      this.persp.updateProjectionMatrix();
    }
    this.needsRender = true;
    this.needsLabels = true;
  }

  /** Whether the bird's-eye view is up. */
  get aerialOn(): boolean {
    return !!this.aerial;
  }

  /** Whether the bird's-eye view is up and the camera has finished gliding there: for tests. */
  get aerialSettled(): boolean {
    return !!this.aerial && !this.camGlide;
  }

  /** Brings the bird's-eye view nearer (a factor under 1) or further off, and, with `home`, back over the walker. */
  aerialZoom(factor: number, home = false): void {
    const a = this.aerial;
    if (!a) return;
    a.distance = Math.max(AERIAL.near, Math.min(AERIAL.far, a.distance * factor));
    if (home) {
      a.dx = 0;
      a.dy = 0;
    }
    this.needsRender = true;
    this.needsLabels = true;
  }

  /** Moves the bird's-eye view by a drag of the pointer, in pixels: the ground follows the pointer. */
  private panAerial(dx: number, dy: number): void {
    const a = this.aerial!;
    const h = this.renderer.domElement.clientHeight || 1;
    const perPx = (2 * a.distance * Math.tan((this.persp.fov * Math.PI) / 360)) / h;
    a.dx -= dx * perPx;
    a.dy += (dy * perPx) / Math.sin((AERIAL.elevation * Math.PI) / 180);
    this.needsRender = true;
    this.needsLabels = true;
  }

  /** Where the bird's-eye camera last stood: it draws a frame only when that changes, or something else moves. */
  private aerialAt = new Vector3(Number.NaN, 0, 0);

  /** The bird's-eye camera over a walker standing at `pose`. */
  private placeAerial(pose: { at: [number, number]; height: number }): void {
    const a = this.aerial!;
    const x = pose.at[0] + a.dx;
    const y = pose.at[1] + a.dy;
    const up = (AERIAL.elevation * Math.PI) / 180;
    const reach = Math.cos(up) * a.distance;
    const ground = this.groundAt(x, y);
    this.persp.position.set(x, ground + Math.sin(up) * a.distance, -(y - reach));
    this.persp.lookAt(x, ground, -y);
    let moved = this.persp.position.distanceToSquared(this.aerialAt) > 1e-6 || Number.isNaN(this.aerialAt.x);
    if (this.persp.fov !== FOLLOW_FOV) {
      this.persp.fov = FOLLOW_FOV;
      this.persp.updateProjectionMatrix();
      moved = true;
    }
    if (!moved) return;
    this.aerialAt.copy(this.persp.position);
    this.needsRender = true;
    this.needsLabels = true;
  }

  /** Eases the camera from where it stood when the bird's-eye view went up or down to where it is placed now. */
  /** How far through the glide it is, eased, from 0 to 1. */
  private glideCamera(): number {
    const g = this.camGlide;
    if (!g) return 1;
    // The last step is drawn too: on a slow computer the one before it can be far from the end.
    this.needsRender = true;
    this.needsLabels = true;
    const t = Math.min(1, (performance.now() - g.start) / AERIAL.glide);
    if (t >= 1) {
      this.camGlide = undefined;
      return 1;
    }
    const e = t * t * (3 - 2 * t);
    this.persp.position.lerpVectors(g.pos, this.persp.position, e);
    this._glideQuat.copy(this.persp.quaternion);
    this.persp.quaternion.slerpQuaternions(g.quat, this._glideQuat, e);
    return e;
  }

  /** Puts a walker in the middle of the 3D map, close enough to see where it stands. */
  centreOnWalker(name: string): void {
    const pose = this.walkers.pose(name);
    if (pose) this.flyTo(new Vector3(pose.at[0], pose.height, -pose.at[1]), Math.max(this.camera.zoom, 4));
  }

  /**
   * The way a walker has come, as a ribbon in the accent lying on the ground, for the Street Walk
   * menu's 3D map; `undefined` takes it away. Each run is a list of points in metres, east and north.
   */
  setRoute(runs: readonly (readonly [number, number])[][] | undefined): void {
    if (this.route) {
      this.scene.remove(this.route);
      this.route.geometry.dispose();
      (this.route.material as MeshBasicMaterial).dispose();
      this.route = undefined;
    }
    this.needsRender = true;
    if (!runs?.some((r) => r.length > 1)) return;
    const half = ROUTE_WIDTH / 2;
    const pos: number[] = [];
    const index: number[] = [];
    for (const run of runs) {
      if (run.length < 2) continue;
      const first = pos.length / 3;
      run.forEach((p, i) => {
        // Across the way at this point: square to the line through its neighbours.
        const a = run[Math.max(0, i - 1)]!;
        const b = run[Math.min(run.length - 1, i + 1)]!;
        const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
        const nx = (-(b[1] - a[1]) / len) * half;
        const ny = ((b[0] - a[0]) / len) * half;
        const y = this.groundAt(p[0], p[1]) + ROUTE_LIFT;
        pos.push(p[0] + nx, y, -(p[1] + ny), p[0] - nx, y, -(p[1] - ny));
        if (i) {
          const k = first + (i - 1) * 2;
          index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
        }
      });
    }
    const g = new BufferGeometry();
    g.setAttribute("position", new Float32BufferAttribute(pos, 3));
    g.setIndex(index);
    const mat = new MeshBasicMaterial({ color: this.palette.accent, side: DoubleSide, transparent: true, opacity: 0.95, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -8 });
    const mesh = new Mesh(g, mat);
    mesh.renderOrder = 5;
    mesh.userData.noPick = true;
    this.route = mesh;
    this.scene.add(mesh);
  }

  /** True while a camera or focus animation is running. */
  get animating(): boolean {
    return this.tweens.length > 0;
  }

  /**
   * Renders a frame and samples it, so tests can tell a real 3D picture from a blank canvas
   * (headless browsers can report success while drawing nothing).
   */
  probe(): { width: number; height: number; distinctColours: number; samples: number } {
    this.draw();
    const gl = this.renderer.getContext();
    const w = gl.drawingBufferWidth;
    const h = gl.drawingBufferHeight;
    const px = new Uint8Array(4);
    const seen = new Set<number>();
    const n = 24;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        gl.readPixels(Math.floor(((i + 0.5) * w) / n), Math.floor(((j + 0.5) * h) / n), 1, 1, gl.RGBA, gl.UNSIGNED_BYTE, px);
        // Quantise a little so anti-aliasing noise does not count as distinct colours.
        seen.add(((px[0]! >> 3) << 10) | ((px[1]! >> 3) << 5) | (px[2]! >> 3));
      }
    }
    return { width: w, height: h, distinctColours: seen.size, samples: n * n };
  }

  /** Where a building's roof centre or a room's centre is on the page, in CSS pixels. For tests. */
  screenPoint(kind: "building" | "room", id: string): { x: number; y: number } | undefined {
    const v = new Vector3();
    const rect0 = this.renderer.domElement.getBoundingClientRect();
    const toPage = (p: Vector3) => {
      p.project(this.activeCamera);
      return { x: rect0.left + (p.x * 0.5 + 0.5) * rect0.width, y: rect0.top + (-p.y * 0.5 + 0.5) * rect0.height };
    };
    if (kind === "building") {
      const b = this.buildings.get(id);
      const mesh = this.buildingMeshes.get(id);
      if (!b || !mesh) return undefined;
      // Another building may stand in front of the roof centre, so try several roof points and
      // return the first one where a click really lands on this building and not on a label.
      const top = mesh.position.y + b.height * mesh.scale.y;
      const ring = b.outline[0]!;
      const candidates: [number, number][] = [b.center];
      for (let i = 0; i + 1 < ring.length; i += 2) {
        candidates.push([(ring[i]! / 10) * 0.8 + b.center[0] * 0.2, (ring[i + 1]! / 10) * 0.8 + b.center[1] * 0.2]);
      }
      for (const [x, y] of candidates) {
        const p = toPage(v.set(x, top, -y));
        const hit = this.pickAt(p.x, p.y);
        if (hit?.type === "building" && hit.id === id && !this.labelAt(p.x, p.y)) return p;
      }
      return undefined;
    } else {
      const r = this.roomsByCode.get(id);
      const mesh = this.roomMeshes.get(id);
      if (!r || !mesh) return undefined;
      v.set(r.c[0], mesh.position.y + mesh.scale.y, -r.c[1]);
    }
    v.project(this.activeCamera);
    const rect = this.renderer.domElement.getBoundingClientRect();
    return { x: rect.left + (v.x * 0.5 + 0.5) * rect.width, y: rect.top + (-v.y * 0.5 + 0.5) * rect.height };
  }

  /** Camera pose for tests and debugging: angles in degrees, target in metres. */
  cameraState(): { azimuth: number; polar: number; zoom: number; target: [number, number, number] } {
    const t = this.controls.target;
    return {
      azimuth: (this.controls.getAzimuthalAngle() * 180) / Math.PI,
      polar: (this.controls.getPolarAngle() * 180) / Math.PI,
      zoom: this.camera.zoom,
      target: [t.x, t.y, t.z],
    };
  }

  /** True once WebGL produced a context. */
  get ok(): boolean {
    return !!this.renderer.getContext() && !this.renderer.getContext().isContextLost();
  }

  dispose(): void {
    this.disposed = true;
    bindVenueScene(undefined);
    this.setPlacementGhost(undefined);
    this.venueAvatars.clear();
    this.game?.dispose();
    this.walkers.clear();
    cancelAnimationFrame(this.raf);
    if (this.gpuFence) {
      const gl = this.renderer.getContext() as WebGL2RenderingContext;
      if (gl && !gl.isContextLost() && typeof gl.deleteSync === "function") gl.deleteSync(this.gpuFence);
      this.gpuFence = null;
    }
    this.controls.dispose();
    this.street.dispose();
    for (const l of this.landmarks) l.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
    this.labels.clear();
  }
}
