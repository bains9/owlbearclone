// The name a GM sign-in attempt is counted under (Directory.beginLoginAttempt keeps the counts).
//
// On a deployed table it's the visitor's address as Cloudflare reports it. On a table on its
// GM's own computer it goes by how the request got there (reach.ts):
//   at the computer itself   one name of its own, so nobody elsewhere can use up or close the
//                            GM's tries where the table runs. Not on a table shared with the
//                            home network: there a device in the house can ask for "localhost"
//                            by name, so the computer counts with the house;
//   over the home network    one name for the whole house. There the runtime hands the app
//                            whatever address header the visitor sent, so devices can't be
//                            told apart in a way a visitor couldn't fake;
//   through the tunnel       Cloudflare's report again: it writes that header itself, and
//                            refuses a visitor who sends one of their own.

import type { Reach } from "./reach";

/** The GM at the computer the table runs on. */
export const HERE_KEY = "here";
/** Everyone on the home network, together. */
export const HOME_KEY = "home";

/**
 * `ip` is the CF-Connecting-IP header, or null. IPv6 addresses count per /64, since anyone
 * with IPv6 has a whole /64 to rotate through. `sharedWithHome`: the table lets its home
 * network in (PLAIN_HTTP).
 */
export function loginKey(ip: string | null, reach: Reach | null, sharedWithHome = false): string {
  if (reach === "home" || (reach === "here" && sharedWithHome)) return HOME_KEY;
  if (reach === "here") return HERE_KEY;
  if (ip === null) return "local";
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  const groups = tail !== undefined ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return `${groups
    .slice(0, 4)
    .map((g) => (g || "0").toLowerCase())
    .join(":")}::/64`;
}
