// A character's poses, 1 December 2026: pictures of them in other poses (lunging, crouching, on
// horseback...) that their own player or the GM adds, kept for every room; that player or the GM picks
// the one they're in, on their card (test/gmPoses.test.ts has who may), and their tokens show it in
// every room at once: each Room swaps their tokens' picture itself (Room.followCharacter), named as
// the pages name it (shared wantedPicture, client characterAssetName), so the GM's page
// (followPictures) agrees and doesn't swap them back. The tokens keep their place in initiative,
// their spells and their rings. The characters are made up.
import { describe, expect, it, vi } from "vitest";
import { GUIDE } from "../src/client/guide";
import { characterAssetName, poseNameFromFile, posePictureUrl, stalePictures } from "../src/client/party";
import { MAX_POSES, POSE_ID, cleanPoseName, poseOf, wantedPicture, type Character, type CharacterPose } from "../src/shared/characters";
import { isCharacterPicture } from "../src/shared/library";
import { imageSize } from "../src/shared/imageSize";
import type { Asset, TokenItem } from "../src/shared/types";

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

const SHEET = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd";
const LUNGE: CharacterPose = { id: "Lunge001", name: "Lunge", picture: "3f9a1c7e0b2d4f6a" };
const HORSE: CharacterPose = { id: "Horse001", name: "On horseback", picture: "c41e98d2a7b05f13" };

const who = (over: Partial<Character> = {}) =>
  ({ id: SHEET, name: "Testa Brightwood", race: "Human", culture: "Wyddin", cls: "Rogue", subclass: "", cls2: "", subclass2: "", picture: "9d0e6b5a2c1f8e47", ...over }) as Character;
const asset = (id: string, name: string): Asset => ({ id, name, kind: "token", width: 785, height: 1024, mime: "image/png", bytes: 1000, owner: "gm", createdAt: 1 });
const token = (id: string, assetId: string): TokenItem =>
  ({ id, kind: "token", sceneId: "scene1", z: 1, owner: "gm", x: 0, y: 0, size: 1, rotation: 0, assetId, color: "#8e9aaf", label: "Testa", character: SHEET }) as TokenItem;

describe("a character's pose", () => {
  it("is one of their poses, or nothing (their usual picture)", () => {
    expect(poseOf(who())).toBeNull();
    expect(poseOf(who({ poses: [LUNGE, HORSE], pose: "Horse001" }))).toEqual(HORSE);
    // A pose the GM took away since: their usual picture.
    expect(poseOf(who({ poses: [LUNGE], pose: "Horse001" }))).toBeNull();
    expect(POSE_ID.test("Lunge001")).toBe(true);
    expect(POSE_ID.test("../x/yyy")).toBe(false);
  });

  it("names the token picture per pose and per version, so tokens follow a pose and a new picture for it", () => {
    const usual = characterAssetName(who({ poses: [LUNGE, HORSE] }));
    const lunge = characterAssetName(who({ poses: [LUNGE, HORSE], pose: "Lunge001" }));
    const horse = characterAssetName(who({ poses: [LUNGE, HORSE], pose: "Horse001" }));
    expect(usual).toBe("Testa Brightwood · picture 9d0e6b5a");
    expect(lunge).toBe("Testa Brightwood · pose Lunge001 3f9a1c7e");
    expect(new Set([usual, lunge, horse]).size).toBe(3);
    expect(characterAssetName(who({ poses: [{ ...LUNGE, picture: "b72f0a9c13e6d548" }], pose: "Lunge001" }))).not.toBe(lunge);
  });

  it("makes their tokens stale for the GM's page until they show it, and back again", () => {
    const assets = { a1: asset("a1", "Testa Brightwood · picture 9d0e6b5a"), a2: asset("a2", "Testa Brightwood · pose Lunge001 3f9a1c7e") };
    const items = { t1: token("t1", "a1") };
    expect(stalePictures(items, assets, [who({ poses: [LUNGE] })]).size).toBe(0);
    expect(stalePictures(items, assets, [who({ poses: [LUNGE], pose: "Lunge001" })])).toEqual(new Map([[SHEET, ["t1"]]]));
    expect(stalePictures({ t1: token("t1", "a2") }, assets, [who({ poses: [LUNGE], pose: "Lunge001" })]).size).toBe(0);
    // Back to Usual: the token in the pose is stale again.
    expect(stalePictures({ t1: token("t1", "a2") }, assets, [who({ poses: [LUNGE] })])).toEqual(new Map([[SHEET, ["t1"]]]));
  });

  it("is fetched from its own address, per version", () => {
    expect(posePictureUrl("AbCdEf123456", who(), LUNGE)).toBe(`/api/characters/${SHEET}/poses/Lunge001?room=AbCdEf123456&v=3f9a1c7e0b2d4f6a`);
  });

  it("takes its name from the picture's file, and a name the GM types is one tidy line", () => {
    expect(poseNameFromFile("rogue-lunge.png")).toBe("Rogue lunge");
    expect(poseNameFromFile("on_horseback.webp")).toBe("On horseback");
    expect(poseNameFromFile(".png")).toBe("Pose");
    expect(cleanPoseName("  Hide\n in  the dark ")).toBe("Hide in the dark");
    expect(cleanPoseName("   ")).toBeNull();
    expect(cleanPoseName(7)).toBeNull();
    expect(cleanPoseName("x".repeat(60))).toHaveLength(40);
  });
});

// ---------------------------------------------------------------- the Worker

interface DirectoryInside {
  characterPoses(): Record<string, CharacterPose[]>;
  characterPose(): Record<string, string>;
  putCharacterPose(sheetId: string, poseId: string, name: string, version: string, at: number): boolean;
  renameCharacterPose(sheetId: string, poseId: string, name: string): boolean;
  removeCharacterPose(sheetId: string, poseId: string): void;
  setCharacterPose(sheetId: string, poseId: string | null): boolean;
}

/** A Directory over a real SQLite database in memory (node:sqlite), as the Durable Object's. */
async function directory(): Promise<DirectoryInside> {
  const { DatabaseSync } = (await import(/* @vite-ignore */ "node:" + "sqlite")) as {
    DatabaseSync: new (path: string) => { prepare(q: string): { all(...b: unknown[]): Record<string, unknown>[] } };
  };
  const db = new DatabaseSync(":memory:");
  const sql = {
    exec(q: string, ...b: unknown[]) {
      const rows = db.prepare(q).all(...b);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  const { Directory } = (await import(/* @vite-ignore */ "../src/worker/" + "directory")) as { Directory: new (ctx: unknown, env: unknown) => DirectoryInside };
  return new Directory({ storage: { sql }, blockConcurrencyWhile: (f: () => unknown) => f() }, {});
}

describe("the Directory keeps the poses", () => {
  it("in the order they were added, a new picture for one in its place, up to MAX_POSES", async () => {
    const d = await directory();
    expect(d.putCharacterPose(SHEET, "Lunge001", "Lunge", "v1", 1)).toBe(true);
    expect(d.putCharacterPose(SHEET, "Horse001", "On horseback", "v1", 2)).toBe(true);
    expect(d.putCharacterPose(SHEET, "Lunge001", "Lunge", "v2", 3)).toBe(true);
    expect(d.characterPoses()[SHEET]).toEqual([
      { id: "Lunge001", name: "Lunge", picture: "v2" },
      { id: "Horse001", name: "On horseback", picture: "v1" },
    ]);
    for (let i = 2; i < MAX_POSES; i++) expect(d.putCharacterPose(SHEET, `Pose${String(i).padStart(4, "0")}`, `P${i}`, "v", 10 + i)).toBe(true);
    expect(d.putCharacterPose(SHEET, "OneMore1", "One more", "v", 99)).toBe(false);
    expect(d.characterPoses()[SHEET]).toHaveLength(MAX_POSES);
  });

  it("puts a character in one of theirs only, renames, and a pose taken away takes them out of it", async () => {
    const d = await directory();
    d.putCharacterPose(SHEET, "Lunge001", "Lunge", "v1", 1);
    expect(d.setCharacterPose(SHEET, "Nothere1")).toBe(false);
    expect(d.characterPose()).toEqual({});
    expect(d.setCharacterPose(SHEET, "Lunge001")).toBe(true);
    expect(d.characterPose()).toEqual({ [SHEET]: "Lunge001" });
    expect(d.renameCharacterPose(SHEET, "Lunge001", "Rapier lunge")).toBe(true);
    expect(d.renameCharacterPose(SHEET, "Nothere1", "x")).toBe(false);
    expect(d.characterPoses()[SHEET][0].name).toBe("Rapier lunge");
    d.removeCharacterPose(SHEET, "Lunge001");
    expect(d.characterPoses()[SHEET]).toBeUndefined();
    expect(d.characterPose()).toEqual({});
    expect(d.setCharacterPose(SHEET, null)).toBe(true);
  });
});

describe("the Worker's reading of the party", () => {
  it("gives each character their poses and the one they're in, never one the sheet names", async () => {
    const party = (await import(/* @vite-ignore */ "../src/worker/" + "characters")) as {
      readParty(env: unknown, cache: Cache | null, fetcher: typeof fetch, now?: number): Promise<{ characters: Character[] }>;
    };
    const raw = { id: SHEET, name: "Testa Brightwood", race: "Human", cls: "Rogue", hp: 20, maxHp: 30, ac: "5", init: 2, attacks: [], url: "https://example.test/sheet" };
    const env = (poses: Record<string, CharacterPose[]>, pose: Record<string, string>) => ({
      directory: {
        charactersSource: async () => "https://script.google.com/macros/s/AKfycbTESTtestTESTtestTESTtest/exec",
        characterFigures: async () => ({}),
        characterStrMatched: async () => ({}),
        characterPlayers: async () => ({}),
        characterPrayed: async () => ({}),
        characterDice: async () => ({}),
        characterPoses: async () => poses,
        characterPose: async () => pose,
      },
      files: { head: async () => null },
    });
    const fetcher = vi.fn(async () => Response.json({ characters: [{ ...raw, poses: [HORSE], pose: "Horse001" }] }));
    const none = await party.readParty(env({}, {}), null, fetcher as unknown as typeof fetch, 1000);
    expect(none.characters[0].poses).toBeUndefined();
    expect(none.characters[0].pose).toBeUndefined();
    const posed = await party.readParty(env({ [SHEET]: [LUNGE, HORSE] }, { [SHEET]: "Lunge001" }), null, fetcher as unknown as typeof fetch, 2000);
    expect(posed.characters[0].poses).toEqual([LUNGE, HORSE]);
    expect(posed.characters[0].pose).toBe("Lunge001");
    // A pose that's gone: their usual picture.
    const gone = await party.readParty(env({ [SHEET]: [HORSE] }, { [SHEET]: "Lunge001" }), null, fetcher as unknown as typeof fetch, 3000);
    expect(gone.characters[0].pose).toBeUndefined();
  });
});

describe("the guide", () => {
  it("has poses in What's new, under the GM's, and says how in Character sheets", () => {
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.intro).toContain("The latest updates came out on 13 December 2026.");
    expect(news.parts[8].title).toBe("Poses: a character in another picture, lunging, crouching, on horseback (1 December 2026)");
    expect(news.parts[8].steps[0]).toMatch(/^Players: open \*\*Tokens & images\*\*\. Beside your character/);
    const sheets = GUIDE.flatMap((s) => s.parts).find((p) => p.title === "Poses: pictures of your character lunging, crouching, on horseback");
    expect(sheets).toBeDefined();
    expect(sheets!.steps.join(" ")).toContain("**Add a pose**");
    expect(sheets!.steps.join(" ")).toContain("**I play**");
    expect(sheets!.steps.join(" ")).toContain("**Usual**");
    expect(sheets!.steps.join(" ")).toContain("The GM: the poses button is beside every character in the **Party**, played or not.");
    expect(sheets!.notes.join(" ")).toContain("Their own player and the GM add, change and pick them, not other players. Whoever picks last, it's theirs.");
    expect(news.parts[8].notes.join(" ")).toContain("Only you and the GM add, change or pick your character's poses, not other players.");
    // No word left about poses saying the GM can't.
    const aboutPoses = GUIDE.flatMap((s) => s.parts).filter((p) => /pose/i.test(p.title));
    expect(aboutPoses.length).toBeGreaterThanOrEqual(3);
    expect(JSON.stringify(aboutPoses)).not.toMatch(/the GM included|and not the GM|not the GM/);
    expect(sheets!.notes.join(" ")).toContain("in every room, for everyone");
  });
});

describe("who adds and picks them", () => {
  const fs = (async () => (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string })();
  const read = async (p: string) => (await fs).readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

  it("is their own player or the GM, at one of the GM's tables, by the check the GM's other character actions use: not another player", async () => {
    const worker = await read("src/worker/index.ts");
    const theirs = 'const theirs = await playsCharacter(directory, sheetId, request.headers.get("X-Tabletop-User"));';
    const poses = worker.slice(worker.indexOf("const posesMatch"), worker.indexOf("const poseMatch"));
    expect(poses).toContain(theirs);
    expect(poses).toContain('if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can add or change a character\'s poses.");');
    const pose = worker.slice(worker.indexOf("const poseMatch"), worker.indexOf("// Anything that isn't shaped like one of our room ids"));
    expect(pose).toContain(theirs);
    expect(pose).toContain('if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can choose a character\'s pose.");');
    // The same check as a prayer's, a spell's or a combat rest's.
    expect(worker).toContain('if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can choose what they\'ve prayed for.");');
  });

  it("says who's asking from the page; the poses button and the Pose row are for the GM's page and their own player's", async () => {
    const party = await read("src/client/party.ts");
    for (const fn of ["addCharacterPose", "replacePosePicture", "renameCharacterPose", "removeCharacterPose", "setCharacterPose"]) {
      const body = party.slice(party.indexOf(`export async function ${fn}(`));
      expect(body.slice(0, body.indexOf("\n}\n")), fn).toContain('"X-Tabletop-User": room.profileInfo.uid');
    }
    expect(party).toContain("return room.isGm || !!c.players?.some((p) => p.userId === room.state.me?.userId);");
    const section = await read("src/client/ui/PartySection.tsx");
    // The player's row, beside I play and their dice; the GM's, beside every character's dice.
    expect(section.match(/<PosesButton /g)?.length).toBe(2);
    expect(section).toMatch(/\{mayChoosePose\(room, c\) && <PosesButton/);
    const gmRow = section.slice(section.indexOf('<span class="party-gm gm">'));
    expect(gmRow).toContain("<DicePick c={c} busy={busy} act={act} />\n          <PosesButton c={c} busy={busy} open={posing} toggle={() => setPosing(!posing)} />");
    expect(section).toContain("{posing && mayChoosePose(room, c) && <Poses c={c} busy={busy} act={act} />}");
    expect(await read("src/client/ui/CharacterCard.tsx")).toContain("{!folded && (c.poses?.length ?? 0) > 0 && mayChoosePose(room, c) && <PosePick c={c} />}");
  });
});


// ---------------------------------------------------------------- the same name, the Worker's and the pages'

describe("a picture's name", () => {
  it("is the same for the Worker as for the pages, and counts as a character's picture in the Library", () => {
    const posed = who({ poses: [LUNGE], pose: "Lunge001" });
    expect(wantedPicture(posed)).toEqual({ name: characterAssetName(posed) });
    expect(wantedPicture(who())).toEqual({ name: characterAssetName(who()) });
    const figure = who({ picture: undefined });
    const want = wantedPicture(figure);
    expect("figure" in want && characterAssetName(figure).startsWith(want.figure)).toBe(true);
    for (const c of [posed, who(), figure]) expect(isCharacterPicture(characterAssetName(c))).toBe(true);
    expect(isCharacterPicture("Goblin chief")).toBe(false);
  });

  it("knows a picture's size from its first bytes: PNG, GIF, WebP and JPEG", () => {
    const png = new Uint8Array(24);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 3, 0x11, 0, 0, 4, 0]);
    expect(imageSize(png)).toEqual({ width: 785, height: 1024 });
    expect(imageSize(new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 0x40, 0x01, 0xf0, 0x00]))).toEqual({ width: 320, height: 240 });
    // WebP, extended (VP8X): width-1 and height-1 in 24 bits.
    const vp8x = new Uint8Array(30);
    vp8x.set([...new TextEncoder().encode("RIFF"), 0, 0, 0, 0, ...new TextEncoder().encode("WEBPVP8X")]);
    vp8x.set([0x10, 0x03, 0x00, 0xff, 0x03, 0x00], 24);
    expect(imageSize(vp8x)).toEqual({ width: 785, height: 1024 });
    // WebP, lossless (VP8L): 14 bits each, after the signature byte.
    const vp8l = new Uint8Array(30);
    vp8l.set([...new TextEncoder().encode("RIFF"), 0, 0, 0, 0, ...new TextEncoder().encode("WEBPVP8L")]);
    const bits = (785 - 1) | ((1024 - 1) << 14);
    vp8l.set([0x2f, bits & 0xff, (bits >> 8) & 0xff, (bits >> 16) & 0xff, (bits >>> 24) & 0xff], 20);
    expect(imageSize(vp8l)).toEqual({ width: 785, height: 1024 });
    // JPEG: an APP0 segment, then a baseline frame.
    const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x04, 0x00, 0x00, 0xff, 0xc0, 0x00, 0x11, 0x08, 0x04, 0x00, 0x03, 0x11, 0x03, 0, 0, 0, 0]);
    expect(imageSize(jpeg)).toEqual({ width: 785, height: 1024 });
    expect(imageSize(new Uint8Array([1, 2, 3]))).toBeNull();
  });
});

// ---------------------------------------------------------------- every room at once

interface RoomInside {
  create(id: string, name: string): unknown;
  items: Map<string, import("../src/shared/types").Item>;
  scenes: Map<string, import("../src/shared/types").Scene>;
  assets: Map<string, Asset>;
  saveAsset(a: Asset): void;
  followCharacter(sheetId: string, want: { name: string; source: string | null } | { figure: string }): Promise<number>;
  webSocketMessage(ws: unknown, message: string): Promise<void>;
}

describe("a Room puts a character's tokens in their pose, by itself", () => {
  async function aRoom(id: string, files: Map<string, { data: ArrayBuffer; type: string }>) {
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
    const { DatabaseSync: Db } = (await import(/* @vite-ignore */ "node:" + "sqlite")) as {
      DatabaseSync: new (path: string) => { prepare(q: string): { all(...b: unknown[]): Record<string, unknown>[] } };
    };
    const db = new Db(":memory:");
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
    return { room, sent, scene: [...room.scenes.values()][0] };
  }

  const pic = (id: string, name: string): Asset => ({ id, name, kind: "token", width: 785, height: 1024, mime: "image/png", bytes: 100, owner: "@gm", createdAt: 1 });
  const place = (room: RoomInside, sceneId: string, id: string, assetId: string, over: Partial<TokenItem> = {}) =>
    room.items.set(id, { ...token(id, assetId), sceneId, ...over } as TokenItem);

  it("in every room it's in, copying the pose's picture in once, keeping everything else on the token", async () => {
    const files = new Map<string, { data: ArrayBuffer; type: string }>();
    const png = new Uint8Array(64);
    png.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 2, 0, 0, 0, 1, 0x80]);
    files.set(`characters/${SHEET}/poses/Lunge001`, { data: png.buffer, type: "image/png" });
    const a = await aRoom("RoomAAAAAAA1", files);
    const b = await aRoom("RoomBBBBBBB2", files);
    for (const r of [a, b]) {
      r.room.saveAsset(pic("usualpicture0001", "Testa Brightwood · picture 9d0e6b5a"));
      r.room.assets.set("usualpicture0001", pic("usualpicture0001", "Testa Brightwood · picture 9d0e6b5a"));
    }
    place(a.room, a.scene.id, "t1", "usualpicture0001", { x: 350, rotation: 90, label: "Testa" });
    place(b.room, b.scene.id, "t2", "usualpicture0001");
    place(b.room, b.scene.id, "t3", "usualpicture0001", { hidden: true });
    place(b.room, b.scene.id, "o1", "usualpicture0001", { character: "1SomeoneElseEntirely0000000000000000000x" });
    const posed = who({ poses: [LUNGE], pose: "Lunge001" });
    const want = { name: characterAssetName(posed), source: `characters/${SHEET}/poses/Lunge001` };
    expect(await a.room.followCharacter(SHEET, want)).toBe(1);
    expect(await b.room.followCharacter(SHEET, want)).toBe(2);
    for (const r of [a, b]) {
      const made = [...r.room.assets.values()].filter((x) => x.name === want.name);
      expect(made).toHaveLength(1);
      expect(made[0]).toMatchObject({ kind: "token", width: 512, height: 384, mime: "image/png", owner: "@gm" });
    }
    const t1 = a.room.items.get("t1") as TokenItem;
    expect(t1).toMatchObject({ x: 350, rotation: 90, label: "Testa", character: SHEET });
    expect(t1.assetId).toBe([...a.room.assets.values()].find((x) => x.name === want.name)!.id);
    // Someone else's token stays as it is.
    expect((b.room.items.get("o1") as TokenItem).assetId).toBe("usualpicture0001");
    // Pages hear it: the GM gets the picture and both tokens, a player the visible token only.
    const gmItems = b.sent.filter((m) => m.to === "gm" && m.msg.t === "items").flatMap((m) => (m.msg.upsert as TokenItem[]) ?? []);
    expect(gmItems.map((t) => t.id).sort()).toEqual(["t2", "t3"]);
    const playerItems = b.sent.filter((m) => m.to === "player" && m.msg.t === "items").flatMap((m) => (m.msg.upsert as TokenItem[]) ?? []);
    expect(playerItems.map((t) => t.id)).toEqual(["t2"]);
    expect(b.sent.some((m) => m.to === "gm" && m.msg.t === "asset.upsert")).toBe(true);
    expect(b.sent.some((m) => m.to === "player" && m.msg.t === "asset.upsert")).toBe(false);
    // Again: nothing to do, no second copy.
    expect(await b.room.followCharacter(SHEET, want)).toBe(0);
    expect([...b.room.assets.values()].filter((x) => x.name === want.name)).toHaveLength(1);
    // Back to Usual: the picture the room has.
    expect(await b.room.followCharacter(SHEET, { name: characterAssetName(who()), source: `characters/${SHEET}` })).toBe(2);
    expect((b.room.items.get("t2") as TokenItem).assetId).toBe("usualpicture0001");
    // A figure: only one the room already has, the newest by its name's start.
    b.room.assets.set("figurepicture001", { ...pic("figurepicture001", "Testa Brightwood · figure abc123"), createdAt: 5 });
    expect(await b.room.followCharacter(SHEET, { figure: "Testa Brightwood · figure " })).toBe(2);
    expect(await a.room.followCharacter(SHEET, { figure: "Testa Brightwood · figure " })).toBe(0);
    // A room without their tokens does nothing, and a picture that isn't there does nothing.
    const c = await aRoom("RoomCCCCCCC3", files);
    expect(await c.room.followCharacter(SHEET, want)).toBe(0);
    expect(await a.room.followCharacter(SHEET, { name: "Testa Brightwood · pose Gone0001 12345678", source: `characters/${SHEET}/poses/Gone0001` })).toBe(0);
  });
});
