// @vitest-environment happy-dom
// Advantage and disadvantage by the group's handbook (30 November 2026): the whole roll made twice,
// 2d10 and its modifier each time, and the better total kept (advantage) or the worse
// (disadvantage). Not D&D's 2d20, and not "4d10kh2" (the best two of four single dice). A critical
// hit or failure is read off the kept go only. The chat shows both goes, the one not kept struck
// through; the 3D dice throw both and fade the one not kept. Advantage and Disadvantage in the chat
// roll 2d10 (or the picked dice) twice; the cards' Adv and Dis do it for their next roll.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { h, render, type Context, type FunctionComponent } from "preact";
import { act } from "preact/test-utils";
import { GUIDE } from "../src/client/guide";
import { notKeptDice, throwNotation, MAX_THROWN } from "../src/client/dice3d";
import { RoomClient } from "../src/client/room/client";
import { rollWords, totalOutline } from "../src/client/ui/diceLook";
import { canTwice, twiceRoll, twiceTitle } from "../src/client/ui/dicePool";
import { attackLabel, cleanCharacter, critOf, type Character } from "../src/shared/characters";
import { DiceError, rollDice, twiceExpr, twiceOf, type Rng } from "../src/shared/dice";
import type { ChatMessage, Player, RollResult, TokenItem } from "../src/shared/types";

// The panel and the cards, rendered: loaded as the test runs, so the type check of the tests
// doesn't take in the whole app (it has its own).
const ui = <T>(file: string) => import(/* @vite-ignore */ `../src/client/ui/${file}`) as Promise<T>;
const { ChatPanel, RollView } = await ui<{ ChatPanel: FunctionComponent; RollView: FunctionComponent<{ message: ChatMessage }> }>("ChatPanel.tsx");
const { CharacterCard, cardRoll, critPending } = await ui<{
  CharacterCard: FunctionComponent<{ c: Character }>;
  cardRoll(expr: string, keep: "higher" | "lower" | null): string;
  critPending(messages: readonly ChatMessage[], userId: string | undefined, who: string, weapon: string): boolean;
}>("CharacterCard.tsx");
const { MonsterCard } = await ui<{ MonsterCard: FunctionComponent<{ token: TokenItem }> }>("MonsterCard.tsx");
const { RoomContext } = await ui<{ RoomContext: Context<RoomClient | null> }>("common.tsx");
const all = <E extends Element>(root: ParentNode, selector: string) => Array.from(root.querySelectorAll<E>(selector));

/** An RNG that returns a fixed sequence of 0-based values (a die's face, less one). */
function seq(...values: number[]): Rng {
  let i = 0;
  return (max) => {
    const v = values[i++ % values.length];
    if (v >= max) throw new Error(`test value ${v} out of range for ${max}`);
    return v;
  };
}
/** Two d10 per go: faces, as they land. */
const d10s = (...faces: number[]) => seq(...faces.map((f) => f - 1));
const dice = (r: RollResult, go?: 0 | 1) => (go === undefined ? r.terms : r.twice!.rolls[go].terms).flatMap((t) => (t.kind === "dice" ? t.rolls.map((d) => d.v) : []));
const message = (roll: RollResult, text = "Testa: Longbow to hit", extra: Partial<ChatMessage> = {}): ChatMessage => ({
  id: `m${Math.random()}`,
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

describe("a roll made twice", () => {
  it("is written adv or dis, before the roll or after it, and in full", () => {
    expect(twiceOf("adv 2d10+3")).toEqual({ expr: "2d10+3", keep: "higher" });
    expect(twiceOf("Advantage: 2d10 + 3")).toEqual({ expr: "2d10 + 3", keep: "higher" });
    expect(twiceOf("2d10+3 dis")).toEqual({ expr: "2d10+3", keep: "lower" });
    expect(twiceOf("disadvantage 1d6")).toEqual({ expr: "1d6", keep: "lower" });
    expect(twiceOf("DISADV 1d6")).toEqual({ expr: "1d6", keep: "lower" });
    for (const plain of ["2d10+3", "d20", "2d20kh1", "adv", "dis", "adv2d10", "advance 2d10"]) expect(twiceOf(plain), plain).toBeNull();
    expect(twiceExpr("higher", "2d10+3")).toBe("adv 2d10+3");
    expect(twiceExpr("lower", "1d6")).toBe("dis 1d6");
  });

  it("advantage: two goes of the whole roll, modifier on each, the higher total kept", () => {
    // First go 3+4+3 = 10, second 9+8+3 = 20: the second is kept.
    const r = rollDice("adv 2d10+3", d10s(3, 4, 9, 8));
    expect(r.expr).toBe("adv 2d10+3");
    expect(r.twice?.keep).toBe("higher");
    expect(r.twice?.rolls.map((g) => g.total)).toEqual([10, 20]);
    expect(r.twice?.kept).toBe(1);
    expect(r.total).toBe(20);
    // The roll's own dice are the kept go's: whatever reads them reads that one.
    expect(dice(r)).toEqual([9, 8]);
    expect(dice(r, 0)).toEqual([3, 4]);
    expect(r.terms).toBe(r.twice?.rolls[1].terms);
  });

  it("disadvantage: the lower total kept", () => {
    const r = rollDice("dis 2d10+3", d10s(3, 4, 9, 8));
    expect(r.twice?.kept).toBe(0);
    expect(r.total).toBe(10);
    expect(dice(r)).toEqual([3, 4]);
  });

  it("is not the best two of four dice: 10,1 then 6,6 keeps 12, where 4d10kh2 would make 16", () => {
    const r = rollDice("adv 2d10", d10s(10, 1, 6, 6));
    expect(r.total).toBe(12);
    expect(rollDice("4d10kh2", d10s(10, 1, 6, 6)).total).toBe(16);
  });

  it("a tie keeps the first go; a minus modifier is on each go", () => {
    expect(rollDice("adv 2d10", d10s(5, 5, 4, 6)).twice?.kept).toBe(0);
    expect(rollDice("dis 2d10", d10s(5, 5, 4, 6)).twice?.kept).toBe(0);
    const hurt = rollDice("dis 2d10-2", d10s(6, 6, 2, 3));
    expect(hurt.twice?.rolls.map((g) => g.total)).toEqual([10, 3]);
    expect(hurt.total).toBe(3);
  });

  it("works with any dice (a ranger's herbs, a sneak attack rolled at advantage)", () => {
    const r = rollDice("adv 1d6+4d6", seq(0, 0, 0, 0, 0, 5, 5, 5, 5, 5));
    expect(r.twice?.rolls.map((g) => g.total)).toEqual([5, 30]);
    expect(r.total).toBe(30);
    expect(rollDice("2d6+1 adv", seq(0, 0, 1, 1)).expr).toBe("adv 2d6+1");
  });

  it("holds half as many dice as one roll, and reads the roll inside as any other", () => {
    expect(() => rollDice("adv 100d6+1d6", seq(0))).toThrow(DiceError);
    expect(() => rollDice("adv 100d6+1d6", seq(0))).toThrow("At most 100 dice in a roll made twice");
    expect(rollDice("adv 50d6+50d6", seq(0)).twice?.rolls[0].terms).toHaveLength(2);
    expect(() => rollDice("adv nonsense", seq(0))).toThrow(DiceError);
  });

  it("a roll that isn't made twice is as before", () => {
    const r = rollDice("2d10+3", d10s(3, 4));
    expect(r.twice).toBeUndefined();
    expect(r).toEqual({ expr: "2d10+3", total: 10, terms: r.terms });
  });
});

describe("a critical hit, on the kept go only", () => {
  const crit = (expr: string, ...faces: number[]) => critOf(message(rollDice(expr, d10s(...faces))));

  it("advantage: a natural 20 kept is a critical hit; a double 1 not kept is nothing", () => {
    expect(crit("adv 2d10+3", 4, 5, 10, 10)).toBe("hit");
    expect(crit("adv 2d10+3", 1, 1, 5, 6)).toBeNull();
    // A critical failure at advantage only when both goes are double 1.
    expect(crit("adv 2d10+3", 1, 1, 1, 1)).toBe("fail");
  });

  it("disadvantage: a natural 20 not kept is nothing; a double 1 kept is a critical failure", () => {
    expect(crit("dis 2d10+3", 10, 10, 3, 4)).toBeNull();
    expect(crit("dis 2d10+3", 1, 1, 9, 9)).toBe("fail");
    expect(crit("dis 2d10+3", 10, 10, 10, 10)).toBe("hit");
  });

  it("the damage button then rolls crit damage, as after any natural 20 to hit", () => {
    const hit = message(rollDice("adv 2d10+3", d10s(4, 5, 10, 10)), attackLabel("Testa", "Longbow", "to hit"));
    expect(critPending([hit], "player1abcdef", "Testa", "Longbow")).toBe(true);
    const missed = message(rollDice("dis 2d10+3", d10s(10, 10, 4, 5)), attackLabel("Testa", "Longbow", "to hit"));
    expect(critPending([missed], "player1abcdef", "Testa", "Longbow")).toBe(false);
  });

  it("the total's outline reads the kept dice only", () => {
    expect(totalOutline(rollDice("dis 1d6", seq(5, 2)))).toBeNull();
    expect(totalOutline(rollDice("adv 1d6", seq(2, 5)))).toBe("hit");
  });
});

describe("in the chat", () => {
  let el: HTMLElement;
  beforeEach(() => {
    el = document.createElement("div");
    document.body.append(el);
  });
  afterEach(() => {
    render(null, el);
    el.remove();
  });

  it("reads as the roll at advantage or disadvantage", () => {
    expect(rollWords(rollDice("adv 2d10+3", d10s(3, 4, 9, 8)))).toBe("2d10+3 at advantage");
    expect(rollWords(rollDice("dis 1d6", seq(1, 2)))).toBe("1d6 at disadvantage");
    expect(rollWords(rollDice("2d10+3", d10s(3, 4)))).toBe("2d10+3");
  });

  it("shows both goes with their totals, the one not kept struck through, and the kept total", () => {
    const r = rollDice("adv 2d10+3", d10s(3, 4, 9, 8));
    render(h(RollView, { message: message(r) }), el);
    expect(el.querySelector(".roll-total")?.textContent).toBe("20");
    expect(el.querySelector(".roll-expr")?.textContent).toBe("Testa: Longbow to hit · 2d10+3 at advantage");
    const goes = all(el, ".roll-go");
    expect(goes).toHaveLength(2);
    expect(goes.map((g) => g.querySelector(".roll-go-total")?.textContent)).toEqual(["10", "20"]);
    expect(goes.map((g) => g.classList.contains("not-kept"))).toEqual([true, false]);
    expect(goes[0].querySelector(".roll-go-note")?.textContent).toBe("not kept");
    expect(goes[1].querySelector(".roll-go-note")).toBeNull();
    expect(all(goes[0], ".die-num").map((d) => d.textContent)).toEqual(["3", "4"]);
    expect(all(goes[1], ".die-num").map((d) => d.textContent)).toEqual(["9", "8"]);
  });

  it("a natural 20 not kept is no critical hit in the chat", () => {
    render(h(RollView, { message: message(rollDice("dis 2d10+3", d10s(10, 10, 4, 5))) }), el);
    expect(el.querySelector(".roll-crit")).toBeNull();
    render(h(RollView, { message: message(rollDice("adv 2d10+3", d10s(4, 5, 10, 10))) }), el);
    expect(el.querySelector(".roll-crit")?.textContent).toBe("Critical hit!");
  });

  it("a roll made once shows one row of dice, as before", () => {
    render(h(RollView, { message: message(rollDice("2d10+3", d10s(3, 4))) }), el);
    expect(el.querySelectorAll(".roll-go")).toHaveLength(0);
    expect(el.querySelectorAll(".roll-dice")).toHaveLength(1);
  });
});

describe("the 3D dice", () => {
  it("throw both goes, in the order rolled, and fade the one not kept", () => {
    const adv = rollDice("adv 2d10+3", d10s(3, 4, 9, 8));
    expect(throwNotation(adv)).toBe("4d10@3,4,9,8");
    expect(notKeptDice(adv)).toEqual([0, 1]);
    const dis = rollDice("dis 1d8+1d6", seq(7, 5, 0, 0));
    expect(throwNotation(dis)).toBe("1d8+1d6+1d8+1d6@8,6,1,1");
    expect(notKeptDice(dis)).toEqual([0, 1]);
    const second = rollDice("dis 1d20", seq(1, 9));
    expect(notKeptDice(second)).toEqual([1]);
  });

  it("a roll made once fades nothing; past the most thrown, only what's thrown counts", () => {
    expect(notKeptDice(rollDice("2d10", d10s(3, 4)))).toEqual([]);
    const many = rollDice("adv 20d6", seq(5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 5, 0));
    expect(many.twice?.kept).toBe(0);
    expect(notKeptDice(many)).toEqual(Array.from({ length: MAX_THROWN - 20 }, (_, i) => 20 + i));
  });
});

describe("the chat's buttons", () => {
  it("roll 2d10 twice with nothing picked, the picked dice twice with some, the bonus on each go", () => {
    expect(twiceRoll({}, "higher")).toBe("adv 2d10");
    expect(twiceRoll({}, "lower", "+3")).toBe("dis 2d10+3");
    expect(twiceRoll({ 6: 1, 8: 2 }, "higher", "-1")).toBe("adv 1d6+2d8-1");
    expect(twiceTitle({}, "higher", "+3")).toMatch(/^Roll 2d10\+3 twice and keep the higher total \(the handbook's advantage\)/);
    expect(twiceTitle({ 6: 4 }, "lower")).toBe("Roll the picked dice, 4d6, twice and keep the lower total");
    expect(canTwice({ 6: 100 })).toBe(true);
    expect(canTwice({ 6: 100, 8: 1 })).toBe(false);
    expect(twiceTitle({ 6: 100, 8: 1 }, "higher")).toBe("At most 100 dice can be rolled twice");
  });

  describe("in the panel", () => {
    let el: HTMLElement;
    let room: RoomClient;
    let rolled: { expr: string; opts: unknown }[];
    beforeEach(() => {
      el = document.createElement("div");
      document.body.append(el);
      room = new RoomClient("AbCdEf123456", { uid: "player1abcdef", name: "Ann", color: "#ff0000" });
      const me: Player = { connId: "c1", userId: "player1abcdef", name: "Ann", color: "#ff0000", role: "player" };
      room.store.set({ me, players: [me] });
      rolled = [];
      vi.spyOn(room, "roll").mockImplementation((expr, opts) => void rolled.push({ expr, opts }));
      act(() => render(h(RoomContext.Provider, { value: room }, h(ChatPanel, {})), el));
    });
    afterEach(() => {
      act(() => render(null, el));
      el.remove();
    });
    const button = (label: string) => all<HTMLButtonElement>(el, "button").find((b) => b.textContent?.trim() === label)!;
    const type = (input: HTMLInputElement, value: string) =>
      act(() => {
        input.value = value;
        input.dispatchEvent(new Event("input", { bubbles: true }));
      });

    it("2d10, Advantage and Disadvantage, with the modifier box, and say so", () => {
      type(el.querySelector<HTMLInputElement>(".mod-input")!, "3");
      expect(button("Advantage").title).toBe("Roll 2d10+3 twice and keep the higher total (the handbook's advantage). Pick dice first to roll those twice instead");
      act(() => button("2d10").click());
      act(() => button("Advantage").click());
      act(() => button("Disadvantage").click());
      expect(rolled.map((r) => r.expr)).toEqual(["2d10+3", "adv 2d10+3", "dis 2d10+3"]);
    });

    it("with dice picked, Advantage rolls those twice and puts them back", () => {
      const d6 = () => el.querySelector<HTMLButtonElement>('button[title="Pick a d6 to roll"]')!;
      act(() => d6().click());
      act(() => d6().click());
      expect(button("Advantage").title).toBe("Roll the picked dice, 2d6, twice and keep the higher total");
      act(() => button("Advantage").click());
      expect(rolled.map((r) => r.expr)).toEqual(["adv 2d6"]);
      expect(el.querySelector(".dice-hint")).not.toBeNull();
    });

    it("To GM still makes them private", () => {
      act(() => el.querySelector<HTMLInputElement>(".secret-toggle input")!.click());
      act(() => button("Disadvantage").click());
      expect(rolled).toEqual([{ expr: "dis 2d10", opts: { private: true } }]);
    });
  });
});

describe("the cards' Adv and Dis", () => {
  const SHEET = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd";
  let el: HTMLElement;
  let room: RoomClient;
  let rolled: { expr: string; opts: { label?: string; private?: boolean } }[];
  beforeEach(() => {
    el = document.createElement("div");
    document.body.append(el);
    room = new RoomClient("AbCdEf123456", { uid: "gm1abcdefghi", name: "GM", color: "#00ff00" });
    const me: Player = { connId: "c1", userId: "gm1abcdefghi", name: "GM", color: "#00ff00", role: "gm" };
    room.store.set({ me, players: [me] });
    rolled = [];
    vi.spyOn(room, "roll").mockImplementation((expr, opts) => void rolled.push({ expr, opts: opts ?? {} }));
    try {
      localStorage.setItem("tabletop-card-folded", "0");
    } catch {
      // Open by default on a wide window.
    }
  });
  afterEach(() => {
    act(() => render(null, el));
    el.remove();
  });
  const button = (text: string) => all<HTMLButtonElement>(el, "button").find((b) => b.textContent?.replace(/\s+/g, " ").trim() === text);
  const shown = (r: { messages?: ChatMessage[] }) => act(() => room.store.set(r));

  it("as cardRoll makes them: the roll itself, or made twice", () => {
    expect(cardRoll("2d10+3", null)).toBe("2d10+3");
    expect(cardRoll("2d10+3", "higher")).toBe("adv 2d10+3");
    expect(cardRoll("1d8+10", "lower")).toBe("dis 1d8+10");
  });

  it("a character's: Adv for the next roll (to hit or damage), then back to normal", () => {
    const c: Character = cleanCharacter({ id: SHEET, name: "Testa Brightwood", attacks: [{ weapon: "Longbow", damage: "1d8", toHit: "+3 missile", range: "", bonus: "dmg +1" }] })!;
    act(() => render(h(RoomContext.Provider, { value: room }, h(CharacterCard, { c })), el));
    expect(button("2d10+3")).toBeTruthy();
    act(() => button("Adv")!.click());
    expect(button("Adv")!.getAttribute("aria-pressed")).toBe("true");
    expect(button("adv2d10+3")?.title).toBe("Roll 2d10+3 to hit twice, keeping the higher total (advantage) (a natural 20 is a critical hit, a natural 2 a critical failure)");
    act(() => button("adv2d10+3")!.click());
    expect(rolled.at(-1)).toEqual({ expr: "adv 2d10+3", opts: { label: "Testa: Longbow to hit", character: SHEET } });
    // One roll, then back to normal.
    expect(button("Adv")!.getAttribute("aria-pressed")).toBe("false");
    act(() => button("2d10+3")!.click());
    expect(rolled.at(-1)?.expr).toBe("2d10+3");
    // Dis for damage; pressing it twice lets it go.
    act(() => button("Dis")!.click());
    act(() => button("Dis")!.click());
    expect(button("Dis")!.getAttribute("aria-pressed")).toBe("false");
    act(() => button("Dis")!.click());
    act(() => button("dis1d8+1")!.click());
    expect(rolled.at(-1)).toEqual({ expr: "dis 1d8+1", opts: { label: "Testa: Longbow damage", character: SHEET } });
  });

  it("a natural 20 on the kept go still makes the damage button crit damage", () => {
    const c: Character = cleanCharacter({ id: SHEET, name: "Testa Brightwood", attacks: [{ weapon: "Longbow", damage: "1d8", toHit: "+3 missile", range: "", bonus: "dmg +1" }] })!;
    act(() => render(h(RoomContext.Provider, { value: room }, h(CharacterCard, { c })), el));
    shown({ messages: [message(rollDice("adv 2d10+3", d10s(4, 5, 10, 10)), "Testa: Longbow to hit", { userId: "gm1abcdefghi" })] });
    expect(button("Crit 1d8+9")).toBeTruthy();
    act(() => button("Adv")!.click());
    act(() => button("advCrit 1d8+9")!.click());
    expect(rolled.at(-1)).toEqual({ expr: "adv 1d8+9", opts: { label: "Testa: Longbow crit damage", character: SHEET } });
    // A natural 20 on the go not kept isn't one.
    shown({ messages: [message(rollDice("dis 2d10+3", d10s(10, 10, 4, 5)), "Testa: Longbow to hit", { userId: "gm1abcdefghi" })] });
    expect(button("1d8+1")).toBeTruthy();
  });

  it("a monster's: the same, and Hidden still keeps its rolls to the GM", () => {
    try {
      localStorage.setItem("tabletop-monster-rolls-hidden", "1");
    } catch {
      // Hidden is ticked below if storage isn't there.
    }
    const t = { id: "tok1", kind: "token", sceneId: "s1", z: 0, owner: "gm1abcdefghi", x: 0, y: 0, size: 1, rotation: 0, assetId: null, color: "#888", label: "Goblin", hidden: false, locked: false, rings: [] } as TokenItem;
    act(() => room.store.set({ tokenStats: { tok1: { hp: 7, maxHp: 7, ac: "6", init: 0, attacks: [{ name: "Scimitar", toHit: 2, dice: "1d6", damage: 0 }] } } }));
    act(() => render(h(RoomContext.Provider, { value: room }, h(MonsterCard, { token: t })), el));
    const hidden = el.querySelector<HTMLInputElement>(".monster-hidden input")!;
    if (!hidden.checked) act(() => hidden.click());
    act(() => button("Dis")!.click());
    act(() => button("dis2d10+2")!.click());
    expect(rolled.at(-1)).toEqual({ expr: "dis 2d10+2", opts: { label: "Goblin: Scimitar to hit", private: true } });
    expect(button("Dis")!.getAttribute("aria-pressed")).toBe("false");
    act(() => button("1d6")!.click());
    expect(rolled.at(-1)).toEqual({ expr: "1d6", opts: { label: "Goblin: Scimitar damage", private: true } });
  });
});

describe("the guide", () => {
  it("explains the handbook's advantage in Dice and chat, and leads What's new with it", () => {
    const chat = GUIDE.find((s) => s.id === "dice-and-chat")!;
    const text = JSON.stringify(chat);
    for (const words of ["2d10", "twice", "higher total", "struck through", "adv 2d10+3", "The GM decides"]) expect(text).toContain(words);
    expect(text).not.toContain("roll two d20s and keep");
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.parts[12].title).toMatch(/^Advantage and disadvantage by the handbook/);
  });
});
