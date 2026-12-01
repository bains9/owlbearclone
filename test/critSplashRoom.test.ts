// CRIT! and FUMBLE! (1 December 2026), from the room's side: a roll splashes only on the pages it's
// sent to (a GM's Hidden roll the GM's alone, a player's To GM roll theirs and the GM's), and only as
// it comes in live, never from the chat a page joins with or comes back to. The server's own Room and
// the page's own RoomClient; the rest is in critSplash.test.ts.
import { afterEach, describe, expect, it, vi } from "vitest";
import { RoomClient } from "../src/client/room/client";
import { splashOf } from "../src/client/critSplash";
import { attackLabel, critOf } from "../src/shared/characters";
import type { ChatMessage } from "../src/shared/types";

vi.mock("../src/client/soundscape", async (original) => ({ ...(await original<object>()), playCritSound: () => undefined }));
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

const TO_HIT = attackLabel("Testa", "Longbow", "to hit");
const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };
const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8").then((t) => t.replace(/\r\n/g, "\n"));

describe("only live, and only for those who see the roll", () => {
  // The room as the server keeps it, with a GM, two players and a table display connected.
  async function aRoom() {
    vi.stubGlobal("WebSocketRequestResponsePair", class {});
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
    const { GM_OWNER } = await import("../src/shared/sanitize");
    const conn = (role: string, userId: string, more: Record<string, unknown> = {}) => ({ connId: `c-${userId}`, userId, name: role, color: "#888888", role, sid: `s-${userId}`, v: 8, ...more });
    const socket = (c: ReturnType<typeof conn>) => {
      const sent: { t: string; message?: ChatMessage }[] = [];
      return { c, sent, send: (m: string) => void sent.push(JSON.parse(m)), deserializeAttachment: () => c, serializeAttachment: () => undefined, close: () => undefined };
    };
    const gm = socket(conn("gm", GM_OWNER));
    const ann = socket(conn("player", "player1abcdef"));
    const bo = socket(conn("player", "player2abcdef"));
    const display = socket(conn("player", "display00001", { display: true }));
    const { Room } = (await import(/* @vite-ignore */ "../src/worker/" + "room")) as {
      Room: new (c: unknown, e: unknown) => { create(id: string, name: string): void; webSocketMessage(ws: unknown, m: string): Promise<void>; hello(c: unknown): { t: string; messages: ChatMessage[] } };
    };
    const ctx = {
      storage: { sql, transactionSync: (f: () => unknown) => f(), deleteAll: async () => undefined },
      blockConcurrencyWhile: (f: () => unknown) => f(),
      getWebSockets: () => [gm, ann, bo, display],
      setWebSocketAutoResponse: () => undefined,
    };
    const env = { FILES: {}, DIRECTORY: { getByName: () => ({ touchRoom: () => undefined, gmDice: () => null, diceFor: () => null, renameRoom: () => undefined }) } };
    const room = new Room(ctx, env);
    room.create("AbCdEf123456", "Room");
    let seq = 0;
    const roll = (ws: ReturnType<typeof socket>, msg: Record<string, unknown>) => room.webSocketMessage(ws, JSON.stringify({ seq: ++seq, t: "roll", ...msg }));
    const splashes = (ws: ReturnType<typeof socket>) => ws.sent.filter((m) => m.t === "chat" && m.message).flatMap((m) => splashOf(m.message!) ?? []);
    return { room, gm, ann, bo, display, roll, splashes, conn };
  }
  /** The server's dice, made to land as wanted: every d10 a 10, or a 1. */
  const dice = (face: number) =>
    vi.spyOn(crypto, "getRandomValues").mockImplementation((buf: ArrayBufferView) => {
      (buf as Uint32Array)[0] = face - 1;
      return buf;
    });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("a card's roll to hit splashes for everyone who's sent it", async () => {
    const r = await aRoom();
    dice(10);
    await r.roll(r.ann, { expr: "2d10+3", label: TO_HIT });
    for (const ws of [r.gm, r.ann, r.bo]) expect(r.splashes(ws)).toEqual([expect.objectContaining({ kind: "hit", who: "Testa" })]);
  });

  it("a GM's Hidden roll splashes for the GM alone; a player's To GM roll for them and the GM", async () => {
    const r = await aRoom();
    dice(10);
    await r.roll(r.gm, { expr: "2d10+5", label: attackLabel("Goblin", "Scimitar", "to hit"), private: true });
    expect(r.splashes(r.gm)).toEqual([expect.objectContaining({ kind: "hit", who: "Goblin" })]);
    for (const ws of [r.ann, r.bo, r.display]) expect(ws.sent.filter((m) => m.t === "chat")).toEqual([]);
    dice(1);
    await r.roll(r.ann, { expr: "dis 2d10", private: true });
    expect(r.splashes(r.ann)).toEqual([expect.objectContaining({ kind: "fail", who: "player" })]);
    expect(r.splashes(r.gm).map((s) => s.kind)).toEqual(["hit", "fail"]);
    expect(r.splashes(r.bo)).toEqual([]);
    // Nor do they turn up later, in what a player joins with.
    expect(r.room.hello(r.conn("player", "player2abcdef")).messages).toEqual([]);
  });

  it("the chat a page joins with, or comes back to, splashes nothing; the next live roll does", async () => {
    const r = await aRoom();
    dice(10);
    await r.roll(r.ann, { expr: "2d10", label: TO_HIT });
    const hello = r.room.hello(r.conn("player", "player2abcdef"));
    expect(hello.messages.flatMap((m) => splashOf(m) ?? [])).toHaveLength(1);
    // The page: joining with it, and again after a reconnect.
    vi.stubGlobal("fetch", () => new Promise(() => undefined));
    vi.stubGlobal("document", { title: "" });
    const page = new RoomClient("AbCdEf123456", { uid: "player2abcdef", name: "Bo", color: "#00ff00" });
    const live: ChatMessage[] = [];
    page.onRoll((m) => live.push(m));
    const server = (msg: unknown) => (page as unknown as { onServer(m: unknown): void }).onServer(msg);
    server(hello);
    server(hello);
    expect(page.state.messages.some((m) => critOf(m) === "hit")).toBe(true);
    expect(live).toEqual([]);
    await r.roll(r.ann, { expr: "2d10", label: TO_HIT });
    server(r.bo.sent.filter((m) => m.t === "chat").at(-1));
    expect(live.map((m) => splashOf(m)?.kind)).toEqual(["hit"]);
  });
});

describe("with the dice thrown on the map", () => {
  it("waits for them to land, or comes at once when they aren't thrown", async () => {
    const d3 = await source("src/client/dice3d.ts");
    // Thrown: once they've come to rest, or the library's own end; not thrown: at once.
    expect(d3).toContain("await Promise.race([rolled, settled(b, before, () => mine === throwing)]);\n    land();");
    expect(d3).toContain("if (!m.roll || !loadDice3d()) return land();");
    const dt = await source("src/client/ui/DiceThrow.tsx");
    expect(dt).toContain("void throwDice(ref.current, m, splash ? whenLanded(splash) : undefined);");
  });
});
