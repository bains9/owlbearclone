// Mounts (1 December 2026): a pose can be two squares ("Mount: 2 squares"), for a character on
// horseback or on another big mount. In it, every one of their tokens, in every room, is two squares
// (Room.followCharacter, from the Worker's followEverywhere, nobody's page needed); out of it, each
// is the size it was again. A token grows and shrinks about its centre and stays on the grid as the
// board snaps a token of its size, so growing and shrinking puts it back where it was. The Worker
// keeps each pose's size and takes only 1 or 2. The characters and players here are made up.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUIDE } from "../src/client/guide";
import { characterAssetName } from "../src/client/party";
import { MOUNT_SIZE, cleanPoseSize, poseResize, poseSize, poseSquares, type Character, type CharacterPose } from "../src/shared/characters";
import { isOnGrid, resizedCenter } from "../src/shared/geometry";
import { inverseOps } from "../src/shared/ops";
import { DEFAULT_GRID, sanitizeItem, sanitizeSet } from "../src/shared/sanitize";
import type { Asset, GridSettings, Item, Scene, TokenItem } from "../src/shared/types";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
}));

const SHEET = "1MountRiderAbCdEfGhIjKlMnOp0123456789ab";
const OTHER_SHEET = "1SomeoneElseEntirely0000000000000000000x";
const WALK: CharacterPose = { id: "Walking1", name: "Walking", picture: "3f9a1c7e0b2d4f6a" };
const RIDE: CharacterPose = { id: "Riding01", name: "Riding the strider", picture: "c41e98d2a7b05f13", size: MOUNT_SIZE };

const rider = (over: Partial<Character> = {}) =>
  ({ id: SHEET, name: "Orrin Vale", race: "Human", culture: "Wyddin", cls: "Fighter", subclass: "", cls2: "", subclass2: "", picture: "9d0e6b5a2c1f8e47", poses: [WALK, RIDE], ...over }) as Character;
const riding = rider({ pose: RIDE.id });
const walking = rider({ pose: WALK.id });

const G = 70;
const grid = (over: Partial<GridSettings> = {}): GridSettings => ({ ...DEFAULT_GRID, size: G, ...over });
/** The middle of square (col, row) on the default grid, where a one- or three-square token sits. */
const middle = (col: number, row: number) => ({ x: (col + 0.5) * G, y: (row + 0.5) * G });

const token = (id: string, over: Partial<TokenItem> = {}): TokenItem => ({
  id,
  kind: "token",
  sceneId: "scene1",
  z: 1,
  owner: "gm",
  ...middle(2, 3),
  size: 1,
  rotation: 0,
  assetId: null,
  color: "#8e9aaf",
  label: "Orrin",
  hidden: false,
  locked: false,
  rings: [],
  character: SHEET,
  ...over,
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

// ---------------------------------------------------------------- the rule

describe("a pose's size", () => {
  it("is 1 square or 2, nothing else", () => {
    expect(cleanPoseSize(1)).toBe(1);
    expect(cleanPoseSize(2)).toBe(2);
    expect(cleanPoseSize("2")).toBe(2);
    expect(cleanPoseSize("1")).toBe(1);
    for (const bad of [0, 3, 1.5, -2, "big", "", null, undefined, true, [2], { size: 2 }]) expect(cleanPoseSize(bad), String(bad)).toBeNull();
  });

  it("is two squares only in a mount pose", () => {
    expect(poseSquares(riding)).toBe(MOUNT_SIZE);
    expect(poseSquares(walking)).toBeNull();
    expect(poseSquares(rider())).toBeNull();
    // The mount pose taken away since: their own size.
    expect(poseSquares(rider({ poses: [WALK], pose: RIDE.id }))).toBeNull();
  });
});

describe("a token in a mount pose", () => {
  it("becomes two squares and keeps the size it was, whatever the GM had made it", () => {
    expect(poseSize({ size: 1 }, MOUNT_SIZE)).toEqual({ size: 2, usualSize: 1 });
    expect(poseSize({ size: 3 }, MOUNT_SIZE)).toEqual({ size: 2, usualSize: 3 });
    expect(poseSize({ size: 0.5 }, MOUNT_SIZE)).toEqual({ size: 2, usualSize: 0.5 });
    // Two squares already: nothing to change or keep.
    expect(poseSize({ size: 2 }, MOUNT_SIZE)).toBeNull();
    // Already grown (another mount pose): nothing.
    expect(poseSize({ size: 2, usualSize: 1 }, MOUNT_SIZE)).toBeNull();
  });

  it("out of it, is the size it was again; one made another size meanwhile keeps that size", () => {
    expect(poseSize({ size: 2, usualSize: 1 }, null)).toEqual({ size: 1, usualSize: null });
    expect(poseSize({ size: 2, usualSize: 3 }, null)).toEqual({ size: 3, usualSize: null });
    expect(poseSize({ size: 4, usualSize: 1 }, null)).toEqual({ size: 4, usualSize: null });
    // Never grown: nothing.
    expect(poseSize({ size: 1 }, null)).toBeNull();
    expect(poseSize({ size: 2, usualSize: null }, null)).toBeNull();
    // The GM shrank it while mounted: it stays as the GM left it while they're mounted.
    expect(poseSize({ size: 1, usualSize: 1 }, MOUNT_SIZE)).toBeNull();
  });
});

describe("growing and shrinking on the grid", () => {
  it("snaps as the board snaps a token of that size, and comes back where it was", () => {
    const g = grid();
    const one = middle(2, 3);
    const two = resizedCenter(one, 1, 2, g, true);
    // A two-square token sits on grid lines, a one-square token in the middle of a square.
    expect(two).toEqual({ x: 3 * G, y: 4 * G });
    expect(isOnGrid(two, 2, g)).toBe(true);
    expect(resizedCenter(two, 2, 1, g, true)).toEqual(one);
    // A three-square token (the GM's) to two and back.
    const three = middle(5, 5);
    const down = resizedCenter(three, 3, 2, g, true);
    expect(isOnGrid(down, 2, g)).toBe(true);
    expect(resizedCenter(down, 2, 3, g, true)).toEqual(three);
    // A grid moved off the map's corner.
    const shifted = grid({ offsetX: 13, offsetY: -21 });
    const p = { x: 13 + 4.5 * G, y: -21 + 1.5 * G };
    const q = resizedCenter(p, 1, 2, shifted, true);
    expect(isOnGrid(q, 2, shifted)).toBe(true);
    expect(resizedCenter(q, 2, 1, shifted, true)).toEqual(p);
  });

  it("keeps the centre of a token put down off the grid, or on a scene that doesn't snap", () => {
    const g = grid();
    expect(resizedCenter({ x: 173, y: 222 }, 1, 2, g, true)).toEqual({ x: 173, y: 222 });
    expect(resizedCenter(middle(2, 3), 1, 2, g, false)).toEqual(middle(2, 3));
    expect(resizedCenter(middle(2, 3), 1, 2, grid({ snap: false }), grid({ snap: false }).snap)).toEqual(middle(2, 3));
  });

  it("stays in its hex on a hex grid", () => {
    for (const type of ["hex-pointy", "hex-flat"] as const) {
      const h = grid({ type });
      const centre = resizedCenter({ x: 300, y: 300 }, 1, 1, h, true);
      // Not in a hex's centre to begin with: left alone.
      if (!isOnGrid({ x: 300, y: 300 }, 1, h)) expect(centre).toEqual({ x: 300, y: 300 });
      const inHex = resizedCenter(resizedCenter({ x: 0, y: 0 }, 1, 1, h, true), 1, 2, h, true);
      expect(isOnGrid(inHex, 2, h)).toBe(true);
      expect(resizedCenter(inHex, 2, 1, h, true)).toEqual(inHex);
    }
  });

  it("moves the token only when its size changes", () => {
    const g = grid();
    expect(poseResize(token("t1"), MOUNT_SIZE, g, true)).toEqual({ size: 2, usualSize: 1, x: 3 * G, y: 4 * G });
    expect(poseResize(token("t1", { x: 3 * G, y: 4 * G, size: 2, usualSize: 1 }), null, g, true)).toEqual({ size: 1, usualSize: null, ...middle(2, 3) });
    // Made another size meanwhile: only what's kept goes, and it stays where it is.
    expect(poseResize(token("t1", { x: 400, y: 400, size: 4, usualSize: 1 }), null, g, true)).toEqual({ size: 4, usualSize: null, x: 400, y: 400 });
    expect(poseResize(token("t1"), null, g, true)).toBeNull();
  });
});

describe("a token's kept size on the way to and from the Room", () => {
  it("is kept with the token, and is a size a token can be", () => {
    const raw = { ...token("t1"), size: 2, usualSize: 1 };
    expect((sanitizeItem(raw, "gm") as TokenItem).usualSize).toBe(1);
    expect(sanitizeItem({ ...raw, usualSize: null }, "gm")).not.toHaveProperty("usualSize");
    expect(sanitizeItem({ ...raw, usualSize: "big" }, "gm")).not.toHaveProperty("usualSize");
    const t = token("t1");
    expect(sanitizeSet(t, { usualSize: null })).toEqual({ usualSize: null });
    expect(sanitizeSet(t, { usualSize: 3, size: 2, x: 210, y: 280 })).toEqual({ usualSize: 3, size: 2, x: 210, y: 280 });
    expect(sanitizeSet(t, { usualSize: "3" })).toBeNull();
    // Undoing a change to it on a token without one gives none back.
    expect(inverseOps({ t1: t }, { patch: [{ id: "t1", set: { usualSize: 1, size: 2 } }] })).toEqual({ patch: [{ id: "t1", set: { usualSize: null, size: 1 } }] });
  });
});

// ---------------------------------------------------------------- the Directory

interface DirectoryInside {
  addRoom(id: string, name: string, createdAt: number): void;
  setCharactersSource(source: string | null): void;
  setCharacterPlayer(userId: string, sheetId: string | null, name: string): void;
  characterPoses(): Record<string, CharacterPose[]>;
  characterPose(): Record<string, string>;
  putCharacterPose(sheetId: string, poseId: string, name: string, version: string, at: number, size?: number): boolean;
  setCharacterPoseSize(sheetId: string, poseId: string, size: number): boolean;
  setCharacterPose(sheetId: string, poseId: string | null): boolean;
}

type Db = { prepare(q: string): { all(...b: unknown[]): Record<string, unknown>[] } };

async function aDatabase(): Promise<Db> {
  const { DatabaseSync } = (await import(/* @vite-ignore */ "node:" + "sqlite")) as { DatabaseSync: new (path: string) => Db };
  return new DatabaseSync(":memory:");
}

async function aDirectory(db?: Db): Promise<DirectoryInside> {
  const base = db ?? (await aDatabase());
  const sql = {
    exec(q: string, ...b: unknown[]) {
      const rows = base.prepare(q).all(...b);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  const { Directory } = (await import(/* @vite-ignore */ "../src/worker/" + "directory")) as { Directory: new (ctx: unknown, env: unknown) => DirectoryInside };
  return new Directory({ storage: { sql }, blockConcurrencyWhile: (f: () => unknown) => f() }, {});
}

describe("the Directory keeps each pose's size", () => {
  it("1 unless it's a mount; a new picture keeps it; it's changed both ways", async () => {
    const d = await aDirectory();
    expect(d.putCharacterPose(SHEET, "Walking1", "Walking", "v1", 1)).toBe(true);
    expect(d.putCharacterPose(SHEET, "Riding01", "Riding", "v1", 2, MOUNT_SIZE)).toBe(true);
    expect(d.characterPoses()[SHEET]).toEqual([
      { id: "Walking1", name: "Walking", picture: "v1" },
      { id: "Riding01", name: "Riding", picture: "v1", size: 2 },
    ]);
    // A new picture for the mount: still a mount.
    expect(d.putCharacterPose(SHEET, "Riding01", "Riding", "v2", 3)).toBe(true);
    expect(d.characterPoses()[SHEET][1]).toEqual({ id: "Riding01", name: "Riding", picture: "v2", size: 2 });
    expect(d.setCharacterPoseSize(SHEET, "Walking1", MOUNT_SIZE)).toBe(true);
    expect(d.setCharacterPoseSize(SHEET, "Riding01", 1)).toBe(true);
    expect(d.characterPoses()[SHEET].map((p) => p.size)).toEqual([2, undefined]);
    expect(d.setCharacterPoseSize(SHEET, "Nothere1", MOUNT_SIZE)).toBe(false);
  });

  it("gives poses kept before there were mounts a size of 1", async () => {
    const db = await aDatabase();
    db.prepare(
      `CREATE TABLE character_poses (sheet_id TEXT NOT NULL, pose_id TEXT NOT NULL, name TEXT NOT NULL, version TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (sheet_id, pose_id))`,
    ).all();
    db.prepare(`INSERT INTO character_poses (sheet_id, pose_id, name, version, at) VALUES (?, ?, ?, ?, ?)`).all(SHEET, "Walking1", "Walking", "v1", 1);
    const d = await aDirectory(db);
    expect(d.characterPoses()[SHEET]).toEqual([{ id: "Walking1", name: "Walking", picture: "v1" }]);
    expect(d.setCharacterPoseSize(SHEET, "Walking1", MOUNT_SIZE)).toBe(true);
    expect(d.characterPoses()[SHEET][0].size).toBe(2);
    // Made again (the next start): the column is there already.
    expect((await aDirectory(db)).characterPoses()[SHEET][0].size).toBe(2);
  });
});

// ---------------------------------------------------------------- the Worker's routes

describe("the Worker", () => {
  const ROOMS = ["RoomAAAAAAA1", "RoomBBBBBBB2"];
  const PLAYER = "player1abcdef";
  const SCRIPT = "https://script.google.com/macros/s/AKfycbTESTtestTESTtestTESTtest/exec";
  let directory: DirectoryInside;
  /** What each room was asked: "<room> <squares>" for every followCharacter. */
  let followed: string[];
  let ask: (method: string, path: string, body?: { json: unknown } | { picture: Uint8Array }) => Promise<{ status: number; data: { poses?: CharacterPose[]; error?: string } | null }>;

  const png = () => {
    const b = new Uint8Array(64);
    b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 6, 0x22, 0, 0, 4, 0]);
    return b;
  };
  const poses = (room = ROOMS[0]) => `/api/characters/${SHEET}/poses?room=${room}`;
  const pose = (id: string) => `/api/characters/${SHEET}/poses/${id}?room=${ROOMS[0]}`;

  beforeEach(async () => {
    directory = await aDirectory();
    ROOMS.forEach((id, n) => directory.addRoom(id, `Room ${n}`, n));
    directory.setCharactersSource(SCRIPT);
    directory.setCharacterPlayer(PLAYER, SHEET, "Ash");
    followed = [];
    const raw = { id: SHEET, name: "Orrin Vale", race: "Human", cls: "Fighter", hp: 20, maxHp: 30, ac: "5", init: 2, attacks: [], url: "https://example.test/sheet" };
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => Response.json({ version: 11, characters: [raw] })),
    );
    const kept = new Map<string, Response>();
    vi.stubGlobal("caches", {
      default: {
        match: async (r: Request) => kept.get(r.url)?.clone(),
        put: async (r: Request, res: Response) => void kept.set(r.url, res),
        delete: async (r: Request) => kept.delete(typeof r === "string" ? r : r.url),
      },
    });
    const files = new Map<string, Uint8Array>();
    let version = 0;
    const env = {
      GM_PASSWORD: `local-test-${crypto.randomUUID()}`,
      DIRECTORY: { getByName: () => directory },
      FILES: {
        get: async (key: string) => (files.has(key) ? { body: files.get(key), httpMetadata: { contentType: "image/png" }, httpEtag: '"e"' } : null),
        head: async () => null,
        put: async (key: string, value: ArrayBuffer) => {
          files.set(key, new Uint8Array(value));
          return { httpEtag: `"version${++version}abcdef"` };
        },
        delete: async (key: string) => void files.delete(key),
      },
      ROOMS: {
        getByName: (room: string) => ({
          followCharacter: async (_sheet: string, _want: unknown, squares: number | null) => {
            followed.push(`${room} ${squares}`);
            return 1;
          },
          partyChanged: async () => undefined,
        }),
      },
    };
    const worker = ((await import(/* @vite-ignore */ "../src/worker/" + "index")) as { default: { fetch(r: Request, env: unknown): Promise<Response> } }).default;
    ask = async (method, path, body) => {
      const headers: Record<string, string> = { "X-Tabletop-User": PLAYER };
      let payload: BodyInit | undefined;
      if (body && "json" in body) {
        headers["Content-Type"] = "application/json";
        payload = JSON.stringify(body.json);
      } else if (body) {
        headers["Content-Type"] = "image/png";
        payload = body.picture as Uint8Array<ArrayBuffer>;
      }
      const res = await worker.fetch(new Request(`http://localhost${path}`, { method, headers, body: payload }), env);
      return { status: res.status, data: (await res.json().catch(() => null)) as { poses?: CharacterPose[]; error?: string } | null };
    };
  });

  it("adds a pose as a mount, or not, and refuses any other size", async () => {
    expect((await ask("POST", `${poses()}&name=Walking`, { picture: png() })).status).toBe(200);
    const added = await ask("POST", `${poses()}&name=Riding&size=2`, { picture: png() });
    expect(added.status).toBe(200);
    expect(added.data?.poses?.map((p) => [p.name, p.size])).toEqual([
      ["Walking", undefined],
      ["Riding", 2],
    ]);
    for (const size of ["3", "0", "1.5", "big", ""]) {
      const refused = await ask("POST", `${poses()}&name=Huge&size=${size}`, { picture: png() });
      expect(refused.status, size).toBe(400);
      expect(refused.data?.error).toBe("A pose is 1 square or 2 (a mount).");
    }
    expect(directory.characterPoses()[SHEET]).toHaveLength(2);
  });

  it("changes a pose's size, its name, or both, and only to 1 or 2", async () => {
    await ask("POST", `${poses()}&name=Riding`, { picture: png() });
    const [p] = directory.characterPoses()[SHEET];
    expect((await ask("PUT", pose(p.id), { json: { size: 2 } })).data?.poses?.[0]).toMatchObject({ name: "Riding", size: 2 });
    expect((await ask("PUT", pose(p.id), { json: { name: "Riding the strider", size: 1 } })).data?.poses?.[0]).toEqual({ id: p.id, name: "Riding the strider", picture: p.picture });
    for (const size of [3, 0, 1.5, "big", null, true]) {
      const refused = await ask("PUT", pose(p.id), { json: { size } });
      expect(refused.status, String(size)).toBe(400);
    }
    expect((await ask("PUT", pose(p.id), { json: {} })).status).toBe(400);
    expect((await ask("PUT", pose("Nothere1"), { json: { size: 2 } })).status).toBe(404);
    // A new picture for it keeps its size.
    await ask("PUT", pose(p.id), { json: { size: 2 } });
    expect((await ask("PUT", pose(p.id), { picture: png() })).data?.poses?.[0].size).toBe(2);
    expect(directory.characterPoses()[SHEET][0].size).toBe(2);
  });

  it("makes their tokens two squares in every room when they pick a mount, and their own size back at Usual", async () => {
    await ask("POST", `${poses()}&name=Riding&size=2`, { picture: png() });
    await ask("POST", `${poses()}&name=Walking`, { picture: png() });
    const [ride, walk] = directory.characterPoses()[SHEET];
    followed = [];
    const pick = (id: string | null) => ask("PUT", `/api/characters/${SHEET}/pose?room=${ROOMS[0]}`, { json: { pose: id } });
    expect((await pick(ride.id)).status).toBe(200);
    expect(followed.sort()).toEqual(ROOMS.map((r) => `${r} 2`));
    followed = [];
    await pick(walk.id);
    expect(followed.sort()).toEqual(ROOMS.map((r) => `${r} null`));
    followed = [];
    await pick(ride.id);
    await pick(null);
    expect(followed.slice(2).sort()).toEqual(ROOMS.map((r) => `${r} null`));
    // Making the pose they're in a mount (or not) changes their tokens too.
    await pick(ride.id);
    followed = [];
    await ask("PUT", pose(ride.id), { json: { size: 1 } });
    expect(followed.sort()).toEqual(ROOMS.map((r) => `${r} null`));
  });
});

// ---------------------------------------------------------------- every room at once

interface RoomInside {
  create(id: string, name: string): unknown;
  items: Map<string, Item>;
  scenes: Map<string, Scene>;
  assets: Map<string, Asset>;
  saveAsset(a: Asset): void;
  followCharacter(sheetId: string, want: { name: string; source: string | null } | { figure: string }, squares?: number | null): Promise<number>;
}

describe("a Room makes a mounted character's tokens two squares, by itself", () => {
  async function aRoom(id: string, files: Map<string, { data: ArrayBuffer; type: string }>) {
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
    const db = await aDatabase();
    const sql = {
      exec(q: string, ...b: unknown[]) {
        const rows = db.prepare(q).all(...b);
        return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
      },
    };
    const sent: { to: string; msg: Record<string, unknown> }[] = [];
    const sock = (connId: string, userId: string, role: string) => {
      const c = { connId, userId, name: role, color: "#888888", role, sid: `s-${connId}`, v: 12 };
      return { send: (m: string) => void sent.push({ to: role, msg: JSON.parse(m) }), deserializeAttachment: () => c, serializeAttachment: () => undefined, close: () => undefined };
    };
    const sockets = [sock("c-gm", "@gm", "gm"), sock("c-pl", "player000000001", "player")];
    const ctx = {
      storage: { sql, transactionSync: (f: () => unknown) => f(), deleteAll: async () => undefined },
      blockConcurrencyWhile: (f: () => unknown) => f(),
      getWebSockets: () => sockets,
      setWebSocketAutoResponse: () => undefined,
    };
    const bucket = {
      async get(key: string) {
        const f = files.get(key);
        return f ? { arrayBuffer: async () => f.data, httpMetadata: { contentType: f.type } } : null;
      },
      async put(key: string, value: ArrayBuffer, opts: { httpMetadata?: { contentType?: string } }) {
        files.set(key, { data: value, type: opts.httpMetadata?.contentType ?? "" });
      },
      async delete(key: string) {
        files.delete(key);
      },
    };
    const { Room } = (await import(/* @vite-ignore */ "../src/worker/" + "room")) as { Room: new (c: unknown, e: unknown) => RoomInside };
    const room = new Room(ctx, { FILES: bucket, DIRECTORY: { getByName: () => ({ touchRoom: async () => undefined, gmDice: () => null, characterDice: () => null }) } });
    room.create(id, "Room");
    const scene = [...room.scenes.values()][0];
    return { room, sent, scene };
  }

  const pic = (id: string, name: string): Asset => ({ id, name, kind: "token", width: 785, height: 1024, mime: "image/png", bytes: 100, owner: "@gm", createdAt: 1 });
  const usual = pic("usualpicture0001", characterAssetName(rider()));
  const ridingWant = { name: characterAssetName(riding), source: `characters/${SHEET}/poses/${RIDE.id}` };
  const usualWant = { name: characterAssetName(rider()), source: `characters/${SHEET}` };
  const at = (r: RoomInside, id: string) => r.items.get(id) as TokenItem;
  const upserts = (sent: { to: string; msg: Record<string, unknown> }[], to: string) =>
    sent.filter((m) => m.to === to && m.msg.t === "items").flatMap((m) => (m.msg.upsert as TokenItem[]) ?? []);

  async function twoRooms() {
    const files = new Map<string, { data: ArrayBuffer; type: string }>();
    const png = new Uint8Array(64);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 6, 0x22, 0, 0, 4, 0]);
    files.set(ridingWant.source, { data: png.buffer, type: "image/png" });
    const a = await aRoom("RoomAAAAAAA1", files);
    const b = await aRoom("RoomBBBBBBB2", files);
    for (const r of [a, b]) {
      r.room.saveAsset(usual);
      r.room.assets.set(usual.id, usual);
    }
    const put = (r: { room: RoomInside; scene: Scene }, id: string, over: Partial<TokenItem> = {}) =>
      r.room.items.set(id, token(id, { sceneId: r.scene.id, assetId: usual.id, ...over }));
    put(a, "t1", { rotation: 90, rings: ["#ff0000"] });
    // The GM had made this one three squares.
    put(b, "t2", { ...middle(6, 6), size: 3 });
    put(b, "t3", { ...middle(9, 2), hidden: true });
    put(b, "o1", { character: OTHER_SHEET });
    // Put down off the grid (Alt held).
    put(b, "t4", { x: 501, y: 333 });
    return { a, b, files };
  }

  it("grows them in every room, about their centre onto the grid, keeping the size each was", async () => {
    const { a, b } = await twoRooms();
    a.sent.length = 0;
    b.sent.length = 0;
    expect(await a.room.followCharacter(SHEET, ridingWant, MOUNT_SIZE)).toBe(1);
    expect(await b.room.followCharacter(SHEET, ridingWant, MOUNT_SIZE)).toBe(3);
    const mount = [...a.room.assets.values()].find((x) => x.name === ridingWant.name)!;
    expect(at(a.room, "t1")).toMatchObject({ size: 2, usualSize: 1, x: 3 * G, y: 4 * G, rotation: 90, rings: ["#ff0000"], assetId: mount.id });
    const t2 = at(b.room, "t2");
    expect(t2).toMatchObject({ size: 2, usualSize: 3 });
    expect(isOnGrid(t2, 2, b.scene.grid)).toBe(true);
    expect(at(b.room, "t3")).toMatchObject({ size: 2, usualSize: 1, x: 10 * G, y: 3 * G, hidden: true });
    expect(at(b.room, "t4")).toMatchObject({ size: 2, usualSize: 1, x: 501, y: 333 });
    // Someone else's token stays as it is.
    expect(at(b.room, "o1")).toMatchObject({ size: 1, x: middle(2, 3).x });
    expect(at(b.room, "o1")).not.toHaveProperty("usualSize");
    // The GM hears every one; a player only those they can see, never the hidden one.
    expect(upserts(b.sent, "gm").map((t) => t.id).sort()).toEqual(["t2", "t3", "t4"]);
    expect(upserts(b.sent, "player").map((t) => t.id).sort()).toEqual(["t2", "t4"]);
    expect(upserts(b.sent, "player").every((t) => t.size === 2)).toBe(true);
    // Again (another mount pose, or the same): nothing more.
    expect(await b.room.followCharacter(SHEET, ridingWant, MOUNT_SIZE)).toBe(0);
  });

  it("puts each back to the size it was, where it was, at Usual", async () => {
    const { a, b } = await twoRooms();
    const before = new Map([...b.room.items].map(([id, t]) => [id, { ...t }]));
    await a.room.followCharacter(SHEET, ridingWant, MOUNT_SIZE);
    await b.room.followCharacter(SHEET, ridingWant, MOUNT_SIZE);
    b.sent.length = 0;
    expect(await a.room.followCharacter(SHEET, usualWant, null)).toBe(1);
    expect(await b.room.followCharacter(SHEET, usualWant, null)).toBe(3);
    expect(at(a.room, "t1")).toMatchObject({ size: 1, ...middle(2, 3), assetId: usual.id });
    for (const id of ["t2", "t3", "t4", "o1"]) {
      const t = at(b.room, id);
      expect(t, id).toEqual(before.get(id));
      expect(t, id).not.toHaveProperty("usualSize");
    }
    expect(upserts(b.sent, "player").map((t) => t.id).sort()).toEqual(["t2", "t4"]);
    expect(await b.room.followCharacter(SHEET, usualWant, null)).toBe(0);
  });

  it("keeps a size the GM gave a mounted token, and changes size even when the picture can't be had", async () => {
    const { b, files } = await twoRooms();
    await b.room.followCharacter(SHEET, ridingWant, MOUNT_SIZE);
    // The GM makes the mounted token four squares: back at Usual it stays four.
    b.room.items.set("t3", { ...at(b.room, "t3"), size: 4 });
    await b.room.followCharacter(SHEET, usualWant, null);
    expect(at(b.room, "t3")).toMatchObject({ size: 4, x: 10 * G, y: 3 * G });
    expect(at(b.room, "t3")).not.toHaveProperty("usualSize");
    // A mount whose picture is gone from R2: the tokens are two squares all the same.
    files.delete(ridingWant.source);
    const c = await aRoom("RoomCCCCCCC3", files);
    c.room.items.set("t9", token("t9", { sceneId: c.scene.id, assetId: null }));
    expect(await c.room.followCharacter(SHEET, ridingWant, MOUNT_SIZE)).toBe(1);
    expect(at(c.room, "t9")).toMatchObject({ size: 2, usualSize: 1, assetId: null });
  });
});

// ---------------------------------------------------------------- the guide

describe("the guide", () => {
  it("leads What's new with mounts", () => {
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.intro).toContain("The latest updates came out on 12 December 2026.");
    expect(news.parts[5].title).toBe("Mounts: a pose two squares wide, on horseback or another big mount (1 December 2026)");
    const all = [...news.parts[5].steps, ...news.parts[5].notes].join(" ");
    expect(all).toContain("tick **Mount: 2 squares**");
    expect(all).toContain("back to the size it was, where it was");
    expect(all).toContain("A mount's picture: twice as wide");
  });

  it("says how to make a pose a mount, and how to frame a mount's picture", () => {
    const sheets = GUIDE.flatMap((s) => s.parts).find((p) => p.title.startsWith("Poses: pictures of your character"));
    expect(sheets).toBeDefined();
    const all = [...sheets!.steps, ...sheets!.notes].join(" ");
    expect(all).toContain("tick **Mount: 2 squares** under its name");
    expect(all).toContain("A mount's picture: twice as wide.");
    expect(all).toContain("at the same scale with the feet on its bottom edge");
    expect(all).toContain("keeps the GM's size when you get down");
  });
});
