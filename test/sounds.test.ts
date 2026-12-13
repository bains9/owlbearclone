// Background sounds (Sound in the top bar): the GM chooses from a list made for them, everyone hears
// it at their own volume. The sounds themselves need a real browser to judge; what's checked here is
// that every one can be made, that a browser wouldn't refuse what it's asked to do, and how they're shared.
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { GUIDE } from "../src/client/guide";
import { BOLS, BWAH_BUILD, BWAH_FALL, BWAH_PHRASES, BWAH_SILENCE, CANTINA_CHORDS, CHANT_BASSES, CHANT_KEY, CANTINA_TUNE, DIES_IRAE, DIWALI_ALAAP, DIWALI_ANTARA, DIWALI_BEAT, DIWALI_END, DIWALI_GAT, DIWALI_SA, DIWALI_STHAYI, DIWALI_TAANS, DIWALI_TABLA, GREENSLEEVES, GREENSLEEVES_CHORDS, KYRIE, REQUIEM, SOUND_RECIPES, SOUND_TRIMS, TEENTAAL, THRONE_CHORDS, THRONE_TUNE, YAMAN, CRIT_SOUND_SECONDS, CRIT_TRIMS, buildCritSound, buildSound, buildSting, bwahScore, diwaliScore, readChant, readSargam, shepardVoice, soundsOf, swung } from "../src/client/soundEngine";
import { DEFAULT_SETTINGS, GM_OWNER, sanitizeSettings } from "../src/shared/sanitize";
import { MAX_SOUNDS, SOUNDS, SOUND_GROUPS, STINGS, isSting, sanitizeSounds, soundOption, withSound, withoutSound } from "../src/shared/sounds";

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

const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };
const { DatabaseSync } = (await import(/* @vite-ignore */ "node:" + "sqlite")) as {
  DatabaseSync: new (path: string) => { prepare(q: string): { all(...b: unknown[]): Record<string, unknown>[] } };
};
const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8").then((t) => t.replace(/\r\n/g, "\n"));

// ---------------------------------------------------------------- an audio context to run them on

/** Throws what a browser would throw, and remembers what it was asked. */
class FakeParam {
  value = 0;
  readonly events: { kind: string; value: number; at: number }[] = [];
  private record(kind: string, value: number, at: number): this {
    if (!Number.isFinite(value) || !Number.isFinite(at) || at < 0) throw new RangeError(`${kind}(${value}, ${at})`);
    this.events.push({ kind, value, at });
    return this;
  }
  setValueAtTime(v: number, t: number) {
    return this.record("set", v, t);
  }
  linearRampToValueAtTime(v: number, t: number) {
    return this.record("linear", v, t);
  }
  exponentialRampToValueAtTime(v: number, t: number) {
    if (v <= 0) throw new RangeError(`An exponential ramp can't reach ${v}`);
    return this.record("exponential", v, t);
  }
  setTargetAtTime(v: number, t: number, constant: number) {
    if (constant < 0) throw new RangeError("Negative time constant");
    return this.record("target", v, t);
  }
  setValueCurveAtTime(curve: Float32Array, t: number, seconds: number) {
    if (curve.length < 2 || seconds <= 0 || curve.some((v) => !Number.isFinite(v))) throw new RangeError("Bad curve");
    return this.record("curve", curve.length, t);
  }
  cancelScheduledValues(t: number) {
    return this.record("cancel", 0, t);
  }
}

class FakeNode {
  readonly connected: unknown[] = [];
  connect<T>(to: T): T {
    this.connected.push(to);
    return to;
  }
  disconnect() {
    this.connected.length = 0;
  }
}

class FakeSource extends FakeNode {
  frequency = new FakeParam();
  detune = new FakeParam();
  playbackRate = new FakeParam();
  type = "";
  buffer: unknown = null;
  loop = false;
  startedAt: number | null = null;
  stoppedAt: number | null = null;
  constructor(readonly context: FakeContext) {
    super();
    context.made.push(this);
  }
  start(t = 0) {
    if (this.startedAt !== null) throw new Error("Started twice");
    if (!Number.isFinite(t) || t < 0) throw new RangeError(`start(${t})`);
    this.startedAt = t;
  }
  stop(t = 0) {
    if (this.startedAt === null) throw new Error("Stopped before it started");
    if (!Number.isFinite(t) || t < 0) throw new RangeError(`stop(${t})`);
    this.stoppedAt = t;
  }
}

class FakeContext {
  sampleRate = 4000;
  currentTime = 0;
  state = "running";
  onstatechange: (() => void) | null = null;
  destination = new FakeNode();
  readonly made: FakeSource[] = [];
  createGain() {
    return Object.assign(new FakeNode(), { gain: new FakeParam() });
  }
  createBiquadFilter() {
    return Object.assign(new FakeNode(), { type: "", frequency: new FakeParam(), Q: new FakeParam() });
  }
  createStereoPanner() {
    return Object.assign(new FakeNode(), { pan: new FakeParam() });
  }
  createConvolver() {
    return Object.assign(new FakeNode(), { buffer: null });
  }
  createWaveShaper() {
    return Object.assign(new FakeNode(), { curve: null });
  }
  createDynamicsCompressor() {
    return Object.assign(new FakeNode(), { threshold: new FakeParam(), knee: new FakeParam(), ratio: new FakeParam(), attack: new FakeParam(), release: new FakeParam() });
  }
  createDelay(most = 1) {
    if (!(most > 0) || most >= 180) throw new RangeError(`createDelay(${most})`);
    return Object.assign(new FakeNode(), { delayTime: new FakeParam() });
  }
  createBufferSource() {
    return new FakeSource(this);
  }
  createOscillator() {
    return new FakeSource(this);
  }
  createBuffer(channels: number, length: number) {
    const data = Array.from({ length: channels }, () => new Float32Array(length));
    return { getChannelData: (ch: number) => data[ch] };
  }
  resume() {
    this.state = "running";
    this.onstatechange?.();
    return Promise.resolve();
  }
}

const context = () => new FakeContext() as unknown as BaseAudioContext & FakeContext;

/** Steady all through, made beforehand and looped: nothing more to schedule as they play. */
const STEADY = ["river", "rain", "wind", "blizzard"];

// ---------------------------------------------------------------- the list

describe("the list of sounds", () => {
  it("has a way of making every sound on it, and nothing that isn't on it", () => {
    expect(Object.keys(SOUND_RECIPES).sort()).toEqual(SOUNDS.map((s) => s.id).sort());
    expect(new Set(SOUNDS.map((s) => s.id)).size).toBe(SOUNDS.length);
    expect(new Set(SOUNDS.map((s) => s.name)).size).toBe(SOUNDS.length);
  });

  it("puts every sound under a heading, and says what's in it", () => {
    for (const s of SOUNDS) {
      expect(SOUND_GROUPS).toContain(s.group);
      expect(s.blurb.length).toBeGreaterThan(3);
    }
    for (const g of SOUND_GROUPS) expect(SOUNDS.filter((s) => s.group === g).length).toBeGreaterThan(2);
    expect(soundOption("tavern")?.name).toBe("Tavern");
    expect(soundOption("nope")).toBeUndefined();
  });

  it("keeps a room's sounds real and within bounds, whatever it's sent", () => {
    expect(sanitizeSounds({ tavern: 1, rain: 0.456 })).toEqual({ tavern: 1, rain: 0.46 });
    expect(sanitizeSounds({ tavern: 9, rain: -1 })).toEqual({ tavern: 1, rain: 0.05 });
    expect(sanitizeSounds({ tavern: "loud", rain: NaN, nope: 1, __proto__: 1 })).toEqual({});
    expect(sanitizeSounds({})).toEqual({});
    for (const junk of [null, undefined, "tavern", 4, ["tavern"]]) expect(sanitizeSounds(junk)).toBeNull();
    const many = Object.fromEntries(SOUNDS.map((s) => [s.id, 1]));
    expect(Object.keys(sanitizeSounds(many)!)).toHaveLength(MAX_SOUNDS);
  });

  it("adds, changes and takes away without touching the others, and won't go past the most", () => {
    expect(withSound({ rain: 0.5 }, "tavern")).toEqual({ rain: 0.5, tavern: 1 });
    expect(withSound({ rain: 0.5 }, "rain", 0.8)).toEqual({ rain: 0.8 });
    expect(withoutSound({ rain: 0.5, tavern: 1 }, "rain")).toEqual({ tavern: 1 });
    expect(withoutSound({ rain: 0.5 }, "tavern")).toEqual({ rain: 0.5 });
    const full = { rain: 1, tavern: 1, cave: 1, wind: 1 };
    expect(withSound(full, "river")).toBe(full);
    expect(withSound(full, "rain", 0.5)).toEqual({ ...full, rain: 0.5 });
  });

  it("is part of a room's settings: left out keeps it, an empty list stops it", () => {
    const on = sanitizeSettings({ sounds: { rain: 0.5 } }, DEFAULT_SETTINGS);
    expect(on.sounds).toEqual({ rain: 0.5 });
    expect(on.playersCanDraw).toBe(DEFAULT_SETTINGS.playersCanDraw);
    // Another setting changed, by a page that knows nothing of sounds.
    expect(sanitizeSettings({ playersCanDraw: false }, on)).toMatchObject({ playersCanDraw: false, sounds: { rain: 0.5 } });
    expect(sanitizeSettings({ sounds: "junk" }, on).sounds).toEqual({ rain: 0.5 });
    expect("sounds" in sanitizeSettings({ sounds: {} }, on)).toBe(false);
    // A room that's never had any stays without.
    expect("sounds" in sanitizeSettings({ playersCanDraw: false }, DEFAULT_SETTINGS)).toBe(false);
  });
});

// ---------------------------------------------------------------- the sounds

describe("making them", () => {
  it.each(SOUNDS.map((s) => s.id))("%s: builds and plays for two minutes without a browser refusing anything", (id) => {
    const c = context();
    const sound = buildSound(id, c, c.destination as unknown as AudioNode)!;
    sound.pump(0, 120);
    expect(c.made.length).toBeGreaterThan(0);
    expect(c.made.filter((s) => s.startedAt !== null).length).toBe(c.made.length);
    // The rest keep having things happen in them, right through the two minutes.
    const late = c.made.filter((s) => (s.startedAt ?? 0) > 60);
    if (STEADY.includes(id)) expect(late).toEqual([]);
    else expect(late.length).toBeGreaterThan(0);
  });

  it("wants nothing it doesn't know", () => {
    const c = context();
    expect(buildSound("nope", c, c.destination as unknown as AudioNode)).toBeNull();
  });

  it("schedules only what's due, and keeps going when asked again", () => {
    const c = context();
    const sound = buildSound("cave", c, c.destination as unknown as AudioNode)!;
    sound.pump(0, 10);
    const first = c.made.length;
    expect(c.made.every((s) => (s.startedAt ?? 0) < 12)).toBe(true);
    sound.pump(10, 20);
    expect(c.made.length).toBeGreaterThan(first);
    expect(c.made.every((s) => (s.startedAt ?? 0) < 22)).toBe(true);
  });

  it("a page that slept skips what it missed, rather than playing it all at once", () => {
    const c = context();
    const sound = buildSound("cave", c, c.destination as unknown as AudioNode)!;
    sound.pump(0, 2);
    const before = c.made.length;
    // An hour hidden: nothing is made for the time gone by.
    c.currentTime = 3600;
    sound.pump(3600, 3602);
    const made = c.made.slice(before);
    expect(made.length).toBeLessThan(40);
    expect(made.every((s) => (s.startedAt ?? 0) >= 3599.9)).toBe(true);
  });

  it("stops what runs all the time, and schedules nothing more", () => {
    const c = context();
    const sound = buildSound("storm", c, c.destination as unknown as AudioNode)!;
    const beds = c.made.slice();
    sound.stop(5);
    expect(beds.every((s) => s.stoppedAt === 5)).toBe(true);
    const count = c.made.length;
    sound.pump(0, 60);
    expect(c.made.length).toBe(count);
  });

  it("every sound has been set to match the others, and that can be left out to measure it", () => {
    expect(Object.keys(SOUND_TRIMS).sort()).toEqual(SOUNDS.map((s) => s.id).sort());
    for (const trim of Object.values(SOUND_TRIMS)) expect(trim).toBeGreaterThan(0);
    for (const trimmed of [true, false]) {
      const c = new FakeContext();
      const gains: ReturnType<FakeContext["createGain"]>[] = [];
      const make = c.createGain.bind(c);
      c.createGain = () => {
        const g = make();
        gains.push(g);
        return g;
      };
      buildSound("rain", c as unknown as BaseAudioContext, c.destination as unknown as AudioNode, Math.random, trimmed);
      expect(gains[0].gain.value).toBe(trimmed ? SOUND_TRIMS.rain : 1);
    }
  });

  it("the cantina's band keeps time: every bar of its tune adds up, with a chord for each", () => {
    expect(CANTINA_TUNE).toHaveLength(16);
    expect(CANTINA_CHORDS).toHaveLength(16);
    for (const bar of CANTINA_TUNE) expect(bar.reduce((sum, [, beats]) => sum + beats, 0)).toBe(4);
  });

  it("the dark throne's chant keeps time too, with a chord for each bar", () => {
    expect(THRONE_CHORDS).toHaveLength(THRONE_TUNE.length);
    for (const bar of THRONE_TUNE) expect(bar.reduce((sum, [, beats]) => sum + beats, 0)).toBe(4);
  });

  describe("the big brass", () => {
    const { events, seconds } = bwahScore();
    const hits = events.filter((e) => e.what === "hit");
    const clock = events.filter((e) => e.what === "tick" || e.what === "tock" || e.what === "pulse");

    it("keeps its events in order, all inside the piece, so nothing is ever due before the last", () => {
      for (let i = 1; i < events.length; i++) expect(events[i]!.at).toBeGreaterThanOrEqual(events[i - 1]!.at);
      for (const e of events) expect(e.at).toBeGreaterThanOrEqual(0);
      expect(events[events.length - 1]!.at).toBeLessThan(seconds);
    });

    it("is brass lower than brass goes: bare fifths and octaves with no third, falling two semitones as it dies", () => {
      for (const { chords } of BWAH_PHRASES) {
        for (const chord of chords) {
          expect(chord[0]!).toBeLessThanOrEqual(24);
          // Nothing over the octave: the top notes are what the ear takes for a chord's pitch.
          expect(Math.max(...chord) - chord[0]!).toBeLessThanOrEqual(12);
          for (const n of chord) expect([0, 7]).toContain((n - chord[0]!) % 12);
        }
      }
      expect(12 * Math.log2(1 / BWAH_FALL)).toBeCloseTo(2);
    });

    it("plays every chord of every phrase, and every phrase starts with a build", () => {
      expect(hits.map((h) => h.chord)).toEqual(BWAH_PHRASES.flatMap((p) => p.chords));
      const builds = events.filter((e) => e.what === "build");
      expect(builds).toHaveLength(BWAH_PHRASES.length);
      for (const b of builds) expect(hits.some((h) => Math.abs(h.at - b.at - BWAH_BUILD) < 1e-6)).toBe(true);
    });

    it("hits first once a sound just added has faded in, not while it's still coming up", () => {
      // A new layer comes up with a time constant of 0.6 s (soundscape.ts).
      expect(1 - Math.exp(-hits[0]!.at / 0.6)).toBeGreaterThan(0.9);
    });

    it("has dead silence before each hit that follows a build, and no clock over the hits", () => {
      for (const b of events.filter((e) => e.what === "build")) {
        const hit = b.at + BWAH_BUILD;
        expect(clock.filter((e) => e.at > hit - BWAH_SILENCE && e.at < hit + 3)).toEqual([]);
      }
    });

    it("the clock quickens as it goes", () => {
      const back = events.find((e) => e.what === "back")!;
      const ticks = events.filter((e) => (e.what === "tick" || e.what === "tock") && e.at >= back.at && e.at < back.at + back.seconds!);
      const gaps = ticks.slice(1).map((e, i) => e.at - ticks[i]!.at);
      expect(gaps[0]).toBeCloseTo(0.5);
      expect(gaps[gaps.length - 1]).toBeCloseTo(0.125);
      for (let i = 1; i < gaps.length; i++) expect(gaps[i]!).toBeLessThanOrEqual(gaps[i - 1]! + 1e-9);
    });

    it("cuts dead every time: the bed's swell always finishes before the cut, whichever way the sums round", () => {
      const c = new FakeContext();
      const gains: ReturnType<FakeContext["createGain"]>[] = [];
      const make = c.createGain.bind(c);
      c.createGain = () => {
        const g = make();
        gains.push(g);
        return g;
      };
      const sound = buildSound("bwah", c as unknown as BaseAudioContext, c.destination as unknown as AudioNode)!;
      sound.pump(0, seconds * 3);
      const bed = gains.find((g) => g.gain.events.some((e) => e.kind === "target" && e.value === 0))!;
      const cuts = bed.gain.events.filter((e) => e.kind === "target");
      const swells = bed.gain.events.filter((e) => e.kind === "linear" && e.value === 1);
      expect(swells.length).toBeGreaterThan(8);
      // The last may still be waiting for its cut, which comes after what's been scheduled.
      for (const swell of swells.slice(0, -1)) {
        const cut = cuts.find((e) => e.at >= swell.at - 0.001);
        expect(cut).toBeDefined();
        expect(cut!.at - swell.at).toBeGreaterThan(0.005);
        expect(cut!.at - swell.at).toBeLessThan(0.05);
      }
    });

    it("the rise that never arrives: tones come and go silently, an octave apart, and the whole stays level", () => {
      expect(shepardVoice(0).level).toBeCloseTo(0);
      expect(shepardVoice(1).level).toBeCloseTo(0);
      expect(shepardVoice(1 / 6).hz / shepardVoice(0).hz).toBeCloseTo(2);
      for (const phase of [0, 0.03, 0.08, 0.13]) {
        const sum = [0, 1, 2, 3, 4, 5].reduce((all, i) => all + shepardVoice((phase + i / 6) % 1).level, 0);
        expect(sum).toBeCloseTo(3);
      }
    });

    it("one hit on its own, for the GM's button: the breath in at once, nothing, then the hit, all of it over by the end it says", () => {
      expect(STINGS.map((s) => s.id)).toEqual(["bwah"]);
      expect([isSting("bwah"), isSting("tavern"), isSting(7)]).toEqual([true, false, false]);
      const c = new FakeContext();
      c.currentTime = 10;
      const gains: ReturnType<FakeContext["createGain"]>[] = [];
      const make = c.createGain.bind(c);
      c.createGain = () => {
        const g = make();
        gains.push(g);
        return g;
      };
      const { hit, done } = buildSting("bwah", c as unknown as BaseAudioContext, c.destination as unknown as AudioNode, 10);
      expect(hit).toBeCloseTo(10 + BWAH_BUILD);
      // As loud as a hit in the Bwah sound.
      const out = gains.filter((g) => g.connected.includes(c.destination));
      expect(out.map((g) => g.gain.value)).toEqual([SOUND_TRIMS.bwah]);
      const starts = c.made.map((s) => s.startedAt!);
      expect(starts.filter((t) => t === 10)).toHaveLength(1);
      expect(starts.filter((t) => t === hit).length).toBeGreaterThan(10);
      expect(starts.every((t) => t === 10 || t === hit)).toBe(true);
      // Its lowest note is C1, below what a tuba plays, and nothing in the section or the horns is over C3.
      const notes = c.made.flatMap((s) => s.frequency.events.filter((e) => e.kind === "exponential" && Math.abs(e.at - (hit + 0.16)) < 1e-9).map((e) => e.value));
      expect(Math.min(...notes)).toBeCloseTo(440 * 2 ** ((24 - 69) / 12));
      expect(Math.max(...notes)).toBeLessThan(440 * 2 ** ((48 - 69) / 12));
      // Under it, the sub dives an octave onto that note.
      const dive = c.made.flatMap((s) => s.frequency.events.filter((e) => e.kind === "exponential" && Math.abs(e.at - (hit + 0.6)) < 1e-9));
      expect(dive.map((e) => e.value)).toEqual([expect.closeTo(440 * 2 ** ((24 - 69) / 12), 3)]);
      for (const s of c.made) {
        expect(s.stoppedAt).not.toBeNull();
        expect(s.stoppedAt!).toBeLessThan(done - 5);
      }
    });
  });

  describe("plainchant, as it's written", () => {
    const pitches = (line: string) => readChant(line).flatMap((s) => s.notes.map((n) => n.midi));

    it("opens the Dies Irae on its own notes: F E F D E C D D", () => {
      expect(pitches(DIES_IRAE[0]![0]!)).toEqual([53, 52, 53, 50, 52, 48, 50, 50]);
      expect(readChant(DIES_IRAE[0]![0]!).map((s) => s.text)).toEqual(["Di", "es", "i", "rae,", "di", "es", "il", "la,"]);
    });

    it("is sung deep: a fourth under how it's written, with basses an octave under that", () => {
      const c = context();
      buildSound("gregorian", c, c.destination as unknown as AudioNode)!.pump(0, 1);
      const first = c.made.filter((s) => s.type === "sawtooth").map((s) => s.frequency.events[0]!.value);
      const written = readChant(DIES_IRAE[0]![0]!)[0]!.notes[0]!.midi;
      const on = (m: number) => first.filter((f) => Math.abs(f - 440 * 2 ** ((m - 69) / 12)) < 0.01).length;
      expect(CHANT_KEY).toBe(-5);
      expect(on(written + CHANT_KEY)).toBe(8);
      expect(on(written + CHANT_KEY - 12)).toBe(CHANT_BASSES);
      expect(first).toHaveLength(8 + CHANT_BASSES);
    });

    it("has its verses in pairs, each pair on one melody: a slip in copying either would show", () => {
      expect(DIES_IRAE).toHaveLength(6);
      for (const first of [0, 2, 4]) {
        for (const breath of [0, 1, 2]) expect(pitches(DIES_IRAE[first + 1]![breath]!)).toEqual(pitches(DIES_IRAE[first]![breath]!));
      }
    });

    it("gives every syllable a note, in every piece", () => {
      for (const piece of [DIES_IRAE, REQUIEM, KYRIE]) {
        for (const verse of piece) {
          for (const line of verse) {
            const syllables = readChant(line);
            expect(syllables.length).toBeGreaterThan(1);
            for (const s of syllables) {
              expect(s.text.length).toBeGreaterThan(0);
              expect(s.notes.length).toBeGreaterThan(0);
              for (const n of s.notes) expect(n.midi).toBeGreaterThanOrEqual(45);
            }
          }
        }
      }
    });

    it("reads what's on the page: several notes to a syllable, shapes that aren't notes, flats, and held notes", () => {
      expect(readChant("spar(hvGF)gens(g)")[0]!.notes.map((n) => n.midi)).toEqual([57, 55, 53]);
      // A flat from where it's marked, for the rest of the breath, and not before.
      expect(pitches("Ky(ifg)ri(ixhi)e(i)")).toEqual([59, 53, 55, 57, 58, 58]);
      expect(pitches("a(i)")).toEqual([59]);
      // Two dots hold the last two notes, one the last only, and the end of a breath is always held.
      expect(readChant("so(hd..)na(g)")[0]!.notes.map((n) => n.beats)).toEqual([2, 2]);
      expect(readChant("so(ecd.)na(g)")[0]!.notes.map((n) => n.beats)).toEqual([1, 1, 2]);
      expect(readChant("so(g)na(g)").map((s) => s.notes[0]!.beats)).toEqual([1, 2]);
    });

    it("sings Latin's vowels, and knows what comes before them", () => {
      expect(soundsOf("Di")).toEqual({ vowel: "i", onset: "d" });
      expect(soundsOf("rae,")).toEqual({ vowel: "e", onset: "r" });
      expect(soundsOf("Quan")).toEqual({ vowel: "a", onset: "q" });
      expect(soundsOf("qui")).toEqual({ vowel: "i", onset: "q" });
      expect(soundsOf("scri")).toEqual({ vowel: "i", onset: "scr" });
      expect(soundsOf("býl")).toEqual({ vowel: "i", onset: "b" });
      expect(soundsOf("ae")).toEqual({ vowel: "e", onset: "" });
      expect(soundsOf("thro")).toEqual({ vowel: "o", onset: "thr" });
    });
  });

  describe("Diwali night", () => {
    const { events, seconds, gat } = diwaliScore();
    const beats = (line: string) => readSargam(line).reduce((sum, n) => sum + n.beats, 0);
    const notes = events.filter((e) => e.what === "breath").flatMap((e) => e.notes!.map((n) => ({ ...n, at: e.at + n.at })));
    const strokes = events.filter((e) => e.what === "stroke");

    it("reads sargam: the octave marks, several notes to a beat, holds and rests, and nothing it doesn't know", () => {
      expect(readSargam("N.R G - ,")).toEqual([
        { midi: 59, beats: 0.5 },
        { midi: 62, beats: 0.5 },
        { midi: 64, beats: 2 },
        { midi: 0, beats: 1 },
      ]);
      expect(readSargam("S' M m").map((n) => n.midi)).toEqual([72, 66, 65]);
      expect(readSargam("S---")).toEqual([{ midi: 60, beats: 1 }]);
      expect(() => readSargam("S X")).toThrow();
      expect(() => readSargam("S Q.")).toThrow();
    });

    it("is Raag Yaman throughout: only its notes, the sharp Ma and never the plain one, and only the notation's own", () => {
      for (const line of [...DIWALI_ALAAP, ...DIWALI_GAT]) {
        for (const { midi } of readSargam(line)) if (midi) expect(YAMAN).toContain((((midi - DIWALI_SA) % 12) + 12) % 12);
      }
      expect(DIWALI_GAT.join(" ")).not.toMatch(/m/);
      // A shehnai's range.
      const played = notes.map((n) => n.midi);
      expect(Math.min(...played)).toBeGreaterThanOrEqual(57);
      expect(Math.max(...played)).toBeLessThanOrEqual(76);
    });

    it("every line of the composition is a cycle of teentaal, sixteen beats, and the tabla's is too", () => {
      for (const line of [...DIWALI_STHAYI, ...DIWALI_ANTARA, ...DIWALI_TAANS, ...DIWALI_END]) expect(beats(line)).toBe(16);
      expect(DIWALI_TABLA).toHaveLength(DIWALI_GAT.length);
      for (const bols of DIWALI_TABLA.slice(0, -1)) expect(bols.split(" ")).toHaveLength(16);
      for (const bol of DIWALI_TABLA.join(" ").match(/[A-Z][a-z]*/g)!) expect(BOLS[bol]).toBeDefined();
      expect(TEENTAAL.split(" ")).toEqual(["Dha", "Dhin", "Dhin", "Dha", "Dha", "Dhin", "Dhin", "Dha", "Dha", "Tin", "Tin", "Ta", "Ta", "Dhin", "Dhin", "Dha"]);
    });

    it("the tabla keeps time with the shehnai, and its bass drum is silent through the khali", () => {
      const cycle = 16 * DIWALI_BEAT;
      // Every cycle's first beat has the shehnai on it and the tabla's hardest stroke.
      DIWALI_GAT.forEach((_, c) => {
        const sam = gat + c * cycle;
        const on = strokes.filter((s) => Math.abs(s.at - sam) < 1e-6);
        expect(on.map((s) => s.stroke).sort()).toEqual(["ge", "na"]);
        expect(on[0]!.level).toBe(1);
      });
      // Not in the tihai at the end, which is played stroke for note with the shehnai.
      const theka = strokes.filter((s) => s.stroke === "ge" && s.at < gat + (DIWALI_GAT.length - 2) * cycle - 1e-6);
      expect(theka.length).toBeGreaterThan(100);
      for (const s of theka) {
        const beat = Math.round((((s.at - gat) % cycle) / DIWALI_BEAT) * 1000) / 1000;
        expect(beat < 9 || beat >= 13).toBe(true);
      }
      expect(strokes.length).toBeGreaterThan(200);
    });

    it("ends with a tihai: N. R G three times, the last G landing on the first beat with the tabla, then home and quiet", () => {
      const sam = gat + (DIWALI_GAT.length - 1) * 16 * DIWALI_BEAT;
      const lands = notes.find((n) => Math.abs(n.at - sam) < 1e-6)!;
      expect(lands.midi).toBe(64);
      const tihai = notes.filter((n) => n.at > sam - 12 * DIWALI_BEAT - 1e-6 && n.at < sam + 1e-6).map((n) => n.midi);
      expect(tihai).toEqual([59, 62, 64, 59, 62, 64, 59, 62, 64]);
      // The tabla's strokes are the tihai's notes, and the landing is its last.
      const tablaTihai = [...new Set(strokes.filter((s) => s.at > sam - 12 * DIWALI_BEAT - 1e-6).map((s) => Math.round(s.at * 1000)))];
      expect(tablaTihai).toEqual(notes.filter((n) => n.at > sam - 12 * DIWALI_BEAT - 1e-6 && n.at < sam + 1e-6).map((n) => Math.round(n.at * 1000)));
      expect(notes[notes.length - 1]!.midi).toBe(DIWALI_SA);
    });

    it("keeps its events in order, inside the piece: the puja first, then the alaap, then the tabla", () => {
      for (let i = 1; i < events.length; i++) expect(events[i]!.at).toBeGreaterThanOrEqual(events[i - 1]!.at);
      expect(events[events.length - 1]!.at).toBeLessThan(seconds);
      expect(events[0]!.what).toBe("bell");
      expect(events.filter((e) => e.what === "conch")).toHaveLength(3);
      expect(Math.min(...strokes.map((s) => s.at))).toBe(gat);
      expect(notes[0]!.at).toBeGreaterThan(12);
      expect(notes[0]!.at).toBeLessThan(gat);
      expect(seconds).toBeGreaterThan(180);
      expect(seconds).toBeLessThan(240);
    });

    it("plays the score as written, the tabla tuned to Sa", () => {
      const c = context();
      buildSound("diwali", c, c.destination as unknown as AudioNode)!.pump(0, gat + 2);
      const sines = c.made.filter((s) => s.type === "sine" && (s.startedAt ?? 0) >= gat - 0.01);
      expect(sines.some((s) => Math.abs(s.frequency.events[0]!.value - 440 * 2 ** ((DIWALI_SA - 69) / 12)) < 0.01)).toBe(true);
      const reeds = c.made.filter((s) => s.type === "sawtooth" && (s.startedAt ?? 0) > 12);
      // The drone, the alaap's three breaths, and the composition's first.
      expect(reeds).toHaveLength(5);
    });
  });

  it("swings: the beat stays where it is, and the second eighth of each pair comes late", () => {
    for (const beat of [0, 1, 2, 3, 4]) expect(swung(beat)).toBe(beat);
    expect(swung(0.5)).toBeCloseTo(0.6);
    expect(swung(1.5)).toBeCloseTo(1.6);
    // Always forward, or a note would end before it began.
    for (let b = 0; b < 4; b += 0.25) expect(swung(b + 0.25)).toBeGreaterThan(swung(b));
  });

  it("plays Greensleeves whole: every bar adds up, with a chord for each half of it", () => {
    const eighths = GREENSLEEVES.reduce((sum, [, length]) => sum + length, 0);
    // One note leading in, then sixteen bars of six.
    expect(eighths).toBe(1 + 16 * 6);
    expect(GREENSLEEVES_CHORDS).toHaveLength(16 * 2);
  });
});

// ---------------------------------------------------------------- on a device

describe("on a device", () => {
  let c: FakeContext;
  let listeners: Map<string, () => void>;
  let stored: Map<string, string>;
  const load = () => import("../src/client/soundscape");

  beforeEach(() => {
    vi.resetModules();
    vi.useFakeTimers();
    // Until a page makes its own: one that makes none is seen to have made nothing.
    c = new FakeContext();
    listeners = new Map();
    stored = new Map();
    vi.stubGlobal("AudioContext", function AudioContext() {
      c = new FakeContext();
      return c;
    });
    vi.stubGlobal("window", {
      addEventListener: (name: string, f: () => void) => listeners.set(name, f),
      removeEventListener: (name: string) => listeners.delete(name),
    });
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => stored.get(k) ?? null,
      setItem: (k: string, v: string) => stored.set(k, v),
    });
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("says when the browser's holding it back, and the next click anywhere starts it", async () => {
    const s = await load();
    const seen = vi.fn();
    s.subscribeSound(seen);
    vi.stubGlobal("AudioContext", function AudioContext() {
      c = new FakeContext();
      c.state = "suspended";
      c.resume = () => Promise.resolve(); // Refused: there's been no click yet.
      return c;
    });
    s.setRoomSounds({ rain: 1 });
    expect(s.soundState().held).toBe(false);
    vi.advanceTimersByTime(600);
    expect(s.soundState().held).toBe(true);
    expect(listeners.has("pointerdown")).toBe(true);
    expect(listeners.has("keydown")).toBe(true);
    // A click: this time the browser says yes.
    c.resume = () => {
      c.state = "running";
      c.onstatechange?.();
      return Promise.resolve();
    };
    listeners.get("pointerdown")!();
    expect(s.soundState().held).toBe(false);
    expect(listeners.size).toBe(0);
  });

  it("says nothing when the browser lets it play straight away", async () => {
    const s = await load();
    s.setRoomSounds({ rain: 1 });
    vi.advanceTimersByTime(2000);
    expect(s.soundState().held).toBe(false);
    expect(listeners.size).toBe(0);
  });

  it("starts what's added, leaves what's still on, and fades out what's gone", async () => {
    const s = await load();
    s.setRoomSounds({ rain: 1 });
    const beds = c.made.filter((b) => b.stoppedAt === null);
    expect(beds.length).toBeGreaterThan(0);
    s.setRoomSounds({ rain: 0.5, cave: 1 });
    expect(c.made.length).toBeGreaterThan(beds.length);
    expect(beds.every((b) => b.stoppedAt === null)).toBe(true);
    s.setRoomSounds({ cave: 1 });
    expect(beds.every((b) => b.stoppedAt !== null)).toBe(true);
  });

  it("keeps its own volume, starts plainly audible, and remembers", async () => {
    const s = await load();
    expect(s.soundState().volume).toBe(s.DEFAULT_VOLUME);
    expect(s.volumeGain(0)).toBe(0);
    expect(s.volumeGain(1)).toBe(1);
    expect(s.volumeGain(0.5)).toBeLessThan(0.5);
    s.setSoundVolume(0.3);
    expect(stored.get("tabletop-sound-volume")).toBe("0.3");
    vi.resetModules();
    expect((await load()).soundState().volume).toBe(0.3);
  });

  it("makes nothing at all while muted, and picks up what's on when it isn't", async () => {
    const s = await load();
    s.setSoundMuted(true);
    s.setRoomSounds({ rain: 1 });
    expect(c.made.length).toBe(0);
    vi.advanceTimersByTime(2000);
    expect(s.soundState().held).toBe(false);
    s.setSoundMuted(false);
    expect(c.made.length).toBeGreaterThan(0);
    expect(stored.get("tabletop-sound-muted")).toBe("0");
  });

  it("lets the GM hear one alone, apart from what the room has on", async () => {
    const s = await load();
    s.previewSound("cave");
    expect(s.soundState().preview).toBe("cave");
    // What runs all the time: its first drips, scheduled already, stop by themselves.
    const beds = c.made.filter((b) => b.stoppedAt === null);
    expect(beds.length).toBeGreaterThan(0);
    s.setRoomSounds({});
    expect(beds.every((b) => b.stoppedAt === null)).toBe(true);
    s.previewSound(null);
    expect(s.soundState().preview).toBeNull();
    expect(beds.every((b) => b.stoppedAt !== null)).toBe(true);
  });

  describe("a hit the GM fires", () => {
    let gains: ReturnType<FakeContext["createGain"]>[];
    beforeEach(() => {
      gains = [];
      vi.stubGlobal("AudioContext", function AudioContext() {
        c = new FakeContext();
        const make = c.createGain.bind(c);
        c.createGain = () => {
          const g = make();
          gains.push(g);
          return g;
        };
        return c;
      });
    });

    it("plays over what's on, which drops away for the silence before it and comes back in under it", async () => {
      const s = await load();
      s.setRoomSounds({ rain: 1 });
      const [master, duck] = gains;
      // The rain goes through the duck; the hit doesn't, so it's never pushed down with the rest.
      expect(gains[3]!.connected[0]).toBe(duck);
      const before = c.made.length;
      c.currentTime = 4;
      s.playSting("bwah");
      expect(c.made.length).toBeGreaterThan(before + 10);
      const own = gains.find((g, i) => i > 2 && g.connected[0] === master);
      expect(own).toBeDefined();
      const hit = 4.02 + BWAH_BUILD;
      const targets = duck!.gain.events.filter((e) => e.kind === "target");
      expect(targets.map((e) => e.value)).toEqual([0, 1]);
      // Gone by the silence (a time constant of 0.1 s, from 0.6 s before), back after the hit lands.
      expect(hit - BWAH_SILENCE - targets[0]!.at).toBeGreaterThan(0.4);
      expect(targets[1]!.at).toBeGreaterThan(hit);
      // When it's rung away, its own nodes go.
      vi.advanceTimersByTime(15000);
      expect(own!.connected).toEqual([]);
    });

    it("plays with nothing else on, and a double click is one hit", async () => {
      const s = await load();
      s.playSting("bwah");
      const one = c.made.length;
      expect(one).toBeGreaterThan(10);
      c.currentTime = 0.5;
      s.playSting("bwah");
      expect(c.made.length).toBe(one);
      c.currentTime = 1.5;
      s.playSting("bwah");
      expect(c.made.length).toBeGreaterThan(one);
    });

    it("plays nothing while muted", async () => {
      const s = await load();
      s.setSoundMuted(true);
      s.playSting("bwah");
      expect(c.made.length).toBe(0);
    });

    it("never late: a browser that won't play sound straight away gets no hit", async () => {
      const s = await load();
      vi.stubGlobal("AudioContext", function AudioContext() {
        c = new FakeContext();
        c.state = "suspended";
        // Allowed, but slowly.
        c.resume = () =>
          new Promise((done) =>
            setTimeout(() => {
              c.state = "running";
              done();
            }, 700),
          );
        return c;
      });
      s.playSting("bwah");
      vi.advanceTimersByTime(700);
      await Promise.resolve();
      await Promise.resolve();
      expect(c.state).toBe("running");
      expect(c.made.length).toBe(0);
    });

    it("but one that's allowing it as it comes plays it", async () => {
      const s = await load();
      vi.stubGlobal("AudioContext", function AudioContext() {
        c = new FakeContext();
        c.state = "suspended";
        return c;
      });
      s.playSting("bwah");
      await Promise.resolve();
      expect(c.made.length).toBeGreaterThan(10);
    });
  });

  // CRIT! and FUMBLE! (critSplash.ts): the same level on every device, whatever its volume or mute.
  describe("a natural 20 or 2", () => {
    let gains: ReturnType<FakeContext["createGain"]>[];
    let limiters: ReturnType<FakeContext["createDynamicsCompressor"]>[];
    beforeEach(() => {
      gains = [];
      limiters = [];
      vi.stubGlobal("AudioContext", function AudioContext() {
        c = new FakeContext();
        const gain = c.createGain.bind(c);
        const limiter = c.createDynamicsCompressor.bind(c);
        c.createGain = () => {
          const g = gain();
          gains.push(g);
          return g;
        };
        c.createDynamicsCompressor = () => {
          const l = limiter();
          limiters.push(l);
          return l;
        };
        return c;
      });
    });

    it("plays at its own full level with this device muted and its volume at 0, never through them", async () => {
      const s = await load();
      s.setSoundVolume(0);
      s.setSoundMuted(true);
      s.playCritSound("hit");
      const made = c.made.length;
      expect(made).toBeGreaterThan(10);
      s.playCritSound("fail");
      expect(c.made.length).toBeGreaterThan(made + 5);
      // The device's volume is 0, and nothing of the room's is playing.
      const [master] = gains;
      expect(master!.gain.value).toBe(0);
      // Its own way out: a level, its own limiter, a ceiling, the speakers.
      const level = gains.find((g) => g.gain.value === s.CRIT_LEVEL)!;
      expect(level).toBeDefined();
      const own = limiters.find((l) => level.connected[0] === l)!;
      expect(own).toBeDefined();
      const ceiling = own.connected[0] as ReturnType<FakeContext["createGain"]>;
      expect(ceiling.gain.value).toBe(s.CRIT_CEILING);
      expect(ceiling.connected[0]).toBe(c.destination);
      // Both sounds go into it; none of it into the device's volume.
      expect(gains.filter((g) => g.connected[0] === level)).toHaveLength(2);
      expect(level.connected).not.toContain(master);
      expect(s.CRIT_LEVEL * s.CRIT_CEILING).toBeLessThan(1);
    });

    it("what the room has on drops away under it and comes back, at whatever the GM set it to", async () => {
      const s = await load();
      s.setRoomSounds({ rain: 0.4 });
      const [, duck, hush] = gains;
      expect(duck!.connected[0]).toBe(hush);
      c.currentTime = 3;
      s.playCritSound("hit");
      const targets = hush!.gain.events.filter((e) => e.kind === "target").map((e) => e.value);
      expect(targets).toEqual([s.CRIT_HUSH, 1]);
      // The room's own levels aren't touched.
      expect(gains[3]!.gain.events.at(-1)?.value).toBe(0.4);
    });

    it("plays nothing before the page has had a click, and isn't late when it's allowed", async () => {
      const s = await load();
      vi.stubGlobal("navigator", { userActivation: { hasBeenActive: false } });
      const before = c;
      s.playCritSound("hit");
      // Not even an audio context asked for.
      expect(c).toBe(before);
      expect(c.made).toHaveLength(0);
      vi.stubGlobal("navigator", { userActivation: { hasBeenActive: true } });
      s.playCritSound("hit");
      expect(c).not.toBe(before);
      expect(c.made.length).toBeGreaterThan(10);
    });

    it("each is made in the browser, under two seconds, asking nothing a browser would refuse", () => {
      for (const kind of ["hit", "fail"] as const) {
        const ctx = context();
        const { done } = buildCritSound(kind, ctx, ctx.destination as unknown as AudioNode, 5);
        expect(done - 5).toBeCloseTo(CRIT_SOUND_SECONDS[kind], 9);
        expect(CRIT_SOUND_SECONDS[kind]).toBeLessThan(2);
        expect(ctx.made.length).toBeGreaterThan(6);
        for (const src of ctx.made) {
          expect(src.startedAt).toBeGreaterThanOrEqual(5);
          // Everything stops by itself (the noise loops have to be stopped), well inside its time.
          if (src.loop || src.type) expect(src.stoppedAt, `${kind} ${src.type || "noise"}`).not.toBeNull();
          if (src.stoppedAt !== null) expect(src.stoppedAt).toBeLessThanOrEqual(5 + CRIT_SOUND_SECONDS[kind]);
        }
        expect(CRIT_TRIMS[kind]).toBeGreaterThan(0);
      }
    });
  });
});

// ---------------------------------------------------------------- the room

interface RoomInside {
  create(id: string, name: string): unknown;
  info: { settings: { sounds?: Record<string, number> } };
  load(): void;
  hello(conn: unknown): { room: { settings: { sounds?: Record<string, number> } } };
  webSocketMessage(ws: unknown, message: string): Promise<void>;
}

function sqlStore() {
  const db = new DatabaseSync(":memory:");
  return {
    exec(q: string, ...b: unknown[]) {
      const rows = db.prepare(q).all(...b);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
}

const conn = (role: string, more: Record<string, unknown> = {}) => ({ connId: `c-${role}${more.display ? "d" : ""}`, userId: role === "gm" ? GM_OWNER : "player000000001", name: role, color: "#888888", role, sid: `s-${role}`, v: 8, ...more });

function socket(c: ReturnType<typeof conn>) {
  const sent: Record<string, unknown>[] = [];
  return { sent, send: (m: string) => void sent.push(JSON.parse(m)), deserializeAttachment: () => c, serializeAttachment: () => undefined, close: () => undefined };
}

async function aRoom() {
  vi.stubGlobal("WebSocketRequestResponsePair", class {});
  const { Room } = (await import(/* @vite-ignore */ "../src/worker/" + "room")) as { Room: new (c: unknown, e: unknown) => RoomInside };
  const gm = socket(conn("gm"));
  const player = socket(conn("player"));
  const sql = sqlStore();
  const ctx = {
    storage: { sql, transactionSync: (f: () => unknown) => f(), deleteAll: async () => undefined },
    blockConcurrencyWhile: (f: () => unknown) => f(),
    getWebSockets: () => [gm, player],
    setWebSocketAutoResponse: () => undefined,
  };
  const env = { FILES: {}, DIRECTORY: { getByName: () => ({ touchRoom: () => undefined, gmDice: () => null, characterDice: () => null, renameRoom: () => undefined }) } };
  const room = new Room(ctx, env);
  room.create("AbCdEf123456", "Room");
  // Each its own: the server rightly takes the same one twice as one change.
  let seq = 0;
  const send = (ws: ReturnType<typeof socket>, msg: unknown) => room.webSocketMessage(ws, JSON.stringify({ seq: ++seq, ...(msg as object) }));
  return { room, gm, player, send, ctx, env, Room };
}

describe("in a room", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it("the GM puts one on: everyone's told, a page opened later joins in, and it's still on after a restart", async () => {
    const { room, gm, player, send, ctx, env, Room } = await aRoom();
    await send(gm, { t: "room.update", settings: { sounds: { tavern: 0.8 } } });
    expect(room.info.settings.sounds).toEqual({ tavern: 0.8 });
    for (const who of [gm, player]) {
      expect(who.sent.find((m) => m.t === "room")).toMatchObject({ room: { settings: { sounds: { tavern: 0.8 } } } });
    }
    expect(room.hello(conn("player")).room.settings.sounds).toEqual({ tavern: 0.8 });
    const again = new Room(ctx, env);
    again.load();
    expect(again.info.settings.sounds).toEqual({ tavern: 0.8 });
  });

  it("a player can't choose what plays", async () => {
    const { room, player, send } = await aRoom();
    await send(player, { t: "room.update", settings: { sounds: { dread: 1 } } });
    expect(room.info.settings.sounds).toBeUndefined();
  });

  it("nothing but a real sound gets in, and Stop all stops it", async () => {
    const { room, gm, send } = await aRoom();
    await send(gm, { t: "room.update", settings: { sounds: { nope: 1, rain: 7 } } });
    expect(room.info.settings.sounds).toEqual({ rain: 1 });
    await send(gm, { t: "room.update", settings: { sounds: {} } });
    expect(room.info.settings.sounds).toBeUndefined();
  });

  it("the GM fires a hit: everyone else hears it there and then, a table display doesn't, and it isn't kept", async () => {
    const { room, gm, player, ctx } = await aRoom();
    const display = socket(conn("player", { display: true }));
    ctx.getWebSockets = () => [gm, player, display];
    // Sent as the page sends it, with no seq: one resent after a reconnect would come late.
    const fire = (ws: ReturnType<typeof socket>, id: string) => room.webSocketMessage(ws, JSON.stringify({ t: "sting", id }));
    await fire(gm, "bwah");
    expect(player.sent.filter((m) => m.t === "sting")).toEqual([{ t: "sting", id: "bwah" }]);
    // The GM's own tab played it already.
    expect(gm.sent.filter((m) => m.t === "sting" || m.t === "ack")).toEqual([]);
    expect(display.sent).toEqual([]);
    // A double click is one hit; a second hit after it, its own.
    await fire(gm, "bwah");
    expect(player.sent.filter((m) => m.t === "sting")).toHaveLength(1);
    const now = Date.now();
    vi.spyOn(Date, "now").mockReturnValue(now + 1500);
    await fire(gm, "bwah");
    expect(player.sent.filter((m) => m.t === "sting")).toHaveLength(2);
    expect(JSON.stringify(room.hello(conn("player")))).not.toContain("sting");
  });

  it("a player can't fire one, and nor can the GM fire one that doesn't exist", async () => {
    const { room, gm, player } = await aRoom();
    await room.webSocketMessage(player, JSON.stringify({ t: "sting", id: "bwah" }));
    expect(gm.sent.filter((m) => m.t === "sting")).toEqual([]);
    expect(player.sent.at(-1)).toEqual({ t: "error", message: "Only the GM can do that." });
    await room.webSocketMessage(gm, JSON.stringify({ t: "sting", id: "tavern" }));
    expect(player.sent.filter((m) => m.t === "sting")).toEqual([]);
  });
});

// ---------------------------------------------------------------- the page

describe("the page", () => {
  it("has it in the top bar for everyone, the list for the GM alone", async () => {
    const page = await source("src/client/ui/RoomPage.tsx");
    expect(page).toContain(`{ id: "sound", label: "Sound", icon: Music },`);
    expect(page).toContain(`props.panel === "sound") body = <SoundPanel />`);
    const panel = await source("src/client/ui/SoundPanel.tsx");
    expect(panel).toContain("{gm &&\n        SOUND_GROUPS.map(");
  });

  it("on a phone, where the top bar is already full, it's under More instead", async () => {
    const page = await source("src/client/ui/RoomPage.tsx");
    expect(page).toContain(`p.id === "sound" && "hide-phone"`);
    expect(page).toContain(`<button class="more-item show-phone" role="menuitem" onClick={pick(props.onSound)}>`);
    const css = await source("src/client/styles.css");
    expect(css).toMatch(/\.more-item\.show-phone \{\n  display: none;/);
    expect(css).toMatch(/@media \(max-width: 560px\) \{\n  \.icon-btn\.hide-phone \{\n    display: none;\n  \}\n  \.more-item\.show-phone \{\n    display: flex;/);
  });

  it("a table display plays nothing, and leaving the room stops it", async () => {
    const panel = await source("src/client/ui/SoundPanel.tsx");
    expect(panel).toContain("if (room.display) return;");
    expect(panel).toMatch(/\(\) => \(\) => \{\s+setRoomSounds\(\{\}\);\s+previewSound\(null\);/);
    // Nor a hit the GM fires.
    expect(panel).toContain("if (room.display) return;\n    return room.onSting(playSting);");
  });

  it("gives the GM alone the hit, under what's playing where it's quick to reach, and plays it in the click", async () => {
    const panel = await source("src/client/ui/SoundPanel.tsx");
    expect(panel).toMatch(/\{gm && \(\s+<section>\s+<h3>One hit, for everyone<\/h3>/);
    expect(panel.indexOf("One hit, for everyone")).toBeLessThan(panel.indexOf("SOUND_GROUPS.map("));
    expect(panel).toContain("unlockSound();\n    playSting(sting.id);\n    room.sting(sting.id);");
    const client = await source("src/client/room/client.ts");
    expect(client).toContain(`if (!this.isGm || this.display) return;\n    if (this.ready && this.ws?.readyState === WebSocket.OPEN) this.ws.send(JSON.stringify({ t: "sting", id }`);
    const guide = GUIDE.find((s) => s.id === "sound")!.parts.find((p) => p.title === "Fire one hit (GM)")!;
    const words = [...guide.steps, ...guide.notes].join(" ");
    for (const label of ["**One hit, for everyone**", "**Play**", "**BWAH**", "headphones"]) expect(words).toContain(label);
  });

  it("says so in What's new and the guide", () => {
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.intro).toContain("The latest updates came out on 13 December 2026.");
    const part = news.parts[27];
    expect(part.title).toContain("background sound");
    const words = [...part.steps, ...part.notes].join(" ");
    for (const label of ["**Sound**", "**Add**", "**Switch**", "**Stop all**", "**Your volume**"]) expect(words).toContain(label);
    const guide = GUIDE.find((s) => s.id === "sound")!;
    expect(guide.audience).toBe("everyone");
    const all = guide.parts.flatMap((p) => [...p.steps, ...p.notes]).join(" ");
    for (const s of SOUNDS) expect(all).toContain(s.name);
    expect(all).toContain("table display");
    const around = GUIDE.find((s) => s.id === "finding-your-way-around")!.parts.flatMap((p) => p.notes).join(" ");
    expect(around).toContain("**Sound**");
  });
});
