// Every token on a scene was drawn on every frame, wherever it stood: its name tag, its picture, its
// rings, all worked through and then thrown away by the canvas when it lay off the screen. Zoomed
// in on the party, as players are, that's most of a big map's tokens (23 December 2026). A token
// whose whole drawing lies off the screen is now passed over (tokenView.ts).
import { describe, expect, it } from "vitest";
import { outOfView, reachOf, viewOf } from "../src/client/room/tokenView";

describe("the part of the map on screen", () => {
  it("comes from the camera: where the map's corner sits and how big a map pixel is", () => {
    // A 1000 x 600 screen at half size, the map's corner 100 px in and 50 px down.
    expect(viewOf({ x: 100, y: 50, scale: 0.5 }, 1000, 600)).toEqual([-200, -100, 1800, 1100]);
    // Panned so the map's corner is off the top left.
    expect(viewOf({ x: -400, y: -300, scale: 2 }, 1000, 600)).toEqual([200, 150, 700, 450]);
  });
});

describe("a token's reach: all it draws, round its middle", () => {
  it("is at least its own square, with room for a picture that floats or a tree's crown", () => {
    expect(reachOf(50, { x: 0, y: 0 }, null)).toEqual([-87.5, -87.5, 87.5, 87.5]);
  });

  it("takes in what was measured of it: a long name tag, rings, a bar", () => {
    // A token at 500, 400 whose name tag is 300 wide and hangs 90 below its middle.
    const reach = reachOf(50, { x: 500, y: 400 }, { x: 350, y: 340, width: 300, height: 150 });
    expect(reach).toEqual([-150, -87.5, 150, 90]);
  });

  it("makes do with its own square when the measure is no use", () => {
    expect(reachOf(50, { x: 0, y: 0 }, { x: Infinity, y: 0, width: NaN, height: 0 })).toEqual([-87.5, -87.5, 87.5, 87.5]);
    expect(reachOf(50, { x: 0, y: 0 }, { x: 0, y: 0, width: 0, height: 0 })).toEqual([-87.5, -87.5, 87.5, 87.5]);
  });
});

describe("a token off the screen", () => {
  const view: [number, number, number, number] = [1000, 1000, 2000, 1600];
  const reach = reachOf(50, { x: 0, y: 0 }, { x: -150, y: -60, width: 300, height: 150 });

  it("is one with nothing of its drawing in view", () => {
    expect(outOfView(700, 1300, reach, view, 0)).toBe(true);
    expect(outOfView(2300, 1300, reach, view, 0)).toBe(true);
    expect(outOfView(1500, 800, reach, view, 0)).toBe(true);
    expect(outOfView(1500, 1800, reach, view, 0)).toBe(true);
  });

  it("isn't one in view, nor one with only its name tag's end or a ring's edge in view", () => {
    expect(outOfView(1500, 1300, reach, view, 0)).toBe(false);
    // Its middle is 140 left of the screen: the tag reaches 150.
    expect(outOfView(860, 1300, reach, view, 0)).toBe(false);
    // Just above the screen: the tag hangs 90 below its middle.
    expect(outOfView(1500, 915, reach, view, 0)).toBe(false);
  });

  it("is still drawn within the margin asked for", () => {
    expect(outOfView(840, 1300, reach, view, 0)).toBe(true);
    expect(outOfView(840, 1300, reach, view, 20)).toBe(false);
  });

  it("never leaves out a token any of whose box is in view", () => {
    let seed = 11;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let i = 0; i < 3000; i++) {
      const x = rnd() * 3000, y = rnd() * 2600;
      const overlaps = x + reach[2] >= view[0] && x + reach[0] <= view[2] && y + reach[3] >= view[1] && y + reach[1] <= view[3];
      if (overlaps) expect(outOfView(x, y, reach, view, 0)).toBe(false);
    }
  });
});

describe("the board", () => {
  it("passes over tokens off the screen, on its own canvases only, and measures each when it's built", async () => {
    const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string };
    const src = fs.readFileSync(new URL("../src/client/room/board.ts", import.meta.url), "utf8").replace(/\r\n/g, "\n");
    // Each token's group is given the check as it's made...
    expect(src).toMatch(/n = \{ group: new Konva\.Group\(\), item: null, selected: false, cell: 0, dirty: true \};\s*\n\s*this\.skipOffScreen\(n\);/);
    // ...which only ever skips a drawing onto the token layer's own canvas (a picture of the layer for something else is drawn whole)...
    expect(src).toContain("can !== (hit ? this.tokenLayer.getHitCanvas() : this.tokenLayer.getCanvas())");
    // ...and a token is measured at the end of building it.
    expect(src).toContain("n.reach = reachOf(r, t, measured);");
  });
});
