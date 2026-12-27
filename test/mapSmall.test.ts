// A big map's smaller copy (src/shared/mapSmall.ts; kept by the server beside the map, made by a
// GM's page, shown by the board until someone zooms in). A map is held whole by every device
// that opens its scene: 7200 x 7200 is about 830 MB of browser memory at play, measured on
// 2026-12-26, and a tablet has far less to spare than the GM's computer that was running out.
import { describe, expect, it, vi } from "vitest";
import { SMALL_MAX_BYTES, SMALL_SIDE, isSmallCopyKey, smallMime, smallSize, wantsSmall } from "../src/shared/mapSmall";

vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
}));

const { readFile } = (await import("node:" + "fs/promises")) as { readFile(p: URL, e: string): Promise<string> };
const source = (path: string) => readFile(new URL(`../${path}`, import.meta.url), "utf8");

/** The start of a WebP of this size (the extended kind), padded out to `bytes`. */
function webp(width: number, height: number, bytes = 64): Uint8Array<ArrayBuffer> {
  const b = new Uint8Array(bytes);
  b.set([0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50, 0x38, 0x58, 10, 0, 0, 0, 0, 0, 0, 0]);
  const w = width - 1, h = height - 1;
  b.set([w & 255, (w >> 8) & 255, (w >> 16) & 255, h & 255, (h >> 8) & 255, (h >> 16) & 255], 24);
  return b;
}
const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13, 0x49, 0x48, 0x44, 0x52, 0, 0, 16, 0, 0, 0, 16, 0, 8, 2, 0, 0, 0]);

describe("which maps get a smaller copy, and how small", () => {
  it("is every map longer than the smaller copy's own side", () => {
    expect(SMALL_SIDE).toBe(4096);
    expect(wantsSmall(7200, 7200)).toBe(true);
    expect(wantsSmall(10240, 10240)).toBe(true);
    expect(wantsSmall(4097, 100)).toBe(true);
    expect(wantsSmall(4096, 4096)).toBe(false);
    expect(wantsSmall(3000, 2000)).toBe(false);
  });

  it("keeps the map's shape, its longest side brought to 4096", () => {
    expect(smallSize(7200, 7200)).toEqual({ width: 4096, height: 4096 });
    expect(smallSize(6600, 10120)).toEqual({ width: 2671, height: 4096 });
    expect(smallSize(9360, 4320)).toEqual({ width: 4096, height: 1890 });
  });

  it("is told from a map by its name on the server, and is a WebP or a JPEG", () => {
    expect(isSmallCopyKey("rooms/RoomAAAAAAA1/abcdef.small")).toBe(true);
    expect(isSmallCopyKey("rooms/RoomAAAAAAA1/abcdef")).toBe(false);
    expect(smallMime(webp(4096, 4096))).toBe("image/webp");
    expect(smallMime(new Uint8Array([0xff, 0xd8, 0xff, 0xe0]))).toBe("image/jpeg");
    expect(smallMime(png)).toBeNull();
  });
});

describe("the server, keeping a map's smaller copy", () => {
  const ROOM = "RoomAAAAAAA1";
  const MAP = "mapmapmapmapmap1";
  async function world() {
    const files = new Map<string, { body: Uint8Array; type: string }>();
    const env = {
      GM_PASSWORD: `local-test-${crypto.randomUUID()}`,
      DIRECTORY: { getByName: () => ({ sessionSecret: async () => "s".repeat(64) }) },
      ASSETS: { fetch: async () => new Response("page") },
      FILES: {
        head: async (key: string) => (files.has(key) ? { key } : null),
        get: async (key: string) => {
          const f = files.get(key);
          return f ? { body: f.body, httpEtag: '"e"', writeHttpMetadata: (h: Headers) => h.set("Content-Type", f.type) } : null;
        },
        put: async (key: string, body: ArrayBuffer, o: { httpMetadata: { contentType: string } }) => void files.set(key, { body: new Uint8Array(body), type: o.httpMetadata.contentType }),
        delete: async (key: string) => void files.delete(key),
      },
    };
    files.set(`rooms/${ROOM}/${MAP}`, { body: new Uint8Array([1, 2, 3]), type: "image/webp" });
    const worker = ((await import(/* @vite-ignore */ "../src/worker/" + "index")) as { default: { fetch(r: Request, env: unknown): Promise<Response> } }).default;
    const auth = (await import(/* @vite-ignore */ "../src/worker/" + "auth")) as { sessionValue(env: unknown, who: { kind: "password" }, seconds: number): Promise<string> };
    const gm = `tt_gm=${await auth.sessionValue(env, { kind: "password" }, 3600)}`;
    const ask = (method: string, asset: string, o: { cookie?: string; body?: Uint8Array<ArrayBuffer>; small?: boolean } = {}) =>
      worker.fetch(new Request(`https://table.example.com/api/files/${ROOM}/${asset}${o.small === false ? "" : "?small=1"}`, { method, headers: o.cookie ? { Cookie: o.cookie } : {}, body: o.body }), env);
    return { files, ask, gm };
  }

  it("has none until a GM's page sends one, and then serves it to anyone with the room", async () => {
    const { files, ask, gm } = await world();
    expect((await ask("GET", MAP)).status).toBe(404);
    const put = await ask("PUT", MAP, { cookie: gm, body: webp(4096, 4096) });
    expect(put.status).toBe(201);
    expect(files.has(`rooms/${ROOM}/${MAP}.small`)).toBe(true);
    const got = await ask("GET", MAP);
    expect(got.status).toBe(200);
    expect(got.headers.get("Content-Type")).toBe("image/webp");
    expect(got.headers.get("Cache-Control")).toContain("immutable");
    expect(new Uint8Array(await got.arrayBuffer())).toEqual(webp(4096, 4096));
    // The map itself is as it was.
    const whole = await ask("GET", MAP, { small: false });
    expect(new Uint8Array(await whole.arrayBuffer())).toEqual(new Uint8Array([1, 2, 3]));
  });

  it("takes one from the GM only", async () => {
    const { files, ask } = await world();
    expect((await ask("PUT", MAP, { body: webp(4096, 4096) })).status).toBe(401);
    expect(files.has(`rooms/${ROOM}/${MAP}.small`)).toBe(false);
  });

  it("takes one only for a map it has, once, and only a picture that could be one", async () => {
    const { files, ask, gm } = await world();
    expect((await ask("PUT", "nosuchmapnosuch1", { cookie: gm, body: webp(4096, 4096) })).status).toBe(404);
    expect((await ask("PUT", MAP, { cookie: gm, body: png })).status).toBe(415);
    expect((await ask("PUT", MAP, { cookie: gm, body: webp(4097, 4096) })).status).toBe(400);
    expect((await ask("PUT", MAP, { cookie: gm, body: webp(4096, 4096, SMALL_MAX_BYTES + 1) })).status).toBe(413);
    expect((await ask("PUT", MAP, { cookie: gm, body: new Uint8Array(0) })).status).toBe(400);
    expect(files.size).toBe(1);
    expect((await ask("PUT", MAP, { cookie: gm, body: webp(4096, 2048) })).status).toBe(201);
    // A second one is not put in the first's place: a page elsewhere may be showing it, kept for good.
    expect((await ask("PUT", MAP, { cookie: gm, body: webp(1024, 1024) })).status).toBe(200);
    expect(files.get(`rooms/${ROOM}/${MAP}.small`)!.body).toEqual(webp(4096, 2048));
  });

  it("deletes it with its map, and leaves it out of backups: it can be made again", async () => {
    const room = await source("src/worker/room.ts");
    expect(room).toContain("await this.env.FILES.delete([fileKey(this.info!.id, asset.id), smallFileKey(this.info!.id, asset.id)]);");
    const backup = await source("src/worker/backupJob.ts");
    expect(backup).toContain("if (isSmallCopyKey(object.key)) {");
  });
});
