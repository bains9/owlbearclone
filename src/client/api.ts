import type { MapMoveProgress, MapMoveResult } from "../shared/mapMove";
import type { MoveResult, RoomMap } from "../shared/roomMove";
import { linkOrigin } from "./homeAddress";
import type { Asset, AssetKind, RoomInfo, RoomSummary } from "../shared/types";

export class ApiError extends Error {
  constructor(
    message: string,
    public status: number,
  ) {
    super(message);
  }
}

async function call<T>(path: string, init: RequestInit = {}): Promise<T> {
  let res: Response;
  try {
    res = await fetch(path, {
      ...init,
      headers: { "Content-Type": "application/json", ...(init.headers ?? {}) },
      credentials: "same-origin",
    });
  } catch {
    throw new ApiError("Couldn't reach the server. Check your connection.", 0);
  }
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  if (!res.ok) throw new ApiError(data.error ?? `Request failed (${res.status})`, res.status);
  return data as T;
}

export const api = {
  /** configured: a GM password is set. google: Google sign-in is set up. dungeon: where this table's Dungeon is, if it has one. On a table run on the GM's own computer (local): dungeonPort, the Dungeon beside it; home, its address on the home network. */
  me: () => call<{ gm: boolean; configured: boolean; google: boolean; dungeon?: string | null; dungeonPort?: number; home?: string; local?: boolean }>("/api/me"),
  login: (password: string) => call<{ gm: boolean }>("/api/login", { method: "POST", body: JSON.stringify({ password }) }),
  logout: () => call<{ gm: boolean }>("/api/logout", { method: "POST", body: "{}" }),
  /** GM only: the key in this room's table display link. */
  displayKey: (roomId: string) => call<{ key: string }>(`/api/rooms/${roomId}/display`),
  checkDisplayKey: (roomId: string, key: string) =>
    call<{ valid: boolean }>(`/api/rooms/${roomId}/display?key=${encodeURIComponent(key)}`),
  listRooms: () => call<RoomSummary[]>("/api/rooms"),
  createRoom: (name: string) => call<RoomInfo>("/api/rooms", { method: "POST", body: JSON.stringify({ name }) }),
  deleteRoom: (id: string) => call<{ deleted: string }>(`/api/rooms/${id}`, { method: "DELETE" }),
  /** GM only: a room's maps, for moving tokens there (shared/roomMove.ts). */
  roomMaps: (id: string) => call<RoomMap[]>(`/api/rooms/${id}/maps`),
  /** GM only: tokens from room `from` to map `scene` of room `to`, with their pictures, stats and spells. */
  moveTokens: (from: string, to: string, scene: string, tokens: string[]) =>
    call<MoveResult>(`/api/rooms/${from}/move`, { method: "POST", body: JSON.stringify({ to, scene, tokens }) }),
  /**
   * GM only: maps (scenes) from room `from` to room `to` with everything they have, or copied there
   * (`keep`). Their pictures are copied first, a few in each ask: asked again while it answers `copying`.
   */
  moveMaps: (from: string, to: string, scenes: string[], keep: boolean) =>
    call<MapMoveResult | MapMoveProgress>(`/api/rooms/${from}/move-map`, { method: "POST", body: JSON.stringify({ to, scenes, keep }) }),
};

export function fileUrl(roomId: string, assetId: string): string {
  return `/api/files/${roomId}/${assetId}`;
}

export function roomUrl(roomId: string): string {
  return `${linkOrigin()}/r/${roomId}`;
}

/** The link that opens a room as a table display (it needs the GM's display key). */
export function displayUrl(roomId: string, key: string): string {
  return `${linkOrigin()}/r/${roomId}?display=${encodeURIComponent(key)}`;
}

// Pictures only: a "mapdata" sidecar goes straight to uploadBlob, so it is never re-encoded.
const LIMITS: Record<"map" | "token", { maxDim: number; maxBytes: number }> = {
  // Big enough for detailed battle maps, small enough for a phone to hold in memory. 10240 since
  // 16 November 2026 (it was 6144): Dungeon's maps can be 200 squares a side, and one that big
  // still comes in at the 51 pixels a square a 120-square map always had (6144 / 120).
  map: { maxDim: 10240, maxBytes: 12 * 1024 * 1024 },
  token: { maxDim: 1024, maxBytes: 1.5 * 1024 * 1024 },
};
/** The longest map picture kept as it is; a longer one is shrunk (prepareImage). */
export const MAP_MAX_SIDE = LIMITS.map.maxDim;

const PASSTHROUGH = ["image/png", "image/jpeg", "image/webp", "image/gif", "image/avif"];

function canvasToBlob(canvas: HTMLCanvasElement, type: string, quality: number): Promise<Blob | null> {
  return new Promise((resolve) => canvas.toBlob(resolve, type, quality));
}

/**
 * Shrinks and re-encodes an image when it's larger than needed. Also says how big
 * the original was, so a grid measured on it can be scaled to match.
 */
export async function prepareImage(
  file: Blob,
  kind: "map" | "token",
): Promise<{ blob: Blob; width: number; height: number; sourceWidth: number; sourceHeight: number }> {
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new Error("That file isn't an image this browser can read.");
  }
  const { width, height } = bitmap;
  const { maxDim, maxBytes } = LIMITS[kind];
  if (PASSTHROUGH.includes(file.type) && Math.max(width, height) <= maxDim && file.size <= maxBytes) {
    bitmap.close();
    return { blob: file, width, height, sourceWidth: width, sourceHeight: height };
  }
  const scale = Math.min(1, maxDim / Math.max(width, height));
  const w = Math.max(1, Math.round(width * scale));
  const h = Math.max(1, Math.round(height * scale));
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser couldn't process the image.");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close();
  let blob = await canvasToBlob(canvas, "image/webp", 0.88);
  // Older Safari can't encode WebP and silently returns PNG instead.
  if (!blob || blob.type !== "image/webp") {
    blob = await canvasToBlob(canvas, kind === "map" ? "image/jpeg" : "image/png", 0.9);
  }
  if (!blob) throw new Error("This browser couldn't process the image.");
  return { blob, width: w, height: h, sourceWidth: width, sourceHeight: height };
}

/** Uploads image bytes as they are (already prepared, or restored from a backup). */
export async function uploadBlob(
  roomId: string,
  blob: Blob,
  kind: AssetKind,
  name: string,
  width: number,
  height: number,
  uid: string,
): Promise<Asset> {
  const qs = new URLSearchParams({ kind, name: name.slice(0, 60) || "Image", w: String(width), h: String(height) });
  let res: Response;
  try {
    res = await fetch(`/api/rooms/${roomId}/assets?${qs}`, {
      method: "POST",
      headers: { "Content-Type": blob.type || "application/octet-stream", "X-Tabletop-User": uid },
      body: blob,
      credentials: "same-origin",
    });
  } catch {
    throw new Error("Upload failed: couldn't reach the server.");
  }
  const data = (await res.json().catch(() => ({}))) as Asset & { error?: string };
  if (!res.ok) throw new Error(data.error ?? `Upload failed (${res.status})`);
  return data;
}

export interface Uploaded {
  asset: Asset;
  /** The size of the image before it was shrunk for upload. */
  source: { width: number; height: number };
}

export async function uploadImage(
  roomId: string,
  file: File,
  kind: "map" | "token",
  uid: string,
  name = file.name.replace(/\.[a-z0-9]+$/i, ""),
): Promise<Uploaded> {
  const { blob, width, height, sourceWidth, sourceHeight } = await prepareImage(file, kind);
  const asset = await uploadBlob(roomId, blob, kind, name.slice(0, 60) || "Image", width, height, uid);
  return { asset, source: { width: sourceWidth, height: sourceHeight } };
}
