// This table's own settings, as set where it's deployed (shared/table.ts says what they are
// and how a page gets them): DUNGEON_URL and LOADING_LINES, as plain settings or as secrets.
// Neither is in wrangler.jsonc, because the code doesn't know whose table it is. The others,
// HOME_ADDRESS, PUBLIC_ADDRESS and DUNGEON_PORT, are the local server's (local-server/run.mjs): a
// deployed table has none of them.

import { NO_TABLE_SETTINGS, cleanDungeonUrl, cleanHomeAddress, cleanLines, cleanPort, dungeonAddress, type Here, type TableSettings } from "../shared/table";
import { HOME_NETWORK, isHomeNetwork } from "./plainHttp";
import { publicOrigin } from "./reach";

/** What of the Worker's settings is a table's own. */
type TableEnv = { DUNGEON_URL?: unknown; DUNGEON_PORT?: unknown; LOADING_LINES?: unknown; PLAIN_HTTP?: unknown; HOME_ADDRESS?: unknown; LOCAL_SERVER?: unknown; PUBLIC_ADDRESS?: unknown };

/** Where this table's Dungeon is for a request that came to `url` (shared/table.ts, dungeonAddress), or null. */
export function dungeonFor(env: TableEnv | null | undefined, url: Here): string | null {
  return dungeonAddress(tableSettings(env), url);
}

/** From the Worker's settings; none at all (a room made bare, in a test) is a table with none of them. */
export function tableSettings(env: TableEnv | null | undefined): TableSettings {
  if (!env) return NO_TABLE_SETTINGS;
  // Only on a table that lets its home network in, and only an address that network would have.
  const home = env.PLAIN_HTTP === HOME_NETWORK ? cleanHomeAddress(env.HOME_ADDRESS) : null;
  return {
    dungeon: cleanDungeonUrl(env.DUNGEON_URL),
    dungeonPort: cleanPort(env.DUNGEON_PORT),
    lines: cleanLines(env.LOADING_LINES),
    // Or, shared over the internet instead: the address its tunnel has (reach.ts), which only the local server gives.
    home: home && isHomeNetwork(new URL(home).hostname) ? home : env.LOCAL_SERVER ? publicOrigin(env) : null,
  };
}
