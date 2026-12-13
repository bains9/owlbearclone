// The party's characters, read from their character sheets (the group's own Player's Handbook
// sheet, one Google Sheet per character) by a small Apps Script of the GM's
// (scripts/character-sheets.gs) and passed on by the Worker (worker/characters.ts): what Table
// shows on a character's token and card, and rolls from. Read-only: the sheet stays the one place
// a character is kept.

import { secureRng } from "./dice";
import type { DiceSetId } from "./diceSets";
import { resizedCenter } from "./geometry";
import type { ChatMessage, GridSettings, TokenItem } from "./types";

/** One of a character's attacks, as the sheet words it. */
export interface CharacterAttack {
  weapon: string;
  /** Dice, as "1d8". */
  damage: string;
  range: string;
  /** As the sheet has it: "+1", "0 missile", "+1 · thrown 0". */
  toHit: string;
  /** As the sheet has it: "dmg +2", "no STR bonus". */
  bonus: string;
}

export interface Character {
  /** The sheet's id (its Google Sheets id). */
  id: string;
  /** "Testa Brightwood". */
  name: string;
  /** Who plays them ("" when the sheet doesn't say). */
  player: string;
  race: string;
  /** For humans, their culture (Wyddin, Danae...), which is their race in Table's lists. */
  culture: string;
  cls: string;
  subclass: string;
  /** A second class, when they have one. */
  cls2: string;
  subclass2: string;
  /** The sheet's one-line summary: "Human (Wyddin) • Level 4 Ranger — Bushmaster / Level 5 Shaman". */
  summary: string;
  hp: number | null;
  maxHp: number | null;
  /** "5", and with a shield on the attack's side, "7". */
  ac: string;
  acShield: string;
  /** Added to the initiative roll. */
  init: number | null;
  /** Spell points, for casters (null for the rest). */
  sp: number | null;
  maxSp: number | null;
  attacks: CharacterAttack[];
  /** A rogue's Sneak Attack rank, from the sheet's skills (null for anyone without it): its d6s on a sneak attack. */
  sneakRank?: number | null;
  /** Their STR damage bonus, the sheet's "Melee damage" (null when it isn't there). */
  strBonus?: number | null;
  /** How their spell points come back (the handbook's rule): the caster class's level, their CON bonus, and its spell stat's bonus. Null for no caster. */
  rest?: SpellRest | null;
  /**
   * The dice of their combat rest, as Table rolls them ("1d3+1d2"): what the sheet's "Combat rest
   * (after a fight)" works out from their class and F-level. Missing from scripts before version
   * 10, and for a sheet with no class yet.
   */
  combatRest?: string;
  /** Their body points, from the sheet: a combat rest gives back fatigue only, never these (version 10 on). */
  bodyPoints?: number;
  /**
   * Whether they may rest magical damage instead (version 10 on): the Combat rest of one of their
   * classes on the sheet's Ref Classes tab gives spellcasters the choice (the handbook's p90).
   */
  magicRest?: boolean;
  /**
   * The HP a long rest (8 hours) gives back, as their sheet works it out from their class's hit die
   * and CON ("Regain 9 HP (must be at full body points)"): only at full body points (version 11 on).
   */
  longRestHp?: number;
  /**
   * The ranged weapons (by the sheet's name for them) the GM marked as matched to their strength,
   * which add their STR bonus to damage like a melee weapon (kept by the Worker, for every room).
   */
  strMatched?: string[];
  /** The sheet itself, to open. */
  url: string;
  /** The version of the token picture the GM chose for them, when there is one (else their figure is drawn). */
  picture?: string;
  /** The figure the GM chose for them (an icon of PC_FIGURE_CHOICES), when it isn't their class's. */
  figure?: string;
  /**
   * Pictures of them in other poses (lunging, crouching, on horseback...), which their player or the GM adds,
   * kept by the Worker for every room in the order they were added (missing when there are none).
   */
  poses?: CharacterPose[];
  /**
   * The pose they're in now (the id of one of `poses`), chosen by their player or the GM: their tokens show
   * its picture, in every room. Missing: their usual picture, or their figure.
   */
  pose?: string;
  /**
   * Their dice (shared/diceSets.ts), chosen by their player or the GM (kept by the Worker, for every
   * room; no two characters share a set): Classic when missing.
   */
  dice?: DiceSetId;
  /**
   * The browsers playing them, with the name each joined under: picked by the player in the Party
   * list, or by the GM (kept by the Worker, for every room). Per-player sight sees through them.
   */
  players?: CharacterPlayer[];
  /** Their spells, as their sheet's Spells tab lists them (missing from scripts before version 4). */
  spells?: CharacterSpell[];
  /**
   * The spells prayed for (or memorised) today, chosen in Table by their player or the GM: how
   * many casts each has left, by the sheet's name for it (kept by the Worker, for every room).
   */
  prayed?: Record<string, number>;
  /**
   * What the sheet itself says was prayed for today and cast (its PRAYED FOR TODAY list, the
   * script's version 9 on). When it lists any, it's what the card counts by (prayedOnSheet).
   */
  prayedToday?: PrayedToday[] | null;
  /**
   * A Samurai's ki: the pool for their level (the sheet's level table) and the ki abilities they
   * have, each with its cost (missing from scripts before version 6, and for other classes).
   */
  ki?: CharacterKi;
  /** The ki they have left today, when some has been used (kept by the Worker, like prayers): full when missing. */
  kiLeft?: number;
}

/** One of a character's poses: a picture their player or the GM added, with a name to pick it by. */
export interface CharacterPose {
  /** Eight letters and digits, made when it's added. */
  id: string;
  /** "Lunge", "Crouch", "On horseback". */
  name: string;
  /** Its picture's version, so pages fetch the new one when it's replaced. */
  picture: string;
  /**
   * MOUNT_SIZE: a mount (on horseback, on a big running bird), and their tokens are two squares
   * while they're in it. Missing: one square, which leaves their tokens the size they are.
   */
  size?: typeof MOUNT_SIZE;
  /**
   * Its 3D model's version, when it has one (glb.ts): in the 3D view, their tokens in this pose
   * stand as the model instead of the picture. The picture stays for the flat map, and in 3D on a
   * device set to pictures only, until the model has loaded, or if it can't.
   */
  model?: string;
  /** How tall the model stands, in metres (glb.ts ModelInfo.height), for their player to see it's the right size. */
  modelHeight?: number;
}

/** The most poses a character can have. */
export const MAX_POSES = 12;
/** A pose's id, as R2 keys and addresses use it. */
export const POSE_ID = /^[A-Za-z0-9]{8}$/;
/** The squares a mount pose makes a character's tokens. */
export const MOUNT_SIZE = 2;

/** The pose a character is in now: the one of their poses `pose` names, or null (their usual picture or figure). */
export function poseOf(c: Pick<Character, "poses" | "pose">): CharacterPose | null {
  return (c.pose && c.poses?.find((p) => p.id === c.pose)) || null;
}

/** A pose's size as it's chosen: 1 or 2 squares (a number, or as an address writes it); null when it isn't one. */
export function cleanPoseSize(v: unknown): 1 | typeof MOUNT_SIZE | null {
  if (v === 1 || v === "1") return 1;
  if (v === MOUNT_SIZE || v === String(MOUNT_SIZE)) return MOUNT_SIZE;
  return null;
}

/** The squares a character's pose makes their tokens: MOUNT_SIZE in a mount pose; null for their tokens' own size. */
export function poseSquares(c: Pick<Character, "poses" | "pose">): number | null {
  return poseOf(c)?.size === MOUNT_SIZE ? MOUNT_SIZE : null;
}

/**
 * The size a character's token is to be for the pose they're in (`squares`, from poseSquares), and
 * the size it keeps to go back to; null when it's right as it is. Into a mount pose it becomes
 * MOUNT_SIZE and keeps the size it was (unless it was that already). Out of it, it's the size it
 * kept again, unless someone made it another size meanwhile: that size stays, and nothing is kept.
 */
export function poseSize(t: Pick<TokenItem, "size" | "usualSize">, squares: number | null): { size: number; usualSize: number | null } | null {
  const kept = t.usualSize ?? null;
  if (squares !== null) return kept !== null || t.size === squares ? null : { size: squares, usualSize: t.size };
  if (kept === null) return null;
  return { size: t.size === MOUNT_SIZE ? kept : t.size, usualSize: null };
}

/**
 * What a character's token is to change for the pose they're in (poseSize), with where it then
 * stands: grown or shrunk about its centre, and on the grid as the board snaps a token of its new
 * size when it was on the grid and the scene snaps (geometry.ts resizedCenter). Null: nothing.
 */
export function poseResize(
  t: Pick<TokenItem, "x" | "y" | "size" | "usualSize">,
  squares: number | null,
  grid: GridSettings,
  snaps: boolean,
): { size: number; usualSize: number | null; x: number; y: number } | null {
  const next = poseSize(t, squares);
  if (!next) return null;
  const at = next.size === t.size ? { x: t.x, y: t.y } : resizedCenter(t, t.size, next.size, grid, snaps);
  return { ...next, x: at.x, y: at.y };
}

/**
 * What a character's tokens show now, as a room's picture of it is named (client/party.ts
 * characterAssetName, which the GM's page and the Worker both go by): their pose's picture or their
 * usual picture, by its whole name; or their figure, by the start of its name (the rest is drawn
 * from their sheet, in the browser).
 */
export function wantedPicture(c: Pick<Character, "name" | "picture" | "poses" | "pose">): { name: string } | { figure: string } {
  const who = c.name.slice(0, 40);
  const pose = poseOf(c);
  if (pose) return { name: `${who} · pose ${pose.id} ${pose.picture.slice(0, 8)}` };
  if (c.picture) return { name: `${who} · picture ${c.picture.slice(0, 8)}` };
  return { figure: `${who} · figure ` };
}

/** A pose's name as it's typed: trimmed, one line, 1 to 40 characters; null when it isn't one. */
export function cleanPoseName(v: unknown): string | null {
  if (typeof v !== "string") return null;
  // eslint-disable-next-line no-control-regex
  const name = v.replace(/[\u0000-\u001f\u007f]/g, " ").replace(/\s+/g, " ").trim().slice(0, 40).trim();
  return name || null;
}

export interface CharacterKi {
  max: number;
  abilities: KiAbility[];
}

/** A ki ability a character has (Active on their sheet's Features tab). */
export interface KiAbility {
  name: string;
  /** Its cost in ki, as the sheet starts it ("Cost: 3 ki"): some take more for more. */
  cost: number;
  /** The sheet's summary of it. */
  note: string;
}

/**
 * Where the ki left today is kept, with what's been prayed for: under a name no spell has, so a new
 * day (which clears the prayers) fills it up again.
 */
export const KI_KEY = "__ki";
/** The most ki a pool can hold (the handbook's table stops at 44). */
export const MAX_KI = 99;

/** One of a character's spells, as their sheet's Spells tab has it. */
export interface CharacterSpell {
  /** As the sheet names it: "Light (R)", "Detect Magic (1)". */
  name: string;
  /** 0 for a cantrip; null when the sheet doesn't say. */
  level: number | null;
  /** Spell points as the sheet words them: "2", "2+" (it can take more), "7/day" (a cantrip). */
  sp: string;
  /** How it's had: "Free", "Freecast", "Pray", "Memorize", "Ask DM", or "" (a mage's own). */
  prayer: string;
  /** The sheet's note on it, such as "Level 4: not castable yet". */
  note: string;
}

/** How many casts of one spell can be prayed for in a day, and how many spells a character can have prayed for. */
export const MAX_PRAYED = 9;
export const MAX_PRAYED_SPELLS = 60;

export interface CharacterPlayer {
  userId: string;
  name: string;
}

/** What the Worker answers for the party. */
/**
 * The newest version of the GM's character sheets script (scripts/character-sheets.gs, its VERSION):
 * the GM is told when theirs is older.
 */
export const SCRIPT_VERSION = 11;

export interface CharactersReply {
  /** Whether the GM has set up the character sheets (Room settings › Character sheets). */
  configured: boolean;
  characters: Character[];
  /** The sheets' script's version, as it says (version 7 on; none from an older one). */
  scriptVersion?: number;
  /** When the sheets were read (ms). */
  readAt: number;
  /** Why they couldn't be read just now, in plain words. */
  error?: string;
}

/**
 * Nightvision, as the group's handbook has it: black-and-white sight by moon or starlight (not in
 * total darkness, like underground), to 100 m for the elves (Nyloran, Sylvan, Duga) and to 50 m
 * for half-elves (partial nightvision). Dwerv, Gnome and Human have none.
 */
export const NIGHTVISION_M = 100;
export const PARTIAL_NIGHTVISION_M = 50;

/** How far a character's nightvision reaches, in metres (0 for none), from their sheet's race (and culture). */
export function nightvisionOf(c: Pick<Character, "race" | "culture"> | null | undefined): number {
  if (!c) return 0;
  const names = [c.race, c.culture].map((s) => (s ?? "").toLowerCase().replace(/[^a-z]/g, ""));
  if (names.some((n) => n.includes("halfel"))) return PARTIAL_NIGHTVISION_M;
  if (names.some((n) => /nylor|sylvan|duga|elf/.test(n))) return NIGHTVISION_M;
  return 0;
}

const SHEET_ID = /^[A-Za-z0-9_-]{20,80}$/;
const text = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : typeof v === "number" ? String(v) : "");
const num = (v: unknown): number | null => {
  const m = typeof v === "number" ? String(v) : typeof v === "string" ? v.replace(/,/g, "").match(/^\s*([+-]?\d+(\.\d+)?)/)?.[1] : undefined;
  if (m === undefined) return null;
  const n = Number(m);
  return Number.isFinite(n) && Math.abs(n) < 100000 ? n : null;
};
/** A bonus as the dice take it: a whole number, and not a silly one (a sheet's typo of +99999). */
const bonus = (n: number) => Math.max(-100, Math.min(100, Math.round(n))) || 0;

/** A character as the script sent it, made safe and plain; null when it isn't one. */
export function cleanCharacter(raw: unknown): Character | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const id = text(r.id, 80);
  if (!SHEET_ID.test(id)) return null;
  const name = text(r.name, 80);
  if (!name) return null;
  const init = num(r.init);
  const rank = num(r.sneakRank);
  const str = num(r.strBonus);
  const attacks =(Array.isArray(r.attacks) ? r.attacks : [])
    .slice(0, 12)
    .map((a) => {
      const x = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
      return { weapon: text(x.weapon, 60), damage: text(x.damage, 30), range: text(x.range, 30), toHit: text(x.toHit, 40), bonus: text(x.bonus, 60) };
    })
    .filter((a) => a.weapon);
  const ki = cleanKi(r.ki);
  const combatRest = combatRestDice(r.combatRest);
  const bodyPoints = num(r.bodyPoints);
  const longRestHp = longRestHpOf(r.longRest);
  const count = (v: unknown) => {
    const n = num(v);
    return n === null ? 0 : Math.max(0, Math.min(99, Math.round(n)));
  };
  const prayedToday = Array.isArray(r.prayedToday)
    ? r.prayedToday
        .slice(0, 60)
        .map((p) => {
          const x = (p && typeof p === "object" ? p : {}) as Record<string, unknown>;
          return { spell: text(x.spell, 60), prayed: count(x.prayed), cast: count(x.cast) };
        })
        .filter((p) => p.spell && p.prayed > 0)
    : null;
  const spells = Array.isArray(r.spells)
    ? r.spells
        .slice(0, 400)
        .map((s) => {
          const x = (s && typeof s === "object" ? s : {}) as Record<string, unknown>;
          const level = num(x.level);
          return {
            name: text(x.name, 60),
            level: level === null ? null : Math.max(0, Math.min(9, Math.round(level))),
            sp: text(x.sp, 12),
            prayer: text(x.prayer, 16),
            note: text(x.note, 160),
          };
        })
        .filter((s) => s.name)
    : null;
  return {
    id,
    name,
    player: text(r.player, 40),
    race: text(r.race, 40),
    culture: text(r.culture, 40),
    cls: text(r.cls, 40),
    subclass: text(r.subclass, 40),
    cls2: text(r.cls2, 40),
    subclass2: text(r.subclass2, 40),
    summary: text(r.summary, 160),
    hp: num(r.hp),
    maxHp: num(r.maxHp),
    ac: text(r.ac, 10),
    acShield: text(r.acShield, 10),
    init: init === null ? null : bonus(init),
    sp: num(r.sp),
    maxSp: num(r.maxSp),
    attacks,
    sneakRank: rank !== null && rank >= 1 ? Math.min(20, Math.round(rank)) : null,
    strBonus: str === null ? null : bonus(str),
    rest: restOf(r.rest),
    // Made from the id, so a card only ever opens that character's own sheet.
    url: `https://docs.google.com/spreadsheets/d/${id}/edit`,
    ...(spells ? { spells } : {}),
    ...(ki ? { ki } : {}),
    ...(prayedToday ? { prayedToday } : {}),
    ...(combatRest ? { combatRest } : {}),
    ...(r.magicRest === true ? { magicRest: true } : {}),
    ...(bodyPoints !== null && bodyPoints >= 0 && bodyPoints <= 99 ? { bodyPoints: Math.round(bodyPoints) } : {}),
    ...(longRestHp !== null ? { longRestHp } : {}),
  };
}

/** A character's ki from the script, or null (none, or not a ki pool). */
function cleanKi(raw: unknown): CharacterKi | null {
  const k = (raw && typeof raw === "object" ? raw : null) as Record<string, unknown> | null;
  const max = num(k?.max);
  if (!k || max === null || max < 1) return null;
  const abilities = (Array.isArray(k.abilities) ? k.abilities : [])
    .slice(0, 30)
    .map((a) => {
      const x = (a && typeof a === "object" ? a : {}) as Record<string, unknown>;
      const cost = num(x.cost);
      return { name: text(x.name, 60), cost: cost === null ? 0 : Math.max(0, Math.min(MAX_KI, Math.round(cost))), note: text(x.note, 300) };
    })
    .filter((a) => a.name && a.cost > 0);
  return { max: Math.min(MAX_KI, Math.round(max)), abilities };
}

/** The most spell points one cast can spend (a 9th-level spell's cost, by the handbook). */
export const MAX_SPEND = 55;

/**
 * What a spell costs to cast at its own level, from the sheet's SP column: "2" and "2+" (it can
 * take more) are 2; a cantrip ("7/day") and anything without a number cost nothing.
 */
export function spellCost(sp: string): number {
  if (/\/\s*day/i.test(sp)) return 0;
  const n = Number(sp.match(/^\s*(\d+)/)?.[1] ?? 0);
  return Math.max(0, Math.min(MAX_SPEND, n));
}

/** Spell points by the level a spell is cast at, as the sheets have them: "1→1 · 2→2 · 3→3 · 4→5 · 5→8 · ...". */
export const COST_BY_LEVEL = [0, 1, 2, 3, 5, 8, 13, 21, 34, 55];

/**
 * What a spell costs cast at `level`: the sheet's SP at its own level, and the cost of the level
 * above that. A cantrip ("7/day") costs nothing at any level.
 */
export function castCost(sp: string, own: number | null, level: number): number {
  if (own === null || level <= own || /\/\s*day/i.test(sp)) return spellCost(sp);
  return COST_BY_LEVEL[Math.min(9, level)];
}

/** A spell's name as something to pray for: what the sheet calls it, trimmed and not silly. */
export function isSpellName(v: unknown): v is string {
  return typeof v === "string" && v.trim() === v && v.length >= 1 && v.length <= 60 && !/[\u0000-\u001f\u007f]/.test(v);
}

/** A token's label for a character: their first name. */
export function characterLabel(c: Pick<Character, "name">): string {
  return c.name.split(/\s+/)[0] ?? c.name;
}

/** A magic weapon's step: its wielder goes, in an instant, to a place they can see. */
export interface WeaponStep {
  weapon: string;
  /** How far it takes them, in metres. */
  metres: number;
  /** How many times a day. */
  perDay: number;
}

/**
 * The step a weapon gives, when its attack row on the sheet says so beside its damage, as
 * "dmg +1 · step 10 m, 1/day" (once a day when it doesn't say how often). Null for any other weapon.
 */
export function weaponStep(a: Pick<CharacterAttack, "weapon" | "bonus">): WeaponStep | null {
  const m = /\bstep\s+(\d{1,3}(?:\.\d+)?)\s*m\b(?:\s*,?\s*([1-9])\s*\/\s*day)?/i.exec(a.bonus);
  const metres = m ? Number(m[1]) : 0;
  return m && metres > 0 ? { weapon: a.weapon, metres, perDay: Number(m[2] ?? 1) } : null;
}

/**
 * What a weapon's steps today are counted under, with what's been prayed for: a new day clears
 * both. No spell is called this.
 */
export function stepKey(weapon: string): string {
  return `used: ${weapon}`.slice(0, 60).trim();
}

/** How many of a weapon's steps are left today. */
export function stepsLeft(c: Pick<Character, "prayed">, step: WeaponStep): number {
  return Math.max(0, step.perDay - (c.prayed?.[stepKey(step.weapon)] ?? 0));
}

/**
 * The to-hit modifier a sheet's "To-hit" cell gives (its first number: "+1 · thrown 0" is +1,
 * "0 missile" is 0), and the damage bonus its last column gives ("dmg +2" is +2; "no STR bonus" 0).
 */
export function attackModifiers(a: Pick<CharacterAttack, "toHit" | "bonus">): { toHit: number; damage: number } {
  const first = (s: string) => bonus(Number(s.match(/[+-]?\d+/)?.[0] ?? 0));
  const dmg = a.bonus.match(/dmg\s*([+-]\s*\d+)/i)?.[1]?.replace(/\s+/g, "");
  return { toHit: first(a.toHit), damage: dmg ? bonus(Number(dmg)) : 0 };
}

/**
 * A token's initiative as it's added to the list: a d10 (INITIATIVE_DIE), with the sheet's
 * initiative bonus (its INT bonus) for a character, and never past INITIATIVE_MAX; a creature
 * without a sheet rolls the d10 alone.
 */
export function initiativeRoll(c: Pick<Character, "init"> | null): number {
  return Math.min(INITIATIVE_MAX, secureRng(10) + 1 + (c?.init ?? 0));
}

/** The chat keeps a roll's label to 60 characters. */
const LABEL_MAX = 60;

/** What an attack roll is for, the end of its label. */
export type AttackRollKind = "to hit" | "damage" | "crit damage" | "sneak damage" | "crit sneak damage";
/** The damage rolls among them: the ones that come after a hit. */
export const DAMAGE_ROLLS: readonly AttackRollKind[] = ["damage", "crit damage", "sneak damage", "crit sneak damage"];

/** An attack roll's label, "Testa: Longbow to hit": a long weapon's name is shortened rather than "to hit". */
export function attackLabel(who: string, weapon: string, what: AttackRollKind): string {
  const room = LABEL_MAX - `${who}:  ${what}`.length;
  const name = weapon.length > room ? `${weapon.slice(0, Math.max(1, room - 1)).trimEnd()}…` : weapon;
  return `${who}: ${name} ${what}`.slice(0, LABEL_MAX);
}

/**
 * The dice rolled to hit, by the group's handbook: two d10, with the sheet's to-hit added (its
 * DEX bonus for a weapon the character is proficient with, and the rest the sheet works out).
 */
export const TO_HIT_DIE = "2d10";

export interface PrayedToday {
  spell: string;
  prayed: number;
  cast: number;
}

/** A spell's name for matching prayers: any "(R)" or "(1)" aside, any case. */
export function prayedKey(spell: string): string {
  return spell.trim().replace(/\s*\((R|\d+)\)\s*$/i, "").toLowerCase();
}

/**
 * A prayed spell's castings left today by the sheet (prayed − cast), when the sheet keeps the
 * list and lists any (0 for a spell not on it); null when it doesn't, and Table's own count is used.
 */
export function prayedOnSheet(c: Pick<Character, "prayedToday">, spell: string): number | null {
  if (!c.prayedToday?.length) return null;
  const key = prayedKey(spell);
  const row = c.prayedToday.find((p) => prayedKey(p.spell) === key);
  return row ? Math.max(0, row.prayed - row.cast) : 0;
}

export interface SpellRest {
  level: number;
  con: number;
  primary: number;
}

function restOf(v: unknown): SpellRest | null {
  const x = v as { level?: unknown; con?: unknown; primary?: unknown } | null;
  if (!x || typeof x !== "object") return null;
  const n = (y: unknown) => (typeof y === "number" && Number.isFinite(y) ? Math.round(y) : typeof y === "string" && y.trim() !== "" && Number.isFinite(Number(y)) ? Math.round(Number(y)) : null);
  const level = n(x.level), con = n(x.con), primary = n(x.primary);
  if (level === null || level < 1 || level > 60 || con === null || primary === null) return null;
  return { level, con: Math.max(-10, Math.min(10, con)), primary: Math.max(-10, Math.min(10, primary)) };
}

/** A rest's kind: the first long rest after a day with activity, or a successive one (a second day of rest). */
export type RestKind = "long" | "successive";

/**
 * The spell points a rest gives back (the handbook's spell point recuperation): a long rest
 * 3 × level + CON bonus + spell-stat bonus; a successive long rest 3 × (level + CON + stat).
 * Null when the sheet doesn't say (a script before version 8, or no caster).
 */
export function restGain(c: Pick<Character, "rest">, kind: RestKind): number | null {
  const r = c.rest;
  if (!r) return null;
  const gain = kind === "long" ? 3 * r.level + r.con + r.primary : 3 * (r.level + r.con + r.primary);
  return Math.max(0, gain);
}

/**
 * A combat rest's dice from the sheet's "Combat rest (after a fight)" ("d3 + d2 · F-level 4",
 * "d4 + d5", "d3 + 1", "d2"), as Table rolls them ("1d3+1d2"); null when it isn't dice.
 */
export function combatRestDice(v: unknown): string | null {
  if (typeof v !== "string") return null;
  const dice = (v.split("·")[0] ?? "").replace(/\s+/g, "").toLowerCase();
  if (dice.length > 40 || !dice.includes("d") || !/^(\d{0,2}d\d{1,2}|\d{1,2})(\+(\d{0,2}d\d{1,2}|\d{1,2}))*$/.test(dice)) return null;
  // A d1 (a level-1 Samurai's "d4 + d1") is always 1.
  return dice.replace(/(^|\+)d/g, (_, before: string) => `${before}1d`).replace(/(^|\+)1d1(?=\+|$)/g, (_, before: string) => `${before}1`);
}

/**
 * A spellcaster's combat rest after magical damage (the handbook's p90, for a class whose Combat
 * rest on the sheet's Ref Classes says so): d3 + d(the highest spell level they cast) instead of
 * their usual one, when at least half the damage was magical. Not both after one fight. Null when
 * their class doesn't give the choice, or they cast nothing above a cantrip (`highest` is
 * spellfx.ts highestLevel of their castList).
 */
export function magicRestDice(c: Pick<Character, "magicRest">, highest: number): string | null {
  if (!c.magicRest || !(highest >= 1)) return null;
  const n = Math.min(9, Math.floor(highest));
  return n === 1 ? "1d3+1" : `1d3+1d${n}`;
}

/** A combat rest's dice as the sheet words them: "d3 + d2". */
export function combatRestText(dice: string): string {
  return dice.replace(/(^|\+)1d/g, "$1d").replace(/\+/g, " + ");
}

/**
 * The most HP a combat rest can bring a character back to: it gives back fatigue only (the
 * handbook's "Regaining lost hit points"), so body points they've lost stay lost. Null when the
 * sheet doesn't say their HP.
 */
export function combatRestCap(c: Pick<Character, "hp" | "maxHp" | "bodyPoints">): number | null {
  if (c.hp === null || c.maxHp === null) return null;
  const bp = c.bodyPoints;
  if (bp === undefined || bp > c.maxHp) return c.maxHp;
  return Math.min(c.hp, bp) + (c.maxHp - bp);
}

/** Whether a combat rest would give a character anything back: they have lost fatigue to regain. */
export function fatigueToRegain(c: Pick<Character, "hp" | "maxHp" | "bodyPoints">): boolean {
  const cap = combatRestCap(c);
  return cap !== null && c.hp !== null && c.hp < cap;
}

/** The most HP one combat rest can give back, as the script takes it. */
export const MAX_HEAL = 100;

/**
 * The HP a long rest gives back, from the sheet's "Long rest (8 hours)" ("Regain 9 HP (must be at
 * full body points)"), which works it out by the handbook: their class's hit die at its most, and
 * their CON bonus. Null when it doesn't say (a script before version 11, or no class yet).
 */
export function longRestHpOf(v: unknown): number | null {
  const n = typeof v === "number" ? v : typeof v === "string" ? Number(/^\s*Regain\s+(\d{1,3})\s+HP\b/i.exec(v)?.[1] ?? NaN) : NaN;
  return Number.isInteger(n) && n >= 1 && n <= MAX_HEAL ? n : null;
}

/** What one long rest would give a character back, as Table last read their sheet. */
export interface LongRestGain {
  /** HP back, up to their Maximum HP: 0 when `held`; null when their sheet doesn't say (a script before version 11). */
  hp: number | null;
  /** Their Current HP is below their body points: they've lost some, so the long rest gives them no HP. */
  held: boolean;
  /** Spell points back, up to their Maximum (restGain); null for no caster, or a sheet that doesn't say. */
  sp: number | null;
}

/**
 * What a long rest (`kind`, for the spell points) would give a character back: their sheet's
 * long-rest HP, only at full body points (the handbook's "must be at full body points") and up to
 * Maximum HP, and the spell points of that kind of rest. The script checks the body points again
 * on the sheet as it is when it writes.
 */
export function longRestGain(c: Pick<Character, "hp" | "maxHp" | "bodyPoints" | "longRestHp" | "sp" | "maxSp" | "rest">, kind: RestKind): LongRestGain {
  const held = c.hp !== null && c.bodyPoints !== undefined && c.hp < c.bodyPoints;
  const hp = c.longRestHp === undefined || c.hp === null || c.maxHp === null ? null : held ? 0 : Math.max(0, Math.min(c.longRestHp, c.maxHp - c.hp));
  const gain = restGain(c, kind);
  const sp = gain === null || c.sp === null || c.maxSp === null ? null : Math.max(0, Math.min(gain, c.maxSp - c.sp));
  return { hp, held, sp };
}

/** The die rolled for initiative, by the group's handbook: one d10, with the sheet's initiative bonus (its INT bonus) added. */
export const INITIATIVE_DIE = "1d10";

/** The most an initiative can be, by the handbook: a d10 and a bonus past 10 is 10. */
export const INITIATIVE_MAX = 10;

/** A dice expression with a modifier: "2d10+1", "1d6+2", "1d8". */
export function withModifier(dice: string, mod: number): string {
  return mod > 0 ? `${dice}+${mod}` : mod < 0 ? `${dice}${mod}` : dice;
}

/** A character's damage dice, when the sheet's cell is dice ("1d8", "2d6"); null otherwise. */
export function damageDice(a: Pick<CharacterAttack, "damage">): string | null {
  const m = a.damage.replace(/\s+/g, "").match(/^(\d{0,2})d(\d{1,3})$/i);
  return m ? `${m[1] || "1"}d${m[2]}` : null;
}

/**
 * A critical hit's damage, by the group's handbook: the weapon's damage with its dice's most added
 * again, bonuses not doubled ("1d8" and dmg +2: 1d8+10; "2d6": 2d6+12); null when the sheet's
 * damage isn't dice.
 */
export function critDamage(a: Pick<CharacterAttack, "damage" | "bonus">): string | null {
  const dice = damageDice(a);
  return dice ? damageRoll({ dice, damage: attackModifiers({ toHit: "", bonus: a.bonus }).damage, sneak: null }, { crit: true }) : null;
}

/**
 * One way to use an attack on the card: the weapon itself, and for one the sheet gives a thrown
 * to-hit too ("+3 · thrown +2"), thrown. `sneak` is a rogue's sneak attack dice for it, as the
 * sheet works them out in the last column ("sneak 4d6", "sneak 4d6 / 3d6 thrown"; a ranged
 * weapon's already one fewer), else null.
 */
export interface AttackWay {
  name: string;
  /** The sheet's name for the weapon (a thrown way's too). */
  weapon: string;
  /** What the sheet says of it (range, to-hit, bonus), for a tooltip. */
  detail: string;
  toHit: number;
  /** Its damage dice ("1d8"), or null when the sheet's damage isn't dice. */
  dice: string | null;
  /** Its damage bonus: the sheet's, and the STR bonus for a ranged weapon matched to their strength. */
  damage: number;
  sneak: string | null;
  /** A missile weapon (bow, crossbow): one that can be matched to their strength. */
  ranged: boolean;
  /** A ranged weapon the GM marked as matched to their strength (its damage has their STR bonus). */
  strMatched: boolean;
}

/** What else of a character's goes into their attacks. */
export interface AttackOptions {
  /** Their Sneak Attack rank (Character.sneakRank). */
  sneakRank?: number | null;
  /** Their STR damage bonus (Character.strBonus). */
  strBonus?: number | null;
  /** Their ranged weapons matched to their strength (Character.strMatched). */
  strMatched?: readonly string[];
}

/**
 * A character's ways of attacking with a weapon. With their Sneak Attack rank (`sneakRank`, from
 * their skills), a sneak attack is that many d6 in melee and one fewer at range (a missile weapon,
 * or one thrown), by the handbook (p75; the DM: always d6). Without it, the sheet's own words for
 * the weapon are used. A ranged weapon matched to their strength adds their STR bonus to damage
 * (the sheet gives a melee weapon's itself).
 */
export function attackWays(a: CharacterAttack, o: AttackOptions = {}): AttackWay[] {
  const { sneakRank = null } = o;
  const mods = attackModifiers(a);
  const dice = damageDice(a);
  const s = a.bonus.match(/sneak(?:\s+attack)?\s*(\d{1,2})d(\d{1,3})(?:\s*\/\s*(\d{1,2})d(\d{1,3})\s*thrown)?/i);
  const d6 = (n: number) => (n >= 1 ? `${n}d6` : null);
  const ranged = /missile/i.test(a.toHit);
  const strMatched = ranged && !!o.strMatched?.includes(a.weapon);
  const damage = mods.damage + (strMatched ? (o.strBonus ?? 0) : 0);
  const sneak = sneakRank ? d6(ranged ? sneakRank - 1 : sneakRank) : s ? `${s[1]}d${s[2]}` : null;
  const detail = [a.range && `Range ${a.range}`, a.toHit && `To hit ${a.toHit}`, a.bonus].filter(Boolean).join(" · ");
  const ways: AttackWay[] = [{ name: a.weapon, weapon: a.weapon, detail, toHit: mods.toHit, dice, damage, sneak, ranged, strMatched }];
  const thrown = a.toHit.match(/thrown\s*([+-]?\d+)/i);
  if (thrown) {
    // Thrown is ranged: one die fewer (the sheet's own thrown sneak attack, when there's no rank).
    const thrownSneak = sneakRank ? d6(sneakRank - 1) : s?.[3] ? `${s[3]}d${s[4]}` : s ? d6(Number(s[1]) - 1) : null;
    ways.push({ name: `${a.weapon}, thrown`, weapon: a.weapon, detail, toHit: bonus(Number(thrown[1])), dice, damage: mods.damage, sneak: thrownSneak, ranged: false, strMatched: false });
  }
  return ways;
}

/**
 * The damage roll for a way of attacking: its dice and bonus, with the sneak attack dice when
 * `sneak` (and it has them), and on a crit the most its own dice can roll added again (not the
 * sneak attack's, nor the bonus). Null when its damage isn't dice.
 */
export function damageRoll(w: Pick<AttackWay, "dice" | "damage" | "sneak">, opts: { crit?: boolean; sneak?: boolean } = {}): string | null {
  if (!w.dice) return null;
  const [count, sides] = w.dice.split("d").map(Number);
  const dice = opts.sneak && w.sneak ? `${w.dice}+${w.sneak}` : w.dice;
  return withModifier(dice, w.damage + (opts.crit ? count * sides : 0));
}

/** A card's roll to hit: its label ends "to hit" (attackLabel). */
const TO_HIT_LABEL = / to hit$/;

/**
 * What a roll in the chat came to, by the group's handbook: a natural 20 on its two d10 (both tens) is
 * a critical hit, a natural 2 (both ones) a critical failure. It counts on the handbook's own roll for
 * combat and saves: a card's roll to hit (its label ends "to hit", attackLabel, and its first dice are
 * two d10), and the chat's **2d10**, **Advantage** and **Disadvantage** (no label: two d10 and at most
 * a bonus; the same typed counts too). Anything else, damage among it, is null. A roll made twice is
 * read off the go that was kept (its own terms are that go's). The chat's words and the full-screen
 * CRIT! and FUMBLE! (client/critSplash.ts) both come from here, so they can't disagree.
 */
export function critOf(m: Pick<ChatMessage, "kind" | "text" | "roll">): "hit" | "fail" | null {
  const terms = m.roll?.terms ?? [];
  const first = terms[0];
  if (m.kind !== "roll" || first?.kind !== "dice" || first.sign !== 1 || first.count !== 2 || first.sides !== 10) return null;
  const toHit = TO_HIT_LABEL.test(m.text);
  const handbook = m.text === "" && terms.slice(1).every((t) => t.kind === "num");
  if (!toHit && !handbook) return null;
  if (first.rolls.length !== 2 || first.rolls.some((d) => d.dropped)) return null;
  const natural = first.rolls[0].v + first.rolls[1].v;
  return natural === 20 ? "hit" : natural === 2 ? "fail" : null;
}

/**
 * What the chat says of a natural 20 or 2 (critOf): on a card's roll to hit, a critical hit or
 * failure; on the chat's own 2d10, which may be a save as well as an attack, just what it was.
 */
export function critWords(m: Pick<ChatMessage, "text">, crit: "hit" | "fail"): string {
  if (TO_HIT_LABEL.test(m.text)) return crit === "hit" ? "Critical hit!" : "Critical failure!";
  return crit === "hit" ? "Natural 20!" : "Natural 2!";
}

/**
 * Who a natural 20 or 2 is told of as: on a card's roll to hit the character or monster ("Testa" of
 * "Testa: Longbow to hit"), otherwise whoever rolled it.
 */
export function critWho(m: Pick<ChatMessage, "text" | "name">): string {
  const at = m.text.indexOf(": ");
  return TO_HIT_LABEL.test(m.text) && at > 0 ? m.text.slice(0, at) : m.name;
}
