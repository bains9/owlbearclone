// One Room Durable Object per game. It owns the room's state (scenes, tokens,
// drawings, fog, chat, initiative) in its SQLite storage, keeps an in-memory copy
// for speed, and relays every change to the connected browsers over hibernating
// WebSockets.
//
// It is the only authority: browsers apply their own changes optimistically, but
// every change is validated and permission-checked here, and the sender always
// gets back either the accepted change or a correction.

import { canSeeMessage } from "../shared/chat";
import { SMALL_SUFFIX } from "../shared/mapSmall";
import { carried, partyLanding } from "../shared/landing";
import { MAX_MOVE, MOVED_AWAY, canChangeRoom, samePicture, type MoveArrival, type MoveBundle, type RoomMap } from "../shared/roomMove";
import { MAX_MOVE_BYTES, MAX_MOVE_MAPS, mapHeld, regroupFor, rehomeMaps, sameFile, stampOf, type ExploredRow, type MapArrival, type MapBundle, type MapPlan } from "../shared/mapMove";
import { sanitizeTokenStats, type TokenStats } from "../shared/tokenStats";
import { openJson, sealJson } from "./seal";
import { pack, readTables, unpack, writeRows, type Packed } from "./snapshot";
import { DurableObject } from "cloudflare:workers";
import { DiceError, rollDice, secureRng } from "../shared/dice";
import { PLAIN_DICE, isCharacterDice, rollingSet, type DiceSetId } from "../shared/diceSets";
import { VAULT_LIMITS, parseNoteRef, type Handout } from "../shared/vault";
import { MAX_EXPLORE_BATCH, MAX_EXPLORE_MAPS, addExplored, bitsToText, exploreGrid, exploreSlot, isSceneSlot, keyCells, textToBits } from "../shared/explore";
import type { ExploreGrid } from "../shared/explore";
import { randomId } from "../shared/ids";
import { PROBLEM_LIMITS, addProblem } from "../shared/problems";
import type { Problem } from "../shared/problems";
import { hasWallTypes, hasWindows, isDungeonStamp, looksLikeTerrainId, stampsOnGrid } from "../shared/terrain";
import { defaultGrid, isMetric, switchUnits } from "../shared/units";
import { BUILD_ID } from "../shared/build";
import { INITIATIVE_MAX, poseResize } from "../shared/characters";
import { applyInitOp } from "../shared/initiative";
import type { InitOp } from "../shared/initiative";
import { canCreate, canDelete, canMove, canPatch, canReplace, visibleToPlayer } from "../shared/permissions";
import type { ClientMsg, Ephemeral, ServerMsg } from "../shared/protocol";
import { CLOSE_DELETED, CLOSE_NOT_FOUND, MEASURE_SHAPES } from "../shared/protocol";
import { cleanFx, fxVersion } from "../shared/spellfx";
import { STING_GAP_MS, isSting } from "../shared/sounds";
import { CRAWL_GAP_MS, CRAWL_LOOK, cleanCrawlText, cleanCrawlTitle, isCrawlLook, isCrawlSpeed } from "../shared/crawl";
import { lookVersion } from "../shared/zones";
import {
  DEFAULT_SETTINGS,
  GM_OWNER,
  LIMITS,
  cleanColor,
  cleanText,
  isId,
  isOwner,
  isSheetId,
  sanitizeInitiative,
  sanitizeItem,
  sanitizeScene,
  sanitizeSet,
  sanitizeSettings,
} from "../shared/sanitize";
import type {
  Asset,
  AssetKind,
  ChatMessage,
  DrawingItem,
  InitEntry,
  Initiative,
  Item,
  ItemPatch,
  MutableFields,
  Player,
  Role,
  RollResult,
  RoomInfo,
  Scene,
  TokenItem,
} from "../shared/types";
import { bringsCompass, isCompass, sceneSnaps } from "../shared/types";
import { canSeeAsset, helloScenes, playerScene, sceneFor } from "./playerView";
import { tableSettings } from "./table";
import { kindAllowed } from "./uploads";
import { SIZE_BYTES, imageSize } from "../shared/imageSize";

/** What a WebSocket carries: the player, and the browser tab (never shown to anyone else). */
interface Conn extends Player {
  sid: string;
  /** The protocol version the tab's code speaks (1 when it doesn't say). */
  v?: number;
  /** Already told to reload for something it's too old to show. */
  warned?: boolean;
}

/** A room's handouts, newest first: as many as fit (the oldest go first). */
export function keepHandouts(list: Handout[]): Handout[] {
  const out: Handout[] = [];
  let bytes = 0;
  for (const h of list.slice(0, VAULT_LIMITS.handouts)) {
    bytes += h.html.length + h.title.length + 64;
    if (bytes > VAULT_LIMITS.handoutsBytes) break;
    out.push(h);
  }
  return out;
}

/** The player as others see them. */
function publicPlayer(c: Conn): Player {
  const { sid: _sid, v: _v, warned: _warned, ...p } = c;
  return p;
}

/**
 * Built maps need browser code that knows them: older code (a tab left open over a
 * deploy, a table display especially) would take a chunk for a fog shape and stop
 * drawing the fog. Such tabs don't get terrain, can't change it, and are asked to reload.
 * 2: built maps. 3: objects turned in 5° steps and sized in quarter squares. Older code
 * would draw them wrongly and, worse, write them back without their angle. (The lowest
 * version that may see terrain: the same as PROTOCOL_VERSION for now, but not bound to it.)
 */
const TERRAIN_VERSION = 3;
/**
 * Compass roses need code from 3 October 2026 (4). Older code took one for a plain token: an
 * opaque disc that fog hid and that players' pages offered to drag. Such tabs don't get
 * compasses, can't change them, and are asked to reload, as with terrain.
 */
const COMPASS_VERSION = 4;
/**
 * Dungeon's objects and textures in built maps ("d:oak-tree"; tex and pal) need code from
 * 26 October 2026 (5). Older code has no drawing for them and, worse, couldn't read a chunk
 * with an object (its check knows only the sixteen first objects), so it would stop drawing
 * that part of the map; textures it would leave out, and then write the chunk back without
 * them. Such tabs don't get chunks holding either, can't change them, and are asked to
 * reload, as with terrain.
 */
const DUNGEON_VERSION = 5;
/**
 * Objects off the grid, and more than 64 objects in a chunk, need code from 27 October 2026
 * (6). Older code checks a chunk's objects as whole cells, at most 64 of them, and would drop
 * the whole chunk: that part of the map would stop being drawn. Such tabs don't get those
 * chunks, can't change them, and are asked to reload, as with terrain.
 */
const FREE_VERSION = 6;
/**
 * Windows in built walls need code from 15 November 2026 (9). Older code checks a chunk's
 * edges against the five it knew and would drop the whole chunk: that part of the map would
 * stop being drawn. Such tabs don't get those chunks, can't change them, and are asked to
 * reload, as with terrain.
 */
const WINDOW_VERSION = 9;
/**
 * Walls with a look of their own need code from 15 November 2026 (10). Older code knows one
 * look for every wall, the scene's, and would draw them all in it; worse, it would write the
 * chunk back in a way that loses them. Such tabs don't get those chunks, can't change them,
 * and are asked to reload, as with terrain.
 */
const WALL_TYPE_VERSION = 10;
/** The oldest protocol version whose code can show this item. */
function versionFor(item: Item): number {
  if (item.kind === "terrain") {
    if (hasWallTypes(item)) return WALL_TYPE_VERSION;
    if (hasWindows(item.edges)) return WINDOW_VERSION;
    if (!stampsOnGrid(item.stamps)) return FREE_VERSION;
    return item.tex || item.stamps.some((s) => isDungeonStamp(s[0])) ? DUNGEON_VERSION : TERRAIN_VERSION;
  }
  // Spells on tokens and conjured things need code from 31 October 2026 (7): older code has no
  // drawing for their looks, and would stop drawing the map at one.
  if (item.kind === "drawing" && item.fx) return lookVersion(item.fx);
  return isCompass(item) ? COMPASS_VERSION : 1;
}
const OUTDATED_DISPLAY = "A table display is running an older version of Tabletop. Reload the display's page.";
const OUTDATED = "Tabletop has been updated. Reload this page to get the new version.";

interface Change {
  id: string;
  before: Item | null;
  after: Item | null;
  /** Present when the change was a patch: the fields that changed. */
  set: Partial<MutableFields> | null;
}

const HISTORY_KEEP = 300;
const HELLO_MESSAGES = 150;
const MAX_SCENES = 100;
/** People the GM may send to a scene in one go (the party split): far more than sit at a table. */
const MAX_SENT = 30;
/** Each tab may tell of this many problems (shared/problems.ts) in PROBLEM_WINDOW_MS, so one stuck page can't flood the list. */
const MAX_PROBLEMS_PER_WINDOW = 5;
const PROBLEM_WINDOW_MS = 10 * 60 * 1000;
/** A scene can hold LIMITS.itemsPerScene items, so one message may clear them all. */
const MAX_OPS_PER_MESSAGE = LIMITS.itemsPerScene;
/**
 * Total size of every stored token, drawing and fog shape in a room. Keeps the
 * room loadable (it's all held in memory and sent to the GM on connect) and far
 * below the 32 MiB WebSocket message limit.
 */
const MAX_ROOM_ITEM_BYTES = 12 * 1024 * 1024;
/**
 * Players' share of that: each player's own items, and all players' together. What
 * players make can never use up the space the GM needs for fog and scenes.
 */
const MAX_PLAYER_ITEM_BYTES = 2 * 1024 * 1024;
const MAX_ALL_PLAYERS_ITEM_BYTES = 6 * 1024 * 1024;
/** Items one player may have on a scene (the GM is only held to LIMITS.itemsPerScene). */
const MAX_PLAYER_ITEMS_PER_SCENE = 1000;
/** Uploaded images: per room, per player, and all players together. */
const MAX_ASSETS = 600;
const MAX_ASSET_BYTES = 2 * 1024 * 1024 * 1024;
const MAX_PLAYER_ASSETS = 100;
const MAX_PLAYER_ASSET_BYTES = 250 * 1024 * 1024;
const MAX_ALL_PLAYERS_ASSET_BYTES = 1024 * 1024 * 1024;
/** How long a deleted item's id stays reserved. */
const TOMBSTONE_MS = 30 * 86400_000;
/** How long the server remembers a browser tab's last seq, and for how many tabs at most. */
const SESSION_KEEP_MS = 7 * 86400_000;
const MAX_SESSIONS = 2000;

/** Who was connected a moment ago isn't worth keeping: everything else in a room is backed up. */
const ROOM_NOT_BACKED_UP: ReadonlySet<string> = new Set(["sessions"]);

export function fileKey(roomId: string, assetId: string): string {
  return `rooms/${roomId}/${assetId}`;
}

/** Where a big map's smaller copy is kept: beside the map (shared/mapSmall.ts). */
export function smallFileKey(roomId: string, assetId: string): string {
  return `${fileKey(roomId, assetId)}${SMALL_SUFFIX}`;
}

/** An explored map as the Room holds it: the grid's key, its bits, and those seen in colour (missing: all). */
interface KeptExplored {
  key: string;
  bits: Uint8Array;
  lit?: Uint8Array;
}

/** A roll's label in the chat; an initiative roll past the handbook's most says what it counts as. */
function rollLabel(raw: unknown, capped: boolean): string {
  const label = cleanText(raw, 60) ?? "";
  if (!capped) return label;
  const note = ` (${INITIATIVE_MAX} at most)`;
  return `${label.slice(0, 60 - note.length)}${note}`;
}

export class Room extends DurableObject<Env> {
  private sql: SqlStorage;
  private info: RoomInfo | null = null;
  private activeSceneId: string | null = null;
  /**
   * The party split: people the GM has sent to a scene other than the live one, by userId. Each
   * sees only that scene; everyone else, and every table display, sees the live one (sceneOf).
   */
  private placed = new Map<string, string>();
  private scenes = new Map<string, Scene>();
  /** Explored cells, by exploreSlot (the party's or a character's of a scene), as read from the explored_maps table (exploredOf). */
  private explored = new Map<string, KeptExplored>();
  private items = new Map<string, Item>();
  private itemBytes = new Map<string, number>();
  private totalItemBytes = 0;
  /** Bytes of items per owner, and of everything players own together. */
  private ownerBytes = new Map<string, number>();
  private playerItemBytes = 0;
  /**
   * Ids of deleted items and who owned them. Only that owner (or the GM) may use the
   * id again, so a player can't learn from a failed re-create whether an item they
   * lost sight of was hidden or deleted, or take over a token the GM is about to
   * restore with Undo.
   */
  private tombstones = new Map<string, string>();
  /** The initiative view players last received, so an unchanged view isn't resent. */
  /** What players on each scene were last sent of the initiative list (it depends on the scene they're on). */
  private lastPlayerInitiative = new Map<string | null, string>();
  private assets = new Map<string, Asset>();
  private initiative: Initiative = { entries: [], turn: 0, round: 1 };
  /** What failed on people's devices, newest first, for the GM (shared/problems.ts). */
  private problems: Problem[] = [];
  /** The handouts the GM has shown here, newest first (shared/vault.ts). */
  private handouts: Handout[] = [];
  /** GM only: tokens linked to campaign notes, token id to note path. */
  private tokenNotes: Record<string, string> = {};
  /** GM only: monsters' and NPCs' stats (tokenStats.ts). In a table of their own, so they can't go out with a token. */
  private tokenStats = new Map<string, TokenStats>();
  /** How many problems each connection has told of lately (by connId). */
  private problemCounts = new Map<string, { n: number; since: number }>();
  /**
   * The part of the live scene the GM last showed table displays, for a display that
   * connects later. Only in memory: if it's lost, displays show the whole scene.
   */
  private displayView: Extract<Ephemeral, { k: "view" }> | null = null;
  /** When the GM last fired a hit (Date.now()): a second one straight after is a double click. */
  private lastStingAt = 0;
  /** When the opening crawl was last played here (a double click is one). Only in memory. */
  private lastCrawlAt = 0;
  /** Browser tab -> the last seq applied from it (a cache of the sessions table). */
  private sessionSeqs = new Map<string, number>();

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    this.sql = ctx.storage.sql;
    ctx.blockConcurrencyWhile(async () => {
      // Only read here. Any request for a made-up room id reaches a brand-new object;
      // creating tables in it would leave storage behind for every such request.
      if (this.hasTables()) {
        this.migrate();
        this.load();
        this.toMetres();
      }
    });
    // Keep-alive pings are answered without waking the object from hibernation.
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair("ping", "pong"));
  }

  // ---------------------------------------------------------------- storage

  private hasTables(): boolean {
    return this.sql.exec(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'meta'`).toArray().length > 0;
  }

  private migrate(): void {
    this.sql.exec(`CREATE TABLE IF NOT EXISTS meta (k TEXT PRIMARY KEY, v TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS scenes (id TEXT PRIMARY KEY, data TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS items (id TEXT PRIMARY KEY, scene_id TEXT NOT NULL, data TEXT NOT NULL)`);
    this.sql.exec(`CREATE INDEX IF NOT EXISTS items_by_scene ON items (scene_id)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS assets (id TEXT PRIMARY KEY, data TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS messages (seq INTEGER PRIMARY KEY AUTOINCREMENT, data TEXT NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS tombstones (id TEXT PRIMARY KEY, owner TEXT NOT NULL, at INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS sessions (id TEXT PRIMARY KEY, last_seq INTEGER NOT NULL, at INTEGER NOT NULL)`);
    this.sql.exec(`CREATE TABLE IF NOT EXISTS token_stats (id TEXT PRIMARY KEY, data TEXT NOT NULL)`);
    // What the party, and each of its characters, has explored of each scene with lighting on
    // (shared/explore.ts): the grid's key and its bits, and those seen in colour (`lit`; null: all
    // of them). `who` is "" for the party's, else the character's sheet id.
    this.sql.exec(
      `CREATE TABLE IF NOT EXISTS explored_maps (scene_id TEXT NOT NULL, who TEXT NOT NULL, key TEXT NOT NULL, bits TEXT NOT NULL, lit TEXT, PRIMARY KEY (scene_id, who))`,
    );
    try {
      // Kept before nightvision's black and white: everything explored was seen in colour.
      this.sql.exec(`ALTER TABLE explored_maps ADD COLUMN lit TEXT`);
    } catch {
      // Already there.
    }
    // The party's, kept before characters had their own.
    if (this.sql.exec(`SELECT 1 FROM sqlite_master WHERE type = 'table' AND name = 'explored'`).toArray().length) {
      this.sql.exec(`INSERT OR IGNORE INTO explored_maps (scene_id, who, key, bits) SELECT scene_id, '', key, bits FROM explored`);
      this.sql.exec(`DROP TABLE explored`);
    }
  }

  /** The party's (or with `who`, a character's) explored cells of a scene as kept (read once, then held), or null for none. */
  private exploredOf(sceneId: string, who = ""): KeptExplored | null {
    const slot = exploreSlot(sceneId, who);
    const held = this.explored.get(slot);
    if (held) return held;
    const row = this.sql
      .exec<{ key: string; bits: string; lit: string | null }>(`SELECT key, bits, lit FROM explored_maps WHERE scene_id = ? AND who = ?`, sceneId, who)
      .toArray()[0];
    if (!row) return null;
    const total = keyCells(row.key);
    const kept = { key: row.key, bits: textToBits(row.bits, total), lit: row.lit === null ? undefined : textToBits(row.lit, total) };
    this.explored.set(slot, kept);
    return kept;
  }

  /** Every explored map of a scene, by exploreSlot, its bits (and those seen in colour, when kept) as text. */
  private exploredMaps(sceneId: string): Record<string, { key: string; bits: string; lit?: string }> {
    const out: Record<string, { key: string; bits: string; lit?: string }> = {};
    const rows = this.sql.exec<{ who: string; key: string; bits: string; lit: string | null }>(`SELECT who, key, bits, lit FROM explored_maps WHERE scene_id = ?`, sceneId);
    for (const r of rows) out[exploreSlot(sceneId, r.who)] = { key: r.key, bits: r.bits, ...(r.lit !== null ? { lit: r.lit } : {}) };
    return out;
  }

  /**
   * Adds cells to the party's (or a character's) explored map of a scene, and with `lit` those
   * seen in colour (shared/explore.ts addExplored), and tells everyone the new ones.
   */
  private addExplored(sceneId: string, who: string, grid: ExploreGrid, cells: readonly unknown[], lit: readonly unknown[] | undefined): void {
    const total = grid.cols * grid.rows;
    let had = this.exploredOf(sceneId, who);
    if (had && had.key !== grid.key) had = null;
    // Only so many maps a scene: a character's is made only while there's room.
    if (!had && who && !this.exploredOf(sceneId, who)) {
      const maps = this.sql.exec<{ n: number }>(`SELECT COUNT(*) AS n FROM explored_maps WHERE scene_id = ?`, sceneId).one().n;
      if (maps >= MAX_EXPLORE_MAPS) return;
    }
    const next = addExplored(had, cells, lit, total);
    if (!next.fresh.length && !next.freshLit.length) return;
    const kept = { key: grid.key, bits: next.bits, lit: next.lit };
    this.explored.set(exploreSlot(sceneId, who), kept);
    this.sql.exec(
      `INSERT INTO explored_maps (scene_id, who, key, bits, lit) VALUES (?, ?, ?, ?, ?) ON CONFLICT(scene_id, who) DO UPDATE SET key = excluded.key, bits = excluded.bits, lit = excluded.lit`,
      sceneId,
      who,
      kept.key,
      bitsToText(kept.bits),
      kept.lit ? bitsToText(kept.lit) : null,
    );
    this.broadcast({ t: "explore", sceneId, key: kept.key, ...(who ? { who } : {}), cells: next.fresh, ...(lit ? { lit: next.freshLit } : {}) }, (c) => this.onScene(c, sceneId));
  }

  /** Forgets every explored map of a scene (in storage too). */
  private forgetExplored(sceneId: string): void {
    this.sql.exec(`DELETE FROM explored_maps WHERE scene_id = ?`, sceneId);
    for (const slot of [...this.explored.keys()]) if (isSceneSlot(slot, sceneId)) this.explored.delete(slot);
  }

  /** The characters with a token on a scene that sees for the party (as client/room/vision.ts's isSightToken). */
  private charactersOn(sceneId: string): Set<string> {
    const out = new Set<string>();
    for (const i of this.items.values()) {
      if (i.kind === "token" && i.sceneId === sceneId && i.character && !i.hidden && !i.art && i.layer !== "prop") out.add(i.character);
    }
    return out;
  }

  private load(): void {
    const meta = new Map(
      this.sql
        .exec<{ k: string; v: string }>(`SELECT k, v FROM meta`)
        .toArray()
        .map((r) => [r.k, r.v]),
    );
    this.info = meta.has("info") ? (JSON.parse(meta.get("info")!) as RoomInfo) : null;
    this.activeSceneId = meta.has("active") ? (JSON.parse(meta.get("active")!) as string | null) : null;
    this.placed = new Map(Object.entries(meta.has("placed") ? (JSON.parse(meta.get("placed")!) as Record<string, string>) : {}));
    if (meta.has("initiative")) this.initiative = JSON.parse(meta.get("initiative")!) as Initiative;
    this.problems = meta.has("problems") ? (JSON.parse(meta.get("problems")!) as Problem[]) : [];
    this.handouts = meta.has("handouts") ? (JSON.parse(meta.get("handouts")!) as Handout[]) : [];
    this.tokenNotes = meta.has("token_notes") ? (JSON.parse(meta.get("token_notes")!) as Record<string, string>) : {};
    this.scenes.clear();
    for (const r of this.sql.exec<{ data: string }>(`SELECT data FROM scenes`)) {
      const s = JSON.parse(r.data) as Scene;
      this.scenes.set(s.id, s);
    }
    this.items.clear();
    this.itemBytes.clear();
    this.ownerBytes.clear();
    this.totalItemBytes = 0;
    this.playerItemBytes = 0;
    for (const r of this.sql.exec<{ data: string }>(`SELECT data FROM items`)) {
      const i = JSON.parse(r.data) as Item;
      this.items.set(i.id, i);
      this.itemBytes.set(i.id, r.data.length);
      this.countBytes(i.owner, r.data.length);
    }
    this.sql.exec(`DELETE FROM tombstones WHERE at < ?`, Date.now() - TOMBSTONE_MS);
    this.sql.exec(`DELETE FROM sessions WHERE at < ?`, Date.now() - SESSION_KEEP_MS);
    this.sessionSeqs.clear();
    this.tombstones.clear();
    for (const r of this.sql.exec<{ id: string; owner: string }>(`SELECT id, owner FROM tombstones`)) {
      this.tombstones.set(r.id, r.owner);
    }
    // A deleted token's stay while Undo can still bring it back.
    this.tokenStats.clear();
    for (const r of this.sql.exec<{ id: string; data: string }>(`SELECT id, data FROM token_stats`).toArray()) {
      if (this.items.has(r.id) || this.tombstones.has(r.id)) this.tokenStats.set(r.id, JSON.parse(r.data) as TokenStats);
      else this.sql.exec(`DELETE FROM token_stats WHERE id = ?`, r.id);
    }
    this.assets.clear();
    for (const r of this.sql.exec<{ data: string }>(`SELECT data FROM assets`)) {
      const a = JSON.parse(r.data) as Asset;
      this.assets.set(a.id, a);
    }
  }

  /**
   * The table measures in metres (the GM's call, 3 November 2026). A room from before the setting
   * existed (none set) switches its scenes in feet to metres once, 5 ft = 1.5 m, and measures in
   * metres from then on. A room whose GM chose feet keeps them; scenes in squares or km stay.
   */
  private toMetres(): void {
    if (!this.info || this.info.settings.metric !== undefined) return;
    const info: RoomInfo = { ...this.info, settings: { ...this.info.settings, metric: true } };
    const switched: Scene[] = [];
    for (const s of this.scenes.values()) {
      const units = switchUnits(s.grid, true);
      if (units) switched.push({ ...s, grid: { ...s.grid, ...units } });
    }
    this.ctx.storage.transactionSync(() => {
      this.setMeta("info", info);
      for (const s of switched) this.saveScene(s);
    });
    this.info = info;
    for (const s of switched) this.scenes.set(s.id, s);
  }

  /** Adds (or with a negative size, removes) an item's bytes to the running totals. */
  private countBytes(owner: string, bytes: number): void {
    this.totalItemBytes += bytes;
    this.ownerBytes.set(owner, (this.ownerBytes.get(owner) ?? 0) + bytes);
    if (owner !== GM_OWNER) this.playerItemBytes += bytes;
  }

  private setMeta(k: string, v: unknown): void {
    this.sql.exec(
      `INSERT INTO meta (k, v) VALUES (?, ?) ON CONFLICT(k) DO UPDATE SET v = excluded.v`,
      k,
      JSON.stringify(v),
    );
  }

  private saveScene(s: Scene): void {
    this.sql.exec(
      `INSERT INTO scenes (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
      s.id,
      JSON.stringify(s),
    );
  }

  private saveAsset(a: Asset): void {
    this.sql.exec(
      `INSERT INTO assets (id, data) VALUES (?, ?) ON CONFLICT(id) DO UPDATE SET data = excluded.data`,
      a.id,
      JSON.stringify(a),
    );
  }

  // ---------------------------------------------------------------- RPC (called by the Worker)

  create(id: string, name: string): RoomInfo {
    if (this.info) throw new Error("Room already exists");
    this.migrate();
    const now = Date.now();
    const info: RoomInfo = { id, name, createdAt: now, settings: { ...DEFAULT_SETTINGS } };
    const scene: Scene = {
      id: randomId(12),
      name: "Scene 1",
      order: 0,
      mapAssetId: null,
      width: 30 * 70,
      height: 20 * 70,
      background: "#3a3f47",
      // In the room's units: new rooms measure in metres.
      grid: { ...defaultGrid(info.settings), color: "#ffffff", opacity: 0.2 },
      fogCover: false,
      createdAt: now,
    };
    this.ctx.storage.transactionSync(() => {
      this.setMeta("info", info);
      this.saveScene(scene);
      this.setMeta("active", scene.id);
      this.setMeta("initiative", this.initiative);
    });
    this.info = info;
    this.scenes.set(scene.id, scene);
    this.activeSceneId = scene.id;
    return info;
  }

  exists(): boolean {
    return this.info !== null;
  }

  /**
   * The room as it is now, for the backups in Google Drive (backupJob.ts); null when there's no room
   * here. Its tokens' links to campaign notes name the notes, so they're encrypted like the notes.
   */
  async backupSnapshot(notesKey: string): Promise<(Packed & { scenes: number; items: number }) | null> {
    if (!this.info) return null;
    const snapshot = readTables(this.sql, ROOM_NOT_BACKED_UP);
    const links = snapshot.tables.meta?.find((row) => row.k === "token_notes");
    if (links && links.v !== "{}") {
      snapshot.sealed = await sealJson(notesKey, links.v);
      snapshot.tables.meta = snapshot.tables.meta.filter((row) => row !== links);
    }
    return { ...(await pack(snapshot)), scenes: this.scenes.size, items: this.items.size };
  }

  /** Makes this empty room what a backup held, as `id` and called `name`. Never over a room in use. */
  async restoreSnapshot(id: string, name: string, gz: Uint8Array<ArrayBuffer>, notesKey: string): Promise<{ info: RoomInfo; linksLost: boolean }> {
    const snapshot = await unpack(gz);
    const { tables } = snapshot;
    // Encrypted by a Table that's gone, its tokens' links to notes can't come back. The rest of the room can.
    let links: string | null = null;
    if (snapshot.sealed) links = await openJson<string>(notesKey, snapshot.sealed).catch(() => null);
    const linksLost = !!snapshot.sealed && links === null;
    if (this.info) throw new Error("Room already exists");
    const saved = tables.meta?.find((row) => row.k === "info");
    if (typeof saved?.v !== "string") throw new Error("There's no room in that backup.");
    this.migrate();
    const info: RoomInfo = { ...(JSON.parse(saved.v) as RoomInfo), id, name };
    this.ctx.storage.transactionSync(() => {
      for (const table of Object.keys(tables)) {
        if (!ROOM_NOT_BACKED_UP.has(table)) writeRows(this.sql, table, tables[table]);
      }
      if (links !== null) writeRows(this.sql, "meta", [{ k: "token_notes", v: links }]);
      this.setMeta("info", info);
    });
    this.load();
    this.toMetres();
    return { info: this.info!, linksLost };
  }

  /** Whether this upload may go ahead: null if so, otherwise the reason it can't. */
  uploadRefusal(role: Role, kind: AssetKind, owner: string, bytes: number): string | null {
    if (!this.info) return "This room doesn't exist.";
    // Players: only tokens (never maps or Dungeondraft data), and only when the GM allows it.
    if (!kindAllowed(role, kind, this.info.settings.playersCanAddTokens)) {
      return "You can't upload that kind of image to this room.";
    }
    const all = [...this.assets.values()];
    const total = all.reduce((n, a) => n + a.bytes, 0);
    if (all.length >= MAX_ASSETS || total + bytes > MAX_ASSET_BYTES) {
      return "This room has as many images as it can hold. Delete some first.";
    }
    if (role !== "gm") {
      const mine = all.filter((a) => a.owner === owner);
      const players = all.filter((a) => a.owner !== GM_OWNER).reduce((n, a) => n + a.bytes, 0);
      if (
        mine.length >= MAX_PLAYER_ASSETS ||
        mine.reduce((n, a) => n + a.bytes, 0) + bytes > MAX_PLAYER_ASSET_BYTES ||
        players + bytes > MAX_ALL_PLAYERS_ASSET_BYTES
      ) {
        return "You've uploaded as many images as a player can. Delete some of yours first.";
      }
    }
    return null;
  }

  /** The room's token pictures among `ids` (the GM filing them in the library). */
  tokenAssets(ids: string[]): Asset[] {
    return ids.map((id) => this.assets.get(id)).filter((a): a is Asset => a?.kind === "token");
  }

  /** This room's copy of a library entry, if it has one (the oldest, should two pages make one at once). */
  libraryCopy(entryId: string): Asset | null {
    let found: Asset | null = null;
    for (const a of this.assets.values()) if (a.library === entryId && (!found || a.createdAt < found.createdAt)) found = a;
    return found;
  }

  /** Marks the room's pictures as copies of library entries (filed by the GM): they leave Tokens for Monsters or NPCs. */
  linkLibrary(links: { assetId: string; entryId: string }[]): void {
    for (const { assetId, entryId } of links) {
      const a = this.assets.get(assetId);
      if (!a) continue;
      const next = { ...a, library: entryId };
      this.saveAsset(next);
      this.assets.set(next.id, next);
      this.broadcastAsset(next);
    }
  }

  addAsset(asset: Asset, role: Role): void {
    if (!this.info) throw new Error("Room not found");
    // Checked again here: uploads racing each other both passed the first check.
    const refusal = this.uploadRefusal(role, asset.kind, asset.owner, asset.bytes);
    if (refusal) throw new Error(refusal);
    this.saveAsset(asset);
    this.assets.set(asset.id, asset);
    this.broadcastAsset(asset);
  }

  // ------------------------------------------------ tokens moving to another room (shared/roomMove.ts)

  /** This room's maps, in the order Scenes lists them, for the GM choosing where tokens go; null when there's no room here. */
  mapList(): RoomMap[] | null {
    if (!this.info) return null;
    return [...this.scenes.values()]
      .sort((a, b) => a.order - b.order || a.createdAt - b.createdAt)
      .map((s) => ({ id: s.id, name: s.name, live: s.id === this.activeSceneId }));
  }

  /**
   * GM: tokens leaving for another room, and all that goes with them, read but not yet taken out
   * (removeMoved does that, once the other room has them). Only the GM's own that aren't
   * characters' (canChangeRoom), from one scene, the first one's; or why none can go.
   */
  exportTokens(ids: string[]): MoveBundle | { error: string } {
    if (!this.info) return { error: "This room isn't there any more." };
    const picked = ids.map((id) => this.items.get(id)).filter((i): i is TokenItem => i?.kind === "token");
    const movable = picked.filter(canChangeRoom);
    if (!movable.length) {
      return { error: picked.length ? "Characters' tokens, players' own and compasses stay in their room." : "Those tokens aren't on the map any more." };
    }
    const scene = this.scenes.get(movable[0].sceneId);
    if (!scene) return { error: "That map isn't there any more." };
    const tokens = movable.filter((t) => t.sceneId === scene.id).slice(0, MAX_MOVE);
    const going = new Set(tokens.map((t) => t.id));
    const spells = [...this.items.values()].filter((i): i is DrawingItem => i.kind === "drawing" && !!i.on && going.has(i.on));
    const stats: MoveBundle["stats"] = {};
    const notes: MoveBundle["notes"] = {};
    for (const t of tokens) {
      const s = this.tokenStats.get(t.id);
      if (s) stats[t.id] = s;
      const n = this.tokenNotes[t.id];
      if (n) notes[t.id] = n;
    }
    const assets = [...new Set(tokens.map((t) => t.assetId))].map((id) => (id ? this.assets.get(id) : undefined)).filter((a): a is Asset => !!a);
    return { sceneId: scene.id, grid: scene.grid, tokens, spells, stats, notes, assets };
  }

  /**
   * Which of another room's pictures (`assets`) this room has already, by their id there: its copy of
   * the same library entry, or the same picture (samePicture). The rest are copied here.
   */
  picturesFor(assets: Asset[]): Record<string, string> {
    const out: Record<string, string> = {};
    const mine = [...this.assets.values()].sort((a, b) => a.createdAt - b.createdAt);
    for (const a of assets) {
      const have = (a.library ? this.libraryCopy(a.library) : null) ?? mine.find((b) => samePicture(a, b));
      if (have) out[a.id] = have.id;
    }
    return out;
  }

  /**
   * GM: tokens arriving from another room (moveRoutes.ts), with their pictures (copied here already),
   * stats, notes' links and the spells on them, on scene `a.to`: around the middle of its picture,
   * standing as they stood around each other, at its squares, and on its grid when they were on the
   * old one's and it snaps (partyLanding), on top of what's there. All of it or none of it: the
   * reason, if none.
   */
  importTokens(a: MoveArrival): { map: { id: string; name: string } } | { error: string } {
    if (!this.info) return { error: "That room isn't there any more." };
    const scene = this.scenes.get(a.to);
    if (!scene) return { error: "That map isn't in that room any more." };
    const made = new Map(a.made.map((x) => [x.id, x]));
    if (a.made.some((x) => this.assets.has(x.id))) return { error: "Try again." };
    // Each token's picture is this room's now: one it had, or one made for it. One whose picture had gone there has none here.
    const pictureOf = (id: string | null): string | null | undefined => {
      const mine = id ? a.pictures[id] : undefined;
      if (!mine) return null;
      return this.assets.has(mine) || made.has(mine) ? mine : undefined;
    };
    const tokens: TokenItem[] = [];
    for (const t of a.tokens) {
      const assetId = pictureOf(t.assetId);
      // A picture this room had a moment ago has been deleted since.
      if (assetId === undefined) return { error: "A picture they need was just deleted there. Try again." };
      tokens.push({ ...t, assetId });
    }
    const snap = sceneSnaps(scene, this.info.settings);
    const where = partyLanding(tokens, a.grid, scene.grid, { x: scene.width / 2, y: scene.height / 2 }, snap);
    // A spread-out group on a smaller map: each one on the map all the same.
    const [left, top, right, bottom] = scene.bounds ?? [0, 0, scene.width, scene.height];
    for (const [id, p] of where) where.set(id, { x: Math.min(right, Math.max(left, p.x)), y: Math.min(bottom, Math.max(top, p.y)) });
    const moved = carried(tokens, a.spells, where, scene.grid.size / a.grid.size, scene.id);
    // On top of what's on the map, in the order they were.
    const above = (kind: Item["kind"]) => {
      let z = 0;
      for (const i of this.items.values()) if (i.sceneId === scene.id && i.kind === kind && i.z >= z) z = i.z + 1;
      return z;
    };
    const next = new Map<string, Item | null>();
    for (const [list, kind] of [
      [moved.tokens, "token"],
      [moved.spells, "drawing"],
    ] as const) {
      let z = above(kind);
      for (const raw of [...list].sort((x, y) => x.z - y.z)) {
        const item = sanitizeItem({ ...raw, z: z++ }, raw.owner);
        if (!item || item.kind !== kind) return { error: `${raw.kind === "token" ? raw.label || "A token" : "A spell on one of them"} couldn't be put there.` };
        next.set(item.id, item);
      }
    }
    if (this.countInScene(scene.id, next) > LIMITS.itemsPerScene) return { error: `“${scene.name}” has as many things on it as a map can hold.` };
    let bytes = this.totalItemBytes;
    for (const [id, item] of next) bytes += JSON.stringify(item).length - (this.itemBytes.get(id) ?? 0);
    if (bytes > MAX_ROOM_ITEM_BYTES) return { error: "That room is full: delete some drawings or fog shapes (or old scenes) there first." };
    const pictures = [...this.assets.values()];
    if (pictures.length + made.size > MAX_ASSETS || pictures.reduce((n, x) => n + x.bytes, 0) + a.made.reduce((n, x) => n + x.bytes, 0) > MAX_ASSET_BYTES) {
      return { error: "That room has as many images as it can hold. Delete some there first." };
    }
    const stats = new Map<string, TokenStats>();
    for (const t of tokens) {
      const s = a.stats[t.id] ? sanitizeTokenStats(a.stats[t.id]) : null;
      if (s) stats.set(t.id, s);
    }
    const notes = { ...this.tokenNotes };
    for (const t of tokens) {
      const ref = a.notes[t.id];
      if (parseNoteRef(ref) && (notes[t.id] || Object.keys(notes).length < VAULT_LIMITS.tokenNotes)) notes[t.id] = ref;
    }
    const notesChanged = tokens.some((t) => notes[t.id] !== this.tokenNotes[t.id]);
    const changes = this.changesOf(next);
    this.ctx.storage.transactionSync(() => {
      for (const x of a.made) this.saveAsset(x);
      this.storeItems(changes);
      for (const [id, s] of stats) this.sql.exec(`INSERT OR REPLACE INTO token_stats (id, data) VALUES (?, ?)`, id, JSON.stringify(s));
      if (notesChanged) this.setMeta("token_notes", notes);
    });
    // Pictures first, so the tokens have theirs as they arrive.
    for (const x of a.made) {
      this.assets.set(x.id, x);
      this.broadcastAsset(x);
    }
    this.holdItems(changes);
    for (const [id, s] of stats) {
      this.tokenStats.set(id, s);
      this.broadcast({ t: "tokenStats", id, stats: s }, (c) => c.role === "gm" && !c.display);
    }
    if (notesChanged) {
      this.tokenNotes = notes;
      this.broadcast({ t: "tokenNotes", notes }, (c) => c.role === "gm" && !c.display);
    }
    return { map: { id: scene.id, name: scene.name } };
  }

  /**
   * GM: tokens that have arrived in another room, taken out of this one (exportTokens read them), with
   * the spells on them, their stats, notes' links and initiative entries. Their ids stay taken
   * (MOVED_AWAY), so Undo can't bring them back here as well. How many went.
   */
  removeMoved(ids: string[]): number {
    if (!this.info) return 0;
    const gone = new Set(ids.filter((id) => this.items.get(id)?.kind === "token"));
    if (!gone.size) return 0;
    const next = new Map<string, Item | null>();
    for (const id of gone) next.set(id, null);
    for (const i of this.items.values()) if (i.kind === "drawing" && i.on && gone.has(i.on)) next.set(i.id, null);
    const notes = { ...this.tokenNotes };
    for (const id of gone) delete notes[id];
    const notesChanged = Object.keys(notes).length !== Object.keys(this.tokenNotes).length;
    const stats = [...gone].filter((id) => this.tokenStats.has(id));
    const changes = this.changesOf(next);
    this.ctx.storage.transactionSync(() => {
      this.storeItems(changes, MOVED_AWAY);
      for (const id of stats) this.sql.exec(`DELETE FROM token_stats WHERE id = ?`, id);
      if (notesChanged) this.setMeta("token_notes", notes);
    });
    this.holdItems(changes, MOVED_AWAY);
    for (const id of stats) {
      this.tokenStats.delete(id);
      this.broadcast({ t: "tokenStats", id, stats: null }, (c) => c.role === "gm" && !c.display);
    }
    if (notesChanged) {
      this.tokenNotes = notes;
      this.broadcast({ t: "tokenNotes", notes }, (c) => c.role === "gm" && !c.display);
    }
    // They leave the initiative list here, as a token deleted does.
    const leaving = this.initiative.entries.filter((e) => e.tokenId && gone.has(e.tokenId));
    if (leaving.length) this.applyInitiative(leaving.map((e) => ({ op: "remove", id: e.id })));
    return gone.size;
  }

  // ------------------------------------------------ maps moving to another room (shared/mapMove.ts)

  /**
   * The scenes a move (or with `keep`, a copy) is asked for, each once; or why it can't be: one of
   * them isn't here any more, or (a move) players are on one (mapHeld).
   */
  private scenesToMove(ids: readonly string[], keep: boolean): Scene[] | { error: string } {
    if (!this.info) return { error: "This room isn't there any more." };
    const wanted = [...new Set(ids)].slice(0, MAX_MOVE_MAPS);
    const scenes = wanted.map((id) => this.scenes.get(id)).filter((s): s is Scene => !!s);
    if (!scenes.length) return { error: "That map isn't in this room any more." };
    if (scenes.length < wanted.length) return { error: "Some of those maps aren't in this room any more." };
    const held = keep ? null : mapHeld(scenes, this.scenes.size, this.activeSceneId, [...this.placed.values()]);
    return held ? { error: held } : scenes;
  }

  /** The pictures these scenes use, as this room has them: their maps', their map data, and their tokens'. */
  private picturesOf(scenes: readonly Scene[]): Asset[] {
    const on = new Set(scenes.map((s) => s.id));
    const ids = new Set<string>();
    for (const s of scenes) {
      if (s.mapAssetId) ids.add(s.mapAssetId);
      if (s.mapData) ids.add(s.mapData.assetId);
    }
    for (const i of this.items.values()) if (i.kind === "token" && i.assetId && on.has(i.sceneId)) ids.add(i.assetId);
    return [...ids].map((id) => this.assets.get(id)).filter((a): a is Asset => !!a);
  }

  /**
   * Everything of these scenes that a move carries but their pictures, in a set order (by id), and
   * the stamp that stands for it all (stampOf): the same again while nothing of it has changed.
   */
  private gather(scenes: readonly Scene[]): Omit<MapBundle, "assets"> & { bytes: number } {
    const byId = (a: { id: string }, b: { id: string }) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    const sorted = [...scenes].sort(byId);
    const on = new Set(sorted.map((s) => s.id));
    const items = [...this.items.values()].filter((i) => on.has(i.sceneId)).sort(byId);
    const stats: MapBundle["stats"] = {};
    const notes: MapBundle["notes"] = {};
    for (const i of items) {
      if (i.kind !== "token") continue;
      const s = this.tokenStats.get(i.id);
      if (s) stats[i.id] = s;
      const n = this.tokenNotes[i.id];
      if (n) notes[i.id] = n;
    }
    const explored: ExploredRow[] = [];
    for (const s of sorted) {
      const rows = this.sql.exec<{ who: string; key: string; bits: string; lit: string | null }>(`SELECT who, key, bits, lit FROM explored_maps WHERE scene_id = ? ORDER BY who`, s.id);
      for (const r of rows) explored.push({ sceneId: s.id, who: r.who, key: r.key, bits: r.bits, ...(r.lit !== null ? { lit: r.lit } : {}) });
    }
    const parts = [...sorted.map((s) => JSON.stringify(s)), ...items.map((i) => JSON.stringify(i)), JSON.stringify(stats), JSON.stringify(notes), ...explored.map((e) => JSON.stringify(e))];
    return { scenes: sorted, items, stats, notes, explored, stamp: stampOf(parts), bytes: parts.reduce((n, p) => n + p.length, 0) };
  }

  /**
   * GM: what moving these maps to another room (or with `keep`, copying them) would take: their
   * names, and the pictures they use, for the Worker to copy there first; or why they can't go.
   */
  mapPlan(ids: string[], keep: boolean): MapPlan | { error: string } {
    const scenes = this.scenesToMove(ids, keep);
    if ("error" in scenes) return scenes;
    return { maps: scenes.map((s) => ({ id: s.id, name: s.name })), assets: this.picturesOf(scenes) };
  }

  /**
   * GM: maps leaving for another room (or with `keep`, copied to it), and all that goes with them,
   * read but not taken out (removeScenes does that, once the other room has them): the scenes,
   * everything on them whoever's it is, their tokens' stats and notes' links, and what the party
   * has explored of them. Or why they can't go.
   */
  exportScenes(ids: string[], keep: boolean): MapBundle | { error: string } {
    const scenes = this.scenesToMove(ids, keep);
    if ("error" in scenes) return scenes;
    const { bytes, ...all } = this.gather(scenes);
    if (bytes > MAX_MOVE_BYTES) return { error: "That's more than one move can carry: move its levels one at a time." };
    return { ...all, assets: this.picturesOf(scenes) };
  }

  /**
   * Which of another room's pictures (`assets`, by their id there) this room has already: the same
   * picture under the same id (copied here before, or this room came from the same backup), its
   * copy of the same library entry, or one that looks the same (sameFile), which the Worker
   * compares file with file before using it (`check`). The rest are copied here.
   */
  picturesHere(assets: Asset[]): Record<string, { id: string; check?: true }> {
    const out: Record<string, { id: string; check?: true }> = {};
    const mine = [...this.assets.values()].sort((a, b) => a.createdAt - b.createdAt);
    for (const a of assets) {
      const same = this.assets.get(a.id);
      const copy = same?.kind === a.kind ? same : a.library ? this.libraryCopy(a.library) : null;
      if (copy && copy.kind === a.kind) {
        out[a.id] = { id: copy.id };
        continue;
      }
      const alike = mine.find((b) => sameFile(a, b));
      if (alike) out[a.id] = { id: alike.id, check: true };
    }
    return out;
  }

  /**
   * GM: maps arriving from another room (moveRoutes.ts), which this room takes from it itself: as
   * new scenes after its own, shown to nobody, with everything on them, their tokens' stats and
   * notes' links and what's explored of them (rehomeMaps), showing this room's pictures (copied
   * here already). All of it or none of it: the maps as they are here, and the stamp of what was
   * taken; or the reason, if none.
   */
  async takeScenes(a: MapArrival): Promise<{ maps: { id: string; name: string }[]; stamp: string } | { error: string }> {
    if (!this.info) return { error: "That room isn't there any more." };
    // (What another room hands over is a copy of what it sent: the same shape, whatever its type says here.)
    const bundle = (await this.env.ROOMS.getByName(a.from).exportScenes(Object.keys(a.ids), a.keep)) as unknown as MapBundle | { error: string };
    if ("error" in bundle) return { error: bundle.error };
    // From here on nothing waits, so nothing else happens in between: all of it arrives, or none.
    const info = this.info;
    if (!info) return { error: "That room isn't there any more." };
    if (this.scenes.size + bundle.scenes.length > MAX_SCENES) return { error: `“${info.name}” has as many scenes as a room can hold (${MAX_SCENES}).` };
    if (Object.values(a.ids).some((id) => this.scenes.has(id))) return { error: "Try again." };
    // Each picture is this room's now: one it had, or one made for it. One made already (asked twice) is made once.
    const made = a.made.filter((x) => isId(x.id) && !this.assets.has(x.id));
    const fresh = new Set(made.map((x) => x.id));
    for (const id of Object.values(a.pictures)) {
      if (id !== null && !this.assets.has(id) && !fresh.has(id)) return { error: "A picture it needs was just deleted there. Try again." };
    }
    const firstOrder = Math.max(0, ...[...this.scenes.values()].map((s) => s.order + 1));
    const newId = () => randomId(12);
    const home = rehomeMaps(bundle, {
      ids: a.ids,
      pictures: a.pictures,
      metric: isMetric(info.settings),
      grid: defaultGrid(info.settings),
      firstOrder,
      now: Date.now(),
      newId,
      // A copy of a map this room has already is a map of its own here, not more levels of that one.
      regroup: regroupFor(bundle.scenes, this.scenes.values(), newId),
    });
    if ("error" in home) return home;
    if (home.items.some((i) => this.items.has(i.id))) return { error: "Try again." };
    const perScene = new Map<string, number>();
    let bytes = this.totalItemBytes;
    for (const i of home.items) {
      perScene.set(i.sceneId, (perScene.get(i.sceneId) ?? 0) + 1);
      bytes += JSON.stringify(i).length;
    }
    const crowded = home.scenes.find((s) => (perScene.get(s.id) ?? 0) > LIMITS.itemsPerScene);
    if (crowded) return { error: `“${crowded.name}” has more on it than a map can hold.` };
    if (bytes > MAX_ROOM_ITEM_BYTES) return { error: "That room is full: delete some drawings or fog shapes (or old scenes) there first." };
    const pictures = [...this.assets.values()];
    if (pictures.length + made.length > MAX_ASSETS || pictures.reduce((n, x) => n + x.bytes, 0) + made.reduce((n, x) => n + x.bytes, 0) > MAX_ASSET_BYTES) {
      return { error: "That room has as many images as it can hold. Delete some there first." };
    }
    // As many of their notes' links as there's room for, as for tokens moved on their own.
    const notes = { ...this.tokenNotes };
    let linked = Object.keys(notes).length;
    for (const [id, ref] of Object.entries(home.notes)) {
      if (linked >= VAULT_LIMITS.tokenNotes) break;
      notes[id] = ref;
      linked++;
    }
    const notesChanged = linked !== Object.keys(this.tokenNotes).length;
    const changes = this.changesOf(new Map<string, Item | null>(home.items.map((i) => [i.id, i])));
    this.ctx.storage.transactionSync(() => {
      for (const x of made) this.saveAsset(x);
      for (const s of home.scenes) this.saveScene(s);
      this.storeItems(changes);
      for (const [id, s] of Object.entries(home.stats)) this.sql.exec(`INSERT OR REPLACE INTO token_stats (id, data) VALUES (?, ?)`, id, JSON.stringify(s));
      if (notesChanged) this.setMeta("token_notes", notes);
      for (const e of home.explored) {
        this.sql.exec(`INSERT OR REPLACE INTO explored_maps (scene_id, who, key, bits, lit) VALUES (?, ?, ?, ?, ?)`, e.sceneId, e.who, e.key, e.bits, e.lit ?? null);
      }
    });
    // Pictures first, then the scenes, so everything on them has its place as it arrives. Only the GM's pages hear of any of it: no player is on a scene that's new.
    for (const x of made) {
      this.assets.set(x.id, x);
      this.broadcastAsset(x);
    }
    for (const s of home.scenes) {
      this.scenes.set(s.id, s);
      this.broadcastScene(s, "", undefined);
    }
    this.holdItems(changes);
    for (const [id, s] of Object.entries(home.stats)) {
      this.tokenStats.set(id, s);
      this.broadcast({ t: "tokenStats", id, stats: s }, (c) => c.role === "gm" && !c.display);
    }
    if (notesChanged) {
      this.tokenNotes = notes;
      this.broadcast({ t: "tokenNotes", notes }, (c) => c.role === "gm" && !c.display);
    }
    for (const e of home.explored) {
      this.broadcast({ t: "explore", sceneId: e.sceneId, key: e.key, ...(e.who ? { who: e.who } : {}), bits: e.bits, ...(e.lit !== undefined ? { litBits: e.lit } : {}) }, (c) => this.onScene(c, e.sceneId));
    }
    return { maps: home.scenes.map((s) => ({ id: s.id, name: s.name })), stamp: bundle.stamp };
  }

  /** Whether these scenes are all here: the Worker asking, when this room's answer to takeScenes never came. */
  hasScenes(ids: string[]): boolean {
    return !!this.info && ids.length > 0 && ids.every((id) => this.scenes.has(id));
  }

  /**
   * GM: maps that have arrived in another room, taken out of this one, with everything on them,
   * their tokens' stats, notes' links and initiative entries, and what's explored of them. Only
   * while they're still what that room took (`stamp`, from exportScenes) and nobody's on them:
   * otherwise they stay, and the GM is told why (they're in both rooms then, never in neither).
   */
  removeScenes(ids: string[], stamp: string): { removed: number } | { kept: string } {
    if (!this.info) return { removed: 0 };
    const scenes = [...new Set(ids)].map((id) => this.scenes.get(id)).filter((s): s is Scene => !!s);
    if (!scenes.length) return { removed: 0 };
    if (mapHeld(scenes, this.scenes.size, this.activeSceneId, [...this.placed.values()])) return { kept: "Players are on it now, so it wasn't taken out of this room." };
    const all = this.gather(scenes);
    if (all.stamp !== stamp) return { kept: "It changed here while it was moving, so it wasn't taken out of this room." };
    const gone = new Set(all.items.filter((i) => i.kind === "token").map((i) => i.id));
    const stats = [...gone].filter((id) => this.tokenStats.has(id));
    const notes = { ...this.tokenNotes };
    for (const id of gone) delete notes[id];
    const notesChanged = Object.keys(notes).length !== Object.keys(this.tokenNotes).length;
    this.dropScenes(
      scenes.map((s) => s.id),
      "",
      undefined,
      () => {
        for (const id of stats) this.sql.exec(`DELETE FROM token_stats WHERE id = ?`, id);
        if (notesChanged) this.setMeta("token_notes", notes);
      },
    );
    for (const id of stats) {
      this.tokenStats.delete(id);
      this.broadcast({ t: "tokenStats", id, stats: null }, (c) => c.role === "gm" && !c.display);
    }
    if (notesChanged) {
      this.tokenNotes = notes;
      this.broadcast({ t: "tokenNotes", notes }, (c) => c.role === "gm" && !c.display);
    }
    // Their tokens leave the initiative list here, as a token deleted does.
    const leaving = this.initiative.entries.filter((e) => e.tokenId && gone.has(e.tokenId));
    if (leaving.length) this.applyInitiative(leaving.map((e) => ({ op: "remove", id: e.id })));
    return { removed: scenes.length };
  }

  /**
   * A combat rest taken from a character's card (index.ts rolled its dice and added the roll to
   * their sheet): the roll in the chat as the player who took it, a line saying their HP now, and
   * every page told to read the party again, so their HP bar shows it. The roll comes in their dice.
   */
  combatRested(userId: string, roll: RollResult, label: string, line: string, dice?: string): void {
    if (!this.info) throw new Error("Room not found");
    let who: Conn | null = null;
    for (const ws of this.ctx.getWebSockets()) {
      const c = ws.deserializeAttachment() as Conn | null;
      if (c && c.userId === userId && !c.display) {
        who = c;
        break;
      }
    }
    const from = { userId, name: who?.name ?? "Player", color: who?.color ?? "#888888", role: who?.role ?? ("player" as Role) };
    const ts = Date.now();
    this.postMessage({ id: randomId(12), ts, ...from, kind: "roll", text: rollLabel(label, false), roll, ...(isCharacterDice(dice) ? { dice } : {}) });
    const text = cleanText(line, LIMITS.chat);
    if (text) this.postMessage({ id: randomId(12), ts, ...from, kind: "chat", text });
    this.broadcast({ t: "party" });
  }

  /**
   * Something about the party changed for every page at once (a character's pose): each page reads
   * it again now rather than at its next minute, and the GM's page puts their tokens in it.
   */
  partyChanged(): void {
    if (!this.info) return;
    this.broadcast({ t: "party" });
  }

  /**
   * A character's tokens in this room, on every scene, put in the picture their character shows now
   * (a pose picked, or their usual picture or figure again), by the Worker for every room at once.
   * `want` is that picture's name (shared/characters.ts wantedPicture), with `source`, where its
   * bytes are in R2, for when this room hasn't got it yet; or the start of their figure's name, a
   * picture the room has only if one of their tokens was put down in it (pages draw figures).
   * `squares` is the size their pose makes them (shared/characters.ts poseSquares: 2 for a mount),
   * or null for their tokens' own size: a token grows or shrinks about its centre, onto the grid as
   * the board snaps one of its size (poseResize), and keeps the size it was to go back to. That
   * happens even when the picture can't be had here.
   * The tokens keep everything else; it isn't an undo step, and every page that sees them gets them.
   * How many tokens changed.
   */
  async followCharacter(sheetId: string, want: { name: string; source: string | null } | { figure: string }, squares: number | null = null): Promise<number> {
    if (!this.info) return 0;
    const tokens = [...this.items.values()].filter((i): i is TokenItem => i.kind === "token" && i.character === sheetId);
    if (!tokens.length) return 0;
    const asset = await this.characterPicture(want);
    const next = new Map<string, Item | null>();
    for (const t of tokens) {
      const scene = this.scenes.get(t.sceneId);
      const resize = scene ? poseResize(t, squares, scene.grid, sceneSnaps(scene, this.info.settings)) : null;
      const picture = asset && t.assetId !== asset.id ? asset.id : null;
      if (!resize && !picture) continue;
      const { usualSize: _was, ...rest } = t;
      const usualSize = resize ? resize.usualSize : (t.usualSize ?? null);
      next.set(t.id, {
        ...rest,
        ...(picture ? { assetId: picture } : {}),
        ...(resize ? { size: resize.size, x: resize.x, y: resize.y } : {}),
        ...(usualSize !== null ? { usualSize } : {}),
      });
    }
    this.changeItems(next);
    return next.size;
  }

  /**
   * The room's picture for what a character's tokens are to show (followCharacter): one it has by
   * that name, else copied from R2 once as a GM picture. Null when it can't be had here.
   */
  private async characterPicture(want: { name: string; source: string | null } | { figure: string }): Promise<Asset | null> {
    if (!this.info) return null;
    const pictures = [...this.assets.values()].filter((a) => a.kind === "token").sort((a, b) => a.createdAt - b.createdAt);
    const have = "name" in want ? pictures.find((a) => a.name === want.name) : pictures.filter((a) => a.name.startsWith(want.figure)).pop();
    if (have) return have;
    if (!("name" in want) || !want.source) return null;
    const obj = await this.env.FILES.get(want.source);
    if (!obj) return null;
    const body = await obj.arrayBuffer();
    if (pictures.length + 1 > MAX_ASSETS || [...this.assets.values()].reduce((n, x) => n + x.bytes, 0) + body.byteLength > MAX_ASSET_BYTES) {
      console.error(JSON.stringify({ message: "no room for a character's picture", room: this.info.id }));
      return null;
    }
    const size = imageSize(new Uint8Array(body, 0, Math.min(SIZE_BYTES, body.byteLength))) ?? { width: 1024, height: 1024 };
    const mime = obj.httpMetadata?.contentType ?? "image/png";
    const id = randomId(16);
    await this.env.FILES.put(fileKey(this.info.id, id), body, { httpMetadata: { contentType: mime, cacheControl: "public, max-age=31536000, immutable" } });
    const asset: Asset = { id, name: want.name, kind: "token", width: size.width, height: size.height, mime, bytes: body.byteLength, owner: GM_OWNER, createdAt: Date.now() };
    this.saveAsset(asset);
    this.assets.set(id, asset);
    this.broadcastAsset(asset);
    return asset;
  }

  /**
   * Deletes the room's files and storage. The room id comes from the caller, so a
   * retry after a failure part-way through still cleans up the files.
   */
  async destroy(roomId: string): Promise<void> {
    // From here on every handler sees "no room", even while the cleanup below is awaiting I/O.
    this.info = null;
    for (const ws of this.ctx.getWebSockets()) {
      this.send(ws, { t: "closed", reason: "deleted" });
      try {
        ws.close(CLOSE_DELETED, "Room deleted");
      } catch {
        // already closing
      }
    }
    let cursor: string | undefined;
    do {
      const list = await this.env.FILES.list({ prefix: `rooms/${roomId}/`, cursor });
      if (list.objects.length) await this.env.FILES.delete(list.objects.map((o) => o.key));
      cursor = list.truncated ? list.cursor : undefined;
    } while (cursor);
    await this.ctx.storage.deleteAll();
    this.activeSceneId = null;
    this.placed.clear();
    this.scenes.clear();
    this.items.clear();
    this.itemBytes.clear();
    this.ownerBytes.clear();
    this.totalItemBytes = 0;
    this.playerItemBytes = 0;
    this.tombstones.clear();
    this.sessionSeqs.clear();
    this.lastPlayerInitiative.clear();
    this.assets.clear();
    this.initiative = { entries: [], turn: 0, round: 1 };
  }

  // ---------------------------------------------------------------- WebSockets

  async fetch(request: Request): Promise<Response> {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
      return new Response("Expected a WebSocket upgrade", { status: 426 });
    }
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];

    if (!this.info) {
      server.accept();
      server.send(JSON.stringify({ t: "closed", reason: "notfound" } satisfies ServerMsg));
      server.close(CLOSE_NOT_FOUND, "Room not found");
      return new Response(null, { status: 101, webSocket: client });
    }

    const url = new URL(request.url);
    // The Worker sets this header after checking the GM cookie; browsers can't reach this object directly.
    const display = request.headers.get("X-Tabletop-Display") === "1";
    const role: Role = !display && request.headers.get("X-Tabletop-Role") === "gm" ? "gm" : "player";
    const uid = url.searchParams.get("uid");
    const sid = url.searchParams.get("sid");
    const version = Number(url.searchParams.get("v"));
    const v = Number.isSafeInteger(version) && version > 0 ? version : 1;
    // The build of the tab's code. Code from before builds were compared doesn't say.
    const build = url.searchParams.get("b");
    const conn: Conn = display
      ? {
          connId: randomId(10),
          userId: randomId(16),
          name: "Table display",
          color: "#8a8f98",
          role: "player",
          sid: randomId(16),
          display: true,
          v,
        }
      : {
          connId: randomId(10),
          // Every GM connection shares one identity no player id can equal, so a player
          // who copies the GM's browser id gets nothing of the GM's.
          userId: role === "gm" ? GM_OWNER : isId(uid) ? uid : randomId(16),
          name: cleanText(url.searchParams.get("name"), LIMITS.playerName) || (role === "gm" ? "GM" : "Player"),
          color: cleanColor(url.searchParams.get("color")) ?? "#4f9dde",
          role,
          // A tab that doesn't say which it is gets a fresh identity: nothing is deduplicated for it.
          sid: isId(sid) ? sid : randomId(16),
          v,
        };
    this.ctx.acceptWebSocket(server);
    server.serializeAttachment(conn);
    this.send(server, this.hello(conn));
    // A tab left open across an update is missing whatever came since (new tools, say).
    // Newer code shows a reload button (a display reloads itself); older code can only
    // show a message.
    if (!build) this.warnOutdated(server, conn);
    else if (build !== BUILD_ID) this.send(server, { t: "outdated" });
    if ([...this.items.values()].some((i) => this.withheld(conn, i))) this.warnOutdated(server, conn);
    if (role === "gm") this.tellAboutOutdatedDisplays(server);
    if (role === "gm" && !display && this.problems.length) this.send(server, { t: "problems", problems: this.problems });
    if (display && this.displayView && this.displayView.sceneId === this.activeSceneId) {
      this.send(server, { t: "eph", from: "", e: this.displayView });
    }
    this.broadcastPlayers();
    if (role === "gm") {
      this.env.DIRECTORY.getByName("main")
        .touchRoom(this.info.id)
        .catch((err: unknown) => console.error(JSON.stringify({ message: "touchRoom failed", error: String(err) })));
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  async webSocketMessage(ws: WebSocket, message: string | ArrayBuffer): Promise<void> {
    const conn = ws.deserializeAttachment() as Conn | null;
    if (!conn || !this.info || typeof message !== "string") return;
    let msg: ClientMsg;
    try {
      msg = JSON.parse(message) as ClientMsg;
    } catch {
      this.send(ws, { t: "error", message: "The server couldn't read that message." });
      return;
    }
    if (!msg || typeof msg !== "object") return;
    // A table display only watches (but tells the GM what it couldn't show).
    if (conn.display && msg.t !== "problem") return;
    const raw = msg.t === "eph" ? undefined : (msg as { seq?: unknown }).seq;
    const seq = typeof raw === "number" && Number.isSafeInteger(raw) && raw > 0 ? raw : undefined;
    if (seq !== undefined) {
      if (seq <= this.lastSeq(conn)) {
        // Already applied: it came on an earlier connection too. Just tell the tab how things stand.
        this.resync(ws, conn, msg, seq);
        return;
      }
      // Recorded before handling, so a handler that waits on I/O can't let a copy in meanwhile.
      this.recordSeq(conn, seq);
    }
    try {
      await this.handle(ws, conn, msg, seq);
    } catch (err) {
      console.error(JSON.stringify({ message: "message handler failed", t: msg.t, error: String(err) }));
      this.send(ws, { t: "error", message: "Something went wrong on the server." });
      if (seq !== undefined) this.resync(ws, conn, msg, seq);
      return;
    }
    // Item changes are confirmed by their echo; everything else gets an ack.
    if (seq !== undefined && msg.t !== "items") this.send(ws, { t: "ack", seq });
  }

  private sessionKey(conn: Conn): string {
    return `${conn.userId}|${conn.sid}`;
  }

  private lastSeq(conn: Conn): number {
    const key = this.sessionKey(conn);
    let v = this.sessionSeqs.get(key);
    if (v === undefined) {
      v = this.sql.exec<{ last_seq: number }>(`SELECT last_seq FROM sessions WHERE id = ?`, key).toArray()[0]?.last_seq ?? 0;
      if (this.sessionSeqs.size >= MAX_SESSIONS) this.sessionSeqs.clear();
      this.sessionSeqs.set(key, v);
    }
    return v;
  }

  private recordSeq(conn: Conn, seq: number): void {
    const key = this.sessionKey(conn);
    const known = (this.sessionSeqs.get(key) ?? 0) > 0;
    this.sessionSeqs.set(key, seq);
    this.sql.exec(
      `INSERT INTO sessions (id, last_seq, at) VALUES (?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET last_seq = excluded.last_seq, at = excluded.at`,
      key,
      seq,
      Date.now(),
    );
    if (!known) {
      this.sql.exec(
        `DELETE FROM sessions WHERE id NOT IN (SELECT id FROM sessions ORDER BY at DESC LIMIT ?)`,
        MAX_SESSIONS,
      );
    }
  }

  /**
   * Answers a change that won't be applied (a copy of one already applied, or one
   * whose handler failed) with the current state of what it touched, so the sender's
   * unconfirmed copy is settled and corrected.
   */
  private resync(ws: WebSocket, conn: Conn, msg: ClientMsg, seq: number): void {
    const gm = conn.role === "gm";
    if (msg.t === "items") {
      const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
      const idOf = (v: unknown): unknown => (typeof v === "string" ? v : (v as { id?: unknown } | null)?.id);
      const ids = new Set<string>();
      for (const v of [...list(msg.upsert), ...list(msg.patch), ...list(msg.delete)]) {
        const id = idOf(v);
        if (isId(id) && ids.size < MAX_OPS_PER_MESSAGE) ids.add(id);
      }
      const upsert: Item[] = [];
      const del: string[] = [];
      for (const id of ids) {
        const item = this.items.get(id);
        if (item && this.sees(conn, item)) upsert.push(item);
        else del.push(id);
      }
      const out: Extract<ServerMsg, { t: "items" }> = { t: "items", by: conn.connId, seq };
      if (upsert.length) out.upsert = upsert;
      if (del.length) out.delete = del;
      const sceneId = (msg.scene as { id?: unknown } | undefined)?.id;
      const scene = gm && isId(sceneId) ? this.scenes.get(sceneId) : undefined;
      if (scene) out.scene = scene;
      this.send(ws, out);
      return;
    }
    if (msg.t === "scene.upsert" && gm) {
      const id = (msg.scene as { id?: unknown } | undefined)?.id;
      const scene = isId(id) ? this.scenes.get(id) : undefined;
      if (scene) this.send(ws, { t: "scene.upsert", scene, by: conn.connId, seq });
      else if (isId(id)) this.send(ws, { t: "scene.delete", id, by: conn.connId, seq });
    } else if (msg.t === "initiative.op") {
      this.send(ws, { t: "initiative", initiative: this.initiativeFor(conn), by: conn.connId, seq });
    }
    this.send(ws, { t: "ack", seq });
  }

  async webSocketClose(ws: WebSocket): Promise<void> {
    this.broadcastPlayers(ws);
  }

  async webSocketError(ws: WebSocket): Promise<void> {
    this.broadcastPlayers(ws);
  }

  // ---------------------------------------------------------------- message handling

  private async handle(ws: WebSocket, conn: Conn, msg: ClientMsg, seq: number | undefined): Promise<void> {
    const gm = conn.role === "gm";
    switch (msg.t) {
      case "items":
        this.handleItems(ws, conn, msg, seq);
        return;

      case "scene.upsert": {
        if (!gm) return this.deny(ws);
        const id = (msg.scene as Scene | undefined)?.id;
        const existing = isId(id) ? this.scenes.get(id) : undefined;
        const refuse = (message?: string) => {
          if (message) this.send(ws, { t: "error", message });
          // Put the sender's copy back: remove a scene it created, or restore the stored one.
          if (existing) this.send(ws, { t: "scene.upsert", scene: existing, by: conn.connId, seq });
          else if (isId(id)) this.send(ws, { t: "scene.delete", id, by: conn.connId, seq });
        };
        // An edit to a scene someone has deleted since: it stays deleted.
        if (!existing && !msg.create) return refuse();
        if (!existing && this.scenes.size >= MAX_SCENES) return refuse(`A room can hold at most ${MAX_SCENES} scenes.`);
        // A new scene missing grid settings gets the room's own (in metres, if it measures in them).
        const scene = sanitizeScene(msg.scene, existing, defaultGrid(this.info!.settings));
        if (!scene) return refuse("That scene couldn't be saved.");
        this.saveScene(scene);
        this.scenes.set(scene.id, scene);
        this.broadcastScene(scene, conn.connId, seq);
        return;
      }

      case "scene.delete": {
        if (!gm) return this.deny(ws);
        this.dropScenes([msg.id], conn.connId, seq);
        return;
      }

      case "scene.activate": {
        if (!gm) return this.deny(ws);
        if (!this.scenes.has(msg.id)) return;
        const before = this.viewerScenes();
        // Show to players (all): everyone together there. The party's tokens taken there (Take the
        // party): whoever had been sent there on their own is with the party again.
        const unplaced = [...this.placed].filter(([, id]) => msg.all === true || id === msg.id).map(([user]) => user);
        for (const user of unplaced) this.placed.delete(user);
        this.ctx.storage.transactionSync(() => {
          this.setMeta("active", msg.id);
          if (unplaced.length) this.savePlaced();
        });
        const moved = this.activeSceneId !== msg.id;
        this.activeSceneId = msg.id;
        if (unplaced.length) this.broadcastPlaced();
        // Only those whose scene changed are sent it: someone on their own elsewhere stays undisturbed.
        this.broadcastActive(before, moved);
        return;
      }

      case "scene.send": {
        // GM: these people (by userId) see this scene, apart from the party; to the live scene, back with it.
        if (!gm) return this.deny(ws);
        if (!this.scenes.has(msg.id) || !Array.isArray(msg.users)) return;
        const users = [...new Set(msg.users.filter(isId))].slice(0, MAX_SENT);
        if (!users.length) return;
        const before = this.viewerScenes();
        for (const user of users) {
          if (msg.id === this.activeSceneId) this.placed.delete(user);
          else this.placed.set(user, msg.id);
        }
        this.savePlaced();
        this.broadcastPlaced();
        this.broadcastActive(before, false);
        return;
      }

      case "asset.rename": {
        const asset = this.assets.get(msg.id);
        if (!asset) return;
        if (!gm && asset.owner !== conn.userId) return this.deny(ws);
        const name = cleanText(msg.name, LIMITS.name);
        if (!name) return;
        const next = { ...asset, name };
        this.saveAsset(next);
        this.assets.set(next.id, next);
        this.broadcastAsset(next);
        return;
      }

      case "asset.delete": {
        const asset = this.assets.get(msg.id);
        if (!asset) return;
        if (!gm && asset.owner !== conn.userId) return this.deny(ws);
        this.sql.exec(`DELETE FROM assets WHERE id = ?`, asset.id);
        this.assets.delete(asset.id);
        this.broadcast({ t: "asset.delete", id: asset.id }, (c) => canSeeAsset(asset, c));
        try {
          // And its smaller copy, if it's a big map that has one.
          await this.env.FILES.delete([fileKey(this.info!.id, asset.id), smallFileKey(this.info!.id, asset.id)]);
        } catch (err) {
          console.error(JSON.stringify({ message: "R2 delete failed", assetId: asset.id, error: String(err) }));
        }
        return;
      }

      case "room.update": {
        if (!gm) return this.deny(ws);
        const info = this.info!;
        const name = msg.name === undefined ? info.name : cleanText(msg.name, LIMITS.name) || info.name;
        const settings = msg.settings === undefined ? info.settings : sanitizeSettings(msg.settings, info.settings);
        const next: RoomInfo = { ...info, name, settings };
        this.setMeta("info", next);
        this.info = next;
        this.broadcast({ t: "room", room: next });
        if (name !== info.name) {
          await this.env.DIRECTORY.getByName("main").renameRoom(info.id, name);
        }
        return;
      }

      case "initiative.op": {
        const op = this.cleanInitOp(msg.op, conn);
        if (op === "stale") {
          // Someone ended that turn first; just put the sender's copy right.
          this.send(ws, { t: "initiative", initiative: this.initiativeFor(conn), by: conn.connId, seq });
          return;
        }
        if (!op) {
          this.send(ws, { t: "error", message: "That initiative change wasn't allowed." });
          // Put the sender's copy back to what's stored.
          this.send(ws, { t: "initiative", initiative: this.initiativeFor(conn), by: conn.connId, seq });
          return;
        }
        this.applyInitiative(op, conn.connId, seq);
        return;
      }

      case "chat": {
        const text = cleanText(msg.text, LIMITS.chat);
        if (!text || conn.display) return;
        // A whisper: to someone in the room now (by their browser's id, as the player list has it).
        let to: ChatMessage["to"];
        if (typeof msg.to === "string" && msg.to) {
          const them = this.players().find((p) => p.userId === msg.to && !p.display);
          if (!them) {
            this.send(ws, { t: "error", message: "They've left the room, so your whisper wasn't sent." });
            return;
          }
          to = { userId: them.userId, name: them.name, color: them.color, role: them.role };
        }
        this.postMessage({
          id: randomId(12),
          ts: Date.now(),
          userId: conn.userId,
          name: conn.name,
          color: conn.color,
          role: conn.role,
          kind: "chat",
          text,
          ...(to ? { to } : msg.toGm === true ? { private: true } : {}),
        });
        return;
      }

      case "explore": {
        // Anyone at the table but a display (which changes nothing) adds what the party, or with
        // `who` one of its characters on the scene, has just seen, on a scene with lighting on, on
        // the scene's grid as it is now.
        if (conn.display) return;
        const scene = typeof msg.sceneId === "string" ? this.scenes.get(msg.sceneId) : undefined;
        if (!scene?.vision?.on || !Array.isArray(msg.cells) || msg.cells.length > MAX_EXPLORE_BATCH) return;
        const lit = Array.isArray(msg.lit) && msg.lit.length <= MAX_EXPLORE_BATCH ? msg.lit : undefined;
        const grid = exploreGrid(scene);
        if (msg.key !== grid.key) return;
        const who = msg.who ?? "";
        const here = this.charactersOn(scene.id);
        if (who && !(isSheetId(who) && here.has(who))) return;
        // A character's exploring is the party's too (the GM's map); the party's, seeing together,
        // is every character's there.
        const maps = who ? [who, ""] : ["", ...(scene.vision.perPlayer ? [] : here)];
        for (const m of maps) this.addExplored(scene.id, m, grid, msg.cells, lit);
        return;
      }

      case "explore.reset": {
        if (!gm) return this.deny(ws);
        const scene = typeof msg.sceneId === "string" ? this.scenes.get(msg.sceneId) : undefined;
        if (!scene) return;
        this.forgetExplored(scene.id);
        this.broadcast({ t: "explore", sceneId: scene.id, key: exploreGrid(scene).key, reset: true }, (c) => this.onScene(c, scene.id));
        return;
      }

      case "roll": {
        let roll;
        try {
          roll = rollDice(String(msg.expr ?? ""), secureRng);
        } catch (err) {
          const message = err instanceof DiceError ? err.message : "That roll didn't work.";
          this.send(ws, { t: "error", message });
          return;
        }
        const dice = await this.diceFor(conn, msg.character);
        this.postMessage({
          id: randomId(12),
          ts: Date.now(),
          userId: conn.userId,
          name: conn.name,
          color: conn.color,
          role: conn.role,
          kind: "roll",
          text: rollLabel(msg.label, !!msg.initiative && roll.total > INITIATIVE_MAX),
          roll,
          ...(dice !== PLAIN_DICE ? { dice } : {}),
          ...(msg.private ? { private: true } : {}),
        });
        if (msg.initiative) this.rollIntoInitiative(conn, msg.initiative, roll.total, !!msg.private);
        return;
      }

      case "profile": {
        const name = cleanText(msg.name, LIMITS.playerName) || conn.name;
        const color = cleanColor(msg.color) ?? conn.color;
        // Every tab of the same person gets the new name, so the player list agrees.
        for (const other of this.ctx.getWebSockets()) {
          const c = other.deserializeAttachment() as Conn | null;
          if (c && c.userId === conn.userId && c.role === conn.role) other.serializeAttachment({ ...c, name, color });
        }
        this.broadcastPlayers();
        return;
      }

      case "eph":
        this.handleEph(ws, conn, msg.e);
        return;

      case "problem":
        this.addProblem(conn, msg);
        return;

      case "sting": {
        // One hit, now, for everyone else here: never kept. The GM's own tab has played it already, and a
        // table display plays no sound.
        if (!gm) return this.deny(ws);
        if (!isSting(msg.id)) return;
        const now = Date.now();
        if (now - (this.lastStingAt || 0) < STING_GAP_MS) return;
        this.lastStingAt = now;
        const data = JSON.stringify({ t: "sting", id: msg.id } satisfies ServerMsg);
        for (const target of this.ctx.getWebSockets()) {
          if (target === ws) continue;
          const c = target.deserializeAttachment() as Conn | null;
          if (c && !c.display) this.sendRaw(target, data);
        }
        return;
      }

      case "crawl": {
        // The opening crawl (shared/crawl.ts): passed on to every page here now, the GM's own and table
        // displays too, and never kept, so a page that joins later gets nothing of it. Only its words
        // go, tidied and capped here whatever the page sent.
        if (!gm) return this.deny(ws);
        const m = msg as { op?: unknown; id?: unknown; at?: unknown; title?: unknown; text?: unknown; speed?: unknown; look?: unknown };
        if (m.op === "play") {
          const text = cleanCrawlText(m.text);
          if (!text) return;
          const now = Date.now();
          if (now - (this.lastCrawlAt || 0) < CRAWL_GAP_MS) return;
          this.lastCrawlAt = now;
          this.broadcast({
            t: "crawl",
            op: "play",
            id: randomId(10),
            title: cleanCrawlTitle(m.title),
            text,
            speed: isCrawlSpeed(m.speed) ? m.speed : "medium",
            look: isCrawlLook(m.look) ? m.look : CRAWL_LOOK,
          });
          return;
        }
        // Which one, as the room named it; a page with another on screen, or none, takes no notice.
        if (typeof m.id !== "string" || !/^[A-Za-z0-9]{10}$/.test(m.id)) return;
        if (m.op === "stop") {
          this.broadcast({ t: "crawl", op: "stop", id: m.id });
        } else if (m.op === "pause" || m.op === "resume") {
          const at = typeof m.at === "number" && Number.isFinite(m.at) ? Math.max(0, Math.round(m.at)) : 0;
          this.broadcast({ t: "crawl", op: m.op, id: m.id, at });
        }
        return;
      }

      case "calendar.changed": {
        // Anyone's (a player's log line changes it too), never a display's.
        if (conn.display) return;
        const version = (msg as { version?: unknown }).version;
        this.broadcast({ t: "calendar", version: typeof version === "number" && Number.isFinite(version) ? version : 0 });
        return;
      }

      case "handout.show": {
        if (!gm) return this.deny(ws);
        const html = typeof msg.html === "string" ? msg.html.slice(0, VAULT_LIMITS.handoutBytes) : "";
        if (!html.trim()) return;
        const shown: Handout = { id: randomId(10), title: cleanText(msg.title, VAULT_LIMITS.title) || "Handout", html, at: Date.now() };
        this.handouts = keepHandouts([shown, ...this.handouts]);
        this.setMeta("handouts", this.handouts);
        this.broadcast({ t: "handouts", handouts: this.handouts, shown: shown.id });
        return;
      }

      case "handout.remove": {
        if (!gm) return this.deny(ws);
        const id = (msg as { id?: unknown }).id;
        if (!this.handouts.some((h) => h.id === id)) return;
        this.handouts = this.handouts.filter((h) => h.id !== id);
        this.setMeta("handouts", this.handouts);
        this.broadcast({ t: "handouts", handouts: this.handouts });
        return;
      }

      case "token.note": {
        if (!gm) return this.deny(ws);
        const { id, note } = msg as { id?: unknown; note?: unknown };
        // A note named with its vault ("Elmhaven|Factions/Red Sash.md"), or null to unlink.
        const ref = note === null ? null : parseNoteRef(note);
        if (typeof id !== "string" || !isId(id) || (note !== null && !ref)) return;
        const next = { ...this.tokenNotes };
        if (!ref) delete next[id];
        else if (Object.keys(next).length < VAULT_LIMITS.tokenNotes || next[id]) next[id] = note as string;
        this.tokenNotes = next;
        this.setMeta("token_notes", next);
        this.broadcast({ t: "tokenNotes", notes: next }, (c) => c.role === "gm" && !c.display);
        return;
      }

      case "token.stats": {
        if (!gm) return this.deny(ws);
        const { id, stats } = msg as { id?: unknown; stats?: unknown };
        const token = typeof id === "string" ? this.items.get(id) : undefined;
        // A character's come from their sheet; a compass isn't a creature.
        if (typeof id !== "string" || token?.kind !== "token" || token.character || isCompass(token)) return;
        const clean = stats === null ? null : sanitizeTokenStats(stats);
        if (stats !== null && !clean) return;
        if (clean) {
          this.tokenStats.set(id, clean);
          this.sql.exec(`INSERT OR REPLACE INTO token_stats (id, data) VALUES (?, ?)`, id, JSON.stringify(clean));
        } else {
          this.tokenStats.delete(id);
          this.sql.exec(`DELETE FROM token_stats WHERE id = ?`, id);
        }
        this.broadcast({ t: "tokenStats", id, stats: clean }, (c) => c.role === "gm" && !c.display);
        return;
      }

      case "problems.clear":
        if (!gm) return this.deny(ws);
        this.problems = [];
        this.setMeta("problems", this.problems);
        this.sendProblems();
        return;

      case "room.goto": {
        if (!gm) return this.deny(ws);
        const to = (msg as { to?: unknown }).to;
        const target =
          typeof to === "string" && to !== this.info?.id
            ? (await this.env.DIRECTORY.getByName("main").listRooms()).find((r) => r.id === to)
            : undefined;
        if (!target) {
          this.send(ws, { t: "error", message: "That room isn't there any more." });
          return;
        }
        // Everyone but table displays, which have a link of their own for each room.
        this.broadcast({ t: "goto", room: { id: target.id, name: target.name } }, (c) => !c.display);
        return;
      }

      default:
        return;
    }
  }

  private handleItems(ws: WebSocket, conn: Conn, msg: Extract<ClientMsg, { t: "items" }>, seq: number | undefined): void {
    const settings = this.info!.settings;
    const isGm = conn.role === "gm";
    const changes: Change[] = [];
    const refused = new Set<string>();
    // Ids the sender asked about that, as far as the sender may know, don't exist.
    const gone: string[] = [];
    let full = false;
    /** Something the GM tried to put back is in another room now (MOVED_AWAY). */
    let movedAway = false;
    // Several operations in one message may touch the same item; each sees the result of the previous one.
    const staged = new Map<string, Item | null>();
    const stagedBytes = new Map<string, number>();
    const current = (id: string): Item | null => (staged.has(id) ? staged.get(id)! : (this.items.get(id) ?? null));
    const sizeOf = (id: string): number => (stagedBytes.has(id) ? stagedBytes.get(id)! : (this.itemBytes.get(id) ?? 0));
    const hiddenFromSender = (item: Item) => !isGm && !visibleToPlayer(item, this.sceneOf(conn));
    const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
    const idOf = (v: unknown): unknown => (typeof v === "string" ? v : (v as { id?: unknown } | null)?.id);
    const ops = { upsert: list(msg.upsert), patch: list(msg.patch), delete: list(msg.delete) };
    // A change to the scene itself that goes with these items (covering it in fog, a new
    // map). Both happen or neither does: fog removed without the cover that should
    // replace it would show players the map.
    let scene: Scene | null = null;
    let sceneCorrection: Scene | null = null;
    /** The scene change itself was refused (not the GM, or the scene is gone): already answered. */
    let sceneInvalid = false;
    if (msg.scene !== undefined) {
      const sceneId = (msg.scene as { id?: unknown } | null)?.id;
      const existing = isGm && isId(sceneId) ? this.scenes.get(sceneId) : undefined;
      scene = existing ? sanitizeScene(msg.scene, existing) : null;
      if (!scene) {
        sceneInvalid = true;
        for (const v of [...ops.upsert, ...ops.patch, ...ops.delete]) {
          const id = idOf(v);
          if (isId(id)) refused.add(id);
        }
        ops.upsert = [];
        ops.patch = [];
        ops.delete = [];
        if (!isGm) this.deny(ws);
        else if (existing) sceneCorrection = existing;
        else if (isId(sceneId)) this.send(ws, { t: "scene.delete", id: sceneId, by: conn.connId, seq });
      }
    }
    // Never drop operations silently: anything past the cap is refused and corrected.
    let room = MAX_OPS_PER_MESSAGE;
    for (const key of ["upsert", "patch", "delete"] as const) {
      const take = ops[key].slice(0, Math.max(0, room));
      for (const extra of ops[key].slice(take.length)) {
        const id = idOf(extra);
        if (isId(id)) refused.add(id);
      }
      ops[key] = take;
      room -= take.length;
    }
    // Space the message's own deletes will free counts from the start, so a change
    // that clears old things and adds new ones in one go always fits.
    let total = this.totalItemBytes;
    let players = this.playerItemBytes;
    let mine = this.ownerBytes.get(conn.userId) ?? 0;
    const credited = new Set<string>();
    for (const id of ops.delete) {
      const item = isId(id) ? this.items.get(id) : undefined;
      if (!item || credited.has(item.id) || hiddenFromSender(item) || !canDelete(item, conn)) continue;
      credited.add(item.id);
      const size = this.itemBytes.get(item.id) ?? 0;
      total -= size;
      if (item.owner !== GM_OWNER) players -= size;
      if (item.owner === conn.userId) mine -= size;
    }
    /** Stages an item if the size budgets allow it. */
    const stage = (id: string, item: Item | null): boolean => {
      const size = item ? JSON.stringify(item).length : 0;
      const before = current(id);
      const oldSize = sizeOf(id);
      if (!item && credited.has(id)) {
        // Already counted above.
        credited.delete(id);
      } else {
        const delta = size - oldSize;
        const oldPlayer = before && before.owner !== GM_OWNER ? oldSize : 0;
        const newPlayer = item && item.owner !== GM_OWNER ? size : 0;
        const oldMine = before && before.owner === conn.userId ? oldSize : 0;
        const newMine = item && item.owner === conn.userId ? size : 0;
        const growing = delta > 0 || newPlayer > oldPlayer || newMine > oldMine;
        const over =
          total + delta > MAX_ROOM_ITEM_BYTES ||
          (!isGm && (players + newPlayer - oldPlayer > MAX_ALL_PLAYERS_ITEM_BYTES || mine + newMine - oldMine > MAX_PLAYER_ITEM_BYTES));
        if (growing && over) {
          full = true;
          return false;
        }
        total += delta;
        players += newPlayer - oldPlayer;
        mine += newMine - oldMine;
      }
      staged.set(id, item);
      stagedBytes.set(id, size);
      return true;
    };

    // Terrain or a compass from a tab too old to have it (a backup restored in a tab left open
    // over a deploy, say) is refused: that tab would never be sent it, or corrected.
    const tooOld = (item: Item | null): boolean => !!item && (conn.v ?? 1) < versionFor(item);
    for (const raw of ops.upsert) {
      const id = idOf(raw);
      if (!isId(id)) continue;
      // Chunk ids can be worked out, so no player may use one at all: asking about one
      // must never tell them whether that part of a scene has been built.
      if (!isGm && looksLikeTerrainId(id)) {
        refused.add(id);
        continue;
      }
      const existing = current(id);
      if (existing && hiddenFromSender(existing)) {
        gone.push(id);
        continue;
      }
      // Someone else's deleted item: its id isn't free for a player to reuse. Answered
      // exactly like an item that's hidden from them.
      const tomb = this.tombstones.get(id);
      // A token moved to another room (removeMoved) is there now: Undo can't bring it back here too.
      if (!existing && isGm && tomb === MOVED_AWAY) {
        refused.add(id);
        movedAway = true;
        continue;
      }
      if (!existing && !isGm && tomb !== undefined && tomb !== conn.userId) {
        gone.push(id);
        continue;
      }
      // The GM may restore an item exactly as it was (undoing a delete keeps its owner).
      const claimed = (raw as { owner?: unknown }).owner;
      const owner = isGm && isOwner(claimed) ? claimed : (existing?.owner ?? conn.userId);
      const item = sanitizeItem(raw, owner);
      if (!item || !this.scenes.has(item.sceneId) || tooOld(item) || tooOld(existing)) {
        refused.add(id);
        continue;
      }
      if (existing) {
        if (!canReplace(existing, item, conn, settings)) {
          refused.add(id);
          continue;
        }
      } else if (
        !canCreate(item, conn, settings) ||
        (isGm
          ? this.countInScene(item.sceneId, staged) >= LIMITS.itemsPerScene
          : this.countInScene(item.sceneId, staged, conn.userId) >= MAX_PLAYER_ITEMS_PER_SCENE)
      ) {
        refused.add(id);
        continue;
      }
      // A compass coming to a scene counts however it comes: added, a token made into one, or
      // moved over from another scene.
      if (bringsCompass(existing, item) && this.countInScene(item.sceneId, staged, undefined, isCompass) >= LIMITS.compassesPerScene) {
        refused.add(id);
        continue;
      }
      if (hiddenFromSender(item) || !stage(id, item)) {
        refused.add(id);
        continue;
      }
      changes.push({ id, before: existing, after: item, set: null });
    }

    for (const raw of ops.patch) {
      const p = raw as ItemPatch | null;
      if (!p || !isId(p.id)) continue;
      const existing = current(p.id);
      if (!existing || hiddenFromSender(existing)) {
        gone.push(p.id);
        continue;
      }
      const set = sanitizeSet(existing, p.set);
      if (!set || !canPatch(existing, set, conn, settings) || tooOld(existing)) {
        refused.add(p.id);
        continue;
      }
      const after = { ...existing, ...set } as Item;
      if (!stage(p.id, after)) {
        refused.add(p.id);
        continue;
      }
      changes.push({ id: p.id, before: existing, after, set });
    }

    for (const id of ops.delete) {
      if (!isId(id)) continue;
      const existing = current(id);
      if (!existing || hiddenFromSender(existing)) {
        gone.push(id);
        continue;
      }
      if (!canDelete(existing, conn) || tooOld(existing)) {
        refused.add(id);
        continue;
      }
      stage(id, null);
      changes.push({ id, before: existing, after: null, set: null });
    }

    if (scene && (refused.size || full)) {
      // Part of a scene change was refused (the room is full, say): none of it happens.
      // Uncovering a scene without the hide shapes that came back with it would show
      // players what those shapes covered.
      for (const ch of changes) refused.add(ch.id);
      changes.length = 0;
      staged.clear();
      stagedBytes.clear();
      sceneCorrection = this.scenes.get(scene.id) ?? null;
      scene = null;
    }

    if (staged.size || scene) {
      this.ctx.storage.transactionSync(() => {
        if (scene) this.saveScene(scene);
        for (const [id, item] of staged) {
          if (item) {
            this.sql.exec(
              `INSERT INTO items (id, scene_id, data) VALUES (?, ?, ?)
               ON CONFLICT(id) DO UPDATE SET scene_id = excluded.scene_id, data = excluded.data`,
              id,
              item.sceneId,
              JSON.stringify(item),
            );
          } else {
            this.sql.exec(`DELETE FROM items WHERE id = ?`, id);
          }
        }
      });
      if (scene) this.scenes.set(scene.id, scene);
      const now = Date.now();
      for (const [id, item] of staged) {
        const old = this.items.get(id);
        if (old) this.countBytes(old.owner, -(this.itemBytes.get(id) ?? 0));
        if (item) {
          this.items.set(id, item);
          this.itemBytes.set(id, stagedBytes.get(id)!);
          this.countBytes(item.owner, stagedBytes.get(id)!);
          if (this.tombstones.delete(id)) this.sql.exec(`DELETE FROM tombstones WHERE id = ?`, id);
        } else if (old) {
          this.items.delete(id);
          this.itemBytes.delete(id);
          this.tombstones.set(id, old.owner);
          this.sql.exec(
            `INSERT INTO tombstones (id, owner, at) VALUES (?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET owner = excluded.owner, at = excluded.at`,
            id,
            old.owner,
            now,
          );
        }
      }
    }

    for (const target of this.ctx.getWebSockets()) {
      const c = target.deserializeAttachment() as Conn | null;
      if (!c) continue;
      const isSender = target === ws;
      const mine = this.sceneOf(c);
      const sceneOut = (scene && sceneFor(scene, c, mine)) ?? (isSender ? sceneCorrection : null);
      const upsert: Item[] = [];
      const patch: ItemPatch[] = [];
      const del: string[] = [];
      let withheld = false;
      for (const ch of changes) {
        if (this.withheld(c, ch.before) || this.withheld(c, ch.after)) {
          withheld = true;
          continue;
        }
        if (c.role === "gm") {
          if (!ch.after) del.push(ch.id);
          else if (ch.set) patch.push({ id: ch.id, set: ch.set });
          else upsert.push(ch.after);
        } else {
          const vb = !!ch.before && visibleToPlayer(ch.before, mine);
          const va = !!ch.after && visibleToPlayer(ch.after, mine);
          if (va && vb && ch.set) patch.push({ id: ch.id, set: ch.set });
          else if (va) upsert.push(ch.after!);
          else if (vb) del.push(ch.id);
        }
      }
      if (withheld) this.warnOutdated(target, c);
      if (isSender) {
        // Corrections: put the sender's copy back to what the server actually holds.
        for (const id of refused) {
          const item = this.items.get(id);
          if (item && this.sees(c, item)) upsert.push(item);
          else del.push(id);
        }
        del.push(...gone);
      } else if (!upsert.length && !patch.length && !del.length && !sceneOut) {
        continue;
      }
      const out: Extract<ServerMsg, { t: "items" }> = { t: "items", by: conn.connId };
      if (isSender && seq !== undefined) out.seq = seq;
      if (isSender && refused.size) out.refused = [...refused];
      if (sceneOut) out.scene = sceneOut;
      if (upsert.length) out.upsert = upsert;
      if (patch.length) out.patch = patch;
      if (del.length) out.delete = del;
      this.send(target, out);
    }

    if (full) {
      this.send(ws, {
        t: "error",
        message: "This room is full. Delete some drawings or fog shapes (or old scenes) to make room.",
      });
    } else if (movedAway) {
      this.send(ws, { t: "error", message: "That token has moved to another room, so it can't come back here." });
    } else if (refused.size && !sceneInvalid) {
      this.send(ws, { t: "error", message: "Some of that wasn't allowed, so it was undone." });
    }

    // A token taken off the map (a creature killed, say) leaves the initiative list with it.
    const deleted = new Set(changes.filter((ch) => !ch.after).map((ch) => ch.id));
    const leaving = this.initiative.entries.filter((e) => e.tokenId && deleted.has(e.tokenId));
    if (leaving.length) {
      this.applyInitiative(leaving.map((e) => ({ op: "remove", id: e.id })));
      return;
    }
    // Initiative entries follow their tokens' visibility, so a token appearing or
    // vanishing for players changes the list they see.
    const tracked = new Set(this.initiative.entries.map((e) => e.tokenId).filter((id): id is string => !!id));
    const shown = [...this.shownScenes()];
    const visible = (i: Item | null, sceneId: string | null) => !!i && visibleToPlayer(i, sceneId);
    if (changes.some((ch) => tracked.has(ch.id) && shown.some((id) => visible(ch.before, id) !== visible(ch.after, id)))) {
      this.broadcastInitiative();
    }
  }

  /**
   * Whether a player sees a token now: it's on their scene and not hidden, and if it's unseen
   * (Invisibility and the like) it's theirs, or Faerie Fire's outline shows it (as the board has it).
   */
  private playerSeesToken(id: string, c: Conn, sceneId: string | null): boolean {
    const t = this.items.get(id);
    if (!t || t.kind !== "token" || !visibleToPlayer(t, sceneId)) return false;
    if (t.owner === c.userId && !c.display) return true;
    let unseen = false;
    let outlined = false;
    for (const i of this.items.values()) {
      if (i.kind !== "drawing" || i.on !== id || i.hidden) continue;
      if (i.fx === "unseen") unseen = true;
      else if (i.fx === "outline") outlined = true;
    }
    return !unseen || outlined;
  }

  private handleEph(ws: WebSocket, conn: Conn, raw: unknown): void {
    const e = raw as Ephemeral | null;
    if (!e || typeof e !== "object" || !isId(e.sceneId)) return;
    const finite = (v: unknown): v is number => typeof v === "number" && Number.isFinite(v);
    if (e.k === "view") {
      // The GM pointing the table displays at part of the live scene (or all of it).
      // Only for the scene players see: a scene the GM is previewing never moves them.
      if (conn.role !== "gm" || e.sceneId !== this.activeSceneId) return;
      let rect: [number, number, number, number] | null = null;
      if (e.rect !== null) {
        const r = e.rect;
        if (!Array.isArray(r) || r.length !== 4 || !r.every(finite)) return;
        if (!(r[2] > 0 && r[3] > 0) || r.some((v) => Math.abs(v) > LIMITS.coord)) return;
        rect = [r[0], r[1], r[2], r[3]];
      }
      const view: Extract<Ephemeral, { k: "view" }> = { k: "view", sceneId: e.sceneId, rect };
      this.displayView = view;
      const data = JSON.stringify({ t: "eph", from: conn.connId, e: view } satisfies ServerMsg);
      for (const target of this.ctx.getWebSockets()) {
        const c = target.deserializeAttachment() as Conn | null;
        if (c?.display) this.sendRaw(target, data);
      }
      return;
    }
    let clean: Ephemeral;
    if (e.k === "drag") {
      if (!Array.isArray(e.moves)) return;
      const moves = e.moves
        .slice(0, 200)
        .filter((m) => m && isId(m.id) && finite(m.x) && finite(m.y))
        .filter((m) => {
          const item = this.items.get(m.id);
          return !!item && canMove(item, conn, this.info!.settings);
        })
        .map((m) => ({ id: m.id, x: m.x, y: m.y }));
      if (!moves.length) return;
      clean = { k: "drag", sceneId: e.sceneId, moves };
    } else if (e.k === "ruler") {
      let points: number[] | null = null;
      if (e.points !== null) {
        if (!Array.isArray(e.points) || e.points.length !== 4 || !e.points.every(finite)) return;
        points = e.points;
      }
      const shape = MEASURE_SHAPES.find((s) => s === e.shape) ?? "ruler";
      clean = { k: "ruler", sceneId: e.sceneId, points, label: cleanText(e.label, 40) ?? "", shape };
    } else if (e.k === "pointer") {
      if (!finite(e.x) || !finite(e.y)) return;
      clean = { k: "pointer", sceneId: e.sceneId, x: e.x, y: e.y, ...(e.ping === true ? { ping: true } : {}) };
    } else if (e.k === "fx") {
      const fx = cleanFx(e);
      if (!fx) return;
      // Only the GM casts in secret.
      if (conn.role !== "gm") delete fx.gm;
      clean = fx;
    } else {
      return;
    }

    let forGm: string | null = null;
    // Players (and displays) get what happens on the scene they're on, and nothing of another.
    const forScene = new Map<string | null, string | null>();
    for (const target of this.ctx.getWebSockets()) {
      if (target === ws) continue;
      const c = target.deserializeAttachment() as Conn | null;
      if (!c) continue;
      // A spell effect whose look a tab's code doesn't know isn't sent to it: it couldn't draw it.
      if (clean.k === "fx" && (c.v ?? 1) < fxVersion(clean.look)) continue;
      if (c.role === "gm") {
        forGm ??= JSON.stringify({ t: "eph", from: conn.connId, e: clean } satisfies ServerMsg);
        this.sendRaw(target, forGm);
        continue;
      }
      const mine = this.sceneOf(c);
      // A secret spell reaches the GM alone; a sign, only those who see the token it's on.
      if (clean.k === "fx" && (clean.gm || (clean.on && !this.playerSeesToken(clean.on, c, mine)))) continue;
      let out = forScene.get(mine);
      if (out === undefined) {
        out = null;
        if (clean.sceneId === mine) {
          if (clean.k === "drag") {
            const moves = clean.moves.filter((m) => {
              const item = this.items.get(m.id);
              return !!item && visibleToPlayer(item, mine);
            });
            if (moves.length) out = JSON.stringify({ t: "eph", from: conn.connId, e: { ...clean, moves } } satisfies ServerMsg);
          } else {
            out = JSON.stringify({ t: "eph", from: conn.connId, e: clean } satisfies ServerMsg);
          }
        }
        forScene.set(mine, out);
      }
      if (out) this.sendRaw(target, out);
    }
  }

  // ---------------------------------------------------------------- initiative

  /** Whether players may see an initiative entry: not one the GM keeps to themself, nor one for a token they can't see. */
  private entryVisible(e: InitEntry, sceneId: string | null): boolean {
    if (e.hidden) return false;
    if (!e.tokenId) return true;
    const token = this.items.get(e.tokenId);
    return !!token && visibleToPlayer(token, sceneId);
  }

  /** The initiative list as this connection may see it: one list, with entries for tokens on their own scene only. */
  private initiativeFor(c: Player): Initiative {
    if (c.role === "gm") return this.initiative;
    const mine = this.sceneOf(c);
    const entries = this.initiative.entries.filter((e) => this.entryVisible(e, mine));
    const current = this.initiative.entries[this.initiative.turn];
    const turn = current && this.entryVisible(current, mine) ? entries.findIndex((e) => e.id === current.id) : -1;
    return { entries, turn, round: this.initiative.round };
  }

  /**
   * Validates an initiative operation. Anyone may add, edit, remove and step, but a
   * player can't touch (or link to) entries for tokens they can't see, and only the
   * GM can end combat.
   */
  private cleanInitOp(raw: unknown, conn: Player): InitOp | null | "stale" {
    if (!raw || typeof raw !== "object") return null;
    const r = raw as Record<string, unknown>;
    const gm = conn.role === "gm";
    const mine = this.sceneOf(conn);
    const mayTouch = (id: unknown): id is string => {
      const e = isId(id) ? this.initiative.entries.find((x) => x.id === id) : undefined;
      return !!e && (gm || this.entryVisible(e, mine));
    };
    switch (r.op) {
      case "add": {
        if (this.initiative.entries.length >= LIMITS.initiativeEntries) return null;
        const entry = sanitizeInitiative({ entries: [r.entry], turn: 0, round: 1 })?.entries[0];
        if (!entry) return null;
        // A taken id (perhaps a hidden entry's) gets a fresh one rather than an error.
        if (this.initiative.entries.some((e) => e.id === entry.id)) entry.id = randomId(10);
        if (!gm) delete entry.hidden;
        if (entry.tokenId && !gm && !this.entryVisible(entry, mine)) entry.tokenId = null;
        return { op: "add", entry };
      }
      case "update": {
        if (!mayTouch(r.id)) return null;
        const name = r.name === undefined ? undefined : cleanText(r.name, 40) || undefined;
        const value =
          typeof r.value === "number" && Number.isFinite(r.value) ? Math.max(-10000, Math.min(10000, r.value)) : undefined;
        // Only the GM keeps an entry from the players, or shows it to them.
        const hidden = gm && typeof r.hidden === "boolean" ? r.hidden : undefined;
        if (name === undefined && value === undefined && hidden === undefined) return null;
        return { op: "update", id: r.id, name, value, ...(hidden !== undefined ? { hidden } : {}) };
      }
      case "remove":
        return mayTouch(r.id) ? { op: "remove", id: r.id } : null;
      case "step": {
        if (r.dir !== 1 && r.dir !== -1) return null;
        if (r.from !== undefined) {
          const cur = this.initiative.entries[this.initiative.turn];
          const expected = cur && (gm || this.entryVisible(cur, mine)) ? cur.id : null;
          if (r.from !== expected) return "stale";
        }
        return { op: "step", dir: r.dir };
      }
      case "clear":
        return gm ? { op: "clear" } : null;
      default:
        return null;
    }
  }

  /** Initiative changes made: stored, sent to everyone (each their own view), and rounds passed counted. */
  private applyInitiative(ops: InitOp | InitOp[], by?: string, seq?: number): void {
    const all = Array.isArray(ops) ? ops : [ops];
    const next = all.reduce(applyInitOp, this.initiative);
    const passed = all.some((op) => op.op === "clear") ? 0 : next.round - this.initiative.round;
    this.setMeta("initiative", next);
    this.initiative = next;
    this.broadcastInitiative(by, seq);
    // Spells that last so many rounds count down as rounds pass (not when the list is cleared).
    if (passed) this.passRounds(passed);
  }

  /**
   * A token's initiative rolled in the chat (a character card's Initiative): the roll's total goes
   * into the list, as a new entry or as the number of the token's entry already there. Only for a
   * token the roller can see, and never into an entry the GM keeps from them. A new entry made by
   * a roll the GM kept hidden (`secret`: a creature's card with Hidden ticked) is the GM's alone,
   * as the roll is: the players' list would otherwise show its name and total.
   */
  private rollIntoInitiative(conn: Player, raw: unknown, total: number, secret = false): void {
    const tokenId = raw && typeof raw === "object" ? (raw as { tokenId?: unknown }).tokenId : undefined;
    const token = isId(tokenId) ? this.items.get(tokenId) : undefined;
    if (token?.kind !== "token" || isCompass(token)) return;
    const gm = conn.role === "gm";
    const mine = this.sceneOf(conn);
    if (!gm && !visibleToPlayer(token, mine)) return;
    // A d10 and a bonus past the handbook's most is the most.
    const value = Math.max(-10000, Math.min(INITIATIVE_MAX, total));
    const have = this.initiative.entries.find((e) => e.tokenId === token.id);
    if (have) {
      if (gm || this.entryVisible(have, mine)) this.applyInitiative({ op: "update", id: have.id, value });
      return;
    }
    if (this.initiative.entries.length >= LIMITS.initiativeEntries) return;
    this.applyInitiative({
      op: "add",
      entry: { id: randomId(10), name: cleanText(token.label, 40) || "Token", value, color: token.color, tokenId: token.id, ...(gm && secret ? { hidden: true } : {}) },
    });
  }

  /** `also`: tabs that get their view whether or not it changed (they've just moved to another scene). */
  private broadcastInitiative(by?: string, seq?: number, also?: Set<WebSocket>): void {
    const forGm = JSON.stringify({ t: "initiative", initiative: this.initiative, by, seq } satisfies ServerMsg);
    // Every player on a scene sees the same view. When a change only touched entries hidden
    // from them, their view is the same as before: sending it anyway would tell them
    // something happened. Only the player who made the change gets their echo.
    const echo = by ? `,"by":${JSON.stringify(by)}${seq !== undefined ? `,"seq":${seq}` : ""}` : "";
    const views = new Map<string | null, { msg: string; changed: boolean }>();
    for (const ws of this.ctx.getWebSockets()) {
      const c = ws.deserializeAttachment() as Player | null;
      if (!c) continue;
      if (c.role === "gm") {
        this.sendRaw(ws, forGm);
        continue;
      }
      const mine = this.sceneOf(c);
      let v = views.get(mine);
      if (!v) {
        const view = JSON.stringify(this.initiativeFor(c));
        v = { msg: `{"t":"initiative","initiative":${view}${echo}}`, changed: view !== this.lastPlayerInitiative.get(mine) };
        this.lastPlayerInitiative.set(mine, view);
        views.set(mine, v);
      }
      if (v.changed || c.connId === by || also?.has(ws)) this.sendRaw(ws, v.msg);
    }
  }

  // ---------------------------------------------------------------- helpers

  /** Whether this connection is sent this item: the GM gets everything its code can draw. */
  /**
   * Rounds passing in initiative (`passed`, or back with a negative one): each spell that lasts so
   * many rounds (DrawingItem.rounds) counts down, and one with none left ends. A step back gives
   * each one still on the map its round back.
   */
  private passRounds(passed: number): void {
    const next = new Map<string, Item | null>();
    for (const item of this.items.values()) {
      if (item.kind !== "drawing" || item.rounds === undefined) continue;
      const left = item.rounds - passed;
      next.set(item.id, left <= 0 ? null : { ...item, rounds: Math.min(LIMITS.spellRounds, left) });
    }
    this.changeItems(next);
  }

  /**
   * Changes the Room makes itself, as from no one (a spell's rounds counting down, or running out):
   * kept, and sent to every page that sees them.
   */
  private changeItems(next: Map<string, Item | null>): void {
    if (!next.size) return;
    const changes = this.changesOf(next);
    this.ctx.storage.transactionSync(() => this.storeItems(changes));
    this.holdItems(changes);
  }

  private changesOf(next: Map<string, Item | null>): { id: string; before: Item | null; after: Item | null }[] {
    return [...next].map(([id, after]) => ({ id, before: this.items.get(id) ?? null, after }));
  }

  /**
   * Writes changes the Room makes itself (inside a transaction): items kept or deleted, a deleted
   * one's id kept by who owned it (or by `tomb`), and a kept one's id free of any such mark.
   */
  private storeItems(changes: { id: string; before: Item | null; after: Item | null }[], tomb?: string): void {
    const now = Date.now();
    for (const { id, before, after } of changes) {
      if (after) {
        this.sql.exec(
          `INSERT INTO items (id, scene_id, data) VALUES (?, ?, ?)
           ON CONFLICT(id) DO UPDATE SET scene_id = excluded.scene_id, data = excluded.data`,
          id,
          after.sceneId,
          JSON.stringify(after),
        );
        if (this.tombstones.has(id)) this.sql.exec(`DELETE FROM tombstones WHERE id = ?`, id);
      } else {
        this.sql.exec(`DELETE FROM items WHERE id = ?`, id);
        if (before) {
          this.sql.exec(
            `INSERT INTO tombstones (id, owner, at) VALUES (?, ?, ?)
             ON CONFLICT(id) DO UPDATE SET owner = excluded.owner, at = excluded.at`,
            id,
            tomb ?? before.owner,
            now,
          );
        }
      }
    }
  }

  /** Changes stored by storeItems: held in memory, and sent to every page that sees them. */
  private holdItems(changes: { id: string; before: Item | null; after: Item | null }[], tomb?: string): void {
    for (const { id, before, after } of changes) {
      if (before) this.countBytes(before.owner, -(this.itemBytes.get(id) ?? 0));
      if (after) {
        const bytes = JSON.stringify(after).length;
        this.items.set(id, after);
        this.itemBytes.set(id, bytes);
        this.countBytes(after.owner, bytes);
        this.tombstones.delete(id);
      } else if (before) {
        this.items.delete(id);
        this.itemBytes.delete(id);
        this.tombstones.set(id, tomb ?? before.owner);
      }
    }
    for (const target of this.ctx.getWebSockets()) {
      const c = target.deserializeAttachment() as Conn | null;
      if (!c) continue;
      const upsert: Item[] = [];
      const del: string[] = [];
      for (const ch of changes) {
        if (ch.after && this.sees(c, ch.after)) upsert.push(ch.after);
        else if (ch.before && this.sees(c, ch.before)) del.push(ch.id);
      }
      if (upsert.length || del.length) this.send(target, { t: "items", by: "", ...(upsert.length ? { upsert } : {}), ...(del.length ? { delete: del } : {}) });
    }
  }

  private sees(c: Conn, item: Item): boolean {
    if ((c.v ?? 1) < versionFor(item)) return false;
    return c.role === "gm" || visibleToPlayer(item, this.sceneOf(c));
  }

  /** An item this connection may see but isn't sent, because its code is too old to show it. */
  private withheld(c: Conn, item: Item | null): boolean {
    if (!item || (c.v ?? 1) >= versionFor(item)) return false;
    return c.role === "gm" || visibleToPlayer(item, this.sceneOf(c));
  }

  // ---------------------------------------------------------------- the party split

  /**
   * The scene a connection is shown: a player's own, when the GM sent them somewhere apart from
   * the party, else the live one, as for every table display. (The GM is sent every scene.)
   */
  private sceneOf(c: Pick<Player, "role" | "userId" | "display">): string | null {
    if (c.role !== "gm" && !c.display) {
      const own = this.placed.get(c.userId);
      if (own && this.scenes.has(own)) return own;
    }
    return this.activeSceneId;
  }

  /** Whether a connection is sent what happens on this scene: the GM always, anyone else only on it. */
  private onScene(c: Pick<Player, "role" | "userId" | "display">, sceneId: string): boolean {
    return c.role === "gm" || this.sceneOf(c) === sceneId;
  }

  /** Every scene some player or display is on: the live one, and wherever the GM sent people. */
  private shownScenes(): Set<string | null> {
    return new Set<string | null>([this.activeSceneId, ...[...this.placed.values()].filter((id) => this.scenes.has(id))]);
  }

  /** The scene each player's and display's tab is on now, so a change goes only to those it moves. */
  private viewerScenes(): Map<WebSocket, string | null> {
    const out = new Map<WebSocket, string | null>();
    for (const ws of this.ctx.getWebSockets()) {
      const c = ws.deserializeAttachment() as Conn | null;
      if (c && c.role !== "gm") out.set(ws, this.sceneOf(c));
    }
    return out;
  }

  private savePlaced(): void {
    this.setMeta("placed", Object.fromEntries(this.placed));
  }

  /**
   * Scenes taken out of the room with everything on them: a scene deleted, or maps that have moved
   * to another room (removeScenes). Whoever was on the live one sees the first scene left (none,
   * when none is left), and people sent to one of them are back with the party. `also` is written
   * in the same step.
   */
  private dropScenes(ids: readonly string[], by: string, seq: number | undefined, also?: () => void): void {
    const gone = new Set(ids.filter((id) => this.scenes.has(id)));
    if (!gone.size) return;
    let nextActive = this.activeSceneId;
    if (nextActive !== null && gone.has(nextActive)) {
      const rest = [...this.scenes.values()].filter((s) => !gone.has(s.id)).sort((a, b) => a.order - b.order);
      nextActive = rest[0]?.id ?? null;
    }
    const before = this.viewerScenes();
    // People sent to one of them go back to the party.
    const unplaced = [...this.placed].filter(([, id]) => gone.has(id)).map(([user]) => user);
    for (const user of unplaced) this.placed.delete(user);
    this.ctx.storage.transactionSync(() => {
      for (const id of gone) {
        this.sql.exec(`DELETE FROM items WHERE scene_id = ?`, id);
        this.sql.exec(`DELETE FROM scenes WHERE id = ?`, id);
        this.forgetExplored(id);
      }
      if (nextActive !== this.activeSceneId) this.setMeta("active", nextActive);
      if (unplaced.length) this.savePlaced();
      also?.();
    });
    for (const [id, item] of this.items) {
      if (!gone.has(item.sceneId)) continue;
      this.items.delete(id);
      this.countBytes(item.owner, -(this.itemBytes.get(id) ?? 0));
      this.itemBytes.delete(id);
    }
    for (const id of gone) this.scenes.delete(id);
    for (const id of gone) this.broadcast({ t: "scene.delete", id, by, seq }, (c) => c.role === "gm");
    if (unplaced.length) this.broadcastPlaced();
    if (nextActive !== this.activeSceneId) {
      this.activeSceneId = nextActive;
      this.broadcastActive(before);
    } else if (unplaced.length) {
      this.broadcastActive(before, false);
    } else {
      this.broadcastInitiative();
    }
  }

  /** Who's where, for the GM: only the GM is ever told. */
  private broadcastPlaced(): void {
    this.broadcast({ t: "placed", placed: Object.fromEntries(this.placed) }, (c) => c.role === "gm");
  }

  /** Once per connection: its code is out of date and it's missing part of the map. */
  private warnOutdated(ws: WebSocket, c: Conn): void {
    if (c.warned) return;
    c.warned = true;
    ws.serializeAttachment(c);
    this.send(ws, { t: "error", message: OUTDATED });
    if (c.display) {
      // A table display shows no messages: tell the GM, who can reload it.
      this.broadcast({ t: "error", message: OUTDATED_DISPLAY }, (p) => p.role === "gm");
    }
  }

  /** A GM joining hears about any table display already running code too old for the map. */
  private tellAboutOutdatedDisplays(gm: WebSocket): void {
    for (const ws of this.ctx.getWebSockets()) {
      const c = ws.deserializeAttachment() as Conn | null;
      if (!c?.display || !c.warned) continue;
      this.send(gm, { t: "error", message: OUTDATED_DISPLAY });
      return;
    }
  }

  private hello(conn: Conn): ServerMsg {
    const scenes = helloScenes(this.scenes.values(), conn, this.sceneOf(conn));
    // What the party and its characters have explored of those scenes (with lighting on).
    const explored: Record<string, { key: string; bits: string }> = {};
    for (const s of scenes) if (s.vision?.on) Object.assign(explored, this.exploredMaps(s.id));
    // This table's own settings (shared/table.ts): its loading lines for everyone, and for the GM where its
    // Dungeon is (its address, or its port beside a table run on the GM's own computer: the page works out the
    // rest from where it is) and, for a table run at home, the address to give out.
    const { dungeon, dungeonPort, lines, home } = tableSettings(this.env);
    const gm = conn.role === "gm";
    const table = { ...(lines.length ? { lines } : {}), ...(dungeon && gm ? { dungeon } : {}), ...(dungeonPort && gm ? { dungeonPort } : {}), ...(home && gm ? { home } : {}) };
    return {
      t: "hello",
      you: publicPlayer(conn),
      room: this.info!,
      scenes,
      explored,
      // A player's is the scene they're on, which may be theirs alone; the GM also hears who's where.
      activeSceneId: conn.role === "gm" ? this.activeSceneId : this.sceneOf(conn),
      ...(conn.role === "gm" ? { placed: Object.fromEntries(this.placed) } : {}),
      items: [...this.items.values()].filter((i) => this.sees(conn, i)),
      assets: [...this.assets.values()].filter((a) => canSeeAsset(a, conn)),
      messages: this.recentMessages(conn),
      initiative: this.initiativeFor(conn),
      players: this.players(),
      lastSeq: this.lastSeq(conn),
      build: BUILD_ID,
      handouts: this.handouts,
      ...(conn.role === "gm" && !conn.display ? { tokenNotes: this.tokenNotes, tokenStats: Object.fromEntries(this.tokenStats) } : {}),
      ...(Object.keys(table).length ? { table } : {}),
    };
  }

  private recentMessages(conn: Player): ChatMessage[] {
    const rows = this.sql
      .exec<{ data: string }>(`SELECT data FROM messages ORDER BY seq DESC LIMIT ?`, HISTORY_KEEP)
      .toArray();
    const out: ChatMessage[] = [];
    for (const r of rows) {
      const m = JSON.parse(r.data) as ChatMessage;
      if (this.canSeeMessage(m, conn)) out.push(m);
      if (out.length >= HELLO_MESSAGES) break;
    }
    return out.reverse();
  }

  /** Private rolls and messages to the GM, the GM and their sender; whispers, the two people they're between (shared/chat.ts). */
  private canSeeMessage(m: ChatMessage, c: Player): boolean {
    return canSeeMessage(m, c);
  }

  /**
   * The dice a roll comes in (shared/diceSets.ts): the character's whose card it's from (`sheetId`),
   * the villains' set the GM picked for their own from the dice tray, or the dice of the character
   * the player's browser plays. Classic when they have none (the GM's: Obsidian and bone), or the
   * Directory can't be asked.
   */
  private async diceFor(conn: Conn, sheetId: unknown): Promise<DiceSetId> {
    const card = isSheetId(sheetId) ? sheetId : null;
    if (!card && conn.display) return PLAIN_DICE;
    const gmTray = !card && conn.role === "gm";
    try {
      const directory = this.env.DIRECTORY.getByName("main");
      const set = gmTray ? await directory.gmDice() : await directory.diceFor(card, card ? null : conn.userId);
      return rollingSet(conn.role, !!card, set);
    } catch {
      return rollingSet(conn.role, !!card, null);
    }
  }

  private postMessage(m: ChatMessage): void {
    this.sql.exec(`INSERT INTO messages (data) VALUES (?)`, JSON.stringify(m));
    this.sql.exec(`DELETE FROM messages WHERE seq <= (SELECT MAX(seq) FROM messages) - ?`, HISTORY_KEEP);
    this.broadcast({ t: "chat", message: m }, (c) => this.canSeeMessage(m, c));
  }

  /**
   * Items on a scene (only those owned by `owner`, and that `only` picks, if given), counting
   * what this message has staged.
   */
  private countInScene(sceneId: string, staged: Map<string, Item | null>, owner?: string, only?: (item: Item) => boolean): number {
    const counts = (item: Item) =>
      item.sceneId === sceneId && (owner === undefined || item.owner === owner) && (!only || only(item));
    let n = 0;
    for (const [id, item] of this.items) if (counts(item) && !staged.has(id)) n++;
    for (const item of staged.values()) if (item && counts(item)) n++;
    return n;
  }

  private players(exclude?: WebSocket): Player[] {
    const out: Player[] = [];
    const seen = new Set<string>();
    for (const ws of this.ctx.getWebSockets()) {
      if (ws === exclude) continue;
      const c = ws.deserializeAttachment() as Conn | null;
      if (!c || seen.has(c.userId)) continue;
      seen.add(c.userId);
      out.push(publicPlayer(c));
    }
    return out;
  }

  private broadcastPlayers(exclude?: WebSocket): void {
    const msg = JSON.stringify({ t: "players", players: this.players(exclude) } satisfies ServerMsg);
    for (const ws of this.ctx.getWebSockets()) if (ws !== exclude) this.sendRaw(ws, msg);
  }

  /**
   * Each player and display the scene they're on, as they may see it (playerView.ts): everyone, or
   * with `before` (viewerScenes), only those whose scene isn't what it was then. `liveMoved`: the
   * live scene itself changed, so the GM hears it and displays show all of it again.
   */
  private broadcastActive(before?: Map<WebSocket, string | null>, liveMoved = true): void {
    // A new live scene: displays show all of it until the GM points them somewhere.
    if (liveMoved) this.displayView = null;
    const forGm = JSON.stringify({ t: "scene.active", id: this.activeSceneId } satisfies ServerMsg);
    // Each scene sent once however many are on it; tabs too old for some of it (built maps,
    // compasses) get the rest, and are asked to reload.
    const views = new Map<string | null, { scene: Scene | null; items: Item[]; newest: number; msg: string; forOld: Map<number, string> }>();
    const viewOf = (id: string | null) => {
      let view = views.get(id);
      if (!view) {
        const s = id ? this.scenes.get(id) : undefined;
        const scene = s ? playerScene(s) : null;
        const items = [...this.items.values()].filter((i) => visibleToPlayer(i, id));
        const msg = JSON.stringify({ t: "scene.active", id, scene, items } satisfies ServerMsg);
        view = { scene, items, newest: items.reduce((n, i) => Math.max(n, versionFor(i)), 1), msg, forOld: new Map() };
        views.set(id, view);
      }
      return view;
    };
    const moved = new Set<WebSocket>();
    for (const ws of this.ctx.getWebSockets()) {
      const c = ws.deserializeAttachment() as Conn | null;
      if (!c) continue;
      if (c.role === "gm") {
        if (liveMoved) this.sendRaw(ws, forGm);
        continue;
      }
      const id = this.sceneOf(c);
      if (before && before.get(ws) === id) continue;
      moved.add(ws);
      const view = viewOf(id);
      const v = c.v ?? 1;
      if (v < view.newest) {
        let msg = view.forOld.get(v);
        if (msg === undefined) {
          const shown = view.items.filter((i) => v >= versionFor(i));
          msg = JSON.stringify({ t: "scene.active", id, scene: view.scene, items: shown } satisfies ServerMsg);
          view.forOld.set(v, msg);
        }
        this.sendRaw(ws, msg);
        this.warnOutdated(ws, c);
      } else {
        this.sendRaw(ws, view.msg);
      }
    }
    // What the party and its characters have explored of the scene each is now on (they had only the last one's).
    const explored = new Map<string, string[]>();
    for (const ws of moved) {
      const id = this.sceneOf(ws.deserializeAttachment() as Conn);
      const s = id ? this.scenes.get(id) : undefined;
      if (!s?.vision?.on) continue;
      let msgs = explored.get(s.id);
      if (!msgs) {
        msgs = Object.entries(this.exploredMaps(s.id)).map(([slot, m]) => {
          const who = slot.slice(s.id.length + 1);
          return JSON.stringify({ t: "explore", sceneId: s.id, key: m.key, ...(who ? { who } : {}), bits: m.bits, ...(m.lit ? { litBits: m.lit } : {}) } satisfies ServerMsg);
        });
        explored.set(s.id, msgs);
      }
      for (const msg of msgs) this.sendRaw(ws, msg);
    }
    // Which initiative entries players may see depends on the scene they're on.
    this.broadcastInitiative(undefined, undefined, moved);
  }

  /** A changed scene: to the GM as stored, to players and displays only when they're on it, as they may see it. */
  private broadcastScene(scene: Scene, by: string, seq: number | undefined): void {
    const forGm = JSON.stringify({ t: "scene.upsert", scene, by, seq } satisfies ServerMsg);
    const forScene = new Map<string | null, string | null>();
    for (const ws of this.ctx.getWebSockets()) {
      const c = ws.deserializeAttachment() as Player | null;
      if (!c) continue;
      if (c.role === "gm") {
        this.sendRaw(ws, forGm);
        continue;
      }
      const mine = this.sceneOf(c);
      let out = forScene.get(mine);
      if (out === undefined) {
        const shown = sceneFor(scene, c, mine);
        out = shown === scene ? forGm : shown ? JSON.stringify({ t: "scene.upsert", scene: shown, by, seq } satisfies ServerMsg) : null;
        forScene.set(mine, out);
      }
      if (out) this.sendRaw(ws, out);
    }
  }

  private broadcastAsset(asset: Asset): void {
    this.broadcast({ t: "asset.upsert", asset }, (c) => canSeeAsset(asset, c));
  }

  /** Something that failed on a device, kept for the GM: the same again counts up, and each tab may tell of only a few. */
  private addProblem(conn: Conn, msg: Extract<ClientMsg, { t: "problem" }>): void {
    const now = Date.now();
    const seen = this.problemCounts.get(conn.connId);
    const count = seen && now - seen.since < PROBLEM_WINDOW_MS ? seen : { n: 0, since: now };
    if (count.n >= MAX_PROBLEMS_PER_WINDOW) return;
    count.n++;
    if (this.problemCounts.size > 200) this.problemCounts.clear();
    this.problemCounts.set(conn.connId, count);
    const where = cleanText(msg.where, PROBLEM_LIMITS.where);
    const message = cleanText(msg.message, PROBLEM_LIMITS.message);
    if (!where || !message) return;
    const device = cleanText(msg.device, PROBLEM_LIMITS.device) || "a device";
    this.problems = addProblem(this.problems, { at: now, name: conn.display ? "Table display" : conn.name, device, where, message });
    this.setMeta("problems", this.problems);
    this.sendProblems();
  }

  /** The problems list to the GM's pages (not a table display). */
  private sendProblems(): void {
    this.broadcast({ t: "problems", problems: this.problems }, (c) => c.role === "gm" && !c.display);
  }

  private broadcast(msg: ServerMsg, filter?: (c: Player) => boolean): void {
    const data = JSON.stringify(msg);
    for (const ws of this.ctx.getWebSockets()) {
      if (filter) {
        const c = ws.deserializeAttachment() as Player | null;
        if (!c || !filter(c)) continue;
      }
      this.sendRaw(ws, data);
    }
  }

  private deny(ws: WebSocket): void {
    this.send(ws, { t: "error", message: "Only the GM can do that." });
  }

  private send(ws: WebSocket, msg: ServerMsg): void {
    this.sendRaw(ws, JSON.stringify(msg));
  }

  private sendRaw(ws: WebSocket, data: string): void {
    try {
      ws.send(data);
    } catch (err) {
      // Usually the socket is closing and its close handler will update the player
      // list. Anything else (a message too large to send) is worth knowing about.
      console.error(JSON.stringify({ message: "WebSocket send failed", bytes: data.length, error: String(err) }));
    }
  }
}
