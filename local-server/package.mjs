// Builds what a GM installs: a folder that runs Tabletop all by itself (the app, the local
// server, the runtime it runs on, and Node), and from that folder the installer.
//
//   node local-server/package.mjs windows          the Windows installer, into installers/
//   node local-server/package.mjs linux            the Linux one
//   node local-server/package.mjs windows --keep   and leave the staged folder to look at
//   node local-server/package.mjs list             what goes in, with sizes and licences
//   node local-server/package.mjs dungeon          only builds Dungeon beside this checkout's app
//                                                  (dist-dungeon/), for `npm run local`
//
// With either installer:
//   --dungeon <folder>   the Dungeon checkout to pack (the map maker, a project of its own).
//                        Without it, DUNGEON_DIR says where (set by hand or in local.jsonc);
//                        with neither, or with --no-dungeon, the app goes out alone.
//   --as <Name>          under another name, to try an installer beside a real copy.
//
// What goes in is the app as the code alone describes it: it's built with LOCAL_SETTINGS=none,
// so nothing of one table's own (its address, its settings) is in what other people install,
// and the build is checked for it before anything is packed. The staged folder is then run
// from outside this checkout and asked a question, so a missing piece shows here and not on
// someone else's computer.
//
// Both carry Cloudflare's tunnel program, cloudflared, for sharing a table over the internet
// (tunnel.mjs): one fixed version, fetched from Cloudflare's own releases the first time and
// kept in installers/downloads, and used only if its checksum is the one written in tunnel.mjs.
//
// Windows: the folder is zipped and carried inside a small installer program (windows/Setup.cs),
// compiled here with the C# compiler that comes with Windows. Nothing else is downloaded. The
// installer isn't signed, so Windows warns before running it; signing needs a certificate in
// someone's name.
//
// Linux: the folder is packed behind a shell script (linux/setup.sh) that unpacks it. It can be
// made on Windows too: Node for Linux and the runtime's Linux build are fetched for it and
// checked (linux.mjs). The staged folder can only be run on a Linux computer, so made anywhere
// else it isn't, and that's said.
//
// Dungeon is built from its own checkout as it is there (nothing in that checkout is touched),
// without the settings that say where one table's Dungeon is served.
//
// Updates: a copy looks for newer versions only if it's built with somewhere to look
// (update.mjs). That's the builder's own affair, so it comes from local.jsonc's "updates" and
// is never in the code; release.mjs publishes what these installers then find.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { chmodSync, cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { homedir, tmpdir, userInfo } from "node:os";
import { basename, dirname, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";
import { findPrivateWords } from "../scripts/private-words.mjs";
import { localEnv, parseJsonc, readLocal } from "../scripts/local.mjs";
import { LINUX_RUNTIME, folderFiles, kept, linuxPieces, selfExtracting, shellText } from "./linux.mjs";
import { DUNGEON_WORKER, portableConfig, portableDungeonConfig } from "./options.mjs";
import { PRODUCT, stamp } from "./product.mjs";
import { DATA_FOLDER } from "./settings.mjs";
import { CLOUDFLARED } from "./tunnel.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

/** The local server's own files that go in (beside this script). */
export const SERVER_FILES = ["run.mjs", "options.mjs", "private.mjs", "settings.mjs", "tunnel.mjs", "update.mjs"];

/** Where Dungeon goes in the folder, beside the app's dist/ (the launcher looks for it there). */
export const DUNGEON_FOLDER = "dist-dungeon";

/**
 * Packages the runtime lists but the app never reaches: sharp (and the image library it
 * carries) is only for Cloudflare's Images binding, which the app doesn't use. Leaving it out
 * saves a tenth of the size; the staged folder is run before it's packed, which is the proof.
 */
export const NOT_NEEDED = ["sharp"];

/** What a package's files don't need to run: maps, type files and its own notes (licences stay). */
const SKIP_FILE = /\.(map|d\.ts|d\.mts|d\.cts|md|markdown)$/i;
const KEEP_FILE = /^(licen[cs]e|notice|copying|third.?party)/i;

// ------------------------------------------------------------------ what the runtime needs

/**
 * Every package `start` needs to run, as it's installed under `nodeModules`: the package and
 * whatever its dependencies and optional dependencies lead to, each found the way Node finds
 * it (in the package's own node_modules, then each folder above). An optional one that isn't
 * installed (another system's build) is skipped. Sorted by where it is.
 */
export function closure(nodeModules, start, omit = []) {
  const top = resolve(nodeModules);
  const seen = new Map();
  const find = (from, name) => {
    for (let dir = from; ; dir = dirname(dir)) {
      const at = join(dir, "node_modules", name);
      if (existsSync(join(at, "package.json"))) return at;
      if (dir.length <= dirname(top).length || dirname(dir) === dir) return null;
    }
  };
  const walk = (dir) => {
    if (seen.has(dir)) return;
    const pkg = JSON.parse(readFileSync(join(dir, "package.json"), "utf8"));
    seen.set(dir, { dir, rel: relative(top, dir).split(sep).join("/"), name: pkg.name, version: pkg.version, license: typeof pkg.license === "string" ? pkg.license : (pkg.license?.type ?? "see its files") });
    for (const name of Object.keys({ ...pkg.dependencies, ...pkg.optionalDependencies })) {
      if (omit.includes(name)) continue;
      const at = find(dir, name);
      if (at) walk(at);
      else if (pkg.dependencies?.[name]) throw new Error(`${pkg.name} needs ${name}, which isn't installed under ${top}. Run npm ci first.`);
    }
  };
  const first = join(top, start);
  if (!existsSync(join(first, "package.json"))) throw new Error(`${start} isn't installed under ${top}. Run npm ci first.`);
  walk(first);
  return [...seen.values()].sort((a, b) => (a.rel < b.rel ? -1 : 1));
}

function sizeOf(dir) {
  let n = 0;
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    const p = join(dir, e.name);
    n += e.isDirectory() ? sizeOf(p) : statSync(p).size;
  }
  return n;
}

/** Copies one package's own files (not the packages nested inside it: each of those is copied as itself). */
function copyPackage(from, to) {
  cpSync(from, to, {
    recursive: true,
    filter: (src) => {
      const rel = relative(from, src);
      if (rel === "") return true;
      if (rel.split(sep)[0] === "node_modules") return false;
      const name = basename(src);
      return KEEP_FILE.test(name) || !SKIP_FILE.test(name);
    },
  });
}

// ------------------------------------------------------------------ the app, as the code alone describes it

/**
 * Why a built app (its tabletop/wrangler.json) isn't fit to hand to other people: anything of
 * one table's own that got into it. Empty when it's the app as the code alone describes it.
 */
export function plainBuildProblems(cfg) {
  const problems = [];
  if (Array.isArray(cfg.routes) && cfg.routes.length) problems.push(`it names where a table is served (${cfg.routes.map((r) => (typeof r === "string" ? r : r?.pattern)).join(", ")})`);
  if (cfg.route) problems.push("it names where a table is served");
  const vars = Object.keys(cfg.vars ?? {});
  if (vars.length) problems.push(`it carries a table's own settings (${vars.join(", ")})`);
  if (cfg.workers_dev === false) problems.push("it's set up for a table's own address");
  if (cfg.account_id) problems.push("it names a Cloudflare account");
  return problems;
}

function run(command, args, options = {}) {
  const done = spawnSync(command, args, { stdio: ["ignore", "pipe", "pipe"], encoding: "utf8", ...options });
  if (done.status !== 0) throw new Error(`"${basename(command)}" failed:\n${done.stdout ?? ""}${done.stderr ?? ""}`);
  return done.stdout ?? "";
}

/** Builds the app with no table's settings laid over it, and checks that none got in. */
export function buildPlain() {
  console.log("Building the app as the code alone describes it…");
  const done = spawnSync("npm run build", { cwd: ROOT, stdio: ["ignore", "pipe", "pipe"], shell: true, env: { ...process.env, LOCAL_SETTINGS: "none" }, encoding: "utf8" });
  if (done.status !== 0) throw new Error(`The build failed:\n${done.stdout}\n${done.stderr}`);
  const dist = join(ROOT, "dist");
  const problems = plainBuildProblems(JSON.parse(readFileSync(join(dist, "tabletop", "wrangler.json"), "utf8")));
  if (problems.length) throw new Error(`The build isn't fit to hand on: ${problems.join("; ")}.`);
  return dist;
}

function commit(root = ROOT) {
  try {
    return execFileSync("git", ["rev-parse", "HEAD"], { cwd: root, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "";
  }
}

/** What a build made now is called, and when it was made (which is how one build is known to be newer than another). */
export function buildNow(now = new Date()) {
  return { ...stamp(now, commit()), released: now.getTime() };
}

// ------------------------------------------------------------------ Dungeon, the map maker, beside the app

/**
 * The Dungeon checkout to pack: --dungeon <folder>, or DUNGEON_DIR (set by hand, or in
 * local.jsonc's "env"). Null with neither, or with --no-dungeon: the app goes out alone.
 */
export function dungeonCheckout(args, env = process.env, fromLocal = () => localEnv(ROOT, env).DUNGEON_DIR) {
  if (args.includes("--no-dungeon")) return null;
  const at = args.indexOf("--dungeon");
  const dir = at >= 0 ? args[at + 1] : env.DUNGEON_DIR || fromLocal();
  if (!dir) return null;
  if (!existsSync(join(dir, "wrangler.jsonc")) || !existsSync(join(dir, "worker", "index.ts"))) throw new Error(`${dir} isn't a Dungeon checkout: it has no wrangler.jsonc and worker/index.ts.`);
  return resolve(dir);
}

/** Why a built Dungeon can't run beside the app on a GM's own computer, or null when it can. */
export function dungeonProblem(worker) {
  // Only a Dungeon that takes Table's port, in place of one address for it, can be beside it.
  return worker.includes("TABLE_PORT") ? null : "This Dungeon is from before it could run beside a table on a GM's own computer (its Worker knows no TABLE_PORT). Use a newer one.";
}

/**
 * Builds the Dungeon checked out at `from` into `to`, laid out as the launcher reads it
 * (options.mjs, dungeonOptions): its pages in client/, and in dungeon/ its Worker, bundled as
 * a deploy would bundle it, with its description (without where anyone's Dungeon is served).
 * Nothing in the checkout is touched: both builds are sent here. Returns the commit it was
 * built from, and whether the checkout had anything uncommitted in it.
 */
export function buildDungeon(from, to, work) {
  const tool = (pkg, ...file) => {
    const path = join(from, "node_modules", pkg, ...file);
    if (!existsSync(path)) throw new Error(`Dungeon's ${pkg} isn't installed in ${from}. Run npm ci there first.`);
    return path;
  };
  const client = join(to, "client");
  run(process.execPath, [tool("vite", "bin", "vite.js"), "build", "--outDir", client, "--emptyOutDir"], { cwd: from });
  const bundled = join(work, "dungeon-worker");
  rmSync(bundled, { recursive: true, force: true });
  try {
    run(process.execPath, [tool("wrangler", "bin", "wrangler.js"), "deploy", "--dry-run", "--outdir", bundled, "--assets", client], { cwd: from, env: { ...process.env, WRANGLER_SEND_METRICS: "false" } });
  } catch (err) {
    // On Windows the tool sometimes trips as it leaves, with its work done.
    if (!existsSync(join(bundled, "index.js"))) throw err;
  }
  const worker = readFileSync(join(bundled, "index.js"), "utf8");
  const problem = dungeonProblem(worker);
  if (problem) throw new Error(problem);
  mkdirSync(join(to, DUNGEON_WORKER), { recursive: true });
  writeFileSync(join(to, DUNGEON_WORKER, "index.js"), worker);
  const described = portableDungeonConfig(parseJsonc(readFileSync(join(from, "wrangler.jsonc"), "utf8")));
  writeFileSync(join(to, DUNGEON_WORKER, "wrangler.json"), `${JSON.stringify(described, null, 2)}\n`);
  let clean = true;
  try {
    clean = execFileSync("git", ["status", "--porcelain"], { cwd: from, encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim() === "";
  } catch {
    // Not a git checkout: nothing to say about it.
  }
  return { commit: commit(from).slice(0, 7), clean };
}

// ------------------------------------------------------------------ where a copy looks for newer versions

/** The feed's name, in its channel's folder. */
export const FEED_FILE = "latest.json";

/**
 * What a copy is built with so it can look for newer versions (update.mjs): { feed, key },
 * from the builder's "updates" (local.jsonc: `base`, the address new versions are published
 * under, and `publicKey`). Null when the builder has none: such a copy never looks anywhere.
 */
export function updateSource(updates, channel = "stable") {
  if (!updates?.base || !updates.publicKey) return null;
  if (!/^[a-z0-9][a-z0-9-]*$/.test(channel)) throw new Error(`"${channel}" isn't a channel's name: small letters, digits and dashes.`);
  const base = updates.base.endsWith("/") ? updates.base : `${updates.base}/`;
  return { feed: new URL(`${channel}/${FEED_FILE}`, base).toString(), key: updates.publicKey };
}

// ------------------------------------------------------------------ Windows pieces

/** Text with __NAME__ and the like filled in. A name it doesn't know is left, and caught below. */
export function fill(text, values) {
  return text.replace(/__([A-Z]+)__/g, (all, key) => (key in values ? values[key] : all));
}

/** A Windows text file: its own line endings, and nothing a console or an old compiler would misread. */
export function windowsText(text, what) {
  const out = text.replace(/\r\n/g, "\n").replace(/\n/g, "\r\n");
  // eslint-disable-next-line no-control-regex
  const odd = /[^\x09\x0a\x0d\x20-\x7e]/.exec(out);
  if (odd) throw new Error(`${what} has a character Windows' own tools may misread: ${JSON.stringify(odd[0])}. Keep it to plain ASCII.`);
  const unfilled = /__[A-Z]+__/.exec(out);
  if (unfilled) throw new Error(`${what} still has ${unfilled[0]} in it.`);
  return out;
}

/** What the Windows files are filled in with. */
export function windowsValues(build) {
  const [y, m, d] = build.version.split(".");
  return {
    NAME: PRODUCT.name,
    SETUP: PRODUCT.setup,
    ABOUT: PRODUCT.about,
    DATA: DATA_FOLDER,
    VERSION: build.version,
    BUILD: build.build,
    LABEL: build.label,
    // Four numbers, as Windows wants a file's version.
    FILEVERSION: `${Number(y)}.${Number(m)}.${Number(d)}.0`,
  };
}

/**
 * An .ico of the app's own icon (public/favicon.svg) at the sizes Windows asks for: 16, 32
 * and 48 as plain bitmaps, 256 as a PNG, which is how .ico files have held big pictures since
 * Windows Vista.
 */
export async function icon(to, svg = join(ROOT, "public", "favicon.svg")) {
  const { default: sharp } = await import("sharp");
  const images = [];
  for (const size of [16, 32, 48, 256]) {
    const picture = sharp(svg, { density: 384 }).resize(size, size);
    if (size === 256) {
      images.push({ size, data: await picture.png().toBuffer() });
      continue;
    }
    const rgba = await picture.ensureAlpha().raw().toBuffer();
    const header = Buffer.alloc(40);
    header.writeUInt32LE(40, 0);
    header.writeInt32LE(size, 4);
    header.writeInt32LE(size * 2, 8); // the picture and its mask, one above the other
    header.writeUInt16LE(1, 12);
    header.writeUInt16LE(32, 14);
    const pixels = Buffer.alloc(size * size * 4);
    for (let y = 0; y < size; y++) {
      for (let x = 0; x < size; x++) {
        const from = ((size - 1 - y) * size + x) * 4; // bitmaps go bottom row first
        const at = (y * size + x) * 4;
        pixels[at] = rgba[from + 2];
        pixels[at + 1] = rgba[from + 1];
        pixels[at + 2] = rgba[from];
        pixels[at + 3] = rgba[from + 3];
      }
    }
    // The old one-bit mask: all clear, since each pixel says how see-through it is. Rows are padded to 4 bytes.
    const mask = Buffer.alloc((Math.ceil(size / 32) * 4) * size);
    images.push({ size, data: Buffer.concat([header, pixels, mask]) });
  }
  const head = Buffer.alloc(6 + images.length * 16);
  head.writeUInt16LE(1, 2);
  head.writeUInt16LE(images.length, 4);
  let at = head.length;
  images.forEach((image, i) => {
    const o = 6 + i * 16;
    head.writeUInt8(image.size === 256 ? 0 : image.size, o);
    head.writeUInt8(image.size === 256 ? 0 : image.size, o + 1);
    head.writeUInt16LE(1, o + 4);
    head.writeUInt16LE(32, o + 6);
    head.writeUInt32LE(image.data.length, o + 8);
    head.writeUInt32LE(at, o + 12);
    at += image.data.length;
  });
  writeFileSync(to, Buffer.concat([head, ...images.map((i) => i.data)]));
}

// ------------------------------------------------------------------ Linux pieces

/** What the Linux scripts are filled in with (setup.sh's SUM and BYTES come when the folder is packed). */
export function linuxValues(build) {
  return {
    NAME: PRODUCT.name,
    COMMAND: PRODUCT.command,
    SETUP: PRODUCT.setup,
    ABOUT: PRODUCT.about,
    // As settings.mjs's dataFolder() has it on Linux.
    DATA: DATA_FOLDER.toLowerCase(),
    VERSION: build.version,
    BUILD: build.build,
    LABEL: build.label,
  };
}

/** The files in the Linux folder that are programs, and need marking as such when it's packed. */
export function isLinuxProgram(name) {
  return name === "node" || name === PRODUCT.command || name === "uninstall.sh" || name === `node_modules/${LINUX_RUNTIME}/bin/workerd` || name === "cloudflared/cloudflared";
}

// ------------------------------------------------------------------ compiling, on Windows

/** The C# compiler Windows comes with, or why there isn't one. */
function compiler() {
  const root = process.env.SystemRoot ?? "C:\\Windows";
  for (const kind of ["Framework64", "Framework"]) {
    const csc = join(root, "Microsoft.NET", kind, "v4.0.30319", "csc.exe");
    if (existsSync(csc)) return csc;
  }
  throw new Error("Windows' own C# compiler (.NET Framework 4's csc.exe) isn't on this computer.");
}

/**
 * Compiles windows/Setup.cs as the installer (carrying `payload`) or as the uninstaller.
 * `work` is a folder for the filled-in source.
 */
function compile(kind, to, { work, values, ico, payload }) {
  const source = join(work, `${kind}.cs`);
  const manifest = join(work, `${kind}.manifest`);
  writeFileSync(source, windowsText(fill(readFileSync(join(HERE, "windows", "Setup.cs"), "utf8"), values), "Setup.cs"));
  writeFileSync(manifest, windowsText(fill(readFileSync(join(HERE, "windows", "app.manifest"), "utf8"), values), "app.manifest"));
  run(compiler(), [
    "/nologo",
    "/target:winexe",
    "/platform:anycpu",
    "/optimize+",
    "/warnaserror+",
    `/define:${kind === "setup" ? "INSTALL" : "UNINSTALL"}`,
    `/out:${to}`,
    `/win32icon:${ico}`,
    `/win32manifest:${manifest}`,
    "/reference:System.Windows.Forms.dll",
    "/reference:System.Drawing.dll",
    "/reference:System.IO.Compression.dll",
    ...(payload ? [`/resource:${payload},payload.zip`] : []),
    source,
  ]);
  if (!existsSync(to)) throw new Error(`The compiler made no ${basename(to)}.`);
}

// ------------------------------------------------------------------ the folder that runs by itself

/**
 * Stages the folder for a system: the built app, Dungeon when there's one to pack, the local
 * server, the runtime's packages and Node itself, laid out as in this checkout (dist/ beside
 * local-server/), so the launcher's defaults hold. Returns what went in.
 */
async function stage(system, dist, to, build, work, { dungeonFrom = null, source = null } = {}) {
  if (system === "windows" && process.platform !== "win32") throw new Error("The Windows installer is built on Windows: it takes this computer's Node and the runtime's Windows build.");
  mkdirSync(join(to, "licenses"), { recursive: true });

  // The app. A local password file a build may have copied in never goes along, and the app's
  // description of itself goes without the build tool's notes of where the builder's files were.
  cpSync(dist, join(to, "dist"), { recursive: true, filter: (src) => !basename(src).startsWith(".dev.vars") });
  const described = join(to, "dist", "tabletop", "wrangler.json");
  writeFileSync(described, `${JSON.stringify(portableConfig(JSON.parse(readFileSync(described, "utf8"))), null, 2)}\n`);
  // Dungeon, the map maker, beside it.
  let dungeon = null;
  if (dungeonFrom) {
    console.log("Building Dungeon to go beside it…");
    dungeon = buildDungeon(dungeonFrom, join(to, DUNGEON_FOLDER), work);
    if (!dungeon.clean) console.warn("  Dungeon's checkout has changes that aren't committed: they're in this build.");
  }
  // The local server.
  mkdirSync(join(to, "local-server"), { recursive: true });
  for (const f of SERVER_FILES) cpSync(join(HERE, f), join(to, "local-server", f));
  // Cloudflare's tunnel program, for a table shared over the internet, and its licence.
  const tunnel = tunnelDownloads(system);
  const downloads = join(ROOT, "installers", "downloads");
  mkdirSync(join(to, "cloudflared"), { recursive: true });
  writeFileSync(join(to, ...tunnel.at.split("/")), await kept(downloads, tunnel.program, console.log));
  writeFileSync(join(to, "licenses", "cloudflared-LICENSE.txt"), await kept(downloads, tunnel.licence, console.log));
  // Where this copy looks for newer versions, and the key it checks them with (update.mjs).
  if (source) writeFileSync(join(to, "update.json"), `${JSON.stringify(source, null, 2)}\n`);
  if (existsSync(join(ROOT, "LICENSE"))) cpSync(join(ROOT, "LICENSE"), join(to, system === "windows" ? "LICENSE.txt" : "LICENSE"));
  else console.warn(`  There's no LICENSE in this checkout yet: ${PRODUCT.name} itself goes out with no licence of its own.`);

  const has = { dungeon: !!dungeon, updates: !!source };
  const packages = system === "windows" ? await stageWindows(to, build, work, has) : await stageLinux(to, build, has);
  // What it is, for anyone looking, for the uninstaller (it removes a folder only if this is in it), and for
  // updates: `released` is when it was built, which is how a newer one is known to be newer.
  const what = { name: PRODUCT.name, version: build.version, build: build.build, released: build.released, ...(dungeon ? { dungeon: dungeon.commit } : {}) };
  writeFileSync(join(to, "installed.json"), `${JSON.stringify(what, null, 2)}\n`);
  return { packages, bytes: sizeOf(to), dungeon };
}

/** The README's lines about Dungeon and about updates, as far as this copy has either (plain ASCII: Windows reads them too). */
function extras(has, command) {
  return [
    ...(has.dungeon
      ? [
          "Dungeon, the map maker, is installed with it. Sign in as the GM, then use the Dungeon button on",
          "the start page. Its maps are kept in the same data folder, and a room takes one in with",
          "New scene, From Dungeon.",
          "",
        ]
      : []),
    ...(has.updates
      ? [
          "When it starts, it asks whether there is a newer version, and says so in its window if there",
          "is: type u there and press Enter to put it in. Your rooms and settings stay. Nothing about you",
          'or your table is sent. To stop it asking, add "updates": "off" to settings.json in the data folder.',
          `To look and update at once: ${command} --update`,
          "",
        ]
      : ["To update it, run a newer installer over it: your rooms and settings stay.", ""]),
    "The guide in the app has a chapter on all of this, with what to do when something goes wrong:",
    "open the address the window shows, then Guide, then Tabletop on your own computer.",
    "",
  ];
}

/** The runtime, and only what it needs, each package where Node will look for it. */
function copyRuntime(to, packages) {
  for (const p of packages) copyPackage(p.dir, join(to, "node_modules", ...p.rel.split("/")));
}

/** The last lines of either README: what's in the folder that isn't ours. */
function carried(packages) {
  return [...packages.map((p) => `  ${p.rel.padEnd(36)} ${p.version.padEnd(22)} ${p.license}`), "Each package's own licence is in its folder under node_modules.", ""];
}

async function stageWindows(to, build, work, has) {
  const packages = closure(join(ROOT, "node_modules"), "miniflare", NOT_NEEDED);
  copyRuntime(to, packages);

  // Node itself, with its licence.
  const nodeDir = dirname(process.execPath);
  cpSync(process.execPath, join(to, "node.exe"));
  if (existsSync(join(nodeDir, "LICENSE"))) cpSync(join(nodeDir, "LICENSE"), join(to, "licenses", "node-LICENSE.txt"));
  else console.warn("  Node's LICENSE wasn't found beside node.exe: add it before handing this on.");

  const values = windowsValues(build);
  writeFileSync(join(to, `${PRODUCT.name}.cmd`), windowsText(fill(readFileSync(join(HERE, "windows", "launch.cmd"), "utf8"), values), "launch.cmd"));
  await icon(join(to, "tabletop.ico"));
  compile("uninstall", join(to, "Uninstall.exe"), { work, values, ico: join(to, "tabletop.ico") });

  const lines = [
    `${PRODUCT.name} ${build.label}`,
    PRODUCT.about,
    "",
    `Start it from the Start menu or the desktop, or run ${PRODUCT.name}.cmd in this folder. Its window is`,
    "the server: it shows the address to open, and closing the window stops it.",
    "",
    "The first time, it asks you to choose the GM's password. Your rooms, pictures and settings",
    `are kept apart from the program, in %LOCALAPPDATA%\\${DATA_FOLDER}: copy that folder to back them up.`,
    "",
    "It also asks who can join. With your home network, other devices use the address the",
    "window shows, and Windows may ask whether to let \"workerd\", the program that runs the table,",
    "through the firewall. That is plain HTTP, private only as far as your network is, and voice",
    "chat works only on this computer (browsers want HTTPS for microphones).",
    "",
    "With the internet, the window shows a link that starts https:// for players anywhere. It",
    "needs a GM password of 12 characters or more. The guide's chapter on this says the rest.",
    "",
    "To answer both again, or if the password is forgotten, run this in this folder:",
    `  ${PRODUCT.name}.cmd --setup`,
    "",
    ...extras(has, `${PRODUCT.name}.cmd`),
    "To remove it: Settings, Apps, Installed apps; or run Uninstall.exe in this folder.",
    "",
    "What's in this folder that isn't ours, and on what terms:",
    "  node.exe             Node.js (licenses\\node-LICENSE.txt)",
    `  cloudflared\\         Cloudflare's tunnel program, for sharing over the internet: cloudflared ${CLOUDFLARED.version}, Apache-2.0 (licenses\\cloudflared-LICENSE.txt)`,
    ...carried(packages),
  ];
  writeFileSync(join(to, "README.txt"), windowsText(lines.join("\n"), "README.txt"));
  return packages;
}

async function stageLinux(to, build, has) {
  // The same packages as here, with this system's build of the runtime left out and Linux's put in.
  const here = closure(join(ROOT, "node_modules"), "miniflare", NOT_NEEDED).filter((p) => !p.name.startsWith("@cloudflare/workerd-"));
  copyRuntime(to, here);
  const lock = JSON.parse(readFileSync(join(ROOT, "package-lock.json"), "utf8"));
  const pieces = await linuxPieces({ folder: join(ROOT, "installers", "downloads"), lock, installed: here.find((p) => p.name === "workerd")?.version });
  for (const f of pieces.runtime.files) {
    const name = basename(f.name);
    if (SKIP_FILE.test(name) && !KEEP_FILE.test(name)) continue;
    const at = join(to, "node_modules", ...LINUX_RUNTIME.split("/"), ...f.name.split("/"));
    mkdirSync(dirname(at), { recursive: true });
    writeFileSync(at, f.data);
  }
  const packages = [...here, { rel: LINUX_RUNTIME, name: LINUX_RUNTIME, version: pieces.runtime.version, license: "Apache-2.0" }].sort((a, b) => (a.rel < b.rel ? -1 : 1));

  writeFileSync(join(to, "node"), pieces.node);
  writeFileSync(join(to, "licenses", "node-LICENSE.txt"), pieces.nodeLicence);
  cpSync(join(ROOT, "public", "favicon.svg"), join(to, `${PRODUCT.command}.svg`));
  const values = linuxValues(build);
  const script = (file) => shellText(fill(readFileSync(join(HERE, "linux", file), "utf8"), values), file);
  writeFileSync(join(to, PRODUCT.command), script("launch.sh"));
  writeFileSync(join(to, "uninstall.sh"), script("uninstall.sh"));

  const lines = [
    `${PRODUCT.name} ${build.label}`,
    PRODUCT.about,
    "",
    `Start it from your applications menu, or with the command ${PRODUCT.command}. The terminal it runs in`,
    "is the server: it shows the address to open, and Ctrl+C there stops it.",
    "",
    "The first time, it asks you to choose the GM's password. Your rooms, pictures and settings",
    `are kept apart from the program, in ~/.local/share/${values.DATA}: copy that folder to back them up.`,
    "",
    "It also asks who can join. With your home network, other devices use the address it",
    "shows. That is plain HTTP, private only as far as your network is, and voice chat works only",
    "on this computer (browsers want HTTPS for microphones).",
    "",
    "With the internet, it shows a link that starts https:// for players anywhere. It needs a",
    "GM password of 12 characters or more. The guide's chapter on this says the rest.",
    "",
    "To answer both again, or if the password is forgotten:",
    `  ${PRODUCT.command} --setup`,
    "",
    ...extras(has, PRODUCT.command),
    "To remove it, run uninstall.sh in this folder.",
    "",
    "What's in this folder that isn't ours, and on what terms:",
    "  node                 Node.js (licenses/node-LICENSE.txt)",
    `  cloudflared/         Cloudflare's tunnel program, for sharing over the internet: cloudflared ${CLOUDFLARED.version}, Apache-2.0 (licenses/cloudflared-LICENSE.txt)`,
    ...carried(packages),
  ];
  writeFileSync(join(to, "README.txt"), shellText(lines.join("\n"), "README.txt"));
  // Windows has no such mark; what's packed gets it from isLinuxProgram() either way.
  if (process.platform !== "win32") for (const f of folderFiles(to, isLinuxProgram)) if (f.run) chmodSync(join(to, ...f.name.split("/")), 0o755);
  return packages;
}

// ------------------------------------------------------------------ nothing of the builder's goes along

/** A folder's own files, as paths from it: everything but the packages it carries (theirs, not ours). */
function ownFiles(folder) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) {
        if (e.name !== "node_modules") walk(p);
      } else out.push(relative(folder, p).split(sep).join("/"));
    }
  };
  walk(folder);
  return out.sort();
}

/**
 * Where the builder's own computer shows in some bytes: their home folder, written any of the
 * ways a path gets written (either slash, doubled for JSON, or two bytes a letter as programs
 * keep their text). Node's own program is the one file that isn't looked at: it isn't built here.
 */
export function builderTraces(bytes, home = homedir(), user = userInfo().username) {
  const found = [];
  const spellings = new Set();
  for (const path of [home, `\\Users\\${user}\\`, `/Users/${user}/`, `/home/${user}/`]) {
    if (!path || path.length < 6) continue;
    for (const p of [path, path.replace(/\\/g, "/"), path.replace(/\//g, "\\"), path.replace(/\\/g, "\\\\")]) spellings.add(p.toLowerCase());
  }
  // Looked for in the bytes themselves, whatever their case: a copy with A to Z made small.
  // (Reading a program's bytes as text first is asking for trouble: half of them aren't text.)
  const low = Buffer.from(bytes);
  for (let i = 0; i < low.length; i++) if (low[i] >= 65 && low[i] <= 90) low[i] += 32;
  for (const s of spellings) {
    if (["utf8", "utf16le"].some((as) => low.indexOf(Buffer.from(s, as)) >= 0)) found.push(s);
  }
  return found;
}

/**
 * Checks a staged folder (and the programs compiled for it) for anything of the builder's:
 * their computer's folders, and, where this checkout has a private word list, any word on it.
 * Throws with where, so nothing is packed.
 */
export function checkNothingPrivate(folder, extra = []) {
  const files = ownFiles(folder).filter((f) => f !== "node.exe" && f !== "node");
  const problems = [];
  for (const f of files) for (const trace of builderTraces(readFileSync(join(folder, f)))) problems.push(`${f} has this computer's folder in it (${trace})`);
  for (const f of extra) for (const trace of builderTraces(readFileSync(f))) problems.push(`${basename(f)} has this computer's folder in it (${trace})`);
  const words = readLocal(ROOT)?.privateWords ?? [];
  if (words.length) {
    const text = files.filter((f) => !/\.(exe|ico)$/i.test(f));
    for (const hit of findPrivateWords(folder, words, text)) problems.push(`${hit.file}${hit.line ? `:${hit.line}` : " (its name)"} has a private word (${hit.entry})`);
  }
  if (problems.length) throw new Error(`This isn't fit to hand on:\n  ${problems.join("\n  ")}`);
  return { files: files.length, words: words.length };
}

// ------------------------------------------------------------------ proof that it runs by itself

function freePort() {
  return new Promise((resolvePort, reject) => {
    const s = createServer();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolvePort(port));
    });
  });
}

function killTree(child) {
  if (process.platform === "win32" && child.pid) spawnSync("taskkill", ["/pid", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  else child.kill("SIGTERM");
}

/**
 * Starts a staged or installed folder with its own Node, from where it is (outside this
 * checkout, so it can't borrow a package from here), and asks it who it is. Throws with what
 * it said if it doesn't come up.
 */
export async function proveItRuns(folder, launcher = join(folder, process.platform === "win32" ? "node.exe" : "node")) {
  const data = mkdtempSync(join(tmpdir(), "tabletop-check-"));
  const port = await freePort();
  const withDungeon = existsSync(join(folder, DUNGEON_FOLDER, DUNGEON_WORKER, "wrangler.json"));
  const dungeonPort = withDungeon ? await freePort() : null;
  // A password for this check alone, gone with the folder. And it asks nobody about updates: this isn't anyone's copy yet.
  writeFileSync(join(data, "settings.json"), JSON.stringify({ port, ...(dungeonPort ? { dungeonPort } : {}), updates: "off", gmPassword: `check-${Math.random().toString(36).slice(2)}-${Date.now()}` }));
  let said = "";
  const child = spawn(launcher, [join(folder, "local-server", "run.mjs"), "--data", data], { cwd: folder, stdio: ["ignore", "pipe", "pipe"], env: { ...process.env, NODE_PATH: "" } });
  child.stdout.on("data", (d) => (said += d));
  child.stderr.on("data", (d) => (said += d));
  let gone = null;
  child.on("exit", (code) => (gone = code));
  try {
    const until = Date.now() + 60_000;
    for (;;) {
      if (gone !== null) throw new Error(`The copy stopped by itself (${gone}):\n${said}`);
      if (Date.now() > until) throw new Error(`The copy didn't answer in a minute:\n${said}`);
      try {
        const me = await (await fetch(`http://127.0.0.1:${port}/api/me`)).json();
        const page = await fetch(`http://127.0.0.1:${port}/`);
        if (me.configured !== true || me.local !== true || !page.ok || !(await page.text()).includes('<div id="app">')) throw new Error(`The copy answered oddly: ${JSON.stringify(me)}, page ${page.status}`);
        if (withDungeon) {
          // Dungeon is there, the app knows where, and a stranger at its door is sent to the app to sign in.
          const door = await fetch(`http://127.0.0.1:${dungeonPort}/guide`, { redirect: "manual" });
          const sent = door.headers.get("location");
          if (me.dungeon !== `http://127.0.0.1:${dungeonPort}/` || door.status !== 303 || sent !== `http://127.0.0.1:${port}/api/dungeon/hop?to=%2Fguide`) {
            throw new Error(`Dungeon answered oddly: the app says it's at ${me.dungeon}, and its door answered ${door.status} to ${sent}`);
          }
        }
        return;
      } catch (err) {
        if (!/fetch failed|ECONNREFUSED/i.test(String(err?.cause?.message ?? err?.message ?? err))) throw err;
        await new Promise((r) => setTimeout(r, 400));
      }
    }
  } finally {
    killTree(child);
    await new Promise((r) => setTimeout(r, 800));
    rmSync(data, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
  }
}

// ------------------------------------------------------------------ Windows: the installer

function windowsInstaller(folder, out, build, work) {
  const tar = join(process.env.SystemRoot ?? "C:\\Windows", "System32", "tar.exe");
  if (!existsSync(tar)) throw new Error(`${tar} isn't on this computer.`);
  console.log("Zipping the folder…");
  const payload = join(work, "payload.zip");
  run(tar, ["-a", "-c", "-f", payload, "-C", folder, "."]);
  mkdirSync(out, { recursive: true });
  const target = join(out, `${PRODUCT.setup}-${build.version}.exe`);
  rmSync(target, { force: true });
  console.log("Compiling the installer around it…");
  compile("setup", target, { work, values: windowsValues(build), ico: join(folder, "tabletop.ico"), payload });
  return target;
}

// ------------------------------------------------------------------ Linux: the installer

function linuxInstaller(folder, out, build) {
  console.log("Packing the folder behind the installer's script…");
  const values = linuxValues(build);
  const script = (more) => shellText(fill(readFileSync(join(HERE, "linux", "setup.sh"), "utf8"), { ...values, ...more }), "setup.sh");
  const made = selfExtracting(folderFiles(folder, isLinuxProgram), script, Math.floor(Date.now() / 1000));
  mkdirSync(out, { recursive: true });
  const target = join(out, `${PRODUCT.setup}-${build.version}-linux-x64.sh`);
  writeFileSync(target, made, { mode: 0o755 });
  return target;
}

// ------------------------------------------------------------------ the command

const mb = (n) => `${(n / 1048576).toFixed(1)} MB`;

/** A file's size and SHA-256, as a feed gives them. */
export function fingerprint(path) {
  const bytes = readFileSync(path);
  return { size: bytes.length, sha256: createHash("sha256").update(bytes).digest("hex") };
}

/** Under another name, to try an installer beside a real copy: the folder, shortcuts and installed-apps entry are that name's. */
export function nameIt(name) {
  if (!/^[A-Za-z][A-Za-z0-9]{1,30}$/.test(name)) throw new Error(`"${name}" won't do for a name: letters and digits, starting with a letter.`);
  PRODUCT.name = name;
  PRODUCT.command = name.toLowerCase();
  PRODUCT.setup = `${name}-Setup`;
}

/** The licence text of the cloudflared that's carried, as it is at that version in Cloudflare's own repository. */
const CLOUDFLARED_LICENCE = "58d1e17ffe5109a7ae296caafcadfdbe6a7d176f0bc4ab01e12a689b0499d8bd";

/**
 * Cloudflare's tunnel program for a system, and its licence: where each comes from, what it's
 * kept as in installers/downloads, the checksum it must have, and where the program goes in the
 * folder (`at`: where the launcher looks, tunnel.mjs).
 */
export function tunnelDownloads(system) {
  const { version } = CLOUDFLARED;
  const { file, sha256 } = CLOUDFLARED[system];
  return {
    at: `cloudflared/cloudflared${system === "windows" ? ".exe" : ""}`,
    program: { file: `cloudflared-${version}-${file}`, url: `https://github.com/cloudflare/cloudflared/releases/download/${version}/${file}`, checksum: `sha256-${sha256}` },
    licence: { file: `cloudflared-${version}-LICENSE`, url: `https://raw.githubusercontent.com/cloudflare/cloudflared/${version}/LICENSE`, checksum: `sha256-${CLOUDFLARED_LICENCE}` },
  };
}

/**
 * Makes one system's installer, start to finish, and returns { installer, size, sha256,
 * dungeon }. `dist` is a plain build of the app already made (one is made here otherwise);
 * `dungeonFrom` a Dungeon checkout to pack; `source` where the copy looks for updates.
 */
export async function makeInstaller(what, { out = join(ROOT, "installers"), keep = false, build = buildNow(), dist = null, dungeonFrom = null, source = null } = {}) {
  const built = dist ?? buildPlain();
  // Staged outside this checkout, so nothing it runs can be found here by accident.
  const work = mkdtempSync(join(tmpdir(), "tabletop-stage-"));
  const folder = join(work, PRODUCT.name);
  const scratch = join(work, "build");
  mkdirSync(scratch, { recursive: true });
  try {
    console.log(`Putting the ${what === "windows" ? "Windows" : "Linux"} folder together…`);
    const { packages, bytes, dungeon } = await stage(what, built, folder, build, scratch, { dungeonFrom, source });
    console.log(`  ${packages.length} packages, ${mb(bytes)} in all.${dungeon ? ` Dungeon ${dungeon.commit || "(no commit)"} is beside the app.` : " No Dungeon: the app alone."}`);
    console.log(source ? `  It looks for newer versions at ${new URL(source.feed).host}.` : "  It doesn't look for updates: this builder has nowhere set to look (local.jsonc's \"updates\").");
    const checked = checkNothingPrivate(folder);
    console.log(`  Nothing of this computer's in its ${checked.files} own files${checked.words ? `, and none of the ${checked.words} private words` : ""}.`);
    const runsHere = process.platform === (what === "windows" ? "win32" : "linux");
    if (runsHere) {
      console.log("Running it by itself, to be sure it does…");
      await proveItRuns(folder);
      console.log("  It runs.");
    }
    const installer = what === "windows" ? windowsInstaller(folder, out, build, scratch) : linuxInstaller(folder, out, build);
    // The installer's own program too (what it carries was checked above, before it was zipped).
    const traces = builderTraces(readFileSync(installer).subarray(0, 4 << 20));
    if (traces.length) throw new Error(`The installer has this computer's folder in it (${traces.join(", ")}).`);
    console.log(`\n${installer}\n  ${mb(statSync(installer).size)}, ${PRODUCT.name} ${build.label}. ${what === "windows" ? "Not signed: Windows will warn before running it." : `To install it: sh ${basename(installer)}`}`);
    if (!runsHere) console.log("  NOT run here: only a Linux computer can. Install it on one, and start it, before handing it on.");
    if (keep) console.log(`The staged folder is kept at ${folder}`);
    return { installer, ...fingerprint(installer), dungeon };
  } finally {
    if (!keep) rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
  }
}

/** What comes after an option on the command line, or undefined. */
export function optionValue(args, name) {
  const at = args.indexOf(name);
  if (at < 0) return undefined;
  if (args[at + 1] === undefined) throw new Error(`${name} needs something after it.`);
  return args[at + 1];
}

async function main() {
  const [what, ...rest] = process.argv.slice(2);
  if (what === "list") {
    const packages = closure(join(ROOT, "node_modules"), "miniflare", NOT_NEEDED);
    let total = 0;
    for (const p of packages) {
      const size = sizeOf(p.dir);
      total += size;
      console.log(`${mb(size).padStart(9)}  ${p.rel}@${p.version}  ${p.license}`);
    }
    console.log(`${mb(total).padStart(9)}  in ${packages.length} packages, and Node itself (${mb(statSync(process.execPath).size)}). Left out: ${NOT_NEEDED.join(", ")}.`);
    console.log(`           and Cloudflare's tunnel program: cloudflared ${CLOUDFLARED.version}, Apache-2.0 (${CLOUDFLARED.windows.file} for Windows, ${CLOUDFLARED.linux.file} for Linux).`);
    return;
  }
  if (what === "dungeon") {
    // Beside this checkout's own app, where `npm run local` looks for it.
    const from = dungeonCheckout(rest);
    if (!from) throw new Error("Which Dungeon? Give --dungeon <its checkout>, or set DUNGEON_DIR.");
    const work = mkdtempSync(join(tmpdir(), "tabletop-dungeon-"));
    try {
      const made = buildDungeon(from, join(ROOT, DUNGEON_FOLDER), work);
      console.log(`Dungeon ${made.commit || "(no commit)"} is built in ${join(ROOT, DUNGEON_FOLDER)}${made.clean ? "" : ", with changes that aren't committed"}. \`npm run local\` runs it beside the app.`);
    } finally {
      rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 400 });
    }
    return;
  }
  if (what !== "windows" && what !== "linux") {
    console.log(readFileSync(fileURLToPath(import.meta.url), "utf8").split(/\r?\n/).slice(0, 15).map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
    process.exit(what ? 1 : 0);
  }
  const as = optionValue(rest, "--as");
  if (as) nameIt(as);
  const out = optionValue(rest, "--out");
  const dungeonFrom = dungeonCheckout(rest);
  if (!dungeonFrom) console.log("No Dungeon to pack (no --dungeon, no DUNGEON_DIR): this installer carries the app alone.");
  await makeInstaller(what, {
    ...(out ? { out: resolve(out) } : {}),
    keep: rest.includes("--keep"),
    dungeonFrom,
    source: updateSource(readLocal(ROOT)?.updates, optionValue(rest, "--channel") ?? "stable"),
  });
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(`\n${err?.message ?? err}\n`);
    process.exit(1);
  });
}
