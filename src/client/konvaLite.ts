// Konva with only what the board draws with. board.ts imports "konva" as usual (its types are the
// full Konva's); vite.config.ts points that import here when the page is built, so the page gets
// Konva's core (Stage, Layer, Group, Shape, Animation...) and the shapes the board makes, without
// the filters and the shapes it never uses (Path, TextPath, Transformer, Star, Wedge...): about a
// third of Konva. A shape the board starts using goes in the list below.

import { Konva as Core } from "konva/lib/_CoreInternals";
import { Circle } from "konva/lib/shapes/Circle";
import { Ellipse } from "konva/lib/shapes/Ellipse";
import { Image } from "konva/lib/shapes/Image";
import { Label, Tag } from "konva/lib/shapes/Label";
import { Line } from "konva/lib/shapes/Line";
import { Rect } from "konva/lib/shapes/Rect";
import { Text } from "konva/lib/shapes/Text";

/** The shapes the board makes, as the full Konva has them (Konva.Rect and so on). */
export const KONVA_SHAPES = { Circle, Ellipse, Image, Label, Line, Rect, Tag, Text };

const Konva = Core.Util._assign(Core, KONVA_SHAPES);
export default Konva;

/** As much of Konva's Text as keepMeasures needs. */
interface Measurer {
  measureSize(text: string): unknown;
}
interface FontOf {
  fontStyle(): unknown;
  fontVariant(): unknown;
  fontSize(): unknown;
  fontFamily(): unknown;
}

/**
 * Konva's Text measures the letter "M" each time it's drawn, to place its line: a canvas
 * measurement for every name tag, every frame, though the answer only depends on the font. Here
 * each answer is kept by font and words, so a text in a font already measured isn't measured
 * again. `fonts` (the page's document.fonts): once a font has loaded, a font's name may mean
 * another font, so everything is measured afresh.
 */
export function keepMeasures(proto: Measurer, fonts?: Pick<EventTarget, "addEventListener"> | null): void {
  const measure = proto.measureSize;
  let kept = new Map<string, unknown>();
  proto.measureSize = function (this: Measurer & FontOf, text: string) {
    const key = `${String(this.fontStyle())}|${String(this.fontVariant())}|${String(this.fontSize())}|${String(this.fontFamily())}|${text}`;
    let m = kept.get(key);
    if (m === undefined) {
      // Far more than a board has fonts and sizes: only so nothing can grow without end.
      if (kept.size >= 2000) kept = new Map();
      m = measure.call(this, text);
      kept.set(key, m);
    }
    return m;
  };
  fonts?.addEventListener("loadingdone", () => {
    kept = new Map();
  });
}

keepMeasures(Text.prototype as unknown as Measurer, typeof document !== "undefined" ? document.fonts : null);
