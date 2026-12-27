// Bringing a very large picture in (src/client/pictureSize.ts, api.ts prepareImage). The GM's
// browser was being stopped by his computer when he uploaded a 50 MB map of 200 squares a side.
// Measured here with a 14400 x 14400 PNG: the upload took Chrome from 585 MB to 4,089 MB, and
// then failed. The picture was opened whole twice (once only to read its size), drawn into a
// second canvas of 10240 x 10240 on the graphics card, and read back to be encoded.
import { describe, expect, it } from "vitest";
import { bigPictureNote, openedMB, sizeFromFile, turnedOnItsSide, uploadPlan } from "../src/client/pictureSize";

const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };
const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

/** The first bytes of a PNG of this size: its signature and its IHDR chunk. */
function png(width: number, height: number): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(33);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52]);
  new DataView(b.buffer).setUint32(16, width);
  new DataView(b.buffer).setUint32(20, height);
  return b;
}
/** A JPEG's start: optionally an Exif segment saying how it's turned, then its frame's size. */
function jpeg(width: number, height: number, orientation?: number): Uint8Array<ArrayBuffer> {
  const exif = orientation === undefined ? [] : [0xff, 0xe1, 0x00, 0x22, 0x45, 0x78, 0x69, 0x66, 0x00, 0x00, 0x4d, 0x4d, 0x00, 0x2a, 0x00, 0x00, 0x00, 0x08, 0x00, 0x01, 0x01, 0x12, 0x00, 0x03, 0x00, 0x00, 0x00, 0x01, 0x00, orientation, 0x00, 0x00, 0x00, 0x00, 0x00, 0x00];
  const sof = [0xff, 0xc0, 0x00, 0x11, 0x08, height >> 8, height & 255, width >> 8, width & 255, 0x03, 1, 0x22, 0, 2, 0x11, 1, 3, 0x11, 1];
  return new Uint8Array([0xff, 0xd8, ...exif, ...sof, 0xff, 0xd9]);
}
const file = (bytes: Uint8Array<ArrayBuffer>, type: string) => new Blob([bytes], { type });

describe("a picture's size, read without opening the picture", () => {
  it("comes from the start of the file", async () => {
    expect(await sizeFromFile(file(png(14400, 14400), "image/png"))).toEqual({ width: 14400, height: 14400 });
    expect(await sizeFromFile(file(jpeg(4000, 3000), "image/jpeg"))).toEqual({ width: 4000, height: 3000 });
  });

  it("reads only the start, however big the file", async () => {
    let asked = 0;
    const big = file(png(7200, 7200), "image/png");
    const spy = { size: 50 * 1024 * 1024, type: "image/png", slice: (a: number, b: number) => ((asked = b - a), big.slice(a, b)) } as unknown as Blob;
    expect(await sizeFromFile(spy)).toEqual({ width: 7200, height: 7200 });
    expect(asked).toBe(256 * 1024);
  });

  it("is the size as it will be shown: a photograph kept on its side is turned", async () => {
    for (const upright of [1, 2, 3, 4]) expect(await sizeFromFile(file(jpeg(4000, 3000, upright), "image/jpeg")), String(upright)).toEqual({ width: 4000, height: 3000 });
    for (const turned of [5, 6, 7, 8]) expect(await sizeFromFile(file(jpeg(4000, 3000, turned), "image/jpeg")), String(turned)).toEqual({ width: 3000, height: 4000 });
    expect(turnedOnItsSide(jpeg(4000, 3000, 6))).toBe(true);
    expect(turnedOnItsSide(jpeg(4000, 3000))).toBe(false);
    expect(turnedOnItsSide(png(10, 10))).toBe(false);
  });

  it("isn't guessed: a file that isn't a picture it knows gives nothing, and the picture is opened instead", async () => {
    expect(await sizeFromFile(new Blob(["1000x1000"], { type: "image/png" }))).toBeNull();
    expect(await sizeFromFile(new Blob([new Uint8Array(4)], { type: "image/avif" }))).toBeNull();
    expect(await sizeFromFile(new Blob([], { type: "image/png" }))).toBeNull();
  });
});

describe("what's done with a picture that's brought in", () => {
  const MB = 1024 * 1024;

  it("is nothing at all when it's a kind and a size that can be kept as it is", () => {
    expect(uploadPlan({ width: 7200, height: 7200 }, 8 * MB, "image/webp", "map")).toEqual({ asIs: true });
    expect(uploadPlan({ width: 10240, height: 10240 }, 12 * MB, "image/png", "map")).toEqual({ asIs: true });
    expect(uploadPlan({ width: 512, height: 512 }, 0.2 * MB, "image/png", "token")).toEqual({ asIs: true });
  });

  it("is made smaller when it's longer than a map may be: the GM's 200-square map", () => {
    expect(uploadPlan({ width: 14400, height: 14400 }, 50 * MB, "image/png", "map")).toEqual({ asIs: false, width: 10240, height: 10240 });
    expect(uploadPlan({ width: 20000, height: 10000 }, 30 * MB, "image/jpeg", "map")).toEqual({ asIs: false, width: 10240, height: 5120 });
    expect(uploadPlan({ width: 3000, height: 2000 }, 1 * MB, "image/png", "token")).toEqual({ asIs: false, width: 1024, height: 683 });
  });

  it("is written again at its own size when only the file is too big, or of a kind that isn't kept", () => {
    expect(uploadPlan({ width: 7200, height: 7200 }, 20 * MB, "image/png", "map")).toEqual({ asIs: false, width: 7200, height: 7200 });
    expect(uploadPlan({ width: 800, height: 600 }, 0.1 * MB, "image/bmp", "map")).toEqual({ asIs: false, width: 800, height: 600 });
  });
});

describe("how a picture is brought in", () => {
  it("is never opened whole only to read its size, and never drawn whole into a second canvas", async () => {
    const api = await source("src/client/api.ts");
    const prepare = api.slice(api.indexOf("export async function prepareImage"), api.indexOf("/** Uploads image bytes as they are"));
    // Its size comes from the file's start; it is opened only when that can't be read, or to be made smaller.
    expect(prepare).toContain("await sizeFromFile(file)");
    expect(prepare).toContain("uploadPlan(");
    // Opened at the size it will be kept at.
    expect(prepare).toMatch(/createImageBitmap\(file, \{ resizeWidth: plan\.width, resizeHeight: plan\.height, resizeQuality: "high" \}\)/);
    // And handed to the encoder as it is, with no copy drawn.
    expect(prepare).toContain("canvasOf(bitmap, plan.width, plan.height)");
    expect(api).toContain('getContext("bitmaprenderer")');
    expect(prepare).not.toMatch(/createImageBitmap\(file\);[\s\S]*drawImage/);
    const maps = await source("src/client/mapImport.ts");
    const size = maps.slice(maps.indexOf("function imageSize("), maps.indexOf("/** Files' text read once per batch"));
    // Opened only for a file whose start doesn't say.
    expect(size).toContain("sizeFromFile(f).then((known) => known ?? openedSize(f))");
  });
});

describe("telling the GM what a big map costs", () => {
  it("knows how much memory a picture takes once a browser has opened it: four bytes a pixel", () => {
    expect(openedMB(7200, 7200)).toBe(198);
    expect(openedMB(10240, 10240)).toBe(400);
    expect(openedMB(1024, 1024)).toBe(4);
  });

  it("says so when a map is big enough to matter on a tablet or a phone, in round numbers", () => {
    expect(bigPictureNote(7200, 7200)).toBe("This map is 7200 × 7200 pixels: about 200 MB of memory on every device that opens it, more while zoomed in. A smaller picture is kinder to tablets and phones.");
    expect(bigPictureNote(10240, 10240)).toBe("This map is 10240 × 10240 pixels: about 400 MB of memory on every device that opens it, more while zoomed in. A smaller picture is kinder to tablets and phones.");
    expect(bigPictureNote(6600, 10120)).toMatch(/^This map is 6600 × 10120 pixels: about 250 MB /);
  });

  it("says nothing about an ordinary map", () => {
    expect(bigPictureNote(4000, 3000)).toBeNull();
    expect(bigPictureNote(6144, 6144)).toBeNull();
    expect(bigPictureNote(0, 0)).toBeNull();
  });

  it("is said when a scene is made from such a map", async () => {
    const panel = await source("src/client/ui/ScenesPanel.tsx");
    expect(panel).toContain("bigPictureNote(");
    // Once, for the biggest of what came in: not a line for every map of a batch.
    expect(panel).toMatch(/const heavy = bigPictureNote\(biggest\.width, biggest\.height\);\s*if \(heavy\) room\.toast\(heavy\);/);
  });
});
