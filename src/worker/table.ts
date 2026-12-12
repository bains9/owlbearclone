// This table's own settings, as set where it's deployed (shared/table.ts says what they are
// and how a page gets them): DUNGEON_URL and LOADING_LINES, as plain settings or as secrets.
// Neither is in wrangler.jsonc, because the code doesn't know whose table it is. The third,
// HOME_ADDRESS, is the local server's (local-server/run.mjs): a deployed table has none.

import { NO_TABLE_SETTINGS, cleanDungeonUrl, cleanHomeAddress, cleanLines, type TableSettings } from "../shared/table";
import { HOME_NETWORK, isHomeNetwork } from "./plainHttp";

/** From the Worker's settings; none at all (a room made bare, in a test) is a table with none of them. */
export function tableSettings(env: { DUNGEON_URL?: unknown; LOADING_LINES?: unknown; PLAIN_HTTP?: unknown; HOME_ADDRESS?: unknown } | null | undefined): TableSettings {
  if (!env) return NO_TABLE_SETTINGS;
  // Only on a table that lets its home network in, and only an address that network would have.
  const home = env.PLAIN_HTTP === HOME_NETWORK ? cleanHomeAddress(env.HOME_ADDRESS) : null;
  return { dungeon: cleanDungeonUrl(env.DUNGEON_URL), lines: cleanLines(env.LOADING_LINES), home: home && isHomeNetwork(new URL(home).hostname) ? home : null };
}
