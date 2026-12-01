// Letters made of squares, seven high and chunky, for CRIT! and FUMBLE! across the screen
// (critSplash.ts): drawn here for Tabletop, square by square, so there's no font to load or credit.

/** Each letter, row by row from the top: # is a square. */
const GLYPHS: Record<string, string[]> = {
  A: [".####.", "##..##", "##..##", "######", "##..##", "##..##", "##..##"],
  B: ["#####.", "##..##", "##..##", "#####.", "##..##", "##..##", "#####."],
  C: [".####.", "##..##", "##....", "##....", "##....", "##..##", ".####."],
  D: ["#####.", "##..##", "##..##", "##..##", "##..##", "##..##", "#####."],
  E: ["######", "##....", "##....", "#####.", "##....", "##....", "######"],
  F: ["######", "##....", "##....", "#####.", "##....", "##....", "##...."],
  G: [".####.", "##..##", "##....", "##.###", "##..##", "##..##", ".#####"],
  H: ["##..##", "##..##", "##..##", "######", "##..##", "##..##", "##..##"],
  I: ["####", ".##.", ".##.", ".##.", ".##.", ".##.", "####"],
  K: ["##..##", "##.##.", "####..", "###...", "####..", "##.##.", "##..##"],
  L: ["##....", "##....", "##....", "##....", "##....", "##....", "######"],
  M: ["##...##", "###.###", "#######", "##.#.##", "##...##", "##...##", "##...##"],
  N: ["##...##", "###..##", "####.##", "##.####", "##..###", "##...##", "##...##"],
  O: [".####.", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."],
  P: ["#####.", "##..##", "##..##", "#####.", "##....", "##....", "##...."],
  R: ["#####.", "##..##", "##..##", "#####.", "##.##.", "##..##", "##..##"],
  S: [".#####", "##....", "##....", ".####.", "....##", "....##", "#####."],
  T: ["######", "..##..", "..##..", "..##..", "..##..", "..##..", "..##.."],
  U: ["##..##", "##..##", "##..##", "##..##", "##..##", "##..##", ".####."],
  W: ["##...##", "##...##", "##...##", "##.#.##", "#######", "###.###", "##...##"],
  "!": ["##", "##", "##", "##", "##", "..", "##"],
};

/** How many squares high every letter is. */
export const PIXEL_ROWS = 7;
/** The squares between letters. */
const GAP = 1;

export interface PixelLetter {
  char: string;
  /** Where it starts, in squares from the word's left. */
  x: number;
  width: number;
  /** Its squares, [column, row] within it. */
  cells: [number, number][];
}

/** Whether a word can be drawn: every letter of it is one made here. */
export function canDraw(text: string): boolean {
  return [...text].every((ch) => ch in GLYPHS);
}

/** A word laid out in squares, letter by letter (any letter not made here is left out). */
export function pixelWord(text: string): { letters: PixelLetter[]; width: number; height: number } {
  const letters: PixelLetter[] = [];
  let x = 0;
  for (const char of text) {
    const rows = GLYPHS[char];
    if (!rows) continue;
    const width = rows[0]!.length;
    const cells: [number, number][] = [];
    rows.forEach((row, r) => [...row].forEach((c, col) => c === "#" && cells.push([col, r])));
    letters.push({ char, x, width, cells });
    x += width + GAP;
  }
  return { letters, width: Math.max(0, x - GAP), height: PIXEL_ROWS };
}

const n = (v: number) => Math.round(v * 1000) / 1000;

/** The squares as one path, each grown by `grow` on every side (an outline, where they run together). */
export function squaresPath(cells: readonly [number, number][], grow = 0): string {
  return cells.map(([x, y]) => `M${n(x - grow)} ${n(y - grow)}h${n(1 + 2 * grow)}v${n(1 + 2 * grow)}h${n(-1 - 2 * grow)}z`).join("");
}

/**
 * The bevel on a letter's edges, as a block letter cut from a slab: a strip `depth` deep along each
 * edge with no square beyond it, the light on the top and left, the shade on the bottom and right.
 */
export function bevelPaths(cells: readonly [number, number][], depth = 0.2): { light: string; shade: string } {
  const on = new Set(cells.map(([x, y]) => `${x},${y}`));
  const has = (x: number, y: number) => on.has(`${x},${y}`);
  const d = n(depth);
  let light = "";
  let shade = "";
  for (const [x, y] of cells) {
    if (!has(x, y - 1)) light += `M${x} ${y}h1v${d}h-1z`;
    if (!has(x - 1, y)) light += `M${x} ${y}h${d}v1h${-d}z`;
    if (!has(x, y + 1)) shade += `M${x} ${n(y + 1 - depth)}h1v${d}h-1z`;
    if (!has(x + 1, y)) shade += `M${n(x + 1 - depth)} ${y}h${d}v1h${-d}z`;
  }
  return { light, shade };
}
