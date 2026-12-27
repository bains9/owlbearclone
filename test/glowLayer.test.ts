// A flickering light in the dark wavers about thirty times a second. Its glow was drawn in the
// token layer, under the tokens, so every waver drew every token on the scene again, with its
// picture, its name and its rings: on the measuring room (66 tokens, ten lights flickering) 144 ms
// of drawing in every second with nobody touching anything (27 December 2026). The glows have a
// layer of their own now, and a waver draws only that (boardSight.ts glowsOf, board.ts).
import { describe, expect, it } from "vitest";
import { glowsOf } from "../src/client/room/boardSight";
import type { SceneVision } from "../src/shared/types";

const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };

const vision = (more: Partial<SceneVision>): SceneVision => ({ on: true, daylight: false, partyLight: 8, sightRange: 0, walls: [], doors: [], lights: [], ...more }) as SceneVision;
const light = (more: object = {}) => ({ x: 100, y: 100, r: 300, ...more });

describe("whether a scene has glows to draw, and whether they waver", () => {
  it("has none with lighting off, in daylight, or with no scene", () => {
    expect(glowsOf(undefined)).toEqual({ any: false, flicker: false });
    expect(glowsOf(vision({ on: false, lights: [light({ flicker: true })] }))).toEqual({ any: false, flicker: false });
    expect(glowsOf(vision({ daylight: true, lights: [light({ color: "#ff8800", flicker: true })] }))).toEqual({ any: false, flicker: false });
  });

  it("has none for plain light that holds steady", () => {
    expect(glowsOf(vision({ lights: [light(), light()] }))).toEqual({ any: false, flicker: false });
  });

  it("has a steady one for a coloured light, and a wavering one for one that flickers", () => {
    expect(glowsOf(vision({ lights: [light(), light({ color: "#3366ff" })] }))).toEqual({ any: true, flicker: false });
    expect(glowsOf(vision({ lights: [light({ color: "#3366ff" }), light({ flicker: true })] }))).toEqual({ any: true, flicker: true });
  });
});

describe("the board's glows", () => {
  it("are on a layer of their own, between the drawings and the tokens", async () => {
    const board = await readFile(new URL("../src/client/room/board.ts", import.meta.url), "utf8");
    expect(board).toContain("this.stage.add(this.bgLayer, this.drawLayer, this.glowLayer, this.tokenLayer, this.monoLayer, this.sightLayer, this.fogLayer, this.uiLayer);");
    // The token layer's own ground no longer draws them.
    const ground = board.slice(board.indexOf("private groundFx = new Konva.Shape("), board.indexOf("private airFx"));
    expect(ground).not.toContain("drawLightGlows");
  });

  it("waver on that layer alone: the token layer is drawn again only for a spell that moves", async () => {
    const board = await readFile(new URL("../src/client/room/board.ts", import.meta.url), "utf8");
    const sync = board.slice(board.indexOf("private syncZoneAnim(): void {"), board.indexOf("private wallsFor("));
    expect(sync).toContain("const run = this.zonesMove;");
    expect(sync).toContain("this.glowLayer.visible(glows.any);");
    expect(sync).toMatch(/glows\.flicker && !this\.glowAnim\.isRunning\(\)\) this\.glowAnim\.start\(\)/);
    expect(board).toMatch(/this\.glowAnim = new Konva\.Animation\([\s\S]{0,300}?, this\.glowLayer\);/);
  });

  it("are drawn again whenever the tokens are asked to be, in the same frame", async () => {
    // Lights that are changed, a door that opens, a scene that's shown: all asked of the token layer, as before.
    const board = await readFile(new URL("../src/client/room/board.ts", import.meta.url), "utf8");
    expect(board).toMatch(/this\.tokenLayer\.batchDraw = \(\) => \{\s*this\.glowLayer\.batchDraw\(\);/);
  });
});
