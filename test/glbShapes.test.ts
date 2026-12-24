// A .glb whose inside lists weren't lists ("buffers": {}, a node's "children": 5...) made the
// check throw rather than refuse it: the GM saw a raw error, and the server answered with a
// failure, instead of "That model's file is damaged" (23 December 2026).
import { describe, expect, it } from "vitest";
import { checkModel } from "../src/shared/glb";

/** A .glb holding only this JSON. */
function glb(doc: unknown): Uint8Array {
  let json = JSON.stringify(doc);
  while (json.length % 4) json += " ";
  const bytes = new Uint8Array(20 + json.length);
  const view = new DataView(bytes.buffer);
  view.setUint32(0, 0x46546c67, true);
  view.setUint32(4, 2, true);
  view.setUint32(8, bytes.length, true);
  view.setUint32(12, json.length, true);
  view.setUint32(16, 0x4e4f534a, true);
  bytes.set(new TextEncoder().encode(json), 20);
  return bytes;
}
const DAMAGED = "That model's file is damaged or cut short: save it again as .glb.";

describe("a 3D model's file with the wrong shapes inside", () => {
  for (const [what, doc] of [
    ["buffers that aren't a list", { asset: { version: "2.0" }, buffers: {} }],
    ["images that aren't a list", { asset: { version: "2.0" }, images: 7 }],
    ["nodes that aren't a list", { asset: { version: "2.0" }, nodes: { 0: {} } }],
    ["a node whose children aren't a list", { asset: { version: "2.0" }, nodes: [{ children: 5 }] }],
    ["extensions asked for that aren't a list", { asset: { version: "2.0" }, extensionsRequired: "KHR_draco_mesh_compression" }],
    ["a scene whose nodes aren't a list", { asset: { version: "2.0" }, nodes: [{}], scenes: [{ nodes: 3 }] }],
    ["a mesh whose parts aren't a list", { asset: { version: "2.0" }, nodes: [{ mesh: 0 }], meshes: [{ primitives: "x" }] }],
  ] as const) {
    it(`is refused as damaged, not thrown at: ${what}`, () => {
      let out: ReturnType<typeof checkModel> | undefined;
      expect(() => (out = checkModel(glb(doc)))).not.toThrow();
      expect(out).toEqual({ refusal: DAMAGED });
    });
  }

  it("still says there's no model in an empty one", () => {
    expect(checkModel(glb({ asset: { version: "2.0" } }))).toEqual({ refusal: "There's no model in that file." });
  });
});
