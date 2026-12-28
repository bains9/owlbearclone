// A table run on the GM's own computer (local-server/): what the launcher works out before it
// starts anything, its settings file, and where the app allows plain HTTP (worker/plainHttp.ts),
// which a home network needs. The server itself is checked by running it: scripts/smoke.mjs
// against `npm run local`.
import { afterAll, describe, expect, it } from "vitest";
import { HOME_NETWORK, isHomeNetwork, isThisComputer, plainHttpOk } from "../src/worker/plainHttp";

interface Runtime {
  host: string;
  port: number;
  resourcePersistencePath: string;
  cf: boolean;
  telemetry: { enabled: boolean };
  unsafeTriggerHandlers: boolean;
  workers: WorkerOptions[];
}
interface WorkerOptions {
  name: string;
  rootPath: string;
  modules: { type: string; path: string }[];
  compatibilityDate: string;
  compatibilityFlags: string[];
  durableObjects: Record<string, { className: string; useSQLite: boolean }>;
  r2Buckets: Record<string, { id: string }>;
  bindings: Record<string, unknown>;
  serviceBindings?: Record<string, { name: string; entrypoint?: string }>;
  unsafeDirectSockets?: { host: string; port: number }[];
  assets?: { directory: string; binding: string; routerConfig: Record<string, boolean>; assetConfig: Record<string, unknown> };
}
interface Settings {
  port: number;
  share: string;
  gmPassword: string;
  loadingLines: string[];
  dungeonPort?: number;
  updates?: string;
  publicAddress?: string;
  tunnelToken?: string;
}
interface Options {
  workerOptions(appDir: string): { options: WorkerOptions; crons: string[] };
  serverOptions(o: { appDir: string; dataDir: string; settings: Settings; address?: string; dungeonDir?: string | null; publicAddress?: string | null; startId?: string | null }): {
    runtime: Runtime;
    crons: string[];
    home: boolean;
    internet: boolean;
    dungeonPort: number | null;
  };
  dungeonOptions(dungeonDir: string | null | undefined, app?: string): WorkerOptions | null;
  dungeonPortFor(settings: { port: number; dungeonPort?: number }): number;
  portableDungeonConfig(cfg: Record<string, unknown>): Record<string, unknown>;
  DUNGEON_WORKER: string;
  untilCron(cron: string, now?: number): number | null;
  homeAddresses(interfaces: Record<string, { address: string; family: string | number; internal: boolean }[] | undefined>, port: number | string, main?: string | null): string[];
}
interface SettingsModule {
  SHARES: string[];
  DEFAULTS: Settings;
  MIN_PASSWORD: number;
  dataFolder(env?: Record<string, string | undefined>, platform?: string, home?: string): string;
  cleanSettings(raw: unknown): Settings;
  readSettings(dataDir: string): Settings;
  writeSettings(dataDir: string, settings: Settings): void;
  MIN_PASSWORD_INTERNET: number;
  passwordProblem(password: string, min?: number): string | null;
  yesOrNo(text: string, kept: boolean): boolean | null;
  cleanPublicAddress(raw: unknown): string | null;
  cleanTunnelToken(raw: unknown): string | null;
  shareProblem(settings: { share: string; gmPassword: string }): string | null;
  shareChoice(text: string, kept: string): string | null;
}

// The local server is plain .mjs: imported by a path tsc doesn't follow.
const options = (await import(/* @vite-ignore */ "../local-server/" + "options.mjs")) as Options;
const priv = (await import(/* @vite-ignore */ "../local-server/" + "private.mjs")) as { onlyHere(args: unknown[]): unknown[]; listenOnlyHere(): void };
const net = (await import(/* @vite-ignore */ "node:" + "net")) as { Server: { prototype: object } };
const http = (await import(/* @vite-ignore */ "node:" + "http")) as {
  createServer(f: () => void): { listen(port: number, host: string, done: () => void): void; close(done: () => void): void; address(): { address: string; port: number } };
};
const settingsOf = (await import(/* @vite-ignore */ "../local-server/" + "settings.mjs")) as SettingsModule;

const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as {
  mkdtempSync(prefix: string): string;
  mkdirSync(path: string, o: { recursive: boolean }): void;
  writeFileSync(path: string, data: string): void;
  readFileSync(path: string | URL, encoding: "utf8"): string;
  existsSync(path: string | URL): boolean;
  rmSync(path: string, o: { recursive: boolean; force: boolean }): void;
};
const os = (await import(/* @vite-ignore */ "node:" + "os")) as { tmpdir(): string };
const path = (await import(/* @vite-ignore */ "node:" + "path")) as { join(...parts: string[]): string; resolve(...parts: string[]): string };

const made: string[] = [];
afterAll(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});

/** A folder shaped like a built app (dist/), with this as its tabletop/wrangler.json. */
function builtApp(config: Record<string, unknown>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tabletop-app-"));
  made.push(dir);
  fs.mkdirSync(path.join(dir, "tabletop"), { recursive: true });
  fs.writeFileSync(path.join(dir, "tabletop", "wrangler.json"), JSON.stringify(config));
  return dir;
}

/** The app as `npm run build` describes it today (with nothing of one table's own in it). */
const BUILT = {
  name: "tabletop",
  main: "index.js",
  compatibility_date: "2026-09-01",
  compatibility_flags: [],
  triggers: { crons: ["30 7 * * *"] },
  assets: { binding: "ASSETS", not_found_handling: "single-page-application", run_worker_first: true, directory: "../client" },
  vars: {},
  durable_objects: { bindings: [{ name: "ROOMS", class_name: "Room" }, { name: "DIRECTORY", class_name: "Directory" }, { name: "VOICE", class_name: "VoiceHub" }, { name: "BACKUP_JOB", class_name: "BackupJob" }] },
  migrations: [{ tag: "v1", new_sqlite_classes: ["Room", "Directory"] }, { tag: "v2", new_sqlite_classes: ["VoiceHub"] }, { tag: "v3", new_sqlite_classes: ["BackupJob"] }],
  r2_buckets: [{ binding: "FILES", bucket_name: "tabletop-files" }],
  kv_namespaces: [],
  d1_databases: [],
  queues: { producers: [], consumers: [] },
  services: [],
};

/** A folder shaped like a Dungeon built beside the app (package.mjs), with this as its dungeon/wrangler.json. */
function builtDungeon(config: Record<string, unknown>): string {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tabletop-dungeon-"));
  made.push(dir);
  fs.mkdirSync(path.join(dir, "dungeon"), { recursive: true });
  fs.writeFileSync(path.join(dir, "dungeon", "wrangler.json"), JSON.stringify(config));
  return dir;
}

/** Dungeon as it's packed: what its own description says, less where one table's Dungeon is served. */
const DUNGEON = {
  name: "dungeon",
  main: "index.js",
  compatibility_date: "2026-09-01",
  assets: { directory: "../client", binding: "ASSETS", not_found_handling: "single-page-application", run_worker_first: true },
  r2_buckets: [{ binding: "MAPS", bucket_name: "dungeon-maps" }],
  services: [{ binding: "TABLE", service: "tabletop", entrypoint: "DungeonGate" }],
};

describe("where plain HTTP is allowed", () => {
  it("always on this computer itself", () => {
    for (const h of ["localhost", "LOCALHOST", "player.localhost", "127.0.0.1"]) expect(isThisComputer(h), h).toBe(true);
    for (const h of ["127.0.0.2", "localhost.example.com", "mylocalhost", "192.168.1.20", "[::1]", ""]) expect(isThisComputer(h), h).toBe(false);
  });

  it("knows the addresses that only exist inside a home network", () => {
    const inside = ["192.168.1.20", "192.168.255.255", "10.0.0.5", "172.16.0.1", "172.31.255.254", "169.254.10.10", "100.64.0.1", "100.127.255.255", "gamebox", "GameBox", "gamebox.local", "table.lan", "pc.home", "nas.internal", "table.home.arpa", "[fd12:3456:789a::1]", "[fe80::1]", "fc00::1"];
    for (const h of inside) expect(isHomeNetwork(h), h).toBe(true);
    const outside = ["8.8.8.8", "172.15.0.1", "172.32.0.1", "192.169.1.1", "11.0.0.1", "100.63.255.255", "100.128.0.1", "999.168.1.1", "192.168.1", "1.2.3", "table.example.com", "example.com", "local.example.com", "evil.local.example.com", "[2001:db8::1]", "[::1]", "", "a b", "-x", "x-", "http://192.168.1.20"];
    for (const h of outside) expect(isHomeNetwork(h), h).toBe(false);
  });

  it("lets a home network in only when the table run at home says so", () => {
    const at = (host: string) => new URL(`http://${host}:5230/r/abcdefABCDEF`);
    // A deployed table, and a local server on its default: this computer only.
    for (const setting of [undefined, "", "yes", "true", 1, true, "home", "HOME-NETWORK"]) {
      expect(plainHttpOk(at("localhost"), setting), String(setting)).toBe(true);
      expect(plainHttpOk(at("192.168.1.20"), setting), String(setting)).toBe(false);
      expect(plainHttpOk(at("gamebox.local"), setting), String(setting)).toBe(false);
    }
    // Shared with the home network.
    expect(plainHttpOk(at("192.168.1.20"), HOME_NETWORK)).toBe(true);
    expect(plainHttpOk(at("gamebox.local"), HOME_NETWORK)).toBe(true);
    expect(plainHttpOk(at("[fd00::20]"), HOME_NETWORK)).toBe(true);
    // Never an address out on the internet, whatever the setting.
    expect(plainHttpOk(at("table.example.com"), HOME_NETWORK)).toBe(false);
    expect(plainHttpOk(at("8.8.8.8"), HOME_NETWORK)).toBe(false);
  });

  it("is one file, which Dungeon has a copy of: the two must say the same", () => {
    // Dungeon's Worker lets a home network in on the same terms (its worker/plainHttp.ts is this file, copied).
    // Checked when Dungeon's code is on this computer: DUNGEON_DIR, or Dungeon next to Tabletop.
    const dir = (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.DUNGEON_DIR;
    const dungeon = dir ? new URL(`file:///${dir.replace(/\\/g, "/").replace(/^\/+/, "").replace(/\/?$/, "/")}`) : new URL("../../dungeon/", import.meta.url);
    const copy = new URL("worker/plainHttp.ts", dungeon);
    if (!fs.existsSync(copy)) return; // No Dungeon here, or one from before it could run beside a table at home.
    const plain = (url: URL) => fs.readFileSync(url, "utf8").replace(/\r\n/g, "\n");
    expect(plain(copy), "Dungeon's worker/plainHttp.ts differs from src/worker/plainHttp.ts: copy this one over it").toBe(plain(new URL("../src/worker/plainHttp.ts", import.meta.url)));
  });

  it("is what the Worker goes by, for the redirect and for the GM's cookie", () => {
    const worker = fs.readFileSync(new URL("../src/worker/index.ts", import.meta.url), "utf8");
    expect(worker).toContain('if (url.protocol === "http:" && !plainHttpOk(url, env.PLAIN_HTTP)) {');
    expect(worker).toContain('const secure = !plainHttpOk(url, env.PLAIN_HTTP) || url.protocol === "https:";');
    // The stand-in for Google in local tests stays for this computer alone.
    expect(worker).toContain("const tokenUrl = isLocal(url) && env.GOOGLE_TOKEN_URL ? env.GOOGLE_TOKEN_URL : undefined;");
    // And nothing a deploy is made from sets it.
    for (const file of ["../wrangler.jsonc", "../local.example.jsonc"]) expect(fs.readFileSync(new URL(file, import.meta.url), "utf8"), file).not.toContain("PLAIN_HTTP");
  });
});

describe("the local server's options", () => {
  it("come from the built app's own description, with nothing written down twice", () => {
    const app = builtApp(BUILT);
    const { options: o, crons } = options.workerOptions(app);
    expect(crons).toEqual(["30 7 * * *"]);
    expect(o.name).toBe("tabletop");
    expect(o.compatibilityDate).toBe("2026-09-01");
    expect(o.modules).toEqual([{ type: "ESModule", path: path.join(app, "tabletop", "index.js") }]);
    expect(o.rootPath).toBe(path.join(app, "tabletop"));
    expect(o.durableObjects).toEqual({
      ROOMS: { className: "Room", useSQLite: true },
      DIRECTORY: { className: "Directory", useSQLite: true },
      VOICE: { className: "VoiceHub", useSQLite: true },
      BACKUP_JOB: { className: "BackupJob", useSQLite: true },
    });
    expect(o.r2Buckets).toEqual({ FILES: { id: "tabletop-files" } });
    expect(o.assets).toEqual({
      directory: path.resolve(app, "client"),
      binding: "ASSETS",
      routerConfig: { has_user_worker: true, invoke_user_worker_ahead_of_assets: true },
      assetConfig: { not_found_handling: "single-page-application", compatibility_date: "2026-09-01", compatibility_flags: [] },
    });
    expect(o.bindings).toEqual({});
  });

  it("follow the description when it changes: a new object, a table's own settings, an older kind of storage", () => {
    const app = builtApp({
      ...BUILT,
      vars: { DUNGEON_URL: "https://dungeon.example.test" },
      durable_objects: { bindings: [...BUILT.durable_objects.bindings, { name: "LOBBY", class_name: "Lobby" }] },
      migrations: [...BUILT.migrations, { tag: "v4", new_classes: ["Lobby"] }],
      r2_buckets: [...BUILT.r2_buckets, { binding: "DUNGEON_MAPS", bucket_name: "dungeon-maps" }],
    });
    const { options: o } = options.workerOptions(app);
    expect(o.durableObjects.LOBBY).toEqual({ className: "Lobby", useSQLite: false });
    expect(o.r2Buckets.DUNGEON_MAPS).toEqual({ id: "dungeon-maps" });
    expect(o.bindings).toEqual({ DUNGEON_URL: "https://dungeon.example.test" });
  });

  it("say so when there's no built app, or it needs something the local server doesn't provide", () => {
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "tabletop-app-"));
    made.push(empty);
    expect(() => options.workerOptions(empty)).toThrow(/no built app.*npm run build/);
    expect(() => options.workerOptions(builtApp({ ...BUILT, kv_namespaces: [{ binding: "KV", id: "x" }] }))).toThrow(/needs kv_namespaces/);
    expect(() => options.workerOptions(builtApp({ ...BUILT, queues: { producers: [{ binding: "Q", queue: "q" }], consumers: [] } }))).toThrow(/needs queues/);
  });

  it("start it for this computer alone unless the GM shares it with the home network", () => {
    const app = builtApp(BUILT);
    const settings: Settings = { port: 5230, share: "this-computer", gmPassword: "a long password", loadingLines: [] };
    const alone = options.serverOptions({ appDir: app, dataDir: "/data", settings });
    expect(alone.home).toBe(false);
    expect(alone.runtime.host).toBe("127.0.0.1");
    expect(alone.runtime.port).toBe(5230);
    expect(alone.runtime.workers[0].bindings).toEqual({ GM_PASSWORD: "a long password", LOCAL_SERVER: "yes" });
    expect(alone.dungeonPort).toBeNull();
    expect(alone.runtime.workers).toHaveLength(1);
    expect(alone.runtime.resourcePersistencePath).toBe(path.join("/data", "data"));
    // Nothing is asked of Cloudflare, or told to it.
    expect(alone.runtime.cf).toBe(false);
    expect(alone.runtime.telemetry).toEqual({ enabled: false });
    expect(alone.crons).toEqual(["30 7 * * *"]);

    const shared = options.serverOptions({ appDir: app, dataDir: "/data", settings: { ...settings, share: "home-network", loadingLines: ["One.", "Two."] } });
    expect(shared.home).toBe(true);
    expect(shared.runtime.host).toBe("0.0.0.0");
    expect(shared.runtime.workers[0].bindings).toEqual({ GM_PASSWORD: "a long password", LOCAL_SERVER: "yes", LOADING_LINES: ["One.", "Two."], PLAIN_HTTP: HOME_NETWORK });

    // Where that network opens it goes along too, for links; a table kept to this computer is never told.
    const at = "http://192.168.1.20:5230";
    expect(options.serverOptions({ appDir: app, dataDir: "/data", settings: { ...settings, share: "home-network" }, address: at }).runtime.workers[0].bindings).toEqual({ GM_PASSWORD: "a long password", LOCAL_SERVER: "yes", PLAIN_HTTP: HOME_NETWORK, HOME_ADDRESS: at });
    expect(options.serverOptions({ appDir: app, dataDir: "/data", settings, address: at }).runtime.workers[0].bindings).toEqual({ GM_PASSWORD: "a long password", LOCAL_SERVER: "yes" });
  });

  it("start it for this computer alone when it's shared over the internet: the tunnel is the only way in", () => {
    const app = builtApp(BUILT);
    const dungeonDir = builtDungeon(DUNGEON);
    const base: Settings = { port: 5230, share: "internet", gmPassword: "a long password", loadingLines: [] };
    const PUBLIC = "https://plain-words-here.trycloudflare.com";
    const net = options.serverOptions({ appDir: app, dataDir: "/data", settings: base, dungeonDir, publicAddress: PUBLIC, startId: "s1" });
    expect(net.internet).toBe(true);
    expect(net.home).toBe(false);
    expect(net.runtime.host).toBe("127.0.0.1");
    const [table, dungeon] = net.runtime.workers;
    expect(table.bindings).toEqual({ GM_PASSWORD: "a long password", LOCAL_SERVER: "yes", START_ID: "s1", PUBLIC_ADDRESS: PUBLIC, DUNGEON_PORT: 5231 });
    expect(dungeon.unsafeDirectSockets).toEqual([{ host: "127.0.0.1", port: 5231 }]);
    expect(dungeon.bindings.PLAIN_HTTP).toBeUndefined();
    // Before the tunnel has an address there's none to give, and the app answers this computer alone.
    expect(options.serverOptions({ appDir: app, dataDir: "/data", settings: base, startId: "s1" }).runtime.workers[0].bindings).toEqual({ GM_PASSWORD: "a long password", LOCAL_SERVER: "yes", START_ID: "s1" });
    // The address means nothing unless the sharing says the internet.
    for (const share of ["this-computer", "home-network"]) {
      const other = options.serverOptions({ appDir: app, dataDir: "/data", settings: { ...base, share }, publicAddress: PUBLIC, startId: "s1" });
      expect(other.internet, share).toBe(false);
      expect(other.runtime.workers[0].bindings.PUBLIC_ADDRESS, share).toBeUndefined();
      expect(other.runtime.workers[0].bindings.START_ID, share).toBe("s1");
    }
  });

  it("run Dungeon beside the app when a built one is there: its own port, the app's sign-in, the same data folder", () => {
    const app = builtApp(BUILT);
    const dungeonDir = builtDungeon(DUNGEON);
    const settings: Settings = { port: 5230, share: "this-computer", gmPassword: "a long password", loadingLines: [] };
    const both = options.serverOptions({ appDir: app, dataDir: "/data", settings, dungeonDir });
    expect(both.dungeonPort).toBe(5231);
    expect(both.runtime.workers.map((w) => w.name)).toEqual(["tabletop", "dungeon"]);
    const [table, dungeon] = both.runtime.workers;
    // Each is told the other's port and nothing more: both are this computer, by whatever name a browser used.
    expect(table.bindings).toEqual({ GM_PASSWORD: "a long password", LOCAL_SERVER: "yes", DUNGEON_PORT: 5231 });
    expect(dungeon.bindings).toEqual({ TABLE_PORT: 5230 });
    // Dungeon asks the app who's signed in, Worker to Worker, and has its own way in at its port.
    expect(dungeon.serviceBindings).toEqual({ TABLE: { name: "tabletop", entrypoint: "DungeonGate" } });
    expect(dungeon.unsafeDirectSockets).toEqual([{ host: "127.0.0.1", port: 5231 }]);
    expect(dungeon.modules).toEqual([{ type: "ESModule", path: path.join(dungeonDir, "dungeon", "index.js") }]);
    expect(dungeon.assets?.directory).toBe(path.resolve(dungeonDir, "client"));
    expect(dungeon.assets?.routerConfig).toEqual({ has_user_worker: true, invoke_user_worker_ahead_of_assets: true });
    // Its maps are in the same data folder, and the app's backups take them too.
    expect(dungeon.r2Buckets).toEqual({ MAPS: { id: "dungeon-maps" } });
    expect(table.r2Buckets).toEqual({ FILES: { id: "tabletop-files" }, DUNGEON_MAPS: { id: "dungeon-maps" } });

    // Shared with the home network, Dungeon listens to it too, and lets its addresses stay on plain HTTP as the app does.
    const shared = options.serverOptions({ appDir: app, dataDir: "/data", settings: { ...settings, share: "home-network", port: 8080, dungeonPort: 9000 }, dungeonDir });
    expect(shared.dungeonPort).toBe(9000);
    expect(shared.runtime.workers[1].bindings).toEqual({ TABLE_PORT: 8080, PLAIN_HTTP: HOME_NETWORK });
    expect(shared.runtime.workers[1].unsafeDirectSockets).toEqual([{ host: "0.0.0.0", port: 9000 }]);
    expect(shared.runtime.workers[0].bindings.DUNGEON_PORT).toBe(9000);

    // With no Dungeon there (a checkout, an installer made without it), the app is as it was.
    const empty = fs.mkdtempSync(path.join(os.tmpdir(), "tabletop-dungeon-"));
    made.push(empty);
    for (const none of [null, undefined, empty]) {
      const alone = options.serverOptions({ appDir: app, dataDir: "/data", settings, dungeonDir: none });
      expect(alone.dungeonPort).toBeNull();
      expect(alone.runtime.workers).toHaveLength(1);
      expect(alone.runtime.workers[0].bindings).toEqual({ GM_PASSWORD: "a long password", LOCAL_SERVER: "yes" });
      expect(alone.runtime.workers[0].r2Buckets).toEqual({ FILES: { id: "tabletop-files" } });
    }
  });

  it("give Dungeon the port after the app's, unless another is chosen", () => {
    expect(options.dungeonPortFor({ port: 5230 })).toBe(5231);
    expect(options.dungeonPortFor({ port: 8080, dungeonPort: 9000 })).toBe(9000);
    // Never the app's own, and never past the last port there is.
    expect(options.dungeonPortFor({ port: 8080, dungeonPort: 8080 })).toBe(8081);
    expect(options.dungeonPortFor({ port: 65535 })).toBe(65534);
  });

  it("take only a Dungeon that signs in through the app beside it", () => {
    expect(options.dungeonOptions(null)).toBeNull();
    expect(() => options.dungeonOptions(builtDungeon({ ...DUNGEON, services: [{ binding: "TABLE", service: "another-table", entrypoint: "DungeonGate" }] }))).toThrow(/asks for "another-table"/);
    expect(() => options.dungeonOptions(builtDungeon({ ...DUNGEON, services: [] }))).toThrow(/doesn't sign in through Table/);
    expect(() => options.dungeonOptions(builtDungeon({ ...DUNGEON, kv_namespaces: [{ binding: "KV", id: "x" }] }))).toThrow(/This Dungeon needs kv_namespaces/);
  });

  it("pack Dungeon's description without where anyone's Dungeon is served", () => {
    const packed = options.portableDungeonConfig({
      ...DUNGEON,
      main: "./worker/index.ts",
      assets: { ...DUNGEON.assets, directory: "./dist" },
      workers_dev: false,
      routes: [{ pattern: "dungeon.example.test", custom_domain: true }],
      vars: { TABLE_URL: "https://table.example.test" },
      observability: { enabled: true },
      $schema: "node_modules/wrangler/config-schema.json",
    });
    expect(packed).toEqual(DUNGEON);
    expect(JSON.stringify(packed)).not.toMatch(/example\.test|routes|vars|TABLE_URL/);
  });

  it("know when the nightly job is next due", () => {
    const at = (iso: string) => Date.parse(iso);
    const HOUR = 3_600_000;
    expect(options.untilCron("30 7 * * *", at("2026-11-14T07:00:00Z"))).toBe(HOUR / 2);
    expect(options.untilCron("30 7 * * *", at("2026-11-14T07:30:00Z"))).toBe(24 * HOUR);
    expect(options.untilCron("30 7 * * *", at("2026-11-14T08:30:00Z"))).toBe(23 * HOUR);
    expect(options.untilCron("0 0 * * *", at("2026-12-31T23:59:00Z"))).toBe(60_000);
    // Any other kind of timetable is left alone rather than guessed at.
    for (const odd of ["*/5 * * * *", "30 7 * * 1", "30 7 1 * *", "61 7 * * *", "30 24 * * *", "", "nightly"]) expect(options.untilCron(odd), odd).toBeNull();
  });

  it("list the addresses the home network would use for this computer", () => {
    const interfaces = {
      "Wi-Fi": [
        { address: "192.168.1.20", family: "IPv4", internal: false },
        { address: "fe80::1", family: "IPv6", internal: false },
      ],
      Ethernet: [{ address: "10.0.0.7", family: 4, internal: false }],
      Loopback: [{ address: "127.0.0.1", family: "IPv4", internal: true }],
      Mobile: [{ address: "25.1.2.3", family: "IPv4", internal: false }],
      Gone: undefined,
    };
    expect(options.homeAddresses(interfaces, 5230)).toEqual(["http://192.168.1.20:5230", "http://10.0.0.7:5230"]);
    expect(options.homeAddresses({}, 5230)).toEqual([]);
    // Virtual machines' own networks come last, and the one the computer really uses comes first.
    const virtual = { ...interfaces, "vEthernet (WSL)": [{ address: "172.18.208.1", family: "IPv4", internal: false }] };
    expect(options.homeAddresses(virtual, 5230)).toEqual(["http://192.168.1.20:5230", "http://10.0.0.7:5230", "http://172.18.208.1:5230"]);
    expect(options.homeAddresses(virtual, 5230, "10.0.0.7")[0]).toBe("http://10.0.0.7:5230");
    expect(options.homeAddresses(virtual, 5230, "25.1.2.3")).toEqual(options.homeAddresses(virtual, 5230));
  });
});

describe("the launcher's own process", () => {
  const cb = () => undefined;

  it("listens on this computer alone, however a server in it is opened", () => {
    // As miniflare opens its helper server when the app is shared with the home network.
    expect(priv.onlyHere([0, "0.0.0.0", cb])).toEqual([0, "127.0.0.1", cb]);
    expect(priv.onlyHere([0, "::", cb])).toEqual([0, "127.0.0.1", cb]);
    expect(priv.onlyHere([8080])).toEqual([8080, "127.0.0.1"]);
    expect(priv.onlyHere(["8080", cb])).toEqual(["8080", "127.0.0.1", cb]);
    expect(priv.onlyHere([8080, undefined, cb])).toEqual([8080, "127.0.0.1", cb]);
    expect(priv.onlyHere([8080, 511, cb])).toEqual([8080, "127.0.0.1", 511, cb]);
    expect(priv.onlyHere([8080, "0.0.0.0", 511, cb])).toEqual([8080, "127.0.0.1", 511, cb]);
    expect(priv.onlyHere([])).toEqual([0, "127.0.0.1"]);
    expect(priv.onlyHere([cb])).toEqual([0, "127.0.0.1", cb]);
    expect(priv.onlyHere([{ port: 0, host: "0.0.0.0", backlog: 5 }, cb])).toEqual([{ port: 0, host: "127.0.0.1", backlog: 5 }, cb]);
    // A pipe has no address to change.
    for (const pipe of [["\\\\.\\pipe\\x", cb], [{ path: "/tmp/x.sock" }, cb], [{ fd: 3 }]]) expect(priv.onlyHere(pipe)).toEqual(pipe);
  });

  it("does so for a real server", async () => {
    const prototype = net.Server.prototype as { listen: unknown };
    const before = prototype.listen;
    try {
      priv.listenOnlyHere();
      const once = prototype.listen;
      priv.listenOnlyHere();
      expect(prototype.listen).toBe(once);
      const server = http.createServer(() => undefined);
      await new Promise<void>((done) => server.listen(0, "0.0.0.0", done));
      const at = server.address();
      await new Promise<void>((done) => server.close(() => done()));
      expect(at.address).toBe("127.0.0.1");
      expect(at.port).toBeGreaterThan(0);
    } finally {
      prototype.listen = before;
    }
  });

  it("opens the browser only when asked, and never where it's told there isn't one", () => {
    const run = fs.readFileSync(new URL("../local-server/run.mjs", import.meta.url), "utf8");
    expect(run).toContain('if (process.env.BROWSER === "none") return;');
    // After an update the GM's tab is still open: a second one isn't opened.
    expect(run).toContain("if (opt.open && before === undefined) openInBrowser(address);");
  });

  it("is set up before the runtime is started, and goes into the installers", () => {
    const run = fs.readFileSync(new URL("../local-server/run.mjs", import.meta.url), "utf8");
    expect(run.indexOf("  listenOnlyHere();")).toBeGreaterThan(0);
    expect(run.indexOf("  listenOnlyHere();")).toBeLessThan(run.indexOf("new Miniflare("));
    // Everything the launcher imports from beside it is packaged with it.
    const packed = /SERVER_FILES = (\[[^\]]*\])/.exec(fs.readFileSync(new URL("../local-server/package.mjs", import.meta.url), "utf8"));
    const files = JSON.parse(packed![1]) as string[];
    for (const file of files) {
      const source = fs.readFileSync(new URL(`../local-server/${file}`, import.meta.url), "utf8");
      for (const m of source.matchAll(/from "\.\/([^"]+)"/g)) expect(files, `${file} imports ${m[1]}`).toContain(m[1]);
    }
  });
});

describe("the launcher, sharing over the internet", () => {
  // How a table is kept shared (opening, the check, starting again, stopping) is tried by behaviour in
  // test/tunnel.test.ts. These hold the launcher to using it, in the right order.
  const run = () => fs.readFileSync(new URL("../local-server/run.mjs", import.meta.url), "utf8");

  it("stops the way in before the runtime, every way it stops, and when the table can't start", () => {
    const text = run();
    const stop = text.slice(text.indexOf("const stop = async"), text.indexOf("for (const signal of"));
    expect(stop).toContain("await share?.stop();");
    expect(stop.indexOf("await share?.stop();")).toBeLessThan(stop.indexOf("mf.dispose()"));
    // The update goes out through stop(), so it takes the tunnel with it; and every signal a window sends ends there.
    expect(text).toContain("await stop(READY)");
    expect(text).toContain('for (const signal of ["SIGINT", "SIGTERM", "SIGHUP", "SIGBREAK"]) process.on(signal, () => void stop());');
    // A runtime that won't start doesn't leave the tunnel open behind it.
    const failed = text.slice(text.indexOf("url = await mf.ready;"), text.indexOf("// The link is shown only once"));
    expect(failed).toContain("await share?.stop();");
  });

  it("checks the ports before it touches any tunnel: a second Tabletop started by mistake leaves the first one's alone", () => {
    const text = run();
    const ports = text.indexOf("if (await taken(settings.port");
    expect(ports).toBeGreaterThan(0);
    expect(ports).toBeLessThan(text.indexOf("stopLeftover("));
    expect(text.indexOf("stopLeftover(")).toBeLessThan(text.indexOf("startTunnel("));
    expect(text.indexOf("stopLeftover(")).toBeLessThan(text.indexOf("share.open()"));
    expect(text.indexOf("stopLeftover(")).toBeLessThan(text.indexOf("new Miniflare("));
  });

  it("shows the link only once the public address has answered as this copy", () => {
    const text = run();
    const ready = text.indexOf("await mf.ready");
    const asked = text.indexOf("await share.confirm()", ready);
    expect(asked).toBeGreaterThan(ready);
    expect(asked).toBeLessThan(text.indexOf("sharedLines({"));
    // And the window says it's asking, before it asks: the wait can be a long one.
    const saying = text.indexOf('console.log(checkingLines({ own: !!ownAddress }).join("\\n"));');
    expect(saying).toBeGreaterThan(ready);
    expect(saying).toBeLessThan(asked);
    // A link made this time that hasn't answered yet is asked for longer while the table runs (tunnel.mjs askingLater),
    // and the window says it's still trying where it would have said the link.
    expect(text).toContain("later: ownAddress ? undefined : (address, gone) => untilItAnswers(address, startId, askingLater(gone)),");
    expect(text).toContain("...(internet ? (link ? sharedLines({ address: link, own: !!ownAddress }) : waiting ? waitingLines() : notSharedLines(notShared)) : []),");
    // (How it asks, and for how long, is tunnel.mjs askingFor: test/tunnel.test.ts.)
    expect(text).toContain("answers: (address) => untilItAnswers(address, startId, askingFor({ own: !!ownAddress, madeAt })),");
  });

  it("tells the app its public address through the runtime's options, and takes it back the same way", () => {
    expect(run()).toContain("tell: (address) => mf.setOptions(convertV4MiniflareOptions(optionsFor(address).runtime)),");
  });

  it("won't share a table whose settings can't be shared, and says why without stopping", () => {
    const text = run();
    // The reason goes to the window (notSharedLines), never to a thrown error: the table still starts.
    expect(text).toContain("let notShared = internet ? shareProblem(settings) : null;");
    expect(text).toContain("internet && !notShared");
    expect(text).toContain("notSharedLines(notShared)");
  });

  it("says all three ways to share in its help, and its help is as long as it says", () => {
    const lines = run().split(/\r?\n/);
    const count = Number(/const HELP_LINES = (\d+);/.exec(lines.join("\n"))![1]);
    expect(lines.slice(0, count).every((l) => l.startsWith("//"))).toBe(true);
    expect(lines[count].startsWith("//")).toBe(false);
    const help = lines.slice(0, count).join("\n");
    expect(help).toContain("--share home-network");
    expect(help).toContain("--share internet");
  });
});

describe("the first run's question about who can join", () => {
  it("takes 1, 2 or 3, keeps what it was on Enter, and asks again for anything else", () => {
    expect(settingsOf.shareChoice("1", "internet")).toBe("this-computer");
    expect(settingsOf.shareChoice(" 2 ", "this-computer")).toBe("home-network");
    expect(settingsOf.shareChoice("3", "this-computer")).toBe("internet");
    expect(settingsOf.shareChoice("", "internet")).toBe("internet");
    for (const odd of ["4", "y", "internet", "0"]) expect(settingsOf.shareChoice(odd, "this-computer"), odd).toBeNull();
  });

  it("takes a yes or a no, keeps what it was on Enter, and asks again for anything else", () => {
    for (const yes of ["y", "Y", "yes", " Yes "]) expect(settingsOf.yesOrNo(yes, false), yes).toBe(true);
    for (const no of ["n", "N", "no", "NO "]) expect(settingsOf.yesOrNo(no, true), no).toBe(false);
    expect(settingsOf.yesOrNo("", false)).toBe(false);
    expect(settingsOf.yesOrNo("  ", true)).toBe(true);
    for (const odd of ["maybe", "yep!", "1", "my password"]) expect(settingsOf.yesOrNo(odd, true), odd).toBeNull();
  });
});

describe("the local server's settings", () => {
  it("live in a folder of the user's own, as each system would have it", () => {
    expect(settingsOf.dataFolder({ LOCALAPPDATA: "C:\\Users\\gm\\AppData\\Local" }, "win32", "C:\\Users\\gm")).toBe(path.join("C:\\Users\\gm\\AppData\\Local", "Tabletop"));
    expect(settingsOf.dataFolder({}, "win32", "C:\\Users\\gm")).toBe(path.join("C:\\Users\\gm", "AppData", "Local", "Tabletop"));
    expect(settingsOf.dataFolder({}, "linux", "/home/gm")).toBe(path.join("/home/gm", ".local", "share", "tabletop"));
    expect(settingsOf.dataFolder({ XDG_DATA_HOME: "/data" }, "linux", "/home/gm")).toBe(path.join("/data", "tabletop"));
    expect(settingsOf.dataFolder({}, "darwin", "/Users/gm")).toBe(path.join("/Users/gm", "Library", "Application Support", "Tabletop"));
    expect(settingsOf.dataFolder({ TABLETOP_DATA: "/elsewhere" }, "linux", "/home/gm")).toBe("/elsewhere");
  });

  it("start with the defaults, and put anything odd back to them", () => {
    expect(settingsOf.cleanSettings({})).toEqual({ port: 5230, share: "this-computer", gmPassword: "", loadingLines: [] });
    expect(settingsOf.cleanSettings(null)).toEqual(settingsOf.DEFAULTS);
    expect(settingsOf.cleanSettings({ port: "80", share: "everyone", gmPassword: 7, loadingLines: "x" })).toEqual(settingsOf.DEFAULTS);
    expect(settingsOf.cleanSettings({ port: 70000 }).port).toBe(5230);
    // Dungeon's port and "don't ask about updates" are only there once someone sets them.
    expect(settingsOf.cleanSettings({ dungeonPort: 9000, updates: "off" })).toEqual({ ...settingsOf.DEFAULTS, dungeonPort: 9000, updates: "off" });
    for (const odd of [{ dungeonPort: "9000" }, { dungeonPort: 0 }, { dungeonPort: 70000 }, { updates: "on" }, { updates: true }]) expect(settingsOf.cleanSettings(odd), JSON.stringify(odd)).toEqual(settingsOf.DEFAULTS);
    expect(settingsOf.cleanSettings({ port: 8080, share: "home-network", gmPassword: "a long password", loadingLines: ["One.", "", 7, "  ", "Two."], extra: 1 })).toEqual({
      port: 8080,
      share: "home-network",
      gmPassword: "a long password",
      loadingLines: ["One.", "Two."],
    });
  });

  it("are kept in settings.json, and say so when it can't be read", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tabletop-data-"));
    made.push(dir);
    expect(settingsOf.readSettings(dir)).toEqual(settingsOf.DEFAULTS);
    settingsOf.writeSettings(dir, { port: 8080, share: "home-network", gmPassword: "a long password", loadingLines: ["One."] });
    expect(settingsOf.readSettings(dir)).toEqual({ port: 8080, share: "home-network", gmPassword: "a long password", loadingLines: ["One."] });
    expect(JSON.parse(fs.readFileSync(path.join(dir, "settings.json"), "utf8"))).toEqual({ port: 8080, share: "home-network", gmPassword: "a long password", loadingLines: ["One."] });
    fs.writeFileSync(path.join(dir, "settings.json"), "{ not json");
    expect(() => settingsOf.readSettings(dir)).toThrow(/settings\.json isn't valid JSON/);
  });

  it("has a third way to share: the internet", () => {
    expect(settingsOf.SHARES).toEqual(["this-computer", "home-network", "internet"]);
    expect(settingsOf.cleanSettings({ share: "internet" }).share).toBe("internet");
    expect(settingsOf.cleanSettings({ share: "the-moon" }).share).toBe("this-computer");
    // A file from before this means what it meant.
    expect(settingsOf.cleanSettings({ share: "home-network", gmPassword: "eightchr" })).toEqual({ port: 5230, share: "home-network", gmPassword: "eightchr", loadingLines: [] });
  });

  it("keeps a tunnel of the GM's own only as a pair: an address and its token", () => {
    const token = "eyJ" + "a".repeat(60);
    expect(settingsOf.cleanSettings({ publicAddress: "https://table.example.com/rooms?x=1", tunnelToken: ` ${token} ` })).toMatchObject({ publicAddress: "https://table.example.com", tunnelToken: token });
    for (const odd of [{ publicAddress: "https://table.example.com" }, { tunnelToken: token }, { publicAddress: "http://table.example.com", tunnelToken: token }, { publicAddress: "https://table.example.com", tunnelToken: "short" }]) {
      const kept = settingsOf.cleanSettings(odd);
      expect(kept.publicAddress, JSON.stringify(odd)).toBeUndefined();
      expect(kept.tunnelToken, JSON.stringify(odd)).toBeUndefined();
    }
  });

  it("takes only an address the internet could reach, over HTTPS", () => {
    expect(settingsOf.cleanPublicAddress("https://Table.Example.com:8443/x")).toBe("https://table.example.com:8443");
    for (const no of ["http://table.example.com", "https://localhost", "https://gamebox", "https://gamebox.local", "https://192.168.1.20", "https://user:pw@table.example.com", "ftp://table.example.com", "table.example.com", "", null, 7, "https://" + "a".repeat(300) + ".com"]) {
      expect(settingsOf.cleanPublicAddress(no), String(no)).toBeNull();
    }
  });

  it("wants a longer GM password before a table goes on the internet", () => {
    expect(settingsOf.MIN_PASSWORD_INTERNET).toBe(12);
    expect(settingsOf.passwordProblem("elevenchars", 12)).toBe("At least 12 characters, please.");
    expect(settingsOf.passwordProblem("twelve chars", 12)).toBeNull();
    expect(settingsOf.shareProblem({ share: "internet", gmPassword: "elevenchars" })).toBe(
      "Sharing over the internet needs a GM password of at least 12 characters, because anyone with the link can try to guess it. Start it with --setup to choose one.",
    );
    expect(settingsOf.shareProblem({ share: "internet", gmPassword: "twelve chars" })).toBeNull();
    expect(settingsOf.shareProblem({ share: "home-network", gmPassword: "eightchr" })).toBeNull();
  });

  it("want a GM password worth having", () => {
    expect(settingsOf.MIN_PASSWORD).toBe(8);
    expect(settingsOf.passwordProblem("short")).toMatch(/At least 8/);
    expect(settingsOf.passwordProblem(" padded pass ")).toMatch(/No spaces at the start or the end/);
    expect(settingsOf.passwordProblem("a long password")).toBeNull();
  });
});
