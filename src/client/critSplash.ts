// CRIT! and FUMBLE! (1 December 2026): a natural 20 on the handbook's 2d10 fills the screen with a red
// CRIT! and a deep arcade sound, a natural 2 with a sickly FUMBLE! and a falling "you lose". What
// counts is shared/characters.ts critOf, as for the chat's own words, so the two can't disagree: a card's
// roll to hit, or the chat's 2d10, Advantage and Disadvantage, read off the go that was kept; never
// damage. Only rolls that come in live (RoomClient.onRoll), so never the history a page joins with, and
// only those this page is sent (a Hidden or To GM roll reaches only the GM and the roller). With the
// dice thrown on the map it waits for them to land. One at a time: a second waits for the first to
// finish. Each device can turn them off, splash and sound together (This device, under Change your
// name or colour); the sound plays at full volume otherwise, whatever the sound volume.
import { critOf, critWho } from "../shared/characters";
import type { ChatMessage } from "../shared/types";
import { playCritSound } from "./soundscape";

export interface Splash {
  /** The roll's message: one splash a roll. */
  id: string;
  kind: "hit" | "fail";
  /** Who rolled it: the character or monster on a card, else the person. */
  who: string;
}

/** What each says, across the screen. */
export const SPLASH_WORDS = { hit: "CRIT!", fail: "FUMBLE!" } as const;

/** What each says under that: "Testa — natural 20". */
export function splashLine(s: Pick<Splash, "kind" | "who">): string {
  return `${s.who} — natural ${s.kind === "hit" ? 20 : 2}`;
}

/** How long each stays on screen (ms), sound and all (styles.css's animations last as long). */
export const SPLASH_MS = { hit: 1800, fail: 1900 } as const;
/** A breath between one and the next. */
export const SPLASH_GAP_MS = 150;
/** At most this many wait their turn; more at once are dropped (the chat still has them). */
export const SPLASH_WAITING = 3;
/** The longest a splash waits for its dice to land, should they never say so. */
export const LAND_WAIT_MS = 6000;

const KEY = "tabletop-crit-splash";
/** The choice made on this page, for when the browser won't store it. */
let here: boolean | null = null;

/** Whether this device shows CRIT! and FUMBLE! and plays their sound: on unless it's been turned off. */
export function loadCritSplash(): boolean {
  try {
    const v = localStorage.getItem(KEY);
    if (v === "1" || v === "0") return v === "1";
  } catch {
    // No storage: this page's choice, or the default.
  }
  return here ?? true;
}

export function saveCritSplash(on: boolean): void {
  here = on;
  try {
    localStorage.setItem(KEY, on ? "1" : "0");
  } catch {
    // It lasts as long as the page.
  }
}

/** The splash a live roll gets on this device: a natural 20 or 2 by critOf, unless the device has them off. */
export function splashOf(m: ChatMessage): Splash | null {
  if (!loadCritSplash()) return null;
  const kind = critOf(m);
  return kind ? { id: m.id, kind, who: critWho(m) } : null;
}

let showing: Splash | null = null;
/** Running while one is on screen, and for the breath after it: none, nothing is. */
let timer: ReturnType<typeof setTimeout> | null = null;
const waiting: Splash[] = [];
const seen = new Set<string>();
const listeners = new Set<() => void>();
/** Counts rooms left: dice still landing in one left behind bring no splash into the next. */
let era = 0;

/** The splash on screen now, if any. */
export function currentSplash(): Splash | null {
  return showing;
}

export function subscribeSplash(fn: () => void): () => void {
  listeners.add(fn);
  return () => {
    listeners.delete(fn);
  };
}

function tell(): void {
  for (const fn of listeners) fn();
}

/** Puts a splash on screen with its sound, now or once the one before it has finished. Each roll once. */
export function announce(s: Splash): void {
  if (seen.has(s.id) || waiting.length >= SPLASH_WAITING) return;
  seen.add(s.id);
  if (seen.size > 200) seen.delete(seen.values().next().value!);
  waiting.push(s);
  if (timer === null) next();
}

function next(): void {
  timer = null;
  showing = waiting.shift() ?? null;
  tell();
  if (!showing) return;
  playCritSound(showing.kind);
  timer = setTimeout(() => {
    showing = null;
    tell();
    timer = setTimeout(next, SPLASH_GAP_MS);
  }, SPLASH_MS[showing.kind]);
}

/** Leaving the room: what's on screen and what's waiting go, and dice still landing there bring nothing. */
export function clearSplashes(): void {
  era++;
  if (timer !== null) clearTimeout(timer);
  timer = null;
  waiting.length = 0;
  if (showing) {
    showing = null;
    tell();
  }
}

/**
 * What to call when a roll's dice have landed (dice3d.ts throwDice), to put up its splash then; and
 * at the latest after LAND_WAIT_MS, should they never say so.
 */
export function whenLanded(s: Splash): () => void {
  let done = false;
  const room = era;
  const go = () => {
    if (done) return;
    done = true;
    clearTimeout(late);
    if (room === era) announce(s);
  };
  const late = setTimeout(go, LAND_WAIT_MS);
  return go;
}
