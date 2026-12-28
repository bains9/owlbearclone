// Tabletop on your own computer: runs the built app (dist/, as `npm run build` makes it) on
// Cloudflare's open-source Workers runtime, with everything it keeps in a folder on this
// computer instead of on Cloudflare. The app is the same files a deploy sends; this only
// stands in for what Cloudflare provides (rooms and their storage, uploaded files, the static
// pages), through miniflare and workerd.
//
//   node local-server/run.mjs                   this computer only: http://localhost:5230
//   node local-server/run.mjs --port 8080       another port, this time
//   node local-server/run.mjs --share home-network   other devices on the home network too, this time
//   node local-server/run.mjs --share internet       anyone with the link, over the internet, this time
//   node local-server/run.mjs --data <folder>   where its data goes (settings.mjs says the default)
//   node local-server/run.mjs --app <folder>    the built app (default: dist, beside this folder)
//   node local-server/run.mjs --open            open the start page in the browser once it's up
//                                               (not with BROWSER=none set, as other tools take it)
//   node local-server/run.mjs --setup           choose the GM's password, and who may join, again
//   node local-server/run.mjs --update          look for a newer version now, and put it in
//   node local-server/run.mjs --dungeon <folder>     a built Dungeon (default: dist-dungeon, beside this folder)
//   node local-server/run.mjs --dungeon-port 8081    Dungeon's port, this time (default: the one after --port)
//
// The first run asks for a GM password and who can join, and keeps both, with the other
// settings, in settings.json in the data folder (settings.mjs). Ctrl+C stops it; everything is
// saved as it goes.
//
// Shared over the internet, it runs Cloudflare's tunnel program beside the app (tunnel.mjs) and
// shows the HTTPS link players open. The app still listens to this computer alone.
//
// Dungeon, the map maker, runs beside the app when it's there (an installed copy has it): at
// a port of its own, signed in to through the app, its maps in the same data folder.
//
// An installed copy asks, when it starts, whether there's a newer version (update.mjs).

import { existsSync, mkdirSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { createSocket } from "node:dgram";
import { createServer } from "node:net";
import { networkInterfaces } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline";
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { DUNGEON_WORKER, homeAddresses, serverOptions, untilCron } from "./options.mjs";
import { listenOnlyHere } from "./private.mjs";
import { MIN_PASSWORD_INTERNET, SHARES, askForAddress, askForPassword, askForSharing, dataFolder, readSettings, shareProblem, writeSettings } from "./settings.mjs";
import { askingFor, askingLater, checkingLines, notSharedLines, sharedLines, sharer, startTunnel, stopLeftover, tunnelProgram, untilItAnswers, waitingLines } from "./tunnel.mjs";
import { READY, checkForUpdate, clearDownloads, fetchInstaller, handOver, readInstalled, readSource, systemName, versionLabel } from "./update.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
/** The program's folder: in an installed copy, where installed.json and update.json are. */
const PROGRAM = resolve(HERE, "..");
/** How many lines at the top of this file are its help. */
const HELP_LINES = 30;

function args(argv) {
  const out = { open: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--open") out.open = true;
    else if (a === "--setup") out.setup = true;
    else if (a === "--update") out.update = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else if (["--port", "--data", "--app", "--share", "--dungeon", "--dungeon-port"].includes(a)) {
      if (argv[i + 1] === undefined) throw new Error(`${a} needs something after it. Try --help.`);
      out[a.slice(2)] = argv[++i];
    } else throw new Error(`Not an option: ${a}. Try --help.`);
  }
  return out;
}

function openInBrowser(url) {
  // On a computer with no screen, or for someone who'd rather open it themselves.
  if (process.env.BROWSER === "none") return;
  const [cmd, a] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, a, { stdio: "ignore", detached: true });
    child.on("error", () => undefined);
    child.unref();
  } catch {
    // No browser to open: the address is on the screen.
  }
}

/**
 * The address this computer reaches the rest of its network from, or null when it's on none.
 * Nothing is sent: a UDP socket pointed at an address kept for examples only has the system
 * choose which of this computer's own addresses it would use.
 */
function mainAddress() {
  return new Promise((done) => {
    const socket = createSocket("udp4");
    const finish = (address) => {
      socket.close();
      done(address);
    };
    socket.once("error", () => finish(null));
    socket.connect(9, "192.0.2.1", () => finish(socket.address().address));
  });
}

/** Whether something is listening already where the runtime is about to, so it can be said which port and whose. */
function taken(port, host) {
  return new Promise((done) => {
    const probe = createServer();
    probe.once("error", (err) => done(err?.code === "EADDRINUSE"));
    probe.once("listening", () => probe.close(() => done(false)));
    probe.listen(port, host);
  });
}

function portNumber(raw, whose) {
  const n = Number(raw);
  if (!Number.isInteger(n) || n < 1 || n > 65535) throw new Error(`"${raw}" isn't a port number${whose ? ` (${whose})` : ""}.`);
  return n;
}

/** A download's progress, said a line at a time as it passes each tenth. */
function tenths(say) {
  let last = 0;
  return (done, total) => {
    const tenth = Math.floor((done / total) * 10);
    if (tenth <= last) return;
    last = tenth;
    say(`  ${tenth * 10}%`);
  };
}

/**
 * Fetches a newer version's installer, checks it, and leaves it for the script that started
 * this (update.mjs says how). Returns where it is.
 */
async function fetchUpdate(source, release, dataDir) {
  console.log(`\nFetching ${versionLabel(release)} (${(release.file.size / 1048576).toFixed(0)} MB)…`);
  const installer = await fetchInstaller({ source, release, folder: join(dataDir, "updates"), progress: tenths(console.log) });
  handOver(PROGRAM, installer);
  return installer;
}

async function main() {
  const opt = args(process.argv.slice(2));
  if (opt.help) {
    const top = readFileSync(fileURLToPath(import.meta.url), "utf8").split(/\r?\n/).slice(0, HELP_LINES);
    console.log(top.map((l) => l.replace(/^\/\/ ?/, "")).join("\n"));
    return;
  }
  const appDir = resolve(opt.app ?? join(HERE, "..", "dist"));
  const dataDir = resolve(opt.data ?? dataFolder());
  mkdirSync(dataDir, { recursive: true });

  const settings = readSettings(dataDir);
  if (opt.port !== undefined) settings.port = portNumber(opt.port);
  if (opt["dungeon-port"] !== undefined) settings.dungeonPort = portNumber(opt["dungeon-port"], "Dungeon's");
  if (opt.share !== undefined) {
    if (!SHARES.includes(opt.share)) throw new Error(`--share takes ${SHARES.slice(0, -1).join(", ")} or ${SHARES.at(-1)}.`);
    settings.share = opt.share;
  }

  // What this copy is and where it looks for newer ones: only an installed copy has either.
  const installed = readInstalled(PROGRAM);
  const source = installed && systemName() ? readSource(PROGRAM) : null;
  const updates = source && settings.updates !== "off" ? source : null;
  // Started again by the script that has just run an update's installer: it sets this to the version it was
  // ("2026.12.13 abc1234": no brackets, since the Windows script sets it from inside a pair).
  const before = process.env.TABLETOP_UPDATED?.trim();
  const was = before === undefined ? "" : before.replace(/^(\S+) (\S+)$/, "$1 ($2)");
  if (opt.update && before === undefined) {
    if (!installed || !source) console.log("\nThis copy wasn't built to look for updates. To update it, run a newer installer: your rooms and settings stay.");
    else {
      console.log("\nLooking for a newer version…");
      const release = await checkForUpdate({ source, installed });
      if (!release) console.log(`This is the newest: ${versionLabel(installed)}.`);
      else {
        const installer = await fetchUpdate(source, release, dataDir);
        console.log(`\nIt's fetched and checked. Installing it now.\n(If nothing more happens, run it yourself: ${installer})`);
        process.exit(READY);
      }
    }
  }

  if (opt.setup || !settings.gmPassword) {
    // Only what's kept: an option given for this run isn't written down, nor asked about.
    const kept = readSettings(dataDir);
    kept.gmPassword = settings.gmPassword = await askForPassword(dataDir);
    if (opt.share === undefined) {
      kept.share = settings.share = await askForSharing(kept.share);
      if (kept.share === "internet") {
        // An address of the GM's own, with its tunnel's token, or neither: one is then made each time.
        const own = await askForAddress(kept.publicAddress ? { publicAddress: kept.publicAddress, tunnelToken: kept.tunnelToken } : null);
        for (const key of ["publicAddress", "tunnelToken"]) {
          if (own) kept[key] = settings[key] = own[key];
          else {
            delete kept[key];
            delete settings[key];
          }
        }
      }
    }
    if (settings.share === "internet" && settings.gmPassword.length < MIN_PASSWORD_INTERNET) {
      const why = `Sharing over the internet needs a GM password of at least ${MIN_PASSWORD_INTERNET} characters, because anyone with the link can try to guess it. Choose a longer one.`;
      kept.gmPassword = settings.gmPassword = await askForPassword(dataDir, { min: MIN_PASSWORD_INTERNET, why });
    }
    writeSettings(dataDir, kept);
  }

  // Dungeon, when a built one is there: an installed copy has it beside the app.
  const dungeonAt = resolve(opt.dungeon ?? join(HERE, "..", "dist-dungeon"));
  const dungeonDir = existsSync(join(dungeonAt, DUNGEON_WORKER, "wrangler.json")) ? dungeonAt : null;
  if (opt.dungeon !== undefined && !dungeonDir) throw new Error(`There's no built Dungeon in ${dungeonAt}.`);

  const others = settings.share === "home-network" ? homeAddresses(networkInterfaces(), settings.port, await mainAddress()) : [];

  // A value of this start's own, which the app says back: how the public address is known to lead here.
  const startId = randomUUID();
  const internet = settings.share === "internet";
  // The GM's own address, which stays; without one, an address is made each time.
  const ownAddress = internet && settings.publicAddress && settings.tunnelToken ? settings.publicAddress : null;
  const optionsFor = (publicAddress) => serverOptions({ appDir, dataDir, settings, address: others[0], dungeonDir, publicAddress, startId });
  const first = optionsFor(null);

  // Said by port, and whose, before the runtime finds out in its own words. And before anything is done
  // about tunnels: a second Tabletop started by mistake stops here, with the first one's way in untouched.
  if (await taken(settings.port, first.runtime.host)) {
    throw new Error(`Port ${settings.port} is taken, perhaps by a Tabletop that's already running. Close that one, or start this one on another port: --port ${settings.port + 10}`);
  }
  if (first.dungeonPort && (await taken(first.dungeonPort, first.runtime.host))) {
    throw new Error(`Port ${first.dungeonPort} is taken, and Dungeon would be there. Close what has it, or give Dungeon another: --dungeon-port ${first.dungeonPort + 10}`);
  }

  // The tunnel, for a table shared over the internet (tunnel.mjs). One a copy that was killed outright left
  // running is stopped first, however this one is shared.
  const exe = tunnelProgram(PROGRAM);
  const pidFile = join(dataDir, "tunnel.json");
  await stopLeftover(pidFile, exe);
  let mf = null;
  let stopping = false;
  // Why it can't be shared goes to the window, and the table starts all the same, for this computer.
  let notShared = internet ? shareProblem(settings) : null;
  /** When the tunnel last had its address: a link made this time isn't asked for at once (tunnel.mjs MADE_LINK). */
  let madeAt = 0;
  const share =
    internet && !notShared
      ? sharer({
          open: (onExit) =>
            startTunnel({ exe, port: settings.port, token: ownAddress ? settings.tunnelToken : null, address: ownAddress, pidFile, configFile: join(dataDir, "tunnel.yml"), onExit }).then((t) => {
              madeAt = Date.now();
              return t;
            }),
          answers: (address) => untilItAnswers(address, startId, askingFor({ own: !!ownAddress, madeAt })),
          // A link made this time that hasn't answered by then is asked for longer, with the table running: Cloudflare can be minutes making its name.
          later: ownAddress ? undefined : (address, gone) => untilItAnswers(address, startId, askingLater(gone)),
          tell: (address) => mf.setOptions(convertV4MiniflareOptions(optionsFor(address).runtime)),
          say: (lines) => console.log(lines.join("\n")),
          notAnswering: ownAddress
            ? `Your address didn't answer as this table. Look at the tunnel's address in Cloudflare, and that it sends visitors to http://localhost:${settings.port}.`
            : "The link didn't answer as this table.",
        })
      : null;
  let opened = null;
  if (share) {
    console.log("\nOpening a way in from the internet…");
    opened = await share.open();
    if (opened.why) notShared = opened.why;
  }

  // The app is started knowing the address the tunnel has, if it has one.
  const { runtime, crons, home, dungeonPort } = opened?.address ? optionsFor(opened.address) : first;
  let url;
  try {
    listenOnlyHere();
    mf = new Miniflare(convertV4MiniflareOptions(runtime));
    url = await mf.ready;
    // Dungeon's own way in is a second door, opened with the first: asked for here, so a fault there shows now.
    if (dungeonPort) await mf.unsafeGetDirectURL(runtime.workers[1].name);
  } catch (err) {
    // Whatever stops the table starting, the way in from the internet isn't left open behind it.
    await share?.stop();
    await mf?.dispose().catch(() => undefined);
    if (/EADDRINUSE|address already in use|in use/i.test(String(err?.message ?? err))) {
      throw new Error(`Port ${settings.port}${dungeonPort ? ` or ${dungeonPort}` : ""} is taken, perhaps by a Tabletop that's already running. Close that one, or start this one on another port: --port ${settings.port + 10}`);
    }
    throw err;
  }

  // The link is shown only once the public address has answered as this very copy.
  let link = null;
  /** A made link that hasn't answered yet: the table starts without it, and the window says when it does (tunnel.mjs). */
  let waiting = false;
  if (share && !notShared) {
    console.log(checkingLines({ own: !!ownAddress }).join("\n"));
    const confirmed = await share.confirm();
    if (confirmed.address) link = confirmed.address;
    else if (confirmed.waiting) waiting = true;
    else notShared = confirmed.why;
  }

  const address = `http://localhost:${url.port}`;
  console.log(
    [
      "",
      `Tabletop${installed ? ` ${versionLabel(installed)}` : ""} is running on this computer.`,
      "",
      `  Open:     ${address}`,
      ...(dungeonPort ? [`  Dungeon:  http://localhost:${dungeonPort}   (the map maker${internet ? ", on this computer only" : ""}: the Dungeon button on Tabletop's start page opens it)`] : []),
      ...(home
        ? others.length
          ? ["", `  On other devices on your home network${others.length > 1 ? ", the first of these that works" : ""}:`, ...others.map((a) => `            ${a}`), "  (Your firewall may ask about \"workerd\", the program that runs it: allow it, or they can't connect. Voice chat only works on this computer: browsers want HTTPS for microphones.)"]
          : ["", "  It's shared with your home network, but this computer has no home-network address just now."]
        : []),
      ...(internet ? (link ? sharedLines({ address: link, own: !!ownAddress }) : waiting ? waitingLines() : notSharedLines(notShared)) : []),
      `  Data:     ${dataDir}`,
      `  Guide:    ${address}/guide#own-computer`,
      "",
      "Sign in as the GM with the password you chose. Press Ctrl+C here to stop it.",
      "",
    ].join("\n"),
  );
  // After an update the GM's tab is still open, and finds the new version by itself.
  if (opt.open && before === undefined) openInBrowser(address);

  // What Cloudflare's clock would do: the app's nightly job (its backup into Google Drive, once that's set up).
  const timers = new Set();
  const nightly = (cron) => {
    const wait = untilCron(cron);
    if (wait === null) return;
    const t = setTimeout(async () => {
      timers.delete(t);
      try {
        // The runtime's own address for it (miniflare's; test/localNightly.test.ts holds the two together). Any
        // other address is answered by the app's own pages, with the job not run: so the answer is looked at.
        const answer = await mf.dispatchFetch(`http://localhost/cdn-cgi/local/scheduled?cron=${encodeURIComponent(cron)}`);
        if (!answer.ok) throw new Error(`the runtime answered ${answer.status}`);
        if ((answer.headers.get("Content-Type") ?? "").includes("text/html")) throw new Error("the runtime didn't take it (the app's own page answered)");
      } catch (err) {
        console.error(`The nightly job didn't run: ${err?.message ?? err}`);
      }
      nightly(cron);
    }, wait);
    timers.add(t);
  };
  for (const cron of crons) nightly(cron);

  const stop = async (code = 0) => {
    if (stopping) return;
    stopping = true;
    console.log("\nStopping…");
    for (const t of timers) clearTimeout(t);
    // The way in from the internet goes first, then the table.
    await share?.stop();
    await mf.dispose().catch(() => undefined);
    process.exit(code);
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(signal, () => void stop());

  // Newer versions. Said here and no more: the GM chooses when, since it stops the table for a minute.
  if (before !== undefined && installed) {
    if (was === versionLabel(installed)) console.log(`The update wasn't put in, so this is still ${was}. Running the newest installer by hand does the same job.\n`);
    else {
      console.log(`Updated${was ? ` from ${was}` : ""} to ${versionLabel(installed)}. Your rooms and settings are as they were.\n`);
      clearDownloads(join(dataDir, "updates"));
    }
  } else if (updates) {
    checkForUpdate({ source: updates, installed })
      .then((release) => {
        if (!release || stopping) return;
        const lines = ["", `A newer version is out: ${versionLabel(release)}.`, ...release.notes.map((n) => `  - ${n}`)];
        if (!process.stdin.isTTY) {
          console.log([...lines, "To put it in, stop this and start it with --update. Your rooms and settings stay.", ""].join("\n"));
          return;
        }
        console.log([...lines, "To put it in now, type u and press Enter here. It stops the table for about a minute; your rooms and settings stay.", ""].join("\n"));
        let fetching = false;
        // Not as a terminal, so Ctrl+C still stops the server as it did.
        createInterface({ input: process.stdin, terminal: false }).on("line", async (line) => {
          if (line.trim().toLowerCase() !== "u" || fetching || stopping) return;
          fetching = true;
          try {
            const installer = await fetchUpdate(updates, release, dataDir);
            console.log(`\nIt's fetched and checked. Stopping to install it.\n(If nothing more happens, run it yourself: ${installer})`);
            await stop(READY);
          } catch (err) {
            fetching = false;
            console.log(`\nThe update wasn't fetched: ${err?.message ?? err}\nNothing has changed. Type u to try again.\n`);
          }
        });
      })
      // No network, or nothing to believe: the table runs either way, and the next start asks again.
      .catch(() => undefined);
  }
}

main().catch((err) => {
  console.error(`\n${err?.message ?? err}\n`);
  process.exit(1);
});
