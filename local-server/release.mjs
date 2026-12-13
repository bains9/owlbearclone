// Publishes a new version of what people install, for the copies already out there to find
// (update.mjs): builds both installers from this checkout, signs a feed that names them, and
// puts all three where those copies look.
//
//   node local-server/release.mjs --notes "What's new, in a line" --notes "And another"
//   node local-server/release.mjs --dry-run            builds and signs; uploads nothing
//   node local-server/release.mjs --channel trial      somewhere other than "stable", to try it out
//   node local-server/release.mjs --as TabletopCheck   under another name (give it a channel of its own)
//   node local-server/release.mjs keys --out <file>    makes the pair of keys, once: the private one into the file
//
// Dungeon goes in as package.mjs has it: --dungeon <its checkout>, or DUNGEON_DIR.
//
// It needs the publisher's own "updates" in local.jsonc, which is never in the code:
//
//   "updates": {
//     "base": "https://files.example.com/",    where the channels' folders are served from
//     "bucket": "my-updates",                  the R2 bucket behind that address
//     "publicKey": "MCowBQYDK2VwAyEA…",        what every copy checks a feed with
//     "keyFile": "/somewhere/safe/update-key.pem"   the private key feeds are signed with
//   }
//
// The private key is what makes a copy believe a feed. Keep it off the web and out of any
// repository, and keep a spare: without it no copy out there will take another update, and
// each would need a newer installer run by hand, built with a new key.
//
// What's uploaded, under the channel's folder: the two installers in a folder of their own
// (named for the version and build, so nothing is ever replaced), then latest.json, last, so a
// copy never hears of files that aren't there yet.

import { createPrivateKey, createPublicKey, generateKeyPairSync, sign } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { spawnSync } from "node:child_process";
import { readLocal } from "../scripts/local.mjs";
import { FEED_FILE, buildNow, buildPlain, dungeonCheckout, makeInstaller, nameIt, optionValue, updateSource } from "./package.mjs";
import { PRODUCT } from "./product.mjs";
import { FEED_FORMAT, readRelease, verifyFeed } from "./update.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const ROOT = resolve(HERE, "..");

/** A new pair of keys: the public one as copies carry it, the private one as a file holds it. */
export function makeKeys() {
  const { publicKey, privateKey } = generateKeyPairSync("ed25519");
  return { publicKey: publicKey.export({ type: "spki", format: "der" }).toString("base64"), privatePem: privateKey.export({ type: "pkcs8", format: "pem" }) };
}

/** The public half of a private key, as copies carry it. */
export function publicOf(privatePem) {
  return createPublicKey(createPrivateKey(privatePem)).export({ type: "spki", format: "der" }).toString("base64");
}

/** A feed as it's published: its words as text, and a signature over exactly those bytes (update.mjs, verifyFeed). */
export function signFeed(feed, privatePem) {
  const text = JSON.stringify(feed);
  const signature = sign(null, Buffer.from(text, "utf8"), createPrivateKey(privatePem)).toString("base64");
  return `${JSON.stringify({ feed: text, signature }, null, 2)}\n`;
}

/** What a feed says: this version, what's new in it, and each system's installer beside the feed. */
export function feedFor({ name, build, notes, files }) {
  return { format: FEED_FORMAT, name, version: build.version, build: build.build, released: build.released, notes, files };
}

/** Every value given for an option that may come more than once. */
function everyValue(args, name) {
  const out = [];
  for (let i = 0; i < args.length; i++) if (args[i] === name && args[i + 1] !== undefined) out.push(args[++i]);
  return out;
}

function upload(bucket, key, file, type, cache) {
  const wrangler = join(ROOT, "node_modules", "wrangler", "bin", "wrangler.js");
  const done = spawnSync(process.execPath, [wrangler, "r2", "object", "put", `${bucket}/${key}`, "--file", file, "--remote", "--content-type", type, "--cache-control", cache], {
    cwd: ROOT,
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
    env: { ...process.env, WRANGLER_SEND_METRICS: "false" },
  });
  if (done.status !== 0 && !/Upload complete/i.test(`${done.stdout}${done.stderr}`)) throw new Error(`${key} wasn't uploaded:\n${done.stdout ?? ""}${done.stderr ?? ""}`);
}

async function main() {
  const args = process.argv.slice(2);
  if (args[0] === "keys") {
    const out = optionValue(args, "--out");
    if (!out) throw new Error("Where should the private key go? --out <file>, somewhere safe and outside any repository.");
    if (existsSync(out)) throw new Error(`${out} is there already. A key that copies trust is never written over: name another file.`);
    const keys = makeKeys();
    mkdirSync(dirname(resolve(out)), { recursive: true });
    writeFileSync(out, keys.privatePem, { mode: 0o600 });
    console.log(`The private key is in ${resolve(out)}. Keep it safe, and keep a spare.\n\nIn local.jsonc's "updates":\n  "publicKey": "${keys.publicKey}",\n  "keyFile": ${JSON.stringify(resolve(out))}`);
    return;
  }
  const updates = readLocal(ROOT)?.updates;
  for (const need of ["base", "bucket", "publicKey", "keyFile"]) if (!updates?.[need]) throw new Error(`local.jsonc's "updates" has no "${need}". The top of this file says what goes there.`);
  const privatePem = readFileSync(updates.keyFile, "utf8");
  if (publicOf(privatePem) !== updates.publicKey) throw new Error(`The key in ${updates.keyFile} isn't the pair of local.jsonc's "publicKey": copies built with that one wouldn't believe this release.`);

  const dryRun = args.includes("--dry-run");
  const channel = optionValue(args, "--channel") ?? "stable";
  const as = optionValue(args, "--as");
  if (as) {
    if (channel === "stable") throw new Error("Another name needs a channel of its own (--channel …), so real copies never hear of it.");
    nameIt(as);
  }
  const notes = everyValue(args, "--notes");
  const source = updateSource(updates, channel);
  const build = buildNow();
  const dungeonFrom = dungeonCheckout(args);
  if (!dungeonFrom) console.log("No Dungeon to pack (no --dungeon, no DUNGEON_DIR): this release carries the app alone.");
  const out = join(ROOT, "installers", channel);
  const folder = `${build.version}-${build.build || build.released}`;

  // One build of the app, for both.
  const dist = buildPlain();
  const windows = await makeInstaller("windows", { out, build, dist, dungeonFrom, source });
  const linux = await makeInstaller("linux", { out, build, dist, dungeonFrom, source });
  const place = (made) => `${folder}/${basename(made.installer)}`;
  const feed = feedFor({
    name: PRODUCT.name,
    build,
    notes,
    files: {
      "windows-x64": { path: place(windows), size: windows.size, sha256: windows.sha256 },
      "linux-x64": { path: place(linux), size: linux.size, sha256: linux.sha256 },
    },
  });
  const text = signFeed(feed, privatePem);
  // Read back as a copy would read it, before it goes anywhere.
  for (const system of ["windows-x64", "linux-x64"]) readRelease(verifyFeed(text, updates.publicKey), { name: PRODUCT.name, system });
  mkdirSync(out, { recursive: true });
  const feedFile = join(out, FEED_FILE);
  writeFileSync(feedFile, text);
  console.log(`\n${PRODUCT.name} ${build.label}, channel "${channel}":\n  ${windows.installer}\n  ${linux.installer}\n  ${feedFile}`);
  if (dryRun) {
    console.log("\nNothing was uploaded (--dry-run).");
    return;
  }

  console.log(`\nUploading to ${updates.bucket}…`);
  const forever = "public, max-age=31536000, immutable";
  upload(updates.bucket, `${channel}/${place(windows)}`, windows.installer, "application/octet-stream", forever);
  console.log("  the Windows installer");
  upload(updates.bucket, `${channel}/${place(linux)}`, linux.installer, "application/octet-stream", forever);
  console.log("  the Linux installer");
  // The feed last: a copy never hears of files that aren't there yet.
  upload(updates.bucket, `${channel}/${FEED_FILE}`, feedFile, "application/json", "no-cache");
  console.log("  the feed");

  // And asked for as a copy asks, from where copies look.
  const answer = await fetch(source.feed, { cache: "no-store" });
  if (!answer.ok) throw new Error(`It's uploaded, but ${source.feed} answers ${answer.status}. Is the bucket's public address switched on?`);
  const live = readRelease(verifyFeed(await answer.text(), updates.publicKey), { name: PRODUCT.name, system: "windows-x64" });
  if (live.released !== build.released) throw new Error(`It's uploaded, but ${source.feed} still gives an older feed. Try again in a minute.`);
  for (const f of Object.values(feed.files)) {
    const head = await fetch(new URL(f.path, source.feed), { method: "HEAD" });
    if (!head.ok || Number(head.headers.get("content-length")) !== f.size) throw new Error(`It's uploaded, but ${f.path} isn't there as it should be (${head.status}).`);
  }
  console.log(`\nPublished. Copies on "${channel}" will be offered ${build.label} when they next start.`);
}

if (process.argv[1] && fileURLToPath(import.meta.url) === resolve(process.argv[1])) {
  main().catch((err) => {
    console.error(`\n${err?.message ?? err}\n`);
    process.exit(1);
  });
}
