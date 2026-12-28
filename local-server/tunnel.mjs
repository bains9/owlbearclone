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
import { existsSync, readFileSync, readlinkSync, realpathSync, rmSync, writeFileSync } from "node:fs";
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
    // However the launcher comes to exit, the tunnel goes with it. Its own stop (run.mjs) takes
    // a moment, and the runtime answers an interrupt, a hang-up or a request to end first, by
    // exiting at once: on Linux that left the tunnel running with nothing behind it (Windows
    // ends a program's children with it).
    const withTheLauncher = () => {
      if (!exited && child.pid) {
        try {
          child.kill();
        } catch {
          // Already gone.
        }
      }
    };
    process.on("exit", withTheLauncher);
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
      process.removeListener("exit", withTheLauncher);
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

/** A path as the system itself would name the file: a folder reached through a link is the folder. */
function real(path) {
  try {
    return realpathSync(path);
  } catch {
    return resolve(path);
  }
}
const samePath = (a, b) => (process.platform === "win32" ? real(a).toLowerCase() === real(b).toLowerCase() : real(a) === real(b));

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
 * How a link made this time is asked for (untilItAnswers): not until `wait` after it was made,
 * and for `tries` asks `every` apart. Its name takes a few seconds to exist (seen: about four),
 * and whoever looks it up before then is told there's no such name, which that resolver then
 * remembers for a minute (trycloudflare.com says 60 seconds). Asked at once and given up on
 * after thirty seconds, a working link was called dead: seen twice in three starts on Ubuntu
 * under WSL, 27 December 2026. So the first ask waits, and the asking outlasts the minute.
 */
export const MADE_LINK = { wait: 8000, tries: 45, every: 2000 };

/**
 * How a made link that hasn't answered in MADE_LINK's time is asked after that, with the table
 * already running (the sharer's `later`): every five seconds for a quarter of an hour. Since
 * 15 December 2026 Cloudflare has at times taken minutes to make a new link's name (its own
 * people say so: cloudflared issue 1835, where two to fourteen minutes were seen); on the 28th
 * here, links' names weren't there two and a half minutes on.
 */
export const SLOW_LINK = { tries: 180, every: 5000 };

/** How untilItAnswers asks then. `stop`: whether there's no point any more (the tunnel has gone, or the launcher is stopping). */
export function askingLater(stop) {
  return { tries: SLOW_LINK.tries, every: SLOW_LINK.every, stop };
}

/** How untilItAnswers asks: an address of the GM's own at once and briefly; a link made at `madeAt`, as MADE_LINK says. */
export function askingFor({ own, madeAt }) {
  return own ? {} : { notBefore: madeAt + MADE_LINK.wait, tries: MADE_LINK.tries, every: MADE_LINK.every };
}

/**
 * Asks the public address who it is until it answers as this running copy (the value the
 * launcher made at this start, which the app says back in /api/me), or gives up. A new address
 * takes a few seconds to exist (`notBefore`: the time before which it isn't asked at all, see
 * MADE_LINK), and an address of the GM's own may lead somewhere else entirely. `stop`: asked
 * before each ask, and true ends it there with no answer.
 */
export async function untilItAnswers(address, startId, { tries = 15, every = 2000, notBefore = 0, ask = fetch, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now, stop = () => false } = {}) {
  if (now() < notBefore) await sleep(notBefore - now());
  for (let i = 0; i < tries; i++) {
    if (stop()) return false;
    try {
      // An address that takes the request and never answers mustn't hold the table's start up.
      const res = await ask(`${address}/api/me`, { redirect: "manual", signal: AbortSignal.timeout(10_000) });
      if (res.status === 200 && (await res.json())?.start === startId) return true;
    } catch {
      // Not there yet, or not this table: asked again.
    }
    if (i < tries - 1) await sleep(every);
  }
  return false;
}

/** What Cloudflare's refusal for asking too often is turned into (whyItStopped): asking again only makes it longer. */
const TOO_MANY = /^Cloudflare isn't giving this computer a new link just now/;

/**
 * Keeps a table shared over the internet for as long as its launcher runs. The launcher gives
 * it four things to do the work with, so that all of this can be tried without a program:
 *
 *   open(onExit)     starts the tunnel program (startTunnel); resolves to { address, stop }
 *   answers(address) whether that address leads to this running copy (untilItAnswers)
 *   tell(address)    tells the app its public address, or null for none (the runtime's options)
 *   say(lines)       the window
 *   later(address, gone)  optional, for a link made this time: asks it for much longer (askingLater);
 *                    gone() says there's no point any more
 *
 * open() is called before the runtime starts, because the app is started knowing its address;
 * confirm() once it's up. The table counts as shared only after confirm() has had an answer.
 * From then on a tunnel that stops by itself is started again: up to five times in ten
 * minutes, with the app told when the address is a different one. Whenever it turns out not to
 * be shared, the app is told it has no public address, and the window says why.
 *
 * With `later`, a link that hasn't answered when confirm() has asked isn't given up on: confirm()
 * says { waiting: true }, the table starts for this computer, and the link is asked for in the
 * background. The window is told when it answers, or when it's given up on at last. The app
 * keeps the address meanwhile, since the link is asked for through the app.
 *
 * Whatever tunnel is alive, answered for or not, is the one stop() stops: there is never a
 * second, and never one this has lost track of.
 */
export function sharer({ open, answers, tell, say, notAnswering, later = null, sleep = (ms) => new Promise((r) => setTimeout(r, ms)), now = Date.now }) {
  /** The tunnel that's running, if one is. */
  let current = null;
  /** The address the app was last told. */
  let told = null;
  /** Shared, as far as anyone has been told: its address has answered, and nothing has gone wrong since. */
  let live = false;
  let stopping = false;
  let restarting = false;
  let why = null;
  const again = [];

  const start = async () => {
    const holder = { tunnel: null };
    const tunnel = await open(() => exited(holder.tunnel));
    holder.tunnel = tunnel;
    current = tunnel;
    return tunnel;
  };
  const drop = async (tunnel) => {
    if (current === tunnel) current = null;
    await tunnel.stop().catch(() => undefined);
  };
  /** Not shared after all: the app is told, and (unless the caller will) the window. */
  const unshare = async (reason, quiet = false) => {
    live = false;
    why = reason;
    try {
      await tell(null);
      told = null;
    } catch {
      // The runtime wouldn't take it: nothing leads here any more either way.
    }
    if (!quiet) say(notSharedLines(reason));
  };
  function exited(tunnel) {
    if (current === tunnel) current = null;
    if (live && !stopping && !restarting) void restart();
  }
  /** A link made at the start that hadn't answered in time: asked for longer, behind a table that's already running. */
  async function late(tunnel) {
    const led = await later(tunnel.address, () => stopping || current !== tunnel).catch(() => false);
    if (stopping) return;
    if (current !== tunnel) return void (await unshare("The tunnel stopped before its link started answering."));
    if (!led) {
      await drop(tunnel);
      return void (await unshare("The link still hadn't started answering after a quarter of an hour."));
    }
    live = true;
    say(["", "The link has started answering.", ...sharedLines({ address: tunnel.address, own: false })]);
  }
  async function restart() {
    restarting = true;
    const before = told;
    try {
      for (;;) {
        const t = now();
        while (again.length && t - again[0] > 600_000) again.shift();
        if (again.length >= 5) return void (await unshare("The tunnel keeps stopping."));
        again.push(t);
        say(["", "The way in from the internet has stopped. Starting it again…"]);
        await sleep(2000);
        if (stopping) return;
        let next;
        try {
          next = await start();
        } catch (err) {
          const message = err?.message ?? String(err);
          if (TOO_MANY.test(message)) return void (await unshare(message));
          say(["", `${message} Trying again in half a minute.`]);
          await sleep(30_000);
          if (stopping) return;
          continue;
        }
        if (stopping) return void (await drop(next));
        if (next.address !== told) {
          try {
            // The runtime starts again with the new address: open pages drop for a moment and come back.
            await tell(next.address);
            told = next.address;
          } catch {
            await drop(next);
            continue;
          }
        }
        let led = await answers(next.address);
        if (!led && later && !stopping && current === next) {
          say(["", "The new link hasn't started answering yet. Still trying…"]);
          led = await later(next.address, () => stopping || current !== next).catch(() => false);
        }
        if (stopping) return void (await drop(next));
        // It stopped again while its address was being asked: round once more.
        if (current !== next) continue;
        if (!led) {
          await drop(next);
          return void (await unshare(notAnswering));
        }
        say(next.address !== before ? movedLines(next.address) : ["", "It's back, at the same address.", ""]);
        return;
      }
    } finally {
      restarting = false;
    }
  }

  return {
    /** Before the runtime starts. { address } to start the app with, or { why } it isn't shared. */
    async open() {
      try {
        const tunnel = await start();
        told = tunnel.address;
        return { address: tunnel.address };
      } catch (err) {
        why = err?.message ?? String(err);
        return { why };
      }
    },
    /** Once the runtime is up. { address } when the address has answered as this copy, { waiting: true } when a made link is still being asked for, or { why } it isn't shared. */
    async confirm() {
      if (why) return { why };
      const tunnel = current;
      const early = "The tunnel stopped as soon as it started.";
      if (!tunnel) {
        await unshare(early, true);
        return { why };
      }
      const led = await answers(tunnel.address);
      if (current !== tunnel) await unshare(early, true);
      else if (!led && later) {
        void late(tunnel);
        return { waiting: true };
      } else if (!led) {
        await drop(tunnel);
        await unshare(notAnswering, true);
      } else live = true;
      return live ? { address: tunnel.address } : { why };
    },
    /** The address players have, while it's shared; otherwise null. */
    address: () => (live && current ? current.address : null),
    /** With the launcher: whatever tunnel is running goes first. */
    async stop() {
      stopping = true;
      live = false;
      const tunnel = current;
      current = null;
      await tunnel?.stop().catch(() => undefined);
    },
  };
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

/**
 * While the address is asked for (untilItAnswers), before the window has said anything else. A
 * link that never answers is asked for a minute and a half, and the table's own address isn't
 * shown until that's over: seen on 28 December 2026, when Cloudflare gave out links whose names
 * it never made, and the window sat at "Opening a way in" for 100 seconds.
 */
export function checkingLines({ own }) {
  return [own ? "Checking that your address leads to this table…" : "Checking that the link leads to this table. A new link can take a minute or two to start answering…"];
}

/** When a made link hasn't answered yet and the table has started without it (the sharer's `later`). */
export function waitingLines() {
  return [
    "",
    "  Not shared over the internet YET: the link hasn't started answering.",
    "  Cloudflare is sometimes slow to make a new link work (minutes, on a bad day). This keeps trying",
    "  for a quarter of an hour, and shows the link here when it works. Until then it's running for",
    "  this computer only.",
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
