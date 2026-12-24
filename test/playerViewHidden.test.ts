// The GM's Player view and hidden tokens (23 December 2026).
// The board can't be made in a test (it needs a canvas), so what's pinned here is its source; the
// behaviour was seen failing, then passing, in a browser (tabletop-work/code-pass-2026-12-23/measure/checks.mjs).
import { describe, expect, it } from "vitest";

const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string };
const board = fs.readFileSync(new URL("../src/client/room/board.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");

/** The body of one of the board's methods, by its first line. */
function method(start: string): string {
  const from = board.indexOf(start);
  expect(from, start).toBeGreaterThan(-1);
  const end = board.indexOf("\n  }\n", from);
  return board.slice(from, end);
}

describe("Player view (the GM seeing what players see)", () => {
  // Hidden tokens came back, faint, a moment after Player view was turned on: whatever shows
  // tokens by sight showed every token that wasn't a spell's "gone", hidden ones too. Players are
  // never sent hidden tokens, so Player view was showing what no player sees.
  it("keeps hidden tokens out of it when sight decides who shows", () => {
    const sight = method("  private applySightToTokens(): void {");
    expect(sight).toContain("const gmView = this.isGm && !this.room.state.fogOpts.preview;");
    expect(sight).toContain("let show = !n.gone && (!t.hidden || gmView);");
  });
});
