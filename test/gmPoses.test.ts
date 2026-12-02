// Poses, the GM's too (1 December 2026): the GM, signed in (the same isGm the GM's other character
// actions go by), adds, renames, gives new pictures to, takes away and picks the poses of any
// character, played or not. The character's own player still does all of it; any other player is
// still refused. After every pick, whoever makes it, the Worker puts the character's tokens in it in
// every room (followEverywhere), then every room's pages read the party again: the last pick wins,
// on every page. Through the Worker's own routes, over a real Directory in memory. The characters and
// players are made up.
import { beforeEach, describe, expect, it, vi } from "vitest";
import { mayChoosePose } from "../src/client/party";
import type { RoomClient } from "../src/client/room/client";
import type { Character, CharacterPose } from "../src/shared/characters";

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

const PLAYED = "1PlayedSheetAbCdEfGhIjKlMnOp0123";
const NOBODYS = "1NobodyPlaysAbCdEfGhIjKlMnOp0123";
const ROOMS = ["RoomAAAAAAA1", "RoomBBBBBBB2"];
const [HERE] = ROOMS;
/** Browsers, by the id each page sends (X-Tabletop-User). */
const PLAYER = "player1abcdef";
const OTHER = "someone1else";
const GM_PAGE = "gmpage1abcde";
const SCRIPT = "https://script.google.com/macros/s/AKfycbTESTtestTESTtestTESTtest/exec";

interface DirectoryInside {
  addRoom(id: string, name: string, createdAt: number): void;
  setCharactersSource(source: string | null): void;
  setCharacterPlayer(userId: string, sheetId: string | null, name: string): void;
  characterPoses(): Record<string, CharacterPose[]>;
  characterPose(): Record<string, string>;
  sessionSecret(): string;
}

async function aDirectory(): Promise<DirectoryInside> {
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

/** A picture's first bytes: a PNG, 785 × 1024. */
function png(): Uint8Array {
  const b = new Uint8Array(64);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 3, 0x11, 0, 0, 4, 0]);
  return b;
}

/** The GM, the character's player, another player, and another player with a made-up GM cookie. */
type Who = "gm" | "player" | "other" | "forged";
interface Reply {
  status: number;
  data: { id?: string; poses?: CharacterPose[]; pose?: string | null; error?: string } | null;
}

let directory: DirectoryInside;
let ask: (who: Who, method: string, path: string, body?: { json: unknown } | { picture: Uint8Array }) => Promise<Reply>;
/** What the Worker asked each room, in order: "<room> follow <sheet> <picture>" and "<room> party". */
let told: string[];

beforeEach(async () => {
  directory = await aDirectory();
  ROOMS.forEach((id, n) => directory.addRoom(id, `Room ${n}`, n));
  directory.setCharactersSource(SCRIPT);
  directory.setCharacterPlayer(PLAYER, PLAYED, "Ash");
  told = [];
  // The sheets' script: two characters, one of them played by nobody.
  const raw = (id: string, name: string) => ({ id, name, race: "Human", cls: "Rogue", hp: 20, maxHp: 30, ac: "5", init: 2, attacks: [], url: "https://example.test/sheet" });
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ version: 11, characters: [raw(PLAYED, "Testa Brightwood"), raw(NOBODYS, "Orrin Vale")] })),
  );
  const kept = new Map<string, Response>();
  vi.stubGlobal("caches", {
    default: {
      match: async (r: Request) => kept.get(r.url)?.clone(),
      put: async (r: Request, res: Response) => void kept.set(r.url, res),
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
        followCharacter: async (sheetId: string, want: { name: string } | { figure: string }) => {
          told.push(`${room} follow ${sheetId} ${"name" in want ? want.name : want.figure}`);
          return 1;
        },
        partyChanged: async () => void told.push(`${room} party`),
      }),
    },
  };
  const worker = ((await import(/* @vite-ignore */ "../src/worker/" + "index")) as { default: { fetch(r: Request, env: unknown): Promise<Response> } }).default;
  const auth = (await import(/* @vite-ignore */ "../src/worker/" + "auth")) as { sessionValue(env: unknown, who: { kind: "password" }, seconds: number): Promise<string> };
  // The GM's sign-in cookie, as signing in with the GM password gives it.
  const gmCookie = `tt_gm=${await auth.sessionValue(env, { kind: "password" }, 3600)}`;
  ask = async (who, method, path, body) => {
    const headers: Record<string, string> = { "X-Tabletop-User": who === "gm" ? GM_PAGE : who === "player" ? PLAYER : OTHER };
    if (who === "gm") headers.Cookie = gmCookie;
    if (who === "forged") headers.Cookie = `tt_gm=v1.${Date.now() + 3600_000}.${"A".repeat(43)}`;
    let payload: BodyInit | undefined;
    if (body && "json" in body) {
      headers["Content-Type"] = "application/json";
      payload = JSON.stringify(body.json);
    } else if (body) {
      headers["Content-Type"] = "image/png";
      payload = body.picture as Uint8Array<ArrayBuffer>;
    }
    const res = await worker.fetch(new Request(`http://localhost${path}`, { method, headers, body: payload }), env);
    return { status: res.status, data: (await res.json().catch(() => null)) as Reply["data"] };
  };
});

const posesOf = (sheet: string) => `/api/characters/${sheet}/poses`;
const poseIn = (sheet: string) => `/api/characters/${sheet}/pose?room=${HERE}`;

/** Every pose change, one after another, by one browser: each answered, and each done. */
async function everything(who: Who, sheet: string): Promise<void> {
  const added = await ask(who, "POST", `${posesOf(sheet)}?room=${HERE}&name=Lunge`, { picture: png() });
  expect(added.status, `${who} adds`).toBe(200);
  const id = added.data!.id!;
  expect(directory.characterPoses()[sheet]).toEqual([{ id, name: "Lunge", picture: expect.any(String) }]);
  const first = directory.characterPoses()[sheet][0].picture;

  expect((await ask(who, "PUT", `${posesOf(sheet)}/${id}?room=${HERE}`, { json: { name: "Rapier lunge" } })).status, `${who} renames`).toBe(200);
  expect(directory.characterPoses()[sheet][0].name).toBe("Rapier lunge");

  expect((await ask(who, "PUT", `${posesOf(sheet)}/${id}?room=${HERE}`, { picture: png() })).status, `${who} gives a new picture`).toBe(200);
  expect(directory.characterPoses()[sheet][0].picture).not.toBe(first);

  told = [];
  expect((await ask(who, "PUT", poseIn(sheet), { json: { pose: id } })).status, `${who} picks`).toBe(200);
  expect(directory.characterPose()[sheet]).toBe(id);
  // Their tokens in every room in it, then every room's pages told.
  for (const room of ROOMS) {
    const follow = told.findIndex((t) => t.startsWith(`${room} follow ${sheet} `) && t.includes(` · pose ${id} `));
    expect(follow, `${room} follows ${who}'s pick`).toBeGreaterThanOrEqual(0);
    expect(told.indexOf(`${room} party`)).toBeGreaterThan(follow);
  }

  told = [];
  expect((await ask(who, "PUT", poseIn(sheet), { json: { pose: null } })).status, `${who} goes back to Usual`).toBe(200);
  expect(directory.characterPose()[sheet]).toBeUndefined();
  expect(told.filter((t) => t.includes(` follow ${sheet} `) && !t.includes(" · pose "))).toHaveLength(ROOMS.length);

  expect((await ask(who, "PUT", poseIn(sheet), { json: { pose: id } })).status).toBe(200);
  expect((await ask(who, "DELETE", `${posesOf(sheet)}/${id}?room=${HERE}`)).status, `${who} takes it away`).toBe(200);
  expect(directory.characterPoses()[sheet]).toBeUndefined();
  // Taken away while they were in it: their usual picture again.
  expect(directory.characterPose()[sheet]).toBeUndefined();
}

describe("the GM", () => {
  it("adds, renames, gives a new picture, picks and takes away poses for a character nobody plays", async () => {
    await everything("gm", NOBODYS);
  });

  it("does all of it for a character a player plays, too", async () => {
    await everything("gm", PLAYED);
  });

  it("is the GM by their sign-in only: a page without it, or with a forged one, is refused", async () => {
    for (const who of ["other", "forged"] as const) {
      const added = await ask(who, "POST", `${posesOf(NOBODYS)}?room=${HERE}&name=Lunge`, { picture: png() });
      expect(added.status, who).toBe(403);
      expect((await ask(who, "PUT", poseIn(NOBODYS), { json: { pose: null } })).status, who).toBe(403);
    }
    expect(directory.characterPoses()[NOBODYS]).toBeUndefined();
  });

  it("runs followEverywhere after their pick: every room's tokens, then every room's pages", async () => {
    const id = (await ask("gm", "POST", `${posesOf(NOBODYS)}?room=${HERE}&name=Crouch`, { picture: png() })).data!.id!;
    told = [];
    expect((await ask("gm", "PUT", poseIn(NOBODYS), { json: { pose: id } })).status).toBe(200);
    expect(told.filter((t) => t.includes(" follow ")).map((t) => t.split(" ")[0]).sort()).toEqual([...ROOMS].sort());
    expect(told.filter((t) => t.endsWith(" party")).map((t) => t.split(" ")[0]).sort()).toEqual([...ROOMS].sort());
    for (const t of told.filter((x) => x.includes(" follow "))) expect(t.slice(t.indexOf(" ") + 1)).toBe(`follow ${NOBODYS} Orrin Vale · pose ${id} version1`);
  });
});

describe("their own player", () => {
  it("still adds, renames, gives a new picture, picks and takes away their own character's poses", async () => {
    await everything("player", PLAYED);
  });

  it("can't for a character they don't play", async () => {
    expect((await ask("player", "POST", `${posesOf(NOBODYS)}?room=${HERE}&name=Lunge`, { picture: png() })).status).toBe(403);
  });
});

describe("another player", () => {
  it("is still refused everything, for a played character and one nobody plays", async () => {
    for (const sheet of [PLAYED, NOBODYS]) {
      const id = (await ask("gm", "POST", `${posesOf(sheet)}?room=${HERE}&name=Lunge`, { picture: png() })).data!.id!;
      const before = JSON.stringify([directory.characterPoses(), directory.characterPose()]);
      told = [];
      const tries: [string, Promise<Reply>][] = [
        ["add", ask("other", "POST", `${posesOf(sheet)}?room=${HERE}&name=Mine`, { picture: png() })],
        ["rename", ask("other", "PUT", `${posesOf(sheet)}/${id}?room=${HERE}`, { json: { name: "Mine" } })],
        ["new picture", ask("other", "PUT", `${posesOf(sheet)}/${id}?room=${HERE}`, { picture: png() })],
        ["pick", ask("other", "PUT", poseIn(sheet), { json: { pose: id } })],
        ["back to Usual", ask("other", "PUT", poseIn(sheet), { json: { pose: null } })],
        ["take away", ask("other", "DELETE", `${posesOf(sheet)}/${id}?room=${HERE}`)],
      ];
      for (const [what, reply] of tries) {
        const r = await reply;
        expect(r.status, what).toBe(403);
        expect(r.data?.error).toMatch(/^Only their player or the GM can /);
      }
      expect(JSON.stringify([directory.characterPoses(), directory.characterPose()])).toBe(before);
      expect(told).toEqual([]);
    }
  });

  it("can still see a pose's picture, at one of the GM's tables, like everyone there", async () => {
    const id = (await ask("gm", "POST", `${posesOf(PLAYED)}?room=${HERE}&name=Lunge`, { picture: png() })).data!.id!;
    expect((await ask("other", "GET", `${posesOf(PLAYED)}/${id}?room=${HERE}`)).status).toBe(200);
    expect((await ask("gm", "GET", `${posesOf(PLAYED)}/${id}?room=Nowhere00000`)).status).toBe(404);
  });
});

describe("when the GM and their player both pick", () => {
  it("the last pick wins, and every room follows it", async () => {
    const lunge = (await ask("gm", "POST", `${posesOf(PLAYED)}?room=${HERE}&name=Lunge`, { picture: png() })).data!.id!;
    const crouch = (await ask("player", "POST", `${posesOf(PLAYED)}?room=${HERE}&name=Crouch`, { picture: png() })).data!.id!;
    const lastFollowed = () => ROOMS.map((room) => told.filter((t) => t.startsWith(`${room} follow `)).at(-1) ?? "");
    for (const [who, pose] of [
      ["gm", lunge],
      ["player", crouch],
      ["gm", null],
      ["player", lunge],
    ] as const) {
      told = [];
      expect((await ask(who, "PUT", poseIn(PLAYED), { json: { pose } })).status).toBe(200);
      expect(directory.characterPose()[PLAYED]).toBe(pose ?? undefined);
      for (const t of lastFollowed()) expect(pose ? t.includes(` · pose ${pose} `) : !t.includes(" · pose ")).toBe(true);
    }
  });
});

describe("which pages show the poses button and the Pose row (mayChoosePose)", () => {
  const page = (isGm: boolean, userId: string) => ({ isGm, state: { me: { userId } } }) as unknown as RoomClient;
  const played = { id: PLAYED, players: [{ userId: PLAYER, name: "Ash" }] } as Character;
  const nobodys = { id: NOBODYS } as Character;
  it("the GM's, for every character; a player's, for their own only", () => {
    expect(mayChoosePose(page(true, GM_PAGE), played)).toBe(true);
    expect(mayChoosePose(page(true, GM_PAGE), nobodys)).toBe(true);
    expect(mayChoosePose(page(false, PLAYER), played)).toBe(true);
    expect(mayChoosePose(page(false, PLAYER), nobodys)).toBe(false);
    expect(mayChoosePose(page(false, OTHER), played)).toBe(false);
  });
});
