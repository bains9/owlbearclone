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
interface TunnelModule {
  CLOUDFLARED: { version: string; windows: { file: string; sha256: string }; linux: { file: string; sha256: string } };
  TUNNEL_CONFIG: string;
  tunnelProgram(programDir: string, platform?: string, env?: Record<string, string | undefined>): string;
  tunnelCommand(o: { port: number; token?: string | null; config?: string | null }): { args: string[]; env: Record<string, string> };
  addressIn(text: string): string | null;
  startTunnel(o: { exe: string; port: number; token?: string | null; address?: string | null; wait?: number; onExit?: () => void; pidFile?: string | null; configFile?: string | null; env?: Record<string, string | undefined> }): Promise<Tunnel>;
  stopLeftover(pidFile: string, exe: string): Promise<boolean>;
  untilItAnswers(address: string, startId: string, o?: { tries?: number; every?: number; ask?: (url: string, init?: unknown) => Promise<Response> }): Promise<boolean>;
  sharedLines(o: { address: string; own: boolean }): string[];
  notSharedLines(why: string): string[];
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

  it("gives up when no address comes, and leaves nothing running", async () => {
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

  it("when a made address changes while it runs", () => {
    expect(tunnel.movedLines("https://new-words-here.trycloudflare.com")).toEqual(["", "*** The link for players has CHANGED. The old one no longer works. The new one:", "            https://new-words-here.trycloudflare.com", ""]);
  });
});
