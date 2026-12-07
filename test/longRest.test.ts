// A long rest gives HP back too (29 November 2026). The sheets' script's version 11 reads each
// character's "Long rest (8 hours)" (the HP their sheet works out from their class's hit die and
// CON), adds it to Current HP only at full body points (checked on the sheet as it is when it
// writes), never past Maximum HP, and takes it off again for Table's Undo, fatigue only. The GM
// gives it with a new day, on its own (Long rest for the party), or to one character from their
// card; each asks first (but the card), lists what everyone gets back, and can be undone. A player
// takes their own character's from their card too (playerLongRest.test.ts).
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUIDE } from "../src/client/guide";
import { REST_UNDO_MS, longRestHp, newPartyDay, partyRest, restLine, restTitle, undoRest } from "../src/client/party";
import { RoomClient } from "../src/client/room/client";
import { SCRIPT_VERSION, cleanCharacter, longRestGain, longRestHpOf, type Character } from "../src/shared/characters";
import { DEFAULT_SETTINGS, GM_OWNER } from "../src/shared/sanitize";
import type { Player } from "../src/shared/types";

const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string };
const read = (p: string) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const code = read("scripts/character-sheets.gs");
interface Party {
  longRestOnSheet(source: string, key: string, sheetId: string, fetcher: typeof fetch): Promise<{ hp: number; was: number; held: boolean } | { error: string }>;
  longRestBackOnSheet(source: string, key: string, sheetId: string, n: number, fetcher: typeof fetch): Promise<{ hp: number; was: number } | { error: string }>;
  sheetsAddressOk(source: string, url: URL): boolean;
}
const party = (await import(/* @vite-ignore */ "../src/worker/" + "characters")) as Party;

const SHEET = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd";
const OTHER = "1ZyXwVuTsRqPoNmLkJiHgFeDcBa9876543210zyxw";
const FOLDER = "folder123";
const KEY = "k".repeat(43);

afterEach(() => vi.restoreAllMocks());

describe("what a long rest gives back, as the sheet works it out", () => {
  it("is read from the sheet's Long rest (8 hours)", () => {
    expect(longRestHpOf("Regain 9 HP (must be at full body points)")).toBe(9);
    expect(longRestHpOf("Regain 12 HP (must be at full body points)")).toBe(12);
    expect(longRestHpOf(7)).toBe(7);
    for (const bad of ["", "Regain HP", "Pick a class", "Regain 0 HP", "Regain 900 HP", null, undefined, 3.5]) expect(longRestHpOf(bad)).toBeNull();
  });

  it("comes through cleanCharacter, and isn't there from an older script", () => {
    const c = cleanCharacter({ id: SHEET, name: "Gorran", hp: "22", maxHp: "40", bodyPoints: "4", longRest: "Regain 9 HP (must be at full body points)" })!;
    expect(c.longRestHp).toBe(9);
    expect("longRestHp" in cleanCharacter({ id: SHEET, name: "Gorran", hp: "22", maxHp: "40" })!).toBe(false);
    expect(SCRIPT_VERSION).toBe(11);
    expect(code).toContain(`const VERSION = ${SCRIPT_VERSION};`);
    expect(code).toContain("longRest: at(5, 'Long rest (8 hours)'),");
  });

  const who = (hp: number | null, over: Partial<Character> = {}) => ({ hp, maxHp: 40, bodyPoints: 4, longRestHp: 9, sp: null, maxSp: null, rest: null, ...over });

  it("is their HP, up to Maximum HP, only at full body points", () => {
    expect(longRestGain(who(22), "long")).toEqual({ hp: 9, held: false, sp: null });
    expect(longRestGain(who(35), "long").hp).toBe(5);
    expect(longRestGain(who(40), "long").hp).toBe(0);
    // At their body points exactly, they have them all: fatigue is what's gone.
    expect(longRestGain(who(4), "long")).toEqual({ hp: 9, held: false, sp: null });
    // Below them: some are lost, so no HP.
    expect(longRestGain(who(3), "long")).toEqual({ hp: 0, held: true, sp: null });
    // An older script, or HP the sheet doesn't say.
    expect(longRestGain(who(22, { longRestHp: undefined }), "long").hp).toBeNull();
    expect(longRestGain(who(null), "long").hp).toBeNull();
  });

  it("and the spell points of the kind of rest, up to their maximum", () => {
    const caster = who(22, { sp: 10, maxSp: 40, rest: { level: 5, con: 1, primary: 2 } });
    expect(longRestGain(caster, "long").sp).toBe(18);
    expect(longRestGain(caster, "successive").sp).toBe(24);
    expect(longRestGain({ ...caster, sp: 35 }, "long").sp).toBe(5);
    // Lost body points don't stop spell points coming back.
    expect(longRestGain({ ...caster, hp: 2 }, "long")).toEqual({ hp: 0, held: true, sp: 18 });
  });
});

/** A character sheet's Character tab as the script sees it, by its labels, with what's written to it. */
function sheetOf(cells: { hp: string; max?: string; body?: string; longRest?: string; formula?: string }) {
  const v = Array.from({ length: 160 }, () => Array<string>(8).fill(""));
  v[0][0] = "Gorran";
  v[12][5] = "Long rest (8 hours)";
  v[12][6] = cells.longRest ?? "Regain 9 HP (must be at full body points)";
  v[16][0] = "Current HP";
  v[16][1] = cells.hp;
  v[17][0] = "Maximum HP";
  v[17][1] = cells.max ?? "40";
  v[18][0] = "Body points";
  v[18][1] = cells.body ?? "4";
  const written: [number, number, number][] = [];
  const range = (a: string | number, col?: number) => {
    if (typeof a === "number")
      return {
        getFormula: () => cells.formula ?? "",
        getValue: () => (v[a - 1][col! - 1] === "" ? "" : Number(v[a - 1][col! - 1])),
        setValue: (x: number) => {
          written.push([a, col!, x]);
          v[a - 1][col! - 1] = String(x);
        },
      };
    // "A1:B160", "F1:G40", "A1:H160": the rows and columns asked for.
    const m = /^([A-Z])(\d+):([A-Z])(\d+)$/.exec(a)!;
    const c0 = m[1].charCodeAt(0) - 65, c1 = m[3].charCodeAt(0) - 65;
    return { getDisplayValues: () => v.slice(Number(m[2]) - 1, Number(m[4])).map((r) => r.slice(c0, c1 + 1)) };
  };
  return { v, written, sheet: { getRange: range } };
}

const longRestOn = new Function(`${code}\nreturn longRestOn;`)() as (sheet: unknown) => { hp?: number; was?: number; gain?: number; held?: boolean; error?: string };
const longRestBackOn = new Function(`${code}\nreturn longRestBackOn;`)() as (sheet: unknown, n: number) => { hp?: number; was?: number; error?: string };

describe("the script's long rest", () => {
  it("adds the sheet's own long-rest HP to Current HP, up to Maximum HP", () => {
    const s = sheetOf({ hp: "22" });
    expect(longRestOn(s.sheet)).toEqual({ hp: 31, was: 22, gain: 9 });
    expect(s.written).toEqual([[17, 2, 31]]);
    expect(longRestOn(sheetOf({ hp: "35" }).sheet)).toEqual({ hp: 40, was: 35, gain: 9 });
    const full = sheetOf({ hp: "40" });
    expect(longRestOn(full.sheet)).toEqual({ hp: 40, was: 40, gain: 9 });
    expect(full.written).toEqual([]);
  });

  it("gives nothing to someone below their body points, as the sheet is now", () => {
    const s = sheetOf({ hp: "3" });
    expect(longRestOn(s.sheet)).toEqual({ hp: 3, was: 3, gain: 9, held: true });
    expect(s.written).toEqual([]);
    expect(longRestOn(sheetOf({ hp: "4" }).sheet)).toMatchObject({ hp: 13, was: 4 });
  });

  it("never over a formula, nor without what the sheet says a long rest gives", () => {
    const formula = sheetOf({ hp: "22", formula: "=B18-B22" });
    expect(longRestOn(formula.sheet).error).toContain("works out Current HP itself");
    expect(formula.written).toEqual([]);
    expect(longRestOn(sheetOf({ hp: "" }).sheet).error).toContain("Current HP is empty");
    expect(longRestOn(sheetOf({ hp: "22", longRest: "" }).sheet).error).toContain("doesn’t say what a long rest gives back");
  });

  it("takes it back for Undo, but fatigue only: never into their body points", () => {
    const s = sheetOf({ hp: "31" });
    expect(longRestBackOn(s.sheet, 9)).toEqual({ hp: 22, was: 31 });
    expect(s.written).toEqual([[17, 2, 22]]);
    // Damage taken since: 9 off, but no lower than their body points.
    expect(longRestBackOn(sheetOf({ hp: "10" }).sheet, 9)).toEqual({ hp: 4, was: 10 });
    const lost = sheetOf({ hp: "2" });
    expect(longRestBackOn(lost.sheet, 9)).toEqual({ hp: 2, was: 2 });
    expect(lost.written).toEqual([]);
  });
});

/** The script's doPost, run on stand-ins for Google's services and a folder of sheets. */
function scriptWith(sheets: Record<string, ReturnType<typeof sheetOf>>, props: Record<string, string> = { FOLDER_ID: FOLDER, TABLE_KEY: KEY }) {
  const env = {
    PropertiesService: { getScriptProperties: () => ({ getProperty: (k: string) => props[k] ?? null, setProperty: (k: string, v: string) => void (props[k] = v) }) },
    DriveApp: {
      getFileById: (id: string) => {
        if (!sheets[id]) throw new Error("no file");
        let given = false;
        return { getId: () => id, isTrashed: () => false, getParents: () => ({ hasNext: () => !given, next: () => ((given = true), { getId: () => FOLDER }) }) };
      },
    },
    SpreadsheetApp: { openById: (id: string) => ({ getSheetByName: (n: string) => (n === "Character" ? sheets[id].sheet : null) }) },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    ContentService: { MimeType: { JSON: "json" }, createTextOutput: (t: string) => ({ setMimeType: () => t }) },
  };
  const doPost = new Function(...Object.keys(env), `${code}\nreturn doPost;`)(...Object.values(env)) as (e: unknown) => string;
  return (body: unknown) => JSON.parse(doPost({ postData: { contents: JSON.stringify(body) } })) as Record<string, unknown>;
}

describe("asking the script", () => {
  it("POST {key, id, longRest: true} gives the long rest; {longRestBack: n} takes it back", () => {
    const sheet = sheetOf({ hp: "22" });
    const post = scriptWith({ [SHEET]: sheet });
    expect(post({ key: KEY, id: SHEET, longRest: true })).toEqual({ hp: 31, was: 22, gain: 9 });
    expect(post({ key: KEY, id: SHEET, longRestBack: 9 })).toEqual({ hp: 22, was: 31 });
    expect(sheet.v[16][1]).toBe("22");
  });

  it("takes nothing with the wrong key, from outside the folder, or that isn't a number", () => {
    const sheet = sheetOf({ hp: "22" });
    const post = scriptWith({ [SHEET]: sheet });
    expect(post({ key: "x".repeat(43), id: SHEET, longRest: true }).error).toContain("key doesn’t match");
    expect(post({ key: KEY, id: OTHER, longRest: true }).error).toContain("can’t be opened");
    for (const n of [0, 101, 2.5, "nine"]) expect(post({ key: KEY, id: SHEET, longRestBack: n }).error).toBe("That isn’t a number of hit points.");
    // Not `true`: a spend of nothing, as an older script takes it (so Table knows one by its answer).
    expect(post({ key: KEY, id: SHEET, longRest: 9 }).error).toBe("That isn’t a number of spell points.");
    expect(sheet.written).toEqual([]);
  });
});

describe("the Worker", () => {
  const source = "https://script.example/exec";

  it("asks the GM's script with Tabletop's key, and knows an older script by its answer", async () => {
    const fetcher = vi.fn(async () => Response.json({ hp: 31, was: 22, gain: 9 }));
    expect(await party.longRestOnSheet(source, KEY, SHEET, fetcher as unknown as typeof fetch)).toEqual({ hp: 31, was: 22, held: false });
    expect(JSON.parse(String((fetcher.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ key: KEY, id: SHEET, longRest: true });
    const held = vi.fn(async () => Response.json({ hp: 3, was: 3, gain: 9, held: true }));
    expect(await party.longRestOnSheet(source, KEY, SHEET, held as unknown as typeof fetch)).toEqual({ hp: 3, was: 3, held: true });
    const old = vi.fn(async () => Response.json({ error: "That isn’t a number of spell points." }));
    expect(await party.longRestOnSheet(source, KEY, SHEET, old as unknown as typeof fetch)).toMatchObject({ error: expect.stringContaining("needs to update it") });
    const said = vi.fn(async () => Response.json({ error: "Their sheet works out Current HP itself, so it isn’t changed." }));
    expect(await party.longRestOnSheet(source, KEY, SHEET, said as unknown as typeof fetch)).toEqual({ error: "The HP wasn't added: Their sheet works out Current HP itself, so it isn’t changed." });
    const back = vi.fn(async () => Response.json({ hp: 22, was: 31 }));
    expect(await party.longRestBackOnSheet(source, KEY, SHEET, 9, back as unknown as typeof fetch)).toEqual({ hp: 22, was: 31 });
    expect(JSON.parse(String((back.mock.calls[0] as unknown as [string, RequestInit])[1].body))).toEqual({ key: KEY, id: SHEET, longRestBack: 9 });
  });

  it("Undo takes no more than a rest can give", () => {
    const index = read("src/worker/index.ts");
    expect(index).toContain("if (undo !== undefined && (typeof undo !== \"number\" || !Number.isInteger(undo) || undo < 1 || undo > MAX_HEAL))");
    expect(index).toContain("const done = undo !== undefined ? await longRestBackOnSheet(source, key, sheetId, undo) : await longRestOnSheet(source, key, sheetId);");
  });

  it("takes a stand-in for the script on this computer only, for trying it out locally", () => {
    const real = "https://script.google.com/macros/s/AKfycbTESTtestTESTtestTESTtest/exec";
    expect(party.sheetsAddressOk(real, new URL("https://table.example/api/characters/source"))).toBe(true);
    expect(party.sheetsAddressOk("http://localhost:8790/exec", new URL("http://localhost:5173/api/characters/source"))).toBe(true);
    expect(party.sheetsAddressOk("http://localhost:8790/exec", new URL("https://table.example/api/characters/source"))).toBe(false);
    expect(party.sheetsAddressOk("http://evil.example/exec", new URL("http://localhost:5173/api/characters/source"))).toBe(false);
  });
});

const gm: Player = { connId: "c1", userId: GM_OWNER, name: "GM", color: "#ff0000", role: "gm" };
const character = (id: string, name: string, over: Record<string, unknown> = {}) =>
  cleanCharacter({ id, name, hp: "22", maxHp: "40", bodyPoints: "4", longRest: "Regain 9 HP (must be at full body points)", ...over })!;

function page(characters: Character[]) {
  const room = new RoomClient("AbCdEf123456", { uid: gm.userId, name: gm.name, color: gm.color });
  room.store.set({ me: gm, room: { id: "AbCdEf123456", name: "Room", createdAt: 0, settings: { ...DEFAULT_SETTINGS } }, party: { configured: true, readAt: 1, characters } });
  vi.spyOn(room, "refreshParty").mockImplementation(async () => {});
  const chat = vi.spyOn(room, "sendChat").mockImplementation(() => {});
  return { room, chat };
}

/** Table's routes as the page asks them, answered as the sheets would: each sheet's HP and spell points. */
function sheetsAnswer(sheets: Record<string, { hp: number; sp?: number; maxSp?: number; held?: boolean }>) {
  return vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
    const url = String(input);
    const id = /\/api\/characters\/([^/]+)\//.exec(url)![1];
    const s = sheets[id];
    const body = JSON.parse(String(init?.body ?? "{}"));
    if (url.includes("/long-rest?")) {
      const was = s.hp;
      if (body.undo) s.hp = Math.max(4, s.hp - body.undo);
      else if (!s.held) s.hp = Math.min(40, s.hp + 9);
      return Response.json({ ok: true, hp: s.hp, was, ...(s.held && !body.undo ? { held: true } : {}) });
    }
    if (url.includes("/rest?")) return Response.json({ ok: true, sp: (s.sp = s.maxSp!) });
    if (url.includes("/spend?")) return Response.json({ ok: true, sp: (s.sp = s.sp! - body.spend) });
    return Response.json({ ok: true, prayed: {} });
  });
}
const calls = (spy: { mock: { calls: unknown[][] } }) =>
  spy.mock.calls.map(([u, i]) => [String(u).replace(/\?.*/, "").replace(/\/api\/characters\/([^/]+)\//, (_, id: string) => `${id === SHEET ? "a" : "b"}:`), (i as RequestInit).body ?? null]);

describe("the GM's long rest for the party", () => {
  it("with a new day: prayers cleared, spell points and HP back, and a line in the chat", async () => {
    const a = character(SHEET, "Nessa", { sp: "4", maxSp: "15", rest: { level: 3, con: 1, primary: 1 } });
    const b = character(OTHER, "Gorran", { hp: "3" });
    const { room, chat } = page([{ ...a, prayed: { Bless: 1 } }, b]);
    const sent = sheetsAnswer({ [SHEET]: { hp: 22, sp: 4, maxSp: 15 }, [OTHER]: { hp: 3, held: true } });
    expect(await newPartyDay(room, "long")).toEqual({ done: 2, error: null });
    expect(calls(sent)).toEqual(
      expect.arrayContaining([
        ["a:prayed", JSON.stringify({ newDay: true })],
        ["a:rest", JSON.stringify({ kind: "long" })],
        ["a:long-rest", "{}"],
        ["b:prayed", JSON.stringify({ newDay: true })],
        ["b:long-rest", "{}"],
      ]),
    );
    expect(sent).toHaveBeenCalledTimes(5);
    expect(room.state.party!.characters.map((c) => c.hp)).toEqual([31, 3]);
    expect(chat).toHaveBeenCalledWith("A new day's long rest: Nessa +9 HP (22 → 31), +11 SP; Gorran no HP back (lost body points).");
    expect(room.state.restUndo).toEqual([{ at: expect.any(Number), what: "day", characters: [{ id: SHEET, prayed: { Bless: 1 }, added: 11, hp: 9 }, { id: OTHER, prayed: {}, added: 0 }] }]);
  });

  it("on its own: prayers kept, ki full, and the HP of anyone the GM unticked left alone", async () => {
    const a = character(SHEET, "Hana", { ki: { max: 6, abilities: [] } });
    const b = character(OTHER, "Gorran");
    const { room, chat } = page([{ ...a, kiLeft: 2, prayed: { Bless: 1 } }, b]);
    const sent = sheetsAnswer({ [SHEET]: { hp: 22 }, [OTHER]: { hp: 22 } });
    await partyRest(room, { newDay: false, rest: "successive", noHp: [OTHER] });
    expect(calls(sent)).toEqual([
      ["a:prayed", JSON.stringify({ ki: 6 })],
      ["a:long-rest", "{}"],
    ]);
    expect(chat).toHaveBeenCalledWith("Successive long rest (8 hours): Hana +9 HP (22 → 31).");
    expect(room.state.restUndo.at(-1)).toMatchObject({ what: "rest", characters: [{ id: SHEET, kiLeft: 2, added: 0, hp: 9 }, { id: OTHER, added: 0 }] });
    expect("prayed" in room.state.restUndo.at(-1)!.characters[0]).toBe(false);
  });

  it("from one character's card: only them", async () => {
    const { room, chat } = page([character(SHEET, "Hana"), character(OTHER, "Gorran")]);
    const sent = sheetsAnswer({ [SHEET]: { hp: 22 }, [OTHER]: { hp: 22 } });
    await partyRest(room, { newDay: false, rest: "long", only: [OTHER] });
    expect(calls(sent)).toEqual([["b:long-rest", "{}"]]);
    expect(chat).toHaveBeenCalledWith("Long rest (8 hours): Gorran +9 HP (22 → 31).");
  });

  it("a new day with no rest changes no sheet, and says nothing in the chat", async () => {
    const { room, chat } = page([character(SHEET, "Hana")]);
    const sent = sheetsAnswer({ [SHEET]: { hp: 22 } });
    await newPartyDay(room, null);
    expect(calls(sent)).toEqual([["a:prayed", JSON.stringify({ newDay: true })]]);
    expect(chat).not.toHaveBeenCalled();
  });

  it("goes on when one part fails, and says the first thing that went wrong", async () => {
    const { room } = page([character(SHEET, "Hana", { sp: "4", maxSp: "15", rest: { level: 3, con: 1, primary: 1 } })]);
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) =>
      String(input).includes("/rest?")
        ? Response.json({ error: "Their sheet works out Current spell points itself, so it isn’t changed." }, { status: 502 })
        : String(input).includes("/long-rest?")
          ? Response.json({ ok: true, hp: 31, was: 22 })
          : Response.json({ ok: true, prayed: {} }),
    );
    expect(await partyRest(room, { newDay: false, rest: "long" })).toEqual({ done: 1, error: "Their sheet works out Current spell points itself, so it isn’t changed." });
    expect(room.state.party!.characters[0].hp).toBe(31);
  });

  it("is taken back, newest first: the HP and spell points it gave off again", async () => {
    const a = character(SHEET, "Nessa", { sp: "4", maxSp: "15", rest: { level: 3, con: 1, primary: 1 } });
    const { room, chat } = page([a]);
    const sheets = { [SHEET]: { hp: 22, sp: 4, maxSp: 15 } };
    const sent = sheetsAnswer(sheets);
    await newPartyDay(room, "long");
    await partyRest(room, { newDay: false, rest: "long" });
    expect(room.state.restUndo.map((u) => u.what)).toEqual(["day", "rest"]);
    expect(sheets[SHEET].hp).toBe(40);
    sent.mockClear();
    chat.mockClear();
    expect(await undoRest(room)).toBeNull();
    // The second rest gave 9 HP (31 → 40) and no spell points (they were full).
    expect(calls(sent)).toEqual([["a:long-rest", JSON.stringify({ undo: 9 })]]);
    expect(chat).toHaveBeenCalledWith("The long rest is taken back: HP and spell points as they were.");
    expect(room.state.restUndo.map((u) => u.what)).toEqual(["day"]);
    sent.mockClear();
    await undoRest(room);
    expect(calls(sent)).toEqual([
      ["a:spend", JSON.stringify({ spend: 11 })],
      ["a:long-rest", JSON.stringify({ undo: 9 })],
    ]);
    expect(sheets[SHEET]).toMatchObject({ hp: 22, sp: 4 });
    expect(room.state.restUndo).toEqual([]);
  });

  it("from the card's own call: their HP shown here at once", async () => {
    const { room } = page([character(SHEET, "Hana")]);
    vi.spyOn(globalThis, "fetch").mockImplementation(async () => Response.json({ ok: true, hp: 31, was: 22 }));
    expect(await longRestHp(room, room.state.party!.characters[0])).toEqual({ hp: 31, was: 22, held: false });
    expect(room.state.party!.characters[0].hp).toBe(31);
  });
});

describe("the chat's line", () => {
  it("says who got what back, and when nobody had anything to get back", () => {
    expect(restTitle({ newDay: false, rest: "long" })).toBe("Long rest (8 hours)");
    expect(restTitle({ newDay: true, rest: "successive" })).toBe("A new day's successive long rest");
    expect(restLine("Long rest (8 hours)", [{ name: "Nessa", sp: 4 }, { name: "Gorran" }])).toBe("Long rest (8 hours): Nessa +4 SP.");
    expect(restLine("Long rest (8 hours)", [{ name: "Gorran" }])).toBe("Long rest (8 hours): nobody had HP or spell points to get back.");
  });
});

describe("on the page", () => {
  it("New day and Long rest for the party ask first, list what each gets back, and can be undone", () => {
    const ui = read("src/client/ui/PartySection.tsx");
    for (const words of ["New day for the party", "Long rest for the party", "Start the new day", "Give the long rest", "Cancel", "Undo the {undo.what === \"rest\" ? \"long rest\" : \"new day\"}"]) expect(ui).toContain(words);
    expect(ui).toContain("onClick={() => ask(\"day\")}");
    expect(ui).toContain("onClick={() => ask(\"rest\")}");
    expect(ui).toContain("<RestRow key={c.id} c={c} kind={kind} noHp={noHp.includes(c.id)}");
    expect(ui).toContain('{g.held ? "no HP back: lost body points" : g.hp === 0 ? "HP full" : "HP: their sheets\' script needs updating"}');
    expect(REST_UNDO_MS).toBe(30 * 60 * 1000);
  });

  it("the card's Long rest is the GM's and their player's, for that one character", () => {
    const card = read("src/client/ui/CharacterCard.tsx");
    expect(card).toContain('const gain = mayPray(room, c) ? longRestGain(c, "long") : null;');
    // The GM's whenever they're below full; a player's while the rest would give them something.
    expect(card).toContain("const canRest = !!gain && (gm || !!gain.hp || !!gain.sp || needKi);");
    expect(card).toContain('partyRest(room, { newDay: false, rest: "long", only: [c.id] })');
    expect(card).not.toContain("BatteryFull");
  });

  it("is in the guide", () => {
    expect(GUIDE[0].parts[12].title).toBe("GM: a long rest gives HP back too (29 November 2026)");
    const part = GUIDE.flatMap((s) => s.parts).find((p) => p.title === "A long rest, and a new day (GM)")!;
    const all = JSON.stringify(part);
    for (const words of ["**Long rest for the party**", "**Long rest (8 hours)**", "only at full body points", "Untick", "**Undo the long rest**"]) expect(all).toContain(words);
    expect(JSON.stringify(GUIDE)).toContain("version 11 (29 November 2026)");
  });

  // 6 December 2026: the card's button shows whenever HP, spell points or ki are below full, not
  // only when the rest would give something. A character whose body points are down, or whose
  // sheet's script is older than 11, still gets the button, with the label saying why no HP.
  it("shows on the card whenever HP, spell points or ki are needed, and says when the HP is held", () => {
    const card = read("src/client/ui/CharacterCard.tsx");
    expect(card).toContain("const needHp = c.hp !== null && c.maxHp !== null && c.hp < c.maxHp;");
    expect(card).toContain("const needSp = c.sp !== null && c.maxSp !== null && c.sp < c.maxSp;");
    expect(card).toContain("const needKi = !!c.ki && kiLeft(c) < c.ki.max;");
    expect(card).toContain('gain.held ? "HP held" : gain.hp === null ? "HP (sheet script 11)" : ""');
    expect(card).toContain("heal those first");
    expect(card).toContain("older than version 11");
    // A rest that gives nothing says why, not that it's on their sheet.
    expect(card).toContain("!gain || gain.hp || needSp || needKi");
    expect(card).toContain("got no HP back: they've lost body points, so heal those first.");
    expect(card).toContain("error ?? noRest ??");
    // The gain itself is unchanged: held body points give no HP, and an old script gives null.
    const base = { hp: 27, maxHp: 49, sp: null, maxSp: null, rest: null } as unknown as Character;
    expect(longRestGain({ ...base, bodyPoints: 30, longRestHp: 9 }, "long")).toMatchObject({ hp: 0, held: true });
    expect(longRestGain({ ...base, bodyPoints: 20 }, "long")).toMatchObject({ hp: null, held: false });
    expect(longRestGain({ ...base, bodyPoints: 20, longRestHp: 9 }, "long")).toMatchObject({ hp: 9, held: false });
    expect(GUIDE[0].parts[0].title).toBe("Long rest on your own character's card (6 December 2026)");
    const entry = JSON.stringify(GUIDE[0].parts[0]);
    for (const words of ["**Undo the long rest**", "**I play**", "**HP held**", "**HP (sheet script 11)**", "below full", "**Set up the character sheets (GM)**"]) expect(entry).toContain(words);
  });
});
