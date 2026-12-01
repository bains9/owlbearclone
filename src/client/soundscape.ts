// Plays what's on in a room (its settings' sounds, chosen by the GM) on this device, at this device's
// own volume. A browser plays only after a click on the page: until then the sound is held, the page
// says so (ui/SoundPanel.tsx SoundHeldNotice), and the next click or key starts it.

import { buildCritSound, buildSound, buildSting, type CritKind, type RunningSound } from "./soundEngine";
import { STING_GAP_MS, type RoomSounds, type StingId } from "../shared/sounds";

const VOLUME_KEY = "tabletop-sound-volume";
const MUTED_KEY = "tabletop-sound-muted";

/** Well clear of voice chat, but plainly there: the first weather sound was too quiet to hear at all. */
export const DEFAULT_VOLUME = 0.7;

/** How far ahead one-off sounds are scheduled, and how often: enough to ride out a busy page. */
const LOOKAHEAD = 2;
const PUMP_MS = 400;
/** Long enough to fade out in, then its nodes go. */
const FADE_OUT_S = 3;
/** A browser that's about to allow it takes a moment: no notice for that. */
const HELD_AFTER_MS = 500;
const PREVIEW = "preview";
/** How long a browser that's about to allow sound is given to: a hit any later is no use. */
const STING_WAIT_MS = 600;

export interface SoundState {
  volume: number;
  muted: boolean;
  /** The browser is holding the sound back until a click. */
  held: boolean;
  /** The sound being heard on this device only. */
  preview: string | null;
}

interface Layer {
  id: string;
  gain: GainNode;
  sound: RunningSound;
}

function loadNumber(key: string, fallback: number): number {
  try {
    const raw = localStorage.getItem(key);
    const n = raw === null ? NaN : Number(raw);
    return Number.isFinite(n) ? Math.min(1, Math.max(0, n)) : fallback;
  } catch {
    return fallback;
  }
}

function save(key: string, value: string): void {
  try {
    localStorage.setItem(key, value);
  } catch {
    // No storage: this page only.
  }
}

let state: SoundState | null = null;
const listeners = new Set<() => void>();

export function soundState(): SoundState {
  return (state ??= { volume: loadNumber(VOLUME_KEY, DEFAULT_VOLUME), muted: loadNumber(MUTED_KEY, 0) === 1, held: false, preview: null });
}

function setState(patch: Partial<SoundState>): void {
  state = { ...soundState(), ...patch };
  for (const l of listeners) l();
}

export function subscribeSound(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

/** The slider's 0 to 1 as loudness, so its middle sounds like the middle. */
export function volumeGain(volume: number): number {
  return Math.min(1, Math.max(0, volume)) ** 1.7;
}

let ctx: AudioContext | null = null;
let master: GainNode | null = null;
/** What's playing goes through this, so it can drop away under a hit. */
let duck: GainNode | null = null;
/** And through this, so it can drop away under a CRIT! or FUMBLE! (playCritSound). */
let hush: GainNode | null = null;
/** Where a CRIT! or FUMBLE! goes out: its own level and limiter, not this device's volume. */
let shout: AudioNode | null = null;
let lastSting = -Infinity;
let wanted: RoomSounds = {};
const layers = new Map<string, Layer>();
let timer: ReturnType<typeof setInterval> | null = null;
let heldTimer: ReturnType<typeof setTimeout> | null = null;
let listening = false;

function context(): AudioContext | null {
  if (ctx) return ctx;
  try {
    ctx = new AudioContext();
  } catch {
    return null; // No Web Audio here: silence.
  }
  master = ctx.createGain();
  master.gain.value = volumeGain(soundState().volume);
  // Four sounds at once, or thunder over the top of them, stay inside what speakers can play.
  const limiter = ctx.createDynamicsCompressor();
  limiter.threshold.value = -8;
  limiter.knee.value = 8;
  limiter.ratio.value = 12;
  limiter.attack.value = 0.003;
  limiter.release.value = 0.2;
  master.connect(limiter).connect(ctx.destination);
  duck = ctx.createGain();
  duck.gain.value = 1;
  hush = ctx.createGain();
  hush.gain.value = 1;
  duck.connect(hush).connect(master);
  ctx.onstatechange = checkHeld;
  return ctx;
}

const GESTURES = ["pointerdown", "pointerup", "click", "touchend", "keydown"];

function onGesture(): void {
  unlockSound();
}

function listenForGesture(on: boolean): void {
  if (on === listening) return;
  listening = on;
  for (const g of GESTURES) {
    if (on) window.addEventListener(g, onGesture, true);
    else window.removeEventListener(g, onGesture, true);
  }
}

/** Called from a click or key (Safari plays only sound started in the gesture itself). */
export function unlockSound(): void {
  if (ctx && ctx.state !== "running") void ctx.resume().catch(() => {});
}

function checkHeld(): void {
  const waiting = layers.size > 0 && !!ctx && ctx.state !== "running";
  listenForGesture(waiting);
  if (heldTimer !== null) clearTimeout(heldTimer);
  heldTimer = null;
  if (!waiting) {
    if (soundState().held) setState({ held: false });
    return;
  }
  void ctx!.resume().catch(() => {});
  heldTimer = setTimeout(() => {
    heldTimer = null;
    if (layers.size > 0 && ctx && ctx.state !== "running" && !soundState().held) setState({ held: true });
  }, HELD_AFTER_MS);
}

function pump(): void {
  if (!ctx || ctx.state !== "running") return;
  const now = ctx.currentTime;
  for (const layer of layers.values()) layer.sound.pump(now, now + LOOKAHEAD);
}

function addLayer(key: string, id: string, level: number): void {
  const c = context();
  if (!c || !duck) return;
  const gain = c.createGain();
  gain.gain.value = 0;
  gain.connect(duck);
  const sound = buildSound(id, c, gain);
  if (!sound) {
    gain.disconnect();
    return;
  }
  gain.gain.setTargetAtTime(level, c.currentTime, 0.6);
  layers.set(key, { id, gain, sound });
  timer ??= setInterval(pump, PUMP_MS);
  pump();
}

function removeLayer(key: string): void {
  const layer = layers.get(key);
  if (!layer || !ctx) return;
  layers.delete(key);
  const now = ctx.currentTime;
  layer.gain.gain.cancelScheduledValues(now);
  layer.gain.gain.setTargetAtTime(0, now, FADE_OUT_S / 5);
  layer.sound.stop(now + FADE_OUT_S);
  setTimeout(() => layer.gain.disconnect(), (FADE_OUT_S + 0.2) * 1000);
  if (!layers.size && timer !== null) {
    clearInterval(timer);
    timer = null;
  }
}

function apply(): void {
  // Muted makes nothing at all, so a slow device gets the work back.
  const on = soundState().muted ? {} : wanted;
  for (const key of [...layers.keys()]) if (key !== PREVIEW && !(key in on)) removeLayer(key);
  for (const [id, level] of Object.entries(on)) {
    const layer = layers.get(id);
    if (layer) layer.gain.gain.setTargetAtTime(level, ctx!.currentTime, 0.15);
    else addLayer(id, id, level);
  }
  checkHeld();
}

/** What the room has on. */
export function setRoomSounds(sounds: RoomSounds): void {
  wanted = sounds;
  apply();
}

/** The GM dragging a sound's slider: heard at once, sent to the room when let go. */
export function setSoundLevelHere(id: string, level: number): void {
  const layer = layers.get(id);
  if (layer && ctx) layer.gain.gain.setTargetAtTime(level, ctx.currentTime, 0.05);
}

/** Hears a sound on this device only, or with null stops. */
export function previewSound(id: string | null): void {
  if (soundState().preview === id) return;
  removeLayer(PREVIEW);
  if (id) {
    addLayer(PREVIEW, id, 1);
    unlockSound();
  }
  setState({ preview: id });
  checkHeld();
}

/**
 * One hit (shared/sounds.ts STINGS) on this device, now: the GM pressing the button, or that press
 * arriving here. Everything else playing drops away for the moment of silence before it and comes back
 * under it, as a film's sound does. Not while muted, and never late: if the browser won't play sound
 * straight away, the hit is dropped.
 */
export function playSting(id: StingId): void {
  if (soundState().muted) return;
  const c = context();
  if (!c) return;
  if (c.state === "running") return fireSting(c, id);
  const asked = Date.now();
  c.resume().then(
    () => {
      if (c.state === "running" && Date.now() - asked < STING_WAIT_MS) fireSting(c, id);
    },
    () => {},
  );
}

function fireSting(c: AudioContext, id: StingId): void {
  const now = c.currentTime;
  if (now - lastSting < STING_GAP_MS / 1000 || !master || !duck) return;
  lastSting = now;
  const gain = c.createGain();
  gain.connect(master);
  const { hit, done } = buildSting(id, c, gain, now + 0.02);
  const d = duck.gain;
  d.cancelScheduledValues(now);
  d.setValueAtTime(d.value, now);
  d.setTargetAtTime(0, hit - 0.6, 0.1);
  d.setTargetAtTime(1, hit + 1, 1);
  setTimeout(() => gain.disconnect(), (done - now) * 1000);
}

export function setSoundVolume(volume: number): void {
  const v = Math.min(1, Math.max(0, volume));
  save(VOLUME_KEY, String(v));
  setState({ volume: v });
  if (master && ctx) master.gain.setTargetAtTime(volumeGain(v), ctx.currentTime, 0.04);
}

export function setSoundMuted(muted: boolean): void {
  save(MUTED_KEY, muted ? "1" : "0");
  setState({ muted });
  apply();
}

/**
 * The level a CRIT! or FUMBLE! plays at (soundEngine.ts buildCritSound, each trimmed to peak at full
 * scale), the same on every device: loud and clear over voice chat, just under full scale.
 */
export const CRIT_LEVEL = 0.84;
/** What the room has on drops to this under one, so the two together stay inside what speakers can play. */
export const CRIT_HUSH = 0.2;

/**
 * After the limiter, which adds its own make-up gain and lets the very start of a hit through: so
 * the loudest moment stays over a decibel under full scale (from renderings of both, in Chrome).
 */
export const CRIT_CEILING = 0.88;

/**
 * A CRIT! or FUMBLE!'s way out on any audio context (a page's, or an offline one rendering it): its
 * own level and its own limiter, then the speakers. Never through this device's volume or mute.
 */
export function critOutput(c: BaseAudioContext): GainNode {
  const limiter = c.createDynamicsCompressor();
  limiter.threshold.value = -3;
  limiter.knee.value = 0;
  limiter.ratio.value = 20;
  limiter.attack.value = 0.001;
  limiter.release.value = 0.15;
  const ceiling = c.createGain();
  ceiling.gain.value = CRIT_CEILING;
  limiter.connect(ceiling).connect(c.destination);
  const level = c.createGain();
  level.gain.value = CRIT_LEVEL;
  level.connect(limiter);
  return level;
}

/**
 * A natural 20's or 2's sound (client/critSplash.ts), now, at its own fixed level: the same on every
 * device, whatever this device's volume or mute, and whatever levels the GM gave the room's sounds.
 * The splash's own switch (This device) is its only off. What the room has on drops away under it and
 * comes back. A browser won't play anything until the page has had a click: until then it's skipped,
 * and so is one the browser allows only too late to go with its splash.
 */
export function playCritSound(kind: CritKind): void {
  const activation = (globalThis.navigator as { userActivation?: { hasBeenActive: boolean } } | undefined)?.userActivation;
  if (activation && !activation.hasBeenActive) return;
  const c = context();
  if (!c) return;
  if (c.state === "running") return fireCrit(c, kind);
  const asked = Date.now();
  c.resume().then(
    () => {
      if (c.state === "running" && Date.now() - asked < STING_WAIT_MS) fireCrit(c, kind);
    },
    () => {},
  );
}

function fireCrit(c: AudioContext, kind: CritKind): void {
  const now = c.currentTime;
  shout ??= critOutput(c);
  const gain = c.createGain();
  gain.connect(shout);
  const { done } = buildCritSound(kind, c, gain, now + 0.02);
  if (hush) {
    const h = hush.gain;
    h.cancelScheduledValues(now);
    h.setValueAtTime(h.value, now);
    h.setTargetAtTime(CRIT_HUSH, now, 0.03);
    h.setTargetAtTime(1, done - 0.4, 0.35);
  }
  setTimeout(() => gain.disconnect(), (done - now) * 1000 + 100);
}
