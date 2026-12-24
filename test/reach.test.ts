// Which addresses a table on its GM's own computer answers to (src/worker/reach.ts). Such a
// copy had no list: whatever name a tunnel or a proxy delivered was served, and any visitor
// could hand the app a URL of their choosing (the runtime's MF-Original-URL header). A deployed
// table is none of this code's business: only the local server sets LOCAL_SERVER.
import { describe, expect, it, vi } from "vitest";
import { notSharedHere, publicOrigin, reachOf } from "../src/worker/reach";

// The Worker's own objects extend the runtime's classes, which only exist inside it.
vi.mock("cloudflare:workers", () => ({
  DurableObject: class {
    ctx: unknown;
    env: unknown;
    constructor(ctx: unknown, env: unknown) {
      this.ctx = ctx;
      this.env = env;
    }
  },
  WorkerEntrypoint: class {},
}));

const HOME = { PLAIN_HTTP: "home-network" };
const NET = { PUBLIC_ADDRESS: "https://plain-words-here.trycloudflare.com" };
const at = (u: string, host: string | null, env = {}) => reachOf(new URL(u), host, env);

describe("which addresses a table on its GM's own computer answers to", () => {
  it("this computer's own names, however it's shared", () => {
    for (const env of [{}, HOME, NET]) {
      expect(at("http://localhost:5230/", "localhost:5230", env)).toBe("here");
      expect(at("http://127.0.0.1:5230/api/me", "127.0.0.1:5230", env)).toBe("here");
      expect(at("http://player.localhost:5230/", "player.localhost:5230", env)).toBe("here");
    }
  });

  it("this computer's own names only over plain HTTP: over HTTPS, something in front has renamed the request", () => {
    // A browser on the computer asks http://localhost. A request for "localhost" that came in over HTTPS came
    // through a proxy or a tunnel set to rewrite Host, and its visitor could be anyone.
    for (const env of [{}, HOME, NET]) {
      expect(at("https://localhost/", "localhost", env)).toBeNull();
      expect(at("https://127.0.0.1:5230/api/login", "127.0.0.1:5230", env)).toBeNull();
    }
  });

  it("home-network addresses only when it's shared with the home network", () => {
    expect(at("http://192.168.1.20:5230/", "192.168.1.20:5230", HOME)).toBe("home");
    expect(at("http://gamebox.local:5230/", "gamebox.local:5230", HOME)).toBe("home");
    expect(at("http://192.168.1.20:5230/", "192.168.1.20:5230", {})).toBeNull();
    expect(at("http://192.168.1.20:5230/", "192.168.1.20:5230", NET)).toBeNull();
  });

  it("the one public address it was told, and no other", () => {
    expect(at("https://plain-words-here.trycloudflare.com/r/abc", "plain-words-here.trycloudflare.com", NET)).toBe("public");
    // Whatever scheme the runtime made of it: only the tunnel can deliver that name.
    expect(at("http://plain-words-here.trycloudflare.com/", "plain-words-here.trycloudflare.com", NET)).toBe("public");
    expect(at("https://other-words.trycloudflare.com/", "other-words.trycloudflare.com", NET)).toBeNull();
    expect(at("https://plain-words-here.trycloudflare.com/", "plain-words-here.trycloudflare.com", {})).toBeNull();
    expect(at("https://plain-words-here.trycloudflare.com/", "plain-words-here.trycloudflare.com", HOME)).toBeNull();
    expect(at("https://table.example.com/", "table.example.com", {})).toBeNull();
  });

  it("refuses an address that isn't the one the request was sent to", () => {
    // MF-Original-URL lets any visitor choose the URL the app is handed; Host stays what it was.
    expect(at("http://localhost/api/login", "plain-words-here.trycloudflare.com", NET)).toBeNull();
    expect(at("http://localhost:5230/", "192.168.1.20:5230", HOME)).toBeNull();
    expect(at("http://localhost:5230/", null, {})).toBeNull();
    expect(at("http://localhost:5230/", "", {})).toBeNull();
    expect(at("http://localhost:5230/", "not a host", {})).toBeNull();
  });

  it("reads Host as a browser may write it: capitals, a port, a closing dot", () => {
    expect(at("http://localhost:5230/", "LOCALHOST:5230", {})).toBe("here");
    expect(at("https://plain-words-here.trycloudflare.com/", "Plain-Words-Here.TryCloudflare.com.", NET)).toBe("public");
    expect(at("https://plain-words-here.trycloudflare.com/", "plain-words-here.trycloudflare.com:443", NET)).toBe("public");
  });

  it("takes a public address only if it's HTTPS and not this computer or the home network", () => {
    expect(publicOrigin({ PUBLIC_ADDRESS: "https://table.example.com/x" })).toBe("https://table.example.com");
    for (const no of ["http://table.example.com", "https://localhost", "https://192.168.1.20", "https://gamebox.local", "https://user:pw@table.example.com", "", 7, undefined]) {
      expect(publicOrigin({ PUBLIC_ADDRESS: no }), String(no)).toBeNull();
    }
  });

  it("says so plainly to a request it doesn't answer", async () => {
    const res = notSharedHere();
    expect(res.status).toBe(421);
    expect(res.headers.get("Content-Type")).toBe("text/plain; charset=utf-8");
    expect(await res.text()).toBe("This Tabletop isn't shared at this address.");
  });
});

// The runtime compares secrets with a function of its own, which Node keeps elsewhere.
const nodeCrypto = (await import(/* @vite-ignore */ "node:" + "crypto")) as { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean };
const subtle = crypto.subtle as unknown as { timingSafeEqual?: (a: ArrayBuffer | Uint8Array, b: ArrayBuffer | Uint8Array) => boolean };
subtle.timingSafeEqual ??= (a, b) => nodeCrypto.timingSafeEqual(new Uint8Array(a as ArrayBuffer), new Uint8Array(b as ArrayBuffer));

describe("the app itself, asked at an address", () => {
  const worker = async () => ((await import(/* @vite-ignore */ "../src/worker/" + "index")) as { default: { fetch(r: Request, env: unknown): Promise<Response> } }).default;
  // What a deployed table has of all this: nothing.
  const deployed = {
    GM_PASSWORD: "twelve chars",
    ASSETS: { fetch: async () => new Response("page", { headers: { "Content-Type": "text/html" } }) },
    DIRECTORY: { getByName: () => ({ beginLoginAttempt: async () => true, loginSucceeded: async () => undefined, sessionSecret: async () => "s".repeat(64) }) },
  };
  const ask = async (url: string, host: string, env: unknown, init: RequestInit = {}) => (await worker()).fetch(new Request(url, { ...init, headers: { Host: host, ...(init.headers as Record<string, string> | undefined) } }), env);

  it("is asked only by a table on its GM's own computer: a deployed table answers as before", async () => {
    // No LOCAL_SERVER: any host is served, and plain HTTP is sent on to HTTPS as ever.
    const res = await ask("http://table.example.com/", "table.example.com", deployed);
    expect(res.status).toBe(308);
    expect(res.headers.get("Location")).toBe("https://table.example.com/");
    expect((await ask("https://table.example.com/api/build", "table.example.com", deployed)).status).toBe(200);
    // Even a request whose Host says otherwise: that check is the home copy's alone.
    expect((await ask("https://table.example.com/api/build", "elsewhere.example.com", deployed)).status).toBe(200);
  });

  it("refuses a name it wasn't told, and a forged one, on a GM's own computer", async () => {
    const own = { ...deployed, LOCAL_SERVER: "yes" };
    expect((await ask("https://table.example.com/", "table.example.com", own)).status).toBe(421);
    expect((await ask("https://table.example.com/api/me", "table.example.com", own)).status).toBe(421);
    expect((await ask("http://localhost/api/me", "table.example.com", own)).status).toBe(421);
    expect((await ask("http://localhost/api/build", "localhost", own)).status).toBe(200);
  });

  it("treats the public address as HTTPS: no redirect, and a Secure cookie", async () => {
    const own = { ...deployed, LOCAL_SERVER: "yes", PUBLIC_ADDRESS: "https://plain-words-here.trycloudflare.com" };
    const host = "plain-words-here.trycloudflare.com";
    const page = await ask(`http://${host}/`, host, own);
    expect(page.status).toBe(200);
    expect(await page.text()).toBe("page");
    const login = await ask(`http://${host}/api/login`, host, own, { method: "POST", headers: { "Content-Type": "application/json", Origin: `https://${host}` }, body: JSON.stringify({ password: "twelve chars" }) });
    expect(login.status).toBe(200);
    expect(login.headers.get("Set-Cookie")).toContain("; Secure");
    // And the address it had before this start is no longer answered.
    expect((await ask("https://old-words-there.trycloudflare.com/", "old-words-there.trycloudflare.com", own)).status).toBe(421);
  });
  it("answers who it is: its start value, its public address for links, and no Dungeon for someone on the internet", async () => {
    const own = { ...deployed, LOCAL_SERVER: "yes", PUBLIC_ADDRESS: "https://plain-words-here.trycloudflare.com", DUNGEON_PORT: 5231, START_ID: "s1" };
    const host = "plain-words-here.trycloudflare.com";
    const outside = (await (await ask(`https://${host}/api/me`, host, own)).json()) as Record<string, unknown>;
    expect(outside).toMatchObject({ local: true, start: "s1", home: "https://plain-words-here.trycloudflare.com", dungeon: null });
    expect((await ask(`https://${host}/api/dungeon/hop`, host, own)).status).toBe(404);
    const here = (await (await ask("http://localhost:5230/api/me", "localhost:5230", own)).json()) as Record<string, unknown>;
    expect(here).toMatchObject({ local: true, start: "s1", home: "https://plain-words-here.trycloudflare.com", dungeon: "http://localhost:5231/" });
    // A deployed table says nothing of the kind, whatever its settings were made to hold.
    const elsewhere = (await (await ask("https://table.example.com/api/me", "table.example.com", { ...deployed, START_ID: "s1", PUBLIC_ADDRESS: "https://plain-words-here.trycloudflare.com" })).json()) as Record<string, unknown>;
    expect(elsewhere.start).toBeUndefined();
    expect(elsewhere.home).toBeUndefined();
  });
});
