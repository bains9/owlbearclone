// How many pixels the board draws for each point of the screen.
//
// The board is seven canvases the size of the screen (board.ts), and a pan, a zoom or a dragged
// token draws all of them again on every frame. A canvas has as many pixels to a point as the
// screen does unless it's told otherwise: two on a tablet, three on a phone, so four or nine
// times the pixels of the same board on a monitor, pushed by a far weaker graphics chip. On a
// touch device the board is drawn with fewer, and the browser stretches it to the screen: a
// little softer, and much lighter. The 3D view has done the same since it was made (view3d.ts).

/** About how many pixels a touch device's board is kept to (a 10-inch tablet's at one and a half to a point). */
export const BOARD_PIXELS = 2_000_000;
/** A touch device's board is never drawn softer than this many pixels to a point (unless its screen has fewer). */
const TOUCH_LEAST = 1.5;

/**
 * Pixels to a point for the board's canvases. `dpr`: what the screen has. `touch`: a phone or
 * tablet (its main pointer is a finger). `width`, `height`: the screen, in points.
 */
export function boardPixelRatio(o: { dpr: number; touch: boolean; width: number; height: number }): number {
  const has = Number.isFinite(o.dpr) && o.dpr >= 1 ? o.dpr : 1;
  if (!o.touch) return has;
  const points = o.width * o.height;
  const within = points > 0 ? Math.sqrt(BOARD_PIXELS / points) : 0;
  return Math.min(has, Math.max(TOUCH_LEAST, within));
}

/** The same, for this device. */
export function thisBoardPixelRatio(): number {
  if (typeof window === "undefined") return 1;
  const touch = typeof matchMedia === "function" && matchMedia("(pointer: coarse)").matches;
  return boardPixelRatio({ dpr: window.devicePixelRatio || 1, touch, width: window.screen?.width ?? 0, height: window.screen?.height ?? 0 });
}
