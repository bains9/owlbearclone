// How an installed copy learns of a newer version and fetches it. The launcher (run.mjs) asks
// when it starts and says so in its window; the GM decides whether to put it in.
//
// Where a copy looks is not in the code. It's built with an address and a key (update.json in
// the program's folder, written by package.mjs from the builder's own private settings), and a
// copy built without them never looks anywhere. A GM can also turn it off: "updates": "off" in
// settings.json.
//
// What's at the address is one small file, the feed: which version is the newest, what's new
// in it, and the installer for each system with its size and checksum. The feed is signed
// (Ed25519) with a key that only the publisher has (release.mjs); a copy carries the public
// half and believes nothing whose signature doesn't match. So whoever can change what's at the
// address still can't make a copy install anything: an installer is run only if a signed feed
// names its exact bytes. A feed that's no newer than the copy is refused too, so nobody can
// take a copy back to a version with a known fault.
//
// Putting it in: the launcher downloads this system's installer into the data folder, checks
// it against the feed, notes where it is (update-ready.txt, in the program's folder) and stops
// with the exit code READY. The script that started it (Tabletop.cmd, tabletop) then runs that
// installer, the same one a person would run by hand, and starts the new version in the same
// window. Rooms and settings live apart from the program, so they're as they were.
//
// Nothing about the GM, their table or their computer is sent: asking is one plain request for
// the feed.

import { createHash, createPublicKey, verify } from "node:crypto";
import { createWriteStream, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, rmSync, statSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";

/** The exit code that tells the starting script an update has been fetched and checked. */
export const READY = 75;
/** Where the launcher notes the installer it fetched, for that script (in the program's folder). */
export const READY_FILE = "update-ready.txt";
/** The feed's shape. A copy only reads a feed of a format it knows. */
export const FEED_FORMAT = 1;
/** The feed is small: anything bigger isn't one. */
const MAX_FEED_BYTES = 64 * 1024;
/** An installer is tens of megabytes. Past this it isn't one of ours. */
const MAX_INSTALLER_BYTES = 600 * 1024 * 1024;

/** The name a feed has for this system's installer, or null on a system there's no installer for. */
export function systemName(platform = process.platform, arch = process.arch) {
  if (arch !== "x64") return null;
  return platform === "win32" ? "windows-x64" : platform === "linux" ? "linux-x64" : null;
}

/** What an installer's file must end with, by system: nothing else is ever run. */
const ENDING = { "windows-x64": /\.exe$/, "linux-x64": /\.sh$/ };

/** A JSON file's contents, or null when it isn't there or isn't JSON. */
function readJson(path) {
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch {
    return null;
  }
}

/** Whether an address may be asked: HTTPS, or this computer itself (which is how it's tried out). */
export function allowedAddress(address) {
  let url;
  try {
    url = new URL(address);
  } catch {
    return false;
  }
  if (url.username || url.password) return false;
  return url.protocol === "https:" || (url.protocol === "http:" && (url.hostname === "127.0.0.1" || url.hostname === "localhost"));
}

/**
 * Where this copy looks for updates and the key it checks them with ({ feed, key }), from
 * update.json in the program's folder. Null when it was built without (or the file is odd).
 */
export function readSource(programDir) {
  const raw = readJson(join(programDir, "update.json"));
  if (!raw || typeof raw.feed !== "string" || typeof raw.key !== "string" || !allowedAddress(raw.feed)) return null;
  try {
    publicKey(raw.key);
  } catch {
    return null;
  }
  return { feed: raw.feed, key: raw.key };
}

/** What this copy is ({ name, version, build, released }), from installed.json in the program's folder. Null in a checkout. */
export function readInstalled(programDir) {
  const raw = readJson(join(programDir, "installed.json"));
  if (!raw || typeof raw.name !== "string" || typeof raw.version !== "string") return null;
  return { name: raw.name, version: raw.version, build: typeof raw.build === "string" ? raw.build : "", released: Number.isFinite(raw.released) ? raw.released : 0 };
}

/** A public key as a copy carries it: the key's standard form (SPKI), in base64. */
function publicKey(key) {
  const made = createPublicKey({ key: Buffer.from(key, "base64"), format: "der", type: "spki" });
  if (made.asymmetricKeyType !== "ed25519") throw new Error("not an Ed25519 key");
  return made;
}

/**
 * A feed's own words, once its signature is found good: the feed as fetched is
 * { feed: "<JSON, as text>", signature: "<base64>" }, signed over that text's bytes exactly, so
 * nothing about how JSON is written can change what was signed. Throws when it isn't good.
 */
export function verifyFeed(text, key) {
  let outer;
  try {
    outer = JSON.parse(text);
  } catch {
    throw new Error("What's at the update address isn't a feed.");
  }
  if (!outer || typeof outer.feed !== "string" || typeof outer.signature !== "string") throw new Error("What's at the update address isn't a feed.");
  let good = false;
  try {
    good = verify(null, Buffer.from(outer.feed, "utf8"), publicKey(key), Buffer.from(outer.signature, "base64"));
  } catch {
    good = false;
  }
  if (!good) throw new Error("The update feed isn't signed by the key this copy was built with, so it was ignored.");
  try {
    return JSON.parse(outer.feed);
  } catch {
    throw new Error("The update feed is signed, but isn't readable.");
  }
}

const isText = (v, max) => typeof v === "string" && v.length > 0 && v.length <= max;
/** A file's place beside the feed: plain names and folders, never up and out. */
const PLACE = /^[A-Za-z0-9][A-Za-z0-9._-]*(\/[A-Za-z0-9][A-Za-z0-9._-]*)*$/;

/**
 * What a signed feed says, for this program on this system: { version, build, released, notes,
 * file: { path, size, sha256 } }. Throws when it's for something else or isn't in order; a
 * feed with no installer for this system gives file: null.
 */
export function readRelease(feed, { name, system }) {
  if (!feed || typeof feed !== "object") throw new Error("The update feed is empty.");
  if (feed.format !== FEED_FORMAT) throw new Error("The update feed is of a kind this version doesn't read. Get the newest installer by hand this once.");
  if (feed.name !== name) throw new Error(`The update feed is for ${String(feed.name).slice(0, 40)}, not ${name}.`);
  if (!isText(feed.version, 40) || !/^[0-9][0-9.]*$/.test(feed.version)) throw new Error("The update feed names no version.");
  if (!Number.isFinite(feed.released) || feed.released <= 0) throw new Error("The update feed doesn't say when its version was made.");
  const notes = Array.isArray(feed.notes) ? feed.notes.filter((n) => isText(n, 300)).slice(0, 12) : [];
  const out = { version: feed.version, build: isText(feed.build, 40) ? feed.build : "", released: feed.released, notes, file: null };
  const f = feed.files?.[system];
  if (!f) return out;
  if (!isText(f.path, 300) || !PLACE.test(f.path) || f.path.split("/").some((part) => part === "." || part === "..") || !ENDING[system]?.test(f.path)) throw new Error("The update feed names a file that isn't an installer for this system.");
  if (!Number.isInteger(f.size) || f.size <= 0 || f.size > MAX_INSTALLER_BYTES) throw new Error("The update feed gives its installer an impossible size.");
  if (typeof f.sha256 !== "string" || !/^[0-9a-f]{64}$/.test(f.sha256)) throw new Error("The update feed gives its installer no checksum.");
  out.file = { path: f.path, size: f.size, sha256: f.sha256 };
  return out;
}

/** Whether a release is newer than this copy: made later, and not the very same build. */
export function isNewer(release, installed) {
  return release.released > installed.released && !(release.build && release.build === installed.build && release.version === installed.version);
}

/** A version as people read it: "2026.12.13", with its build when that tells two of a day apart. */
export function versionLabel(v) {
  return v.build ? `${v.version} (${v.build})` : v.version;
}

async function limited(res, max) {
  const reader = res.body.getReader();
  const parts = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.byteLength;
    if (size > max) {
      await reader.cancel();
      throw new Error("What's at the update address is too big to be a feed.");
    }
    parts.push(value);
  }
  return Buffer.concat(parts).toString("utf8");
}

/**
 * Asks whether there's a newer version: the release to offer, or null when this copy is the
 * newest (or the feed has no installer for this system). Throws, with why, when the answer
 * can't be had or can't be believed.
 */
export async function checkForUpdate({ source, installed, system = systemName(), fetch = globalThis.fetch, wait = 8000 }) {
  if (!system) return null;
  if (!allowedAddress(source.feed)) throw new Error("The update address isn't one this version asks.");
  let res;
  try {
    // Never sent on elsewhere, and never answered from a cache: it's the newest that's wanted.
    res = await fetch(source.feed, { redirect: "error", cache: "no-store", signal: AbortSignal.timeout(wait), headers: { Accept: "application/json" } });
  } catch (err) {
    throw new Error(`Couldn't reach the update address (${err?.cause?.code ?? err?.name ?? "no answer"}).`);
  }
  if (!res.ok || !res.body) throw new Error(`The update address answered ${res.status}.`);
  const release = readRelease(verifyFeed(await limited(res, MAX_FEED_BYTES), source.key), { name: installed.name, system });
  return release.file && isNewer(release, installed) ? release : null;
}

/** Where a release's installer is: beside the feed, at the place the feed gives. */
export function fileAddress(source, release) {
  const url = new URL(release.file.path, source.feed);
  const folder = new URL(".", source.feed);
  if (url.origin !== folder.origin || !url.pathname.startsWith(folder.pathname)) throw new Error("The update feed names a file somewhere else.");
  return url.toString();
}

/**
 * Fetches a release's installer into `folder` and checks it byte for byte against the feed.
 * Returns where it is. Whatever was there from an earlier try is cleared first; a download
 * that stops, or doesn't match, leaves nothing behind.
 */
export async function fetchInstaller({ source, release, folder, fetch = globalThis.fetch, progress = () => undefined }) {
  mkdirSync(folder, { recursive: true });
  clearDownloads(folder);
  const to = join(folder, basename(release.file.path));
  const part = `${to}.part`;
  let res;
  try {
    res = await fetch(fileAddress(source, release), { redirect: "error", cache: "no-store" });
  } catch (err) {
    throw new Error(`Couldn't reach the update's file (${err?.cause?.code ?? err?.name ?? "no answer"}).`);
  }
  if (!res.ok || !res.body) throw new Error(`The update's file answered ${res.status}.`);
  const hash = createHash("sha256");
  const out = createWriteStream(part);
  let size = 0;
  try {
    const reader = res.body.getReader();
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > release.file.size) {
        await reader.cancel();
        throw new Error("The update's file is bigger than the feed says.");
      }
      hash.update(value);
      if (!out.write(value)) await new Promise((r) => out.once("drain", r));
      progress(size, release.file.size);
    }
    await new Promise((done, fail) => out.end((err) => (err ? fail(err) : done())));
    if (size !== release.file.size) throw new Error("The update's file stopped short.");
    if (hash.digest("hex") !== release.file.sha256) throw new Error("The update's file isn't the one the feed names (its checksum is different), so it wasn't used.");
    renameSync(part, to);
    return to;
  } catch (err) {
    out.destroy();
    rmSync(part, { force: true });
    throw err;
  }
}

/** Takes away what earlier updates left in the downloads folder (installers of ours, and halves of them). Nothing else is in there. */
export function clearDownloads(folder) {
  if (!existsSync(folder)) return;
  for (const name of readdirSync(folder)) {
    if (!/\.(exe|sh|part)$/.test(name)) continue;
    try {
      if (statSync(join(folder, name)).isFile()) rmSync(join(folder, name), { force: true });
    } catch {
      // In use, or gone already: the next start tries again.
    }
  }
}

/** Notes where the fetched installer is, for the script that started the launcher. */
export function handOver(programDir, installer) {
  writeFileSync(join(programDir, READY_FILE), `${installer}\n`);
}
