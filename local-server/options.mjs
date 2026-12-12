// What the local server's launcher (run.mjs) works out before it starts anything: the runtime's
// options from the built app's own description of what it needs, when the nightly job is next
// due, and which addresses a home network would use. No runtime is loaded here, so tests can
// check all of it.

import { existsSync, readFileSync } from "node:fs";
import { join, resolve } from "node:path";

/** What Cloudflare would provide that the local server doesn't stand in for. */
const NOT_PROVIDED = ["kv_namespaces", "d1_databases", "queues", "services", "hyperdrive", "vectorize", "analytics_engine_datasets", "workflows"];

/** What the local server reads of the built app's description, and what it checks it can do without. */
const READ = ["name", "main", "compatibility_date", "compatibility_flags", "durable_objects", "migrations", "r2_buckets", "assets", "vars", "triggers", ...NOT_PROVIDED];

/**
 * The built app's description with only what the local server reads. The build tool also notes,
 * for itself, where on the builder's computer the files were: that has no business in
 * something other people install (local-server/package.mjs writes this in its place).
 */
export function portableConfig(cfg) {
  const out = {};
  for (const key of READ) if (cfg[key] !== undefined) out[key] = cfg[key];
  return out;
}

function inUse(value) {
  if (Array.isArray(value)) return value.length > 0;
  return !!value && typeof value === "object" && Object.values(value).some((v) => Array.isArray(v) && v.length > 0);
}

/**
 * The built app's description of itself (dist/tabletop/wrangler.json, which a deploy would
 * send to Cloudflare), as the runtime takes it: { options, crons }. Nothing about the app is
 * written down a second time here, so a new binding in wrangler.jsonc reaches the local server
 * with the next build.
 */
export function workerOptions(appDir) {
  const workerDir = join(appDir, "tabletop");
  const configPath = join(workerDir, "wrangler.json");
  if (!existsSync(configPath)) throw new Error(`There's no built app in ${appDir} (no tabletop/wrangler.json). Build it first: npm run build.`);
  const cfg = JSON.parse(readFileSync(configPath, "utf8"));

  // Better to say so than to start and fail in use.
  const missing = NOT_PROVIDED.filter((k) => inUse(cfg[k]));
  if (missing.length) throw new Error(`This build needs ${missing.join(", ")}, which the local server doesn't provide.`);

  const sqlite = new Set((cfg.migrations ?? []).flatMap((m) => m.new_sqlite_classes ?? []));
  const flags = cfg.compatibility_flags ?? [];
  const options = {
    name: cfg.name ?? "tabletop",
    rootPath: workerDir,
    modules: [{ type: "ESModule", path: join(workerDir, cfg.main ?? "index.js") }],
    compatibilityDate: cfg.compatibility_date,
    compatibilityFlags: flags,
    durableObjects: Object.fromEntries((cfg.durable_objects?.bindings ?? []).map((b) => [b.name, { className: b.class_name, useSQLite: sqlite.has(b.class_name) }])),
    r2Buckets: Object.fromEntries((cfg.r2_buckets ?? []).map((b) => [b.binding, { id: b.bucket_name }])),
    // The app's own settings as built (none, in a plain build); the launcher adds this computer's.
    bindings: { ...(cfg.vars ?? {}) },
  };
  if (cfg.assets) {
    options.assets = {
      directory: resolve(workerDir, cfg.assets.directory ?? "../client"),
      binding: cfg.assets.binding,
      routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: cfg.assets.run_worker_first === true },
      assetConfig: { not_found_handling: cfg.assets.not_found_handling, compatibility_date: cfg.compatibility_date, compatibility_flags: flags },
    };
  }
  return { options, crons: cfg.triggers?.crons ?? [] };
}

/**
 * Everything the runtime is started with, for this computer's settings: the app's options
 * with the GM's password and the table's own settings added, where its data goes, and whether
 * it listens to this computer alone or to the home network too (`address` is where that
 * network would open it, which goes into the links the GM copies).
 */
export function serverOptions({ appDir, dataDir, settings, address }) {
  const { options, crons } = workerOptions(appDir);
  const home = settings.share === "home-network";
  options.bindings = {
    ...options.bindings,
    GM_PASSWORD: settings.gmPassword,
    ...(settings.loadingLines?.length ? { LOADING_LINES: settings.loadingLines } : {}),
    // Lets addresses inside the home network stay on plain HTTP (src/worker/plainHttp.ts).
    ...(home ? { PLAIN_HTTP: "home-network", ...(address ? { HOME_ADDRESS: address } : {}) } : {}),
  };
  return {
    crons,
    home,
    runtime: {
      host: home ? "0.0.0.0" : "127.0.0.1",
      port: settings.port,
      // Everything the app keeps: rooms, the table's own things, uploaded files.
      resourcePersistencePath: join(dataDir, "data"),
      resourceTmpPath: join(dataDir, "tmp"),
      // Nothing is asked of Cloudflare: no visitor details fetched, no usage reported.
      cf: false,
      telemetry: { enabled: false },
      logRequests: false,
      // So the nightly job can be started from the launcher.
      unsafeTriggerHandlers: true,
      workers: [options],
    },
  };
}

/** Milliseconds until a "minute hour * * *" cron next comes round (UTC), or null for any other kind. */
export function untilCron(cron, now = Date.now()) {
  const m = /^(\d{1,2}) (\d{1,2}) \* \* \*$/.exec(String(cron).trim());
  if (!m || Number(m[1]) > 59 || Number(m[2]) > 23) return null;
  const next = new Date(now);
  next.setUTCHours(Number(m[2]), Number(m[1]), 0, 0);
  if (next.getTime() <= now) next.setUTCDate(next.getUTCDate() + 1);
  return next.getTime() - now;
}

/**
 * The addresses other devices on the home network would use for this computer: its private
 * IPv4 addresses (os.networkInterfaces()), as "http://192.168.1.20:5230", the likeliest first.
 * A computer can have several: `main` is the one it reaches the rest of the network from, and
 * after that 172.x comes last, because that's where virtual machines' own networks mostly are.
 */
export function homeAddresses(interfaces, port, main = null) {
  const out = [];
  for (const list of Object.values(interfaces ?? {})) {
    for (const a of list ?? []) {
      if (a.internal || (a.family !== "IPv4" && a.family !== 4)) continue;
      const [x, y] = a.address.split(".").map(Number);
      const priv = x === 10 || (x === 172 && y >= 16 && y <= 31) || (x === 192 && y === 168);
      if (priv) out.push(a.address);
    }
  }
  const rank = (ip) => (ip === main ? 0 : ip.startsWith("192.") ? 1 : ip.startsWith("10.") ? 2 : 3);
  return [...new Set(out)].sort((a, b) => rank(a) - rank(b) || (a < b ? -1 : 1)).map((ip) => `http://${ip}:${port}`);
}
