// A map moved, or copied, to another of the GM's rooms (12 December 2026): with its picture and map
// data, grid, fog, lighting and walls, what's explored of it, its drawings and notes, and every token
// on it with its picture, stats and HP. Its pictures are copied there first, a few in each request;
// then that room takes the map from this one in one go; and only then, and only if it's still what
// that room took, is it taken out of this one. Two real Rooms on SQLite here, a bucket in memory
// for their pictures, and the Worker's route between them.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { GUIDE } from "../src/client/guide";
import { IDLE_ASKS, moveUntilDone } from "../src/client/moveMaps";
import { DUNGEON_MATERIALS } from "../src/shared/dungeonCatalog";
import { exploreGrid } from "../src/shared/explore";
import { MAX_MOVE_MAPS, PICTURES_AT_ONCE, mapHeld, mapMovedText, mapNames, regroupFor, rehomeMaps, sameFile, stampOf, type MapBundle, type MapMoveResult } from "../src/shared/mapMove";
import { DEFAULT_GRID, GM_OWNER } from "../src/shared/sanitize";
import { terrainId } from "../src/shared/terrain";
import type { TokenStats } from "../src/shared/tokenStats";
import type { Asset, DrawingItem, InitEntry, Item, Scene, TerrainItem, TokenItem } from "../src/shared/types";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
}));
vi.mock("../src/worker/auth", () => ({ isGm: async (r: Request) => r.headers.get("X-Test-Gm") === "1" }));

const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };
const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8").then((t) => t.replace(/\r\n/g, "\n"));
const { DatabaseSync } = (await import(/* @vite-ignore */ "node:" + "sqlite")) as {
  DatabaseSync: new (path: string) => { prepare(q: string): { all(...b: unknown[]): Record<string, unknown>[] } };
};

const HERE = "HereRoom0001";
const THERE = "ThereRoom001";
/** A character's sheet, and a player's browser. */
const SHEET = "sheet1234567890abcdefg";
const PLAYER = "player000000001";
const WALL = DUNGEON_MATERIALS.find((m) => m.group === "wall")!.id;

const GOBLIN: TokenStats = { hp: 3, maxHp: 12, ac: "13", init: 2, attacks: [{ name: "Scimitar", toHit: 4, dice: "1d6", damage: 2 }] };

const token = (id: string, sceneId: string, more: Partial<TokenItem> = {}): TokenItem => ({
  id,
  sceneId,
  kind: "token",
  z: 0,
  owner: GM_OWNER,
  x: 150,
  y: 150,
  size: 1,
  rotation: 0,
  assetId: null,
  color: "#e4572e",
  label: "Goblin",
  hidden: false,
  locked: false,
  rings: [],
  ...more,
});

const asset = (id: string, more: Partial<Asset> = {}): Asset => ({ id, name: "Monster: Goblin", kind: "token", width: 256, height: 256, mime: "image/png", bytes: 3, owner: GM_OWNER, createdAt: 1, ...more });

// ---------------------------------------------------------------- the rules

describe("which maps can go, and the words for it", () => {
  const town = { id: "town", name: "Town" };
  const coast = { id: "coast", name: "Coast" };

  it("holds a map players are on, and one someone was sent to; never a room's every map", () => {
    expect(mapHeld([town], 3, "coast", [])).toBeNull();
    expect(mapHeld([town], 3, "town", [])).toBe("Players see “Town”. Show them another map first, or leave a copy here.");
    expect(mapHeld([town], 3, "coast", ["town"])).toBe("Someone you sent off on their own sees “Town”. Bring them back to the party first, or leave a copy here.");
    // Every map of the room: there's nothing else to show anyone.
    expect(mapHeld([town], 1, "town", ["town"])).toBeNull();
    expect(mapHeld([town, coast], 2, "town", [])).toBeNull();
    expect(mapHeld([town, coast], 3, "coast", [])).toMatch(/^Players see “Coast”\./);
  });

  it("names what went and where", () => {
    expect(mapNames(["Town"])).toBe("“Town”");
    expect(mapNames(["Keep: Cellar", "Keep: Hall", "Keep: Tower"], "Keep")).toBe("“Keep” and its 3 levels");
    expect(mapNames(["Town", "Coast"])).toBe("“Town” and 1 other map");
    expect(mapNames(["Town", "Coast", "Keep"])).toBe("“Town” and 2 other maps");
    expect(mapMovedText({ moved: ["Town"], room: { id: THERE, name: "Northreach" } })).toBe("“Town” moved to “Northreach”.");
    expect(mapMovedText({ moved: ["Town"], room: { id: THERE, name: "Northreach" }, copied: true })).toBe("“Town” copied to “Northreach”.");
    expect(mapMovedText({ moved: ["a", "b"], room: { id: THERE, name: "Northreach" } }, "Keep")).toBe("“Keep” and its 2 levels moved to “Northreach”.");
  });

  it("knows two files that look the same, of any kind", () => {
    const map = asset("a", { kind: "map", name: "Town" });
    expect(sameFile(map, asset("b", { kind: "map", name: "Town", owner: "x", createdAt: 9 }))).toBe(true);
    expect(sameFile(map, asset("b", { kind: "mapdata", name: "Town" }))).toBe(false);
    expect(sameFile(map, asset("b", { kind: "map", name: "Town", bytes: 4 }))).toBe(false);
    expect(sameFile(map, asset("b", { kind: "map", name: "Town 2" }))).toBe(false);
  });

  it("stamps text: the same for the same, another for anything else", () => {
    const a = stampOf(["one", "two", "three"]);
    expect(stampOf(["one", "two", "three"])).toBe(a);
    expect(stampOf(["one", "two", "threE"])).not.toBe(a);
    expect(stampOf(["one", "twot", "hree"])).not.toBe(a);
    expect(stampOf(["one", "two"])).not.toBe(a);
    expect(stampOf(["one", "three", "two"])).not.toBe(a);
    expect(stampOf([])).toBe(stampOf([]));
    // A big map's worth is quick enough to do twice in a move.
    const big = "x".repeat(4_000_000);
    const t0 = Date.now();
    expect(stampOf([big])).toBe(stampOf([big]));
    expect(Date.now() - t0).toBeLessThan(5000);
  });
});

// ---------------------------------------------------------------- two rooms and the route

interface RoomInside {
  create(id: string, name: string): unknown;
  info: { settings: { metric?: boolean } } | null;
  items: Map<string, Item>;
  scenes: Map<string, Scene>;
  assets: Map<string, Asset>;
  tombstones: Map<string, string>;
  tokenStats: Map<string, TokenStats>;
  tokenNotes: Record<string, string>;
  placed: Map<string, string>;
  initiative: { entries: InitEntry[] };
  activeSceneId: string | null;
  totalItemBytes: number;
  sql: { exec(q: string, ...b: unknown[]): { toArray(): Record<string, unknown>[] } };
  saveScene(s: Scene): void;
  saveAsset(a: Asset): void;
  load(): void;
  webSocketMessage(ws: unknown, message: string): Promise<void>;
  exportScenes(ids: string[], keep: boolean): MapBundle | { error: string };
  takeScenes(a: unknown): Promise<unknown>;
  removeScenes(ids: string[], stamp: string): { removed: number } | { kept: string };
}

function sqlStore() {
  const db = new DatabaseSync(":memory:");
  return {
    exec(q: string, ...b: unknown[]) {
      const rows = db.prepare(q).all(...b);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
}

/** A bucket in memory: files with a checksum, listed a few at a time, and a count of what was asked of it. */
function bucket() {
  const files = new Map<string, { data: ArrayBuffer; type: string; etag: string }>();
  const asked = { puts: [] as string[], gets: [] as string[], lists: 0 };
  const etagOf = (data: ArrayBuffer) => {
    let h = 2166136261;
    for (const b of new Uint8Array(data)) h = Math.imul(h ^ b, 16777619);
    return `${(h >>> 0).toString(16)}-${data.byteLength}`;
  };
  const PAGE = 9;
  return {
    files,
    asked,
    /** Stops puts after this many more (none: never). */
    failAfter: null as number | null,
    async get(key: string) {
      asked.gets.push(key);
      const f = files.get(key);
      return f ? { arrayBuffer: async () => f.data, httpMetadata: { contentType: f.type } } : null;
    },
    async put(key: string, value: ArrayBuffer, opts: { httpMetadata?: { contentType?: string } } = {}) {
      if (this.failAfter !== null && this.failAfter-- <= 0) throw new Error("the bucket said no");
      asked.puts.push(key);
      files.set(key, { data: value, type: opts.httpMetadata?.contentType ?? "", etag: etagOf(value) });
    },
    async delete(key: string) {
      files.delete(key);
    },
    async list(o: { prefix: string; cursor?: string }) {
      asked.lists++;
      const keys = [...files.keys()].filter((k) => k.startsWith(o.prefix)).sort();
      const start = o.cursor ? Number(o.cursor) : 0;
      const objects = keys.slice(start, start + PAGE).map((key) => ({ key, etag: files.get(key)!.etag, size: files.get(key)!.data.byteLength }));
      return { objects, truncated: start + PAGE < keys.length, cursor: String(start + PAGE) };
    },
  };
}

type Conn = { connId: string; userId: string; name: string; color: string; role: string; sid: string; v: number; display?: boolean };

function socket(c: Conn) {
  const sent: Record<string, unknown>[] = [];
  return { sent, conn: c, send: (m: string) => void sent.push(JSON.parse(m)), deserializeAttachment: () => c, serializeAttachment: () => undefined, close: () => undefined };
}

const gmConn = (): Conn => ({ connId: "c-gm", userId: GM_OWNER, name: "GM", color: "#888888", role: "gm", sid: "s-gm", v: 99 });
const playerConn = (): Conn => ({ connId: "c-pl", userId: PLAYER, name: "Bram", color: "#888888", role: "player", sid: "s-pl", v: 99 });

const everyRoom = new Map<string, RoomInside>();

async function aRoom(id: string, name: string, files: ReturnType<typeof bucket>) {
  vi.stubGlobal("WebSocketRequestResponsePair", class {});
  const { Room } = (await import(/* @vite-ignore */ "../src/worker/" + "room")) as { Room: new (c: unknown, e: unknown) => RoomInside };
  const gm = socket(gmConn());
  const player = socket(playerConn());
  const sockets = [gm, player];
  const ctx = {
    storage: { sql: sqlStore(), transactionSync: (f: () => unknown) => f(), deleteAll: async () => undefined },
    blockConcurrencyWhile: (f: () => unknown) => f(),
    getWebSockets: () => sockets,
    setWebSocketAutoResponse: () => undefined,
  };
  const room = new Room(ctx, {
    FILES: files,
    DIRECTORY: { getByName: () => ({ touchRoom: async () => undefined, gmDice: () => null, characterDice: () => null }) },
    // One room asks another for its maps itself (takeScenes).
    ROOMS: { getByName: (other: string) => everyRoom.get(other) },
  });
  room.create(id, name);
  everyRoom.set(id, room);
  const scene = [...room.scenes.values()][0];
  let seq = 0;
  const send = (ws: ReturnType<typeof socket>, msg: Record<string, unknown>) => room.webSocketMessage(ws, JSON.stringify({ ...msg, seq: ++seq }));
  return { room, gm, player, scene, send };
}

/** A map from Dungeon, as a scene keeps one: labels only the GM sees, map data, lighting and walls, a season, room past its edges. */
const TOWN = "townscene001";
const townScene = (): Record<string, unknown> => ({
  id: TOWN,
  name: "Town",
  order: 1,
  mapAssetId: "townpicture00001",
  width: 2000,
  height: 1400,
  background: "#101418",
  grid: { ...DEFAULT_GRID, size: 100, offsetX: 0, offsetY: 0, unit: 1.5, unitName: "m", color: "#ffffff", opacity: 0.2 },
  fogCover: true,
  createdAt: 5,
  season: { look: "winter", level: 2, seed: 77, pinned: true },
  mapData: { assetId: "towndata00000001", forAssetId: "townpicture00001", from: "dungeon", bare: "leaf" },
  mapRect: [0, 0, 20, 14],
  wallTexture: WALL,
  region: "Temperate",
  weather: "on",
  bounds: [-200, 0, 2000, 1400],
  dungeon: {
    map: "Dmap00000001",
    batch: "Batch0000001",
    level: "",
    index: 0,
    levels: [""],
    asset: "townpicture00001",
    lighting: true,
    // One label's note is on the map; the other's was deleted here, and stays deleted.
    notes: [
      { id: "lbl1", item: "secretnote01" },
      { id: "lbl2", item: "deletednote1" },
    ],
  },
  vision: {
    on: true,
    daylight: false,
    night: true,
    followsDay: true,
    partyLight: 4,
    sightRange: 12,
    light: { d: 18, unit: "m" },
    sight: { d: 0, unit: "m" },
    walls: [[0, 0, 500, 0, 500, 300]],
    doors: [{ line: [500, 300, 600, 300], open: true }],
    lights: [{ x: 300, y: 300, r: 250, color: "#ffaa55", flicker: true, own: true }],
    openEdges: [12, 99],
    passWalls: true,
  },
});

/** Everything on it: the GM's, a character's, a player's. */
const townItems = (): object[] => [
  token("chief0000001", TOWN, { label: "Goblin chief", x: 150, y: 150, assetId: "goblinpic0000001", rings: ["#e4572e"], hidden: true, locked: true, withParty: true, flipped: true, rotation: 45, z: 4 }),
  token("goblin000001", TOWN, { label: "Goblin", x: 250, y: 150, assetId: "goblinpic0000001", z: 5, layer: "prop" }),
  token("aric00000001", TOWN, { label: "Aric", x: 350, y: 250, character: SHEET, assetId: "aricpicture00001", size: 2, usualSize: 1 }),
  token("cat000000001", TOWN, { label: "Cat", x: 450, y: 250, owner: PLAYER, assetId: "catpicture000001" }),
  // Its picture was deleted from the room: it shows without one.
  token("ghost0000001", TOWN, { label: "Ghost", x: 550, y: 250, assetId: "gonepicture00001" }),
  { ...token("rose00000001", TOWN, { x: 900, y: 100, size: 2, rotation: 30, label: "N", color: "#d62f2f" }), art: "compass" },
  { id: "spell0000001", sceneId: TOWN, kind: "drawing", z: 1, shape: "ellipse", points: [100, 100, 200, 200], color: "#c77dff", width: 2, fill: false, fx: "outline", spell: "Faerie Fire", on: "chief0000001", rounds: 7 },
  { id: "secretnote01", sceneId: TOWN, kind: "drawing", z: 2, shape: "text", points: [700, 300], color: "#ffffff", width: 20, fill: false, text: "The cellar hides a door", hidden: true },
  { id: "note00000001", sceneId: TOWN, kind: "drawing", z: 3, shape: "text", points: [800, 500], color: "#ffffff", width: 18, fill: false, text: "Town hall\nOpen at dawn" },
  { id: "line00000001", sceneId: TOWN, kind: "drawing", z: 6, owner: PLAYER, shape: "line", points: [10, 10, 60, 60], color: "#4f9dde", width: 4, fill: false },
  { id: "fogrect00001", sceneId: TOWN, kind: "fog", z: 0, mode: "reveal", shape: "rect", points: [0, 0, 400, 400] },
  { id: "fogpoly00001", sceneId: TOWN, kind: "fog", z: 1, mode: "hide", shape: "poly", points: [100, 100, 300, 100, 200, 300] },
  { id: "fogstroke001", sceneId: TOWN, kind: "fog", z: 2, mode: "reveal", shape: "stroke", points: [500, 500, 600, 600, 700, 600], width: 150 },
  // A built corner of it, and the secret door in its wall (a chunk of its own, never a player's).
  { id: terrainId(TOWN, 0, 0), sceneId: TOWN, kind: "terrain", z: 0, cx: 0, cy: 0, cells: "s".repeat(4) + ".".repeat(252), edges: "w".repeat(2) + ".".repeat(510), stamps: [] },
  { id: terrainId(TOWN, -1, 2), sceneId: TOWN, kind: "terrain", z: 0, cx: -1, cy: 2, cells: "g".repeat(256), edges: ".".repeat(512), stamps: [] },
  { id: "secretchunk1", sceneId: TOWN, kind: "terrain", z: 0, cx: 0, cy: 0, cells: ".".repeat(256), edges: "s" + ".".repeat(511), stamps: [], hidden: true },
];

const PICTURES: [Asset, number[]][] = [
  [asset("townpicture00001", { name: "Town", kind: "map", width: 2000, height: 1400, mime: "image/webp", bytes: 6 }), [9, 8, 7, 6, 5, 4]],
  [asset("towndata00000001", { name: "Town", kind: "mapdata", width: 64, height: 64, bytes: 4 }), [1, 1, 2, 3]],
  [asset("goblinpic0000001"), [1, 2, 3]],
  [asset("aricpicture00001", { name: "Figure: Aric", bytes: 2 }), [4, 4]],
  [asset("catpicture000001", { name: "Cat", owner: PLAYER, bytes: 5 }), [5, 5, 5, 5, 5]],
];

/**
 * What's on a scene but where it is and what it's called: the same before a move and after. (A token
 * naming a picture its room hasn't got shows none, and names none once it has moved.)
 */
const bare = (i: Item): Record<string, unknown> => ({
  ...i,
  id: i.kind === "terrain" && !i.hidden ? `chunk ${i.cx},${i.cy}` : "",
  sceneId: "",
  ...(i.kind === "drawing" && i.on ? { on: "its token" } : {}),
  ...(i.kind === "token" && i.assetId === "gonepicture00001" ? { assetId: null } : {}),
});
const sortedBare = (items: Item[]) => items.map(bare).map((b) => JSON.stringify(b)).sort();

describe("moving a map to another room", () => {
  let files: ReturnType<typeof bucket>;
  let here: Awaited<ReturnType<typeof aRoom>>;
  let there: Awaited<ReturnType<typeof aRoom>>;
  let coast: Scene;
  let town: Scene;
  /** What was explored of Town before anything moved: its grid's key, the cells, and those seen in colour. */
  let exploredBefore: { key: unknown; bits: unknown; lit: unknown }[];
  let post: (body: unknown, gm?: boolean, path?: string, method?: string) => Promise<{ status: number; data: Record<string, unknown> }>;
  /** Asks until it's answered with where the map went (or why it didn't): each ask while pictures are copying. */
  let move: (body: Record<string, unknown>, path?: string) => Promise<{ status: number; data: Record<string, unknown>; asks: number }>;
  const rooms = () => [
    { id: HERE, name: "Testing", createdAt: 1, lastUsed: 1 },
    { id: THERE, name: "Northreach", createdAt: 2, lastUsed: 2 },
  ];
  const itemsOn = (r: RoomInside, sceneId: string) => [...r.items.values()].filter((i) => i.sceneId === sceneId);
  const filesIn = (roomId: string) => [...files.files.keys()].filter((k) => k.startsWith(`rooms/${roomId}/`)).map((k) => k.slice(`rooms/${roomId}/`.length)).sort();
  const exploredOf = (r: RoomInside) => r.sql.exec(`SELECT scene_id, who, key, bits, lit FROM explored_maps ORDER BY scene_id, who`).toArray();
  /** The scenes a room has that it didn't start with. */
  const arrivedIn = (r: Awaited<ReturnType<typeof aRoom>>, known: string[]) => [...r.room.scenes.values()].filter((s) => !known.includes(s.id)).sort((a, b) => a.order - b.order);

  beforeEach(async () => {
    everyRoom.clear();
    files = bucket();
    here = await aRoom(HERE, "Testing", files);
    there = await aRoom(THERE, "Northreach", files);
    // The other room's second map, which its players see.
    coast = { ...there.scene, id: "coastmap0001", name: "Coast", order: 1 };
    there.room.saveScene(coast);
    there.room.scenes.set(coast.id, coast);
    there.room.activeSceneId = coast.id;

    // Here: Town, beside the room's first scene (which players see).
    for (const [a, bytes] of PICTURES) {
      here.room.saveAsset(a);
      here.room.assets.set(a.id, a);
      await files.put(`rooms/${HERE}/${a.id}`, new Uint8Array(bytes).buffer, { httpMetadata: { contentType: a.mime } });
    }
    await here.send(here.gm, { t: "scene.upsert", scene: townScene(), create: true });
    town = here.room.scenes.get(TOWN)!;
    // Kept whole: nothing of a Dungeon map is dropped on its way into a room.
    expect(town).toMatchObject({ mapData: { from: "dungeon" }, dungeon: { notes: [{ item: "secretnote01" }, { item: "deletednote1" }] }, vision: { on: true, lights: [{ own: true }] }, bounds: [-200, 0, 2000, 1400], wallTexture: WALL });
    await here.send(here.gm, { t: "items", upsert: townItems() });
    expect(itemsOn(here.room, TOWN)).toHaveLength(townItems().length);
    await here.send(here.gm, { t: "token.stats", id: "chief0000001", stats: GOBLIN });
    await here.send(here.gm, { t: "token.note", id: "chief0000001", note: "Elmhaven|People/Goblin chief.md" });
    await here.send(here.gm, { t: "initiative.op", op: { op: "add", entry: { id: "initchief1", name: "Goblin chief", value: 12, color: "#ffffff", tokenId: "chief0000001" } } });
    await here.send(here.gm, { t: "initiative.op", op: { op: "add", entry: { id: "initother1", name: "Someone elsewhere", value: 9, color: "#ffffff", tokenId: null } } });
    // What the party has explored of it, and Aric on his own: the GM's page tells the room, as any page on the map does.
    const key = exploreGrid(town).key;
    await here.send(here.gm, { t: "explore", sceneId: TOWN, key, cells: [0, 1, 45, 46], lit: [1, 46] });
    await here.send(here.gm, { t: "explore", sceneId: TOWN, key, who: SHEET, cells: [90, 91] });
    exploredBefore = exploredOf(here.room).map(({ key, bits, lit }) => ({ key, bits, lit }));
    expect(exploredOf(here.room).map((r) => r.who)).toEqual(["", SHEET]);
    expect(exploredBefore[0].lit).not.toBeNull();
    files.asked.puts.length = 0;
    files.asked.gets.length = 0;
    files.asked.lists = 0;
    for (const r of [here, there]) for (const ws of [r.gm, r.player]) ws.sent.length = 0;

    const { moveRoute } = (await import(/* @vite-ignore */ "../src/worker/" + "moveRoutes")) as {
      moveRoute(request: Request, env: unknown, pathname: string, method: string): Promise<Response | null>;
    };
    const env = {
      FILES: files,
      DIRECTORY: { getByName: () => ({ listRooms: async () => rooms() }) },
      ROOMS: { getByName: (id: string) => everyRoom.get(id) ?? null },
    };
    post = async (body, gm = true, path = `/api/rooms/${HERE}/move-map`, method = "POST") => {
      const url = `https://t.test${path}`;
      const res = await moveRoute(new Request(url, { method, body: method === "GET" ? undefined : JSON.stringify(body), headers: gm ? { "X-Test-Gm": "1" } : {} }), env, new URL(url).pathname, method);
      if (!res) throw new Error("not a move route");
      return { status: res.status, data: (await res.json()) as Record<string, unknown> };
    };
    move = async (body, path) => {
      for (let asks = 1; asks < 50; asks++) {
        const res = await post(body, true, path);
        if (res.status !== 200 || !("copying" in res.data)) return { ...res, asks };
      }
      throw new Error("it never finished");
    };
  });

  const moveTown = (more: Record<string, unknown> = {}) => move({ to: THERE, scenes: [TOWN], ...more });

  it("is the GM's alone, and wants a map and another room", async () => {
    expect(await post({ to: THERE, scenes: [TOWN] }, false)).toEqual({ status: 401, data: { error: "Sign in as the GM first." } });
    expect((await post({ to: THERE, scenes: [] })).status).toBe(400);
    expect((await post({ to: "nope", scenes: [TOWN] })).status).toBe(400);
    expect(await post({ to: HERE, scenes: [TOWN] })).toEqual({ status: 400, data: { error: "It's in this room already." } });
    expect((await post({ to: "Elsewhere001", scenes: [TOWN] })).status).toBe(404);
    expect((await post({ to: THERE, scenes: [TOWN] }, true, `/api/rooms/${HERE}/move-map`, "GET")).status).toBe(405);
    expect(await post({ to: THERE, scenes: ["nosuchmap001"] })).toEqual({ status: 409, data: { error: "Nothing moved: That map isn't in this room any more." } });
    expect(await post({ to: THERE, scenes: [TOWN, "nosuchmap001"] })).toEqual({ status: 409, data: { error: "Nothing moved: Some of those maps aren't in this room any more." } });
    // Nothing was touched, and nothing copied.
    expect(here.room.scenes.has(TOWN)).toBe(true);
    expect(there.room.scenes.size).toBe(2);
    expect(filesIn(THERE)).toEqual([]);
    expect(MAX_MOVE_MAPS).toBe(100);
  });

  it("takes the whole map there as a new scene after that room's own, then takes it out here", async () => {
    const was = { scene: town, items: itemsOn(here.room, TOWN) };
    const res = await moveTown();
    expect(res.status).toBe(200);
    const [arrived] = arrivedIn(there, [there.scene.id, coast.id]);
    expect(res.data as unknown as MapMoveResult).toEqual({ moved: ["Town"], room: { id: THERE, name: "Northreach" }, maps: [{ id: arrived.id, name: "Town" }] });

    // The scene: everything it had, under a new id, last in the list, and its Dungeon note still named.
    expect(arrived.id).not.toBe(TOWN);
    const items = itemsOn(there.room, arrived.id);
    const secret = items.find((i): i is DrawingItem => i.kind === "drawing" && i.text === "The cellar hides a door")!;
    expect(arrived).toEqual({
      ...was.scene,
      id: arrived.id,
      order: 2,
      createdAt: arrived.createdAt,
      dungeon: { ...was.scene.dungeon, notes: [{ id: "lbl1", item: secret.id }, { id: "lbl2", item: "deletednote1" }] },
    });
    expect(arrived.createdAt).toBeGreaterThan(was.scene.createdAt);
    // Not shown to anyone: that room's players are where they were.
    expect(there.room.activeSceneId).toBe(coast.id);

    // Everything on it, under new ids: tokens whoever's they are, the compass, drawings and notes, fog, the built map and its secret door.
    expect(items).toHaveLength(was.items.length);
    expect(sortedBare(items)).toEqual(sortedBare(was.items));
    for (const i of items) expect(was.items.some((w) => w.id === i.id)).toBe(false);
    const byLabel = (label: string) => items.find((i): i is TokenItem => i.kind === "token" && i.label === label)!;
    expect(byLabel("Goblin chief")).toMatchObject({ owner: GM_OWNER, hidden: true, locked: true, withParty: true, flipped: true, rotation: 45, x: 150, y: 150, z: 4, assetId: "goblinpic0000001" });
    expect(byLabel("Aric")).toMatchObject({ character: SHEET, size: 2, usualSize: 1, assetId: "aricpicture00001" });
    expect(byLabel("Cat")).toMatchObject({ owner: PLAYER, assetId: "catpicture000001" });
    expect(byLabel("Ghost").assetId).toBeNull();
    expect(byLabel("N")).toMatchObject({ art: "compass", layer: "prop", rotation: 30 });
    expect(items.find((i) => i.kind === "drawing" && i.shape === "line")).toMatchObject({ owner: PLAYER });
    // The spell is on its token still, and a built chunk is where its scene and place say.
    const spell = items.find((i): i is DrawingItem => i.kind === "drawing" && !!i.on)!;
    expect(spell).toMatchObject({ on: byLabel("Goblin chief").id, fx: "outline", spell: "Faerie Fire", rounds: 7, points: [100, 100, 200, 200] });
    const chunks = items.filter((i): i is TerrainItem => i.kind === "terrain");
    expect(chunks.filter((c) => !c.hidden).map((c) => c.id).sort()).toEqual([terrainId(arrived.id, -1, 2), terrainId(arrived.id, 0, 0)].sort());
    expect(chunks.find((c) => c.hidden)).toMatchObject({ edges: "s" + ".".repeat(511), cx: 0, cy: 0 });

    // The chief's stats and HP as they were (3 of 12), and his note's link.
    expect(Object.fromEntries(there.room.tokenStats)).toEqual({ [byLabel("Goblin chief").id]: GOBLIN });
    expect(there.room.tokenNotes).toEqual({ [byLabel("Goblin chief").id]: "Elmhaven|People/Goblin chief.md" });
    // What the party explored, and what Aric did, in colour or not.
    const explored = exploredOf(there.room);
    expect(explored.map((r) => [r.scene_id, r.who])).toEqual([
      [arrived.id, ""],
      [arrived.id, SHEET],
    ]);
    expect(explored.map(({ key, bits, lit }) => ({ key, bits, lit }))).toEqual(exploredBefore);

    // Its pictures: the map's, its map data, and the tokens', each under the id it has here, file for file.
    expect([...there.room.assets.keys()].sort()).toEqual(PICTURES.map(([a]) => a.id).sort());
    expect(filesIn(THERE)).toEqual(PICTURES.map(([a]) => a.id).sort());
    for (const [a, bytes] of PICTURES) {
      expect(there.room.assets.get(a.id)).toEqual({ ...a, createdAt: there.room.assets.get(a.id)!.createdAt });
      expect([...new Uint8Array(files.files.get(`rooms/${THERE}/${a.id}`)!.data)]).toEqual(bytes);
      expect(files.files.get(`rooms/${THERE}/${a.id}`)!.type).toBe(a.mime);
    }

    // Kept: all there after that room starts again.
    there.room.load();
    expect(there.room.scenes.get(arrived.id)).toEqual(arrived);
    expect(itemsOn(there.room, arrived.id)).toHaveLength(was.items.length);
    expect(there.room.tokenStats.size).toBe(1);

    // Here: the scene and everything on it gone, with the chief's stats, his note's link and his place in
    // initiative, and what was explored. The room's other scene, and the other initiative entry, are as they were.
    expect([...here.room.scenes.keys()]).toEqual([here.scene.id]);
    expect(here.room.items.size).toBe(0);
    expect(here.room.totalItemBytes).toBe(0);
    expect(here.room.tokenStats.size).toBe(0);
    expect(here.room.sql.exec(`SELECT id FROM token_stats`).toArray()).toEqual([]);
    expect(here.room.tokenNotes).toEqual({});
    expect(here.room.initiative.entries.map((e) => e.id)).toEqual(["initother1"]);
    expect(exploredOf(here.room)).toEqual([]);
    expect(here.room.activeSceneId).toBe(here.scene.id);
    // Nothing marks its things as moved: the map can come back.
    expect(here.room.tombstones.size).toBe(0);
    // Its pictures stay here, as every picture does.
    expect([...here.room.assets.keys()].sort()).toEqual(PICTURES.map(([a]) => a.id).sort());
    expect(filesIn(HERE)).toEqual(PICTURES.map(([a]) => a.id).sort());
    here.room.load();
    expect([...here.room.scenes.keys()]).toEqual([here.scene.id]);
    expect(here.room.items.size).toBe(0);
  });

  it("tells each page what it may see: all of it to the GM there, nothing of it to a player", async () => {
    await moveTown();
    const [arrived] = arrivedIn(there, [there.scene.id, coast.id]);
    // The GM there: the pictures, then the scene, then what's on it, stats and links, and what's explored.
    const kinds = there.gm.sent.map((m) => m.t);
    expect(kinds.filter((t) => t === "asset.upsert")).toHaveLength(PICTURES.length);
    expect(kinds.indexOf("asset.upsert")).toBeLessThan(kinds.indexOf("scene.upsert"));
    expect(kinds.indexOf("scene.upsert")).toBeLessThan(kinds.indexOf("items"));
    expect(there.gm.sent.find((m) => m.t === "scene.upsert")).toMatchObject({ scene: { id: arrived.id, name: "Town" }, by: "" });
    const toGm = there.gm.sent.filter((m) => m.t === "items").flatMap((m) => (m.upsert as Item[] | undefined) ?? []);
    expect(toGm).toHaveLength(townItems().length);
    expect(there.gm.sent.filter((m) => m.t === "tokenStats")).toHaveLength(1);
    expect(there.gm.sent.find((m) => m.t === "tokenNotes")).toBeTruthy();
    expect(there.gm.sent.filter((m) => m.t === "explore").map((m) => [m.sceneId, m.who ?? "", typeof m.bits])).toEqual([
      [arrived.id, "", "string"],
      [arrived.id, SHEET, "string"],
    ]);
    expect(there.gm.sent.find((m) => m.t === "explore" && !m.who)).toHaveProperty("litBits");
    // The player there is on the Coast: not the scene, not a thing on it, no stats; only their own picture, which is theirs.
    expect(there.player.sent.filter((m) => m.t !== "asset.upsert")).toEqual([]);
    expect(there.player.sent.map((m) => (m.asset as Asset).id)).toEqual(["catpicture000001"]);
    // Here, the GM's page is told the scene went, and the stats and links with it; the player, on the other scene, nothing they could tell a map by.
    expect(here.gm.sent.filter((m) => m.t === "scene.delete")).toEqual([{ t: "scene.delete", id: TOWN, by: "" }]);
    expect(here.gm.sent.find((m) => m.t === "tokenStats")).toMatchObject({ id: "chief0000001", stats: null });
    expect(here.gm.sent.find((m) => m.t === "tokenNotes")).toMatchObject({ notes: {} });
    expect(here.player.sent.some((m) => m.t === "scene.delete" || m.t === "scene.active" || m.t === "items" || m.t === "tokenStats")).toBe(false);
  });

  it("copies its pictures a few in each ask, and never one twice", async () => {
    // Twenty more creatures on the map, each with a picture of its own.
    const more: TokenItem[] = [];
    for (let n = 0; n < 20; n++) {
      const id = `creature${String(n).padStart(8, "0")}`;
      const a = asset(id, { name: `Creature ${n}`, bytes: 2 });
      here.room.saveAsset(a);
      here.room.assets.set(a.id, a);
      await files.put(`rooms/${HERE}/${a.id}`, new Uint8Array([n, n]).buffer, { httpMetadata: { contentType: a.mime } });
      more.push(token(`crtoken${String(n).padStart(5, "0")}`, TOWN, { label: `Creature ${n}`, assetId: id }));
    }
    await here.send(here.gm, { t: "items", upsert: more });
    files.asked.puts.length = 0;
    const all = PICTURES.length + 20;

    // The first ask copies as many as one ask may, says how many are left, and moves nothing yet.
    const first = await post({ to: THERE, scenes: [TOWN] });
    expect(first).toEqual({ status: 200, data: { copying: { left: all - PICTURES_AT_ONCE, copied: PICTURES_AT_ONCE } } });
    expect(files.asked.puts).toHaveLength(PICTURES_AT_ONCE);
    expect(there.room.scenes.size).toBe(2);
    expect(there.room.assets.size).toBe(0);
    expect(here.room.scenes.has(TOWN)).toBe(true);
    // Asked until it's done: every picture copied once, and the map moved with the last of them.
    const res = await moveTown();
    expect(res.status).toBe(200);
    expect(res.asks).toBe(2);
    expect(files.asked.puts).toHaveLength(all);
    expect(new Set(files.asked.puts).size).toBe(all);
    expect(there.room.assets.size).toBe(all);
    expect(here.room.scenes.has(TOWN)).toBe(false);
    // Each ask finds what's where in a few asks of the bucket, however many pictures there are.
    expect(files.asked.lists).toBeLessThanOrEqual(3 * 2 * 4);
  });

  it("uses pictures the other room has already, and copies one that only looks the same", async () => {
    // That room has: the goblin's picture under another id (the same file), Aric's as its copy of a library
    // entry (a newer drawing of him), and a "Town" map picture of the same size that's another picture.
    const theirGoblin = asset("theirgoblin00001", { createdAt: 5 });
    const theirAric = asset("theiraric0000001", { name: "Figure: Aric", bytes: 9, library: "libentry0001" });
    const otherTown = asset("othertown0000001", { name: "Town", kind: "map", width: 2000, height: 1400, mime: "image/webp", bytes: 6 });
    for (const [a, bytes] of [
      [theirGoblin, [1, 2, 3]],
      [theirAric, [7, 7, 7, 7, 7, 7, 7, 7, 7]],
      [otherTown, [0, 0, 0, 0, 0, 0]],
    ] as [Asset, number[]][]) {
      there.room.saveAsset(a);
      there.room.assets.set(a.id, a);
      await files.put(`rooms/${THERE}/${a.id}`, new Uint8Array(bytes).buffer, { httpMetadata: { contentType: a.mime } });
    }
    const aric = { ...here.room.assets.get("aricpicture00001")!, library: "libentry0001" };
    here.room.assets.set(aric.id, aric);
    files.asked.puts.length = 0;

    expect((await moveTown()).status).toBe(200);
    const [arrived] = arrivedIn(there, [there.scene.id, coast.id]);
    const tokens = itemsOn(there.room, arrived.id).filter((i): i is TokenItem => i.kind === "token");
    expect(tokens.find((t) => t.label === "Goblin")!.assetId).toBe("theirgoblin00001");
    expect(tokens.find((t) => t.label === "Aric")!.assetId).toBe("theiraric0000001");
    // The map's own picture came: the one that room had by that name is another picture.
    expect(arrived.mapAssetId).toBe("townpicture00001");
    expect(arrived.dungeon?.asset).toBe("townpicture00001");
    expect(arrived.mapData).toMatchObject({ assetId: "towndata00000001", forAssetId: "townpicture00001" });
    expect(files.asked.puts.sort()).toEqual([`rooms/${THERE}/catpicture000001`, `rooms/${THERE}/towndata00000001`, `rooms/${THERE}/townpicture00001`]);
    expect(there.room.assets.has("goblinpic0000001")).toBe(false);
    expect(there.room.assets.has("aricpicture00001")).toBe(false);
  });

  it("goes there and back, and back there again, copying its pictures once", async () => {
    const was = sortedBare(itemsOn(here.room, TOWN));
    expect(was).toHaveLength(townItems().length);
    expect((await moveTown()).status).toBe(200);
    const [first] = arrivedIn(there, [there.scene.id, coast.id]);
    const copied = files.asked.puts.length;
    expect(copied).toBe(PICTURES.length);
    // Back: this room still has its pictures, so none is copied, and none is listed twice.
    const back = await move({ to: HERE, scenes: [first.id] }, `/api/rooms/${THERE}/move-map`);
    expect(back.status).toBe(200);
    expect(files.asked.puts).toHaveLength(copied);
    expect(here.room.assets.size).toBe(PICTURES.length);
    const [home] = arrivedIn(here, [here.scene.id]);
    expect(home.id).not.toBe(TOWN);
    expect(home.id).not.toBe(first.id);
    expect(home).toMatchObject({ name: "Town", mapAssetId: "townpicture00001", order: 1 });
    expect(sortedBare(itemsOn(here.room, home.id))).toEqual(was);
    expect(here.room.tokenStats.size).toBe(1);
    expect(there.room.scenes.has(first.id)).toBe(false);
    expect(itemsOn(there.room, first.id)).toEqual([]);
    // And there again.
    const again = await move({ to: THERE, scenes: [home.id] });
    expect(again.status).toBe(200);
    expect(files.asked.puts).toHaveLength(copied);
    expect(there.room.assets.size).toBe(PICTURES.length);
    expect(arrivedIn(there, [there.scene.id, coast.id])).toHaveLength(1);
    expect(exploredOf(there.room)).toHaveLength(2);
  });

  it("won't move a map players are on, or one someone was sent to, and says so", async () => {
    // Players see Town now.
    await here.send(here.gm, { t: "scene.activate", id: TOWN });
    const live = await post({ to: THERE, scenes: [TOWN] });
    expect(live).toEqual({ status: 409, data: { error: "Nothing moved: Players see “Town”. Show them another map first, or leave a copy here." } });
    // Back on the first scene, but Bram was sent to Town on his own.
    await here.send(here.gm, { t: "scene.activate", id: here.scene.id });
    await here.send(here.gm, { t: "scene.send", id: TOWN, users: [PLAYER] });
    const sent = await post({ to: THERE, scenes: [TOWN] });
    expect(sent).toEqual({ status: 409, data: { error: "Nothing moved: Someone you sent off on their own sees “Town”. Bring them back to the party first, or leave a copy here." } });
    // Nothing was copied for a move that can't happen, and nothing changed.
    expect(filesIn(THERE)).toEqual([]);
    expect(there.room.scenes.size).toBe(2);
    expect(here.room.scenes.has(TOWN)).toBe(true);
    // Brought back to the party, it goes.
    await here.send(here.gm, { t: "scene.send", id: here.scene.id, users: [PLAYER] });
    expect((await moveTown()).status).toBe(200);
  });

  it("lets a room's only map go: its players are left with no map, as when it's deleted", async () => {
    await here.send(here.gm, { t: "scene.delete", id: here.scene.id });
    expect(here.room.activeSceneId).toBe(TOWN);
    here.player.sent.length = 0;
    expect((await moveTown()).status).toBe(200);
    expect(here.room.scenes.size).toBe(0);
    expect(here.room.activeSceneId).toBeNull();
    expect(here.player.sent.find((m) => m.t === "scene.active")).toMatchObject({ id: null, scene: null, items: [] });
    here.room.load();
    expect(here.room.activeSceneId).toBeNull();
  });

  it("copies instead when asked: the map stays here as it was, players on it or not", async () => {
    await here.send(here.gm, { t: "scene.activate", id: TOWN });
    const before = { items: itemsOn(here.room, TOWN), stats: [...here.room.tokenStats], init: here.room.initiative.entries.length, explored: exploredOf(here.room) };
    for (const ws of [here.gm, here.player]) ws.sent.length = 0;
    const res = await moveTown({ keep: true });
    expect(res.status).toBe(200);
    const [arrived] = arrivedIn(there, [there.scene.id, coast.id]);
    expect(res.data as unknown as MapMoveResult).toEqual({ moved: ["Town"], room: { id: THERE, name: "Northreach" }, maps: [{ id: arrived.id, name: "Town" }], copied: true });
    expect(itemsOn(there.room, arrived.id)).toHaveLength(before.items.length);
    expect(there.room.tokenStats.size).toBe(1);
    // Here: all as it was, and nobody was told anything.
    expect(here.room.scenes.get(TOWN)).toEqual(town);
    expect(itemsOn(here.room, TOWN)).toEqual(before.items);
    expect([...here.room.tokenStats]).toEqual(before.stats);
    expect(here.room.initiative.entries).toHaveLength(before.init);
    expect(exploredOf(here.room)).toEqual(before.explored);
    expect(here.room.activeSceneId).toBe(TOWN);
    expect(here.gm.sent).toEqual([]);
    expect(here.player.sent).toEqual([]);
    // A second copy is a second scene there, on the same pictures.
    const puts = files.asked.puts.length;
    expect((await moveTown({ keep: true })).status).toBe(200);
    expect(arrivedIn(there, [there.scene.id, coast.id])).toHaveLength(2);
    expect(files.asked.puts).toHaveLength(puts);
    expect((await post({ to: THERE, scenes: ["nosuchmap001"], keep: true })).data.error).toBe("Nothing was copied: That map isn't in this room any more.");
  });

  it("leaves this room untouched when the other room can't take it", async () => {
    const before = { scene: here.room.scenes.get(TOWN), items: itemsOn(here.room, TOWN), stats: [...here.room.tokenStats], init: here.room.initiative.entries.length };
    const untouched = () => {
      expect(here.room.scenes.get(TOWN)).toEqual(before.scene);
      expect(itemsOn(here.room, TOWN)).toEqual(before.items);
      expect([...here.room.tokenStats]).toEqual(before.stats);
      expect(here.room.initiative.entries).toHaveLength(before.init);
      expect(exploredOf(here.room)).toHaveLength(2);
      expect(there.room.scenes.size).toBe(2);
      expect(there.room.items.size).toBe(0);
      expect(there.room.tokenStats.size).toBe(0);
      expect(exploredOf(there.room)).toEqual([]);
    };
    // That room has as many scenes as a room can hold.
    const filler: Scene[] = Array.from({ length: 98 }, (_, n) => ({ ...coast, id: `fill${String(n).padStart(8, "0")}`, name: `Fill ${n}`, order: 10 + n }));
    for (const s of filler) there.room.scenes.set(s.id, s);
    const full = await moveTown();
    expect(full).toMatchObject({ status: 409, data: { error: "Nothing moved: “Northreach” has as many scenes as a room can hold (100)." } });
    for (const s of filler) there.room.scenes.delete(s.id);
    untouched();
    // That room is full of things.
    there.room.totalItemBytes = 12 * 1024 * 1024 - 100;
    const crowded = await moveTown();
    expect(crowded.data.error).toBe("Nothing moved: That room is full: delete some drawings or fog shapes (or old scenes) there first.");
    there.room.totalItemBytes = 0;
    untouched();
    // That room's storage fails outright.
    const real = there.room.takeScenes;
    there.room.takeScenes = async () => {
      throw new Error("storage");
    };
    const broke = await moveTown();
    there.room.takeScenes = real;
    expect(broke).toMatchObject({ status: 409, data: { error: "Nothing moved: “Northreach” couldn't take it. Try again." } });
    untouched();
    // The pictures copied on the way stay for the next try, which copies nothing again; no picture of that room's lists them.
    expect(filesIn(THERE)).toHaveLength(PICTURES.length);
    expect(there.room.assets.size).toBe(0);
    const puts = files.asked.puts.length;
    expect((await moveTown()).status).toBe(200);
    expect(files.asked.puts).toHaveLength(puts);
  });

  it("moves nothing when its pictures can't be copied, and picks up where it stopped", async () => {
    files.failAfter = 2;
    const res = await post({ to: THERE, scenes: [TOWN] });
    expect(res).toEqual({ status: 502, data: { error: "Nothing moved: its pictures couldn't be copied. Try again." } });
    expect(here.room.scenes.has(TOWN)).toBe(true);
    expect(there.room.scenes.size).toBe(2);
    expect(filesIn(THERE)).toHaveLength(2);
    files.failAfter = null;
    expect((await moveTown()).status).toBe(200);
    expect(files.asked.puts).toHaveLength(PICTURES.length);
  });

  it("never loses it: if it can't be taken out here, it's in both rooms and the GM is told why", async () => {
    const real = here.room.removeScenes;
    here.room.removeScenes = () => {
      throw new Error("storage");
    };
    const res = await moveTown();
    here.room.removeScenes = real;
    expect(res.status).toBe(200);
    expect(res.data.stuck).toBe("It couldn't be taken out of this room.");
    expect(here.room.scenes.has(TOWN)).toBe(true);
    expect(itemsOn(here.room, TOWN)).toHaveLength(townItems().length);
    expect(arrivedIn(there, [there.scene.id, coast.id])).toHaveLength(1);
  });

  it("leaves it here too when it changed while it was moving, or players came onto it", async () => {
    // The goblin is dragged here just after that room took the map.
    const real = there.room.takeScenes.bind(there.room);
    there.room.takeScenes = async (a: unknown) => {
      const out = await real(a);
      await here.send(here.gm, { t: "items", patch: [{ id: "goblin000001", set: { x: 777 } }] });
      return out;
    };
    const changed = await moveTown();
    expect(changed.status).toBe(200);
    expect(changed.data.stuck).toBe("It changed here while it was moving, so it wasn't taken out of this room.");
    expect((here.room.items.get("goblin000001") as TokenItem).x).toBe(777);
    expect(here.room.scenes.has(TOWN)).toBe(true);
    expect(here.room.tokenStats.size).toBe(1);
    const [first] = arrivedIn(there, [there.scene.id, coast.id]);
    expect(itemsOn(there.room, first.id).find((i) => i.kind === "token" && i.label === "Goblin")).toMatchObject({ x: 250 });

    // Shown to players just after that room took it.
    there.room.takeScenes = async (a: unknown) => {
      const out = await real(a);
      await here.send(here.gm, { t: "scene.activate", id: TOWN });
      return out;
    };
    const shown = await moveTown();
    there.room.takeScenes = real;
    expect(shown.data.stuck).toBe("Players are on it now, so it wasn't taken out of this room.");
    expect(here.room.scenes.has(TOWN)).toBe(true);
    expect(here.room.activeSceneId).toBe(TOWN);
  });

  it("asks whether it arrived when that room's answer never comes", async () => {
    // It took the map, but its answer was lost.
    const real = there.room.takeScenes.bind(there.room);
    there.room.takeScenes = async (a: unknown) => {
      await real(a);
      throw new Error("the answer was lost");
    };
    const res = await moveTown();
    there.room.takeScenes = real;
    expect(res.status).toBe(200);
    expect(res.data.stuck).toBe("That room's answer never came, so it wasn't taken out of this room.");
    const [arrived] = arrivedIn(there, [there.scene.id, coast.id]);
    expect((res.data as unknown as MapMoveResult).maps).toEqual([{ id: arrived.id, name: "Town" }]);
    expect(here.room.scenes.has(TOWN)).toBe(true);
  });

  it("asked again once it's gone, says it isn't here any more", async () => {
    expect((await moveTown()).status).toBe(200);
    expect(await post({ to: THERE, scenes: [TOWN] })).toEqual({ status: 409, data: { error: "Nothing moved: That map isn't in this room any more." } });
    expect(arrivedIn(there, [there.scene.id, coast.id])).toHaveLength(1);
    // And the taking out itself, asked twice, takes nothing more.
    expect(here.room.removeScenes([TOWN], "any")).toEqual({ removed: 0 });
  });

  it("won't let Undo bring anything of it back here", async () => {
    const chief = here.room.items.get("chief0000001");
    await moveTown();
    here.gm.sent.length = 0;
    await here.send(here.gm, { t: "items", upsert: [chief] });
    expect(here.room.items.size).toBe(0);
    expect(here.gm.sent.find((m) => m.t === "items")).toMatchObject({ refused: ["chief0000001"], delete: ["chief0000001"] });
    await here.send(here.gm, { t: "scene.upsert", scene: { id: TOWN, name: "Town again" } });
    expect(here.room.scenes.has(TOWN)).toBe(false);
  });

  it("arrives without a picture whose file has gone, as it shows here", async () => {
    await files.delete(`rooms/${HERE}/townpicture00001`);
    await files.delete(`rooms/${HERE}/goblinpic0000001`);
    expect((await moveTown()).status).toBe(200);
    const [arrived] = arrivedIn(there, [there.scene.id, coast.id]);
    // No picture, so no link to Dungeon (it goes by the picture); the map data stays, paused, for when it has one again.
    expect(arrived.mapAssetId).toBeNull();
    expect(arrived.dungeon).toBeUndefined();
    expect(arrived.mapData).toMatchObject({ assetId: "towndata00000001", forAssetId: "townpicture00001" });
    expect(arrived).toMatchObject({ width: 2000, height: 1400, vision: { on: true } });
    const tokens = itemsOn(there.room, arrived.id).filter((i): i is TokenItem => i.kind === "token");
    expect(tokens.find((t) => t.label === "Goblin")!.assetId).toBeNull();
    expect(tokens.find((t) => t.label === "Aric")!.assetId).toBe("aricpicture00001");
    expect([...there.room.assets.keys()].sort()).toEqual(["aricpicture00001", "catpicture000001", "towndata00000001"]);
  });

  it("switches a map in feet to metres in a room that measures in metres, as a restored one is", async () => {
    const feet = { ...townScene(), id: "feetscene001", name: "Old road", mapAssetId: null, mapData: null, dungeon: null, grid: { ...DEFAULT_GRID, size: 100, unit: 5, unitName: "ft" } };
    await here.send(here.gm, { t: "scene.upsert", scene: feet, create: true });
    expect(here.room.scenes.get("feetscene001")!.grid).toMatchObject({ unit: 5, unitName: "ft" });
    expect(there.room.info!.settings.metric).toBe(true);
    expect((await move({ to: THERE, scenes: ["feetscene001"] })).status).toBe(200);
    const [arrived] = arrivedIn(there, [there.scene.id, coast.id]);
    expect(arrived.grid).toMatchObject({ unit: 1.5, unitName: "m", size: 100 });
    // Into a room that measures in feet, a map in metres keeps its distances.
    there.room.info!.settings.metric = false;
    expect((await moveTown()).status).toBe(200);
    expect(arrivedIn(there, [there.scene.id, coast.id, arrived.id])[0].grid).toMatchObject({ unit: 1.5, unitName: "m" });
  });

  it("moves a map's levels together, in their order, still one map there", async () => {
    const level = (n: number, name: string): Record<string, unknown> => ({ ...townScene(), id: `keeplevel00${n}`, name: `Keep: ${name}`, order: 5 + n, mapAssetId: null, mapData: null, dungeon: null, level: { group: "KeepGroup001", index: n, name } });
    for (const [n, name] of [
      [2, "Tower"],
      [0, "Cellar"],
      [1, "Hall"],
    ] as const) {
      await here.send(here.gm, { t: "scene.upsert", scene: level(n, name), create: true });
    }
    await here.send(here.gm, { t: "items", upsert: [token("guard0000001", "keeplevel001", { label: "Guard" }), token("rat000000001", "keeplevel000", { label: "Rat" })] });
    const res = await move({ to: THERE, scenes: ["keeplevel002", "keeplevel000", "keeplevel001"] });
    expect(res.status).toBe(200);
    expect((res.data as unknown as MapMoveResult).moved).toEqual(["Keep: Tower", "Keep: Cellar", "Keep: Hall"]);
    const arrived = arrivedIn(there, [there.scene.id, coast.id]);
    expect(arrived.map((s) => [s.name, s.order, s.level])).toEqual([
      ["Keep: Cellar", 2, { group: "KeepGroup001", index: 0, name: "Cellar" }],
      ["Keep: Hall", 3, { group: "KeepGroup001", index: 1, name: "Hall" }],
      ["Keep: Tower", 4, { group: "KeepGroup001", index: 2, name: "Tower" }],
    ]);
    expect(itemsOn(there.room, arrived[1].id).map((i) => (i as TokenItem).label)).toEqual(["Guard"]);
    expect(itemsOn(there.room, arrived[0].id).map((i) => (i as TokenItem).label)).toEqual(["Rat"]);
    expect([...here.room.scenes.keys()].sort()).toEqual([here.scene.id, TOWN].sort());
    // One of them live holds them all, and none goes.
    for (const [n, name] of [[0, "Cellar"], [1, "Hall"]] as const) await here.send(here.gm, { t: "scene.upsert", scene: level(n, name), create: true });
    await here.send(here.gm, { t: "scene.activate", id: "keeplevel001" });
    expect((await post({ to: THERE, scenes: ["keeplevel000", "keeplevel001"] })).data.error).toBe("Nothing moved: Players see “Keep: Hall”. Show them another map first, or leave a copy here.");
    expect(here.room.scenes.has("keeplevel000")).toBe(true);
  });

  it("keeps a copy of a map apart from the map it's a copy of, and lets levels moved one at a time come together", async () => {
    const level = (n: number, name: string): Record<string, unknown> => ({ ...townScene(), id: `keeplevel00${n}`, name: `Keep: ${name}`, order: 5 + n, mapAssetId: null, mapData: null, dungeon: null, level: { group: "KeepGroup001", index: n, name } });
    for (const [n, name] of [[0, "Cellar"], [1, "Hall"]] as const) await here.send(here.gm, { t: "scene.upsert", scene: level(n, name), create: true });
    const groups = () => arrivedIn(there, [there.scene.id, coast.id]).map((s) => [s.name, s.level?.group ?? s.dungeon?.batch]);
    // One level today, the other tomorrow: one map there again.
    expect((await move({ to: THERE, scenes: ["keeplevel000"] })).status).toBe(200);
    expect((await move({ to: THERE, scenes: ["keeplevel001"] })).status).toBe(200);
    expect(groups()).toEqual([
      ["Keep: Cellar", "KeepGroup001"],
      ["Keep: Hall", "KeepGroup001"],
    ]);
    // The same two levels copied there again are a second Keep, its own two levels together.
    for (const [n, name] of [[0, "Cellar"], [1, "Hall"]] as const) await here.send(here.gm, { t: "scene.upsert", scene: level(n, name), create: true });
    expect((await move({ to: THERE, scenes: ["keeplevel000", "keeplevel001"], keep: true })).status).toBe(200);
    const after = groups();
    expect(after.slice(0, 2).map((g) => g[1])).toEqual(["KeepGroup001", "KeepGroup001"]);
    expect(after[2][1]).toMatch(/^[A-Za-z0-9]{12}$/);
    expect(after[2][1]).not.toBe("KeepGroup001");
    expect(after[3][1]).toBe(after[2][1]);
    // Town, from Dungeon, copied twice: each copy is updated from Dungeon on its own.
    expect((await moveTown({ keep: true })).status).toBe(200);
    expect((await moveTown({ keep: true })).status).toBe(200);
    const towns = arrivedIn(there, [there.scene.id, coast.id]).filter((s) => s.name === "Town");
    expect(towns).toHaveLength(2);
    expect(towns[0].dungeon).toMatchObject({ map: "Dmap00000001", batch: "Batch0000001" });
    expect(towns[1].dungeon).toMatchObject({ map: "Dmap00000001" });
    expect(towns[1].dungeon!.batch).not.toBe("Batch0000001");
    // Here, nothing was renamed.
    expect(here.room.scenes.get(TOWN)!.dungeon!.batch).toBe("Batch0000001");
  });

  it("still deletes a scene as it always did", async () => {
    // Players see Town; Bram was sent to the first scene. Town is deleted.
    await here.send(here.gm, { t: "scene.activate", id: TOWN });
    for (const ws of [here.gm, here.player]) ws.sent.length = 0;
    await here.send(here.gm, { t: "scene.delete", id: TOWN });
    expect([...here.room.scenes.keys()]).toEqual([here.scene.id]);
    expect(here.room.items.size).toBe(0);
    expect(here.room.activeSceneId).toBe(here.scene.id);
    expect(exploredOf(here.room)).toEqual([]);
    expect(here.gm.sent.find((m) => m.t === "scene.delete")).toMatchObject({ id: TOWN, by: "c-gm" });
    expect(here.gm.sent.find((m) => m.t === "scene.active")).toMatchObject({ id: here.scene.id });
    expect(here.player.sent.find((m) => m.t === "scene.active")).toMatchObject({ id: here.scene.id });
    expect(here.gm.sent.find((m) => m.t === "ack")).toBeTruthy();
    // Deleting doesn't tidy stats or initiative as a move does: as before.
    expect(here.room.tokenStats.size).toBe(1);
    expect(here.room.initiative.entries).toHaveLength(2);
    // One that isn't there: nothing happens.
    here.gm.sent.length = 0;
    await here.send(here.gm, { t: "scene.delete", id: "nosuchmap001" });
    expect(here.gm.sent.filter((m) => m.t !== "ack")).toEqual([]);
    // A player can't.
    await here.send(here.player, { t: "scene.delete", id: here.scene.id });
    expect(here.room.scenes.size).toBe(1);
  });
});

// ---------------------------------------------------------------- a map as it'll be in the other room

describe("a map made at home in another room", () => {
  const scene = (more: Partial<Scene> = {}): Scene => ({ id: "old", name: "Town", order: 3, mapAssetId: "pic", width: 1000, height: 800, background: "#101418", grid: { ...DEFAULT_GRID, size: 100, unit: 5, unitName: "ft" }, fogCover: false, createdAt: 1, ...more });
  const bundle = (more: Partial<MapBundle> = {}): MapBundle => ({ scenes: [scene()], items: [], stats: {}, notes: {}, explored: [], assets: [asset("pic", { kind: "map" })], stamp: "", ...more });
  let n = 0;
  const opts = (more: Record<string, unknown> = {}) => ({ ids: { old: "new" }, pictures: { pic: "pic" } as Record<string, string | null>, metric: false, grid: DEFAULT_GRID, firstOrder: 7, now: 1000, newId: () => `id${n++}`, ...more });

  it("gives it its new id, its place after that room's scenes, and that room's pictures", () => {
    const out = rehomeMaps(bundle(), opts({ pictures: { pic: "theirs" } }));
    if ("error" in out) throw new Error(out.error);
    expect(out.scenes).toEqual([scene({ id: "new", order: 7, createdAt: 1000, mapAssetId: "theirs" })]);
  });

  it("keeps map data paused when it was made for another picture, and lined up when it was this one's", () => {
    const paused = rehomeMaps(bundle({ scenes: [scene({ mapData: { assetId: "side", forAssetId: "olderpic" } })], assets: [asset("pic", { kind: "map" }), asset("side", { kind: "mapdata" })] }), opts({ pictures: { pic: "theirs", side: "side" } }));
    if ("error" in paused) throw new Error(paused.error);
    expect(paused.scenes[0].mapData).toEqual({ assetId: "side", forAssetId: "olderpic" });
    const used = rehomeMaps(bundle({ scenes: [scene({ mapData: { assetId: "side", forAssetId: "pic", hold: true } })], assets: [asset("pic", { kind: "map" }), asset("side", { kind: "mapdata" })] }), opts({ pictures: { pic: "theirs", side: "theirside" } }));
    if ("error" in used) throw new Error(used.error);
    expect(used.scenes[0].mapData).toEqual({ assetId: "theirside", forAssetId: "theirs", hold: true });
  });

  it("refuses when a picture it needs wasn't copied, and takes none for one that had gone", () => {
    expect(rehomeMaps(bundle(), opts({ pictures: {} }))).toEqual({ error: "One of its pictures wasn't copied. Try again." });
    const t = { id: "t1", sceneId: "old", kind: "token", z: 0, owner: GM_OWNER, x: 1, y: 1, size: 1, rotation: 0, assetId: "tok", color: "#e4572e", label: "Orc", hidden: false, locked: false, rings: [] } as TokenItem;
    expect(rehomeMaps(bundle({ items: [t], assets: [asset("pic", { kind: "map" }), asset("tok")] }), opts())).toEqual({ error: "One of its pictures wasn't copied. Try again." });
    // The room it comes from has no such picture any more: the token has none here either.
    const gone = rehomeMaps(bundle({ items: [t] }), opts());
    if ("error" in gone) throw new Error(gone.error);
    expect((gone.items[0] as TokenItem).assetId).toBeNull();
    expect(rehomeMaps(bundle(), opts({ ids: {} }))).toEqual({ error: "Try again." });
  });

  it("says what couldn't be put there, and puts none of it", () => {
    const bad = { id: "f1", sceneId: "old", kind: "fog", z: 0, owner: GM_OWNER, mode: "reveal", shape: "stroke", points: [0, 0, 5, 5] } as Item;
    expect(rehomeMaps(bundle({ items: [bad] }), opts())).toEqual({ error: "Some of the fog on “Town” couldn't be put there." });
    const blank = { id: "d1", sceneId: "old", kind: "drawing", z: 0, owner: GM_OWNER, shape: "text", points: [0, 0], color: "#ffffff", width: 4, fill: false, text: "" } as Item;
    expect(rehomeMaps(bundle({ items: [blank] }), opts())).toEqual({ error: "A drawing or note on “Town” couldn't be put there." });
  });

  it("renames what holds levels together only where the room has that very level already", () => {
    const lvl = (id: string, group: string, index: number): Scene => scene({ id, level: { group, index, name: `L${index}` } });
    let made = 0;
    const fresh = () => `fresh${made++}`;
    // Its other level is there: it joins it.
    expect(regroupFor([lvl("a", "G", 1)], [lvl("x", "G", 0)], fresh)).toEqual({});
    // The same level is there: the arriving ones are a map of their own, together.
    expect(regroupFor([lvl("a", "G", 0), lvl("b", "G", 1)], [lvl("x", "G", 0)], fresh)).toEqual({ G: "fresh0" });
    const link = (batch: string, index: number) => ({ map: "Dmap00000001", batch, level: "", index, levels: [""], asset: "pic" });
    expect(regroupFor([scene({ id: "a", dungeon: link("B", 0) })], [scene({ id: "x", dungeon: link("B", 0) })], fresh)).toEqual({ B: "fresh1" });
    expect(regroupFor([scene({ id: "a", dungeon: link("B", 0) })], [scene({ id: "x", dungeon: link("C", 0) }), scene({ id: "y" })], fresh)).toEqual({});
    const out = rehomeMaps(bundle({ scenes: [lvl("old", "G", 0)] }), opts({ regroup: { G: "NewGroup0001" } }));
    if ("error" in out) throw new Error(out.error);
    expect(out.scenes[0].level).toEqual({ group: "NewGroup0001", index: 0, name: "L0" });
  });

  it("lets go of what was explored on another grid, and of stats and links for what isn't a token of the map", () => {
    const s = scene();
    const key = exploreGrid(s).key;
    const out = rehomeMaps(
      bundle({
        explored: [
          { sceneId: "old", who: "", key, bits: "AQ==" },
          { sceneId: "old", who: "", key: "3x3@0,0/50", bits: "AQ==" },
          { sceneId: "old", who: "not a sheet", key, bits: "AQ==" },
          { sceneId: "elsewhere", who: "", key, bits: "AQ==" },
        ],
        stats: { nobody: GOBLIN },
        notes: { nobody: "Elmhaven|x.md" },
      }),
      opts(),
    );
    if ("error" in out) throw new Error(out.error);
    expect(out.explored.map((e) => [e.sceneId, e.who, e.key])).toEqual([["new", "", key]]);
    expect(out.stats).toEqual({});
    expect(out.notes).toEqual({});
  });
});

// ---------------------------------------------------------------- the page and the guide

describe("asking until the map has moved", () => {
  const done: MapMoveResult = { moved: ["Town"], room: { id: THERE, name: "Northreach" }, maps: [{ id: "new", name: "Town" }] };

  it("asks again while pictures are copying, and counts them", async () => {
    const answers = [{ copying: { left: 13, copied: 12 } }, { copying: { left: 1, copied: 12 } }, done];
    const heard: [number, number][] = [];
    let asks = 0;
    expect(await moveUntilDone(async () => answers[asks++], (n, of) => heard.push([n, of]), "stuck")).toBe(done);
    expect(asks).toBe(3);
    expect(heard).toEqual([
      [12, 25],
      [24, 25],
    ]);
  });

  it("answers at once when there's nothing to copy, and hands on an ask that fails", async () => {
    const heard: unknown[] = [];
    expect(await moveUntilDone(async () => done, (n) => heard.push(n), "stuck")).toBe(done);
    expect(heard).toEqual([]);
    await expect(moveUntilDone(async () => Promise.reject(new Error("Nothing moved: that room is full.")), () => undefined, "stuck")).rejects.toThrow("Nothing moved: that room is full.");
  });

  it("gives up when asks in a row copy nothing, rather than asking for ever", async () => {
    let asks = 0;
    await expect(moveUntilDone(async () => (asks++, { copying: { left: 4, copied: 0 } }), () => undefined, "Nothing moved: its pictures couldn't be copied. Try again.")).rejects.toThrow("Nothing moved: its pictures couldn't be copied. Try again.");
    expect(asks).toBe(IDLE_ASKS);
    // One slow ask among good ones isn't giving up.
    const answers = [{ copying: { left: 4, copied: 2 } }, { copying: { left: 4, copied: 0 } }, { copying: { left: 2, copied: 2 } }, { copying: { left: 2, copied: 0 } }, done];
    let n = 0;
    expect(await moveUntilDone(async () => answers[n++], () => undefined, "stuck")).toBe(done);
  });
});

describe("on the GM's page", () => {
  it("has Move to another room on every scene's row, opening its window", async () => {
    const panel = await source("src/client/ui/ScenesPanel.tsx");
    expect(panel.match(/aria-label="Move to another room"/g)).toHaveLength(1);
    expect(panel).toContain("room.store.set({ moveMap: s.id })");
    expect(panel).toContain("<DoorOpen size={16} />");
    // On the row every scene and every level gets, before the bin.
    const row = panel.slice(panel.indexOf("const row = (s: Scene"), panel.indexOf("if (editScene)"));
    expect(row.indexOf('aria-label="Move to another room"')).toBeGreaterThan(row.indexOf('aria-label="Edit scene"'));
    expect(row.indexOf('aria-label="Move to another room"')).toBeLessThan(row.indexOf('aria-label="Delete scene"'));
    const page = await source("src/client/ui/RoomPage.tsx");
    expect(page).toContain("<MoveMapDialog />");
    expect(page).toContain("${!!s.moveMap}");
  });

  it("the window picks a room, offers a copy and a map's levels, holds a map players are on, and says where it went", async () => {
    const win = await source("src/client/ui/MoveMap.tsx");
    for (const words of [
      "<span>Room</span>",
      "Leave a copy here",
      "`All ${levels.length} levels of “${mapNameOf(levels)}”`",
      "mapHeld(going.maps, Object.keys(scenes).length, live, Object.values(placed))",
      "{held && <p class=\"error-text small\">{held}</p>}",
      "players here will have no map until you make one.",
      "going.maps.length >= Object.keys(scenes).length",
      "disabled={busy || !going.maps.length || !to || !!held}",
      "Open {done.room.name}",
      "mapMovedText(done, going.whole)",
      "api.moveMaps(room.roomId, to, ids, keep)",
      'keep ? "Copy" : "Move"',
      "Nothing leaves this room until the other room has all of it.",
      "noteArrival(",
    ]) {
      expect(win).toContain(words);
    }
    // GM only, and it can't be shut while the map is on its way.
    expect(win).toContain("if (!id || !room.isGm) return null;");
    expect(win).toContain("if (!busy) props.onClose();");
    const api = await source("src/client/api.ts");
    expect(api).toContain("`/api/rooms/${from}/move-map`");
  });

  it("puts a crowded row's buttons under the scene's name", async () => {
    const css = await source("src/client/styles.css");
    const rule = (sel: string) => css.slice(css.indexOf(`\n${sel} {`), css.indexOf("}", css.indexOf(`\n${sel} {`)));
    expect(rule(".scene-row")).toContain("flex-wrap: wrap;");
    expect(rule(".scene-info")).toContain("flex: 1 1 64px;");
    expect(rule(".scene-actions")).toContain("margin-left: auto;");
  });
});

describe("the guide", () => {
  const news = GUIDE.find((s) => s.id === "whats-new")!;
  const scenes = GUIDE.find((s) => s.id === "scenes")!;
  const all = (p: { steps: string[]; notes: string[] }) => [...p.steps, ...p.notes].join(" ");

  it("leads What's new with it", () => {
    expect(news.intro).toContain("The latest updates came out on 13 December 2026.");
    expect(news.parts[1].title).toBe("GM: move a map to another room (12 December 2026)");
    const words = all(news.parts[1]);
    for (const w of ["**Move to another room**", "**Room**", "**Move**", "**Leave a copy here**", "**Show to players**", "stats and HP", "Nothing leaves this room until the other room has all of it", "A map players are on doesn't move", "See **Move a map to another room** in **Scenes**."]) {
      expect(words).toContain(w);
    }
  });

  it("says how in Scenes, what goes, what holds it, and how to copy", () => {
    const part = scenes.parts.find((p) => p.title === "Move a map to another room")!;
    expect(scenes.parts.map((p) => p.title).indexOf("Move a map to another room")).toBe(scenes.parts.map((p) => p.title).indexOf("Delete a scene") - 1);
    const words = all(part);
    for (const w of [
      "**Move to another room**",
      "**Room**",
      "**Move**",
      "**Open**",
      "**Close**",
      "**Show to players**",
      "**Update from Dungeon** still works there",
      "what the party has explored",
      "its stats and HP",
      "Characters' tokens and tokens players put down go too",
      "Nothing leaves this room until the other room has all of it",
      "A room's only map can go",
      "**Leave a copy here**",
      "**Copy**",
      "All 3 levels of “Keep”",
      "**Uploaded maps**",
      "**Undo** can't bring it back here",
      "5 ft becomes 1.5 m",
    ]) {
      expect(words).toContain(w);
    }
    // The words the window uses for a map that's held.
    expect(words).toContain("\"Players see\"");
    expect(mapHeld([{ id: "a", name: "Town" }], 2, "a", [])).toMatch(/^Players see /);
  });

  it("points to it from tokens, from moving everyone and from restoring a backup", () => {
    const pointers = GUIDE.flatMap((s) => s.parts.filter((p) => p.title !== "Move a map to another room" && all(p).includes("**Move a map to another room** in **Scenes**")).map((p) => p.title));
    expect(pointers).toEqual(["GM: move a map to another room (12 December 2026)", "GM: move tokens to another room", "Move everyone to another room", "Restore a backup"]);
  });
});
