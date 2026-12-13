// A map moved to another of the GM's rooms (asked for on 2026-12-12: the GM reorganizes maps
// between rooms, and until now only tokens could go from one room to another, shared/roomMove.ts).
// In Scenes, **Move to another room…** on a scene's row: the GM picks the room, and the map arrives
// there as a new scene after the ones it has, not shown to players, with everything it has: its
// picture, its map data, its grid, fog, lighting and walls, what the party has explored of it, its
// drawings and notes, and every token on it with its picture, stats and HP, its campaign note's
// link and the spells on it. **Leave a copy here** copies it instead.
//
// The Worker (worker/moveRoutes.ts) copies its pictures into that room first, a few at a time; then
// that room takes the map from this one, all of it in one go (Room.takeScenes); and only once it
// has it all is the map taken out of this room (Room.removeScenes), and only if it's still what
// that room got. If anything fails on the way, nothing leaves, and the GM is told.
//
// Everything on the map goes with it, characters' tokens and players' own too: unlike tokens
// moved on their own, the map they stand on is leaving. So a map players are on doesn't move
// (mapHeld): moving one never changes what anyone sees.

import { MAX_EXPLORE_MAPS, bitsToText, exploreGrid, keyCells, textToBits } from "./explore";
import { GM_OWNER, isId, isOwner, isSheetId, sanitizeItem, sanitizeScene } from "./sanitize";
import { terrainId } from "./terrain";
import { sanitizeTokenStats, type TokenStats } from "./tokenStats";
import type { Asset, GridSettings, Item, Scene, SceneMapData } from "./types";
import { switchUnits } from "./units";
import { parseNoteRef } from "./vault";

/** Maps one move takes at most: a room's worth (a map's levels go together). */
export const MAX_MOVE_MAPS = 100;
/**
 * Pictures copied in one request, and their bytes: the page asks again until they're all there
 * (a request has only so many asks of the bucket, and a map's picture can be 12 MB).
 */
export const PICTURES_AT_ONCE = 12;
export const PICTURE_BYTES_AT_ONCE = 32 * 1024 * 1024;
/** How much of maps one move carries (their scenes, what's on them, what's explored), as text. */
export const MAX_MOVE_BYTES = 24 * 1024 * 1024;

/** What the party, or one of its characters (`who`), has explored of a scene, as the Room keeps it. */
export interface ExploredRow {
  sceneId: string;
  who: string;
  key: string;
  bits: string;
  lit?: string;
}

/** What moving maps would take (worker/room.ts mapPlan): their names, and the pictures they use. */
export interface MapPlan {
  maps: { id: string; name: string }[];
  /** Their pictures, as the room they're in has them: the maps', their map data, and their tokens'. */
  assets: Asset[];
}

/** Maps leaving a room (worker/room.ts exportScenes): everything that goes with them. */
export interface MapBundle {
  scenes: Scene[];
  /** Everything on them: tokens (whoever's), drawings and notes, fog, built floors and walls. */
  items: Item[];
  /** Their tokens' stats and HP, by token id (GM only, never a player's). */
  stats: Record<string, TokenStats>;
  /** Their tokens' campaign notes' links, by token id (GM only). */
  notes: Record<string, string>;
  explored: ExploredRow[];
  assets: Asset[];
  /** Stands for all of it but the pictures: the maps leave only while they're still this (Room.removeScenes). */
  stamp: string;
}

/** Maps arriving in a room (worker/room.ts takeScenes), which takes them from the room they're in. */
export interface MapArrival {
  /** The room they come from. */
  from: string;
  /** Each map's id there to its id here (new: nothing here has it). */
  ids: Record<string, string>;
  /**
   * Each picture they use (by its id there) to this room's: one it had already, or one of `made`.
   * null: its file has gone there, so the map arrives without it, as it shows there.
   */
  pictures: Record<string, string | null>;
  /** Pictures made for them in this room: their files are copied already. */
  made: Asset[];
  /** A copy: they stay in the room they come from too. */
  keep: boolean;
}

/** What the GM's told once they've gone. */
export interface MapMoveResult {
  /** The names of the maps that went. */
  moved: string[];
  room: { id: string; name: string };
  /** The maps as they are there. */
  maps: { id: string; name: string }[];
  /** They were copied: they're here as well, as asked. */
  copied?: true;
  /** They're in the other room, but weren't taken out of this one: why. The GM deletes one of the two. */
  stuck?: string;
}

/** Not there yet: pictures are still being copied, so the page asks again. */
export interface MapMoveProgress {
  copying: { left: number; copied: number };
}

/**
 * Why maps can't leave their room now, in words for the GM, or null when they can: players see
 * one of them, or someone sent off on their own does (`sentTo`: the scenes people were sent to).
 * A room's every map can go: there's nothing else to show anyone. A copy leaves nobody without
 * their map, so it's never held.
 */
export function mapHeld(moving: readonly Pick<Scene, "id" | "name">[], inRoom: number, live: string | null, sentTo: readonly string[]): string | null {
  if (moving.length >= inRoom) return null;
  const seen = moving.find((s) => s.id === live);
  if (seen) return `Players see “${seen.name}”. Show them another map first, or leave a copy here.`;
  const sent = moving.find((s) => sentTo.includes(s.id));
  if (sent) return `Someone you sent off on their own sees “${sent.name}”. Bring them back to the party first, or leave a copy here.`;
  return null;
}

/** Two of a room's files that look like the same one: the same kind, name, size and type (the Worker then compares the files). */
export function sameFile(a: Asset, b: Asset): boolean {
  return a.kind === b.kind && a.name === b.name && a.bytes === b.bytes && a.width === b.width && a.height === b.height && a.mime === b.mime;
}

/** "“Coast”", "“Keep” and its 3 levels" (a map's levels, by the map's own name), "“Coast” and 2 other maps". */
export function mapNames(names: readonly string[], levelsOf?: string): string {
  const n = names.length;
  if (levelsOf && n > 1) return `“${levelsOf}” and its ${n} levels`;
  if (n <= 1) return `“${names[0] ?? "The map"}”`;
  return `“${names[0]}” and ${n - 1} other map${n - 1 === 1 ? "" : "s"}`;
}

/** "“Coast” moved to “Northreach”.", or copied. */
export function mapMovedText(r: Pick<MapMoveResult, "moved" | "room" | "copied">, levelsOf?: string): string {
  return `${mapNames(r.moved, levelsOf)} ${r.copied ? "copied" : "moved"} to “${r.room.name}”.`;
}

/**
 * A stamp for text: the same text always gives the same stamp, and other text as good as never
 * does. Not a secret: it only tells whether a map is still what it was a moment ago.
 */
export function stampOf(parts: readonly string[]): string {
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  let length = 0;
  const mix = (c: number) => {
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  };
  for (const p of parts) {
    for (let i = 0; i < p.length; i++) mix(p.charCodeAt(i));
    // Between parts, so "ab" + "c" isn't "a" + "bc".
    mix(0x10ffff);
    length += p.length;
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return `${parts.length}.${length}.${(h2 >>> 0).toString(36)}.${(h1 >>> 0).toString(36)}`;
}

/**
 * The names that hold levels together as one map (a file's `level.group`, a Dungeon bringing-in's
 * `batch`) that arriving scenes must take anew: a scene already in the room has the same name and
 * is the same level, so it's a copy of the map, and the two are two maps. A level arriving where
 * only its map's other levels are keeps the name, and joins them.
 */
export function regroupFor(arriving: readonly Scene[], inRoom: Iterable<Scene>, newId: () => string): Record<string, string> {
  const level = (s: Scene): string[] => [...(s.dungeon ? [`${s.dungeon.batch} ${s.dungeon.index}`] : []), ...(s.level ? [`${s.level.group} ${s.level.index}`] : [])];
  const have = new Set<string>();
  for (const s of inRoom) for (const k of level(s)) have.add(k);
  const out: Record<string, string> = {};
  for (const s of arriving) for (const k of level(s)) if (have.has(k)) out[k.split(" ")[0]] ??= newId();
  return out;
}

/** Maps as they'll be in the room they arrive in (rehomeMaps). */
export interface Rehomed {
  scenes: Scene[];
  items: Item[];
  stats: Record<string, TokenStats>;
  notes: Record<string, string>;
  explored: ExploredRow[];
}

/**
 * Maps from another room as they'll be in this one: under new ids (`ids` for the scenes, `newId`
 * for what's on them; a built map's chunks take theirs from their scene and place), after this
 * room's scenes, showing this room's pictures (`pictures`, as MapArrival has them), and, in a room
 * that measures in metres, switched from feet (5 ft = 1.5 m), as a restored backup's scenes are.
 * Everything that names something else keeps naming it: a spell its token, a scene's Dungeon notes
 * their notes, stats, links and explored maps their token or scene. Levels stay one map, under the
 * name they share (a file's `level.group`, a Dungeon bringing-in's `batch`), so levels moved one
 * at a time come together again; `regroup` gives those names anew where this room already has
 * that very level (a copy of the map), so the arriving one is a map of its own. Or why they can't be.
 */
export function rehomeMaps(
  b: Pick<MapBundle, "scenes" | "items" | "stats" | "notes" | "explored" | "assets">,
  o: {
    ids: Record<string, string>;
    pictures: Record<string, string | null>;
    metric: boolean;
    grid: GridSettings;
    firstOrder: number;
    now: number;
    newId: () => string;
    regroup?: Record<string, string>;
  },
): Rehomed | { error: string } {
  const listed = new Set(b.assets.map((a) => a.id));
  // A picture's id here: null for one that had gone there already (the room has no such picture,
  // or its file is gone), undefined for one that should have been copied and wasn't.
  const pictureOf = (id: string | null | undefined): string | null | undefined => {
    if (!id || !listed.has(id)) return null;
    const mine = o.pictures[id];
    return mine === null ? null : isId(mine) ? mine : undefined;
  };
  const missing = { error: "One of its pictures wasn't copied. Try again." };
  const nameOf = new Map(b.scenes.map((s) => [s.id, s.name]));

  // New ids first: scenes' own notes and spells on tokens name other things on the map.
  const itemIds = new Map<string, string>();
  for (const it of b.items) {
    const sceneId = o.ids[it.sceneId];
    if (!isId(sceneId)) return { error: "Try again." };
    itemIds.set(it.id, it.kind === "terrain" && !it.hidden ? terrainId(sceneId, it.cx, it.cy) : o.newId());
  }

  const scenes: Scene[] = [];
  const sorted = [...b.scenes].sort((x, y) => x.order - y.order || x.createdAt - y.createdAt);
  for (const [n, s] of sorted.entries()) {
    const id = o.ids[s.id];
    if (!isId(id)) return { error: "Try again." };
    const map = pictureOf(s.mapAssetId);
    if (map === undefined) return missing;
    const { mapData: data, dungeon: link, level, ...rest } = s;
    const renamed = (name: string) => o.regroup?.[name] ?? name;
    let mapData: SceneMapData | undefined;
    if (data) {
      const sidecar = pictureOf(data.assetId);
      if (sidecar === undefined) return missing;
      // Lined up with this map's picture: with its copy here. With another (the data is paused): still that one.
      if (sidecar) mapData = { ...data, assetId: sidecar, forAssetId: map && data.forAssetId === s.mapAssetId ? map : data.forAssetId };
    }
    // The link to Dungeon goes by the picture Dungeon drew: without the picture there's no link.
    const dungeon =
      link && map ? { ...link, batch: renamed(link.batch), asset: map, ...(link.notes ? { notes: link.notes.map((l) => ({ id: l.id, item: itemIds.get(l.item) ?? l.item })) } : {}) } : undefined;
    const units = o.metric ? switchUnits(s.grid, true) : null;
    const scene = sanitizeScene(
      {
        ...rest,
        id,
        order: o.firstOrder + n,
        createdAt: o.now + n,
        mapAssetId: map,
        ...(units ? { grid: { ...s.grid, ...units } } : {}),
        ...(mapData ? { mapData } : {}),
        ...(dungeon ? { dungeon } : {}),
        ...(level ? { level: { ...level, group: renamed(level.group) } } : {}),
      },
      undefined,
      o.grid,
    );
    if (!scene) return { error: `“${s.name}” couldn't be put there.` };
    scenes.push(scene);
  }

  const items: Item[] = [];
  for (const it of b.items) {
    const raw: Record<string, unknown> = { ...it, id: itemIds.get(it.id), sceneId: o.ids[it.sceneId] };
    if (it.kind === "token") {
      const picture = pictureOf(it.assetId);
      if (picture === undefined) return missing;
      raw.assetId = picture;
    }
    if (it.kind === "drawing" && it.on) raw.on = itemIds.get(it.on) ?? it.on;
    const item = sanitizeItem(raw, isOwner(it.owner) ? it.owner : GM_OWNER);
    if (!item || item.kind !== it.kind) {
      const what = it.kind === "token" ? it.label.trim() || "A token" : it.kind === "drawing" ? "A drawing or note" : it.kind === "fog" ? "Some of the fog" : "Part of the built map";
      return { error: `${what} on “${nameOf.get(it.sceneId) ?? "the map"}” couldn't be put there.` };
    }
    items.push(item);
  }

  const tokens = new Set(items.filter((i) => i.kind === "token").map((i) => i.id));
  const stats: Record<string, TokenStats> = {};
  for (const [was, s] of Object.entries(b.stats)) {
    const id = itemIds.get(was);
    const clean = sanitizeTokenStats(s);
    if (id && tokens.has(id) && clean) stats[id] = clean;
  }
  const notes: Record<string, string> = {};
  for (const [was, ref] of Object.entries(b.notes)) {
    const id = itemIds.get(was);
    if (id && tokens.has(id) && parseNoteRef(ref)) notes[id] = ref;
  }

  // What's explored goes by the scene's grid, which is as it was: anything kept for another grid is let go, as the Room lets it go.
  const explored: ExploredRow[] = [];
  const byId = new Map(scenes.map((s) => [s.id, s]));
  const kept = new Map<string, number>();
  for (const e of b.explored) {
    const scene = byId.get(o.ids[e.sceneId] ?? "");
    const total = keyCells(e.key);
    if (!scene || !total || e.key !== exploreGrid(scene).key || !(e.who === "" || isSheetId(e.who))) continue;
    const n = kept.get(scene.id) ?? 0;
    if (n >= MAX_EXPLORE_MAPS) continue;
    kept.set(scene.id, n + 1);
    explored.push({ sceneId: scene.id, who: e.who, key: e.key, bits: bitsToText(textToBits(e.bits, total)), ...(typeof e.lit === "string" ? { lit: bitsToText(textToBits(e.lit, total)) } : {}) });
  }
  return { scenes, items, stats, notes, explored };
}
