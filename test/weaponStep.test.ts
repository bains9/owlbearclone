// A magic weapon's step (13 December 2026): its attack row on the sheet says how far and how often,
// its wielder's card has a button for it, and it's drawn out on the map to a free place they can
// see. It's counted with what's been prayed for, so a new day gives it back.
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUIDE } from "../src/client/guide";
import { cantStep, castAs, giveStepBack, newPrayerDay, spendStep, startStep, stepLine, steppingNow } from "../src/client/party";
import { RoomClient } from "../src/client/room/client";
import { attackWays, cleanCharacter, isSpellName, stepKey, stepsLeft, weaponStep, type Character } from "../src/shared/characters";
import { stepLanding } from "../src/shared/geometry";
import { DEFAULT_GRID, DEFAULT_SETTINGS, GM_OWNER } from "../src/shared/sanitize";
import { FX_LOOKS, cleanFx, fxVersion } from "../src/shared/spellfx";
import type { Player, TokenItem } from "../src/shared/types";

const SHEET = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd";
const NIGHTFALL = { weapon: "Nightfall", damage: "1d8", range: "", toHit: "+4", bonus: "dmg +1 · sneak 4d6 · step 10 m, 1/day" };
const DAGGER = { weapon: "Dagger", damage: "1d4", range: "7/20", toHit: "+3 · thrown +2", bonus: "dmg 0 · sneak 4d6 / 3d6 thrown" };
const rogue = (over: Partial<Character> = {}): Character => ({
  ...cleanCharacter({ id: SHEET, name: "Testa Vale", hp: "40", maxHp: "49", attacks: [NIGHTFALL, DAGGER] })!,
  players: [{ userId: "player1abcdef", name: "P" }],
  ...over,
});
const token = (over: Partial<TokenItem> = {}): TokenItem =>
  ({ id: "tok1", sceneId: "s1", kind: "token", z: 1, owner: GM_OWNER, x: 35, y: 35, size: 1, rotation: 0, label: "Testa", color: "#fff", assetId: null, hidden: false, locked: false, character: SHEET, ...over }) as TokenItem;
const gm: Player = { connId: "c1", userId: GM_OWNER, name: "GM", color: "#ff0000", role: "gm" };
const theirs: Player = { connId: "c2", userId: "player1abcdef", name: "P", color: "#00ff00", role: "player" };
const other: Player = { connId: "c3", userId: "someone1else", name: "O", color: "#0000ff", role: "player" };

function page(me: Player, c: Character = rogue(), t: TokenItem = token()) {
  const room = new RoomClient("AbCdEf123456", { uid: me.userId, name: me.name, color: me.color });
  room.store.set({ me, room: { id: "AbCdEf123456", name: "Room", createdAt: 0, settings: { ...DEFAULT_SETTINGS } }, party: { configured: true, readAt: 1, characters: [c] }, items: { [t.id]: t } });
  return room;
}
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a weapon's step, on the sheet", () => {
  it("is read from its attack row, and changes nothing else read there", () => {
    expect(weaponStep(NIGHTFALL)).toEqual({ weapon: "Nightfall", metres: 10, perDay: 1 });
    expect(weaponStep({ weapon: "X", bonus: "dmg 0 · Step 7.5m 3 / day" })).toEqual({ weapon: "X", metres: 7.5, perDay: 3 });
    expect(weaponStep({ weapon: "X", bonus: "step 5 m" })).toEqual({ weapon: "X", metres: 5, perDay: 1 });
    // Wherever in the column the words are: before the sneak attack dice, say, which still count.
    const before = { ...NIGHTFALL, bonus: "dmg +1 · step 10 m, 1/day · sneak 4d6" };
    expect(weaponStep(before)).toEqual({ weapon: "Nightfall", metres: 10, perDay: 1 });
    expect(attackWays(before)[0]).toMatchObject({ damage: 1, sneak: "4d6" });
    for (const bonus of ["", DAGGER.bonus, "dmg +1", "step 0 m", "misstep 10 m", "step 10 miles", "step 10"]) expect(weaponStep({ weapon: "X", bonus }), bonus).toBeNull();
    expect(rogue().attacks.map(weaponStep)).toEqual([{ weapon: "Nightfall", metres: 10, perDay: 1 }, null]);
    expect(attackWays(NIGHTFALL)).toHaveLength(1);
    expect(attackWays(NIGHTFALL)[0]).toMatchObject({ toHit: 4, dice: "1d8", damage: 1, sneak: "4d6" });
  });

  it("is counted under a name the Worker keeps and no spell has", () => {
    expect(stepKey("Nightfall")).toBe("used: Nightfall");
    expect(isSpellName(stepKey("A very long name for a weapon that goes on and on, to sixty.."))).toBe(true);
    const step = weaponStep(NIGHTFALL)!;
    expect(stepsLeft({}, step)).toBe(1);
    expect(stepsLeft({ prayed: { "used: Nightfall": 1 } }, step)).toBe(0);
    expect(stepsLeft({ prayed: { "used: Nightfall": 4 } }, step)).toBe(0);
    expect(stepsLeft({ prayed: { "used: Nightfall": 1 } }, { ...step, perDay: 3 })).toBe(2);
  });
});

describe("where it lands", () => {
  const grid = { ...DEFAULT_GRID, size: 70, offsetX: 0, offsetY: 0 };
  const scene = { width: 1400, height: 1000, grid };
  const from = { x: 35, y: 35 };
  const reach = (10 / 1.5) * 70;

  it("is where it's drawn to, within its reach, on the grid when the scene snaps", () => {
    expect(stepLanding(from, { x: 300, y: 40 }, reach, 1, scene, false)).toEqual({ x: 300, y: 40 });
    expect(stepLanding(from, { x: 300, y: 40 }, reach, 1, scene, true)).toEqual({ x: 315, y: 35 });
    expect(stepLanding(from, from, reach, 1, scene, true)).toEqual(from);
  });

  it("is never past its reach, whichever way and however far it's drawn", () => {
    for (const snap of [true, false]) {
      for (let a = 0; a < 90; a += 5) {
        const to = { x: from.x + 5000 * Math.cos((a * Math.PI) / 180), y: from.y + 5000 * Math.sin((a * Math.PI) / 180) };
        const p = stepLanding(from, to, reach, 1, scene, snap);
        const far = Math.hypot(p.x - from.x, p.y - from.y);
        expect(far, `${a} ${snap}`).toBeLessThanOrEqual(reach + 0.01);
        expect(far, `${a} ${snap}`).toBeGreaterThan(reach - 110);
      }
    }
    // Nor off the map.
    const edge = stepLanding({ x: 1300, y: 500 }, { x: 3000, y: 500 }, reach, 1, scene, false);
    expect(edge.x).toBeLessThanOrEqual(1400);
    expect(edge.x).toBeGreaterThan(1380);
  });
});

describe("taking it", () => {
  it("is their player's or the GM's, once a day, with a token they can move", () => {
    const s = (room: RoomClient) => {
      startStep(room, "tok1", "Nightfall");
      return steppingNow(room)!;
    };
    let room = page(theirs);
    expect(cantStep(room, s(room))).toBeNull();
    expect(room.state.tool).toBe("spell");
    room = page(gm);
    expect(cantStep(room, s(room))).toBeNull();
    room = page(other);
    expect(cantStep(room, s(room))).toMatch(/Only the GM or Testa's player/);
    room = page(theirs, rogue({ prayed: { "used: Nightfall": 1 } }));
    expect(cantStep(room, s(room))).toMatch(/has used Nightfall's step today/);
    room = page(theirs, rogue(), token({ locked: true }));
    expect(cantStep(room, s(room))).toMatch(/it's locked/);
  });

  it("is put down with the tool, and by a spell picked instead", () => {
    const room = page(gm);
    room.select(["tok1"]);
    startStep(room, "tok1", "Nightfall");
    // Their card is out of the way while it's drawn out, and back afterwards.
    expect(room.state.selection).toEqual([]);
    room.setTool("select");
    expect(room.state.selection).toEqual(["tok1"]);
    expect(steppingNow(room)).toBeNull();
    expect(room.state.spellOpts.caster).toBeNull();
    startStep(room, "tok1", "Nightfall");
    castAs(room, "tok1", "Misty Step");
    expect(steppingNow(room)).toBeNull();
    startStep(room, "tok1", "Dagger");
    expect(steppingNow(room)).toBeNull();
  });

  it("says so in the chat, is used until a new day, and can be given back", async () => {
    const kept: Record<string, number> = {};
    vi.stubGlobal("fetch", async (_url: string, init: RequestInit) => {
      const b = JSON.parse(String(init.body)) as { spell?: string; left?: number; newDay?: boolean };
      if (b.newDay) for (const k of Object.keys(kept)) delete kept[k];
      else if (b.left) kept[b.spell!] = b.left;
      else delete kept[b.spell!];
      return Response.json({ ok: true, prayed: { ...kept } });
    });
    const room = page(theirs);
    const said = vi.spyOn(room, "sendChat").mockImplementation(() => undefined);
    startStep(room, "tok1", "Nightfall");
    const s = steppingNow(room)!;
    expect(stepLine(s, 8.52)).toBe("Testa steps 8.5 m with Nightfall (none left today).");
    spendStep(room, s, 8.52);
    expect(said).toHaveBeenCalledWith("Testa steps 8.5 m with Nightfall (none left today).");
    const now = () => room.state.party!.characters[0];
    expect(stepsLeft(now(), s.step)).toBe(0);
    await vi.waitFor(() => expect(kept).toEqual({ "used: Nightfall": 1 }));
    giveStepBack(room, now(), s.step);
    await vi.waitFor(() => expect(kept).toEqual({}));
    expect(stepsLeft(now(), s.step)).toBe(1);
    spendStep(room, steppingNow(room)!, 3);
    await vi.waitFor(() => expect(kept).toEqual({ "used: Nightfall": 1 }));
    await newPrayerDay(room, now());
    expect(stepsLeft(now(), s.step)).toBe(1);
    // The GM's hidden token steps without a word to the players.
    said.mockClear();
    spendStep(room, { ...s, token: token({ hidden: true }) }, 3);
    expect(said).not.toHaveBeenCalled();
  });
});

describe("its effect, and the guide", () => {
  it("goes only to pages that can draw it", () => {
    expect(FX_LOOKS.doorway.cast).toBe("jump");
    expect(fxVersion("doorway")).toBe(12);
    expect(cleanFx({ k: "fx", sceneId: "s1", look: "doorway", a: [35, 35], b: [315, 35], r: 0, color: "#ffdf8a", seed: 7 })).toMatchObject({ look: "doorway", a: [35, 35], b: [315, 35] });
  });

  it("is first in What's new, and on the card's part", () => {
    expect(GUIDE[0].parts[0].title).toBe("A magic weapon's step, drawn out on the map (13 December 2026)");
    const card = GUIDE.find((s) => s.id === "character-sheets")!.parts.find((p) => p.title === "A character's card")!;
    expect(card.notes.join(" ")).toContain("`step 10 m, 1/day`");
  });
});
