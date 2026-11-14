// Tabletop on your own computer: runs the built app (dist/, as `npm run build` makes it) on
// Cloudflare's open-source Workers runtime, with everything it keeps in a folder on this
// computer instead of on Cloudflare. The app is the same files a deploy sends; this only
// stands in for what Cloudflare provides (rooms and their storage, uploaded files, the static
// pages), through miniflare and workerd.
//
//   node local-server/run.mjs                   this computer only: http://localhost:5230
//   node local-server/run.mjs --port 8080       another port, this time
//   node local-server/run.mjs --share home-network   other devices on the home network too, this time
//   node local-server/run.mjs --data <folder>   where its data goes (settings.mjs says the default)
//   node local-server/run.mjs --app <folder>    the built app (default: dist, beside this folder)
//   node local-server/run.mjs --open            open the start page in the browser once it's up
//
// The first run asks for a GM password and keeps it, with the other settings, in settings.json
// in the data folder (settings.mjs). Ctrl+C stops it; everything is saved as it goes.

import { mkdirSync, readFileSync } from "node:fs";
import { spawn } from "node:child_process";
import { networkInterfaces } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { Miniflare, convertV4MiniflareOptions } from "miniflare";
import { homeAddresses, serverOptions, untilCron } from "./options.mjs";
import { SHARES, askForPassword, dataFolder, readSettings, writeSettings } from "./settings.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
/** How many lines at the top of this file are its help. */
const HELP_LINES = 15;

function args(argv) {
  const out = { open: false };
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i];
    if (a === "--open") out.open = true;
    else if (a === "--help" || a === "-h") out.help = true;
    else if (["--port", "--data", "--app", "--share"].includes(a)) {
      if (argv[i + 1] === undefined) throw new Error(`${a} needs something after it. Try --help.`);
      out[a.slice(2)] = argv[++i];
    } else throw new Error(`Not an option: ${a}. Try --help.`);
  }
  return out;
}

function openInBrowser(url) {
  const [cmd, a] = process.platform === "win32" ? ["cmd", ["/c", "start", "", url]] : process.platform === "darwin" ? ["open", [url]] : ["xdg-open", [url]];
  try {
    const child = spawn(cmd, a, { stdio: "ignore", detached: true });
    child.on("error", () => undefined);
    child.unref();
  } catch {
    // No browser to open: the address is on the screen.
  }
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
  if (opt.port !== undefined) settings.port = Number(opt.port);
  if (!Number.isInteger(settings.port) || settings.port < 1 || settings.port > 65535) throw new Error(`"${opt.port}" isn't a port number.`);
  if (opt.share !== undefined) {
    if (!SHARES.includes(opt.share)) throw new Error(`--share takes ${SHARES.join(" or ")}.`);
    settings.share = opt.share;
  }
  if (!settings.gmPassword) {
    settings.gmPassword = await askForPassword(dataDir);
    // Only what's kept: an option given for this run isn't written down.
    writeSettings(dataDir, { ...readSettings(dataDir), gmPassword: settings.gmPassword });
  }

  const { runtime, crons, home } = serverOptions({ appDir, dataDir, settings });
  const mf = new Miniflare(convertV4MiniflareOptions(runtime));
  let url;
  try {
    url = await mf.ready;
  } catch (err) {
    await mf.dispose().catch(() => undefined);
    if (/EADDRINUSE|address already in use|in use/i.test(String(err?.message ?? err))) {
      throw new Error(`Port ${settings.port} is taken, perhaps by a Tabletop that's already running. Close that one, or start this one on another port: --port ${settings.port + 1}`);
    }
    throw err;
  }

  const address = `http://localhost:${url.port}`;
  const others = home ? homeAddresses(networkInterfaces(), url.port) : [];
  console.log(
    [
      "",
      "Tabletop is running on this computer.",
      "",
      `  Open:   ${address}`,
      ...(home
        ? others.length
          ? ["", "  On other devices on your home network, one of:", ...others.map((a) => `          ${a}`), "  (Your firewall may ask whether to allow it. Voice chat only works on this computer: browsers want HTTPS for microphones.)"]
          : ["", "  It's shared with your home network, but this computer has no home-network address just now."]
        : []),
      `  Data:   ${dataDir}`,
      "",
      "Sign in as the GM with the password you chose. Press Ctrl+C here to stop it.",
      "",
    ].join("\n"),
  );
  if (opt.open) openInBrowser(address);

  // What Cloudflare's clock would do: the app's nightly job (its backup into Google Drive, once that's set up).
  const timers = new Set();
  const nightly = (cron) => {
    const wait = untilCron(cron);
    if (wait === null) return;
    const t = setTimeout(async () => {
      timers.delete(t);
      try {
        await mf.dispatchFetch(`http://localhost/cdn-cgi/handler/scheduled?cron=${encodeURIComponent(cron)}`);
      } catch (err) {
        console.error(`The nightly job didn't run: ${err?.message ?? err}`);
      }
      nightly(cron);
    }, wait);
    timers.add(t);
  };
  for (const cron of crons) nightly(cron);

  let stopping = false;
  const stop = async () => {
    if (stopping) return;
    stopping = true;
    console.log("\nStopping…");
    for (const t of timers) clearTimeout(t);
    await mf.dispose().catch(() => undefined);
    process.exit(0);
  };
  for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(signal, stop);
}

main().catch((err) => {
  console.error(`\n${err?.message ?? err}\n`);
  process.exit(1);
});
