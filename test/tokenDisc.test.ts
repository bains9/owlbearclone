// A token with no picture is a coloured disc with a white rim and a soft shadow. Konva draws a
// shape that has a fill, a rim and a shadow for the whole of it by drawing it first on a spare
// canvas the size of the screen, then copying that across with the shadow: for each such token, on
// every frame. With six of them it was a sixth of a pan's drawing on a tablet (23 December 2026).
// The shadow is now cast by the disc alone, which Konva draws straight onto the board
// (src/client/room/tokenDisc.ts).
import { describe, expect, it } from "vitest";
import { Circle } from "konva/lib/shapes/Circle";
import { plainDisc } from "../src/client/room/tokenDisc";

const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };
/** Whether Konva would draw a shape by way of its spare canvas. */
const spare = (shape: unknown) => (shape as { _useBufferCanvas(): boolean })._useBufferCanvas();

describe("a plain token's disc", () => {
  it("is drawn straight onto the board, not by way of a spare canvas", () => {
    const disc = new Circle(plainDisc(50, "#e4572e"));
    expect(spare(disc)).toBe(false);
    // As it was until now: the same disc with its rim casting shadow too.
    expect(spare(new Circle({ ...plainDisc(50, "#e4572e"), shadowForStrokeEnabled: true }))).toBe(true);
  });

  it("looks as it did: its colour, a white rim, a soft dark shadow", () => {
    expect(plainDisc(50, "#e4572e")).toEqual({
      radius: 46,
      fill: "#e4572e",
      stroke: "rgba(255,255,255,0.92)",
      strokeWidth: 4,
      shadowColor: "#000",
      shadowBlur: 10,
      shadowOpacity: 0.45,
      shadowForStrokeEnabled: false,
    });
    // A small token's rim is never thinner than a pixel and a half.
    expect(plainDisc(10, "#fff").strokeWidth).toBe(1.5);
  });

  it("is what the board draws for a token with no picture", async () => {
    const board = await readFile(new URL("../src/client/room/board.ts", import.meta.url), "utf8");
    expect(board).toContain("body.add(new Konva.Circle(plainDisc(r, t.color)));");
  });
});
