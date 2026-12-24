// Which tokens are on the screen. The board drew every token of a scene on every frame, wherever
// it stood: a name tag, a picture, rings, each worked through and then thrown away by the canvas
// when it lay off the screen. Zoomed in on the party, that's most of a big map's tokens, and on a
// tablet most of a frame. A token whose whole drawing lies off the screen is passed over instead.
// Only the sums are here, with no canvas, so they can be tested.

/** A box in map units: [left, top, right, bottom]. A token's reach is one round its middle (left and top below 0). */
export type Box = readonly [number, number, number, number];

/** The part of the map on screen, from the camera: where the map's corner sits on screen, and the size of a map pixel. */
export function viewOf(cam: { x: number; y: number; scale: number }, width: number, height: number): Box {
  return [-cam.x / cam.scale, -cam.y / cam.scale, (width - cam.x) / cam.scale, (height - cam.y) / cam.scale];
}

/**
 * All a token draws, as a box round its middle `at`: at least its own square (radius `r`) with
 * room for what isn't measured (a picture floating above its place, a tree's crown, a compass),
 * and whatever was `measured` of it on the map (its name tag, rings, bars and shadows), when that's
 * a real box.
 */
export function reachOf(r: number, at: { x: number; y: number }, measured: { x: number; y: number; width: number; height: number } | null): Box {
  const own = r * 1.75;
  const m = measured;
  if (!m || !(m.width > 0) || !(m.height > 0) || ![m.x, m.y, m.width, m.height].every(Number.isFinite)) return [-own, -own, own, own];
  return [Math.min(-own, m.x - at.x), Math.min(-own, m.y - at.y), Math.max(own, m.x + m.width - at.x), Math.max(own, m.y + m.height - at.y)];
}

/** Whether a token at (x, y) with this reach has nothing within `pad` of the view. */
export function outOfView(x: number, y: number, reach: Box, view: Box, pad: number): boolean {
  return x + reach[2] + pad < view[0] || x + reach[0] - pad > view[2] || y + reach[3] + pad < view[1] || y + reach[1] - pad > view[3];
}
