// Every name tag, and every initial on a token without a picture, measured the letter "M" again
// each time it was drawn (Konva's Text does, to place its line), though the answer only depends on
// the font: on a tablet that was about a ninth of a pan's drawing (23 December 2026). The answer
// is now kept for each font (konvaLite.ts keepMeasures).
import { describe, expect, it } from "vitest";
import { keepMeasures } from "../src/client/konvaLite";

/** A stand-in for Konva's Text: counts the real measurings, and answers by font and words. */
function fakeText() {
  const proto = {
    calls: [] as string[],
    measureSize(this: { font: () => string }, text: string) {
      proto.calls.push(`${this.font()}:${text}`);
      return { width: text.length * 10, of: this.font() };
    },
  };
  return proto;
}
const text = (proto: object, size: number, family = "Inter, sans-serif", style = "normal") =>
  Object.assign(Object.create(proto), {
    fontStyle: () => style,
    fontVariant: () => "normal",
    fontSize: () => size,
    fontFamily: () => family,
    font: () => `${style} ${size}px ${family}`,
  }) as { measureSize(text: string): { width: number; of: string } };

describe("a text's measure, kept for its font", () => {
  it("is measured once, however often it's drawn", () => {
    const proto = fakeText();
    keepMeasures(proto);
    const tag = text(proto, 22);
    const first = tag.measureSize("M");
    for (let i = 0; i < 100; i++) expect(tag.measureSize("M")).toBe(first);
    expect(proto.calls).toEqual(["normal 22px Inter, sans-serif:M"]);
  });

  it("is shared by every text in the same font, and measured again for another size, weight, family or word", () => {
    const proto = fakeText();
    keepMeasures(proto);
    text(proto, 22).measureSize("M");
    text(proto, 22).measureSize("M");
    expect(proto.calls).toHaveLength(1);
    expect(text(proto, 30).measureSize("M").of).toBe("normal 30px Inter, sans-serif");
    expect(text(proto, 22, "Inter, sans-serif", "bold").measureSize("M").of).toBe("bold 22px Inter, sans-serif");
    expect(text(proto, 22, "serif").measureSize("M").of).toBe("normal 22px serif");
    expect(text(proto, 22).measureSize("Mm").width).toBe(20);
    expect(proto.calls).toHaveLength(5);
  });

  it("is measured again once a font has loaded (the same name may now be another font)", () => {
    const proto = fakeText();
    const fonts = new EventTarget();
    keepMeasures(proto, fonts);
    const tag = text(proto, 22);
    tag.measureSize("M");
    fonts.dispatchEvent(new Event("loadingdone"));
    tag.measureSize("M");
    expect(proto.calls).toHaveLength(2);
  });

  it("doesn't keep measures without end", () => {
    const proto = fakeText();
    keepMeasures(proto);
    for (let size = 1; size <= 5000; size++) text(proto, size).measureSize("M");
    // The first sizes were let go along the way: asked again, measured again.
    text(proto, 1).measureSize("M");
    expect(proto.calls).toHaveLength(5001);
  });

  it("is how the board's Konva measures", async () => {
    const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string };
    const src = fs.readFileSync(new URL("../src/client/konvaLite.ts", import.meta.url), "utf8");
    expect(src).toContain("keepMeasures(Text.prototype");
  });
});
