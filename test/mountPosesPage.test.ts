// @vitest-environment happy-dom
// Mounts (1 December 2026), on the pages: the GM's page catches up a room the Worker couldn't change
// (followPictures), counting a character's token the wrong size for their pose as one to change,
// after the same wait as for a picture and not as an undo step; and a character put down while
// they're mounted is two squares, keeping their own size for after. The characters are made up.
import { afterEach, describe, expect, it, vi } from "vitest";
import { FOLLOW_GRACE_MS, characterAssetName, followPictures, placeCharacter, stalePictures } from "../src/client/party";
import { RoomClient } from "../src/client/room/client";
import { MOUNT_SIZE, type Character, type CharacterPose } from "../src/shared/characters";
import { isOnGrid } from "../src/shared/geometry";
import { DEFAULT_GRID } from "../src/shared/sanitize";
import type { Asset, GridSettings, Player, Scene, TokenItem } from "../src/shared/types";

const SHEET = "1MountRiderAbCdEfGhIjKlMnOp0123456789ab";
const WALK: CharacterPose = { id: "Walking1", name: "Walking", picture: "3f9a1c7e0b2d4f6a" };
const RIDE: CharacterPose = { id: "Riding01", name: "Riding the strider", picture: "c41e98d2a7b05f13", size: MOUNT_SIZE };

const rider = (over: Partial<Character> = {}) =>
  ({ id: SHEET, name: "Orrin Vale", race: "Human", culture: "Wyddin", cls: "Fighter", subclass: "", cls2: "", subclass2: "", picture: "9d0e6b5a2c1f8e47", poses: [WALK, RIDE], ...over }) as Character;
const riding = rider({ pose: RIDE.id });
const walking = rider({ pose: WALK.id });

const G = 70;
const grid = (over: Partial<GridSettings> = {}): GridSettings => ({ ...DEFAULT_GRID, size: G, ...over });
const middle = (col: number, row: number) => ({ x: (col + 0.5) * G, y: (row + 0.5) * G });

const token = (id: string, over: Partial<TokenItem> = {}): TokenItem => ({
  id,
  kind: "token",
  sceneId: "scene1",
  z: 1,
  owner: "gm",
  ...middle(2, 3),
  size: 1,
  rotation: 0,
  assetId: null,
  color: "#8e9aaf",
  label: "Orrin",
  hidden: false,
  locked: false,
  rings: [],
  character: SHEET,
  ...over,
});

afterEach(() => vi.restoreAllMocks());

const asset = (id: string, name: string): Asset => ({ id, name, kind: "token", width: 785, height: 1024, mime: "image/png", bytes: 1000, owner: "gm", createdAt: 1 });
const scene = (id: string, over: Partial<GridSettings> = {}) => ({ id, name: "Map", width: 2000, height: 2000, grid: grid(over) }) as unknown as Scene;

function aGmPage(id: string, role: Player["role"] = "gm"): RoomClient {
  const room = new RoomClient(id, { uid: "gm1abcdefghi", name: "GM", color: "#00ff00" }, null);
  const me: Player = { connId: "c1", userId: "gm1abcdefghi", name: "GM", color: "#00ff00", role };
  room.store.set({ me, players: [me] });
  return room;
}

describe("the GM's page", () => {
  it("counts a token the wrong size for the pose as one to change, and not one the GM resized", () => {
    const assets = { a1: asset("a1", characterAssetName(riding)) };
    // The right picture, but one square.
    expect(stalePictures({ t1: token("t1", { assetId: "a1" }) }, assets, [riding])).toEqual(new Map([[SHEET, ["t1"]]]));
    expect(stalePictures({ t1: token("t1", { assetId: "a1", size: 2, usualSize: 1 }) }, assets, [riding]).size).toBe(0);
    // Shrunk by the GM while mounted: left as the GM made it.
    expect(stalePictures({ t1: token("t1", { assetId: "a1", size: 1, usualSize: 1 }) }, assets, [riding]).size).toBe(0);
    // Out of the mount, still two squares: to change. A token with no picture of the room's counts for its size.
    expect(stalePictures({ t1: token("t1", { assetId: null, size: 2, usualSize: 1 }) }, assets, [walking])).toEqual(new Map([[SHEET, ["t1"]]]));
  });

  it("catches up a room the Worker couldn't, after the wait, not as an undo step", async () => {
    const room = aGmPage("AbCdEf12345m");
    room.store.set({
      items: { t1: token("t1", { assetId: "a1" }) },
      assets: { a1: asset("a1", characterAssetName(riding)) },
      scenes: { scene1: scene("scene1") },
      party: { configured: true, characters: [riding], readAt: 1 },
    });
    const change = vi.spyOn(room, "change").mockImplementation(() => {});
    const upload = vi.spyOn(room, "upload");
    followPictures(room, Date.now(), () => undefined);
    await new Promise((r) => setTimeout(r, 20));
    expect(change).not.toHaveBeenCalled();
    followPictures(room, Date.now() + FOLLOW_GRACE_MS + 1, () => undefined);
    await vi.waitFor(() => expect(change).toHaveBeenCalled());
    expect(change).toHaveBeenCalledWith({ patch: [{ id: "t1", set: { size: 2, usualSize: 1, x: 3 * G, y: 4 * G } }] }, false);
    // The picture was right: nothing uploaded.
    expect(upload).not.toHaveBeenCalled();
  });

  it("puts a mounted character down two squares, keeping their own size for after", async () => {
    for (const [c, want] of [
      [riding, { size: 2, usualSize: 1 }],
      [walking, { size: 1 }],
    ] as const) {
      const room = aGmPage(`AbCdEf1234${c === riding ? "5n" : "5o"}`);
      const name = characterAssetName(c);
      room.store.set({
        room: { id: room.roomId, name: "Room", createdAt: 1, settings: { playersCanAddTokens: true } } as never,
        viewSceneId: "scene1",
        scenes: { scene1: scene("scene1") },
        assets: { a1: asset("a1", name) },
        party: { configured: true, characters: [c], readAt: 1 },
      });
      const change = vi.spyOn(room, "change").mockImplementation(() => {});
      const placed = await placeCharacter(room, c, middle(2, 3));
      expect(placed).toMatchObject({ ...want, character: SHEET, assetId: "a1" });
      if (c === walking) expect(placed).not.toHaveProperty("usualSize");
      // On the grid as the board puts a token of its size.
      expect(isOnGrid(placed!, placed!.size, grid())).toBe(true);
      expect(change).toHaveBeenCalled();
    }
  });
});
