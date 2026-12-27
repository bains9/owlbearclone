// The browser side of a room: holds the state, talks to the Room Durable Object
// over a WebSocket, applies the user's own changes immediately (optimistically),
// reconciles them with what the server confirms, and keeps an undo history.

import { creatureKey, freshCopy, type TokenStats } from "../../shared/tokenStats";
import type { Character, CharactersReply } from "../../shared/characters";
import type { LibraryEntry } from "../../shared/library";
import type { DiceSetId } from "../../shared/diceSets";
import type { StingId } from "../../shared/sounds";
import { CRAWL_LOOK, cleanCrawlText, cleanCrawlTitle, crawlMs, isCrawlLook, type CrawlLook, type CrawlSpeed } from "../../shared/crawl";
import { crawlAt, crawlStill, type CrawlShow } from "../crawl";
import type { Handout, VaultIndex } from "../../shared/vault";
import { MAX_EXPLORE_BATCH, addExplored, emptyBits, exploreSlot, isSceneSlot, keyCells, textToBits } from "../../shared/explore";
import type { Explored } from "../../shared/explore";
import type { RestUndo } from "../party";
import { creaturesJoin } from "../initiative";
import { deviceOf, type Problem } from "../../shared/problems";
import { INDOORS, eventsOn, isNight, seasonLookOf, snowDepth, type Calendar } from "../../shared/calendar";
import { randomId } from "../../shared/ids";
import { applyInitOp } from "../../shared/initiative";
import type { InitOp } from "../../shared/initiative";
import { applyOps, inverseOps, isEmptyOps, isPatchOnly, mergePatches } from "../../shared/ops";
import type { ItemMap } from "../../shared/ops";
import { canDelete, canMove } from "../../shared/permissions";
import type { ClientAction, ClientMsg, Ephemeral, ItemOps, MeasureShape, ScenePatch, ServerMsg } from "../../shared/protocol";
import { CLOSE_DELETED, CLOSE_NOT_FOUND, PROTOCOL_VERSION } from "../../shared/protocol";
import type { WallDraw } from "./build";
import { cellSpacing, isHex, snapTokenCenter } from "../../shared/geometry";
import type { Point } from "../../shared/geometry";
import type {
  Asset,
  ChatMessage,
  DrawShape,
  DrawingItem,
  Initiative,
  Item,
  ItemKind,
  Player,
  RoomInfo,
  RoomSettings,
  Scene,
  SceneMapData,
  TokenItem,
} from "../../shared/types";
import { compassesOn, isCompass, sceneBounds, sceneMiddle, sceneSnaps } from "../../shared/types";
import { LIMITS } from "../../shared/sanitize";
import { switchUnits } from "../../shared/units";
import type { GridUnits } from "../../shared/units";
import type { FloorId, StampId } from "../../shared/terrain";
import { BUILD_ID } from "../../shared/build";
import { uploadImage } from "../api";
import type { Uploaded } from "../api";
import type { MapFile } from "../mapImport";
import type { VttMeta } from "../dd/extract";
import { saveProfile } from "../identity";
import type { Profile } from "../identity";
import { Store } from "../store";
import { displayWants3d, loadMap3d, loadModels3d, loadView3d, saveMap3d, saveModels3d, saveView3d } from "../map3d";
import type { Board3dSource, View3dControls } from "./view3dModel";
import { composeBuildUndo } from "./build";
import { canFold, canFoldPlain, pressX } from "./buildInput";
import { COMPASS_COLOR, COMPASS_LABEL, COMPASS_SIZE } from "./compass";
import type { SelectReturn, WheelPref } from "./buildInput";
import type { ScatterDensity } from "./scatter";
import type { SceneDataState } from "./mapData";
import { NO_MAP_LOAD } from "./mapLoading";
import type { MapLoad } from "./mapLoading";
import { NO_TABLE_SETTINGS, cleanTableSettings, type TableSettings } from "../../shared/table";
import { setDungeonUrl } from "../dungeonLink";
import { setHomeAddress } from "../homeAddress";
import type { SharpMaps } from "./mapPicture";
import { voiceLink } from "./voiceLink";

export type ToolId = "select" | "draw" | "erase" | "fog" | "build" | "measure" | "pointer" | "spell";

/** Tools only the GM has. */
export const GM_TOOLS: ToolId[] = ["fog", "build"];
export type PanelId = "chat" | "scenes" | "library" | "initiative" | "calendar" | "sound" | "settings" | "notes" | "handouts";
export type Status = "connecting" | "open" | "reconnecting" | "notfound" | "deleted";

export interface DrawOptions {
  shape: DrawShape;
  color: string;
  /** Stroke width in screen pixels at the moment of drawing. */
  width: number;
  fill: boolean;
}

export interface FogOptions {
  mode: "hide" | "reveal";
  /** brush: paint a stroke. lasso: trace an outline freehand. */
  shape: "brush" | "rect" | "poly" | "lasso";
  /** Brush width in grid squares. */
  brush: number;
  snap: boolean;
  /** GM only: show fog fully opaque, the way players see it. */
  preview: boolean;
  /**
   * GM only, looking as players on a scene with per-player sight: the character (sheet id) whose
   * player's view to show, or null for the whole party's.
   */
  lookAs: string | null;
}

/** How the Building and Terrain modes paint: drag out a rectangle or an oval, or brush. */
export type BuildShape = "rect" | "circle" | "brush";

/**
 * The Build tool (GM): painting floors, walls, doors and objects onto the grid. The
 * modes are named after Dungeondraft's tools, which the GM knows: Building, Wall,
 * Portal (doors), Terrain, Object and Select.
 */
/** One of Dungeon's textures, by id ("t:meadow"; see dungeonTextures.ts). */
export type TextureFloor = `t:${string}`;

export interface BuildOptions {
  mode: "building" | "walls" | "doors" | "terrain" | "stamps" | "select";
  shape: { building: BuildShape; terrain: BuildShape };
  /**
   * What each paints: a room's floor (stone, wood or dirt), or grass, water or lava; or
   * "erase" (which takes the walls, doors and objects on those squares too).
   */
  floor: { building: Extract<FloorId, "s" | "w" | "d"> | "erase" | TextureFloor; terrain: Extract<FloorId, "g" | "a" | "l"> | "erase" | TextureFloor };
  /** Floor brush size in squares (1-5). */
  brush: number;
  /**
   * Floor: walls where stone, wood or dirt meets empty space, by scene, where the GM has
   * chosen. Otherwise on for a blank scene, off over an uploaded map (a patch shouldn't
   * get walled in).
   */
  walls: Record<string, boolean>;
  /** Walls: add them, take them away (also where they'd be drawn automatically), or repaint them in the look picked. */
  wallMode: WallDraw;
  /** Doors: what a click on a wall makes. */
  doorStyle: "open" | "door" | "secret" | "window";
  stamp: StampId;
  /** Objects: size in squares of the next one placed, ½ to 3 in quarter squares. */
  stampSize: number;
  /** Objects: degrees clockwise of the next one placed, 0-355 in 5° steps. */
  stampDeg: number;
  /** Objects: a click places one, a drag scatters them at random (Scatter), or a click or drag erases them. */
  stampMode: "place" | "scatter" | "remove";
  /**
   * Objects › Scatter: the brush's size in squares across, how close together it puts them,
   * and whether it mixes the picked object's group ("Leafy trees") or scatters just that one.
   */
  scatter: { brush: number; density: ScatterDensity; mix: boolean };
  /** Select: where X (or Back) goes back to. */
  selectReturn: SelectReturn | null;
}

export interface MeasureOptions {
  shape: MeasureShape;
  /** Templates only: leave the area on the map as a drawing when you let go. */
  keep: boolean;
}

export interface Toast {
  id: number;
  kind: "error" | "info" | "roll";
  text: string;
  message?: ChatMessage;
}

/** What opens the Dungeondraft data dialog for a scene (RoomState.attachDD; the dialog is ui/AttachDungeondraft.tsx). */
export interface AttachDDRequest {
  sceneId: string;
  /** The project file (and maybe its .dd2vtt) already chosen, e.g. dropped on the board. */
  files?: File[];
  /** A .dd2vtt's details already read (the import report's Check… on data on hold), for its level and grid. */
  vtt?: VttMeta;
  /** "attach" (the default): new data; "check": look at the data the scene has (Check…). */
  mode?: "attach" | "check";
}

/** How often the party's character sheets are read again while the room is open. */
const PARTY_MS = 60_000;
/** How long a table display shows the day at a glance after the day changes. */
const DAY_CARD_MS = 60_000;

export interface RoomState {
  status: Status;
  me: Player | null;
  room: RoomInfo | null;
  scenes: Record<string, Scene>;
  activeSceneId: string | null;
  viewSceneId: string | null;
  items: ItemMap;
  assets: Record<string, Asset>;
  messages: ChatMessage[];
  initiative: Initiative;
  players: Player[];
  tool: ToolId;
  drawOpts: DrawOptions;
  fogOpts: FogOptions;
  buildOpts: BuildOptions;
  measureOpts: MeasureOptions;
  /**
   * The Spells tool: the spell it casts (a name in SPELL_FX), and the token of the character it's
   * cast as when it was picked from their card's Spells list (cast from there, using up a prayer).
   */
  spellOpts: {
    spell: string;
    caster?: string | null;
    /** Casting as a character, a spell that can take more points: the level it's cast at (null: its own). */
    level?: number | null;
    /** How many rounds a spell left on the map lasts, as chosen for it (null: until it's ended). */
    lasts?: { spell: string; rounds: number | null } | null;
    /** Not a spell: the step a character's magic weapon gives, being drawn out from `caster` (party.ts startStep). The weapon's name. */
    step?: string | null;
    /** The GM casting in secret: only the GM sees it (an effect plays on their screen alone; a spell that stays is hidden). */
    secret?: boolean;
  };
  /**
   * Set while the GM is lining the grid up by drawing a box on the map: how many
   * squares across the box will cover.
   */
  gridAlign: { cells: number } | null;
  /** Map files dropped or pasted onto the board, waiting in the new-scene dialog. */
  mapImport: File[] | null;
  /**
   * The Dungeondraft data dialog for a scene (AttachDungeondraft), opened from a drop, the picker,
   * the scene editor, the Season notes or the import report: `files` a project file (and maybe its
   * .dd2vtt) already chosen, `mode` "check" to look at data the scene already has.
   */
  attachDD: AttachDDRequest | null;
  /** GM: table displays follow this tab's view of the live scene (otherwise they show all of it). */
  displayFollow: boolean;
  /** The server is running a newer Tabletop than this tab: it should reload. */
  outdated: boolean;
  /** This device shows maps as drawn, without their season (a slow device, say). */
  seasonsOff: boolean;
  /** Whether this device opens whole big maps when zoomed in: by its memory, always, or never (room/mapPicture.ts). */
  sharpMaps: SharpMaps;
  /** This device offers the map in 3D (a 3D button by the zoom buttons; off to begin with). A table display: its link asks for it. */
  map3d: boolean;
  /** The map is showing in 3D on this device now (only while map3d is on). */
  view3d: boolean;
  /** In 3D, characters stand as their pose's 3D model when it has one (off: pictures only, on this device). */
  models3d: boolean;
  /** How much of each map (by asset id) is open ground, once a season has analysed it. */
  mapOutdoor: Record<string, number>;
  /** Each scene's Dungeondraft data state on this device (by scene id), for the Season notes (6.1). */
  mapDataState: Record<string, SceneDataState>;
  /** The current scene's map picture on this device: loading, failed or there, and its season being made. */
  mapLoad: MapLoad;
  /** This table's own settings, as the room sent them: its loading lines, and for the GM where its Dungeon is. */
  table: TableSettings;
  /**
   * Build › Select: how many objects and doors are selected (doors counting windows and secret
   * doors; `windows` says how many of them are windows), and whether they can grow or shrink.
   */
  buildSel: { objects: number; doors: number; windows: number; canGrow: boolean; canShrink: boolean };
  /** This tab holds objects copied in Build › Select (so Paste has something to paste). */
  buildClip: boolean;
  /** What this device's mouse wheel does over objects in the Build tool (remembered in the browser). */
  wheelTurns: WheelPref;
  /**
   * Build › Objects and Select: objects go on whole squares (on to begin with), or anywhere,
   * to a sixteenth of a square, when it's off (remembered in the browser).
   */
  objectSnap: boolean;
  /**
   * Tokens this device puts down or lets go of snap to the grid, where the scene snaps (on to
   * begin with). Off, they go exactly where they're put, as with Alt held: for touch screens,
   * which have no Alt (remembered in the browser).
   */
  tokenSnap: boolean;
  /** GM, lighting on: the light picked on the map (its marker clicked), for its colour and flicker. */
  lightPick: { sceneId: string; index: number } | null;
  /** GM: Add a light was clicked (Edit scene › Lighting): the next click on that scene's map places one. */
  lightAdd: { sceneId: string } | null;
  /**
   * GM: Take the party here was clicked, on a scene players aren't on: the next click on that
   * scene's map is where the party arrives (levels.ts takeParty). With `tokens` (Send here, the
   * party split), only those arrive, and `users`, the people who play them, see that scene; with
   * `characters`, those characters' tokens are put down there too (they had none where anyone is).
   */
  partyTake: { sceneId: string; tokens?: string[]; users?: string[]; characters?: string[] } | null;
  /** GM: the scene whose Send here list is open (from the party bar, or the Scenes panel's Send someone here). */
  sendPick: string | null;
  /** GM: the people sent to a scene apart from the party (userId to scene id); everyone else is on the live one. */
  placed: Record<string, string>;
  /**
   * The map's area is as narrow as a phone's (a phone, or a tablet beside the side panel): its
   * bars stack as on a phone, the character card in the selection bar's stack (useStageNarrow).
   */
  stageNarrow: boolean;
  /** GM: what the party's last rests and new days changed, the newest last, to take them back (for REST_UNDO_MS: undoRest). */
  restUndo: RestUndo[];
  /** GM: what failed on people's devices, newest first (shared/problems.ts). */
  problems: Problem[];
  /** The campaign's calendar (shared/calendar.ts), as this page may see it; null before the GM makes one. */
  calendar: Calendar | null;
  calendarVersion: number;
  /** A table display: the day at a glance shows until this time (ms), after the day changes. */
  dayCardUntil: number;
  /** Set while the note dialog is open: where a new note goes, or which note is being edited. */
  textPrompt: { x: number; y: number; fontSize: number; editId?: string; text?: string } | null;
  selection: string[];
  panel: PanelId | null;
  unread: number;
  canUndo: boolean;
  canRedo: boolean;
  zoom: number;
  toasts: Toast[];
  uploading: number;
  /** The party from their character sheets (refreshParty), or null before the first reading. */
  party: CharactersReply | null;
  /** GM: their own monsters and NPCs, for every room (library.ts), or null before they're read. */
  library: LibraryEntry[] | null;
  /** GM: the villains' dice they picked for their own rolls (gmDice.ts), or null before it's read. */
  gmDice: DiceSetId | null;
  /** GM: their campaign notes' list (vault.ts), or null before it's read. */
  vault: VaultIndex | null;
  /** GM: the campaign note open in Campaign notes (its path), or null for the list. */
  noteOpen: string | null;
  /** The handouts the GM has shown here, newest first. */
  handouts: Handout[];
  /** GM: tokens linked to campaign notes, token id to note path. */
  tokenNotes: Record<string, string>;
  /** GM: monsters' and NPCs' stats, entered by hand, token id to stats (shared/tokenStats.ts). */
  tokenStats: Record<string, TokenStats>;
  /** GM: the token whose stats are being filled in. */
  statsEditing: string | null;
  /** GM: the tokens chosen to move to another room (ui/MoveRoom.tsx), while its window is open. */
  moveRoom: string[] | null;
  /** GM: the scene chosen to move to another room (ui/MoveMap.tsx), while its window is open. */
  moveMap: string | null;
  /** The opening crawl on screen (crawl.ts): the one the room sent, or the GM's own preview. */
  crawl: CrawlShow | null;
  /** GM: the Opening crawl window is open; `text`, the words to start it with (a campaign note's). */
  crawlEdit: { text?: string; from?: string } | null;
  /** GM: what each kind of creature starts with, in every room, or null before it's read. */
  creatureStats: Record<string, TokenStats> | null;
  /**
   * What the party, and each of its characters, has explored of each scene with lighting on, by
   * exploreSlot (shared/explore.ts); replaced, never changed in place.
   */
  explored: Record<string, Explored>;
}

/** The buttons of Build › Select's bars. */
export type BuildAction =
  | "turnLeft"
  | "turnRight"
  | "turn90"
  | "smaller"
  | "bigger"
  | "duplicate"
  | "copy"
  | "paste"
  | "delete"
  | "deselect";

/** What the board exposes to the rest of the app. */
export interface BoardApi {
  viewCenter(): Point;
  centerOn(p: Point): void;
  /** Lights up a token on this screen alone (center: the map goes to it even in view); false when it stayed out of view on purpose. */
  spotlight(t: TokenItem, center?: boolean): boolean;
  fit(): void;
  zoomBy(factor: number): void;
  /** Build › Select: does what a button in its bars does. */
  buildAction(a: BuildAction): void;
  /** Build › Select: selects nothing. */
  clearBuildSelection(): void;
  /** Loads the scene's map picture again after it was given up on (the Try again button). */
  retryMap(): void;
  /** How long the board's layers took to draw since this was last asked, and how many draws (for ?fps). */
  drawStats(): { ms: number; draws: number };
  /** The scene as this page shows it, for the 3D view. */
  source3d(): Board3dSource;
}

/** Our changes to one item that the server hasn't confirmed yet. */
interface Pending {
  /** seq of our latest upsert or delete of the whole item; 0 when none is in flight. */
  all: number;
  /** field name -> seq of our latest patch that set it. */
  fields: Map<string, number>;
}

interface UndoEntry {
  /** The scene the change was made on: undo only ever acts on the scene you're looking at. */
  sceneId: string | null;
  redo: ItemOps;
  undo: ItemOps;
  /**
   * A change to the scene itself that belongs to the same step (covering it in fog, a
   * new map): just the settings it changed, as they were before and after.
   */
  scene?: { before: ScenePatch; after: ScenePatch };
  /** Undo and redo worked out when they're used, from the items as they are then (build steps). */
  steps?: { undo: (items: ItemMap) => ItemOps; redo: (items: ItemMap) => ItemOps };
  /** Build steps that fold into this one (a burst of turning): which burst, and when the last came. */
  coalesce?: { key: string; at: number };
  /**
   * Switching the room's scenes between feet and metres (Room settings): one step for all of
   * them, which undo reaches from whichever scene you're looking at. Each scene's unit before
   * and after; nothing else about its grid.
   */
  units?: { id: string; before: GridUnits; after: GridUnits }[];
}

/** Whether undo can reach this step from the scene you're looking at. */
function reachable(e: UndoEntry, view: string | null): boolean {
  return e.sceneId === view || !!e.units;
}

const MAX_MESSAGES = 300;
const MAX_UNDO = 200;
/** Big changes (clearing a scene's fog, say) are sent in pieces of this many operations. */
const OPS_PER_MESSAGE = 1000;
/** How long a ping may go unanswered before the connection is treated as dead. */
const PING_TIMEOUT_MS = 20_000;
/**
 * How long to wait for a connection to open and the room to arrive. Generous: the
 * room can be several megabytes, and a slow connection may take a while to fetch it.
 */
const HELLO_TIMEOUT_MS = 120_000;

/** Splits operations into pieces, keeping their order (upserts, then patches, then deletes). */
function chunkOps(ops: ItemOps, size: number): ItemOps[] {
  const flat: [keyof ItemOps, unknown][] = [
    ...(ops.upsert ?? []).map((x) => ["upsert", x] as [keyof ItemOps, unknown]),
    ...(ops.patch ?? []).map((x) => ["patch", x] as [keyof ItemOps, unknown]),
    ...(ops.delete ?? []).map((x) => ["delete", x] as [keyof ItemOps, unknown]),
  ];
  const out: ItemOps[] = [];
  for (let i = 0; i < flat.length; i += size) {
    const chunk: Record<string, unknown[]> = {};
    for (const [k, v] of flat.slice(i, i + size)) (chunk[k] ??= []).push(v);
    out.push(chunk as ItemOps);
  }
  return out;
}

/**
 * The settings that say which map a scene shows: what fog covers or uncovers. (Not the
 * grid, so undoing Cover all doesn't also undo a later grid alignment.)
 */
const MAP_FIELDS: (keyof Scene)[] = ["mapAssetId", "width", "height", "dungeon"];

/** A scene with some settings changed. A scene we don't have is only added when it's new. */
function mergeScene(scenes: Record<string, Scene>, patch: ScenePatch, create: boolean): Record<string, Scene> {
  const cur = scenes[patch.id];
  if (!cur && !create) return scenes;
  // A setting given as undefined never reaches the server (JSON leaves it out), so it
  // changes nothing here either.
  const set = Object.fromEntries(Object.entries(patch).filter(([, v]) => v !== undefined)) as ScenePatch;
  const next = { ...cur, ...set } as Scene & {
    season?: Scene["season"] | null;
    mapData?: Scene["mapData"] | null;
    mapRect?: Scene["mapRect"] | null;
    wallTexture?: Scene["wallTexture"] | null;
  };
  // A season of null means "turned off": the scene simply has none. The same for the
  // Dungeondraft data and the picture's rectangle: null removes them.
  if (next.season === null) delete next.season;
  if (next.mapData === null) delete next.mapData;
  if (next.mapRect === null) delete next.mapRect;
  if (next.wallTexture === null) delete next.wallTexture;
  // As on the server: a new picture (or none) drops the old one's rectangle unless the
  // change brings its own.
  if (cur && set.mapAssetId !== undefined && set.mapAssetId !== cur.mapAssetId && set.mapRect === undefined) {
    delete next.mapRect;
  }
  return { ...scenes, [patch.id]: next as Scene };
}

const SEASONS_OFF_KEY = "tabletop-seasons-off";
const WHEEL_TURNS_KEY = "tabletop-wheel-turns";
const OBJECT_SNAP_KEY = "tabletop-object-snap";
const TOKEN_SNAP_KEY = "tabletop-token-snap";

/** A table display's link asks for the map in 3D. */
function wants3d(): boolean {
  return typeof location !== "undefined" && displayWants3d(location.search);
}

const SHARP_MAPS_KEY = "tabletop-sharp-maps";

/** This device's setting for whole big maps (remembered in the browser): left to its memory unless it says. */
function loadSharpMaps(): SharpMaps {
  try {
    const v = localStorage.getItem(SHARP_MAPS_KEY);
    return v === "on" || v === "off" ? v : "auto";
  } catch {
    return "auto";
  }
}

/** Whether this device has seasonal looks turned off (remembered in the browser). */
function loadSeasonsOff(): boolean {
  try {
    return localStorage.getItem(SEASONS_OFF_KEY) === "1";
  } catch {
    return false;
  }
}

/** What this device's mouse wheel does over objects (remembered in the browser; "auto" to begin with). */
function loadWheelTurns(): WheelPref {
  try {
    const v = localStorage.getItem(WHEEL_TURNS_KEY);
    return v === "always" || v === "never" ? v : "auto";
  } catch {
    return "auto";
  }
}

/** Whether this device puts objects on whole squares in the Build tool (remembered in the browser; on to begin with). */
function loadObjectSnap(): boolean {
  try {
    return localStorage.getItem(OBJECT_SNAP_KEY) !== "0";
  } catch {
    return true;
  }
}

/** Whether tokens this device puts down snap to the grid (remembered in the browser; on to begin with). */
function loadTokenSnap(): boolean {
  try {
    return localStorage.getItem(TOKEN_SNAP_KEY) !== "0";
  } catch {
    return true;
  }
}

/**
 * Reloads the page for a newer version, unless it only just did (and was still told it's
 * out of date, perhaps an old copy of the page on its way out): then it tries again later.
 */
function reloadOnce(): void {
  let last = 0;
  try {
    last = Number(sessionStorage.getItem("tabletop-reloaded") ?? 0);
    sessionStorage.setItem("tabletop-reloaded", String(Date.now()));
  } catch {
    // No storage: go by time alone.
  }
  if (Date.now() - last < 60_000) setTimeout(() => location.reload(), 120_000);
  else location.reload();
}

function toMap<T extends { id: string }>(list: T[]): Record<string, T> {
  const out: Record<string, T> = {};
  for (const x of list) out[x.id] = x;
  return out;
}

export class RoomClient {
  readonly store: Store<RoomState>;
  board: BoardApi | null = null;
  /** The 3D view, while the map's showing in 3D (the zoom buttons and keys work it then). */
  view3d: View3dControls | null = null;

  private ws: WebSocket | null = null;
  private ready = false;
  private disposed = false;
  private attempts = 0;
  /** Connections in a row that timed out waiting for the room: each waits twice as long as the last. */
  private helloTimeouts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private heartbeat: ReturnType<typeof setInterval> | null = null;
  private lastPong = 0;
  private pingSentAt = 0;
  private connectedAt = 0;
  /** Names this browser tab to the server, which remembers the last seq it applied from it. */
  private readonly sid = randomId(16);
  private seq = 0;
  private pending = new Map<string, Pending>();
  /**
   * Every change we've sent, or will send once connected, that the server hasn't
   * confirmed yet, in seq order. After a reconnect the server says which of them it
   * already has; the rest are applied again on top of the fresh state and resent
   * under the same seq, so none is lost and none is applied twice.
   */
  private unacked: { seq: number; action: ClientAction }[] = [];
  /** Scene id -> seq of our latest change to it that the server hasn't echoed yet. */
  private scenePending = new Map<string, number>();
  /** Seq of our latest initiative change the server hasn't echoed yet (0: none). */
  private initPending = 0;
  private undoStack: UndoEntry[] = [];
  private redoStack: UndoEntry[] = [];
  private ephListeners = new Set<(from: string, e: Ephemeral) => void>();
  private stingListeners = new Set<(id: StingId) => void>();
  /** Takes the opening crawl down when it has run. */
  private crawlTimer: ReturnType<typeof setTimeout> | null = null;
  private toastSeq = 0;

  /** A table display: shows the live scene as players see it, and never changes anything. */
  readonly display: boolean;
  /** The GM sent everyone to another room (RoomPage goes there). */
  onGoto: ((room: { id: string; name: string }) => void) | null = null;

  constructor(
    readonly roomId: string,
    private profile: Profile,
    private readonly displayKey: string | null = null,
  ) {
    this.display = displayKey !== null;
    this.store = new Store<RoomState>({
      status: "connecting",
      me: null,
      room: null,
      scenes: {},
      activeSceneId: null,
      viewSceneId: null,
      items: {},
      assets: {},
      messages: [],
      initiative: { entries: [], turn: 0, round: 1 },
      players: [],
      tool: "select",
      drawOpts: { shape: "pen", color: profile.color, width: 4, fill: false },
      fogOpts: { mode: "reveal", shape: "brush", brush: 2, snap: true, preview: false, lookAs: null },
      buildOpts: {
        mode: "building",
        shape: { building: "rect", terrain: "brush" },
        floor: { building: "s", terrain: "g" },
        brush: 1,
        walls: {},
        wallMode: "add",
        doorStyle: "door",
        stamp: "table",
        stampSize: 1,
        stampDeg: 0,
        stampMode: "place",
        scatter: { brush: 4, density: "medium", mix: true },
        selectReturn: null,
      },
      measureOpts: { shape: "ruler", keep: false },
      spellOpts: { spell: "Magic Missile" },
      lightPick: null,
      lightAdd: null,
      partyTake: null,
      sendPick: null,
      placed: {},
      stageNarrow: false,
      restUndo: [],
      problems: [],
      calendar: null,
      calendarVersion: 0,
      dayCardUntil: 0,
      textPrompt: null,
      mapImport: null,
      attachDD: null,
      displayFollow: false,
      outdated: false,
      // A table display always shows the season, like any player's screen: one opened in the
      // GM's own browser mustn't take on the GM's "seasons off" for this device.
      seasonsOff: displayKey === null && loadSeasonsOff(),
      sharpMaps: loadSharpMaps(),
      map3d: displayKey === null ? loadMap3d() : wants3d(),
      models3d: displayKey === null ? loadModels3d() : true,
      view3d: displayKey === null ? loadMap3d() && loadView3d() : wants3d(),
      mapOutdoor: {},
      mapDataState: {},
      mapLoad: NO_MAP_LOAD,
      table: NO_TABLE_SETTINGS,
      buildSel: { objects: 0, doors: 0, windows: 0, canGrow: false, canShrink: false },
      buildClip: false,
      wheelTurns: displayKey === null ? loadWheelTurns() : "auto",
      objectSnap: displayKey === null ? loadObjectSnap() : true,
      tokenSnap: displayKey === null ? loadTokenSnap() : true,
      gridAlign: null,
      selection: [],
      panel: typeof window !== "undefined" && window.innerWidth >= 900 && displayKey === null ? "chat" : null,
      unread: 0,
      canUndo: false,
      canRedo: false,
      zoom: 1,
      toasts: [],
      uploading: 0,
      party: null,
      library: null,
      gmDice: null,
      vault: null,
      noteOpen: null,
      handouts: [],
      tokenNotes: {},
      tokenStats: {},
      statsEditing: null,
      moveRoom: null,
      moveMap: null,
      crawl: null,
      crawlEdit: null,
      creatureStats: null,
      explored: {},
    });
  }

  get state(): RoomState {
    return this.store.state;
  }

  get isGm(): boolean {
    return this.state.me?.role === "gm";
  }

  get viewScene(): Scene | null {
    const s = this.state;
    return s.viewSceneId ? (s.scenes[s.viewSceneId] ?? null) : null;
  }

  // ---------------------------------------------------------------- connection

  connect(): void {
    if (this.disposed) return;
    const p = this.profile;
    const proto = location.protocol === "https:" ? "wss:" : "ws:";
    // v: the protocol version this code speaks (3: objects at any angle and size). b: its
    // build, so the server can say when this tab is out of date.
    const qs = new URLSearchParams({
      uid: p.uid,
      name: p.name,
      color: p.color,
      sid: this.sid,
      v: String(PROTOCOL_VERSION),
      b: BUILD_ID,
    });
    if (this.displayKey !== null) qs.set("display", this.displayKey);
    const ws = new WebSocket(`${proto}//${location.host}/api/rooms/${this.roomId}/ws?${qs}`);
    this.ws = ws;
    this.ready = false;
    this.connectedAt = Date.now();
    this.pingSentAt = 0;
    ws.onopen = () => {
      this.lastPong = Date.now();
    };
    ws.onmessage = (ev) => {
      if (this.ws !== ws) return;
      if (ev.data === "pong") {
        this.lastPong = Date.now();
        return;
      }
      let msg: ServerMsg;
      try {
        msg = JSON.parse(ev.data as string) as ServerMsg;
      } catch {
        return;
      }
      this.lastPong = Date.now();
      this.onServer(msg);
    };
    ws.onclose = (ev) => {
      if (this.ws !== ws) return;
      this.ws = null;
      this.ready = false;
      if (this.disposed) return;
      if (ev.code === CLOSE_NOT_FOUND) return this.store.set({ status: "notfound" });
      if (ev.code === CLOSE_DELETED) return this.store.set({ status: "deleted" });
      const st = this.state.status;
      if (st === "notfound" || st === "deleted") return;
      this.store.set({ status: this.state.me ? "reconnecting" : "connecting" });
      this.scheduleReconnect();
    };
    if (!this.heartbeat) {
      this.heartbeat = setInterval(() => this.checkHeartbeat(), 15_000);
      document.addEventListener("visibilitychange", this.onVisibility);
      window.addEventListener("online", this.onVisibility);
    }
  }

  private scheduleReconnect(): void {
    if (this.reconnectTimer || this.disposed) return;
    const delay = Math.min(10_000, 500 * 2 ** this.attempts) + Math.random() * 400;
    this.attempts++;
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      this.connect();
    }, delay);
  }

  private ping(ws: WebSocket): void {
    ws.send("ping");
    this.pingSentAt = Date.now();
  }

  /** A ping that went unanswered: the connection is dead even though it looks open. */
  private pingUnanswered(): boolean {
    return this.pingSentAt > 0 && this.lastPong < this.pingSentAt && Date.now() - this.pingSentAt > PING_TIMEOUT_MS;
  }

  private restart(): void {
    this.ws?.close();
    this.ws = null;
    this.ready = false;
    this.pingSentAt = 0;
    this.store.set({ status: "reconnecting" });
    this.scheduleReconnect();
  }

  /**
   * Runs every 15 s, or as rarely as once a minute in a background tab. A quiet
   * room isn't a dead one, so only an unanswered ping counts as dead. Until the room
   * has arrived there's no pinging: a pong would queue behind a big room on a slow
   * connection, so only the (much longer) hello timeout applies.
   */
  private checkHeartbeat(): void {
    const ws = this.ws;
    if (!ws) return;
    if (!this.ready) {
      const wait = HELLO_TIMEOUT_MS * 2 ** Math.min(this.helloTimeouts, 4);
      if (ws.readyState <= WebSocket.OPEN && Date.now() - this.connectedAt > wait) {
        this.helloTimeouts++;
        this.restart();
      }
      return;
    }
    if (ws.readyState !== WebSocket.OPEN) return;
    if (this.pingUnanswered()) return this.restart();
    if (this.lastPong >= this.pingSentAt) this.ping(ws);
  }

  private onVisibility = (): void => {
    if (document.visibilityState !== "visible" || this.disposed) return;
    const st = this.state.status;
    if (st === "notfound" || st === "deleted") return;
    const ws = this.ws;
    if (!ws || ws.readyState > WebSocket.OPEN) {
      if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
      this.attempts = 0;
      this.connect();
    } else if (ws.readyState === WebSocket.OPEN && this.ready) {
      // Back from sleep, the socket may be dead without knowing it. Ask, and give up
      // on it quickly if there's no answer. (Still loading the room: the hello
      // timeout looks after that.)
      this.ping(ws);
      const sent = this.pingSentAt;
      setTimeout(() => {
        if (this.ws === ws && this.lastPong < sent) this.restart();
      }, 5000);
    }
  };

  dispose(): void {
    this.disposed = true;
    if (this.partyTimer) clearInterval(this.partyTimer);
    if (this.reconnectTimer) clearTimeout(this.reconnectTimer);
    if (this.heartbeat) clearInterval(this.heartbeat);
    if (this.crawlTimer) clearTimeout(this.crawlTimer);
    this.crawlTimer = null;
    document.removeEventListener("visibilitychange", this.onVisibility);
    window.removeEventListener("online", this.onVisibility);
    this.ws?.close();
    this.ws = null;
  }

  /**
   * Makes a change: shows it here at once, sends it (or, offline, keeps it for the
   * next connection), and keeps it until the server confirms it.
   */
  private submit(action: ClientAction, seq = ++this.seq): void {
    if (this.display) return;
    this.unacked.push({ seq, action });
    this.effect(action, seq);
    if (this.ready && this.ws?.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify({ ...action, seq } as ClientMsg));
    }
  }

  /** What a change looks like here before the server has confirmed it. */
  private effect(action: ClientAction, seq: number): void {
    switch (action.t) {
      case "items": {
        const { scene } = action;
        this.markPending(action, seq);
        if (scene) this.scenePending.set(scene.id, seq);
        this.store.set((s) => {
          const items = applyOps(s.items, action);
          const selection = s.selection.filter((id) => items[id]);
          return {
            items,
            selection: selection.length === s.selection.length ? s.selection : selection,
            ...(scene ? { scenes: mergeScene(s.scenes, scene, false) } : {}),
          };
        });
        return;
      }
      case "scene.upsert":
        this.scenePending.set(action.scene.id, seq);
        this.store.set((s) => ({ scenes: mergeScene(s.scenes, action.scene, !!action.create) }));
        return;
      case "initiative.op":
        this.initPending = seq;
        this.store.set((s) => ({ initiative: applyInitOp(s.initiative, action.op) }));
        return;
      case "room.update": {
        const room = this.state.room;
        if (room) {
          this.store.set({
            room: { ...room, name: action.name ?? room.name, settings: { ...room.settings, ...action.settings } },
          });
        }
        return;
      }
      case "asset.rename": {
        const asset = this.state.assets[action.id];
        if (asset) this.store.set((s) => ({ assets: { ...s.assets, [action.id]: { ...asset, name: action.name } } }));
        return;
      }
      case "asset.delete":
        this.store.set((s) => {
          const assets = { ...s.assets };
          delete assets[action.id];
          return { assets };
        });
        return;
      default:
        return;
    }
  }

  /** The server has handled every change up to and including `seq`. */
  private confirm(seq: number): void {
    let n = 0;
    while (n < this.unacked.length && this.unacked[n].seq <= seq) n++;
    if (n) this.unacked.splice(0, n);
  }

  /**
   * Whether a scene from the server should replace ours: not while a change of ours to
   * it is unconfirmed, unless this is the echo of (or correction to) that change.
   */
  private sceneSettled(id: string, echoSeq: number | undefined): boolean {
    const waiting = this.scenePending.get(id);
    if (waiting === undefined) return true;
    if (echoSeq === undefined || echoSeq < waiting) return false;
    this.scenePending.delete(id);
    return true;
  }

  /** Problems this page has told of already (each once a page), by where and message. */
  private problemsTold = new Set<string>();

  /**
   * Tells the GM that something couldn't be shown on this device (a bar or panel, the page):
   * each problem once a page, and only while connected. A table display tells too.
   */
  reportProblem(where: string, err: unknown): void {
    const message = (err instanceof Error ? err.message || err.name : String(err)).slice(0, 300) || "An error with no message";
    const key = `${where}|${message}`;
    if (this.problemsTold.has(key) || this.problemsTold.size >= 20) return;
    if (!this.ready || this.ws?.readyState !== WebSocket.OPEN) return;
    this.problemsTold.add(key);
    const touch = typeof navigator !== "undefined" && navigator.maxTouchPoints > 1;
    const device = deviceOf(typeof navigator !== "undefined" ? navigator.userAgent : "", touch);
    this.ws.send(JSON.stringify({ t: "problem", where, message, device }));
  }

  /** GM: the list of problems on devices is cleared, for everyone. */
  clearProblems(): void {
    if (!this.isGm) return;
    this.store.set({ problems: [] });
    this.submit({ t: "problems.clear" });
  }

  sendEph(e: Ephemeral): void {
    if (this.display) return;
    if (this.ready && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: "eph", e }));
  }

  onEph(fn: (from: string, e: Ephemeral) => void): () => void {
    this.ephListeners.add(fn);
    return () => this.ephListeners.delete(fn);
  }

  /**
   * GM: one hit (shared/sounds.ts STINGS) for everyone else here, now; this tab plays its own. Only
   * while connected: one held back and sent after a reconnect would come late.
   */
  sting(id: StingId): void {
    if (!this.isGm || this.display) return;
    if (this.ready && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: "sting", id } satisfies ClientMsg));
  }

  /** A hit the GM just fired. */
  onSting(fn: (id: StingId) => void): () => void {
    this.stingListeners.add(fn);
    return () => this.stingListeners.delete(fn);
  }

  // ---------------------------------------------------------------- the opening crawl

  /** Puts a crawl on this page's screen (or with null, takes it down), and sees that it ends. */
  private setCrawl(crawl: CrawlShow | null): void {
    if (this.crawlTimer) clearTimeout(this.crawlTimer);
    this.crawlTimer = null;
    this.store.set({ crawl });
    // Running, it comes down by itself when it has run. A still page (reduced motion) stays until
    // it's closed, but on a table display, where nobody could close it.
    if (!crawl || crawl.since === null || (crawl.still && !this.display)) return;
    const { id } = crawl;
    this.crawlTimer = setTimeout(() => {
      this.crawlTimer = null;
      if (this.state.crawl?.id === id) this.store.set({ crawl: null });
    }, Math.max(0, crawlMs(crawl.text, crawl.speed) - crawlAt(crawl)));
  }

  private sendCrawl(msg: Extract<ClientMsg, { t: "crawl" }>): boolean {
    if (!this.ready || this.ws?.readyState !== WebSocket.OPEN) return false;
    this.ws.send(JSON.stringify(msg));
    return true;
  }

  /**
   * GM: plays the opening crawl for everyone in the room, now. It shows here when the room sends it
   * back, as it does to everyone, so what the GM sees is what went out. Only while connected: one
   * held back and sent after a reconnect would come late. False when there was nothing to send, or
   * no way to send it.
   */
  playCrawl(title: string, text: string, speed: CrawlSpeed, look: CrawlLook): boolean {
    if (!this.isGm || this.display) return false;
    const words = cleanCrawlText(text);
    if (!words) return false;
    if (this.sendCrawl({ t: "crawl", op: "play", title: cleanCrawlTitle(title), text: words, speed, look })) return true;
    this.toast("You're not connected, so the players wouldn't see it. Try again in a moment.", "error");
    return false;
  }

  /** GM: plays it on this page alone, to see how it looks and how long it runs. Nothing is sent. */
  previewCrawl(title: string, text: string, speed: CrawlSpeed, look: CrawlLook): void {
    if (!this.isGm || this.display) return;
    const words = cleanCrawlText(text);
    if (!words) return;
    this.setCrawl({ id: "preview", title: cleanCrawlTitle(title), text: words, speed, look, preview: true, still: crawlStill(), at: 0, since: Date.now() });
  }

  /** GM: holds the crawl on screen where it is, for everyone (a preview: here). */
  pauseCrawl(): void {
    const c = this.state.crawl;
    if (!c || !this.isGm || c.since === null) return;
    const at = Math.round(crawlAt(c));
    this.setCrawl({ ...c, at, since: null });
    if (!c.preview) this.sendCrawl({ t: "crawl", op: "pause", id: c.id, at });
  }

  /** GM: carries on with a paused crawl, for everyone (a preview: here). */
  resumeCrawl(): void {
    const c = this.state.crawl;
    if (!c || !this.isGm || c.since !== null) return;
    this.setCrawl({ ...c, since: Date.now() });
    if (!c.preview) this.sendCrawl({ t: "crawl", op: "resume", id: c.id, at: c.at });
  }

  /** GM: takes the crawl down for everyone (a preview: here). */
  stopCrawl(): void {
    const c = this.state.crawl;
    if (!c || !this.isGm) return;
    this.setCrawl(null);
    if (!c.preview) this.sendCrawl({ t: "crawl", op: "stop", id: c.id });
  }

  /** Anyone: takes the crawl off this page's own screen. Everyone else's carries on. */
  closeCrawl(): void {
    if (this.state.crawl) this.setCrawl(null);
  }

  /** What the room sends of a crawl: the one to play, or a pause, a carrying on or a stop for the one on screen. */
  private onCrawl(msg: Extract<ServerMsg, { t: "crawl" }>): void {
    if (msg.op === "play") {
      const look = isCrawlLook(msg.look) ? msg.look : CRAWL_LOOK;
      this.setCrawl({ id: msg.id, title: msg.title, text: msg.text, speed: msg.speed, look, preview: false, still: crawlStill(), at: 0, since: Date.now() });
      return;
    }
    const c = this.state.crawl;
    if (!c || c.id !== msg.id) return;
    if (msg.op === "stop") this.setCrawl(null);
    else if (msg.op === "pause") {
      // Already held there (the GM's own page): nothing jumps.
      if (c.since !== null || c.at !== msg.at) this.setCrawl({ ...c, at: msg.at, since: null });
    } else if (c.since === null) this.setCrawl({ ...c, at: msg.at, since: Date.now() });
  }

  // ---------------------------------------------------------------- server messages

  private onServer(msg: ServerMsg): void {
    const s = this.state;
    switch (msg.t) {
      case "hello": {
        this.attempts = 0;
        this.startParty();
        this.helloTimeouts = 0;
        const scenes = toMap(msg.scenes);
        const items = toMap(msg.items);
        const gm = msg.you.role === "gm";
        if (gm) void this.refreshCreatureStats();
        const view =
          gm && s.viewSceneId && scenes[s.viewSceneId] ? s.viewSceneId : (msg.activeSceneId ?? msg.scenes[0]?.id ?? null);
        this.pending.clear();
        this.scenePending.clear();
        this.initPending = 0;
        // Changes the server never got (lost with the old connection, or made offline):
        // apply them again on top of the fresh state and send them.
        const replay = this.unacked.filter((u) => u.seq > (msg.lastSeq ?? 0));
        this.unacked = [];
        // This table's own settings. Dungeon's address is also kept where the links and the bridge read it,
        // and a home table's where invite links are made (it's only sent to the GM: nobody else's changes).
        // From where this page is: a Dungeon beside a table on the GM's own computer has no address but that.
        const table = cleanTableSettings(msg.table, typeof location === "undefined" ? null : location);
        setDungeonUrl(table.dungeon);
        if (table.home) setHomeAddress(table.home);
        this.store.set({
          status: "open",
          me: msg.you,
          room: msg.room,
          table,
          scenes,
          activeSceneId: msg.activeSceneId,
          viewSceneId: view,
          items,
          assets: toMap(msg.assets),
          messages: msg.messages,
          initiative: msg.initiative,
          handouts: msg.handouts ?? [],
          placed: msg.placed ?? {},
          tokenNotes: msg.tokenNotes ?? {},
          tokenStats: msg.tokenStats ?? {},
          players: msg.players,
          selection: s.selection.filter((id) => items[id]),
          tool: !gm && GM_TOOLS.includes(s.tool) ? "select" : s.tool,
          explored: Object.fromEntries(
            Object.entries(msg.explored ?? {}).map(([slot, e]) => {
              const total = keyCells(e.key);
              return [slot, { key: e.key, bits: textToBits(e.bits, total), ...(e.lit !== undefined ? { lit: textToBits(e.lit, total) } : {}) }];
            }),
          ),
        });
        document.title = `${msg.room.name} · Tabletop`;
        this.ready = true;
        for (const u of replay) this.submit(u.action, u.seq);
        this.refreshUndoFlags();
        return;
      }

      case "items":
        this.applyServerItems(msg);
        return;

      case "scene.upsert": {
        // While an edit of ours to this scene is unconfirmed, older versions (our own
        // earlier edits, or someone else's the server ordered before ours) are stale.
        const echo = msg.by === s.me?.connId ? msg.seq : undefined;
        if (!this.sceneSettled(msg.scene.id, echo)) return;
        this.store.set({ scenes: { ...s.scenes, [msg.scene.id]: msg.scene } });
        return;
      }

      case "scene.delete": {
        this.scenePending.delete(msg.id);
        // A units step (every scene at once) goes once none of the scenes it switched is left.
        const keep = (e: UndoEntry) => (e.units ? e.units.some((u) => u.id !== msg.id && s.scenes[u.id]) : e.sceneId !== msg.id);
        this.undoStack = this.undoStack.filter(keep);
        this.redoStack = this.redoStack.filter(keep);
        const scenes = { ...s.scenes };
        delete scenes[msg.id];
        const items: ItemMap = {};
        for (const [id, item] of Object.entries(s.items)) if (item.sceneId !== msg.id) items[id] = item;
        const view = s.viewSceneId === msg.id ? (s.activeSceneId !== msg.id ? s.activeSceneId : null) : s.viewSceneId;
        this.store.set({ scenes, items, viewSceneId: view, selection: s.selection.filter((id) => items[id]) });
        this.refreshUndoFlags();
        return;
      }

      case "scene.active": {
        if (this.isGm) {
          this.store.set({ activeSceneId: msg.id, viewSceneId: s.viewSceneId ?? msg.id });
        } else {
          this.pending.clear();
          this.store.set({
            activeSceneId: msg.id,
            viewSceneId: msg.id,
            scenes: msg.scene ? { [msg.scene.id]: msg.scene } : {},
            items: toMap(msg.items ?? []),
            selection: [],
          });
        }
        this.refreshUndoFlags();
        return;
      }

      case "asset.upsert":
        this.store.set({ assets: { ...s.assets, [msg.asset.id]: msg.asset } });
        return;

      case "asset.delete": {
        const assets = { ...s.assets };
        delete assets[msg.id];
        this.store.set({ assets });
        // A picture deleted (here or in another tab: Update from Dungeon, say) is never put back by undo.
        const names = (p: ScenePatch) => p.mapAssetId === msg.id || p.mapData?.assetId === msg.id;
        this.forgetPictureSteps((e) => !!e.scene && (names(e.scene.before) || names(e.scene.after)));
        return;
      }

      case "room":
        this.store.set({ room: msg.room });
        document.title = `${msg.room.name} · Tabletop`;
        return;

      case "initiative": {
        // As with scenes: keep our own unconfirmed change until its echo arrives.
        if (this.initPending) {
          const echo = msg.by === s.me?.connId ? msg.seq : undefined;
          if (echo === undefined || echo < this.initPending) return;
          this.initPending = 0;
        }
        this.store.set({ initiative: msg.initiative });
        return;
      }

      case "ack":
        this.confirm(msg.seq);
        return;

      case "chat": {
        const messages = [...s.messages, msg.message].slice(-MAX_MESSAGES);
        const away = s.panel !== "chat";
        this.store.set({ messages, unread: away ? s.unread + 1 : 0 });
        if (msg.message.kind === "roll") for (const fn of this.rollWatchers) fn(msg.message);
        if (away && msg.message.kind === "roll") {
          this.pushToast({ kind: "roll", text: "", message: msg.message }, 6000);
        } else if (away) {
          this.pushToast({ kind: "info", text: `${msg.message.name}: ${msg.message.text}` }, 4000);
        }
        return;
      }

      case "players":
        this.store.set({ players: msg.players });
        return;

      case "explore": {
        const total = keyCells(msg.key);
        if (!total) return;
        if (msg.reset) {
          // Every explored map of the scene: the party's and its characters'.
          const kept = Object.fromEntries(Object.entries(s.explored).filter(([slot]) => !isSceneSlot(slot, msg.sceneId)));
          this.store.set({ explored: { ...kept, [msg.sceneId]: { key: msg.key, bits: emptyBits(total) } } });
          return;
        }
        const slot = exploreSlot(msg.sceneId, msg.who);
        if (msg.bits !== undefined) {
          const lit = msg.litBits !== undefined ? { lit: textToBits(msg.litBits, total) } : {};
          this.store.set({ explored: { ...s.explored, [slot]: { key: msg.key, bits: textToBits(msg.bits, total), ...lit } } });
          return;
        }
        const had = s.explored[slot]?.key === msg.key ? s.explored[slot] : null;
        const next = addExplored(had, msg.cells ?? [], msg.lit, total);
        if (had && !next.fresh.length && !next.freshLit.length) return;
        this.store.set({ explored: { ...s.explored, [slot]: { key: msg.key, bits: next.bits, ...(next.lit ? { lit: next.lit } : {}) } } });
        return;
      }

      case "eph":
        for (const fn of this.ephListeners) fn(msg.from, msg.e);
        return;

      case "sting":
        for (const fn of this.stingListeners) fn(msg.id);
        return;

      case "crawl":
        this.onCrawl(msg);
        return;

      case "goto":
        this.onGoto?.(msg.room);
        return;

      case "error":
        this.toast(msg.message, "error");
        return;

      case "problems":
        this.store.set({ problems: msg.problems });
        return;

      case "handouts": {
        this.store.set({ handouts: msg.handouts });
        const shown = msg.shown ? msg.handouts.find((h) => h.id === msg.shown) : undefined;
        // A player sees a new handout at once (unless they've a panel open), and hears of it either way.
        if (shown && s.me?.role !== "gm") {
          this.toast(`The GM showed you a handout: ${shown.title}`);
          if (!this.state.panel) this.setPanel("handouts");
        }
        return;
      }

      case "tokenNotes":
        this.store.set({ tokenNotes: msg.notes });
        return;

      case "placed":
        this.store.set({ placed: msg.placed });
        return;

      case "tokenStats": {
        const next = { ...this.state.tokenStats };
        if (msg.stats) next[msg.id] = msg.stats;
        else delete next[msg.id];
        this.store.set({ tokenStats: next });
        return;
      }

      case "calendar":
        if (msg.version !== this.state.calendarVersion) void this.refreshCalendar();
        return;

      case "party":
        void this.refreshParty();
        return;

      case "outdated":
        // A newer Tabletop is running. A table display (nothing to lose, and nobody at it
        // to click anything) reloads itself; anyone else gets a reload button.
        if (this.display) {
          reloadOnce();
        } else if (!s.outdated) {
          this.store.set({ outdated: true });
          this.toast("Tabletop has been updated. Reload this page to get the new version.");
        }
        return;

      case "closed":
        this.store.set({ status: msg.reason === "deleted" ? "deleted" : "notfound" });
        return;
    }
  }

  /**
   * Reconciles the server's item changes with our own unconfirmed ones.
   *
   * For each item we've changed we remember, per field, the seq of our latest
   * change to it (and separately for whole-item replacements and deletes). The
   * server applies everything in one order and tells us about it in that order, so:
   * - someone else's update to a field we changed and haven't had confirmed was
   *   ordered before our change (otherwise our echo would have come first), so our
   *   value wins and theirs is skipped for that field only;
   * - an echo of our own change applies except for fields we've changed again since.
   */
  private applyServerItems(msg: Extract<ServerMsg, { t: "items" }>): void {
    const s = this.state;
    const mine = msg.seq !== undefined && msg.by === s.me?.connId;
    const seq = mine ? msg.seq! : 0;
    const next: ItemMap = { ...s.items };
    // A refused change is corrected by the server's copy, whatever else we have in flight.
    for (const id of msg.refused ?? []) this.pending.delete(id);
    if (mine) this.confirm(seq);
    const scene = msg.scene && this.sceneSettled(msg.scene.id, mine ? seq : undefined) ? msg.scene : null;

    const wholeProtected = (id: string) => (this.pending.get(id)?.all ?? 0) > seq;
    const protectedFields = (id: string): string[] => {
      const p = this.pending.get(id);
      return p ? [...p.fields].filter(([, fs]) => fs > seq).map(([f]) => f) : [];
    };

    for (const item of msg.upsert ?? []) {
      if (wholeProtected(item.id)) continue;
      const keep = protectedFields(item.id);
      const local = next[item.id] as unknown as Record<string, unknown> | undefined;
      if (keep.length && local) {
        const merged = { ...item } as unknown as Record<string, unknown>;
        for (const f of keep) merged[f] = local[f];
        next[item.id] = merged as unknown as Item;
      } else {
        next[item.id] = item;
      }
    }
    for (const patch of msg.patch ?? []) {
      const cur = next[patch.id];
      if (!cur || wholeProtected(patch.id)) continue;
      const set = { ...patch.set } as Record<string, unknown>;
      for (const f of protectedFields(patch.id)) delete set[f];
      next[patch.id] = { ...cur, ...set } as Item;
    }
    for (const id of msg.delete ?? []) {
      // Our own newer re-creation of the item (an undo, say) outranks this delete.
      if (wholeProtected(id)) continue;
      delete next[id];
    }

    if (mine) {
      const touched = [...(msg.upsert ?? []).map((i) => i.id), ...(msg.patch ?? []).map((p) => p.id), ...(msg.delete ?? [])];
      for (const id of touched) this.settle(id, seq);
    }
    const selection = s.selection.filter((id) => next[id]);
    this.store.set({
      items: next,
      selection: selection.length === s.selection.length ? s.selection : selection,
      // In the same update as the items, so the map never shows between the two.
      ...(scene ? { scenes: { ...s.scenes, [scene.id]: scene } } : {}),
    });
  }

  /** Forgets the parts of our pending changes to an item that the echo for `seq` confirmed. */
  private settle(id: string, seq: number): void {
    const p = this.pending.get(id);
    if (!p) return;
    if (p.all && p.all <= seq) p.all = 0;
    for (const [f, fs] of p.fields) if (fs <= seq) p.fields.delete(f);
    if (!p.all && !p.fields.size) this.pending.delete(id);
  }

  private markPending(ops: ItemOps, seq: number): void {
    const entry = (id: string): Pending => {
      let p = this.pending.get(id);
      if (!p) {
        p = { all: 0, fields: new Map() };
        this.pending.set(id, p);
      }
      return p;
    };
    for (const item of ops.upsert ?? []) entry(item.id).all = seq;
    for (const p of ops.patch ?? []) {
      const e = entry(p.id);
      for (const f of Object.keys(p.set)) e.fields.set(f, seq);
    }
    for (const id of ops.delete ?? []) entry(id).all = seq;
  }

  // ---------------------------------------------------------------- item changes

  /**
   * Applies a change locally, sends it, and (by default) records it for undo. With a
   * `coalesce` key, a change of fields only folds into the step on top when that one is from
   * the same burst (turning a compass with the wheel, say), so one undo takes back the burst.
   * `held`: the burst is a drag still held down (the compass bar's dial), so a pause in it
   * doesn't start a new step.
   */
  change(ops: ItemOps, undoable = true, coalesce?: string, held = false): void {
    if (isEmptyOps(ops)) return;
    ops = this.withSpellsOn(ops);
    if (undoable) {
      const sceneId = this.sceneOf(ops);
      const now = Date.now();
      const top = this.undoStack.at(-1);
      if (
        coalesce !== undefined &&
        top &&
        isPatchOnly(ops) &&
        isPatchOnly(top.redo) &&
        isPatchOnly(top.undo) &&
        canFoldPlain(top, coalesce, sceneId, now, !this.redoStack.length, held)
      ) {
        // Undo goes back to how things were before the burst; redo to how it ended.
        top.undo = { patch: mergePatches(inverseOps(this.state.items, ops).patch ?? [], top.undo.patch!) };
        top.redo = { patch: mergePatches(top.redo.patch!, ops.patch!) };
        top.coalesce = { key: coalesce, at: now };
      } else {
        this.undoStack.push({
          sceneId,
          redo: ops,
          undo: inverseOps(this.state.items, ops),
          ...(coalesce !== undefined ? { coalesce: { key: coalesce, at: now } } : {}),
        });
        if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
        this.redoStack = [];
      }
    }
    this.applyLocal(ops);
    this.refreshUndoFlags();
  }

  /**
   * Deleting tokens deletes the spells on them too (those this page may delete): a spell is
   * nothing without its token.
   */
  private withSpellsOn(ops: ItemOps): ItemOps {
    const del = ops.delete;
    const me = this.state.me;
    if (!del?.length || !me) return ops;
    const gone = new Set(del.filter((id) => this.state.items[id]?.kind === "token"));
    if (!gone.size) return ops;
    const taken = new Set(del);
    const spells = Object.values(this.state.items)
      .filter((i) => i.kind === "drawing" && !!i.on && gone.has(i.on) && !taken.has(i.id) && canDelete(i, me))
      .map((i) => i.id);
    return spells.length ? { ...ops, delete: [...del, ...spells] } : ops;
  }

  /**
   * A change whose undo and redo are worked out when they're used, from the state as it
   * is then (a build step, which must never put back more than it changed). With a
   * `coalesce` key, it folds into the step on top when that one is from the same burst
   * (turning with the mouse wheel, say), so one undo takes back the whole burst. `held`: the
   * burst is a drag still held down (the scatter brush), one step however long it pauses.
   */
  changeWith(ops: ItemOps, sceneId: string, steps: NonNullable<UndoEntry["steps"]>, coalesce?: string, held = false): void {
    if (isEmptyOps(ops)) return;
    const now = Date.now();
    const top = this.undoStack.at(-1);
    if (coalesce !== undefined && top?.steps && canFold(top, coalesce, sceneId, now, !this.redoStack.length, held)) {
      top.steps = composeBuildUndo(top.steps, steps);
      top.coalesce = { key: coalesce, at: now };
    } else {
      this.undoStack.push({
        sceneId,
        redo: ops,
        undo: inverseOps(this.state.items, ops),
        steps,
        ...(coalesce !== undefined ? { coalesce: { key: coalesce, at: now } } : {}),
      });
      if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
      this.redoStack = [];
    }
    this.applyLocal(ops);
    this.refreshUndoFlags();
  }

  /** The scene a change belongs to. */
  private sceneOf(ops: ItemOps): string | null {
    const items = this.state.items;
    const id = ops.upsert?.[0]?.sceneId ?? items[ops.patch?.[0]?.id ?? ""]?.sceneId ?? items[ops.delete?.[0] ?? ""]?.sceneId;
    return id ?? this.state.viewSceneId;
  }

  /**
   * Sends item changes: in pieces when there are many, but with a scene change all in
   * one message, which the server applies completely or not at all. (A scene step only
   * touches one scene's items, and the server takes a whole scene's worth at once.)
   */
  private applyLocal(ops: ItemOps, scene?: ScenePatch): void {
    if (scene) {
      this.submit({ t: "items", ...ops, scene });
      return;
    }
    for (const chunk of chunkOps(ops, OPS_PER_MESSAGE)) this.submit({ t: "items", ...chunk });
  }

  private refreshUndoFlags(): void {
    const view = this.state.viewSceneId;
    const canUndo = this.undoStack.some((e) => reachable(e, view));
    const canRedo = this.redoStack.some((e) => reachable(e, view));
    if (canUndo !== this.state.canUndo || canRedo !== this.state.canRedo) this.store.set({ canUndo, canRedo });
  }

  /**
   * Undoes your latest change on the scene you're looking at (never on a scene you can't see),
   * or a switch of every scene between feet and metres.
   */
  undo(): void {
    // As in Dungeondraft, undo and redo leave nothing selected in Build › Select.
    this.board?.clearBuildSelection();
    const view = this.state.viewSceneId;
    const i = this.undoStack.findLastIndex((e) => reachable(e, view));
    if (i < 0) return;
    const [entry] = this.undoStack.splice(i, 1);
    this.redoStack.push(entry);
    if (entry.units) this.applyUnits(entry.units, "before");
    else this.applyStep(entry.steps ? entry.steps.undo(this.state.items) : entry.undo, this.keepUnits(entry.scene?.before));
    this.refreshUndoFlags();
  }

  redo(): void {
    this.board?.clearBuildSelection();
    const view = this.state.viewSceneId;
    const i = this.redoStack.findLastIndex((e) => reachable(e, view));
    if (i < 0) return;
    const [entry] = this.redoStack.splice(i, 1);
    this.undoStack.push(entry);
    if (entry.units) this.applyUnits(entry.units, "after");
    else this.applyStep(entry.steps ? entry.steps.redo(this.state.items) : entry.redo, this.keepUnits(entry.scene?.after));
    this.refreshUndoFlags();
  }

  /**
   * A scene step's grid (a new map records the whole grid) with the scene's unit as it is
   * now. Only switching the room's scenes between feet and metres changes units as a step,
   * and undo reaches that from any scene: undoing a map swap, before or after it, mustn't
   * bring back the other unit on one scene.
   */
  private keepUnits(patch: ScenePatch | undefined): ScenePatch | undefined {
    const current = patch?.grid && this.state.scenes[patch.id];
    if (!patch?.grid || !current) return patch;
    return { ...patch, grid: { ...patch.grid, unit: current.grid.unit, unitName: current.grid.unitName } };
  }

  /** Applies item changes together with a scene change: players never see one without the other. */
  private applyStep(ops: ItemOps, scene?: ScenePatch): void {
    if (!scene || !this.state.scenes[scene.id]) return this.applyLocal(ops);
    this.applyLocal(ops, scene);
  }

  /** Changes some of a scene's settings and its items as one undoable step. */
  changeScene(id: string, change: Omit<ScenePatch, "id">, ops: ItemOps): void {
    const current = this.state.scenes[id];
    if (!current) return;
    // A setting given as undefined is left alone (as the server would), never cleared.
    const set = Object.fromEntries(Object.entries(change).filter(([, v]) => v !== undefined)) as Omit<ScenePatch, "id">;
    // A new picture (or none) makes the rectangle stale (2.8): it goes in the same step, so
    // undoing the change puts it back.
    if (set.mapAssetId !== undefined && set.mapAssetId !== current.mapAssetId && current.mapRect && !("mapRect" in set)) {
      set.mapRect = null;
    }
    // And the link to Dungeon, which belongs to the picture Dungeon drew (the server drops it too).
    if (set.mapAssetId !== undefined && set.mapAssetId !== current.mapAssetId && current.dungeon && !("dungeon" in set)) {
      set.dungeon = null;
    }
    // Only the settings this changes: undo puts those back and leaves the rest alone.
    // Covering or uncovering also records the map it was done on, so undoing it after
    // the map was swapped puts that map back rather than uncovering the new one.
    const keys = new Set(Object.keys(set) as (keyof Scene)[]);
    if (keys.has("fogCover")) for (const k of MAP_FIELDS) keys.add(k);
    const before: ScenePatch = { id };
    const after: ScenePatch = { id };
    for (const k of keys) {
      // A setting the scene doesn't have (no season yet) is recorded as null, so undoing it
      // turns it off again (a missing key would leave it as it was).
      (before as Record<string, unknown>)[k] = current[k] ?? null;
      (after as Record<string, unknown>)[k] = (k in set ? (set as Record<string, unknown>)[k] : current[k]) ?? null;
    }
    this.undoStack.push({ sceneId: id, redo: ops, undo: inverseOps(this.state.items, ops), scene: { before, after } });
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
    this.applyStep(ops, after);
    this.refreshUndoFlags();
  }

  /**
   * Switches every scene measured in feet to metres (toMetric: 5 ft becomes 1.5 m), or every
   * one in metres back to feet, as one undoable step. Scenes in any other unit (squares, km)
   * are left alone. Returns how many scenes changed.
   */
  switchSceneUnits(toMetric: boolean): number {
    const list: NonNullable<UndoEntry["units"]> = [];
    for (const scene of Object.values(this.state.scenes)) {
      const after = switchUnits(scene.grid, toMetric);
      if (after) list.push({ id: scene.id, before: { unit: scene.grid.unit, unitName: scene.grid.unitName }, after });
    }
    if (!list.length) return 0;
    this.undoStack.push({ sceneId: null, redo: {}, undo: {}, units: list });
    if (this.undoStack.length > MAX_UNDO) this.undoStack.shift();
    this.redoStack = [];
    this.applyUnits(list, "after");
    this.refreshUndoFlags();
    return list.length;
  }

  /** Gives each scene (still here) its unit from one side of a switch; the rest of its grid stays as it is now. */
  private applyUnits(list: NonNullable<UndoEntry["units"]>, side: "before" | "after"): void {
    for (const u of list) {
      const scene = this.state.scenes[u.id];
      if (scene) this.updateScene(u.id, { grid: { ...scene.grid, ...u[side] } });
    }
  }

  /**
   * Cells of a scene's explore grid (`key`) the party (or with `who`, that character) has just
   * seen, and with `lit` those of them seen in colour (the rest only by nightvision): kept here
   * at once, so they aren't sent again, and sent to the Room, which tells everyone. A table
   * display only looks.
   */
  explore(sceneId: string, key: string, cells: number[], who = "", lit?: number[]): void {
    if (this.display || (!cells.length && !lit?.length)) return;
    const total = keyCells(key);
    const slot = exploreSlot(sceneId, who);
    const had = this.state.explored[slot]?.key === key ? this.state.explored[slot] : null;
    const next = addExplored(had, cells, lit, total);
    if (!next.fresh.length && !next.freshLit.length) return;
    this.store.set((s) => ({ explored: { ...s.explored, [slot]: { key, bits: next.bits, ...(next.lit ? { lit: next.lit } : {}) } } }));
    const batches = Math.max(1, Math.ceil(Math.max(next.fresh.length, next.freshLit.length) / MAX_EXPLORE_BATCH));
    for (let b = 0; b < batches; b++) {
      const part = (cells: number[]) => cells.slice(b * MAX_EXPLORE_BATCH, (b + 1) * MAX_EXPLORE_BATCH);
      this.submit({ t: "explore", sceneId, key, cells: part(next.fresh), ...(who ? { who } : {}), ...(lit ? { lit: part(next.freshLit) } : {}) });
    }
  }

  /** The character this browser plays (its sheet id, picked in the Party list), or null. The GM plays nobody. */
  get myCharacter(): string | null {
    const me = this.state.me;
    if (!me || me.role === "gm" || this.display) return null;
    return this.state.party?.characters.find((c) => c.players?.some((p) => p.userId === me.userId))?.id ?? null;
  }

  /** GM: the party, and every character, forgets what it's explored of a scene. */
  resetExplored(sceneId: string): void {
    if (!this.isGm || !this.state.scenes[sceneId]) return;
    this.submit({ t: "explore.reset", sceneId });
  }

  /**
   * Cover all (the whole scene goes dark for players) or Clear all (players see it
   * all): sets the scene's base cover and removes its fog shapes, in one undoable step.
   */
  resetFog(sceneId: string, cover: boolean): void {
    const scene = this.state.scenes[sceneId];
    if (!scene) return;
    const ids = Object.values(this.state.items)
      .filter((i) => i.kind === "fog" && i.sceneId === sceneId)
      .map((i) => i.id);
    this.changeScene(sceneId, { fogCover: cover }, ids.length ? { delete: ids } : {});
  }

  /**
   * Attaches, changes or (with null) removes a scene's Dungeondraft data for seasons, in one
   * undoable step. also: the picture's rectangle in its map, set in the same step.
   */
  setMapData(sceneId: string, md: SceneMapData | null, also: Pick<ScenePatch, "mapRect"> = {}): void {
    this.changeScene(sceneId, { ...also, mapData: md }, {});
  }

  nextZ(sceneId: string, kind: ItemKind): number {
    let z = 0;
    for (const item of Object.values(this.state.items)) {
      if (item.sceneId === sceneId && item.kind === kind && item.z >= z) z = item.z + 1;
    }
    return z;
  }

  minZ(sceneId: string, kind: ItemKind): number {
    let z = 0;
    for (const item of Object.values(this.state.items)) {
      if (item.sceneId === sceneId && item.kind === kind && item.z <= z) z = item.z - 1;
    }
    return z;
  }

  canMoveItem(item: Item): boolean {
    const s = this.state;
    if (!s.me || !s.room) return false;
    // A locked compass stays put even for the GM, until it's unlocked: that's what locking it is for.
    if (isCompass(item) && item.locked) return false;
    return canMove(item, s.me, s.room.settings);
  }

  /** GM: a compass rose in the middle of the view, two squares across, North up, selected. */
  addCompass(): TokenItem | null {
    const s = this.state;
    const scene = this.viewScene;
    if (!scene || !s.me || !this.isGm || !this.compassesFit(scene.id, 1)) return null;
    const raw = this.board?.viewCenter() ?? sceneMiddle(scene);
    const pos = this.tokenSnaps(scene) ? snapTokenCenter(raw, COMPASS_SIZE, scene.grid) : raw;
    const compass: TokenItem = {
      id: randomId(12),
      sceneId: scene.id,
      kind: "token",
      z: this.nextZ(scene.id, "token"),
      owner: s.me.userId,
      x: Math.round(pos.x * 100) / 100,
      y: Math.round(pos.y * 100) / 100,
      size: COMPASS_SIZE,
      rotation: 0,
      assetId: null,
      color: COMPASS_COLOR,
      label: COMPASS_LABEL,
      hidden: false,
      locked: false,
      rings: [],
      layer: "prop",
      art: "compass",
    };
    this.change({ upsert: [compass] });
    this.store.set({ selection: [compass.id], tool: "select" });
    return compass;
  }

  /**
   * How many of `n` more compasses a scene has room for. When it's fewer, says so: the server
   * would refuse the rest, and they'd vanish again without a word.
   */
  compassesFit(sceneId: string, n: number): number {
    const free = Math.max(0, LIMITS.compassesPerScene - compassesOn(Object.values(this.state.items), sceneId));
    if (free < n) this.toast(`A scene can have up to ${LIMITS.compassesPerScene} compasses. Delete one to add another.`, "error");
    return Math.min(n, free);
  }

  /**
   * The party from their character sheets (worker/characters.ts): read when the room opens and
   * every minute after while the page is in view, for tokens' cards, HP bars and rolls. A reading
   * that fails keeps the last one.
   */
  async refreshParty(): Promise<void> {
    if (this.disposed) return;
    try {
      const res = await fetch(`/api/rooms/${this.roomId}/characters`, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return;
      const party = (await res.json()) as CharactersReply;
      if (this.disposed || !Array.isArray(party?.characters)) return;
      // The sheets couldn't be read and the Worker had no last reading to give: keep this page's.
      const last = this.state.party;
      if (party.error && !party.characters.length && last?.configured && last.characters.length) {
        this.store.set({ party: { ...last, error: party.error } });
        return;
      }
      this.store.set({ party });
    } catch {
      // Offline: the next reading tries again.
    }
  }

  /** Reads the campaign's calendar again (on joining, when told it changed, and now and then). */
  async refreshCalendar(): Promise<void> {
    if (this.disposed) return;
    try {
      const res = await fetch(`/api/rooms/${this.roomId}/calendar`, { credentials: "same-origin", cache: "no-store" });
      if (!res.ok) return;
      const got = (await res.json()) as { calendar: Calendar | null; version: number };
      if (this.disposed || typeof got?.version !== "number") return;
      this.takeCalendar(got.calendar ?? null, got.version);
    } catch {
      // Offline: the next reading tries again.
    }
  }

  /** GM: the calendar as just changed here, and everyone told to read it again. */
  calendarChanged(calendar: Calendar | null, version: number): void {
    this.takeCalendar(calendar, version);
    if (!this.display) this.submit({ t: "calendar.changed", version });
  }

  /**
   * The calendar as just read or changed: kept, and acted on. A day moved to is announced with
   * what's on it (the GM's eyes-only events only to the GM), and on the GM's page scenes with a
   * season follow the calendar's when it's set to.
   */
  private takeCalendar(calendar: Calendar | null, version: number): void {
    const was = this.state.calendar;
    this.store.set({ calendar, calendarVersion: version });
    if (!calendar) return;
    if (was && was.today !== calendar.today) {
      if (this.display) this.store.set({ dayCardUntil: Date.now() + DAY_CARD_MS });
      else {
        const names = eventsOn(calendar, calendar.today, this.isGm).map((e) => e.name);
        if (names.length) this.toast(`Today: ${names.slice(0, 3).join(", ")}${names.length > 3 ? ` and ${names.length - 3} more` : ""}.`);
      }
    }
    if (this.isGm && calendar.seasonsFollow) this.followSeasons(calendar);
    if (this.isGm) this.followDayNight(calendar);
  }

  /** GM: every scene whose lighting follows the calendar's time of day turns to day or night with it. */
  private followDayNight(calendar: Calendar): void {
    const night = isNight(calendar);
    for (const scene of Object.values(this.state.scenes)) {
      const v = scene.vision;
      if (!v?.on || !v.followsDay) continue;
      if (v.daylight === !night && !!v.night === night) continue;
      this.updateScene(scene.id, { vision: { ...v, daylight: !night, ...(night ? { night: true } : { night: undefined }) } });
    }
  }

  /** GM: every scene with a season, not pinned, takes the calendar's season for the day. */
  private followSeasons(calendar: Calendar): void {
    const look = seasonLookOf(calendar, calendar.today);
    if (!look) return;
    for (const scene of Object.values(this.state.scenes)) {
      const season = scene.season;
      if (!season || season.pinned) continue;
      // In winter the snow lies as deep as it's fallen these last days, where the scene is.
      const level = look === "winter" ? snowDepth(calendar, calendar.today, scene.region === INDOORS ? undefined : scene.region) : season.level;
      if (season.look === look && season.level === level) continue;
      // The calendar's change, not a step of the GM's: it isn't put on the undo list (as day and night aren't).
      this.updateScene(scene.id, { season: { ...season, look, level } });
    }
  }

  private partyTimer: ReturnType<typeof setInterval> | null = null;

  private startParty(): void {
    if (this.partyTimer || typeof window === "undefined") return;
    void this.refreshParty();
    void this.refreshCalendar();
    let ticks = 0;
    this.partyTimer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      void this.refreshParty();
      if (++ticks % 5 === 0) void this.refreshCalendar();
    }, PARTY_MS);
  }

  /** The character a token stands for, as their sheet was last read; null for any other token. */
  characterOf(t: Pick<TokenItem, "character">): Character | null {
    const id = t.character;
    return id ? (this.state.party?.characters.find((c) => c.id === id) ?? null) : null;
  }

  /**
   * A new token, centred on `at` (snapped to the grid when the scene and this device snap,
   * unless `free`: Alt held as it's dropped) or near the middle of the view, clear of other tokens.
   */
  addToken(opts: Partial<Pick<TokenItem, "assetId" | "color" | "label" | "size" | "hidden" | "character" | "usualSize">>, at?: Point, free = false): TokenItem | null {
    const s = this.state;
    const scene = this.viewScene;
    if (!scene || !s.me || !s.room) return null;
    if (!this.isGm && !s.room.settings.playersCanAddTokens) {
      this.toast("The GM has turned off adding tokens.", "error");
      return null;
    }
    const size = opts.size ?? 1;
    const raw = at ?? this.board?.viewCenter() ?? sceneMiddle(scene);
    let pos = this.tokenSnaps(scene) && !(at && free) ? snapTokenCenter(raw, size, scene.grid) : raw;
    if (!at) pos = this.freeSpotNear(scene, pos, size);
    const token: TokenItem = {
      id: randomId(12),
      sceneId: scene.id,
      kind: "token",
      z: this.nextZ(scene.id, "token"),
      owner: s.me.userId,
      x: pos.x,
      y: pos.y,
      size,
      rotation: 0,
      assetId: opts.assetId ?? null,
      color: opts.color ?? s.me.color,
      label: opts.label ?? "",
      ...(opts.character ? { character: opts.character } : {}),
      // A character in a mount pose: the size they're to be again out of it.
      ...(opts.character && typeof opts.usualSize === "number" ? { usualSize: opts.usualSize } : {}),
      // Only the GM hides things from players.
      hidden: this.isGm && Boolean(opts.hidden),
      locked: false,
      rings: [],
    };
    this.change({ upsert: [token] });
    // A kind of creature with saved stats starts with them, unhurt (before it rolls initiative, which uses them).
    const saved = this.isGm && !token.character ? this.savedStatsFor(token.assetId) : null;
    if (saved) this.setTokenStats(token.id, freshCopy(saved));
    this.store.set({ selection: [token.id], tool: "select" });
    creaturesJoin(this, [token]);
    return token;
  }

  /**
   * The nearest grid position to `p` (spiralling outwards) where a token `size` squares across
   * covers no other token: on a square grid their squares don't overlap, on a hex grid their
   * circles don't (side by side is fine). Where there's no such spot nearby, `p` itself.
   */
  private freeSpotNear(scene: Scene, p: Point, size: number): Point {
    const g = scene.grid.size;
    const step = cellSpacing(scene.grid);
    const hex = isHex(scene.grid);
    const taken = Object.values(this.state.items).filter(
      (i): i is TokenItem => i.kind === "token" && i.sceneId === scene.id,
    );
    // A little short of touching, so rounding doesn't count neighbours as overlapping.
    const apart = (t: TokenItem) => ((size + t.size) / 2) * g * 0.95;
    const free = (q: Point) =>
      taken.every((t) =>
        hex
          ? Math.hypot(t.x - q.x, t.y - q.y) >= apart(t)
          : Math.max(Math.abs(t.x - q.x), Math.abs(t.y - q.y)) >= apart(t),
      );
    const area = sceneBounds(scene);
    for (let ring = 0; ring <= 8; ring++) {
      const candidates: [number, number][] = [];
      for (let dy = -ring; dy <= ring; dy++) {
        for (let dx = -ring; dx <= ring; dx++) {
          if (Math.max(Math.abs(dx), Math.abs(dy)) === ring) candidates.push([dx, dy]);
        }
      }
      // Nearest first; among equals, start to the right and go clockwise.
      const angle = ([dx, dy]: [number, number]) => (Math.atan2(dy, dx) + 2 * Math.PI) % (2 * Math.PI);
      candidates.sort((a, b) => Math.hypot(...a) - Math.hypot(...b) || angle(a) - angle(b));
      for (const [dx, dy] of candidates) {
        const raw = { x: p.x + dx * step.x, y: p.y + dy * step.y };
        const q = hex && this.tokenSnaps(scene) ? snapTokenCenter(raw, 1, scene.grid) : raw;
        if (q.x < area.x0 || q.y < area.y0 || q.x > area.x1 || q.y > area.y1) continue;
        if (free(q)) return q;
      }
    }
    return p;
  }

  addNote(text: string, at: { x: number; y: number; fontSize: number }, hidden = false): void {
    const s = this.state;
    const scene = this.viewScene;
    if (!scene || !s.me || !text.trim()) return;
    const note: DrawingItem = {
      id: randomId(12),
      sceneId: scene.id,
      kind: "drawing",
      z: this.nextZ(scene.id, "drawing"),
      owner: s.me.userId,
      shape: "text",
      points: [at.x, at.y],
      color: s.drawOpts.color,
      width: at.fontSize,
      fill: false,
      text: text.trim(),
      ...(hidden && this.isGm ? { hidden: true } : {}),
    };
    this.change({ upsert: [note] });
  }

  // ---------------------------------------------------------------- everything else

  /** Seasonal looks on this device: off shows every map as drawn (players still see seasons). */
  setSeasonsOff(off: boolean): void {
    // A table display has no such setting (and mustn't change the one it shares with the GM's tabs).
    if (this.display) return;
    try {
      if (off) localStorage.setItem(SEASONS_OFF_KEY, "1");
      else localStorage.removeItem(SEASONS_OFF_KEY);
    } catch {
      // Not remembered, but still applies until the page reloads.
    }
    this.store.set({ seasonsOff: off });
  }

  /** Whole big maps on this device when zoomed in: "auto" goes by its memory. */
  setSharpMaps(v: SharpMaps): void {
    try {
      if (v === "auto") localStorage.removeItem(SHARP_MAPS_KEY);
      else localStorage.setItem(SHARP_MAPS_KEY, v);
    } catch {
      // Not remembered, but still applies until the page reloads.
    }
    this.store.set({ sharpMaps: v });
  }

  /** Offers the map in 3D on this device, or stops offering it (and goes back to 2D). */
  setMap3d(on: boolean): void {
    if (this.display) return;
    saveMap3d(on);
    if (!on) saveView3d(false);
    this.store.set((s) => ({ map3d: on, view3d: on && s.view3d }));
  }

  /** Whether characters stand as their pose's 3D model in 3D on this device (off: pictures only). */
  setModels3d(on: boolean): void {
    if (this.display) return;
    saveModels3d(on);
    this.store.set({ models3d: on });
  }

  /** Shows the map in 3D or in 2D on this device (3D only where it's offered). */
  setView3d(on: boolean): void {
    const shown = on && this.state.map3d;
    if (!this.display) saveView3d(shown);
    this.store.set({ view3d: shown });
  }

  /** What this device's mouse wheel does over objects in the Build tool. */
  setWheelTurns(v: WheelPref): void {
    if (this.display) return;
    try {
      if (v === "auto") localStorage.removeItem(WHEEL_TURNS_KEY);
      else localStorage.setItem(WHEEL_TURNS_KEY, v);
    } catch {
      // Not remembered, but still applies until the page reloads.
    }
    this.store.set({ wheelTurns: v });
  }

  /** Whether objects placed and moved in the Build tool go on whole squares. */
  setObjectSnap(on: boolean): void {
    if (this.display) return;
    try {
      if (on) localStorage.removeItem(OBJECT_SNAP_KEY);
      else localStorage.setItem(OBJECT_SNAP_KEY, "0");
    } catch {
      // Not remembered, but still applies until the page reloads.
    }
    this.store.set({ objectSnap: on });
  }

  /** Whether tokens this device puts down or lets go of snap to the grid, where the scene snaps. */
  setTokenSnap(on: boolean): void {
    if (this.display) return;
    try {
      if (on) localStorage.removeItem(TOKEN_SNAP_KEY);
      else localStorage.setItem(TOKEN_SNAP_KEY, "0");
    } catch {
      // Not remembered, but still applies until the page reloads.
    }
    this.store.set({ tokenSnap: on });
  }

  /** Whether objects placed and moved in the Build tool go on whole squares: this browser's choice, unless the room never snaps. */
  objectSnaps(): boolean {
    return this.state.objectSnap && !this.state.room?.settings.freePlacement;
  }

  /** Whether a scene snaps tokens, rulers and spell areas to its grid: its own box, unless the room never snaps. */
  snaps(scene: Pick<Scene, "grid">): boolean {
    return sceneSnaps(scene, this.state.room?.settings);
  }

  /** Whether a token this device puts down or lets go of on a scene snaps to its grid (Alt aside). */
  tokenSnaps(scene: Pick<Scene, "grid">): boolean {
    return this.snaps(scene) && this.state.tokenSnap;
  }

  /**
   * Picks a tool. A change of tool other than X's forgets where X would go back to, and the
   * Build tool starts with no tokens selected (so Delete and the arrow keys never reach a
   * selection that can't be seen there). X passes the Build mode and the way back with it,
   * so the board never sees the new tool in the old mode.
   */
  setTool(tool: ToolId, x?: { mode: BuildOptions["mode"]; selectReturn: SelectReturn | null }): void {
    if (GM_TOOLS.includes(tool) && !this.isGm) return;
    const s = this.state;
    const build = s.buildOpts;
    this.store.set({
      tool,
      // "Player view" belongs to the fog tool; leaving the tool leaves the preview.
      ...(tool !== "fog" && s.fogOpts.preview ? { fogOpts: { ...s.fogOpts, preview: false } } : {}),
      ...(x ? { buildOpts: { ...build, ...x } } : build.selectReturn ? { buildOpts: { ...build, selectReturn: null } } : {}),
      ...(tool === "build" && s.selection.length ? { selection: [] } : {}),
      // A weapon's step is put down with the tool, so the Spells tool is next picked up for spells.
      // Back to Move & select, its token is picked again, so their card (out of the way meanwhile) is back too.
      ...(tool !== "spell" && s.spellOpts.step ? { spellOpts: { ...s.spellOpts, step: null, caster: null }, ...(tool === "select" && s.spellOpts.caster ? { selection: [s.spellOpts.caster] } : {}) } : {}),
    });
  }

  /**
   * Picks one of the Build tool's modes from its bar. Select remembers the mode it was
   * picked from, for Back and X; picking any other mode forgets it.
   */
  setBuildMode(mode: BuildOptions["mode"]): void {
    const o = this.state.buildOpts;
    if (mode === o.mode) return;
    const selectReturn: SelectReturn | null = mode === "select" ? { tool: "build", buildMode: o.mode } : null;
    this.store.set({ buildOpts: { ...o, mode, selectReturn } });
  }

  /** X: Build › Select, and from there back to where you were (see pressX). */
  toggleBuildSelect(): void {
    const s = this.state;
    const scene = this.viewScene;
    const r = pressX({
      tool: s.tool,
      mode: s.buildOpts.mode,
      ret: s.buildOpts.selectReturn,
      gm: this.isGm,
      hex: !!scene && isHex(scene.grid),
    });
    if (!r) return;
    if ("toast" in r) {
      this.toast(r.toast, "error");
      return;
    }
    this.setTool(r.tool, { mode: r.mode, selectReturn: r.ret });
  }

  select(ids: string[]): void {
    const cur = this.state.selection;
    if (cur.length === ids.length && cur.every((id, i) => id === ids[i])) return;
    this.store.set({ selection: ids });
  }

  setPanel(panel: PanelId | null): void {
    this.store.set((s) => ({ panel, unread: panel === "chat" ? 0 : s.unread }));
  }

  /**
   * A chat message: `/r` rolls it; with `to` (a browser's id) a whisper only they see, with `toGm`
   * one only the GM sees (shared/chat.ts). A private one is sent as it's typed, never rolled.
   */
  sendChat(text: string, opts: { to?: string; toGm?: boolean } = {}): void {
    const t = text.trim();
    if (!t) return;
    if (opts.to) return this.submit({ t: "chat", text: t, to: opts.to });
    if (opts.toGm) return this.submit({ t: "chat", text: t, toGm: true });
    const m = /^\/(?:r|roll)\s+(.+)$/i.exec(t);
    if (m) this.roll(m[1]);
    else this.submit({ t: "chat", text: t });
  }

  /**
   * initiative: the token whose initiative it is, so its total goes into the initiative list.
   * character: the sheet id of the character whose card it's from, so it comes in their dice.
   */
  roll(expr: string, opts: { private?: boolean; label?: string; initiative?: { tokenId: string }; character?: string } = {}): void {
    this.submit({ t: "roll", expr, ...opts });
  }

  createScene(scene: Scene): void {
    this.submit({ t: "scene.upsert", scene, create: true });
  }

  /** Changes some of a scene's settings; the rest stay as they are, whoever else is changing them. */
  updateScene(id: string, set: Omit<ScenePatch, "id">): void {
    if (!this.state.scenes[id]) return;
    this.submit({ t: "scene.upsert", scene: { ...set, id } });
  }

  deleteScene(id: string): void {
    this.submit({ t: "scene.delete", id });
  }

  /**
   * Shows a scene to the party. `all` (Show to players): to everyone, those the GM sent elsewhere
   * too, so the party is together again; without it (the party's tokens taken there), whoever's
   * on their own elsewhere stays there.
   */
  activateScene(id: string, all = false): void {
    this.store.set({ viewSceneId: id, selection: [], partyTake: null });
    this.refreshUndoFlags();
    this.submit({ t: "scene.activate", id, ...(all ? { all: true as const } : {}) });
  }

  /** GM: these people see this scene, apart from the party (the live scene: back with the party). */
  sendToScene(id: string, users: string[]): void {
    if (users.length) this.submit({ t: "scene.send", id, users });
  }

  /** People's names by userId (each once): as they're here now, or as a character's players list has them. */
  namesOf(users: readonly string[]): string[] {
    const s = this.state;
    const known = new Map<string, string>();
    for (const c of s.party?.characters ?? []) for (const p of c.players ?? []) known.set(p.userId, p.name);
    for (const p of s.players) if (p.role !== "gm" && !p.display) known.set(p.userId, p.name);
    return [...new Set(users.map((u) => known.get(u) ?? "a player"))];
  }

  viewSceneLocally(id: string): void {
    this.store.set({ viewSceneId: id, selection: [], partyTake: null });
    this.refreshUndoFlags();
  }

  updateRoom(update: { name?: string; settings?: Partial<RoomSettings> }): void {
    this.submit({ t: "room.update", ...update });
  }

  /** Changes initiative: shown at once, confirmed (or corrected) by the server. */
  initiativeOp(op: InitOp): void {
    this.submit({ t: "initiative.op", op });
  }

  renameAsset(id: string, name: string): void {
    this.submit({ t: "asset.rename", id, name });
  }

  deleteAsset(id: string): void {
    this.submit({ t: "asset.delete", id });
  }

  /**
   * Undo and redo steps that set these scenes' pictures (covering a scene in fog keeps the picture it
   * was done on, say) forget them: Update from Dungeon gave the scenes new pictures and deleted the
   * old, which undoing must not bring back. The rest of each step (the fog) still undoes.
   */
  forgetPictures(sceneIds: ReadonlySet<string>): void {
    this.forgetPictureSteps((e) => e.sceneId !== null && sceneIds.has(e.sceneId));
  }

  /** The steps `picks` chooses forget their scene's picture settings; one left with nothing to do goes. */
  private forgetPictureSteps(picks: (e: UndoEntry) => boolean): void {
    const PICTURE = ["mapAssetId", "width", "height", "mapData", "mapRect", "dungeon", "bounds"] as const;
    const strip = (p: ScenePatch): ScenePatch => {
      const out = { ...p } as Record<string, unknown>;
      for (const k of PICTURE) delete out[k];
      return out as ScenePatch;
    };
    const none = (o: ItemOps) => !o.upsert?.length && !o.patch?.length && !o.delete?.length;
    const mend = (list: UndoEntry[]) =>
      list.flatMap((e) => {
        if (!e.scene || !picks(e)) return [e];
        const scene = { before: strip(e.scene.before), after: strip(e.scene.after) };
        const kept = Object.keys(scene.before).length > 1 || Object.keys(scene.after).length > 1;
        const next = { ...e, scene: kept ? scene : undefined };
        return !kept && !e.steps && !e.units && none(e.redo) && none(e.undo) ? [] : [next];
      });
    this.undoStack = mend(this.undoStack);
    this.redoStack = mend(this.redoStack);
    this.refreshUndoFlags();
  }

  /** GM: sends everyone in this room to another of the GM's rooms; voice chat carries on. */
  sendEveryoneTo(roomId: string): void {
    // Not kept for the next connection: moving everyone minutes later would surprise them.
    if (!this.ready) {
      this.toast("Tabletop isn't connected right now. Try again in a moment.", "error");
      return;
    }
    this.submit({ t: "room.goto", to: roomId });
  }

  setProfile(name: string, color: string): void {
    this.profile = { ...this.profile, name, color };
    saveProfile(this.profile);
    const me = this.state.me;
    if (me) this.store.set({ me: { ...me, name, color } });
    this.submit({ t: "profile", name, color });
    voiceLink.setProfile(name, color);
  }

  get profileInfo(): Profile {
    return this.profile;
  }

  /** GM: shows the players a handout: a campaign note, or part of one, as (cleaned) HTML. */
  showHandout(title: string, html: string): void {
    this.submit({ t: "handout.show", title, html });
  }

  /** GM: takes a handout back. */
  removeHandout(id: string): void {
    this.submit({ t: "handout.remove", id });
  }

  /** GM: links a token to a campaign note, or with null, unlinks it. */
  setTokenNote(id: string, note: string | null): void {
    this.submit({ t: "token.note", id, note });
  }

  /** GM: a monster's or NPC's stats (null takes them off). Shown at once; the server tells any other GM. */
  setTokenStats(id: string, stats: TokenStats | null): void {
    const next = { ...this.state.tokenStats };
    if (stats) next[id] = stats;
    else delete next[id];
    this.store.set({ tokenStats: next });
    this.submit({ t: "token.stats", id, stats });
  }

  /** GM: the stats new tokens of this picture start with, if any. */
  savedStatsFor(assetId: string | null | undefined): TokenStats | null {
    const asset = assetId ? this.state.assets[assetId] : undefined;
    const key = asset ? creatureKey(asset) : null;
    return (key && this.state.creatureStats?.[key]) || null;
  }

  private async refreshCreatureStats(): Promise<void> {
    try {
      const res = await fetch("/api/creature-stats", { credentials: "same-origin" });
      if (res.ok) this.store.set({ creatureStats: (await res.json()) as Record<string, TokenStats> });
    } catch {
      // Tried again when the page next connects. New creatures start without stats until then.
    }
  }

  /** GM: what every new creature of this kind starts with, in every room (null forgets it). */
  saveCreatureStats(key: string, stats: TokenStats | null): void {
    const next = { ...this.state.creatureStats };
    if (stats) next[key] = freshCopy(stats);
    else delete next[key];
    this.store.set({ creatureStats: next });
    void fetch("/api/creature-stats", { method: "PUT", credentials: "same-origin", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, stats }) })
      .then(async (res) => {
        if (!res.ok) this.toast(((await res.json().catch(() => null)) as { error?: string } | null)?.error ?? "Those stats couldn't be saved for next time.", "error");
      })
      .catch(() => this.toast("Those stats couldn't be saved for next time. Check the connection.", "error"));
  }

  /** GM: opens Campaign notes, at a note (or the list). */
  openNote(path: string | null): void {
    this.store.set({ noteOpen: path });
    this.setPanel("notes");
  }

  /** Who's told of each roll as it comes in (not those from before the page joined): the dice thrown on the map. */
  private rollWatchers = new Set<(m: ChatMessage) => void>();

  onRoll(fn: (m: ChatMessage) => void): () => void {
    this.rollWatchers.add(fn);
    return () => {
      this.rollWatchers.delete(fn);
    };
  }

  async upload(files: File[], kind: "map" | "token"): Promise<Asset[]> {
    const done = await this.uploadEach(files.map((file) => ({ file })), kind);
    return done.map((d) => d.asset);
  }

  /** Uploads map images, keeping each one's map details alongside what was uploaded. */
  async uploadMaps(maps: MapFile[]): Promise<(Uploaded & { map: MapFile })[]> {
    const done = await this.uploadEach(maps.map((map) => ({ file: map.image, name: map.name, map })), "map");
    return done.map((d) => ({ ...d, map: d.map! }));
  }

  private async uploadEach<T extends { file: File; name?: string; map?: MapFile }>(
    list: T[],
    kind: "map" | "token",
  ): Promise<(Uploaded & T)[]> {
    const out: (Uploaded & T)[] = [];
    this.store.set((s) => ({ uploading: s.uploading + list.length }));
    for (const entry of list) {
      try {
        const up = await uploadImage(this.roomId, entry.file, kind, this.profile.uid, entry.name);
        this.store.set((s) => ({ assets: { ...s.assets, [up.asset.id]: up.asset } }));
        out.push({ ...entry, ...up });
      } catch (err) {
        this.toast(`${entry.name ?? entry.file.name}: ${(err as Error).message}`, "error");
      } finally {
        this.store.set((s) => ({ uploading: s.uploading - 1 }));
      }
    }
    return out;
  }

  /**
   * Uploads token images and places them in a row starting at `at` (snapped as the scene and
   * this device snap, unless `free`: Alt held as they were dropped).
   */
  async uploadTokens(files: File[], at?: Point, free = false): Promise<void> {
    const scene = this.viewScene;
    const assets = await this.upload(files, "token");
    let x = at?.x;
    for (const asset of assets) {
      const p = x !== undefined && at ? { x, y: at.y } : undefined;
      this.addToken({ assetId: asset.id, label: "" }, p, free);
      if (x !== undefined && scene) x += scene.grid.size;
    }
  }

  toast(text: string, kind: Toast["kind"] = "info"): void {
    this.pushToast({ kind, text }, kind === "error" ? 6000 : 3500);
  }

  private pushToast(t: Omit<Toast, "id">, ttl: number): void {
    const id = ++this.toastSeq;
    this.store.set((s) => ({ toasts: [...s.toasts.slice(-4), { ...t, id }] }));
    setTimeout(() => this.dismissToast(id), ttl);
  }

  dismissToast(id: number): void {
    this.store.set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) }));
  }
}
