// Which addresses a table on its GM's own computer answers to (the local server, local-server/run.mjs).
//
// A deployed table is served at whatever address Cloudflare routes to it, and none of this is
// asked there. A copy on someone's own computer is different: anything that can reach its port
// can ask it for any name. A tunnel or a proxy pointed at the port would have it serve the
// whole table at an address its GM never chose. So such a copy answers only where its sharing
// says, and is told which that is:
//
//   "here"    this computer's own names (localhost and the like), over plain HTTP, always;
//   "home"    home-network addresses, when the GM shares it with the home network (PLAIN_HTTP);
//   "public"  the one HTTPS address the launcher's tunnel has, when the GM shares it over the
//             internet (PUBLIC_ADDRESS).
//
// The address is read from the request's Host header as well as from its URL, and the two must
// agree. The runtime the local server uses lets any visitor choose the URL the app is handed
// (its MF-Original-URL header, meant for its own tools); Host it leaves alone. Without the
// check a visitor from anywhere could say they were "localhost".
//
// "here" means "asked for by this computer's own name", which is only the same as "sent from
// this computer" while nothing else can reach the port: not shared, or shared over the internet
// (the runtime then listens to this computer alone). Shared with the home network, a device in
// the house can ask for "localhost" by name. So nothing is trusted to "here" on such a table
// that the house isn't trusted with (loginKey.ts).
//
// Kept apart from index.ts so tests can check it without the Workers runtime.

import { HOME_NETWORK, isHomeNetwork, isThisComputer } from "./plainHttp";

/** How a request reached a table on its GM's own computer. */
export type Reach = "here" | "home" | "public";

export interface ReachEnv {
  PLAIN_HTTP?: unknown;
  PUBLIC_ADDRESS?: unknown;
}

/** A host name as two things that mean the same would both write it: lower case, no closing dot, no brackets. */
function plain(hostname: string): string {
  return hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
}

/** The name in a Host header ("Table.Example.com:8443" is "table.example.com"), or null for none or nonsense. */
function hostName(host: string | null): string | null {
  if (!host || /[\s/@?#\\]/.test(host)) return null;
  try {
    return plain(new URL(`http://${host}`).hostname) || null;
  } catch {
    return null;
  }
}

/** The public address the launcher gave, as an origin ("https://table.example.com"), or null. */
export function publicOrigin(env: ReachEnv): string | null {
  const raw = env.PUBLIC_ADDRESS;
  if (typeof raw !== "string" || !raw.trim() || raw.length > 300) return null;
  let url: URL;
  try {
    url = new URL(raw.trim());
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password) return null;
  // A public address is one the internet could reach: never this computer, never the home network.
  if (isThisComputer(url.hostname) || isHomeNetwork(url.hostname)) return null;
  return url.origin;
}

/** Null: this copy isn't shared at the address the request came for, or the address was forged. */
export function reachOf(url: URL, host: string | null, env: ReachEnv): Reach | null {
  const name = hostName(host);
  if (name === null || name !== plain(url.hostname)) return null;
  // A browser on the computer asks over plain HTTP. "localhost" over HTTPS is a request something in front
  // (a proxy, a tunnel set to rewrite Host) has renamed, and whoever sent it could be anywhere.
  if (isThisComputer(name)) return url.protocol === "http:" ? "here" : null;
  if (env.PLAIN_HTTP === HOME_NETWORK && isHomeNetwork(name)) return "home";
  const open = publicOrigin(env);
  if (open && plain(new URL(open).hostname) === name) return "public";
  return null;
}

/** What's said to a request this copy doesn't answer. */
export function notSharedHere(): Response {
  return new Response("This Tabletop isn't shared at this address.", {
    status: 421,
    headers: { "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" },
  });
}
