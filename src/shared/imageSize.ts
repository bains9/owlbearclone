// A picture's width and height, read from the start of its bytes. The Worker's: a character's pose
// or picture put into a room as one of its pictures (worker/room.ts followCharacter) needs its size,
// as an upload from a page brings it. Both sides': a 3D model's texture is held to a size (glb.ts).
// PNG, JPEG, WebP (lossy, lossless and extended) and GIF: what uploads are.

/** The bytes to read: enough for any of the four (a JPEG's size can sit after big metadata). */
export const SIZE_BYTES = 256 * 1024;

/** Width and height in pixels, or null when the bytes aren't a picture this knows or are cut short. */
export function imageSize(b: Uint8Array): { width: number; height: number } | null {
  const ok = (width: number, height: number) => (width > 0 && height > 0 && width <= 65535 && height <= 65535 ? { width, height } : null);
  const u16be = (i: number) => (b[i] << 8) | b[i + 1];
  const u16le = (i: number) => b[i] | (b[i + 1] << 8);
  const u24le = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16);
  const u32be = (i: number) => ((b[i] << 24) >>> 0) + (b[i + 1] << 16) + (b[i + 2] << 8) + b[i + 3];
  const ascii = (i: number, n: number) => String.fromCharCode(...b.subarray(i, i + n));
  // PNG: the IHDR chunk comes first.
  if (b.length >= 24 && b[0] === 0x89 && ascii(1, 3) === "PNG" && ascii(12, 4) === "IHDR") return ok(u32be(16), u32be(20));
  // GIF: the logical screen's size.
  if (b.length >= 10 && ascii(0, 4) === "GIF8") return ok(u16le(6), u16le(8));
  // WebP: a RIFF of VP8 (lossy), VP8L (lossless) or VP8X (extended).
  if (b.length >= 30 && ascii(0, 4) === "RIFF" && ascii(8, 4) === "WEBP") {
    const kind = ascii(12, 4);
    if (kind === "VP8 " && b[23] === 0x9d && b[24] === 0x01 && b[25] === 0x2a) return ok(u16le(26) & 0x3fff, u16le(28) & 0x3fff);
    if (kind === "VP8L" && b[20] === 0x2f) {
      const bits = b[21] | (b[22] << 8) | (b[23] << 16) | (b[24] << 24);
      return ok((bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1);
    }
    if (kind === "VP8X") return ok(u24le(24) + 1, u24le(27) + 1);
    return null;
  }
  // JPEG: walk the segments to a start of frame.
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    let i = 2;
    while (i + 9 < b.length) {
      if (b[i] !== 0xff) return null;
      const marker = b[i + 1];
      if (marker === 0xff) {
        i++;
        continue;
      }
      // SOF0 to SOF15, apart from DHT (C4), JPG (C8) and DAC (CC).
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return ok(u16be(i + 7), u16be(i + 5));
      if (marker === 0xd9 || marker === 0xda) return null;
      i += 2 + u16be(i + 2);
    }
  }
  return null;
}
