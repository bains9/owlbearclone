// The Linux installer's pieces, for package.mjs. It can be made on any system: Node for Linux
// and the runtime's Linux build are fetched (the only two things that are), each checked
// against a checksum before it's used, and the folder is packed here rather than by the
// system's own tar, because Windows has no "may be run" mark to carry over.

import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { basename, join, relative, sep } from "node:path";
import { gunzipSync, gzipSync } from "node:zlib";

/** The runtime's Linux build, as package-lock.json names it. */
export const LINUX_RUNTIME = "@cloudflare/workerd-linux-64";

// ------------------------------------------------------------------ tar

const BLOCK = 512;

/** A path as a tar header holds it: up to 100 bytes, or split at a slash into a 155-byte front and the rest. */
function splitName(name) {
  if (Buffer.byteLength(name) <= 100) return ["", name];
  for (let i = name.indexOf("/"); i >= 0; i = name.indexOf("/", i + 1)) {
    if (Buffer.byteLength(name.slice(i + 1)) <= 100 && i <= 155) return [name.slice(0, i), name.slice(i + 1)];
  }
  throw new Error(`Too long a path to pack: ${name}`);
}

function header(name, size, mode, time, folder) {
  const h = Buffer.alloc(BLOCK);
  const [front, rest] = splitName(name);
  const octal = (n, at, len) => h.write(`${n.toString(8).padStart(len - 1, "0")}\0`, at, len, "latin1");
  h.write(rest, 0, 100, "utf8");
  octal(mode, 100, 8);
  octal(0, 108, 8); // nobody's in particular: it belongs to whoever unpacks it
  octal(0, 116, 8);
  octal(size, 124, 12);
  octal(time, 136, 12);
  h.write("        ", 148, 8, "latin1");
  h.write(folder ? "5" : "0", 156, 1, "latin1");
  h.write("ustar\0" + "00", 257, 8, "latin1");
  h.write(front, 345, 155, "utf8");
  let sum = 0;
  for (const b of h) sum += b;
  h.write(`${sum.toString(8).padStart(6, "0")}\0 `, 148, 8, "latin1");
  return h;
}

/** Files ({ name, data, run }) as a tar, folders first made for them, `run` ones marked as programs. */
export function tar(files, time = 0) {
  const out = [];
  const folders = new Set();
  for (const f of files) {
    const parts = f.name.split("/");
    for (let i = 1; i < parts.length; i++) {
      const dir = `${parts.slice(0, i).join("/")}/`;
      if (folders.has(dir)) continue;
      folders.add(dir);
      out.push(header(dir, 0, 0o755, time, true));
    }
    out.push(header(f.name, f.data.length, f.run ? 0o755 : 0o644, time, false), f.data);
    const over = f.data.length % BLOCK;
    if (over) out.push(Buffer.alloc(BLOCK - over));
  }
  out.push(Buffer.alloc(BLOCK * 2));
  return Buffer.concat(out);
}

/** The files in a tar whose names `want` likes, as a Map from name to contents. */
export function untar(bytes, want) {
  const found = new Map();
  const text = (from, to) => {
    const end = bytes.indexOf(0, from);
    return bytes.toString("utf8", from, end >= 0 && end < to ? end : to);
  };
  let long = null;
  for (let at = 0; at + BLOCK <= bytes.length && bytes[at] !== 0; ) {
    const size = parseInt(text(at + 124, at + 136).trim() || "0", 8);
    const type = String.fromCharCode(bytes[at + 156]);
    const body = bytes.subarray(at + BLOCK, at + BLOCK + size);
    if (body.length < size) throw new Error("The archive stops part way through.");
    const front = text(at + 345, at + 500);
    const name = long ?? (front ? `${front}/` : "") + text(at, at + 100);
    long = null;
    // A longer name than the header holds comes ahead of its file, in an entry of its own.
    if (type === "L") long = body.toString("utf8").replace(/\0.*$/s, "");
    else if (type === "x") long = /(?:^|\n)\d+ path=([^\n]*)\n/.exec(body.toString("utf8"))?.[1] ?? null;
    else if ((type === "0" || type === "\0") && want(name)) found.set(name, body);
    at += BLOCK + Math.ceil(size / BLOCK) * BLOCK;
  }
  return found;
}

// ------------------------------------------------------------------ the two things that are fetched

/** Whether some bytes have a checksum, written "sha256-<hex>" or as package-lock.json does, "sha512-<base64>". */
export function matches(bytes, checksum) {
  const [, kind, sum] = /^(sha256|sha512)-(.+)$/.exec(checksum) ?? [];
  if (!kind) throw new Error(`Not a checksum: ${checksum}`);
  const hash = createHash(kind).update(bytes);
  return kind === "sha256" ? hash.digest("hex") === sum.toLowerCase() : hash.digest("base64") === sum;
}

/** Node for Linux, the same version as the one running this: where it is, and what it's called. */
export function nodeForLinux(version = process.version) {
  if (!/^v\d+\.\d+\.\d+$/.test(version)) throw new Error(`Not a released version of Node: ${version}`);
  const file = `node-${version}-linux-x64.tar.gz`;
  return { file, url: `https://nodejs.org/dist/${version}/${file}`, sums: `https://nodejs.org/dist/${version}/SHASUMS256.txt` };
}

/** A file's checksum from Node's own list of them. */
export function listedSum(sums, file) {
  const line = sums.split(/\r?\n/).find((l) => l.trim().split(/\s+/)[1] === file);
  const sum = line?.trim().split(/\s+/)[0];
  if (!sum || !/^[0-9a-f]{64}$/.test(sum)) throw new Error(`Node's list of checksums doesn't have ${file}.`);
  return `sha256-${sum}`;
}

/**
 * The runtime's Linux build, as this checkout's package-lock.json has it: the same version as
 * the runtime that's packed (`installed`). The lock may hold more than one (the build tools
 * keep a runtime of their own), wherever each sits under node_modules.
 */
export function runtimeForLinux(lock, installed) {
  const all = Object.entries(lock.packages ?? {}).filter(([at]) => at === `node_modules/${LINUX_RUNTIME}` || at.endsWith(`/node_modules/${LINUX_RUNTIME}`));
  if (!all.length) throw new Error(`package-lock.json doesn't say where ${LINUX_RUNTIME} is.`);
  const [, entry] = (installed ? all.find(([, e]) => e.version === installed) : all.find(([at]) => at === `node_modules/${LINUX_RUNTIME}`)) ?? [];
  if (!entry) throw new Error(`The runtime installed here is ${installed}, and package-lock.json has ${all.map(([, e]) => e.version).join(" and ")} for Linux. Run npm ci first.`);
  if (!entry.resolved?.startsWith("https://registry.npmjs.org/") || !entry.integrity?.startsWith("sha512-")) throw new Error(`package-lock.json doesn't say where ${LINUX_RUNTIME} is.`);
  return { file: basename(new URL(entry.resolved).pathname), url: entry.resolved, checksum: entry.integrity, version: entry.version };
}

async function get(url) {
  const answer = await fetch(url);
  if (!answer.ok) throw new Error(`${url} answered ${answer.status}.`);
  return Buffer.from(await answer.arrayBuffer());
}

/** A file from `folder` if it's there and whole; otherwise fetched, checked, and kept there for next time. */
export async function kept(folder, { file, url, checksum }, say) {
  const at = join(folder, file);
  if (existsSync(at)) {
    const bytes = readFileSync(at);
    if (matches(bytes, checksum)) return bytes;
  }
  say(`  Fetching ${url}`);
  const bytes = await get(url);
  if (!matches(bytes, checksum)) throw new Error(`What came from ${url} isn't what it should be (its checksum is wrong), so it wasn't used.`);
  mkdirSync(folder, { recursive: true });
  writeFileSync(`${at}.part`, bytes);
  renameSync(`${at}.part`, at);
  return bytes;
}

/** Node (its program and its licence) and the runtime's Linux package, unpacked, each as bytes. */
export async function linuxPieces({ folder, lock, installed, say = console.log }) {
  const node = nodeForLinux();
  const sumsAt = join(folder, `${node.file}.sha256`);
  // Node's checksum is kept beside the download, so a second build asks for nothing.
  const checksum = existsSync(sumsAt) ? readFileSync(sumsAt, "utf8").trim() : listedSum((await get(node.sums)).toString("utf8"), node.file);
  const nodeTar = gunzipSync(await kept(folder, { ...node, checksum }, say));
  writeFileSync(sumsAt, `${checksum}\n`);
  const top = node.file.replace(/\.tar\.gz$/, "");
  const fromNode = untar(nodeTar, (n) => n === `${top}/bin/node` || n === `${top}/LICENSE`);
  const runtime = runtimeForLinux(lock, installed);
  const fromRuntime = untar(gunzipSync(await kept(folder, runtime, say)), () => true);
  const program = fromNode.get(`${top}/bin/node`);
  const licence = fromNode.get(`${top}/LICENSE`);
  if (!program || !licence) throw new Error(`${node.file} doesn't have Node's program and licence in it.`);
  const files = [...fromRuntime].map(([name, data]) => ({ name: name.replace(/^package\//, ""), data }));
  if (!files.some((f) => f.name === "bin/workerd")) throw new Error(`${runtime.file} doesn't have the runtime in it.`);
  return { node: program, nodeLicence: licence, runtime: { version: runtime.version, files } };
}

// ------------------------------------------------------------------ the installer

/** A shell script as Linux wants it: plain line endings (a Windows checkout has others), plain ASCII, and nothing left unfilled. */
export function shellText(text, what) {
  const out = text.replace(/\r\n/g, "\n");
  // eslint-disable-next-line no-control-regex
  const odd = /[^\x09\x0a\x20-\x7e]/.exec(out);
  if (odd) throw new Error(`${what} has a character a plain shell may misread: ${JSON.stringify(odd[0])}. Keep it to plain ASCII.`);
  const unfilled = /__[A-Z]+__/.exec(out);
  if (unfilled) throw new Error(`${what} still has ${unfilled[0]} in it.`);
  return out;
}

/** A folder's files, as tar() takes them, the ones `isProgram` likes marked as programs. */
export function folderFiles(folder, isProgram) {
  const out = [];
  const walk = (dir) => {
    for (const e of readdirSync(dir, { withFileTypes: true })) {
      const p = join(dir, e.name);
      if (e.isDirectory()) walk(p);
      else {
        const name = relative(folder, p).split(sep).join("/");
        out.push({ name, data: readFileSync(p), run: isProgram(name) });
      }
    }
  };
  walk(folder);
  return out.sort((a, b) => (a.name < b.name ? -1 : 1));
}

/** The installer: the script, filled in by `script({ SUM, BYTES })`, and after its last line the folder, packed. */
export function selfExtracting(files, script, time) {
  const packed = gzipSync(tar(files, time), { level: 9 });
  const text = script({ SUM: createHash("sha256").update(packed).digest("hex"), BYTES: String(packed.length) });
  if (!text.endsWith("exit 0\n")) throw new Error("The installer's script must end with exit 0: what follows it isn't a script.");
  return Buffer.concat([Buffer.from(text, "latin1"), packed]);
}
