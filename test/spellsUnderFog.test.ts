// A player's Spells tool and the GM's fog (23 December 2026).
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

describe("the Spells tool and the GM's fog", () => {
  // A player with the Spells tool got a ring round every token under the fog as the pointer passed
  // over it, could aim at one, and could put a spell on one (which names it in chat). Move & select,
  // the right button, the eraser and a selection box all asked the fog first; this tool didn't.
  it("finds no token to cast on under the fog", () => {
    const at = method("  private castTokenAt(p: Point): TokenItem | null {");
    expect(at).toContain("this.tokenAt(p)");
    expect(at).toContain("this.fogged(this.toScreen(p))");
  });

  it("uses that for the ring round a token, for a sign's ring, and for the token a spell goes on", () => {
    // Nothing in the tool asks for the token at a point any other way.
    const spells = board.slice(board.indexOf("  private drawSpells("), board.indexOf("  private onEph = "));
    expect(spells).not.toContain("this.tokenAt(");
    expect(spells.match(/this\.castTokenAt\(at\)/g)).toHaveLength(2);
    expect(board).toContain("?? this.castTokenAt(world)) : null;");
    // tokenAt itself is left for castTokenAt alone.
    expect(board.match(/this\.tokenAt\(/g)).toHaveLength(1);
  });

  it("doesn't aim from, or at, a token under the fog", () => {
    expect(board).toMatch(/case "spell": \{\n\s*\/\/ Cast from a token pressed on, from its middle[^\n]*\n\s*const hit = this\.fogged\(pos\) \? null : this\.pickAt\(pos\);/);
    expect(board).toMatch(/const let_go = this\.localPos\(e\);\n\s*const hit = this\.fogged\(let_go\) \? null : this\.pickAt\(let_go\);/);
  });
});
