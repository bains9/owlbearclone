/// <reference path="./dice-box.d.ts" />
// Dice thrown on screen (4 November 2026): a roll's dice, in 3D, tossed across the map for everyone
// who gets the roll (so a private one only for the roller and the GM), landing on what the server
// rolled. They act the roll out; they decide nothing. Each is painted in the set it was rolled in
// (shared/diceSets.ts), Classic in the roller's colour. The library (@3d-dice/dice-box-threejs, MIT:
// three.js and cannon-es) loads the first time dice are thrown, so rooms open no slower. Each device
// can turn them off (This device, under Change your name or colour); one set to reduce motion starts
// with them off. A roll made twice (advantage, disadvantage) throws both goes at once; the go not
// kept fades once they land.
import { messageDice, type DiceSetId } from "../shared/diceSets";
import type { ChatMessage, RollResult } from "../shared/types";

/** At most this many dice are thrown for one roll (the rest show in the chat only). */
export const MAX_THROWN = 30;
/**
 * The dice stay on the map after they stop, as on Roll20, until this device's map is clicked or
 * someone rolls again; at most this long (ms), for a screen nobody touches (a table display).
 */
export const LINGER_MS = 30_000;

/**
 * The library's notation for a roll, landing on its results: "2d10+1d6@9,9,4". Each die of a
 * kind it has (d2, d3, d4, d6, d8, d10, d12, d20, d100 as a tens and a units die, Fudge), the
 * dropped ones too, and both goes of a roll made twice; null when there's none to throw.
 */
export function throwNotation(roll: Pick<RollResult, "terms" | "twice">): string | null {
  return thrown(roll).notation;
}

/**
 * For a roll made twice (advantage, disadvantage), which of the thrown dice are the go not kept
 * (counting as throwNotation lays them out: both goes are thrown, in the order rolled): they fade
 * once the dice land. None for any other roll.
 */
export function notKeptDice(roll: Pick<RollResult, "terms" | "twice">): number[] {
  return thrown(roll).notKept;
}

function thrown(roll: Pick<RollResult, "terms" | "twice">): { notation: string | null; notKept: number[] } {
  const dice: { type: string; value: number; notKept: boolean }[] = [];
  const goes = roll.twice ? roll.twice.rolls.map((go, k) => ({ terms: go.terms, notKept: k !== roll.twice?.kept })) : [{ terms: roll.terms, notKept: false }];
  for (const go of goes) throwTerms(go.terms, go.notKept, dice);
  const out = dice.slice(0, MAX_THROWN);
  const notKept = out.flatMap((d, i) => (d.notKept ? [i] : []));
  if (!out.length) return { notation: null, notKept };
  // Runs of the same kind, in order: the results go to the dice in that order.
  const groups: { type: string; n: number }[] = [];
  for (const d of out) {
    const last = groups.at(-1);
    if (last?.type === d.type) last.n++;
    else groups.push({ type: d.type, n: 1 });
  }
  return { notation: `${groups.map((g) => `${g.n}${g.type}`).join("+")}@${out.map((d) => d.value).join(",")}`, notKept };
}

function throwTerms(terms: RollResult["terms"], notKept: boolean, dice: { type: string; value: number; notKept: boolean }[]): void {
  const push = (type: string, value: number) => dice.push({ type, value, notKept });
  for (const t of terms) {
    if (t.kind !== "dice") continue;
    for (const d of t.rolls) {
      if (t.sides === "F") push("df", d.v);
      else if (t.sides === 100) {
        // The tens die reads 00 to 90 (00 for 0 or 100), the units die 0 to 9 (0 for 10): 00 and 0 is 100.
        const units = d.v % 10;
        const tens = d.v - units;
        push("d100", tens === 0 ? 100 : tens);
        push("d10", units === 0 ? 10 : units);
      } else if ([2, 3, 4, 6, 8, 10, 12, 20].includes(t.sides)) push(`d${t.sides}`, d.v);
    }
  }
}

export interface DiceTheme {
  /** The die's colour, its numbers', and their outline (the die's own colour: none). */
  background: string;
  foreground: string;
  outline: string;
  edge: string;
  material: "none" | "glass" | "metal" | "wood";
}

/** Each set's paint as the 3D dice show it (the chat's look, as near as plain colours get). */
const THEMES: Record<Exclude<DiceSetId, "classic">, DiceTheme> = {
  pearl: { background: "#efe6ff", foreground: "#a87a00", outline: "#efe6ff", edge: "#c2a8f0", material: "glass" },
  bone: { background: "#ece2c8", foreground: "#1d1a14", outline: "#ece2c8", edge: "#b9a77f", material: "none" },
  ruby: { background: "#b3122a", foreground: "#ffd76a", outline: "#b3122a", edge: "#6e0618", material: "glass" },
  emerald: { background: "#138a4c", foreground: "#ffffff", outline: "#138a4c", edge: "#064d2a", material: "glass" },
  sapphire: { background: "#1d4fc4", foreground: "#e9eef7", outline: "#1d4fc4", edge: "#0a1f66", material: "glass" },
  amethyst: { background: "#7a35cf", foreground: "#ffffff", outline: "#7a35cf", edge: "#3b0f78", material: "glass" },
  copper: { background: "#c06a34", foreground: "#2a1204", outline: "#c06a34", edge: "#8a4419", material: "metal" },
  frost: { background: "#bfe6f8", foreground: "#0b3354", outline: "#bfe6f8", edge: "#7cc0e2", material: "glass" },
  galaxy: { background: "#1b1550", foreground: "#ffffff", outline: "#1b1550", edge: "#2e2a6e", material: "glass" },
  villain: { background: "#141010", foreground: "#f4ead6", outline: "#141010", edge: "#b3121f", material: "glass" },
  blood: { background: "#8a0c18", foreground: "#fff3df", outline: "#8a0c18", edge: "#120003", material: "glass" },
  hellfire: { background: "#160806", foreground: "#ffc43d", outline: "#160806", edge: "#ff5a1a", material: "glass" },
};

/** The 3D paint for a roll: its set's, or for Classic the roller's colour with white numbers. */
export function diceTheme(set: DiceSetId, rollerColor: string): DiceTheme {
  if (set !== "classic") return THEMES[set];
  const color = /^#[0-9a-f]{6}$/i.test(rollerColor) ? rollerColor : "#4f9dde";
  return { background: color, foreground: "#ffffff", outline: color, edge: color, material: "none" };
}

const KEY = "tabletop-dice-3d";
/** The choice made on this page, for when the browser won't store it. */
let here: boolean | null = null;

/** Whether this device throws the dice (on, unless it's set to reduce motion or turned off). */
export function loadDice3d(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "1" || v === "0") return v === "1";
  } catch {
    // No storage: this page's choice, or the default.
  }
  if (here !== null) return here;
  return !(typeof matchMedia === "function" && matchMedia("(prefers-reduced-motion: reduce)").matches);
}

export function saveDice3d(on: boolean): void {
  here = on;
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // It lasts as long as the page.
  }
}

/** A thrown die's paint (a three.js material), shared by every die like it until one gets its own. */
interface DieMaterial {
  clone(): DieMaterial;
  transparent: boolean;
  opacity: number;
}

/**
 * What the library's box does for us (its own types aren't published). The dice it threw last, in
 * the notation's order, and what draws them, are its own: used only to fade a go not kept, and to
 * see when they've come to rest.
 */
interface Box {
  initialize(): Promise<void>;
  updateConfig(c: Record<string, unknown>): Promise<void>;
  setDimensions(): void;
  roll(notation: string): Promise<unknown>;
  clearDice(): void;
  diceList?: { material: DieMaterial | DieMaterial[]; body?: DieBody }[];
  renderer?: { render(scene: unknown, camera: unknown): void };
  scene?: unknown;
  camera?: unknown;
}

/** A thrown die's physics (cannon-es): asleep (2), slowing (1) or moving (0), and how fast. */
interface DieBody {
  sleepState?: number;
  velocity?: { lengthSquared(): number };
  angularVelocity?: { lengthSquared(): number };
}

/** Every die at rest for this long (ms) is the dice landed: the library itself waits most of a second more. */
const SETTLE_MS = 250;
/** At rest: asleep, or slowing and all but still (the library's "slowing" still lets a die slide a little). */
const REST_SPEED = 20;

function atRest(body: DieBody | undefined): boolean {
  const state = body?.sleepState ?? 0;
  if (state >= 2) return true;
  if (state < 1) return false;
  const speed = (body?.velocity?.lengthSquared() ?? 0) + (body?.angularVelocity?.lengthSquared() ?? 0);
  return speed < REST_SPEED ** 2;
}

/**
 * Resolves once every die of this throw has come to rest (as can be seen, before the library's own
 * second of making sure), or at once when a newer roll takes the map from it; should the library's
 * dice not say, after a while (the roll's own end is waited for too, whichever comes first).
 */
function settled(b: Box, before: ReadonlySet<unknown>, still: () => boolean): Promise<void> {
  return new Promise((resolve) => {
    let since = 0;
    const start = performance.now();
    const look = (now: number) => {
      if (!still() || now - start > 15_000) return resolve();
      const dice = b.diceList ?? [];
      const resting = dice.length > 0 && dice.every((d) => !before.has(d) && atRest(d.body));
      if (!resting) since = 0;
      else if (!since) since = now;
      else if (now - since >= SETTLE_MS) return resolve();
      requestAnimationFrame(look);
    };
    requestAnimationFrame(look);
  });
}

/** A go not kept fades to this much of its paint, over this long (ms), once the dice land. */
export const NOT_KEPT_OPACITY = 0.25;
const FADE_MS = 450;

/** Fades the dice at these places among those thrown (a go not kept), while `still()` holds. */
async function fadeDice(b: Box, which: number[], still: () => boolean): Promise<void> {
  const fading: { m: DieMaterial; from: number }[] = [];
  for (const i of which) {
    const die = b.diceList?.[i];
    if (!die) continue;
    // Its own paint, so the dice like it that were kept keep theirs.
    const own = (Array.isArray(die.material) ? die.material : [die.material]).map((m) => {
      const c = m.clone();
      c.transparent = true;
      fading.push({ m: c, from: c.opacity });
      return c;
    });
    die.material = Array.isArray(die.material) ? own : own[0];
  }
  const { renderer, scene, camera } = b;
  if (!fading.length || !renderer) return;
  const start = performance.now();
  await new Promise<void>((resolve) => {
    const step = (now: number) => {
      if (!still()) return resolve();
      const k = Math.min(1, (now - start) / FADE_MS);
      for (const f of fading) f.m.opacity = f.from * (1 - k * (1 - NOT_KEPT_OPACITY));
      renderer.render(scene, camera);
      if (k < 1) requestAnimationFrame(step);
      else resolve();
    };
    requestAnimationFrame(step);
  });
}

let box: Promise<Box> | null = null;
let boxFor: HTMLElement | null = null;
let throwing = 0;
let names = 0;
/** Lets the dice lying on the map go (a click on it, or the next roll). */
let letGo: (() => void) | null = null;

/** Waits until the map (`el`'s parent) is clicked, the next roll comes, or LINGER_MS pass. */
function linger(el: HTMLElement): Promise<void> {
  return new Promise((resolve) => {
    const stage = el.parentElement;
    const done = () => {
      clearTimeout(timer);
      stage?.removeEventListener("pointerdown", done, true);
      if (letGo === done) letGo = null;
      resolve();
    };
    const timer = setTimeout(done, LINGER_MS);
    stage?.addEventListener("pointerdown", done, true);
    letGo = done;
  });
}

async function makeBox(el: HTMLElement): Promise<Box> {
  if (!el.id) el.id = "dice-throw";
  // A box that failed leaves its canvas: one at a time.
  el.replaceChildren();
  const { default: DiceBox } = (await import("@3d-dice/dice-box-threejs")) as { default: new (selector: string, config: Record<string, unknown>) => Box };
  const b = new DiceBox(`#${el.id}`, { sounds: false, shadows: true, theme_surface: "green-felt", theme_material: "glass", gravity_multiplier: 400, strength: 1.2, baseScale: 70 });
  await b.initialize();
  return b;
}

/**
 * Throws a roll's dice across `el` (the map), painted in its set. They stay where they land, as on
 * Roll20, until the map is clicked or someone rolls again, then fade. A new roll takes over from one
 * still rolling. Nothing happens when this device has them off, or the roll has no dice to throw; a
 * failure (no WebGL, say) only leaves them unthrown. `landed` is called once, as the dice land (a
 * CRIT! waits for it, critSplash.ts), or at once when they aren't thrown.
 */
export async function throwDice(el: HTMLElement, m: Pick<ChatMessage, "roll" | "dice" | "color">, landed?: () => void): Promise<void> {
  let told = false;
  const land = () => {
    if (told) return;
    told = true;
    landed?.();
  };
  if (!m.roll || !loadDice3d()) return land();
  const notation = throwNotation(m.roll);
  if (!notation) return land();
  const mine = ++throwing;
  // The last roll's dice go: these take the map.
  letGo?.();
  try {
    if (!box || boxFor !== el) {
      boxFor = el;
      box = makeBox(el);
    }
    const b = await box;
    // A newer roll took the map before these were thrown.
    if (mine !== throwing) return land();
    const theme = diceTheme(messageDice(m), m.color);
    await b.updateConfig({ theme_customColorset: { name: `tabletop-${++names}`, ...theme, texture: "none" } });
    el.classList.remove("fading");
    el.classList.add("showing");
    b.setDimensions();
    const before = new Set(b.diceList ?? []);
    const rolled = b.roll(notation);
    await Promise.race([rolled, settled(b, before, () => mine === throwing)]);
    land();
    if (mine !== throwing) return;
    await rolled;
    if (mine !== throwing) return;
    const notKept = notKeptDice(m.roll);
    if (notKept.length) await fadeDice(b, notKept, () => mine === throwing);
    if (mine !== throwing) return;
    await linger(el);
    if (mine !== throwing) return;
    el.classList.add("fading");
    await new Promise((r) => setTimeout(r, 600));
    if (mine !== throwing) return;
    b.clearDice();
    el.classList.remove("showing", "fading");
  } catch (err) {
    land();
    console.warn("The dice couldn't be thrown:", err);
    if (mine === throwing) el.classList.remove("showing", "fading");
    box = null;
  }
}
