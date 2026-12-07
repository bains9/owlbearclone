// The mage book of 30 November 2026's new spells in the Spells tool (protocol 11): every one has an
// effect; signs for those with nothing physical to see, shown only to those who see their token and
// under the fog; the GM's secret casts; durations from spell points; the new looks in 2D and 3D.
import { beforeAll, describe, expect, it, vi } from "vitest";
import { GUIDE } from "../src/client/guide";
import { arcane, drawTokenLook } from "../src/client/room/tokenfx";
import { castVolume, tokenLookVolume, zoneVolume } from "../src/client/room/view3dEffects";
import { drawZone, zoneOf } from "../src/client/room/zonefx";
import { DEFAULT_GRID, DEFAULT_SETTINGS, GM_OWNER } from "../src/shared/sanitize";
import {
  FX_GROUPS,
  FX_LOOKS,
  SPELL_FX,
  TOKEN_SPELLS,
  castList,
  cleanFx,
  fxVersion,
  isSignLook,
  roundsAt,
  spellFx,
  tableSpellsFor,
  tokenSpell,
  zoneSpell,
} from "../src/shared/spellfx";
import type { CharacterSpell } from "../src/shared/characters";
import type { DrawingItem, Item, Player, Scene, TokenItem } from "../src/shared/types";
import { ZONE_LOOKS, lookVersion } from "../src/shared/zones";

vi.mock("cloudflare:workers", () => ({ DurableObject: class {} }));

/** The book's new spells, as the sheets name them: the fourth level (Magic Mirror is printed as 5) and the new cantrip. */
const NEW_SPELLS = [
  "Chill/Heat",
  "Alter Reality 1",
  "Bands of Ice",
  "Battering Ram II",
  "Blacksphere",
  "Charm Monster",
  "Command Elemental",
  "Confusion",
  "Conjure elemental",
  "Contagion",
  "Control Elemental",
  "Craft Potion",
  "Craft Scroll",
  "Dark Lightning",
  "Detect Scrying",
  "Dig",
  "Dimension Door",
  "Disguise II",
  "Dispel Illusion",
  "Duplicate",
  "Encrypt",
  "Extend Divination",
  "Fatigue",
  "Fear",
  "Invisible Claw",
  "Magic Mantle",
  "Magic Mirror",
  "Magic Weapon (M)",
  "Modify Memory",
  "Mystic Record",
  "Know Identity (M)",
  "Penetrate Disguise (M)",
  "Psychic Impression (M)",
  "Proof against Teleportation",
  "Shockward",
  "Spell Immunity (M)",
  "Tentacles",
  "Turn Elemental",
  "Ward (M)",
  "Watery Form",
  "Wizard Sight",
  "Wraithform",
];

describe("the new mage spells", () => {
  it("all have an effect, each one look", () => {
    expect(NEW_SPELLS).toHaveLength(42);
    for (const name of NEW_SPELLS) expect(tableSpellsFor(name), name).toHaveLength(1);
  });

  it("show what can be seen, and a sign for what can't", () => {
    expect(spellFx("Dark Lightning")).toMatchObject({ look: "lightning" });
    expect(spellFx("Dimension Door")?.look).toBe("teleport");
    expect(spellFx("Fear")).toMatchObject({ look: "wave-fan", size: 20, spread: 60 });
    expect(zoneSpell("Tentacles")?.look).toBe("tentacles");
    expect(zoneSpell("Blacksphere")).toMatchObject({ look: "black-sphere", shape: "circle", size: 3 });
    expect(zoneSpell("Mystic Record")?.look).toBe("quill");
    expect(tokenSpell("Bands of Ice")?.look).toBe("held");
    expect(tokenSpell("Invisible Claw")?.look).toBe("clawed");
    expect(tokenSpell("Watery Form")).toMatchObject({ look: "puddle", self: true });
    for (const [name, look] of [
      ["Detect Scrying", "sign-eye"],
      ["Charm Monster", "sign-mind"],
      ["Spell Immunity", "sign-ward"],
      ["Craft Scroll", "sign-rune"],
      ["Conjure elemental", "sign-gate"],
      ["Disguise II", "sign-veil"],
    ] as const) {
      expect(spellFx(name)?.look, name).toBe(look);
    }
    // Confusion's sign covers its area (a 20 m cube, as a circle as wide); the rest a token's size.
    expect(spellFx("Confusion")?.size).toBe(10);
  });

  it("give every sign a size, a colour, and its own group in the picker", () => {
    const signs = SPELL_FX.filter((s) => isSignLook(s.look));
    expect(signs).toHaveLength(22);
    for (const s of signs) {
      expect(s.size, s.name).toBeGreaterThan(0);
      expect(s.color, s.name).toMatch(/^#[0-9a-f]{6}$/);
    }
    expect(FX_GROUPS.find((g) => g.casts.includes("sign"))?.name).toBe("Signs (nothing physical)");
    expect(isSignLook("orb")).toBe(false);
  });

  it("put a spell on the caster themself where the book says Self or The caster", () => {
    for (const name of ["Detect Scrying", "Extend Divination", "Penetrate Disguise", "Wizard Sight", "Magic Mirror"]) expect(spellFx(name)?.self, name).toBe(true);
    for (const name of ["Magic Mantle", "Wraithform", "Watery Form"]) expect(tokenSpell(name)?.self, name).toBe(true);
    for (const name of ["Ward", "Proof against Teleportation", "Turn Elemental"]) expect(zoneSpell(name)?.self, name).toBe(true);
    expect(spellFx("Charm Monster")?.self).toBeUndefined();
  });

  it("last as many rounds as their spell points give, at the level they're cast at", () => {
    // Magic Mantle "SP+2 rounds": 5 SP at level 4, 8 at level 5.
    expect(roundsAt("Magic Mantle", 0)).toBe(7);
    expect(roundsAt("Magic Mantle", 1)).toBe(10);
    expect(roundsAt("Invisible Claw", 0)).toBe(7);
    // Blacksphere "2*SP+2d4" (2d4 as 5), Turn Elemental "SP+d4" (d4 as 2.5, rounded).
    expect(roundsAt("Blacksphere", 0)).toBe(15);
    expect(roundsAt("Turn Elemental", 0)).toBe(8);
    // As before for the rest.
    expect(roundsAt("Wall of Fog", 1)).toBe(11);
    expect(roundsAt("Tentacles", 0)).toBeNull();
  });

  it("need code from 30 November (11)", () => {
    for (const look of ["sign-eye", "sign-mind", "sign-ward", "sign-rune", "sign-gate", "sign-veil", "wave-fan"] as const) expect(fxVersion(look), look).toBe(11);
    for (const look of ["tentacles", "black-sphere", "quill", "clawed", "sickly", "puddle"] as const) expect(lookVersion(look), look).toBe(11);
    expect(fxVersion("lightning")).toBe(8);
    expect(ZONE_LOOKS["black-sphere"].sight).toBe("block");
    expect(ZONE_LOOKS.tentacles.sight).toBeNull();
  });
});

describe("a sign or a secret, as the Room passes it on", () => {
  const sign = { k: "fx", sceneId: "scene1", look: "sign-eye", a: [10, 10], b: [10, 10], r: 35, seed: 3 };

  it("keeps a sign's token, and the GM's secret", () => {
    expect(cleanFx({ ...sign, on: "gob", gm: true })).toMatchObject({ on: "gob", gm: true });
    expect(cleanFx({ ...sign, on: "not an id!" })).not.toHaveProperty("on");
    expect(cleanFx({ ...sign, gm: "yes" })).not.toHaveProperty("gm");
    // Only a sign is on a token.
    expect(cleanFx({ ...sign, look: "orb", on: "gob" })).not.toHaveProperty("on");
  });
});

// The Room without the Workers runtime, as in tokenSpells.test.ts.
interface Conn extends Player {
  sid: string;
  v?: number;
}
interface Sock {
  conn: Conn;
  sent: { t: string; e?: { look: string; gm?: boolean } }[];
  send(data: string): void;
  deserializeAttachment(): Conn;
  serializeAttachment(c: Conn): void;
}
interface RoomInside {
  items: Map<string, Item>;
  itemBytes: Map<string, number>;
  countBytes(owner: string, bytes: number): void;
  handleEph(ws: Sock, conn: Conn, e: unknown): void;
}
let RoomClass: { prototype: object };
beforeAll(async () => {
  const mod = (await import(/* @vite-ignore */ "../src/worker/" + "room")) as { Room: { prototype: object } };
  RoomClass = mod.Room;
});

function scene(id: string): Scene {
  return { id, name: id, order: 0, mapAssetId: null, width: 1400, height: 1000, background: "#000000", grid: { ...DEFAULT_GRID }, fogCover: false, createdAt: 0 };
}

function sock(conn: Conn): Sock {
  const s: Sock = {
    conn,
    sent: [],
    send(data) {
      s.sent.push(JSON.parse(data));
    },
    deserializeAttachment: () => s.conn,
    serializeAttachment(c) {
      s.conn = c;
    },
  };
  return s;
}

function serverRoom(items: Item[], socks: Sock[]): RoomInside {
  const r = Object.create(RoomClass.prototype) as RoomInside;
  Object.assign(r, {
    sql: { exec: () => ({ toArray: () => [] }) },
    ctx: { storage: { transactionSync: (f: () => void) => f() }, getWebSockets: () => socks },
    env: {},
    info: { id: "AbCdEf123456", name: "Room", createdAt: 0, settings: { ...DEFAULT_SETTINGS, playersCanDraw: true } },
    activeSceneId: "scene1",
    placed: new Map(),
    scenes: new Map([["scene1", scene("scene1")]]),
    items: new Map(),
    itemBytes: new Map(),
    totalItemBytes: 0,
    ownerBytes: new Map(),
    playerItemBytes: 0,
    tombstones: new Map(),
    lastPlayerInitiative: new Map(),
    assets: new Map(),
    initiative: { entries: [], turn: 0, round: 1 },
    displayView: null,
    sessionSeqs: new Map(),
  });
  for (const i of items) {
    const n = JSON.stringify(i).length;
    r.items.set(i.id, i);
    r.itemBytes.set(i.id, n);
    r.countBytes(i.owner, n);
  }
  return r;
}

const player = (id: string, v = 11): Conn => ({ connId: `${id}c`, userId: id, name: id, color: "#00ff00", role: "player", sid: `${id}sid`, v });
const gmConn: Conn = { connId: "gmc", userId: GM_OWNER, name: "GM", color: "#ff0000", role: "gm", sid: "gmsid", v: 11 };
const token = (id: string, over: Partial<TokenItem> = {}): TokenItem => ({
  id,
  sceneId: "scene1",
  kind: "token",
  z: 1,
  owner: GM_OWNER,
  x: 140,
  y: 140,
  size: 1,
  rotation: 0,
  assetId: null,
  color: "#d62f2f",
  label: id,
  hidden: false,
  locked: false,
  rings: [],
  ...over,
});
const lookOn = (id: string, on: string, fx: DrawingItem["fx"]): DrawingItem => ({
  id,
  sceneId: "scene1",
  kind: "drawing",
  z: 1,
  owner: GM_OWNER,
  shape: "ellipse",
  points: [105, 105, 175, 175],
  color: "#ffffff",
  width: 2,
  fill: false,
  fx,
  spell: "Invisibility",
  on,
});
const looks = (s: Sock) => s.sent.filter((m) => m.t === "eph").map((m) => m.e!.look);

describe("the Room", () => {
  const fx = (look: string, over: Record<string, unknown> = {}) => ({ k: "fx", sceneId: "scene1", look, a: [10, 10], b: [10, 10], r: 35, seed: 3, ...over });

  it("sends a secret spell to the GM's pages alone; a player can't cast one", () => {
    const gm = sock(gmConn);
    const gm2 = sock({ ...gmConn, connId: "gmc2" });
    const alice = sock(player("alice"));
    const r = serverRoom([], [gm, gm2, alice]);
    r.handleEph(gm, gm.conn, fx("fire-burst", { gm: true }));
    expect(looks(gm2)).toEqual(["fire-burst"]);
    expect(looks(alice)).toEqual([]);
    r.handleEph(alice, alice.conn, fx("orb", { gm: true }));
    expect(looks(gm2)).toEqual(["fire-burst", "orb"]);
    expect(looks(alice)).toEqual([]);
    const bob = sock(player("bob"));
    const r2 = serverRoom([], [alice, bob]);
    r2.handleEph(alice, alice.conn, fx("orb", { gm: true }));
    expect(looks(bob)).toEqual(["orb"]);
    expect(bob.sent.at(-1)!.e).not.toHaveProperty("gm");
  });

  it("sends a sign only to those who see its token", () => {
    const gm = sock(gmConn);
    const alice = sock(player("alice"));
    const bob = sock(player("bob"));
    const display = sock({ ...player("alice"), connId: "tv", display: true });
    const items = [
      token("seen"),
      token("hid", { hidden: true }),
      token("ghost", { owner: "alice" }),
      lookOn("inv000000001", "ghost", "unseen"),
      token("lit", { owner: "alice" }),
      lookOn("inv000000002", "lit", "unseen"),
      lookOn("ff0000000001", "lit", "outline"),
    ];
    const r = serverRoom(items, [gm, alice, bob, display]);
    for (const on of ["seen", "hid", "ghost", "lit"]) r.handleEph(gm, gm.conn, fx("sign-eye", { on, seed: on.length }));
    r.handleEph(gm, gm.conn, fx("sign-rune"));
    const seeds = (s: Sock) => s.sent.filter((m) => m.t === "eph").map((m) => (m.e as unknown as { on?: string }).on ?? "spot");
    // The GM sees every one; a hidden token's sign no player; an unseen one's its owner (not on the table display); Faerie Fire shows it to all.
    expect(seeds(alice)).toEqual(["seen", "ghost", "lit", "spot"]);
    expect(seeds(bob)).toEqual(["seen", "lit", "spot"]);
    expect(seeds(display)).toEqual(["seen", "lit", "spot"]);
  });

  it("doesn't send the new looks to a tab too old to draw them", () => {
    const gm = sock(gmConn);
    const old = sock(player("olda", 10));
    const now = sock(player("nowa"));
    const r = serverRoom([], [gm, old, now]);
    r.handleEph(gm, gm.conn, fx("sign-mind"));
    r.handleEph(gm, gm.conn, fx("lightning", { color: "#4a2a7a" }));
    expect(looks(now)).toEqual(["sign-mind", "lightning"]);
    expect(looks(old)).toEqual(["lightning"]);
  });
});

describe("a character's card", () => {
  const spell = (name: string, level: number): CharacterSpell => ({ name, level, sp: "5+", prayer: "", note: "" });

  it("casts every new spell on the map, by Table's name for it (no \"(M)\")", () => {
    const list = castList({ spells: NEW_SPELLS.map((n) => spell(n, n === "Chill/Heat" ? 0 : 4)) });
    expect(list).toHaveLength(42);
    expect(list.every((s) => s.onMap)).toBe(true);
    expect(list.map((s) => s.name)).toContain("Ward");
    expect(list.find((s) => s.name === "Magic Weapon")?.raise).toBe(true);
  });
});

/** A canvas that draws nothing but notes what was asked of it. */
function fakeCanvas() {
  const calls: string[] = [];
  const gradient = { addColorStop: () => {} };
  const c = new Proxy(
    {},
    {
      get: (_t, key: string) => {
        if (key === "createRadialGradient" || key === "createLinearGradient") return () => gradient;
        return () => {
          calls.push(key);
        };
      },
      set: () => true,
    },
  ) as unknown as CanvasRenderingContext2D;
  return { c, calls };
}

describe("drawing them", () => {
  it("draws the new zones, for the GM and for players", () => {
    for (const look of ["tentacles", "black-sphere", "quill"] as const) {
      for (const gm of [true, false]) {
        const { c, calls } = fakeCanvas();
        drawZone(c, zoneOf(look, "ellipse", [0, 0, 300, 300], 9, "#ffffff"), 1234, 70, 1, gm);
        expect(calls.filter((k) => k !== "save" && k !== "restore").length, look).toBeGreaterThan(0);
      }
    }
  });

  it("leaves an unseen claw's last slashes on its target between strikes", () => {
    for (const now of [0, 400, 900, 1400]) {
      const { c, calls } = fakeCanvas();
      drawTokenLook(c, { look: "clawed", x: 100, y: 100, r: 35, color: "#d8d0ff", seed: 4 }, now, 1);
      expect(calls.filter((k) => k === "stroke").length, `at ${now}`).toBeGreaterThan(0);
    }
  });

  it("gives a magic weapon a violet blade, neither fire nor ice", () => {
    expect(arcane(TOKEN_SPELLS.find((s) => s.name === "Magic Weapon")!.color)).toBe(true);
    for (const name of ["Flame Blade", "Ice Blade", "Ice Claws", "Bladefire"]) expect(arcane(TOKEN_SPELLS.find((s) => s.name === name)!.color), name).toBe(false);
  });
});

describe("in 3D", () => {
  const CELL = 100;
  const area = [0, 0, 300, 300];

  it("raises a sign round a figure to head height, hidden by the fog", () => {
    const v = castVolume("sign-eye", { x: 0, y: 0 }, { x: 150, y: 150 }, 50, CELL);
    expect(v.bottom).toBeLessThan(0.1);
    expect(v.top).toBeCloseTo(2 / 1.5);
    expect(v.layers).toBeGreaterThan(1);
    // A fan of dread at chest height, as Frost Hands.
    expect(castVolume("wave-fan", { x: 0, y: 0 }, { x: 300, y: 0 }, 600, CELL)).toEqual(castVolume("frost-fan", { x: 0, y: 0 }, { x: 300, y: 0 }, 600, CELL));
    expect(FX_LOOKS["sign-eye"].cast).toBe("sign");
  });

  it("stands tentacles 3 m tall, Blacksphere as a dome, the quill in the air", () => {
    expect(zoneVolume("tentacles", "rect", area, CELL).top).toBeCloseTo(2);
    const sphere = zoneVolume("black-sphere", "ellipse", area, CELL);
    expect(sphere.form).toBe("dome");
    expect(sphere.top).toBeCloseTo(1.5);
    const quill = zoneVolume("quill", "ellipse", [0, 0, 40, 40], CELL);
    expect(quill.bottom).toBeGreaterThan(0.5);
  });

  it("lays a puddle on the ground, and slashes and a sickness on the figure", () => {
    const figure = { bottom: 0.06, top: 1.4 };
    expect(tokenLookVolume("puddle", 50, 50, 35, figure).top).toBeCloseTo(0.02);
    const claw = tokenLookVolume("clawed", 50, 50, 35, figure);
    expect(claw.bottom).toBeGreaterThan(figure.bottom);
    expect(claw.top).toBeLessThan(figure.top);
    expect(tokenLookVolume("sickly", 50, 50, 35, figure).layers).toBe(3);
  });
});

describe("in the guide", () => {
  it("is first in What's new, says how signs and Secret work, and names every new spell", () => {
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.parts[10].title).toBe("Spell effects for the new fourth-level mage spells (30 November 2026)");
    const section = JSON.stringify(GUIDE.find((s) => s.id === "spells")!);
    expect(section).toContain("Signs, and casting in secret");
    expect(section).toContain("**GM: Secret**");
    for (const name of NEW_SPELLS) expect(section, name).toContain(name.replace(/ \(M\)$/, ""));
  });
});
