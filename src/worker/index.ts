// The Worker: every request comes here first. It sends plain-HTTP visitors to
// HTTPS, serves the JSON API under /api/ (GM sign-in, rooms, the WebSocket entry
// point, image upload and download backed by R2), and hands everything else to the
// static client (staticFiles.ts). A table with a Dungeon (the map maker) has Dungeon's
// Worker sign the GM in through it too (dungeon.ts).

import { BUILD_ID } from "../shared/build";
import { randomId } from "../shared/ids";
import { GM_OWNER, LIMITS, cleanText, isId } from "../shared/sanitize";
import type { Asset, Role } from "../shared/types";
import { clearCookie, isGm, passwordMatches, sessionCookie, signWith, verifyWith } from "./auth";
import { FIGURE_ICON, MAX_PICTURE_BYTES, castOnSheet, forgetParty, healOnSheet, isWeaponName, keepHp, longRestBackOnSheet, longRestOnSheet, pictureFor, pictureKey, playsCharacter, poseKey, poseModelKey, prayedChange, readParty, restOnSheet, sheetsAddressOk, spendOnSheet } from "./characters";
import { MAX_HEAL, MAX_POSES, MAX_SPEND, POSE_ID, characterLabel, cleanPoseName, cleanPoseSize, magicRestDice, poseSquares, restGain } from "../shared/characters";
import { MODEL_MAX_BYTES, checkModel } from "../shared/glb";
import { GM_DICE, PLAIN_DICE, isCharacterDice, isDiceSet, isGmDice } from "../shared/diceSets";
import { rollDice, secureRng } from "../shared/dice";
import { castList, highestLevel } from "../shared/spellfx";
import { backupRoute } from "./backupRoutes";
import { calendarRoute, roomCalendar, roomCalendarLog } from "./calendarRoutes";
import { libraryRoute } from "./libraryRoutes";
import { moveRoute } from "./moveRoutes";
import { vaultRoute } from "./vaultRoutes";
import { dungeonHop } from "./dungeon";
import { finishGoogleSignIn, googleConfigured, startGoogleSignIn } from "./google";
import { isThisComputer, plainHttpOk } from "./plainHttp";
import { notSharedHere, reachOf } from "./reach";
import type { Reach } from "./reach";
import { fileKey, smallFileKey } from "./room";
import { SMALL_MAX_BYTES, SMALL_SIDE, smallMime } from "../shared/mapSmall";
import { SIZE_BYTES, imageSize } from "../shared/imageSize";
import { staticFile } from "./staticFiles";
import { dungeonFor, tableSettings } from "./table";
import { MAX_UPLOAD_BYTES, uploadKind, uploadType } from "./uploads";

export { BackupJob } from "./backupJob";
export { Directory } from "./directory";
export { DungeonGate } from "./dungeonGate";
export { Room } from "./room";
export { VoiceHub } from "./voiceHub";

const MAX_JSON_BYTES = 16 * 1024;
/** Room ids are always 12 random characters (see POST /api/rooms). */
const ROOM_ID = "[A-Za-z0-9]{12}";
const HSTS = "max-age=31536000; includeSubDomains";

function json(data: unknown, status = 200, headers: Record<string, string> = {}): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Cache-Control": "no-store",
      "Strict-Transport-Security": HSTS,
      ...headers,
    },
  });
}

function fail(status: number, message: string): Response {
  return json({ error: message }, status);
}

/**
 * The key in a room's table display link. Only the GM can get it, so someone with
 * just the room link can't turn their screen into a display (and see where the GM
 * is looking).
 */
function displayKey(env: Env, roomId: string): Promise<string> {
  return signWith(env, `display-link|${roomId}`, roomId);
}

async function displayKeyValid(env: Env, roomId: string, key: string): Promise<boolean> {
  return key.length > 0 && key.length < 100 && verifyWith(env, `display-link|${roomId}`, roomId, key);
}

/** This computer itself: local development (vite dev, player.localhost tabs), or a table run at home. */
function isLocal(url: URL): boolean {
  return isThisComputer(url.hostname);
}

function sameOrigin(request: Request, url: URL): boolean {
  const origin = request.headers.get("Origin");
  if (!origin) return true;
  try {
    return new URL(origin).host === url.host;
  } catch {
    return false;
  }
}

async function readJson(request: Request): Promise<Record<string, unknown> | null> {
  const len = Number(request.headers.get("Content-Length") ?? "0");
  if (len > MAX_JSON_BYTES) return null;
  const text = await request.text();
  if (text.length > MAX_JSON_BYTES) return null;
  try {
    const v = JSON.parse(text) as unknown;
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/**
 * The key login attempts are counted under. IPv6 addresses count per /64, since
 * anyone with IPv6 has a whole /64 to rotate through.
 */
function loginKey(request: Request): string {
  const ip = request.headers.get("CF-Connecting-IP") ?? "local";
  if (!ip.includes(":")) return ip;
  const [head, tail] = ip.split("::");
  const left = head ? head.split(":") : [];
  const right = tail !== undefined ? (tail ? tail.split(":") : []) : [];
  const groups = tail !== undefined ? [...left, ...Array(Math.max(0, 8 - left.length - right.length)).fill("0"), ...right] : left;
  return `${groups
    .slice(0, 4)
    .map((g) => (g || "0").toLowerCase())
    .join(":")}::/64`;
}

export default {
  // Each night: the backup, into the GM's Google Drive (backupJob.ts). It does nothing until that's set up.
  async scheduled(_controller, env): Promise<void> {
    await env.BACKUP_JOB.getByName("main").begin("nightly");
  },

  async fetch(request, env): Promise<Response> {
    const url = new URL(request.url);
    // A table on its GM's own computer answers only where its sharing says (reach.ts).
    let reach: Reach | null = null;
    if (env.LOCAL_SERVER) {
      reach = reachOf(url, request.headers.get("Host"), env);
      if (!reach) return notSharedHere();
      // Only the launcher's tunnel can deliver the public name, and its visitors are on HTTPS.
      if (reach === "public") url.protocol = "https:";
    }
    // Plain HTTP only on this computer, or on a home network that a table run at home has let in (plainHttp.ts).
    if (url.protocol === "http:" && !plainHttpOk(url, env.PLAIN_HTTP)) {
      url.protocol = "https:";
      return Response.redirect(url.toString(), 308);
    }
    if (!url.pathname.startsWith("/api/")) return staticFile(request, env.ASSETS, { dungeon: dungeonFor(env, url) });
    try {
      return await route(request, env, url, reach);
    } catch (err) {
      console.error(JSON.stringify({ message: "request failed", path: url.pathname, error: String(err) }));
      return fail(500, "Something went wrong on the server.");
    }
  },
} satisfies ExportedHandler<Env>;

/**
 * A character's tokens in every room put in the picture they show now (their pose, or their usual
 * picture or figure): each Room swaps its own (Room.followCharacter), all at once, nobody's page
 * needed. A room that can't is left for the GM's page to catch up when it's opened (followPictures).
 * Then every room's pages read the party again, so a card shows the pose wherever it's open, and a
 * GM's page in any room (not only the one asking) knows the new pose before FOLLOW_GRACE_MS is up
 * and doesn't swap the tokens back.
 */
async function followEverywhere(env: Env, sheetId: string): Promise<void> {
  const directory = env.DIRECTORY.getByName("main");
  const party = await readParty({ directory, files: env.FILES }, caches.default);
  const c = party.characters.find((x) => x.id === sheetId);
  const want = c ? pictureFor(c) : null;
  // A mount pose makes them two squares; out of it, their tokens are the size they were.
  const squares = c ? poseSquares(c) : null;
  const rooms = await directory.listRooms();
  await Promise.all(
    rooms.map(async (r) => {
      const room = env.ROOMS.getByName(r.id);
      if (want) {
        await room
          .followCharacter(sheetId, want, squares)
          .catch((err: unknown) => console.error(JSON.stringify({ message: "a character's tokens couldn't follow", room: r.id, error: String(err) })));
      }
      await room.partyChanged().catch(() => undefined);
    }),
  );
}

async function route(request: Request, env: Env, url: URL, _reach: Reach | null): Promise<Response> {
  const { pathname } = url;
  const method = request.method;
  // The cookie is Secure everywhere except where plain HTTP is allowed at all (plainHttp.ts).
  const secure = !plainHttpOk(url, env.PLAIN_HTTP) || url.protocol === "https:";

  // SameSite=Lax already keeps the GM cookie off cross-site requests; refusing
  // foreign origins on anything that changes state is the second lock.
  const changesState = method !== "GET" && method !== "HEAD";
  if ((changesState || request.headers.get("Upgrade")) && !sameOrigin(request, url)) {
    return fail(403, "Cross-origin request refused.");
  }

  if (pathname === "/api/me" && method === "GET") {
    // dungeon: where this table's Dungeon is from here, or null for a table without one. The rest only a
    // table run on its GM's own computer has: that it is one (local), the Dungeon beside it, its home address (shared/table.ts).
    const { dungeonPort, home } = tableSettings(env);
    return json({
      gm: await isGm(request, env),
      configured: Boolean(env.GM_PASSWORD),
      google: googleConfigured(env),
      dungeon: dungeonFor(env, url),
      ...(dungeonPort ? { dungeonPort } : {}),
      ...(home ? { home } : {}),
      ...(env.LOCAL_SERVER ? { local: true } : {}),
    });
  }

  // Which Tabletop this is, for a page whose files have gone (src/client/updated.ts).
  if (pathname === "/api/build" && method === "GET") {
    return json({ build: BUILD_ID });
  }

  if (pathname === "/api/auth/google" && method === "GET") {
    return startGoogleSignIn(env, url, secure);
  }

  if (pathname === "/api/auth/google/callback" && method === "GET") {
    // GOOGLE_TOKEN_URL stands in for Google in local tests; it is never used on the real site.
    const tokenUrl = isLocal(url) && env.GOOGLE_TOKEN_URL ? env.GOOGLE_TOKEN_URL : undefined;
    return finishGoogleSignIn(request, env, url, secure, tokenUrl);
  }

  if (pathname === "/api/login" && method === "POST") {
    if (!env.GM_PASSWORD) return fail(503, "The GM password hasn't been set on the server yet.");
    const key = loginKey(request);
    const directory = env.DIRECTORY.getByName("main");
    const body = await readJson(request);
    const password = typeof body?.password === "string" ? body.password : "";
    // The attempt is counted before the password is checked, in one step.
    if (!(await directory.beginLoginAttempt(key))) {
      return fail(429, "Too many wrong passwords. Try again in 15 minutes.");
    }
    if (!(await passwordMatches(password, env))) return fail(401, "Wrong password.");
    await directory.loginSucceeded(key);
    return json({ gm: true }, 200, { "Set-Cookie": await sessionCookie(env, secure) });
  }

  // Dungeon's sign-in passes through here, and comes back with a one-time code (dungeon.ts).
  if (pathname === "/api/dungeon/hop" && method === "GET") {
    return (await dungeonHop(request, env, url)) ?? fail(404, "This table has no Dungeon.");
  }

  if (pathname === "/api/logout" && method === "POST") {
    return json({ gm: false }, 200, { "Set-Cookie": clearCookie(secure) });
  }

  if (pathname === "/api/rooms") {
    if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
    const directory = env.DIRECTORY.getByName("main");
    if (method === "GET") return json(await directory.listRooms());
    if (method === "POST") {
      const body = await readJson(request);
      const name = cleanText(body?.name, LIMITS.name) || "New room";
      const id = randomId(12);
      const info = await env.ROOMS.getByName(id).create(id, name);
      await directory.addRoom(id, name, info.createdAt);
      return json(info, 201);
    }
    return fail(405, "Method not allowed.");
  }

  // The voice chat's record (who joined and left, how calls connected or dropped), for the GM.
  if (pathname === "/api/voice/log" && method === "GET") {
    if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
    return json(await env.VOICE.getByName("table").voiceLog(Number(url.searchParams.get("limit")) || undefined));
  }

  // The table's voice chat, for any tab with the id of a room that exists (voiceHub.ts).
  if (pathname === "/api/voice/ws" && method === "GET") {
    if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") return fail(426, "Expected a WebSocket upgrade.");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await env.DIRECTORY.getByName("main").listRooms()).some((r) => r.id === roomId);
    if (!known) return fail(404, "Room not found.");
    const headers = new Headers(request.headers);
    // Always overwritten here, so a browser can't claim to be the GM by sending it.
    headers.set("X-Tabletop-Role", (await isGm(request, env)) ? "gm" : "player");
    return env.VOICE.getByName("table").fetch(new Request(request, { headers }));
  }

  // The party's character sheets (characters.ts): where the GM's script is, and characters' own pictures.
  // The campaign's calendar (calendarRoutes.ts): the GM changes it, brings it in from Fantasy Calendar, or takes it away.
  const calendar = await calendarRoute(request, env, pathname, method);
  if (calendar) return calendar;
  // The GM's own monsters and NPCs, for every room (libraryRoutes.ts), and putting one in a room.
  const library = await libraryRoute(request, env, pathname, method);
  if (library) return library;
  // The GM's tokens moved to another of their rooms, and that room's maps (moveRoutes.ts).
  const moved = await moveRoute(request, env, pathname, method);
  if (moved) return moved;
  // Backups in the GM's Google Drive (backupRoutes.ts).
  const backups = await backupRoute(request, env, url, method);
  if (backups) return backups;
  // The GM's campaign notes, their Obsidian vault (vaultRoutes.ts).
  const vault = await vaultRoute(request, env, url, method);
  if (vault) return vault;

  if (pathname === "/api/characters/source") {
    if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
    const directory = env.DIRECTORY.getByName("main");
    if (method === "GET") return json({ source: await directory.charactersSource() });
    if (method === "PUT") {
      const body = await readJson(request);
      const source = typeof body?.source === "string" ? body.source.trim() : "";
      if (source && !sheetsAddressOk(source, url)) return fail(400, "That isn't an Apps Script web app's address: it starts https://script.google.com/macros/s/ and ends /exec.");
      await forgetParty({ directory }, caches.default);
      await directory.setCharactersSource(source || null);
      // Read at once, so the GM sees whether it works.
      return json({ source: source || null, party: await readParty({ directory, files: env.FILES }, caches.default) });
    }
    return fail(405, "Method not allowed.");
  }
  const figureMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/figure$/);
  if (figureMatch) {
    if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
    if (method !== "PUT") return fail(405, "Method not allowed.");
    const body = await readJson(request);
    const figure = body?.figure ?? null;
    if (figure !== null && (typeof figure !== "string" || !FIGURE_ICON.test(figure))) return fail(400, "That isn't one of the figures.");
    await env.DIRECTORY.getByName("main").setCharacterFigure(figureMatch[1], figure);
    return json({ ok: true });
  }
  const strMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/str-matched$/);
  if (strMatch) {
    if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
    if (method !== "PUT") return fail(405, "Method not allowed.");
    const body = await readJson(request);
    if (!isWeaponName(body?.weapon) || typeof body?.matched !== "boolean") return fail(400, "That isn't one of their weapons.");
    await env.DIRECTORY.getByName("main").setCharacterStrMatched(strMatch[1], body.weapon, body.matched);
    return json({ ok: true });
  }
  // Who plays whom (per-player sight sees through it): a player picks for their own browser, the
  // GM for anyone's, or for nobody. For anyone at one of the GM's tables: the room's id is the pass.
  const playerMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/player$/);
  if (playerMatch) {
    if (method !== "PUT") return fail(405, "Method not allowed.");
    const sheetId = playerMatch[1];
    const directory = env.DIRECTORY.getByName("main");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
    if (!known) return fail(404, "Not found.");
    const body = await readJson(request);
    if (typeof body?.playing !== "boolean") return fail(400, "Say whether they play this character.");
    const gm = await isGm(request, env);
    const userId = gm ? body.userId : request.headers.get("X-Tabletop-User");
    if (gm && userId === null && !body.playing) {
      await directory.clearCharacterPlayers(sheetId);
    } else {
      if (!isId(userId)) return fail(400, "That isn't one of the players.");
      if (body.playing) {
        await directory.setCharacterPlayer(userId, sheetId, cleanText(body.name, LIMITS.playerName) || "Player");
      } else if ((await directory.characterPlayers())[sheetId]?.some((p) => p.userId === userId)) {
        await directory.setCharacterPlayer(userId, null, "");
      }
    }
    // Who plays whom now, so the page shows it at once (reading the sheets again can take seconds).
    return json({ ok: true, players: await directory.characterPlayers() });
  }
  // A character's dice (shared/diceSets.ts): their player or the GM chooses, one character to a set.
  // For anyone at one of the GM's tables, as above.
  const diceMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/dice$/);
  if (diceMatch) {
    if (method !== "PUT") return fail(405, "Method not allowed.");
    const sheetId = diceMatch[1];
    const directory = env.DIRECTORY.getByName("main");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
    if (!known) return fail(404, "Not found.");
    const gm = await isGm(request, env);
    if (!gm && !(await playsCharacter(directory, sheetId, request.headers.get("X-Tabletop-User")))) {
      return fail(403, "Only their player or the GM chooses a character's dice.");
    }
    const body = await readJson(request);
    const dice = body?.dice ?? null;
    if (dice !== null && !isCharacterDice(dice)) return fail(400, isDiceSet(dice) ? "Those are the GM's own dice." : "That isn't one of the dice sets.");
    if (!(await directory.setCharacterDice(sheetId, dice === PLAIN_DICE ? null : dice))) return fail(409, "Another character has those dice.");
    // Everyone's dice now, so the page shows it at once.
    return json({ ok: true, dice: await directory.characterDice() });
  }
  // The villains' dice the GM picked for their own rolls (shared/diceSets.ts), for every room.
  if (pathname === "/api/gm-dice") {
    if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
    const directory = env.DIRECTORY.getByName("main");
    if (method === "GET") {
      const dice = await directory.gmDice();
      return json({ dice: isGmDice(dice) ? dice : GM_DICE });
    }
    if (method !== "PUT") return fail(405, "Method not allowed.");
    const dice = (await readJson(request))?.dice;
    if (!isGmDice(dice)) return fail(400, "That isn't one of the villains' dice.");
    await directory.setGmDice(dice);
    return json({ dice });
  }
  // What a character has prayed for today, and how many casts each has left: their player or the
  // GM chooses, and casting one uses one up. For anyone at one of the GM's tables, as above.
  const prayedMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/prayed$/);
  if (prayedMatch) {
    if (method !== "PUT") return fail(405, "Method not allowed.");
    const sheetId = prayedMatch[1];
    const directory = env.DIRECTORY.getByName("main");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
    if (!known) return fail(404, "Not found.");
    const theirs = await playsCharacter(directory, sheetId, request.headers.get("X-Tabletop-User"));
    if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can choose what they've prayed for.");
    const change = prayedChange(await readJson(request));
    if (!change) return fail(400, "That isn't one of their spells.");
    if ("newDay" in change) await directory.clearCharacterPrayed(sheetId);
    else await directory.setCharacterPrayed(sheetId, change.spell, change.left);
    return json({ ok: true, prayed: (await directory.characterPrayed())[sheetId] ?? {} });
  }
  // A spell cast from a character's card: its spell points come off their sheet (through the GM's
  // script). Their player or the GM, at one of the GM's tables, as above.
  // A prayed spell cast (their player or the GM, at one of the GM's tables): its Cast ticked on the sheet.
  const castMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/cast$/);
  if (castMatch) {
    if (method !== "POST") return fail(405, "Method not allowed.");
    const sheetId = castMatch[1];
    const directory = env.DIRECTORY.getByName("main");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
    if (!known) return fail(404, "Not found.");
    const theirs = await playsCharacter(directory, sheetId, request.headers.get("X-Tabletop-User"));
    if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can cast their spells.");
    const spell = cleanText((await readJson(request))?.spell, 80);
    if (!spell) return fail(400, "Which spell?");
    const source = await directory.charactersSource();
    if (!source) return fail(409, "The character sheets aren't set up.");
    const done = await castOnSheet(source, await directory.charactersKey(), sheetId, spell);
    await forgetParty({ directory }, caches.default);
    if ("error" in done) return fail(502, done.error);
    return json({ ok: true, prayed: done.prayed, cast: done.cast });
  }
  const spendMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/spend$/);
  if (spendMatch) {
    if (method !== "POST") return fail(405, "Method not allowed.");
    const sheetId = spendMatch[1];
    const directory = env.DIRECTORY.getByName("main");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
    if (!known) return fail(404, "Not found.");
    const theirs = await playsCharacter(directory, sheetId, request.headers.get("X-Tabletop-User"));
    if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can spend their spell points.");
    const spend = (await readJson(request))?.spend;
    if (typeof spend !== "number" || !Number.isInteger(spend) || spend < 1 || spend > MAX_SPEND) return fail(400, "That isn't a number of spell points.");
    const source = await directory.charactersSource();
    if (!source) return fail(409, "The character sheets aren't set up.");
    const done = await spendOnSheet(source, await directory.charactersKey(), sheetId, spend);
    if ("error" in done) return fail(502, done.error);
    // Every page's next reading reads the sheets again, so the new spell points show.
    await forgetParty({ directory }, caches.default);
    return json({ ok: true, sp: done.sp });
  }
  // A rest's spell points (their player or the GM, at one of the GM's tables): back on a character's
  // sheet, through the GM's script.
  const restMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/rest$/);
  if (restMatch) {
    if (method !== "POST") return fail(405, "Method not allowed.");
    const directory = env.DIRECTORY.getByName("main");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
    if (!known) return fail(404, "Not found.");
    const theirs = await playsCharacter(directory, restMatch[1], request.headers.get("X-Tabletop-User"));
    if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can give their spell points back.");
    const source = await directory.charactersSource();
    if (!source) return fail(409, "The character sheets aren't set up.");
    // How many come back: by the handbook's rule, from what the sheet says (the script's version 8 on).
    const kind = (await readJson(request))?.kind === "successive" ? "successive" : "long";
    const who = (await readParty({ directory, files: env.FILES }, caches.default)).characters.find((c) => c.id === restMatch[1]);
    const gain = who ? restGain(who, kind) : null;
    if (gain === null) return fail(409, "Their sheet doesn't say how spell points come back: the GM needs to update the sheets' script (Help › Set up the character sheets).");
    const done = await restOnSheet(source, await directory.charactersKey(), restMatch[1], fetch, gain);
    if ("error" in done) return fail(502, done.error);
    await forgetParty({ directory }, caches.default);
    if (theirs) await env.ROOMS.getByName(roomId).partyChanged().catch(() => undefined);
    return json({ ok: true, sp: done.sp });
  }
  // A long rest's HP (their player or the GM, at one of the GM's tables): what their sheet's own
  // "Long rest (8 hours)" says, added to their Current HP through the GM's script (version 11 on),
  // which gives it only at full body points, as the sheet is when it writes, and stops at Maximum
  // HP. With {undo: n}, the Undo: the n HP a long rest gave taken off again (fatigue only). A
  // player's own rest has every page in the room read the party again at once, so the GM doesn't
  // give it twice from a card a minute old.
  const longRestMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/long-rest$/);
  if (longRestMatch) {
    if (method !== "POST") return fail(405, "Method not allowed.");
    const sheetId = longRestMatch[1];
    const directory = env.DIRECTORY.getByName("main");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
    if (!known) return fail(404, "Not found.");
    const theirs = await playsCharacter(directory, sheetId, request.headers.get("X-Tabletop-User"));
    if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can take their long rest.");
    const source = await directory.charactersSource();
    if (!source) return fail(409, "The character sheets aren't set up.");
    const body = await readJson(request);
    const key = await directory.charactersKey();
    const undo = body && "undo" in body ? body.undo : undefined;
    if (undo !== undefined && (typeof undo !== "number" || !Number.isInteger(undo) || undo < 1 || undo > MAX_HEAL)) return fail(400, "That isn't a number of hit points.");
    const done = undo !== undefined ? await longRestBackOnSheet(source, key, sheetId, undo) : await longRestOnSheet(source, key, sheetId);
    if ("error" in done) return fail(502, done.error);
    // Every page's next reading reads the sheets again, as for spell points (a rest's spell points
    // may be on their way to the same sheet, so this reading isn't kept as fresh).
    await forgetParty({ directory }, caches.default);
    if (theirs) await env.ROOMS.getByName(roomId).partyChanged().catch(() => undefined);
    return json({ ok: true, hp: done.hp, was: done.was, ...("held" in done && done.held ? { held: true } : {}) });
  }
  // A combat rest from a character's card (their player or the GM, at one of the GM's tables): the
  // combat rest dice their sheet works out for their class are rolled here (or, with kind
  // "magical", a spellcaster's d3 + d(highest spell level) after magical damage, for a class that
  // gives the choice), the roll is added to their Current HP through the GM's script (which stops
  // at what fatigue gives back), and the roll and their HP now go into that room's chat as the
  // player who took it.
  const combatMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/combat-rest$/);
  if (combatMatch) {
    if (method !== "POST") return fail(405, "Method not allowed.");
    const sheetId = combatMatch[1];
    const directory = env.DIRECTORY.getByName("main");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
    if (!known) return fail(404, "Not found.");
    const userId = request.headers.get("X-Tabletop-User");
    if (!isId(userId)) return fail(400, "That isn't one of the players.");
    const theirs = await playsCharacter(directory, sheetId, userId);
    if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can take their combat rest.");
    const source = await directory.charactersSource();
    if (!source) return fail(409, "The character sheets aren't set up.");
    const who = (await readParty({ directory, files: env.FILES }, caches.default)).characters.find((c) => c.id === sheetId);
    if (!who) return fail(404, "They aren't in the party's character sheets.");
    const magical = (await readJson(request))?.kind === "magical";
    const dice = magical ? magicRestDice(who, highestLevel(castList(who))) : who.combatRest;
    if (!dice) {
      if (magical) return fail(409, `${characterLabel(who)} can't rest magical damage: their class doesn't give the choice, or they cast no spell above a cantrip.`);
      return fail(409, "Their sheet doesn't say their combat rest dice: the GM needs to update the sheets' script (Help › Set up the character sheets).");
    }
    const roll = rollDice(dice, secureRng);
    const done = await healOnSheet(source, await directory.charactersKey(), sheetId, Math.max(1, Math.min(MAX_HEAL, roll.total)));
    if ("error" in done) return fail(502, done.error);
    await keepHp({ directory }, caches.default, sheetId, done.hp);
    const name = characterLabel(who);
    const line = done.hp > done.was ? `${name}: +${done.hp - done.was} HP on their sheet (${done.was} → ${done.hp}).` : `${name}: no fatigue to get back, so their HP stays ${done.hp}.`;
    try {
      await env.ROOMS.getByName(roomId).combatRested(userId, roll, `${name}: combat rest${magical ? " (magical damage)" : ""}`, line, who.dice);
    } catch {
      // The sheet has it; the page that asked says so.
    }
    return json({ ok: true, hp: done.hp, was: done.was, total: roll.total });
  }
  const pictureMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/picture$/);
  if (pictureMatch) {
    const key = pictureKey(pictureMatch[1]);
    const directory = env.DIRECTORY.getByName("main");
    if (method === "GET") {
      // For anyone at one of the GM's tables: the room's id is the pass, as for voice chat.
      const roomId = url.searchParams.get("room") ?? "";
      const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
      if (!known) return fail(404, "Not found.");
      const obj = await env.FILES.get(key);
      if (!obj) return fail(404, "No picture.");
      return new Response(obj.body, {
        headers: {
          "Content-Type": obj.httpMetadata?.contentType ?? "application/octet-stream",
          "Cache-Control": "private, max-age=60",
          ETag: obj.httpEtag,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "Strict-Transport-Security": HSTS,
        },
      });
    }
    if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
    if (method === "PUT") {
      const declared = Number(request.headers.get("Content-Length") ?? "0");
      if (declared > MAX_PICTURE_BYTES) return fail(413, `Pictures must be under ${MAX_PICTURE_BYTES / 1024 / 1024} MB.`);
      const body = await request.arrayBuffer();
      if (body.byteLength === 0) return fail(400, "The picture was empty.");
      if (body.byteLength > MAX_PICTURE_BYTES) return fail(413, `Pictures must be under ${MAX_PICTURE_BYTES / 1024 / 1024} MB.`);
      const type = uploadType("token", new Uint8Array(body, 0, Math.min(64, body.byteLength)));
      if ("refusal" in type) return fail(415, type.refusal);
      await env.FILES.put(key, body, { httpMetadata: { contentType: type.mime } });
      await forgetParty({ directory }, caches.default);
      return json({ ok: true });
    }
    if (method === "DELETE") {
      await env.FILES.delete(key);
      await forgetParty({ directory }, caches.default);
      return json({ ok: true });
    }
    return fail(405, "Method not allowed.");
  }

  // A character's poses (shared/characters.ts): pictures their own player or the GM adds, kept for every room.
  const posesMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/poses(?:\/([A-Za-z0-9]{8})(\/model)?)?$/);
  if (posesMatch) {
    const [, sheetId, poseId, modelPath] = posesMatch;
    const directory = env.DIRECTORY.getByName("main");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
    // Their tokens in every room take the picture they show now (a new picture for their pose, or a
    // pose taken away), and every room's pages read the party again, for the buttons on cards.
    const tell = async () => {
      await forgetParty({ directory }, caches.default);
      await followEverywhere(env, sheetId);
    };
    // A pose's 3D model (shared/glb.ts), for anyone at one of the GM's tables, as its picture is. Its
    // address names its version (?v=), so a page keeps it for good and fetches a new one only when
    // it's replaced: each device downloads a model once.
    if (method === "GET" && poseId && modelPath) {
      if (!known) return fail(404, "Not found.");
      const obj = await env.FILES.get(poseModelKey(sheetId, poseId));
      if (!obj) return fail(404, "No model.");
      const version = obj.httpEtag.replace(/"/g, "").slice(0, 40);
      return new Response(obj.body, {
        headers: {
          "Content-Type": "model/gltf-binary",
          "Cache-Control": url.searchParams.get("v") === version ? "private, max-age=31536000, immutable" : "private, max-age=60",
          ETag: obj.httpEtag,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "Strict-Transport-Security": HSTS,
        },
      });
    }
    if (method === "GET" && poseId) {
      // For anyone at one of the GM's tables: the room's id is the pass, as for their picture.
      if (!known) return fail(404, "Not found.");
      const obj = await env.FILES.get(poseKey(sheetId, poseId));
      if (!obj) return fail(404, "No picture.");
      return new Response(obj.body, {
        headers: {
          "Content-Type": obj.httpMetadata?.contentType ?? "application/octet-stream",
          "Cache-Control": "private, max-age=60",
          ETag: obj.httpEtag,
          "X-Content-Type-Options": "nosniff",
          "Content-Security-Policy": "default-src 'none'; sandbox",
          "Strict-Transport-Security": HSTS,
        },
      });
    }
    // Their own player or the GM adds and changes a character's poses, at one of the GM's tables; the
    // GM for anyone, played or not. Not another player.
    if (!known) return fail(404, "Not found.");
    const theirs = await playsCharacter(directory, sheetId, request.headers.get("X-Tabletop-User"));
    if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can add or change a character's poses.");
    if (poseId && modelPath) {
      // Their tokens keep their picture (the model stands in its place in 3D), so none is swapped:
      // every room's pages read the party again, and their 3D views take the model from there.
      const told = async () => {
        await forgetParty({ directory }, caches.default);
        const rooms = await directory.listRooms();
        await Promise.all(rooms.map((r) => env.ROOMS.getByName(r.id).partyChanged().catch(() => undefined)));
      };
      if (method === "PUT") {
        const declared = Number(request.headers.get("Content-Length") ?? "0");
        if (declared > MODEL_MAX_BYTES) return fail(413, "A model can be 2 MB at most.");
        const body = new Uint8Array(await request.arrayBuffer());
        const info = checkModel(body);
        if ("refusal" in info) return fail(body.byteLength > MODEL_MAX_BYTES ? 413 : 415, info.refusal);
        if (!((await directory.characterPoses())[sheetId] ?? []).some((p) => p.id === poseId)) return fail(404, "They haven't got that pose.");
        const put = await env.FILES.put(poseModelKey(sheetId, poseId), body, { httpMetadata: { contentType: "model/gltf-binary" } });
        const version = (put?.httpEtag ?? randomId(12)).replace(/"/g, "").slice(0, 40);
        if (!(await directory.setCharacterPoseModel(sheetId, poseId, { version, height: info.height }))) {
          // Taken away meanwhile.
          await env.FILES.delete(poseModelKey(sheetId, poseId));
          return fail(404, "They haven't got that pose.");
        }
        await told();
        return json({ ok: true, poses: (await directory.characterPoses())[sheetId] ?? [] });
      }
      if (method === "DELETE") {
        await directory.setCharacterPoseModel(sheetId, poseId, null);
        await env.FILES.delete(poseModelKey(sheetId, poseId));
        await told();
        return json({ ok: true, poses: (await directory.characterPoses())[sheetId] ?? [] });
      }
      return fail(405, "Method not allowed.");
    }
    // A new pose (POST, its name in ?name=, and ?size=2 for a mount), or a new picture for one (PUT
    // with a picture): the picture is the body.
    if ((method === "POST" && !poseId) || (method === "PUT" && poseId && !(request.headers.get("Content-Type") ?? "").startsWith("application/json"))) {
      const id = poseId ?? randomId(8);
      const had = (await directory.characterPoses())[sheetId] ?? [];
      const old = had.find((p) => p.id === id);
      if (poseId && !old) return fail(404, "They haven't got that pose.");
      if (!old && had.length >= MAX_POSES) return fail(409, `A character can have ${MAX_POSES} poses at most.`);
      const name = old?.name ?? cleanPoseName(url.searchParams.get("name"));
      if (!name) return fail(400, "Give the pose a name.");
      const askedSize = url.searchParams.get("size");
      const size = old ? null : askedSize === null ? 1 : cleanPoseSize(askedSize);
      if (!old && size === null) return fail(400, "A pose is 1 square or 2 (a mount).");
      const declared = Number(request.headers.get("Content-Length") ?? "0");
      if (declared > MAX_PICTURE_BYTES) return fail(413, `Pictures must be under ${MAX_PICTURE_BYTES / 1024 / 1024} MB.`);
      const body = await request.arrayBuffer();
      if (body.byteLength === 0) return fail(400, "The picture was empty.");
      if (body.byteLength > MAX_PICTURE_BYTES) return fail(413, `Pictures must be under ${MAX_PICTURE_BYTES / 1024 / 1024} MB.`);
      const type = uploadType("token", new Uint8Array(body, 0, Math.min(64, body.byteLength)));
      if ("refusal" in type) return fail(415, type.refusal);
      const put = await env.FILES.put(poseKey(sheetId, id), body, { httpMetadata: { contentType: type.mime } });
      const version = (put?.httpEtag ?? randomId(12)).replace(/"/g, "").slice(0, 40);
      if (!(await directory.putCharacterPose(sheetId, id, name, version, Date.now(), size ?? 1))) {
        await env.FILES.delete(poseKey(sheetId, id));
        return fail(409, `A character can have ${MAX_POSES} poses at most.`);
      }
      await tell();
      return json({ ok: true, id, poses: (await directory.characterPoses())[sheetId] ?? [] });
    }
    if (method === "PUT" && poseId) {
      // Its name, its size (1 square, or 2 for a mount), or both.
      const body = await readJson(request);
      const name = body?.name === undefined ? undefined : cleanPoseName(body.name);
      if (name === null) return fail(400, "Give the pose a name.");
      const size = body?.size === undefined ? undefined : cleanPoseSize(body.size);
      if (size === null) return fail(400, "A pose is 1 square or 2 (a mount).");
      if (name === undefined && size === undefined) return fail(400, "Give the pose a name.");
      if (!(await directory.characterPoses())[sheetId]?.some((p) => p.id === poseId)) return fail(404, "They haven't got that pose.");
      if (name !== undefined) await directory.renameCharacterPose(sheetId, poseId, name);
      if (size !== undefined) await directory.setCharacterPoseSize(sheetId, poseId, size);
      await tell();
      return json({ ok: true, poses: (await directory.characterPoses())[sheetId] ?? [] });
    }
    if (method === "DELETE" && poseId) {
      await directory.removeCharacterPose(sheetId, poseId);
      await env.FILES.delete([poseKey(sheetId, poseId), poseModelKey(sheetId, poseId)]);
      await tell();
      return json({ ok: true, poses: (await directory.characterPoses())[sheetId] ?? [] });
    }
    return fail(405, "Method not allowed.");
  }
  // The pose a character is in, in every room (null: their usual picture): their own player or the
  // GM chooses, at one of the GM's tables. Whoever picks last, it's theirs.
  const poseMatch = pathname.match(/^\/api\/characters\/([A-Za-z0-9_-]{20,80})\/pose$/);
  if (poseMatch) {
    if (method !== "PUT") return fail(405, "Method not allowed.");
    const sheetId = poseMatch[1];
    const directory = env.DIRECTORY.getByName("main");
    const roomId = url.searchParams.get("room") ?? "";
    const known = new RegExp(`^${ROOM_ID}$`).test(roomId) && (await directory.listRooms()).some((r) => r.id === roomId);
    if (!known) return fail(404, "Not found.");
    const theirs = await playsCharacter(directory, sheetId, request.headers.get("X-Tabletop-User"));
    if (!theirs && !(await isGm(request, env))) return fail(403, "Only their player or the GM can choose a character's pose.");
    const body = await readJson(request);
    const pose = body?.pose ?? null;
    if (pose !== null && (typeof pose !== "string" || !POSE_ID.test(pose))) return fail(400, "That isn't one of their poses.");
    if (!(await directory.setCharacterPose(sheetId, pose))) return fail(404, "They haven't got that pose.");
    // Their tokens in every room take the pose, then every room's pages read the party again.
    await followEverywhere(env, sheetId);
    return json({ ok: true, pose });
  }

  // Anything that isn't shaped like one of our room ids is turned away here,
  // before a Durable Object is ever involved.
  const roomMatch = pathname.match(new RegExp(`^/api/rooms/(${ROOM_ID})(/[a-z]+)?$`));
  if (pathname.startsWith("/api/rooms/") && !roomMatch) return fail(404, "Room not found.");
  if (roomMatch) {
    const roomId = roomMatch[1];
    const sub = roomMatch[2] ?? "";
    const stub = env.ROOMS.getByName(roomId);

    if (sub === "" && method === "DELETE") {
      if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
      await stub.destroy(roomId);
      await env.DIRECTORY.getByName("main").removeRoom(roomId);
      // Its people are taken off the table's voice chat too.
      await env.VOICE.getByName("table").roomDeleted(roomId);
      return json({ deleted: roomId });
    }

    if (sub === "/ws" && method === "GET") {
      if (request.headers.get("Upgrade")?.toLowerCase() !== "websocket") {
        return fail(426, "Expected a WebSocket upgrade.");
      }
      // A table display joins as a display even in the GM's own browser: it only ever
      // gets what players see.
      const key = url.searchParams.get("display");
      if (key !== null && !(await displayKeyValid(env, roomId, key))) {
        return fail(403, "That display link isn't valid.");
      }
      const role: Role = key === null && (await isGm(request, env)) ? "gm" : "player";
      const headers = new Headers(request.headers);
      // Always overwritten here, so a browser can't claim to be the GM, or a display, by sending them.
      headers.set("X-Tabletop-Role", role);
      headers.delete("X-Tabletop-Display");
      if (key !== null) headers.set("X-Tabletop-Display", "1");
      return stub.fetch(new Request(request, { headers }));
    }

    // The party, read from their character sheets, for anyone at this table (characters.ts).
    // The campaign's calendar, for anyone at this table (calendarRoutes.ts).
    if (sub === "/calendar" && method === "GET") return roomCalendar(request, env, roomId);
    if (sub === "/log" && method === "POST") return roomCalendarLog(request, env, roomId);

    if (sub === "/characters" && method === "GET") {
      const directory = env.DIRECTORY.getByName("main");
      if (!(await directory.listRooms()).some((r) => r.id === roomId)) return fail(404, "Room not found.");
      return json(await readParty({ directory, files: env.FILES }, caches.default), 200, { "Cache-Control": "no-store" });
    }

    if (sub === "/display" && method === "GET") {
      // With a key: is this display link good? (Asked by the display page, before it connects.)
      const key = url.searchParams.get("key");
      if (key !== null) return json({ valid: await displayKeyValid(env, roomId, key) });
      if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
      return json({ key: await displayKey(env, roomId) });
    }

    if (sub === "/assets" && method === "POST") {
      const kind = uploadKind(url.searchParams.get("kind"));
      if (!kind) return fail(400, "Unknown image kind.");
      const role: Role = (await isGm(request, env)) ? "gm" : "player";
      const uid = request.headers.get("X-Tabletop-User");
      // The GM's images belong to the GM role, never to a browser id a player could copy.
      const owner = role === "gm" ? GM_OWNER : isId(uid) ? uid : "unknown";
      // A first check before reading the body (the size is checked once it's known).
      const early = await stub.uploadRefusal(role, kind, owner, 0);
      if (early) return fail(403, early);
      const declared = Number(request.headers.get("Content-Length") ?? "0");
      const limit = MAX_UPLOAD_BYTES[kind];
      if (declared > limit) return fail(413, `Images must be under ${limit / 1024 / 1024} MB.`);
      const body = await request.arrayBuffer();
      if (body.byteLength === 0) return fail(400, "The upload was empty.");
      if (body.byteLength > limit) return fail(413, `Images must be under ${limit / 1024 / 1024} MB.`);
      // Dungeondraft data (a sidecar in its PNG box) only as a PNG.
      const type = uploadType(kind, new Uint8Array(body, 0, Math.min(32, body.byteLength)));
      if ("refusal" in type) return fail(415, type.refusal);
      const { mime } = type;
      const width = Number(url.searchParams.get("w"));
      const height = Number(url.searchParams.get("h"));
      if (!(width >= 1 && width <= 30000 && height >= 1 && height <= 30000)) {
        return fail(400, "Missing or impossible image dimensions.");
      }
      const refusal = await stub.uploadRefusal(role, kind, owner, body.byteLength);
      if (refusal) return fail(403, refusal);
      const assetId = randomId(16);
      const key = fileKey(roomId, assetId);
      await env.FILES.put(key, body, {
        httpMetadata: { contentType: mime, cacheControl: "public, max-age=31536000, immutable" },
      });
      const asset: Asset = {
        id: assetId,
        name: cleanText(url.searchParams.get("name"), LIMITS.name) || "Image",
        kind,
        width: Math.round(width),
        height: Math.round(height),
        mime,
        bytes: body.byteLength,
        owner,
        createdAt: Date.now(),
      };
      try {
        await stub.addAsset(asset, role);
      } catch (err) {
        // The room went away or filled up mid-upload: don't leave the file behind.
        await env.FILES.delete(key).catch(() => undefined);
        return fail(409, err instanceof Error ? err.message : "The upload couldn't be saved.");
      }
      return json(asset, 201);
    }

    return fail(404, "Not found.");
  }

  const fileMatch = pathname.match(new RegExp(`^/api/files/(${ROOM_ID})/([A-Za-z0-9]{1,64})$`));
  // A big map's smaller copy (shared/mapSmall.ts): the same address with ?small=1.
  const small = !!fileMatch && url.searchParams.get("small") === "1";
  if (fileMatch && small && method === "PUT") {
    // Made by a GM's page from the map itself, once, and kept for good under the map's name.
    if (!(await isGm(request, env))) return fail(401, "Sign in as the GM first.");
    const [, roomId, assetId] = fileMatch;
    if (!(await env.FILES.head(fileKey(roomId, assetId)))) return fail(404, "Not found.");
    if (await env.FILES.head(smallFileKey(roomId, assetId))) return json({ small: true });
    if (Number(request.headers.get("Content-Length") ?? "0") > SMALL_MAX_BYTES) return fail(413, "A map's smaller copy must be under 4 MB.");
    const body = await request.arrayBuffer();
    if (body.byteLength === 0) return fail(400, "The upload was empty.");
    if (body.byteLength > SMALL_MAX_BYTES) return fail(413, "A map's smaller copy must be under 4 MB.");
    const start = new Uint8Array(body, 0, Math.min(SIZE_BYTES, body.byteLength));
    const mime = smallMime(start);
    if (!mime) return fail(415, "A map's smaller copy is a WebP or a JPEG.");
    const size = imageSize(start);
    if (!size || Math.max(size.width, size.height) > SMALL_SIDE) return fail(400, "That isn't a smaller copy: it's too big, or its size can't be read.");
    await env.FILES.put(smallFileKey(roomId, assetId), body, { httpMetadata: { contentType: mime, cacheControl: "public, max-age=31536000, immutable" } });
    return json({ small: true }, 201);
  }
  if (fileMatch && (method === "GET" || method === "HEAD")) {
    const obj = await env.FILES.get(small ? smallFileKey(fileMatch[1], fileMatch[2]) : fileKey(fileMatch[1], fileMatch[2]), { onlyIf: request.headers });
    if (!obj) return fail(404, "Not found.");
    const headers = new Headers();
    obj.writeHttpMetadata(headers);
    headers.set("ETag", obj.httpEtag);
    headers.set("Cache-Control", "public, max-age=31536000, immutable");
    headers.set("X-Content-Type-Options", "nosniff");
    headers.set("Content-Security-Policy", "default-src 'none'; sandbox");
    headers.set("Strict-Transport-Security", HSTS);
    if (!("body" in obj) || !obj.body) return new Response(null, { status: 304, headers });
    return new Response(method === "HEAD" ? null : obj.body, { headers });
  }

  return fail(404, "Not found.");
}
