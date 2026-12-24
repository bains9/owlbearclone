// Konva keeps a second, unseen picture of every layer things can be picked from (its hit canvas:
// each shape in a colour of its own, read back under the pointer), and draws it again with every
// frame of the layer. Nothing reads it but a pick, and a pan, a zoom, a dragged token or a
// flickering light draws its layer many times a second: on a tablet that second picture was about
// a sixth of the drawing. Here it's drawn when a pick is about to read it, if its layer was drawn
// since. The board asks for it (fresh) before every pick; Konva's own pointer events, which the
// board doesn't use, may read an older one.

/** As much of a Konva layer as this needs. */
export interface HitLayer {
  drawHit(can?: unknown, top?: unknown): unknown;
}

export interface LazyHit {
  /** Draws the hit pictures of the layers drawn since they were last made: before a pick. */
  fresh(): void;
}

/** From now on these layers' own hit pictures wait for `fresh`. One drawn into a canvas handed over is drawn at once, as ever. */
export function lazyHit(layers: readonly HitLayer[]): LazyHit {
  const stale = new Map<HitLayer, () => void>();
  for (const layer of layers) {
    const drawHit = layer.drawHit;
    const now = () => void drawHit.call(layer);
    layer.drawHit = (can?: unknown, top?: unknown) => {
      if (can) return drawHit.call(layer, can, top);
      stale.set(layer, now);
      return layer;
    };
  }
  return {
    fresh() {
      if (!stale.size) return;
      const draw = [...stale.values()];
      stale.clear();
      for (const d of draw) d();
    },
  };
}
