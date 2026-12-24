// A selection box and a token the dark hides (23 December 2026). From reading the board; not seen in a browser.
// The board can't be made in a test (it needs a canvas), so what's pinned here is its source.
import { describe, expect, it } from "vitest";

const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string };
const board = fs.readFileSync(new URL("../src/client/room/board.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");


describe("a selection box with lighting on", () => {
  // It asked the dark at a token's middle, but tokens show by the square they stand on: at a
  // light's edge a token the dark hides could be picked, and its name read off the selection bar.
  it("passes over a token that isn't showing", () => {
    expect(board).toContain("if (!n.item || !n.group.listening() || !n.group.visible() || n.gone) continue;");
  });
});
