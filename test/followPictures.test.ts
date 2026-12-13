// @vitest-environment happy-dom
// A character's new picture reaching their tokens already on the map (1 December 2026). On the GM's
// page, a character token whose picture isn't the one its character has now (told apart by the
// picture's name in the room, characterAssetName) takes the new one where it stands: only its
// picture changes, so its place in initiative, the spells on it and its rings stay, and it isn't an
// undo step. Players' pages and table displays never do it. The characters here are made up.
import { afterEach, describe, expect, it, vi } from "vitest";
import { GUIDE } from "../src/client/guide";
import { FOLLOW_GRACE_MS, characterAssetName, followPictures, setCharacterPose, stalePictures } from "../src/client/party";
import { RoomClient } from "../src/client/room/client";
import type { Character } from "../src/shared/characters";
import type { Asset, Player, TokenItem } from "../src/shared/types";

const SHEET = "1AbCdEfGhIjKlMnOpQrStUvWxYz0123456789abcd";
const OTHER = "1Another0000000000000000000000000";

const who = (over: Partial<Character> = {}) =>
  ({ id: SHEET, name: "Testa Brightwood", race: "Human", culture: "Wyddin", cls: "Rogue", subclass: "", cls2: "", subclass2: "", ...over }) as Character;

const asset = (id: string, name: string): Asset => ({ id, name, kind: "token", width: 785, height: 1024, mime: "image/png", bytes: 1000, owner: "gm", createdAt: 1 });

const token = (id: string, assetId: string | null, over: Partial<TokenItem> = {}): TokenItem => ({
  id,
  kind: "token",
  sceneId: "scene1",
  z: 1,
  owner: "gm",
  x: 100,
  y: 100,
  size: 1,
  rotation: 0,
  assetId,
  color: "#8e9aaf",
  label: "Testa",
  hidden: false,
  locked: false,
  rings: [],
  character: SHEET,
  ...over,
});

const PICTURE = "etag1234abcd";
const figure = who();
const pictured = who({ picture: PICTURE });

function roomAs(id: string, role: Player["role"], display: string | null = null): RoomClient {
  const room = new RoomClient(id, { uid: "gm1abcdefghi", name: "GM", color: "#00ff00" }, display);
  const me: Player = { connId: "c1", userId: "gm1abcdefghi", name: "GM", color: "#00ff00", role };
  room.store.set({ me, players: [me] });
  return room;
}

const tick = () => new Promise((r) => setTimeout(r, 20));

afterEach(() => vi.restoreAllMocks());

describe("which of the party's tokens show an old picture", () => {
  it("finds a character's tokens whose picture isn't the one they have now", () => {
    expect(characterAssetName(pictured)).toBe("Testa Brightwood · picture etag1234");
    const assets = { a1: asset("a1", characterAssetName(figure)), a2: asset("a2", characterAssetName(pictured)) };
    const items = {
      t1: token("t1", "a1"),
      t2: token("t2", "a2"),
      t3: token("t3", "a1", { character: null }),
      t4: token("t4", "a1", { character: OTHER }),
      t5: token("t5", "gone"),
      t6: token("t6", null),
      t7: token("t7", "a1", { sceneId: "scene2" }),
    };
    // Given a picture since: their tokens in the figure, on any scene. Not a token that isn't theirs,
    // a character who isn't in the party, or a picture that isn't in the room's list.
    expect(stalePictures(items, assets, [pictured])).toEqual(new Map([[SHEET, ["t1", "t7"]]]));
    // Back to their figure: the token in the picture.
    expect(stalePictures(items, assets, [figure])).toEqual(new Map([[SHEET, ["t2"]]]));
    // A sheet that changes what the figure's drawn from (another class) counts too.
    expect(stalePictures({ t1: token("t1", "a1") }, assets, [who({ cls: "Mage" })])).toEqual(new Map([[SHEET, ["t1"]]]));
    expect(stalePictures({ t1: token("t1", "a1") }, assets, [figure]).size).toBe(0);
  });
});

/** Followed now, then again once the wait is over (FOLLOW_GRACE_MS), with no timer left running. */
const later = () => Date.now() + FOLLOW_GRACE_MS + 1;
const noWake = () => undefined;

describe("the GM's page puts the new picture on them", () => {
  it("swaps the picture in place, keeping everything else on the token, not as an undo step", async () => {
    const room = roomAs("AbCdEf123456", "gm");
    const kept = token("t1", "a1", { x: 300, rotation: 90, flipped: true, rings: ["#ff0000"], hidden: true, locked: true, size: 2 });
    room.store.set({
      items: { t1: kept, t2: token("t2", "a1", { character: null }) },
      assets: { a1: asset("a1", characterAssetName(figure)), a2: asset("a2", characterAssetName(pictured)) },
      party: { configured: true, characters: [pictured], readAt: 1 },
    });
    const change = vi.spyOn(room, "change").mockImplementation(() => {});
    const upload = vi.spyOn(room, "upload");
    // Seen wrong: it waits first.
    followPictures(room, Date.now(), noWake);
    await tick();
    expect(change).not.toHaveBeenCalled();
    followPictures(room, later(), noWake);
    followPictures(room, later(), noWake);
    await vi.waitFor(() => expect(change).toHaveBeenCalled());
    await tick();
    // Once, though asked twice; the picture already in the room, so nothing uploaded.
    expect(change).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith({ patch: [{ id: "t1", set: { assetId: "a2" } }] }, false);
    expect(upload).not.toHaveBeenCalled();
  });

  it("uploads the picture to the room the first time, as placing them does", async () => {
    const room = roomAs("AbCdEf123457", "gm");
    room.store.set({
      items: { t1: token("t1", "a1") },
      assets: { a1: asset("a1", characterAssetName(figure)) },
      party: { configured: true, characters: [pictured], readAt: 1 },
    });
    const fetched: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      fetched.push(String(url));
      return new Response(new Blob([new Uint8Array([137, 80, 78, 71])], { type: "image/png" }));
    });
    const upload = vi.spyOn(room, "upload").mockImplementation(async (files) => {
      expect(files[0].name).toBe("Testa Brightwood · picture etag1234.png");
      return [asset("a3", characterAssetName(pictured))];
    });
    const change = vi.spyOn(room, "change").mockImplementation(() => {});
    followPictures(room, Date.now(), noWake);
    followPictures(room, later(), noWake);
    await vi.waitFor(() => expect(change).toHaveBeenCalled());
    expect(fetched[0]).toContain(`/api/characters/${SHEET}/picture`);
    expect(upload).toHaveBeenCalledTimes(1);
    expect(change).toHaveBeenCalledWith({ patch: [{ id: "t1", set: { assetId: "a3" } }] }, false);
  });

  it("after a failed try, says why once and waits before trying again", async () => {
    const room = roomAs("AbCdEf123458", "gm");
    room.store.set({
      items: { t1: token("t1", "a1") },
      assets: { a1: asset("a1", characterAssetName(figure)) },
      party: { configured: true, characters: [pictured], readAt: 1 },
    });
    const fetch = vi.spyOn(globalThis, "fetch").mockImplementation(async () => new Response("no", { status: 500 }));
    const toast = vi.spyOn(room, "toast");
    const change = vi.spyOn(room, "change").mockImplementation(() => {});
    followPictures(room, Date.now(), noWake);
    followPictures(room, later(), noWake);
    await vi.waitFor(() => expect(toast).toHaveBeenCalled());
    await tick();
    // Moving a token runs it again: not another try, nor another message.
    followPictures(room, later(), noWake);
    followPictures(room, later(), noWake);
    await tick();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(toast).toHaveBeenCalledTimes(1);
    expect(change).not.toHaveBeenCalled();
  });

  it("isn't done on a player's page or a table display", async () => {
    for (const room of [roomAs("AbCdEf123459", "player"), roomAs("AbCdEf12345a", "gm", "displaykey")]) {
      room.store.set({
        items: { t1: token("t1", "a1") },
        assets: { a1: asset("a1", characterAssetName(figure)), a2: asset("a2", characterAssetName(pictured)) },
        party: { configured: true, characters: [pictured], readAt: 1 },
      });
      const change = vi.spyOn(room, "change").mockImplementation(() => {});
      followPictures(room, Date.now(), noWake);
      followPictures(room, later(), noWake);
      await tick();
      expect(change).not.toHaveBeenCalled();
    }
  });

  it("waits a moment first, so the Worker's own swap (a pose) lands, and doesn't swap them back", async () => {
    const room = roomAs("AbCdEf12345b", "gm");
    room.store.set({
      items: { t1: token("t1", "a1") },
      assets: { a1: asset("a1", characterAssetName(figure)), a2: asset("a2", characterAssetName(pictured)) },
      party: { configured: true, characters: [pictured], readAt: 1 },
    });
    const change = vi.spyOn(room, "change").mockImplementation(() => {});
    const woken: number[] = [];
    // The token in the old picture, as the party says: wrong, so it looks again later.
    followPictures(room, Date.now(), (_again, ms) => void woken.push(ms));
    expect(woken).toEqual([FOLLOW_GRACE_MS + 100]);
    // Meanwhile the Worker swaps it: right again, and nothing is done when the wait is over.
    room.store.set({ items: { t1: token("t1", "a2") } });
    followPictures(room, Date.now(), noWake);
    followPictures(room, later(), noWake);
    await tick();
    expect(change).not.toHaveBeenCalled();
  });

  it("doesn't fight a pose the GM picks on their own page: the Worker's swap lands first, then the party", async () => {
    const room = roomAs("AbCdEf12345c", "gm");
    const lunge = { id: "Lunge001", name: "Lunge", picture: "3f9a1c7e0b2d4f6a" };
    const usual = who({ picture: PICTURE, poses: [lunge] });
    const posed = who({ picture: PICTURE, poses: [lunge], pose: "Lunge001" });
    const pictures = { a1: asset("a1", characterAssetName(usual)), a2: asset("a2", characterAssetName(posed)) };
    room.store.set({ items: { t1: token("t1", "a1") }, assets: pictures, party: { configured: true, characters: [usual], readAt: 1 } });
    const change = vi.spyOn(room, "change").mockImplementation(() => {});
    const upload = vi.spyOn(room, "upload");
    const woken: (() => void)[] = [];
    const wake = (again: () => void) => void woken.push(again);
    // RoomPage runs followPictures whenever the items or the party change.
    room.store.subscribe(() => followPictures(room, Date.now(), wake));
    const asked: string[] = [];
    vi.spyOn(globalThis, "fetch").mockImplementation(async (url) => {
      asked.push(String(url));
      if (String(url).includes("/pose?")) {
        // Before it answers, the Worker has put their token in the pose (Room.followCharacter): this
        // page hears that first, while its party still has them in their usual picture.
        room.store.set({ items: { t1: token("t1", "a2") } });
        return Response.json({ ok: true, pose: "Lunge001" });
      }
      return Response.json({ configured: true, characters: [posed], readAt: 2 });
    });
    await setCharacterPose(room, usual, "Lunge001");
    expect(asked[0]).toContain(`/api/characters/${SHEET}/pose?room=AbCdEf12345c`);
    expect(room.state.party!.characters[0].pose).toBe("Lunge001");
    // The token was seen "wrong" for a moment, so the page looks again when the wait is over: by then
    // it's right, and nothing is done.
    expect(woken.length).toBeGreaterThan(0);
    for (const again of woken) again();
    followPictures(room, later(), noWake);
    await tick();
    expect(change).not.toHaveBeenCalled();
    expect(upload).not.toHaveBeenCalled();
    expect((room.state.items.t1 as TokenItem).assetId).toBe("a2");
  });
});

describe("the guide", () => {
  it("says a new picture reaches the tokens on the map, and how", () => {
    const news = GUIDE.find((s) => s.id === "whats-new")!;
    expect(news.intro).toContain("The latest updates came out on 13 December 2026.");
    const entry = news.parts[11];
    expect(entry.title).toBe("GM: a character's new picture reaches their tokens on the map (1 December 2026)");
    expect(entry.steps.join(" ")).toContain("Nothing on the token is lost");
    expect(entry.notes!.join(" ")).toContain("the next time you open it");
    const howTo = GUIDE.flatMap((s) => s.parts).find((p) => p.title === "A character's figure, or a picture of your own (GM)")!;
    expect(howTo.notes!.join(" ")).toContain("Their tokens already on the map change to it too");
    expect(howTo.notes!.join(" ")).not.toContain("delete it and place them again");
  });
});
