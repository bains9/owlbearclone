// How many pixels the board draws for each point of the screen (src/client/room/boardPixels.ts).
//
// The board is seven canvases the size of the screen, all drawn again on every frame of a pan. A
// tablet's screen has two device pixels to a point (a phone's three), so that is four (or nine)
// times the pixels of the same board on a monitor, on a far weaker graphics chip. On a touch
// device the board is drawn with fewer: softer, and much lighter (27 December 2026).
import { describe, expect, it } from "vitest";
import { BOARD_PIXELS, boardPixelRatio } from "../src/client/room/boardPixels";

const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };

describe("how many pixels the board draws to a point", () => {
  it("is all the screen has on a computer, however sharp its screen", () => {
    expect(boardPixelRatio({ dpr: 1, touch: false, width: 1920, height: 1080 })).toBe(1);
    expect(boardPixelRatio({ dpr: 2, touch: false, width: 1728, height: 1117 })).toBe(2);
    expect(boardPixelRatio({ dpr: 1.25, touch: false, width: 1536, height: 864 })).toBe(1.25);
  });

  it("is one and a half on a tablet with two: a little over half the pixels", () => {
    // A 10-inch iPad: 1080 x 810 points.
    expect(boardPixelRatio({ dpr: 2, touch: true, width: 1080, height: 810 })).toBeCloseTo(1.51, 2);
    // A bigger one still gets one and a half: softer than that shows.
    expect(boardPixelRatio({ dpr: 2, touch: true, width: 1366, height: 1024 })).toBe(1.5);
  });

  it("is as many as keep a phone's small board within the same two million pixels", () => {
    // 390 x 844 points at three pixels to a point is three million; at 2.46 it is two.
    const r = boardPixelRatio({ dpr: 3, touch: true, width: 390, height: 844 });
    expect(r).toBeCloseTo(2.465, 2);
    expect(390 * 844 * r * r).toBeLessThanOrEqual(BOARD_PIXELS + 1);
  });

  it("is never more than the screen has, nor less than one", () => {
    expect(boardPixelRatio({ dpr: 1, touch: true, width: 1280, height: 800 })).toBe(1);
    expect(boardPixelRatio({ dpr: 1.25, touch: true, width: 1280, height: 800 })).toBe(1.25);
    expect(boardPixelRatio({ dpr: 2, touch: true, width: 320, height: 480 })).toBe(2);
  });

  it("makes do with what it's told when that's nonsense", () => {
    expect(boardPixelRatio({ dpr: NaN, touch: true, width: 1080, height: 810 })).toBe(1);
    expect(boardPixelRatio({ dpr: 0, touch: false, width: 1080, height: 810 })).toBe(1);
    expect(boardPixelRatio({ dpr: 2, touch: true, width: 0, height: 0 })).toBe(1.5);
  });
});

describe("the board", () => {
  it("is told its pixels before any of its canvases is made, and asks its map by the same figure", async () => {
    const board = await readFile(new URL("../src/client/room/board.ts", import.meta.url), "utf8");
    const set = board.indexOf("Konva.pixelRatio = thisBoardPixelRatio();");
    expect(set).toBeGreaterThan(0);
    expect(set).toBeLessThan(board.indexOf("export class Board"));
    // Which picture of a big map is sharp enough goes by the pixels the board really draws (mapPicture.ts).
    expect(board).toContain("pixelRatio: Konva.pixelRatio,");
    expect(board).not.toContain("pixelRatio: window.devicePixelRatio || 1,");
  });
});
