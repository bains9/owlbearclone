// What's a table's own, and so is never written into the code: where its Dungeon (the map
// maker) is, if it has one, and the lines it shows under "Loading map…". Each is set where the
// table is deployed (the Worker's DUNGEON_URL and LOADING_LINES: see the README), read by the
// server (worker/table.ts) and passed to the page when it asks who it is (/api/me) and when it
// joins a room (the hello message). A table with neither set has no Dungeon button and no line.
//
// A table run on a GM's own computer (local-server/) has settings of its own kind, which that
// server sets and a deployed table never has: the Dungeon installed beside it (dungeonPort) and
// the address other devices know it by (home): its home network's, or its public one.

export interface TableSettings {
  /** Dungeon's address, as "https://dungeon.example.com/", or null for a table without one. */
  dungeon: string | null;
  /**
   * For a table run on a GM's own computer with Dungeon installed beside it (local-server/):
   * the port Dungeon is on there. That Dungeon has no address to set: it's the same computer,
   * by whatever name a browser reached the table (dungeonAddress). Null for every other table.
   */
  dungeonPort: number | null;
  /** The lines shown under "Loading map…", one at a time. Empty for none. */
  lines: string[];
  /**
   * For a table run on the GM's own computer and shared: the address other devices open it at.
   * Shared with the home network, "http://192.168.1.20:5230"; shared over the internet, the
   * HTTPS address its tunnel has. Null for every other table.
   */
  home: string | null;
}

export const NO_TABLE_SETTINGS: TableSettings = { dungeon: null, dungeonPort: null, lines: [], home: null };

export const TABLE_LIMITS = { lines: 100, line: 200 } as const;

/** This computer, by the names a browser on it would use. */
export function isLocalHost(hostname: string): boolean {
  return hostname === "localhost" || hostname.endsWith(".localhost") || hostname === "127.0.0.1";
}

/**
 * Dungeon's address from whatever was set: its origin with a closing slash, or null when it's
 * not set or not an address a page should be sent to (https, or http on this computer alone).
 * Dungeon is always at the top of its host, so anything after the host is dropped.
 */
export function cleanDungeonUrl(raw: unknown): string | null {
  if (typeof raw !== "string" || !raw.trim() || raw.length > 300) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.username || url.password) return null;
  if (url.protocol !== "https:" && !(url.protocol === "http:" && isLocalHost(url.hostname))) return null;
  return `${url.origin}/`;
}

/** A port from whatever was set (a number, or one in text), or null. */
export function cleanPort(raw: unknown): number | null {
  const port = typeof raw === "number" ? raw : typeof raw === "string" && /^\d{1,5}$/.test(raw.trim()) ? Number(raw.trim()) : NaN;
  return Number.isInteger(port) && port > 0 && port < 65536 ? port : null;
}

/** Where a page is, as much as finding the Dungeon beside it needs: `location`, or a request's URL. */
export interface Here {
  protocol: string;
  hostname: string;
}

/**
 * Where a table's Dungeon is, for someone who has the table open at `here`: the address that
 * was set or, with Dungeon beside it on a GM's own computer, that computer at Dungeon's port,
 * by the name `here` has for it ("http://192.168.1.20:5231/" for a phone on the home network,
 * "http://localhost:5231/" on the computer itself). Null for a table without one, and for
 * someone who has such a table open over HTTPS: they came in through its tunnel, which leads
 * to the table alone, and that port is only on the computer at home.
 */
export function dungeonAddress(set: { dungeon?: unknown; dungeonPort?: unknown } | null | undefined, here: Here | null | undefined): string | null {
  const fixed = cleanDungeonUrl(set?.dungeon);
  if (fixed) return fixed;
  const port = cleanPort(set?.dungeonPort);
  if (port === null || !here || !here.hostname || here.protocol !== "http:") return null;
  return `${here.protocol}//${here.hostname}:${port}/`;
}

/**
 * The loading lines from whatever was set: a list, or text that is either a JSON list or one
 * line to a row. Each is trimmed and kept to one row of plain text; empty ones are dropped.
 */
export function cleanLines(raw: unknown): string[] {
  let list: unknown = raw;
  if (typeof raw === "string") {
    const text = raw.trim();
    list = text.split(/\r?\n/);
    if (text.startsWith("[")) {
      try {
        list = JSON.parse(text);
      } catch {
        // Not a list after all: its rows, as they are.
      }
    }
  }
  if (!Array.isArray(list)) return [];
  const out: string[] = [];
  for (const entry of list) {
    if (typeof entry !== "string") continue;
    // eslint-disable-next-line no-control-regex
    const line = entry.replace(/[\u0000-\u001f\u007f]+/g, " ").trim().slice(0, TABLE_LIMITS.line).trim();
    if (line) out.push(line);
    if (out.length >= TABLE_LIMITS.lines) break;
  }
  return out;
}

/** A home network's address for this table, from whatever was set: plain HTTP at a numbered address, or null. */
export function cleanHomeAddress(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const m = /^http:\/\/((?:\d{1,3}\.){3}\d{1,3})(:\d{1,5})?\/?$/.exec(raw.trim());
  if (!m) return null;
  try {
    const url = new URL(raw.trim());
    return isLocalHost(url.hostname) ? null : url.origin;
  } catch {
    return null;
  }
}

/** A table's public address as a page may keep it: an HTTPS origin and nothing after it, or null. */
export function cleanPublicAddress(raw: unknown): string | null {
  if (typeof raw !== "string" || raw.length > 300) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.pathname !== "/" || url.search || url.hash) return null;
  return isLocalHost(url.hostname) ? null : url.origin;
}

/**
 * Settings as a page keeps them, from whatever the server sent. Given where the page is, its
 * `dungeon` is where Dungeon is from there: a Dungeon beside the table as well as one with an
 * address of its own (dungeonAddress), so the page has one thing to look at.
 */
export function cleanTableSettings(raw: unknown, here: Here | null = null): TableSettings {
  const o = (typeof raw === "object" && raw !== null ? raw : {}) as { dungeon?: unknown; dungeonPort?: unknown; lines?: unknown; home?: unknown };
  return { dungeon: dungeonAddress(o, here), dungeonPort: cleanPort(o.dungeonPort), lines: cleanLines(o.lines), home: cleanHomeAddress(o.home) ?? cleanPublicAddress(o.home) };
}
