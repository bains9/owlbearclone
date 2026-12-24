// The opening crawl (23 December 2026): the GM's "last time…" for session night. A heading, then the
// GM's own words scrolling slowly up everyone's screen. Here: its rules (shared/crawl.ts: what's kept
// of the words, how long it runs), the room's side (only the GM plays one; everyone there gets it at
// once, a table display too; it's never kept, so nobody who joins later sees it), and the page's side
// (RoomClient: it runs, pauses, stops and ends by itself; a preview never leaves the GM's page). The
// window and the screen itself are in crawlPage.test.ts.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RoomClient } from "../src/client/room/client";
import {
  CRAWL_GAP_MS,
  CRAWL_INTRO_MS,
  CRAWL_LIMITS,
  CRAWL_LOOK,
  CRAWL_LOOKS,
  CRAWL_OUTRO_MS,
  CRAWL_SCREEN,
  CRAWL_SPEEDS,
  CRAWL_TITLE,
  cleanCrawlText,
  cleanCrawlTitle,
  crawlLength,
  crawlMs,
  crawlParagraphs,
  crawlTime,
  isCrawlLook,
  isCrawlSpeed,
} from "../src/shared/crawl";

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

const RECAP = "The party crossed the river at dusk.\nNobody saw the boat.\n\nBy morning the bridge was gone.";

// ---------------------------------------------------------------- the rules

describe("the words", () => {
  it("are kept as typed, tidied: one kind of line end, no spaces left at a line's end, at most one blank line", () => {
    expect(cleanCrawlText("  The road north.  \r\nSnow.\t\n\n\n\n\nA light ahead.\n\n")).toBe("The road north.\nSnow.\n\nA light ahead.");
    expect(cleanCrawlText("a\u0000b\u0007c")).toBe("abc");
    // Lines of nothing but spaces are blank lines.
    expect(cleanCrawlText("one\n   \n \ntwo")).toBe("one\n\ntwo");
  });

  it("are words: anything else is nothing", () => {
    for (const v of [undefined, null, 7, {}, ["a"]]) expect(cleanCrawlText(v)).toBe("");
    expect(cleanCrawlText("   \n\n  ")).toBe("");
  });

  it("stop at 4,000 characters, counting a letter with an accent or an emoji as one", () => {
    expect(CRAWL_LIMITS.text).toBe(4000);
    expect(cleanCrawlText("x".repeat(5000))).toHaveLength(4000);
    const long = "é".repeat(3999) + "🐉🐉";
    expect(crawlLength(long)).toBe(4001);
    expect(crawlLength(cleanCrawlText(long))).toBe(4000);
    expect(cleanCrawlText(long).endsWith("🐉")).toBe(true);
  });

  it("make paragraphs at blank lines, and keep a new line inside one", () => {
    expect(crawlParagraphs(RECAP)).toEqual(["The party crossed the river at dusk.\nNobody saw the boat.", "By morning the bridge was gone."]);
    expect(crawlParagraphs("")).toEqual([]);
  });

  it("have a heading: the GM's, short, or Last time… when it's left empty", () => {
    expect(CRAWL_TITLE).toBe("Last time…");
    expect(cleanCrawlTitle("  The Thaw \n")).toBe("The Thaw");
    expect(cleanCrawlTitle("")).toBe(CRAWL_TITLE);
    expect(cleanCrawlTitle("   ")).toBe(CRAWL_TITLE);
    expect(cleanCrawlTitle(12)).toBe(CRAWL_TITLE);
    expect(cleanCrawlTitle("x".repeat(200))).toHaveLength(CRAWL_LIMITS.title);
    expect(CRAWL_LIMITS.title).toBe(60);
  });
});

describe("how long it runs", () => {
  it("has three speeds, Medium unless another is picked", () => {
    expect(CRAWL_SPEEDS.map((s) => s.label)).toEqual(["Slow", "Medium", "Fast"]);
    expect(CRAWL_SPEEDS.map((s) => s.id)).toEqual(["slow", "medium", "fast"]);
    expect(isCrawlSpeed("fast")).toBe(true);
    for (const v of ["", "FAST", "warp", 2, null, undefined]) expect(isCrawlSpeed(v)).toBe(false);
  });

  it("has two looks, leaning back into the distance or flat, leaning unless the other is picked; either runs the same time", () => {
    expect(CRAWL_LOOKS.map((l) => l.label)).toEqual(["Leaning", "Flat"]);
    expect(CRAWL_LOOKS.map((l) => l.id)).toEqual(["lean", "flat"]);
    expect(CRAWL_LOOK).toBe("lean");
    expect(isCrawlLook("flat")).toBe(true);
    for (const v of ["", "LEAN", "tilted", 1, null, undefined]) expect(isCrawlLook(v)).toBe(false);
    // How long it runs is the words and the speed alone: there's no look in it.
    expect(crawlMs.length).toBe(2);
  });

  it("is the heading's moment, the words at the speed's pace with a screen's worth to cross, and the fade", () => {
    for (const s of CRAWL_SPEEDS) {
      const scroll = Math.round(((CRAWL_SCREEN + RECAP.length) / s.rate) * 1000);
      expect(crawlMs(RECAP, s.id)).toBe(CRAWL_INTRO_MS + scroll + CRAWL_OUTRO_MS);
    }
    expect(crawlMs(RECAP, "slow")).toBeGreaterThan(crawlMs(RECAP, "medium"));
    expect(crawlMs(RECAP, "medium")).toBeGreaterThan(crawlMs(RECAP, "fast"));
    // More words, longer.
    expect(crawlMs(RECAP + RECAP, "medium")).toBeGreaterThan(crawlMs(RECAP, "medium"));
  });

  it("reads at a pace someone can follow: Medium about 130 words a minute, and the longest under ten minutes", () => {
    const rate = (id: string) => CRAWL_SPEEDS.find((s) => s.id === id)!.rate;
    expect(rate("slow")).toBeLessThan(rate("medium"));
    expect(rate("medium")).toBeGreaterThanOrEqual(11);
    expect(rate("medium")).toBeLessThanOrEqual(15);
    expect(crawlMs("x".repeat(CRAWL_LIMITS.text), "slow")).toBeLessThan(10 * 60_000);
    // A short recap is still on screen long enough to read.
    expect(crawlMs("Hello again.", "fast")).toBeGreaterThan(30_000);
  });

  it("is told to the GM in minutes and seconds, to the nearest five seconds", () => {
    expect(crawlTime(43_200)).toBe("45 s");
    expect(crawlTime(60_000)).toBe("1 min");
    expect(crawlTime(138_400)).toBe("2 min 20 s");
    expect(crawlTime(598_000)).toBe("10 min");
    expect(crawlTime(1_000)).toBe("5 s");
  });
});

// ---------------------------------------------------------------- the room

interface Sent {
  t: string;
  op?: string;
  id?: string;
  title?: string;
  text?: string;
  speed?: string;
  look?: string;
  at?: number;
  message?: string;
}

/** The room as the server keeps it, with a GM, two players and a table display connected. */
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
  const conn = (role: string, userId: string, more: Record<string, unknown> = {}) => ({ connId: `c-${userId}`, userId, name: role, color: "#888888", role, sid: `s-${userId}`, v: 12, ...more });
  const socket = (c: ReturnType<typeof conn>) => {
    const sent: Sent[] = [];
    return { c, sent, send: (m: string) => void sent.push(JSON.parse(m)), deserializeAttachment: () => c, serializeAttachment: () => undefined, close: () => undefined };
  };
  const gm = socket(conn("gm", GM_OWNER));
  const ann = socket(conn("player", "player1abcdef"));
  const bo = socket(conn("player", "player2abcdef"));
  const display = socket(conn("player", "display00001", { display: true }));
  const { Room } = (await import(/* @vite-ignore */ "../src/worker/" + "room")) as {
    Room: new (c: unknown, e: unknown) => { create(id: string, name: string): void; webSocketMessage(ws: unknown, m: string): Promise<void>; hello(c: unknown): { t: string } };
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
  // As the page sends them: with no seq, so one sent again after a reconnect can't come late.
  const say = (ws: ReturnType<typeof socket>, msg: Record<string, unknown>) => room.webSocketMessage(ws, JSON.stringify({ t: "crawl", ...msg }));
  const crawls = (ws: ReturnType<typeof socket>) => ws.sent.filter((m) => m.t === "crawl");
  const everyone = [gm, ann, bo, display];
  return { room, gm, ann, bo, display, everyone, say, crawls, conn, db };
}

describe("the room: the GM plays it for everyone there", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("reaches every page in the room at once, the GM's own and a table display too, as the same one", async () => {
    const r = await aRoom();
    await r.say(r.gm, { op: "play", title: "Last time…", text: RECAP, speed: "slow", look: "flat" });
    const first = r.crawls(r.gm)[0];
    expect(first).toEqual({ t: "crawl", op: "play", id: expect.stringMatching(/^[A-Za-z0-9]{10}$/), title: "Last time…", text: RECAP, speed: "slow", look: "flat" });
    for (const ws of r.everyone) expect(r.crawls(ws)).toEqual([first]);
    // No seq, so nothing to confirm.
    expect(r.gm.sent.filter((m) => m.t === "ack")).toEqual([]);
  });

  it("a player can't play one, and nor can a table display", async () => {
    const r = await aRoom();
    await r.say(r.ann, { op: "play", title: "Mine", text: "Look at me.", speed: "fast" });
    expect(r.ann.sent.at(-1)).toEqual({ t: "error", message: "Only the GM can do that." });
    await r.say(r.display, { op: "play", title: "Mine", text: "Look at me.", speed: "fast" });
    for (const ws of r.everyone) expect(r.crawls(ws)).toEqual([]);
    // Nor pause or stop the GM's.
    await r.say(r.gm, { op: "play", title: "", text: RECAP, speed: "medium" });
    const id = r.crawls(r.bo)[0].id;
    await r.say(r.ann, { op: "stop", id });
    await r.say(r.ann, { op: "pause", id, at: 0 });
    for (const ws of r.everyone) expect(r.crawls(ws)).toHaveLength(1);
  });

  it("sends only tidied words: capped at 4,000 characters, a heading of its own when there's none, Medium for a speed it doesn't know, Leaning for a look it doesn't know", async () => {
    const r = await aRoom();
    await r.say(r.gm, { op: "play", title: "   ", text: "  " + "x".repeat(5000) + "\r\n\r\n\r\n\r\ny", speed: "warp", look: "upside-down" });
    const got = r.crawls(r.ann)[0];
    expect(got.title).toBe("Last time…");
    expect(got.text).toBe("x".repeat(4000));
    expect(got.speed).toBe("medium");
    expect(got.look).toBe("lean");
  });

  it("with no words there's nothing to play", async () => {
    const r = await aRoom();
    await r.say(r.gm, { op: "play", title: "Last time…", text: "  \n\n ", speed: "medium" });
    await r.say(r.gm, { op: "play", title: "Last time…", speed: "medium" });
    await r.say(r.gm, { op: "play", title: "Last time…", text: 42, speed: "medium" });
    for (const ws of r.everyone) expect(r.crawls(ws)).toEqual([]);
  });

  it("is never kept: whoever joins after it started gets nothing of it", async () => {
    const r = await aRoom();
    await r.say(r.gm, { op: "play", title: "Secret heading", text: "Words only for those who were there.", speed: "medium" });
    for (const who of [r.conn("player", "player3abcdef"), r.conn("gm", r.gm.c.userId), r.conn("player", "display00002", { display: true })]) {
      const hello = JSON.stringify(r.room.hello(who));
      expect(hello).not.toContain("Words only for those who were there.");
      expect(hello).not.toContain("Secret heading");
      expect(hello).not.toContain("crawl");
    }
    // Nor in anything the room writes down.
    const tables = r.db.prepare(`SELECT name FROM sqlite_master WHERE type = 'table'`).all() as { name: string }[];
    for (const { name } of tables) {
      expect(JSON.stringify(r.db.prepare(`SELECT * FROM "${name}"`).all()), name).not.toContain("Words only for those who were there.");
    }
  });

  it("the GM pauses it, carries on and stops it for everyone, each told which one and how far in", async () => {
    const r = await aRoom();
    await r.say(r.gm, { op: "play", title: "Last time…", text: RECAP, speed: "medium" });
    const id = r.crawls(r.ann)[0].id!;
    await r.say(r.gm, { op: "pause", id, at: 12_345.6 });
    await r.say(r.gm, { op: "resume", id, at: 12_345.6 });
    await r.say(r.gm, { op: "stop", id });
    for (const ws of r.everyone) {
      expect(r.crawls(ws).slice(1)).toEqual([
        { t: "crawl", op: "pause", id, at: 12_346 },
        { t: "crawl", op: "resume", id, at: 12_346 },
        { t: "crawl", op: "stop", id },
      ]);
    }
  });

  it("passes on nothing odd: an id that isn't one, a place that isn't a time, a thing to do it doesn't know", async () => {
    const r = await aRoom();
    await r.say(r.gm, { op: "pause", id: "<b>", at: 5 });
    await r.say(r.gm, { op: "pause", id: 7, at: 5 });
    await r.say(r.gm, { op: "stop" });
    await r.say(r.gm, { op: "rewind", id: "abcdefghij" });
    await r.say(r.gm, {});
    for (const ws of r.everyone) expect(r.crawls(ws)).toEqual([]);
    // A place before the start, or not a number: the start.
    await r.say(r.gm, { op: "pause", id: "abcdefghij", at: -40 });
    await r.say(r.gm, { op: "resume", id: "abcdefghij", at: "soon" });
    expect(r.crawls(r.ann)).toEqual([
      { t: "crawl", op: "pause", id: "abcdefghij", at: 0 },
      { t: "crawl", op: "resume", id: "abcdefghij", at: 0 },
    ]);
  });

  it("a double click on Play is one crawl; another after a moment is its own", async () => {
    const r = await aRoom();
    await r.say(r.gm, { op: "play", title: "Last time…", text: RECAP, speed: "medium" });
    await r.say(r.gm, { op: "play", title: "Last time…", text: RECAP, speed: "medium" });
    expect(r.crawls(r.ann)).toHaveLength(1);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + CRAWL_GAP_MS + 500);
    await r.say(r.gm, { op: "play", title: "Last time…", text: RECAP, speed: "medium" });
    expect(r.crawls(r.ann)).toHaveLength(2);
    expect(r.crawls(r.ann)[1].id).not.toBe(r.crawls(r.ann)[0].id);
  });
});

// ---------------------------------------------------------------- the page

/** The page with two of its own parts in reach: what the room sends it, and its connection. */
type Page = Omit<RoomClient, never> & { onServer(m: unknown): void; ws: unknown };

/** A page in the room, joined as the GM, a player or a table display, with what it sends kept. */
async function aPage(role: "gm" | "player", opts: { display?: boolean; connected?: boolean } = {}) {
  vi.stubGlobal("fetch", () => new Promise(() => undefined));
  vi.stubGlobal("document", { title: "", addEventListener: () => undefined, removeEventListener: () => undefined });
  vi.stubGlobal("window", { addEventListener: () => undefined, removeEventListener: () => undefined });
  vi.stubGlobal("WebSocket", { OPEN: 1 });
  const r = await aRoom();
  const who = role === "gm" ? r.conn("gm", r.gm.c.userId) : r.conn("player", "player2abcdef", opts.display ? { display: true } : {});
  const page = new RoomClient("AbCdEf123456", { uid: who.userId, name: role, color: "#00ff00" }, opts.display ? "key" : null) as unknown as Page;
  page.onServer(r.room.hello(who));
  const sent: Sent[] = [];
  if (opts.connected !== false) page.ws = { readyState: 1, send: (m: string) => void sent.push(JSON.parse(m)), close: () => undefined };
  const play = (id: string, speed = "medium", text = RECAP, look = "lean") => page.onServer({ t: "crawl", op: "play", id, title: "Last time…", text, speed, look });
  return { page, sent, play };
}

describe("the page: what the room sends is what's on screen", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-23T19:00:00Z"));
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("shows the crawl the room sends, from its start, and takes it down by itself when it has run", async () => {
    const { page, play } = await aPage("player");
    expect(page.state.crawl).toBeNull();
    play("crawl00001");
    expect(page.state.crawl).toEqual({ id: "crawl00001", title: "Last time…", text: RECAP, speed: "medium", look: "lean", preview: false, still: false, at: 0, since: Date.now() });
    // The look the GM picked is the look this page shows; one it doesn't know is Leaning.
    play("crawl00002", "medium", RECAP, "flat");
    expect(page.state.crawl?.look).toBe("flat");
    play("crawl00003", "medium", RECAP, "sideways");
    expect(page.state.crawl?.look).toBe("lean");
    play("crawl00001");
    const total = crawlMs(RECAP, "medium");
    vi.advanceTimersByTime(total - 1);
    expect(page.state.crawl).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(page.state.crawl).toBeNull();
  });

  it("holds where the GM paused it, for as long as it's paused, and carries on from there", async () => {
    const { page, play } = await aPage("player");
    play("crawl00001");
    vi.advanceTimersByTime(10_000);
    page.onServer({ t: "crawl", op: "pause", id: "crawl00001", at: 9_800 });
    expect(page.state.crawl).toMatchObject({ at: 9_800, since: null });
    vi.advanceTimersByTime(30 * 60_000);
    expect(page.state.crawl).toMatchObject({ at: 9_800, since: null });
    page.onServer({ t: "crawl", op: "resume", id: "crawl00001", at: 9_800 });
    expect(page.state.crawl).toMatchObject({ at: 9_800, since: Date.now() });
    const left = crawlMs(RECAP, "medium") - 9_800;
    vi.advanceTimersByTime(left - 1);
    expect(page.state.crawl).not.toBeNull();
    vi.advanceTimersByTime(1);
    expect(page.state.crawl).toBeNull();
  });

  it("comes down when the GM stops it", async () => {
    const { page, play } = await aPage("player");
    play("crawl00001");
    page.onServer({ t: "crawl", op: "stop", id: "crawl00001" });
    expect(page.state.crawl).toBeNull();
    // And its timer went with it: a later one runs its own full time.
    vi.advanceTimersByTime(5_000);
    play("crawl00002");
    vi.advanceTimersByTime(crawlMs(RECAP, "medium") - 1);
    expect(page.state.crawl?.id).toBe("crawl00002");
  });

  it("a pause or a stop for another crawl than the one on screen changes nothing", async () => {
    const { page, play } = await aPage("player");
    play("crawl00001");
    const before = page.state.crawl;
    page.onServer({ t: "crawl", op: "pause", id: "crawl00009", at: 4_000 });
    page.onServer({ t: "crawl", op: "resume", id: "crawl00009", at: 4_000 });
    page.onServer({ t: "crawl", op: "stop", id: "crawl00009" });
    expect(page.state.crawl).toBe(before);
    // With none on screen, nothing appears.
    page.onServer({ t: "crawl", op: "stop", id: "crawl00001" });
    page.onServer({ t: "crawl", op: "resume", id: "crawl00001", at: 0 });
    expect(page.state.crawl).toBeNull();
  });

  it("a player closes it for themselves alone: nothing is sent", async () => {
    const { page, play, sent } = await aPage("player");
    play("crawl00001");
    page.closeCrawl();
    expect(page.state.crawl).toBeNull();
    expect(sent).toEqual([]);
    // Once closed, the GM's pause doesn't bring it back.
    page.onServer({ t: "crawl", op: "pause", id: "crawl00001", at: 500 });
    expect(page.state.crawl).toBeNull();
  });

  it("a player's page can't play, pause or stop one", async () => {
    const { page, play, sent } = await aPage("player");
    expect(page.playCrawl("Mine", "Look at me.", "fast", "lean")).toBe(false);
    page.previewCrawl("Mine", "Look at me.", "fast", "lean");
    expect(page.state.crawl).toBeNull();
    play("crawl00001");
    page.pauseCrawl();
    page.resumeCrawl();
    page.stopCrawl();
    expect(page.state.crawl).toMatchObject({ id: "crawl00001", since: Date.now() });
    expect(sent).toEqual([]);
  });

  it("the GM's Play sends the heading, the words, the speed and the look, tidied, and nothing shows until the room sends it back", async () => {
    const { page, sent } = await aPage("gm");
    expect(page.playCrawl("  ", `  ${RECAP}  \n\n\n`, "slow", "flat")).toBe(true);
    expect(sent).toEqual([{ t: "crawl", op: "play", title: "Last time…", text: RECAP, speed: "slow", look: "flat" }]);
    expect(page.state.crawl).toBeNull();
    // No words: nothing to send.
    expect(page.playCrawl("Last time…", "   ", "slow", "flat")).toBe(false);
    expect(sent).toHaveLength(1);
  });

  it("the GM can't play one while the connection is down, and is told so", async () => {
    const { page, sent } = await aPage("gm", { connected: false });
    expect(page.playCrawl("Last time…", RECAP, "medium", "lean")).toBe(false);
    expect(sent).toEqual([]);
    expect(page.state.toasts.at(-1)?.text).toBe("You're not connected, so the players wouldn't see it. Try again in a moment.");
  });

  it("the GM pauses, carries on and stops the one on screen for everyone, from where their own screen is", async () => {
    const { page, play, sent } = await aPage("gm");
    play("crawl00001");
    vi.advanceTimersByTime(7_000);
    page.pauseCrawl();
    expect(sent).toEqual([{ t: "crawl", op: "pause", id: "crawl00001", at: 7_000 }]);
    expect(page.state.crawl).toMatchObject({ at: 7_000, since: null });
    // The room's answer says the same: nothing jumps.
    page.onServer({ t: "crawl", op: "pause", id: "crawl00001", at: 7_000 });
    expect(page.state.crawl).toMatchObject({ at: 7_000, since: null });
    vi.advanceTimersByTime(60_000);
    page.resumeCrawl();
    expect(sent.at(-1)).toEqual({ t: "crawl", op: "resume", id: "crawl00001", at: 7_000 });
    expect(page.state.crawl).toMatchObject({ at: 7_000, since: Date.now() });
    page.stopCrawl();
    expect(sent.at(-1)).toEqual({ t: "crawl", op: "stop", id: "crawl00001" });
    expect(page.state.crawl).toBeNull();
  });

  it("a preview is the GM's alone: it plays, pauses and closes without a word to the room", async () => {
    const { page, sent } = await aPage("gm");
    page.previewCrawl("", `${RECAP}\n\n\n`, "fast", "flat");
    expect(page.state.crawl).toMatchObject({ title: "Last time…", text: RECAP, speed: "fast", look: "flat", preview: true, at: 0, since: Date.now() });
    vi.advanceTimersByTime(3_000);
    page.pauseCrawl();
    expect(page.state.crawl).toMatchObject({ at: 3_000, since: null });
    page.resumeCrawl();
    page.stopCrawl();
    expect(page.state.crawl).toBeNull();
    // It ends by itself too.
    page.previewCrawl("", RECAP, "fast", "lean");
    vi.advanceTimersByTime(crawlMs(RECAP, "fast"));
    expect(page.state.crawl).toBeNull();
    expect(sent).toEqual([]);
  });

  it("the real one takes a preview's place, and a newer one an older one's", async () => {
    const { page, play } = await aPage("gm");
    page.previewCrawl("", RECAP, "slow", "lean");
    vi.advanceTimersByTime(20_000);
    play("crawl00001", "fast");
    expect(page.state.crawl).toMatchObject({ id: "crawl00001", preview: false, at: 0 });
    // The preview's own end doesn't take the real one down early.
    vi.advanceTimersByTime(crawlMs(RECAP, "fast") - 1);
    expect(page.state.crawl?.id).toBe("crawl00001");
    vi.advanceTimersByTime(1);
    expect(page.state.crawl).toBeNull();
  });

  it("with reduced motion it's a still page, which stays until it's closed or the GM stops it", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(prefers-reduced-motion: reduce)" }));
    const { page, play } = await aPage("player");
    play("crawl00001");
    expect(page.state.crawl).toMatchObject({ still: true });
    vi.advanceTimersByTime(crawlMs(RECAP, "medium") + 60 * 60_000);
    expect(page.state.crawl).not.toBeNull();
    page.onServer({ t: "crawl", op: "stop", id: "crawl00001" });
    expect(page.state.crawl).toBeNull();
  });

  it("a table display has nobody to close it, so there it always ends by itself", async () => {
    vi.stubGlobal("matchMedia", (q: string) => ({ matches: q === "(prefers-reduced-motion: reduce)" }));
    const { page, play } = await aPage("player", { display: true });
    play("crawl00001");
    expect(page.state.crawl).toMatchObject({ still: true });
    vi.advanceTimersByTime(crawlMs(RECAP, "medium"));
    expect(page.state.crawl).toBeNull();
  });

  it("goes with the page: nothing is left running once the room is closed", async () => {
    const { page, play } = await aPage("player");
    play("crawl00001");
    page.dispose();
    expect(vi.getTimerCount()).toBe(0);
  });
});
