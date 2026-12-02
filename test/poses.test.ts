// A character's poses, 1 December 2026: pictures of them in other poses (lunging, crouching, on
// horseback...) that their player adds (or the GM, for anyone), kept for every room; their player or
// the GM picks the one they're in on their card, and their tokens show it. The token's picture follows the pose through the path a new
// picture takes (party.ts characterAssetName, stalePictures, followPictures on the GM's page), so it
// keeps its place in initiative, its spells and its rings. The characters here are made up.
import { describe, expect, it, vi } from "vitest";
import { GUIDE } from "../src/client/guide";
import { characterAssetName, poseNameFromFile, posePictureUrl, stalePictures } from "../src/client/party";
import { MAX_POSES, POSE_ID, cleanPoseName, poseOf, type Character, type CharacterPose } from "../src/shared/characters";
import type { Asset, TokenItem } from "../src/shared/types";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));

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
  it("leads What's new with poses, and says how in Character sheets", () => {
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.intro).toContain("The latest updates came out on 1 December 2026.");
    expect(news.parts[0].title).toBe("Poses: a character in another picture, lunging, crouching, on horseback (1 December 2026)");
    expect(news.parts[0].steps[0]).toMatch(/^Players: open \*\*Tokens & images\*\*\. Beside your character/);
    const sheets = GUIDE.flatMap((s) => s.parts).find((p) => p.title === "Poses: pictures of your character lunging, crouching, on horseback");
    expect(sheets).toBeDefined();
    expect(sheets!.steps.join(" ")).toContain("**Add a pose**");
    expect(sheets!.steps.join(" ")).toContain("**I play**");
    expect(sheets!.steps.join(" ")).toContain("**Usual**");
  });
});

describe("who adds them", () => {
  const fs = (async () => (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string })();
  const read = async (p: string) => (await fs).readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");

  it("is their player, at one of the GM's tables, or the GM: the Worker asks who plays them", async () => {
    const worker = await read("src/worker/index.ts");
    const route = worker.slice(worker.indexOf("const posesMatch"), worker.indexOf("const poseMatch"));
    expect(route).toContain('!(await isGm(request, env)) && !((await known()) && (await playsCharacter(directory, sheetId, request.headers.get("X-Tabletop-User"))))');
    expect(route).toContain("return fail(403,");
    expect(route).not.toContain('fail(401, "Sign in as the GM first.")');
  });

  it("says who's asking from the page, and shows the poses button on the player's own row", async () => {
    const party = await read("src/client/party.ts");
    for (const fn of ["addCharacterPose", "replacePosePicture", "renameCharacterPose", "removeCharacterPose"]) {
      const body = party.slice(party.indexOf(`export async function ${fn}(`));
      expect(body.slice(0, body.indexOf("\n}\n")), fn).toContain('"X-Tabletop-User": room.profileInfo.uid');
    }
    const section = await read("src/client/ui/PartySection.tsx");
    expect(section).toMatch(/\{mayChooseDice\(room, c\) && <DicePick[^\n]*\n\s*\{mayChoosePose\(room, c\) && <PosesButton/);
    expect(section).toContain("{posing && mayChoosePose(room, c) && <Poses c={c} busy={busy} act={act} />}");
  });
});
