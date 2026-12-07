// A pose's 3D model, 1 December 2026: one .glb file per pose, added by the character's own player or the GM,
// that stands on their tokens in the 3D view instead of the pose's picture. Held to the budget the
// table agreed (shared/glb.ts): at most 2 MB, 10,000 triangles, one texture of up to 1024 pixels a side
// (or none), so it's drawn in one go, and a real size in metres. The page checks a file before it
// sends it and the Worker again before it keeps it; the 3D view checks it once more, merges its
// parts into one mesh, and keeps the picture until it's ready (and if it can't be). The characters
// and models here are made up.
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUIDE } from "../src/client/guide";
import { poseModelUrl, setPoseModel } from "../src/client/party";
import { loadModels3d, saveModels3d } from "../src/client/map3d";
import { modelPlacing, standeeLook, SQUARES_PER_METRE, type Standee } from "../src/client/room/view3dModel";
import { MODEL_MAX_BYTES, MODEL_MAX_TEXTURE, MODEL_MAX_TRIANGLES, checkModel } from "../src/shared/glb";
import type { Character, CharacterPose } from "../src/shared/characters";
import type { RoomClient } from "../src/client/room/client";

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

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const SHEET = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd";
const LUNGE: CharacterPose = { id: "Lunge001", name: "Lunge", picture: "3f9a1c7e0b2d4f6a" };

// ---------------------------------------------------------------- making .glb files

/** A .glb file: its JSON and binary parts, each padded to four bytes as the format has it. */
function glb(doc: object, bin?: Uint8Array): Uint8Array<ArrayBuffer> {
  const pad = (n: number) => (4 - (n % 4)) % 4;
  const text = new TextEncoder().encode(JSON.stringify(doc));
  const json = new Uint8Array(text.length + pad(text.length)).fill(0x20);
  json.set(text);
  const data = bin ? new Uint8Array(bin.length + pad(bin.length)) : null;
  if (bin && data) data.set(bin);
  const total = 20 + json.length + (data ? 8 + data.length : 0);
  const out = new Uint8Array(total);
  const v = new DataView(out.buffer);
  v.setUint32(0, 0x46546c67, true);
  v.setUint32(4, 2, true);
  v.setUint32(8, total, true);
  v.setUint32(12, json.length, true);
  v.setUint32(16, 0x4e4f534a, true);
  out.set(json, 20);
  if (data) {
    const at = 20 + json.length;
    v.setUint32(at, data.length, true);
    v.setUint32(at + 4, 0x004e4942, true);
    out.set(data, at + 8);
  }
  return out;
}

/** A PNG's first bytes (all a size is read from), for a texture `w` by `h`. */
function pngHead(w: number, h: number): Uint8Array {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, w);
  new DataView(b.buffer).setUint32(20, h);
  return b;
}

/**
 * A box `tall` units high, its two halves in two parts coloured red and blue (two primitives of one
 * mesh), on a node placed as `node` says: a real model three.js can open.
 */
function box(tall = 1.8, node: Record<string, unknown> = {}, extra: Record<string, unknown> = {}): { doc: Record<string, unknown>; bin: Uint8Array } {
  const x = 0.3, z = 0.2;
  const corners = [
    [-x, 0, -z], [x, 0, -z], [x, tall, -z], [-x, tall, -z],
    [-x, 0, z], [x, 0, z], [x, tall, z], [-x, tall, z],
  ];
  const faces = [0, 1, 2, 0, 2, 3, 4, 6, 5, 4, 7, 6, 0, 4, 5, 0, 5, 1, 3, 2, 6, 3, 6, 7, 0, 3, 7, 0, 7, 4, 1, 5, 6, 1, 6, 2];
  const positions = new Float32Array(corners.flat());
  const indices = new Uint16Array(faces);
  const bin = new Uint8Array(positions.byteLength + indices.byteLength);
  bin.set(new Uint8Array(positions.buffer), 0);
  bin.set(new Uint8Array(indices.buffer), positions.byteLength);
  const doc = {
    asset: { version: "2.0" },
    scene: 0,
    scenes: [{ nodes: [0] }],
    nodes: [{ mesh: 0, ...node }],
    meshes: [
      {
        primitives: [
          { attributes: { POSITION: 0 }, indices: 1, material: 0 },
          { attributes: { POSITION: 0 }, indices: 2, material: 1 },
        ],
      },
    ],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [1, 0, 0, 1] } }, { pbrMetallicRoughness: { baseColorFactor: [0, 0, 1, 1] } }],
    accessors: [
      { bufferView: 0, componentType: 5126, count: 8, type: "VEC3", min: [-x, 0, -z], max: [x, tall, z] },
      { bufferView: 1, byteOffset: 0, componentType: 5123, count: 18, type: "SCALAR" },
      { bufferView: 1, byteOffset: 36, componentType: 5123, count: 18, type: "SCALAR" },
    ],
    bufferViews: [
      { buffer: 0, byteOffset: 0, byteLength: positions.byteLength },
      { buffer: 0, byteOffset: positions.byteLength, byteLength: indices.byteLength },
    ],
    buffers: [{ byteLength: bin.byteLength }],
    ...extra,
  };
  return { doc, bin };
}

/** The box with one texture `w` by `h` over the parts listed in `textured` (by primitive). */
function texturedBox(w: number, h: number, textured = [0, 1]): Uint8Array {
  const { doc, bin } = box();
  const image = pngHead(w, h);
  const all = new Uint8Array(bin.length + image.length);
  all.set(bin);
  all.set(image, bin.length);
  const d = doc as { meshes: { primitives: { material: number }[] }[]; materials: unknown[]; bufferViews: unknown[]; buffers: { byteLength: number }[] };
  d.materials.push({ pbrMetallicRoughness: { baseColorTexture: { index: 0 } } });
  for (const i of textured) d.meshes[0].primitives[i].material = 2;
  d.bufferViews.push({ buffer: 0, byteOffset: bin.length, byteLength: image.length });
  d.buffers[0].byteLength = all.length;
  return glb({ ...d, textures: [{ source: 0 }], images: [{ bufferView: 2, mimeType: "image/png" }] }, all);
}

const refusal = (bytes: Uint8Array) => {
  const r = checkModel(bytes);
  return "refusal" in r ? r.refusal : null;
};

// ---------------------------------------------------------------- the budget

describe("a pose's 3D model is held to the budget", () => {
  it("takes a model within it: its triangles, and how tall it stands in metres, through its nodes' placing", () => {
    const { doc, bin } = box();
    expect(checkModel(glb(doc, bin))).toEqual({ triangles: 12, height: expect.closeTo(1.8, 5), textured: false });
    // Made in centimetres and scaled down on its node: 1.8 m.
    const cm = box(180, { scale: [0.01, 0.01, 0.01] });
    expect(checkModel(glb(cm.doc, cm.bin))).toMatchObject({ height: expect.closeTo(1.8, 5) });
    // Lying on its side (turned 90 degrees about x): as tall as it's deep.
    const lying = box(1.8, { rotation: [Math.SQRT1_2, 0, 0, Math.SQRT1_2] });
    expect(checkModel(glb(lying.doc, lying.bin))).toMatchObject({ height: expect.closeTo(0.4, 5) });
    // One texture over the whole model, within the size.
    expect(checkModel(texturedBox(MODEL_MAX_TEXTURE, 512))).toMatchObject({ textured: true });
  });

  it("refuses what isn't a .glb, or is broken, too big, or needs more than the 3D view loads", () => {
    expect(refusal(new TextEncoder().encode('{"asset":{"version":"2.0"}}'))).toMatch(/one \.glb file/);
    const old = glb({ asset: { version: "1.0" } });
    new DataView(old.buffer).setUint32(4, 1, true);
    expect(refusal(old)).toMatch(/version 1/);
    const { doc, bin } = box();
    const good = glb(doc, bin);
    expect(refusal(good.slice(0, good.length - 8))).toMatch(/damaged or cut short/);
    expect(refusal(new Uint8Array(MODEL_MAX_BYTES + 1))).toMatch(/2 MB at most/);
    expect(refusal(glb({ ...doc, extensionsRequired: ["KHR_draco_mesh_compression"], extensionsUsed: ["KHR_draco_mesh_compression"] }, bin))).toMatch(
      /needs Draco compression.*without compression/,
    );
    expect(refusal(glb({ ...doc, buffers: [{ byteLength: bin.length, uri: "box.bin" }] }))).toMatch(/other files beside it/);
    expect(refusal(glb({ ...doc, images: [{ uri: "skin.png" }] }, bin))).toMatch(/other files beside it/);
  });

  it("refuses too many triangles, a texture too big, more than one texture, and lines", () => {
    const { doc, bin } = box();
    const many = structuredClone(doc) as { accessors: { count: number }[] };
    many.accessors[1].count = (MODEL_MAX_TRIANGLES - 5) * 3;
    expect(refusal(glb(many, bin))).toBe("That model has 10,001 triangles: the most is 10,000, so it stays quick on every device. Simplify it (decimate) first.");
    expect(refusal(texturedBox(2048, 2048))).toBe("That model's texture is 2048 × 2048 pixels: the most is 1024 × 1024. Make it smaller.");
    // The texture on half the model, the other half plain: two goes to draw it.
    expect(refusal(texturedBox(512, 512, [0]))).toMatch(/give the whole model one texture \(or none\)/);
    const lines = structuredClone(doc) as { meshes: { primitives: { mode?: number }[] }[] };
    for (const p of lines.meshes[0].primitives) p.mode = 1;
    expect(refusal(glb(lines, bin))).toMatch(/lines or points/);
    expect(refusal(glb({ asset: { version: "2.0" }, nodes: [], scenes: [{ nodes: [] }] }))).toBe("There's no model in that file.");
  });

  it("refuses one made at the wrong size: glTF is in metres", () => {
    const huge = box(180);
    expect(refusal(glb(huge.doc, huge.bin))).toBe("That model stands 180.0 m tall: Table reads models in metres (a person is about 1.8). Scale it to its real size first.");
    const tiny = box(0.018);
    expect(refusal(glb(tiny.doc, tiny.bin))).toMatch(/^That model stands 0\.018 m tall/);
  });
});

// ---------------------------------------------------------------- the Worker

interface DirectoryInside {
  characterPoses(): Record<string, CharacterPose[]>;
  putCharacterPose(sheetId: string, poseId: string, name: string, version: string, at: number): boolean;
  removeCharacterPose(sheetId: string, poseId: string): void;
  setCharacterPoseModel(sheetId: string, poseId: string, model: { version: string; height: number } | null): boolean;
}

/** A Directory over a real SQLite database in memory (node:sqlite), as the Durable Object's; `before` sets up an older one. */
async function directory(before?: (run: (q: string) => void) => void): Promise<DirectoryInside> {
  const { DatabaseSync } = (await import(/* @vite-ignore */ "node:" + "sqlite")) as {
    DatabaseSync: new (path: string) => { prepare(q: string): { all(...b: unknown[]): Record<string, unknown>[] } };
  };
  const db = new DatabaseSync(":memory:");
  before?.((q) => db.prepare(q).all());
  const sql = {
    exec(q: string, ...b: unknown[]) {
      const rows = db.prepare(q).all(...b);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  const { Directory } = (await import(/* @vite-ignore */ "../src/worker/" + "directory")) as { Directory: new (ctx: unknown, env: unknown) => DirectoryInside };
  return new Directory({ storage: { sql }, blockConcurrencyWhile: (f: () => unknown) => f() }, {});
}

describe("the Directory keeps a pose's model", () => {
  it("with its version and height, for that pose only; taken away, the pose and its picture stay", async () => {
    const d = await directory();
    d.putCharacterPose(SHEET, "Lunge001", "Lunge", "v1", 1);
    expect(d.setCharacterPoseModel(SHEET, "Nothere1", { version: "m1", height: 1.8 })).toBe(false);
    expect(d.setCharacterPoseModel(SHEET, "Lunge001", { version: "m1", height: 1.7561 })).toBe(true);
    expect(d.characterPoses()[SHEET]).toEqual([{ id: "Lunge001", name: "Lunge", picture: "v1", model: "m1", modelHeight: 1.76 }]);
    // A new picture for the pose keeps its model.
    d.putCharacterPose(SHEET, "Lunge001", "Lunge", "v2", 2);
    expect(d.characterPoses()[SHEET][0]).toMatchObject({ picture: "v2", model: "m1" });
    expect(d.setCharacterPoseModel(SHEET, "Lunge001", null)).toBe(true);
    expect(d.characterPoses()[SHEET]).toEqual([{ id: "Lunge001", name: "Lunge", picture: "v2" }]);
  });

  it("adds the model's columns to poses kept before there were models", async () => {
    const d = await directory((run) => {
      run(`CREATE TABLE character_poses (sheet_id TEXT NOT NULL, pose_id TEXT NOT NULL, name TEXT NOT NULL, version TEXT NOT NULL, at INTEGER NOT NULL, PRIMARY KEY (sheet_id, pose_id))`);
      run(`INSERT INTO character_poses VALUES ('${SHEET}', 'Lunge001', 'Lunge', 'v1', 1)`);
    });
    expect(d.characterPoses()[SHEET]).toEqual([{ id: "Lunge001", name: "Lunge", picture: "v1" }]);
    expect(d.setCharacterPoseModel(SHEET, "Lunge001", { version: "m1", height: 1.8 })).toBe(true);
    expect(d.characterPoses()[SHEET][0].model).toBe("m1");
  });
});

describe("the Worker's model routes", () => {
  const fs = (async () => (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string })();
  const read = async (p: string) => (await fs).readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

  it("let only the character's own player or the GM give or take a model, checked against the budget before it's kept", async () => {
    const worker = await read("src/worker/index.ts");
    const poses = worker.slice(worker.indexOf("const posesMatch"), worker.indexOf("const poseMatch"));
    const gate = poses.indexOf('if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can add or change a character\'s poses.");');
    const model = poses.indexOf("if (poseId && modelPath) {");
    expect(gate).toBeGreaterThan(0);
    expect(model).toBeGreaterThan(gate);
    const block = poses.slice(model, poses.indexOf('return fail(405, "Method not allowed.");', model));
    expect(block.indexOf("const info = checkModel(body);")).toBeLessThan(block.indexOf("await env.FILES.put(poseModelKey(sheetId, poseId), body"));
    expect(block).toContain('if ("refusal" in info) return fail(');
    expect(block).toContain("if (declared > MODEL_MAX_BYTES) return fail(413,");
    // A model doesn't change any token's picture: none is swapped, but every room's pages hear of it.
    expect(block).not.toContain("followEverywhere");
    expect(block).toContain("rooms.map((r) => env.ROOMS.getByName(r.id).partyChanged()");
  });

  it("serve a model to anyone at one of the GM's tables, kept for good when its address names this version", async () => {
    const worker = await read("src/worker/index.ts");
    const get = worker.slice(worker.indexOf('if (method === "GET" && poseId && modelPath) {'));
    const body = get.slice(0, get.indexOf("\n    }\n"));
    expect(body).toContain('if (!known) return fail(404, "Not found.");');
    expect(body).toContain('"Content-Type": "model/gltf-binary"');
    expect(body).toContain('url.searchParams.get("v") === version ? "private, max-age=31536000, immutable" : "private, max-age=60"');
    // Before the picture's own GET, which would otherwise answer for it.
    expect(worker.indexOf('if (method === "GET" && poseId && modelPath) {')).toBeLessThan(worker.indexOf('if (method === "GET" && poseId) {'));
    // A pose taken away takes its model with it.
    expect(worker).toContain("await env.FILES.delete([poseKey(sheetId, poseId), poseModelKey(sheetId, poseId)]);");
  });

  it("are read by the party as the Directory keeps them", async () => {
    const party = (await import(/* @vite-ignore */ "../src/worker/" + "characters")) as {
      readParty(env: unknown, cache: Cache | null, fetcher: typeof fetch, now?: number): Promise<{ characters: Character[] }>;
    };
    const posed = { ...LUNGE, model: "m1", modelHeight: 1.76 };
    const env = {
      directory: {
        charactersSource: async () => "https://script.google.com/macros/s/AKfycbTESTtestTESTtestTESTtest/exec",
        characterFigures: async () => ({}),
        characterStrMatched: async () => ({}),
        characterPlayers: async () => ({}),
        characterPrayed: async () => ({}),
        characterDice: async () => ({}),
        characterPoses: async () => ({ [SHEET]: [posed] }),
        characterPose: async () => ({ [SHEET]: "Lunge001" }),
      },
      files: { head: async () => null },
    };
    const fetcher = vi.fn(async () => Response.json({ characters: [{ id: SHEET, name: "Testa Brightwood", race: "Human", cls: "Rogue", hp: 20, maxHp: 30, ac: "5", init: 2, attacks: [], url: "https://example.test/sheet" }] }));
    const reply = await party.readParty(env, null, fetcher as unknown as typeof fetch, 1000);
    expect(reply.characters[0].poses).toEqual([posed]);
  });
});

// ---------------------------------------------------------------- the page

describe("the page", () => {
  it("fetches a pose's model from its own address, per version", () => {
    expect(poseModelUrl("AbCdEf123456", { id: SHEET }, LUNGE)).toBeNull();
    expect(poseModelUrl("AbCdEf123456", { id: SHEET }, { ...LUNGE, model: "9c1d2e3f" })).toBe(`/api/characters/${SHEET}/poses/Lunge001/model?room=AbCdEf123456&v=9c1d2e3f`);
  });

  it("says at once what's wrong with a model, sending nothing; a good one goes as their player's", async () => {
    const fetchSpy = vi.fn(async () => Response.json({ ok: true }));
    vi.stubGlobal("fetch", fetchSpy);
    const room = { roomId: "AbCdEf123456", profileInfo: { uid: "user1abcdef" }, refreshParty: vi.fn(async () => undefined) } as unknown as RoomClient;
    const c = { id: SHEET, name: "Testa Brightwood" } as Character;
    const huge = box(180);
    await expect(setPoseModel(room, c, LUNGE, new File([glb(huge.doc, huge.bin)], "lunge.glb"))).rejects.toThrow(/Table reads models in metres/);
    expect(fetchSpy).not.toHaveBeenCalled();
    const { doc, bin } = box();
    await setPoseModel(room, c, LUNGE, new File([glb(doc, bin)], "lunge.glb"));
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    const [url, init] = fetchSpy.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe(`/api/characters/${SHEET}/poses/Lunge001/model?room=AbCdEf123456`);
    expect(init.method).toBe("PUT");
    expect((init.headers as Record<string, string>)["X-Tabletop-User"]).toBe("user1abcdef");
    expect(room.refreshParty).toHaveBeenCalled();
  });

  it("stands characters as models on a device unless it's set to pictures only", () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("localStorage", { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v), removeItem: (k: string) => void kept.delete(k) });
    expect(loadModels3d()).toBe(true);
    saveModels3d(false);
    expect(loadModels3d()).toBe(false);
    saveModels3d(true);
    expect(loadModels3d()).toBe(true);
    expect(kept.size).toBe(0);
  });
});

// ---------------------------------------------------------------- the 3D view

describe("the 3D view", () => {
  const standee = (over: Partial<Standee> = {}): Standee => ({
    id: "t1", x: 0, y: 0, size: 1, picture: null, flip: false, color: "#8e9aaf", label: "Testa", opacity: 1, flat: false, rotation: 0, lifted: false, ...over,
  });

  it("stands a model at its real size whatever the token's size, turned clockwise as the token is", () => {
    expect(SQUARES_PER_METRE).toBeCloseTo(1 / 1.5);
    // 1.8 m is 1.2 squares, as the painted picture's card stands on a one-square token; a mount's
    // two-square token holds a horse model at the horse's own size, not twice it.
    expect(modelPlacing(0).scale * 1.8).toBeCloseTo(1.2);
    expect(modelPlacing(90).turn).toBeCloseTo(-Math.PI / 2);
    // A standing token's turn makes it again only when it stands as a model.
    expect(standeeLook(standee({ rotation: 90 }))).toBe(standeeLook(standee({ rotation: 0 })));
    expect(standeeLook(standee({ rotation: 90, model: "/m?v=1" }))).not.toBe(standeeLook(standee({ rotation: 0, model: "/m?v=1" })));
    expect(standeeLook(standee({ model: "/m?v=1" }))).not.toBe(standeeLook(standee({ model: "/m?v=2" })));
  });

  it("fetches a model, checks it, and makes its parts one mesh with their colours, its feet on the stand", async () => {
    const { doc, bin } = box(1.8, { translation: [0, 0.5, 0] });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(glb(doc, bin))));
    const { loadFigureModel } = await import("../src/client/room/view3dFigureModel");
    const m = await loadFigureModel("/api/characters/x/poses/Lunge001/model?room=r&v=1");
    expect(m.map).toBeNull();
    expect(m.alphaTest).toBe(0);
    // Two parts of 8 corners and 6 triangles each: one mesh of 16 and 12.
    expect(m.geometry.attributes.position!.count).toBe(16);
    expect(m.geometry.index!.count).toBe(36);
    expect(m.geometry.boundingBox!.min.y).toBeCloseTo(0);
    expect(m.geometry.boundingBox!.max.y).toBeCloseTo(1.8);
    // Standing on its own origin.
    expect(m.geometry.boundingBox!.min.x).toBeCloseTo(-0.3);
    const colours = new Set<string>();
    const col = m.geometry.attributes.color!;
    for (let i = 0; i < col.count; i++) colours.add([col.getX(i), col.getY(i), col.getZ(i)].map((n) => n.toFixed(2)).join(","));
    expect([...colours].sort()).toEqual(["0.00,0.00,1.00", "1.00,0.00,0.00"]);
  });

  it("stands a model on its middle when its origin is well off it, and never builds one over the budget", async () => {
    const { doc, bin } = box(1.8, { translation: [5, 0, -3] });
    vi.stubGlobal("fetch", vi.fn(async () => new Response(glb(doc, bin))));
    const { loadFigureModel } = await import("../src/client/room/view3dFigureModel");
    const m = await loadFigureModel("/a");
    expect((m.geometry.boundingBox!.min.x + m.geometry.boundingBox!.max.x) / 2).toBeCloseTo(0);
    expect((m.geometry.boundingBox!.min.z + m.geometry.boundingBox!.max.z) / 2).toBeCloseTo(0);
    const huge = box(180);
    vi.stubGlobal("fetch", vi.fn(async () => new Response(glb(huge.doc, huge.bin))));
    await expect(loadFigureModel("/b")).rejects.toThrow(/metres/);
    vi.stubGlobal("fetch", vi.fn(async () => new Response("", { status: 404 })));
    await expect(loadFigureModel("/c")).rejects.toThrow(/404/);
  });
});

// ---------------------------------------------------------------- the guide

describe("the guide", () => {
  it("leads What's new with models for poses, and says the budget and the device switch in Character sheets", () => {
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.parts[3].title).toBe("Poses in 3D: your character standing as a 3D model (1 December 2026)");
    expect(news.parts[3].notes.join(" ")).toContain("2 MB at most, with up to 10,000 triangles and one texture up to 1024 pixels");
    const part = GUIDE.flatMap((s) => s.parts).find((p) => p.title === "Poses in 3D: a model instead of the picture");
    expect(part).toBeDefined();
    const all = [...part!.steps, ...part!.notes].join(" ");
    expect(all).toContain("**Characters as 3D models**");
    expect(all).toContain("Models are in metres");
    expect(all).toContain("Each device downloads a model once.");
  });
});
