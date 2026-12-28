// The tunnel program (Cloudflare's cloudflared), as the local server runs it to share a table
// over the internet (local-server/tunnel.mjs). The real program is tried by running it, on a
// real copy: here a stand-in is started and stopped for real, and everything that reads or
// writes words is checked on the words.
import { afterAll, describe, expect, it } from "vitest";

interface Tunnel {
  address: string;
  pid: number;
  stop(): Promise<void>;
}
interface Shared {
  address?: string;
  why?: string;
  /** Not answering yet, and still being asked while the table runs. */
  waiting?: boolean;
}
interface TunnelModule {
  CLOUDFLARED: { version: string; windows: { file: string; sha256: string }; linux: { file: string; sha256: string } };
  TUNNEL_CONFIG: string;
  tunnelProgram(programDir: string, platform?: string, env?: Record<string, string | undefined>): string;
  tunnelCommand(o: { port: number; token?: string | null; config?: string | null }): { args: string[]; env: Record<string, string> };
  addressIn(text: string): string | null;
  startTunnel(o: { exe: string; port: number; token?: string | null; address?: string | null; wait?: number; onExit?: () => void; pidFile?: string | null; configFile?: string | null; env?: Record<string, string | undefined> }): Promise<Tunnel>;
  stopLeftover(pidFile: string, exe: string): Promise<boolean>;
  untilItAnswers(address: string, startId: string, o?: { tries?: number; every?: number; notBefore?: number; ask?: (url: string, init?: unknown) => Promise<Response>; sleep?(ms: number): Promise<void>; now?(): number; stop?(): boolean }): Promise<boolean>;
  SLOW_LINK: { tries: number; every: number };
  askingLater(stop: () => boolean): { tries: number; every: number; stop(): boolean };
  waitingLines(): string[];
  MADE_LINK: { wait: number; tries: number; every: number };
  askingFor(o: { own: boolean; madeAt: number }): { notBefore?: number; tries?: number; every?: number };
  sharer(o: {
    open(onExit: () => void): Promise<{ address: string; stop(): Promise<void> }>;
    answers(address: string): Promise<boolean>;
    tell(address: string | null): Promise<void>;
    say(lines: string[]): void;
    notAnswering: string;
    later?(address: string, gone: () => boolean): Promise<boolean>;
    sleep?(ms: number): Promise<void>;
    now?(): number;
  }): { open(): Promise<Shared>; confirm(): Promise<Shared>; stop(): Promise<void>; address(): string | null };
  sharedLines(o: { address: string; own: boolean }): string[];
  notSharedLines(why: string): string[];
  checkingLines(o: { own: boolean }): string[];
  movedLines(address: string): string[];
}

// The local server is plain .mjs: imported by a path tsc doesn't follow.
const tunnel = (await import(/* @vite-ignore */ "../local-server/" + "tunnel.mjs")) as TunnelModule;
const fs = (await import(/* @vite-ignore */ "node:" + "fs")) as {
  mkdtempSync(prefix: string): string;
  writeFileSync(path: string, data: string): void;
  readFileSync(path: string, encoding: "utf8"): string;
  existsSync(path: string): boolean;
  rmSync(path: string, o: { recursive: boolean; force: boolean }): void;
};
const os = (await import(/* @vite-ignore */ "node:" + "os")) as { tmpdir(): string };
const path = (await import(/* @vite-ignore */ "node:" + "path")) as { join(...parts: string[]): string; resolve(...parts: string[]): string };
const cp = (await import(/* @vite-ignore */ "node:" + "child_process")) as {
  spawn(cmd: string, args: string[], o: Record<string, unknown>): { pid: number; unref(): void };
  spawnSync(cmd: string, args: string[], o: Record<string, unknown>): { status: number | null; stdout: string };
};
const proc = (await import(/* @vite-ignore */ "node:" + "process")) as { default: { execPath: string; pid: number; kill(pid: number, signal?: number | string): boolean; env: Record<string, string | undefined> } };
const node = proc.default;

const FAKE = path.resolve("test/fixtures/fake-tunnel.mjs");
const made: string[] = [];
const folder = () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tabletop-tunnel-"));
  made.push(dir);
  return dir;
};
afterAll(() => {
  for (const dir of made) fs.rmSync(dir, { recursive: true, force: true });
});

const alive = (pid: number) => {
  try {
    node.kill(pid, 0);
    return true;
  } catch {
    return false;
  }
};
const gone = async (pid: number) => {
  for (let i = 0; i < 100 && alive(pid); i++) await new Promise((r) => setTimeout(r, 50));
  return !alive(pid);
};
/** The stand-in, started the way the launcher starts cloudflared. */
const start = (mode: string, more: Partial<Parameters<TunnelModule["startTunnel"]>[0]> = {}) =>
  tunnel.startTunnel({ exe: node.execPath, port: 5230, env: { TABLETOP_CLOUDFLARED_ARGS: JSON.stringify([FAKE]), FAKE_TUNNEL: mode }, ...more });

describe("the tunnel program's command", () => {
  it("makes an address each time when there's no token", () => {
    expect(tunnel.tunnelCommand({ port: 5230 })).toEqual({ args: ["tunnel", "--no-autoupdate", "--url", "http://127.0.0.1:5230"], env: {} });
  });

  it("keeps a token out of the arguments, where other programs could read it", () => {
    const { args, env } = tunnel.tunnelCommand({ port: 5230, token: "eyJsecret" });
    expect(args).toEqual(["tunnel", "--no-autoupdate", "run"]);
    expect(args.join(" ")).not.toContain("eyJsecret");
    expect(env).toEqual({ TUNNEL_TOKEN: "eyJsecret" });
  });

  it("names a configuration of its own, so one the GM has for other things isn't read", () => {
    // Seen 2026-12-24: with a config.yml in the user's .cloudflared folder a Quick Tunnel still gives an
    // address, and sends its visitors by that file's rules (a 404) and not to the table.
    expect(tunnel.tunnelCommand({ port: 5230, config: "C:/data/tunnel.yml" }).args).toEqual(["tunnel", "--no-autoupdate", "--config", "C:/data/tunnel.yml", "--url", "http://127.0.0.1:5230"]);
    expect(tunnel.tunnelCommand({ port: 5230, token: "eyJsecret", config: "C:/data/tunnel.yml" }).args).toEqual(["tunnel", "--no-autoupdate", "--config", "C:/data/tunnel.yml", "run"]);
    // Not an empty file: cloudflared prints an error about one.
    expect(tunnel.TUNNEL_CONFIG).toMatch(/^# .+\nno-autoupdate: true\n$/);
  });

  it("is found where the installers put it, or where it's told", () => {
    expect(tunnel.tunnelProgram("C:/Tabletop", "win32", {}).replaceAll("\\", "/")).toBe("C:/Tabletop/cloudflared/cloudflared.exe");
    expect(tunnel.tunnelProgram("/opt/tabletop", "linux", {}).replaceAll("\\", "/")).toBe("/opt/tabletop/cloudflared/cloudflared");
    expect(tunnel.tunnelProgram("/opt/tabletop", "linux", { TABLETOP_CLOUDFLARED: "/usr/bin/cloudflared" })).toBe("/usr/bin/cloudflared");
  });

  it("is one fixed version, with Cloudflare's own checksums", () => {
    expect(tunnel.CLOUDFLARED.version).toBe("2026.12.2");
    expect(tunnel.CLOUDFLARED.windows).toEqual({ file: "cloudflared-windows-amd64.exe", sha256: "6957105acaf646bd45a85f651057bde93738a7124dc41d6324f8abfe530a7264" });
    expect(tunnel.CLOUDFLARED.linux).toEqual({ file: "cloudflared-linux-amd64", sha256: "758796d8fdea3c095a6899865e50a7a80b99d12d63a6e0e881ac14dcb1da51c2" });
  });
});

describe("the address a Quick Tunnel prints", () => {
  it("is read out of its banner", () => {
    const banner =
      "2026-12-24T16:00:00Z INF |  Your quick Tunnel has been created! Visit it at (it may take some time to be reachable):  |\n2026-12-24T16:00:00Z INF |  https://seasonal-deck-organisms-sf.trycloudflare.com                                        |\n";
    expect(tunnel.addressIn(banner)).toBe("https://seasonal-deck-organisms-sf.trycloudflare.com");
  });

  it("isn't taken from anything else it says", () => {
    expect(tunnel.addressIn("INF Requesting new quick Tunnel on trycloudflare.com...")).toBeNull();
    expect(tunnel.addressIn("INF see https://developers.cloudflare.com/cloudflare-one/ for more")).toBeNull();
    expect(tunnel.addressIn("ERR https://api.trycloudflare.com/tunnel failed")).toBeNull();
    expect(tunnel.addressIn("")).toBeNull();
    // The address comes after the mention of the service that makes it.
    expect(tunnel.addressIn("ERR https://api.trycloudflare.com/tunnel slow\nINF |  https://real-words-here.trycloudflare.com  |")).toBe("https://real-words-here.trycloudflare.com");
  });
});

describe("starting and stopping it (a stand-in program, not cloudflared)", () => {
  it("goes when its launcher exits, however that comes about", async () => {
    // Seen 27 December 2026 on Ubuntu: an interrupt sent to the launcher alone left cloudflared running, and
    // the link answering 502. The runtime answers the signal first, by exiting at once (fixtures/launcher-exits.mjs).
    const run = cp.spawnSync(node.execPath, [path.resolve("test/fixtures/launcher-exits.mjs")], { encoding: "utf8", timeout: 20_000 });
    expect(run.status).toBe(130);
    const pid = Number(run.stdout);
    expect(pid).toBeGreaterThan(0);
    const left = !(await gone(pid));
    if (left) node.kill(pid);
    expect(left).toBe(false);
  });

  it("resolves with the address once it's printed, and stop() ends the program", async () => {
    const dir = folder();
    const pidFile = path.join(dir, "tunnel.json");
    const configFile = path.join(dir, "tunnel.yml");
    const t = await start("ok", { pidFile, configFile });
    expect(t.address).toBe("https://fake-words-here.trycloudflare.com");
    expect(alive(t.pid)).toBe(true);
    expect(JSON.parse(fs.readFileSync(pidFile, "utf8"))).toEqual({ pid: t.pid, exe: node.execPath });
    expect(fs.readFileSync(configFile, "utf8")).toBe(tunnel.TUNNEL_CONFIG);
    await t.stop();
    expect(alive(t.pid)).toBe(false);
    expect(fs.existsSync(pidFile)).toBe(false);
    // Stopping twice is nothing.
    await t.stop();
  });

  it("says why when the program gives up", async () => {
    await expect(start("dies")).rejects.toThrow("The tunnel didn't start: failed to request quick Tunnel: dial tcp: no such host");
  });

  it("says it plainly when Cloudflare has had too many requests for links from this computer", async () => {
    // Met on 2026-12-24: a dozen Quick Tunnels in two hours, and the next was turned down.
    await expect(start("refused")).rejects.toThrow("Cloudflare isn't giving this computer a new link just now: it has been asked for too many in a short time. Wait an hour or so and start Tabletop again.");
  });

  it("gives up when no address comes, and keeps no note of the one it started", async () => {
    const dir = folder();
    const pidFile = path.join(dir, "tunnel.json");
    await expect(start("silent", { wait: 500, pidFile })).rejects.toThrow("The tunnel didn't give an address in time.");
    // The one it started is named in no file any more, and is gone.
    expect(fs.existsSync(pidFile)).toBe(false);
  });

  it("says so when the program isn't there", async () => {
    await expect(tunnel.startTunnel({ exe: path.join(folder(), "no-such-program.exe"), port: 5230, env: {} })).rejects.toThrow("The tunnel program isn't in this copy of Tabletop.");
  });

  it("with a token, takes the address it was given and passes the token in the environment", async () => {
    const t = await start("token", { token: "eyJ" + "t".repeat(60), address: "https://table.example.com" });
    expect(t.address).toBe("https://table.example.com");
    await t.stop();
    expect(alive(t.pid)).toBe(false);
  });

  it("tells its owner when the program stops by itself, once, and not when it was asked to stop", async () => {
    let exits = 0;
    const t = await start("ok", { onExit: () => exits++ });
    node.kill(t.pid);
    expect(await gone(t.pid)).toBe(true);
    await new Promise((r) => setTimeout(r, 100));
    expect(exits).toBe(1);
    let asked = 0;
    const u = await start("ok", { onExit: () => asked++ });
    await u.stop();
    await new Promise((r) => setTimeout(r, 100));
    expect(asked).toBe(0);
  });

  it("stops one left behind by a copy that was killed, and only if it's the same program", async () => {
    const dir = folder();
    const pidFile = path.join(dir, "tunnel.json");
    // No file: nothing to do.
    expect(await tunnel.stopLeftover(pidFile, node.execPath)).toBe(false);
    // One left running, as after the launcher was killed outright.
    const left = cp.spawn(node.execPath, [FAKE], { detached: true, stdio: "ignore", env: { ...node.env, FAKE_TUNNEL: "silent" } });
    left.unref();
    fs.writeFileSync(pidFile, JSON.stringify({ pid: left.pid, exe: node.execPath }));
    expect(await tunnel.stopLeftover(pidFile, node.execPath)).toBe(true);
    expect(await gone(left.pid)).toBe(true);
    expect(fs.existsSync(pidFile)).toBe(false);
    // A number that now belongs to another program (this test itself): left alone.
    fs.writeFileSync(pidFile, JSON.stringify({ pid: node.pid, exe: path.join(dir, "cloudflared.exe") }));
    expect(await tunnel.stopLeftover(pidFile, path.join(dir, "cloudflared.exe"))).toBe(false);
    expect(alive(node.pid)).toBe(true);
    expect(fs.existsSync(pidFile)).toBe(false);
    // A file that isn't what it should be: thrown away, nothing stopped.
    fs.writeFileSync(pidFile, "{ not json");
    expect(await tunnel.stopLeftover(pidFile, node.execPath)).toBe(false);
    expect(fs.existsSync(pidFile)).toBe(false);
  }, 30_000);
});

describe("asking the public address who it is", () => {
  it("doesn't wait for ever on an address that takes the request and never answers", async () => {
    let signal: AbortSignal | undefined;
    await tunnel.untilItAnswers("https://x.trycloudflare.com", "s1", {
      tries: 1,
      every: 1,
      ask: async (_u: string, init?: unknown) => {
        signal = (init as { signal?: AbortSignal }).signal;
        return Response.json({ start: "s1" });
      },
    });
    expect(signal).toBeInstanceOf(AbortSignal);
  });

  it("is satisfied only by this running copy", async () => {
    const answers = [
      () => {
        throw new Error("no such host");
      },
      () => new Response("<html>", { status: 530 }),
      () => new Response("<html>not json</html>", { status: 200 }),
      () => Response.json({ local: true, start: "other" }),
      () => Response.json({ local: true, start: "s1" }),
    ];
    let n = 0;
    const asked: string[] = [];
    const ok = await tunnel.untilItAnswers("https://x.trycloudflare.com", "s1", {
      tries: 6,
      every: 1,
      ask: async (u: string) => {
        asked.push(u);
        return answers[n++]();
      },
    });
    expect(ok).toBe(true);
    expect(asked).toEqual(Array(5).fill("https://x.trycloudflare.com/api/me"));
  });

  it("doesn't ask after a link made this time until its name has had time to exist", async () => {
    // A resolver asked before the name exists remembers for a minute that there's no such name.
    let clock = 1000;
    const askedAt: number[] = [];
    const ok = await tunnel.untilItAnswers("https://x.trycloudflare.com", "s1", {
      notBefore: 1000 + tunnel.MADE_LINK.wait,
      tries: 3,
      every: 2000,
      now: () => clock,
      sleep: async (ms: number) => void (clock += ms),
      ask: async () => (askedAt.push(clock), Response.json({ start: "s1" })),
    });
    expect(ok).toBe(true);
    expect(askedAt).toEqual([1000 + tunnel.MADE_LINK.wait]);
    expect(tunnel.MADE_LINK.wait).toBeGreaterThanOrEqual(5000);
  });

  it("keeps asking after a link made this time for longer than a resolver remembers there's no such name", async () => {
    // trycloudflare.com's "no such name" is remembered for 60 seconds: giving up at 30 called a working link dead.
    let clock = 0;
    let asks = 0;
    const ok = await tunnel.untilItAnswers("https://x.trycloudflare.com", "s1", {
      tries: tunnel.MADE_LINK.tries,
      every: tunnel.MADE_LINK.every,
      now: () => clock,
      sleep: async (ms: number) => void (clock += ms),
      ask: async () => {
        asks++;
        if (clock < 75_000) throw Object.assign(new Error("fetch failed"), { cause: { code: "ENOTFOUND" } });
        return Response.json({ start: "s1" });
      },
    });
    expect(ok).toBe(true);
    expect(asks).toBeGreaterThan(30);
  });

  it("asks an address of the GM's own at once and briefly, and a link made this time late and for long", async () => {
    // The GM's own address exists already; one that leads elsewhere shouldn't hold the start up for minutes.
    // And a made link that still hasn't answered is asked for about a quarter of an hour more (askingLater), unless there's no point.
    const stop = () => false;
    expect(tunnel.askingLater(stop)).toEqual({ tries: tunnel.SLOW_LINK.tries, every: tunnel.SLOW_LINK.every, stop });
    expect(tunnel.SLOW_LINK.tries * tunnel.SLOW_LINK.every).toBeGreaterThanOrEqual(14 * 60_000);
    let asks = 0;
    expect(await tunnel.untilItAnswers("https://x.trycloudflare.com", "s1", { tries: 50, every: 1, sleep: async () => undefined, stop: () => asks >= 3, ask: async () => (asks++, Promise.reject(new Error("no such name"))) })).toBe(false);
    expect(asks).toBe(3);
    expect(tunnel.askingFor({ own: true, madeAt: 5000 })).toEqual({});
    expect(tunnel.askingFor({ own: false, madeAt: 5000 })).toEqual({ notBefore: 5000 + tunnel.MADE_LINK.wait, tries: tunnel.MADE_LINK.tries, every: tunnel.MADE_LINK.every });
    // The asking outlasts the minute a resolver remembers "no such name" for.
    expect(tunnel.MADE_LINK.tries * tunnel.MADE_LINK.every).toBeGreaterThanOrEqual(80_000);
  });

  it("is how the launcher asks", async () => {
    const run = fs.readFileSync(new URL("../local-server/run.mjs", import.meta.url) as unknown as string, "utf8");
    expect(run).toMatch(/untilItAnswers\(address, startId, askingFor\(\{ own: !!ownAddress, madeAt \}\)\)/);
  });

  it("gives up after its tries", async () => {
    let n = 0;
    expect(await tunnel.untilItAnswers("https://x.trycloudflare.com", "s1", { tries: 3, every: 1, ask: async () => (n++, Response.json({ start: "other" })) })).toBe(false);
    expect(n).toBe(3);
  });
});

describe("what the window says", () => {
  it("for an address made this time", () => {
    expect(tunnel.sharedLines({ address: "https://plain-words-here.trycloudflare.com", own: false })).toEqual([
      "",
      "  For players, over the internet:",
      "            https://plain-words-here.trycloudflare.com",
      "",
      "  This address lasts until you close this window. Next time it will be a different one:",
      "  send players the new link, and they join as new people (the guide says what that means,",
      "  and how to have an address that stays).",
      "  Anyone who has this address can reach your table's sign-in page, and any room they know the link of.",
    ]);
  });

  it("for an address of the GM's own", () => {
    expect(tunnel.sharedLines({ address: "https://table.example.com", own: true })).toEqual([
      "",
      "  For players, over the internet:",
      "            https://table.example.com",
      "",
      "  Anyone who has this address can reach your table's sign-in page, and any room they know the link of.",
    ]);
  });

  it("when it couldn't be shared", () => {
    expect(tunnel.notSharedLines("The tunnel didn't give an address in time.")).toEqual([
      "",
      "  NOT shared over the internet: The tunnel didn't give an address in time.",
      "  It's running for this computer only. Close this window and start it again to try once more.",
    ]);
  });

  it("while a made link still hasn't answered and the table is running without it", () => {
    expect(tunnel.waitingLines()).toEqual([
      "",
      "  Not shared over the internet YET: the link hasn't started answering.",
      "  Cloudflare is sometimes slow to make a new link work (minutes, on a bad day). This keeps trying",
      "  for a quarter of an hour, and shows the link here when it works. Until then it's running for",
      "  this computer only.",
    ]);
  });

  it("while the address is being asked for: a link that never answers is asked for a minute and a half", () => {
    expect(tunnel.checkingLines({ own: false })).toEqual(["Checking that the link leads to this table. A new link can take a minute or two to start answering…"]);
    expect(tunnel.checkingLines({ own: true })).toEqual(["Checking that your address leads to this table…"]);
  });

  it("when a made address changes while it runs", () => {
    expect(tunnel.movedLines("https://new-words-here.trycloudflare.com")).toEqual(["", "*** The link for players has CHANGED. The old one no longer works. The new one:", "            https://new-words-here.trycloudflare.com", ""]);
  });
});

describe("keeping a table shared while it runs (no program at all: the tunnel is a stand-in object)", () => {
  interface Fake {
    address: string;
    stopped: boolean;
    alive: boolean;
    /** It stops by itself, as cloudflared does when its connection is lost for good. */
    die(): void;
    stop(): Promise<void>;
  }
  /** A launcher's worth of stand-ins: what each start of the tunnel does, and what was told and said. */
  function world(starts: (string | { fail: string })[], o: { answers?: (address: string, w: { tunnels: Fake[] }) => boolean | Promise<boolean>; tell?: (address: string | null) => void; later?: (address: string, gone: () => boolean, w: { tunnels: Fake[] }) => boolean | Promise<boolean> } = {}) {
    const tunnels: Fake[] = [];
    const told: (string | null)[] = [];
    const said: string[] = [];
    let clock = 0;
    const w = { tunnels };
    const share = tunnel.sharer({
      open: async (onExit) => {
        const next = starts.shift() ?? "https://more-words-here.trycloudflare.com";
        if (typeof next !== "string") throw new Error(next.fail);
        const t: Fake = {
          address: next,
          stopped: false,
          alive: true,
          die() {
            if (!t.alive) return;
            t.alive = false;
            onExit();
          },
          async stop() {
            t.stopped = true;
            t.alive = false;
          },
        };
        tunnels.push(t);
        return t;
      },
      answers: async (address) => (o.answers ? o.answers(address, w) : true),
      tell: async (address) => {
        o.tell?.(address);
        told.push(address);
      },
      say: (lines) => void said.push(...lines),
      notAnswering: "The link didn't answer as this table.",
      ...(o.later ? { later: async (address: string, gone: () => boolean) => o.later!(address, gone, w) } : {}),
      sleep: async (ms) => void (clock += ms),
      now: () => clock,
    });
    const settle = () => new Promise((r) => setTimeout(r, 20));
    return { share, tunnels, told, said, settle, alive: () => tunnels.filter((t) => t.alive).length };
  }
  const A = "https://first-words-here.trycloudflare.com";
  const B = "https://second-words-here.trycloudflare.com";

  it("opens the tunnel, and counts it shared only once its address has answered", async () => {
    const w = world([A]);
    expect(await w.share.open()).toEqual({ address: A });
    expect(await w.share.confirm()).toEqual({ address: A });
    expect(w.share.address()).toBe(A);
    await w.share.stop();
    expect(w.tunnels[0].stopped).toBe(true);
    expect(w.share.address()).toBeNull();
  });

  it("says why when the tunnel can't be opened, and nothing is running", async () => {
    const w = world([{ fail: "The tunnel didn't start: no such host" }]);
    expect(await w.share.open()).toEqual({ why: "The tunnel didn't start: no such host" });
    expect(await w.share.confirm()).toEqual({ why: "The tunnel didn't start: no such host" });
    expect(w.alive()).toBe(0);
    expect(w.told).toEqual([]);
  });

  it("takes the address back from the app when it doesn't lead here, and stops that tunnel", async () => {
    const w = world([A], { answers: () => false });
    await w.share.open();
    expect(await w.share.confirm()).toEqual({ why: "The link didn't answer as this table." });
    expect(w.tunnels[0].stopped).toBe(true);
    expect(w.told).toEqual([null]);
    expect(w.share.address()).toBeNull();
  });

  // Cloudflare has been slow to make new links work since 15 December 2026 (cloudflared issue 1835: minutes,
  // on a bad day; seen here on the 28th). A link made this time is asked for a good while longer, in the background.
  it("keeps asking for a made link that hasn't answered yet, with the table running, and shows it when it answers", async () => {
    let answer!: (led: boolean) => void;
    const w = world([A], { answers: () => false, later: () => new Promise<boolean>((r) => (answer = r)) });
    await w.share.open();
    expect(await w.share.confirm()).toEqual({ waiting: true });
    // The tunnel is left running and the app keeps its address (the link is asked for through it), but it isn't counted shared.
    expect(w.tunnels[0].stopped).toBe(false);
    expect(w.told).toEqual([]);
    expect(w.share.address()).toBeNull();
    expect(w.said).toEqual([]);
    answer(true);
    await w.settle();
    expect(w.share.address()).toBe(A);
    expect(w.said.join("\n")).toContain("The link has started answering.");
    expect(w.said.join("\n")).toContain(`For players, over the internet:\n            ${A}`);
    // From here on it's kept shared like any other: a tunnel that stops is started again.
    w.tunnels[0].die();
    await w.settle();
    expect(w.tunnels).toHaveLength(2);
  });

  it("gives up on a made link that never answers: the tunnel is stopped, the app told, the window says why", async () => {
    const w = world([A], { answers: () => false, later: () => false });
    await w.share.open();
    expect(await w.share.confirm()).toEqual({ waiting: true });
    await w.settle();
    expect(w.tunnels[0].stopped).toBe(true);
    expect(w.told).toEqual([null]);
    expect(w.share.address()).toBeNull();
    expect(w.said).toEqual(tunnel.notSharedLines("The link still hadn't started answering after a quarter of an hour."));
  });

  it("stops asking when the tunnel stops during the longer wait, and says it isn't shared", async () => {
    let sawGone = false;
    const w = world([A], {
      answers: () => false,
      later: (_a, gone, { tunnels }) => {
        tunnels[0].die();
        sawGone = gone();
        return false;
      },
    });
    await w.share.open();
    await w.share.confirm();
    await w.settle();
    expect(sawGone).toBe(true);
    expect(w.said).toEqual(tunnel.notSharedLines("The tunnel stopped before its link started answering."));
    expect(w.told).toEqual([null]);
    // Not started again: it never was shared.
    expect(w.tunnels).toHaveLength(1);
  });

  it("says nothing more when the launcher is stopped during the longer wait", async () => {
    let answer!: (led: boolean) => void;
    let gone!: () => boolean;
    const w = world([A], { answers: () => false, later: (_a, g) => ((gone = g), new Promise<boolean>((r) => (answer = r))) });
    await w.share.open();
    await w.share.confirm();
    await w.share.stop();
    expect(gone()).toBe(true);
    answer(true);
    await w.settle();
    expect(w.said).toEqual([]);
    expect(w.told).toEqual([]);
    expect(w.share.address()).toBeNull();
    expect(w.tunnels[0].stopped).toBe(true);
  });

  it("asks longer for a link made again mid-session too, before calling it lost", async () => {
    const w = world([A, B], { answers: (address) => address === A, later: () => true });
    await w.share.open();
    await w.share.confirm();
    w.tunnels[0].die();
    await w.settle();
    expect(w.share.address()).toBe(B);
    expect(w.said.join("\n")).toContain("The new link hasn't started answering yet. Still trying…");
    expect(w.said.join("\n")).toContain("The link for players has CHANGED");
  });

  it("doesn't fall over when the tunnel stops while its address is being asked", async () => {
    // The check can take half a minute, and cloudflared can give up in that time.
    const w = world([A], {
      answers: (_a, { tunnels }) => {
        tunnels[0].die();
        return false;
      },
    });
    await w.share.open();
    expect(await w.share.confirm()).toEqual({ why: "The tunnel stopped as soon as it started." });
    expect(w.told).toEqual([null]);
    expect(w.alive()).toBe(0);
    // And it isn't started again behind the window's back: the window has said it isn't shared.
    await w.settle();
    expect(w.tunnels).toHaveLength(1);
  });

  it("starts it again when it stops mid-session, tells the app the new address, and says the link has changed", async () => {
    const w = world([A, B]);
    await w.share.open();
    await w.share.confirm();
    w.tunnels[0].die();
    await w.settle();
    expect(w.tunnels).toHaveLength(2);
    expect(w.told).toEqual([B]);
    expect(w.share.address()).toBe(B);
    expect(w.said.join("\n")).toContain("The link for players has CHANGED.");
    expect(w.said.join("\n")).toContain(B);
  });

  it("says nothing about a change when an address of the GM's own comes back, and doesn't restart the app for it", async () => {
    const own = "https://table.example.com";
    const w = world([own, own]);
    await w.share.open();
    await w.share.confirm();
    w.tunnels[0].die();
    await w.settle();
    expect(w.told).toEqual([]);
    expect(w.said.join("\n")).not.toContain("CHANGED");
    expect(w.said.join("\n")).toContain("It's back, at the same address.");
    expect(w.share.address()).toBe(own);
  });

  it("stops a tunnel that was coming back when the launcher stops meanwhile", async () => {
    let release: (ok: boolean) => void = () => undefined;
    let calls = 0;
    const w = world([A, B], { answers: () => (++calls === 1 ? true : new Promise<boolean>((r) => (release = r))) });
    await w.share.open();
    await w.share.confirm();
    w.tunnels[0].die();
    await w.settle();
    // The second tunnel is up and its address is being asked: this is when Tabletop is stopped, or updated.
    expect(w.alive()).toBe(1);
    await w.share.stop();
    expect(w.alive()).toBe(0);
    release(true);
    await w.settle();
    expect(w.alive()).toBe(0);
    expect(w.share.address()).toBeNull();
  });

  it("never has two tunnels at once, even when telling the app fails", async () => {
    let fails = 1;
    const w = world([A, B, "https://third-words-here.trycloudflare.com"], {
      tell: () => {
        if (fails-- > 0) throw new Error("the runtime didn't take it");
      },
    });
    await w.share.open();
    await w.share.confirm();
    w.tunnels[0].die();
    await w.settle();
    expect(w.alive()).toBe(1);
    expect(w.tunnels[1].stopped).toBe(true);
    expect(w.share.address()).toBe("https://third-words-here.trycloudflare.com");
  });

  it("doesn't keep asking Cloudflare when Cloudflare has said it's had too many requests", async () => {
    const refused = "Cloudflare isn't giving this computer a new link just now: it has been asked for too many in a short time. Wait an hour or so and start Tabletop again.";
    const w = world([A, { fail: refused }]);
    await w.share.open();
    await w.share.confirm();
    w.tunnels[0].die();
    await w.settle();
    expect(w.tunnels).toHaveLength(1);
    expect(w.told).toEqual([null]);
    expect(w.said.join("\n")).toContain(`NOT shared over the internet: ${refused}`);
    expect(w.said.join("\n")).not.toContain("Trying again");
  });

  it("tries again after another kind of failure, and gives up when it keeps stopping", async () => {
    const w = world([A, { fail: "The tunnel didn't start: no such host" }, B]);
    await w.share.open();
    await w.share.confirm();
    w.tunnels[0].die();
    await w.settle();
    expect(w.said.join("\n")).toContain("The tunnel didn't start: no such host Trying again in half a minute.");
    expect(w.share.address()).toBe(B);

    // One that dies every time it comes back: five tries in ten minutes, then no more.
    const dying = world([A]);
    await dying.share.open();
    await dying.share.confirm();
    for (let i = 0; i < 8; i++) {
      dying.tunnels.at(-1)!.die();
      await dying.settle();
    }
    expect(dying.tunnels).toHaveLength(6);
    expect(dying.said.join("\n")).toContain("NOT shared over the internet: The tunnel keeps stopping.");
    expect(dying.told.at(-1)).toBeNull();
    expect(dying.alive()).toBe(0);
  });

  it("takes the address back when the one that came back doesn't lead here", async () => {
    let calls = 0;
    const w = world([A, B], { answers: () => ++calls === 1 });
    await w.share.open();
    await w.share.confirm();
    w.tunnels[0].die();
    await w.settle();
    expect(w.told).toEqual([B, null]);
    expect(w.tunnels[1].stopped).toBe(true);
    expect(w.said.join("\n")).toContain("NOT shared over the internet: The link didn't answer as this table.");
    expect(w.share.address()).toBeNull();
  });
});
