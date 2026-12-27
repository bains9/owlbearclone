// A big map's smaller copy.
//
// Every device that opens a scene holds its map whole: 7200 x 7200 is 198 MB the moment a
// browser opens it and about 830 MB of browser memory at play (measured 2026-12-26), however
// few megabytes the file is. A tablet doesn't have that to spare, and a GM's computer with
// eleven such maps was running out.
//
// So a map longer than SMALL_SIDE on its longest side has a second picture beside it, that
// side brought down to SMALL_SIDE. The board shows the smaller one until someone zooms in past
// its sharpness (client/room/mapPicture.ts). A GM's page makes it the first time it shows the
// map, and the server keeps it under the map's own name with ".small" after it: deleted with
// the map, left out of backups (it can always be made again), and nothing in a room's own
// record, so a page that knows nothing of it is none the worse.

/** The longest side of a smaller copy, in pixels. A map no longer than this has none. */
export const SMALL_SIDE = 4096;
/** The most a smaller copy's file may weigh. */
export const SMALL_MAX_BYTES = 4 * 1024 * 1024;
/** What's written after a map's name on the server for its smaller copy. */
export const SMALL_SUFFIX = ".small";

/** Whether a map this size gets a smaller copy. */
export function wantsSmall(width: number, height: number): boolean {
  return Math.max(width, height) > SMALL_SIDE;
}

/** The size of a map's smaller copy: its shape, its longest side at SMALL_SIDE. */
export function smallSize(width: number, height: number): { width: number; height: number } {
  const k = SMALL_SIDE / Math.max(width, height, 1);
  return { width: Math.max(1, Math.round(width * k)), height: Math.max(1, Math.round(height * k)) };
}

/** Whether a file on the server is a map's smaller copy. */
export function isSmallCopyKey(key: string): boolean {
  return key.endsWith(SMALL_SUFFIX);
}

/** The kind of picture some bytes are, if they're a kind a smaller copy may be: a WebP or a JPEG. */
export function smallMime(b: Uint8Array): "image/webp" | "image/jpeg" | null {
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  if (b.length >= 12 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") return "image/webp";
  if (b.length >= 3 && b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "image/jpeg";
  return null;
}
