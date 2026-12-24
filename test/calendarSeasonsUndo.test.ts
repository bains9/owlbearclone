// With "Scenes with a season follow the calendar's" on, a new day that changed a scene's season
// (or, in winter, how deep the snow lies) put that change on the GM's undo list, one step for each
// scene, and emptied redo: the GM's next Ctrl+Z took back the calendar's season, not their own
// last move, and a few days' travel pushed their real history off the end (23 December 2026). The
// change is the calendar's, not a step of the GM's: like day and night following the calendar, it
// isn't one to undo.
import { describe, expect, it } from "vitest";
import { RoomClient } from "../src/client/room/client";
import { newCalendar, seasonLookOf } from "../src/shared/calendar";
import { DEFAULT_GRID } from "../src/shared/sanitize";
import type { Scene, SeasonLook, TokenItem } from "../src/shared/types";

const scene = (id: string, look: SeasonLook, more: Partial<Scene> = {}): Scene => ({
  id, name: id, order: 0, mapAssetId: "map1", width: 1000, height: 1000, background: "#000000", grid: { ...DEFAULT_GRID }, fogCover: false, createdAt: 0,
  season: { look, level: 2, seed: 7 },
  ...more,
});
const goblin: TokenItem = { id: "gob000000001", sceneId: "scene1", kind: "token", z: 0, owner: "@gm", x: 140, y: 140, size: 1, rotation: 0, assetId: null, color: "#d62f2f", label: "Goblin", hidden: false, locked: false, rings: [] };

function setUp() {
  const calendar = { ...newCalendar(), seasonsFollow: true };
  const now = seasonLookOf(calendar, calendar.today);
  // Whatever season the calendar is in, the scenes start in another.
  const other: SeasonLook = now === "summer" ? "spring" : "summer";
  const room = new RoomClient("AbCdEf123456", { uid: "gmuid", name: "GM", color: "#ff0000" });
  room.store.set({
    me: { connId: "c1", userId: "@gm", name: "GM", color: "#ff0000", role: "gm" },
    scenes: { scene1: scene("scene1", other), scene2: scene("scene2", other), pinned: scene("pinned", other, { season: { look: other, level: 2, pinned: true } }) },
    viewSceneId: "scene1",
    activeSceneId: "scene1",
    items: { [goblin.id]: goblin },
  });
  return { room, calendar, now, other };
}

describe("seasons that follow the calendar", () => {
  it("has a calendar with a season to follow", () => {
    expect(setUp().now).not.toBeNull();
  });

  it("change with the day, on every scene that isn't pinned", () => {
    const { room, calendar, now, other } = setUp();
    room.calendarChanged(calendar, 1);
    expect(room.state.scenes.scene1.season?.look).toBe(now);
    expect(room.state.scenes.scene2.season?.look).toBe(now);
    expect(room.state.scenes.pinned.season?.look).toBe(other);
  });

  it("aren't steps on the GM's undo list: Undo still takes back the GM's own last move", () => {
    const { room, calendar, now } = setUp();
    room.change({ patch: [{ id: goblin.id, set: { x: 700 } }] });
    expect(room.state.items[goblin.id]).toMatchObject({ x: 700 });
    room.calendarChanged(calendar, 1);
    room.undo();
    // The goblin is back; the season is still the calendar's.
    expect(room.state.items[goblin.id]).toMatchObject({ x: 140 });
    expect(room.state.scenes.scene1.season?.look).toBe(now);
  });

  it("don't empty redo", () => {
    const { room, calendar } = setUp();
    room.change({ patch: [{ id: goblin.id, set: { x: 700 } }] });
    room.undo();
    expect(room.state.canRedo).toBe(true);
    room.calendarChanged(calendar, 1);
    expect(room.state.canRedo).toBe(true);
  });
});
