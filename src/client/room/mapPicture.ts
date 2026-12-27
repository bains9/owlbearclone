// Which picture the board shows for a map: its smaller copy, or the whole of it
// (shared/mapSmall.ts says why a big map has two).
//
// The smaller copy is shown for as long as the map is being drawn no sharper than that copy is:
// the whole map on screen, and most of ordinary play. Zoomed in past that, the page fetches the
// whole map and changes over once it has it; zoomed back out, it returns to the smaller one and
// lets the whole map go. A device with little memory never opens the whole map: zoomed right
// in its map is softer, and it keeps running. A scene in season is made from the smaller copy on
// every device, at any zoom.

import { SMALL_MAX_BYTES, smallSize, wantsSmall } from "../../shared/mapSmall";

/** The device's own setting for whole maps: decide by its memory, always, or never. */
export type SharpMaps = "auto" | "on" | "off";

/** How far past the smaller copy's own sharpness the map may be drawn before the whole one is fetched. */
const SLACK = 1.25;

/**
 * Whether a device has little memory to spare, by what its browser says (deviceMemory, in GB,
 * which only some browsers give). A touch device that says nothing is taken to have little.
 */
export function lowMemory(nav: { deviceMemory?: number; maxTouchPoints?: number }): boolean {
  if (typeof nav.deviceMemory === "number") return nav.deviceMemory <= 4;
  return (nav.maxTouchPoints ?? 0) > 0;
}

/** Whether this device opens whole big maps: its setting, or by its memory when that's left to it. */
export function wholeAllowed(setting: SharpMaps, low: boolean): boolean {
  return setting === "on" || (setting === "auto" && !low);
}

/**
 * The picture to show: the map's smaller copy, the whole map, or neither yet ("wait": it isn't
 * known whether there's a smaller copy, and finding out is quicker than fetching the whole map).
 * `small`: whether the map has a smaller copy (null: not known yet). `showing`: which is on
 * screen now, so the change back isn't made at the same zoom as the change over.
 */
export function mapSource(o: {
  width: number;
  height: number;
  zoom: number;
  pixelRatio: number;
  small: boolean | null;
  wholeAllowed: boolean;
  inSeason: boolean;
  showing: "small" | "whole";
}): "small" | "whole" | "wait" {
  // A map no bigger than a smaller copy has none.
  if (!wantsSmall(o.width, o.height)) return "whole";
  if (o.small === null) return "wait";
  // No smaller copy yet: the whole map is all there is, on any device.
  if (!o.small) return "whole";
  // A scene in season shows a picture made from the map, and that one is made no bigger than
  // 16 million pixels on any device (seasons.ts): 4000 a side for a square map, which the
  // smaller copy already has. Only a long thin map on a computer could have been a little
  // sharper from the whole map (up to 6144 on its long side), and opening that isn't worth it.
  if (!o.wholeAllowed || o.inSeason) return "small";
  // How many of the device's pixels the map's longest side is being drawn across.
  const across = o.zoom * o.pixelRatio * Math.max(o.width, o.height);
  const has = Math.max(smallSize(o.width, o.height).width, smallSize(o.width, o.height).height);
  return across > has * (o.showing === "whole" ? 1 : SLACK) ? "whole" : "small";
}

/**
 * The picture that stays on screen until the wanted one has come, when this page has one to
 * show: the smaller copy while the whole map is on its way, and the whole map it is showing
 * while the smaller copy is (a GM's page that has just made the copy, or anyone zooming back
 * out). Null: neither is open here, and nothing is fetched only to fill the wait.
 * `showing`: which picture of this map is on screen now.
 */
export function meanwhile(want: "small" | "whole", o: { small: boolean | null; showing: "small" | "whole" }): "small" | "whole" | null {
  if (want === "whole") return o.small ? "small" : null;
  return o.showing === "whole" ? "whole" : null;
}

/** A map's smaller copy's address, from the map's own. */
export function smallUrl(url: string): string {
  return `${url}?small=1`;
}

/** Whether each map has a smaller copy: asked of the server once, and kept for the page's life. */
export class SmallCopies {
  private known = new Map<string, boolean>();
  private asking = new Map<string, Set<() => void>>();

  /** `ask` answers whether the address is there (the browser's own asks with HEAD). */
  constructor(private ask: (url: string) => Promise<boolean> = (url) => fetch(url, { method: "HEAD", credentials: "same-origin" }).then((r) => r.ok)) {}

  /** Whether the map at `url` has a smaller copy; null while that's being found out, and `onKnown` is then called. */
  has(url: string, onKnown: () => void): boolean | null {
    const known = this.known.get(url);
    if (known !== undefined) return known;
    let waiting = this.asking.get(url);
    if (!waiting) {
      waiting = new Set();
      this.asking.set(url, waiting);
      const settle = (has: boolean) => {
        if (!this.known.has(url)) this.known.set(url, has);
        const tell = this.asking.get(url);
        this.asking.delete(url);
        for (const t of tell ?? []) t();
      };
      // A failure to ask is "none" for now: the whole map is shown, as it always was.
      this.ask(smallUrl(url)).then(settle, () => settle(false));
    }
    waiting.add(onKnown);
    return null;
  }

  /** A smaller copy has just been made for the map at `url`. */
  made(url: string): void {
    this.known.set(url, true);
  }
}

/**
 * Makes a map's smaller copy from the whole map a GM's page already has open, and sends it to
 * the server. Resolves to whether it's there now. A map too busy to fit the smaller copy's
 * weight even at a lower quality goes without one.
 */
export async function sendSmallCopy(url: string, whole: HTMLImageElement, width: number, height: number): Promise<boolean> {
  const size = smallSize(width, height);
  const bitmap = await createImageBitmap(whole, { resizeWidth: size.width, resizeHeight: size.height, resizeQuality: "high" });
  const canvas = document.createElement("canvas");
  canvas.width = size.width;
  canvas.height = size.height;
  const hand = canvas.getContext("bitmaprenderer");
  if (hand) hand.transferFromImageBitmap(bitmap);
  else {
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0);
    bitmap.close();
  }
  const encode = (type: string, quality: number) => new Promise<Blob | null>((done) => canvas.toBlob(done, type, quality));
  let blob: Blob | null = null;
  for (const [type, quality] of [["image/webp", 0.85], ["image/webp", 0.7], ["image/jpeg", 0.7]] as const) {
    const made = await encode(type, quality);
    // A browser that can't write WebP hands back a PNG, which a smaller copy can't be.
    if (made && made.type === type && made.size <= SMALL_MAX_BYTES) {
      blob = made;
      break;
    }
  }
  canvas.width = canvas.height = 0;
  if (!blob) return false;
  const res = await fetch(smallUrl(url), { method: "PUT", body: blob, credentials: "same-origin", headers: { "Content-Type": blob.type } });
  return res.ok;
}
