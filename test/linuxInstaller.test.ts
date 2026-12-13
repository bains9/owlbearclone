// The Linux installer (local-server/linux.mjs and local-server/linux/): how the folder is
// packed, that what's fetched is checked before it's used, and what the scripts touch. The
// installer itself is checked by building it and installing it on Linux:
// `npm run installer:linux`.
import { describe, expect, it } from "vitest";

interface File {
  name: string;
  data: Uint8Array;
  run?: boolean;
}
interface Linux {
  LINUX_RUNTIME: string;
  tar(files: File[], time?: number): Uint8Array;
  untar(bytes: Uint8Array, want: (name: string) => boolean): Map<string, Uint8Array>;
  matches(bytes: Uint8Array, checksum: string): boolean;
  nodeForLinux(version?: string): { file: string; url: string; sums: string };
  listedSum(sums: string, file: string): string;
  runtimeForLinux(lock: unknown, installed?: string): { file: string; url: string; checksum: string; version: string };
  shellText(text: string, what: string): string;
  selfExtracting(files: File[], script: (more: Record<string, string>) => string, time?: number): Uint8Array;
}
interface Packager {
  fill(text: string, values: Record<string, string>): string;
  linuxValues(build: { version: string; build: string; label: string }): Record<string, string>;
  isLinuxProgram(name: string): boolean;
}
type Bytes = Uint8Array & { toString(encoding?: string, from?: number, to?: number): string; indexOf(what: string): number };

const linux = (await import(/* @vite-ignore */ "../local-server/" + "linux.mjs")) as Linux;
const packager = (await import(/* @vite-ignore */ "../local-server/" + "package.mjs")) as Packager;
const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as { readFileSync(path: URL, encoding: "utf8"): string };
const zlib = (await import(/* @vite-ignore */ "node:" + "zlib")) as { gunzipSync(b: Uint8Array): Uint8Array };
const { createHash } = (await import(/* @vite-ignore */ "node:" + "crypto")) as { createHash(kind: string): { update(b: Uint8Array): { digest(as: string): string } } };
const { Buffer } = (await import(/* @vite-ignore */ "node:" + "buffer")) as { Buffer: { from(text: string, encoding?: string): Bytes } };

const read = (file: string) => fs.readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
const build = { version: "2026.12.12", build: "ce618e4", label: "2026.12.12 (ce618e4)" };
const script = (file: string, more: Record<string, string> = {}) => linux.shellText(packager.fill(read(`local-server/linux/${file}`), { ...packager.linuxValues(build), ...more }), file);
const SETUP = { SUM: "0".repeat(64), BYTES: "1" };

describe("packing the folder", () => {
  it("gives back what went in, whatever a file's size or the length of its path", () => {
    const deep = `node_modules/${"a-long-folder-name/".repeat(6)}index.js`;
    expect(deep.length).toBeGreaterThan(100);
    const files = [
      { name: "node", data: Buffer.from("x".repeat(512)), run: true },
      { name: "empty.txt", data: Buffer.from("") },
      { name: "dist/client/page.html", data: Buffer.from("<p>café</p>") },
      { name: deep, data: Buffer.from("y".repeat(1025)) },
    ];
    const packed = linux.tar(files, 1_700_000_000);
    expect(packed.length % 512).toBe(0);
    const back = linux.untar(packed, () => true);
    expect([...back.keys()]).toEqual(files.map((f) => f.name));
    for (const f of files) expect(Buffer.from("").toString.call(back.get(f.name)!, "utf8"), f.name).toBe(f.data.toString("utf8"));
    expect([...linux.untar(packed, (n) => n === "node").keys()]).toEqual(["node"]);
    expect(() => linux.tar([{ name: "z".repeat(300), data: Buffer.from("") }])).toThrow(/Too long a path/);
    expect(() => linux.untar(packed.subarray(0, 700), () => true)).toThrow(/stops part way/);
  });

  it("marks the programs as programs, and nothing else", () => {
    const packed = linux.tar([{ name: "node", data: Buffer.from("a"), run: true }, { name: "README.txt", data: Buffer.from("b") }]) as Bytes;
    expect(packed.toString("latin1", 100, 107)).toBe("0000755");
    expect(packed.toString("latin1", 1024 + 100, 1024 + 107)).toBe("0000644");
    for (const yes of ["node", "tabletop", "uninstall.sh", "node_modules/@cloudflare/workerd-linux-64/bin/workerd"]) expect(packager.isLinuxProgram(yes), yes).toBe(true);
    for (const no of ["README.txt", "tabletop.svg", "local-server/run.mjs", "dist/tabletop/index.js", "node_modules/workerd/bin/workerd"]) expect(packager.isLinuxProgram(no), no).toBe(false);
  });

  it("puts it after the script's last line, with its size and checksum in the script", () => {
    const made = linux.selfExtracting([{ name: "node", data: Buffer.from("hello"), run: true }], (more) => script("setup.sh", more)) as Bytes;
    const text = made.toString("latin1");
    const bytes = Number(/^BYTES='(\d+)'$/m.exec(text)![1]);
    const packed = made.subarray(made.length - bytes);
    expect(text.slice(0, made.length - bytes).endsWith("\nexit 0\n")).toBe(true);
    expect(createHash("sha256").update(packed).digest("hex")).toBe(/^SUM='([0-9a-f]{64})'$/m.exec(text)![1]);
    expect([...linux.untar(zlib.gunzipSync(packed), () => true).keys()]).toEqual(["node"]);
    expect(() => linux.selfExtracting([], () => "echo hi\n")).toThrow(/must end with exit 0/);
  });
});

describe("what's fetched for it", () => {
  it("is checked against a checksum before it's used", () => {
    const hello = Buffer.from("hello");
    expect(linux.matches(hello, "sha256-2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824")).toBe(true);
    expect(linux.matches(Buffer.from("hellO"), "sha256-2cf24dba5fb0a30e26e83b2ac5b9e29e1b161e5c1fa7425e73043362938b9824")).toBe(false);
    expect(linux.matches(hello, `sha512-${createHash("sha512").update(hello).digest("base64")}`)).toBe(true);
    expect(() => linux.matches(hello, "md5-x")).toThrow(/Not a checksum/);
    expect(read("local-server/linux.mjs")).toContain("if (!matches(bytes, checksum)) throw");
  });

  it("is Node from nodejs.org, by the checksum it lists", () => {
    const node = linux.nodeForLinux("v24.18.0");
    expect(node).toEqual({ file: "node-v24.18.0-linux-x64.tar.gz", url: "https://nodejs.org/dist/v24.18.0/node-v24.18.0-linux-x64.tar.gz", sums: "https://nodejs.org/dist/v24.18.0/SHASUMS256.txt" });
    expect(() => linux.nodeForLinux("v25.0.0-nightly2026")).toThrow(/Not a released version/);
    const sums = `${"a".repeat(64)}  node-v24.18.0-linux-arm64.tar.gz\n${"b".repeat(64)}  ${node.file}\n`;
    expect(linux.listedSum(sums, node.file)).toBe(`sha256-${"b".repeat(64)}`);
    expect(() => linux.listedSum(sums, "node-v1-linux-x64.tar.gz")).toThrow(/doesn't have/);
  });

  it("is the runtime package-lock.json settled on, the same version as here", () => {
    const lock = JSON.parse(read("package-lock.json")) as { packages: Record<string, { version: string }> };
    const runtime = linux.runtimeForLinux(lock);
    expect(runtime.url).toMatch(/^https:\/\/registry\.npmjs\.org\/@cloudflare\/workerd-linux-64\//);
    expect(runtime.checksum).toMatch(/^sha512-/);
    expect(runtime.version).toBe(lock.packages["node_modules/workerd"].version);
    expect(() => linux.runtimeForLinux(lock, "1.0.0")).toThrow(/Run npm ci first/);
    expect(() => linux.runtimeForLinux({ packages: {} })).toThrow(/doesn't say where/);
  });

  it("is the one for the runtime that's packed, when the build tools keep another of their own", () => {
    const entry = (version: string) => ({ version, resolved: `https://registry.npmjs.org/@cloudflare/workerd-linux-64/-/workerd-linux-64-${version}.tgz`, integrity: `sha512-${version}` });
    const lock = { packages: { "node_modules/@cloudflare/workerd-linux-64": entry("1.1.0"), "node_modules/miniflare/node_modules/@cloudflare/workerd-linux-64": entry("1.2.0"), "node_modules/other-workerd-linux-64": entry("9.9.9") } };
    expect(linux.runtimeForLinux(lock, "1.2.0")).toEqual({ file: "workerd-linux-64-1.2.0.tgz", url: entry("1.2.0").resolved, checksum: "sha512-1.2.0", version: "1.2.0" });
    expect(linux.runtimeForLinux(lock, "1.1.0").version).toBe("1.1.0");
    expect(linux.runtimeForLinux(lock).version).toBe("1.1.0");
    expect(() => linux.runtimeForLinux(lock, "1.3.0")).toThrow(/is 1\.3\.0, and package-lock\.json has 1\.1\.0 and 1\.2\.0 for Linux/);
    expect(() => linux.runtimeForLinux({ packages: { "node_modules/@cloudflare/workerd-linux-64": { version: "1.1.0", resolved: "https://elsewhere.example.test/x.tgz", integrity: "sha512-x" } } }, "1.1.0")).toThrow(/doesn't say where/);
  });
});

describe("the Linux scripts", () => {
  it("are filled in completely, in plain ASCII with Linux line endings, whatever this checkout has", () => {
    for (const [file, more] of [["setup.sh", SETUP], ["uninstall.sh", {}], ["launch.sh", {}]] as const) {
      const out = script(file, more);
      expect(out, file).not.toMatch(/__[A-Z]+__|\r/);
      expect(out.startsWith("#!/bin/sh\n"), file).toBe(true);
    }
    expect(linux.shellText("a\r\nb\n", "x.sh")).toBe("a\nb\n");
    expect(() => linux.shellText("a name: __NOPE__", "x.sh")).toThrow(/x\.sh still has __NOPE__/);
    expect(() => linux.shellText("Installing…", "x.sh")).toThrow(/plain ASCII/);
  });

  it("install for one person, with no sudo, and check the download before changing anything", () => {
    const setup = script("setup.sh", SETUP);
    expect(setup).toContain('dir="$HOME/.local/lib/$COMMAND"');
    expect(setup).toContain('[ -z "${SUDO_USER:-}" ] || fail');
    expect(setup).not.toMatch(/^\s*sudo |\/usr\/|\/opt\/|\/etc\//m);
    expect(setup.indexOf('= "$SUM" ]')).toBeGreaterThan(0);
    expect(setup.indexOf('= "$SUM" ]')).toBeLessThan(setup.indexOf("mkdir -p"));
    // Unpacked beside where it goes and swapped in, and only ever over an earlier copy of this.
    expect(setup).toContain('fresh="$dir.new"');
    expect(setup).toContain('[ ! -f "$dir/installed.json" ]');
  });

  it("put in an update the launcher fetched: the script read whole, the older copy kept until the new one is in", () => {
    const launch = script("launch.sh");
    // One pair of braces round all of it: the shell reads to the closing one before running any, and an update replaces this file meanwhile.
    const body = launch.split("\n").filter((l) => l !== "" && !l.startsWith("#"));
    expect(body[0]).toBe("{");
    expect(body[body.length - 1]).toBe("}");
    expect(launch).toContain('if [ "$code" -eq 75 ] && [ -f "$here/update-ready.txt" ]; then');
    expect(launch).toContain('sh "$installer" --update ||');
    expect(launch).toContain("TABLETOP_UPDATED='2026.12.12 ce618e4'");
    expect(launch).toContain('exec "$here/tabletop" "$@"');

    const setup = script("setup.sh", SETUP);
    expect(setup).toContain("--update)\n      ask=\n      update=yes");
    // Patient with the copy that's stopping to make way, and only for an update.
    expect(setup).toContain('while running && [ "$tries" -lt 30 ]; do');
    expect(setup.indexOf('if [ -n "$update" ]; then')).toBeLessThan(setup.indexOf("if running; then fail"));
    // Set aside, swapped, and put back if the new one never arrives.
    expect(setup).toContain('aside="$dir.old"');
    expect(setup.indexOf('mv "$dir" "$aside"')).toBeLessThan(setup.indexOf('if ! mv "$fresh" "$dir"; then'));
    expect(setup).toContain('if [ -e "$aside" ] && [ ! -e "$dir" ]; then mv "$aside" "$dir"; fi');
    // As an update it says it's in and stops there: the first-time words would be wrong, and the copy starts again by itself.
    expect(setup.indexOf('[ -z "$update" ] || exit 0')).toBeGreaterThan(setup.indexOf('say "$NAME $LABEL is installed."'));
    expect(setup.indexOf('[ -z "$update" ] || exit 0')).toBeLessThan(setup.indexOf("The first time, it asks you to choose"));
    expect([...setup.matchAll(/rm -rf (\S+)/g)].map((m) => m[1]).sort()).toEqual(['"$aside"', '"$aside"', '"$fresh"', '"$fresh"\'']);
  });

  it("remove only the folder the installer made, and leave the GM's rooms and settings", () => {
    const remove = script("uninstall.sh");
    expect(remove).toContain(`[ "$here" = "$(readlink -f "$HOME/.local/lib/$COMMAND")" ] || fail`);
    expect([...remove.matchAll(/rm -rf (.*)/g)].map((m) => m[1])).toEqual(['"$here"']);
    expect(remove).not.toMatch(/rm .*\$data/);
    expect(remove).toContain('data="$share/tabletop"');
    expect(script("setup.sh", SETUP)).toContain("$share/tabletop.");
  });
});
