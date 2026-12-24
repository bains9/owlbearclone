// Konva keeps a second, unseen picture of every layer things can be picked from (its hit canvas),
// and drew it again with every frame: each frame of a pan, a zoom, a dragged token, a flickering
// light. Nothing reads it but a pick. On a tablet it was about a sixth of the drawing (23 December
// 2026). Now it's drawn when a pick is about to read it, if the layer was drawn since (lazyHit.ts).
import { describe, expect, it } from "vitest";
import { lazyHit } from "../src/client/room/lazyHit";

/** A stand-in for a Konva layer: counts its hit drawings, and says which canvas each was into. */
function layer() {
  const l = {
    hits: [] as unknown[],
    drawHit(can?: unknown, _top?: unknown) {
      l.hits.push(can ?? "own");
      return l;
    },
    /** As Konva's Layer.draw(): the picture, then the hit picture. */
    draw() {
      l.drawHit();
      return l;
    },
  };
  return l;
}

describe("the hit pictures, drawn only when a pick needs them", () => {
  it("doesn't draw one with the layer's frames", () => {
    const tokens = layer();
    lazyHit([tokens]);
    for (let i = 0; i < 60; i++) tokens.draw();
    expect(tokens.hits).toEqual([]);
  });

  it("draws it once before a pick, however many frames went by", () => {
    const tokens = layer();
    const hit = lazyHit([tokens]);
    for (let i = 0; i < 60; i++) tokens.draw();
    hit.fresh();
    expect(tokens.hits).toEqual(["own"]);
    // Nothing drawn since: a second pick reads the same picture.
    hit.fresh();
    expect(tokens.hits).toEqual(["own"]);
    tokens.draw();
    hit.fresh();
    expect(tokens.hits).toEqual(["own", "own"]);
  });

  it("only draws the layers that were drawn since", () => {
    const drawings = layer(), tokens = layer();
    const hit = lazyHit([drawings, tokens]);
    tokens.draw();
    hit.fresh();
    expect(drawings.hits).toEqual([]);
    expect(tokens.hits).toEqual(["own"]);
  });

  it("still draws into a canvas it's handed, at once (a picture of the layer for something else)", () => {
    const tokens = layer();
    const hit = lazyHit([tokens]);
    const canvas = { mine: true };
    tokens.drawHit(canvas);
    expect(tokens.hits).toEqual([canvas]);
    hit.fresh();
    expect(tokens.hits).toEqual([canvas]);
  });

  it("gives the layer back from drawHit, as Konva does", () => {
    const tokens = layer();
    lazyHit([tokens]);
    expect(tokens.drawHit()).toBe(tokens);
  });
});

describe("the board", () => {
  it("makes its two picking layers lazy, and freshens them before it picks", async () => {
    const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string };
    const src = fs.readFileSync(new URL("../src/client/room/board.ts", import.meta.url), "utf8");
    expect(src).toContain("lazyHit([this.drawLayer, this.tokenLayer])");
    // Every pick goes through itemAt, which freshens first.
    const picks = src.match(/\.getIntersection\(/g) ?? [];
    expect(picks).toHaveLength(2);
    expect(src).toMatch(/this\.hit\.fresh\(\);\s*\n\s*const shape = layer \? layer\.getIntersection\(pos\) : this\.stage\.getIntersection\(pos\);/);
  });
});
