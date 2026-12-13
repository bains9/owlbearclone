// The local server's settings: one small file, settings.json, in its data folder.
//
//   port          where it listens on this computer (5230 unless you change it)
//   share         "this-computer" (the default): only this computer can open it.
//                 "home-network": other devices on your home network can too, over plain HTTP
//                 (src/worker/plainHttp.ts says what that means)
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

export const SHARES = ["this-computer", "home-network"];
export const DEFAULTS = { port: 5230, share: "this-computer", gmPassword: "", loadingLines: [] };
export const MIN_PASSWORD = 8;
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

/** Settings from whatever was kept, with anything missing or odd put back to its default. */
export function cleanSettings(raw) {
  const o = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw : {};
  return {
    port: Number.isInteger(o.port) && o.port > 0 && o.port < 65536 ? o.port : DEFAULTS.port,
    share: SHARES.includes(o.share) ? o.share : DEFAULTS.share,
    gmPassword: typeof o.gmPassword === "string" ? o.gmPassword : "",
    loadingLines: Array.isArray(o.loadingLines) ? o.loadingLines.filter((l) => typeof l === "string" && l.trim() !== "") : [],
    // Kept only when they were set: a file nobody touched stays as short as it was.
    ...(Number.isInteger(o.dungeonPort) && o.dungeonPort > 0 && o.dungeonPort < 65536 ? { dungeonPort: o.dungeonPort } : {}),
    ...(o.updates === "off" ? { updates: "off" } : {}),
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
export function passwordProblem(password) {
  if (password.length < MIN_PASSWORD) return `At least ${MIN_PASSWORD} characters, please.`;
  if (password.trim() !== password) return "No spaces at the start or the end, please.";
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
export async function askForPassword(dataDir) {
  if (!process.stdin.isTTY) {
    throw new Error(
      `No GM password has been chosen yet, and there's no keyboard here to ask at.\n` +
        `Run it once in a terminal to choose one, or put it in ${file(dataDir)} as "gmPassword" (at least ${MIN_PASSWORD} characters).`,
    );
  }
  console.log("\nWelcome to Tabletop. First, choose the GM's password: you'll sign in with it to make rooms.\n");
  for (;;) {
    const first = await typed("GM password: ");
    const problem = passwordProblem(first);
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

/** Also asked the first time: whether the home network may join. Returns what "share" becomes. */
export async function askForSharing(share = DEFAULTS.share) {
  const kept = share === "home-network";
  console.log("\nPlayers on their own phones, tablets and computers can join over your home network.");
  console.log("That's plain HTTP: only as private as the network is. Nobody outside it can join either way.\n");
  for (;;) {
    const yes = yesOrNo(await typed(`Let your home network in? ${kept ? "[Y/n]" : "[y/N]"} `, false), kept);
    if (yes !== null) return yes ? "home-network" : "this-computer";
    console.log("Please type y or n.");
  }
}
