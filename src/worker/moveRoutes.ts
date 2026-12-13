// GM: tokens moved to another of their rooms (shared/roomMove.ts), and that room's maps to choose from.
// The tokens, their pictures, stats and HP, campaign notes' links and the spells on them go into the
// other room first, in one go (Room.importTokens); only once it has them all are they taken out of this
// one (Room.removeMoved). If anything fails before that, nothing leaves and the GM is told why; a
// picture copied for them is deleted again. Should taking them out fail after they've arrived, they're
// in both rooms (never in neither), and the GM is told to delete them here.
//
// And a whole map moved, or copied, to another of their rooms (shared/mapMove.ts), by the same rule:
// its pictures are copied there first, a few in each request (the page asks again until they're all
// there); then that room takes the map from this one, all of it in one go (Room.takeScenes); and
// only then, and only if it's still what that room took, is it taken out of this one
// (Room.removeScenes).
import { randomId } from "../shared/ids";
import { MAX_MOVE_MAPS, PICTURES_AT_ONCE, PICTURE_BYTES_AT_ONCE, type MapMoveProgress, type MapMoveResult } from "../shared/mapMove";
import { MAX_MOVE, type MoveResult } from "../shared/roomMove";
import { isId } from "../shared/sanitize";
import type { Asset } from "../shared/types";
import { isGm } from "./auth";
import { fileKey } from "./room";

const HSTS = "max-age=31536000; includeSubDomains";
const MAX_JSON_BYTES = 16 * 1024;
const ROOM = /^[A-Za-z0-9]{12}$/;
const MAPS = /^\/api\/rooms\/([A-Za-z0-9]{12})\/maps$/;
const MOVE = /^\/api\/rooms\/([A-Za-z0-9]{12})\/move$/;
const MOVE_MAP = /^\/api\/rooms\/([A-Za-z0-9]{12})\/move-map$/;
/** How a picture's file is kept, as an upload is (index.ts): it never changes, so browsers keep it. */
const KEPT = "public, max-age=31536000, immutable";

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", "Strict-Transport-Security": HSTS },
  });
}

function fail(status: number, message: string): Response {
  return json({ error: message }, status);
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) return null;
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** A file in the bucket, as far as telling two apart goes. */
interface Kept {
  etag: string;
  size: number;
}

/** A room's files in the bucket, by picture id: one ask, or a few, however many pictures a map has. */
async function filesOf(env: Env, roomId: string): Promise<Map<string, Kept>> {
  const prefix = `rooms/${roomId}/`;
  const out = new Map<string, Kept>();
  let cursor: string | undefined;
  for (let page = 0; page < 6; page++) {
    const list = await env.FILES.list({ prefix, cursor });
    for (const o of list.objects) out.set(o.key.slice(prefix.length), { etag: o.etag, size: o.size });
    if (!list.truncated) return out;
    cursor = list.cursor;
  }
  throw new Error("That room has more files than can be listed.");
}

/**
 * GM: maps from room `from` to another room, or copied there (`keep`). Asked again and again until
 * it answers with where they went: while pictures are still to copy, it copies the next few and
 * says how many are left. A picture keeps its id in the other room, so one copied before (by an
 * earlier ask, or an earlier move) isn't copied again.
 */
async function moveMaps(request: Request, env: Env, from: string, rooms: { id: string; name: string }[]): Promise<Response> {
  const body = await readJson(request);
  const to = typeof body?.to === "string" ? body.to : "";
  const keep = body?.keep === true;
  const ids = Array.isArray(body?.scenes) ? [...new Set(body.scenes.filter(isId))].slice(0, MAX_MOVE_MAPS) : [];
  if (!ROOM.test(to) || !ids.length) return fail(400, "Say which map and which room.");
  if (to === from) return fail(400, "It's in this room already.");
  const target = rooms.find((r) => r.id === to);
  if (!rooms.some((r) => r.id === from) || !target) return fail(404, "Room not found.");
  const here = env.ROOMS.getByName(from);
  const there = env.ROOMS.getByName(to);
  const nothing = keep ? "Nothing was copied" : "Nothing moved";

  const plan = await here.mapPlan(ids, keep);
  if ("error" in plan) return fail(409, `${nothing}: ${plan.error}`);

  // Its pictures: the other room's own where it has them already, else copied there under the ids they have here.
  const pictures: Record<string, string | null> = {};
  const made: Asset[] = [];
  const todo: Asset[] = [];
  try {
    const [mine, theirs, have] = await Promise.all([filesOf(env, from), filesOf(env, to), there.picturesHere(plan.assets)]);
    for (const a of plan.assets) {
      const file = mine.get(a.id);
      // Its file has gone here: the map arrives without that picture, as it shows here.
      if (!file) {
        pictures[a.id] = null;
        continue;
      }
      const same = (id: string) => {
        const f = theirs.get(id);
        return !!f && f.etag === file.etag && f.size === file.size;
      };
      const got = have[a.id];
      // One of that room's own pictures (its copy of the same library entry, or the same file under another id).
      if (got && got.id !== a.id && (got.check ? same(got.id) : theirs.has(got.id))) {
        pictures[a.id] = got.id;
        continue;
      }
      pictures[a.id] = a.id;
      if (got?.id !== a.id) made.push({ ...a, createdAt: Date.now() });
      if (!same(a.id)) todo.push(a);
    }
    let copied = 0;
    let bytes = 0;
    for (const a of todo) {
      if (copied >= PICTURES_AT_ONCE || (copied > 0 && bytes + a.bytes > PICTURE_BYTES_AT_ONCE)) break;
      const obj = await env.FILES.get(fileKey(from, a.id));
      if (!obj) throw new Error("A picture's file went as it was read.");
      await env.FILES.put(fileKey(to, a.id), await obj.arrayBuffer(), { httpMetadata: { contentType: obj.httpMetadata?.contentType ?? a.mime, cacheControl: KEPT } });
      copied++;
      bytes += a.bytes;
    }
    if (copied < todo.length) return json({ copying: { left: todo.length - copied, copied } } satisfies MapMoveProgress);
  } catch {
    // What's copied so far stays in the bucket for the next try, which then has less to copy. No map there shows any of it.
    return fail(502, `${nothing}: its pictures couldn't be copied. Try again.`);
  }

  // That room takes it from this one: all of it, or none.
  const newIds: Record<string, string> = {};
  for (const m of plan.maps) newIds[m.id] = randomId(12);
  const moving = plan.maps.map((m) => m.id);
  let arrived: { maps: { id: string; name: string }[]; stamp: string | null } | { error: string };
  try {
    arrived = await there.takeScenes({ from, ids: newIds, pictures, made, keep });
  } catch {
    // No answer isn't a no: ask whether it has them before saying so.
    let has: boolean | null = null;
    try {
      has = await there.hasScenes(Object.values(newIds));
    } catch {
      // Still no answer.
    }
    if (has === null) return fail(502, `It isn't clear whether “${target.name}” took it: look there before you try again. Nothing has left this room.`);
    arrived = has ? { maps: plan.maps.map((m) => ({ id: newIds[m.id], name: m.name })), stamp: null } : { error: `“${target.name}” couldn't take it. Try again.` };
  }
  if ("error" in arrived) return fail(409, `${nothing}: ${arrived.error}`);

  // It's there: now, and only now, it leaves here; and only as what that room took.
  let stuck: string | undefined;
  if (!keep) {
    if (arrived.stamp === null) {
      stuck = "That room's answer never came, so it wasn't taken out of this room.";
    } else {
      try {
        const out = await here.removeScenes(moving, arrived.stamp);
        if ("kept" in out) stuck = out.kept;
      } catch {
        stuck = "It couldn't be taken out of this room.";
      }
    }
  }
  const result: MapMoveResult = {
    moved: plan.maps.map((m) => m.name),
    room: { id: target.id, name: target.name },
    maps: arrived.maps,
    ...(keep ? { copied: true as const } : {}),
    ...(stuck ? { stuck } : {}),
  };
  return json(result);
}

/** The response for a route about moving tokens or maps between rooms, or null when the path isn't one. */
export async function moveRoute(request: Request, env: Env, pathname: string, method: string): Promise<Response | null> {
  const maps = pathname.match(MAPS);
  const move = pathname.match(MOVE);
  const moveMap = pathname.match(MOVE_MAP);
  if (!maps && !move && !moveMap) return null;
  if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
  const rooms = await env.DIRECTORY.getByName("main").listRooms();

  // A room's maps, for choosing where tokens go.
  if (maps) {
    if (method !== "GET") return fail(405, "Method not allowed.");
    if (!rooms.some((r) => r.id === maps[1])) return fail(404, "Room not found.");
    const list = await env.ROOMS.getByName(maps[1]).mapList();
    return list ? json(list) : fail(404, "Room not found.");
  }

  if (method !== "POST") return fail(405, "Method not allowed.");
  if (moveMap) return moveMaps(request, env, moveMap[1], rooms);
  const from = move![1];
  const body = await readJson(request);
  const to = typeof body?.to === "string" ? body.to : "";
  const sceneId = body?.scene;
  const ids = Array.isArray(body?.tokens) ? [...new Set(body.tokens.filter(isId))].slice(0, MAX_MOVE) : [];
  if (!ROOM.test(to) || !isId(sceneId) || !ids.length) return fail(400, "Say which tokens, which room and which map.");
  if (to === from) return fail(400, "They're in this room already.");
  const target = rooms.find((r) => r.id === to);
  if (!rooms.some((r) => r.id === from) || !target) return fail(404, "Room not found.");
  const here = env.ROOMS.getByName(from);
  const there = env.ROOMS.getByName(to);

  const bundle = await here.exportTokens(ids);
  if ("error" in bundle) return fail(409, bundle.error);

  // Their pictures: the other room's own where it has them already, else copied there.
  const pictures: Record<string, string> = { ...(await there.picturesFor(bundle.assets)) };
  const made: Asset[] = [];
  const unmake = () => Promise.all(made.map((a) => env.FILES.delete(fileKey(to, a.id)).catch(() => undefined)));
  try {
    for (const a of bundle.assets) {
      if (pictures[a.id]) continue;
      const obj = await env.FILES.get(fileKey(from, a.id));
      // Its file has gone here: the token arrives without a picture, as it shows here.
      if (!obj) continue;
      const copy: Asset = { ...a, id: randomId(16), createdAt: Date.now() };
      await env.FILES.put(fileKey(to, copy.id), await obj.arrayBuffer(), { httpMetadata: { contentType: a.mime, cacheControl: "public, max-age=31536000, immutable" } });
      made.push(copy);
      pictures[a.id] = copy.id;
    }
  } catch {
    await unmake();
    return fail(502, "Nothing moved: their pictures couldn't be copied. Try again.");
  }

  let arrived: Awaited<ReturnType<typeof there.importTokens>>;
  try {
    arrived = await there.importTokens({ ...bundle, to: sceneId, pictures, made });
  } catch {
    arrived = { error: `“${target.name}” couldn't take them. Try again.` };
  }
  if ("error" in arrived) {
    await unmake();
    return fail(409, `Nothing moved: ${arrived.error}`);
  }

  // They're there: now, and only now, they leave here.
  let stuck = false;
  try {
    await here.removeMoved(bundle.tokens.map((t) => t.id));
  } catch {
    stuck = true;
  }
  const result: MoveResult = {
    moved: bundle.tokens.map((t) => t.label),
    room: { id: target.id, name: target.name },
    map: arrived.map,
    ...(stuck ? { stuck } : {}),
  };
  return json(result);
}
