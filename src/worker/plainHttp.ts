// Where plain HTTP is allowed. A table is HTTPS only: a plain-HTTP visitor is sent on to HTTPS,
// and the GM's cookie is never sent without it. There are two exceptions.
//
// One: this computer itself (localhost), for development and for a table run at home (the
// local server, local-server/run.mjs).
//
// Two: a table run at home whose GM has chosen to share it on their home network (the local
// server's "share": "home-network", which sets PLAIN_HTTP to "home-network"). Addresses that
// only exist inside a home network then count as well: 192.168.1.20, gamebox.local and so on.
// There's no certificate to be had for those, so it's plain HTTP or nothing. What travels is
// only as private as that network: the GM's password and everyone's moves cross it unencrypted.
// Browsers also keep microphones for HTTPS pages, so voice chat works only on the computer
// running it. A table that players reach over the internet needs HTTPS, and doesn't set this.
//
// Kept apart from index.ts so tests can check it without the Workers runtime.

/** What PLAIN_HTTP is set to, to let a home network in. */
export const HOME_NETWORK = "home-network";

/** A URL's host name without the brackets an IPv6 address comes in. */
function bare(hostname: string): string {
  return hostname.replace(/^\[|\]$/g, "").toLowerCase();
}

/** This computer, by the names a browser on it would use. */
export function isThisComputer(hostname: string): boolean {
  const h = bare(hostname);
  return h === "localhost" || h.endsWith(".localhost") || h === "127.0.0.1";
}

/**
 * An address that only exists inside a private network: the private and link-local IPv4 and
 * IPv6 ranges (and 100.64.0.0/10, which carriers and private overlay networks use), a name
 * with no dot in it, or one under .local, .lan, .home, .internal or .home.arpa.
 */
export function isHomeNetwork(hostname: string): boolean {
  const h = bare(hostname);
  if (!h) return false;
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(h);
  if (v4) {
    const [a, b, c, d] = v4.slice(1).map(Number);
    if (a > 255 || b > 255 || c > 255 || d > 255) return false;
    return a === 10 || (a === 172 && b >= 16 && b <= 31) || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 100 && b >= 64 && b <= 127);
  }
  if (h.includes(":")) {
    // fc00::/7 (unique local) and fe80::/10 (link-local).
    return /^f[cd][0-9a-f]{2}:/.test(h) || /^fe[89ab][0-9a-f]:/.test(h);
  }
  if (!/^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*$/.test(h)) return false;
  // All digits and dots that isn't an address (1.2.3) is nothing.
  if (/^[\d.]+$/.test(h)) return false;
  if (!h.includes(".")) return true;
  return /\.(local|lan|home|internal|home\.arpa)$/.test(h);
}

/** Whether a request at this address may stay on plain HTTP, given what PLAIN_HTTP is set to. */
export function plainHttpOk(url: URL, setting: unknown): boolean {
  return isThisComputer(url.hostname) || (setting === HOME_NETWORK && isHomeNetwork(url.hostname));
}
