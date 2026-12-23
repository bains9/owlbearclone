// The dark is made again every time one of the party's tokens moves (boardSight.ts render). It
// used to work out what every one of them sees, and paint every light on the map for each, though
// only one had moved and most lights are nowhere near: on a tablet that was most of a drag's time
// (23 December 2026). What a token that hasn't moved sees is now kept, and a light that can't
// reach what a token sees isn't painted for it. Neither changes a pixel of the dark.
import { describe, expect, it } from "vitest";
import { SightPolygons, WallIndex, boundsOf, lightReaches, sightPolygon } from "../src/client/room/vision";
import type { Seg } from "../src/client/room/vision";

const AREA = { x0: 0, y0: 0, x1: 2000, y1: 1400 };
/** A room with a doorway, and a pillar. */
const WALLS: Seg[] = [
  [400, 300, 900, 300],
  [1000, 300, 1400, 300],
  [1400, 300, 1400, 900],
  [1400, 900, 400, 900],
  [400, 900, 400, 300],
  [700, 500, 740, 500],
  [740, 500, 740, 540],
  [740, 540, 700, 540],
  [700, 540, 700, 500],
];
const index = () => new WallIndex(WALLS, AREA, 200);
const PARTY = [600, 600, 800, 700, 1200, 450];

describe("what the party's tokens see, kept while they stand still", () => {
  it("is what sightPolygon makes for each of them", () => {
    const walls = index();
    const kept = new SightPolygons();
    const polys = kept.of(walls, PARTY, 5000);
    expect(polys).toHaveLength(3);
    for (let i = 0; i < 3; i++) expect(polys[i]).toEqual(sightPolygon(walls, PARTY[i * 2], PARTY[i * 2 + 1], 5000));
  });

  it("makes only the one that moved again", () => {
    const walls = index();
    const kept = new SightPolygons();
    const before = kept.of(walls, PARTY, 5000);
    const moved = [600, 600, 820, 700, 1200, 450];
    const after = kept.of(walls, moved, 5000);
    // The very same lists for the two that stood still (nothing was worked out again)...
    expect(after[0]).toBe(before[0]);
    expect(after[2]).toBe(before[2]);
    // ...and the moved one's, as it sees from where it is now.
    expect(after[1]).not.toBe(before[1]);
    expect(after[1]).toEqual(sightPolygon(walls, 820, 700, 5000));
  });

  it("makes them all again when the walls change, or how far they see", () => {
    const kept = new SightPolygons();
    const walls = index();
    const before = kept.of(walls, PARTY, 5000);
    expect(kept.of(walls, PARTY, 800)[0]).not.toBe(before[0]);
    const again = kept.of(walls, PARTY, 5000);
    const other = index();
    expect(kept.of(other, PARTY, 5000)[0]).not.toBe(again[0]);
  });

  it("forgets the places nobody stands at any more", () => {
    const walls = index();
    const kept = new SightPolygons();
    const first = kept.of(walls, PARTY, 5000);
    kept.of(walls, [100, 100], 5000);
    // Back where they were: made again, not kept for ever.
    expect(kept.of(walls, PARTY, 5000)[0]).not.toBe(first[0]);
  });

  it("gives two tokens on the same spot the same list", () => {
    const walls = index();
    const polys = new SightPolygons().of(walls, [600, 600, 600, 600], 5000);
    expect(polys[1]).toBe(polys[0]);
  });
});

describe("a light that can't reach what a token sees", () => {
  // What the token at 600, 600 sees: inside the room, and a wedge out through the doorway.
  const seen = sightPolygon(index(), 600, 600, 5000);
  const box = boundsOf(seen);

  it("knows the box round what's seen", () => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (let i = 0; i < seen.length; i += 2) {
      x0 = Math.min(x0, seen[i]);
      x1 = Math.max(x1, seen[i]);
      y0 = Math.min(y0, seen[i + 1]);
      y1 = Math.max(y1, seen[i + 1]);
    }
    expect(box).toEqual([x0, y0, x1, y1]);
    // The same list asked again: the same box, not worked out twice.
    expect(boundsOf(seen)).toBe(box);
  });

  it("is left out: one far outside the room", () => {
    expect(lightReaches(box, { x: 1900, y: 1300, r: 150 }, 0)).toBe(false);
  });

  it("is kept: one in the room, and one outside whose reach comes in", () => {
    expect(lightReaches(box, { x: 900, y: 600, r: 200 }, 0)).toBe(true);
    expect(lightReaches(box, { x: box[2] + 100, y: 600, r: 150 }, 0)).toBe(true);
  });

  it("is kept when it only just misses: within the margin a pixel's edge needs", () => {
    const light = { x: box[2] + 160, y: 600, r: 150 };
    expect(lightReaches(box, light, 0)).toBe(false);
    expect(lightReaches(box, light, 20)).toBe(true);
  });

  it("never leaves out a light with any of its reach inside the box", () => {
    let seed = 7;
    const rnd = () => ((seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296);
    for (let n = 0; n < 2000; n++) {
      const light = { x: rnd() * 2400 - 200, y: rnd() * 1800 - 200, r: 20 + rnd() * 500 };
      if (lightReaches(box, light, 0)) continue;
      // Left out: then no point of its circle is in the box (its nearest point to the box is further than its reach).
      const nx = Math.max(box[0], Math.min(box[2], light.x)), ny = Math.max(box[1], Math.min(box[3], light.y));
      expect(Math.hypot(nx - light.x, ny - light.y)).toBeGreaterThan(light.r);
    }
  });
});
