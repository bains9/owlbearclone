// Wrong GM passwords are counted by how the visitor reached the table (src/worker/loginKey.ts,
// Directory.beginLoginAttempt). On a deployed table that is by the address Cloudflare reports.
// On a table on its GM's own computer there are three ways in (reach.ts), and each is counted
// its own way: the GM at the computer always has their own tries; the home network counts as
// one visitor, because there a visitor can send the address header themself (the runtime keeps
// one a request already has: seen on 2026-12-24); and through the tunnel it's Cloudflare's report.
import { describe, expect, it, vi } from "vitest";
import { HERE_KEY, HOME_KEY, loginKey } from "../src/worker/loginKey";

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

const { DatabaseSync } = (await import(/* @vite-ignore */ "node:" + "sqlite")) as {
  DatabaseSync: new (path: string) => { prepare(q: string): { all(...b: unknown[]): Record<string, unknown>[] } };
};
// The runtime compares secrets with a function of its own, which Node keeps elsewhere.
const nodeCrypto = (await import(/* @vite-ignore */ "node:" + "crypto")) as { timingSafeEqual(a: Uint8Array, b: Uint8Array): boolean };
const subtle = crypto.subtle as unknown as { timingSafeEqual?: (a: ArrayBuffer | Uint8Array, b: ArrayBuffer | Uint8Array) => boolean };
subtle.timingSafeEqual ??= (a, b) => nodeCrypto.timingSafeEqual(new Uint8Array(a as ArrayBuffer), new Uint8Array(b as ArrayBuffer));

interface Dir {
  beginLoginAttempt(key: string, own?: boolean): boolean;
  loginSucceeded(key: string, own?: boolean): void;
}

/** The table's own Directory, on Node's SQLite. */
async function directory(): Promise<Dir> {
  const { Directory } = (await import(/* @vite-ignore */ "../src/worker/" + "directory")) as { Directory: new (ctx: unknown, env: unknown) => Dir };
  const db = new DatabaseSync(":memory:");
  const sql = {
    exec(q: string, ...b: unknown[]) {
      const rows = db.prepare(q).all(...b);
      return { toArray: () => rows, one: () => rows[0], [Symbol.iterator]: () => rows[Symbol.iterator]() };
    },
  };
  return new Directory({ storage: { sql }, blockConcurrencyWhile: (f: () => unknown) => f() }, {});
}

describe("the name a sign-in attempt is counted under", () => {
  it("is the visitor's address on a deployed table, as before", () => {
    expect(loginKey("203.0.113.9", null)).toBe("203.0.113.9");
    expect(loginKey("2001:db8:1:2:3:4:5:6", null)).toBe("2001:db8:1:2::/64");
    expect(loginKey(null, null)).toBe("local");
  });

  it("is Cloudflare's report of the visitor through the tunnel", () => {
    expect(loginKey("203.0.113.9", "public")).toBe("203.0.113.9");
    expect(loginKey("2001:db8:1:2:3:4:5:6", "public")).toBe("2001:db8:1:2::/64");
  });

  it("is one name for the GM at the computer, whatever header came", () => {
    expect(HERE_KEY).toBe("here");
    expect(loginKey("203.0.113.9", "here")).toBe("here");
    expect(loginKey(null, "here")).toBe("here");
  });

  it("is the house's one name for this computer too, on a table shared with the home network", () => {
    // There a device in the house can ask for "localhost" by name (the runtime goes by the Host it's sent),
    // so "at the computer" can't be told from "in the house", and isn't given tries of its own.
    expect(loginKey(null, "here", true)).toBe("home");
    expect(loginKey("127.0.0.1", "here", true)).toBe("home");
    expect(loginKey("198.51.100.1", "home", true)).toBe("home");
    // Not shared with the home network, nothing but this computer can ask for that name.
    expect(loginKey(null, "here", false)).toBe("here");
  });

  it("is one name for the whole home network: a header a visitor sent buys no extra guesses", () => {
    expect(HOME_KEY).toBe("home");
    expect(loginKey("198.51.100.1", "home")).toBe("home");
    expect(loginKey("198.51.100.2", "home")).toBe("home");
  });
});

describe("wrong passwords from the internet", () => {
  it("never use up the GM's tries at the computer, nor close them", async () => {
    const d = await directory();
    // 60 wrong guesses from six addresses: the cap that pauses sign-in from new addresses.
    for (let a = 0; a < 6; a++) for (let i = 0; i < 10; i++) expect(d.beginLoginAttempt(`203.0.113.${a}`)).toBe(true);
    expect(d.beginLoginAttempt("203.0.113.99")).toBe(false);
    // The GM, at the computer: still let in to try.
    expect(d.beginLoginAttempt("here", true)).toBe(true);
  });

  it("leave the GM ten tries of their own at the computer, which count toward nobody else's", async () => {
    const d = await directory();
    for (let i = 0; i < 10; i++) expect(d.beginLoginAttempt("here", true)).toBe(true);
    expect(d.beginLoginAttempt("here", true)).toBe(false);
    for (let a = 0; a < 6; a++) for (let i = 0; i < 10; i++) expect(d.beginLoginAttempt(`203.0.113.${a}`), `${a} ${i}`).toBe(true);
  });

  it("a right password at the computer gives its try back, and doesn't loosen everyone's cap", async () => {
    const d = await directory();
    for (let i = 0; i < 10; i++) d.beginLoginAttempt("here", true);
    d.loginSucceeded("here", true);
    expect(d.beginLoginAttempt("here", true)).toBe(true);
    // Everyone's cap is still 60: the sign-in at the computer took nothing off it.
    for (let a = 0; a < 6; a++) for (let i = 0; i < 10; i++) d.beginLoginAttempt(`203.0.113.${a}`);
    expect(d.beginLoginAttempt("203.0.113.99")).toBe(false);
  });
});

describe("wrong passwords, through the app on a home-network table", () => {
  it("count the house as one visitor whatever header each sends, or whatever name each asks for", async () => {
    const d = await directory();
    const env = {
      LOCAL_SERVER: "yes",
      PLAIN_HTTP: "home-network",
      GM_PASSWORD: "the right password",
      ASSETS: { fetch: async () => new Response("page") },
      DIRECTORY: { getByName: () => d },
    };
    const worker = ((await import(/* @vite-ignore */ "../src/worker/" + "index")) as { default: { fetch(r: Request, env: unknown): Promise<Response> } }).default;
    const guess = (origin: string, host: string, from: string) =>
      worker.fetch(new Request(`${origin}/api/login`, { method: "POST", headers: { Host: host, Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": from }, body: JSON.stringify({ password: "a wrong one" }) }), env);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await guess("http://192.168.1.20:5230", "192.168.1.20:5230", `198.51.100.${i}`)).status);
    expect(statuses).toEqual([...Array(10).fill(401), 429]);
    // Asking for "localhost" by name, which a device in the house can do, buys no tries of its own.
    expect((await guess("http://localhost:5230", "localhost:5230", "198.51.100.200")).status).toBe(429);
  });

  it("give the GM at the computer their own tries when only the tunnel leads in from outside", async () => {
    const d = await directory();
    const env = {
      LOCAL_SERVER: "yes",
      PUBLIC_ADDRESS: "https://plain-words-here.trycloudflare.com",
      GM_PASSWORD: "the right password",
      ASSETS: { fetch: async () => new Response("page") },
      DIRECTORY: { getByName: () => d },
    };
    const worker = ((await import(/* @vite-ignore */ "../src/worker/" + "index")) as { default: { fetch(r: Request, env: unknown): Promise<Response> } }).default;
    const guess = (origin: string, host: string) =>
      worker.fetch(new Request(`${origin}/api/login`, { method: "POST", headers: { Host: host, Origin: origin, "Content-Type": "application/json", "CF-Connecting-IP": "203.0.113.9" }, body: JSON.stringify({ password: "a wrong one" }) }), env);
    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) statuses.push((await guess("https://plain-words-here.trycloudflare.com", "plain-words-here.trycloudflare.com")).status);
    expect(statuses).toEqual([...Array(10).fill(401), 429]);
    expect((await guess("http://localhost:5230", "localhost:5230")).status).toBe(401);
  });
});
