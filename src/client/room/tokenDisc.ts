// A token with no picture: a disc of its colour with a white rim and a soft shadow.
//
// Konva draws a shape that has a fill, a rim and a shadow cast by both in two steps: the whole
// shape onto a spare canvas the size of the screen, then that canvas onto the board with the
// shadow. For every such token, on every frame. Here the shadow is cast by the disc alone
// (shadowForStrokeEnabled: false), which Konva draws straight onto the board. The shadow starts
// half a rim's width further in than it did: about 4% of the token's radius.

/** What Konva is given for a plain token's disc, `r` being half the token's width in scene units. */
export function plainDisc(r: number, color: string) {
  return {
    radius: r * 0.92,
    fill: color,
    stroke: "rgba(255,255,255,0.92)",
    strokeWidth: Math.max(1.5, r * 0.08),
    shadowColor: "#000",
    shadowBlur: r * 0.2,
    shadowOpacity: 0.45,
    shadowForStrokeEnabled: false,
  };
}
