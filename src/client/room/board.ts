// The play area: a Konva stage with one layer each for the map and grid,
// drawings, tokens, fog, and transient overlays (previews, rulers, pointers).
//
// Input is handled with native pointer events on the container rather than
// Konva's event system, so one place decides between panning, pinching,
// dragging and the active tool.

import Konva from "konva";
import {
  cellDistance,
  formatDistance,
  hexCenter,
  hexCorners,
  isHex,
  isOnGrid,
  pointToHex,
  simplify,
  snapToCellCenter,
  snapToVertex,
  snapTokenCenter,
  stepLanding,
  templateGeometry,
} from "../../shared/geometry";
import type { Point, TemplateShape } from "../../shared/geometry";
import { randomId } from "../../shared/ids";
import type { ItemMap } from "../../shared/ops";
import { canDelete } from "../../shared/permissions";
import type { Ephemeral, MeasureShape } from "../../shared/protocol";
import { EMPTY, STAMP_SIZE_STEP, cellAt, isBuildingFloor, isTerrainFloor, sceneAreaCells, snapDeg, snapPos, snapSize, stampBlock, PLAIN_WALL, sceneWallType } from "../../shared/terrain";
import type { CellBounds, StampId } from "../../shared/terrain";
import type { DrawShape, DrawingItem, FogItem, Item, ItemPatch, Scene, SceneLight, SceneVision, TerrainItem, TokenItem } from "../../shared/types";
import { isCompass, sceneBounds } from "../../shared/types";
import { fileUrl } from "../api";
import {
  deleteSelection,
  duplicateSelection,
  nudgeSelection,
  rotateSelection,
  toggleHidden,
  toggleLocked,
} from "./actions";
import type { BoardApi, BuildAction, BuildOptions, RoomClient, RoomState } from "./client";
import { COMPASS_SIZE_STEP, compassesKey, drawCompass, inCompassCore, sizeBy, tokenCovers, turnBy } from "./compass";
import type { CompassLook } from "./compass";
import { voiceLink } from "./voiceLink";
import { distanceSquares } from "../../shared/units";
import { characterLabel, nightvisionOf, poseOf } from "../../shared/characters";
import { WallIndex, doorNear, isOwnSightToken, isSightToken, lightNear, moveStop, segmentsOf, toggledDoor, type Seg } from "./vision";
import { BoardSight, FOG_CACHE_MAX, drawGlows, glowsOf, type SceneArea, type SightGeometry } from "./boardSight";
import { moonlightOf, weatherHere } from "../../shared/calendar";
import type { Calendar } from "../../shared/calendar";
import {
  BuildEdit,
  BuildRenderer,
  buildUndo,
  doorSegment,
  drawStampAt,
  edgeOf,
  floorChar,
  paintCode,
  keyCol,
  keyRow,
  refOf,
  sceneTerrain,
  setPortal,
  setWall,
  stampColour,
  wallsFor,
  repaintWall,
} from "./build";
import type { DoorHit, DoorRef, EditResult, Side, StampHit, StampRef, WallDraw } from "./build";
import { BUILD_TOASTS, DUPLICATE_OFFSETS, HEX_TOAST, TOUCH_HINTS, WheelSteps, isMacPlatform, pickUnder, wheelIntent } from "./buildInput";
import { SCATTER_BRUSHES, scatterDab } from "./scatter";
import { FX_LOOKS, isFxLook, isSignLook, sizeAt, spellFx, tokenSpell, zoneSpell } from "../../shared/spellfx";
import { ZONE_LOOKS, isZoneLook, spellLookMoves, type TokenLook } from "../../shared/zones";
import { drawZone, rgba, seedOf, zoneOf, type Zone } from "./zonefx";
import { AFTER_IMAGE_MS, blinkFade, drawTokenLook, flyLift, tokenLookLayer, type OnToken } from "./tokenfx";
import { cantCast, cantStep, castRaise, castRounds, castingAs, payForCast, poseModelUrl, putDownCharacters, steppingNow, spendStep, type Stepping } from "../party";
import { partyGone, partyLanding, partyOn, sendTokens, sentGone, takeParty } from "../levels";
import { drawFx, fxDuration, type FxPlay } from "./spellfx";
import { foldOf } from "../ui/objectGroups";
import {
  CLIPBOARD_MAX,
  canResize,
  centreOf,
  clampShift,
  decodeObjects,
  encodeObjects,
  groupFits,
  onGrid,
  placeGroupAt,
  placedOf,
  samePlaced,
  shiftGroup,
  sizeGroup,
  turnGroup,
} from "./stampGeom";
import type { Placed } from "./stampGeom";
import type { FloorId } from "../../shared/terrain";
import { thisBoardPixelRatio } from "./boardPixels";
import { dropImage, getImage, imageFailed, imageStatus, retryImage } from "./images";
import { SmallCopies, lowMemory, mapSource, meanwhile, sendSmallCopy, smallUrl, wholeAllowed } from "./mapPicture";
import { FLYING_LIFT, WALL_HEIGHT, cardSize, coverScale, floorScale, initialsOf, piecesWithHeights, wallsOf, type Board3dSource, type Change3d, type CoverMap, type Floor3d, type PaintMap, type Standee, type Walls3d } from "./view3dModel";
import { shapeOf, type Object3d } from "./view3dObjects";
import { buildingsOf, eavesOf, enclosedCells, samplesOf, type Building3d } from "./view3dRoofs";
import { WORLD_SQUARE, floorCells, mapHoles, mapLooksOutdoors, mapObjects, mapRaised, mapTallWalls, toScene, toWorld, withoutStanding, type MapPlacement } from "./view3dMapData";
import type { RaisedFloor } from "./view3dGround";
import type { ClearingMasks } from "./view3dClearing";
import { findThings, foundHoles, foundObjects, type Found } from "./view3dFound";
import { rockMask } from "./view3dRock";
import { decodeSidecar, type SeasonSidecar } from "../dd/sidecar";
import { castBounds, castVolume, tokenLookBounds, tokenLookVolume, zoneBounds, zoneVolume, type Effect3d } from "./view3dEffects";
import { mapCliffs, type Cliff3d } from "./view3dCliffs";
import { textureTile } from "./dungeonTextures";
import { lazyHit } from "./lazyHit";
import type { LazyHit } from "./lazyHit";
import { NO_MAP_LOAD, sameMapLoad } from "./mapLoading";
import { outOfView, reachOf, viewOf } from "./tokenView";
import type { Box } from "./tokenView";
import type { MapLoad } from "./mapLoading";
import { SeasonBaker, outdoorKey } from "./seasons";
import { dungeonObjects, whenDungeonObjects } from "./dungeonStamps";
import { textureChoice, textureFloor } from "./dungeonTextures";
import type { SeasonJob, SeasonJobData } from "./seasons";
import { SeasonPlanner, SidecarCache } from "./mapData";
import type { SceneDataState } from "./mapData";
import { seedFrom } from "./seasonKeys";
import { dungeondraftSquares, pictureFitsMap, sortDroppedFiles } from "../mapImport";
import { MONSTER_DRAG_TYPE, placeMonster, readMonsterDrag } from "../monsters/place";
import { NPC_DRAG_TYPE, placeNpc, readNpcDrag } from "../npcs/place";

import { LIBRARY_DRAG_TYPE, placeFromLibrary, readLibraryDrag, uploadAndPlace } from "../library";

const FONT = "Inter, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
const FOG_COLOR = "#0b0d11";
const SELECT_COLOR = "#4fd1ff";
/** Build tool: what a click or drag would take away. */
const REMOVE_COLOR = "#ff7b7b";
/** Build › Select: what a click would select (selected things are SELECT_COLOR), as in Dungeondraft. */
const HOVER_COLOR = "#ffd24f";
/** Moving more objects than this, only their outlines follow the pointer (the overlay redraws often). */
const GHOST_ART_MAX = 60;
/** Build › Select: how near (in screen pixels) a click must be to a door to pick it, with a mouse and with a finger. */
const DOOR_REACH_MOUSE = 8;
const DOOR_REACH_TOUCH = 16;
const MIN_SCALE = 0.03;
const MAX_SCALE = 8;
const DRAG_THRESHOLD = 5;
const EPH_INTERVAL = 40;
const TRAIL_MS = 900;
/** A weapon's step: its doorways of light, and the line it's drawn out with. */
const STEP_COLOR = "#ffdf8a";
/** While the pointer is held still, it's sent again this often, so it stays on everyone's screen. */
const POINTER_HOLD_MS = 200;
/** How long a ping (a click with the pointer) pulses. */
const PING_MS = 3500;
/** Rings on a token the GM has found from the initiative list. */
const SPOTLIGHT_COLOR = "#ffd23f";
// Every canvas the board makes takes its pixels from this: fewer than the screen has on a phone or
// tablet, where the board's seven canvases are drawn again on every frame of a pan (boardPixels.ts).
Konva.pixelRatio = thisBoardPixelRatio();

/**
 * Spells that move (drifting fog, a flyer's bob) are drawn again at most this often: about 30 times
 * a second, half a screen's rate, and half the work for a tablet.
 */
const ZONE_FRAME_MS = 30;
/** How far short of a wall a player's token stops, in squares. */
const WALL_GAP = 0.05;
/** The painted trees are taken off the 3D floor at this many pixels a square at most (view3dClearing.ts). */
const CLEAR_PX = 48;
/** How far a light the GM adds reaches to begin with, in squares. */
const OWN_LIGHT_SQUARES = 6;
/** A brush stroke is stored in pieces of at most this many points. */
const STROKE_PIECE_POINTS = 1500;

/** Shown once per page load: the hint that doors can't be dragged, and each Build mode's touch hint. */
let doorDragWarned = false;
/** Under the pointer in Doors, what a click there makes (a click with Alt takes it away). */
const DOOR_HOVER_COLORS: Record<BuildOptions["doorStyle"], string> = {
  open: REMOVE_COLOR,
  door: "#d9a066",
  secret: "#c77dff",
  window: "#8fd0ec",
};
const touchHintsShown = new Set<string>();

interface Camera {
  x: number;
  y: number;
  scale: number;
}

interface TokenNode {
  group: Konva.Group;
  item: TokenItem | null;
  selected: boolean;
  cell: number;
  dirty: boolean;
  /** The HP its character sheet gave when it was drawn ("34/49"), so a new reading redraws it. */
  hp?: string;
  /** The looks of the spells on it when it was drawn, so a spell put on or ended redraws it. */
  looks?: string;
  /** Unseen, and not to be shown on this page (the sight never shows it either). */
  gone?: boolean;
  /** Flying: its picture, lifted above its place and bobbing (with the spell's seed). */
  lifted?: { body: Konva.Group; seed: number };
  /** Blink: its picture, flickering out and back (with the spell's seed, and its own opacity). */
  blink?: { body: Konva.Group; seed: number; base: number };
  /** Its picture as drawn, for a spectral token's after-image. */
  picture?: OnToken["picture"];
  /** All it draws, as a box round its middle (tokenView.ts): off the screen, it isn't drawn. */
  reach?: Box;
}

interface DrawingNode {
  shape: Konva.Shape;
  item: DrawingItem;
  selected: boolean;
  /**
   * Where the shape sits when not being dragged. Lines and polygons sit at 0,0 with
   * absolute points; rectangles, ellipses and text carry their own position.
   */
  base: Point;
}

interface Ruler {
  a: Point;
  b: Point;
  label: string;
  color: string;
  expires: number;
  shape: MeasureShape;
}

type Gesture =
  | { kind: "none" }
  | { kind: "pan"; pointerId: number; start: Point; cam: Camera; moved: boolean; onClick?: () => void }
  | { kind: "pinch"; startDist: number; startMid: Point; cam: Camera }
  | {
      kind: "drag-items";
      pointerId: number;
      /** The item under the pointer: the group follows it, and snaps by it when it's a token. */
      id: string;
      /** Every token moving (from the selection), with where each started. */
      origs: Map<string, Point>;
      /** Every drawing and note moving with them. */
      drawings: string[];
      start: Point;
      startWorld: Point;
      moved: boolean;
      lastEph: number;
      /** Where each token has got to, when walls stop them (a player's, lighting on). */
      at: Map<string, Point>;
    }
  | { kind: "marquee"; pointerId: number; start: Point; node: Konva.Rect; additive: boolean }
  /** GM, lighting on: a light's marker pressed (it's picked); dragged, the light moves. */
  | { kind: "light-drag"; pointerId: number; index: number; start: Point; moved: boolean }
  | {
      kind: "draw";
      pointerId: number;
      shape: DrawShape;
      color: string;
      fill: boolean;
      width: number;
      start: Point;
      points: number[];
      node: Konva.Shape;
    }
  /** The Spells tool: aimed from start (the caster, snapped to a token pressed on) to end. */
  | { kind: "spell"; pointerId: number; start: Point; end: Point }
  /** Built: (GM) it passed over floor or objects built with the Build tool, which it doesn't take. */
  | { kind: "erase"; pointerId: number; ids: Set<string>; warned: boolean; built: boolean }
  | { kind: "fog-rect"; pointerId: number; start: Point; end: Point; node: Konva.Rect }
  | { kind: "fog-lasso"; pointerId: number; points: number[]; node: Konva.Line }
  | { kind: "fog-paint"; pointerId: number; points: number[]; pieces: number[][]; width: number; node: Konva.Line }
  | { kind: "measure"; pointerId: number; shape: MeasureShape; start: Point; end: Point; lastEph: number }
  /** The pointer. Moved: it has been dragged, so letting go isn't a ping. */
  | { kind: "pointer"; pointerId: number; lastEph: number; start: Point; at: Point; moved: boolean }
  /** A tap-style action (fog polygon corner, note, door, object) that happens on release, if it was a tap. */
  | {
      kind: "tap";
      pointerId: number;
      start: Point;
      world: Point;
      action: "poly" | "note" | "door" | "stamp" | "wallpoint";
      /** Build tool: Alt was held (take away rather than add). */
      alt?: boolean;
      /** Build tool, with a mouse: the object under the pointer, which a drag moves. */
      grab?: StampHit;
    }
  /**
   * Build › Objects › Erase (or Alt with a mouse): the objects a drag passes over, from the
   * last point, hidden until it's let go and then taken away as one undo step. Pad: how far
   * round an object a finger reaches. Until it's moved, it's a click, which takes only the
   * object on top.
   */
  | { kind: "build-erase-objects"; pointerId: number; refs: StampRef[]; start: Point; moved: boolean; last: Point; pad: number }
  /**
   * Build › Objects › Scatter: dabs of the brush along a drag, from the last dab. Each dab is
   * applied at once and folds into one undo step (key). Touch waits for the finger to move
   * (start: where it went down), so a pinch doesn't leave trees behind. Full: a part of the
   * map had no room for more.
   */
  | { kind: "build-scatter"; pointerId: number; last: Point | null; start: Point; key: string; applied: boolean; full: boolean }
  /** Build tool: painting floor with the brush (from the last point), or dragging out a rectangle or oval of it. */
  | { kind: "build-paint"; pointerId: number; last: Point; erase: boolean }
  | { kind: "build-rect"; pointerId: number; start: Cell; end: Cell; erase: boolean; circle: boolean }
  /**
   * Build tool: drawing or removing walls along grid lines, from grid corner to grid
   * corner. With a mouse, a click without a drag starts walls placed corner by corner.
   */
  | {
      kind: "build-wall";
      pointerId: number;
      vertex: { c: number; r: number };
      start: { c: number; r: number };
      moved: boolean;
      mode: WallDraw;
      mouse: boolean;
    }
  /**
   * Build › Select: pressed, not yet dragged. What's under the press is looked for when it
   * becomes a drag or a click, not before: while it's held, the wheel or a key can turn or
   * nudge the selection, and another tab can change the build. Changed: what's selected was
   * changed while it was held, so letting go isn't a click. Grab: the press was on something
   * selected, so a drag moves the selection even if a turn or nudge took it from under the
   * pointer meanwhile.
   */
  | {
      kind: "build-select";
      pointerId: number;
      start: Point;
      startWorld: Point;
      shift: boolean;
      mouse: boolean;
      changed?: boolean;
      grab: boolean;
    }
  /** Build › Select: dragging a box to select the objects whose middles are in it. */
  | { kind: "build-box"; pointerId: number; start: Point; end: Point; additive: boolean; node: Konva.Rect }
  /**
   * Build tool: dragging objects somewhere else, a square at a time (or, with Snap to squares
   * off, free: to a sixteenth of a square): the selection in Select, or the one under the
   * pointer in Objects (select: false, which leaves them unselected).
   */
  | {
      kind: "build-move-sel";
      pointerId: number;
      /** Where it was grabbed, in cells (fractional). */
      grab: { u: number; v: number };
      free: boolean;
      refs: StampRef[];
      orig: Placed[];
      shift: { dCol: number; dRow: number };
      select: boolean;
    }
  | { kind: "grid-align"; pointerId: number; start: Point; end: Point; node: Konva.Rect };

interface Cell {
  col: number;
  row: number;
}

function clampScale(s: number): number {
  return Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export function hexToRgba(hex: string, alpha: number): string {
  const n = parseInt(hex.slice(1), 16);
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

function textColorFor(hex: string): string {
  const n = parseInt(hex.slice(1), 16);
  const lum = 0.299 * ((n >> 16) & 255) + 0.587 * ((n >> 8) & 255) + 0.114 * (n & 255);
  return lum > 160 ? "#111" : "#fff";
}

const initials = initialsOf;

/** The raw 2D context behind a Konva context (for composite operations Konva doesn't wrap). */
function native(ctx: Konva.Context): CanvasRenderingContext2D {
  return (ctx as unknown as { _context: CanvasRenderingContext2D })._context;
}

/** Whether an object's middle is on the scene. (One left off it when the scene was made smaller can't be picked.) */
function onScene(p: Placed, all: CellBounds): boolean {
  const m = centreOf(p);
  return m.x >= all.c0 && m.x <= all.c1 + 1 && m.y >= all.r0 && m.y <= all.r1 + 1;
}

/** Whether a picked-out object is the one found. */
function sameRef(r: StampRef, h: StampHit): boolean {
  return r.cx === h.cx && r.cy === h.cy && r.i === h.i && r.key === h.stamp.join();
}

function sameDoor(a: DoorRef, b: DoorRef): boolean {
  return a.col === b.col && a.row === b.row && a.side === b.side;
}

/** Objects picked out, as one string: equal only for the same objects, as they are now, in the same order. */
function keysOf(refs: StampRef[]): string {
  return refs.map((r) => `${r.cx},${r.cy},${r.key}`).join(";");
}

/** Found objects in the order they're drawn: chunk rows top to bottom, each left to right, then each chunk's list. */
function inDrawingOrder(hits: StampHit[]): StampHit[] {
  return hits.slice().sort((a, b) => a.cy - b.cy || a.cx - b.cx || a.i - b.i);
}

/** Whether text is selected on the page (the chat, the guide), which a copy then copies. */
function pageTextSelected(): boolean {
  return !!window.getSelection()?.toString();
}

/**
 * Lets go of text selected on the page. Pressing the board doesn't (nothing on it can be
 * selected), where pressing anything else would; so a copy after it would take text selected
 * before it, not what was just picked out on the board.
 */
function dropPageTextSelection(): void {
  const s = window.getSelection();
  if (s && !s.isCollapsed) s.removeAllRanges();
}

export class Board implements BoardApi {
  private stage: Konva.Stage;
  private bgLayer = new Konva.Layer({ listening: false });
  private drawLayer = new Konva.Layer();
  /**
   * The lights' glows in the dark (boardSight.ts drawGlows): over the drawings, under the tokens,
   * and on a canvas of their own, because a flickering light wavers thirty times a second and
   * drawn with the tokens it had every one of them drawn again each time. Hidden on a scene
   * with no glows.
   */
  private glowLayer = new Konva.Layer({ listening: false, visible: false });
  private glowNode = new Konva.Shape({ listening: false, sceneFunc: (ctx) => this.drawLightGlows(native(ctx)) });
  /** Keeps the glows drawing while a light flickers in the dark. */
  private glowAnim: Konva.Animation;
  private glowFrameAt = 0;
  /**
   * The tokens, with the spell effects that stay on the map (drawings with fx) under them (ground)
   * and over them (air): one canvas for the three, as the fewer a page has, the lighter it runs.
   */
  private tokenLayer = new Konva.Layer();
  private tokenGroup = new Konva.Group();
  private groundFx = new Konva.Shape({ listening: false, sceneFunc: (ctx) => this.drawZones(native(ctx), "ground") });
  private airFx = new Konva.Shape({ listening: false, sceneFunc: (ctx) => this.drawZones(native(ctx), "air") });
  /** Keeps the token layer drawing while a moving spell (fog, vines, water, a flyer...) is on the map. */
  private zoneAnim: Konva.Animation;
  /** A sign was playing at the last frame (drawn with the tokens, whose layer is drawn again for it). */
  private signsDrawn = false;
  /** When the moving spells were last drawn. */
  private zoneFrameAt = 0;
  /** A spell that moves is on the map (one of the drawings last rendered). */
  private zonesMove = false;
  /** The spell zones that change the lighting, as last given to the dark: when they change, it's made again. */
  private zoneSightKey = "";
  /** The spells on each token of the scene drawn (drawings with `on`), by the token's id. */
  private spellsOn = new Map<string, DrawingItem[]>();
  /** Where each spectral token was lately, oldest first: its after-image. */
  private ghostTrails = new Map<string, { x: number; y: number; t: number }[]>();
  /**
   * The night's black and white (Night lighting): where only nightvision sees, the map and tokens
   * under it lose their colour (its canvas blends as "saturation"). Players' views only.
   */
  private monoLayer = new Konva.Layer({ listening: false });
  /** Lighting and line of sight's darkness (vision.ts): over the tokens, under the GM's fog. */
  private sightLayer = new Konva.Layer({ listening: false });
  private fogLayer = new Konva.Layer({ listening: false });
  private uiLayer = new Konva.Layer({ listening: false });
  /** The two layers things are picked from: their hit pictures are drawn when a pick needs them, not every frame (lazyHit.ts). */
  private hit: LazyHit = lazyHit([this.drawLayer, this.tokenLayer]);
  private sightNode = new Konva.Shape({ listening: false, sceneFunc: (ctx) => this.drawSight(native(ctx)) });
  private monoNode = new Konva.Shape({ listening: false, sceneFunc: (ctx) => this.drawMono(native(ctx)) });
  /** The doors' markers, for the GM to open and shut them with a click (with lighting on). */
  private doorNode = new Konva.Shape({ listening: false, sceneFunc: (ctx) => this.drawDoors(native(ctx)) });
  private bgRect = new Konva.Rect({ x: 0, y: 0, width: 1, height: 1, fill: "#2b2f36" });
  private mapNode = new Konva.Image({ x: 0, y: 0, image: undefined, visible: false });
  private gridNode: Konva.Shape;
  private fogNode: Konva.Shape;
  private trailNode: Konva.Shape;
  /** Spell effects playing (the Spells tool's, and others'), and the aim of the next one. */
  private fxNode: Konva.Shape;
  private fxPlays: FxPlay[] = [];
  /** Where the mouse is, for the Spells tool's preview before a press. */
  private spellHover: Point | null = null;
  /** Where the mouse is, after Take the party here: the party's drawn where they'd stand. */
  private partyHover: Point | null = null;
  /** Compass roses again, over the fog where it covers them: a compass is never hidden by fog. */
  private compassFogNode: Konva.Shape;
  /**
   * The compasses as last drawn over the fog (compassesKey). The fog is redrawn with the
   * tokens only when this changes: a compass moved, turned, sized, hidden, added or deleted.
   */
  private compassLook = "";
  private previewGroup = new Konva.Group();
  /** Shows the fog brush's size under the pointer. */
  private brushCursor = new Konva.Circle({
    radius: 10,
    stroke: "#ffffff",
    strokeWidth: 1.5,
    strokeScaleEnabled: false,
    dash: [5, 4],
    visible: false,
  });
  private rulerGroup = new Konva.Group();
  /** Built maps: floors, objects, walls and doors, drawn between the map image and the grid. */
  private build = new BuildRenderer();
  private buildNode: Konva.Shape;
  /** Build tool: what the next click would do, under the mouse. */
  private buildHover: Konva.Shape;
  private hover: Point | null = null;
  /** The map picture redrawn for the scene's season (snow, autumn, blossom, drought). */
  private seasons: SeasonBaker;
  private renderedSeasonsOff = false;
  private renderedSharpMaps = "auto";
  /** Which maps have a smaller copy (mapPicture.ts), and the ones this GM's page has tried to make one for. */
  private smallCopies = new SmallCopies();
  private smallTried = new Set<string>();
  /** Which picture of the map is on screen, and what would be chosen now (asked again when the zoom settles). */
  private mapShowing: "small" | "whole" = "small";
  private mapPick: (() => "small" | "whole" | "wait") | null = null;
  private mapPicked: "small" | "whole" | "wait" = "whole";
  private mapZoomTimer = 0;
  private mapDropTimer = 0;
  /** The map the board is showing, by its address: when that changes, the one before is let go. */
  private mapUrl: string | null = null;
  /** Scenes' Dungeondraft data for seasons (sidecars, loaded once a seasonal scene needs one). */
  private sidecars: SidecarCache;
  /** Plans the season bake from the scene's data state (and remembers data the bake refused). */
  private seasonPlan: SeasonPlanner;
  private seasonReplan = false;
  /** The data the shown scene's bake uses, if any (its "indoor map" hint is kept apart). */
  private shownData: SeasonJobData | undefined;
  /** Alt is held: the Build tool takes away instead of adding. */
  private altDown = false;
  /** Walls being placed corner by corner with a mouse: the corners so far, and the grid lines between them. */
  private wallPath: { corners: { c: number; r: number }[]; steps: [number, number, Side][][]; mode: WallDraw } | null = null;
  /** The last corner clicked, and when: the second click of a double-click finishes rather than adding or starting. */
  private lastWallClick: { at: number; c: number; r: number } | null = null;
  /** Build › Select: the objects and doors selected. Only this tab's: never sent. */
  private buildSel: { objects: StampRef[]; doors: DoorRef[] } = { objects: [], doors: [] };
  /** The selected objects where they stand now, in the same order (for outlines and the bars). */
  private selPlaced: Placed[] = [];
  /**
   * The last turn of the selection: the objects as they were before it, how far they've
   * been turned from there in all, and the objects it left (as keys). While the selection
   * is exactly those, the next turn starts from the same objects, so six turns of 15
   * degrees make one exact quarter turn.
   */
  private turnBase: { base: Placed[]; deg: number; keys: string } | null = null;
  /** Where sizing began, for each set of objects sizing has left (see sizeSelection). */
  private sizeBases = new Map<string, Placed[]>();
  /** Build tool: numbers bursts of turning, sizing or nudging, each of which is one undo step. */
  private burst = 0;
  /** Build › Select: what a click at the mouse would select (drawn yellow), and it as a key, to redraw only when it changes. */
  private hoverTarget: { obj: Placed | null; door: DoorRef | null } = { obj: null, door: null };
  private hoverKey = "";
  /** Build › Select: an object is under the mouse, so a drag would move it. */
  private hoverObject = false;
  /** Z is held: the mouse wheel turns objects 5 degrees at a time. */
  private zDown = false;
  /** Alt+wheel has sized the next object while Alt is held: Alt+click then places it rather than removing one. */
  private altScaled = false;
  /** The GM has been told once that the eraser leaves built floors and objects to the Build tool. */
  private builtEraseHinted = false;
  private wheelSteps = new WheelSteps(isMacPlatform(navigator.platform ?? "", navigator.userAgent ?? ""));
  /** Objects copied in Build › Select, where they stood, in the order they're drawn. */
  private clip: Placed[] | null = null;
  /** Ctrl+V was pressed: pastes this tab's copy, unless the browser's paste event comes first. */
  private pasteArm: ReturnType<typeof setTimeout> | null = null;
  /**
   * Where the mouse is on the board while it's over it (things are pasted under it). On the
   * screen, not the map: the map can move under a still mouse (a trackpad, the + and - keys).
   */
  private pointerPos: Point | null = null;
  /** The tool, Build mode and grid the last sync saw, to notice when they change. */
  private renderedTool = "";
  private renderedMode = "";
  private renderedGrid = "";

  private tokens = new Map<string, TokenNode>();
  private drawings = new Map<string, DrawingNode>();
  private fogItems: FogItem[] = [];
  /**
   * The fog, already composited, in scene coordinates. Rebuilt only when the fog
   * changes; panning and zooming just draw this image.
   */
  private fogCanvas: HTMLCanvasElement | null = null;
  private fogDirty = true;
  /** Lighting and line of sight: the walls' index, the lights, and the dark (boardSight.ts). */
  private sight: BoardSight;

  private renderedSceneId: string | null = null;
  private renderedScene: Scene | null = null;
  private renderedItems: ItemMap | null = null;
  private renderedSelection: string[] | null = null;
  private renderedGm = false;
  private renderedPreview = false;
  private renderedExplored: RoomState["explored"] | null = null;
  private renderedParty: RoomState["party"] = null;
  private renderedStats: RoomState["tokenStats"] | null = null;
  private renderedLookAs: string | null = null;
  /** The calendar the dark was last made with (the moons light a night). */
  private renderedCalendar: Calendar | null = null;
  private itemsDirty = false;
  private needsFit = true;
  private cameras = new Map<string, Camera>();

  private gesture: Gesture = { kind: "none" };
  private pointers = new Map<number, Point>();
  private spaceDown = false;
  private syncQueued = false;
  private dragging = new Set<string>();
  private remoteDrags = new Map<string, number>();
  private localRuler: Ruler | null = null;
  private remoteRulers = new Map<string, Ruler>();
  private trails = new Map<string, { color: string; points: { x: number; y: number; t: number }[] }>();
  /** Pings, one per person: a spot marked with a click of the pointer. */
  private pings = new Map<string, { color: string; x: number; y: number; t: number }>();
  private poly: { points: number[]; node: Konva.Line; start: Konva.Circle; mode: "hide" | "reveal" } | null = null;
  private anim: Konva.Animation;
  private cleanup: (() => void)[] = [];
  private zoomReport = 0;
  /** A table display: the part of the scene the GM last pointed it at (null: all of it). */
  private followRect: [number, number, number, number] | null = null;
  /** GM: whether this tab is steering table displays, on which scene, and how many there were. */
  private steering = false;
  private steeredScene: string | null = null;
  private displayCount = 0;
  private viewTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private el: HTMLDivElement,
    private room: RoomClient,
  ) {
    this.sight = new BoardSight(room);
    this.stage = new Konva.Stage({ container: el, width: el.clientWidth || 1, height: el.clientHeight || 1 });
    // One of Dungeon's textures made after it was first needed: draw it properly now.
    this.build.onReady = () => {
      this.buildReady++;
      this.bgLayer.batchDraw();
    };

    this.gridNode = new Konva.Shape({
      listening: false,
      sceneFunc: (ctx) => this.drawGrid(native(ctx)),
    });
    this.fogNode = new Konva.Shape({
      listening: false,
      sceneFunc: (ctx) => this.drawFog(native(ctx)),
    });
    this.trailNode = new Konva.Shape({
      listening: false,
      sceneFunc: (ctx) => this.drawTrails(native(ctx)),
    });
    this.fxNode = new Konva.Shape({
      listening: false,
      sceneFunc: (ctx) => this.drawSpells(native(ctx)),
    });
    this.compassFogNode = new Konva.Shape({
      listening: false,
      sceneFunc: (ctx) => this.drawCompassesOnFog(native(ctx)),
    });
    this.buildNode = new Konva.Shape({
      listening: false,
      sceneFunc: (ctx) => this.drawBuild(native(ctx)),
    });
    // A sidecar loaded, failed or may be tried again: the scene's bake is planned again.
    this.sidecars = new SidecarCache(() => this.replanSeason());
    // And when the data couldn't be used: planned again without it.
    this.seasonPlan = new SeasonPlanner(this.sidecars, room.roomId, () => this.replanSeason());
    this.seasons = new SeasonBaker(
      () => {
        // A seasonal picture is ready: show it.
        const scene = this.renderedScene;
        if (scene) {
          this.updateMap(scene);
          this.bgLayer.batchDraw();
        }
        // And how much of the map is outdoors, for the season picker's "indoor map" note (kept
        // apart for a bake that uses Dungeondraft data: see outdoorKey).
        const assetId = scene?.mapAssetId;
        const frac = assetId ? this.seasons.outdoor(assetId, this.shownData) : undefined;
        const hint = assetId ? outdoorKey(assetId, this.shownData) : "";
        if (assetId && frac !== undefined && room.state.mapOutdoor[hint] !== frac) {
          room.store.set((s) => ({ mapOutdoor: { ...s.mapOutdoor, [hint]: frac } }));
        }
      },
      room.display,
      this.seasonPlan.source,
    );
    this.buildHover = new Konva.Shape({
      listening: false,
      visible: false,
      sceneFunc: (ctx) => this.drawBuildHover(native(ctx)),
    });

    this.bgLayer.add(this.bgRect, this.mapNode, this.buildNode, this.gridNode);
    this.fogLayer.add(this.fogNode, this.compassFogNode);
    this.sightLayer.add(this.sightNode);
    this.monoLayer.add(this.monoNode);
    this.uiLayer.add(this.previewGroup, this.rulerGroup, this.fxNode, this.trailNode, this.brushCursor, this.buildHover, this.doorNode);
    this.tokenLayer.add(this.groundFx, this.tokenGroup, this.airFx);
    this.glowLayer.add(this.glowNode);
    // Konva warns of more than five layers on every page. These eight are on purpose: the night's
    // black and white needs a canvas of its own to blend, the dark, the fog and what's drawn
    // over them each cut holes in their own (see each), and the lights' glows have one so that a
    // flicker doesn't draw every token again. Only that one warning is left out.
    const warn = Konva.showWarnings;
    Konva.showWarnings = false;
    this.stage.add(this.bgLayer, this.drawLayer, this.glowLayer, this.tokenLayer, this.monoLayer, this.sightLayer, this.fogLayer, this.uiLayer);
    Konva.showWarnings = warn;
    // A zone follows its drawing: whenever the drawings are drawn (moved, dragged, changed), so are the zones.
    // (A spell on a token follows the token: they're drawn together.)
    this.drawLayer.on("draw", () => this.tokenLayer.batchDraw());
    this.zoneAnim = new Konva.Animation((frame) => {
      if (frame && frame.time - this.zoneFrameAt < ZONE_FRAME_MS) return false;
      this.zoneFrameAt = frame?.time ?? 0;
      this.animateTokens();
    }, this.tokenLayer);
    // A flickering light's waver: the glows alone, as often as a moving spell.
    this.glowAnim = new Konva.Animation((frame) => {
      if (frame && frame.time - this.glowFrameAt < ZONE_FRAME_MS) return false;
      this.glowFrameAt = frame?.time ?? 0;
    }, this.glowLayer);
    // Whatever asks for the tokens to be drawn again (lights changed, a door opened, a scene shown) used
    // to have the glows drawn with them: it still does, and in the same frame.
    const drawTokens = this.tokenLayer.batchDraw.bind(this.tokenLayer);
    this.tokenLayer.batchDraw = () => {
      this.glowLayer.batchDraw();
      return drawTokens();
    };
    // Grey drawn as "saturation" keeps what's under it (its light and dark) and takes away its colour.
    this.monoLayer.getNativeCanvasElement().style.mixBlendMode = "saturation";

    this.anim = new Konva.Animation(() => this.tick(), this.uiLayer);

    const on = <K extends keyof HTMLElementEventMap>(
      target: HTMLElement | Window,
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ) => {
      target.addEventListener(type, fn as EventListener, opts);
      this.cleanup.push(() => target.removeEventListener(type, fn as EventListener, opts));
    };
    on(el, "pointerdown", this.onPointerDown);
    on(el, "pointermove", this.onPointerMove);
    on(el, "pointerup", this.onPointerUp);
    on(el, "pointercancel", this.onPointerUp);
    on(el, "pointerleave", () => {
      this.pointerPos = null;
      if (this.spellHover || this.partyHover) {
        this.spellHover = null;
        this.partyHover = null;
        this.uiLayer.batchDraw();
      }
      this.updateBrushCursor(null);
      this.setHover(null);
    });
    on(el, "wheel", this.onWheel, { passive: false });
    on(el, "contextmenu", (e) => e.preventDefault());
    on(el, "dragover", this.onDragOver);
    on(el, "drop", this.onDrop);
    on(window, "paste", this.onPaste as EventListener);
    on(window, "copy", this.onCopy as EventListener);
    on(window, "keydown", this.onKeyDown);
    on(window, "keyup", this.onKeyUp);
    on(window, "blur", () => {
      this.setAlt(false);
      this.spaceDown = false;
      this.zDown = false;
      this.updateCursor();
    });
    const onHidden = () => {
      if (document.visibilityState !== "visible") this.zDown = false;
      // Back in view: Dungeondraft data that couldn't be loaded may be tried again.
      else this.sidecars.wake();
    };
    document.addEventListener("visibilitychange", onHidden);
    this.cleanup.push(() => document.removeEventListener("visibilitychange", onHidden));
    this.cleanup.push(() => {
      if (this.pasteArm) clearTimeout(this.pasteArm);
    });

    const ro = new ResizeObserver(() => {
      this.stage.size({ width: el.clientWidth, height: el.clientHeight });
      if (this.room.display) this.applyDisplayView();
      else if (this.needsFit) this.scheduleSync();
      this.stage.batchDraw();
    });
    ro.observe(el);
    this.cleanup.push(() => ro.disconnect());
    this.cleanup.push(room.store.subscribe(this.scheduleSync));
    // Steering table displays reacts at once, not on the next frame: a tab in the
    // background gets few frames, and switching "follow my view" off must still land.
    this.cleanup.push(
      room.store.subscribe(() => {
        if (this.room.isGm) this.updateSteering(this.room.state);
      }),
    );
    this.cleanup.push(room.onEph(this.onEph));
    // A pose's 3D model given or taken away (the party read again), or this device set to pictures
    // only: the 3D view stands the figures up again (standees3d, modelOf).
    let party = room.state.party;
    let models3d = room.state.models3d;
    this.cleanup.push(
      room.store.subscribe(() => {
        const s = this.room.state;
        if (s.party === party && s.models3d === models3d) return;
        party = s.party;
        models3d = s.models3d;
        if (this.listeners3d.size) this.tell3d("tokens");
      }),
    );

    // Each layer's drawing timed, for the frame-rate readout (?fps, FpsMeter).
    for (const layer of this.stage.getLayers()) {
      let from = 0;
      layer.on("beforeDraw", () => {
        from = performance.now();
      });
      layer.on("draw", () => {
        this.drawMs += performance.now() - from;
        this.draws++;
      });
    }

    room.board = this;
    this.sync();
  }

  private drawMs = 0;
  private draws = 0;

  drawStats(): { ms: number; draws: number } {
    const out = { ms: this.drawMs, draws: this.draws };
    this.drawMs = 0;
    this.draws = 0;
    return out;
  }

  // ---------------------------------------------------------------- the 3D view (view3d.ts)

  /** Who's watching for the 3D view: told when the floor, the tokens or the 2D view change. */
  private listeners3d = new Set<(what: Change3d) => void>();
  /** The 3D floor is being drawn: the layers drawn for it are no news to it. */
  private making3d = false;
  private floor3dCanvas: HTMLCanvasElement | null = null;
  private cover3dCanvas: HTMLCanvasElement | null = null;
  private paint3dCanvas: HTMLCanvasElement | null = null;
  /** The picture with its standing trees taken off, being worked out or done, and what from. */
  private clearing3d: { img: CanvasImageSource; key: unknown; w: number; h: number; canvas: HTMLCanvasElement | null; stop: () => void } | null = null;
  /** A picture map's own trees, bushes and rocks, found in it (view3dFound.ts), and what from. */
  private found3dOf: { scene: Scene; sum: number; list: Found[]; cliffs: Cliff3d[] } | null = null;
  /** A picture map's rooms from its walls alone, as last worked out, and what from (its walls and grid). */
  private walledRooms3dOf: { vision: unknown; scene: Scene; list: { b: Building3d; keys: Set<string> }[] } | null = null;
  /** The built map's buildings as last worked out, and what from (they change only with the build). */
  private buildings3dOf: { index: unknown; scene: Scene; list: { b: Building3d; keys: Set<string> }[] } | null = null;
  /**
   * The scene's map data (a Dungeondraft or Dungeon map's sidecar), read for the 3D view: its
   * trees and its rooms. Fetched the first time 3D asks for the scene, then kept.
   */
  private mapData3d: {
    assetId: string;
    data: SeasonSidecar | null;
    objects?: { scene: Scene; list: Object3d[] };
    rooms?: { scene: Scene; list: { b: Building3d; keys: Set<string> }[] };
    cliffs?: { scene: Scene; list: Cliff3d[] };
    /** Its walls standing other than 3 m (a Dungeon map's), in scene units. */
    tall?: { scene: Scene; list: { line: Seg; h: number; lo?: number }[] };
    /** Its raised floors (a Dungeon map's), in scene units. */
    raised?: { scene: Scene; list: RaisedFloor[] };
  } | null = null;
  /** Counts the times the built map has had something ready to draw properly (a texture made). */
  private buildReady = 0;
  /**
   * The built map as the 3D floor has it (without the objects standing up in 3D), and what it was
   * drawn from: drawn again only when one of those changes, not every time the fog or the dark does.
   */
  private built3d: {
    canvas: HTMLCanvasElement;
    index: unknown;
    hidden: unknown;
    scene: Scene;
    w: number;
    h: number;
    gm: boolean;
    objects: boolean;
    ready: number;
  } | null = null;

  /** The scene as this page shows it, for the 3D view: the board stays the one place that decides what a page sees. */
  source3d(): Board3dSource {
    return {
      floor: (maxPx) => this.floor3d(maxPx),
      standees: () => this.standees3d(),
      walls: () => this.walls3d(),
      objects: () => this.objects3d(),
      wallTexture: (id) => (this.renderedScene && !isHex(this.renderedScene.grid) ? textureTile(id) : null),
      buildings: () => this.buildings3d(),
      effects: () => this.effects3d(),
      cliffs: () => {
        const scene = this.renderedScene;
        const md = scene ? this.mapData(scene) : null;
        // A picture without map data: the cliffs found in it.
        if (scene && !md && this.found3dOf?.scene === scene) return this.found3dOf.cliffs;
        if (!scene || !md?.data.cliffs?.length || !this.mapData3d) return [];
        if (this.mapData3d.cliffs?.scene !== scene) this.mapData3d.cliffs = { scene, list: mapCliffs(md.data.cliffs, md.place) };
        return this.mapData3d.cliffs.list;
      },
      raised: () => {
        const scene = this.renderedScene;
        const md = scene ? this.mapData(scene) : null;
        if (!scene || !md?.data.raised?.length || !this.mapData3d) return [];
        if (this.mapData3d.raised?.scene !== scene) this.mapData3d.raised = { scene, list: mapRaised(md.data.raised, md.place) };
        return this.mapData3d.raised.list;
      },
      gmView: () => this.isGm && !this.room.state.fogOpts.preview,
      view: () => {
        if (!this.renderedScene) return null;
        const tl = this.toWorld({ x: 0, y: 0 });
        const br = this.toWorld({ x: this.stage.width(), y: this.stage.height() });
        return { x: (tl.x + br.x) / 2, y: (tl.y + br.y) / 2, w: br.x - tl.x, h: br.y - tl.y };
      },
      subscribe: (fn) => {
        if (!this.listeners3d.size) {
          // The map, the drawings, the dark and the fog are the floor; the token layer is the tokens.
          const floor = () => {
            if (!this.making3d) this.tell3d("floor");
          };
          for (const layer of [this.bgLayer, this.drawLayer, this.sightLayer, this.fogLayer]) layer.on("draw.view3d", floor);
          this.tokenLayer.on("draw.view3d", () => {
            if (!this.making3d) this.tell3d("tokens");
          });
        }
        this.listeners3d.add(fn);
        return () => {
          this.listeners3d.delete(fn);
          if (this.listeners3d.size) return;
          for (const layer of [this.bgLayer, this.drawLayer, this.sightLayer, this.fogLayer, this.tokenLayer]) layer.off("draw.view3d");
          this.clearing3d?.stop();
          this.clearing3d = null;
        };
      },
    };
  }

  private tell3d(what: Change3d): void {
    for (const fn of this.listeners3d) fn(what);
  }

  /**
   * The 3D view's floor: the scene's whole area as this page draws it, but for the tokens and what's
   * drawn over them (pings, rulers, spells playing): the map (in its season), the built map, the
   * grid, the lights' glow, the drawings, and over them the dark and the fog, dimmed for the GM as
   * in 2D. And what covers it, small, for which walls the 3D view raises.
   */
  private floor3d(maxPx: number): Floor3d | null {
    const scene = this.renderedScene;
    if (!scene) return null;
    const area = sceneBounds(scene);
    const w = area.x1 - area.x0, h = area.y1 - area.y0;
    if (!(w > 0 && h > 0)) return null;
    const k = floorScale(w, h, maxPx);
    const canvas = (this.floor3dCanvas ??= document.createElement("canvas"));
    const cw = Math.max(1, Math.round(w * k)), ch = Math.max(1, Math.round(h * k));
    if (canvas.width !== cw || canvas.height !== ch) {
      canvas.width = cw;
      canvas.height = ch;
    }
    const c = canvas.getContext("2d")!;
    const gmView = this.isGm && !this.room.state.fogOpts.preview;
    this.making3d = true;
    try {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.globalCompositeOperation = "source-over";
      c.clearRect(0, 0, cw, ch);
      c.setTransform(k, 0, 0, k, -area.x0 * k, -area.y0 * k);
      c.fillStyle = scene.background;
      c.fillRect(area.x0, area.y0, w, h);
      const img = this.mapNode.visible() ? (this.mapNode.image() as CanvasImageSource | undefined) : undefined;
      const built = isHex(scene.grid) ? null : this.built3dCanvas(scene, area, cw, ch, k, gmView);
      // The map as painted, its trees still on it: what standing things take their colours from, and
      // where a picture without map data has its own trees found.
      const objectPaint = this.paint3d(scene, img, null, built, w, h);
      const found = img ? this.found3d(scene, objectPaint, img, built) : [];
      if (img) c.drawImage(img, 0, 0, scene.width, scene.height);
      // The painted trees that stand up in 3D, taken off the picture (once that's worked out).
      const cleared = img ? this.clearedPicture(scene, img, k, found) : null;
      if (cleared) c.drawImage(cleared, 0, 0, scene.width, scene.height);
      if (built) c.drawImage(built, area.x0, area.y0, w, h);
      const paint = cleared ? this.paint3d(scene, img, cleared, built, w, h) : objectPaint;
      this.drawGridOver(c, area, k);
      this.drawLightGlows(c);
      // The drawings, as Konva draws them, over the scene's whole area (on screen or not).
      if (this.drawLayer.getChildren().length) {
        const s = this.stage.scaleX();
        const drawn = this.drawLayer.toCanvas({
          x: this.stage.x() + area.x0 * s,
          y: this.stage.y() + area.y0 * s,
          width: w * s,
          height: h * s,
          pixelRatio: cw / (w * s),
        });
        c.drawImage(drawn, area.x0, area.y0, w, h);
      }
      // What covers it: once small, to read back, then over the floor.
      const ck = coverScale(w, h, scene.grid.size);
      const small = (this.cover3dCanvas ??= document.createElement("canvas"));
      const sw = Math.max(1, Math.ceil(w * ck)), sh = Math.max(1, Math.ceil(h * ck));
      if (small.width !== sw || small.height !== sh) {
        small.width = sw;
        small.height = sh;
      }
      const sc = small.getContext("2d", { willReadFrequently: true })!;
      sc.setTransform(1, 0, 0, 1, 0, 0);
      sc.clearRect(0, 0, sw, sh);
      sc.setTransform(ck, 0, 0, ck, -area.x0 * ck, -area.y0 * ck);
      let cover: CoverMap | null = null;
      if (this.drawCover3d(sc, scene, gmView)) {
        const data = sc.getImageData(0, 0, sw, sh).data;
        const alpha = new Uint8ClampedArray(sw * sh);
        for (let i = 0; i < alpha.length; i++) alpha[i] = data[i * 4 + 3];
        cover = { x0: area.x0, y0: area.y0, k: ck, w: sw, h: sh, alpha };
        this.drawCover3d(c, scene, gmView);
      }
      return { scene, canvas, cover, area, paint, objectPaint };
    } finally {
      this.making3d = false;
    }
  }

  /** The built map as the 3D floor has it (without the objects standing up in 3D), on the canvas it's kept on, the floor's size. */
  private built3dCanvas(scene: Scene, area: SceneArea, cw: number, ch: number, k: number, gmView: boolean): HTMLCanvasElement {
    const index = this.build.model.index;
    const hidden = this.build.model.hiddenSlots;
    const objects = !!dungeonObjects();
    let b = this.built3d;
    if (
      !b ||
      b.index !== index ||
      b.hidden !== hidden ||
      b.scene !== scene ||
      b.w !== cw ||
      b.h !== ch ||
      b.gm !== gmView ||
      b.objects !== objects ||
      b.ready !== this.buildReady
    ) {
      const canvas = b?.canvas ?? document.createElement("canvas");
      if (canvas.width !== cw || canvas.height !== ch) {
        canvas.width = cw;
        canvas.height = ch;
      }
      const x = canvas.getContext("2d")!;
      x.setTransform(1, 0, 0, 1, 0, 0);
      x.clearRect(0, 0, cw, ch);
      x.setTransform(k, 0, 0, k, -area.x0 * k, -area.y0 * k);
      this.build.drawFloor3d(x, scene, k, gmView, (id) => shapeOf(id) !== null);
      b = this.built3d = { canvas, index, hidden, scene, w: cw, h: ch, gm: gmView, objects, ready: this.buildReady };
    }
    return b.canvas;
  }

  /**
   * A picture map's own trees, bushes, bare trees and rocks, found in the map as painted
   * (view3dFound.ts): none on a map with map data (that says where its own are) or drawn on rock (a
   * cave). Found again only when what's painted changes.
   */
  private found3d(scene: Scene, paint: PaintMap | null, img: CanvasImageSource, built: HTMLCanvasElement | null): Found[] {
    const md = scene.mapData;
    if (!paint || (md && !md.hold && md.forAssetId === scene.mapAssetId)) return [];
    // What's painted, summed over a spread of its pixels: the same sum, the same things.
    let sum = paint.w * 31 + paint.h;
    for (let i = 0; i < paint.rgba.length; i += 37) sum = (sum * 33 + paint.rgba[i]) | 0;
    const was = this.found3dOf;
    if (was && was.scene === scene && was.sum === sum) return was.list;
    const picture = { w: scene.width, h: scene.height };
    let list: Found[] = [];
    const cliffs: Cliff3d[] = [];
    if (!rockMask(paint, picture, scene.grid.size)) {
      // Looked at closer than the paint (about 20 pixels a square, at most 2048 across), so a bare tree's thin branches show.
      const area = sceneBounds(scene);
      const aw = area.x1 - area.x0, ah = area.y1 - area.y0;
      const k = Math.min(20 / Math.max(1, scene.grid.size), 2048 / Math.max(aw, ah));
      const dw = Math.max(1, Math.round(aw * k)), dh = Math.max(1, Math.round(ah * k));
      const canvas = document.createElement("canvas");
      canvas.width = dw;
      canvas.height = dh;
      const x = canvas.getContext("2d", { willReadFrequently: true });
      if (x) {
        x.setTransform(dw / aw, 0, 0, dh / ah, (-area.x0 * dw) / aw, (-area.y0 * dh) / ah);
        x.fillStyle = scene.background;
        x.fillRect(area.x0, area.y0, aw, ah);
        // The picture alone: the built map's grass and floors aren't things on the ground.
        x.drawImage(img, 0, 0, scene.width, scene.height);
        x.setTransform(1, 0, 0, 1, 0, 0);
        try {
          const detail: PaintMap = { x0: area.x0, y0: area.y0, k: dw / aw, w: dw, h: dh, rgba: x.getImageData(0, 0, dw, dh).data };
          list = findThings(detail, picture, scene.grid.size, cliffs);
          // What the built map covers is the built map's: a painted tree under a built floor doesn't stand.
          if (built && list.length) {
            x.clearRect(0, 0, dw, dh);
            x.drawImage(built, 0, 0, dw, dh);
            const cover = x.getImageData(0, 0, dw, dh).data;
            list = list.filter((f) => {
              const i = Math.floor((f.x - area.x0) * (dw / aw)), j = Math.floor((f.y - area.y0) * (dh / ah));
              return i < 0 || j < 0 || i >= dw || j >= dh || cover[(j * dw + i) * 4 + 3] < 128;
            });
          }
        } catch {
          list = [];
        }
      }
    }
    this.found3dOf = { scene, sum, list, cliffs };
    return list;
  }

  /**
   * The map as painted (the picture, with `cleared` over it if given, and the built map; not the
   * grid, drawings, the dark or the fog), small (about 10 pixels a square), read back: the 3D walls,
   * cliffs and trees take their colours from it, so a map's stone, brick or wood walls and its trees
   * stand up in their own colours.
   */
  private paint3d(
    scene: Scene,
    img: CanvasImageSource | undefined,
    cleared: HTMLCanvasElement | null,
    built: HTMLCanvasElement | null,
    w: number,
    h: number,
  ): PaintMap | null {
    const area = sceneBounds(scene);
    const k = Math.min(10 / scene.grid.size, 1024 / Math.max(w, h));
    const pw = Math.max(1, Math.round(w * k)), ph = Math.max(1, Math.round(h * k));
    const canvas = (this.paint3dCanvas ??= document.createElement("canvas"));
    if (canvas.width !== pw || canvas.height !== ph) {
      canvas.width = pw;
      canvas.height = ph;
    }
    const x = canvas.getContext("2d", { willReadFrequently: true });
    if (!x) return null;
    x.setTransform(1, 0, 0, 1, 0, 0);
    x.clearRect(0, 0, pw, ph);
    x.setTransform(pw / w, 0, 0, ph / h, (-area.x0 * pw) / w, (-area.y0 * ph) / h);
    x.fillStyle = scene.background;
    x.fillRect(area.x0, area.y0, w, h);
    if (img) x.drawImage(img, 0, 0, scene.width, scene.height);
    if (cleared) x.drawImage(cleared, 0, 0, scene.width, scene.height);
    if (built) x.drawImage(built, area.x0, area.y0, w, h);
    x.setTransform(1, 0, 0, 1, 0, 0);
    return { x0: area.x0, y0: area.y0, k, w: pw, h: ph, rgba: x.getImageData(0, 0, pw, ph).data };
  }

  /**
   * The picture with the painted trees, bushes and rocks that stand up in 3D taken off
   * (view3dClearing.ts), as a patch to lay over it: null while it's being worked out (a slice at a
   * time, then the 3D view is told) and when there's nothing to take off. Worked out again when the
   * picture changes (its season), its map data does, or the floor's size.
   */
  private clearedPicture(scene: Scene, img: CanvasImageSource, k: number, found: readonly Found[]): HTMLCanvasElement | null {
    const md = this.mapData(scene);
    // What's taken off: the map data's standing things, else those found in the picture.
    const key: unknown = md ? scene.mapData?.assetId : found.length ? found : null;
    if (!key) return null;
    const ks = Math.min(k, CLEAR_PX / Math.max(1, scene.grid.size));
    const w = Math.max(1, Math.round(scene.width * ks)), h = Math.max(1, Math.round(scene.height * ks));
    const now = this.clearing3d;
    if (now && now.img === img && now.key === key && now.w === w && now.h === h) return now.canvas;
    now?.stop();
    let timer = 0, stopped = false;
    const entry = {
      img, key, w, h,
      canvas: null as HTMLCanvasElement | null,
      stop: () => {
        stopped = true;
        clearTimeout(timer);
      },
    };
    this.clearing3d = entry;
    const holes = md ? mapHoles(md.data.objects, md.data.meta, md.place, scene.grid.size, ks) : foundHoles(found, ks);
    if (!holes.length) return null;
    void Promise.all([import("./view3dClearing"), import("../dd/raster")]).then(([clearing, raster]) => {
      if (stopped) return;
      timer = window.setTimeout(() => {
        if (stopped) return;
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        const x = canvas.getContext("2d", { willReadFrequently: true });
        if (!x) return;
        x.drawImage(img, 0, 0, w, h);
        let pixels: ImageData;
        let masks: ClearingMasks | null = null;
        try {
          pixels = x.getImageData(0, 0, w, h);
          // What lies under the things standing up, from the map data drawn without them (at most
          // 1024 across). A picture without map data has nothing to say: only what was found comes off.
          if (md) {
            const objects = withoutStanding(md.data.objects, md.data.meta, md.place, scene.grid.size);
            const f = Math.min(1, 1024 / Math.max(w, h));
            const layers = raster.rasterSidecar({ ...md.data, objects }, { w: Math.max(1, Math.round(w * f)), h: Math.max(1, Math.round(h * f)) });
            masks = clearing.clearingMasks(layers, objects.role);
          }
        } catch {
          return; // a picture that can't be read, or map data that can't be drawn: it stays as painted
        }
        const job = new clearing.Clearing(w, h, pixels.data, holes, masks);
        const slice = () => {
          if (stopped) return;
          const t0 = performance.now();
          if (!job.step(() => performance.now() - t0 > 8)) {
            timer = window.setTimeout(slice, 0);
            return;
          }
          x.putImageData(pixels, 0, 0);
          entry.canvas = canvas;
          this.tell3d("floor");
        };
        slice();
      }, 0);
    });
    return null;
  }

  /**
   * Whether the map's rooms are buildings, with roofs in 3D: on a map with open ground (the build's
   * grass, or ground round its trees; an outdoor picture, by its season's look or its map data's
   * trees and grass; the GM keeping the weather on), and not where it's indoors or underground
   * (as "Weather on this map" decides).
   */
  private roofsWanted(scene: Scene): boolean {
    const share = scene.mapAssetId
      ? this.room.state.mapOutdoor[outdoorKey(scene.mapAssetId, scene.mapData ? { assetId: scene.mapData.assetId } : undefined)]
      : undefined;
    if (!weatherHere(scene, share).on) return false;
    if (scene.weather === "on" || (!!scene.mapAssetId && share !== undefined) || this.build.hasOutdoors()) return true;
    // A picture map not looked at for seasons yet: its own map data can say (trees, grass).
    const md = this.mapData(scene);
    return !!md && mapLooksOutdoors(md.data);
  }

  /**
   * The scene's map data, once it's here (null until then, or for a scene without any): asked for
   * the first time it's wanted, and the 3D view told when it comes.
   */
  private mapData(scene: Scene): { data: SeasonSidecar; place: MapPlacement } | null {
    const md = scene.mapData;
    if (!md || md.hold || md.forAssetId !== scene.mapAssetId) return null;
    if (this.mapData3d?.assetId !== md.assetId) {
      const entry: { assetId: string; data: SeasonSidecar | null } = { assetId: md.assetId, data: null };
      this.mapData3d = entry;
      void this.sidecars.get(this.room.roomId, md.assetId).then((r) => {
        if (this.mapData3d !== entry || !r.ok) return;
        let data: SeasonSidecar;
        try {
          data = decodeSidecar(r.bytes);
        } catch {
          return;
        }
        // Things placed in Dungeon stand up in its library's forms: loaded first (dungeonStamps.ts).
        const ready = () => {
          if (this.mapData3d !== entry) return;
          entry.data = data;
          this.tell3d("floor");
        };
        if (data.meta.names.some((n) => n.startsWith("dungeon/"))) whenDungeonObjects(ready);
        else ready();
      });
    }
    const data = this.mapData3d.data;
    return data ? { data, place: { rect: data.meta.rect, width: scene.width, height: scene.height } } : null;
  }

  /** The map data's trees, shrubs and rocks, for the 3D view (worked out once a scene). */
  private mapObjects3d(scene: Scene): Object3d[] {
    const md = this.mapData(scene);
    if (!md || !this.mapData3d) return [];
    if (this.mapData3d.objects?.scene !== scene) {
      this.mapData3d.objects = { scene, list: mapObjects(md.data.objects, md.data.meta, md.place, scene.grid.size) };
    }
    return this.mapData3d.objects.list;
  }

  /** The map data's walls standing other than 3 m (worked out once a scene), in scene units, each with its height in squares. */
  private mapTall3d(scene: Scene): { line: Seg; h: number; lo?: number }[] {
    const md = this.mapData(scene);
    if (!md || !this.mapData3d || !md.data.wallHeights?.length) return [];
    if (this.mapData3d.tall?.scene !== scene) this.mapData3d.tall = { scene, list: mapTallWalls(md.data.wallHeights, md.place) };
    return this.mapData3d.tall.list;
  }

  /** The map data's rooms as buildings (worked out once a scene), in scene units, each with its roof on top of its walls. */
  private mapRooms3d(scene: Scene): { b: Building3d; keys: Set<string> }[] {
    const md = this.mapData(scene);
    if (!md || !this.mapData3d) return [];
    if (this.mapData3d.rooms?.scene !== scene) {
      const X = (col: number) => toScene(md.place, col * WORLD_SQUARE, 0).x;
      const Y = (row: number) => toScene(md.place, 0, row * WORLD_SQUARE).y;
      const size = X(1) - X(0);
      // Only a map with walls other than 3 m has eaves to work out.
      const tall = this.mapTall3d(scene);
      const walls = tall.length ? piecesWithHeights(segmentsOf(scene.vision?.walls ?? []), tall, size) : null;
      const list = buildingsOf(floorCells(md.data.bitmaps, md.data.shapes)).map((b) => {
        const eaves = walls ? eavesOf(b, walls, (x) => (x - X(0)) / size, (y) => (y - Y(0)) / size, size) : WALL_HEIGHT;
        return {
          b: {
            id: `map:${b.cells[0][0]},${b.cells[0][1]}`,
            rects: b.rects.map((r) => ({ x0: X(r.c0), y0: Y(r.r0), x1: X(r.c1 + 1), y1: Y(r.r1 + 1) })),
            samples: samplesOf(b, X, Y, size),
            inside: false,
            ...(eaves !== WALL_HEIGHT ? { eaves } : {}),
          },
          keys: new Set(b.cells.map(([c, r]) => `${c},${r}`)),
        };
      });
      this.mapData3d.rooms = { scene, list };
    }
    return this.mapData3d.rooms.list;
  }

  /**
   * The map's buildings (none where roofs aren't wanted): a built map's, and a picture map's from
   * its map data; and whether the party is inside each.
   */
  private buildings3d(): Building3d[] {
    const scene = this.renderedScene;
    if (!scene || isHex(scene.grid) || !this.roofsWanted(scene)) return [];
    // Where the party stands: the characters and the tokens players put down, in the scene.
    const party: { x: number; y: number }[] = [];
    for (const n of this.tokens.values()) if (n.item && isSightToken(n.item)) party.push({ x: n.group.x(), y: n.group.y() });
    const rooms = this.mapRooms3d(scene);
    const md = rooms.length ? this.mapData(scene) : null;
    const inMap = new Set(
      md
        ? party.map((p) => {
            const w = toWorld(md.place, p.x, p.y);
            return `${Math.floor(w.x / WORLD_SQUARE)},${Math.floor(w.y / WORLD_SQUARE)}`;
          })
        : [],
    );
    const fromMap = rooms.map(({ b, keys }) => ({ ...b, inside: [...inMap].some((k) => keys.has(k)) }));
    const built = this.builtBuildings3d(scene, party);
    // A map with walls but no floors known (its walls loaded from a map file, no project file):
    // its rooms are where the walls close them off.
    const walled = !fromMap.length && !built.length ? this.walledRooms3d(scene, party) : [];
    return [...built, ...fromMap, ...walled];
  }

  /** A picture map's rooms from its map file's walls alone (see enclosedCells), and whether the party is inside each. */
  private walledRooms3d(scene: Scene, party: { x: number; y: number }[]): Building3d[] {
    const v = scene.vision;
    if (!v?.walls.length) return [];
    let made = this.walledRooms3dOf;
    if (!made || made.vision !== v || made.scene !== scene) {
      const g = scene.grid;
      const segs = [...segmentsOf(v.walls), ...v.doors.map((d) => d.line)];
      const X = (col: number) => g.offsetX + col * g.size;
      const Y = (row: number) => g.offsetY + row * g.size;
      const list = buildingsOf(enclosedCells(segs, sceneBounds(scene), g)).map((b) => ({
        b: {
          id: `walls:${b.cells[0][0]},${b.cells[0][1]}`,
          rects: b.rects.map((r) => ({ x0: X(r.c0), y0: Y(r.r0), x1: X(r.c1 + 1), y1: Y(r.r1 + 1) })),
          samples: samplesOf(b, X, Y, g.size),
          inside: false,
        },
        keys: new Set(b.cells.map(([c, r]) => `${c},${r}`)),
      }));
      made = this.walledRooms3dOf = { vision: v, scene, list };
    }
    const g = scene.grid;
    const at = new Set(party.map((p) => `${Math.floor((p.x - g.offsetX) / g.size)},${Math.floor((p.y - g.offsetY) / g.size)}`));
    return made.list.map(({ b, keys }) => ({ ...b, inside: [...at].some((k) => keys.has(k)) }));
  }

  /** The built map's buildings, and whether the party (`party`, scene points) is inside each. */
  private builtBuildings3d(scene: Scene, party: { x: number; y: number }[]): Building3d[] {
    const index = this.build.model.index;
    let made = this.buildings3dOf;
    if (!made || made.index !== index || made.scene !== scene) {
      const g = scene.grid;
      const X = (col: number) => g.offsetX + col * g.size;
      const Y = (row: number) => g.offsetY + row * g.size;
      const list = buildingsOf(this.build.roomCells()).map((b) => ({
        b: {
          id: `${b.cells[0][0]},${b.cells[0][1]}`,
          rects: b.rects.map((r) => ({ x0: X(r.c0), y0: Y(r.r0), x1: X(r.c1 + 1), y1: Y(r.r1 + 1) })),
          samples: samplesOf(b, X, Y, g.size),
          inside: false,
        },
        keys: new Set(b.cells.map(([c, r]) => `${c},${r}`)),
      }));
      made = this.buildings3dOf = { index, scene, list };
    }
    const g = scene.grid;
    const at = new Set(party.map((p) => `${Math.floor((p.x - g.offsetX) / g.size)},${Math.floor((p.y - g.offsetY) / g.size)}`));
    return made.list.map(({ b, keys }) => ({ ...b, inside: [...at].some((k) => keys.has(k)) }));
  }

  /**
   * The objects that stand up in 3D: the built map's (where, how big, turned how, and their
   * drawing's colour), and a picture map's trees, shrubs and rocks from its map data.
   */
  private objects3d(): Object3d[] {
    const scene = this.renderedScene;
    if (!scene) return [];
    const found = this.found3dOf?.scene === scene ? foundObjects(this.found3dOf.list) : [];
    const fromMap = found.length ? [...this.mapObjects3d(scene), ...found] : this.mapObjects3d(scene);
    if (isHex(scene.grid)) return fromMap;
    const g = scene.grid;
    const area = sceneBounds(scene);
    const out: Object3d[] = [];
    for (const { p, look } of this.build.placedAll()) {
      if (!shapeOf(p.id)) continue;
      const m = centreOf(p);
      const x = g.offsetX + m.x * g.size, y = g.offsetY + m.y * g.size;
      // One left off the scene when it was made smaller isn't on the map.
      if (x < area.x0 || y < area.y0 || x > area.x1 || y > area.y1) continue;
      out.push({ id: p.id, x, y, size: p.size, deg: p.deg, color: stampColour(p.id, look) });
    }
    return fromMap.length ? [...out, ...fromMap] : out;
  }

  /**
   * The spells on the map for the 3D view (view3dEffects.ts): the spell areas (drawings with a
   * zone's look), the looks of spells on the tokens this page shows, and the spells being cast,
   * each drawn as the flat map draws it.
   */
  private effects3d(): Effect3d[] {
    const scene = this.renderedScene;
    if (!scene) return [];
    const out: Effect3d[] = [];
    const cell = scene.grid.size;
    const gmView = this.isGm && !this.room.state.fogOpts.preview;
    for (const n of this.drawings.values()) {
      const d = n.item;
      if (!isZoneLook(d?.fx) || !n.shape.visible() || (d.shape !== "ellipse" && d.shape !== "rect")) continue;
      // Where it is now (being dragged too).
      const p = n.shape.position();
      const dx = p.x - n.base.x, dy = p.y - n.base.y;
      const pts = [d.points[0] + dx, d.points[1] + dy, d.points[2] + dx, d.points[3] + dy];
      const look = d.fx;
      const zone = zoneOf(look, d.shape, pts, seedOf(d.id), d.color, d.spell);
      out.push({
        key: `zone:${d.id}:${look}`,
        level: ZONE_LOOKS[look].layer === "ground" ? "ground" : "air",
        bounds: zoneBounds(pts, cell),
        // Its height and shape from the spell list: a dome, a cube, a column, a wall.
        volume: zoneVolume(look, d.shape, pts, cell, d.spell),
        mask: true,
        moving: spellLookMoves(look),
        draw: (c, now, px) => {
          c.save();
          if (d.hidden) c.globalAlpha = 0.5;
          drawZone(c, zone, now, cell, px, gmView);
          c.restore();
        },
      });
    }
    for (const [id, list] of this.spellsOn) {
      const n = this.tokens.get(id);
      const t = n?.item;
      if (!n || !t || !n.group.visible()) continue;
      const r = (t.size * n.cell) / 2;
      const at = n.group.position();
      // Its figure in 3D, in squares: its card's bottom (up in the air for a flyer) and top.
      const pic = n.picture;
      const bottom = 0.06 + (n.lifted ? FLYING_LIFT : 0);
      const figure = { bottom, top: bottom + cardSize((t.size * n.cell) / cell, pic?.w ?? 1, pic?.h ?? 1).h };
      for (const d of list) {
        const look = d.fx as TokenLook;
        out.push({
          key: `look:${id}:${d.id}`,
          level: tokenLookLayer(look) === "ground" ? "ground" : "mid",
          bounds: tokenLookBounds(at.x, at.y, r, cell),
          // Round its figure, as the spell list has it: a bubble, a glow up it, rings, a blade at its hand.
          volume: tokenLookVolume(look, at.x, at.y, r, figure),
          mask: true,
          moving: true,
          draw: (c, now, px) => {
            const q = n.group.position();
            // Its copies stand as figures of their own in 3D (standees3d).
            const on: OnToken = { look, x: q.x, y: q.y, r, color: d.color, seed: seedOf(d.id), standing: true };
            if (look === "spectral" || look === "haste") on.trail = this.ghostTrail(id, q, now);
            if (look === "spectral" || look === "haste" || look === "mirror" || look === "blur") {
              on.picture = n.picture;
              on.disc = t.color;
            }
            c.save();
            if (d.hidden) c.globalAlpha = 0.5;
            drawTokenLook(c, on, now, px);
            c.restore();
          },
        });
      }
    }
    const now = performance.now();
    for (const f of this.fxPlays) {
      if (now - f.t0 >= fxDuration(f.look)) continue;
      out.push({
        key: `cast:${f.t0}:${f.seed}`,
        level: "mid",
        bounds: castBounds(f.a, f.b, f.r, cell),
        // A burst swells as a sphere; a bolt flies at chest height; a sign rises round a figure.
        volume: castVolume(f.look, f.a, f.b, f.r, cell),
        // The flat map draws a spell being cast over the fog too, but for a sign.
        mask: isSignLook(f.look),
        moving: true,
        draw: (c, t, px) => void drawFx(c, f, t, px),
      });
    }
    return out;
  }

  /** The dark and the fog over the scene, as dimmed as this page shows them; false when there's neither. */
  private drawCover3d(c: CanvasRenderingContext2D, scene: Scene, gmView: boolean): boolean {
    const dark = this.ensureSight();
    const fog = scene.fogCover || this.fogItems.length > 0;
    if (!dark && !fog) return false;
    c.save();
    // The GM sees both at half (their layers' opacity in 2D). The fog's image is drawn here, not with
    // drawFog, which draws it whole.
    c.globalAlpha = gmView ? 0.5 : 1;
    if (dark) this.sight.draw(c, dark);
    if (fog) {
      if (this.fogDirty || !this.fogCanvas) this.renderFogImage(scene);
      const a = sceneBounds(scene);
      c.imageSmoothingEnabled = true;
      c.drawImage(this.fogCanvas!, a.x0, a.y0, a.x1 - a.x0, a.y1 - a.y0);
    }
    c.restore();
    return true;
  }

  /** The tokens this page shows now, where they are now (being dragged too), as the 3D view stands them up. */
  private standees3d(): Standee[] {
    const scene = this.renderedScene;
    const out: Standee[] = [];
    if (!scene) return out;
    for (const n of this.tokens.values()) {
      const t = n.item;
      // Compasses are the GM's guide to the 2D map, not something standing on it.
      if (!t || n.gone || !n.group.visible() || isCompass(t)) continue;
      const img = n.picture?.img;
      // Spells that change the figure itself: Treeform stands it as a tree; Mirror Image, Blur and
      // after-images (Haste, a spectral beast) stand copies of it.
      const spells = this.spellsOn.get(t.id) ?? [];
      const with_ = (look: TokenLook) => spells.find((d) => d.fx === look);
      const copy = with_("mirror") ?? with_("blur") ?? with_("haste") ?? with_("spectral");
      out.push({
        id: t.id,
        x: n.group.x(),
        y: n.group.y(),
        size: (t.size * n.cell) / scene.grid.size,
        picture: img instanceof HTMLImageElement ? img : null,
        flip: !!t.flipped,
        color: t.color,
        label: t.label,
        opacity: n.group.opacity(),
        // A prop lies on the ground, and so does someone in Watery Form (a puddle).
        flat: t.layer === "prop" || !!with_("puddle"),
        rotation: t.rotation,
        lifted: !!n.lifted,
        tree: !!with_("treeform"),
        // The flat map's health bar: a character's for everyone, a monster's for the GM alone.
        hp: this.hpOf(t),
        copies: copy ? { kind: copy.fx === "mirror" ? "mirror" : copy.fx === "blur" ? "blur" : "trail", seed: seedOf(copy.id) } : null,
        model: this.modelOf(t),
      });
    }
    return out;
  }

  /**
   * The 3D model a character's token stands as in 3D: the model of the pose they're in, when it has
   * one and this device isn't set to pictures only (shared/glb.ts); null otherwise. Their pose, not
   * the picture on the token: a player's page doesn't have the room's pictures that aren't theirs
   * (the pose's picture is the GM's), and every page has the party. Their tokens show that pose's
   * picture anyway: the Worker puts them all in it when it's picked (worker/room.ts followCharacter).
   */
  private modelOf(t: TokenItem): string | null {
    const s = this.room.state;
    if (!s.models3d || !t.character) return null;
    const c = s.party?.characters.find((x) => x.id === t.character);
    const pose = c ? poseOf(c) : null;
    return c && pose ? poseModelUrl(this.room.roomId, c, pose) : null;
  }

  /** The scene's walls and doors: the map file's and the Build tool's. */
  private walls3d(): Walls3d {
    const scene = this.renderedScene;
    if (!scene) return { walls: [], built: [], doors: [] };
    if (isHex(scene.grid)) return wallsOf(scene.vision, { walls: [], doors: [] }, scene.grid);
    // Each built wall in its own look (those with none in the scene's): a wall texture's id, or "" for plain.
    const lines = this.build.model.sightLines();
    const look = (t: string) => {
      const id = t || sceneWallType(scene);
      return id === PLAIN_WALL ? "" : id;
    };
    const out = wallsOf(scene.vision, { ...lines, wallTypes: lines.wallTypes.map(look), windowTypes: lines.windowTypes.map(look) }, scene.grid);
    // A Dungeon map's walls made taller or lower stand at their height (its map data's WALH).
    const tall = this.mapTall3d(scene);
    if (tall.length) out.tall = tall;
    return out;
  }

  destroy(): void {
    if (this.viewTimer) clearTimeout(this.viewTimer);
    this.seasons.dispose();
    this.sidecars.dispose();
    for (const fn of this.cleanup) fn();
    this.setMapLoad(NO_MAP_LOAD);
    this.anim.stop();
    this.zoneAnim.stop();
    this.glowAnim.stop();
    this.stage.destroy();
    if (this.room.board === this) this.room.board = null;
  }

  // ---------------------------------------------------------------- camera

  private get cam(): Camera {
    return { x: this.stage.x(), y: this.stage.y(), scale: this.stage.scaleX() };
  }

  private setCam(x: number, y: number, scale: number): void {
    const s = clampScale(scale);
    this.stage.position({ x, y });
    this.stage.scale({ x: s, y: s });
    if (this.renderedSceneId) this.cameras.set(this.renderedSceneId, { x, y, scale: s });
    if (this.steering) this.sendViewSoon();
    if (this.listeners3d.size) this.tell3d("view");
    this.renderRulers();
    if (this.poly) this.poly.start.radius(6 / s);
    this.stage.batchDraw();
    if (!this.zoomReport) {
      this.zoomReport = requestAnimationFrame(() => {
        this.zoomReport = 0;
        this.room.store.set({ zoom: this.stage.scaleX() });
        this.mapZoomSettled();
      });
    }
  }

  private toWorld(p: Point): Point {
    const c = this.cam;
    return { x: (p.x - c.x) / c.scale, y: (p.y - c.y) / c.scale };
  }

  private zoomAt(p: Point, factor: number): void {
    const c = this.cam;
    const scale = clampScale(c.scale * factor);
    const wx = (p.x - c.x) / c.scale;
    const wy = (p.y - c.y) / c.scale;
    this.setCam(p.x - wx * scale, p.y - wy * scale, scale);
  }

  fit(): void {
    const scene = this.renderedScene;
    const w = this.stage.width();
    const h = this.stage.height();
    if (!scene || w < 10 || h < 10) {
      this.needsFit = true;
      return;
    }
    // A table display uses the whole screen; otherwise keep clear of the toolbar on the left.
    const pad = this.room.display ? 0 : Math.min(40, w * 0.05);
    const left = this.room.display ? 0 : 64;
    const availW = Math.max(40, w - left - pad);
    const availH = Math.max(40, h - pad * 2);
    // The scene's whole area, which reaches past the picture when the GM has extended it.
    const area = sceneBounds(scene);
    const sw = area.x1 - area.x0;
    const sh = area.y1 - area.y0;
    const scale = clampScale(Math.min(availW / sw, availH / sh));
    this.setCam(left + (availW - sw * scale) / 2 - area.x0 * scale, (h - sh * scale) / 2 - area.y0 * scale, scale);
    this.needsFit = false;
  }

  /** Fits part of the scene, [x, y, width, height], to the screen, centred. */
  private showRect(r: [number, number, number, number]): void {
    const w = this.stage.width();
    const h = this.stage.height();
    if (w < 10 || h < 10) return;
    const scale = clampScale(Math.min(w / r[2], h / r[3]));
    this.setCam(w / 2 - (r[0] + r[2] / 2) * scale, h / 2 - (r[1] + r[3] / 2) * scale, scale);
    this.needsFit = false;
  }

  /** A table display: where the GM pointed it, or the whole scene. */
  private applyDisplayView(): void {
    if (this.followRect) this.showRect(this.followRect);
    else this.fit();
  }

  /**
   * GM: tells table displays what this tab is looking at (at most every 120 ms while
   * the view moves). Only for the live scene, and only while "follow my view" is on.
   */
  private sendViewSoon(): void {
    if (this.viewTimer) return;
    this.viewTimer = setTimeout(() => {
      this.viewTimer = null;
      const s = this.room.state;
      if (!this.steering || !s.activeSceneId || this.renderedSceneId !== s.activeSceneId) return;
      if (!s.players.some((p) => p.display)) return;
      const a = this.toWorld({ x: 0, y: 0 });
      const b = this.toWorld({ x: this.stage.width(), y: this.stage.height() });
      this.room.sendEph({
        k: "view",
        sceneId: s.activeSceneId,
        rect: [round2(a.x), round2(a.y), round2(b.x - a.x), round2(b.y - a.y)],
      });
    }, 120);
  }

  /** GM: starts or stops steering table displays as the settings and the viewed scene change. */
  private updateSteering(s: RoomState): void {
    const displays = s.players.filter((p) => p.display).length;
    // Not while building: the GM zooms right in to place doors, and the table shouldn't follow.
    const steering = s.displayFollow && !!s.activeSceneId && s.viewSceneId === s.activeSceneId && s.tool !== "build";
    if (steering && (!this.steering || displays > this.displayCount || this.steeredScene !== s.activeSceneId)) {
      this.steering = true;
      this.sendViewSoon();
    }
    if (!steering && this.steering && !s.displayFollow && s.activeSceneId) {
      // "Follow my view" switched off: displays go back to the whole scene. (Looking at
      // another scene just leaves them where they are.)
      this.room.sendEph({ k: "view", sceneId: s.activeSceneId, rect: null });
    }
    this.steering = steering;
    this.steeredScene = steering ? s.activeSceneId : null;
    this.displayCount = displays;
  }

  zoomBy(factor: number): void {
    this.zoomAt({ x: this.stage.width() / 2, y: this.stage.height() / 2 }, factor);
  }

  viewCenter(): Point {
    return this.toWorld({ x: this.stage.width() / 2, y: this.stage.height() / 2 });
  }

  centerOn(p: Point): void {
    const s = this.cam.scale;
    this.setCam(this.stage.width() / 2 - p.x * s, this.stage.height() / 2 - p.y * s, s);
  }

  /**
   * Finding a token from the initiative list, or the turn moving on to it: rings pulsing on it, on this
   * screen alone, as nothing is sent. The map moves only if it's out of view (with center, either way),
   * and never to a hidden token while a table display follows this view, which would lead the table
   * straight to it. False when it's been left out of view for that reason.
   */
  spotlight(t: TokenItem, center = false): boolean {
    const scale = this.cam.scale;
    const x = t.x * scale + this.cam.x;
    const y = t.y * scale + this.cam.y;
    const edge = 40;
    const inView = x >= edge && x <= this.stage.width() - edge && y >= edge && y <= this.stage.height() - edge;
    const followed = this.steering && this.room.state.players.some((p) => p.display);
    const held = t.hidden && followed;
    if ((center || !inView) && !held) this.centerOn(t);
    this.addPing("spotlight", SPOTLIGHT_COLOR, t);
    return inView || !held;
  }

  // ---------------------------------------------------------------- rendering

  private scheduleSync = (): void => {
    if (this.syncQueued) return;
    this.syncQueued = true;
    requestAnimationFrame(() => {
      this.syncQueued = false;
      this.sync();
    });
  };

  private sync(): void {
    const s = this.room.state;
    const gm = s.me?.role === "gm";
    const sceneId = s.viewSceneId;
    const scene = sceneId ? (s.scenes[sceneId] ?? null) : null;
    let force = false;

    if (sceneId !== this.renderedSceneId) {
      this.cancelGesture();
      this.cancelPoly();
      for (const n of this.tokens.values()) n.group.destroy();
      for (const n of this.drawings.values()) n.shape.destroy();
      this.tokens.clear();
      this.drawings.clear();
      this.dragging.clear();
      this.remoteDrags.clear();
      this.remoteRulers.clear();
      this.trails.clear();
      this.pings.clear();
      this.localRuler = null;
      this.renderRulers();
      this.wallPath = null;
      this.build.reset();
      this.buildSel = { objects: [], doors: [] };
      this.selPlaced = [];
      this.turnBase = null;
      this.sizeBases.clear();
      this.publishBuildSel();
      this.newBurst();
      // The last scene's seasonal bake is no longer wanted, even when this scene's map is
      // still loading or there's no scene at all (the next one starts once it's needed).
      this.seasons.cancel();
      // And Dungeondraft data that couldn't be loaded may be tried again.
      this.sidecars.wake();
      // No scene: no map to be loading (a scene's own map is looked at below).
      if (!scene) this.setMapLoad(NO_MAP_LOAD);
      this.renderedSceneId = sceneId;
      this.renderedScene = null;
      this.needsFit = true;
      this.followRect = null;
      force = true;
    }

    if (scene !== this.renderedScene || s.seasonsOff !== this.renderedSeasonsOff || s.sharpMaps !== this.renderedSharpMaps) {
      const prev = this.renderedScene;
      this.renderedScene = scene;
      this.renderedSeasonsOff = s.seasonsOff;
      this.renderedSharpMaps = s.sharpMaps;
      if (scene) {
        const area = sceneBounds(scene);
        this.bgRect.position({ x: area.x0, y: area.y0 });
        this.bgRect.size({ width: area.x1 - area.x0, height: area.y1 - area.y0 });
        this.bgRect.fill(scene.background);
        this.updateMap(scene);
        if (!prev || prev.grid.size !== scene.grid.size) force = true;
      } else {
        this.seasons.cancel();
        this.setMapLoad(NO_MAP_LOAD);
      }
      this.syncBuildSeason(s, scene);
      this.bgLayer.visible(Boolean(scene));
      this.bgLayer.batchDraw();
      this.fogDirty = true;
      this.fogLayer.batchDraw();
      // The lighting may have changed (a door, day or dark, turned on or off), and the lights' colours.
      this.redrawSight();
      this.uiLayer.batchDraw();
      this.tokenLayer.batchDraw();
      this.syncZoneAnim();
    }

    if (this.needsFit && scene) {
      // A table display always starts on the whole scene.
      const saved = this.room.display ? undefined : this.cameras.get(scene.id);
      if (saved) {
        this.setCam(saved.x, saved.y, saved.scale);
        this.needsFit = false;
      } else {
        this.fit();
      }
    }

    const preview = gm && s.fogOpts.preview;
    if (gm !== this.renderedGm || preview !== this.renderedPreview) {
      // The GM sees fog dimmed. That's done to the finished fog image (the canvas's CSS
      // opacity), not with Konva's opacity, which would apply to each shape and make a
      // reveal only half-remove the fog under it.
      this.fogLayer.getNativeCanvasElement().style.opacity = gm && !preview ? "0.5" : "1";
      this.fogLayer.batchDraw();
      // The players' darkness too: the GM sees it dimmed, and whole when looking as players.
      this.sightLayer.getNativeCanvasElement().style.opacity = gm && !preview ? "0.5" : "1";
      // The night's black and white is the players' alone: the GM sees the map in colour.
      this.monoLayer.visible(!gm || preview);
      this.redrawSight();
      // The doors' markers are the GM's alone: gone while looking as players.
      this.uiLayer.batchDraw();
      this.renderedGm = gm;
      this.renderedPreview = preview;
      force = true;
    }

    if (s.explored !== this.renderedExplored || s.party !== this.renderedParty || s.fogOpts.lookAs !== this.renderedLookAs || s.calendar !== this.renderedCalendar) {
      this.renderedCalendar = s.calendar;
      // What the party has explored changed (others' exploring, all of a scene's coming in, or the GM
      // forgetting it), or with per-player sight, whose eyes this page sees with may have.
      this.renderedExplored = s.explored;
      this.renderedParty = s.party;
      this.renderedLookAs = s.fogOpts.lookAs;
      if (scene?.vision?.on) this.redrawSight();
    }

    // A monster's HP changed: its bar's drawn with the tokens.
    if (s.tokenStats !== this.renderedStats) {
      this.renderedStats = s.tokenStats;
      this.itemsDirty = true;
    }

    if (force || this.itemsDirty || s.items !== this.renderedItems || s.selection !== this.renderedSelection) {
      this.itemsDirty = false;
      this.syncItems(s, scene, force, gm && !preview);
      this.renderedItems = s.items;
      this.renderedSelection = s.selection;
    }

    if (this.brushCursor.visible() && (s.tool !== "fog" || s.fogOpts.shape !== "brush")) this.updateBrushCursor(null);
    else if (this.brushCursor.visible()) this.updateBrushCursor(this.brushCursor.position());
    if (this.wallPath && !gm) this.cancelWallPath();
    else if (this.wallPath && (s.tool !== "build" || s.buildOpts.mode !== "walls")) {
      // Moving on to another mode or tool keeps the walls placed so far (one undo step).
      queueMicrotask(() => this.finishWallPath());
    }
    // A change of tool or Build mode, or of the grid under a drag, ends what Select was doing.
    const mode = s.buildOpts.mode;
    const modeChanged = s.tool !== this.renderedTool || mode !== this.renderedMode;
    const grid = scene ? `${scene.grid.type}|${scene.grid.size}|${scene.grid.offsetX}|${scene.grid.offsetY}` : "";
    const gridChanged = grid !== this.renderedGrid;
    this.renderedTool = s.tool;
    this.renderedMode = mode;
    this.renderedGrid = grid;
    if (modeChanged) this.newBurst();
    const bg = this.gesture;
    const selecting = bg.kind === "build-select" || bg.kind === "build-box" || bg.kind === "build-move-sel";
    // (A click in progress in one mode mustn't land in another: X can be pressed with the button down.)
    const buildTap = bg.kind === "tap" && (bg.action === "door" || bg.action === "stamp" || bg.action === "wallpoint");
    if (
      (s.tool !== "build" && (bg.kind === "build-paint" || bg.kind === "build-rect" || bg.kind === "build-wall" || selecting || buildTap)) ||
      ((selecting || buildTap) && (modeChanged || gridChanged))
    ) {
      this.cancelGesture();
    }
    const hex = !scene || isHex(scene.grid);
    if ((s.tool !== "build" || mode !== "select" || hex || !gm) && (this.buildSel.objects.length || this.buildSel.doors.length)) {
      this.setBuildSel([], []);
    }
    if (modeChanged && s.tool === "build" && gm && !hex && (mode === "stamps" || mode === "select")) this.touchHint(mode);
    if (s.tool !== "build") this.hover = null;
    else if (mode === "select") this.updateSelectHover();
    this.refreshOverlay(true);
    if (this.poly && (s.tool !== "fog" || s.fogOpts.shape !== "poly" || s.fogOpts.mode !== this.poly.mode)) {
      this.cancelPoly();
    }
    this.updateCursor();
  }

  private updateMap(scene: Scene): void {
    // Seasons off on this device: no seasonal picture is wanted at all, so they all go.
    if (this.room.state.seasonsOff) this.seasons.clear();
    const dataState = this.publishDataState(scene);
    const url = scene.mapAssetId ? fileUrl(this.room.roomId, scene.mapAssetId) : null;
    const again = () => {
      this.renderedScene = null;
      this.scheduleSync();
    };
    // A big map's smaller copy until someone zooms in past its sharpness; the whole map then (mapPicture.ts).
    let img: HTMLImageElement | null = null;
    let loading = url;
    this.mapPick = null;
    if (url !== this.mapUrl) {
      // Another scene's map: the one before is let go, unless the board comes straight back to it.
      const left = this.mapUrl;
      this.mapUrl = url;
      // Which picture is showing is said of this map: nothing of the new one is on screen yet.
      this.mapShowing = "small";
      if (left) {
        window.setTimeout(() => {
          if (this.mapUrl !== left) {
            dropImage(left);
            dropImage(smallUrl(left));
          }
        }, 20_000);
      }
    }
    if (url) {
      const asset = this.room.state.assets[scene.mapAssetId!];
      const width = asset?.width ?? scene.width;
      const height = asset?.height ?? scene.height;
      const inSeason = !!scene.season && !this.room.state.seasonsOff;
      const pick = () =>
        mapSource({
          width,
          height,
          // The map is drawn across the scene, whatever size its picture is.
          zoom: (this.stage.scaleX() * Math.max(scene.width, scene.height)) / Math.max(width, height, 1),
          pixelRatio: Konva.pixelRatio,
          small: this.smallCopies.has(url, again),
          wholeAllowed: wholeAllowed(this.room.state.sharpMaps, lowMemory(navigator as { deviceMemory?: number; maxTouchPoints?: number })),
          inSeason,
          showing: this.mapShowing,
        });
      this.mapPick = pick;
      const want = (this.mapPicked = pick());
      const has = this.smallCopies.has(url, again);
      window.clearTimeout(this.mapDropTimer);
      const address = (which: "small" | "whole") => (which === "small" ? smallUrl(url) : url);
      if (want !== "wait") {
        img = getImage(address(want), again);
        if (!img) {
          // Until the wanted picture has come, the other one stays on screen if this page has it.
          const stay = meanwhile(want, { small: has, showing: this.mapShowing });
          if (stay) img = getImage(address(stay), again);
        } else if (want === "small") {
          this.mapShowing = "small";
          // The whole map, if this page had it open, is let go once it's clear nobody is zooming straight back in.
          // (Not while a season is being made: a GM's first look at a scene in season with no
          // smaller copy makes it from the whole map, and that picture is read until it's done.)
          this.mapDropTimer = window.setTimeout(() => this.mapShowing === "small" && !this.seasons.busy() && dropImage(url), 20_000);
        } else {
          this.mapShowing = "whole";
          // No smaller copy yet: a GM's page, which has the whole map open, makes it for everyone.
          if (this.isGm && has === false) this.makeSmallCopy(url, img, width, height);
        }
        if (want === "small") loading = smallUrl(url);
      }
    }
    let season: string | null = null;
    if (img) {
      // In season: the seasonal picture once it's made (the plain map, or the last season's, until then).
      const job = this.seasonJob(scene, img, dataState);
      this.shownData = job?.data;
      let shown: HTMLImageElement | HTMLCanvasElement = img;
      if (job) {
        shown = this.seasons.image(job.key, job.assetId) ?? img;
        this.seasons.request(job);
        if (this.seasons.making(job.key)) season = job.key;
      } else {
        this.seasons.cancel();
      }
      this.mapNode.image(shown);
      this.mapNode.size({ width: scene.width, height: scene.height });
      this.mapNode.visible(true);
    } else {
      // No map, or it's still loading: nothing to bake, and an older bake shouldn't carry on.
      this.mapNode.visible(false);
      this.seasons.cancel();
    }
    // Seasonal pictures the board has moved on from can be freed now (never the one mapNode holds).
    this.seasons.release(this.mapNode.image());
    this.setMapLoad({ url, status: img ? "ready" : loading ? imageStatus(loading) : "ready", season });
  }

  /** The zoom has stopped changing: if another picture of the map is the one to show now, the map is looked at again. */
  private mapZoomSettled(): void {
    window.clearTimeout(this.mapZoomTimer);
    this.mapZoomTimer = window.setTimeout(() => {
      if (!this.mapPick || this.mapPick() === this.mapPicked) return;
      this.renderedScene = null;
      this.scheduleSync();
    }, 300);
  }

  /** A GM's page makes a big map's smaller copy, once, from the whole map it has open, and sends it for everyone. */
  private makeSmallCopy(url: string, whole: HTMLImageElement, width: number, height: number): void {
    if (this.smallTried.has(url)) return;
    this.smallTried.add(url);
    void sendSmallCopy(url, whole, width, height).then(
      (ok) => {
        if (!ok) return;
        this.smallCopies.made(url);
        // This page goes over to the copy too, and lets the whole map go.
        this.renderedScene = null;
        this.scheduleSync();
      },
      () => undefined,
    );
  }

  /** Tells the page how the map picture is getting on, for the loading message (only when that changes). */
  private setMapLoad(load: MapLoad): void {
    if (!sameMapLoad(load, this.room.state.mapLoad)) this.room.store.set({ mapLoad: load });
  }

  retryMap(): void {
    const url = this.room.state.mapLoad.url;
    if (!url) return;
    retryImage(url);
    this.renderedScene = null;
    this.scheduleSync();
  }

  /**
   * The seasonal bake for a scene's map, or null when it has no season (or this device has seasons
   * off): with the scene's Dungeondraft data while it's usable, else guessed from the picture (5.1).
   */
  private seasonJob(scene: Scene, img: HTMLImageElement, dataState: SceneDataState): SeasonJob | null {
    return this.seasonPlan.job(scene, img, dataState, this.room.state.seasonsOff);
  }

  /**
   * The scene's Dungeondraft data state on this device, kept in the store for the Season notes (6.1).
   * The GM's device loads the sidecar at once, so the notes know whether it's usable before a season
   * is picked; players' devices only once the scene has a season (3.5).
   */
  private publishDataState(scene: Scene): SceneDataState {
    const st = this.seasonPlan.state(scene, this.isGm);
    if (this.room.state.mapDataState[scene.id] !== st) {
      this.room.store.set((s) => ({ mapDataState: { ...s.mapDataState, [scene.id]: st } }));
    }
    return st;
  }

  /**
   * Plans the shown scene's bake again (its data loaded, failed, or may be tried again). Put off to
   * a microtask, so it never runs inside a sync or a bake's own step, and several come as one.
   */
  private replanSeason(): void {
    if (this.seasonReplan) return;
    this.seasonReplan = true;
    queueMicrotask(() => {
      this.seasonReplan = false;
      const scene = this.renderedScene;
      // (Not once the board has gone.)
      if (!scene || this.room.board !== this) return;
      this.updateMap(scene);
      this.bgLayer.batchDraw();
    });
  }

  /** The season a scene's build is drawn in (none when this device has seasons off). */
  private syncBuildSeason(s: RoomState, scene: Scene | null): void {
    const season = scene && !s.seasonsOff ? (scene.season ?? null) : null;
    const seed = scene && season ? (season.seed ?? (seedFrom(scene.id) & 0xffff)) : 0;
    if (this.build.setSeason(season, seed)) this.bgLayer.batchDraw();
  }

  private syncItems(s: RoomState, scene: Scene | null, force: boolean, gmView: boolean): void {
    const sel = new Set(s.selection);
    const cell = scene?.grid.size ?? 70;
    const tokens: TokenItem[] = [];
    const drawings: DrawingItem[] = [];
    const fogs: FogItem[] = [];
    const terrain: TerrainItem[] = [];
    for (const item of Object.values(s.items)) {
      if (item.sceneId !== this.renderedSceneId) continue;
      if (item.kind === "token") tokens.push(item);
      else if (item.kind === "drawing") drawings.push(item);
      else if (item.kind === "fog") fogs.push(item);
      else if (item.kind === "terrain") terrain.push(item);
      else {
        // A kind this code doesn't know (from a newer version): leave it out rather than guess.
        const unknown: never = item;
        void unknown;
      }
    }
    const built = this.build.update(terrain);
    // The build changed: the objects selected (or being dragged) are found again, and any gone are dropped.
    if (built) this.resolveBuildSel();
    if (built || force) this.bgLayer.batchDraw();
    const byZ = (a: Item, b: Item) => a.z - b.z || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);

    // The spells on tokens: drawn on their token, which a spell put on or ended redraws.
    this.spellsOn = new Map();
    for (const d of drawings) {
      if (!d.on || !d.fx || (d.hidden && !gmView)) continue;
      const list = this.spellsOn.get(d.on);
      if (list) list.push(d);
      else this.spellsOn.set(d.on, [d]);
    }
    for (const id of this.ghostTrails.keys()) {
      if (!this.spellsOn.get(id)?.some((d) => d.fx === "spectral" || d.fx === "haste")) this.ghostTrails.delete(id);
    }

    const seenTokens = new Set<string>();
    for (const t of tokens) {
      seenTokens.add(t.id);
      let n = this.tokens.get(t.id);
      if (!n) {
        n = { group: new Konva.Group(), item: null, selected: false, cell: 0, dirty: true };
        this.skipOffScreen(n);
        n.group.setAttr("itemId", t.id);
        this.tokenGroup.add(n.group);
        this.tokens.set(t.id, n);
      }
      if (this.dragging.has(t.id)) continue;
      const selected = sel.has(t.id);
      if (force || n.dirty || n.item !== t || n.selected !== selected || n.cell !== cell || (n.hp ?? "") !== this.hpOf(t) || (n.looks ?? "") !== this.looksOn(t.id)) {
        this.buildToken(n, t, selected, cell, gmView);
        this.remoteDrags.delete(t.id);
      }
    }
    for (const [id, n] of this.tokens) {
      if (!seenTokens.has(id)) {
        n.group.destroy();
        this.tokens.delete(id);
        this.dragging.delete(id);
      }
    }
    // Props first (underneath), then compasses, then characters; each in its own stacking order.
    const layerRank = (t: TokenItem) => (isCompass(t) ? 1 : t.layer === "prop" ? 0 : 2);
    tokens.sort((a, b) => layerRank(a) - layerRank(b) || byZ(a, b)).forEach((t, i) => {
      const g = this.tokens.get(t.id)!.group;
      if (!this.dragging.has(t.id) && g.zIndex() !== i) g.zIndex(i);
    });

    const seenDrawings = new Set<string>();
    for (const d of drawings) {
      seenDrawings.add(d.id);
      if (this.dragging.has(d.id)) continue;
      const n = this.drawings.get(d.id);
      const selected = sel.has(d.id);
      if (!n || force || n.item !== d || n.selected !== selected) {
        n?.shape.destroy();
        const shape = this.createDrawing(d, selected);
        if (d.hidden) {
          // GM-only: dimmed for the GM, gone in Player view (players never receive it).
          shape.opacity(0.5);
          shape.visible(gmView);
        }
        if (d.on) {
          // A spell on a token is drawn on the token: its own shape is neither seen nor picked.
          shape.visible(false);
          shape.listening(false);
        }
        this.drawLayer.add(shape);
        this.drawings.set(d.id, { shape, item: d, selected, base: shape.position() });
        this.remoteDrags.delete(d.id);
      }
    }
    for (const [id, n] of this.drawings) {
      if (!seenDrawings.has(id)) {
        n.shape.destroy();
        this.drawings.delete(id);
        this.dragging.delete(id);
      }
    }
    drawings.sort(byZ).forEach((d, i) => {
      const shape = this.drawings.get(d.id)?.shape;
      if (shape && shape.zIndex() !== i) shape.zIndex(i);
    });
    // Moving spells, flying tokens' bob and blinking ones' flicker: the token layer is drawn again and again then.
    this.zonesMove = drawings.some((d) => d.fx && spellLookMoves(d.fx));
    this.syncZoneAnim();
    this.tokenLayer.batchDraw();
    const sightKey = this.zoneSightKeyOf(drawings);
    if (sightKey !== this.zoneSightKey) {
      this.zoneSightKey = sightKey;
      this.redrawSight();
    }

    fogs.sort(byZ);
    const fogChanged = fogs.length !== this.fogItems.length || fogs.some((f, i) => f !== this.fogItems[i]);
    this.fogItems = fogs;
    this.drawTokens();
    this.drawLayer.batchDraw();
    if (fogChanged || force) {
      this.fogDirty = true;
      this.fogLayer.batchDraw();
    }
  }

  /** A token's HP as its character sheet last gave it ("34/49"), or "" (no sheet, no HP read, or a compass). */
  private hpOf(t: TokenItem): string {
    const c = t.character && !isCompass(t) ? this.room.characterOf(t) : null;
    if (c) return c.hp !== null && c.maxHp ? `${c.hp}/${c.maxHp}` : "";
    // A monster's, for the GM alone: a player's page is never sent them, and Player view shows what they see.
    if (this.room.state.fogOpts.preview) return "";
    const stats = this.room.state.tokenStats[t.id];
    return stats?.maxHp ? `${stats.hp}/${stats.maxHp}` : "";
  }

  private buildToken(n: TokenNode, t: TokenItem, selected: boolean, cell: number, gmView: boolean): void {
    const g = n.group;
    g.destroyChildren();
    g.position({ x: t.x, y: t.y });
    const spells = this.spellsOn.get(t.id) ?? [];
    const looks = new Set(spells.map((d) => d.fx as TokenLook));
    // Unseen (Invisibility and the like): faint where it's seen, not there at all elsewhere.
    const unseen = looks.has("unseen") ? this.unseenLook(t, gmView, looks.has("outline")) : null;
    n.gone = unseen === "gone";
    n.looks = this.looksOn(t.id);
    n.lifted = undefined;
    n.blink = undefined;
    n.picture = null;
    g.opacity((t.hidden ? 0.5 : 1) * (unseen === "faint" ? 0.4 : 1));
    // In "Player view" the GM sees what players do: hidden tokens aren't there.
    g.visible((!t.hidden || gmView) && !n.gone);
    const compass = isCompass(t);
    // A compass is part of the map for players: they can't pick it, and clicks reach what's under it.
    g.listening(!compass || this.room.isGm);
    const r = (t.size * cell) / 2;
    const body = new Konva.Group({ rotation: t.rotation });
    let drawn = false;
    if (compass) {
      body.add(
        new Konva.Shape({
          sceneFunc: (ctx) => drawCompass(native(ctx), r, t.rotation, t.color, FONT),
          hitFunc: (ctx, shape) => {
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
            ctx.closePath();
            ctx.fillShape(shape);
          },
        }),
      );
      drawn = true;
    } else if (looks.has("treeform")) {
      // Treeform: drawn as one of the map's own trees until the spell ends (once Dungeon's objects are in).
      body.add(
        new Konva.Shape({
          sceneFunc: (ctx) => {
            const objects = dungeonObjects();
            const tree = objects?.prop("oak-tree-small-rounded");
            if (!objects || !tree) {
              if (!objects) whenDungeonObjects(() => this.tokenLayer.batchDraw());
              return;
            }
            const s = objects.propSprite(tree);
            native(ctx).drawImage(s.img, s.sx, s.sy, s.sw, s.sh, -r * 1.25, -r * 1.25, r * 2.5, r * 2.5);
          },
          hitFunc: (ctx, shape) => {
            ctx.beginPath();
            ctx.arc(0, 0, r * 0.95, 0, Math.PI * 2);
            ctx.closePath();
            ctx.fillShape(shape);
          },
        }),
      );
      drawn = true;
    } else if (t.assetId) {
      const url = fileUrl(this.room.roomId, t.assetId);
      const img = getImage(url, () => {
        n.dirty = true;
        this.itemsDirty = true;
        this.scheduleSync();
      });
      if (img) {
        const k = Math.min((2 * r) / img.naturalWidth, (2 * r) / img.naturalHeight);
        const w = img.naturalWidth * k;
        const h = img.naturalHeight * k;
        // Flipped: the picture mirrored left to right (before it's turned), so it faces the other way.
        const flip = t.flipped ? -1 : 1;
        body.add(new Konva.Image({ image: img, x: (-w / 2) * flip, y: -h / 2, width: w, height: h, scaleX: flip }));
        n.picture = { img, w, h, flip: flip < 0 };
        drawn = true;
      } else if (!imageFailed(url)) {
        body.add(new Konva.Circle({ radius: r * 0.92, fill: t.color, opacity: 0.35 }));
        drawn = true;
      }
    }
    if (!drawn) {
      body.add(
        new Konva.Circle({
          radius: r * 0.92,
          fill: t.color,
          stroke: "rgba(255,255,255,0.92)",
          strokeWidth: Math.max(1.5, r * 0.08),
          shadowColor: "#000",
          shadowBlur: r * 0.2,
          shadowOpacity: 0.45,
        }),
      );
      const text = initials(t.label);
      if (text) {
        body.add(
          new Konva.Text({
            text,
            x: -r,
            y: -r,
            width: 2 * r,
            height: 2 * r,
            align: "center",
            verticalAlign: "middle",
            fontFamily: FONT,
            fontStyle: "bold",
            fontSize: r * (text.length > 1 ? 0.62 : 0.8),
            fill: textColorFor(t.color),
          }),
        );
      }
    }
    g.add(body);
    // Spectral: see-through. Flying: the picture floats above its place (its shadow stays below).
    if (looks.has("spectral")) body.opacity(0.55);
    // Watery Form: a puddle (drawn over it), the token faint under it.
    if (looks.has("puddle")) body.opacity(0.2);
    const flyer = spells.find((d) => d.fx === "flying");
    if (flyer) {
      n.lifted = { body, seed: seedOf(flyer.id) };
      body.y(-flyLift(r, performance.now(), n.lifted.seed));
    }
    const blinker = spells.find((d) => d.fx === "blink");
    if (blinker) n.blink = { body, seed: seedOf(blinker.id), base: body.opacity() };

    const gap = Math.max(2, cell * 0.05);
    const ringWidth = Math.max(2, cell * 0.04);
    // (A compass has no status rings or name: its bar doesn't offer them.)
    const rings = compass ? [] : t.rings;
    rings.forEach((color, i) => {
      g.add(new Konva.Circle({ radius: r + gap * (i + 1), stroke: color, strokeWidth: ringWidth }));
    });
    const outer = r + gap * (rings.length + 1);
    if (t.hidden && gmView) {
      g.add(new Konva.Circle({ radius: outer, stroke: "#ffffff", strokeWidth: 1.5, dash: [4, 4], strokeScaleEnabled: false }));
    }
    if (selected) {
      g.add(
        new Konva.Circle({
          radius: outer + 3,
          stroke: SELECT_COLOR,
          strokeWidth: 2.5,
          dash: [7, 5],
          strokeScaleEnabled: false,
        }),
      );
    }
    // A character's HP, from their sheet: a bar under the token, green, then amber, then red.
    let below = r + gap * t.rings.length;
    const hp = this.hpOf(t);
    if (hp) {
      const [now, max] = hp.split("/").map(Number);
      const share = Math.max(0, Math.min(1, now / max));
      const w = Math.max(18, 2 * r * 0.9);
      const h = Math.max(4, cell * 0.08);
      const y = below + gap;
      g.add(new Konva.Rect({ x: -w / 2, y, width: w, height: h, fill: "rgba(15,17,21,0.85)", cornerRadius: h / 2 }));
      if (share > 0) g.add(new Konva.Rect({ x: -w / 2, y, width: w * share, height: h, fill: share > 0.5 ? "#4caf50" : share > 0.25 ? "#e0a030" : "#d9534f", cornerRadius: h / 2 }));
      below = y + h;
    }
    n.hp = hp;
    if (t.label && !compass) {
      const fontSize = Math.max(10, Math.min(cell * 0.22, 32));
      const label = new Konva.Label({ y: below + fontSize * 0.3 });
      label.add(new Konva.Tag({ fill: "rgba(15,17,21,0.8)", cornerRadius: fontSize * 0.35 }));
      label.add(new Konva.Text({ text: t.label, fontSize, fontFamily: FONT, fill: "#fff", padding: fontSize * 0.28 }));
      label.x(-label.width() / 2);
      g.add(label);
    }
    // All it draws, measured now it's built: while that's off the screen, it's passed over (skipOffScreen).
    const measured = g.getClientRect({ relativeTo: this.tokenGroup });
    n.reach = reachOf(r, t, measured);
    n.item = t;
    n.selected = selected;
    n.cell = cell;
    n.dirty = false;
  }

  /**
   * A token whose whole drawing lies off the screen isn't drawn, nor its hit picture: zoomed in on
   * the party, that's most of a big map's tokens, each one a name tag, a picture and rings worked
   * through every frame for nothing. Only on the token layer's own canvases: a picture of the layer
   * made for something else is drawn whole.
   */
  private skipOffScreen(n: TokenNode): void {
    const g = n.group;
    // (Konva hands drawScene a third thing its types leave out, a buffer canvas: everything is passed on as given.)
    const drawScene = g.drawScene as (...args: unknown[]) => Konva.Group;
    const drawHit = g.drawHit as (...args: unknown[]) => Konva.Group;
    g.drawScene = ((...args: unknown[]) => (this.offScreen(n, args[0], false) ? g : drawScene.apply(g, args))) as typeof g.drawScene;
    g.drawHit = ((...args: unknown[]) => (this.offScreen(n, args[0], true) ? g : drawHit.apply(g, args))) as typeof g.drawHit;
  }

  private offScreen(n: TokenNode, can: unknown, hit: boolean): boolean {
    if (!n.reach || can !== (hit ? this.tokenLayer.getHitCanvas() : this.tokenLayer.getCanvas())) return false;
    const scale = this.stage.scaleX();
    // Half a square and a few screen pixels to spare, for a ring's width or a soft edge.
    const pad = n.cell * 0.5 + 8 / scale;
    return outOfView(n.group.x(), n.group.y(), n.reach, viewOf({ x: this.stage.x(), y: this.stage.y(), scale }, this.stage.width(), this.stage.height()), pad);
  }

  private createDrawing(d: DrawingItem, selected: boolean): Konva.Shape {
    if (d.shape === "text") {
      const text = new Konva.Text({
        x: d.points[0],
        y: d.points[1],
        text: d.text ?? "",
        fontSize: d.width,
        fontFamily: FONT,
        fontStyle: "bold",
        lineHeight: 1.2,
        fill: d.color,
        shadowColor: selected ? SELECT_COLOR : "#000",
        shadowBlur: Math.max(4, d.width * 0.35),
        shadowOpacity: 1,
      });
      text.setAttr("itemId", d.id);
      return text;
    }
    const base = {
      stroke: d.color,
      strokeWidth: d.width,
      lineCap: "round" as const,
      lineJoin: "round" as const,
      hitStrokeWidth: Math.max(d.width, 14),
      ...(selected ? { shadowColor: SELECT_COLOR, shadowBlur: 14, shadowOpacity: 1, shadowForStrokeEnabled: true } : {}),
    };
    if (d.fx) {
      // A spell zone: its look is drawn in its own layer; this is the outline to grab it by.
      Object.assign(base, { strokeWidth: 2, strokeScaleEnabled: false, dash: [8, 6], opacity: d.fx === "marked" ? 0 : d.fx === "spirit-weapon" ? 0.25 : 0.45, hitStrokeWidth: 16 });
    }
    const fill = d.fill ? hexToRgba(d.color, 0.35) : d.fx === "spirit-weapon" ? "transparent" : undefined;
    const [x0, y0, x1, y1] = d.points;
    let shape: Konva.Shape;
    switch (d.shape) {
      case "pen":
      case "line":
        shape = new Konva.Line({ points: d.points, ...base });
        break;
      case "poly":
        shape = new Konva.Line({ points: d.points, closed: true, fill, ...base });
        break;
      case "rect":
        shape = new Konva.Rect({
          x: Math.min(x0, x1),
          y: Math.min(y0, y1),
          width: Math.abs(x1 - x0),
          height: Math.abs(y1 - y0),
          fill,
          ...base,
        });
        break;
      case "ellipse":
        shape = new Konva.Ellipse({
          x: (x0 + x1) / 2,
          y: (y0 + y1) / 2,
          radiusX: Math.abs(x1 - x0) / 2,
          radiusY: Math.abs(y1 - y0) / 2,
          fill,
          ...base,
        });
        break;
    }
    shape.setAttr("itemId", d.id);
    return shape;
  }

  private resetDrawing(id: string): void {
    const n = this.drawings.get(id);
    if (n) n.shape.position(n.base);
  }

  private offsetDrawing(id: string, offset: Point): void {
    const n = this.drawings.get(id);
    if (n) n.shape.position({ x: n.base.x + offset.x, y: n.base.y + offset.y });
  }

  /**
   * Whether the point on screen is covered by fog for this viewer. Players (and the
   * GM in player view) can't see what's under fog, so they can't grab it either.
   */
  private fogged(pos: Point): boolean {
    const s = this.room.state;
    if (s.me?.role === "gm" && !s.fogOpts.preview) return false;
    // Fog, or the dark where the party can't see (lighting and line of sight).
    return [this.fogLayer, this.sightLayer].some((layer) => {
      const canvas = layer.getCanvas();
      const pr = canvas.getPixelRatio();
      const x = Math.floor(pos.x * pr);
      const y = Math.floor(pos.y * pr);
      if (x < 0 || y < 0 || x >= canvas.width || y >= canvas.height) return false;
      return native(canvas.getContext()).getImageData(x, y, 1, 1).data[3] > 128;
    });
  }

  private toScreen(p: Point): Point {
    const c = this.cam;
    return { x: c.x + p.x * c.scale, y: c.y + p.y * c.scale };
  }

  private drawGrid(c: CanvasRenderingContext2D): void {
    // Only the part of the grid that's on screen.
    const tl = this.toWorld({ x: 0, y: 0 });
    const br = this.toWorld({ x: this.stage.width(), y: this.stage.height() });
    this.drawGridOver(c, { x0: tl.x, y0: tl.y, x1: br.x, y1: br.y }, this.stage.scaleX());
  }

  /** The grid over the part `view` of the scene, drawn `scale` pixels to a scene unit (the 3D floor's too). */
  private drawGridOver(c: CanvasRenderingContext2D, view: SceneArea, scale: number): void {
    const scene = this.renderedScene;
    if (!scene || !scene.grid.show) return;
    const g = scene.grid;
    const size = g.size;
    if (size * scale < 5) return; // too dense to be useful; skip rather than draw a grey smear
    const area = sceneBounds(scene);
    const minX = Math.max(area.x0, view.x0);
    const maxX = Math.min(area.x1, view.x1);
    const minY = Math.max(area.y0, view.y0);
    const maxY = Math.min(area.y1, view.y1);
    if (minX >= maxX || minY >= maxY) return;
    if (isHex(g)) {
      if (size * scale < 10) return;
      this.drawHexGrid(c, scene, minX, minY, maxX, maxY, scale);
      return;
    }
    c.save();
    c.beginPath();
    const firstX = g.offsetX + Math.ceil((minX - g.offsetX) / size) * size;
    for (let x = firstX; x <= maxX; x += size) {
      c.moveTo(x, minY);
      c.lineTo(x, maxY);
    }
    const firstY = g.offsetY + Math.ceil((minY - g.offsetY) / size) * size;
    for (let y = firstY; y <= maxY; y += size) {
      c.moveTo(minX, y);
      c.lineTo(maxX, y);
    }
    c.strokeStyle = g.color;
    c.globalAlpha = g.opacity;
    c.lineWidth = 1 / scale;
    c.stroke();
    c.restore();
  }

  private drawBuild(c: CanvasRenderingContext2D): void {
    const scene = this.renderedScene;
    // Built maps are made of squares: on a hex grid there's nothing to draw them on.
    if (!scene || isHex(scene.grid)) return;
    const s = this.room.state;
    const scale = this.stage.scaleX();
    const tl = this.toWorld({ x: 0, y: 0 });
    const br = this.toWorld({ x: this.stage.width(), y: this.stage.height() });
    const px = scale * this.bgLayer.getCanvas().getPixelRatio();
    const gmView = s.me?.role === "gm" && !s.fogOpts.preview;
    this.build.draw(c, scene, { x0: tl.x, y0: tl.y, x1: br.x, y1: br.y }, scale, px, gmView);
  }

  /**
   * Build tool: outlines what the next click or drag would change (red when it takes
   * something away), objects being dragged, and in Select what's selected (blue) and what
   * a click would select (yellow), as Dungeondraft does.
   */
  private drawBuildHover(c: CanvasRenderingContext2D): void {
    const p = this.hover;
    const scene = this.renderedScene;
    const s = this.room.state;
    const gesture = this.gesture;
    const moving = gesture.kind === "build-move-sel" ? gesture : null;
    if (!scene || s.tool !== "build" || isHex(scene.grid)) return;
    const g = scene.grid;
    const size = g.size;
    const scale = this.stage.scaleX();
    const o = s.buildOpts;
    // Alt after Alt+wheel has sized the next object places it, so nothing turns red.
    const alt = this.altDown && !this.altScaled;
    const X = (col: number) => g.offsetX + col * size;
    const Y = (row: number) => g.offsetY + row * size;
    const dashed = () => c.setLineDash([6 / scale, 4 / scale]);
    /** An object's outline: its size square, turned as it's drawn, round the middle of the squares it stands on. */
    const box = (q: Placed) => {
      const m = centreOf(q);
      const w = q.size * size;
      c.save();
      c.translate(X(m.x), Y(m.y));
      c.rotate((q.deg * Math.PI) / 180);
      c.strokeRect(-w / 2, -w / 2, w, w);
      c.restore();
    };
    /** An object drawn faintly where it would go (in the scene's season, as it will look there), outlined. */
    const ghost = (q: Placed, alpha: number) => {
      c.save();
      c.globalAlpha = alpha;
      drawStampAt(c, g, q, this.build.lookFor(q));
      c.restore();
      dashed();
      box(q);
    };
    const line = (e: { x0: number; y0: number; x1: number; y1: number }, color: string, alpha: number) => {
      c.save();
      c.setLineDash([]);
      c.lineCap = "round";
      c.globalAlpha = alpha;
      c.strokeStyle = color;
      c.lineWidth = Math.max(size * 0.12, 5 / scale);
      c.beginPath();
      c.moveTo(e.x0, e.y0);
      c.lineTo(e.x1, e.y1);
      c.stroke();
      c.restore();
    };
    c.save();
    // Nothing is built off the scene, so nothing is outlined there either.
    const m = Math.max(size * 0.12, 5 / scale);
    c.beginPath();
    const area = sceneBounds(scene);
    c.rect(area.x0 - m, area.y0 - m, area.x1 - area.x0 + 2 * m, area.y1 - area.y0 + 2 * m);
    c.clip();
    c.strokeStyle = SELECT_COLOR;
    c.lineWidth = 2 / scale;
    if (o.mode === "select") {
      // What's selected (not while it's being dragged: that's drawn where it's going).
      c.setLineDash([]);
      if (!moving?.select) {
        for (const q of this.selPlaced) {
          c.lineWidth = 4 / scale;
          c.strokeStyle = "rgba(0, 0, 0, 0.45)";
          box(q);
          c.lineWidth = 2 / scale;
          c.strokeStyle = SELECT_COLOR;
          box(q);
        }
      }
      for (const d of this.buildSel.doors) line(doorSegment(g, d), SELECT_COLOR, 0.85);
      // What a click would select, under the mouse.
      const h = this.hoverTarget;
      if (p && gesture.kind === "none") {
        if (h.door) line(doorSegment(g, h.door), HOVER_COLOR, 0.6);
        if (h.obj) {
          c.strokeStyle = HOVER_COLOR;
          c.lineWidth = 2 / scale;
          dashed();
          box(h.obj);
        }
      }
    }
    const scattering = o.mode === "stamps" && o.stampMode === "scatter" && !alt;
    if (scattering && p && (gesture.kind === "none" || gesture.kind === "build-scatter")) {
      // The brush's circle.
      c.save();
      dashed();
      c.strokeStyle = SELECT_COLOR;
      c.lineWidth = 2 / scale;
      c.beginPath();
      c.arc(p.x, p.y, (o.scatter.brush / 2) * size, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    if (moving) {
      // Too many to draw the objects themselves every frame: just their outlines.
      const art = moving.orig.length <= GHOST_ART_MAX;
      c.strokeStyle = SELECT_COLOR;
      c.lineWidth = 2 / scale;
      for (const q of moving.orig) {
        const at = { ...q, col: q.col + moving.shift.dCol, row: q.row + moving.shift.dRow };
        if (art) ghost(at, 0.85);
        else {
          dashed();
          box(at);
        }
      }
    } else if (!p || gesture.kind !== "none" || o.mode === "select" || scattering) {
      // Nothing under the mouse to show (or only the scatter brush, drawn above).
    } else if (o.mode === "building" || o.mode === "terrain") {
      const n = o.shape[o.mode] === "brush" ? this.brushCells() : 1;
      const at = this.brushAt(p, n);
      const all = sceneAreaCells(scene, g);
      if (at.col <= all.c1 && at.row <= all.r1 && at.col + n - 1 >= all.c0 && at.row + n - 1 >= all.r0) {
        dashed();
        c.strokeStyle = alt || o.floor[o.mode] === "erase" ? REMOVE_COLOR : SELECT_COLOR;
        c.strokeRect(X(at.col), Y(at.row), n * size, n * size);
      }
    } else if (o.mode === "walls") {
      const path = this.wallPath;
      if (path) {
        // The wall the next click adds, from the last corner, and the corners so far.
        const last = path.corners[path.corners.length - 1];
        const next = this.nextCorner(p);
        const color = path.mode === "remove" ? REMOVE_COLOR : SELECT_COLOR;
        c.strokeStyle = color;
        c.fillStyle = color;
        c.lineCap = "round";
        c.lineWidth = Math.max(size * 0.08, 3 / scale);
        c.setLineDash([size * 0.2, size * 0.15]);
        c.beginPath();
        c.moveTo(X(last.c), Y(last.r));
        c.lineTo(X(next.c), Y(next.r));
        c.stroke();
        c.setLineDash([]);
        for (const v of path.corners) {
          c.beginPath();
          c.arc(X(v.c), Y(v.r), Math.max(size * 0.1, 4 / scale), 0, Math.PI * 2);
          c.fill();
        }
      } else {
        // The corner a click (or a drag) starts from.
        const v = this.nearestVertex(p);
        const all = sceneAreaCells(scene, g);
        if (v.c >= all.c0 && v.c <= all.c1 + 1 && v.r >= all.r0 && v.r <= all.r1 + 1) {
          c.fillStyle = alt || o.wallMode === "remove" ? REMOVE_COLOR : SELECT_COLOR;
          c.beginPath();
          c.arc(X(v.c), Y(v.r), Math.max(size * 0.12, 5 / scale), 0, Math.PI * 2);
          c.fill();
        }
      }
    } else if (o.mode === "doors") {
      const e = this.nearestWallEdge(p);
      if (this.edgeOnScene(e.col, e.row, e.side)) {
        const color = alt ? "#e7e9ee" : DOOR_HOVER_COLORS[o.doorStyle];
        const x0 = X(e.col);
        const y0 = Y(e.row);
        line({ x0, y0, x1: e.side === "t" ? X(e.col + 1) : x0, y1: e.side === "t" ? y0 : Y(e.row + 1) }, color, 0.75);
      }
    } else {
      const { u, v } = this.cellsAt(p);
      const hit = this.build.model.stampAtPoint(u, v, 0);
      const under = hit ? placedOf(hit.cx, hit.cy, hit.stamp) : null;
      if (alt || o.stampMode === "remove") {
        // What a click takes away.
        if (under) {
          c.strokeStyle = REMOVE_COLOR;
          dashed();
          box(under);
        }
      } else {
        // A click always places the next object here; a drag from an object moves that one.
        ghost({ id: o.stamp, ...this.stampAnchor(p, stampBlock(o.stampSize)), deg: o.stampDeg, size: o.stampSize }, 0.6);
        if (under) {
          c.globalAlpha = 0.5;
          dashed();
          box(under);
          c.globalAlpha = 1;
        }
      }
    }
    c.restore();
  }

  /** Alt held: the Build tool takes away instead (shown red under the pointer). */
  private setAlt(down: boolean): void {
    if (!down) this.altScaled = false;
    if (down === this.altDown) return;
    this.altDown = down;
    if (this.buildHover.visible()) this.uiLayer.batchDraw();
  }

  /** The mouse is over the map at `world` (null: it's gone): the Build tool shows what a click there would do. */
  private setHover(world: Point | null): void {
    const s = this.room.state;
    const build = s.tool === "build" && this.isGm;
    this.hover = world && build ? world : null;
    // In Select the outlines only change when what's under the mouse does.
    const redraw = build && s.buildOpts.mode === "select" ? this.updateSelectHover() : true;
    this.refreshOverlay(redraw);
  }

  /**
   * Shows the Build tool's overlay while there's something for it to show (the mouse over
   * the map, a selection, objects being dragged), and redraws it if asked.
   */
  private refreshOverlay(redraw: boolean): void {
    const s = this.room.state;
    const scene = this.renderedScene;
    const show =
      s.tool === "build" &&
      this.isGm &&
      !!scene &&
      !isHex(scene.grid) &&
      (!!this.hover || this.buildSel.objects.length > 0 || this.buildSel.doors.length > 0 || this.gesture.kind === "build-move-sel");
    if (show === this.buildHover.visible()) {
      if (show && redraw) this.uiLayer.batchDraw();
      return;
    }
    this.buildHover.visible(show);
    this.uiLayer.batchDraw();
  }

  /** A point on the map in cells, fractional: what the Build tool's hit-tests take. */
  private cellsAt(p: Point): { u: number; v: number } {
    const g = this.renderedScene!.grid;
    return { u: (p.x - g.offsetX) / g.size, v: (p.y - g.offsetY) / g.size };
  }

  /**
   * Build › Select: what's under a point: a door (drawn on top of objects, so a click picks
   * it first), and the objects whose drawing is there, the top one first (obj). A door in a
   * wall never hides an object under it: a drag there moves the object, and a second click
   * picks it (see clickTarget). A finger reaches a little further than a mouse. Nothing off
   * the scene is found.
   */
  private selectHit(world: Point, mouse: boolean): { obj: StampHit | null; door: DoorHit | null; under: StampHit[] } {
    const scene = this.renderedScene!;
    const area = sceneBounds(scene);
    if (world.x < area.x0 || world.y < area.y0 || world.x > area.x1 || world.y > area.y1) return { obj: null, door: null, under: [] };
    const { u, v } = this.cellsAt(world);
    // Screen pixels to a square.
    const px = this.cam.scale * scene.grid.size;
    const reach = Math.min(0.3, Math.max(0.08, (mouse ? DOOR_REACH_MOUSE : DOOR_REACH_TOUCH) / px));
    const door = this.build.model.doorAt(u, v, reach);
    const pad = mouse ? 0 : Math.min(0.5, 12 / px);
    const all = this.sceneBounds(scene);
    const under = this.build.model.stampsAtPoint(u, v, pad).filter((h) => onScene(placedOf(h.cx, h.cy, h.stamp), all));
    return { obj: under[0] ?? null, door, under };
  }

  /**
   * Of what's under a click, what it selects: the door, else the top object; or, when the
   * one thing selected is already among them, the next one down (see pickUnder), so
   * clicking again reaches an object under a door or under another object.
   */
  private clickTarget(door: DoorHit | null, under: StampHit[]): { door: DoorRef } | { obj: StampHit } | null {
    const { objects, doors } = this.buildSel;
    const alone = objects.length + doors.length === 1;
    const list: ({ door: DoorRef } | { obj: StampHit })[] = under.map((obj) => ({ obj }));
    if (door) list.unshift({ door: { col: door.col, row: door.row, side: door.side } });
    return pickUnder(list, (t) => alone && ("door" in t ? !!doors[0] && sameDoor(doors[0], t.door) : !!objects[0] && sameRef(objects[0], t.obj)));
  }

  /**
   * Build › Select: works out what a click at the mouse would select, if it isn't selected
   * already (drawn yellow), and whether an object is under it (the cursor then shows a
   * drag would move it). Returns whether what's drawn changed.
   */
  private updateSelectHover(): boolean {
    const p = this.hover;
    let obj: Placed | null = null;
    let door: DoorRef | null = null;
    let key = "";
    let over = false;
    if (p && this.gesture.kind === "none" && this.renderedScene && !isHex(this.renderedScene.grid)) {
      const hit = this.selectHit(p, true);
      // A drag here moves an object, even one under a door.
      over = hit.under.length > 0;
      const t = this.clickTarget(hit.door, hit.under);
      if (t && "door" in t) {
        const d = t.door;
        if (!this.buildSel.doors.some((x) => sameDoor(x, d))) {
          door = d;
          key = `d${d.col},${d.row},${d.side}`;
        }
      } else if (t) {
        const o = t.obj;
        if (!this.buildSel.objects.some((r) => sameRef(r, o))) {
          obj = placedOf(o.cx, o.cy, o.stamp);
          key = `o${o.cx},${o.cy},${o.i},${o.stamp.join()}`;
        }
      }
    }
    if (over !== this.hoverObject) {
      this.hoverObject = over;
      this.updateCursor();
    }
    if (key === this.hoverKey) return false;
    this.hoverKey = key;
    this.hoverTarget = { obj, door };
    return true;
  }

  private drawHexGrid(
    c: CanvasRenderingContext2D,
    scene: Scene,
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    scale: number,
  ): void {
    const g = scene.grid;
    // The hexes whose centres could touch the visible rectangle: take the axial
    // range of its four corners, with a margin of one hex.
    const corners = [
      pointToHex({ x: minX, y: minY }, g),
      pointToHex({ x: maxX, y: minY }, g),
      pointToHex({ x: minX, y: maxY }, g),
      pointToHex({ x: maxX, y: maxY }, g),
    ];
    const qMin = Math.min(...corners.map((h) => h.q)) - 1;
    const qMax = Math.max(...corners.map((h) => h.q)) + 1;
    const rMin = Math.min(...corners.map((h) => h.r)) - 1;
    const rMax = Math.max(...corners.map((h) => h.r)) + 1;
    const reach = g.size;
    c.save();
    c.beginPath();
    const area = sceneBounds(scene);
    c.rect(area.x0, area.y0, area.x1 - area.x0, area.y1 - area.y0);
    c.clip();
    c.beginPath();
    for (let r = rMin; r <= rMax; r++) {
      for (let q = qMin; q <= qMax; q++) {
        const center = hexCenter({ q, r }, g);
        if (center.x < minX - reach || center.x > maxX + reach || center.y < minY - reach || center.y > maxY + reach) continue;
        const p = hexCorners(center, g);
        c.moveTo(p[0], p[1]);
        for (let i = 2; i < 12; i += 2) c.lineTo(p[i], p[i + 1]);
        c.closePath();
      }
    }
    c.strokeStyle = g.color;
    c.globalAlpha = g.opacity;
    c.lineWidth = 1 / scale;
    c.stroke();
    c.restore();
  }

  /** The scene's walls and doors as an index for sight, and where its lights reach (made again only when they change). */
  private sightGeometry(scene: Scene, v: SceneVision): SightGeometry {
    return this.sight.geometry(
      scene,
      v,
      this.build.model.index,
      this.zoneSightKey,
      () => this.build.model.sightLines(),
      () => this.sightZones(scene),
    );
  }

  /** In the dark or at night, the lights' own colour (and a flickering one's waver), under the tokens. */
  private drawLightGlows(c: CanvasRenderingContext2D): void {
    const scene = this.renderedScene;
    const v = scene?.vision;
    if (!scene || !v?.on || v.daylight || !v.lights.some((l) => l.color || l.flicker)) return;
    drawGlows(c, this.sightGeometry(scene, v), performance.now());
  }

  /**
   * Moving spells on the map: the token layer is drawn again and again then. A flickering light in
   * the dark: only the glows' layer is, which shows at all only on a scene that has glows.
   */
  private syncZoneAnim(): void {
    const run = this.zonesMove;
    if (run && !this.zoneAnim.isRunning()) this.zoneAnim.start();
    else if (!run && this.zoneAnim.isRunning()) this.zoneAnim.stop();
    const glows = glowsOf(this.renderedScene?.vision);
    if (this.glowLayer.visible() !== glows.any) {
      this.glowLayer.visible(glows.any);
      this.glowLayer.batchDraw();
    }
    if (glows.flicker && !this.glowAnim.isRunning()) this.glowAnim.start();
    else if (!glows.flicker && this.glowAnim.isRunning()) this.glowAnim.stop();
  }

  /**
   * What stops this page's tokens: with lighting on, a player's are stopped by walls and shut doors
   * (unless the GM lets them through). Null when nothing does (the GM's never are).
   */
  private wallsFor(scene: Scene): WallIndex | null {
    const v = scene.vision;
    if (this.isGm || !v?.on || v.passWalls) return null;
    return this.sightGeometry(scene, v).moveIndex;
  }

  /**
   * Where a token let go of at `to` ends up, when walls stop it: there, if nothing's in the way from
   * where it got to (`at`); else on its own square (snapped), or just where it got to.
   */
  private stoppedAt(walls: WallIndex, at: Point, to: Point, size: number, scene: Scene, snap: boolean): Point {
    const clear = (p: Point) => {
      const [x, y] = moveStop(walls, at.x, at.y, p.x, p.y, 0);
      return x === p.x && y === p.y;
    };
    if (clear(to)) return to;
    const own = snap ? snapTokenCenter(at, size, scene.grid) : at;
    return clear(own) ? own : at;
  }

  /** For the arrow keys: whether a token's step from one point to another crosses a wall that stops it. */
  private stepBlocked = (from: Point, to: Point): boolean => {
    const scene = this.renderedScene;
    const walls = scene ? this.wallsFor(scene) : null;
    if (!walls) return false;
    const [x, y] = moveStop(walls, from.x, from.y, to.x, to.y, 0);
    return x !== to.x || y !== to.y;
  };

  /**
   * Where the tokens this page sees with stand (`xy`: [x0, y0, ...]): the party's sight tokens, or
   * only `eyes`; as dragged, while they're being dragged. At night, how far each one's nightvision
   * reaches (`night`, in squares: 0 for none), from their character's race.
   */
  private sightViewers(scene: Scene, v: SceneVision, eyes: ReadonlySet<string> | null): { xy: number[]; night: number[] } {
    const xy: number[] = [];
    const night: number[] = [];
    const isNight = !v.daylight && !!v.night;
    for (const n of this.tokens.values()) {
      const t = n.item;
      if (!t || t.sceneId !== scene.id || !(eyes ? eyes.has(t.id) : isSightToken(t))) continue;
      const p = n.group.position();
      xy.push(Math.round(p.x), Math.round(p.y));
      const metres = isNight ? nightvisionOf(this.room.characterOf(t)) : 0;
      night.push(metres > 0 ? distanceSquares({ d: metres, unit: "m" }, scene.grid) : 0);
    }
    return { xy, night };
  }

  /**
   * Whose eyes this page sees with: the whole party's (every sight token, and the party's explored
   * map), or with per-player sight a player's own (their character's tokens and the ones they put
   * down, `eyes`, and their character's explored map, `who`). The GM sees with the party, or as a
   * character's player in fog's player view (Look as); a table display always with the party. A
   * player with no tokens of their own on the scene sees with the party.
   */
  private sightLook(scene: Scene, v: SceneVision): { who: string; eyes: Set<string> | null } {
    const party = { who: "", eyes: null };
    if (!v.perPlayer || this.room.display) return party;
    const s = this.room.state;
    let character: string | null;
    let userId: string | null = null;
    if (this.isGm) {
      if (!s.fogOpts.preview || !s.fogOpts.lookAs) return party;
      character = s.fogOpts.lookAs;
    } else {
      character = this.room.myCharacter;
      userId = s.me?.userId ?? null;
    }
    const eyes = new Set<string>();
    let theirs = false;
    for (const n of this.tokens.values()) {
      const t = n.item;
      if (!t || t.sceneId !== scene.id || !isOwnSightToken(t, character, userId)) continue;
      eyes.add(t.id);
      if (t.character) theirs = true;
    }
    if (!eyes.size) return party;
    // Their character's own map once they're on the scene; tokens of their own alone add to the party's.
    return { who: theirs && character ? character : "", eyes };
  }

  /**
   * Lighting and line of sight's darkness: all of the scene but what the party can see. Remade
   * only when what it's made from changes (a sight token moving, a door, the lighting); panning
   * and zooming just draw it.
   */
  private drawSight(c: CanvasRenderingContext2D): void {
    const area = this.ensureSight();
    if (area) this.sight.draw(c, area);
    // Lighting off: every token shows again.
    this.applySightToTokens();
  }

  /** The night's black and white, where only nightvision sees (players' views: the layer's hidden for the GM). */
  private drawMono(c: CanvasRenderingContext2D): void {
    const area = this.ensureSight();
    if (area) this.sight.drawMono(c, area);
  }

  /** Draws the dark again, and the night's black and white with it. */
  private redrawSight(): void {
    this.sightLayer.batchDraw();
    this.monoLayer.batchDraw();
  }

  /**
   * Makes the dark (and the night's black and white) again when what it's made from has changed,
   * whichever layer asks first; the scene's area, or null with lighting off.
   */
  private ensureSight(): SceneArea | null {
    const scene = this.renderedScene;
    const v = scene?.vision;
    if (!scene || !v?.on) {
      this.sight.seen = null;
      return null;
    }
    const geom = this.sightGeometry(scene, v);
    const look = this.sightLook(scene, v);
    this.sightEyes = look.eyes;
    // At night, the moons light what the party sees, as they are that night (the calendar).
    const calendar = this.room.state.calendar;
    const moon = v.night && !v.daylight && calendar ? moonlightOf(calendar, calendar.today) : 0;
    return this.sight.ensure(scene, v, geom, look.who, this.sightViewers(scene, v, look.eyes), moon);
  }

  /** The tokens the dark was last made with, with per-player sight (sightLook); null: the party's. */
  private sightEyes: ReadonlySet<string> | null = null;

  /**
   * Players (and the GM looking as players), lighting on: only the tokens on what the party sees
   * now show, and its own, and compasses; a token in an explored place it's moved on from, or in
   * the dark, doesn't. Everyone else sees every token.
   */
  private applySightToTokens(): void {
    const scene = this.renderedScene;
    const seen = this.sight.seen;
    const hide = !!scene?.vision?.on && !!seen && (!this.isGm || this.room.state.fogOpts.preview);
    // In Player view the GM sees what players do: hidden tokens aren't there (players are never sent them).
    const gmView = this.isGm && !this.room.state.fogOpts.preview;
    let changed = false;
    for (const n of this.tokens.values()) {
      const t = n.item;
      if (!t) continue;
      let show = !n.gone && (!t.hidden || gmView);
      // A page's own eyes always show (with per-player sight, other players' tokens don't, out of its sight).
      const eyes = this.sightEyes;
      if (show && hide && !isCompass(t) && !(eyes ? eyes.has(t.id) : isSightToken(t))) {
        const g = seen!.grid;
        const col = Math.floor((n.group.x() - g.x0) / g.cell), row = Math.floor((n.group.y() - g.y0) / g.cell);
        show = col >= 0 && row >= 0 && col < g.cols && row < g.rows && seen!.alpha[(row * g.cols + col) * 4 + 3] > 100;
      }
      if (n.group.visible() !== show) {
        n.group.visible(show);
        changed = true;
      }
    }
    if (changed) this.tokenLayer.batchDraw();
  }

  /** The doors' markers for the GM (lighting on, not looking as players): shut ones brown, open ones green. */
  private drawDoors(c: CanvasRenderingContext2D): void {
    const scene = this.renderedScene;
    const v = scene?.vision;
    if (!scene || !v?.on || !this.isGm || this.room.state.fogOpts.preview) return;
    const geom = this.sightGeometry(scene, v);
    const s = this.stage.scaleX();
    const r = Math.max(scene.grid.size * 0.16, 6 / s);
    c.save();
    c.lineWidth = 1.5 / s;
    c.strokeStyle = "#fff";
    for (const d of geom.doors) {
      const [ax, ay, bx, by] = d.line;
      c.beginPath();
      c.arc((ax + bx) / 2, (ay + by) / 2, r, 0, Math.PI * 2);
      c.fillStyle = d.open ? "rgba(91, 216, 143, 0.9)" : "rgba(154, 101, 50, 0.95)";
      c.fill();
      c.stroke();
    }
    // The lights: a dot of each one's colour (pale yellow for plain light), dashed round when it flickers.
    const picked = this.room.state.lightPick;
    v.lights.forEach((l0, i) => {
      const on = picked?.sceneId === scene.id && picked.index === i;
      // One being dragged is drawn where it's going.
      const l = this.lightDragAt?.index === i ? { ...l0, x: this.lightDragAt.x, y: this.lightDragAt.y } : l0;
      c.beginPath();
      c.arc(l.x, l.y, r * 0.8, 0, Math.PI * 2);
      c.fillStyle = l.color ?? "#fff6c8";
      c.fill();
      c.setLineDash(l.flicker ? [3 / s, 2 / s] : []);
      c.strokeStyle = on ? "#4fd1ff" : "#fff";
      c.lineWidth = (on ? 3 : 1.5) / s;
      c.beginPath();
      c.arc(l.x, l.y, r * 1.15, 0, Math.PI * 2);
      c.stroke();
    });
    c.restore();
  }

  /**
   * GM, lighting on: a light's marker pressed picks it, to set its colour, flicker and reach, and
   * a drag from there moves it (true if one was pressed).
   */
  private lightDown(pointerId: number, pos: Point, world: Point): boolean {
    const scene = this.renderedScene;
    const v = scene?.vision;
    if (!scene || !v?.on || !this.isGm || this.room.state.fogOpts.preview) return false;
    const i = lightNear(v.lights, world.x, world.y, Math.max(scene.grid.size * 0.3, 10 / this.stage.scaleX()));
    if (i < 0) return false;
    this.room.select([]);
    this.room.store.set({ lightPick: { sceneId: scene.id, index: i } });
    this.gesture = { kind: "light-drag", pointerId, index: i, start: pos, moved: false };
    this.uiLayer.batchDraw();
    return true;
  }

  /** Where a light being dragged is now (its marker's drawn there; the light moves when it's let go). */
  private lightDragAt: { index: number; x: number; y: number } | null = null;

  /** Where the party's coming from to `scene` (the scene players are on), and who: none if it's this one. */
  private partyFor(scene: Scene): { from: Scene; party: TokenItem[] } | null {
    const s = this.room.state;
    // Send here (the party split): the tokens chosen, all from one scene.
    const chosen = s.partyTake?.sceneId === scene.id ? s.partyTake.tokens : undefined;
    if (chosen) {
      const tokens = chosen.map((id) => s.items[id]).filter((i): i is TokenItem => i?.kind === "token" && i.sceneId !== scene.id);
      const source = tokens[0] ? s.scenes[tokens[0].sceneId] : undefined;
      return source ? { from: source, party: tokens.filter((t) => t.sceneId === source.id) } : null;
    }
    const from = s.activeSceneId ? s.scenes[s.activeSceneId] : undefined;
    if (!from || from.id === scene.id) return null;
    const party = partyOn(s.items, from.id, []);
    return party.length ? { from, party } : null;
  }

  /** GM: the party here, where the map was clicked (Take the party here), and this scene shown to players. */
  private takePartyTo(scene: Scene, world: Point, snap: boolean): void {
    const take = this.room.state.partyTake;
    const going = this.partyFor(scene);
    this.room.store.set({ partyTake: null });
    this.partyHover = null;
    this.uiLayer.batchDraw();
    const place = { at: world, snap: snap && this.room.tokenSnaps(scene) };
    if (take?.tokens) {
      // Send here: only the chosen tokens (and characters with none where anyone is, put down here),
      // and the people who play them see this scene.
      const users = take.users ?? [];
      const n = going ? sendTokens(this.room, going.from, scene, going.party, users, place) : (this.room.sendToScene(scene.id, users), 0);
      const put = putDownCharacters(this.room, take.characters ?? [], place, scene.grid.size);
      this.room.toast(sentGone([...(going?.party.slice(0, n) ?? []), ...put], `“${scene.name}”`, this.room.namesOf(users)));
      return;
    }
    if (!going) return;
    if (takeParty(this.room, going.from, scene, place)) this.room.toast(partyGone(going.party, `“${scene.name}”`));
  }

  /** After Take the party here: dashed rings where each of the party would stand if the map were clicked here. */
  private drawPartyLanding(c: CanvasRenderingContext2D, px: number): void {
    const s = this.room.state;
    const scene = this.renderedScene;
    if (!this.partyHover || !s.partyTake || !scene || s.partyTake.sceneId !== scene.id || !this.isGm) return;
    const going = this.partyFor(scene);
    if (!going) return;
    const where = partyLanding(going.party, going.from.grid, scene.grid, this.partyHover, !this.altDown && this.room.tokenSnaps(scene));
    const color = s.me?.color ?? "#ffffff";
    c.save();
    c.setLineDash([6 * px, 5 * px]);
    c.lineWidth = 2 * px;
    c.strokeStyle = color;
    c.fillStyle = hexToRgba(color, 0.15);
    for (const t of going.party) {
      const p = where.get(t.id)!;
      c.beginPath();
      c.arc(p.x, p.y, (t.size * scene.grid.size) / 2, 0, Math.PI * 2);
      c.fill();
      c.stroke();
    }
    c.restore();
  }

  /** GM: a light of their own where the map was clicked (Add a light), picked so its look can be set. */
  private addLight(scene: Scene, world: Point): void {
    const v = scene.vision;
    this.room.store.set({ lightAdd: null });
    if (!v) return;
    const light: SceneLight = { x: round2(world.x), y: round2(world.y), r: scene.grid.size * OWN_LIGHT_SQUARES, own: true };
    this.room.updateScene(scene.id, { vision: { ...v, lights: [...v.lights, light] } });
    this.room.select([]);
    this.room.store.set({ lightPick: { sceneId: scene.id, index: v.lights.length } });
  }

  /** GM, lighting on: a click on a door's marker opens or shuts it (true if it did). */
  private doorClick(world: Point): boolean {
    const scene = this.renderedScene;
    const v = scene?.vision;
    if (!scene || !v?.on || !this.isGm || this.room.state.fogOpts.preview) return false;
    const geom = this.sightGeometry(scene, v);
    const door = doorNear(geom.doors, world.x, world.y, Math.max(scene.grid.size * 0.3, 10 / this.stage.scaleX()));
    if (!door) return false;
    this.room.updateScene(scene.id, { vision: toggledDoor(v, door) });
    return true;
  }

  private drawFog(c: CanvasRenderingContext2D): void {
    const scene = this.renderedScene;
    if (!scene) return;
    if (this.fogDirty || !this.fogCanvas) this.renderFogImage(scene);
    c.save();
    c.globalAlpha = 1;
    c.imageSmoothingEnabled = true;
    // The fog image covers the scene's whole area, from its top-left corner (below 0 when extended).
    const area = sceneBounds(scene);
    c.drawImage(this.fogCanvas!, area.x0, area.y0, area.x1 - area.x0, area.y1 - area.y0);
    c.restore();
  }

  /**
   * The compasses again, drawn only where the fog is (source-atop keeps to the fog's own
   * pixels): a compass is a guide to the map, so fog never hides it. Where there's no fog the
   * one on the token layer shows, under characters. Hidden ones aren't drawn over the fog.
   */
  private drawCompassesOnFog(c: CanvasRenderingContext2D): void {
    if (!this.compassLook) return;
    c.save();
    c.globalCompositeOperation = "source-atop";
    for (const n of this.tokens.values()) {
      const t = n.item;
      if (!t || !isCompass(t) || t.hidden || !n.group.visible()) continue;
      c.save();
      c.translate(n.group.x(), n.group.y());
      c.rotate((t.rotation * Math.PI) / 180);
      drawCompass(c, (t.size * n.cell) / 2, t.rotation, t.color, FONT);
      c.restore();
    }
    c.restore();
  }

  /**
   * Redraws the tokens, and the fog too when a compass drawn over it has changed (moved,
   * turned, hidden, gone): dragging an ordinary token doesn't redraw the fog every frame.
   */
  private drawTokens(): void {
    this.tokenLayer.batchDraw();
    // The darkness follows the party's tokens (remade only if one of them moved).
    if (this.renderedScene?.vision?.on) this.redrawSight();
    const shown: CompassLook[] = [];
    for (const [id, n] of this.tokens) {
      const t = n.item;
      if (!t || !isCompass(t)) continue;
      const p = n.group.position();
      shown.push({ id, x: p.x, y: p.y, rotation: t.rotation, r: (t.size * n.cell) / 2, color: t.color, shown: !t.hidden && n.group.visible() });
    }
    const look = compassesKey(shown);
    if (look === this.compassLook) return;
    this.compassLook = look;
    this.fogLayer.batchDraw();
  }

  /** Composites every fog shape into the cached fog image. */
  private renderFogImage(scene: Scene): void {
    const area = sceneBounds(scene);
    const k = Math.min(1, FOG_CACHE_MAX / Math.max(area.x1 - area.x0, area.y1 - area.y0));
    const canvas = (this.fogCanvas ??= document.createElement("canvas"));
    const w = Math.max(1, Math.ceil((area.x1 - area.x0) * k));
    const h = Math.max(1, Math.ceil((area.y1 - area.y0) * k));
    if (canvas.width !== w || canvas.height !== h) {
      canvas.width = w;
      canvas.height = h;
    }
    const c = canvas.getContext("2d")!;
    c.setTransform(1, 0, 0, 1, 0, 0);
    c.globalCompositeOperation = "source-over";
    c.clearRect(0, 0, w, h);
    c.setTransform(k, 0, 0, k, -area.x0 * k, -area.y0 * k);
    this.fogDirty = false;
    c.save();
    c.fillStyle = FOG_COLOR;
    if (scene.fogCover) c.fillRect(area.x0, area.y0, area.x1 - area.x0, area.y1 - area.y0);
    for (const f of this.fogItems) {
      c.globalCompositeOperation = f.mode === "reveal" ? "destination-out" : "source-over";
      c.beginPath();
      const p = f.points;
      if (f.shape === "stroke") {
        c.moveTo(p[0], p[1]);
        for (let i = 2; i + 1 < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
        c.lineWidth = f.width ?? 1;
        c.lineCap = "round";
        c.lineJoin = "round";
        c.strokeStyle = FOG_COLOR;
        c.stroke();
        continue;
      }
      if (f.shape === "rect") {
        c.rect(Math.min(p[0], p[2]), Math.min(p[1], p[3]), Math.abs(p[2] - p[0]), Math.abs(p[3] - p[1]));
      } else {
        c.moveTo(p[0], p[1]);
        for (let i = 2; i + 1 < p.length; i += 2) c.lineTo(p[i], p[i + 1]);
        c.closePath();
      }
      c.fill();
    }
    c.restore();
  }

  private drawTrails(c: CanvasRenderingContext2D): void {
    const now = performance.now();
    // Twice the size on a table display, so it can be seen across the table.
    const k = (this.room.display ? 2 : 1) / this.stage.scaleX();
    c.save();
    c.lineCap = "round";
    c.lineJoin = "round";
    for (const trail of this.trails.values()) {
      const pts = trail.points;
      if (!pts.length) continue;
      c.strokeStyle = trail.color;
      c.fillStyle = trail.color;
      c.lineWidth = 6 * k;
      for (let i = 1; i < pts.length; i++) {
        const age = now - pts[i].t;
        c.globalAlpha = Math.max(0, 1 - age / TRAIL_MS);
        c.beginPath();
        c.moveTo(pts[i - 1].x, pts[i - 1].y);
        c.lineTo(pts[i].x, pts[i].y);
        c.stroke();
      }
      const head = pts[pts.length - 1];
      c.globalAlpha = Math.max(0, 1 - (now - head.t) / TRAIL_MS);
      c.beginPath();
      c.arc(head.x, head.y, 8 * k, 0, Math.PI * 2);
      c.fill();
      // A dark edge, so it shows on light maps and snow too.
      c.strokeStyle = "rgba(0, 0, 0, 0.55)";
      c.lineWidth = 2 * k;
      c.stroke();
    }
    // Pings: rings that keep spreading out from the spot, then fade.
    for (const p of this.pings.values()) {
      const age = now - p.t;
      const fade = Math.min(1, Math.max(0, (PING_MS - age) / 600));
      for (let i = 0; i < 3; i++) {
        const phase = (age / 1000 + i / 3) % 1;
        const r = (12 + 44 * phase) * k;
        c.globalAlpha = (1 - phase) * fade;
        c.beginPath();
        c.arc(p.x, p.y, r, 0, Math.PI * 2);
        c.strokeStyle = "rgba(0, 0, 0, 0.6)";
        c.lineWidth = 7 * k;
        c.stroke();
        c.strokeStyle = p.color;
        c.lineWidth = 4 * k;
        c.stroke();
      }
      c.globalAlpha = fade;
      c.beginPath();
      c.arc(p.x, p.y, 7 * k, 0, Math.PI * 2);
      c.fillStyle = p.color;
      c.fill();
      c.strokeStyle = "rgba(0, 0, 0, 0.6)";
      c.lineWidth = 2 * k;
      c.stroke();
    }
    c.restore();
  }

  private addPing(key: string, color: string, p: Point): void {
    this.pings.set(key, { color, x: p.x, y: p.y, t: performance.now() });
    this.startAnim();
  }

  private tick(): void {
    const now = performance.now();
    let active = false;
    // Held still, the pointer is sent again now and then, so it doesn't fade away while held.
    const g = this.gesture;
    const scene = this.renderedScene;
    if (g.kind === "pointer" && scene) {
      active = true;
      if (now - g.lastEph >= POINTER_HOLD_MS) {
        g.lastEph = now;
        this.addTrail("me", this.room.state.me?.color ?? "#fff", g.at);
        this.room.sendEph({ k: "pointer", sceneId: scene.id, x: round2(g.at.x), y: round2(g.at.y) });
      }
    }
    for (const [id, trail] of this.trails) {
      trail.points = trail.points.filter((p) => now - p.t < TRAIL_MS);
      if (trail.points.length) active = true;
      else this.trails.delete(id);
    }
    for (const [id, p] of this.pings) {
      if (now - p.t < PING_MS) active = true;
      else this.pings.delete(id);
    }
    this.fxPlays = this.fxPlays.filter((f) => now - f.t0 < fxDuration(f.look));
    if (this.fxPlays.length) active = true;
    // Signs are drawn with the tokens: their layer again while one plays, and once more when it's gone.
    const signs = this.fxPlays.some((f) => isSignLook(f.look));
    if (signs || this.signsDrawn) this.tokenLayer.batchDraw();
    this.signsDrawn = signs;
    const wall = Date.now();
    let rulersChanged = false;
    for (const [id, r] of this.remoteRulers) {
      if (r.expires < wall) {
        this.remoteRulers.delete(id);
        rulersChanged = true;
      } else {
        active = true;
      }
    }
    if (rulersChanged) this.renderRulers();
    for (const [id, expires] of this.remoteDrags) {
      if (expires < wall) {
        // The other person's drag never finished (they disconnected?); put it back where it's stored.
        this.remoteDrags.delete(id);
        const n = this.tokens.get(id);
        if (n) n.dirty = true;
        this.resetDrawing(id);
        this.itemsDirty = true;
        this.scheduleSync();
      } else {
        active = true;
      }
    }
    if (!active) this.anim.stop();
  }

  private startAnim(): void {
    if (!this.anim.isRunning()) this.anim.start();
  }

  private renderRulers(): void {
    this.rulerGroup.destroyChildren();
    const scale = this.stage.scaleX();
    const all = [...this.remoteRulers.values()];
    if (this.localRuler) all.push(this.localRuler);
    for (const r of all) this.rulerGroup.add(this.rulerNode(r, scale));
    this.uiLayer.batchDraw();
  }

  private rulerNode(r: Ruler, scale: number): Konva.Group {
    const k = 1 / scale;
    const g = new Konva.Group();
    const grid = this.renderedScene && this.measureGrid(this.renderedScene);
    if (r.shape !== "ruler" && grid) {
      const t = templateGeometry(r.shape, r.a, r.b, grid);
      const area = {
        stroke: r.color,
        strokeWidth: 2,
        strokeScaleEnabled: false,
        fill: hexToRgba(r.color, 0.22),
        shadowColor: "#000",
        shadowBlur: 4,
        shadowOpacity: 0.5,
      };
      if (t.circle) g.add(new Konva.Circle({ x: t.circle.x, y: t.circle.y, radius: t.circle.r, ...area }));
      else if (t.polygon) g.add(new Konva.Line({ points: t.polygon, closed: true, ...area }));
      g.add(new Konva.Circle({ x: r.a.x, y: r.a.y, radius: 4 * k, fill: r.color }));
      const tag = new Konva.Label({ x: r.b.x, y: r.b.y - 10 * k, scaleX: k, scaleY: k });
      tag.add(new Konva.Tag({ fill: "rgba(15,17,21,0.9)", cornerRadius: 6, pointerDirection: "down", pointerWidth: 12, pointerHeight: 7, stroke: r.color, strokeWidth: 1.5 }));
      tag.add(new Konva.Text({ text: r.label, fontSize: 15, fontStyle: "bold", fontFamily: FONT, fill: "#fff", padding: 7 }));
      g.add(tag);
      return g;
    }
    g.add(
      new Konva.Line({
        points: [r.a.x, r.a.y, r.b.x, r.b.y],
        stroke: r.color,
        strokeWidth: 3,
        strokeScaleEnabled: false,
        dash: [10 * k, 6 * k],
        lineCap: "round",
        shadowColor: "#000",
        shadowBlur: 4,
        shadowOpacity: 0.6,
      }),
    );
    g.add(new Konva.Circle({ x: r.a.x, y: r.a.y, radius: 5 * k, fill: r.color }));
    g.add(new Konva.Circle({ x: r.b.x, y: r.b.y, radius: 5 * k, fill: r.color }));
    const label = new Konva.Label({ x: r.b.x, y: r.b.y - 10 * k, scaleX: k, scaleY: k });
    label.add(
      new Konva.Tag({
        fill: "rgba(15,17,21,0.9)",
        cornerRadius: 6,
        pointerDirection: "down",
        pointerWidth: 12,
        pointerHeight: 7,
        stroke: r.color,
        strokeWidth: 1.5,
      }),
    );
    label.add(new Konva.Text({ text: r.label, fontSize: 15, fontStyle: "bold", fontFamily: FONT, fill: "#fff", padding: 7 }));
    g.add(label);
    return g;
  }

  private colorOf(connId: string): string {
    const s = this.room.state;
    if (s.me?.connId === connId) return s.me.color;
    return s.players.find((p) => p.connId === connId)?.color ?? "#ffffff";
  }

  /** The spell zones on a scene that change the lighting (fog, darkness, light), as zones. */
  private sightZones(scene: Scene): Zone[] {
    const out: Zone[] = [];
    for (const item of Object.values(this.room.state.items)) {
      if (item.kind !== "drawing" || item.sceneId !== scene.id || !isZoneLook(item.fx) || !ZONE_LOOKS[item.fx].sight) continue;
      if (item.shape !== "ellipse" && item.shape !== "rect") continue;
      out.push(zoneOf(item.fx, item.shape, item.points, seedOf(item.id), item.color));
    }
    return out;
  }

  /** What about the drawings changes the lighting: the fog, darkness and light zones, where they are. */
  private zoneSightKeyOf(drawings: readonly DrawingItem[]): string {
    return drawings
      .filter((d) => isZoneLook(d.fx) && ZONE_LOOKS[d.fx].sight)
      .map((d) => `${d.id}:${d.fx}:${d.points.join(",")}`)
      .sort()
      .join("|");
  }

  /** The spell zones of one layer, each where its drawing is now (dragged too). */
  private drawZones(c: CanvasRenderingContext2D, layer: "ground" | "air"): void {
    const scene = this.renderedScene;
    if (!scene) return;
    const now = performance.now();
    const px = 1 / this.stage.scaleX();
    const gmView = this.isGm && !this.room.state.fogOpts.preview;
    // Over the tokens: spells on them, and signs (a divination's eye, a charm's spiral...), under the
    // zones over them, so fog, darkness and a black sphere hide them as they hide the tokens (and so
    // do the fog of war and the dark). Under the tokens: the ground's zones, then a flyer's shadow and
    // copies of a token over them.
    if (layer === "air") {
      this.drawTokenLooks(c, layer, now, px);
      for (const f of this.fxPlays) if (isSignLook(f.look)) drawFx(c, f, now, px);
    }
    for (const n of this.drawings.values()) {
      const d = n.item;
      if (!isZoneLook(d?.fx) || ZONE_LOOKS[d.fx].layer !== layer || !n.shape.visible()) continue;
      if (d.shape !== "ellipse" && d.shape !== "rect") continue;
      const p = n.shape.position();
      const dx = p.x - n.base.x, dy = p.y - n.base.y;
      const pts = [d.points[0] + dx, d.points[1] + dy, d.points[2] + dx, d.points[3] + dy];
      c.save();
      if (d.hidden) c.globalAlpha = 0.5;
      drawZone(c, zoneOf(d.fx, d.shape, pts, seedOf(d.id), d.color, d.spell), now, scene.grid.size, px, gmView);
      c.restore();
    }
    if (layer === "ground") this.drawTokenLooks(c, layer, now, px);
  }

  /** The spells on tokens of one layer, each on its token as the token is now (dragged too). */
  private drawTokenLooks(c: CanvasRenderingContext2D, layer: "ground" | "air", now: number, px: number): void {
    for (const [id, list] of this.spellsOn) {
      const n = this.tokens.get(id);
      const t = n?.item;
      if (!n || !t || !n.group.visible()) continue;
      const p = n.group.position();
      const r = (t.size * n.cell) / 2;
      // Over a flying token, a look goes with its picture, up in the air; its shadow stays below.
      const up = n.lifted && layer === "air" ? flyLift(r, now, n.lifted.seed) : 0;
      for (const d of list) {
        const look = d.fx as TokenLook;
        if (tokenLookLayer(look) !== layer) continue;
        const on: OnToken = { look, x: p.x, y: p.y - up, r, color: d.color, seed: seedOf(d.id) };
        // After-images (spectral, haste) need where it's been; copies (mirror, blur) its picture.
        if (look === "spectral" || look === "haste") on.trail = this.ghostTrail(id, p, now);
        if (look === "spectral" || look === "haste" || look === "mirror" || look === "blur") {
          on.picture = n.picture;
          on.disc = t.color;
        }
        c.save();
        if (d.hidden) c.globalAlpha = 0.5;
        drawTokenLook(c, on, now, px);
        c.restore();
      }
    }
  }

  /** Where a spectral token was lately, oldest first (its after-image), with where it is now. */
  private ghostTrail(id: string, p: Point, now: number): { x: number; y: number; t: number }[] {
    let trail = this.ghostTrails.get(id);
    if (!trail) this.ghostTrails.set(id, (trail = []));
    const last = trail.at(-1);
    // Standing still, its newest place is always now: only where it has moved from fades.
    if (last && Math.hypot(p.x - last.x, p.y - last.y) < 2) last.t = now;
    else trail.push({ x: p.x, y: p.y, t: now });
    while (trail.length && now - trail[0].t > AFTER_IMAGE_MS) trail.shift();
    if (trail.length > 40) trail.splice(0, trail.length - 40);
    return trail;
  }

  /** Each frame while a spell keeps moving: flying tokens' pictures bob, blinking ones flicker. */
  private animateTokens(): void {
    const now = performance.now();
    for (const n of this.tokens.values()) {
      if (n.lifted && n.item) n.lifted.body.y(-flyLift((n.item.size * n.cell) / 2, now, n.lifted.seed));
      if (n.blink) n.blink.body.opacity(n.blink.base * blinkFade(now, n.blink.seed));
    }
  }

  /** The looks of the spells on a token, as a key: what it was drawn with. */
  private looksOn(id: string): string {
    return (this.spellsOn.get(id) ?? [])
      .map((d) => `${d.id}:${d.fx}`)
      .sort()
      .join(",");
  }

  /**
   * How an unseen token (Invisibility and the like) shows on this page: faint for the GM and the
   * player it belongs to, and for everyone while Faerie Fire's outline is on it too; not at all
   * for anyone else. (The GM in Player view sees what players do, even of the GM's own tokens.)
   */
  private unseenLook(t: TokenItem, gmView: boolean, outlined: boolean): "faint" | "gone" {
    const own = !this.isGm && t.owner === this.room.state.me?.userId;
    return gmView || outlined || own ? "faint" : "gone";
  }

  /**
   * The token a spell would go on at a point on the map: none where the fog (or the dark) covers
   * it, for those who can't see under it, as with every other tool. The fog is only asked when a
   * token is there.
   */
  private castTokenAt(p: Point): TokenItem | null {
    const t = this.tokenAt(p);
    return t && !this.fogged(this.toScreen(p)) ? t : null;
  }

  /** The topmost token (not a compass) this page shows at a point on the map. */
  private tokenAt(p: Point): TokenItem | null {
    let best: { t: TokenItem; z: number } | null = null;
    for (const n of this.tokens.values()) {
      const t = n.item;
      if (!t || isCompass(t) || !n.group.visible() || !n.group.isListening()) continue;
      const z = n.group.zIndex();
      if (best && z < best.z) continue;
      if (tokenCovers({ x: n.group.x(), y: n.group.y(), size: t.size, rotation: t.rotation, assetId: t.assetId }, n.cell, p)) best = { t, z };
    }
    return best?.t ?? null;
  }

  /**
   * A spell put on a token, or ended when it's already on it (the same spell, clicked again). A
   * drawing naming the token, so it's undone, hidden and ended like a zone, and players need
   * the GM's leave to draw.
   */
  private spellOnToken(t: TokenItem | null): boolean {
    const s = this.room.state;
    const scene = this.renderedScene;
    const spell = tokenSpell(s.spellOpts.spell);
    const me = s.me;
    if (!scene || !me || !spell) return false;
    if (!t) {
      this.room.toast(`Click a token to put ${spell.name} on it.`);
      return false;
    }
    const already = this.spellOn(t, spell.name);
    if (already) {
      if (canDelete(already, me)) this.room.change({ delete: [already.id] });
      else this.room.toast(`${spell.name} is already on ${t.label || "that token"}. Only the GM or whoever cast it can end it.`);
      return false;
    }
    if (!this.isGm && !s.room?.settings.playersCanDraw) {
      this.room.toast("The GM has turned drawing off, so spells can't be put on tokens.", "error");
      return false;
    }
    const r = (t.size * scene.grid.size) / 2;
    const item: DrawingItem = {
      id: randomId(12),
      sceneId: scene.id,
      kind: "drawing",
      z: this.room.nextZ(scene.id, "drawing"),
      owner: me.userId,
      shape: "ellipse",
      points: [t.x - r, t.y - r, t.x + r, t.y + r].map(round2),
      color: spell.color,
      width: 2,
      fill: false,
      fx: spell.look,
      spell: spell.name,
      on: t.id,
      ...(this.secretCast() ? { hidden: true } : {}),
    };
    const rounds = castRounds(this.room, spell.name);
    if (rounds) item.rounds = rounds;
    this.room.change({ upsert: [item] });
    return true;
  }

  /** A spell that's on a token now (its drawing), if it is. */
  private spellOn(t: TokenItem, name: string): DrawingItem | undefined {
    return Object.values(this.room.state.items).find((i): i is DrawingItem => i.kind === "drawing" && i.on === t.id && i.spell === name);
  }

  /**
   * A spell zone, let go: where it was clicked at the spell's own size, or as dragged (a circle
   * from its middle out, a rectangle corner to corner). A drawing, so it's undone, erased and
   * hidden like one, and players need the GM's leave to draw.
   */
  private placeZone(name: string, start: Point, end: Point): boolean {
    const s = this.room.state;
    const scene = this.renderedScene;
    const spell = zoneSpell(name);
    if (!scene || !s.me || !spell) return false;
    if (!this.isGm && !s.room?.settings.playersCanDraw) {
      this.room.toast("The GM has turned drawing off, so spells can't be left on the map.", "error");
      return false;
    }
    const cell = scene.grid.size;
    const dragged = Math.hypot(end.x - start.x, end.y - start.y) > cell * 0.3;
    // Cast as a character at a higher level: the size that level gives.
    const size = sizeAt(spell.size, spell.perLevel, castRaise(this.room, name));
    let points: number[];
    // Round the caster ("extends out from the caster"), cast as a character: centred on their token.
    const centre = spell.self ? this.casterPoint() : null;
    if (spell.shape === "circle") {
      const c = centre ?? (dragged ? start : end);
      const r = Math.max(cell * 0.25, dragged ? Math.hypot(end.x - start.x, end.y - start.y) : this.spellReach(size));
      points = [c.x - r, c.y - r, c.x + r, c.y + r];
    } else if (dragged) {
      points = [Math.min(start.x, end.x), Math.min(start.y, end.y), Math.max(start.x, end.x), Math.max(start.y, end.y)];
      if (points[2] - points[0] < cell * 0.5) points[2] = points[0] + cell * 0.5;
      if (points[3] - points[1] < cell * 0.5) points[3] = points[1] + cell * 0.5;
    } else {
      // A click: the spell's own size, a bridge lying across the map.
      const h = Math.max(cell * 0.25, this.spellReach(size) / 2);
      const w = spell.width ? Math.max(cell * 0.25, this.spellReach(spell.width) / 2) : h;
      const c = centre ?? end;
      points = [c.x - h, c.y - w, c.x + h, c.y + w];
    }
    const item: DrawingItem = {
      id: randomId(12),
      sceneId: scene.id,
      kind: "drawing",
      z: this.room.nextZ(scene.id, "drawing"),
      owner: s.me.userId,
      shape: spell.shape === "circle" ? "ellipse" : "rect",
      points: points.map(round2),
      color: s.me.color,
      width: 2,
      fill: false,
      fx: spell.look,
      spell: spell.name,
      ...(this.secretCast() ? { hidden: true } : {}),
    };
    const rounds = castRounds(this.room, spell.name);
    if (rounds) item.rounds = rounds;
    this.room.change({ upsert: [item] });
    return true;
  }

  /** A spell's size in map pixels: a burst's radius or a cone's length, from its metres. */
  private spellReach(size: number | undefined): number {
    const grid = this.renderedScene?.grid;
    return grid && size ? distanceSquares({ d: size, unit: "m" }, grid) * grid.size : 0;
  }

  /**
   * The Spells tool, let go: the picked spell plays here and on everyone's screen. A burst goes
   * where it was let go; a cone points from the caster towards it; a bolt or a jump goes from
   * the caster to it. A sign shows where it was let go, on the token there (`target`), or on the
   * caster's own for a spell on themself; only those who see that token see it. Cast in secret,
   * only the GM sees it.
   */
  private castSpell(start: Point, end: Point, target?: string): boolean {
    const scene = this.renderedScene;
    const name = this.room.state.spellOpts.spell;
    if (zoneSpell(name)) return this.placeZone(name, start, end);
    const spell = spellFx(name);
    if (!scene || !spell) return false;
    const cast = FX_LOOKS[spell.look].cast;
    // Cast as a character (from their card's Spells list): from their token, so a click on the
    // target is enough.
    const from = this.casterPoint() ?? start;
    const far = Math.hypot(end.x - from.x, end.y - from.y);
    if ((cast === "bolt" || cast === "jump" || cast === "cone") && far < scene.grid.size * 0.3) {
      this.room.toast(cast === "cone" ? "Drag from the caster the way the spell goes." : "Drag from the caster to the target.");
      return false;
    }
    const round = (v: number) => Math.round(v * 100) / 100;
    // A sign on the caster themself (Detect Scrying, Wizard Sight...), cast as a character: on their token.
    const self = spell.self ? this.casterToken() : null;
    const at = self ? { x: self.x, y: self.y } : end;
    const on = self?.id ?? target;
    const area = cast === "burst" || cast === "strike" || cast === "sign";
    const a = area ? at : from;
    const fx: Extract<Ephemeral, { k: "fx" }> = {
      k: "fx",
      sceneId: scene.id,
      look: spell.look,
      a: [round(a.x), round(a.y)],
      b: [round(at.x), round(at.y)],
      r: round(this.spellReach(sizeAt(spell.size, spell.perLevel, castRaise(this.room, name)))),
      ...(spell.spread ? { spread: spell.spread } : {}),
      ...(spell.color ? { color: spell.color } : {}),
      seed: Math.floor(Math.random() * 2 ** 31),
      ...(cast === "sign" && on ? { on } : {}),
      ...(this.secretCast() ? { gm: true as const } : {}),
    };
    this.playFx(fx);
    this.room.sendEph(fx);
    return true;
  }

  /** Where a spell cast as a character comes from: their token, when it's on this scene and shows here. */
  private casterPoint(): Point | null {
    const id = this.room.state.spellOpts.caster;
    const n = id ? this.tokens.get(id) : undefined;
    return n?.item && n.group.visible() ? n.group.position() : null;
  }

  /** The token of the character a spell is cast as, where it is now, when it's on this scene and shows here. */
  private casterToken(): TokenItem | null {
    const id = this.room.state.spellOpts.caster;
    const n = id ? this.tokens.get(id) : undefined;
    if (!n?.item || !n.group.visible()) return null;
    const p = n.group.position();
    return { ...n.item, x: p.x, y: p.y };
  }

  /**
   * Where a weapon's step drawn out to `to` lands: up to its reach that way, on the grid when the
   * scene snaps. `why` says what's wrong with the place: somebody's there, or it can't be seen from
   * here. (Nothing is said of a token this page doesn't show.)
   */
  private stepTo(s: Stepping, from: Point, to: Point, free = this.altDown): { at: Point; why: string | null } {
    const scene = this.renderedScene!;
    const at = stepLanding(from, to, this.spellReach(s.step.metres), s.token.size, scene, this.room.tokenSnaps(scene) && !free);
    const cell = scene.grid.size;
    if (Math.hypot(at.x - from.x, at.y - from.y) < cell * 0.1) return { at, why: "Draw it out from them to where they arrive." };
    if (this.fogged(this.toScreen(at))) return { at, why: "They can only step to a place they can see." };
    for (const [id, n] of this.tokens) {
      const t = n.item;
      if (!t || id === s.token.id || isCompass(t) || n.gone || !n.group.visible()) continue;
      const apart = ((t.size + s.token.size) / 2) * cell - cell * 0.3;
      if (Math.max(Math.abs(n.group.x() - at.x), Math.abs(n.group.y() - at.y)) < apart) return { at, why: "Someone's standing there: they need a free space." };
    }
    return { at, why: null };
  }

  /**
   * A weapon's step, let go: the token is there at once (walls don't stop it: it isn't walking),
   * with a doorway of light at each end on everyone's screen, and it's used for today.
   */
  private takeStep(s: Stepping, to: Point, free: boolean): void {
    const scene = this.renderedScene;
    const from = this.casterPoint();
    if (!scene || !from) return this.room.toast(`${characterLabel(s.character)}'s token isn't on this map.`, "error");
    const { at, why } = this.stepTo(s, from, to, free);
    const no = cantStep(this.room, s) ?? why;
    if (no) return this.room.toast(no, "error");
    const a: [number, number] = [round2(from.x), round2(from.y)];
    const b: [number, number] = [round2(at.x), round2(at.y)];
    const fx: Extract<Ephemeral, { k: "fx" }> = {
      k: "fx",
      sceneId: scene.id,
      look: "doorway",
      a,
      b,
      r: 0,
      color: STEP_COLOR,
      seed: Math.floor(Math.random() * 2 ** 31),
      // A token the players can't see steps in secret.
      ...(this.isGm && s.token.hidden ? { gm: true as const } : {}),
    };
    this.playFx(fx);
    this.room.sendEph(fx);
    this.room.change({ patch: [{ id: s.token.id, set: { x: b[0], y: b[1] } }] });
    spendStep(this.room, s, Math.hypot(at.x - from.x, at.y - from.y) / this.spellReach(1));
    this.room.setTool("select");
  }

  /** A weapon's step being drawn out: how far it can go, the line, and where they'd land. */
  private drawStep(c: CanvasRenderingContext2D, s: Stepping, from: Point, to: Point | null, px: number): void {
    c.save();
    c.lineWidth = 2 * px;
    c.strokeStyle = hexToRgba(STEP_COLOR, 0.8);
    c.fillStyle = hexToRgba(STEP_COLOR, 0.06);
    c.setLineDash([8 * px, 6 * px]);
    c.beginPath();
    c.arc(from.x, from.y, this.spellReach(s.step.metres), 0, Math.PI * 2);
    c.fill();
    c.stroke();
    if (to) {
      const { at, why } = this.stepTo(s, from, to);
      const color = why ? "#ff6b6b" : STEP_COLOR;
      c.strokeStyle = color;
      c.beginPath();
      c.moveTo(from.x, from.y);
      c.lineTo(at.x, at.y);
      c.stroke();
      c.setLineDash([]);
      c.fillStyle = hexToRgba(color, 0.25);
      c.beginPath();
      c.arc(at.x, at.y, (s.token.size * this.renderedScene!.grid.size) / 2, 0, Math.PI * 2);
      c.fill();
      c.stroke();
      const label = `${Math.round((Math.hypot(at.x - from.x, at.y - from.y) / this.spellReach(1)) * 10) / 10} m`;
      c.font = `600 ${13 * px}px system-ui, sans-serif`;
      c.textAlign = "center";
      c.textBaseline = "middle";
      c.lineWidth = 4 * px;
      c.strokeStyle = "rgba(0, 0, 0, 0.75)";
      c.strokeText(label, at.x, at.y);
      c.fillStyle = "#ffffff";
      c.fillText(label, at.x, at.y);
    }
    c.restore();
  }

  /** The GM casting in secret (the Spells bar's Secret): only the GM sees it. */
  private secretCast(): boolean {
    return this.isGm && !!this.room.state.spellOpts.secret;
  }

  /** Starts an effect playing here. */
  private playFx(e: Extract<Ephemeral, { k: "fx" }>): void {
    const grid = this.renderedScene?.grid;
    if (!grid || !isFxLook(e.look) || this.fxPlays.length > 40) return;
    // A sign on a token this page doesn't show (hidden, unseen, gone): not shown either.
    if (e.on) {
      const n = this.tokens.get(e.on);
      if (!n?.item || !n.group.visible() || n.gone) return;
    }
    this.fxPlays.push({
      look: e.look,
      a: { x: e.a[0], y: e.a[1] },
      b: { x: e.b[0], y: e.b[1] },
      r: e.r,
      spread: e.spread ?? 90,
      color: e.color ?? "#ffffff",
      seed: e.seed,
      t0: performance.now(),
      cell: grid.size,
    });
    this.startAnim();
    if (this.listeners3d.size) this.tell3d("effects");
  }

  /** The effects playing, and (Spells tool) where the next one would go. */
  private drawSpells(c: CanvasRenderingContext2D): void {
    const now = performance.now();
    const px = 1 / this.stage.scaleX();
    // (Signs are drawn over the tokens, under the fog and the dark: drawZones.)
    for (const f of this.fxPlays) if (!isSignLook(f.look)) drawFx(c, f, now, px);
    this.drawPartyLanding(c, px);
    const s = this.room.state;
    if (s.tool !== "spell" || this.room.display) return;
    const g = this.gesture;
    const aiming = g.kind === "spell" ? g : null;
    const at = aiming?.end ?? this.spellHover;
    const caster = this.casterPoint();
    const step = steppingNow(this.room);
    if (step) {
      if (caster) this.drawStep(c, step, caster, at, px);
      return;
    }
    if (caster) {
      const n = this.tokens.get(s.spellOpts.caster ?? "");
      c.save();
      c.setLineDash([4 * px, 4 * px]);
      c.lineWidth = 2 * px;
      c.strokeStyle = s.me?.color ?? "#ffffff";
      c.beginPath();
      c.arc(caster.x, caster.y, (((n?.item?.size ?? 1) * (n?.cell ?? 70)) / 2) * 1.3, 0, Math.PI * 2);
      c.stroke();
      c.restore();
    }
    const onToken = tokenSpell(s.spellOpts.spell);
    if (onToken) {
      // On the caster themself (Magic Mantle...), cast as a character: their token, wherever the pointer is.
      const self = onToken.self && caster ? this.tokens.get(s.spellOpts.caster ?? "") : undefined;
      const n = self ?? (at ? this.tokens.get(this.castTokenAt(at)?.id ?? "") : undefined);
      if (!n?.item) return;
      c.save();
      c.setLineDash([8 * px, 6 * px]);
      c.lineWidth = 2 * px;
      c.strokeStyle = s.me?.color ?? "#ffffff";
      c.beginPath();
      c.arc(n.group.x(), n.group.y(), ((n.item.size * n.cell) / 2) * 1.2, 0, Math.PI * 2);
      c.stroke();
      c.restore();
      return;
    }
    const zone = zoneSpell(s.spellOpts.spell);
    if (zone && at) {
      const cell = this.renderedScene?.grid.size ?? 70;
      const color = s.me?.color ?? "#ffffff";
      const dragged = aiming && Math.hypot(at.x - aiming.start.x, at.y - aiming.start.y) > cell * 0.3;
      // Round the caster (Ward, Turn Elemental...), cast as a character: centred on their token.
      const centre = zone.self ? caster : null;
      c.save();
      c.setLineDash([8 * px, 6 * px]);
      c.lineWidth = 2 * px;
      c.strokeStyle = color;
      c.fillStyle = hexToRgba(color, 0.12);
      c.beginPath();
      if (zone.shape === "circle") {
        const ctr = centre ?? (dragged ? aiming.start : at);
        c.arc(ctr.x, ctr.y, dragged ? Math.hypot(at.x - aiming.start.x, at.y - aiming.start.y) : this.spellReach(sizeAt(zone.size, zone.perLevel, castRaise(this.room, zone.name))), 0, Math.PI * 2);
      } else if (dragged) {
        c.rect(aiming.start.x, aiming.start.y, at.x - aiming.start.x, at.y - aiming.start.y);
      } else {
        const h = this.spellReach(sizeAt(zone.size, zone.perLevel, castRaise(this.room, zone.name))) / 2;
        const w = zone.width ? this.spellReach(zone.width) / 2 : h;
        const ctr = centre ?? at;
        c.rect(ctr.x - h, ctr.y - w, 2 * h, 2 * w);
      }
      c.fill();
      c.stroke();
      c.restore();
      return;
    }
    const spell = spellFx(s.spellOpts.spell);
    if (!spell || !at) return;
    const cast = FX_LOOKS[spell.look].cast;
    const reach = this.spellReach(sizeAt(spell.size, spell.perLevel, castRaise(this.room, spell.name)));
    const color = s.me?.color ?? "#ffffff";
    c.save();
    c.setLineDash([8 * px, 6 * px]);
    c.lineWidth = 2 * px;
    c.strokeStyle = color;
    c.fillStyle = hexToRgba(color, 0.12);
    if (cast === "sign") {
      // A ring round where it'll show: the caster's token for a spell on themself, else the token under the pointer, or the spot.
      const own = spell.self && caster ? this.tokens.get(s.spellOpts.caster ?? "") : undefined;
      const n = own ?? this.tokens.get(this.castTokenAt(at)?.id ?? "");
      const p = n?.item ? n.group.position() : at;
      const r = n?.item ? ((n.item.size * n.cell) / 2) * 1.2 : Math.max(reach, 6 * px);
      c.beginPath();
      c.arc(p.x, p.y, r, 0, Math.PI * 2);
      c.stroke();
    } else if (cast === "burst" || cast === "strike") {
      c.beginPath();
      c.arc(at.x, at.y, Math.max(reach, 6 * px), 0, Math.PI * 2);
      c.fill();
      c.stroke();
    } else if (aiming || caster) {
      const from = caster ?? aiming!.start;
      if (cast === "cone") {
        const dir = Math.atan2(at.y - from.y, at.x - from.x);
        const h = (((spell.spread ?? 90) / 2) * Math.PI) / 180;
        c.beginPath();
        c.moveTo(from.x, from.y);
        c.arc(from.x, from.y, reach, dir - h, dir + h);
        c.closePath();
        c.fill();
        c.stroke();
      } else {
        c.beginPath();
        c.moveTo(from.x, from.y);
        c.lineTo(at.x, at.y);
        c.stroke();
        c.setLineDash([]);
        c.beginPath();
        c.arc(at.x, at.y, 6 * px, 0, Math.PI * 2);
        c.stroke();
      }
    }
    c.restore();
  }

  private addTrail(key: string, color: string, p: Point): void {
    let trail = this.trails.get(key);
    if (!trail) {
      trail = { color, points: [] };
      this.trails.set(key, trail);
    }
    trail.color = color;
    trail.points.push({ x: p.x, y: p.y, t: performance.now() });
    if (trail.points.length > 120) trail.points.shift();
    this.startAnim();
  }

  private onEph = (from: string, e: Ephemeral): void => {
    if (e.sceneId !== this.renderedSceneId) return;
    if (e.k === "view") {
      if (!this.room.display) return;
      this.followRect = e.rect;
      this.applyDisplayView();
      return;
    }
    if (e.k === "fx") {
      this.playFx(e);
      return;
    }
    if (e.k === "pointer") {
      if (e.ping) this.addPing(from, this.colorOf(from), e);
      else this.addTrail(from, this.colorOf(from), e);
      return;
    }
    if (e.k === "ruler") {
      if (!e.points) this.remoteRulers.delete(from);
      else {
        this.remoteRulers.set(from, {
          a: { x: e.points[0], y: e.points[1] },
          b: { x: e.points[2], y: e.points[3] },
          label: e.label ?? "",
          shape: e.shape ?? "ruler",
          color: this.colorOf(from),
          expires: Date.now() + 8000,
        });
        this.startAnim();
      }
      this.renderRulers();
      return;
    }
    if (e.k === "drag") {
      const items = this.room.state.items;
      for (const m of e.moves) {
        if (this.dragging.has(m.id)) continue;
        const item = items[m.id];
        if (!item) continue;
        if (item.kind === "token") this.tokens.get(m.id)?.group.position({ x: m.x, y: m.y });
        else if (item.kind === "drawing") this.offsetDrawing(m.id, m);
        this.remoteDrags.set(m.id, Date.now() + 3000);
      }
      this.drawTokens();
      this.drawLayer.batchDraw();
      this.startAnim();
    }
  };

  // ---------------------------------------------------------------- input

  private localPos(e: { clientX: number; clientY: number }): Point {
    const r = this.el.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private itemAt(pos: Point, layer?: Konva.Layer): Item | null {
    this.hit.fresh();
    const shape = layer ? layer.getIntersection(pos) : this.stage.getIntersection(pos);
    let node: Konva.Node | null = shape;
    while (node && !node.getAttr("itemId")) node = node.getParent();
    const id = node?.getAttr("itemId") as string | undefined;
    return id ? (this.room.state.items[id] ?? null) : null;
  }

  /**
   * What a click at a screen point picks. A compass covers two squares or more of the map, so
   * (for the GM: players never pick one) a click on it away from its middle goes on to a prop,
   * drawing or note under it. The compass is picked in its middle, where nothing is under it,
   * or anywhere on it once it's selected.
   */
  private pickAt(pos: Point): Item | null {
    const hit = this.itemAt(pos);
    if (!isCompass(hit) || this.room.state.selection.includes(hit.id)) return hit;
    const n = this.tokens.get(hit.id);
    if (!n) return hit;
    const world = this.toWorld(pos);
    if (inCompassCore({ x: n.group.x(), y: n.group.y(), size: hit.size }, n.cell, world)) return hit;
    return this.tokenUnder(world, n.group) ?? this.itemAt(pos, this.drawLayer) ?? hit;
  }

  /**
   * The topmost token, not a compass, under `group` (a compass's) at world point `p`: the hit
   * canvas only knows the top one there.
   */
  private tokenUnder(p: Point, group: Konva.Group): TokenItem | null {
    const below = group.zIndex();
    let best: { t: TokenItem; z: number } | null = null;
    for (const n of this.tokens.values()) {
      const t = n.item;
      if (!t || isCompass(t) || !n.group.visible() || !n.group.isListening()) continue;
      const z = n.group.zIndex();
      if (z >= below || (best && z < best.z)) continue;
      const at = { x: n.group.x(), y: n.group.y(), size: t.size, rotation: t.rotation, assetId: t.assetId };
      if (tokenCovers(at, n.cell, p)) best = { t, z };
    }
    return best?.t ?? null;
  }

  private get isGm(): boolean {
    return this.room.isGm;
  }

  private onPointerDown = (e: PointerEvent): void => {
    dropPageTextSelection();
    if (!this.renderedScene || !this.room.state.me) return;
    const pos = this.localPos(e);
    try {
      this.el.setPointerCapture(e.pointerId);
    } catch {
      // not capturable (synthetic event); moves still arrive while over the board
    }
    this.pointers.set(e.pointerId, pos);
    if (this.pointers.size === 2) {
      this.cancelGesture();
      this.startPinch();
      return;
    }
    if (this.pointers.size > 2) return;
    // A table display can be panned and zoomed, and nothing else.
    if (this.room.display) {
      this.startPan(e.pointerId, pos);
      return;
    }
    // Turning objects with the wheel, keys or bar buttons is one undo step until something else happens.
    this.newBurst();

    if (e.pointerType === "mouse" && (e.button === 1 || e.button === 2)) {
      const st = this.room.state;
      if (e.button === 2 && st.tool === "fog" && this.poly && this.isGm) {
        // As with walls: a right-click finishes the polygon.
        this.startPan(e.pointerId, pos, () => this.finishPoly());
        return;
      }
      const mode = st.buildOpts.mode;
      if (e.button === 2 && st.tool === "build" && this.isGm && (this.wallPath || mode === "stamps" || mode === "select")) {
        // As in Dungeondraft: a right-click turns the object (or finishes the walls). A right-drag still pans.
        const world = this.toWorld(pos);
        this.startPan(e.pointerId, pos, () => this.buildRightClick(world));
        return;
      }
      // (In the Build tool a right-click never selects a token: the selection bar would hide its controls.)
      const hit = e.button === 2 && st.tool !== "build" && !this.fogged(pos) ? this.pickAt(pos) : null;
      this.startPan(e.pointerId, pos, hit ? () => this.room.select([hit.id]) : undefined);
      return;
    }
    if (e.button !== 0) return;
    if (this.spaceDown) {
      this.startPan(e.pointerId, pos);
      return;
    }
    const world = this.toWorld(pos);
    const s = this.room.state;
    const scene = this.renderedScene;
    // GM: Add a light (Edit scene › Lighting): the light goes where the map's clicked, whatever the tool.
    if (s.lightAdd && this.isGm && scene && s.lightAdd.sceneId === scene.id) {
      this.addLight(scene, world);
      return;
    }
    // GM: Take the party here (PartyBar): the party arrives where the map's clicked, whatever the tool.
    if (s.partyTake && this.isGm && scene && s.partyTake.sceneId === scene.id) {
      this.takePartyTo(scene, world, !e.altKey);
      return;
    }
    if (s.gridAlign && this.isGm) {
      const node = new Konva.Rect({
        x: world.x,
        y: world.y,
        width: 0,
        height: 0,
        stroke: SELECT_COLOR,
        strokeWidth: 2,
        strokeScaleEnabled: false,
        fill: "rgba(79, 209, 255, 0.12)",
      });
      this.previewGroup.add(node);
      this.gesture = { kind: "grid-align", pointerId: e.pointerId, start: world, end: world, node };
      return;
    }
    switch (s.tool) {
      case "select":
        // GM, lighting on: a click on a door's marker opens or shuts it; on a light's, picks it, and a
        // drag moves it. A token there is picked instead; a drawing (a spell's zone, say) isn't, as
        // the small marker is what was aimed at.
        if (this.isGm && this.pickAt(pos)?.kind !== "token" && (this.doorClick(world) || this.lightDown(e.pointerId, pos, world))) return;
        if (s.lightPick) {
          this.room.store.set({ lightPick: null });
          this.uiLayer.batchDraw();
        }
        this.selectDown(e.pointerId, pos, world, this.shiftHeld(e), e.pointerType === "mouse");
        return;
      case "draw":
        this.drawDown(e.pointerId, world);
        return;
      case "erase":
        this.gesture = { kind: "erase", pointerId: e.pointerId, ids: new Set(), warned: false, built: false };
        this.eraseAt(this.gesture, pos);
        return;
      case "fog":
        if (!this.isGm) return;
        this.fogDown(e.pointerId, world);
        return;
      case "build":
        if (!this.isGm) return;
        this.buildDown(e.pointerId, pos, world, e);
        return;
      case "measure": {
        const shape = s.measureOpts.shape;
        // Rulers run centre to centre; spell templates start on a grid intersection.
        const start = !this.room.snaps(scene)
          ? world
          : shape === "ruler"
            ? snapToCellCenter(world, scene.grid)
            : snapToVertex(world, scene.grid);
        this.gesture = { kind: "measure", pointerId: e.pointerId, shape, start, end: start, lastEph: 0 };
        this.setLocalRuler(start, start, shape);
        return;
      }
      case "spell": {
        // Cast from a token pressed on, from its middle (not one under fog, for those who can't see under it).
        const hit = this.fogged(pos) ? null : this.pickAt(pos);
        const start = hit?.kind === "token" ? { x: hit.x, y: hit.y } : world;
        this.gesture = { kind: "spell", pointerId: e.pointerId, start, end: world };
        this.uiLayer.batchDraw();
        return;
      }
      case "pointer":
        this.gesture = { kind: "pointer", pointerId: e.pointerId, lastEph: performance.now(), start: pos, at: world, moved: false };
        this.addTrail("me", s.me!.color, world);
        this.room.sendEph({ k: "pointer", sceneId: scene.id, x: round2(world.x), y: round2(world.y) });
        return;
    }
  };

  private startPan(pointerId: number, pos: Point, onClick?: () => void): void {
    this.gesture = { kind: "pan", pointerId, start: pos, cam: this.cam, moved: false, onClick };
  }

  private startPinch(): void {
    const [a, b] = [...this.pointers.values()];
    this.gesture = {
      kind: "pinch",
      startDist: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)),
      startMid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 },
      cam: this.cam,
    };
  }

  private toggleSelected(id: string): void {
    const sel = this.room.state.selection;
    this.room.select(sel.includes(id) ? sel.filter((x) => x !== id) : [...sel, id]);
  }

  private selectDown(pointerId: number, pos: Point, world: Point, shift: boolean, mouse: boolean): void {
    const hit = this.fogged(pos) ? null : this.pickAt(pos);
    const s = this.room.state;
    if (hit && shift && hit.kind !== "fog") {
      this.toggleSelected(hit.id);
      return;
    }
    // Drawings move only once selected, so a big shape doesn't hijack every attempt to pan. A
    // conjured weapon is a square across and moved round like a token: it goes at once.
    if (hit?.kind === "token" || (hit?.kind === "drawing" && (s.selection.includes(hit.id) || hit.fx === "spirit-weapon"))) {
      // Grabbing something that's part of the selection moves the whole selection:
      // tokens, drawings and notes together.
      const group = s.selection.includes(hit.id) ? s.selection : [hit.id];
      if (!s.selection.includes(hit.id)) this.room.select([hit.id]);
      const origs = new Map<string, Point>();
      const drawings: string[] = [];
      for (const id of group) {
        const item = s.items[id];
        if (!item || !this.room.canMoveItem(item)) continue;
        if (item.kind === "token") origs.set(id, { x: item.x, y: item.y });
        else if (item.kind === "drawing" && this.drawings.has(id)) drawings.push(id);
      }
      if (origs.has(hit.id) || drawings.includes(hit.id)) {
        this.gesture = {
          kind: "drag-items",
          pointerId,
          id: hit.id,
          origs,
          drawings,
          start: pos,
          startWorld: world,
          moved: false,
          lastEph: 0,
          at: new Map(),
        };
      } else {
        this.startPan(pointerId, pos, hit.kind === "drawing" ? () => this.room.select([hit.id]) : undefined);
      }
      return;
    }
    if (!hit && shift) {
      const node = new Konva.Rect({
        x: world.x,
        y: world.y,
        width: 0,
        height: 0,
        stroke: SELECT_COLOR,
        strokeWidth: 1.5,
        strokeScaleEnabled: false,
        dash: [6, 4],
        fill: "rgba(79, 209, 255, 0.08)",
      });
      this.previewGroup.add(node);
      this.gesture = { kind: "marquee", pointerId, start: world, node, additive: s.selection.length > 0 };
      return;
    }
    if (hit?.kind === "drawing") {
      this.startPan(pointerId, pos, () => this.room.select([hit.id]));
      return;
    }
    this.startPan(pointerId, pos, () => {
      // The GM clicked an object built into the map, with nothing selected to clear: this tool
      // passes over those (so nobody picks one up by accident), so say where they're moved.
      if (!hit && this.isGm && !this.room.state.selection.length && this.builtObjectAt(world)) {
        this.room.toast(BUILD_TOASTS.movedBuilt(mouse));
      }
      this.room.select([]);
    });
  }

  private drawDown(pointerId: number, world: Point): void {
    const s = this.room.state;
    if (!this.isGm && !s.room?.settings.playersCanDraw) {
      this.room.toast("The GM has turned drawing off.", "error");
      return;
    }
    const o = s.drawOpts;
    if (o.shape === "text") {
      this.gesture = { kind: "tap", pointerId, start: this.toScreen(world), world, action: "note" };
      return;
    }
    const width = o.width / this.cam.scale;
    const filled = o.fill && (o.shape === "rect" || o.shape === "ellipse");
    const style = {
      stroke: o.color,
      strokeWidth: width,
      lineCap: "round" as const,
      lineJoin: "round" as const,
      fill: filled ? hexToRgba(o.color, 0.35) : undefined,
    };
    let node: Konva.Shape;
    if (o.shape === "rect") node = new Konva.Rect({ x: world.x, y: world.y, width: 0, height: 0, ...style });
    else if (o.shape === "ellipse") node = new Konva.Ellipse({ x: world.x, y: world.y, radiusX: 0, radiusY: 0, ...style });
    else node = new Konva.Line({ points: [world.x, world.y, world.x, world.y], ...style, fill: undefined });
    this.previewGroup.add(node);
    this.uiLayer.batchDraw();
    this.gesture = {
      kind: "draw",
      pointerId,
      shape: o.shape,
      color: o.color,
      fill: filled,
      width,
      start: world,
      points: [world.x, world.y],
      node,
    };
  }

  private drawMove(g: Extract<Gesture, { kind: "draw" }>, world: Point): void {
    const scale = this.cam.scale;
    if (g.shape === "pen") {
      const n = g.points.length;
      if (Math.hypot(world.x - g.points[n - 2], world.y - g.points[n - 1]) * scale >= 1.5) {
        g.points.push(world.x, world.y);
        (g.node as Konva.Line).points(g.points.length === 2 ? [...g.points, ...g.points] : g.points);
      }
    } else {
      g.points = [g.start.x, g.start.y, world.x, world.y];
      if (g.shape === "line") {
        (g.node as Konva.Line).points(g.points);
      } else if (g.shape === "rect") {
        g.node.setAttrs({
          x: Math.min(g.start.x, world.x),
          y: Math.min(g.start.y, world.y),
          width: Math.abs(world.x - g.start.x),
          height: Math.abs(world.y - g.start.y),
        });
      } else {
        g.node.setAttrs({
          x: (g.start.x + world.x) / 2,
          y: (g.start.y + world.y) / 2,
          radiusX: Math.abs(world.x - g.start.x) / 2,
          radiusY: Math.abs(world.y - g.start.y) / 2,
        });
      }
    }
    this.uiLayer.batchDraw();
  }

  private drawUp(g: Extract<Gesture, { kind: "draw" }>): void {
    g.node.destroy();
    this.uiLayer.batchDraw();
    const s = this.room.state;
    const scene = this.renderedScene;
    if (!scene || !s.me) return;
    const scale = this.cam.scale;
    let points = g.points;
    if (g.shape === "pen") {
      points = points.length === 2 ? [points[0], points[1], points[0] + 0.01, points[1]] : simplify(points, 0.7 / scale);
      if (points.length < 4) points = [points[0], points[1], points[0] + 0.01, points[1]];
    } else {
      if (points.length < 4) return;
      if (Math.hypot(points[2] - points[0], points[3] - points[1]) * scale < 3) return;
    }
    const item: DrawingItem = {
      id: randomId(12),
      sceneId: scene.id,
      kind: "drawing",
      z: this.room.nextZ(scene.id, "drawing"),
      owner: s.me.userId,
      shape: g.shape,
      points: points.map(round2),
      color: g.color,
      width: round2(Math.max(0.5, g.width)),
      fill: g.fill,
    };
    this.room.change({ upsert: [item] });
  }

  private eraseAt(g: Extract<Gesture, { kind: "erase" }>, pos: Point): void {
    const me = this.room.state.me;
    if (!me) return;
    if (this.isGm && !g.built) g.built = this.builtAt(this.toWorld(pos));
    // Sample a small cross so thin lines are easy to hit on a touch screen.
    const r = 6;
    for (const p of [pos, { x: pos.x + r, y: pos.y }, { x: pos.x - r, y: pos.y }, { x: pos.x, y: pos.y + r }, { x: pos.x, y: pos.y - r }]) {
      if (this.fogged(p)) continue;
      // Tokens sit above drawings, so a token under the eraser is what gets erased there.
      let token = this.itemAt(p, this.tokenLayer);
      if (isCompass(token)) {
        // Not a compass (Delete takes one away): the eraser goes on to what's under it.
        const n = this.tokens.get(token.id);
        token = n ? this.tokenUnder(this.toWorld(p), n.group) : null;
      }
      if (token?.kind === "token") {
        if (g.ids.has(token.id)) continue;
        if (token.locked) {
          // Locked means "leave this alone": the eraser doesn't take locked tokens.
          if (!g.warned && canDelete(token, me)) {
            g.warned = true;
            this.room.toast("Locked tokens aren't erased. Unlock one first (select it, then the lock button or L).");
          }
          continue;
        }
        if (!canDelete(token, me)) continue;
        g.ids.add(token.id);
        this.tokens.get(token.id)?.group.hide();
        this.drawTokens();
        continue;
      }
      const item = this.itemAt(p, this.drawLayer);
      if (!item || item.kind !== "drawing" || g.ids.has(item.id) || !canDelete(item, me)) continue;
      g.ids.add(item.id);
      this.drawings.get(item.id)?.shape.hide();
      this.drawLayer.batchDraw();
    }
  }

  /** Whether floor, terrain or an object made with the Build tool is at a point on the map. */
  private builtAt(p: Point): boolean {
    const scene = this.renderedScene;
    if (!scene || isHex(scene.grid)) return false;
    const { u, v } = this.cellsAt(p);
    return this.build.model.cell(Math.floor(u), Math.floor(v)) !== EMPTY || !!this.build.model.stampAtPoint(u, v, 0);
  }

  /** Whether an object made with the Build tool is drawn at a point on the scene, as Build › Select would find it. */
  private builtObjectAt(p: Point): boolean {
    const scene = this.renderedScene;
    if (!scene || isHex(scene.grid)) return false;
    return !!this.selectHit(p, true).obj;
  }

  private fogDown(pointerId: number, world: Point): void {
    const scene = this.renderedScene!;
    const o = this.room.state.fogOpts;
    const color = o.mode === "reveal" ? "#7cffb2" : "#ffb27c";
    if (o.shape === "poly") {
      this.gesture = { kind: "tap", pointerId, start: this.toScreen(world), world, action: "poly" };
      return;
    }
    if (o.shape === "rect") {
      const start = o.snap ? snapToVertex(world, scene.grid) : world;
      const node = new Konva.Rect({
        x: start.x,
        y: start.y,
        width: 0,
        height: 0,
        fill: hexToRgba(color, 0.18),
        stroke: color,
        strokeWidth: 2,
        strokeScaleEnabled: false,
        dash: [6, 4],
      });
      this.previewGroup.add(node);
      this.gesture = { kind: "fog-rect", pointerId, start, end: start, node };
      return;
    }
    if (o.shape === "brush") {
      const width = round2(Math.max(1, o.brush * scene.grid.size));
      const node = new Konva.Line({
        points: [world.x, world.y, world.x + 0.01, world.y],
        stroke: hexToRgba(color, 0.4),
        strokeWidth: width,
        lineCap: "round",
        lineJoin: "round",
      });
      this.previewGroup.add(node);
      this.uiLayer.batchDraw();
      this.gesture = { kind: "fog-paint", pointerId, points: [world.x, world.y], pieces: [], width, node };
      return;
    }
    const node = new Konva.Line({
      points: [world.x, world.y],
      closed: true,
      fill: hexToRgba(color, 0.18),
      stroke: color,
      strokeWidth: 2,
      strokeScaleEnabled: false,
    });
    this.previewGroup.add(node);
    this.gesture = { kind: "fog-lasso", pointerId, points: [world.x, world.y], node };
  }

  // ---------------------------------------------------------------- building

  /** Which kind of floor the brush and shapes paint: a building's, or terrain. */
  private paintMode(): "building" | "terrain" {
    return this.room.state.buildOpts.mode === "terrain" ? "terrain" : "building";
  }

  private buildDown(pointerId: number, pos: Point, world: Point, e: PointerEvent): void {
    const scene = this.renderedScene!;
    if (isHex(scene.grid)) {
      this.room.toast(HEX_TOAST, "error");
      return;
    }
    const o = this.room.state.buildOpts;
    // Alt reverses what the tool does, as in Dungeondraft: cut out, erase, take away.
    const alt = e.altKey;
    switch (o.mode) {
      case "building":
      case "terrain": {
        const shape = o.shape[o.mode];
        this.build.beginDraft();
        // Erasing terrain takes only the ground, never the walls, doors or objects beside it.
        if (o.mode === "terrain") this.build.model.draft!.groundOnly = true;
        if (shape === "brush") {
          this.gesture = { kind: "build-paint", pointerId, last: world, erase: alt };
          this.paintBrush(world, world, alt);
        } else {
          const cell = cellAt(world.x, world.y, scene.grid);
          const circle = shape === "circle";
          this.gesture = { kind: "build-rect", pointerId, start: cell, end: cell, erase: alt, circle };
          this.paintArea(cell, cell, alt, circle);
        }
        this.setHover(null);
        this.bgLayer.batchDraw();
        return;
      }
      case "walls": {
        if (this.wallPath) {
          // Placing corners: a click adds one, and a drag moves the map.
          this.gesture = { kind: "tap", pointerId, start: pos, world, action: "wallpoint" };
          return;
        }
        const v0 = this.nearestVertex(world);
        const last = this.lastWallClick;
        if (e.pointerType === "mouse" && last && performance.now() - last.at < 500 && last.c === v0.c && last.r === v0.r) {
          // The second click of the double-click that just finished the walls: nothing more.
          return;
        }
        this.build.beginDraft();
        const v = this.nearestVertex(world);
        const mode = alt ? "remove" : o.wallMode;
        this.gesture = { kind: "build-wall", pointerId, vertex: v, start: v, moved: false, mode, mouse: e.pointerType === "mouse" };
        this.setHover(null);
        return;
      }
      case "doors":
        this.gesture = { kind: "tap", pointerId, start: pos, world, action: "door", alt };
        return;
      case "stamps": {
        // With a mouse, dragging an object moves it, as Dungeondraft's Object tool does
        // (otherwise a drag moves the map). A click always places a new one.
        const mouse = e.pointerType === "mouse";
        const { u, v } = this.cellsAt(world);
        if (o.stampMode === "remove" || (alt && !this.altScaled)) {
          // Erasing: a click takes the object drawn on top there, a drag every object it passes over.
          const pad = mouse ? 0 : Math.min(0.5, 12 / (this.cam.scale * scene.grid.size));
          const hit = this.build.model.stampAtPoint(u, v, pad);
          const refs = hit ? [refOf(hit)] : [];
          this.gesture = { kind: "build-erase-objects", pointerId, refs, start: pos, moved: false, last: world, pad };
          this.build.hideStamps(refs);
          this.setHover(null);
          this.bgLayer.batchDraw();
          return;
        }
        if (o.stampMode === "scatter") {
          this.newBurst();
          const g: Extract<Gesture, { kind: "build-scatter" }> = {
            kind: "build-scatter",
            pointerId,
            last: null,
            start: pos,
            key: `scatter|${this.burstKey()}`,
            applied: false,
            full: false,
          };
          this.gesture = g;
          if (mouse) this.scatterAlong(g, world);
          return;
        }
        const grab = mouse && !alt ? (this.build.model.stampAtPoint(u, v, 0) ?? undefined) : undefined;
        this.gesture = { kind: "tap", pointerId, start: pos, world, action: "stamp", grab };
        return;
      }
      case "select": {
        const mouse = e.pointerType === "mouse";
        const under = this.selectHit(world, mouse).under;
        this.gesture = {
          kind: "build-select",
          pointerId,
          start: pos,
          startWorld: world,
          shift: mouse && this.shiftHeld(e),
          mouse,
          grab: under.some((h) => this.buildSel.objects.some((r) => sameRef(r, h))),
        };
        this.setHover(this.hover);
        return;
      }
    }
  }

  /** The Build tool's brush size, in squares. */
  private brushCells(): number {
    return Math.max(1, Math.min(5, Math.round(this.room.state.buildOpts.brush)));
  }

  /** The top-left cell of an n x n brush centred on a point (on a cell for odd n, a grid corner for even). */
  private brushAt(p: Point, n: number): Cell {
    const g = this.renderedScene!.grid;
    const u = (p.x - g.offsetX) / g.size;
    const v = (p.y - g.offsetY) / g.size;
    return n % 2
      ? { col: Math.floor(u) - (n - 1) / 2, row: Math.floor(v) - (n - 1) / 2 }
      : { col: Math.round(u) - n / 2, row: Math.round(v) - n / 2 };
  }

  /**
   * Where an n x n object goes when placed at a point: centred on it (on whole squares, or
   * with Snap to squares off to a sixteenth of a square), and inside the scene.
   */
  private stampAnchor(p: Point, n: number): Cell {
    const scene = this.renderedScene!;
    const g = scene.grid;
    const all = sceneAreaCells(scene, g);
    const snap = this.room.objectSnaps() ? Math.round : snapPos;
    const col = snap((p.x - g.offsetX) / g.size - n / 2);
    const row = snap((p.y - g.offsetY) / g.size - n / 2);
    return {
      col: Math.max(all.c0, Math.min(all.c1 - n + 1, col)),
      row: Math.max(all.r0, Math.min(all.r1 - n + 1, row)),
    };
  }

  /** The cells a scene covers: objects are kept within them. */
  private sceneBounds(scene: Scene): CellBounds {
    return sceneAreaCells(scene, scene.grid);
  }

  /** What the brush and shapes paint in the current mode: a floor, or "." to erase. */
  private paintChar(erase: boolean): string {
    const o = this.room.state.buildOpts;
    const mode = this.paintMode();
    const floor = o.floor[mode];
    if (erase || floor === "erase") return EMPTY;
    const walls = wallsFor(this.renderedScene!, o.walls);
    const texture = textureChoice(floor);
    if (texture) return paintCode(textureFloor(texture, mode, walls), texture);
    return mode === "terrain" ? floor : floorChar(floor as FloorId, walls);
  }

  /**
   * Whether a stroke may change a cell. Terrain goes under buildings, as in Dungeondraft,
   * so it never paints over a room's floor; erasing takes only what the mode paints.
   */
  private mayPaint(col: number, row: number, ch: string): boolean {
    const cur = this.build.model.storedCell(col, row);
    if (this.paintMode() === "terrain") return ch === EMPTY ? isTerrainFloor(cur) : !isBuildingFloor(cur);
    return ch === EMPTY ? isBuildingFloor(cur) : true;
  }

  /** Paints the brush all along a line, so a fast drag leaves no gaps. */
  private paintBrush(from: Point, to: Point, erase: boolean): void {
    const scene = this.renderedScene!;
    const g = scene.grid;
    const all = sceneAreaCells(scene, g);
    const ch = this.paintChar(erase);
    const n = this.brushCells();
    const steps = Math.max(1, Math.ceil((Math.hypot(to.x - from.x, to.y - from.y) / g.size) * 2));
    for (let i = 0; i <= steps; i++) {
      const at = this.brushAt({ x: from.x + ((to.x - from.x) * i) / steps, y: from.y + ((to.y - from.y) * i) / steps }, n);
      for (let dr = 0; dr < n; dr++) {
        for (let dc = 0; dc < n; dc++) {
          const col = at.col + dc;
          const row = at.row + dr;
          if (col < all.c0 || col > all.c1 || row < all.r0 || row > all.r1) continue;
          if (this.mayPaint(col, row, ch)) this.build.draftCell(col, row, ch);
        }
      }
    }
  }

  /** A rectangle from one cell to another, or the oval inside it. */
  private paintArea(a: Cell, b: Cell, erase: boolean, circle: boolean): void {
    const scene = this.renderedScene!;
    const all = sceneAreaCells(scene, scene.grid);
    const ch = this.paintChar(erase);
    this.build.clearDraftCells();
    const c0 = Math.min(a.col, b.col);
    const c1 = Math.max(a.col, b.col);
    const r0 = Math.min(a.row, b.row);
    const r1 = Math.max(a.row, b.row);
    // The oval's centre and radii, in cells: a square's worth of cells whose centres are inside it.
    const cx = (c0 + c1 + 1) / 2;
    const cy = (r0 + r1 + 1) / 2;
    const rx = (c1 - c0 + 1) / 2;
    const ry = (r1 - r0 + 1) / 2;
    for (let row = Math.max(all.r0, r0); row <= Math.min(all.r1, r1); row++) {
      for (let col = Math.max(all.c0, c0); col <= Math.min(all.c1, c1); col++) {
        if (circle) {
          const dx = (col + 0.5 - cx) / rx;
          const dy = (row + 0.5 - cy) / ry;
          if (dx * dx + dy * dy > 1) continue;
        }
        if (this.mayPaint(col, row, ch)) this.build.draftCell(col, row, ch);
      }
    }
  }

  private nearestVertex(p: Point): { c: number; r: number } {
    const g = this.renderedScene!.grid;
    return { c: Math.round((p.x - g.offsetX) / g.size), r: Math.round((p.y - g.offsetY) / g.size) };
  }

  /** The grid line segment (a cell's top or left edge) nearest a point. */
  private nearestEdge(p: Point): { col: number; row: number; side: Side } {
    const g = this.renderedScene!.grid;
    const u = (p.x - g.offsetX) / g.size;
    const v = (p.y - g.offsetY) / g.size;
    return Math.abs(v - Math.round(v)) <= Math.abs(u - Math.round(u))
      ? { col: Math.floor(u), row: Math.round(v), side: "t" }
      : { col: Math.round(u), row: Math.floor(v), side: "l" };
  }

  /**
   * The grid line a Doors click means: of the nearest across and the nearest down, the
   * one with a wall or door on it (within half a square), so a door lands in the wall
   * (Dungeondraft's portals snap to walls). Otherwise simply the nearest line.
   */
  private nearestWallEdge(p: Point): { col: number; row: number; side: Side } {
    const g = this.renderedScene!.grid;
    const u = (p.x - g.offsetX) / g.size;
    const v = (p.y - g.offsetY) / g.size;
    const across = { col: Math.floor(u), row: Math.round(v), side: "t" as Side, d: Math.abs(v - Math.round(v)) };
    const down = { col: Math.round(u), row: Math.floor(v), side: "l" as Side, d: Math.abs(u - Math.round(u)) };
    const m = this.build.model;
    const walled = (e: typeof across) => m.state(e.col, e.row, e.side) !== 0 || m.edge(e.col, e.row, e.side) === "o";
    const a = walled(across);
    const b = walled(down);
    // The line with a wall wins only when it's about as near as the bare one: across a
    // one-square corridor, the bare line between its walls is still easy to pick.
    const nearest = across.d <= down.d ? across : down;
    const wall = a !== b ? (a ? across : down) : null;
    const bare = wall === across ? down : across;
    const pick = wall && wall.d <= bare.d + 0.2 ? wall : nearest;
    return { col: pick.col, row: pick.row, side: pick.side };
  }

  /** Whether an edge is on the scene: inside it, or along its border. */
  private edgeOnScene(col: number, row: number, side: Side): boolean {
    const scene = this.renderedScene!;
    const all = sceneAreaCells(scene, scene.grid);
    return side === "t"
      ? col >= all.c0 && col <= all.c1 && row >= all.r0 && row <= all.r1 + 1
      : row >= all.r0 && row <= all.r1 && col >= all.c0 && col <= all.c1 + 1;
  }

  /** The grid lines from one corner to another in a straight line, as walls to draw. */
  private edgesBetween(from: { c: number; r: number }, to: { c: number; r: number }): [number, number, Side][] {
    const out: [number, number, Side][] = [];
    let { c, r } = from;
    for (let guard = 0; guard < 10_000 && (c !== to.c || r !== to.r); guard++) {
      const dx = to.c - c;
      const dy = to.r - r;
      if (Math.abs(dx) >= Math.abs(dy)) {
        const s = Math.sign(dx);
        const col = s > 0 ? c : c - 1;
        if (this.edgeOnScene(col, r, "t")) out.push([col, r, "t"]);
        c += s;
      } else {
        const s = Math.sign(dy);
        const row = s > 0 ? r : r - 1;
        if (this.edgeOnScene(c, row, "l")) out.push([c, row, "l"]);
        r += s;
      }
    }
    return out;
  }

  /** Follows the pointer from grid corner to grid corner, marking each grid line passed. */
  private wallMove(g: Extract<Gesture, { kind: "build-wall" }>, world: Point): void {
    const target = this.nearestVertex(world);
    if (target.c === g.vertex.c && target.r === g.vertex.r) return;
    for (const [col, row, side] of this.edgesBetween(g.vertex, target)) this.build.draftWall(col, row, side, g.mode);
    g.vertex = target;
    g.moved = true;
    this.bgLayer.batchDraw();
  }

  /** Starts walls drawn corner by corner with a mouse, as with Dungeondraft's Wall tool. */
  private startWallPath(v: { c: number; r: number }, mode: WallDraw): void {
    this.wallPath = { corners: [v], steps: [], mode };
    this.uiLayer.batchDraw();
  }

  /** The corner the next click adds: straight across or down from the last one. */
  private nextCorner(world: Point): { c: number; r: number } {
    const path = this.wallPath!;
    const last = path.corners[path.corners.length - 1];
    const v = this.nearestVertex(world);
    return Math.abs(v.c - last.c) >= Math.abs(v.r - last.r) ? { c: v.c, r: last.r } : { c: last.c, r: v.r };
  }

  private wallPointClick(world: Point): void {
    const path = this.wallPath;
    if (!path) return;
    const raw = this.nearestVertex(world);
    const prev = this.lastWallClick;
    this.lastWallClick = { at: performance.now(), c: raw.c, r: raw.r };
    if (prev && this.lastWallClick.at - prev.at < 500 && prev.c === raw.c && prev.r === raw.r && path.steps.length) {
      // A double-click: its first click placed the corner, the second finishes.
      this.finishWallPath();
      return;
    }
    const last = path.corners[path.corners.length - 1];
    const next = this.nextCorner(world);
    if (next.c === last.c && next.r === last.r) {
      // The last corner again (a double-click): done.
      this.finishWallPath();
      return;
    }
    const steps = this.edgesBetween(last, next);
    for (const [col, row, side] of steps) this.build.draftWall(col, row, side, path.mode);
    path.steps.push(steps);
    path.corners.push(next);
    const first = path.corners[0];
    if (path.corners.length > 2 && next.c === first.c && next.r === first.r) {
      // Back at the first corner: the loop is closed.
      this.finishWallPath();
      return;
    }
    this.bgLayer.batchDraw();
    this.uiLayer.batchDraw();
  }

  /** Double-click, right-click or Enter: the walls placed so far become one change (one undo). */
  private finishWallPath(): void {
    if (!this.wallPath) return;
    this.wallPath = null;
    this.commitBuild();
    this.uiLayer.batchDraw();
  }

  private cancelWallPath(): void {
    if (!this.wallPath) return;
    this.wallPath = null;
    this.build.endDraft();
    this.bgLayer.batchDraw();
    this.uiLayer.batchDraw();
  }

  /** Backspace while placing corners: takes the last one back. */
  private undoWallCorner(): void {
    const path = this.wallPath;
    if (!path) return;
    if (!path.steps.length) {
      this.cancelWallPath();
      return;
    }
    path.steps.pop();
    path.corners.pop();
    this.build.clearDraftWalls();
    for (const steps of path.steps) for (const [col, row, side] of steps) this.build.draftWall(col, row, side, path.mode);
    this.bgLayer.batchDraw();
    this.uiLayer.batchDraw();
  }

  /**
   * Sends a build change, and shows the result at once (with no frame of the old build in
   * between). With a burst's key (see newBurst), it folds into the undo step before it
   * when that's from the same burst; without one it's a step of its own, and ends the burst.
   */
  private applyBuild(edit: BuildEdit, coalesce?: string, held = false): void {
    const scene = this.renderedScene;
    if (!scene) return;
    const before = this.room.state.items;
    const ops = edit.ops();
    this.room.changeWith(ops, scene.id, buildUndo(before, scene.id, ops, edit.pairs()), coalesce, held);
    this.build.update(sceneTerrain(this.room.state.items, scene.id));
    this.build.endDraft();
    this.bgLayer.batchDraw();
    if (coalesce === undefined) this.newBurst();
  }

  /** Ends a burst of turning, sizing or nudging: the next such step is an undo step of its own. */
  private newBurst(): void {
    this.burst++;
  }

  private burstKey(): string {
    return `b${this.burst}`;
  }

  /** Turns the draft (painted floor, drawn walls) into a change, applied to the build as it is now. */
  private commitBuild(): void {
    const scene = this.renderedScene;
    const d = this.build.model.draft;
    if (!scene || !d) {
      this.build.endDraft();
      this.bgLayer.batchDraw();
      return;
    }
    // What's built now keeps the look picked now (Build > Walls), whatever's picked later.
    const look = sceneWallType(scene);
    const edit = new BuildEdit(this.room.state.items, scene.id, look);
    for (const [k, code] of d.cells) {
      if (code === EMPTY && !d.groundOnly) edit.erase(keyCol(k), keyRow(k));
      else edit.setCell(keyCol(k), keyRow(k), code[0], code.slice(2));
    }
    for (const [k, mode] of d.walls) {
      const { col, row, side } = edgeOf(k);
      if (mode === "repaint") repaintWall(edit, col, row, side, look);
      else setWall(edit, col, row, side, mode);
    }
    this.applyBuild(edit);
  }

  /** Doors: a click on a wall makes the chosen style there; with Alt, the plain wall again. */
  private doorTap(world: Point, alt: boolean): void {
    const scene = this.renderedScene;
    if (!scene) return;
    const { col, row, side } = this.nearestWallEdge(world);
    if (!this.edgeOnScene(col, row, side)) return;
    const edit = new BuildEdit(this.room.state.items, scene.id, sceneWallType(scene));
    setPortal(edit, col, row, side, alt ? "wall" : this.room.state.buildOpts.doorStyle);
    this.applyBuild(edit);
  }

  /** What the scatter brush puts down: the picked object, or with Mix its whole group in the picker ("Leafy trees"). */
  private scatterIds(): readonly StampId[] {
    const o = this.room.state.buildOpts;
    return (o.scatter.mix && foldOf(o.stamp)?.ids) || [o.stamp];
  }

  /**
   * Objects › Scatter: dabs of the brush from the last dab to this point, a quarter of the
   * brush apart, each applied at once into the drag's one undo step.
   */
  private scatterAlong(g: Extract<Gesture, { kind: "build-scatter" }>, world: Point): void {
    const scene = this.renderedScene;
    if (!scene) return;
    const o = this.room.state.buildOpts;
    const brush = o.scatter.brush;
    const b = this.cellsAt(world);
    const a = g.last ? this.cellsAt(g.last) : null;
    const gap = a ? Math.hypot(b.u - a.u, b.v - a.v) : 0;
    // The first dab, then one each quarter of the brush the pointer moves.
    if (a && gap < brush / 4) return;
    g.last = world;
    const steps = a ? Math.min(40, Math.floor(gap / (brush / 4))) : 1;
    const all = sceneAreaCells(scene, scene.grid);
    const inside = (c: CellBounds) => c.c0 >= all.c0 && c.r0 >= all.r0 && c.c1 <= all.c1 && c.r1 <= all.r1;
    const spec = { ids: this.scatterIds(), brush, density: o.scatter.density };
    const edit = new BuildEdit(this.room.state.items, scene.id);
    // What this move has added so far counts for its next dabs, before it's applied.
    const pending: Placed[] = [];
    const near = (x: number, y: number, r: number) => [...this.build.model.placedNear(x, y, r), ...pending];
    for (let i = 1; i <= steps; i++) {
      const u = a ? a.u + ((b.u - a.u) * i) / steps : b.u;
      const v = a ? a.v + ((b.v - a.v) * i) / steps : b.v;
      for (const p of scatterDab(spec, u, v, near, inside)) {
        const r = edit.addPlaced(p);
        if (r.ok) pending.push(p);
        else if (r.reason === "full") g.full = true;
      }
    }
    if (!pending.length) return;
    this.applyBuild(edit, g.key, true);
    g.applied = true;
  }

  /**
   * Objects › Erase: every object under the drag from its last point to this one is hidden,
   * to be taken away when it's let go. A sample every quarter of a square, so a quick drag
   * doesn't jump over a small object.
   */
  private eraseObjectsAlong(g: Extract<Gesture, { kind: "build-erase-objects" }>, world: Point): void {
    const a = this.cellsAt(g.last);
    const b = this.cellsAt(world);
    g.last = world;
    const n = Math.min(400, Math.max(1, Math.ceil(Math.hypot(b.u - a.u, b.v - a.v) / 0.25)));
    let added = false;
    for (let i = 1; i <= n; i++) {
      const u = a.u + ((b.u - a.u) * i) / n;
      const v = a.v + ((b.v - a.v) * i) / n;
      for (const hit of this.build.model.stampsAtPoint(u, v, g.pad)) {
        if (g.refs.some((r) => sameRef(r, hit))) continue;
        g.refs.push(refOf(hit));
        added = true;
      }
    }
    if (!added) return;
    this.build.hideStamps(g.refs);
    this.bgLayer.batchDraw();
  }

  /** Takes away the objects an erasing drag (or click) picked out, as one undo step. */
  private eraseObjects(refs: StampRef[]): void {
    const scene = this.renderedScene;
    if (scene && refs.length) {
      const edit = new BuildEdit(this.room.state.items, scene.id);
      if (edit.removeRefs(refs)) this.applyBuild(edit);
    }
    // Shown again only now, with them gone: no frame shows them back for a moment.
    this.build.hideStamps([]);
    this.bgLayer.batchDraw();
  }

  /**
   * Objects: a click places the next object, even on top of another (a chair at a table).
   * (Erasing them is a drag of its own: see eraseObjectsAlong.)
   */
  private stampTap(world: Point): void {
    const scene = this.renderedScene;
    if (!scene) return;
    const o = this.room.state.buildOpts;
    const edit = new BuildEdit(this.room.state.items, scene.id);
    const r = edit.addPlaced({ id: o.stamp, ...this.stampAnchor(world, stampBlock(o.stampSize)), deg: o.stampDeg, size: o.stampSize });
    if (!r.ok) {
      this.room.toast(r.reason === "same" ? BUILD_TOASTS.samePlace : BUILD_TOASTS.full, "error");
      return;
    }
    this.applyBuild(edit);
  }

  /**
   * Right-click while building: turns the next object a quarter turn, or in Select the
   * selection (or the object under the pointer, which is then selected); or finishes walls.
   */
  private buildRightClick(world: Point): void {
    const scene = this.renderedScene;
    if (!scene) return;
    if (this.wallPath) {
      this.finishWallPath();
      return;
    }
    const o = this.room.state.buildOpts;
    if (o.mode === "stamps") {
      this.room.store.set({ buildOpts: { ...o, stampDeg: snapDeg(o.stampDeg + 90) } });
      return;
    }
    if (o.mode !== "select" || isHex(scene.grid)) return;
    const hit = this.selectHit(world, true);
    const selected = hit.under.some((h) => this.buildSel.objects.some((r) => sameRef(r, h)));
    if (hit.obj && !selected) this.setBuildSel([refOf(hit.obj)], []);
    else if (!this.buildSel.objects.length) return;
    // A step of its own (a right-click is a pointer down, which starts a new burst anyway).
    this.turnSelection(90);
  }

  // ---------------------------------------------------------------- Build › Select

  /** Selects these objects and doors (as they're found now), and shows it. */
  private setBuildSel(objects: StampRef[], doors: DoorRef[]): void {
    // Changed while a press in Select is held (the wheel turned it, say): letting go isn't a click.
    const g = this.gesture;
    if (g.kind === "build-select") g.changed = true;
    const r = this.build.model.resolve(objects);
    this.buildSel = { objects: r.refs, doors };
    this.selPlaced = r.hits.map((h) => placedOf(h.cx, h.cy, h.stamp));
    this.publishBuildSel();
    this.showSelection();
  }

  /** Redraws the selection, and what a click at the mouse would select now. */
  private showSelection(): void {
    const s = this.room.state;
    if (s.tool === "build" && s.buildOpts.mode === "select") this.updateSelectHover();
    this.refreshOverlay(true);
  }

  /** Tells the bars what's selected (only when that changes, so a sync doesn't lead to another). */
  private publishBuildSel(): void {
    const cur = this.room.state.buildSel;
    const next = {
      objects: this.buildSel.objects.length,
      doors: this.buildSel.doors.length,
      windows: this.buildSel.doors.filter((d) => this.build.model.doorStyle(d) === "window").length,
      canGrow: canResize(this.selPlaced, 1),
      canShrink: canResize(this.selPlaced, -1),
    };
    if (next.objects !== cur.objects || next.doors !== cur.doors || next.windows !== cur.windows || next.canGrow !== cur.canGrow || next.canShrink !== cur.canShrink) {
      this.room.store.set({ buildSel: next });
    }
  }

  /**
   * The build has changed (another tab, an undo): finds the selected objects and doors
   * again, dropping any that have gone, and the same for objects being dragged (if none
   * are left, the drag just stops).
   */
  private resolveBuildSel(): void {
    const g = this.gesture;
    const m = this.build.model;
    if (g.kind === "build-move-sel") {
      const r = m.resolve(g.refs);
      if (!r.refs.length) this.cancelGesture();
      else {
        g.refs = r.refs;
        g.orig = r.hits.map((h) => placedOf(h.cx, h.cy, h.stamp));
      }
    }
    const { objects, doors } = this.buildSel;
    if (!objects.length && !doors.length) return;
    const r = m.resolve(objects);
    this.buildSel = { objects: r.refs, doors: doors.filter((d) => m.doorStyle(d) !== null) };
    this.selPlaced = r.hits.map((h) => placedOf(h.cx, h.cy, h.stamp));
    this.publishBuildSel();
    this.showSelection();
  }

  /** Selects nothing (Escape, undo and redo, the bar's deselect button). */
  clearBuildSelection(): void {
    const g = this.gesture;
    if (g.kind === "build-select" || g.kind === "build-box" || (g.kind === "build-move-sel" && g.select)) this.cancelGesture();
    this.newBurst();
    if (this.buildSel.objects.length || this.buildSel.doors.length) this.setBuildSel([], []);
  }

  /**
   * The selected objects as they are now, with what they need to be changed: the scene,
   * its cells, and each object found again. Null with none selected (or none left).
   */
  private selContext(): { scene: Scene; bounds: CellBounds; refs: StampRef[]; hits: StampHit[]; cur: Placed[] } | null {
    const scene = this.renderedScene;
    // (Not while they are being dragged: the drop places them.)
    if (!scene || isHex(scene.grid) || !this.buildSel.objects.length || this.gesture.kind === "build-move-sel") return null;
    // The build as it is this moment, not as the last frame drew it.
    if (this.build.update(sceneTerrain(this.room.state.items, scene.id))) {
      this.resolveBuildSel();
      this.bgLayer.batchDraw();
    }
    const r = this.build.model.resolve(this.buildSel.objects);
    if (!r.refs.length) return null;
    const cur = r.hits.map((h) => placedOf(h.cx, h.cy, h.stamp));
    return { scene, bounds: this.sceneBounds(scene), refs: r.refs, hits: r.hits, cur };
  }

  /** Moves, turns or sizes objects (refs[k] becomes next[k]) and selects them as they end up. */
  private placeSelection(scene: Scene, refs: StampRef[], next: Placed[], coalesce?: string): EditResult {
    const edit = new BuildEdit(this.room.state.items, scene.id);
    const r = edit.place(refs, next);
    if (!r.ok) {
      if (r.reason === "full") this.room.toast(BUILD_TOASTS.full, "error");
      return r;
    }
    this.applyBuild(edit, coalesce);
    this.setBuildSel(r.refs, this.buildSel.doors);
    return r;
  }

  /**
   * Turns the selection as a whole, delta degrees clockwise (see turnGroup). While the
   * selection is exactly what the last turn left, it turns on from the same starting point.
   */
  private turnSelection(delta: number, coalesce?: string): void {
    const ctx = this.selContext();
    if (!ctx) return;
    const keys = keysOf(ctx.refs);
    const from = this.turnBase?.keys === keys ? this.turnBase : { base: ctx.cur, deg: 0, keys };
    const deg = (((from.deg + delta) % 360) + 360) % 360;
    // Off the grid, or with Snap to squares off, they turn exactly about their middle.
    const free = !this.room.objectSnaps() || from.base.some((p) => !onGrid(p));
    const r = this.placeSelection(ctx.scene, ctx.refs, turnGroup(from.base, deg, ctx.bounds, free), coalesce);
    if (r.ok) this.turnBase = { base: from.base, deg, keys: keysOf(r.refs) };
  }

  /**
   * Makes each selected object bigger or smaller by dSize squares, where it stands. When the
   * selection is exactly something sizing left (even after selecting others meanwhile, or an
   * undo), it's sized about where it stood when sizing began, so bigger then smaller at the
   * scene's edge puts it back where it was.
   */
  private sizeSelection(dSize: number, coalesce?: string): void {
    const ctx = this.selContext();
    if (!ctx || !canResize(ctx.cur, dSize > 0 ? 1 : -1)) return;
    const base = this.sizeBases.get(keysOf(ctx.refs)) ?? ctx.cur;
    const next = sizeGroup(ctx.cur, dSize, ctx.bounds, base);
    if (next.every((q, k) => samePlaced(q, ctx.cur[k]))) return;
    const r = this.placeSelection(ctx.scene, ctx.refs, next, coalesce);
    if (!r.ok) return;
    // A few hundred at most: the oldest go first.
    if (this.sizeBases.size >= 256) this.sizeBases.delete(this.sizeBases.keys().next().value!);
    this.sizeBases.set(keysOf(r.refs), base);
  }

  /** The arrow keys: moves the selected objects together, kept on the scene. */
  private nudgeBuild(dCol: number, dRow: number): void {
    const ctx = this.selContext();
    if (!ctx) return;
    const d = clampShift(ctx.cur, dCol, dRow, ctx.bounds);
    if (!d.dCol && !d.dRow) return;
    this.placeSelection(ctx.scene, ctx.refs, shiftGroup(ctx.cur, d.dCol, d.dRow, ctx.bounds), this.burstKey());
  }

  /** Delete: takes away the selected objects and doors, in one step. */
  private deleteBuildSel(): void {
    const scene = this.renderedScene;
    const { objects, doors } = this.buildSel;
    if (!scene || (!objects.length && !doors.length) || this.gesture.kind === "build-move-sel") return;
    const edit = new BuildEdit(this.room.state.items, scene.id);
    edit.removeRefs(objects);
    edit.removeDoors(doors);
    this.applyBuild(edit);
    this.setBuildSel([], []);
  }

  /** Duplicate: copies of the selected objects a square away (the first side with room), selected instead. */
  private duplicateBuild(): void {
    const ctx = this.selContext();
    if (!ctx) return;
    const cur = inDrawingOrder(ctx.hits).map((h) => placedOf(h.cx, h.cy, h.stamp));
    let full = false;
    for (const o of DUPLICATE_OFFSETS) {
      const copies = cur.map((q) => ({ ...q, col: q.col + o.dCol, row: q.row + o.dRow }));
      if (!groupFits(copies, ctx.bounds)) continue;
      const edit = new BuildEdit(this.room.state.items, ctx.scene.id);
      const r = edit.addGroup(copies);
      if (!r.ok) {
        full ||= r.reason === "full";
        continue;
      }
      this.applyBuild(edit);
      this.setBuildSel(r.refs, []);
      return;
    }
    this.room.toast(full ? BUILD_TOASTS.full : BUILD_TOASTS.noRoom, "error");
  }

  /** The selected objects to copy, in the order they're drawn (so stacks paste the same way up). */
  private copyList(): Placed[] | null {
    const ctx = this.selContext();
    if (!ctx) return null;
    return inDrawingOrder(ctx.hits).map((h) => placedOf(h.cx, h.cy, h.stamp));
  }

  /**
   * Copy: keeps the selected objects in this tab, and puts them on the system clipboard as
   * text, so they can be pasted in another scene, tab or room.
   */
  private copyObjects(): void {
    const ps = this.copyList();
    if (!ps) return;
    if (ps.length > CLIPBOARD_MAX) {
      this.room.toast(BUILD_TOASTS.tooMany, "error");
      return;
    }
    this.clip = ps;
    if (!this.room.state.buildClip) this.room.store.set({ buildClip: true });
    try {
      // Done here, in the key press, because Safari doesn't send a copy event with no text selected.
      navigator.clipboard?.writeText(encodeObjects(ps)).catch(() => {});
    } catch {
      // No clipboard: this tab's copy still pastes.
    }
    this.room.toast(BUILD_TOASTS.copied(ps.length));
  }

  /**
   * Paste: objects (copied here, or text copied from Tabletop anywhere) centred on the
   * square under the mouse (with Snap to squares off, on the mouse itself), or the middle
   * of the view; then they're what's selected.
   */
  private pasteObjects(ps: Placed[] | null): void {
    const scene = this.renderedScene;
    if (!scene) return;
    if (isHex(scene.grid)) {
      this.room.toast(HEX_TOAST, "error");
      return;
    }
    if (!ps?.length) {
      this.room.toast(BUILD_TOASTS.nothingToPaste, "error");
      return;
    }
    const at = this.pointerPos ? this.toWorld(this.pointerPos) : this.viewCenter();
    let placed: Placed[] | null;
    if (this.room.objectSnaps()) {
      const cell = cellAt(at.x, at.y, scene.grid);
      placed = placeGroupAt(ps, cell.col, cell.row, this.sceneBounds(scene));
    } else {
      const { u, v } = this.cellsAt(at);
      placed = placeGroupAt(ps, u, v, this.sceneBounds(scene), true);
    }
    if (!placed) {
      this.room.toast(BUILD_TOASTS.tooBig, "error");
      return;
    }
    const edit = new BuildEdit(this.room.state.items, scene.id);
    const r = edit.addGroup(placed);
    if (!r.ok) {
      // (With no mouse, they went to the middle of the view: moving the map moves that.)
      const same = this.pointerPos ? BUILD_TOASTS.samePaste : BUILD_TOASTS.samePasteMiddle;
      this.room.toast(r.reason === "same" ? same : BUILD_TOASTS.full, "error");
      return;
    }
    this.applyBuild(edit);
    this.setBuildSel(r.refs, []);
  }

  /** What Build › Select's bar buttons do (the same as their keys). */
  buildAction(a: BuildAction): void {
    const s = this.room.state;
    if (s.tool !== "build" || s.buildOpts.mode !== "select" || !this.isGm) return;
    // Taps in quick succession make one undo step, as the wheel's turns do.
    const burst = this.burstKey();
    switch (a) {
      case "turnLeft":
        this.turnSelection(-15, burst);
        return;
      case "turnRight":
        this.turnSelection(15, burst);
        return;
      case "turn90":
        this.turnSelection(90);
        return;
      case "smaller":
        this.sizeSelection(-STAMP_SIZE_STEP, burst);
        return;
      case "bigger":
        this.sizeSelection(STAMP_SIZE_STEP, burst);
        return;
      case "duplicate":
        this.duplicateBuild();
        return;
      case "copy":
        this.copyObjects();
        return;
      case "paste":
        this.pasteObjects(this.clip);
        return;
      case "delete":
        this.deleteBuildSel();
        return;
      case "deselect":
        this.clearBuildSelection();
        return;
    }
  }

  /** Starts dragging objects (the selection, or in Objects the one under the pointer) from a point. */
  private startSelMove(pointerId: number, from: Point, world: Point, refs: StampRef[], select: boolean): boolean {
    const scene = this.renderedScene;
    if (!scene) return false;
    const r = this.build.model.resolve(refs);
    if (!r.refs.length) return false;
    const orig = r.hits.map((h) => placedOf(h.cx, h.cy, h.stamp));
    const g: Extract<Gesture, { kind: "build-move-sel" }> = {
      kind: "build-move-sel",
      pointerId,
      grab: this.cellsAt(from),
      free: !this.room.objectSnaps(),
      refs: r.refs,
      orig,
      shift: { dCol: 0, dRow: 0 },
      select,
    };
    this.gesture = g;
    // Not drawn where they are while they're dragged: the overlay draws them where they'd go.
    this.build.hideStamps(r.refs);
    this.moveSelTo(g, world);
    this.bgLayer.batchDraw();
    this.showSelection();
    this.updateCursor();
    return true;
  }

  /**
   * Objects being dragged follow the pointer a square at a time (free: a sixteenth of a
   * square at a time), all together, kept on the scene.
   */
  private moveSelTo(g: Extract<Gesture, { kind: "build-move-sel" }>, world: Point): void {
    const scene = this.renderedScene!;
    const { u, v } = this.cellsAt(world);
    const dCol = g.free ? snapPos(u - g.grab.u) : Math.floor(u) - Math.floor(g.grab.u);
    const dRow = g.free ? snapPos(v - g.grab.v) : Math.floor(v) - Math.floor(g.grab.v);
    const d = clampShift(g.orig, dCol, dRow, this.sceneBounds(scene));
    if (d.dCol === g.shift.dCol && d.dRow === g.shift.dRow) return;
    g.shift = d;
    this.uiLayer.batchDraw();
  }

  /** Lets go of objects being dragged: they move there (one undo step), and stay selected in Select. */
  private dropSel(g: Extract<Gesture, { kind: "build-move-sel" }>): void {
    const scene = this.renderedScene;
    const { dCol, dRow } = g.shift;
    if (scene && (dCol || dRow)) {
      const edit = new BuildEdit(this.room.state.items, scene.id);
      const r = edit.place(g.refs, shiftGroup(g.orig, dCol, dRow, this.sceneBounds(scene)));
      if (r.ok) {
        this.applyBuild(edit);
        if (g.select) this.setBuildSel(r.refs, this.buildSel.doors);
      } else if (r.reason === "full") {
        this.room.toast(BUILD_TOASTS.full, "error");
      }
    }
    // Shown again only now, with the move applied: no frame shows them twice, or not at all.
    this.build.hideStamps([]);
    this.bgLayer.batchDraw();
    this.showSelection();
  }

  /** Starts a box selecting the objects whose middles are in it. */
  private startBox(pointerId: number, from: Point, world: Point, additive: boolean): void {
    const node = new Konva.Rect({
      x: from.x,
      y: from.y,
      width: 0,
      height: 0,
      stroke: SELECT_COLOR,
      strokeWidth: 1.5,
      strokeScaleEnabled: false,
      dash: [6, 4],
      fill: "rgba(79, 209, 255, 0.08)",
    });
    this.previewGroup.add(node);
    const g: Extract<Gesture, { kind: "build-box" }> = { kind: "build-box", pointerId, start: from, end: from, additive, node };
    this.gesture = g;
    this.boxTo(g, world);
    this.showSelection();
    this.updateCursor();
  }

  private boxTo(g: Extract<Gesture, { kind: "build-box" }>, world: Point): void {
    g.end = world;
    g.node.setAttrs({
      x: Math.min(g.start.x, world.x),
      y: Math.min(g.start.y, world.y),
      width: Math.abs(world.x - g.start.x),
      height: Math.abs(world.y - g.start.y),
    });
    this.uiLayer.batchDraw();
  }

  /** Lets go of a box: selects the objects whose middles are in it, and on the scene (adding with Shift). */
  private dropBox(g: Extract<Gesture, { kind: "build-box" }>, additive: boolean): void {
    g.node.destroy();
    this.uiLayer.batchDraw();
    const scene = this.renderedScene;
    if (!scene) return;
    this.newBurst();
    const scale = this.cam.scale;
    if (Math.abs(g.end.x - g.start.x) * scale < DRAG_THRESHOLD && Math.abs(g.end.y - g.start.y) * scale < DRAG_THRESHOLD) {
      // Hardly a box: a click on empty floor.
      if (!additive) this.setBuildSel([], []);
      return;
    }
    const a = this.cellsAt(g.start);
    const b = this.cellsAt(g.end);
    const all = this.sceneBounds(scene);
    const hits = this.build.model.stampsInBox(a.u, a.v, b.u, b.v).filter((h) => onScene(placedOf(h.cx, h.cy, h.stamp), all));
    const picked = hits.map(refOf);
    if (!additive) {
      this.setBuildSel(picked, []);
      return;
    }
    const { objects, doors } = this.buildSel;
    const extra = picked.filter((r) => !objects.some((o) => o.cx === r.cx && o.cy === r.cy && o.i === r.i && o.key === r.key));
    this.setBuildSel([...objects, ...extra], doors);
  }

  /**
   * A click (or tap) in Select: a door or object alone, or with Shift one added or taken
   * away; where a door and objects overlap, clicking the one selected picks the one under
   * it; empty floor selects nothing.
   */
  private selectClick(g: Extract<Gesture, { kind: "build-select" }>): void {
    // What's under the press as things are now (see the gesture).
    const { door, under } = this.selectHit(g.startWorld, g.mouse);
    const { objects, doors } = this.buildSel;
    const toggle = g.shift && g.mouse;
    this.newBurst();
    if (!toggle) {
      const t = this.clickTarget(door, under);
      if (!t) this.setBuildSel([], []);
      else if ("door" in t) this.setBuildSel([], [t.door]);
      else this.setBuildSel([refOf(t.obj)], []);
    } else if (door) {
      const d: DoorRef = { col: door.col, row: door.row, side: door.side };
      const at = doors.findIndex((x) => sameDoor(x, d));
      this.setBuildSel(objects, at >= 0 ? doors.filter((_, k) => k !== at) : [...doors, d]);
    } else if (under.length) {
      const top = under[0];
      const at = objects.findIndex((r) => sameRef(r, top));
      this.setBuildSel(at >= 0 ? objects.filter((_, k) => k !== at) : [...objects, refOf(top)], doors);
    }
  }

  /** On a touch screen, the first time in a page load that Objects or Select is picked: how to use it. */
  private touchHint(mode: "stamps" | "select"): void {
    if (touchHintsShown.has(mode) || typeof matchMedia !== "function" || !matchMedia("(hover: none)").matches) return;
    touchHintsShown.add(mode);
    this.room.toast(TOUCH_HINTS[mode]);
  }

  /** What the mouse wheel can turn here: the next object (Objects), the selection (Select), or nothing. */
  private wheelTarget(): "ghost" | "selection" | null {
    const s = this.room.state;
    const scene = this.renderedScene;
    if (s.tool !== "build" || !this.isGm || !scene || isHex(scene.grid)) return null;
    const o = s.buildOpts;
    if (o.mode === "stamps" && o.stampMode === "place") return "ghost";
    if (o.mode === "select" && this.buildSel.objects.length) return "selection";
    return null;
  }

  /** Wheel steps over objects: turns (15 or 5 degrees a step) or sizes (a quarter square a step, up is bigger). */
  private wheelStep(target: "ghost" | "selection", intent: "turn" | "fine-turn" | "size", steps: number): void {
    const deg = steps * (intent === "turn" ? 15 : 5);
    const dSize = -steps * STAMP_SIZE_STEP;
    if (target === "selection") {
      if (intent === "size") this.sizeSelection(dSize, this.burstKey());
      else this.turnSelection(deg, this.burstKey());
      return;
    }
    const o = this.room.state.buildOpts;
    if (intent === "size") {
      // Alt+click places this one now, rather than removing one (until Alt is let go).
      this.altScaled = true;
      this.room.store.set({ buildOpts: { ...o, stampSize: snapSize(o.stampSize + dSize) } });
    } else {
      this.room.store.set({ buildOpts: { ...o, stampDeg: snapDeg(o.stampDeg + deg) } });
    }
  }

  /** Whether Alt means something here (the Build tool, or a compass this tab may size), so the browser shouldn't have it. */
  private altIsOurs(): boolean {
    const s = this.room.state;
    if (s.tool === "build") return true;
    return s.tool === "select" && s.selection.some((id) => {
      const item = s.items[id];
      return isCompass(item) && this.room.canMoveItem(item);
    });
  }

  /**
   * Move & select, with the pointer over a selected compass this tab may turn: the selected
   * compasses the wheel turns. Otherwise none, and the wheel zooms as usual.
   */
  private wheelCompasses(pos: Point): TokenItem[] {
    const s = this.room.state;
    if (s.tool !== "select" || this.room.display) return [];
    const hit = this.itemAt(pos, this.tokenLayer);
    if (!isCompass(hit) || !s.selection.includes(hit.id) || !this.room.canMoveItem(hit)) return [];
    return s.selection.map((id) => s.items[id]).filter((i): i is TokenItem => isCompass(i) && this.room.canMoveItem(i));
  }

  /**
   * Wheel steps over a selected compass, as over the Build tool's objects: turns of 15 degrees
   * (5 with Z) or, with Alt, a quarter square bigger or smaller (up is bigger). A burst of them
   * is one undo step.
   */
  private wheelCompass(list: TokenItem[], intent: "turn" | "fine-turn" | "size", steps: number): void {
    const patch: ItemPatch[] = [];
    for (const t of list) {
      if (intent === "size") {
        const size = sizeBy(t.size, -steps * COMPASS_SIZE_STEP);
        if (size !== t.size) patch.push({ id: t.id, set: { size } });
      } else {
        patch.push({ id: t.id, set: { rotation: turnBy(t.rotation, steps * (intent === "turn" ? 15 : 5)) } });
      }
    }
    if (patch.length) this.room.change({ patch }, true, `compass|${this.burstKey()}|${list.map((t) => t.id).join()}`);
  }

  private polyClick(world: Point): void {
    const scene = this.renderedScene!;
    const o = this.room.state.fogOpts;
    const p = o.snap ? snapToVertex(world, scene.grid) : world;
    const scale = this.cam.scale;
    if (!this.poly) {
      const color = o.mode === "reveal" ? "#7cffb2" : "#ffb27c";
      const node = new Konva.Line({
        points: [p.x, p.y],
        stroke: color,
        strokeWidth: 2,
        strokeScaleEnabled: false,
        dash: [6, 4],
        fill: hexToRgba(color, 0.15),
        closed: false,
      });
      const start = new Konva.Circle({ x: p.x, y: p.y, radius: 6 / scale, fill: color });
      this.previewGroup.add(node, start);
      this.poly = { points: [p.x, p.y], node, start, mode: o.mode };
    } else {
      const pts = this.poly.points;
      const nearFirst = Math.hypot(p.x - pts[0], p.y - pts[1]) * scale < 12;
      const sameAsLast = Math.hypot(p.x - pts[pts.length - 2], p.y - pts[pts.length - 1]) * scale < 4;
      if ((nearFirst || sameAsLast) && pts.length >= 6) {
        this.finishPoly();
        return;
      }
      if (sameAsLast) return;
      pts.push(p.x, p.y);
    }
    this.updatePolyPreview(world);
  }

  private updatePolyPreview(world: Point): void {
    if (!this.poly || !this.renderedScene) return;
    const o = this.room.state.fogOpts;
    const p = o.snap ? snapToVertex(world, this.renderedScene.grid) : world;
    this.poly.node.points([...this.poly.points, p.x, p.y]);
    this.uiLayer.batchDraw();
  }

  private finishPoly(): void {
    if (!this.poly) return;
    const pts = this.poly.points.slice();
    this.cancelPoly();
    if (pts.length >= 6) this.commitFog("poly", pts);
  }

  private cancelPoly(): void {
    if (!this.poly) return;
    this.poly.node.destroy();
    this.poly.start.destroy();
    this.poly = null;
    this.uiLayer.batchDraw();
  }

  /** All the pieces of one brush stroke, as one undoable change. */
  private commitStrokes(pieces: number[][], width: number): void {
    const s = this.room.state;
    const scene = this.renderedScene;
    if (!scene || !s.me || !pieces.length) return;
    let z = this.room.nextZ(scene.id, "fog");
    const items: FogItem[] = pieces.map((points) => ({
      id: randomId(12),
      sceneId: scene.id,
      kind: "fog",
      z: z++,
      owner: s.me!.userId,
      mode: s.fogOpts.mode,
      shape: "stroke",
      points: points.map(round2),
      width,
    }));
    this.room.change({ upsert: items });
  }

  private commitFog(shape: FogItem["shape"], points: number[], width?: number): void {
    const s = this.room.state;
    const scene = this.renderedScene;
    if (!scene || !s.me) return;
    const item: FogItem = {
      id: randomId(12),
      sceneId: scene.id,
      kind: "fog",
      z: this.room.nextZ(scene.id, "fog"),
      owner: s.me.userId,
      mode: s.fogOpts.mode,
      shape,
      points: points.map(round2),
      ...(shape === "stroke" && width ? { width } : {}),
    };
    this.room.change({ upsert: [item] });
  }

  /** Leaves a spell template on the map as a filled drawing in your colour. */
  private pinTemplate(shape: TemplateShape, a: Point, b: Point): void {
    const s = this.room.state;
    const scene = this.renderedScene;
    if (!scene || !s.me) return;
    if (Math.hypot(b.x - a.x, b.y - a.y) * this.cam.scale < 4) return;
    if (!this.isGm && !s.room?.settings.playersCanDraw) {
      this.room.toast("The GM has turned drawing off, so templates can't be pinned.", "error");
      return;
    }
    const t = templateGeometry(shape, a, b, this.measureGrid(scene));
    const base = {
      id: randomId(12),
      sceneId: scene.id,
      kind: "drawing" as const,
      z: this.room.nextZ(scene.id, "drawing"),
      owner: s.me.userId,
      color: s.me.color,
      width: round2(Math.max(0.5, 2 / this.cam.scale)),
      fill: true,
    };
    const item: DrawingItem = t.circle
      ? {
          ...base,
          shape: "ellipse",
          points: [t.circle.x - t.circle.r, t.circle.y - t.circle.r, t.circle.x + t.circle.r, t.circle.y + t.circle.r].map(round2),
        }
      : { ...base, shape: "poly", points: t.polygon!.map(round2) };
    this.room.change({ upsert: [item] });
  }

  /** A scene's grid as rulers and spell areas go by it: not snapped in a room whose tokens never snap. */
  private measureGrid(scene: Scene): Scene["grid"] {
    return { ...scene.grid, snap: this.room.snaps(scene) };
  }

  private setLocalRuler(a: Point, b: Point, shape: MeasureShape): void {
    const scene = this.renderedScene;
    if (!scene) return;
    const label =
      shape === "ruler"
        ? formatDistance(cellDistance(a, b, scene.grid), scene.grid)
        : templateGeometry(shape, a, b, this.measureGrid(scene)).label;
    this.localRuler = { a, b, label, shape, color: this.room.state.me?.color ?? "#fff", expires: Infinity };
    this.renderRulers();
  }

  /** Moves the brush-size circle to `world` (or hides it). */
  private updateBrushCursor(world: Point | null): void {
    const s = this.room.state;
    const scene = this.renderedScene;
    const show = !!world && !!scene && s.tool === "fog" && s.fogOpts.shape === "brush" && this.isGm;
    if (show) {
      this.brushCursor.setAttrs({
        x: world!.x,
        y: world!.y,
        radius: Math.max(1, (s.fogOpts.brush * scene!.grid.size) / 2),
        stroke: s.fogOpts.mode === "reveal" ? "#7cffb2" : "#ffb27c",
        visible: true,
      });
    } else if (this.brushCursor.visible()) {
      this.brushCursor.visible(false);
    } else {
      return;
    }
    this.uiLayer.batchDraw();
  }

  private onPointerMove = (e: PointerEvent): void => {
    const pos = this.localPos(e);
    const world = this.toWorld(pos);
    // (Alt let go without the page seeing it: an Alt+click removes again.)
    if (e.altKey !== this.altDown || (!e.altKey && this.altScaled)) this.setAlt(e.altKey);
    if (e.pointerType === "mouse") {
      this.pointerPos = pos;
      this.updateBrushCursor(world);
      if (this.room.state.tool === "build") this.setHover(world);
      if (this.room.state.tool === "spell") {
        this.spellHover = world;
        this.uiLayer.batchDraw();
      }
      if (this.room.state.partyTake || this.partyHover) {
        this.partyHover = this.room.state.partyTake ? world : null;
        this.uiLayer.batchDraw();
      }
    }
    if (!this.pointers.has(e.pointerId)) {
      if (this.poly) this.updatePolyPreview(world);
      return;
    }
    this.pointers.set(e.pointerId, pos);
    const g = this.gesture;
    if (g.kind === "pinch") {
      this.updatePinch(g);
      return;
    }
    if (g.kind === "none" || g.pointerId !== e.pointerId) {
      if (this.poly) this.updatePolyPreview(world);
      return;
    }
    const scene = this.renderedScene!;
    const now = performance.now();
    switch (g.kind) {
      case "pan": {
        const dx = pos.x - g.start.x;
        const dy = pos.y - g.start.y;
        if (!g.moved && Math.hypot(dx, dy) < DRAG_THRESHOLD) return;
        if (!g.moved) {
          g.moved = true;
          this.el.style.cursor = "grabbing";
        }
        this.setCam(g.cam.x + dx, g.cam.y + dy, g.cam.scale);
        return;
      }
      case "drag-items": {
        if (!this.tokens.has(g.id) && !this.drawings.has(g.id)) {
          this.cancelGesture();
          return;
        }
        if (!g.moved) {
          if (Math.hypot(pos.x - g.start.x, pos.y - g.start.y) < DRAG_THRESHOLD) return;
          g.moved = true;
          for (const id of g.origs.keys()) {
            this.dragging.add(id);
            this.tokens.get(id)?.group.moveToTop();
          }
          // A drawing that vanished before the drag began (erased, or hidden by the GM) stays out of it.
          g.drawings = g.drawings.filter((id) => this.drawings.has(id));
          for (const id of g.drawings) this.dragging.add(id);
        }
        const dx = world.x - g.startWorld.x;
        const dy = world.y - g.startWorld.y;
        // Tokens carry their centre; drawings carry how far they've moved.
        const moves: { id: string; x: number; y: number }[] = [];
        const walls = this.wallsFor(scene);
        for (const [id, o] of g.origs) {
          const n = this.tokens.get(id);
          if (!n) continue;
          let p = { x: o.x + dx, y: o.y + dy };
          if (walls) {
            // A wall in the way: it stops there, until it's taken back round.
            const from = g.at.get(id) ?? o;
            const [x, y] = moveStop(walls, from.x, from.y, p.x, p.y, scene.grid.size * WALL_GAP);
            p = { x, y };
            g.at.set(id, p);
          }
          n.group.position(p);
          moves.push({ id, x: round2(p.x), y: round2(p.y) });
        }
        for (const id of g.drawings) {
          const n = this.drawings.get(id);
          if (!n) continue;
          n.shape.position({ x: n.base.x + dx, y: n.base.y + dy });
          moves.push({ id, x: round2(dx), y: round2(dy) });
        }
        if (g.origs.size) this.drawTokens();
        if (g.drawings.length) this.drawLayer.batchDraw();
        if (now - g.lastEph > EPH_INTERVAL) {
          g.lastEph = now;
          this.room.sendEph({ k: "drag", sceneId: scene.id, moves });
        }
        return;
      }
      case "light-drag": {
        if (!g.moved && Math.hypot(pos.x - g.start.x, pos.y - g.start.y) < DRAG_THRESHOLD) return;
        g.moved = true;
        this.lightDragAt = { index: g.index, x: world.x, y: world.y };
        this.uiLayer.batchDraw();
        return;
      }
      case "grid-align": {
        // Kept square: grid cells are square.
        const side = Math.max(Math.abs(world.x - g.start.x), Math.abs(world.y - g.start.y));
        const end = {
          x: g.start.x + (world.x < g.start.x ? -side : side),
          y: g.start.y + (world.y < g.start.y ? -side : side),
        };
        g.end = end;
        g.node.setAttrs({
          x: Math.min(g.start.x, end.x),
          y: Math.min(g.start.y, end.y),
          width: side,
          height: side,
        });
        this.uiLayer.batchDraw();
        return;
      }
      case "tap":
        if (Math.hypot(pos.x - g.start.x, pos.y - g.start.y) >= DRAG_THRESHOLD) {
          // Dragging an object in Objects: it moves by whole squares, keeping hold of it where it was grabbed.
          if (g.grab && this.room.state.tool === "build" && this.startSelMove(g.pointerId, g.world, world, [refOf(g.grab)], false)) return;
          // It's a drag, not a tap: pan instead.
          this.gesture = { kind: "pan", pointerId: g.pointerId, start: g.start, cam: this.cam, moved: false };
        }
        return;
      case "build-select": {
        if (Math.hypot(pos.x - g.start.x, pos.y - g.start.y) < DRAG_THRESHOLD) return;
        // What's under the press as things are now (see the gesture).
        const hit = this.selectHit(g.startWorld, g.mouse);
        // A drag that starts on something selected moves the selection (even one under another
        // object, or one a turn or nudge moved away while the button was held).
        const grabbed = hit.under.some((h) => this.buildSel.objects.some((r) => sameRef(r, h))) || (!!g.changed && g.grab);
        if (g.mouse && !g.shift && (hit.obj || grabbed)) {
          // With a mouse, as in Dungeondraft: dragging an object not selected selects it and moves it.
          if (!grabbed && hit.obj) this.setBuildSel([refOf(hit.obj)], []);
          if (this.startSelMove(g.pointerId, g.startWorld, world, this.buildSel.objects, true)) return;
        } else if (!g.mouse && grabbed && this.startSelMove(g.pointerId, g.startWorld, world, this.buildSel.objects, true)) {
          return;
        }
        if (g.mouse && !g.shift && hit.door && !doorDragWarned) {
          doorDragWarned = true;
          this.room.toast(BUILD_TOASTS.doorDrag);
        }
        // Anything else draws a box (with Shift, adding to what's selected).
        this.startBox(g.pointerId, g.startWorld, world, g.shift);
        return;
      }
      case "build-box":
        this.boxTo(g, world);
        return;
      case "build-move-sel":
        this.moveSelTo(g, world);
        return;
      case "marquee": {
        g.node.setAttrs({
          x: Math.min(g.start.x, world.x),
          y: Math.min(g.start.y, world.y),
          width: Math.abs(world.x - g.start.x),
          height: Math.abs(world.y - g.start.y),
        });
        this.uiLayer.batchDraw();
        return;
      }
      case "draw":
        this.drawMove(g, world);
        return;
      case "erase":
        this.eraseAt(g, pos);
        return;
      case "spell":
        g.end = world;
        this.uiLayer.batchDraw();
        return;
      case "build-scatter":
        if (!g.last && Math.hypot(pos.x - g.start.x, pos.y - g.start.y) < DRAG_THRESHOLD) return;
        this.scatterAlong(g, world);
        return;
      case "build-erase-objects":
        if (!g.moved && Math.hypot(pos.x - g.start.x, pos.y - g.start.y) < DRAG_THRESHOLD) return;
        g.moved = true;
        this.eraseObjectsAlong(g, world);
        return;
      case "build-paint":
        this.paintBrush(g.last, world, g.erase);
        g.last = world;
        this.bgLayer.batchDraw();
        return;
      case "build-rect": {
        const cell = cellAt(world.x, world.y, scene.grid);
        if (cell.col === g.end.col && cell.row === g.end.row) return;
        g.end = cell;
        this.paintArea(g.start, cell, g.erase, g.circle);
        this.bgLayer.batchDraw();
        return;
      }
      case "build-wall":
        this.wallMove(g, world);
        return;
      case "fog-rect": {
        const end = this.room.state.fogOpts.snap ? snapToVertex(world, scene.grid) : world;
        g.end = end;
        g.node.setAttrs({
          x: Math.min(g.start.x, end.x),
          y: Math.min(g.start.y, end.y),
          width: Math.abs(end.x - g.start.x),
          height: Math.abs(end.y - g.start.y),
        });
        this.uiLayer.batchDraw();
        return;
      }
      case "fog-lasso": {
        const n = g.points.length;
        if (Math.hypot(world.x - g.points[n - 2], world.y - g.points[n - 1]) * this.cam.scale >= 3) {
          g.points.push(world.x, world.y);
          g.node.points(g.points);
          this.uiLayer.batchDraw();
        }
        return;
      }
      case "fog-paint": {
        const n = g.points.length;
        // A new point every few pixels on screen (or a tenth of the brush), whichever is further.
        const step = Math.max(3 / this.cam.scale, g.width / 10);
        if (Math.hypot(world.x - g.points[n - 2], world.y - g.points[n - 1]) >= step) {
          g.points.push(world.x, world.y);
          if (g.points.length >= STROKE_PIECE_POINTS * 2) {
            // Long stroke: bank this piece and carry on from its last point.
            g.pieces.push(g.points);
            g.points = g.points.slice(-2);
          }
          const shown = [...g.pieces.flat(), ...g.points];
          g.node.points(shown.length === 2 ? [...shown, shown[0] + 0.01, shown[1]] : shown);
          this.uiLayer.batchDraw();
        }
        return;
      }
      case "measure": {
        const end = this.room.snaps(scene) && g.shape === "ruler" ? snapToCellCenter(world, scene.grid) : world;
        if (end.x === g.end.x && end.y === g.end.y) return;
        g.end = end;
        this.setLocalRuler(g.start, end, g.shape);
        if (now - g.lastEph > EPH_INTERVAL) {
          g.lastEph = now;
          this.room.sendEph({
            k: "ruler",
            sceneId: scene.id,
            points: [g.start.x, g.start.y, end.x, end.y].map(round2),
            label: this.localRuler?.label ?? "",
            shape: g.shape,
          });
        }
        return;
      }
      case "pointer": {
        g.at = world;
        if (!g.moved && Math.hypot(pos.x - g.start.x, pos.y - g.start.y) >= DRAG_THRESHOLD) g.moved = true;
        this.addTrail("me", this.room.state.me?.color ?? "#fff", world);
        // Up to one a frame: the table display follows it as smoothly as the mouse moves.
        if (now - g.lastEph >= 15) {
          g.lastEph = now;
          this.room.sendEph({ k: "pointer", sceneId: scene.id, x: round2(world.x), y: round2(world.y) });
        }
        return;
      }
    }
  };

  private updatePinch(g: Extract<Gesture, { kind: "pinch" }>): void {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return;
    const [a, b] = pts;
    const dist = Math.max(1, Math.hypot(b.x - a.x, b.y - a.y));
    const mid = { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
    const scale = clampScale(g.cam.scale * (dist / g.startDist));
    // Keep the world point that was under the fingers' midpoint under the midpoint.
    const wx = (g.startMid.x - g.cam.x) / g.cam.scale;
    const wy = (g.startMid.y - g.cam.y) / g.cam.scale;
    this.setCam(mid.x - wx * scale, mid.y - wy * scale, scale);
  }

  private onPointerUp = (e: PointerEvent): void => {
    if (!this.pointers.has(e.pointerId)) return;
    this.pointers.delete(e.pointerId);
    try {
      this.el.releasePointerCapture(e.pointerId);
    } catch {
      // already released
    }
    const g = this.gesture;
    if (g.kind === "pinch") {
      if (this.pointers.size < 2) this.gesture = { kind: "none" };
      return;
    }
    if (g.kind === "none" || g.pointerId !== e.pointerId) return;
    if (e.type === "pointercancel") {
      this.cancelGesture();
      return;
    }
    this.gesture = { kind: "none" };
    this.updateCursor();
    const world = this.toWorld(this.localPos(e));
    const scene = this.renderedScene;
    if (!scene) return;
    switch (g.kind) {
      case "pan":
        if (!g.moved) g.onClick?.();
        return;
      case "light-drag": {
        this.lightDragAt = null;
        this.uiLayer.batchDraw();
        const v = scene.vision;
        if (!g.moved || !v?.lights[g.index]) return;
        const lights = v.lights.map((l, i) => (i === g.index ? { ...l, x: round2(world.x), y: round2(world.y) } : l));
        this.room.updateScene(scene.id, { vision: { ...v, lights } });
        return;
      }
      case "grid-align": {
        g.node.destroy();
        this.uiLayer.batchDraw();
        const align = this.room.state.gridAlign;
        const side = Math.abs(g.end.x - g.start.x);
        if (!align || side * this.cam.scale < 8) return;
        const size = Math.round((side / align.cells) * 1000) / 1000;
        if (size < 4) return;
        // The box's corner sits on a grid line, so the offset is where that corner falls within a cell.
        const x0 = Math.min(g.start.x, g.end.x);
        const y0 = Math.min(g.start.y, g.end.y);
        const mod = (v: number) => Math.round((((v % size) + size) % size) * 100) / 100;
        this.room.updateScene(scene.id, {
          grid: { ...scene.grid, type: "square", size, offsetX: mod(x0), offsetY: mod(y0), show: true },
        });
        this.room.store.set({ gridAlign: null });
        this.room.toast(`Grid set: ${size} px squares.`);
        return;
      }
      case "tap":
        switch (g.action) {
          case "poly":
            this.polyClick(g.world);
            break;
          case "door":
            this.doorTap(g.world, !!g.alt);
            break;
          case "stamp":
            this.stampTap(g.world);
            break;
          case "wallpoint":
            this.wallPointClick(g.world);
            break;
          case "note": {
            // Font size follows the line-width setting, sized for how zoomed in you are right now.
            const fontSize = round2((12 + this.room.state.drawOpts.width * 2) / this.cam.scale);
            this.room.store.set({ textPrompt: { x: round2(g.world.x), y: round2(g.world.y), fontSize } });
            break;
          }
        }
        return;
      case "spell": {
        const step = steppingNow(this.room);
        if (step) {
          this.takeStep(step, world, e.altKey);
          this.uiLayer.batchDraw();
          return;
        }
        const name = this.room.state.spellOpts.spell;
        // A spell on the caster themself (Magic Mantle, Wraithform...), cast as a character: on their token, wherever the click is.
        const onToken = tokenSpell(name);
        const target = onToken ? ((onToken.self ? this.casterToken() : null) ?? this.castTokenAt(world)) : null;
        // Cast as a character (from their card's Spells list): a spell needs a prayer left (if it
        // has to be prayed for) and the spell points, and casting it uses them up. Ending one on a
        // token (clicked again) doesn't.
        const as = target && this.spellOn(target, name) ? null : castingAs(this.room, name);
        const why = as && cantCast(as);
        let cast = false;
        if (why) this.room.toast(why, "error");
        else if (tokenSpell(name)) cast = this.spellOnToken(target);
        else {
          // Aimed at a token let go over: its middle (and a sign is on it).
          const let_go = this.localPos(e);
          const hit = this.fogged(let_go) ? null : this.pickAt(let_go);
          cast = hit?.kind === "token" ? this.castSpell(g.start, { x: hit.x, y: hit.y }, hit.id) : this.castSpell(g.start, world);
        }
        if (cast && as) {
          const lasting = zoneSpell(name) || tokenSpell(name) ? castRounds(this.room, name) : null;
          payForCast(this.room, as, { target: target?.label || undefined, rounds: lasting });
        }
        this.uiLayer.batchDraw();
        return;
      }
      case "build-scatter":
        // A tap on a touch screen is one dab, there.
        if (!g.last) this.scatterAlong(g, world);
        if (g.full) this.room.toast(BUILD_TOASTS.full, "error");
        this.newBurst();
        return;
      case "build-erase-objects":
        // Where the pointer let go, in case its last move wasn't sent on its own.
        if (g.moved) this.eraseObjectsAlong(g, world);
        this.eraseObjects(g.refs);
        return;
      case "build-paint":
      case "build-rect":
        this.commitBuild();
        return;
      case "build-wall":
        if (!g.moved && g.mouse) {
          // A click with a mouse starts walls placed corner by corner, as in Dungeondraft.
          this.lastWallClick = { at: performance.now(), c: g.start.c, r: g.start.r };
          this.startWallPath(g.start, g.mode);
          return;
        }
        if (!g.moved) {
          // A tap on a touch screen: the grid line nearest it.
          const edge = this.nearestEdge(world);
          if (this.edgeOnScene(edge.col, edge.row, edge.side)) this.build.draftWall(edge.col, edge.row, edge.side, g.mode);
        }
        this.commitBuild();
        return;
      case "build-select":
        if (!g.changed) this.selectClick(g);
        return;
      case "build-box":
        // Where the pointer let go, in case its last move wasn't sent on its own.
        g.end = world;
        this.dropBox(g, g.additive || this.shiftHeld(e));
        return;
      case "build-move-sel":
        this.moveSelTo(g, world);
        this.dropSel(g);
        return;
      case "drag-items": {
        if (!g.moved) return;
        for (const id of g.origs.keys()) {
          this.dragging.delete(id);
          const n = this.tokens.get(id);
          if (n) n.dirty = true;
        }
        // Drawings that vanished during the drag (and perhaps came back) weren't moved on screen: leave them.
        const moved = new Set(g.drawings.filter((id) => this.dragging.has(id)));
        for (const id of g.drawings) {
          this.dragging.delete(id);
          this.resetDrawing(id);
        }
        this.itemsDirty = true;
        const items = this.room.state.items;
        const snap = this.room.tokenSnaps(scene) && !e.altKey;
        let offset = { x: world.x - g.startWorld.x, y: world.y - g.startWorld.y };
        const lead = items[g.id];
        const leadOrig = g.origs.get(g.id);
        if (snap && lead?.kind === "token" && leadOrig) {
          // Snap the token being held; everything else keeps its place around it.
          const p = snapTokenCenter({ x: leadOrig.x + offset.x, y: leadOrig.y + offset.y }, lead.size, scene.grid);
          offset = { x: p.x - leadOrig.x, y: p.y - leadOrig.y };
        }
        const patches: ItemPatch[] = [];
        const finalMoves: { id: string; x: number; y: number }[] = [];
        const walls = this.wallsFor(scene);
        for (const [id, o] of g.origs) {
          const item = items[id];
          if (!item || item.kind !== "token") continue;
          let p = { x: o.x + offset.x, y: o.y + offset.y };
          // A token that sat on the grid stays on it, whatever size the one being held is.
          if (snap && id !== g.id && isOnGrid(o, item.size, scene.grid)) p = snapTokenCenter(p, item.size, scene.grid);
          if (walls) p = this.stoppedAt(walls, g.at.get(id) ?? o, p, item.size, scene, snap);
          const x = round2(p.x);
          const y = round2(p.y);
          if (x !== item.x || y !== item.y) patches.push({ id, set: { x, y } });
          finalMoves.push({ id, x, y });
        }
        if (offset.x || offset.y) {
          for (const id of g.drawings) {
            const item = items[id];
            if (!item || item.kind !== "drawing" || !moved.has(id)) continue;
            const points = item.points.map((v, i) => round2(v + (i % 2 === 0 ? offset.x : offset.y)));
            patches.push({ id, set: { points } });
          }
        }
        if (patches.length) this.room.change({ patch: patches });
        else this.scheduleSync();
        // Others followed the tokens live; tell them where they ended up. (Drawings
        // settle when the change arrives.)
        if (finalMoves.length) this.room.sendEph({ k: "drag", sceneId: scene.id, moves: finalMoves });
        return;
      }
      case "marquee": {
        g.node.destroy();
        this.uiLayer.batchDraw();
        const x0 = Math.min(g.start.x, world.x);
        const x1 = Math.max(g.start.x, world.x);
        const y0 = Math.min(g.start.y, world.y);
        const y1 = Math.max(g.start.y, world.y);
        if ((x1 - x0) * this.cam.scale < 4 && (y1 - y0) * this.cam.scale < 4) return;
        const inside = (x: number, y: number) => x >= x0 && x <= x1 && y >= y0 && y <= y1;
        const picked: string[] = [];
        for (const [id, n] of this.tokens) {
          // (Nor what can't be clicked: a compass, for players; an unseen token.)
          if (!n.item || !n.group.listening() || !n.group.visible() || n.gone) continue;
          if (inside(n.item.x, n.item.y) && !this.fogged(this.toScreen(n.item))) picked.push(id);
        }
        for (const [id, n] of this.drawings) {
          if (n.item.on) continue;
          const r = n.shape.getClientRect({ relativeTo: this.drawLayer });
          const centre = this.toScreen({ x: r.x + r.width / 2, y: r.y + r.height / 2 });
          if (inside(r.x, r.y) && inside(r.x + r.width, r.y + r.height) && !this.fogged(centre)) picked.push(id);
        }
        const base = g.additive ? this.room.state.selection.filter((id) => !picked.includes(id)) : [];
        this.room.select([...base, ...picked]);
        return;
      }
      case "draw":
        this.drawUp(g);
        return;
      case "erase":
        if (g.ids.size) this.room.change({ delete: [...g.ids] });
        // The GM tried it on what the Build tool made: say where that tool's own eraser is
        // (once with other things erased, every time it took nothing).
        if (g.built && (!g.ids.size || !this.builtEraseHinted)) {
          this.builtEraseHinted = true;
          this.room.toast(BUILD_TOASTS.eraserBuilt);
        }
        return;
      case "fog-rect": {
        g.node.destroy();
        this.uiLayer.batchDraw();
        const { start, end } = g;
        if (Math.abs(end.x - start.x) * this.cam.scale < 3 || Math.abs(end.y - start.y) * this.cam.scale < 3) return;
        this.commitFog("rect", [start.x, start.y, end.x, end.y]);
        return;
      }
      case "fog-lasso": {
        g.node.destroy();
        this.uiLayer.batchDraw();
        if (g.points.length >= 6) {
          const pts = simplify(g.points, 1.5 / this.cam.scale);
          if (pts.length >= 6) this.commitFog("poly", pts);
        }
        return;
      }
      case "fog-paint": {
        g.node.destroy();
        this.uiLayer.batchDraw();
        const pieces = [...g.pieces, g.points]
          .filter((p, i, all) => p.length >= 4 || all.length === 1)
          .map((p) => {
            // A click without moving is a single dab.
            const pts = p.length === 2 ? [p[0], p[1], p[0] + 0.01, p[1]] : simplify(p, g.width / 20);
            return pts.length >= 4 ? pts : [pts[0], pts[1], pts[0] + 0.01, pts[1]];
          });
        this.commitStrokes(pieces, g.width);
        return;
      }
      case "measure":
        this.localRuler = null;
        this.renderRulers();
        this.room.sendEph({ k: "ruler", sceneId: scene.id, points: null });
        if (g.shape !== "ruler" && this.room.state.measureOpts.keep) this.pinTemplate(g.shape, g.start, g.end);
        return;
      case "pointer":
        // A click (or tap) that didn't move: a ping, pulsing there for a few seconds on
        // everyone's screen and the table display.
        if (!g.moved) {
          this.addPing("me", this.room.state.me?.color ?? "#fff", g.at);
          this.room.sendEph({ k: "pointer", sceneId: scene.id, x: round2(g.at.x), y: round2(g.at.y), ping: true });
        }
        return;
    }
  };

  /** Abandons whatever gesture is in progress and puts things back as they were. */
  private cancelGesture(): void {
    const g = this.gesture;
    this.gesture = { kind: "none" };
    switch (g.kind) {
      case "light-drag":
        this.lightDragAt = null;
        this.uiLayer.batchDraw();
        return;
      case "drag-items": {
        for (const id of g.origs.keys()) {
          this.dragging.delete(id);
          const n = this.tokens.get(id);
          if (n) n.dirty = true;
        }
        for (const id of g.drawings) {
          this.dragging.delete(id);
          this.resetDrawing(id);
        }
        this.itemsDirty = true;
        this.drawLayer.batchDraw();
        this.scheduleSync();
        // Others saw them moving: put them back for them too.
        if (g.moved && this.renderedSceneId) {
          const moves = [
            ...[...g.origs].map(([id, o]) => ({ id, x: o.x, y: o.y })),
            ...g.drawings.map((id) => ({ id, x: 0, y: 0 })),
          ];
          this.room.sendEph({ k: "drag", sceneId: this.renderedSceneId, moves });
        }
        break;
      }
      case "marquee":
        g.node.destroy();
        this.uiLayer.batchDraw();
        break;
      case "draw":
      case "fog-rect":
      case "fog-lasso":
      case "fog-paint":
      case "grid-align":
        g.node.destroy();
        this.uiLayer.batchDraw();
        break;
      case "erase":
        for (const id of g.ids) {
          this.drawings.get(id)?.shape.show();
          this.tokens.get(id)?.group.show();
        }
        this.drawLayer.batchDraw();
        this.drawTokens();
        break;
      case "build-paint":
      case "build-rect":
      case "build-wall":
        this.build.endDraft();
        this.bgLayer.batchDraw();
        break;
      case "build-move-sel":
        this.build.hideStamps([]);
        this.bgLayer.batchDraw();
        this.uiLayer.batchDraw();
        break;
      case "build-erase-objects":
        this.build.hideStamps([]);
        this.bgLayer.batchDraw();
        break;
      case "spell":
        this.uiLayer.batchDraw();
        break;
      case "build-scatter":
        // The drag's one undo step is on top: take it back.
        if (g.applied) this.room.undo();
        this.newBurst();
        break;
      case "build-box":
        g.node.destroy();
        this.uiLayer.batchDraw();
        break;
      case "measure":
        this.localRuler = null;
        this.renderRulers();
        if (this.renderedSceneId) this.room.sendEph({ k: "ruler", sceneId: this.renderedSceneId, points: null });
        break;
      default:
        break;
    }
    if (g.kind === "build-select" || g.kind === "build-box" || g.kind === "build-move-sel") this.showSelection();
    this.updateCursor();
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    const pos = this.localPos(e);
    // Firefox only reports whole lines to a page that asks for deltaMode before deltaY.
    const mode = e.deltaMode;
    let dy = e.deltaY;
    let dx = e.deltaX;
    if (mode === 1) {
      dy *= 33;
      dx *= 33;
    } else if (mode === 2) {
      dy *= 400;
      dx *= 400;
    }
    // Every event goes through, so each stream (a spin of the wheel, a trackpad flick) is judged as one.
    // It goes by when the input came, not when it's handled: notches kept waiting while the page
    // was busy arrive close together, and would otherwise pass for a wheel spinning freely.
    const step = this.wheelSteps.next(
      { deltaMode: mode, dx, dy, wheelDeltaY: (e as WheelEvent & { wheelDeltaY?: number }).wheelDeltaY },
      e.timeStamp || performance.now(),
    );
    const target = this.wheelTarget();
    // Over a selected compass with Move & select, the wheel turns it as it turns the Build tool's objects.
    const compasses = target ? [] : this.wheelCompasses(pos);
    const intent = wheelIntent(
      { ctrl: e.ctrlKey, meta: e.metaKey, alt: e.altKey, z: this.zDown, dx, dy },
      target ?? (compasses.length ? "selection" : null),
      step.kind,
      this.room.state.wheelTurns,
    );
    if (intent === "zoom") {
      // A trackpad pinch arrives as Ctrl+wheel in small steps. A mouse wheel's notches with
      // Ctrl held (how Dungeondraft zooms) are big ones: zoom those at the plain wheel's rate.
      const notch = mode !== 0 || Math.abs(dy) >= 40;
      this.zoomAt(pos, Math.exp(-dy * (notch ? 0.0015 : 0.01)));
      return;
    }
    if (intent !== "default") {
      // Over objects in the Build tool: the wheel turns or sizes them, as in Dungeondraft.
      if (target && step.steps) this.wheelStep(target, intent, step.steps);
      else if (compasses.length && step.steps) this.wheelCompass(compasses, intent, step.steps);
      return;
    }
    const looksLikeTrackpadScroll = mode === 0 && (Math.abs(dx) > 0 || Math.abs(dy) < 40);
    if (looksLikeTrackpadScroll) {
      const c = this.cam;
      this.setCam(c.x - dx, c.y - dy, c.scale);
      return;
    }
    this.zoomAt(pos, Math.exp(-dy * 0.0015));
  };

  private onDragOver = (e: DragEvent): void => {
    if (this.room.display) return;
    const types = e.dataTransfer ? [...e.dataTransfer.types] : [];
    if (
      types.includes("application/x-tabletop-asset") ||
      types.includes(MONSTER_DRAG_TYPE) ||
      types.includes(NPC_DRAG_TYPE) ||
      types.includes(LIBRARY_DRAG_TYPE) ||
      types.includes("Files")
    ) {
      e.preventDefault();
      e.dataTransfer!.dropEffect = "copy";
    }
  };

  private onDrop = (e: DragEvent): void => {
    e.preventDefault();
    if (this.room.display) return;
    if (!this.renderedScene) {
      // Nothing on the board yet: a map can still start a scene.
      if (this.isGm) void this.takeFiles([...(e.dataTransfer?.files ?? [])], null);
      return;
    }
    const world = this.toWorld(this.localPos(e));
    // Alt held as it's dropped: exactly there, not snapped to the grid (as when letting go of one being moved).
    const free = e.altKey;
    const assetId = e.dataTransfer?.getData("application/x-tabletop-asset");
    if (assetId) {
      this.room.addToken({ assetId }, world, free);
      return;
    }
    // A creature from the GM's Monsters list, hidden or not as the list showed.
    const monster = readMonsterDrag(e.dataTransfer?.getData(MONSTER_DRAG_TYPE));
    if (monster) {
      void placeMonster(this.room, monster.id, world, monster.hidden, free);
      return;
    }
    // An NPC from the GM's NPCs list, likewise.
    const npc = readNpcDrag(e.dataTransfer?.getData(NPC_DRAG_TYPE));
    if (npc) {
      void placeNpc(this.room, npc.raceId, npc.classId, world, npc.hidden, free);
      return;
    }
    // One of the GM's own monsters or NPCs (library.ts), likewise.
    const own = readLibraryDrag(e.dataTransfer?.getData(LIBRARY_DRAG_TYPE));
    if (own) {
      void placeFromLibrary(this.room, own.id, world, own.hidden, free);
      return;
    }
    void this.takeFiles([...(e.dataTransfer?.files ?? [])], world, free);
  };

  /**
   * Pasting: objects copied in Build › Select (from this tab, another, or another room), or
   * an image: a map for a new scene, or a token in the middle of the view.
   */
  private onPaste = (e: ClipboardEvent): void => {
    if (this.room.display) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (document.querySelector(".modal-backdrop") || !this.renderedScene) return;
    const s = this.room.state;
    const building = s.tool === "build" && this.isGm;
    const selecting = building && s.buildOpts.mode === "select";
    // The paste event came: Ctrl+V's fallback isn't needed.
    if (this.pasteArm) clearTimeout(this.pasteArm);
    this.pasteArm = null;
    if (building) {
      const text = e.clipboardData?.getData("text/plain") ?? "";
      const objects = text ? decodeObjects(text) : null;
      if (objects) {
        e.preventDefault();
        if (selecting) this.pasteObjects(objects);
        else this.room.toast(BUILD_TOASTS.pasteMode);
        return;
      }
    }
    const files = [...(e.clipboardData?.files ?? [])];
    if (files.length) {
      e.preventDefault();
      void this.takeFiles(files, this.viewCenter());
      return;
    }
    if (selecting) {
      e.preventDefault();
      this.pasteObjects(this.clip);
    }
  };

  /**
   * Copying with nothing else to copy (no text selected), in Build › Select with objects
   * selected: the objects go on the clipboard as text (see copyObjects, which the key does too).
   */
  private onCopy = (e: ClipboardEvent): void => {
    if (this.room.display) return;
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.isContentEditable)) return;
    if (document.querySelector(".modal-backdrop") || pageTextSelected()) return;
    const s = this.room.state;
    if (s.tool !== "build" || s.buildOpts.mode !== "select" || !this.isGm || !e.clipboardData) return;
    const ps = this.copyList();
    if (!ps || ps.length > CLIPBOARD_MAX) return;
    this.clip = ps;
    if (!s.buildClip) this.room.store.set({ buildClip: true });
    e.clipboardData.setData("text/plain", encodeObjects(ps));
    e.preventDefault();
  };

  /**
   * Files dropped or pasted on the board. For the GM, map files and big images start
   * new scenes (in the new-scene dialog); other images become tokens where they landed.
   * With a Dungeondraft project file among them, every image goes with it (sortDroppedFiles);
   * a project file dropped on its own attaches to the scene being viewed when its picture
   * could be that map's export, else waits in the new-scene dialog for its export (design 2.1 A).
   * Free: Alt was held as they were dropped, so the tokens go exactly there.
   */
  private async takeFiles(files: File[], at: Point | null, free = false): Promise<void> {
    const sorted = await sortDroppedFiles(files, this.isGm);
    if (sorted.refused) this.room.toast("Only the GM can add maps.", "error");
    if (sorted.lone) {
      const scene = this.room.viewScene;
      const squares = scene?.mapAssetId ? await dungeondraftSquares(sorted.lone) : null;
      if (scene && squares && pictureFitsMap(scene, squares, scene.mapRect)) {
        this.room.store.set({ attachDD: { sceneId: scene.id, files: [sorted.lone], mode: "attach" } });
      } else {
        this.room.store.set({ mapImport: [sorted.lone] });
      }
    }
    if (sorted.maps.length) this.room.store.set({ mapImport: sorted.maps });
    // The GM's go into Your tokens, for every room; a player's stay in this room, theirs.
    if (sorted.tokens.length && at) void (this.isGm ? uploadAndPlace(this.room, sorted.tokens, at, free) : this.room.uploadTokens(sorted.tokens, at, free));
  }

  /** Shift held for a click or drag, unless it's held to talk (voice chat), when tokens and the map still move. */
  private shiftHeld(e: { shiftKey: boolean }): boolean {
    return e.shiftKey && !voiceLink.voice.shiftTalks();
  }

  private onKeyDown = (e: KeyboardEvent): void => {
    if (this.room.display) return;
    const key = e.key;
    // Z held turns objects 5 degrees at a time with the wheel (Z alone: Ctrl+Z is undo).
    const plainZ = (key === "z" || key === "Z") && !e.ctrlKey && !e.metaKey && !e.altKey;
    // A burst of turning, sizing or nudging objects is one undo step. Holding Alt, Z or
    // Shift, or the arrows and [ ] that do the nudging and turning, keeps the burst going;
    // any other key ends it.
    const burstKeys = key.startsWith("Arrow") || e.code === "BracketLeft" || e.code === "BracketRight";
    if (!burstKeys && !plainZ && key !== "Alt" && key !== "Shift" && key !== "Control" && key !== "Meta") this.newBurst();
    const t = e.target as HTMLElement | null;
    if (t && (t.tagName === "INPUT" || t.tagName === "TEXTAREA" || t.tagName === "SELECT" || t.isContentEditable)) return;
    if (document.querySelector(".modal-backdrop")) return;
    const mod = e.ctrlKey || e.metaKey;
    if (key === "Alt") {
      // Alt reverses the Build tool, as in Dungeondraft, and Alt+wheel sizes a selected
      // compass; keep the browser's menu out of it.
      if (this.altIsOurs()) e.preventDefault();
      this.setAlt(true);
      return;
    }
    if (plainZ) {
      this.zDown = true;
      return;
    }
    if (key === " ") {
      if (!this.spaceDown) {
        this.spaceDown = true;
        this.updateCursor();
      }
      e.preventDefault();
      return;
    }
    const room = this.room;
    const st = room.state;
    // Build › Select: its keys act on the objects and doors selected there, never on tokens.
    const selecting = st.tool === "build" && st.buildOpts.mode === "select" && this.isGm;
    if (mod) {
      const k = key.toLowerCase();
      const g = this.gesture.kind;
      if ((k === "z" || k === "y") && (g === "build-move-sel" || g === "build-box" || g === "build-select" || g === "build-erase-objects" || g === "build-scatter")) {
        this.cancelGesture();
      }
      if (k === "z") {
        e.preventDefault();
        if (e.shiftKey) this.room.redo();
        else this.room.undo();
      } else if (k === "y") {
        e.preventDefault();
        this.room.redo();
      } else if (k === "d") {
        e.preventDefault();
        // Held down, the key repeats: the objects are copied once, not in a row across the map.
        if (selecting) {
          if (!e.repeat) this.duplicateBuild();
        } else duplicateSelection(room);
      } else if (k === "c" && selecting && this.buildSel.objects.length && !pageTextSelected()) {
        // Not prevented: the copy event that follows puts the objects on the clipboard too.
        // With text selected on the page (since the board was last pressed, which lets go of
        // it), the browser copies the text instead, as it would anywhere else.
        if (!e.repeat) this.copyObjects();
      } else if (k === "v" && selecting) {
        // Held down: pasted once (prevented, a repeat sends no paste event either).
        if (e.repeat) {
          e.preventDefault();
          return;
        }
        // The paste event pastes (whatever was copied, wherever); this is for a browser that doesn't send one.
        if (this.pasteArm) clearTimeout(this.pasteArm);
        this.pasteArm = setTimeout(() => {
          this.pasteArm = null;
          const s = this.room.state;
          if (s.tool === "build" && s.buildOpts.mode === "select") this.pasteObjects(this.clip);
        }, 60);
      }
      return;
    }
    if (e.altKey) return;
    if ((e.code === "BracketLeft" || e.code === "BracketRight") && st.tool === "fog" && st.fogOpts.shape === "brush") {
      // [ and ] size the fog brush (Shift: in bigger steps).
      const o = st.fogOpts;
      const delta = (e.code === "BracketLeft" ? -1 : 1) * (e.shiftKey ? 2 : 0.5);
      room.store.set({ fogOpts: { ...o, brush: Math.min(20, Math.max(0.5, o.brush + delta)) } });
      if (this.brushCursor.visible()) this.updateBrushCursor(this.brushCursor.position());
      return;
    }
    if ((e.code === "BracketLeft" || e.code === "BracketRight") && st.tool === "build") {
      // Building: [ and ] size the floor brush, or turn the next object (or the selected ones) 15 degrees, Shift 5.
      const o = st.buildOpts;
      const dir = e.code === "BracketLeft" ? -1 : 1;
      const deg = dir * (e.shiftKey ? 5 : 15);
      if ((o.mode === "building" || o.mode === "terrain") && o.shape[o.mode] === "brush") {
        room.store.set({ buildOpts: { ...o, brush: Math.min(5, Math.max(1, o.brush + dir)) } });
      } else if (o.mode === "stamps" && o.stampMode === "scatter") {
        const sizes: readonly number[] = SCATTER_BRUSHES;
        const i = Math.max(0, Math.min(sizes.length - 1, sizes.indexOf(o.scatter.brush) + dir));
        room.store.set({ buildOpts: { ...o, scatter: { ...o.scatter, brush: sizes[i] } } });
      } else if (o.mode === "stamps") {
        room.store.set({ buildOpts: { ...o, stampDeg: snapDeg(o.stampDeg + deg) } });
      } else if (selecting) {
        this.turnSelection(deg, this.burstKey());
      }
      return;
    }
    if (e.code === "BracketLeft" || e.code === "BracketRight") {
      const step = e.shiftKey ? 15 : 45;
      rotateSelection(room, e.code === "BracketLeft" ? -step : step);
      return;
    }
    if (selecting) {
      // A square (Shift: 5); with Snap to squares off, a quarter square (Shift: a square).
      const nudge = this.room.objectSnaps() ? (e.shiftKey ? 5 : 1) : e.shiftKey ? 1 : 0.25;
      switch (key) {
        case "Delete":
        case "Backspace":
          e.preventDefault();
          if (!e.repeat) this.deleteBuildSel();
          return;
        case "ArrowUp":
          e.preventDefault();
          this.nudgeBuild(0, -nudge);
          return;
        case "ArrowDown":
          e.preventDefault();
          this.nudgeBuild(0, nudge);
          return;
        case "ArrowLeft":
          e.preventDefault();
          this.nudgeBuild(-nudge, 0);
          return;
        case "ArrowRight":
          e.preventDefault();
          this.nudgeBuild(nudge, 0);
          return;
      }
    }
    switch (key) {
      case "Escape":
        if (room.state.gridAlign && this.gesture.kind === "none") room.store.set({ gridAlign: null });
        else if (room.state.lightAdd && this.gesture.kind === "none") room.store.set({ lightAdd: null });
        else if (room.state.partyTake && this.gesture.kind === "none") {
          room.store.set({ partyTake: null });
          this.partyHover = null;
          this.uiLayer.batchDraw();
        }
        else if (this.wallPath && this.gesture.kind === "none") this.cancelWallPath();
        else if (this.poly) this.cancelPoly();
        else if (this.gesture.kind !== "none") this.cancelGesture();
        else if (this.buildSel.objects.length || this.buildSel.doors.length) this.clearBuildSelection();
        else room.select([]);
        return;
      case "Enter":
        if (this.wallPath) {
          e.preventDefault();
          this.finishWallPath();
        } else if (this.poly) {
          e.preventDefault();
          this.finishPoly();
        }
        return;
      case "Delete":
      case "Backspace":
        e.preventDefault();
        if (this.wallPath) {
          this.undoWallCorner();
        } else if (this.poly) {
          if (this.poly.points.length > 2) {
            this.poly.points.splice(-2, 2);
            this.poly.node.points(this.poly.points);
            this.uiLayer.batchDraw();
          } else {
            this.cancelPoly();
          }
        } else if (!e.repeat) {
          // (Not a held key that has just run out of corners to take back.)
          deleteSelection(room);
        }
        return;
      case "x":
      case "X": {
        // As in Dungeondraft: Build › Select, and X again goes back (not in the middle of a drag).
        const g = this.gesture.kind;
        if (e.shiftKey || e.repeat || (g !== "none" && g !== "tap")) return;
        room.toggleBuildSelect();
        return;
      }
      case "v":
      case "V":
        room.setTool("select");
        return;
      case "d":
      case "D":
        room.setTool("draw");
        return;
      case "e":
      case "E":
        room.setTool("erase");
        return;
      case "f":
      case "F":
        room.setTool("fog");
        return;
      case "b":
      case "B":
        room.setTool("build");
        return;
      case "m":
      case "M":
        room.setTool("measure");
        return;
      case "p":
      case "P":
        room.setTool("pointer");
        return;
      case "s":
      case "S":
        room.setTool("spell");
        return;
      case "h":
      case "H":
        toggleHidden(room);
        return;
      case "l":
      case "L":
        toggleLocked(room);
        return;
      case "ArrowUp":
        e.preventDefault();
        nudgeSelection(room, 0, -1, this.stepBlocked);
        return;
      case "ArrowDown":
        e.preventDefault();
        nudgeSelection(room, 0, 1, this.stepBlocked);
        return;
      case "ArrowLeft":
        e.preventDefault();
        nudgeSelection(room, -1, 0, this.stepBlocked);
        return;
      case "ArrowRight":
        e.preventDefault();
        nudgeSelection(room, 1, 0, this.stepBlocked);
        return;
      case "+":
      case "=":
        if (room.view3d) room.view3d.zoomBy(1.25);
        else this.zoomBy(1.25);
        return;
      case "-":
      case "_":
        if (room.view3d) room.view3d.zoomBy(0.8);
        else this.zoomBy(0.8);
        return;
      case "0":
        if (room.view3d) room.view3d.fit();
        else this.fit();
        return;
    }
  };

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === "Alt") {
      if (this.altIsOurs()) e.preventDefault();
      this.setAlt(false);
    }
    if (e.key === "z" || e.key === "Z") this.zDown = false;
    if (e.key === " ") {
      this.spaceDown = false;
      this.updateCursor();
    }
  };

  private updateCursor(): void {
    const g = this.gesture;
    if (g.kind === "pan" && g.moved) return;
    const s = this.room.state;
    const tool = s.tool;
    let cursor = "default";
    if (this.spaceDown) cursor = "grab";
    else if (tool === "build" && s.buildOpts.mode === "select") {
      // Select: a drag on an object moves it, and anywhere else draws a box.
      cursor = g.kind === "build-move-sel" ? "grabbing" : g.kind === "build-box" ? "crosshair" : this.hoverObject ? "move" : "default";
    } else if (tool === "draw" || tool === "fog" || tool === "build" || tool === "measure" || tool === "pointer" || tool === "spell") cursor = "crosshair";
    else if (tool === "erase") cursor = "cell";
    this.el.style.cursor = cursor;
  }
}
