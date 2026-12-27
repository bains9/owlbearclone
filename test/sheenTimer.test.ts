// The dice tray's sheen crosses the dice for two seconds in every six. It ran as an animation
// that never ends, resting for the other four: and an animation that is running, even one at
// rest, has the browser work every die's style out again on each frame the page draws. On the
// GM's page, with a painted dice set, that was about 350 ms of every second of a pan on a tablet-
// shaped page (27 December 2026). Now the sweep is started by a timer and nothing runs between
// sweeps (src/client/ui/sheen.ts).
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SHEEN_CLASS, SHEEN_EVERY_MS, sweepSheen } from "../src/client/ui/sheen";

/** A stand-in for the tray: its classes, and whoever listens for an animation's end. */
function tray() {
  const classes = new Set<string>();
  const listeners = new Set<(e: { animationName: string }) => void>();
  return {
    classes,
    classList: { add: (c: string) => void classes.add(c), remove: (c: string) => void classes.delete(c) },
    addEventListener: (_: "animationend", fn: (e: { animationName: string }) => void) => void listeners.add(fn),
    removeEventListener: (_: "animationend", fn: (e: { animationName: string }) => void) => void listeners.delete(fn),
    /** A die's strip has finished crossing. */
    ends: (animationName = "dice-sheen-slide") => listeners.forEach((fn) => fn({ animationName })),
    listening: () => listeners.size,
  };
}

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

describe("the tray's sheen, swept by a timer", () => {
  it("sweeps at once, rests when the strip has crossed, and sweeps again every six seconds", () => {
    const t = tray();
    sweepSheen(t, { visible: () => true });
    expect(t.classes.has(SHEEN_CLASS)).toBe(true);
    t.ends();
    expect(t.classes.has(SHEEN_CLASS)).toBe(false);
    vi.advanceTimersByTime(SHEEN_EVERY_MS - 1);
    expect(t.classes.has(SHEEN_CLASS)).toBe(false);
    vi.advanceTimersByTime(1);
    expect(t.classes.has(SHEEN_CLASS)).toBe(true);
    expect(SHEEN_EVERY_MS).toBe(6000);
  });

  it("isn't stopped by another animation ending on a die (its tumble, the sheen under a pointer)", () => {
    const t = tray();
    sweepSheen(t, { visible: () => true });
    t.ends("dice-sheen-again");
    expect(t.classes.has(SHEEN_CLASS)).toBe(true);
  });

  it("doesn't start a sweep while the page is out of sight", () => {
    const t = tray();
    let seen = false;
    sweepSheen(t, { visible: () => seen });
    expect(t.classes.has(SHEEN_CLASS)).toBe(false);
    vi.advanceTimersByTime(SHEEN_EVERY_MS * 3);
    expect(t.classes.has(SHEEN_CLASS)).toBe(false);
    seen = true;
    vi.advanceTimersByTime(SHEEN_EVERY_MS);
    expect(t.classes.has(SHEEN_CLASS)).toBe(true);
  });

  it("leaves nothing behind when it's stopped", () => {
    const t = tray();
    const stop = sweepSheen(t, { visible: () => true });
    stop();
    expect(t.classes.has(SHEEN_CLASS)).toBe(false);
    expect(t.listening()).toBe(0);
    vi.advanceTimersByTime(SHEEN_EVERY_MS * 2);
    expect(t.classes.has(SHEEN_CLASS)).toBe(false);
  });
});

describe("the tray", () => {
  it("has its sheen swept for as long as it shows a painted dice set", async () => {
    const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };
    const tsx = (await readFile(new URL("../src/client/ui/ChatPanel.tsx", import.meta.url), "utf8")).replace(/\r\n/g, "\n");
    expect(tsx).toContain('<div ref={trayRef} class={cx("dice-row", diceClass(myDice))}>');
    // Started when the tray shows a painted set, stopped when it changes or goes: plain dice have no sheen to sweep.
    expect(tsx).toMatch(/useEffect\(\(\) => \{\n\s*const tray = trayRef\.current;\n\s*if \(!tray \|\| !diceClass\(myDice\)\) return;\n\s*return sweepSheen\(tray\);\n\s*\}, \[myDice\]\);/);
  });
});
