// The party on the map: a character from their sheet (shared/characters.ts) placed as a token
// linked to the sheet, in their full-body figure (npcs/pcArt.ts) or the picture the GM chose for
// them. The picture is drawn (or fetched) and uploaded to the room the first time someone places
// them, then reused by that person (a player sees only their own uploads, so each uploads their own).
// A new picture reaches their tokens already on the map as well, on the GM's page (followPictures).

import { KI_KEY, MAX_PRAYED, MOUNT_SIZE, castCost, characterLabel, poseOf, poseResize, poseSize, poseSquares, prayedKey, prayedOnSheet, stepKey, stepsLeft, wantedPicture, weaponStep, type Character, type CharacterPlayer, type CharacterPose, type KiAbility, type RestKind, type WeaponStep } from "../shared/characters";
import { castList, highestLevel, roundsAt, type CastSpell } from "../shared/spellfx";
import { isCharacterDice, type DiceSetId } from "../shared/diceSets";
import type { Point } from "../shared/geometry";
import type { Asset, Item, MutableFields, TokenItem } from "../shared/types";
import { canMove } from "../shared/permissions";
import { prepareImage } from "./api";
import { checkModel } from "../shared/glb";
import { ART_PX, npcSquares } from "./npcs/npcs";
import { drawPcArt } from "./npcs/pcArt";
import { classesOf, figureOf, raceOf } from "./npcs/pcTokens";
import { NPCS_LOAD_FAILED, loadNpcs } from "./npcs/place";
import type { RoomClient } from "./room/client";

type Drawn = Pick<Character, "id" | "name" | "picture" | "race" | "culture" | "cls" | "subclass" | "cls2" | "subclass2" | "figure" | "poses" | "pose">;

/**
 * The name a character's token picture is uploaded under: per picture, and for a figure, per what
 * it's drawn from (their sheet, race, classes and figure), so a new picture, a sheet that changes
 * their race or a class, or another figure is uploaded anew, and two characters with one name
 * don't share a token.
 */
export function characterAssetName(c: Drawn): string {
  // In a pose: that pose's picture, per pose and per version of it; else their own picture (shared, so the Worker names them alike).
  const want = wantedPicture(c);
  if ("name" in want) return want.name;
  // FNV-1a, 32 bits, written short.
  let h = 0x811c9dc5;
  for (const ch of [c.id, c.race, c.culture, c.cls, c.subclass, c.cls2, c.subclass2, figureOf(c)].join("|")) {
    h = Math.imul(h ^ ch.charCodeAt(0), 0x01000193);
  }
  return `${want.figure}${(h >>> 0).toString(36)}`;
}

/** Where the picture the GM chose for a character is, for this room's pages. */
export function characterPictureUrl(roomId: string, c: Pick<Character, "id" | "picture">): string {
  return `/api/characters/${encodeURIComponent(c.id)}/picture?room=${encodeURIComponent(roomId)}&v=${encodeURIComponent(c.picture ?? "")}`;
}

/** Where the picture of one of a character's poses is, for this room's pages. */
export function posePictureUrl(roomId: string, c: Pick<Character, "id">, pose: CharacterPose): string {
  return `/api/characters/${encodeURIComponent(c.id)}/poses/${encodeURIComponent(pose.id)}?room=${encodeURIComponent(roomId)}&v=${encodeURIComponent(pose.picture)}`;
}

/** Where the 3D model of one of a character's poses is, for this room's pages; null when it has none. */
export function poseModelUrl(roomId: string, c: Pick<Character, "id">, pose: CharacterPose): string | null {
  if (!pose.model) return null;
  return `/api/characters/${encodeURIComponent(c.id)}/poses/${encodeURIComponent(pose.id)}/model?room=${encodeURIComponent(roomId)}&v=${encodeURIComponent(pose.model)}`;
}

/** Draws a character's figure token onto a canvas `px` across (for the list's previews, and to upload). */
export async function drawCharacter(canvas: HTMLCanvasElement, c: Character, px = ART_PX): Promise<void> {
  const icons = await loadNpcs();
  canvas.width = px;
  canvas.height = px;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("This browser couldn't draw the token.");
  drawPcArt(ctx, raceOf(c), classesOf(c), figureOf(c), icons, px);
}

async function figureFile(c: Character): Promise<File> {
  const canvas = document.createElement("canvas");
  await drawCharacter(canvas, c);
  const encode = (type: string) => new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, type, 0.92));
  let blob = await encode("image/webp");
  if (!blob || blob.type !== "image/webp") blob = await encode("image/png");
  if (!blob) throw new Error("This browser couldn't draw the token.");
  return new File([blob], `${characterAssetName(c)}.${blob.type === "image/webp" ? "webp" : "png"}`, { type: blob.type });
}

async function pictureFile(roomId: string, c: Character): Promise<File> {
  const pose = poseOf(c);
  const res = await fetch(pose ? posePictureUrl(roomId, c, pose) : characterPictureUrl(roomId, c), { credentials: "same-origin" });
  if (!res.ok) throw new Error("Their picture couldn't be fetched.");
  const blob = await res.blob();
  const ext = blob.type.split("/")[1] ?? "png";
  return new File([blob], `${characterAssetName(c)}.${ext}`, { type: blob.type });
}

/** Pictures being uploaded, by room and name, so a second click waits for the first. */
const making = new Map<string, Promise<string | null>>();

/** The id of a character's token picture in this room, uploaded first if it hasn't one. */
function characterAsset(room: RoomClient, c: Character): Promise<string | null> {
  const name = characterAssetName(c);
  const have = Object.values(room.state.assets)
    .filter((a) => a.kind === "token" && a.name === name)
    .sort((a, b) => a.createdAt - b.createdAt)[0];
  if (have) return Promise.resolve(have.id);
  const key = `${room.roomId}|${name}`;
  let job = making.get(key);
  if (!job) {
    job = (async () => {
      try {
        const file = poseOf(c) || c.picture ? await pictureFile(room.roomId, c) : await figureFile(c);
        const [asset] = await room.upload([file], "token");
        return asset?.id ?? null;
      } catch (err) {
        room.toast(err instanceof Error && err.message ? `${c.name}: ${err.message}` : NPCS_LOAD_FAILED, "error");
        return null;
      } finally {
        making.delete(key);
      }
    })();
    making.set(key, job);
  }
  return job;
}

/**
 * Whether a character's token shows a picture that isn't the one their character has now: a
 * picture the GM chose since they were placed (or took away), or a figure drawn from what their
 * sheet said then. Told apart by the picture's name in the room (characterAssetName, as `want`). A
 * token whose picture isn't in the room's list is left as it is.
 */
function wrongPicture(t: TokenItem, assets: Record<string, Asset>, want: string): boolean {
  const asset = t.assetId ? assets[t.assetId] : undefined;
  return !!asset && asset.name !== want;
}

/**
 * The room's character tokens that aren't as their character is now, by character id: their
 * picture (wrongPicture), or their size for the pose they're in (a mount's two squares, or their own
 * size again: shared/characters.ts poseSize). A token whose character isn't in the party is left as it is.
 */
export function stalePictures(items: Record<string, Item>, assets: Record<string, Asset>, characters: readonly Drawn[]): Map<string, string[]> {
  const byId = new Map(characters.map((c) => [c.id, c]));
  const want = new Map<string, string>();
  const stale = new Map<string, string[]>();
  for (const item of Object.values(items)) {
    if (item.kind !== "token" || !item.character) continue;
    const c = byId.get(item.character);
    if (!c) continue;
    let name = want.get(c.id);
    if (name === undefined) want.set(c.id, (name = characterAssetName(c)));
    if (!wrongPicture(item, assets, name) && !poseSize(item, poseSquares(c))) continue;
    stale.set(c.id, [...(stale.get(c.id) ?? []), item.id]);
  }
  return stale;
}

/** Characters whose tokens are being given their picture now, by room and character. */
const following = new Set<string>();
/** When giving them it last failed (it said why): not tried again for a while, not at every token moved. */
const followFailed = new Map<string, number>();
const FOLLOW_RETRY_MS = 60_000;
/**
 * How long a character's tokens must stay in the wrong picture before the GM's page swaps them. The
 * Worker swaps them itself in every room when their pose changes (Room.followCharacter), a moment
 * before pages hear the party changed: without the wait, a GM's page still reading the old pose
 * would swap them back, and then forward again, and everyone would see them flicker.
 */
export const FOLLOW_GRACE_MS = 3000;
/** When each character's tokens were first seen in the wrong picture, by room and character. */
const staleSince = new Map<string, number>();

/**
 * GM: the party's tokens in this room take their character's picture as it is now, where they
 * stand: a new picture (Tokens & images › Party), going back to the figure, or a sheet that changes
 * the figure reaches the tokens already on the map, with their initiative, the spells on them and
 * their rings kept. The picture is uploaded to the room the first time, as placing them does. Not
 * an undo step (Undo would put the old picture back). Run whenever the party, the items or the
 * pictures change (RoomPage), so a room the GM opens later catches up too.
 */
export function followPictures(room: RoomClient, now = Date.now(), wake: (again: () => void, ms: number) => unknown = setTimeout): void {
  if (!room.isGm || room.display) return;
  const characters = room.state.party?.characters;
  if (!characters?.length) return;
  const stale = stalePictures(room.state.items, room.state.assets, characters);
  // Right again (the Worker's swap, or the party read since): forget when they went wrong.
  for (const key of [...staleSince.keys()]) {
    if (key.startsWith(`${room.roomId}|`) && !stale.has(key.slice(room.roomId.length + 1))) staleSince.delete(key);
  }
  for (const [id, tokens] of stale) {
    const key = `${room.roomId}|${id}`;
    const since = staleSince.get(key);
    if (since === undefined) {
      // Just gone wrong: look again in a moment, when the Worker's swap has landed if there is one.
      staleSince.set(key, now);
      wake(() => followPictures(room), FOLLOW_GRACE_MS + 100);
      continue;
    }
    if (now - since < FOLLOW_GRACE_MS) continue;
    const c = characters.find((x) => x.id === id);
    if (!c || following.has(key) || now - (followFailed.get(key) ?? -Infinity) < FOLLOW_RETRY_MS) continue;
    following.add(key);
    void (async () => {
      try {
        // Their picture, uploaded first if the room hasn't got it; only when one of them shows the wrong one.
        const name = characterAssetName(c);
        const mine = (tid: string) => {
          const t = room.state.items[tid];
          return t?.kind === "token" && t.character === id ? t : null;
        };
        let assetId: string | null = null;
        if (tokens.some((tid) => { const t = mine(tid); return !!t && wrongPicture(t, room.state.assets, name); })) {
          assetId = await characterAsset(room, c);
          if (assetId) followFailed.delete(key);
          else followFailed.set(key, Date.now());
        }
        // Their size for their pose (a mount's two squares), about their centre and onto the grid, even when the picture couldn't be had.
        const squares = poseSquares(c);
        const patch = tokens.flatMap((tid) => {
          const t = mine(tid);
          if (!t) return [];
          const scene = room.state.scenes[t.sceneId];
          const resize = scene ? poseResize(t, squares, scene.grid, room.snaps(scene)) : null;
          const set: Partial<MutableFields> = {
            ...(assetId && t.assetId !== assetId && wrongPicture(t, room.state.assets, name) ? { assetId } : {}),
            ...(resize ?? {}),
          };
          return Object.keys(set).length ? [{ id: tid, set }] : [];
        });
        if (patch.length) room.change({ patch }, false);
      } finally {
        following.delete(key);
      }
    })();
  }
}

/**
 * Puts a character on the scene in view, at `at` (where they were dropped; with `free`, not
 * snapped) or in the middle of the view: a token named after them, linked to their sheet,
 * sized by their race (or two squares in a mount pose, keeping their race's size to go back to).
 * The first time in a room takes a moment (their picture is uploaded).
 */
export async function placeCharacter(room: RoomClient, c: Character, at?: Point, free = false): Promise<TokenItem | null> {
  const sceneId = room.state.viewSceneId;
  const assetId = await characterAsset(room, c);
  const scene = room.viewScene;
  if (!assetId || !scene) return null;
  if (scene.id !== sceneId) {
    room.toast(`${characterLabel(c)} is ready. You moved to another scene, so place them again here.`);
    return null;
  }
  const own = npcSquares(raceOf(c));
  const posed = poseSize({ size: own }, poseSquares(c));
  return room.addToken({ assetId, label: characterLabel(c), color: classesOf(c)[0].color, character: c.id, ...(posed ?? { size: own }) }, at, free);
}

/**
 * GM, Send here (the party split): characters with no token where anyone is, put down on the scene
 * in view where the map was clicked, in a row a square apart. Their labels, for the GM's message:
 * the tokens come a moment later (the first time in a room, their picture is uploaded).
 */
export function putDownCharacters(room: RoomClient, ids: readonly string[], place: { at: Point; snap: boolean }, grid: number): { label: string }[] {
  const characters = room.state.party?.characters ?? [];
  const going = ids.map((id) => characters.find((c) => c.id === id)).filter((c): c is Character => !!c);
  going.forEach((c, n) => {
    const at = { x: place.at.x + n * grid, y: place.at.y };
    void placeCharacter(room, c, at, !place.snap).catch(() => room.toast(`${characterLabel(c)} couldn't be put down here. Place them from Tokens & images.`, "error"));
  });
  return going.map((c) => ({ label: characterLabel(c) }));
}

/** GM: gives a character a picture of the GM's own for their token, in every room, instead of their figure (their tokens on the map take it too: followPictures). */
export async function setCharacterPicture(room: RoomClient, c: Character, file: File): Promise<void> {
  const { blob } = await prepareImage(file, "token");
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/picture`, {
    method: "PUT",
    headers: { "Content-Type": blob.type || "application/octet-stream" },
    body: blob,
    credentials: "same-origin",
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `The picture couldn't be saved (${res.status}).`);
  }
  await room.refreshParty();
}

/** GM: chooses a character's figure (an icon of PC_FIGURE_CHOICES) for every room; null goes back to their class's. */
export async function setCharacterFigure(room: RoomClient, c: Character, figure: string | null): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/figure`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ figure }),
    credentials: "same-origin",
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `The figure couldn't be saved (${res.status}).`);
  }
  await room.refreshParty();
}

/** GM: marks one of a character's ranged weapons as matched to their strength (its damage adds their STR bonus), or not. */
export async function setCharacterStrMatched(room: RoomClient, c: Character, weapon: string, matched: boolean): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/str-matched`, {
    method: "PUT",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ weapon, matched }),
    credentials: "same-origin",
  });
  if (!res.ok) {
    const data = (await res.json().catch(() => ({}))) as { error?: string };
    throw new Error(data.error ?? `That couldn't be saved (${res.status}).`);
  }
  await room.refreshParty();
}

/**
 * Who plays a character, for every room (per-player sight sees through them). A player: this
 * browser plays them, or not. The GM: `who`, a player at the table, plays them, or with null,
 * nobody does.
 */
export async function setCharacterPlayer(room: RoomClient, c: Character, playing: boolean, who?: { userId: string; name: string } | null): Promise<void> {
  const me = room.profileInfo;
  const body = room.isGm ? { playing, userId: who?.userId ?? null, name: who?.name } : { playing, name: me.name };
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/player?room=${encodeURIComponent(room.roomId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": me.uid },
    body: JSON.stringify(body),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; players?: Record<string, CharacterPlayer[]> };
  if (!res.ok) throw new Error(data.error ?? `That couldn't be saved (${res.status}).`);
  // Shown at once from the answer, without reading the sheets again (which can take seconds);
  // other pages see it with their next reading, within the minute.
  const party = room.state.party;
  const players = data.players;
  if (!party || !players) return;
  room.store.set({
    party: { ...party, characters: party.characters.map(({ players: _p, ...c }) => (players[c.id]?.length ? { ...c, players: players[c.id] } : c)) },
  });
}

/**
 * A character's dice (shared/diceSets.ts), for every room: by their player or the GM. Shown at
 * once from the answer; other pages see it with their next reading, within the minute.
 */
export async function setCharacterDice(room: RoomClient, c: Character, dice: DiceSetId): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/dice?room=${encodeURIComponent(room.roomId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": room.profileInfo.uid },
    body: JSON.stringify({ dice }),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; dice?: Record<string, string> };
  if (!res.ok) throw new Error(data.error ?? `Their dice couldn't be saved (${res.status}).`);
  const party = room.state.party;
  const all = data.dice;
  if (!party || !all) return;
  room.store.set({
    party: {
      ...party,
      characters: party.characters.map(({ dice: _d, ...x }) => {
        const dice = all[x.id];
        return isCharacterDice(dice) ? { ...x, dice } : x;
      }),
    },
  });
}

/** Whether this page chooses a character's dice: the GM's, or a browser playing them. */
export function mayChooseDice(room: RoomClient, c: Character): boolean {
  return room.isGm || !!c.players?.some((p) => p.userId === room.state.me?.userId);
}

/** Whether this page chooses what a character has prayed for: the GM's, or a browser playing them. */
export function mayPray(room: RoomClient, c: Character): boolean {
  return room.isGm || !!c.players?.some((p) => p.userId === room.state.me?.userId);
}

/**
 * Their player or the GM: how many casts of a spell (the sheet's name for it) a character has left
 * today; 0 takes it off. Shown here at once, and on other pages with their next reading.
 */
export async function setPrayed(room: RoomClient, c: Character, spell: string, left: number): Promise<void> {
  const n = Math.max(0, Math.min(MAX_PRAYED, left));
  const prayed = { ...(c.prayed ?? {}) };
  if (n) prayed[spell] = n;
  else delete prayed[spell];
  showPrayed(room, c.id, prayed);
  await putPrayed(room, c, { spell, left: n });
}

/** Their player or the GM: a new day, with nothing prayed for and their ki full. */
export async function newPrayerDay(room: RoomClient, c: Character): Promise<void> {
  showPrayed(room, c.id, {}, null);
  await putPrayed(room, c, { newDay: true });
}

/**
 * A character's day shown here at once: what's been prayed for, and (when given) the ki they have
 * left, null for full.
 */
function showPrayed(room: RoomClient, id: string, prayed: Record<string, number>, kiLeft?: number | null): void {
  const party = room.state.party;
  if (!party) return;
  const day = (x: Character): Character => {
    const out: Character = { ...x, prayed };
    if (kiLeft === null) delete out.kiLeft;
    else if (kiLeft !== undefined) out.kiLeft = kiLeft;
    return out;
  };
  room.store.set({ party: { ...party, characters: party.characters.map((x) => (x.id === id ? day(x) : x)) } });
}

/** The ki a character has left today: full when none has been used (0 without a ki pool). */
export function kiLeft(c: Pick<Character, "ki" | "kiLeft">): number {
  return c.ki ? Math.max(0, Math.min(c.ki.max, c.kiLeft ?? c.ki.max)) : 0;
}

/** Their player or the GM: the ki a character has left today. Shown here at once. */
export async function setKi(room: RoomClient, c: Character, left: number): Promise<void> {
  const n = Math.max(0, Math.min(c.ki?.max ?? 0, Math.round(left)));
  showPrayed(room, c.id, c.prayed ?? {}, n);
  await putPrayed(room, c, { ki: n });
}

/** The chat's line for a ki ability used: "Hana uses Omen (3 ki, 11 left)." */
export function kiLine(c: Character, a: KiAbility, left: number): string {
  return `${characterLabel(c)} uses ${a.name} (${a.cost} ki, ${left} left).`;
}

/**
 * A ki ability used from a character's card (on the GM's page, or their player's): its cost off
 * their ki today, and a line in the chat. False when it can't be (and a toast says why).
 */
export function spendKi(room: RoomClient, c: Character, a: KiAbility): boolean {
  if (!mayPray(room, c)) return false;
  const left = kiLeft(c);
  if (a.cost > left) {
    room.toast(`${characterLabel(c)} has ${left} ki left, and ${a.name} costs ${a.cost}.`, "error");
    return false;
  }
  room.sendChat(kiLine(c, a, left - a.cost));
  void setKi(room, c, left - a.cost).catch((err: Error) => room.toast(err.message, "error"));
  return true;
}

/**
 * GM: a new day for the whole party: nothing prayed for and ki full, and, with `rest`, a long
 * rest of that kind (spell points and HP back on their sheets: partyRest). How many were done, and
 * the first thing that went wrong, if anything. What it changed can be taken back for a while.
 */
export async function newPartyDay(room: RoomClient, rest: RestKind | null, opts: { noHp?: string[] } = {}): Promise<{ done: number; error: string | null }> {
  return partyRest(room, { newDay: true, rest, noHp: opts.noHp });
}

/** A rest for the party, or some of it, as the GM gives it, or a player takes their own (partyRest). */
export interface PartyRest {
  /** A new day: nothing prayed for (and ki full). */
  newDay: boolean;
  /** The long rest that comes with it, of this kind for the spell points (restGain); null for none. */
  rest: RestKind | null;
  /** Characters whose HP the long rest leaves alone: the GM unticked them (body points lost that the sheet can't show). */
  noHp?: string[];
  /** Only these characters (a long rest from one character's card); the whole party when missing. */
  only?: string[];
}

/**
 * GM: a rest for the party (or the characters in `only`); a player, from their card: a long rest
 * for their own character. A new day clears what they've prayed for and fills their ki. A long
 * rest (8 hours) fills their ki and puts back on their sheets the spell points of its kind and the HP their sheet's "Long rest (8 hours)" says, only at full body
 * points (the script checks the sheet as it is), never for anyone in `noHp`. A line in the chat
 * says what everyone got back. How many characters it was done for, and the first thing that went
 * wrong, if anything; what it changed is kept for a while (restUndo), so whoever gave it can take
 * it back.
 */
export async function partyRest(room: RoomClient, how: PartyRest): Promise<{ done: number; error: string | null }> {
  const party = (room.state.party?.characters ?? []).filter((c) => !how.only || how.only.includes(c.id));
  const undo: RestUndo = { at: Date.now(), what: how.newDay ? "day" : "rest", characters: [] };
  const got: RestGot[] = [];
  const errors: string[] = [];
  // Each part of each character's rest on its own: one that fails (an old script, a sheet that
  // can't be changed) doesn't stop the rest.
  const step = async (work: () => Promise<void>) => {
    try {
      await work();
    } catch (err) {
      errors.push((err as Error).message || "That couldn't all be done: check the sheets.");
    }
  };
  await Promise.all(
    party.map(async (c) => {
      const was: RestUndo["characters"][number] = { id: c.id, added: 0 };
      if (how.newDay) was.prayed = { ...(c.prayed ?? {}) };
      if (c.kiLeft !== undefined) was.kiLeft = c.kiLeft;
      undo.characters.push(was);
      const mine: RestGot = { name: characterLabel(c) };
      got.push(mine);
      if (how.newDay) await step(() => newPrayerDay(room, c));
      else if (how.rest && c.ki && kiLeft(c) < c.ki.max) await step(() => setKi(room, c, c.ki!.max));
      const kind = how.rest;
      if (!kind) return;
      if (c.maxSp !== null) {
        await step(async () => {
          was.added = await restSpellPoints(room, c, kind);
          mine.sp = was.added;
        });
      }
      if (c.longRestHp !== undefined && !how.noHp?.includes(c.id)) {
        await step(async () => {
          const r = await longRestHp(room, c);
          if (r.held) mine.held = true;
          else if (r.hp > r.was) {
            mine.hp = { was: r.was, hp: r.hp };
            was.hp = r.hp - r.was;
          }
        });
      }
    }),
  );
  room.store.set((s) => ({ restUndo: [...s.restUndo.filter((u) => Date.now() - u.at < REST_UNDO_MS), undo] }));
  if (how.rest) room.sendChat(restLine(restTitle(how), got));
  void room.refreshParty();
  return { done: party.length, error: errors[0] ?? null };
}

/** What one character got back from a rest, for the chat's line. */
export interface RestGot {
  name: string;
  hp?: { was: number; hp: number };
  /** Lost body points kept the long rest's HP from them. */
  held?: boolean;
  sp?: number;
}

/** The chat's name for a rest: "Long rest (8 hours)", "A new day's successive long rest". */
export function restTitle(how: Pick<PartyRest, "newDay" | "rest">): string {
  const kind = how.rest === "successive" ? "successive long rest" : "long rest";
  return how.newDay ? `A new day's ${kind}` : `${kind[0].toUpperCase()}${kind.slice(1)} (8 hours)`;
}

/**
 * The chat's line for a rest: who got what back on their sheet. "Long rest (8 hours): Nessa +9 HP
 * (22 → 31), +11 SP; Gorran no HP back (lost body points)."
 */
export function restLine(title: string, got: RestGot[]): string {
  const parts = got
    .map((g) => {
      const bits = [g.hp ? `+${g.hp.hp - g.hp.was} HP (${g.hp.was} → ${g.hp.hp})` : "", g.sp ? `+${g.sp} SP` : "", g.held ? "no HP back (lost body points)" : ""].filter(Boolean);
      return bits.length ? `${g.name} ${bits.join(", ")}` : "";
    })
    .filter(Boolean);
  return parts.length ? `${title}: ${parts.join("; ")}.` : `${title}: nobody had HP or spell points to get back.`;
}

/** How long a rest (or a new day) can be taken back. */
export const REST_UNDO_MS = 30 * 60 * 1000;

/**
 * What a rest for the party changed, to take it back: each character's prayers (for a new day)
 * and ki as they were, and the spell points (`added`) and HP (`hp`) it put on their sheet.
 */
export interface RestUndo {
  at: number;
  /** A new day, or a long rest without one. */
  what: "day" | "rest";
  characters: { id: string; prayed?: Record<string, number>; kiLeft?: number; added: number; hp?: number }[];
}

/**
 * Takes the last rest (or new day) given from this page back: each character's prayers and ki as
 * they were, and the spell points and HP it put on their sheet taken off again (no more spell points than they
 * have now, and HP down no further than their body points, so a spell cast or damage taken since
 * still counts). The first thing that went wrong, if anything.
 */
export async function undoRest(room: RoomClient): Promise<string | null> {
  const undo = room.state.restUndo.at(-1);
  if (!undo) return null;
  room.store.set((s) => ({ restUndo: s.restUndo.filter((u) => u !== undo) }));
  const results = await Promise.allSettled(
    undo.characters.map(async (was) => {
      const c = room.state.party?.characters.find((x) => x.id === was.id);
      if (!c) return;
      for (const [spell, left] of Object.entries(was.prayed ?? {})) await putPrayed(room, c, { spell, left });
      if (was.kiLeft !== undefined) await putPrayed(room, c, { ki: was.kiLeft });
      const back = Math.min(was.added, c.sp ?? 0);
      if (back > 0) showSpellPoints(room, c.id, await spendOnSheet(room, c, back));
      if (was.hp) await longRestHp(room, c, was.hp);
    }),
  );
  if (undo.characters.some((c) => c.hp || c.added)) room.sendChat(`${undo.what === "day" ? "The new day" : "The long rest"} is taken back: HP and spell points as they were.`);
  void room.refreshParty();
  const failed = results.find((r): r is PromiseRejectedResult => r.status === "rejected");
  return failed ? (failed.reason as Error).message || "That couldn't all be taken back: check the sheets." : null;
}

/**
 * Their player or the GM: a character's spell points back on their sheet, by the handbook's rule
 * for the kind of long rest: shown here at once. How many it added (from their spell points as last read).
 */
export async function restSpellPoints(room: RoomClient, c: Character, kind: RestKind = "long"): Promise<number> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/rest?room=${encodeURIComponent(room.roomId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": room.profileInfo.uid },
    body: JSON.stringify({ kind }),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; sp?: number };
  if (!res.ok || typeof data.sp !== "number") throw new Error(data.error ?? `${characterLabel(c)}'s spell points couldn't be filled up (${res.status}).`);
  showSpellPoints(room, c.id, data.sp);
  return Math.max(0, data.sp - (c.sp ?? data.sp));
}

/**
 * Their player or the GM: a long rest's HP on a character's sheet (what their sheet's "Long rest
 * (8 hours)" says, only at full body points, up to Maximum HP), or, with `undo`, that many taken off again. Shown
 * here at once. Their HP before and now, and held when lost body points kept it from them.
 */
export async function longRestHp(room: RoomClient, c: Character, undo?: number): Promise<{ hp: number; was: number; held: boolean }> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/long-rest?room=${encodeURIComponent(room.roomId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": room.profileInfo.uid },
    body: JSON.stringify(undo ? { undo } : {}),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; hp?: number; was?: number; held?: boolean };
  if (!res.ok || typeof data.hp !== "number" || typeof data.was !== "number") throw new Error(data.error ?? `${characterLabel(c)}'s long rest HP didn't work (${res.status}).`);
  const hp = data.hp;
  const party = room.state.party;
  if (party) room.store.set({ party: { ...party, characters: party.characters.map((x) => (x.id === c.id ? { ...x, hp } : x)) } });
  return { hp, was: data.was, held: data.held === true };
}

/**
 * Their player or the GM: a combat rest after a fight. The Worker rolls the combat rest dice their
 * sheet works out for their class (or, `magical`, a spellcaster's after magical damage) into the
 * chat and adds the roll to their Current HP on the sheet, up to what fatigue gives back. Shown
 * here at once (other pages are told to read the party again). Their HP before and now.
 */
export async function takeCombatRest(room: RoomClient, c: Character, magical = false): Promise<{ hp: number; was: number }> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/combat-rest?room=${encodeURIComponent(room.roomId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": room.profileInfo.uid },
    body: JSON.stringify(magical ? { kind: "magical" } : {}),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; hp?: number; was?: number };
  if (!res.ok || typeof data.hp !== "number" || typeof data.was !== "number") throw new Error(data.error ?? `${characterLabel(c)}'s combat rest didn't work (${res.status}).`);
  const hp = data.hp;
  const party = room.state.party;
  if (party) room.store.set({ party: { ...party, characters: party.characters.map((x) => (x.id === c.id ? { ...x, hp } : x)) } });
  return { hp, was: data.was };
}

/** Takes spell points off a character's sheet (their player or the GM): how many they have now. Fails with the reason, if the Worker gave one. */
async function spendOnSheet(room: RoomClient, c: Character, spend: number): Promise<number> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/spend?room=${encodeURIComponent(room.roomId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": room.profileInfo.uid },
    body: JSON.stringify({ spend }),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; sp?: number };
  if (!res.ok || typeof data.sp !== "number") throw new Error(data.error ?? "");
  return data.sp;
}

async function putPrayed(room: RoomClient, c: Character, body: { spell: string; left: number } | { newDay: true } | { ki: number }): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/prayed?room=${encodeURIComponent(room.roomId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": room.profileInfo.uid },
    body: JSON.stringify(body),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; prayed?: Record<string, number> };
  if (!res.ok) {
    // Back to what the Worker has.
    void room.refreshParty();
    throw new Error(data.error ?? `That couldn't be saved (${res.status}).`);
  }
  if (data.prayed) {
    const { [KI_KEY]: ki, ...prayed } = data.prayed;
    showPrayed(room, c.id, prayed, ki ?? null);
  }
}

/** A spell picked from a character's card: the Spells tool, with that spell, cast from their token at its own level. */
export function castAs(room: RoomClient, tokenId: string, spell: string): void {
  room.store.set({ spellOpts: { ...room.state.spellOpts, spell, caster: tokenId, level: null, step: null } });
  room.setTool("spell");
}

/** A step being drawn out on the map: whose token, and the weapon's step. */
export interface Stepping {
  token: TokenItem;
  character: Character;
  step: WeaponStep;
}

/** Why a character can't take a weapon's step now from this page, or null. */
export function cantStep(room: RoomClient, s: Stepping): string | null {
  const who = characterLabel(s.character);
  if (!mayPray(room, s.character)) return `Only the GM or ${who}'s player can use it.`;
  if (stepsLeft(s.character, s.step) <= 0) return `${who} has used ${s.step.weapon}'s step today. A new day gives it back.`;
  const me = room.state.me;
  const settings = room.state.room?.settings;
  if (!me || !settings || !canMove(s.token, me, settings)) return `You can't move ${who}'s token just now${s.token.locked ? ": it's locked" : ""}.`;
  return null;
}

/**
 * A weapon's step, picked from a character's card: the next drag or click on the map says where
 * they arrive. The card goes out of the way until then (it can cover half the map they'd draw across).
 */
export function startStep(room: RoomClient, tokenId: string, weapon: string): void {
  room.select([]);
  room.store.set({ spellOpts: { ...room.state.spellOpts, caster: tokenId, level: null, step: weapon } });
  room.setTool("spell");
}

/** The step being drawn out now, if one is and its token, sheet and weapon are still there. */
export function steppingNow(room: RoomClient): Stepping | null {
  const { step: weapon, caster } = room.state.spellOpts;
  const token = weapon && caster ? room.state.items[caster] : undefined;
  if (token?.kind !== "token") return null;
  const character = room.characterOf(token);
  const attack = character?.attacks.find((a) => a.weapon === weapon);
  const step = attack ? weaponStep(attack) : null;
  return character && step ? { token, character, step } : null;
}

/** The chat's line for a step taken: "Testa steps 8.5 m with Nightfall (none left today)." */
export function stepLine(s: Stepping, metres: number): string {
  const left = stepsLeft(s.character, s.step) - 1;
  return `${characterLabel(s.character)} steps ${Math.round(metres * 10) / 10} m with ${s.step.weapon} (${left > 0 ? left : "none"} left today).`;
}

/** After a step: the chat says so (unless it was the GM's hidden token), and it's used for today. */
export function spendStep(room: RoomClient, s: Stepping, metres: number): void {
  if (!s.token.hidden) room.sendChat(stepLine(s, metres));
  const key = stepKey(s.step.weapon);
  void setPrayed(room, s.character, key, (s.character.prayed?.[key] ?? 0) + 1).catch((err: Error) => room.toast(err.message, "error"));
}

/** A step given back: used by mistake, or the GM allows it. */
export function giveStepBack(room: RoomClient, c: Character, step: WeaponStep): void {
  const key = stepKey(step.weapon);
  void setPrayed(room, c, key, (c.prayed?.[key] ?? 0) - 1).catch((err: Error) => room.toast(err.message, "error"));
}

/** Casting as a character: who, the spell as their list has it (null when they don't have it), and the level it's cast at. */
export interface Casting {
  token: TokenItem;
  character: Character;
  entry: CastSpell | null;
  /**
   * The level it's cast at: its own, or the one chosen in the Spells bar for a spell that can take
   * more points, up to the highest they cast at. Null when their sheet doesn't give its level.
   */
  level: number | null;
}

/** Casting as a character (the Spells tool's caster). Null when no one is being cast as, or their token or sheet is gone. */
export function castingAs(room: RoomClient, spell: string): Casting | null {
  const id = room.state.spellOpts.caster;
  const token = id ? room.state.items[id] : undefined;
  if (token?.kind !== "token") return null;
  const character = room.characterOf(token);
  if (!character) return null;
  const entry = castList(character).find((s) => s.name === spell) ?? null;
  return { token, character, entry, level: castLevel(character, entry, room.state.spellOpts.level ?? null) };
}

/**
 * The level a character casts a spell at: its own, or the one chosen for a spell that can take more
 * points, up to the highest they cast at. Null when their sheet doesn't give its level.
 */
export function castLevel(character: Character, entry: CastSpell | null, chosen: number | null): number | null {
  const own = entry?.sheet.level ?? null;
  if (own === null) return null;
  return entry?.raise && chosen && chosen > own ? Math.min(chosen, Math.max(own, highestLevel(castList(character)))) : own;
}

/**
 * A spell the Spells tool has nothing to show for, cast from the character's card (on the GM's page,
 * or their player's): a line in the chat, a prayer used up and its points off their sheet. False when
 * this page may not, or they can't cast it now (and a toast says why).
 */
export function castFromCard(room: RoomClient, character: Character, entry: CastSpell, chosen: number | null = null): boolean {
  if (!mayPray(room, character)) return false;
  const as = { character, entry, level: castLevel(character, entry, chosen) };
  const why = cantCast(as);
  if (why) {
    room.toast(why, "error");
    return false;
  }
  payForCast(room, as);
  return true;
}

/** Levels above its own a spell is cast at now (0 unless cast as a character at a higher level). */
export function castRaise(room: RoomClient, spell: string): number {
  const as = castingAs(room, spell);
  const own = as?.entry?.sheet.level;
  return own != null && as?.level != null ? Math.max(0, as.level - own) : 0;
}

/**
 * How many rounds a spell left on the map now lasts: as set in the Spells bar for it, or else the
 * sheets' rounds at the level it's cast at. Null: until it's ended.
 */
export function castRounds(room: RoomClient, spell: string): number | null {
  const lasts = room.state.spellOpts.lasts;
  if (lasts && lasts.spell === spell) return lasts.rounds;
  return roundsAt(spell, castRaise(room, spell));
}

/** What casting it costs: the sheet's spell points at its own level, or the cost of the level it's cast at. */
export function castingCost(as: Pick<Casting, "entry" | "level">): number {
  const e = as.entry;
  return e ? castCost(e.sheet.sp, e.sheet.level, as.level ?? e.sheet.level ?? 0) : 0;
}

/**
 * Why a character can't cast a spell now, or null: it has to be prayed for and none are left today,
 * or it costs more spell points than their sheet has left.
 */
export function cantCast(as: Pick<Casting, "character" | "entry" | "level">): string | null {
  const e = as.entry;
  const c = as.character;
  const who = characterLabel(c);
  if (e?.prayer && e.left <= 0) {
    const where = prayedOnSheet(c, e.sheet.name) === null ? "Pray for it on their card." : "Their sheet's Prayed for today list says so.";
    return `${who} hasn't prayed for ${e.name} today, or has cast it as many times as prayed for. ${where}`;
  }
  const cost = castingCost(as);
  if (e && cost && c.sp !== null && cost > c.sp) return `${who} has ${c.sp} spell point${c.sp === 1 ? "" : "s"} left, and ${e.name} costs ${cost}.`;
  return null;
}

/**
 * After casting as a character (when this page may: the GM's, or their player's): a line in the
 * chat saying so, a prayer used up, and the spell points off their sheet.
 */
export function payForCast(room: RoomClient, as: Pick<Casting, "character" | "entry" | "level">, what: { target?: string; rounds?: number | null } = {}): void {
  if (mayPray(room, as.character)) room.sendChat(castLine(as, what));
  spendPrayer(room, as);
  spendSpellPoints(room, as);
}

/** The chat's line for a spell cast as a character: "Testa casts Fog Cloud at level 2 (2 SP, lasts 9 rounds)." */
export function castLine(as: Pick<Casting, "character" | "entry" | "level">, what: { target?: string; rounds?: number | null } = {}): string {
  const e = as.entry;
  const name = e?.name ?? "a spell";
  const higher = e && as.level !== null && e.sheet.level !== null && as.level > e.sheet.level ? ` at level ${as.level}` : "";
  const cost = castingCost(as);
  const notes = [
    cost ? `${cost} SP` : "no SP",
    ...(e?.prayer ? [`${Math.max(0, e.left - 1)} prayed left today`] : []),
    ...(what.rounds ? [`lasts ${what.rounds} round${what.rounds === 1 ? "" : "s"}`] : []),
  ];
  return `${characterLabel(as.character)} casts ${name}${higher}${what.target ? ` on ${what.target}` : ""} (${notes.join(", ")}).`;
}

/**
 * After casting as a character: the spell's cost at the level cast off their sheet's spell points
 * (when this page may spend them: the GM's, or their player's). Shown here at once, and on other
 * pages with their next reading.
 */
export function spendSpellPoints(room: RoomClient, as: Pick<Casting, "character" | "entry" | "level">): void {
  const c = as.character;
  const cost = castingCost(as);
  if (!cost || c.sp === null || !mayPray(room, c)) return;
  showSpellPoints(room, c.id, Math.max(0, c.sp - cost));
  const failed = (why?: string) => {
    room.toast(why ?? "The spell points couldn't be taken off the sheet. Change them there.", "error");
    void room.refreshParty();
  };
  spendOnSheet(room, c, cost)
    .then((sp) => showSpellPoints(room, c.id, sp))
    .catch((err: Error) => failed(err.message || undefined));
}

function showSpellPoints(room: RoomClient, id: string, sp: number): void {
  const party = room.state.party;
  if (!party) return;
  room.store.set({ party: { ...party, characters: party.characters.map((x) => (x.id === id ? { ...x, sp } : x)) } });
}

/** After casting as a character: one of the spell's prayers used up (when this page may say so). */
export function spendPrayer(room: RoomClient, as: { character: Character; entry: CastSpell | null }): void {
  const e = as.entry;
  if (!e?.prayer || !mayPray(room, as.character)) return;
  const c = as.character;
  // The sheet keeps the prayers: one more Cast ticked there, shown here at once.
  if (prayedOnSheet(c, e.sheet.name) !== null) {
    showSheetCast(room, c.id, e.sheet.name, (row) => ({ ...row, cast: Math.min(row.prayed, row.cast + 1) }));
    void castOnSheetFor(room, c, e.sheet.name).catch((err: Error) => {
      room.toast(err.message, "error");
      void room.refreshParty();
    });
    return;
  }
  void setPrayed(room, c, e.sheet.name, e.left - 1).catch((err: Error) => room.toast(err.message, "error"));
}

/** A character's sheet prayers shown here at once, one row changed. */
function showSheetCast(room: RoomClient, id: string, spell: string, change: (row: { spell: string; prayed: number; cast: number }) => { spell: string; prayed: number; cast: number }): void {
  const party = room.state.party;
  if (!party) return;
  const key = prayedKey(spell);
  room.store.set({
    party: {
      ...party,
      characters: party.characters.map((x) => (x.id === id && x.prayedToday ? { ...x, prayedToday: x.prayedToday.map((p) => (prayedKey(p.spell) === key ? change(p) : p)) } : x)),
    },
  });
}

/** Ticks one more cast of a prayed spell on their sheet (the script's version 9 on). */
async function castOnSheetFor(room: RoomClient, c: Character, spell: string): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/cast?room=${encodeURIComponent(room.roomId)}`, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": room.profileInfo.uid },
    body: JSON.stringify({ spell }),
    credentials: "same-origin",
  });
  const data = (await res.json().catch(() => ({}))) as { error?: string; prayed?: number; cast?: number };
  if (!res.ok || typeof data.cast !== "number" || typeof data.prayed !== "number") throw new Error(data.error ?? `The cast couldn't be ticked on ${characterLabel(c)}'s sheet (${res.status}).`);
  const prayed = data.prayed, cast = data.cast;
  showSheetCast(room, c.id, spell, (row) => ({ ...row, prayed, cast }));
}

/** GM: back to their figure. */
/** The error a pose request answered with, or a plain one. */
async function poseError(res: Response, what: string): Promise<Error> {
  const data = (await res.json().catch(() => ({}))) as { error?: string };
  return new Error(data.error ?? `${what} (${res.status}).`);
}

/** A pose's name from its picture's file name: "rogue-lunge.png" is "Rogue lunge". */
export function poseNameFromFile(fileName: string): string {
  const words = fileName.replace(/\.[A-Za-z0-9]{1,5}$/, "").replace(/[-_.]+/g, " ").replace(/\s+/g, " ").trim().slice(0, 40).trim();
  return words ? words[0].toUpperCase() + words.slice(1) : "Pose";
}

/** Their own player or the GM: adds a pose for a character, a picture of their own, for every room (`size` 2: a mount, two squares). */
export async function addCharacterPose(room: RoomClient, c: Character, file: File, name: string, size = 1): Promise<void> {
  const { blob } = await prepareImage(file, "token");
  const mount = size === MOUNT_SIZE ? `&size=${MOUNT_SIZE}` : "";
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/poses?room=${encodeURIComponent(room.roomId)}&name=${encodeURIComponent(name)}${mount}`, {
    method: "POST",
    headers: { "Content-Type": blob.type || "application/octet-stream", "X-Tabletop-User": room.profileInfo.uid },
    body: blob,
    credentials: "same-origin",
  });
  if (!res.ok) throw await poseError(res, "The pose couldn't be added");
  await room.refreshParty();
}

/** Their own player or the GM: a new picture for one of a character's poses (their tokens in it take it too, in every room). */
export async function replacePosePicture(room: RoomClient, c: Character, pose: CharacterPose, file: File): Promise<void> {
  const { blob } = await prepareImage(file, "token");
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/poses/${encodeURIComponent(pose.id)}?room=${encodeURIComponent(room.roomId)}`, {
    method: "PUT",
    headers: { "Content-Type": blob.type || "application/octet-stream", "X-Tabletop-User": room.profileInfo.uid },
    body: blob,
    credentials: "same-origin",
  });
  if (!res.ok) throw await poseError(res, "The picture couldn't be saved");
  await room.refreshParty();
}

/** Their own player or the GM: renames one of a character's poses. */
export async function renameCharacterPose(room: RoomClient, c: Character, pose: CharacterPose, name: string): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/poses/${encodeURIComponent(pose.id)}?room=${encodeURIComponent(room.roomId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": room.profileInfo.uid },
    body: JSON.stringify({ name }),
    credentials: "same-origin",
  });
  if (!res.ok) throw await poseError(res, "The pose couldn't be renamed");
  await room.refreshParty();
}

/**
 * Their own player or the GM: makes one of a character's poses a mount (`size` 2: their tokens are
 * two squares while they're in it), or not (1). If they're in it, their tokens change size in every room.
 */
export async function setCharacterPoseSize(room: RoomClient, c: Character, pose: CharacterPose, size: number): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/poses/${encodeURIComponent(pose.id)}?room=${encodeURIComponent(room.roomId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": room.profileInfo.uid },
    body: JSON.stringify({ size: size === MOUNT_SIZE ? MOUNT_SIZE : 1 }),
    credentials: "same-origin",
  });
  if (!res.ok) throw await poseError(res, "The pose's size couldn't be changed");
  await room.refreshParty();
}

/** Their own player or the GM: takes one of a character's poses away; if they're in it, they're back in their usual picture. */
export async function removeCharacterPose(room: RoomClient, c: Character, pose: CharacterPose): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/poses/${encodeURIComponent(pose.id)}?room=${encodeURIComponent(room.roomId)}`, {
    method: "DELETE",
    headers: { "X-Tabletop-User": room.profileInfo.uid },
    credentials: "same-origin",
  });
  if (!res.ok) throw await poseError(res, "The pose couldn't be taken away");
  await room.refreshParty();
}

/**
 * Their own player or the GM: gives one of a character's poses a 3D model (a .glb file), or a new one. It's
 * checked here first against the budget (shared/glb.ts), to say at once what's wrong with it; the
 * Worker checks it again. Their tokens keep their picture; in 3D the model stands in its place.
 */
export async function setPoseModel(room: RoomClient, c: Character, pose: CharacterPose, file: File): Promise<void> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const info = checkModel(bytes);
  if ("refusal" in info) throw new Error(info.refusal);
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/poses/${encodeURIComponent(pose.id)}/model?room=${encodeURIComponent(room.roomId)}`, {
    method: "PUT",
    headers: { "Content-Type": "model/gltf-binary", "X-Tabletop-User": room.profileInfo.uid },
    body: bytes,
    credentials: "same-origin",
  });
  if (!res.ok) throw await poseError(res, "The model couldn't be saved");
  await room.refreshParty();
}

/** Their own player or the GM: takes a pose's 3D model away (the pose and its picture stay). */
export async function removePoseModel(room: RoomClient, c: Character, pose: CharacterPose): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/poses/${encodeURIComponent(pose.id)}/model?room=${encodeURIComponent(room.roomId)}`, {
    method: "DELETE",
    headers: { "X-Tabletop-User": room.profileInfo.uid },
    credentials: "same-origin",
  });
  if (!res.ok) throw await poseError(res, "The model couldn't be taken away");
  await room.refreshParty();
}

/**
 * Puts a character in one of their poses (null: their usual picture), by their own player or the GM;
 * whoever picks last, it's theirs. This page shows it on their card at once; the Worker puts their
 * tokens in it in every room, then tells every room's pages to read the party again (on the GM's
 * page, before FOLLOW_GRACE_MS is up, so followPictures never swaps them back).
 */
export async function setCharacterPose(room: RoomClient, c: Character, pose: string | null): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/pose?room=${encodeURIComponent(room.roomId)}`, {
    method: "PUT",
    headers: { "Content-Type": "application/json", "X-Tabletop-User": room.profileInfo.uid },
    body: JSON.stringify({ pose }),
    credentials: "same-origin",
  });
  if (!res.ok) throw await poseError(res, "Their pose couldn't be changed");
  const party = room.state.party;
  if (party) {
    const inPose = (x: Character): Character => {
      if (x.id !== c.id) return x;
      const { pose: _was, ...rest } = x;
      return pose ? { ...rest, pose } : rest;
    };
    room.store.set({ party: { ...party, characters: party.characters.map(inPose) } });
  }
  await room.refreshParty();
}

/** Whether this page chooses a character's pose, and adds and changes their poses: the GM's (for anyone, played or not), or a browser playing them. */
export function mayChoosePose(room: RoomClient, c: Character): boolean {
  return room.isGm || !!c.players?.some((p) => p.userId === room.state.me?.userId);
}

export async function clearCharacterPicture(room: RoomClient, c: Character): Promise<void> {
  const res = await fetch(`/api/characters/${encodeURIComponent(c.id)}/picture`, { method: "DELETE", credentials: "same-origin" });
  if (!res.ok) throw new Error(`The picture couldn't be removed (${res.status}).`);
  await room.refreshParty();
}
