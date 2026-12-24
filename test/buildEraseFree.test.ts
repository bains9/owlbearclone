// Erasing over the far part of a 3-square object placed off the grid left it standing, when its
// block began in the 16-square chunk before the one erased in: the eraser looked two squares back
// for objects, and a block of 3 off the grid can begin nearly 3 back. It vanished under the brush
// and came back when the mouse was let go (23 December 2026).
import { describe, expect, it } from "vitest";
import { BuildEdit, BuildModel, indexTerrain, sceneTerrain } from "../src/client/room/build";
import { applyOps } from "../src/shared/ops";
import type { Item } from "../src/shared/types";

/** A floor across a chunk line (squares 14 to 20), and a table 3 squares wide put down at column 15.5: its block runs to 18.5, into the next chunk. */
function withTable(): Record<string, Item> {
  let items: Record<string, Item> = {};
  const e = new BuildEdit(items, "s");
  for (let c = 14; c <= 20; c++) for (let r = 0; r < 6; r++) e.setCell(c, r, "s");
  e.addPlaced({ id: "table", col: 15.5, row: 1, deg: 0, size: 3 });
  items = applyOps(items, e.ops());
  return items;
}
const objects = (items: Record<string, Item>) => Object.values(items).reduce((n, t) => n + (t.kind === "terrain" ? t.stamps.length : 0), 0);

describe("erasing an object placed off the grid across a chunk line", () => {
  it("has the table on square 18, in the next chunk", () => {
    const items = withTable();
    const model = new BuildModel();
    model.index = indexTerrain(sceneTerrain(items, "s"));
    expect(objects(items)).toBe(1);
    expect(model.stampAt(18, 2)).toBeTruthy();
  });

  it("takes it away when its far square is erased", () => {
    const items = withTable();
    const e = new BuildEdit(items, "s");
    e.erase(18, 2);
    expect(objects(applyOps(items, e.ops()))).toBe(0);
  });

  it("takes it away when its far square is clicked with Alt", () => {
    const items = withTable();
    const e = new BuildEdit(items, "s");
    expect(e.removeStampAt(18, 2)).toBe(true);
    expect(objects(applyOps(items, e.ops()))).toBe(0);
  });

  it("still takes it away from a square in its own chunk", () => {
    const items = withTable();
    const e = new BuildEdit(items, "s");
    e.erase(15, 2);
    expect(objects(applyOps(items, e.ops()))).toBe(0);
  });
});
