// How an installed copy learns of a newer version and fetches it (local-server/update.mjs), and
// how one is published for it to find (local-server/release.mjs). What a copy will and won't
// believe is the point of all of it: nothing unsigned, nothing older, nothing but the bytes the
// signed feed names.
import { afterAll, describe, expect, it } from "vitest";

interface Release {
  version: string;
  build: string;
  released: number;
  notes: string[];
  file: { path: string; size: number; sha256: string } | null;
}
interface Source {
  feed: string;
  key: string;
}
interface Installed {
  name: string;
  version: string;
  build: string;
  released: number;
}
type Fetch = (url: string, init?: Record<string, unknown>) => Promise<Response>;
interface Update {
  READY: number;
  READY_FILE: string;
  FEED_FORMAT: number;
  systemName(platform?: string, arch?: string): string | null;
  allowedAddress(address: string): boolean;
  readSource(programDir: string): Source | null;
  readInstalled(programDir: string): Installed | null;
  verifyFeed(text: string, key: string): Record<string, unknown>;
  readRelease(feed: unknown, o: { name: string; system: string }): Release;
  isNewer(release: { version: string; build: string; released: number }, installed: Installed): boolean;
  versionLabel(v: { version: string; build: string }): string;
  checkForUpdate(o: { source: Source; installed: Installed; system?: string | null; fetch?: Fetch; wait?: number }): Promise<Release | null>;
  fileAddress(source: Source, release: Release): string;
  fetchInstaller(o: { source: Source; release: Release; folder: string; fetch?: Fetch; progress?: (done: number, total: number) => void }): Promise<string>;
  clearDownloads(folder: string): void;
  handOver(programDir: string, installer: string): void;
}
interface Publish {
  makeKeys(): { publicKey: string; privatePem: string };
  publicOf(privatePem: string): string;
  signFeed(feed: unknown, privatePem: string): string;
  feedFor(o: { name: string; build: { version: string; build: string; released: number }; notes: string[]; files: Record<string, unknown> }): Record<string, unknown>;
}

const update = (await import(/* @vite-ignore */ "../local-server/" + "update.mjs")) as Update;
const publish = (await import(/* @vite-ignore */ "../local-server/" + "release.mjs")) as Publish;
const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as {
  mkdtempSync(prefix: string): string;
  writeFileSync(path: string, data: string | Uint8Array): void;
  readFileSync(path: string | URL, encoding?: "utf8"): string & Uint8Array;
  existsSync(path: string): boolean;
  readdirSync(path: string): string[];
  rmSync(path: string, o: { recursive: boolean; force: boolean }): void;
};
const os = (await import(/* @vite-ignore */ "node:" + "os")) as { tmpdir(): string };
const path = (await import(/* @vite-ignore */ "node:" + "path")) as { join(...parts: string[]): string };
const { createHash } = (await import(/* @vite-ignore */ "node:" + "crypto")) as { createHash(kind: string): { update(b: Uint8Array): { digest(as: "hex"): string } } };

const made: string[] = [];
afterAll(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});
const folder = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tabletop-update-"));
  made.push(dir);
  return dir;
};

const keys = publish.makeKeys();
const others = publish.makeKeys();
const SOURCE: Source = { feed: "https://files.example.test/stable/latest.json", key: keys.publicKey };
const INSTALLED: Installed = { name: "Tabletop", version: "2026.12.12", build: "0af32c9", released: 1_000_000 };
const BYTES = new TextEncoder().encode("the installer, as it should be");
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const windows = { path: "2026.12.20-abc1234/Tabletop-Setup-2026.12.20.exe", size: BYTES.length, sha256: sha(BYTES) };
const linux = { path: "2026.12.20-abc1234/Tabletop-Setup-2026.12.20-linux-x64.sh", size: 7, sha256: "a".repeat(64) };
const feed = (over: Record<string, unknown> = {}) =>
  ({ ...publish.feedFor({ name: "Tabletop", build: { version: "2026.12.20", build: "abc1234", released: 2_000_000 }, notes: ["Dungeon is beside the app."], files: { "windows-x64": windows, "linux-x64": linux } }), ...over });
const signed = (f: unknown = feed(), pem = keys.privatePem) => publish.signFeed(f, pem);
/** A stand-in for the web: what each address answers. */
const web = (pages: Record<string, { status?: number; body?: string | Uint8Array } | Error>, asked: string[] = []): Fetch => async (url) => {
  asked.push(url);
  const page = pages[url];
  if (page instanceof Error) throw page;
  if (!page) return new Response("no such thing", { status: 404 });
  return new Response((page.body ?? "") as BodyInit, { status: page.status ?? 200 });
};

describe("a feed", () => {
  it("is believed only with the publisher's signature over exactly what it says", () => {
    const text = signed();
    expect(update.verifyFeed(text, keys.publicKey)).toEqual(feed());
    // Another key's, however well made.
    expect(() => update.verifyFeed(signed(feed(), others.privatePem), keys.publicKey)).toThrow(/isn't signed by the key this copy was built with/);
    expect(() => update.verifyFeed(text, others.publicKey)).toThrow(/isn't signed by the key/);
    // One letter of it changed after signing.
    const outer = JSON.parse(text) as { feed: string; signature: string };
    expect(() => update.verifyFeed(JSON.stringify({ ...outer, feed: outer.feed.replace("2026.12.20", "2026.12.21") }), keys.publicKey)).toThrow(/isn't signed by the key/);
    expect(() => update.verifyFeed(JSON.stringify({ ...outer, feed: outer.feed + " " }), keys.publicKey)).toThrow(/isn't signed by the key/);
    // No signature, a signature that's nothing, and things that aren't feeds at all.
    expect(() => update.verifyFeed(JSON.stringify({ feed: outer.feed }), keys.publicKey)).toThrow(/isn't a feed/);
    expect(() => update.verifyFeed(JSON.stringify({ ...outer, signature: "" }), keys.publicKey)).toThrow(/isn't signed by the key/);
    expect(() => update.verifyFeed(JSON.stringify({ ...outer, signature: "not base64 at all!" }), keys.publicKey)).toThrow(/isn't signed by the key/);
    for (const odd of ["", "<html>Not found</html>", "null", "[]", JSON.stringify(feed())]) expect(() => update.verifyFeed(odd, keys.publicKey), odd.slice(0, 20)).toThrow(/isn't a feed/);
    // A key that isn't one.
    expect(() => update.verifyFeed(text, "not a key")).toThrow(/isn't signed by the key/);
  });

  it("is signed by the private half of the key copies carry", () => {
    expect(publish.publicOf(keys.privatePem)).toBe(keys.publicKey);
    expect(publish.publicOf(others.privatePem)).not.toBe(keys.publicKey);
    expect(keys.publicKey).toMatch(/^[A-Za-z0-9+/]{40,}=*$/);
    expect(keys.privatePem).toMatch(/^-----BEGIN PRIVATE KEY-----/);
  });

  it("says what the newest version is, and names this system's installer beside itself", () => {
    expect(update.readRelease(feed(), { name: "Tabletop", system: "windows-x64" })).toEqual({ version: "2026.12.20", build: "abc1234", released: 2_000_000, notes: ["Dungeon is beside the app."], file: windows });
    expect(update.readRelease(feed(), { name: "Tabletop", system: "linux-x64" }).file).toEqual(linux);
    // No installer for this system in it: nothing to offer, which isn't a fault.
    expect(update.readRelease(feed({ files: { "linux-x64": linux } }), { name: "Tabletop", system: "windows-x64" }).file).toBeNull();
    // For another program, of a kind not known, or without its essentials.
    expect(() => update.readRelease(feed(), { name: "TabletopCheck", system: "windows-x64" })).toThrow(/is for Tabletop, not TabletopCheck/);
    expect(() => update.readRelease(feed({ format: 2 }), { name: "Tabletop", system: "windows-x64" })).toThrow(/of a kind this version doesn't read/);
    expect(() => update.readRelease(feed({ version: "" }), { name: "Tabletop", system: "windows-x64" })).toThrow(/names no version/);
    expect(() => update.readRelease(feed({ released: "yesterday" }), { name: "Tabletop", system: "windows-x64" })).toThrow(/doesn't say when/);
    expect(() => update.readRelease(null, { name: "Tabletop", system: "windows-x64" })).toThrow(/is empty/);
  });

  it("can only name a file beside itself that is this system's installer, with its size and checksum", () => {
    const withFile = (file: unknown) => () => update.readRelease(feed({ files: { "windows-x64": file } }), { name: "Tabletop", system: "windows-x64" });
    for (const place of ["https://elsewhere.example.test/x.exe", "//elsewhere.example.test/x.exe", "/x.exe", "../x.exe", "a/../../x.exe", "a/./x.exe", "a\\x.exe", "x.exe?y", "x .exe", ".hidden.exe", "x.sh", "x.msi", "x"]) {
      expect(withFile({ ...windows, path: place }), place).toThrow(/names a file that isn't an installer for this system/);
    }
    expect(() => update.readRelease(feed({ files: { "linux-x64": { ...linux, path: "x.exe" } } }), { name: "Tabletop", system: "linux-x64" })).toThrow(/isn't an installer for this system/);
    for (const size of [0, -1, 1.5, "100", 700 * 1024 * 1024]) expect(withFile({ ...windows, size }), String(size)).toThrow(/impossible size/);
    for (const sum of ["", "abc", "A".repeat(64), "g".repeat(64), 7]) expect(withFile({ ...windows, sha256: sum }), String(sum)).toThrow(/no checksum/);
    expect(update.fileAddress(SOURCE, update.readRelease(feed(), { name: "Tabletop", system: "windows-x64" }))).toBe("https://files.example.test/stable/2026.12.20-abc1234/Tabletop-Setup-2026.12.20.exe");
  });

  it("is newer only if it was made later, and isn't this very build", () => {
    const r = { version: "2026.12.20", build: "abc1234", released: 2_000_000 };
    expect(update.isNewer(r, INSTALLED)).toBe(true);
    expect(update.isNewer({ ...r, released: 1_000_000 }, INSTALLED)).toBe(false);
    expect(update.isNewer({ ...r, released: 999_999 }, INSTALLED)).toBe(false);
    expect(update.isNewer({ version: "2026.12.12", build: "0af32c9", released: 2_000_000 }, INSTALLED)).toBe(false);
    // A copy from before copies knew when they were made takes anything published.
    expect(update.isNewer(r, { ...INSTALLED, released: 0 })).toBe(true);
    expect(update.versionLabel(r)).toBe("2026.12.20 (abc1234)");
    expect(update.versionLabel({ version: "2026.12.20", build: "" })).toBe("2026.12.20");
  });
});

describe("asking whether there's a newer version", () => {
  it("offers one that's signed, newer, and has an installer for this system", async () => {
    const asked: string[] = [];
    const release = await update.checkForUpdate({ source: SOURCE, installed: INSTALLED, system: "windows-x64", fetch: web({ [SOURCE.feed]: { body: signed() } }, asked) });
    expect(release?.version).toBe("2026.12.20");
    expect(release?.file).toEqual(windows);
    // One plain request, and it says nothing about who's asking.
    expect(asked).toEqual([SOURCE.feed]);
  });

  it("offers nothing when this copy is the newest, or there's nothing for this system", async () => {
    const ask = (f: unknown, installed = INSTALLED, system: string | null = "windows-x64") => update.checkForUpdate({ source: SOURCE, installed, system, fetch: web({ [SOURCE.feed]: { body: signed(f) } }) });
    expect(await ask(feed({ released: 1_000_000 }))).toBeNull();
    expect(await ask(feed({ released: 500 }))).toBeNull();
    expect(await ask(feed({ files: { "linux-x64": linux } }))).toBeNull();
    // A system there's no installer for never asks at all.
    const asked: string[] = [];
    expect(await update.checkForUpdate({ source: SOURCE, installed: INSTALLED, system: null, fetch: web({}, asked) })).toBeNull();
    expect(asked).toEqual([]);
    expect(update.systemName("win32", "x64")).toBe("windows-x64");
    expect(update.systemName("linux", "x64")).toBe("linux-x64");
    for (const [p, a] of [["darwin", "arm64"], ["linux", "arm64"], ["win32", "ia32"], ["freebsd", "x64"]]) expect(update.systemName(p, a), `${p} ${a}`).toBeNull();
  });

  it("says why when the answer can't be had or can't be believed, and offers nothing", async () => {
    const ask = (pages: Parameters<typeof web>[0], source = SOURCE) => update.checkForUpdate({ source, installed: INSTALLED, system: "windows-x64", fetch: web(pages) });
    await expect(ask({ [SOURCE.feed]: Object.assign(new Error("fetch failed"), { cause: { code: "ENOTFOUND" } }) })).rejects.toThrow(/Couldn't reach the update address \(ENOTFOUND\)/);
    await expect(ask({})).rejects.toThrow(/answered 404/);
    await expect(ask({ [SOURCE.feed]: { body: signed(feed(), others.privatePem) } })).rejects.toThrow(/isn't signed by the key/);
    await expect(ask({ [SOURCE.feed]: { body: "<html>a sign-in page</html>" } })).rejects.toThrow(/isn't a feed/);
    await expect(ask({ [SOURCE.feed]: { body: "x".repeat(70 * 1024) } })).rejects.toThrow(/too big to be a feed/);
    await expect(ask({ [SOURCE.feed]: { body: signed(feed({ name: "Something else" })) } })).rejects.toThrow(/is for Something else/);
    // Only ever asked over HTTPS (or of this computer itself, which is how it's tried out).
    await expect(ask({}, { ...SOURCE, feed: "http://files.example.test/stable/latest.json" })).rejects.toThrow(/isn't one this version asks/);
    for (const ok of ["https://files.example.test/x.json", "http://127.0.0.1:8080/x.json", "http://localhost/x.json"]) expect(update.allowedAddress(ok), ok).toBe(true);
    for (const no of ["http://files.example.test/x.json", "http://192.168.1.20/x.json", "ftp://files.example.test/x", "file:///c:/x.json", "https://user:pw@files.example.test/x.json", "not an address", ""]) expect(update.allowedAddress(no), no).toBe(false);
  });
});

describe("fetching a newer version's installer", () => {
  const release = update.readRelease(feed(), { name: "Tabletop", system: "windows-x64" });
  const address = update.fileAddress(SOURCE, release);

  it("keeps it only if it's byte for byte what the signed feed names", async () => {
    const dir = folder();
    const seen: number[] = [];
    const at = await update.fetchInstaller({ source: SOURCE, release, folder: dir, fetch: web({ [address]: { body: BYTES } }), progress: (done, total) => seen.push(done / total) });
    expect(at).toBe(path.join(dir, "Tabletop-Setup-2026.12.20.exe"));
    expect(sha(fs.readFileSync(at))).toBe(windows.sha256);
    expect(seen[seen.length - 1]).toBe(1);
    expect(fs.readdirSync(dir)).toEqual(["Tabletop-Setup-2026.12.20.exe"]);
  });

  it("leaves nothing behind when what came isn't it", async () => {
    const dir = folder();
    const changed = new Uint8Array(BYTES);
    changed[3] ^= 1;
    const get = (body: Uint8Array | Error, status = 200) => update.fetchInstaller({ source: SOURCE, release, folder: dir, fetch: web({ [address]: body instanceof Error ? body : { body, status } }) });
    await expect(get(changed)).rejects.toThrow(/isn't the one the feed names \(its checksum is different\)/);
    await expect(get(BYTES.slice(0, 10))).rejects.toThrow(/stopped short/);
    await expect(get(new Uint8Array([...BYTES, 1, 2, 3]))).rejects.toThrow(/bigger than the feed says/);
    await expect(get(BYTES, 403)).rejects.toThrow(/answered 403/);
    await expect(get(Object.assign(new Error("fetch failed"), { cause: { code: "ECONNRESET" } }))).rejects.toThrow(/Couldn't reach the update's file \(ECONNRESET\)/);
    expect(fs.readdirSync(dir)).toEqual([]);
  });

  it("clears what an earlier try left, and nothing that isn't its own", async () => {
    const dir = folder();
    for (const name of ["Tabletop-Setup-2026.12.01.exe", "Tabletop-Setup-2026.12.01-linux-x64.sh", "half.exe.part", "notes.txt"]) fs.writeFileSync(path.join(dir, name), "x");
    await update.fetchInstaller({ source: SOURCE, release, folder: dir, fetch: web({ [address]: { body: BYTES } }) });
    expect(fs.readdirSync(dir).sort()).toEqual(["Tabletop-Setup-2026.12.20.exe", "notes.txt"]);
    update.clearDownloads(dir);
    expect(fs.readdirSync(dir)).toEqual(["notes.txt"]);
    update.clearDownloads(path.join(dir, "not there"));
  });

  it("is never fetched from anywhere but beside the feed", () => {
    const elsewhere = { ...release, file: { ...windows, path: "x.exe" } };
    expect(update.fileAddress({ ...SOURCE, feed: "https://files.example.test/a/b/latest.json" }, elsewhere)).toBe("https://files.example.test/a/b/x.exe");
    // A place that climbed out, had it got past the feed's own check, still goes nowhere else.
    expect(() => update.fileAddress(SOURCE, { ...release, file: { ...windows, path: "../../other/x.exe" } })).toThrow(/names a file somewhere else/);
    expect(() => update.fileAddress(SOURCE, { ...release, file: { ...windows, path: "https://elsewhere.example.test/x.exe" } })).toThrow(/names a file somewhere else/);
  });
});

describe("what a copy knows of itself", () => {
  it("is what it was built as, and where it was built to look", () => {
    const program = folder();
    // A checkout, or a copy built by someone with nowhere to publish: nothing, so it never asks.
    expect(update.readInstalled(program)).toBeNull();
    expect(update.readSource(program)).toBeNull();
    fs.writeFileSync(path.join(program, "installed.json"), JSON.stringify({ name: "Tabletop", version: "2026.12.12", build: "0af32c9", released: 1_000_000, dungeon: "30516e2" }));
    expect(update.readInstalled(program)).toEqual(INSTALLED);
    fs.writeFileSync(path.join(program, "installed.json"), JSON.stringify({ name: "Tabletop", version: "2026.11.14" }));
    expect(update.readInstalled(program)).toEqual({ name: "Tabletop", version: "2026.11.14", build: "", released: 0 });
    fs.writeFileSync(path.join(program, "update.json"), JSON.stringify(SOURCE));
    expect(update.readSource(program)).toEqual(SOURCE);
    // An address it wouldn't ask, or a key that isn't one: as good as none.
    for (const odd of [{ ...SOURCE, feed: "http://files.example.test/latest.json" }, { ...SOURCE, key: "not a key" }, { feed: SOURCE.feed }, { key: SOURCE.key }, "x"]) {
      fs.writeFileSync(path.join(program, "update.json"), JSON.stringify(odd));
      expect(update.readSource(program), JSON.stringify(odd).slice(0, 40)).toBeNull();
    }
    fs.writeFileSync(path.join(program, "update.json"), "{ not json");
    expect(update.readSource(program)).toBeNull();
  });

  it("hands a fetched installer to the script that started it", () => {
    const program = folder();
    update.handOver(program, "C:\\Users\\gm\\AppData\\Local\\Tabletop\\updates\\Tabletop-Setup-2026.12.20.exe");
    expect(fs.readFileSync(path.join(program, update.READY_FILE), "utf8")).toBe("C:\\Users\\gm\\AppData\\Local\\Tabletop\\updates\\Tabletop-Setup-2026.12.20.exe\n");
    expect(update.READY).toBe(75);
    // The start scripts look for the same file and the same code.
    for (const script of ["windows/launch.cmd", "linux/launch.sh"]) {
      const text = fs.readFileSync(new URL(`../local-server/${script}`, import.meta.url), "utf8");
      expect(text, script).toContain("update-ready.txt");
      expect(text, script).toMatch(/75/);
    }
  });

  it("is never written in the code: no address, no key", () => {
    for (const file of ["update.mjs", "release.mjs", "run.mjs", "package.mjs"]) {
      const text = fs.readFileSync(new URL(`../local-server/${file}`, import.meta.url), "utf8");
      expect(text.match(/https?:\/\/[^\s"'`)]+/g)?.filter((u) => !/^https:\/\/(files\.example\.com|…)/.test(u) && !/^http:\/\/(localhost|127\.0\.0\.1)/.test(u)) ?? [], file).toEqual([]);
      expect(text, file).not.toMatch(/BEGIN [A-Z ]*PRIVATE KEY/);
    }
  });
});
