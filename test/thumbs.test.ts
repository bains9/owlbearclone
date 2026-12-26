// Small pictures of big ones, for lists (src/client/thumbs.ts). The Scenes panel drew each
// scene's thumbnail from the whole map file, and so did the pickers and the Library: a browser
// opens the whole picture to draw a 56-pixel square. A GM's room with eleven maps of 7200 x 7200
// (200 MB each, opened) had them all opened at once, and his browser was being stopped by his
// computer for running out of memory. Measured here on five such maps: opening the Scenes
// panel took Chrome from 554 MB to 1,168 MB.
import { describe, expect, it } from "vitest";
import { THUMB_SIDE, Thumbs, needsThumb, thumbSize } from "../src/client/thumbs";
import type { ThumbStore } from "../src/client/thumbs";

const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };
const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");
const settle = () => new Promise((r) => setTimeout(r, 15));

/** What a Thumbs is given to work with, standing in for the browser: each call is counted. */
function world(o: { stored?: Record<string, Blob>; failing?: string[]; slow?: number } = {}) {
  const calls = { fetched: [] as string[], shrunk: [] as string[], put: [] as string[], atOnce: 0, most: 0 };
  const kept = new Map<string, Blob>(Object.entries(o.stored ?? {}));
  const store: ThumbStore = {
    get: async (url) => kept.get(url) ?? null,
    put: async (url, blob) => {
      calls.put.push(url);
      kept.set(url, blob);
    },
  };
  const thumbs = new Thumbs({
    fetchBlob: async (url) => {
      calls.fetched.push(url);
      if (o.failing?.includes(url)) throw new Error("404");
      return new Blob([`whole:${url}`]);
    },
    shrink: async (blob, w, h) => {
      calls.atOnce++;
      calls.most = Math.max(calls.most, calls.atOnce);
      await new Promise((r) => setTimeout(r, o.slow ?? 1));
      calls.atOnce--;
      const url = (await blob.text()).slice(6);
      calls.shrunk.push(`${url} ${w}x${h}`);
      return new Blob([`small:${url}`]);
    },
    store,
    urlFor: (blob) => `blob:${blob.size}:${Math.random().toString(36).slice(2, 8)}`,
  });
  return { thumbs, calls, kept };
}

describe("how small a small picture is", () => {
  it("fits the longest side to the thumbnail's, keeping the shape", () => {
    expect(THUMB_SIDE).toBe(192);
    expect(thumbSize(7200, 7200)).toEqual({ w: 192, h: 192 });
    expect(thumbSize(6600, 10120)).toEqual({ w: 125, h: 192 });
    expect(thumbSize(9360, 4320)).toEqual({ w: 192, h: 89 });
    expect(thumbSize(10240, 10240)).toEqual({ w: 192, h: 192 });
    // Never nothing, however thin.
    expect(thumbSize(8000, 10)).toEqual({ w: 192, h: 1 });
  });

  it("is only made for a picture big enough to matter: a token's own picture is shown as it is", () => {
    expect(needsThumb(256, 256)).toBe(false);
    expect(needsThumb(1024, 1024)).toBe(false);
    expect(needsThumb(1025, 1024)).toBe(true);
    expect(needsThumb(7200, 7200)).toBe(true);
    // A picture whose size isn't known is treated as big: the whole file is never opened for a list on a guess.
    expect(needsThumb(0, 0)).toBe(true);
    expect(needsThumb(undefined, undefined)).toBe(true);
  });
});

describe("a small picture of a big one", () => {
  const A = "/api/files/room/a";
  const B = "/api/files/room/b";
  const C = "/api/files/room/c";

  it("isn't there at first, is made once, and then is", async () => {
    const { thumbs, calls } = world();
    let told = 0;
    expect(thumbs.get(A, 7200, 7200, () => told++)).toBeNull();
    await settle();
    expect(told).toBe(1);
    const url = thumbs.get(A, 7200, 7200, () => told++);
    expect(url).toMatch(/^blob:/);
    expect(calls.shrunk).toEqual([`${A} 192x192`]);
    // Asked again, by another list: the same one, and nothing is opened again.
    expect(thumbs.get(A, 7200, 7200, () => undefined)).toBe(url);
    await settle();
    expect(calls.fetched).toEqual([A]);
    expect(told).toBe(1);
  });

  it("tells everyone who asked while it was being made", async () => {
    const { thumbs, calls } = world();
    const told: string[] = [];
    thumbs.get(A, 7200, 7200, () => told.push("panel"));
    thumbs.get(A, 7200, 7200, () => told.push("picker"));
    await settle();
    expect(told.sort()).toEqual(["panel", "picker"]);
    expect(calls.fetched).toEqual([A]);
  });

  it("opens one whole picture at a time, never several", async () => {
    const { thumbs, calls } = world({ slow: 5 });
    for (const url of [A, B, C]) thumbs.get(url, 7200, 7200, () => undefined);
    await new Promise((r) => setTimeout(r, 80));
    expect(calls.shrunk).toHaveLength(3);
    expect(calls.most).toBe(1);
  });

  it("is kept, so a browser opens each whole picture once, ever", async () => {
    const first = world();
    first.thumbs.get(A, 7200, 7200, () => undefined);
    await settle();
    expect(first.calls.put).toEqual([A]);
    // Another visit, the same browser: what was kept is used, and the whole picture isn't fetched or opened.
    const again = world({ stored: Object.fromEntries(first.kept) });
    let told = 0;
    expect(again.thumbs.get(A, 7200, 7200, () => told++)).toBeNull();
    await settle();
    expect(told).toBe(1);
    expect(again.thumbs.get(A, 7200, 7200, () => undefined)).toMatch(/^blob:/);
    expect(again.calls.fetched).toEqual([]);
    expect(again.calls.shrunk).toEqual([]);
  });

  it("gives up on a picture that can't be had, without holding up the others or trying for ever", async () => {
    const { thumbs, calls } = world({ failing: [A] });
    let told = 0;
    thumbs.get(A, 7200, 7200, () => told++);
    thumbs.get(B, 7200, 7200, () => told++);
    await settle();
    expect(thumbs.get(A, 7200, 7200, () => told++)).toBeNull();
    expect(thumbs.get(B, 7200, 7200, () => undefined)).toMatch(/^blob:/);
    await settle();
    expect(calls.fetched).toEqual([A, B]);
    // Only B's making was news.
    expect(told).toBe(1);
  });

  it("works with nowhere to keep them: made again each visit, still one at a time", async () => {
    const calls: string[] = [];
    const thumbs = new Thumbs({
      fetchBlob: async (url) => new Blob([url]),
      shrink: async (blob) => (calls.push(await blob.text()), new Blob(["s"])),
      store: null,
      urlFor: () => "blob:x",
    });
    thumbs.get(A, 7200, 7200, () => undefined);
    await settle();
    expect(thumbs.get(A, 7200, 7200, () => undefined)).toBe("blob:x");
    expect(calls).toEqual([A]);
  });
});

describe("the lists that show pictures", () => {
  it("never draw a scene's thumbnail from its whole map", async () => {
    const panel = await source("src/client/ui/ScenesPanel.tsx");
    expect(panel).not.toContain("backgroundImage: s.mapAssetId ? `url(${fileUrl(");
    expect(panel).toContain("<SceneThumb");
  });

  it("show a small picture wherever they list pictures that may be maps", async () => {
    for (const file of ["src/client/ui/ScenesPanel.tsx", "src/client/ui/LibraryPanel.tsx"]) {
      const text = await source(file);
      expect(text, file).not.toMatch(/<img src=\{fileUrl\(room\.roomId, a\.id\)\}/);
      expect(text, file).toContain("<Thumb ");
    }
  });
});
