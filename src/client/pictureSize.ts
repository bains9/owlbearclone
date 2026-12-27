// A picture file's size, and what's to be done with it when it's brought in, worked out
// without opening the picture.
//
// A browser opens the whole of a picture to tell its size: 14400 x 14400 is 830 MB opened,
// whatever its file weighs. Bringing a big map in used to open it twice (once only for its
// size), draw it into a second canvas on the graphics card, and read that back: 4 GB at the
// most for one such map, measured, on a computer that then had nothing left. A file says its
// own size in its first bytes, so that is read instead (shared/imageSize.ts), and the picture
// is opened once, already at the size it will be kept at (api.ts prepareImage).

import { SIZE_BYTES, imageSize } from "../shared/imageSize";

// Pictures only: a "mapdata" sidecar goes straight to uploadBlob, so it is never re-encoded.
export const UPLOAD_LIMITS: Record<"map" | "token", { maxDim: number; maxBytes: number }> = {
  // Big enough for detailed battle maps, small enough for a phone to hold in memory. 10240 since
  // 16 November 2026 (it was 6144): Dungeon's maps can be 200 squares a side, and one that big
  // still comes in at the 51 pixels a square a 120-square map always had (6144 / 120).
  map: { maxDim: 10240, maxBytes: 12 * 1024 * 1024 },
  token: { maxDim: 1024, maxBytes: 1.5 * 1024 * 1024 },
};

/** The kinds of picture file kept as they come. */
const KEPT_AS_IS = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"];

/**
 * Whether a JPEG says, in its Exif notes, that it's to be shown turned a quarter (a phone's
 * photograph taken upright): its width and height are then the other way round on screen.
 */
export function turnedOnItsSide(b: Uint8Array): boolean {
  if (b.length < 4 || b[0] !== 0xff || b[1] !== 0xd8) return false;
  const u16be = (i: number) => (b[i] << 8) | b[i + 1];
  let i = 2;
  while (i + 4 < b.length && b[i] === 0xff) {
    const marker = b[i + 1];
    const length = u16be(i + 2);
    // The picture itself starts: no notes after this.
    if (marker === 0xda || marker === 0xd9) return false;
    if (marker === 0xe1 && String.fromCharCode(...b.subarray(i + 4, i + 10)) === "Exif\0\0") {
      const tiff = i + 10;
      if (tiff + 8 > b.length) return false;
      const little = b[tiff] === 0x49;
      const u16 = (at: number) => (little ? b[at] | (b[at + 1] << 8) : (b[at] << 8) | b[at + 1]);
      const u32 = (at: number) => (little ? b[at] | (b[at + 1] << 8) | (b[at + 2] << 16) | (b[at + 3] << 24) : (b[at] << 24) | (b[at + 1] << 16) | (b[at + 2] << 8) | b[at + 3]) >>> 0;
      const ifd = tiff + u32(tiff + 4);
      if (ifd + 2 > b.length) return false;
      const entries = u16(ifd);
      for (let n = 0; n < entries; n++) {
        const at = ifd + 2 + n * 12;
        if (at + 12 > b.length) return false;
        // 0x0112 is "orientation": 5 to 8 are the quarter turns.
        if (u16(at) === 0x0112) return u16(at + 8) >= 5 && u16(at + 8) <= 8;
      }
      return false;
    }
    i += 2 + length;
  }
  return false;
}

/**
 * A picture file's size as a page will show it, from the file's first bytes. Null when it
 * can't be told this way (a kind this doesn't read, or not a picture): open it to find out.
 */
export async function sizeFromFile(file: Blob): Promise<{ width: number; height: number } | null> {
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await file.slice(0, SIZE_BYTES).arrayBuffer());
  } catch {
    return null;
  }
  const size = imageSize(bytes);
  if (!size) return null;
  return turnedOnItsSide(bytes) ? { width: size.height, height: size.width } : size;
}

/**
 * What's done with a picture of this size, weight and kind: kept as it is, or written again
 * at `width` x `height` (smaller when it's longer than its kind may be; its own size when only
 * the file is too heavy, or of a kind that isn't kept).
 */
export function uploadPlan(size: { width: number; height: number }, bytes: number, type: string, kind: "map" | "token"): { asIs: true } | { asIs: false; width: number; height: number } {
  const { maxDim, maxBytes } = UPLOAD_LIMITS[kind];
  if (KEPT_AS_IS.includes(type) && Math.max(size.width, size.height) <= maxDim && bytes <= maxBytes) return { asIs: true };
  const scale = Math.min(1, maxDim / Math.max(size.width, size.height));
  return { asIs: false, width: Math.max(1, Math.round(size.width * scale)), height: Math.max(1, Math.round(size.height * scale)) };
}

/** How many megabytes a picture takes once a browser has opened it: four bytes a pixel, whatever its file weighs. */
export function openedMB(width: number, height: number): number {
  return Math.round((width * height * 4) / (1024 * 1024));
}

/** From this many megabytes opened, a map is worth a word to its GM: a tablet or a phone has little to spare. */
const HEAVY_MB = 175;

/**
 * What a GM is told when a map this size comes in, or null for an ordinary one. Every device
 * that opens the scene holds the whole picture, so its cost is everyone's, not only the GM's.
 */
export function bigPictureNote(width: number, height: number): string | null {
  const mb = openedMB(width, height);
  if (mb < HEAVY_MB) return null;
  return `This map is ${width} × ${height} pixels: about ${Math.round(mb / 50) * 50} MB of memory on every device that opens it, more while zoomed in. A smaller picture is kinder to tablets and phones.`;
}
