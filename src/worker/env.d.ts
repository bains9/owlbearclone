// What a table may or may not have, set where it's deployed (local.jsonc, or as secrets): none
// of it is in wrangler.jsonc, so `wrangler types` (worker-configuration.d.ts) doesn't know it.
interface Env {
  /** Where this table's Dungeon (the map maker) is. Not set: a table without one. */
  DUNGEON_URL?: string;
  /** The lines shown under "Loading map…": a list, or text with one line to a row. */
  LOADING_LINES?: string | string[];
  /** Dungeon's bucket of maps, for backing them up and putting them back. */
  DUNGEON_MAPS?: R2Bucket;
  /** "home-network": a table run at home lets its home network in over plain HTTP (plainHttp.ts). Never set on a deployed table. */
  PLAIN_HTTP?: string;
  /** With that: where its other devices open it, for links copied on the GM's own computer ("http://192.168.1.20:5230"). */
  HOME_ADDRESS?: string;
  /** Set by the local server (local-server/run.mjs), and so never on a deployed table: this table runs on its GM's own computer. */
  LOCAL_SERVER?: string;
  /** There too, with Dungeon installed beside it: the port Dungeon is on, on that same computer. */
  DUNGEON_PORT?: number | string;
}
