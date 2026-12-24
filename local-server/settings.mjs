// The local server's settings: one small file, settings.json, in its data folder.
//
//   port          where it listens on this computer (5230 unless you change it)
//   share         "this-computer" (the default): only this computer can open it.
//                 "home-network": other devices on your home network can too, over plain HTTP
//                 (src/worker/plainHttp.ts says what that means)
//                 "internet": anyone with the link can, over HTTPS, through a tunnel this
//                 server runs (tunnel.mjs). It needs a GM password of 12 characters or more
//   publicAddress, tunnelToken
//                 only with "internet", and only as a pair: an address of the GM's own
//                 ("https://table.example.com") and the token of the Cloudflare tunnel they
//                 made for it. Without them an address is made each time it starts
//   gmPassword    the GM's password, asked for on the first run. It's kept as written, because
//                 the app compares what's typed with it: the file is for this user alone
//   loadingLines  lines shown under "Loading map…", one at a time (none by default)
//   dungeonPort   where Dungeon (the map maker) listens, when it's installed beside the app.
//                 Not there by default: the port after `port`
//   updates       "off": never ask whether there's a newer version (update.mjs). Not there by
//                 default: it asks when it starts
//
// The data folder also holds everything the app keeps (data/): rooms, uploaded files, the
// table's own things. Copying the whole folder, with the server stopped, is a backup of it all.

import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { homedir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";

export const SHARES = ["this-computer", "home-network", "internet"];
export const DEFAULTS = { port: 5230, share: "this-computer", gmPassword: "", loadingLines: [] };
export const MIN_PASSWORD = 8;
/** For a table shared over the internet: anyone with the link can try to guess it. */
export const MIN_PASSWORD_INTERNET = 12;
/**
 * The data folder's name. It stays this whatever the program comes to be called (product.mjs):
 * a new name mustn't lose anyone their rooms. The Windows installer tells people this folder.
 */
export const DATA_FOLDER = "Tabletop";

/** Where a user's Tabletop keeps its things, as each system would have it. TABLETOP_DATA names another folder. */
export function dataFolder(env = process.env, platform = process.platform, home = homedir()) {
  if (env.TABLETOP_DATA) return env.TABLETOP_DATA;
  if (platform === "win32") return join(env.LOCALAPPDATA || join(home, "AppData", "Local"), DATA_FOLDER);
  if (platform === "darwin") return join(home, "Library", "Application Support", DATA_FOLDER);
  return join(env.XDG_DATA_HOME || join(home, ".local", "share"), DATA_FOLDER.toLowerCase());
}

const file = (dataDir) => join(dataDir, "settings.json");

/** Names that only mean something inside a home network, or on this computer. */
const NOT_PUBLIC = /\.(local|lan|home|internal|home\.arpa|localhost)$/;

/** An address of the GM's own that the internet could reach, as "https://table.example.com", or null. */
export function cleanPublicAddress(raw) {
  if (typeof raw !== "string" || raw.length > 300) return null;
  let url;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  const name = url.hostname;
  if (url.protocol !== "https:" || url.username || url.password) return null;
  if (!name.includes(".") || name.includes(":") || /^[\d.]+$/.test(name) || NOT_PUBLIC.test(name)) return null;
  return url.origin;
}

/** A Cloudflare tunnel's token as it's copied from their dashboard, or null for anything that couldn't be one. */
export function cleanTunnelToken(raw) {
  if (typeof raw !== "string") return null;
  const token = raw.trim();
  return /^[A-Za-z0-9_\-+/=.]{40,4000}$/.test(token) ? token : null;
}

/** Settings from whatever was kept, with anything missing or odd put back to its default. */
export function cleanSettings(raw) {
  const o = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : {};
  const publicAddress = cleanPublicAddress(o.publicAddress);
  const tunnelToken = cleanTunnelToken(o.tunnelToken);
  return {
    port: Number.isInteger(o.port) && o.port > 0 && o.port < 65536 ? o.port : DEFAULTS.port,
    share: SHARES.includes(o.share) ? o.share : DEFAULTS.share,
    gmPassword: typeof o.gmPassword === "string" ? o.gmPassword : "",
    loadingLines: Array.isArray(o.loadingLines) ? o.loadingLines.filter((l) => typeof l === "string" && l.trim() !== "") : [],
    // Kept only when they were set: a file nobody touched stays as short as it was.
    ...(Number.isInteger(o.dungeonPort) && o.dungeonPort > 0 && o.dungeonPort < 65536 ? { dungeonPort: o.dungeonPort } : {}),
    ...(o.updates === "off" ? { updates: "off" } : {}),
    // A tunnel of the GM's own is both or neither: an address is no use without its token, nor a token without its address.
    ...(publicAddress && tunnelToken ? { publicAddress, tunnelToken } : {}),
  };
}

export function readSettings(dataDir) {
  if (!existsSync(file(dataDir))) return cleanSettings({});
  try {
    return cleanSettings(JSON.parse(readFileSync(file(dataDir), "utf8")));
  } catch (err) {
    throw new Error(`${file(dataDir)} isn't valid JSON (${err.message}). Fix it, or delete it to start again with a new password.`);
  }
}

export function writeSettings(dataDir, settings) {
  writeFileSync(file(dataDir), `${JSON.stringify(cleanSettings(settings), null, 2)}\n`, { mode: 0o600 });
  try {
    chmodSync(file(dataDir), 0o600);
  } catch {
    // Windows keeps a user's folder to that user already.
  }
}

/** Why a password won't do, or null when it will. */
export function passwordProblem(password, min = MIN_PASSWORD) {
  if (password.length < min) return `At least ${min} characters, please.`;
  if (password.trim() !== password) return "No spaces at the start or the end, please.";
  return null;
}

/** Why the table can't be shared the way its settings say, or null when it can. */
export function shareProblem(settings) {
  if (settings.share === "internet" && settings.gmPassword.length < MIN_PASSWORD_INTERNET) {
    return `Sharing over the internet needs a GM password of at least ${MIN_PASSWORD_INTERNET} characters, because anyone with the link can try to guess it. Start it with --setup to choose one.`;
  }
  return null;
}

/** One line typed at the keyboard, shown as stars when it's `hidden`. */
function typed(question, hidden = true) {
  return new Promise((resolve, reject) => {
    const rl = createInterface({ input: process.stdin, output: process.stdout, terminal: true });
    let asked = false;
    // Whatever is typed after the question is written as stars.
    rl._writeToOutput = (text) => {
      if (!hidden || !asked || /[\r\n]/.test(text)) rl.output.write(text);
      else rl.output.write("*".repeat(text.length));
    };
    rl.on("SIGINT", () => {
      rl.close();
      reject(new Error("Stopped before a password was chosen."));
    });
    rl.question(question, (answer) => {
      rl.close();
      resolve(answer);
    });
    asked = true;
  });
}

/**
 * The first run: the GM chooses their password, typed twice. With no keyboard to ask at (started
 * by something else), it says how to set one instead.
 */
export async function askForPassword(dataDir, { min = MIN_PASSWORD, why = null } = {}) {
  if (!process.stdin.isTTY) {
    throw new Error(
      `No GM password has been chosen yet, and there's no keyboard here to ask at.\n` +
        `Run it once in a terminal to choose one, or put it in ${file(dataDir)} as "gmPassword" (at least ${MIN_PASSWORD} characters).`,
    );
  }
  console.log(`\n${why ?? "Welcome to Tabletop. First, choose the GM's password: you'll sign in with it to make rooms."}\n`);
  for (;;) {
    const first = await typed("GM password: ");
    const problem = passwordProblem(first, min);
    if (problem) {
      console.log(problem);
      continue;
    }
    if ((await typed("Once more:   ")) !== first) {
      console.log("Those two didn't match. Try again.");
      continue;
    }
    return first;
  }
}

/** A yes or a no from what was typed, or null for neither. Just Enter is the one that's kept. */
export function yesOrNo(text, kept) {
  const t = text.trim().toLowerCase();
  if (!t) return kept;
  return /^(y|yes)$/.test(t) ? true : /^(n|no)$/.test(t) ? false : null;
}

/** Which way of sharing a typed 1, 2 or 3 means, or null for anything else. Just Enter is the one that's kept. */
export function shareChoice(text, kept) {
  const t = text.trim();
  if (!t) return kept;
  return /^[123]$/.test(t) ? SHARES[Number(t) - 1] : null;
}

/** Also asked the first time: who can join. Returns what "share" becomes. */
export async function askForSharing(share = DEFAULTS.share) {
  console.log("\nWho can join your table?");
  console.log("  1  Only this computer");
  console.log("  2  Devices on your home network (plain HTTP: only as private as the network is)");
  console.log("  3  Anyone you give the link to, over the internet\n");
  for (;;) {
    const choice = shareChoice(await typed(`Choose 1, 2 or 3 [${SHARES.indexOf(share) + 1}]: `, false), share);
    if (choice !== null) return choice;
    console.log("Please type 1, 2 or 3.");
  }
}

/**
 * Asked after "the internet" is chosen: whether the GM has an address of their own for the
 * table. Returns { publicAddress, tunnelToken }, or null for an address made each time it starts.
 * `kept` is the pair from before, if there was one: Enter keeps each part of it.
 */
export async function askForAddress(kept = null) {
  for (;;) {
    const own = yesOrNo(await typed(`\nDo you have a web address of your own for it? Most people don't: Tabletop makes one each time it starts. ${kept ? "[Y/n]" : "[y/N]"} `, false), !!kept);
    if (own === false) return null;
    if (own === true) break;
    console.log("Please type y or n.");
  }
  let publicAddress;
  for (;;) {
    const text = await typed(`Its address (like https://table.example.com)${kept ? ` [${kept.publicAddress}]` : ""}: `, false);
    publicAddress = !text.trim() && kept ? kept.publicAddress : cleanPublicAddress(text);
    if (publicAddress) break;
    console.log("That isn't an address the internet could reach. It starts with https:// and is a name, like https://table.example.com.");
  }
  for (;;) {
    const text = await typed(`The token of the Cloudflare tunnel you made for it${kept ? " [Enter keeps the one you gave before]" : ""}: `);
    const tunnelToken = !text.trim() && kept ? kept.tunnelToken : cleanTunnelToken(text);
    if (tunnelToken) return { publicAddress, tunnelToken };
    console.log("That doesn't look like a tunnel's token: it's one long run of letters and numbers, copied from Cloudflare's page for the tunnel.");
  }
}
