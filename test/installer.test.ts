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
    expect(packager.SERVER_FILES).toEqual(["run.mjs", "options.mjs", "private.mjs", "settings.mjs"]);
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
});
