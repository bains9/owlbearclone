// The dice tray's sheen "comes round now and then" for as long as the tray shows, which for most
// people is all session. It was drawn by shifting a background, an animation the browser can only
// do by drawing each die again on every frame, for ever: with a painted dice set and Chat & dice
// open, a page shaped as a tablet spent 65% of its main thread on it with nobody touching anything,
// and 2% without it (23 December 2026, measure/tprofile.mjs). On the tray it's now a strip of its
// own that slides under the same rounded edge, which the browser moves without drawing again.
import { describe, expect, it } from "vitest";

const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string };
const read = (p: string) => fs.readFileSync(new URL(`../${p}`, import.meta.url), "utf8").replace(/\r\n/g, "\n");
const css = read("src/client/styles.css");

/** Every rule in styles.css whose selector list names `selector` exactly. */
function rules(selector: string): string[] {
  const out: string[] = [];
  for (const m of css.matchAll(/([^{}]+)\{([^{}]*)\}/g)) {
    const selectors = m[1].replace(/\/\*[\s\S]*?\*\//g, "").split(",").map((s) => s.trim());
    if (selectors.includes(selector)) out.push(m[2]);
  }
  return out;
}
/** The body of a @keyframes block. */
const keyframes = (name: string) => new RegExp(`@keyframes ${name} \\{([\\s\\S]*?)\\n\\}`).exec(css)?.[1] ?? "";

describe("the dice tray's sheen", () => {
  it("is no longer a background shifted for ever", () => {
    expect(rules(".dice-painted .die-pick::before").join("\n")).not.toContain("infinite");
    // What crosses a tray die moves by transform alone, and nothing on the tray runs without end:
    // an animation that's running, even at rest, costs style work on every frame the page draws.
    // A sweep is one crossing, started by a timer (test/sheenTimer.test.ts).
    const strip = rules(".dice-painted .die-pick .die-sheen > i").join("\n");
    expect(strip).not.toContain("animation");
    expect(css).not.toMatch(/dice-sheen-slide[^;]*infinite/);
    const sweep = rules(".dice-painted.sheen-sweep .die-pick .die-sheen > i").join("\n");
    expect(sweep).toContain("animation: dice-sheen-slide 2.1s ease-in-out 1;");
    const slide = keyframes("dice-sheen-slide");
    expect(slide).toContain("transform:");
    expect(slide).not.toMatch(/background|left:|width:/);
  });

  it("sweeps as before: a strip three dice wide, from two dice to the left to its place, in 2.1 seconds (the first 35% of 6)", () => {
    const strip = rules(".dice-painted .die-pick .die-sheen > i").join("\n");
    expect(strip).toContain("width: 300%;");
    expect(strip).toContain("background: var(--d-sheen) no-repeat;");
    expect(strip).toContain("background-size: 100% 100%;");
    // At rest it sits where a sweep ends, as it did for the last 65% of every 6 seconds.
    expect(strip).toContain("transform: translateX(0);");
    // It keeps a layer of its own between sweeps: without one, an ordinary monitor smooths the dice's letters one
    // way while the strip crosses and another while it rests, and they shimmer every six seconds.
    expect(strip).toContain("will-change: transform;");
    expect(keyframes("dice-sheen-slide").replace(/\s+/g, " ")).toContain("from { transform: translateX(calc(-200% / 3)); } to { transform: translateX(0); }");
    // The old one, still used for a die that has just come and one under the pointer, for comparison.
    expect(keyframes("dice-sheen").replace(/\s+/g, " ")).toContain("0% { background-position: 100% 0; } 35%, 100% { background-position: 0 0; }");
  });

  it("is cut to the die's own rounded edge, under its number", () => {
    const box = rules(".dice-painted .die-pick .die-sheen").join("\n");
    for (const line of ["position: absolute;", "inset: 0;", "z-index: -1;", "border-radius: inherit;", "overflow: hidden;", "pointer-events: none;"]) expect(box).toContain(line);
    // Plain dice (Classic) have no sheen: no strip shows.
    expect(rules(".die-sheen").join("\n")).toContain("display: none;");
  });

  it("stays still for those who ask for less motion", () => {
    expect(css).toMatch(/@media \(prefers-reduced-motion: reduce\) \{\n {2}\.dice-painted\.sheen-sweep \.die-pick \.die-sheen > i \{\n {4}animation: none;/);
  });

  it("has its strip in every die of the tray", () => {
    const tsx = read("src/client/ui/ChatPanel.tsx");
    expect(tsx).toMatch(/class=\{cx\("die-btn", "die-pick", Boolean\(pool\[d\]\) && "picked"\)\}[\s\S]{0,400}<span class="die-sheen" aria-hidden="true">\s*<i \/>\s*<\/span>\s*d\{d\}/);
  });
});

describe("the season note's spinner", () => {
  // "Making the season…" sits on every board, hidden until a season is being made; its spinner
  // turned all the while (the only other animation on an idle page, 23 December 2026).
  it("only turns while the note shows", () => {
    expect(rules(".board-season-note:not(.shown) .spin").join("\n")).toContain("animation: none;");
    expect(rules(".spin").join("\n")).toContain("animation: spin 1s linear infinite;");
  });
});
