// The tunnel a table on its GM's own computer is shared over the internet through: Cloudflare's
// program, cloudflared, which an installed copy carries (package.mjs) and the launcher runs
// (run.mjs) when the GM has chosen "the internet" (settings.mjs).
//
// cloudflared connects out to Cloudflare and brings visitors back in to the app's own port on
// this computer, over HTTPS, at an address Cloudflare gives: a new one each time (a "Quick
// Tunnel", which needs no account), or always the same one when the GM has made a tunnel in
// their own Cloudflare account and given its token. Nothing is opened on the router, and the
// app still listens to this computer alone.
//
// It's started as a child of the launcher and stopped with it. It is never installed as a
// service, never updates itself (the version is the one the installer carried), and a token
// never goes on its command line, where other programs on the computer could read it.
//
// Everything about cloudflared is in this file. What it was seen to do is written down from
// trying it (2026-12-24): the address it prints, that it follows a configuration file in the
// user's own folder unless it's given another, and that it stops when its window closes.

import { execFileSync, spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync, readlinkSync, rmSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** The one cloudflared an installed copy carries. The sums are Cloudflare's own, from the release's notes. */
export const CLOUDFLARED = {
  version: "2026.12.2",
  windows: { file: "cloudflared-windows-amd64.exe", sha256: "6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264" },
  linux: { file: "cloudflared-linux-amd64", sha256: "758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2" },
};

/** The licence text of that cloudflared, as it is at its version in Cloudflare's own repository. */
const CLOUDFLARED_LICENCE = "58d1e17ffe5109a7ae296caafcadfdbe6a7d176f0bc4ab01e12a689b0499d8bd";

/**
 * For whoever builds an installer (package.mjs): Cloudflare's tunnel program for a system, and
 * its licence. Where each comes from, what it's kept as once fetched, the checksum it must
 * have, and where the program goes in the folder (`at`: where tunnelProgram looks).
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
 * The configuration cloudflared is started with. Given none, it reads one from the user's own
 * .cloudflared folder if there is one, and a Quick Tunnel then sends visitors by that file's
 * rules and not to the table. An empty file would do, but cloudflared prints an error about it.
 */
export const TUNNEL_CONFIG = "# Tabletop starts cloudflared with this file, so that no other configuration is read.\nno-autoupdate: true\n";

/** Where it is in an installed copy. TABLETOP_CLOUDFLARED names another (a copy run from a checkout, and tests). */
export function tunnelProgram(programDir, platform = process.platform, env = process.env) {
  return env.TABLETOP_CLOUDFLARED || join(programDir, "cloudflared", platform === "win32" ? "cloudflared.exe" : "cloudflared");
}

/** What to start it with. A token goes in the environment, never among the arguments. */
export function tunnelCommand({ port, token = null, config = null }) {
  const first = ["tunnel", "--no-autoupdate", ...(config ? ["--config", config] : [])];
  return token ? { args: [...first, "run"], env: { TUNNEL_TOKEN: token } } : { args: [...first, "--url", `http://127.0.0.1:${port}`], env: {} };
}

/** The address a Quick Tunnel prints, from its output so far, or null. */
export function addressIn(text) {
  for (const m of text.matchAll(/https:\/\/([a-z0-9-]+)\.trycloudflare\.com\b/g)) {
    // The service that hands addresses out is at one of its own, and is mentioned when it's slow or failing.
    if (m[1] !== "api") return m[0];
  }
  return null;
}

/** A line of cloudflared's, without the time and the level it starts with. */
function bare(line) {
  return line.replace(/^\S+Z\s+/, "").replace(/^(INF|ERR|WRN|DBG|FTL)\s+/, "").trim();
}

/** Why it gave up, from what it said: its last line that reports a failure. */
function whyItStopped(output) {
  // Cloudflare gives a computer only so many new addresses in a while, and then turns the next request down.
  if (/provisioning failed with status 429|429 Too Many Requests/i.test(output)) {
    return "Cloudflare isn't giving this computer a new link just now: it has been asked for too many in a short time. Wait an hour or so and start Tabletop again.";
  }
  const lines = output.split(/\r?\n/).filter((l) => /\b(ERR|FTL)\b|failed/i.test(l));
  const last = lines.length ? bare(lines[lines.length - 1]) : "";
  return last ? `The tunnel didn't start: ${last}` : "The tunnel didn't start.";
}

function alive(pid) {
  try {
    process.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
}

/** Ends a program that didn't end when asked, and whatever it started. */
function endHard(pid) {
  try {
    if (process.platform === "win32") spawnSync("taskkill", ["/F", "/T", "/PID", String(pid)], { stdio: "ignore", windowsHide: true });
    else process.kill(pid, "SIGKILL");
  } catch {
    // Gone already.
  }
}

async function untilGone(pid, ms) {
  for (let waited = 0; waited < ms && alive(pid); waited += 50) await new Promise((r) => setTimeout(r, 50));
  return !alive(pid);
}

/**
 * Starts the tunnel. Resolves once its address is known: read from what it prints, or, with a
 * token, the `address` the GM gave, once it says it's connected. Rejects with words for the
 * window when it can't: the program isn't there, it gave up, or `wait` milliseconds passed.
 *
 * `onExit` is called if it later stops by itself, not when stop() ended it. `pidFile` gets
 * which program this is, for a later start to find it if this one is killed outright
 * (stopLeftover). `configFile` is written and named to it (TUNNEL_CONFIG says why).
 * `env` is added to this process's own for it.
 */
export function startTunnel({ exe, port, token = null, address = null, wait = 30_000, onExit = () => {}, pidFile = null, configFile = null, env = {} }) {
  return new Promise((done, fail) => {
    const all = { ...process.env, ...env };
    if (configFile) writeFileSync(configFile, TUNNEL_CONFIG);
    const command = tunnelCommand({ port, token, config: configFile });
    // Only tests set this: a stand-in program, run by Node, needs its script named first.
    const before = all.TABLETOP_CLOUDFLARED_ARGS ? JSON.parse(all.TABLETOP_CLOUDFLARED_ARGS) : [];
    let child;
    try {
      child = spawn(exe, [...before, ...command.args], { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...all, ...command.env } });
    } catch {
      fail(new Error("The tunnel program isn't in this copy of Tabletop."));
      return;
    }
    let output = "";
    let settled = false;
    let stopped = false;
    let exited = false;
    const forget = () => {
      if (pidFile) rmSync(pidFile, { force: true });
    };
    const giveUp = (message) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      stopped = true;
      if (!exited && child.pid) endHard(child.pid);
      forget();
      fail(new Error(message));
    };
    const stop = async () => {
      stopped = true;
      if (!exited && child.pid) {
        child.kill();
        if (!(await untilGone(child.pid, 5000))) {
          endHard(child.pid);
          await untilGone(child.pid, 5000);
        }
      }
      forget();
    };
    const read = (chunk) => {
      // Only its last stretch is kept: it talks for as long as it runs.
      output = (output + chunk).slice(-20_000);
      if (settled) return;
      const found = token ? (/Registered tunnel connection/.test(output) ? address : null) : addressIn(output);
      if (!found) return;
      settled = true;
      clearTimeout(timer);
      done({ address: found, pid: child.pid, stop });
    };
    const timer = setTimeout(() => giveUp(token ? "The tunnel didn't connect in time." : "The tunnel didn't give an address in time."), wait);
    child.stdout.on("data", read);
    child.stderr.on("data", read);
    child.on("error", (err) => giveUp(err?.code === "ENOENT" ? "The tunnel program isn't in this copy of Tabletop." : `The tunnel program couldn't be started: ${err?.message ?? err}`));
    child.on("exit", () => {
      exited = true;
      if (!settled) giveUp(whyItStopped(output));
      else if (!stopped) {
        forget();
        onExit();
      }
    });
    if (pidFile && child.pid) writeFileSync(pidFile, JSON.stringify({ pid: child.pid, exe }));
  });
}

/** The program a running process is, as a path, or null when it can't be told. */
function programOf(pid) {
  try {
    if (process.platform === "win32") {
      const out = execFileSync("powershell.exe", ["-NoProfile", "-NonInteractive", "-Command", `(Get-Process -Id ${Number(pid)} -ErrorAction SilentlyContinue).Path`], { encoding: "utf8", windowsHide: true, timeout: 15_000 });
      return out.trim() || null;
    }
    if (process.platform === "linux") return readlinkSync(`/proc/${Number(pid)}/exe`);
    return execFileSync("ps", ["-p", String(Number(pid)), "-o", "comm="], { encoding: "utf8", timeout: 15_000 }).trim() || null;
  } catch {
    return null;
  }
}

const samePath = (a, b) => (process.platform === "win32" ? resolve(a).toLowerCase() === resolve(b).toLowerCase() : resolve(a) === resolve(b));

/**
 * Stops a tunnel that a copy killed outright left behind: the one `pidFile` names, if it's
 * still running and still `exe`. A process number is used again once its program has gone, so
 * anything that isn't this very program is left alone. The file is cleared either way.
 * Returns whether one was stopped.
 */
export async function stopLeftover(pidFile, exe) {
  if (!existsSync(pidFile)) return false;
  let pid = null;
  try {
    pid = JSON.parse(readFileSync(pidFile, "utf8")).pid;
  } catch {
    // Not what was written there: nothing to go by.
  }
  rmSync(pidFile, { force: true });
  if (!Number.isInteger(pid) || pid <= 0 || !alive(pid)) return false;
  const program = programOf(pid);
  if (!program || !samePath(program, exe)) return false;
  endHard(pid);
  return untilGone(pid, 5000);
}

/**
 * Asks the public address who it is until it answers as this running copy (the value the
 * launcher made at this start, which the app says back in /api/me), or gives up. A new address
 * takes a few seconds to exist, and an address of the GM's own may lead somewhere else entirely.
 */
export async function untilItAnswers(address, startId, { tries = 15, every = 2000, ask = fetch } = {}) {
  for (let i = 0; i < tries; i++) {
    try {
      const res = await ask(`${address}/api/me`, { redirect: "manual" });
      if (res.status === 200 && (await res.json())?.start === startId) return true;
    } catch {
      // Not there yet, or not this table: asked again.
    }
    if (i < tries - 1) await new Promise((r) => setTimeout(r, every));
  }
  return false;
}

/** The window's lines for a table shared over the internet. `own`: at an address of the GM's own, which stays. */
export function sharedLines({ address, own }) {
  return [
    "",
    "  For players, over the internet:",
    `            ${address}`,
    "",
    ...(own
      ? []
      : [
          "  This address lasts until you close this window. Next time it will be a different one:",
          "  send players the new link, and they join as new people (the guide says what that means,",
          "  and how to have an address that stays).",
        ]),
    "  Anyone who has this address can reach your table's sign-in page, and any room they know the link of.",
  ];
}

/** When the GM chose the internet and it couldn't be done. */
export function notSharedLines(why) {
  return ["", `  NOT shared over the internet: ${why}`, "  It's running for this computer only. Close this window and start it again to try once more."];
}

/** When an address made for this run has been replaced by another while it runs. */
export function movedLines(address) {
  return ["", "*** The link for players has CHANGED. The old one no longer works. The new one:", `            ${address}`, ""];
}
