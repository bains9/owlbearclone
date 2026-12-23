// @vitest-environment happy-dom
// CRIT! and FUMBLE! (1 December 2026): a natural 20 on the handbook's 2d10 (both d10 show 10) fills
// the screen with CRIT! and a deep sound, a natural 2 (both show 1) with FUMBLE!. Which rolls count
// is critOf, the same as the chat's own words: a card's roll to hit, and the chat's 2d10, Advantage
// and Disadvantage, read off the go kept; never damage. Only rolls that come in live, only those the
// page is sent (a Hidden or To GM roll reaches the GM and the roller alone), one at a time, and each
// device can turn them off.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render, type Context, type FunctionComponent } from "preact";
import { act } from "preact/test-utils";
import { GUIDE } from "../src/client/guide";
import { RoomClient } from "../src/client/room/client";
import { attackLabel, critOf, critWho, critWords } from "../src/shared/characters";
import { rollDice, type Rng } from "../src/shared/dice";
import type { ChatMessage, RollResult } from "../src/shared/types";

const played: string[] = [];
vi.mock("../src/client/soundscape", async (original) => ({ ...(await original<object>()), playCritSound: (kind: string) => void played.push(kind) }));

const splash = await import("../src/client/critSplash");
const { LAND_WAIT_MS, SPLASH_GAP_MS, SPLASH_MS, SPLASH_WAITING, announce, clearSplashes, currentSplash, loadCritSplash, saveCritSplash, splashLine, splashOf, whenLanded } = splash;
// The page's parts, loaded as the test runs, so the type check of the tests doesn't take in the whole app.
const ui = <T>(file: string) => import(/* @vite-ignore */ `../src/client/ui/${file}`) as Promise<T>;
const { RollView } = await ui<{ RollView: FunctionComponent<{ message: ChatMessage }> }>("ChatPanel.tsx");
const { CritSplash } = await ui<{ CritSplash: FunctionComponent }>("CritSplash.tsx");
const { DiceThrow } = await ui<{ DiceThrow: FunctionComponent }>("DiceThrow.tsx");
const { RoomContext } = await ui<{ RoomContext: Context<RoomClient | null> }>("common.tsx");

/** Two d10 per go, as they land. */
function d10s(...faces: number[]): Rng {
  let i = 0;
  return () => faces[i++ % faces.length] - 1;
}
let n = 0;
const message = (roll: RollResult, text: string, extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `m${++n}`,
  ts: Date.now(),
  userId: "player1abcdef",
  name: "Ann",
  color: "#ff0000",
  role: "player",
  kind: "roll",
  text,
  roll,
  ...extra,
});
const TO_HIT = attackLabel("Testa", "Longbow", "to hit");
const toHit = (expr: string, ...faces: number[]) => message(rollDice(expr, d10s(...faces)), TO_HIT);
/** The chat's 2d10, Advantage and Disadvantage: no label. */
const tray = (expr: string, ...faces: number[]) => message(rollDice(expr, d10s(...faces)), "");

let kept: Map<string, string>;
beforeEach(() => {
  kept = new Map();
  vi.stubGlobal("localStorage", {
    getItem: (k: string) => kept.get(k) ?? null,
    setItem: (k: string, v: string) => void kept.set(k, v),
    removeItem: (k: string) => void kept.delete(k),
  });
});
afterEach(() => {
  vi.unstubAllGlobals();
});

describe("which rolls splash", () => {
  it("a card's roll to hit with both d10 at 10 is CRIT!, both at 1 FUMBLE!, named for the card", () => {
    expect(splashOf(toHit("2d10+3", 10, 10))).toMatchObject({ kind: "hit", who: "Testa" });
    expect(splashOf(toHit("2d10+3", 1, 1))).toMatchObject({ kind: "fail", who: "Testa" });
    expect(splashOf(toHit("2d10+3", 10, 9))).toBeNull();
    expect(splashOf(toHit("2d10+3", 1, 2))).toBeNull();
    expect(splashLine({ kind: "hit", who: "Testa" })).toBe("Testa — natural 20");
    expect(splashLine({ kind: "fail", who: "Testa" })).toBe("Testa — natural 2");
  });

  it("the chat's 2d10, with or without a bonus, splashes for whoever rolled it", () => {
    expect(splashOf(tray("2d10", 10, 10))).toMatchObject({ kind: "hit", who: "Ann" });
    expect(splashOf(tray("2d10+3", 10, 10))).toMatchObject({ kind: "hit", who: "Ann" });
    expect(splashOf(tray("2d10-2", 1, 1))).toMatchObject({ kind: "fail", who: "Ann" });
    expect(critWho({ text: "", name: "Ann" })).toBe("Ann");
  });

  it("advantage: only the go that's kept counts", () => {
    // 10,10 kept over 4,5: CRIT!
    expect(splashOf(tray("adv 2d10+3", 4, 5, 10, 10))).toMatchObject({ kind: "hit" });
    // 10,10 is the higher, so 1,1 is the go dropped: no FUMBLE!.
    expect(splashOf(tray("adv 2d10", 1, 1, 10, 10))?.kind).toBe("hit");
    expect(splashOf(tray("adv 2d10", 1, 1, 5, 6))).toBeNull();
    // From a card too.
    expect(splashOf(toHit("adv 2d10+3", 4, 5, 10, 10))).toMatchObject({ kind: "hit", who: "Testa" });
  });

  it("disadvantage: a natural 20 on the go dropped is nothing; a natural 2 kept is FUMBLE!", () => {
    expect(splashOf(tray("dis 2d10+3", 10, 10, 4, 5))).toBeNull();
    expect(splashOf(toHit("dis 2d10+3", 10, 10, 4, 5))).toBeNull();
    expect(splashOf(tray("dis 2d10", 1, 1, 9, 9))).toMatchObject({ kind: "fail" });
    expect(splashOf(toHit("dis 2d10", 9, 9, 1, 1))).toMatchObject({ kind: "fail", who: "Testa" });
    expect(splashOf(tray("dis 2d10", 6, 6, 1, 1))?.kind).toBe("fail");
  });

  it("never damage, nor any other dice: two 10s on a damage roll, from a card or picked in the chat", () => {
    for (const what of ["damage", "crit damage", "sneak damage", "crit sneak damage"] as const) {
      expect(splashOf(message(rollDice("2d10+3", d10s(10, 10)), attackLabel("Testa", "Greatclub", what))), what).toBeNull();
      expect(splashOf(message(rollDice("2d10", d10s(1, 1)), attackLabel("Testa", "Greatclub", what))), what).toBeNull();
    }
    // Picked dice that aren't the handbook's 2d10 alone.
    expect(splashOf(tray("2d10+1d6", 10, 10, 6))).toBeNull();
    expect(splashOf(tray("1d6+2d10", 6, 10, 10))).toBeNull();
    expect(splashOf(tray("3d10", 10, 10, 10))).toBeNull();
    expect(splashOf(message(rollDice("1d20", () => 19), ""))).toBeNull();
    expect(splashOf(message(rollDice("1d10", () => 9), "Initiative"))).toBeNull();
    // Some other label: a combat rest, say.
    expect(splashOf(message(rollDice("2d10", d10s(10, 10)), "Combat rest"))).toBeNull();
    // A message that isn't a roll.
    expect(splashOf({ ...tray("2d10", 10, 10), kind: "chat" })).toBeNull();
  });

  it("the chat says it in the same breath: the splash and the chat's words come from one rule", () => {
    const el = document.createElement("div");
    document.body.append(el);
    const rolls = [
      toHit("2d10+3", 10, 10),
      toHit("2d10+3", 1, 1),
      toHit("2d10+3", 7, 4),
      tray("2d10", 10, 10),
      tray("2d10+1", 1, 1),
      tray("adv 2d10", 10, 10, 3, 3),
      tray("dis 2d10", 10, 10, 3, 3),
      message(rollDice("2d10", d10s(10, 10)), attackLabel("Testa", "Greatclub", "damage")),
    ];
    for (const m of rolls) {
      render(h(RollView, { message: m }), el);
      const badge = el.querySelector(".roll-crit")?.textContent ?? null;
      const s = splashOf(m);
      expect(!!badge, m.roll!.expr).toBe(!!s);
      if (s) expect(badge).toBe(critWords(m, s.kind));
    }
    // A card's says what it means for the attack; the chat's own 2d10 (a save, maybe) just what it was.
    render(h(RollView, { message: toHit("2d10", 10, 10) }), el);
    expect(el.querySelector(".roll-crit")?.textContent).toBe("Critical hit!");
    render(h(RollView, { message: tray("2d10", 10, 10) }), el);
    expect(el.querySelector(".roll-crit")?.textContent).toBe("Natural 20!");
    render(h(RollView, { message: tray("2d10", 1, 1) }), el);
    expect(el.querySelector(".roll-crit")?.textContent).toBe("Natural 2!");
    expect(el.querySelector(".roll-crit")?.classList.contains("fail")).toBe(true);
    render(null, el);
    el.remove();
    expect(critOf(toHit("2d10", 1, 1))).toBe("fail");
  });

  it("each device can turn them off, splash and sound together; on unless it has", () => {
    expect(loadCritSplash()).toBe(true);
    saveCritSplash(false);
    expect(kept.get("tabletop-crit-splash")).toBe("0");
    expect(loadCritSplash()).toBe(false);
    expect(splashOf(toHit("2d10", 10, 10))).toBeNull();
    saveCritSplash(true);
    expect(splashOf(toHit("2d10", 10, 10))).not.toBeNull();
    // No storage (a private window): the page's own choice holds.
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("blocked");
      },
      setItem: () => {
        throw new Error("blocked");
      },
    });
    expect(loadCritSplash()).toBe(true);
    saveCritSplash(false);
    expect(loadCritSplash()).toBe(false);
    saveCritSplash(true);
  });
});

describe("one at a time", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    played.length = 0;
  });
  afterEach(() => {
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it("two close together play once each, the second after the first, each with its sound", () => {
    announce({ id: "q1", kind: "hit", who: "Testa" });
    announce({ id: "q2", kind: "fail", who: "Ann" });
    // The same roll twice is once.
    announce({ id: "q1", kind: "hit", who: "Testa" });
    expect(currentSplash()?.id).toBe("q1");
    expect(played).toEqual(["hit"]);
    vi.advanceTimersByTime(SPLASH_MS.hit - 1);
    expect(currentSplash()?.id).toBe("q1");
    vi.advanceTimersByTime(1);
    expect(currentSplash()).toBeNull();
    // A breath between them, and one arriving then waits too.
    announce({ id: "q3", kind: "hit", who: "Bo" });
    expect(currentSplash()).toBeNull();
    vi.advanceTimersByTime(SPLASH_GAP_MS);
    expect(currentSplash()?.id).toBe("q2");
    expect(played).toEqual(["hit", "fail"]);
    vi.advanceTimersByTime(SPLASH_MS.fail + SPLASH_GAP_MS);
    expect(currentSplash()?.id).toBe("q3");
    vi.advanceTimersByTime(SPLASH_MS.hit + SPLASH_GAP_MS);
    expect(currentSplash()).toBeNull();
    expect(played).toEqual(["hit", "fail", "hit"]);
  });

  it("a pile-up keeps only a few waiting: the chat still has them all", () => {
    for (let i = 0; i < SPLASH_WAITING + 4; i++) announce({ id: `p${i}`, kind: "hit", who: "Testa" });
    let shown = 0;
    for (let i = 0; i < 12; i++) {
      if (currentSplash()) shown++;
      vi.advanceTimersByTime(SPLASH_MS.hit + SPLASH_GAP_MS);
    }
    expect(shown).toBe(SPLASH_WAITING + 1);
  });

  it("leaving the room takes what's on screen and what's waiting, and dice still landing there bring nothing", () => {
    const landing = whenLanded({ id: "r0", kind: "hit", who: "Testa" });
    announce({ id: "r1", kind: "hit", who: "Testa" });
    announce({ id: "r2", kind: "fail", who: "Testa" });
    expect(currentSplash()?.id).toBe("r1");
    clearSplashes();
    expect(currentSplash()).toBeNull();
    landing();
    vi.advanceTimersByTime(LAND_WAIT_MS + SPLASH_MS.fail * 2);
    expect(currentSplash()).toBeNull();
    // The next room's own come as usual, for their full time.
    announce({ id: "r3", kind: "hit", who: "Testa" });
    expect(currentSplash()?.id).toBe("r3");
    vi.advanceTimersByTime(SPLASH_MS.hit - 1);
    expect(currentSplash()?.id).toBe("r3");
    expect(played).toEqual(["hit", "hit"]);
  });

  it("waits for its dice to land, and no longer than LAND_WAIT_MS should they never say", () => {
    const landed = whenLanded({ id: "w1", kind: "hit", who: "Testa" });
    expect(currentSplash()).toBeNull();
    landed();
    expect(currentSplash()?.id).toBe("w1");
    landed();
    vi.advanceTimersByTime(SPLASH_MS.hit + SPLASH_GAP_MS);
    whenLanded({ id: "w2", kind: "fail", who: "Testa" });
    vi.advanceTimersByTime(LAND_WAIT_MS - 1);
    expect(currentSplash()).toBeNull();
    vi.advanceTimersByTime(1);
    expect(currentSplash()?.id).toBe("w2");
  });
});

describe("on the page", () => {
  let el: HTMLElement;
  let room: RoomClient;
  const server = (msg: unknown) => (room as unknown as { onServer(m: unknown): void }).onServer(msg);
  beforeEach(() => {
    vi.useFakeTimers();
    played.length = 0;
    kept.set("tabletop-dice-3d", "0");
    el = document.createElement("div");
    document.body.append(el);
    room = new RoomClient("AbCdEf123456", { uid: "player1abcdef", name: "Ann", color: "#ff0000" });
    act(() => render(h(RoomContext.Provider, { value: room }, h("div", {}, h(DiceThrow, {}), h(CritSplash, {}))), el));
  });
  afterEach(() => {
    act(() => render(null, el));
    el.remove();
    vi.runAllTimers();
    vi.useRealTimers();
  });

  it("a roll that comes in live fills the screen, in the way of nothing, then goes", () => {
    act(() => server({ t: "chat", message: toHit("2d10+3", 10, 10) }));
    const s = el.querySelector(".crit-splash");
    expect(s?.classList.contains("crit-hit")).toBe(true);
    expect(s?.getAttribute("role")).toBe("status");
    expect(s?.querySelector(".crit-who")?.textContent).toBe("CRIT! Testa — natural 20");
    expect(s?.querySelectorAll(".crit-letter")).toHaveLength(5);
    expect(played).toEqual(["hit"]);
    act(() => void vi.advanceTimersByTime(SPLASH_MS.hit));
    expect(el.querySelector(".crit-splash")).toBeNull();
    act(() => server({ t: "chat", message: tray("dis 2d10", 1, 1, 8, 8) }));
    // After a breath.
    act(() => void vi.advanceTimersByTime(SPLASH_GAP_MS));
    expect(el.querySelector(".crit-splash.crit-fail .crit-who")?.textContent).toBe("FUMBLE! Ann — natural 2");
    expect(el.querySelectorAll(".crit-fail .crit-letter")).toHaveLength(7);
  });

  it("gone with the room: leaving it takes the splash away", () => {
    act(() => server({ t: "chat", message: toHit("2d10+3", 1, 1) }));
    expect(currentSplash()?.kind).toBe("fail");
    act(() => render(null, el));
    expect(currentSplash()).toBeNull();
  });

  it("not a roll that isn't one, nor damage", () => {
    act(() => server({ t: "chat", message: message(rollDice("2d10", d10s(10, 10)), attackLabel("Testa", "Greatclub", "damage")) }));
    act(() => server({ t: "chat", message: toHit("2d10", 10, 9) }));
    expect(el.querySelector(".crit-splash")).toBeNull();
    expect(played).toEqual([]);
  });

});

describe("the guide", () => {
  it("leads What's new with it, and Dice and chat says what it is and where to turn it off", () => {
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.intro).toContain("The latest updates came out on 23 December 2026.");
    const top = news.parts[10];
    expect(top.title).toBe("CRIT! and FUMBLE! across the screen (1 December 2026)");
    const words = [...top.steps, ...top.notes].join(" ");
    for (const w of ["**CRIT!**", "**FUMBLE!**", "natural 20", "natural 2", "**Crit and fumble splashes**", "full volume", "**Hidden**", "**To GM**", "damage"]) expect(words).toContain(w);
    const chat = GUIDE.find((s) => s.id === "dice-and-chat")!;
    const part = chat.parts.find((p) => p.title === "CRIT! and FUMBLE!")!;
    const all = [...part.steps, ...part.notes].join(" ");
    for (const w of ["**2d10**", "**Advantage**", "**Disadvantage**", "kept", "**Crit and fumble splashes**", "**Change your name or colour**", "ignores", "volume"]) expect(all).toContain(w);
  });
});
