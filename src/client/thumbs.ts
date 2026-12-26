// Small pictures of big ones, for lists: a scene's row in the Scenes panel, the map pickers,
// the Library.
//
// A browser opens the whole of a picture to draw it at any size. A map of 7200 x 7200 is about
// 200 MB opened, however few megabytes its file is, and a list that shows eleven of them as
// thumbnails has eleven opened at once. On a computer with little memory to spare that is the
// difference between a table that runs and a browser the system stops.
//
// So a list never shows a big picture's own file. It asks here for a small one. The first time
// a browser meets a picture, the whole file is fetched and opened once, made small, and closed
// again, one picture at a time; the small one is kept in the browser (Cache Storage), so it is
// never done twice. Until it's ready the list shows nothing in its place, and is told when it is.
//
// A picture's address never comes to mean another picture (a new upload gets a new id), so
// what's kept is good for as long as the browser keeps it.

/** The longest side of a small picture, in pixels: enough for any list, at any screen's sharpness. */
export const THUMB_SIDE = 192;

/** Above this many pixels a picture gets a small one made. A token's own picture, a megapixel at most, is shown as it is. */
const BIG = 1024 * 1024;

/** Whether a picture is big enough that a list shouldn't open the whole of it. One of unknown size is taken to be. */
export function needsThumb(width: number | undefined, height: number | undefined): boolean {
  if (!width || !height) return true;
  return width * height > BIG;
}

/** The size of a picture's small one: its longest side brought to `side`, its shape kept. */
export function thumbSize(width: number, height: number, side = THUMB_SIDE): { w: number; h: number } {
  const k = side / Math.max(width, height, 1);
  return { w: Math.max(1, Math.round(width * k)), h: Math.max(1, Math.round(height * k)) };
}

/** Where small pictures are kept from one visit to the next. */
export interface ThumbStore {
  get(url: string): Promise<Blob | null>;
  put(url: string, blob: Blob): Promise<void>;
}

/** What making a small picture needs of the browser. Handed in, so it can be tried without one. */
export interface ThumbTools {
  /** The whole picture's file. */
  fetchBlob(url: string): Promise<Blob>;
  /** That file as a picture of w x h. The whole picture is open only while this runs. */
  shrink(whole: Blob, w: number, h: number): Promise<Blob>;
  /** Null: nowhere to keep them here (a page that isn't on HTTPS or this computer has no Cache Storage). */
  store: ThumbStore | null;
  /** An address a page can show a blob at. */
  urlFor(blob: Blob): string;
}

interface Wanted {
  url: string;
  width: number;
  height: number;
}

export class Thumbs {
  /** Small pictures that are ready, by the whole picture's address. */
  private ready = new Map<string, string>();
  /** Pictures that couldn't be had: not asked for again this visit. */
  private failed = new Set<string>();
  /** Who is waiting to hear that a picture's small one is ready. */
  private waiting = new Map<string, Set<() => void>>();
  private queue: Wanted[] = [];
  private busy = false;

  constructor(private tools: ThumbTools) {}

  /**
   * The address of a picture's small one, or null while there isn't one: it's then being made
   * (or queued behind others), and `onReady` is called once it can be asked for again.
   */
  get(url: string, width: number, height: number, onReady: () => void): string | null {
    const have = this.ready.get(url);
    if (have) return have;
    if (this.failed.has(url)) return null;
    let waiters = this.waiting.get(url);
    if (!waiters) {
      waiters = new Set();
      this.waiting.set(url, waiters);
      this.queue.push({ url, width, height });
      void this.work();
    }
    waiters.add(onReady);
    return null;
  }

  /** Stops telling someone who no longer wants to know (a row that has left the screen). */
  forget(url: string, onReady: () => void): void {
    this.waiting.get(url)?.delete(onReady);
  }

  /** One picture at a time: two whole maps are never open together on account of a list. */
  private async work(): Promise<void> {
    if (this.busy) return;
    this.busy = true;
    try {
      for (let next = this.queue.shift(); next; next = this.queue.shift()) {
        const { url } = next;
        try {
          this.ready.set(url, this.tools.urlFor(await this.make(next)));
        } catch {
          this.failed.add(url);
        }
        const waiters = this.waiting.get(url);
        this.waiting.delete(url);
        if (this.ready.has(url)) for (const tell of waiters ?? []) tell();
      }
    } finally {
      this.busy = false;
    }
  }

  private async make({ url, width, height }: Wanted): Promise<Blob> {
    const kept = await this.tools.store?.get(url).catch(() => null);
    if (kept) return kept;
    const whole = await this.tools.fetchBlob(url);
    const { w, h } = thumbSize(width || THUMB_SIDE, height || THUMB_SIDE);
    const small = await this.tools.shrink(whole, w, h);
    // Kept for next time. If it can't be (no room, a private window), it's made again next visit.
    await this.tools.store?.put(url, small).catch(() => undefined);
    return small;
  }
}

const CACHE = "tabletop-thumbs-v1";

/** The browser's own tools: fetch, createImageBitmap, a canvas, Cache Storage. */
function browserTools(): ThumbTools {
  const store: ThumbStore | null =
    typeof caches === "undefined"
      ? null
      : {
          async get(url) {
            const hit = await (await caches.open(CACHE)).match(url);
            return hit ? hit.blob() : null;
          },
          async put(url, blob) {
            await (await caches.open(CACHE)).put(url, new Response(blob, { headers: { "Content-Type": blob.type || "image/webp" } }));
          },
        };
  return {
    async fetchBlob(url) {
      const res = await fetch(url, { credentials: "same-origin" });
      if (!res.ok) throw new Error(`${res.status}`);
      return res.blob();
    },
    async shrink(whole, w, h) {
      // Opened at the small size where the browser can; either way it's closed again before the next.
      const bitmap = await createImageBitmap(whole, { resizeWidth: w, resizeHeight: h, resizeQuality: "medium" });
      try {
        const canvas = document.createElement("canvas");
        canvas.width = w;
        canvas.height = h;
        canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
        const small = await new Promise<Blob | null>((done) => canvas.toBlob(done, "image/webp", 0.82));
        // Its pixels go back at once, not when the collector gets round to it.
        canvas.width = canvas.height = 0;
        if (!small) throw new Error("no picture");
        return small;
      } finally {
        bitmap.close();
      }
    },
    store,
    urlFor: (blob) => URL.createObjectURL(blob),
  };
}

let shared: Thumbs | null = null;

/** The page's one maker of small pictures. */
export function thumbs(): Thumbs {
  return (shared ??= new Thumbs(browserTools()));
}
