// The party's character sheets, for every page of a room (src/shared/characters.ts). The GM's
// Apps Script (scripts/character-sheets.gs, deployed as a web app run as the GM) reads the sheets
// in one Drive folder and answers with each character's card. Its address is a GM setting kept
// in the Directory (this repository is public, so it can't live in the code); this Worker asks
// it, never the browsers, and uses the answer for half a minute so a table full of pages doesn't
// ask the sheets again and again. The last good answer is kept for a day after that: when the
// sheets can't be read, pages get it with the reason, rather than an empty party. A character's
// own token picture (one the GM chose, instead of the drawn figure) is kept in R2 under
// characters/<sheet id>, for every room, and the pictures of their poses under
// characters/<sheet id>/poses/<pose id>.

import { KI_KEY, MAX_KI, MAX_PRAYED, cleanCharacter, isSpellName, poseOf, wantedPicture, type Character, type CharacterPlayer, type CharacterPose, type CharactersReply } from "../shared/characters";
import { isId } from "../shared/sanitize";
import { isCharacterDice } from "../shared/diceSets";

/** How long a reading of the sheets is used before they're read again. */
const FRESH_MS = 30_000;
/** How long the last good reading is kept, for when the sheets can't be read (seconds). */
const KEEP_S = 24 * 60 * 60;
/** Reading five sheets takes the script several seconds; past this it's given up on. */
const SCRIPT_MS = 30_000;
/** The script's address: an Apps Script web app's. */
export const SCRIPT_URL = /^https:\/\/script\.google\.com\/macros\/s\/[A-Za-z0-9_-]{20,200}\/exec$/;

/**
 * Whether the GM may give this as the sheets' script's address: an Apps Script web app's, or,
 * for a page served from this computer only, a stand-in for one here too (as the backups take).
 */
export function sheetsAddressOk(source: string, url: URL): boolean {
  return SCRIPT_URL.test(source) || (url.hostname === "localhost" && /^http:\/\/localhost:\d+\/exec$/.test(source));
}
/** A sheet's id, as R2 keys and addresses use it. */
export const SHEET_ID = /^[A-Za-z0-9_-]{20,80}$/;
/** A figure the GM chooses for a character: an icon's id, as author_icon (pages draw only the ones they know). */
export const FIGURE_ICON = /^[a-z0-9-]{1,30}_[a-z0-9-]{1,40}$/;
export const MAX_PICTURE_BYTES = 4 * 1024 * 1024;

export const pictureKey = (sheetId: string) => `characters/${sheetId}`;
/** Where the picture of one of a character's poses is kept. */
export const poseKey = (sheetId: string, poseId: string) => `characters/${sheetId}/poses/${poseId}`;
/** Where the 3D model of one of a character's poses is kept in R2 (shared/glb.ts). */
export const poseModelKey = (sheetId: string, poseId: string) => `characters/${sheetId}/pose-models/${poseId}`;

/** The cache key for a reading of the sheets (the address hashed, so it isn't stored in the clear). */
async function cacheKey(source: string): Promise<Request> {
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(source));
  const hex = [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, "0")).join("");
  return new Request(`https://characters.tabletop.internal/${hex}`);
}

/**
 * The script's answer, read and checked: the characters, or why there are none, and the ids of
 * any sheets it found but couldn't open just now (`unread`).
 */
export async function askScript(source: string, fetcher: typeof fetch = fetch): Promise<{ characters: Character[]; unread?: string[]; version?: number; error?: string }> {
  let res: Response;
  try {
    res = await fetcher(source, { redirect: "follow", signal: AbortSignal.timeout(SCRIPT_MS) });
  } catch {
    return { characters: [], error: "The character sheets didn't answer in time. Try again in a moment." };
  }
  const body = (await res.json().catch(() => null)) as { characters?: unknown; unread?: unknown; version?: unknown; error?: unknown } | null;
  if (!res.ok || !body) {
    return { characters: [], error: "The character sheets' script didn't answer properly. Check its address in Room settings › Character sheets." };
  }
  if (typeof body.error === "string") return { characters: [], error: `The character sheets' script says: ${body.error.slice(0, 200)}` };
  const list = Array.isArray(body.characters) ? body.characters.slice(0, 40) : [];
  const characters = list.map(cleanCharacter).filter((c): c is Character => c !== null);
  const unread = (Array.isArray(body.unread) ? body.unread.slice(0, 40) : []).filter((id): id is string => typeof id === "string" && SHEET_ID.test(id));
  // Version 7 on says which it is.
  const version = typeof body.version === "number" && Number.isInteger(body.version) && body.version > 0 && body.version < 1000 ? body.version : undefined;
  return { characters, ...(unread.length ? { unread } : {}), ...(version ? { version } : {}) };
}

/**
 * Takes a character's spell points off their sheet for a spell they cast, through the GM's script
 * (version 5 on, which changes only Current spell points). With `key`, Tabletop's own: the script
 * keeps the first it's sent and takes changes with that one only. Their spell points now, or why not.
 */
/**
 * Ticks one more cast of a prayed spell on a character's sheet (the script's version 9 on): the
 * castings prayed for and cast now, or why not.
 */
export async function castOnSheet(source: string, key: string, sheetId: string, spell: string, fetcher: typeof fetch = fetch): Promise<{ prayed: number; cast: number } | { error: string }> {
  let res: Response;
  try {
    res = await fetcher(source, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ key, id: sheetId, cast: spell }),
      redirect: "follow",
      signal: AbortSignal.timeout(SCRIPT_MS),
    });
  } catch {
    return { error: "The character sheets didn't answer in time, so the cast wasn't ticked on the sheet. Tick it there." };
  }
  const body = (await res.json().catch(() => null)) as { prayed?: unknown; cast?: unknown; error?: unknown } | null;
  if (!res.ok || !body || (typeof body.error === "string" && /number of spell points/.test(body.error))) {
    return { error: "The character sheets' script can't tick casts yet: the GM needs to update it (Help › Set up the character sheets)." };
  }
  if (typeof body.error === "string") return { error: body.error.slice(0, 200) };
  return typeof body.prayed === "number" && typeof body.cast === "number" ? { prayed: body.prayed, cast: body.cast } : { error: "The character sheets' script didn't say how many are cast." };
}

export async function spendOnSheet(
  source: string,
  key: string,
  sheetId: string,
  spend: number,
  fetcher: typeof fetch = fetch,
): Promise<{ sp: number } | { error: string }> {
  let res: Response;
  try {
    res = await fetcher(source, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ key, id: sheetId, spend }),
      redirect: "follow",
      signal: AbortSignal.timeout(SCRIPT_MS),
    });
  } catch {
    return { error: "The character sheets didn't answer in time, so the spell points weren't taken off. Change them on the sheet." };
  }
  const body = (await res.json().catch(() => null)) as { sp?: unknown; error?: unknown } | null;
  if (!res.ok || !body) return { error: "The character sheets' script can't change spell points yet: the GM needs to update it (Room settings › Character sheets)." };
  if (typeof body.error === "string") return { error: `The spell points weren't taken off: ${body.error.slice(0, 200)}` };
  return typeof body.sp === "number" && Number.isFinite(body.sp) ? { sp: body.sp } : { error: "The character sheets' script didn't say how many spell points are left." };
}

/**
 * A new day's rest (GM): a character's spell points back to full on their sheet, through the GM's
 * script (version 6 on): POST {key, id, rest: true}. Their spell points now, or why not.
 */
export async function restOnSheet(source: string, key: string, sheetId: string, fetcher: typeof fetch = fetch, gain?: number): Promise<{ sp: number } | { error: string }> {
  let res: Response;
  try {
    res = await fetcher(source, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ key, id: sheetId, rest: true, ...(gain ? { gain } : {}) }),
      redirect: "follow",
      signal: AbortSignal.timeout(SCRIPT_MS),
    });
  } catch {
    return { error: "The character sheets didn't answer in time, so the spell points weren't filled up. Change them on the sheet." };
  }
  const body = (await res.json().catch(() => null)) as { sp?: unknown; error?: unknown } | null;
  // A script before version 6 takes the rest for a spend of nothing, and says it isn't a number.
  if (!res.ok || !body || (typeof body.error === "string" && /number of spell points/.test(body.error))) {
    return { error: "The character sheets' script can't fill spell points up yet: the GM needs to update it (Room settings › Character sheets)." };
  }
  if (typeof body.error === "string") return { error: `The spell points weren't filled up: ${body.error.slice(0, 200)}` };
  return typeof body.sp === "number" && Number.isFinite(body.sp) ? { sp: body.sp } : { error: "The character sheets' script didn't say how many spell points they have." };
}

/**
 * A combat rest taken in Table: its roll added to a character's Current HP on their sheet, through
 * the GM's script (version 10 on), up only as far as fatigue goes. Their HP before and now, or why not.
 */
export async function healOnSheet(source: string, key: string, sheetId: string, gain: number, fetcher: typeof fetch = fetch): Promise<{ hp: number; was: number } | { error: string }> {
  let res: Response;
  try {
    res = await fetcher(source, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify({ key, id: sheetId, heal: gain }),
      redirect: "follow",
      signal: AbortSignal.timeout(SCRIPT_MS),
    });
  } catch {
    return { error: "The character sheets didn't answer in time, so the HP wasn't added. Change it on the sheet." };
  }
  const body = (await res.json().catch(() => null)) as { hp?: unknown; was?: unknown; error?: unknown } | null;
  // A script before version 10 takes it for a spend of nothing, and says it isn't a number.
  if (!res.ok || !body || (typeof body.error === "string" && /number of spell points/.test(body.error))) {
    return { error: "The character sheets' script can't add HP yet: the GM needs to update it (Help › Set up the character sheets)." };
  }
  if (typeof body.error === "string") return { error: `The HP wasn't added: ${body.error.slice(0, 200)}` };
  const hp = body.hp, was = body.was;
  return typeof hp === "number" && Number.isFinite(hp) && typeof was === "number" && Number.isFinite(was) ? { hp, was } : { error: "The character sheets' script didn't say what their HP is now." };
}

/**
 * A long rest's HP (their player or the GM): what their sheet's own "Long rest (8 hours)" says
 * added to a character's Current HP, through the GM's script (version 11 on), which reads it, checks they're at full body
 * points as the sheet is now, and stops at Maximum HP. Their HP before and now (held: lost body
 * points kept it from them), or why not.
 */
export async function longRestOnSheet(source: string, key: string, sheetId: string, fetcher: typeof fetch = fetch): Promise<{ hp: number; was: number; held: boolean } | { error: string }> {
  const done = await askHp(source, { key, id: sheetId, longRest: true }, fetcher, "the HP wasn't added", "add a long rest's HP");
  return "error" in done ? done : { ...done, held: done.held === true };
}

/**
 * The Undo of a long rest: the HP it gave (`n`) taken off a character's Current HP again,
 * through the GM's script (version 11 on), fatigue only. Their HP before and now, or why not.
 */
export async function longRestBackOnSheet(source: string, key: string, sheetId: string, n: number, fetcher: typeof fetch = fetch): Promise<{ hp: number; was: number } | { error: string }> {
  const done = await askHp(source, { key, id: sheetId, longRestBack: n }, fetcher, "the HP wasn't taken back", "take a long rest's HP back");
  return "error" in done ? done : { hp: done.hp, was: done.was };
}

/** A change to Current HP, asked of the GM's script: its HP before and now, or why not, in plain words. */
async function askHp(source: string, body: Record<string, unknown>, fetcher: typeof fetch, notDone: string, cant: string): Promise<{ hp: number; was: number; held?: unknown } | { error: string }> {
  let res: Response;
  try {
    res = await fetcher(source, {
      method: "POST",
      headers: { "Content-Type": "text/plain;charset=utf-8" },
      body: JSON.stringify(body),
      redirect: "follow",
      signal: AbortSignal.timeout(SCRIPT_MS),
    });
  } catch {
    return { error: `The character sheets didn't answer in time, so ${notDone}. Change it on the sheet.` };
  }
  const reply = (await res.json().catch(() => null)) as { hp?: unknown; was?: unknown; held?: unknown; error?: unknown } | null;
  // A script before version 11 takes it for a spend of nothing, and says it isn't a number.
  if (!res.ok || !reply || (typeof reply.error === "string" && /number of spell points/.test(reply.error))) {
    return { error: `The character sheets' script can't ${cant} yet: the GM needs to update it (Help › Set up the character sheets).` };
  }
  if (typeof reply.error === "string") return { error: `${notDone[0].toUpperCase()}${notDone.slice(1)}: ${reply.error.slice(0, 200)}` };
  const hp = reply.hp, was = reply.was;
  return typeof hp === "number" && Number.isFinite(hp) && typeof was === "number" && Number.isFinite(was) ? { hp, was, held: reply.held } : { error: "The character sheets' script didn't say what their HP is now." };
}

export interface PartyEnv {
  directory: {
    charactersSource(): Promise<string | null>;
    characterFigures(): Promise<Record<string, string>>;
    characterStrMatched(): Promise<Record<string, string[]>>;
    characterPlayers(): Promise<Record<string, CharacterPlayer[]>>;
    characterPrayed(): Promise<Record<string, Record<string, number>>>;
    characterDice(): Promise<Record<string, string>>;
    /** Each character's poses, and the pose each is in (missing in tests that don't need them). */
    characterPoses?(): Promise<Record<string, CharacterPose[]>>;
    characterPose?(): Promise<Record<string, string>>;
  };
  files: Pick<R2Bucket, "head">;
}

/**
 * The party for a room's pages: the sheets' cards, each with its own picture's version if it has
 * one, and the figure the GM chose for them, who plays them, if anyone, their dice, their poses and
 * the one they're in, and what they've prayed for today (asked each time, so a choice shows at once
 * without reading the sheets again).
 */
export async function readParty(env: PartyEnv, cache: Cache | null, fetcher: typeof fetch = fetch, now = Date.now()): Promise<CharactersReply> {
  const source = await env.directory.charactersSource();
  if (!source) return { configured: false, characters: [], readAt: now };
  const reading = await readSheets(env, source, cache, fetcher, now);
  const [figures, matched, players, prayed, dice, poses, pose] = await Promise.all([
    env.directory.characterFigures(),
    env.directory.characterStrMatched(),
    env.directory.characterPlayers(),
    env.directory.characterPrayed(),
    env.directory.characterDice(),
    env.directory.characterPoses?.() ?? ({} as Record<string, CharacterPose[]>),
    env.directory.characterPose?.() ?? ({} as Record<string, string>),
  ]);
  return {
    ...reading,
    characters: reading.characters.map(({ figure: _f, strMatched: _m, players: _p, prayed: _r, dice: _d, poses: _ps, pose: _po, ...c }) => ({
      ...c,
      ...(figures[c.id] ? { figure: figures[c.id] } : {}),
      ...posesOf(poses[c.id], pose[c.id]),
      ...diceOf(dice[c.id]),
      ...(matched[c.id]?.length ? { strMatched: matched[c.id] } : {}),
      ...(players[c.id]?.length ? { players: players[c.id] } : {}),
      ...dayOf(prayed[c.id]),
    })),
  };
}

/**
 * What a character's tokens are to show in every room (Room.followCharacter): their pose's picture or
 * their usual one, with where its bytes are in R2, or the start of their figure's name.
 */
export function pictureFor(c: Pick<Character, "id" | "name" | "picture" | "poses" | "pose">): { name: string; source: string | null } | { figure: string } {
  const want = wantedPicture(c);
  if (!("name" in want)) return want;
  const pose = poseOf(c);
  return { name: want.name, source: pose ? poseKey(c.id, pose.id) : pictureKey(c.id) };
}

/** A character's poses as the Worker keeps them, and the one they're in when it's one of them. */
function posesOf(kept: CharacterPose[] | undefined, chosen: string | undefined): Pick<Character, "poses" | "pose"> {
  if (!kept?.length) return {};
  return { poses: kept, ...(chosen && kept.some((p) => p.id === chosen) ? { pose: chosen } : {}) };
}

/** A character's dice as the Worker keeps them, when they're a set a character may have. */
function diceOf(kept: string | undefined): Pick<Character, "dice"> {
  return isCharacterDice(kept) ? { dice: kept } : {};
}

/** A character's day as the Worker keeps it, for their card: what's been prayed for, and the ki left. */
function dayOf(kept: Record<string, number> | undefined): Pick<Character, "prayed" | "kiLeft"> {
  if (!kept) return {};
  const { [KI_KEY]: kiLeft, ...prayed } = kept;
  return { ...(Object.keys(prayed).length ? { prayed } : {}), ...(kiLeft !== undefined ? { kiLeft } : {}) };
}

/** A weapon's name as a character's sheet has it, to mark it matched to their strength. */
export function isWeaponName(v: unknown): v is string {
  return typeof v === "string" && v.trim() === v && v.length >= 1 && v.length <= 60 && !/[\u0000-\u001f\u007f]/.test(v);
}

/** Whether a browser (its player id) plays a character, and so chooses what they've prayed for. */
export async function playsCharacter(directory: Pick<PartyEnv["directory"], "characterPlayers">, sheetId: string, userId: string | null): Promise<boolean> {
  if (!isId(userId)) return false;
  return !!(await directory.characterPlayers())[sheetId]?.some((p) => p.userId === userId);
}

/**
 * A change to a character's day: a spell's casts left (0 to MAX_PRAYED), the ki they have left
 * (kept as KI_KEY), or a new day (nothing prayed for, ki full). Null when it isn't one.
 */
export function prayedChange(body: unknown): { spell: string; left: number } | { newDay: true } | null {
  const b = body as { spell?: unknown; left?: unknown; newDay?: unknown; ki?: unknown } | null;
  if (b?.newDay === true) return { newDay: true };
  if (b && "ki" in b) {
    const ki = b.ki;
    return typeof ki === "number" && Number.isInteger(ki) && ki >= 0 && ki <= MAX_KI ? { spell: KI_KEY, left: ki } : null;
  }
  const left = b?.left;
  if (!isSpellName(b?.spell) || typeof left !== "number" || !Number.isInteger(left) || left < 0 || left > MAX_PRAYED) return null;
  return { spell: b.spell, left };
}

async function readSheets(env: PartyEnv, source: string, cache: Cache | null, fetcher: typeof fetch, now: number): Promise<CharactersReply> {
  const key = await cacheKey(source);
  const kept = await keptReading(cache, key);
  if (kept && now - kept.readAt < FRESH_MS) return kept;
  const { characters, unread, version, error } = await askScript(source, fetcher);
  // The sheets couldn't be read: the last good reading, with why, so tokens keep their cards.
  // A failure isn't kept: the next page to ask tries again.
  if (error) return kept ? { ...kept, error } : { configured: true, characters: [], readAt: now, error };
  // A sheet the script couldn't open just now keeps its last reading.
  for (const id of unread ?? []) {
    const last = kept?.characters.find((c) => c.id === id);
    if (last && !characters.some((c) => c.id === id)) characters.push(last);
  }
  characters.sort((a, b) => a.name.localeCompare(b.name));
  // Each character's own picture, if the GM chose one: its version tells pages when it changed.
  // If the bucket can't be asked just now, the last reading's stands: the GM's page puts a
  // character's tokens in the picture the reading gives (client/party.ts followPictures), and a
  // missed answer mustn't send them to their figure and back.
  await Promise.all(
    characters.map(async (c) => {
      const asked = await env.files.head(pictureKey(c.id)).then(
        (head) => ({ head }),
        () => null,
      );
      const picture = asked ? asked.head?.httpEtag.replace(/"/g, "").slice(0, 40) : kept?.characters.find((k) => k.id === c.id)?.picture;
      if (picture) c.picture = picture;
      else delete c.picture;
    }),
  );
  const reply: CharactersReply = { configured: true, characters, readAt: now, ...(version ? { scriptVersion: version } : {}) };
  await keep(cache, key, reply);
  return reply;
}

async function keptReading(cache: Cache | null, key: Request): Promise<CharactersReply | null> {
  const hit = await cache?.match(key);
  const kept = hit ? ((await hit.json().catch(() => null)) as CharactersReply | null) : null;
  return kept && Array.isArray(kept.characters) && typeof kept.readAt === "number" ? kept : null;
}

async function keep(cache: Cache | null, key: Request, reply: CharactersReply): Promise<void> {
  await cache?.put(key, new Response(JSON.stringify(reply), { headers: { "Content-Type": "application/json", "Cache-Control": `max-age=${KEEP_S}` } }));
}

/**
 * A character's HP just changed on their sheet from Table (a combat rest), put into the kept
 * reading, which counts as just read: the pages told to read the party again then all get it from
 * there, rather than each asking the sheets at once.
 */
export async function keepHp(env: Pick<PartyEnv, "directory">, cache: Cache | null, sheetId: string, hp: number, now = Date.now()): Promise<void> {
  const source = await env.directory.charactersSource();
  if (!source || !cache) return;
  const key = await cacheKey(source);
  const kept = await keptReading(cache, key);
  if (!kept?.characters.some((c) => c.id === sheetId)) return;
  await keep(cache, key, { ...kept, readAt: Math.max(kept.readAt, now), characters: kept.characters.map((c) => (c.id === sheetId ? { ...c, hp } : c)) });
}

/**
 * Makes the kept reading stale, so the next ask reads the sheets (a new picture, the address saved
 * again); it's still there to fall back on if they can't be read.
 */
export async function forgetParty(env: Pick<PartyEnv, "directory">, cache: Cache | null): Promise<void> {
  const source = await env.directory.charactersSource();
  if (!source || !cache) return;
  const key = await cacheKey(source);
  const kept = await keptReading(cache, key);
  if (kept) await keep(cache, key, { ...kept, readAt: kept.readAt - FRESH_MS });
}
