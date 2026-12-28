// What a GM installs (local-server/package.mjs): which packages go in, that nothing of one
// table's own or of the builder's computer goes with them, and the Windows files the installer
// is made from. The installer itself is checked by building and running it:
// `npm run installer:windows`, then installing it.
import { afterAll, describe, expect, it } from "vitest";

interface Package {
  dir: string;
  rel: string;
  name: string;
  version: string;
  license: string;
}
interface Build {
  version: string;
  build: string;
  label: string;
}
interface Packager {
  SERVER_FILES: string[];
  NOT_NEEDED: string[];
  closure(nodeModules: string, start: string, omit?: string[]): Package[];
  plainBuildProblems(cfg: Record<string, unknown>): string[];
  fill(text: string, values: Record<string, string>): string;
  windowsText(text: string, what: string): string;
  windowsValues(build: Build): Record<string, string>;
  builderTraces(bytes: Uint8Array, home?: string, user?: string): string[];
  updateSource(updates: Record<string, string> | null | undefined, channel?: string): { feed: string; key: string } | null;
  dungeonCheckout(args: string[], env?: Record<string, string | undefined>, fromLocal?: () => string | undefined): string | null;
  dungeonProblem(worker: string): string | null;
  optionValue(args: string[], name: string): string | undefined;
  DUNGEON_FOLDER: string;
  FEED_FILE: string;
  isLinuxProgram(name: string): boolean;
}
interface Download {
  file: string;
  url: string;
  checksum: string;
}
interface Product {
  PRODUCT: { name: string; setup: string; about: string };
  stamp(now?: Date, commit?: string): Build;
}
interface Options {
  portableConfig(cfg: Record<string, unknown>): Record<string, unknown>;
  workerOptions(appDir: string): { options: { name: string }; crons: string[] };
}
interface NodeBuffer {
  from(text: string, encoding?: string): Uint8Array;
  concat(list: Uint8Array[]): Uint8Array;
}

// The packager is plain .mjs: imported by a path tsc doesn't follow.
const packager = (await import(/* @vite-ignore */ "../local-server/" + "package.mjs")) as Packager;
const product = (await import(/* @vite-ignore */ "../local-server/" + "product.mjs")) as Product;
const options = (await import(/* @vite-ignore */ "../local-server/" + "options.mjs")) as Options;
const settings = (await import(/* @vite-ignore */ "../local-server/" + "settings.mjs")) as { DATA_FOLDER: string };

const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as {
  mkdtempSync(prefix: string): string;
  mkdirSync(path: string, o: { recursive: boolean }): void;
  writeFileSync(path: string, data: string): void;
  readFileSync(path: string | URL, encoding: "utf8"): string;
  existsSync(path: string | URL): boolean;
  rmSync(path: string, o: { recursive: boolean; force: boolean }): void;
};
const os = (await import(/* @vite-ignore */ "node:" + "os")) as { tmpdir(): string };
const path = (await import(/* @vite-ignore */ "node:" + "path")) as { join(...parts: string[]): string };
const { Buffer } = (await import(/* @vite-ignore */ "node:" + "buffer")) as { Buffer: NodeBuffer };

const read = (file: string) => fs.readFileSync(new URL(`../local-server/${file}`, import.meta.url), "utf8");

const made: string[] = [];
afterAll(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});

/** A node_modules folder with these packages in it: where each is, and what it says it needs. */
function installed(packages: Record<string, { version?: string; license?: unknown; dependencies?: Record<string, string>; optionalDependencies?: Record<string, string> }>): string {
  const top = path.join(fs.mkdtempSync(path.join(os.tmpdir(), "tabletop-nm-")), "node_modules");
  made.push(path.join(top, ".."));
  for (const [where, pkg] of Object.entries(packages)) {
    const dir = path.join(top, ...where.split("/"));
    fs.mkdirSync(dir, { recursive: true });
    const name = where.split("/node_modules/").pop()!;
    fs.writeFileSync(path.join(dir, "package.json"), JSON.stringify({ name, version: "1.0.0", license: "MIT", ...pkg }));
  }
  return top;
}

describe("what the runtime needs", () => {
  it("is the package and everything it leads to, each where Node would find it", () => {
    const top = installed({
      runtime: { dependencies: { engine: "1", tool: "1", pictures: "1" }, optionalDependencies: { "@scope/engine-windows": "1", "@scope/engine-linux": "1" } },
      engine: { version: "2.0.0", license: "Apache-2.0", dependencies: { tool: "2" } },
      // Its own, newer copy of a package the top also has.
      "engine/node_modules/tool": { version: "2.0.0" },
      tool: { version: "1.0.0", dependencies: { leaf: "1" } },
      leaf: { license: { type: "ISC" } },
      "@scope/engine-windows": { license: "Apache-2.0" },
      pictures: { dependencies: { "big-library": "1" } },
      "big-library": {},
      // Installed, but nothing the runtime needs.
      unrelated: {},
    });
    const all = packager.closure(top, "runtime");
    expect(all.map((p) => p.rel)).toEqual(["@scope/engine-windows", "big-library", "engine", "engine/node_modules/tool", "leaf", "pictures", "runtime", "tool"]);
    expect(all.find((p) => p.rel === "engine/node_modules/tool")).toMatchObject({ name: "tool", version: "2.0.0" });
    expect(all.find((p) => p.rel === "leaf")!.license).toBe("ISC");
    // Another system's build isn't installed, and isn't missed.
    expect(all.some((p) => p.name === "@scope/engine-linux")).toBe(false);

    // What the app never reaches is left out, with whatever only it needed.
    const lean = packager.closure(top, "runtime", ["pictures"]);
    expect(lean.map((p) => p.rel)).toEqual(["@scope/engine-windows", "engine", "engine/node_modules/tool", "leaf", "runtime", "tool"]);
  });

  it("says so when something it must have isn't installed", () => {
    expect(() => packager.closure(installed({ runtime: { dependencies: { engine: "1" } } }), "runtime")).toThrow(/runtime needs engine, which isn't installed.*npm ci/);
    expect(() => packager.closure(installed({ other: {} }), "runtime")).toThrow(/runtime isn't installed.*npm ci/);
  });

  it("is miniflare here, without the picture library the app never uses, on terms that allow handing it on", () => {
    expect(packager.NOT_NEEDED).toEqual(["sharp"]);
    expect(packager.SERVER_FILES).toEqual(["run.mjs", "options.mjs", "private.mjs", "settings.mjs", "tunnel.mjs", "update.mjs"]);
    const nodeModules = new URL("../node_modules", import.meta.url);
    if (!fs.existsSync(new URL("../node_modules/miniflare/package.json", import.meta.url))) return;
    const dir = decodeURIComponent(nodeModules.pathname).replace(/^\/([A-Za-z]:)/, "$1");
    const all = packager.closure(dir, "miniflare", packager.NOT_NEEDED);
    const names = all.map((p) => p.name);
    for (const must of ["miniflare", "workerd", "undici", "ws"]) expect(names, must).toContain(must);
    expect(names.some((n) => n === "sharp" || n.startsWith("@img/"))).toBe(false);
    for (const p of all) expect(p.license, p.name).toMatch(/^(MIT|Apache-2\.0|ISC|BSD-[23]-Clause|CC0-1\.0|0BSD|BlueOak-1\.0\.0)$/);
  });
});

describe("the tunnel program both installers carry", async () => {
  const tunnel = (await import(/* @vite-ignore */ "../local-server/" + "tunnel.mjs")) as {
    tunnelDownloads(system: "windows" | "linux"): { at: string; program: Download; licence: Download };
    tunnelProgram(dir: string, platform: string, env: Record<string, string>): string;
  };

  it("is one fixed version from Cloudflare's own releases, refused unless its checksum is the one written here", () => {
    expect(tunnel.tunnelDownloads("windows")).toEqual({
      at: "cloudflared/cloudflared.exe",
      program: {
        file: "cloudflared-2026.12.2-cloudflared-windows-amd64.exe",
        url: "https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-windows-amd64.exe",
        checksum: "sha256-6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264",
      },
      licence: {
        file: "cloudflared-2026.12.2-LICENSE",
        url: "https://raw.githubusercontent.com/cloudflare/cloudflared/2026.12.2/LICENSE",
        checksum: "sha256-58d1e17ffe5109a7ae296caafcadfdbe6a7d176f0bc4ab01e12a689b0499d8bd",
      },
    });
    const linux = tunnel.tunnelDownloads("linux");
    expect(linux.at).toBe("cloudflared/cloudflared");
    expect(linux.program).toEqual({
      file: "cloudflared-2026.12.2-cloudflared-linux-amd64",
      url: "https://github.com/cloudflare/cloudflared/releases/download/2026.12.2/cloudflared-linux-amd64",
      checksum: "sha256-758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2",
    });
    expect(linux.licence).toEqual(tunnel.tunnelDownloads("windows").licence);
  });

  it("goes where the launcher looks for it, marked as a program on Linux, with its licence beside the others", async () => {
    for (const [system, platform] of [["windows", "win32"], ["linux", "linux"]] as const) {
      expect(tunnel.tunnelProgram("/p", platform, {}).replaceAll("\\", "/")).toBe(`/p/${tunnel.tunnelDownloads(system).at}`);
    }
    expect(packager.isLinuxProgram("cloudflared/cloudflared")).toBe(true);
    const pack = read("package.mjs");
    // Fetched the way the Linux pieces are: kept from last time only if it's whole, refused if its checksum is wrong.
    expect(pack).toMatch(/await kept\(downloads, tunnel\.program, console\.log\)/);
    expect(pack).toMatch(/await kept\(downloads, tunnel\.licence, console\.log\)/);
    expect(pack).toContain('join(to, "licenses", "cloudflared-LICENSE.txt")');
    // The addresses it's fetched from are with the rest of what's known about it, not in the packer.
    expect(pack).not.toContain("github.com/cloudflare");
    // And both READMEs say it's there, and on what terms.
    expect(pack.split("Cloudflare's tunnel program, for sharing over the internet").length - 1).toBe(2);
  });
});

describe("what goes into something other people install", () => {
  const plain = { name: "tabletop", main: "index.js", vars: {}, r2_buckets: [{ binding: "FILES", bucket_name: "tabletop-files" }] };

  it("is the app as the code alone describes it: nothing of one table's own", () => {
    expect(packager.plainBuildProblems(plain)).toEqual([]);
    expect(packager.plainBuildProblems({ ...plain, routes: [{ pattern: "table.example.com", custom_domain: true }] })).toEqual(["it names where a table is served (table.example.com)"]);
    expect(packager.plainBuildProblems({ ...plain, route: "table.example.com/*" })).toEqual(["it names where a table is served"]);
    expect(packager.plainBuildProblems({ ...plain, vars: { DUNGEON_URL: "https://dungeon.example.com", LOADING_LINES: ["One."] } })).toEqual(["it carries a table's own settings (DUNGEON_URL, LOADING_LINES)"]);
    expect(packager.plainBuildProblems({ ...plain, workers_dev: false })).toEqual(["it's set up for a table's own address"]);
    expect(packager.plainBuildProblems({ ...plain, account_id: "0123456789abcdef" })).toEqual(["it names a Cloudflare account"]);
  });

  it("is built with no table's settings laid over it, and checked before anything is packed", () => {
    const source = read("package.mjs");
    expect(source).toContain('env: { ...process.env, LOCAL_SETTINGS: "none" }');
    expect(source).toContain("const problems = plainBuildProblems(");
    expect(source).toContain("const checked = checkNothingPrivate(folder);");
    // And a local password file a build may have copied in never goes along.
    expect(source).toContain('!basename(src).startsWith(".dev.vars")');
    const local = fs.readFileSync(new URL("../scripts/local.mjs", import.meta.url), "utf8");
    expect(local).toContain('if (env.LOCAL_SETTINGS === "none") return null;');
  });

  it("carries the app's description without the build tool's notes of where the builder's files were", () => {
    const built = {
      configPath: "C:\\Users\\someone\\table\\wrangler.jsonc",
      userConfigPath: "C:\\Users\\someone\\table\\wrangler.jsonc",
      topLevelName: "tabletop",
      name: "tabletop",
      main: "index.js",
      compatibility_date: "2026-09-01",
      compatibility_flags: [],
      durable_objects: { bindings: [{ name: "ROOMS", class_name: "Room" }] },
      migrations: [{ tag: "v1", new_sqlite_classes: ["Room"] }],
      r2_buckets: [{ binding: "FILES", bucket_name: "tabletop-files" }],
      assets: { binding: "ASSETS", directory: "../client", not_found_handling: "single-page-application", run_worker_first: true },
      vars: {},
      triggers: { crons: ["30 7 * * *"] },
      kv_namespaces: [],
      observability: { enabled: true },
    };
    const kept = options.portableConfig(built);
    expect(JSON.stringify(kept)).not.toMatch(/someone|configPath/i);
    expect(Object.keys(kept).sort()).toEqual(["assets", "compatibility_date", "compatibility_flags", "durable_objects", "kv_namespaces", "main", "migrations", "name", "r2_buckets", "triggers", "vars"]);
    // The local server reads the same things from it as from the whole.
    const app = fs.mkdtempSync(path.join(os.tmpdir(), "tabletop-app-"));
    made.push(app);
    fs.mkdirSync(path.join(app, "tabletop"), { recursive: true });
    fs.writeFileSync(path.join(app, "tabletop", "wrangler.json"), JSON.stringify(built));
    const whole = options.workerOptions(app);
    fs.writeFileSync(path.join(app, "tabletop", "wrangler.json"), JSON.stringify(kept));
    expect(options.workerOptions(app)).toEqual(whole);
  });

  it("finds the builder's own folders however a path is written, and nothing in what's clean", () => {
    const home = "C:\\Users\\someone";
    const traces = (text: string, encoding = "utf8") => packager.builderTraces(Buffer.from(text, encoding), home, "someone");
    expect(traces('{"configPath":"C:\\\\Users\\\\someone\\\\table\\\\wrangler.jsonc"}').length).toBeGreaterThan(0);
    expect(traces("at C:\\Users\\someone\\table\\src\\index.ts:12").length).toBeGreaterThan(0);
    expect(traces("file:///C:/Users/someone/table/dist/index.js").length).toBeGreaterThan(0);
    expect(traces("c:\\users\\SOMEONE\\table").length).toBeGreaterThan(0);
    expect(traces("/home/someone/table/dist").length).toBeGreaterThan(0);
    // As a compiled program keeps its text: two bytes a letter, at an even or an odd place.
    expect(traces("C:\\Users\\someone\\table", "utf16le").length).toBeGreaterThan(0);
    expect(packager.builderTraces(Buffer.concat([Buffer.from("x"), Buffer.from("C:\\Users\\someone\\table", "utf16le")]), home, "someone").length).toBeGreaterThan(0);
    for (const clean of ["%LOCALAPPDATA%\\Programs\\Tabletop", "C:\\Users\\gm\\AppData", "users and someone else", "/api/users/someone", ""]) expect(traces(clean), clean).toEqual([]);
  });
});

describe("the installer's name and version", () => {
  it("come from one place", () => {
    expect(product.PRODUCT.name).toBe("Tabletop");
    expect(product.PRODUCT.setup).toBe("Tabletop-Setup");
    // The data folder keeps its name whatever the program is called, so a new name loses nobody their rooms.
    expect(settings.DATA_FOLDER).toBe("Tabletop");
  });

  it("stamp a build with the day it was made and the commit it was made from", () => {
    const at = new Date(Date.UTC(2026, 10, 15, 0, 58));
    expect(product.stamp(at, "ce618e4d3b1a0f9e8d7c6b5a4f3e2d1c0b9a8f7e")).toEqual({ version: "2026.11.15", build: "ce618e4", label: "2026.11.15 (ce618e4)" });
    expect(product.stamp(at, "")).toEqual({ version: "2026.11.15", build: "", label: "2026.11.15" });
    expect(product.stamp(at, "not a commit").build).toBe("");
    expect(packager.windowsValues(product.stamp(at, "ce618e4"))).toEqual({
      NAME: "Tabletop",
      SETUP: "Tabletop-Setup",
      ABOUT: product.PRODUCT.about,
      DATA: "Tabletop",
      VERSION: "2026.11.15",
      BUILD: "ce618e4",
      LABEL: "2026.11.15 (ce618e4)",
      FILEVERSION: "2026.11.15.0",
    });
  });
});

describe("the Windows files the installer is made from", () => {
  const values = packager.windowsValues(product.stamp(new Date(Date.UTC(2026, 10, 15)), "ce618e4"));

  it("are filled in completely, in plain ASCII with Windows line endings", () => {
    for (const file of ["windows/Setup.cs", "windows/launch.cmd", "windows/app.manifest"]) {
      const out = packager.windowsText(packager.fill(read(file), values), file);
      expect(out, file).not.toMatch(/__[A-Z]+__/);
      expect(out.replace(/\r\n/g, ""), file).not.toMatch(/[\r\n]/);
      expect(out, file).toContain("Tabletop");
    }
    expect(packager.fill("__NAME__ __VERSION__ __NOPE__", values)).toBe("Tabletop 2026.11.15 __NOPE__");
    expect(() => packager.windowsText("a name: __NOPE__", "x.cmd")).toThrow(/x\.cmd still has __NOPE__/);
    expect(() => packager.windowsText("Installing\u2026", "x.cmd")).toThrow(/plain ASCII/);
    expect(packager.windowsText("a\nb\r\nc", "x.cmd")).toBe("a\r\nb\r\nc");
  });

  it("install for one person, in their own folder, and ask for no administrator", () => {
    const setup = read("windows/Setup.cs");
    expect(setup).toContain('Path.Combine(Local, "Programs", Name)');
    expect(setup).toContain("Registry.CurrentUser.CreateSubKey(UninstallKey)");
    expect(setup).not.toMatch(/Registry\.LocalMachine|runas|requireAdministrator/);
    expect(read("windows/app.manifest")).toContain('<requestedExecutionLevel level="asInvoker" uiAccess="false"/>');
    // Unpacked beside where it goes and swapped in, and never written outside the folder.
    expect(setup).toContain('string fresh = InstallDir + ".new";');
    expect(setup).toContain("if (!to.StartsWith(root, StringComparison.OrdinalIgnoreCase)) throw");
    // A copy that's running isn't replaced under it.
    expect(setup).toContain("if (Running(InstallDir)) throw");
  });

  it("remove only the folder the installer made, and leave the GM's rooms and settings", () => {
    const setup = read("windows/Setup.cs");
    const removing = setup.slice(setup.indexOf("#else"));
    expect(removing).toContain("if (!string.Equals(here, Path.GetFullPath(InstallDir).TrimEnd('\\\\'), StringComparison.OrdinalIgnoreCase) || !IsOurs(here))");
    expect(removing).toContain("if (Running(here)) throw");
    expect(removing).toContain("Your rooms and settings stay where they are, in");
    // The data folder is only ever named, never deleted.
    expect(removing).not.toMatch(/Delete\w*\(\s*DataDir/);
    expect(setup).toContain('static string DataDir { get { return Path.Combine(Local, DataFolder); } }');
  });

  it("start the server with the folder's own Node, and keep the window open on a failure", () => {
    const launch = packager.fill(read("windows/launch.cmd"), values);
    expect(launch).toContain('"%~dp0node.exe" "%~dp0local-server\\run.mjs" --open %*');
    expect(launch).toContain("if errorlevel 1 (");
    expect(launch).toContain("title Tabletop");
  });

  it("put in an update the launcher fetched, from one block read whole, and start again in the same window", () => {
    const launch = packager.windowsText(packager.fill(read("windows/launch.cmd"), values), "launch.cmd");
    const from = launch.indexOf('if %errorlevel%==75 if exist "%~dp0update-ready.txt" (');
    const to = launch.indexOf("if errorlevel 1 (");
    expect(from).toBeGreaterThan(launch.indexOf("run.mjs"));
    expect(to).toBeGreaterThan(from);
    const block = launch.slice(from, to);
    // The installer replaces this very file, so the block is read before any of it runs: its brackets must be its own.
    const lines = block.split("\r\n").filter((l) => !/^\s*rem /.test(l));
    // Three open (the if's, the list's, the loop's) and three close, each matched: none in what's said or set.
    expect(lines.join("\n").match(/\(/g)).toHaveLength(3);
    expect(lines.join("\n").match(/\)/g)).toHaveLength(3);
    for (const said of lines.filter((l) => /^\s*(echo|set|start|cd) /.test(l))) expect(said, said).not.toMatch(/[()]/);
    expect(block).toContain('for /f "usebackq delims=" %%U in ("%~dp0update-ready.txt") do (');
    // Out of the folder first (a folder someone is standing in can't be replaced), and the installer waited for.
    expect(block.indexOf('cd /d "%TEMP%"')).toBeLessThan(block.indexOf('start "" /wait "%%U" /update'));
    // The version it was, without brackets, for the new one to say what happened; then the same script again.
    expect(block).toContain('set "TABLETOP_UPDATED=2026.11.15 ce618e4"');
    expect(block.trimEnd().endsWith('"%~f0" %*\r\n  )\r\n)')).toBe(true);
  });

  it("take /update: quiet, and patient with the copy that's stopping to make way", () => {
    const setup = read("windows/Setup.cs");
    expect(setup).toContain('if (a == "/update" || a == "-update") { quiet = true; update = true; }');
    expect(setup).toContain("for (int i = 0; update && i < 60 && Running(InstallDir); i++) Thread.Sleep(500);");
    // The older copy is set aside until the new one is in, and put back if it never is.
    expect(setup).toContain('string aside = InstallDir + ".old";');
    expect(setup.indexOf("if (had) MoveFolder(InstallDir, aside);")).toBeLessThan(setup.indexOf("MoveFolder(fresh, InstallDir);"));
    expect(setup).toContain("if (had && !Directory.Exists(InstallDir)) try { Directory.Move(aside, InstallDir); } catch { }");
  });
});

describe("what a copy is built with", () => {
  it("looks for newer versions only where its builder publishes them", () => {
    const updates = { base: "https://files.example.test/tabletop", publicKey: "KEY" };
    expect(packager.updateSource(updates)).toEqual({ feed: "https://files.example.test/tabletop/stable/latest.json", key: "KEY" });
    expect(packager.updateSource({ ...updates, base: "https://files.example.test/" }, "trial-2")).toEqual({ feed: "https://files.example.test/trial-2/latest.json", key: "KEY" });
    expect(packager.FEED_FILE).toBe("latest.json");
    // A builder with nowhere to publish makes a copy that never looks anywhere.
    for (const none of [null, undefined, {}, { base: "https://files.example.test/" }, { publicKey: "KEY" }]) expect(packager.updateSource(none as never), JSON.stringify(none)).toBeNull();
    for (const bad of ["", "Stable", "a/b", "../x", "a b"]) expect(() => packager.updateSource(updates, bad), bad).toThrow(/isn't a channel's name/);
  });

  it("has Dungeon beside the app when the builder has its code, and not otherwise", () => {
    expect(packager.DUNGEON_FOLDER).toBe("dist-dungeon");
    expect(packager.dungeonCheckout(["--no-dungeon", "--dungeon", "/somewhere"], {}, () => "/elsewhere")).toBeNull();
    expect(packager.dungeonCheckout([], {}, () => undefined)).toBeNull();
    expect(() => packager.dungeonCheckout(["--dungeon", "/no/such/folder"], {}, () => undefined)).toThrow(/isn't a Dungeon checkout/);
    expect(() => packager.dungeonCheckout([], { DUNGEON_DIR: "/no/such/folder" }, () => undefined)).toThrow(/isn't a Dungeon checkout/);
    expect(() => packager.dungeonCheckout([], {}, () => "/no/such/folder")).toThrow(/isn't a Dungeon checkout/);
    // Only a Dungeon that can be told Table's port, in place of one address for it; and only one that,
    // beside a table, answers at the computer's own addresses alone (a visitor through the table's
    // internet link can otherwise ask for it by name).
    const keepsHome = `return new Response("This Dungeon isn't shared at this address.", { status: 421 });`;
    expect(packager.dungeonProblem(`const port = Number(env.TABLE_PORT); ${keepsHome}`)).toBeNull();
    expect(packager.dungeonProblem('new URL("/api/dungeon/hop", env.TABLE_URL)')).toMatch(/from before it could run beside a table/);
    expect(packager.dungeonProblem("const port = Number(env.TABLE_PORT);")).toMatch(/could be asked for through the table's internet link/);
    expect(packager.optionValue(["--as", "Trial", "--keep"], "--as")).toBe("Trial");
    expect(packager.optionValue(["--keep"], "--as")).toBeUndefined();
    expect(() => packager.optionValue(["--as"], "--as")).toThrow(/needs something after it/);
  });
});
