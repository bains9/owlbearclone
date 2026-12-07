// A player's own long rest (6 December 2026): from their character's card, a player gives the
// character they play a long rest, and takes it back, as the GM can for anyone. Any other player is
// refused. After a player's, the room's pages read the party again at once, so the GM's card isn't a
// minute old. Through the Worker's own routes, over a real Directory in memory, and a stand-in for
// the sheets' script. The characters and players are made up.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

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
const HERE = "RoomAAAAAAA1";
const PLAYER = "player1abcdef";
const SCRIPT = "https://script.google.com/macros/s/AKfycbTESTtestTESTtestTESTtest/exec";

interface DirectoryInside {
  addRoom(id: string, name: string, createdAt: number): void;
  setCharactersSource(source: string | null): void;
  setCharacterPlayer(userId: string, sheetId: string | null, name: string): void;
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

type Who = "gm" | "player" | "other";
let ask: (who: Who, sheet: string, what: "rest" | "long-rest", body?: unknown, room?: string) => Promise<{ status: number; data: Record<string, unknown> | null }>;
/** Each sheet's HP and spell points, as the stand-in script keeps them. */
let sheets: Record<string, { hp: number; sp: number }>;
/** The rooms told to read the party again. */
let told: string[];

beforeEach(async () => {
  const directory = await aDirectory();
  directory.addRoom(HERE, "Room", 0);
  directory.setCharactersSource(SCRIPT);
  directory.setCharacterPlayer(PLAYER, PLAYED, "Ash");
  sheets = { [PLAYED]: { hp: 20, sp: 4 }, [NOBODYS]: { hp: 20, sp: 4 } };
  told = [];
  const card = (id: string, name: string) => ({
    id, name, race: "Human", cls: "Mage", ...sheets[id], maxHp: 40, maxSp: 30, bodyPoints: 4, ac: "5", init: 2, attacks: [], url: "https://example.test/sheet",
    longRest: "Regain 9 HP (must be at full body points)", rest: { level: 3, con: 1, primary: 1 },
  });
  vi.stubGlobal(
    "fetch",
    vi.fn(async (_url: unknown, init?: RequestInit) => {
      if (init?.method !== "POST") return Response.json({ version: 11, characters: [card(PLAYED, "Testa Brightwood"), card(NOBODYS, "Orrin Vale")] });
      const q = JSON.parse(String(init.body)) as { id: string; longRest?: boolean; longRestBack?: number; rest?: boolean; gain?: number };
      const s = sheets[q.id];
      const was = s.hp;
      if (q.rest) return Response.json({ sp: (s.sp = Math.min(30, s.sp + (q.gain ?? 99))) });
      s.hp = q.longRest ? Math.min(40, was + 9) : was - (q.longRestBack ?? 0);
      return Response.json({ hp: s.hp, was });
    }),
  );
  const kept = new Map<string, Response>();
  vi.stubGlobal("caches", {
    default: { match: async (r: Request) => kept.get(r.url)?.clone(), put: async (r: Request, res: Response) => void kept.set(r.url, res), delete: async (r: Request) => kept.delete(r.url) },
  });
  const env = {
    GM_PASSWORD: `local-test-${crypto.randomUUID()}`,
    DIRECTORY: { getByName: () => directory },
    FILES: { head: async () => null },
    ROOMS: { getByName: (room: string) => ({ partyChanged: async () => void told.push(room) }) },
  };
  const worker = ((await import(/* @vite-ignore */ "../src/worker/" + "index")) as { default: { fetch(r: Request, env: unknown): Promise<Response> } }).default;
  const auth = (await import(/* @vite-ignore */ "../src/worker/" + "auth")) as { sessionValue(env: unknown, who: { kind: "password" }, seconds: number): Promise<string> };
  const gmCookie = `tt_gm=${await auth.sessionValue(env, { kind: "password" }, 3600)}`;
  ask = async (who, sheet, what, body = {}, room = HERE) => {
    const headers: Record<string, string> = { "Content-Type": "application/json", "X-Tabletop-User": who === "gm" ? "gmpage1abcde" : who === "player" ? PLAYER : "someone1else" };
    if (who === "gm") headers.Cookie = gmCookie;
    const res = await worker.fetch(new Request(`http://localhost/api/characters/${sheet}/${what}?room=${room}`, { method: "POST", headers, body: JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json().catch(() => null)) as Record<string, unknown> | null };
  };
});

afterEach(() => vi.unstubAllGlobals());

describe("a long rest from a character's card", () => {
  it("is their player's to take, and to take back", async () => {
    expect(await ask("player", PLAYED, "long-rest")).toEqual({ status: 200, data: { ok: true, hp: 29, was: 20 } });
    // 3 × level 3 + CON 1 + spell stat 1.
    expect(await ask("player", PLAYED, "rest", { kind: "long" })).toEqual({ status: 200, data: { ok: true, sp: 15 } });
    expect(sheets[PLAYED]).toEqual({ hp: 29, sp: 15 });
    expect(await ask("player", PLAYED, "long-rest", { undo: 9 })).toEqual({ status: 200, data: { ok: true, hp: 20, was: 29 } });
    // The room's pages are told after each, so nobody gives it again from an old card.
    expect(told).toEqual([HERE, HERE, HERE]);
  });

  it("is still the GM's to give, to anyone", async () => {
    for (const sheet of [PLAYED, NOBODYS]) {
      expect((await ask("gm", sheet, "long-rest")).status).toBe(200);
      expect((await ask("gm", sheet, "rest", { kind: "long" })).status).toBe(200);
      expect(sheets[sheet]).toEqual({ hp: 29, sp: 15 });
    }
  });

  it("is nobody else's: not another player's, nor a player's for a character they don't play", async () => {
    for (const [who, sheet] of [["other", PLAYED], ["other", NOBODYS], ["player", NOBODYS]] as const) {
      for (const [what, body] of [["long-rest", {}], ["long-rest", { undo: 9 }], ["rest", { kind: "long" }]] as const) {
        const r = await ask(who, sheet, what, body);
        expect(r.status, `${who} ${what}`).toBe(403);
        expect(r.data?.error).toMatch(/^Only their player or the GM can /);
      }
    }
    // Nor outside one of the GM's rooms.
    expect((await ask("player", PLAYED, "long-rest", {}, "Nowhere00000")).status).toBe(404);
    expect(sheets).toEqual({ [PLAYED]: { hp: 20, sp: 4 }, [NOBODYS]: { hp: 20, sp: 4 } });
    expect(told).toEqual([]);
  });
});
