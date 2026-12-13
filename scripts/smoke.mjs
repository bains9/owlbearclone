// End-to-end check of the API and the room protocol against a running server.
//
//   node scripts/smoke.mjs                         (local dev server on :5230, password from .dev.vars)
//   BASE=https://table.example.com GM_PASSWORD=... node scripts/smoke.mjs
//   GOOGLE=1 node scripts/smoke.mjs                (local only: also checks Google sign-in,
//                                                   standing in for Google on port 5239)
//
// It signs in as the GM, creates a throwaway room, connects a GM and two players
// over WebSockets, exercises permissions, hidden tokens, dice, uploads, scene
// switching and voice chat's signalling, then deletes the room again.

import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { createServer } from "node:http";

const BASE = process.env.BASE ?? "http://localhost:5230";
const WS_BASE = BASE.replace(/^http/, "ws");
let password = process.env.GM_PASSWORD;
if (!password) {
  const vars = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8");
  password = /^GM_PASSWORD=(.*)$/m.exec(vars)?.[1]?.trim();
}
if (!password) throw new Error("No GM password: set GM_PASSWORD or create .dev.vars");

let failures = 0;
function check(cond, label) {
  if (cond) console.log(`  ok    ${label}`);
  else {
    failures++;
    console.log(`  FAIL  ${label}`);
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const rid = () => Math.random().toString(36).slice(2, 12);

/**
 * v: the protocol version the pretend browser speaks (left out: the oldest, which can't draw
 * built maps). b: the build of its code (left out: code from before builds were compared).
 */
function connect(roomId, { cookie, uid, name, sid, display, v, b }) {
  const url = `${WS_BASE}/api/rooms/${roomId}/ws?uid=${uid}&name=${encodeURIComponent(name)}&color=%234f9dde${sid ? `&sid=${sid}` : ""}${display !== undefined ? `&display=${encodeURIComponent(display)}` : ""}${v ? `&v=${v}` : ""}${b ? `&b=${b}` : ""}`;
  return wrap(new WebSocket(url, cookie ? { headers: { Cookie: cookie } } : undefined));
}

/** A pretend tab: keeps what it is sent, with helpers to send and wait. */
function wrap(ws) {
  const c = { ws, msgs: [], closeCode: null, seq: 0 };
  ws.onmessage = (e) => {
    if (e.data === "pong") return;
    c.msgs.push(JSON.parse(e.data));
  };
  ws.onclose = (e) => {
    c.closeCode = e.code;
  };
  c.send = (m) => ws.send(JSON.stringify(m));
  c.items = (ops) => c.send({ t: "items", seq: ++c.seq, ...ops });
  c.waitFor = async (pred, ms = 3000) => {
    const start = Date.now();
    while (Date.now() - start < ms) {
      const found = c.msgs.find(pred);
      if (found) return found;
      await sleep(20);
    }
    return null;
  };
  c.clear = () => {
    c.msgs.length = 0;
  };
  return c;
}

/** A pretend tab on the table's voice chat, let in with a room id. */
function voiceConnect(roomId, { cookie, uid, name, headers }) {
  const url = `${WS_BASE}/api/voice/ws?room=${roomId}&uid=${uid}&name=${encodeURIComponent(name)}&color=%234f9dde&sid=${rid()}0000`;
  const all = { ...(headers ?? {}), ...(cookie ? { Cookie: cookie } : {}) };
  return wrap(new WebSocket(url, Object.keys(all).length ? { headers: all } : undefined));
}

const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

/**
 * Google sign-in, end to end, against a local server whose .dev.vars points
 * GOOGLE_TOKEN_URL at the stand-in for Google's token endpoint started here.
 */
async function googleChecks() {
  const vars = readFileSync(new URL("../.dev.vars", import.meta.url), "utf8");
  const value = (k) => new RegExp(`^${k}=(.*)$`, "m").exec(vars)?.[1]?.trim();
  const clientId = value("GOOGLE_CLIENT_ID");
  const clientSecret = value("GOOGLE_CLIENT_SECRET");
  const gmEmail = (value("GM_EMAILS") ?? "").split(/[\s,;]+/)[0];
  if (!clientId || !clientSecret || !gmEmail) throw new Error("GOOGLE=1 needs the Google values in .dev.vars");

  // What the stand-in answers the next code exchange with, and what it was sent.
  let nextClaims = null;
  let lastForm = null;
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString("base64url");
  const server = createServer((req, res) => {
    let body = "";
    req.on("data", (c) => (body += c));
    req.on("end", () => {
      lastForm = new URLSearchParams(body);
      res.writeHead(nextClaims ? 200 : 400, { "Content-Type": "application/json" });
      res.end(
        JSON.stringify(
          nextClaims ? { id_token: `${b64({ alg: "RS256" })}.${b64(nextClaims)}.signature`, access_token: "x" } : { error: "invalid_grant" },
        ),
      );
    });
  });
  await new Promise((resolve) => server.listen(5239, "127.0.0.1", resolve));
  try {
    let r = await fetch(`${BASE}/api/me`);
    check((await r.json()).google === true, "Google sign-in is offered when it's set up");

    const start = async () => {
      const res = await fetch(`${BASE}/api/auth/google`, { redirect: "manual" });
      const loc = new URL(res.headers.get("location"));
      const cookie = (res.headers.get("set-cookie") ?? "").split(";")[0];
      const claims = (email, extra = {}) => ({
        iss: "https://accounts.google.com",
        aud: clientId,
        exp: Math.floor(Date.now() / 1000) + 300,
        email,
        email_verified: true,
        nonce: loc.searchParams.get("nonce"),
        ...extra,
      });
      return { res, loc, cookie, state: loc.searchParams.get("state"), claims };
    };
    const callback = (state, cookie, extra = "") =>
      fetch(`${BASE}/api/auth/google/callback?code=abc&state=${state}${extra}`, {
        redirect: "manual",
        headers: cookie ? { Cookie: cookie } : {},
      });
    const session = (res) => (res.headers.get("set-cookie") ?? "").match(/tt_gm=[^;]+/)?.[0];

    let s = await start();
    const p = s.loc.searchParams;
    check(
      s.res.status === 303 &&
        s.loc.host === "accounts.google.com" &&
        p.get("client_id") === clientId &&
        p.get("redirect_uri") === `${BASE}/api/auth/google/callback` &&
        p.get("code_challenge_method") === "S256" &&
        p.get("scope") === "openid email" &&
        s.cookie.startsWith("tt_oauth=") &&
        /HttpOnly/i.test(s.res.headers.get("set-cookie") ?? ""),
      "sign-in sends the browser to Google with a state, a nonce and a PKCE challenge",
    );

    nextClaims = s.claims(gmEmail.toUpperCase());
    r = await callback(s.state, s.cookie);
    const gmCookie = session(r);
    check(r.status === 303 && r.headers.get("location") === "/" && gmCookie?.startsWith("tt_gm=g1."), "an allowed Google account becomes the GM");
    check(
      lastForm?.get("client_secret") === clientSecret &&
        lastForm.get("grant_type") === "authorization_code" &&
        createHash("sha256").update(lastForm.get("code_verifier") ?? "").digest("base64url") === p.get("code_challenge"),
      "the code is traded with the client secret and the PKCE verifier",
    );
    r = await fetch(`${BASE}/api/me`, { headers: { Cookie: gmCookie } });
    check((await r.json()).gm === true, "the Google session makes you the GM");
    r = await fetch(`${BASE}/api/rooms`, { headers: { Cookie: gmCookie } });
    check(r.ok, "and lets you list rooms");
    const [, exp, who, sig] = gmCookie.split(".");
    const forged = `tt_gm=g1.${Number(exp) + 1}.${who}.${sig}`;
    r = await fetch(`${BASE}/api/me`, { headers: { Cookie: forged } });
    check((await r.json()).gm === false, "a Google session with its expiry changed is refused");

    const refused = async (label, reason, setup) => {
      const t = await start();
      const res = await setup(t);
      check(res.status === 303 && res.headers.get("location") === `/?signin=${reason}` && !session(res), label);
    };
    await refused("an account that isn't on the GM list is refused", "denied", (t) => {
      nextClaims = t.claims("stranger@example.test");
      return callback(t.state, t.cookie);
    });
    await refused("a callback with the wrong state is refused", "expired", (t) => {
      nextClaims = t.claims(gmEmail);
      return callback("not-the-state", t.cookie);
    });
    await refused("a callback without the browser's state cookie is refused", "expired", (t) => {
      nextClaims = t.claims(gmEmail);
      return callback(t.state, null);
    });
    await refused("a token with the wrong nonce is refused", "failed", (t) => {
      nextClaims = t.claims(gmEmail, { nonce: "something-else" });
      return callback(t.state, t.cookie);
    });
    await refused("a token for another app is refused", "failed", (t) => {
      nextClaims = t.claims(gmEmail, { aud: "someone-elses-client" });
      return callback(t.state, t.cookie);
    });
    await refused("an unverified email is refused", "unverified", (t) => {
      nextClaims = t.claims(gmEmail, { email_verified: false });
      return callback(t.state, t.cookie);
    });
    await refused("a failed code exchange is refused", "failed", (t) => {
      nextClaims = null;
      return callback(t.state, t.cookie);
    });
    await refused("cancelling at Google comes back as cancelled", "cancelled", (t) => callback(t.state, t.cookie, "&error=access_denied"));
  } finally {
    server.close();
  }
}

/**
 * A missing built file is a 404 that isn't stored, never the page (index.html) cached for a year
 * as immutable: a tab from before a deploy asking for one of its old chunks gets a clean failure,
 * and a rollback that brings the file back isn't stuck behind cached HTML. Room links and the
 * guide still get the page, and the server says which build it runs, so such a tab can tell it
 * was updated.
 */
async function staticChecks() {
  let r = await fetch(`${BASE}/assets/smoke-missing-${rid()}.js`);
  const missingType = r.headers.get("content-type") ?? "";
  const missingCache = r.headers.get("cache-control") ?? "";
  await r.text();
  check(
    r.status === 404 && !missingType.includes("text/html") && !/immutable|max-age=[1-9]/.test(missingCache),
    `a missing /assets/ file is a 404 that isn't cached (got ${r.status}, ${missingType}, "${missingCache}")`,
  );
  for (const path of [`/r/${"a".repeat(12)}`, "/guide"]) {
    r = await fetch(`${BASE}${path}`);
    const type = r.headers.get("content-type") ?? "";
    const page = await r.text();
    check(r.ok && type.includes("text/html") && page.includes('id="app"'), `${path} still gets the page`);
  }
  // A page whose files have gone asks which Tabletop the server runs (src/client/updated.ts).
  r = await fetch(`${BASE}/api/build`);
  const build = r.ok ? (await r.json()).build : null;
  check(typeof build === "string" && build.length > 0 && r.headers.get("cache-control") === "no-store", "the server says which build it runs, uncached");
  // The page's own bundle (built files only: the dev server serves the source instead).
  const page = await (await fetch(`${BASE}/`)).text();
  const bundle = /src="(\/assets\/[^"]+\.js)"/.exec(page)?.[1];
  if (!bundle) {
    console.log("  skip  the page's bundle: this server doesn't serve built files");
    return;
  }
  r = await fetch(`${BASE}${bundle}`);
  const type = r.headers.get("content-type") ?? "";
  await r.text();
  check(r.ok && type.includes("javascript") && /immutable/.test(r.headers.get("cache-control") ?? ""), "the page's bundle is served and cached as immutable");
}

/**
 * What the party, and with per-player sight each character, has explored (shared/explore.ts), and
 * who plays whom: in a room of its own, deleted again at the end.
 */
async function exploreChecks(cookie) {
  let r = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { Cookie: cookie }, body: JSON.stringify({ name: "Smoke explore room" }) });
  const room = await r.json();
  const aliceUid = "alice" + rid();
  const gm = connect(room.id, { cookie, uid: "gmuser" + rid(), name: "The GM" });
  const alice = connect(room.id, { uid: aliceUid, name: "Alice" });
  const hello = await gm.waitFor((m) => m.t === "hello");
  await alice.waitFor((m) => m.t === "hello");
  const scene = hello.scenes[0];
  // The scene's explore grid, as exploreGrid makes it: half squares over the scene.
  const cell = scene.grid.size / 2;
  const key = `${Math.ceil(scene.width / cell)}x${Math.ceil(scene.height / cell)}@0,0/${Math.round(cell * 100) / 100}`;
  const A = "1SmokeSheetAAAAAAAAAAAAAAAAAAAAAA", B = "1SmokeSheetBBBBBBBBBBBBBBBBBBBBBB", NOBODY = "1SmokeSheetCCCCCCCCCCCCCCCCCCCCCC";
  const vision = { on: true, daylight: true, partyLight: 4, sightRange: 12, walls: [], doors: [], lights: [] };
  gm.send({ t: "scene.upsert", seq: ++gm.seq, scene: { id: scene.id, vision } });
  const base = { sceneId: scene.id, kind: "token", z: 0, size: 1, rotation: 0, assetId: null, color: "#e4572e", label: "", hidden: false, locked: false, rings: [] };
  gm.items({ upsert: [{ ...base, id: "pcA" + rid(), x: 35, y: 35, character: A }, { ...base, id: "pcB" + rid(), x: 105, y: 35, character: B }, { ...base, id: "orc" + rid(), x: 175, y: 35 }] });
  await alice.waitFor((m) => m.t === "items" && m.upsert?.length === 3);

  // The party seeing together: what it explores is the party's, and every character's on the scene.
  gm.clear();
  alice.send({ t: "explore", seq: ++alice.seq, sceneId: scene.id, key, cells: [1, 2, 3] });
  await gm.waitFor((m) => m.t === "explore" && m.who === B);
  await sleep(150);
  const got = (who) => gm.msgs.filter((m) => m.t === "explore" && (m.who ?? "") === who).flatMap((m) => m.cells ?? []);
  check(got("").join() === "1,2,3" && got(A).join() === "1,2,3" && got(B).join() === "1,2,3", "the party's exploring is kept for the party and every character on the scene");

  // Per-player sight: a character's exploring is theirs and the party's, and no one else's.
  gm.send({ t: "scene.upsert", seq: ++gm.seq, scene: { id: scene.id, vision: { ...vision, perPlayer: true } } });
  await alice.waitFor((m) => m.t === "scene" && m.scene?.vision?.perPlayer === true);
  gm.clear();
  alice.send({ t: "explore", seq: ++alice.seq, sceneId: scene.id, key, cells: [4, 5], who: A });
  alice.send({ t: "explore", seq: ++alice.seq, sceneId: scene.id, key, cells: [6], who: NOBODY });
  alice.send({ t: "explore", seq: ++alice.seq, sceneId: scene.id, key, cells: [7], who: "../../x" });
  alice.send({ t: "explore", seq: ++alice.seq, sceneId: scene.id, key, cells: [8] });
  await gm.waitFor((m) => m.t === "explore" && m.cells?.includes(8));
  await sleep(150);
  check(got(A).join() === "4,5" && got("").join() === "4,5,8" && got(B).join() === "", "with per-player sight, a character's exploring is theirs and the party's only");
  check(!gm.msgs.some((m) => m.t === "explore" && (m.cells?.includes(6) || m.cells?.includes(7))), "a character not on the scene, or not a sheet, keeps no map");

  // At night: which explored cells were seen in colour (the rest only by nightvision, shown grey).
  gm.clear();
  alice.send({ t: "explore", seq: ++alice.seq, sceneId: scene.id, key, cells: [20, 21], lit: [21] });
  const litMsg = await gm.waitFor((m) => m.t === "explore" && m.cells?.includes(20));
  check(litMsg?.lit?.join() === "21", "what was seen in colour comes with what was explored");
  alice.send({ t: "explore", seq: ++alice.seq, sceneId: scene.id, key, cells: [], lit: [20] });
  const nowLit = await gm.waitFor((m) => m.t === "explore" && m.lit?.includes(20));
  check(Boolean(nowLit) && nowLit.cells.length === 0, "a place seen only by nightvision is put in colour when a light reaches it");

  // Kept: a tab joining later gets every map of the scene.
  const late = connect(room.id, { uid: "late" + rid(), name: "Late" });
  const lateHello = await late.waitFor((m) => m.t === "hello");
  check(
    Object.keys(lateHello?.explored ?? {}).sort().join() === [scene.id, `${scene.id}/${A}`, `${scene.id}/${B}`].sort().join(),
    "hello brings the party's map and each character's",
  );
  check(typeof lateHello?.explored?.[scene.id]?.lit === "string" && lateHello.explored[`${scene.id}/${B}`].lit === undefined, "and which places were seen in colour, where it's kept");
  late.ws.close();

  // Only the GM forgets, and then every map of the scene goes.
  alice.clear();
  alice.send({ t: "explore.reset", seq: ++alice.seq, sceneId: scene.id });
  await sleep(300);
  check(!alice.msgs.some((m) => m.t === "explore" && m.reset), "a player can't forget what's explored");
  gm.send({ t: "explore.reset", seq: ++gm.seq, sceneId: scene.id });
  check(Boolean(await alice.waitFor((m) => m.t === "explore" && m.reset)), "the GM's forgetting reaches everyone");
  const after = connect(room.id, { uid: "after" + rid(), name: "After" });
  const afterHello = await after.waitFor((m) => m.t === "hello");
  check(afterHello && Object.keys(afterHello.explored ?? {}).length === 0, "and every map of the scene is gone");
  after.ws.close();

  // Who plays whom: a player picks for their own browser, with the room's id as the pass.
  const pick = (body, headers = {}, roomId = room.id) =>
    fetch(`${BASE}/api/characters/${A}/player?room=${roomId}`, { method: "PUT", headers: { "Content-Type": "application/json", ...headers }, body: JSON.stringify(body) });
  r = await pick({ playing: true, name: "Alice" }, { "X-Tabletop-User": aliceUid });
  check(r.ok, "a player says they play a character");
  r = await pick({ playing: true, name: "Alice" }, { "X-Tabletop-User": aliceUid }, "Nope00000000");
  check(r.status === 404, "only with the id of a room that exists");
  r = await pick({ playing: true, name: "Alice" });
  check(r.status === 400, "and only for a browser that says which it is");
  r = await pick({ playing: false, userId: null }, { Cookie: cookie });
  check(r.ok, "the GM can say nobody plays them");

  r = await fetch(`${BASE}/api/rooms/${room.id}`, { method: "DELETE", headers: { Cookie: cookie } });
  check(r.ok, "the explore room is deleted again");
  for (const c of [gm, alice]) {
    try {
      c.ws.close();
    } catch {
      // already closed
    }
  }
}

async function main() {
  console.log(`Smoke test against ${BASE}`);
  if (process.env.GOOGLE === "1") {
    if (/localhost|127\.0\.0\.1/.test(BASE)) await googleChecks();
    else console.log("  skip  Google checks only run locally");
  }

  let r = await fetch(`${BASE}/api/me`);
  check(r.ok && (await r.json()).gm === false, "anonymous visitor is not the GM");

  r = await fetch(`${BASE}/api/rooms`);
  check(r.status === 401, "room list needs the GM");

  await staticChecks();

  r = await fetch(`${BASE}/api/login`, { method: "POST", body: JSON.stringify({ password: "wrong" }) });
  check(r.status === 401, "wrong password is refused");

  r = await fetch(`${BASE}/api/login`, { method: "POST", body: JSON.stringify({ password }) });
  const setCookie = r.headers.get("set-cookie") ?? "";
  const cookie = setCookie.split(";")[0];
  check(r.ok && cookie.startsWith("tt_gm="), "right password signs in");
  check(/HttpOnly/i.test(setCookie) && /SameSite=Lax/i.test(setCookie), "session cookie is HttpOnly and SameSite=Lax");

  r = await fetch(`${BASE}/api/me`, { headers: { Cookie: cookie } });
  check((await r.json()).gm === true, "cookie makes you the GM");

  // Flip a character in the middle of the signature (every bit of it is significant),
  // and separately the last character (whose spare bits must not be accepted either).
  const at = cookie.length - 10;
  const flipped = cookie.slice(0, at) + (cookie[at] === "A" ? "B" : "A") + cookie.slice(at + 1);
  r = await fetch(`${BASE}/api/me`, { headers: { Cookie: flipped } });
  check((await r.json()).gm === false, "a tampered cookie is not the GM");
  const last = cookie[cookie.length - 1];
  const variants = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789-_".split("").filter((c) => c !== last);
  let anyAccepted = false;
  for (const c of variants.slice(0, 8)) {
    r = await fetch(`${BASE}/api/me`, { headers: { Cookie: cookie.slice(0, -1) + c } });
    if ((await r.json()).gm) anyAccepted = true;
  }
  check(!anyAccepted, "no other spelling of the signature is accepted");

  // Dungeon's sign-in hop (src/worker/dungeon.ts), on a table that has a Dungeon (its own setting:
  // /api/me says where it is): a code for the GM, the sign-in page for anyone else. A table without
  // one has no hop at all.
  const dungeon = (await (await fetch(`${BASE}/api/me`)).json()).dungeon ?? null;
  check(dungeon === null || /^https?:\/\/[^/]+\/$/.test(dungeon), dungeon ? "the table says where its Dungeon is" : "the table has no Dungeon, and says so");
  if (dungeon) {
    r = await fetch(`${BASE}/api/dungeon/hop?to=%2Fguide`, { redirect: "manual" });
    check(r.status === 303 && r.headers.get("location") === "/?then=dungeon&to=%2Fguide", "Dungeon's hop sends a stranger to sign in");
    r = await fetch(`${BASE}/api/dungeon/hop?to=%2F%2Fevil.example`, { headers: { Cookie: cookie }, redirect: "manual" });
    const hopTo = new URL(r.headers.get("location") ?? "", "http://x.invalid");
    check(
      r.status === 303 &&
        hopTo.origin === new URL(dungeon).origin &&
        hopTo.pathname === "/auth/table" &&
        /^h1\.\d+\.\w{16}\.p\.[\w-]+$/.test(hopTo.searchParams.get("code") ?? "") &&
        !hopTo.searchParams.has("to"),
      "Dungeon's hop gives the GM a code, and only goes back to a path on Dungeon",
    );

    // A Dungeon beside this table, on a GM's own computer (the local server says so: dungeonPort), can be
    // tried from end to end, since its maps are that computer's own and one more for a moment harms nothing.
    // A deployed table's Dungeon is left well alone: what's in it is real.
    const beside = (await (await fetch(`${BASE}/api/me`)).json()).dungeonPort ? dungeon.replace(/\/$/, "") : null;
    if (beside) {
      const csp = (res) => res.headers.get("content-security-policy") ?? "";
      const part = (res, name) => csp(res).split(";").map((p) => p.trim().split(/\s+/)).find((p) => p[0] === name) ?? [];
      r = await fetch(`${beside}/guide`, { redirect: "manual" });
      check(r.status === 303 && r.headers.get("location") === `${BASE}/api/dungeon/hop?to=%2Fguide`, "Dungeon sends a stranger to this table to sign in");
      r = await fetch(`${beside}/api/maps`);
      check(r.status === 401, "Dungeon's maps are the GM's alone");
      r = await fetch(`${beside}/api/maps`, { headers: { Cookie: cookie } });
      check(r.status === 401, "the table's own cookie is no session on Dungeon");

      // The GM: this table's hop gives a code, which Dungeon trades for a session of its own, once.
      r = await fetch(`${BASE}/api/dungeon/hop?to=%2Fguide`, { headers: { Cookie: cookie }, redirect: "manual" });
      const back = r.headers.get("location") ?? "";
      r = await fetch(back, { redirect: "manual" });
      const session = (r.headers.get("set-cookie") ?? "").split(";")[0];
      check(r.status === 303 && r.headers.get("location") === "/guide" && /^dg_gm=.{20,}$/.test(session), "Dungeon trades the table's code for a session, and goes on to the page asked for");
      r = await fetch(back, { redirect: "manual" });
      check(r.status === 400 && !r.headers.get("set-cookie"), "the code works once");
      const dg = { Cookie: session };

      // Each is told where the other is, and frames only the other.
      r = await fetch(`${beside}/guide`, { headers: dg });
      check(r.status === 200 && (await r.text()).includes(`<meta name="table" content="${BASE}/" />`), "Dungeon's pages are told where this table is");
      check(part(r, "frame-src").includes(BASE), "Dungeon may frame this table's 3D view");
      check(part(r, "frame-ancestors").join(" ") === "frame-ancestors 'none'" && r.headers.get("x-frame-options") === "DENY", "nothing may frame Dungeon's editor");
      r = await fetch(`${beside}/bridge`, { headers: dg });
      check(r.status === 200 && part(r, "frame-ancestors").join(" ") === `frame-ancestors ${BASE}` && !r.headers.get("x-frame-options"), "only this table may frame Dungeon's bridge");
      r = await fetch(`${BASE}/look3d`);
      check(part(r, "frame-ancestors").join(" ") === `frame-ancestors ${beside}`, "only this table's Dungeon may frame the 3D view");
      r = await fetch(`${BASE}/`);
      check(part(r, "frame-src").includes(beside) && part(r, "frame-ancestors").join(" ") === "frame-ancestors 'none'", "the table's pages may frame its Dungeon, and nothing frames them");

      // A map, kept on this computer: saved, listed, read back, saved over only knowingly, and taken away again.
      const mapId = (rid() + rid()).replace(/[^a-z0-9]/g, "").padEnd(12, "0").slice(0, 12);
      const body = JSON.stringify({ format: "dungeon-map", version: 1, name: "Smoke test", width: 10, height: 8 });
      r = await fetch(`${beside}/api/maps/${mapId}`, { method: "PUT", headers: { ...dg, "X-Map-Name": "Smoke%20test" }, body });
      const saved = await r.json();
      check(r.status === 200 && typeof saved.version === "string", "the GM saves a map in Dungeon");
      r = await fetch(`${beside}/api/maps`, { headers: dg });
      check((await r.json()).some((m) => m.id === mapId && m.name === "Smoke test" && m.version === saved.version), "it's in the list of maps");
      r = await fetch(`${beside}/api/maps/${mapId}`, { headers: dg });
      check(r.status === 200 && (await r.text()) === body, "and comes back as it was saved");
      r = await fetch(`${beside}/api/maps/${mapId}`, { method: "PUT", headers: { ...dg, "If-Match": '"not-the-version"' }, body });
      check(r.status === 412, "a save over a version it never saw is refused");
      r = await fetch(`${beside}/api/maps/${mapId}`, { method: "PUT", headers: dg, body: "not a map" });
      check(r.status === 400, "what isn't a map isn't kept");
      r = await fetch(`${beside}/api/maps/${mapId}`, { method: "DELETE", headers: dg });
      check(r.status === 200, "and it can be taken away again");
      r = await fetch(`${beside}/api/maps`, { headers: dg });
      check(!(await r.json()).some((m) => m.id === mapId), "after which it's gone from the list");
    }
  } else {
    for (const who of [{}, { Cookie: cookie }]) {
      r = await fetch(`${BASE}/api/dungeon/hop?to=%2Fguide`, { headers: who, redirect: "manual" });
      check(r.status === 404 && !r.headers.get("location"), `with no Dungeon there's no hop, for ${who.Cookie ? "the GM" : "a stranger"}`);
    }
  }

  r = await fetch(`${BASE}/api/rooms`, {
    method: "POST",
    headers: { Cookie: cookie, Origin: "https://evil.example" },
    body: JSON.stringify({ name: "x" }),
  });
  check(r.status === 403, "cross-origin POST is refused");

  r = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { Cookie: cookie }, body: JSON.stringify({ name: "Smoke test room" }) });
  const room = await r.json();
  check(r.status === 201 && /^[A-Za-z0-9]{12}$/.test(room.id), "GM creates a room");

  const gm = connect(room.id, { cookie, uid: "gmuser" + rid(), name: "The GM" });
  const alice = connect(room.id, { uid: "alice" + rid(), name: "Alice" });
  const bob = connect(room.id, { uid: "bob" + rid(), name: "Bob" });
  const gmHello = await gm.waitFor((m) => m.t === "hello");
  const aHello = await alice.waitFor((m) => m.t === "hello");
  await bob.waitFor((m) => m.t === "hello");
  check(gmHello?.you.role === "gm", "GM socket is the GM");
  check(aHello?.you.role === "player", "player socket is a player");
  check(gmHello?.scenes.length === 1 && gmHello.activeSceneId === gmHello.scenes[0].id, "new room has one active scene");
  check(
    gmHello?.room.settings.metric === true && gmHello.scenes[0].grid.unit === 1.5 && gmHello.scenes[0].grid.unitName === "m",
    "a new room measures in metres, its first scene too",
  );
  const sceneId = gmHello.activeSceneId;
  // Tabs left open across an update are told to reload, whatever's on the map.
  check(
    typeof gmHello.build === "string" && Boolean(await alice.waitFor((m) => m.t === "error" && /Reload this page/.test(m.message))),
    "a tab on code from before builds were compared is told to reload",
  );
  const stale = connect(room.id, { uid: "stale" + rid(), name: "Stale", v: 3, b: "not-this-build" });
  const current = connect(room.id, { uid: "current" + rid(), name: "Current", v: 3, b: gmHello.build });
  const staleNote = await stale.waitFor((m) => m.t === "outdated");
  await current.waitFor((m) => m.t === "hello");
  await sleep(300);
  check(
    Boolean(staleNote) && !current.msgs.some((m) => m.t === "outdated" || m.t === "error"),
    "a tab on another build is told it's out of date, and one on this build isn't",
  );
  stale.ws.close();
  current.ws.close();
  await gm.waitFor((m) => m.t === "players" && m.players.length === 3);
  check(true, "presence shows three people");

  const base = { sceneId, kind: "token", z: 0, size: 1, rotation: 0, assetId: null, color: "#e4572e", locked: false, rings: [] };
  const visible = { ...base, id: "vis" + rid(), x: 35, y: 35, label: "Fighter", hidden: false };
  const hidden = { ...base, id: "hid" + rid(), x: 105, y: 35, label: "Assassin", hidden: true };
  gm.items({ upsert: [visible, hidden] });
  const aGot = await alice.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === visible.id));
  check(aGot && !aGot.upsert.some((i) => i.id === hidden.id), "player gets the visible token but not the hidden one");
  const gmEcho = await gm.waitFor((m) => m.t === "items" && m.seq === 1);
  check(gmEcho?.upsert?.length === 2, "GM gets its own change echoed with its seq");

  alice.clear();
  gm.clear();
  alice.items({ patch: [{ id: visible.id, set: { x: 175 } }] });
  const gmSaw = await gm.waitFor((m) => m.t === "items" && m.patch?.[0]?.set.x === 175);
  check(Boolean(gmSaw), "player moves a token; GM sees the move");

  alice.clear();
  alice.items({ patch: [{ id: visible.id, set: { hidden: true } }] });
  const refusedHide = await alice.waitFor((m) => m.t === "items" && m.refused?.includes(visible.id));
  check(refusedHide?.upsert?.[0]?.hidden === false, "player can't hide a token (refused and corrected)");

  alice.clear();
  alice.items({ patch: [{ id: hidden.id, set: { x: 0 } }], delete: [hidden.id] });
  const probe = await alice.waitFor((m) => m.t === "items" && m.seq === alice.seq);
  await sleep(150);
  check(
    probe?.delete?.includes(hidden.id) && !probe.refused && !probe.upsert && !alice.msgs.some((m) => m.t === "error"),
    "player can't touch a hidden token, and can't tell it apart from a deleted one",
  );

  alice.clear();
  const fog = { id: "fog" + rid(), sceneId, kind: "fog", z: 0, mode: "reveal", shape: "rect", points: [0, 0, 10, 10] };
  alice.items({ upsert: [fog] });
  const refusedFog = await alice.waitFor((m) => m.t === "items" && m.refused?.includes(fog.id));
  check(refusedFog?.delete?.includes(fog.id), "player can't create fog");

  // Compass roses: the GM's, part of the map. Players get one, and can't add, turn, move or delete one.
  // They need code from protocol 4 on: tabs on older code (Alice and Bob here) aren't sent them.
  const gmNew = connect(room.id, { cookie, uid: "gmnew" + rid(), name: "GM tab", v: 4, b: gmHello.build });
  const cara = connect(room.id, { uid: "cara" + rid(), name: "Cara", v: 4, b: gmHello.build });
  await gmNew.waitFor((m) => m.t === "hello");
  await cara.waitFor((m) => m.t === "hello");
  alice.clear();
  bob.clear();
  const compass = { ...base, id: "cmp" + rid(), x: 140, y: 140, size: 2, label: "N", color: "#d62f2f", hidden: false, layer: "prop", art: "compass" };
  gmNew.items({ upsert: [compass] });
  const aCompass = await cara.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === compass.id));
  check(aCompass?.upsert.find((i) => i.id === compass.id)?.art === "compass", "players get the GM's compass");
  await sleep(200);
  check(
    ![...alice.msgs, ...bob.msgs].some((m) => m.t === "items" && m.upsert?.some((i) => i.id === compass.id)),
    "tabs on code from before compasses aren't sent one",
  );
  const compassRefused = async (ops, label) => {
    cara.clear();
    cara.items(ops);
    const answer = await cara.waitFor((m) => m.t === "items" && m.seq === cara.seq);
    // (Let the message that goes with a refusal arrive too, so it can't answer a later check.)
    await cara.waitFor((m) => m.t === "error");
    check(answer?.refused?.length > 0, label);
    return answer;
  };
  const turnBack = await compassRefused({ patch: [{ id: compass.id, set: { rotation: 90 } }] }, "a player can't turn the compass");
  check(turnBack?.upsert?.[0]?.rotation === 0, "and is put back as it was");
  await compassRefused({ patch: [{ id: compass.id, set: { x: 500, y: 500 } }] }, "a player can't move the compass");
  await compassRefused({ delete: [compass.id] }, "a player can't delete the compass");
  const fakeCompass = { ...compass, id: "cmp" + rid() };
  const notMade = await compassRefused({ upsert: [fakeCompass] }, "a player can't add a compass");
  check(notMade?.delete?.includes(fakeCompass.id), "and it's taken away again");
  const notConverted = await compassRefused({ upsert: [{ ...visible, x: 175, art: "compass" }] }, "a player can't make a token a compass");
  check(notConverted?.upsert?.[0] && !("art" in notConverted.upsert[0]), "and the token stays a token");
  cara.clear();
  gmNew.items({ patch: [{ id: compass.id, set: { rotation: 135, size: 3, locked: true } }] });
  const turned = await cara.waitFor((m) => m.t === "items" && m.patch?.some((p) => p.id === compass.id && p.set.rotation === 135));
  check(Boolean(turned), "the GM turns, sizes and locks the compass, and players see it");
  gmNew.clear();
  gmNew.items({ patch: [{ id: compass.id, set: { layer: "character" } }] });
  const stillProp = await gmNew.waitFor((m) => m.t === "items" && m.seq === gmNew.seq);
  check(stillProp?.refused?.includes(compass.id) && stillProp.upsert?.[0]?.layer === "prop", "a compass stays under the characters");
  gmNew.clear();
  const sundial = { ...compass, id: "cmp" + rid(), art: "sundial" };
  gmNew.items({ upsert: [sundial] });
  const unknownArt = await gmNew.waitFor((m) => m.t === "items" && m.seq === gmNew.seq);
  check(unknownArt?.refused?.includes(sundial.id), "art the server doesn't know is refused");
  gm.clear();
  const oldGmMade = { ...compass, id: "cmp" + rid() };
  gm.items({ upsert: [oldGmMade] });
  const oldGmAnswer = await gm.waitFor((m) => m.t === "items" && m.seq === gm.seq);
  check(oldGmAnswer?.refused?.includes(oldGmMade.id) && oldGmAnswer.delete?.includes(oldGmMade.id), "a GM tab on older code can't add a compass");
  cara.clear();
  gmNew.items({ delete: [compass.id] });
  check(Boolean(await cara.waitFor((m) => m.t === "items" && m.delete?.includes(compass.id))), "the GM deletes the compass");
  gm.clear();
  gmNew.ws.close();
  cara.ws.close();
  await gm.waitFor((m) => m.t === "players" && m.players.length === 3);
  await sleep(150);

  alice.clear();
  gm.items({ patch: [{ id: hidden.id, set: { hidden: false } }] });
  const revealed = await alice.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === hidden.id));
  check(Boolean(revealed), "revealing a token sends it to players");

  alice.clear();
  gm.items({ patch: [{ id: hidden.id, set: { hidden: true } }] });
  const rehidden = await alice.waitFor((m) => m.t === "items" && m.delete?.includes(hidden.id));
  check(Boolean(rehidden), "hiding a token removes it for players");

  alice.clear();
  gm.send({ t: "eph", e: { k: "drag", sceneId, moves: [{ id: hidden.id, x: 1, y: 1 }] } });
  gm.send({ t: "eph", e: { k: "drag", sceneId, moves: [{ id: visible.id, x: 2, y: 2 }] } });
  const drag = await alice.waitFor((m) => m.t === "eph");
  await sleep(150);
  check(
    drag?.e.moves[0].id === visible.id && !alice.msgs.some((m) => m.t === "eph" && m.e.moves?.some((mv) => mv.id === hidden.id)),
    "live drags of hidden tokens don't reach players",
  );

  // A spell effect (the Spells tool): a player's reaches everyone, tidied; one the Room doesn't know doesn't.
  gm.clear();
  bob.clear();
  alice.send({ t: "eph", e: { k: "fx", sceneId, look: "nope", a: [0, 0], b: [1, 1], r: 0, seed: 1 } });
  alice.send({ t: "eph", e: { k: "fx", sceneId, look: "orb", a: [10.123, 20], b: [300, 200], r: 0, color: "#ff5ad0", seed: 77, extra: "x" } });
  const fx = await gm.waitFor((m) => m.t === "eph" && m.e.k === "fx");
  const fxBob = await bob.waitFor((m) => m.t === "eph" && m.e.k === "fx");
  check(
    fx?.e.look === "orb" && fx.e.a[0] === 10.12 && fx.e.color === "#ff5ad0" && !("extra" in fx.e) && fxBob?.e.seed === 77 &&
      gm.msgs.filter((m) => m.t === "eph" && m.e.k === "fx").length === 1,
    "a spell effect reaches everyone, and one the Room doesn't know doesn't",
  );
  // A spell on a token (protocol 7): a tab on new code gets it; Alice, on code from before it, doesn't.
  const gm7 = connect(room.id, { cookie, uid: "gm7" + rid(), name: "GM tab", v: 7, b: gmHello.build });
  const vera = connect(room.id, { uid: "vera" + rid(), name: "Vera", v: 7, b: gmHello.build });
  await gm7.waitFor((m) => m.t === "hello");
  await vera.waitFor((m) => m.t === "hello");
  alice.clear();
  const onFighter = { id: "fx" + rid(), sceneId, kind: "drawing", z: 1, shape: "ellipse", points: [0, 0, 70, 70], color: "#c77dff", width: 2, fill: false, fx: "outline", spell: "Faerie Fire", on: visible.id };
  gm7.items({ upsert: [onFighter] });
  const spellEcho = await gm7.waitFor((m) => m.t === "items" && m.seq === gm7.seq);
  const spellGot = await vera.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === onFighter.id));
  await sleep(300);
  check(
    spellEcho && !spellEcho.refused && spellGot?.upsert.find((i) => i.id === onFighter.id)?.on === visible.id && !alice.msgs.some((m) => JSON.stringify(m).includes(onFighter.id)),
    "a spell on a token reaches a tab on new code, and not one from before it",
  );
  // The last looks (protocol 8): an effect a tab's code can't play isn't sent to it.
  const nina = connect(room.id, { uid: "nina" + rid(), name: "Nina", v: 8, b: gmHello.build });
  const omar = connect(room.id, { uid: "omar" + rid(), name: "Omar", v: 8, b: gmHello.build });
  await nina.waitFor((m) => m.t === "hello");
  await omar.waitFor((m) => m.t === "hello");
  vera.clear();
  nina.send({ t: "eph", e: { k: "fx", sceneId, look: "fire-burst", a: [100, 100], b: [100, 100], r: 70, seed: 5 } });
  const burst = await omar.waitFor((m) => m.t === "eph" && m.e.k === "fx");
  await sleep(300);
  check(
    burst?.e.look === "fire-burst" && !vera.msgs.some((m) => m.t === "eph" && m.e.k === "fx"),
    "a Fireball reaches a tab on new code, and not one from before its look",
  );
  for (const t of [gm7, vera, nina, omar]) t.ws.close();

  alice.clear();
  bob.clear();
  alice.send({ t: "roll", expr: "2d20kh1+5" });
  const roll = await bob.waitFor((m) => m.t === "chat" && m.message.kind === "roll");
  check(roll && roll.message.roll.total >= 6 && roll.message.roll.total <= 25, "a public roll reaches everyone with a sane total");

  bob.clear();
  gm.clear();
  alice.send({ t: "roll", expr: "1d20", private: true, label: "Stealth" });
  const gmPrivate = await gm.waitFor((m) => m.t === "chat" && m.message.private);
  await sleep(150);
  check(Boolean(gmPrivate) && !bob.msgs.some((m) => m.t === "chat"), "a private roll reaches the GM but not other players");

  alice.clear();
  alice.send({ t: "roll", expr: "1000d6" });
  const bad = await alice.waitFor((m) => m.t === "error");
  check(Boolean(bad), "silly rolls are refused with a message");

  alice.clear();
  alice.send({ t: "scene.upsert", scene: { ...gmHello.scenes[0], name: "Hacked" } });
  check(Boolean(await alice.waitFor((m) => m.t === "error")), "players can't edit scenes");

  // Measuring in metres: only the GM changes it, and new scenes take it.
  alice.clear();
  gm.clear();
  alice.send({ t: "room.update", settings: { metric: false } });
  check(
    Boolean(await alice.waitFor((m) => m.t === "error")) && !gm.msgs.some((m) => m.t === "room"),
    "players can't change whether the room measures in metres",
  );
  gm.send({ t: "room.update", settings: { metric: false } });
  check(Boolean(await alice.waitFor((m) => m.t === "room" && m.room.settings.metric === false)), "the GM switches the room to feet");
  gm.send({ t: "room.update", settings: { metric: true } });
  const metricAgain = await gm.waitFor((m) => m.t === "room" && m.room.settings.metric === true);
  const bare = { id: "sc" + rid(), name: "Bare", width: 700, height: 700, grid: { size: 70 } };
  gm.send({ t: "scene.upsert", scene: bare, create: true });
  const bareScene = await gm.waitFor((m) => m.t === "scene.upsert" && m.scene.id === bare.id);
  check(
    Boolean(metricAgain) && bareScene?.scene.grid.unit === 1.5 && bareScene.scene.grid.unitName === "m",
    "and back to metres: a new scene gets 1.5 m a square",
  );
  gm.send({ t: "scene.delete", id: bare.id });
  await gm.waitFor((m) => m.t === "scene.delete" && m.id === bare.id);

  // Validation: prototype keys and "__" ids are not fields or ids.
  alice.clear();
  alice.items({ patch: [{ id: visible.id, set: { constructor: { junk: "x".repeat(1000) } } }] });
  const proto = await alice.waitFor((m) => m.t === "items" && m.seq === alice.seq);
  check(proto?.refused?.includes(visible.id), "a patch of 'constructor' is refused");
  alice.clear();
  alice.items({ upsert: [{ ...base, id: "__proto__", x: 1, y: 1, label: "", hidden: false }] });
  await sleep(200);
  gm.clear();
  const gmState = connect(room.id, { cookie, uid: "gmcheck" + rid(), name: "GM check" });
  const gmState2 = await gmState.waitFor((m) => m.t === "hello");
  check(!gmState2?.items.some((i) => i.id === "__proto__"), "an item id of __proto__ is never stored");
  gmState.ws.close();

  // Over the per-message cap: the extra operations are refused (corrected), not silently dropped.
  alice.clear();
  const many = Array.from({ length: 5001 }, (_, i) => "nope" + i);
  alice.items({ delete: many });
  const capped = await alice.waitFor((m) => m.t === "items" && m.seq === alice.seq, 8000);
  check(capped?.refused?.includes("nope5000") && capped.delete?.includes("nope5000"), "operations past the cap are corrected, not dropped");

  // The GM's identity can't be claimed by a player.
  const faker = connect(room.id, { uid: "@gm", name: "Not the GM" });
  const fakeHello = await faker.waitFor((m) => m.t === "hello");
  check(fakeHello?.you.userId !== "@gm" && fakeHello?.you.role === "player", "a player can't take the GM's identity");
  check(gmHello.you.userId === "@gm", "the GM's items and rolls are owned by the GM role, not a browser id");

  // uploads
  r = await fetch(`${BASE}/api/rooms/${room.id}/assets?kind=token&name=dot&w=1&h=1`, {
    method: "POST",
    headers: { "Content-Type": "image/png", "X-Tabletop-User": "alice123" },
    body: TINY_PNG,
  });
  const asset = await r.json();
  check(r.status === 201 && asset.mime === "image/png", "player uploads a token image");
  r = await fetch(`${BASE}/api/files/${room.id}/${asset.id}`);
  const body = Buffer.from(await r.arrayBuffer());
  check(r.ok && r.headers.get("content-type") === "image/png" && body.equals(TINY_PNG), "the image is served back byte for byte");
  check(/immutable/.test(r.headers.get("cache-control") ?? ""), "images are cached as immutable");
  const etag = r.headers.get("etag");
  r = await fetch(`${BASE}/api/files/${room.id}/${asset.id}`, { headers: { "If-None-Match": etag } });
  check(r.status === 304, "conditional request gets 304");

  r = await fetch(`${BASE}/api/rooms/${room.id}/assets?kind=map&name=m&w=1&h=1`, {
    method: "POST",
    headers: { "Content-Type": "image/png" },
    body: TINY_PNG,
  });
  check(r.status === 403, "players can't upload maps");

  alice.clear();
  r = await fetch(`${BASE}/api/rooms/${room.id}/assets?kind=map&name=secret-map&w=1&h=1`, {
    method: "POST",
    headers: { "Content-Type": "image/png", Cookie: cookie, "X-Tabletop-User": aHello.you.userId },
    body: TINY_PNG,
  });
  const gmAsset = await r.json();
  check(r.status === 201 && gmAsset.owner === "@gm", "the GM's upload belongs to the GM role even with a player's id attached");
  await sleep(200);
  check(!alice.msgs.some((m) => m.t === "asset.upsert" && m.asset.id === gmAsset.id), "players aren't told about the GM's images");
  alice.send({ t: "asset.delete", id: gmAsset.id });
  check(Boolean(await alice.waitFor((m) => m.t === "error")), "a player can't delete the GM's images");
  r = await fetch(`${BASE}/api/files/${room.id}/${gmAsset.id}`);
  check(r.ok, "the GM's image is still there");

  r = await fetch(`${BASE}/api/rooms/${room.id}/assets?kind=token&name=x&w=1&h=1`, {
    method: "POST",
    headers: { "Content-Type": "image/png" },
    body: "<html><script>alert(1)</script></html>",
  });
  check(r.status === 415, "an HTML file posing as an image is refused");

  // Dungeondraft data (a sidecar in a PNG box): the GM's only, and only as a PNG.
  r = await fetch(`${BASE}/api/rooms/${room.id}/assets?kind=mapdata&name=dd&w=512&h=1`, {
    method: "POST",
    headers: { "Content-Type": "image/png", "X-Tabletop-User": "alice123" },
    body: TINY_PNG,
  });
  check(r.status === 403, "players can't upload Dungeondraft data, even where they may add tokens");
  r = await fetch(`${BASE}/api/rooms/${room.id}/assets?kind=mapdata&name=dd&w=512&h=1`, {
    method: "POST",
    headers: { "Content-Type": "image/gif", Cookie: cookie },
    body: Buffer.from("GIF89a\x01\x00\x01\x00\x00\x00\x00;", "latin1"),
  });
  check(r.status === 415, "Dungeondraft data that isn't a PNG is refused");
  alice.clear();
  r = await fetch(`${BASE}/api/rooms/${room.id}/assets?kind=mapdata&name=waterfall%20%C2%B7%20Ground&w=512&h=1`, {
    method: "POST",
    headers: { "Content-Type": "image/png", Cookie: cookie },
    body: TINY_PNG,
  });
  const ddAsset = await r.json();
  check(r.status === 201 && ddAsset.kind === "mapdata" && ddAsset.mime === "image/png" && ddAsset.owner === "@gm", "the GM uploads Dungeondraft data");
  await sleep(200);
  check(!alice.msgs.some((m) => m.t === "asset.upsert" && m.asset.id === ddAsset.id), "players aren't told about Dungeondraft data (its name stays the GM's)");

  r = await fetch(`${BASE}/api/rooms/nosuchroom12/assets?kind=token&name=x&w=1&h=1`, {
    method: "POST",
    headers: { "Content-Type": "image/png" },
    body: TINY_PNG,
  });
  check(r.status === 403, "uploads to a room that doesn't exist are refused");
  r = await fetch(`${BASE}/api/rooms/not-a-room-id/ws`);
  check(r.status === 404, "room ids of the wrong shape never reach a Durable Object");

  // initiative: an entry for a hidden token isn't shown to players; changes are operations
  alice.clear();
  gm.items({ patch: [{ id: hidden.id, set: { hidden: true } }] });
  await sleep(150);
  const initOp = (c, op) => c.send({ t: "initiative.op", op });
  initOp(gm, { op: "add", entry: { id: "e1", name: "Assassin", value: 20, color: "#ff0000", tokenId: hidden.id } });
  initOp(gm, { op: "add", entry: { id: "e2", name: "Fighter", value: 12, color: "#00ff00", tokenId: visible.id } });
  const aInit = await alice.waitFor((m) => m.t === "initiative" && m.initiative.entries.some((e) => e.id === "e2"));
  check(
    aInit && aInit.initiative.entries.length === 1 && aInit.initiative.entries[0].name === "Fighter" && aInit.initiative.turn === -1,
    "players don't see initiative entries for hidden tokens",
  );
  gm.clear();
  initOp(alice, { op: "update", id: "e2", value: 15 });
  initOp(bob, { op: "add", entry: { id: "e3", name: "Bob", value: 9, color: "#0000ff", tokenId: null } });
  // Two connections: the server may take them in either order, so wait for the state with both.
  const gmInit = await gm.waitFor(
    (m) => m.t === "initiative" && m.initiative.entries.some((e) => e.id === "e3") && m.initiative.entries.some((e) => e.id === "e2" && e.value === 15),
  );
  const byId = Object.fromEntries((gmInit?.initiative.entries ?? []).map((e) => [e.id, e]));
  check(
    gmInit?.initiative.entries.length === 3 && byId.e2?.value === 15 && gmInit.initiative.entries[0].id === "e1" && gmInit.initiative.turn === 0,
    "two players' changes at once both land, and the hidden entry keeps its turn",
  );
  alice.clear();
  initOp(alice, { op: "remove", id: "e1" });
  check(Boolean(await alice.waitFor((m) => m.t === "error")), "a player can't remove an entry they can't see");
  initOp(alice, { op: "clear" });
  check(Boolean(await alice.waitFor((m) => m.t === "error" && alice.msgs.filter((x) => x.t === "error").length >= 2)), "only the GM ends combat");
  alice.clear();
  gm.items({ patch: [{ id: hidden.id, set: { hidden: false } }] });
  const shown = await alice.waitFor((m) => m.t === "initiative" && m.initiative.entries.length === 3);
  await alice.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === hidden.id));
  check(shown?.initiative.entries.length === 3 && shown.initiative.turn === 0, "revealing the token reveals its initiative entry");

  // scenes
  gm.clear();
  alice.clear();
  const scene2 = { ...gmHello.scenes[0], id: "sc" + rid(), name: "Dungeon", order: 1 };
  gm.send({ t: "scene.upsert", scene: scene2, create: true });
  await gm.waitFor((m) => m.t === "scene.upsert" && m.scene.id === scene2.id);
  await sleep(100);
  check(!alice.msgs.some((m) => m.t === "scene.upsert" && m.scene.id === scene2.id), "players don't hear about scenes they aren't on");
  const dungeonToken = { ...base, sceneId: scene2.id, id: "dt" + rid(), x: 35, y: 35, label: "Door", hidden: false };
  gm.items({ upsert: [dungeonToken] });
  await sleep(100);
  check(
    !alice.msgs.some((m) => m.t === "items" && m.upsert?.some((i) => i.id === dungeonToken.id)),
    "players don't get tokens from other scenes",
  );
  gm.send({ t: "scene.activate", id: scene2.id });
  const switched = await alice.waitFor((m) => m.t === "scene.active");
  check(
    switched?.id === scene2.id && switched.scene?.name === "Dungeon" && switched.items.length === 1,
    "switching scenes sends players the new scene and its tokens",
  );

  // Changes carry a seq per browser tab: a copy of one already applied is answered, not applied again.
  const sid = "tab" + rid();
  const tab = connect(room.id, { cookie, uid: "x", name: "GM tab", sid });
  const tabHello = await tab.waitFor((m) => m.t === "hello");
  check(tabHello?.lastSeq === 0 && !("sid" in tabHello.you), "a new tab starts at seq 0, and its tab id isn't shown to anyone");
  check(!tabHello?.players.some((p) => "sid" in p), "the player list doesn't carry tab ids");
  const once = { ...base, sceneId: scene2.id, id: "once" + rid(), x: 35, y: 35, label: "Once", hidden: false };
  tab.send({ t: "items", seq: 1, upsert: [once] });
  await tab.waitFor((m) => m.t === "items" && m.seq === 1);
  tab.clear();
  tab.send({ t: "items", seq: 1, upsert: [{ ...once, x: 999 }] });
  const again = await tab.waitFor((m) => m.t === "items" && m.seq === 1);
  check(again?.upsert?.[0]?.x === 35, "a change sent twice is applied once, and the repeat is answered with the stored copy");
  tab.send({ t: "chat", seq: 2, text: "said once" });
  tab.send({ t: "chat", seq: 2, text: "said once" });
  const ack = await tab.waitFor((m) => m.t === "ack" && m.seq === 2);
  await sleep(200);
  check(Boolean(ack) && tab.msgs.filter((m) => m.t === "chat" && m.message.text === "said once").length === 1, "a chat message resent after a reconnect appears once");
  tab.ws.close();
  const tab2 = connect(room.id, { cookie, uid: "x", name: "GM tab", sid });
  const tab2Hello = await tab2.waitFor((m) => m.t === "hello");
  check(tab2Hello?.lastSeq === 2, "reconnecting, the tab learns which of its changes the server already has");

  // Fog and the scene's cover change together in one message, so players never see the map in between.
  const reveal = { id: "rv" + rid(), sceneId: scene2.id, kind: "fog", z: 0, mode: "reveal", shape: "rect", points: [0, 0, 100, 100] };
  tab2.send({ t: "items", seq: 3, upsert: [reveal] });
  await alice.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === reveal.id));
  alice.clear();
  tab2.send({ t: "items", seq: 4, delete: [reveal.id], scene: { id: scene2.id, fogCover: true } });
  const covered = await alice.waitFor((m) => m.t === "items" && m.delete?.includes(reveal.id));
  check(covered?.scene?.fogCover === true && covered.scene.name === "Dungeon", "players get Cover all's fog and cover in one message");
  alice.clear();
  alice.items({ delete: [dungeonToken.id], scene: { id: scene2.id, fogCover: false } });
  const denied = await alice.waitFor((m) => m.t === "items" && m.seq === alice.seq);
  check(denied?.refused?.includes(dungeonToken.id) && !denied.scene, "a player can't change the scene, and nothing sent with it happens");
  tab2.clear();
  tab2.send({ t: "items", seq: 5, patch: [{ id: once.id, set: { x: 105 } }], scene: { id: "gone" + rid(), fogCover: false } });
  const goneEcho = await tab2.waitFor((m) => m.t === "items" && m.seq === 5);
  check(goneEcho?.refused?.includes(once.id), "item changes tied to a scene that's gone are refused with it");

  // Editing a scene that no longer exists doesn't bring it back; creating one needs create.
  tab2.clear();
  const ghostScene = "gs" + rid();
  tab2.send({ t: "scene.upsert", seq: 6, scene: { id: ghostScene, name: "Ghost" } });
  const noGhost = await tab2.waitFor((m) => m.t === "scene.delete" && m.id === ghostScene);
  check(noGhost?.seq === 6, "an edit to a deleted scene is answered with its deletion");
  tab2.send({ t: "scene.upsert", seq: 7, scene: { id: scene2.id, name: "Dungeon, level 2" } });
  const renamed = await tab2.waitFor((m) => m.t === "scene.upsert" && m.seq === 7);
  check(renamed?.scene.name === "Dungeon, level 2" && renamed.scene.fogCover === true, "a scene edit changes only the settings it names");

  // Uncovering together with fog shapes, one of which is refused: none of it happens.
  alice.clear();
  tab2.clear();
  const good = { ...reveal, id: "ok" + rid() };
  const broken = { ...reveal, id: "bad" + rid(), points: [0, 0] };
  tab2.send({ t: "items", seq: 8, upsert: [good, broken], scene: { id: scene2.id, fogCover: false } });
  const partial = await tab2.waitFor((m) => m.t === "items" && m.seq === 8);
  await sleep(200);
  check(
    partial?.refused?.includes(good.id) && partial.refused.includes(broken.id) && partial.scene?.fogCover === true &&
      !alice.msgs.some((m) => m.t === "items" && (m.scene || m.upsert?.some((i) => i.id === good.id))),
    "a scene change with any part refused changes nothing, and the map stays covered",
  );

  // Seasons: players on the scene get it, a malformed one changes nothing, and null (what undo sends) turns it off.
  alice.clear();
  tab2.send({ t: "scene.upsert", seq: 9, scene: { id: scene2.id, season: { look: "winter", level: 3, seed: 7 } } });
  const wintry = await alice.waitFor((m) => m.t === "scene.upsert" && m.scene.id === scene2.id && m.scene.season);
  check(
    wintry?.scene.season?.look === "winter" && wintry.scene.season.level === 3 && wintry.scene.name === "Dungeon, level 2",
    "players on the scene get its season, and nothing else about it changes",
  );
  tab2.send({ t: "scene.upsert", seq: 10, scene: { id: scene2.id, season: { look: "monsoon", level: 9 } } });
  const kept = await tab2.waitFor((m) => m.t === "scene.upsert" && m.seq === 10);
  // Alice's copy comes on her own socket, maybe later: wait for it before clearing, so it
  // can't be taken for her answer to the next change.
  const keptForAlice = await alice.waitFor((m) => m.t === "scene.upsert" && m.scene.id === scene2.id && m.seq === 10);
  check(
    kept?.scene.season?.look === "winter" && keptForAlice?.scene.season?.look === "winter",
    "a malformed season leaves the scene's as it was",
  );
  alice.clear();
  tab2.send({ t: "items", seq: 11, scene: { id: scene2.id, season: null } });
  // A scene change sent with items reaches players as items (the malformed one above came as scene.upsert).
  const thawed = await alice.waitFor((m) => m.t === "items" && m.scene?.id === scene2.id);
  check(Boolean(thawed) && !("season" in thawed.scene), "a season of null turns it off, for players too");

  // Dungeondraft data on a scene: kept by changes that leave it out (as old tabs send), a
  // malformed one changes nothing, extra keys are dropped, and null removes it. Players get it only
  // while it's in use: data on hold (or made for another picture) may show another level or map.
  alice.clear();
  tab2.clear();
  const md = { assetId: ddAsset.id, forAssetId: gmAsset.id, hold: true };
  const picture = scene2.mapAssetId ?? null;
  tab2.send({ t: "scene.upsert", seq: 12, scene: { id: scene2.id, mapAssetId: gmAsset.id, mapData: { ...md, file: "secret.dungeondraft_map" }, mapRect: [0, 0, 35, 25] } });
  const held = await alice.waitFor((m) => m.t === "scene.upsert" && m.scene.id === scene2.id && m.seq === 12);
  check(
    Boolean(held) && !("mapData" in held.scene) && held.scene.mapRect?.join() === "0,0,35,25" && !JSON.stringify(held).includes(ddAsset.id),
    "players don't get Dungeondraft data on hold, not even its id",
  );
  const heldGm = await tab2.waitFor((m) => m.t === "scene.upsert" && m.seq === 12);
  check(JSON.stringify(heldGm?.scene.mapData) === JSON.stringify(md), "the GM gets the data on hold, and nothing more");
  tab2.send({ t: "scene.upsert", seq: 13, scene: { id: scene2.id, name: "Dungeon, level 2", mapData: { assetId: "../x", forAssetId: gmAsset.id }, mapRect: [0, 0, 0, 25] } });
  const keptData = await tab2.waitFor((m) => m.t === "scene.upsert" && m.seq === 13);
  check(keptData?.scene.mapData?.assetId === ddAsset.id && keptData.scene.mapRect?.join() === "0,0,35,25", "a change without valid Dungeondraft data keeps the scene's");
  alice.clear();
  tab2.send({ t: "scene.upsert", seq: 14, scene: { id: scene2.id, mapData: { assetId: ddAsset.id, forAssetId: gmAsset.id } } });
  const inUse = await alice.waitFor((m) => m.t === "scene.upsert" && m.scene.id === scene2.id && m.seq === 14);
  check(
    JSON.stringify(inUse?.scene.mapData) === JSON.stringify({ assetId: ddAsset.id, forAssetId: gmAsset.id }),
    "players on the scene get its Dungeondraft data's ids once it's in use, and nothing more",
  );
  alice.clear();
  tab2.send({ t: "items", seq: 15, scene: { id: scene2.id, mapAssetId: picture, mapData: null, mapRect: null } });
  const detached = await alice.waitFor((m) => m.t === "items" && m.scene?.id === scene2.id);
  check(Boolean(detached) && !("mapData" in detached.scene) && !("mapRect" in detached.scene), "null removes the Dungeondraft data, for players too");

  // Extending the map: the scene's area grows past its picture (left and up below 0), players
  // see it, the picture always stays inside, the reach is capped, and null goes back.
  const { width: sw, height: sh } = detached.scene;
  alice.clear();
  tab2.send({ t: "scene.upsert", seq: 16, scene: { id: scene2.id, bounds: [-200, -100, sw + 300, sh + 50] } });
  const extended = await alice.waitFor((m) => m.t === "scene.upsert" && m.scene.id === scene2.id && m.seq === 16);
  check(extended?.scene.bounds?.join() === [-200, -100, sw + 300, sh + 50].join() && extended.scene.width === sw, "the GM extends a map past its picture, and players see the bigger area");
  tab2.send({ t: "scene.upsert", seq: 17, scene: { id: scene2.id, bounds: [-1e9, 5, 1e9, 1e9] } });
  const cappedArea = await tab2.waitFor((m) => m.t === "scene.upsert" && m.seq === 17);
  check(cappedArea?.scene.bounds?.join() === [-40000, 0, sw + 40000, sh + 40000].join(), "an extension keeps the picture inside and reaches no further than the limit");
  alice.clear();
  tab2.send({ t: "scene.upsert", seq: 18, scene: { id: scene2.id, bounds: null } });
  const unextended = await alice.waitFor((m) => m.t === "scene.upsert" && m.scene.id === scene2.id && m.seq === 18);
  check(Boolean(unextended) && !("bounds" in unextended.scene), "Back to the picture's size: the scene's area is the picture again, for players too");
  tab2.ws.close();

  // Table displays: only the GM can get the link; a display sees what players see and changes nothing.
  r = await fetch(`${BASE}/api/rooms/${room.id}/display`);
  check(r.status === 401, "only the GM can get the table display link");
  r = await fetch(`${BASE}/api/rooms/${room.id}/display`, { headers: { Cookie: cookie } });
  const { key: displayKey } = await r.json();
  r = await fetch(`${BASE}/api/rooms/${room.id}/display?key=${encodeURIComponent(displayKey)}`);
  const linkOk = (await r.json()).valid;
  r = await fetch(`${BASE}/api/rooms/${room.id}/display?key=nope`);
  check(linkOk === true && (await r.json()).valid === false, "the display link checks out, and a made-up one doesn't");
  const fake = connect(room.id, { uid: "fake" + rid(), name: "Fake", display: "nope" });
  const fakeDisplayHello = await fake.waitFor((m) => m.t === "hello", 1500);
  check(!fakeDisplayHello, "a made-up display link can't connect");
  const secret = { ...base, sceneId: scene2.id, id: "sec" + rid(), x: 105, y: 105, label: "Lurker", hidden: true };
  gm.items({ upsert: [secret] });
  await gm.waitFor((m) => m.t === "items" && m.seq === gm.seq);
  // Opened with the GM's own cookie, as a display window on the GM's computer would be.
  const screen = connect(room.id, { cookie, uid: "screen" + rid(), name: "Screen", display: displayKey });
  const screenHello = await screen.waitFor((m) => m.t === "hello");
  check(
    screenHello?.you.role === "player" && screenHello.you.display === true && screenHello.you.name === "Table display",
    "a display joins as a display, never as the GM, even in the GM's browser",
  );
  check(
    screenHello && !screenHello.items.some((i) => i.id === secret.id) && screenHello.scenes.length === 1,
    "a display gets only what players see",
  );
  const gmPlayers = await gm.waitFor((m) => m.t === "players" && m.players.some((p) => p.display));
  check(Boolean(gmPlayers), "the GM sees that a display is connected");
  gm.clear();
  screen.send({ t: "items", seq: 1, patch: [{ id: dungeonToken.id, set: { x: 999 } }] });
  screen.send({ t: "chat", seq: 2, text: "from the screen" });
  await sleep(300);
  check(
    !gm.msgs.some((m) => (m.t === "items" && m.patch?.some((p) => p.id === dungeonToken.id)) || m.t === "chat"),
    "nothing a display sends is applied",
  );
  alice.clear();
  screen.clear();
  gm.send({ t: "eph", e: { k: "view", sceneId: scene2.id, rect: [10, 20, 300, 200] } });
  const view = await screen.waitFor((m) => m.t === "eph" && m.e.k === "view");
  await sleep(150);
  check(
    view?.e.rect?.join() === "10,20,300,200" && !alice.msgs.some((m) => m.t === "eph" && m.e.k === "view"),
    "the GM's view reaches displays, and never players",
  );
  screen.clear();
  gm.send({ t: "eph", e: { k: "view", sceneId: sceneId, rect: [0, 0, 50, 50] } });
  alice.send({ t: "eph", e: { k: "view", sceneId: scene2.id, rect: [0, 0, 50, 50] } });
  await sleep(300);
  check(!screen.msgs.some((m) => m.t === "eph"), "views of a scene players can't see, or from a player, don't reach displays");
  // The GM's ping on the live scene reaches the display and players; anything but true isn't passed on.
  screen.clear();
  alice.clear();
  gm.send({ t: "eph", e: { k: "pointer", sceneId: scene2.id, x: 40, y: 50, ping: true } });
  const screenPing = await screen.waitFor((m) => m.t === "eph" && m.e.k === "pointer");
  const alicePing = await alice.waitFor((m) => m.t === "eph" && m.e.k === "pointer");
  screen.clear();
  gm.send({ t: "eph", e: { k: "pointer", sceneId: scene2.id, x: 41, y: 51, ping: "yes" } });
  const plain = await screen.waitFor((m) => m.t === "eph" && m.e.k === "pointer");
  check(
    screenPing?.e.ping === true && screenPing.e.x === 40 && alicePing?.e.ping === true && plain && !("ping" in plain.e),
    "the GM's ping reaches the table display and players, and only a real ping is passed on as one",
  );
  const late = connect(room.id, { uid: "late" + rid(), name: "Late", display: displayKey, v: 3 });
  const lateView = await late.waitFor((m) => m.t === "eph" && m.e.k === "view");
  check(lateView?.e.rect?.join() === "10,20,300,200", "a display that connects later starts where the GM pointed");
  gm.items({ delete: [secret.id] });
  late.ws.close();
  fake.ws.close();

  // Built maps. Only the GM builds; players get the build but never its secret doors;
  // tabs still running old code get none of it and are asked to reload.
  const tid = (cx, cy, s) => `t${cx < 0 ? "m" + -cx : cx}_${cy < 0 ? "m" + -cy : cy}_${s}`;
  const noCells = ".".repeat(256);
  const noEdges = ".".repeat(512);
  const chunk = {
    id: tid(0, 0, scene2.id),
    sceneId: scene2.id,
    kind: "terrain",
    z: 0,
    owner: "someone",
    cx: 0,
    cy: 0,
    cells: "s".repeat(16) + noCells.slice(16),
    edges: "d" + noEdges.slice(1),
    stamps: [["table", 2, 0, 1, 2]],
  };
  const carol = connect(room.id, { uid: "carol" + rid(), name: "Carol", v: 3 });
  const dave = connect(room.id, { uid: "dave" + rid(), name: "Dave" });
  const gm2 = connect(room.id, { cookie, uid: "gm2" + rid(), name: "GM tab", v: 3 });
  await carol.waitFor((m) => m.t === "hello");
  await dave.waitFor((m) => m.t === "hello");
  // Told as soon as it connects (it's on old code), before there's anything built.
  const daveWarned = await dave.waitFor((m) => m.t === "error" && /Reload/.test(m.message));
  await gm2.waitFor((m) => m.t === "hello");
  carol.items({ upsert: [chunk] });
  const refusedBuild = await carol.waitFor((m) => m.t === "items" && m.refused?.includes(chunk.id));
  check(refusedBuild?.delete?.includes(chunk.id), "a player can't build");
  carol.clear();
  dave.clear();
  gm.clear();
  gm2.items({ upsert: [chunk] });
  const gotChunk = await carol.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === chunk.id));
  check(gotChunk?.upsert.find((i) => i.id === chunk.id)?.owner === "@gm", "a player gets the GM's build, and it's always the GM's");
  await sleep(300);
  check(
    Boolean(daveWarned) &&
      !dave.msgs.some((m) => m.t === "items" && m.upsert?.some((i) => i.kind === "terrain")) &&
      !gm.msgs.some((m) => m.t === "items" && m.upsert?.some((i) => i.kind === "terrain")),
    "tabs on old code (a player's, the GM's) get no terrain, and are asked to reload",
  );
  gm2.clear();
  const wrongId = { ...chunk, id: tid(1, 0, scene2.id) };
  const inPlainSight = { ...chunk, id: tid(0, 1, scene2.id), cy: 1, edges: "s" + noEdges.slice(1) };
  gm2.items({ upsert: [wrongId, inPlainSight] });
  const refusedChunks = await gm2.waitFor((m) => m.t === "items" && m.seq === gm2.seq);
  check(
    refusedChunks?.refused?.includes(wrongId.id) && refusedChunks.refused.includes(inPlainSight.id),
    "a chunk under the wrong id, or with a secret door in plain sight, is refused",
  );
  const marker = {
    id: "sd" + rid(),
    sceneId: scene2.id,
    kind: "terrain",
    z: 0,
    cx: 0,
    cy: 0,
    cells: noCells,
    edges: "s" + noEdges.slice(1),
    stamps: [],
    hidden: true,
  };
  carol.clear();
  gm2.items({ upsert: [marker], patch: [{ id: chunk.id, set: { edges: "w" + noEdges.slice(1) } }] });
  const markerEcho = await gm2.waitFor((m) => m.t === "items" && m.seq === gm2.seq);
  const wallNews = await carol.waitFor((m) => m.t === "items" && m.patch?.some((p) => p.id === chunk.id));
  check(markerEcho?.upsert?.some((i) => i.id === marker.id) && !markerEcho.refused, "the GM makes a secret door");
  check(
    Boolean(wallNews) && !carol.msgs.some((m) => JSON.stringify(m).includes(marker.id)),
    "players see the door become a wall, and never receive the secret door",
  );
  carol.clear();
  gm2.items({ patch: [{ id: marker.id, set: { edges: noEdges.slice(0, 16) + "s" + noEdges.slice(17) } }] });
  await gm2.waitFor((m) => m.t === "items" && m.seq === gm2.seq);
  await sleep(200);
  check(!carol.msgs.some((m) => m.t === "items"), "moving a secret door tells players nothing at all");
  carol.clear();
  carol.items({ patch: [{ id: marker.id, set: {} }] });
  carol.items({ upsert: [{ ...marker, hidden: false }] });
  carol.items({ patch: [{ id: chunk.id, set: { cells: noCells } }] });
  carol.send({ t: "items", seq: 1, upsert: [marker], patch: [{ id: marker.id, set: {} }] });
  await sleep(500);
  const leaked = carol.msgs.some((m) => m.t === "items" && (m.upsert ?? []).some((i) => i.id === marker.id || i.hidden));
  check(!leaked, "probing for a secret door (patches, upserts, a resent message) never returns it");
  check(
    carol.msgs.some((m) => m.t === "items" && m.refused?.includes(chunk.id) && m.upsert?.some((i) => i.id === chunk.id)),
    "a player can't change the build (refused and corrected)",
  );
  // Objects turned to any 5 degrees and sized in quarter squares (protocol 3) are kept as sent.
  carol.clear();
  const fine = [
    ["table", 2, 0, 1, 1.5, 15],
    ["rock", 5, 5, 0, 0.5],
  ];
  gm2.items({ patch: [{ id: chunk.id, set: { stamps: fine } }] });
  const fineEcho = await gm2.waitFor((m) => m.t === "items" && m.seq === gm2.seq);
  const fineNews = await carol.waitFor((m) => m.t === "items" && m.patch?.some((p) => p.id === chunk.id && p.set.stamps));
  check(
    fineEcho && !fineEcho.refused && JSON.stringify(fineNews?.patch.find((p) => p.id === chunk.id).set.stamps) === JSON.stringify(fine),
    "objects keep a fine angle and a quarter-square size",
  );
  let allRefused = true;
  for (const bad of [
    [["table", 2, 0, 1, 1.5, 0]],
    [["table", 2, 0, 1, 3.25]],
    [["table", 2, 0, 1, 0.3]],
    [["table", 2, 0, 1, 1, 15, 0]],
    [["table", 2, 0, 1, 1, 90]],
    [["table", 2, 0, 4, 1]],
  ]) {
    gm2.items({ patch: [{ id: chunk.id, set: { stamps: bad } }] });
    const answer = await gm2.waitFor((m) => m.t === "items" && m.seq === gm2.seq);
    const corrected = answer?.upsert?.find((i) => i.id === chunk.id);
    if (!answer?.refused?.includes(chunk.id) || JSON.stringify(corrected?.stamps) !== JSON.stringify(fine)) allRefused = false;
  }
  check(allRefused, "malformed objects are refused and corrected");
  // Dungeon's objects ("d:<id>", protocol 5), in a chunk of their own: tabs on code from
  // before them (Carol on 3, Fran on 4) aren't sent the chunk and are asked to reload; an id
  // Dungeon doesn't have is refused.
  const gm5 = connect(room.id, { cookie, uid: "gm5" + rid(), name: "GM tab", v: 5 });
  const erin = connect(room.id, { uid: "erin" + rid(), name: "Erin", v: 5 });
  // On this build (b) but protocol 4, so nothing has made her reload yet.
  const fran = connect(room.id, { uid: "fran" + rid(), name: "Fran", v: 4, b: gmHello.build });
  await gm5.waitFor((m) => m.t === "hello");
  await erin.waitFor((m) => m.t === "hello");
  await fran.waitFor((m) => m.t === "hello");
  carol.clear();
  fran.clear();
  const dungeonChunk = { ...chunk, id: tid(2, 0, scene2.id), cx: 2, cells: noCells, edges: noEdges, stamps: [["d:oak-tree", 3, 3, 0, 3], ["d:dining-table", 8, 8, 1, 2.5, 15]] };
  gm5.items({ upsert: [dungeonChunk] });
  const dEcho = await gm5.waitFor((m) => m.t === "items" && m.seq === gm5.seq);
  const dGot = await erin.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === dungeonChunk.id));
  check(
    dEcho && !dEcho.refused && JSON.stringify(dGot?.upsert.find((i) => i.id === dungeonChunk.id)?.stamps) === JSON.stringify(dungeonChunk.stamps),
    "the GM places Dungeon's objects, and a player on new code gets them as placed",
  );
  await sleep(300);
  const seenOld = (t) => t.msgs.some((m) => JSON.stringify(m).includes("d:oak-tree"));
  const toldOld = (t) => t.msgs.some((m) => m.t === "error" && /Reload/.test(m.message));
  // Carol was told to reload when she joined (the compass was already too new for her), and
  // a tab is told once; Fran, on 4, had nothing withheld until now.
  check(!seenOld(carol) && !seenOld(fran) && toldOld(fran), "tabs on code from before Dungeon's objects aren't sent them, and are asked to reload");
  gm5.items({ patch: [{ id: dungeonChunk.id, set: { stamps: [["d:no-such-thing", 0, 0, 0, 1]] } }] });
  const unknown = await gm5.waitFor((m) => m.t === "items" && m.seq === gm5.seq);
  check(unknown?.refused?.includes(dungeonChunk.id), "an object Dungeon doesn't have is refused");
  // Dungeon's textures: an index a cell into the chunk's palette, gated the same way.
  const texChunk = { ...chunk, id: tid(3, 0, scene2.id), cx: 3, cells: "gs" + noCells.slice(2), edges: noEdges, stamps: [], tex: "01" + noCells.slice(2), pal: ["meadow", "flagstone"] };
  gm5.items({ upsert: [texChunk] });
  const tEcho = await gm5.waitFor((m) => m.t === "items" && m.seq === gm5.seq);
  const tGot = await erin.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === texChunk.id));
  check(
    tEcho && !tEcho.refused && tGot?.upsert.find((i) => i.id === texChunk.id)?.pal?.join() === "meadow,flagstone",
    "the GM paints with Dungeon's textures, and a player on new code gets them",
  );
  await sleep(300);
  check(!fran.msgs.some((m) => JSON.stringify(m).includes(texChunk.id)), "a tab on code from before Dungeon's textures isn't sent them");
  gm5.items({ patch: [{ id: texChunk.id, set: { tex: "02" + noCells.slice(2), pal: ["meadow", "flagstone"] } }] });
  const badTex = await gm5.waitFor((m) => m.t === "items" && m.seq === gm5.seq);
  check(badTex?.refused?.includes(texChunk.id), "textures that don't match their palette are refused");
  // Objects off the grid (a column or row in sixteenths of a square), and more than 64 in a
  // chunk, need protocol 6: a tab on 5 (Hal) isn't sent such a chunk, can't change it, and
  // is asked to reload; a chunk of 64 on the grid still reaches him.
  const gm6 = connect(room.id, { cookie, uid: "gm6" + rid(), name: "GM tab", v: 6 });
  const gina = connect(room.id, { uid: "gina" + rid(), name: "Gina", v: 6 });
  // On this build but protocol 5, so nothing has made him reload yet.
  const hal = connect(room.id, { uid: "hal" + rid(), name: "Hal", v: 5, b: gmHello.build });
  await gm6.waitFor((m) => m.t === "hello");
  await gina.waitFor((m) => m.t === "hello");
  await hal.waitFor((m) => m.t === "hello");
  hal.clear();
  const freeChunk = { ...chunk, id: tid(4, 0, scene2.id), cx: 4, cells: noCells, edges: noEdges, stamps: [["chair", 2.5, 3.0625, 0, 1], ["d:dining-table", 8, 8.25, 1, 2.5, 15]] };
  gm6.items({ upsert: [freeChunk] });
  const fEcho = await gm6.waitFor((m) => m.t === "items" && m.seq === gm6.seq);
  const fGot = await gina.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === freeChunk.id));
  check(
    fEcho && !fEcho.refused && JSON.stringify(fGot?.upsert.find((i) => i.id === freeChunk.id)?.stamps) === JSON.stringify(freeChunk.stamps),
    "the GM places objects off the grid, and a player on new code gets them where they were placed",
  );
  const rocks = (n) => Array.from({ length: n }, (_, i) => ["rock", i % 16, Math.floor(i / 16) % 16, 0, 0.5]);
  const gridChunk = { ...chunk, id: tid(5, 0, scene2.id), cx: 5, cells: noCells, edges: noEdges, stamps: rocks(64) };
  const denseChunk = { ...chunk, id: tid(6, 0, scene2.id), cx: 6, cells: noCells, edges: noEdges, stamps: rocks(256) };
  gm6.items({ upsert: [gridChunk, denseChunk] });
  const mEcho = await gm6.waitFor((m) => m.t === "items" && m.seq === gm6.seq);
  const mGot = await gina.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === denseChunk.id));
  const halGrid = await hal.waitFor((m) => m.t === "items" && m.upsert?.some((i) => i.id === gridChunk.id));
  check(
    mEcho && !mEcho.refused && mGot?.upsert.find((i) => i.id === denseChunk.id)?.stamps.length === 256 && Boolean(halGrid),
    "a chunk holds 256 objects for tabs on new code, and one of 64 on the grid still reaches a tab on 5",
  );
  await sleep(300);
  const seenFree = hal.msgs.some((m) => JSON.stringify(m).includes(freeChunk.id) || JSON.stringify(m).includes(denseChunk.id));
  const toldHal = hal.msgs.some((m) => m.t === "error" && /Reload/.test(m.message));
  check(!seenFree && toldHal, "a tab on code from before objects off the grid isn't sent them, and is asked to reload");
  gm5.clear();
  gm5.items({ patch: [{ id: freeChunk.id, set: { stamps: [["chair", 2, 3, 0, 1]] } }] });
  const old5 = await gm5.waitFor((m) => m.t === "items" && m.seq === gm5.seq);
  check(old5?.refused?.includes(freeChunk.id), "a GM tab on 5 can't change a chunk with objects off the grid");
  gm6.items({ patch: [{ id: freeChunk.id, set: { stamps: [["chair", 1.03, 0, 0, 1]] } }] });
  const finer = await gm6.waitFor((m) => m.t === "items" && m.seq === gm6.seq);
  gm6.items({ patch: [{ id: denseChunk.id, set: { stamps: rocks(257) } }] });
  const over = await gm6.waitFor((m) => m.t === "items" && m.seq === gm6.seq);
  check(
    finer?.refused?.includes(freeChunk.id) && over?.refused?.includes(denseChunk.id),
    "a position finer than a sixteenth of a square, and a 257th object in a chunk, are refused",
  );
  gm6.items({ delete: [freeChunk.id, gridChunk.id, denseChunk.id] });
  await gm6.waitFor((m) => m.t === "items" && m.seq === gm6.seq);
  gm6.ws.close();
  gina.ws.close();
  hal.ws.close();
  gm5.items({ delete: [dungeonChunk.id, texChunk.id] });
  await gm5.waitFor((m) => m.t === "items" && m.seq === gm5.seq);
  gm5.ws.close();
  erin.ws.close();
  fran.ws.close();
  // Chunk ids can be worked out: a player asking about one learns nothing either way.
  carol.clear();
  const built = tid(0, 0, sceneId);
  gm2.items({ upsert: [{ ...chunk, id: built, sceneId }] });
  await gm2.waitFor((m) => m.t === "items" && m.seq === gm2.seq);
  carol.items({ upsert: [{ id: built }] });
  carol.items({ upsert: [{ id: tid(5, 5, sceneId) }] });
  await sleep(400);
  const answers = carol.msgs.filter((m) => m.t === "items" && m.seq !== undefined);
  check(
    answers.length === 2 && answers.every((m) => m.refused?.length === 1 && m.delete?.length === 1 && !m.upsert),
    "a player probing chunk ids on a scene they can't see gets the same answer whether it's built or not",
  );
  gm2.items({ delete: [built] });
  // A tab on old code can't send terrain (it would never be sent it, or corrected).
  const gmOld = connect(room.id, { cookie, uid: "gmold" + rid(), name: "Old GM tab" });
  await gmOld.waitFor((m) => m.t === "hello");
  gmOld.clear();
  const oldMarker = { ...marker, id: "old" + rid() };
  gmOld.items({ upsert: [oldMarker], patch: [{ id: chunk.id, set: { cells: noCells } }] });
  const oldAnswer = await gmOld.waitFor((m) => m.t === "items" && m.seq === gmOld.seq);
  check(
    oldAnswer?.refused?.includes(oldMarker.id) && oldAnswer.refused.includes(chunk.id) && oldAnswer.delete?.includes(oldMarker.id),
    "a GM tab on old code can't create or change terrain, and its copy is corrected",
  );
  gmOld.ws.close();
  // A tab on this build but speaking protocol 2 (from before objects could turn freely) would
  // write objects back without their angle: it's old code too.
  const gmV2 = connect(room.id, { cookie, uid: "gmv2" + rid(), name: "v2 GM tab", v: 2, b: gmHello.build });
  const gmV2Hello = await gmV2.waitFor((m) => m.t === "hello");
  const gmV2Warned = await gmV2.waitFor((m) => m.t === "error" && /Reload/.test(m.message));
  gmV2.clear();
  gmV2.items({ patch: [{ id: chunk.id, set: { cells: noCells } }] });
  const gmV2Answer = await gmV2.waitFor((m) => m.t === "items" && m.seq === gmV2.seq);
  check(
    gmV2Hello &&
      !gmV2Hello.items.some((i) => i.kind === "terrain") &&
      Boolean(gmV2Warned) &&
      gmV2Answer?.refused?.includes(chunk.id),
    "a tab on the code from before objects could turn freely (v2) is old code too: no terrain, can't write it, asked to reload",
  );
  gmV2.ws.close();
  const carol2 = connect(room.id, { uid: "carol" + rid(), name: "Carol again", v: 3 });
  const carolHello = await carol2.waitFor((m) => m.t === "hello");
  check(
    carolHello?.items.some((i) => i.id === chunk.id) && !carolHello.items.some((i) => i.id === marker.id || i.hidden),
    "a player joining gets the build without its secret doors",
  );
  const gm3 = connect(room.id, { cookie, uid: "gm3" + rid(), name: "GM tab 3", v: 3 });
  const gm3Hello = await gm3.waitFor((m) => m.t === "hello");
  check(gm3Hello?.items.some((i) => i.id === marker.id), "the GM gets the secret doors");
  const dave2 = connect(room.id, { uid: "dave" + rid(), name: "Dave again" });
  const dave2Hello = await dave2.waitFor((m) => m.t === "hello");
  const dave2Warned = await dave2.waitFor((m) => m.t === "error" && /Reload/.test(m.message));
  check(
    dave2Hello && !dave2Hello.items.some((i) => i.kind === "terrain") && Boolean(dave2Warned),
    "a tab on old code joining gets no terrain, and is asked to reload",
  );
  carol2.clear();
  dave2.clear();
  gm2.send({ t: "scene.activate", id: sceneId, seq: ++gm2.seq });
  await carol2.waitFor((m) => m.t === "scene.active" && m.id === sceneId);
  gm2.send({ t: "scene.activate", id: scene2.id, seq: ++gm2.seq });
  const carolActive = await carol2.waitFor((m) => m.t === "scene.active" && m.id === scene2.id);
  const daveActive = await dave2.waitFor((m) => m.t === "scene.active" && m.id === scene2.id);
  check(
    carolActive?.items.some((i) => i.id === chunk.id) &&
      !carolActive.items.some((i) => i.id === marker.id) &&
      daveActive &&
      !daveActive.items.some((i) => i.kind === "terrain"),
    "showing a built scene sends players its build (not to old code, and never the secret doors)",
  );
  // A table display on old code shows no messages, so the GM is told to reload it.
  gm2.clear();
  const oldScreen = connect(room.id, { uid: "oldscreen" + rid(), name: "Old screen", display: displayKey });
  const oldScreenHello = await oldScreen.waitFor((m) => m.t === "hello");
  const gmTold = await gm2.waitFor((m) => m.t === "error" && /table display/.test(m.message));
  check(
    oldScreenHello && !oldScreenHello.items.some((i) => i.kind === "terrain") && Boolean(gmTold),
    "a table display on old code gets no terrain, and the GM is told to reload it",
  );
  const gmLater = connect(room.id, { cookie, uid: "gmlater" + rid(), name: "GM later", v: 3 });
  const toldLater = await gmLater.waitFor((m) => m.t === "error" && /table display/.test(m.message));
  check(Boolean(toldLater), "a GM who connects later is told about the out-of-date display too");
  gmLater.ws.close();
  oldScreen.ws.close();
  gm2.items({ delete: [chunk.id, marker.id] });
  const cleared = await carol2.waitFor((m) => m.t === "items" && m.delete?.includes(chunk.id));
  check(Boolean(cleared) && !cleared.delete.includes(marker.id), "clearing the build removes it for players");
  for (const c of [carol, carol2, dave, dave2, gm2, gm3]) c.ws.close();

  // reconnect
  const alice2 = connect(room.id, { uid: "alice" + rid(), name: "Alice again" });
  const hello2 = await alice2.waitFor((m) => m.t === "hello");
  check(
    hello2?.scenes.length === 1 && hello2.items.every((i) => i.sceneId === scene2.id) && hello2.messages.every((m) => !m.private),
    "a late joiner sees only the live scene and public chat",
  );
  alice2.ws.close();

  // The table's voice chat is shared by every room: against the live site these checks would
  // join the real voice chat (and fill it), so they run on a local server only.
  const local = /^http:\/\/(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(BASE);
  if (!local) console.log("  skip  voice chat: the live table's voice chat is shared by every room");
  else {
  // voice chat (the table's, shared by every room): the server says who's in it and passes calls' signals between them
  const vGm = voiceConnect(room.id, { cookie, uid: "vgm" + rid(), name: "Voice GM" });
  const vAl = voiceConnect(room.id, { uid: "val" + rid(), name: "Voice Al" });
  const vOut = voiceConnect(room.id, { uid: "vout" + rid(), name: "Not in voice" });
  const [vGmHello, vAlHello, vOutHello] = await Promise.all([vGm, vAl, vOut].map((c) => c.waitFor((m) => m.t === "voice.hello")));
  vGm.send({ t: "voice", on: true });
  const ice = await vGm.waitFor((m) => m.t === "ice");
  check(Array.isArray(ice?.servers) && ice.servers.some((s) => s.urls.some((u) => u.startsWith("stun:"))), "joining voice hands out the STUN (and TURN) servers");
  check(ice?.servers.every((s) => s.urls.every((u) => !/:53(\?|$)/.test(u))) ?? false, "no server on port 53, which browsers block");
  const outSees = await vOut.waitFor((m) => m.t === "voice" && m.peers.length === 1);
  check(outSees?.peers[0].connId === vGmHello.you.connId && outSees.peers[0].muted === false, "everyone hears who's in voice, muted or not");
  vAl.send({ t: "voice", on: true, muted: true });
  const both = await vGm.waitFor((m) => m.t === "voice" && m.peers.length === 2);
  check(both?.peers.some((p) => p.connId === vAlHello.you.connId && p.muted), "a second person joins, muted");
  vGm.clear();
  vAl.clear();
  const offer = { type: "offer", sdp: "v=0\r\no=- 1 2 IN IP4 127.0.0.1\r\ns=-\r\n", extra: "dropped" };
  vGm.send({ t: "rtc", to: vAlHello.you.connId, d: { sdp: offer } });
  const got = await vAl.waitFor((m) => m.t === "rtc");
  check(got?.from === vGmHello.you.connId && got.d.sdp.type === "offer" && got.d.sdp.extra === undefined, "an offer reaches the other person in voice, cleaned");
  vGm.send({ t: "rtc", to: vOutHello.you.connId, d: { sdp: offer } });
  vOut.send({ t: "rtc", to: vGmHello.you.connId, d: { sdp: offer } });
  vGm.send({ t: "rtc", to: vAlHello.you.connId, d: { sdp: { type: "rollback", sdp: "x" } } });
  vGm.send({ t: "rtc", to: vAlHello.you.connId, d: { ice: { candidate: "candidate:1 1 udp 1 10.0.0.1 5000 typ host", sdpMid: "0", sdpMLineIndex: 0 } } });
  const cand = await vAl.waitFor((m) => m.t === "rtc" && m.d.ice);
  check(Boolean(cand) && vAl.msgs.filter((m) => m.t === "rtc").length === 2, "a route arrives too; nothing malformed does");
  check(!(await vOut.waitFor((m) => m.t === "rtc", 300)) && !vGm.msgs.some((m) => m.t === "rtc"), "signals only pass between two people in voice");
  vAl.send({ t: "voice", on: true, muted: false });
  const unmuted = await vGm.waitFor((m) => m.t === "voice" && m.peers.every((p) => !p.muted));
  check(Boolean(unmuted), "unmuting tells everyone");
  vAl.ws.close();
  const alGone = await vGm.waitFor((m) => m.t === "voice" && m.peers.length === 1 && m.peers[0].connId === vGmHello.you.connId);
  check(Boolean(alGone), "closing the page leaves voice chat");
  const vLate = voiceConnect(room.id, { uid: "vlate" + rid(), name: "Late" });
  await vLate.waitFor((m) => m.t === "voice.hello");
  const lateSees = await vLate.waitFor((m) => m.t === "voice");
  check(lateSees?.peers.length === 1, "someone joining the room hears who's in voice");
  // Eight at a time: the ninth is told it's full.
  const crowd = Array.from({ length: 8 }, (_, i) => voiceConnect(room.id, { uid: "vc" + i + rid(), name: "Crowd " + i }));
  await Promise.all(crowd.map((c) => c.waitFor((m) => m.t === "voice.hello")));
  for (const c of crowd.slice(0, 7)) c.send({ t: "voice", on: true });
  await vGm.waitFor((m) => m.t === "voice" && m.peers.length === 8);
  crowd[7].send({ t: "voice", on: true });
  const full = await crowd[7].waitFor((m) => m.t === "voice.refused");
  check(Boolean(full) && !crowd[7].msgs.some((m) => m.t === "ice"), "voice chat takes eight at a time");
  vGm.clear();
  vGm.send({ t: "voice", on: false });
  const gmLeft = await vOut.waitFor((m) => m.t === "voice" && m.peers.length === 7 && !m.peers.some((p) => p.connId === vGmHello.you.connId));
  check(Boolean(gmLeft), "leaving voice tells everyone");
  for (const c of [vGm, vOut, vLate, ...crowd]) c.ws.close();
  }

  // sending everyone to another room: every tab there is told where, the GM only
  r = await fetch(`${BASE}/api/rooms`, { method: "POST", headers: { Cookie: cookie }, body: JSON.stringify({ name: "Smoke test room 2" }) });
  const room2 = await r.json();
  const gGm = connect(room.id, { cookie, uid: "ggm" + rid(), name: "Goto GM" });
  const gPl = connect(room.id, { uid: "gpl" + rid(), name: "Goto player" });
  await Promise.all([gGm, gPl].map((c) => c.waitFor((m) => m.t === "hello")));
  gPl.send({ t: "room.goto", to: room2.id, seq: 1 });
  check(Boolean(await gPl.waitFor((m) => m.t === "error" && /Only the GM/.test(m.message))), "only the GM can send everyone to another room");
  gGm.send({ t: "room.goto", to: room2.id, seq: 1 });
  const told = await gPl.waitFor((m) => m.t === "goto");
  check(told?.room.id === room2.id && told.room.name === "Smoke test room 2", "the GM sends everyone to another room, by name");
  const strange = voiceConnect("Nope00000000", { uid: "nope" + rid(), name: "Nope" });
  await sleep(500);
  check(!strange.msgs.some((m) => m.t === "voice.hello"), "voice chat needs the id of a room that exists");
  for (const c of [gGm, gPl, strange]) c.ws.close();
  let viaRoom2 = null;
  let watcher = null;
  if (local) {
    const gmVoice = voiceConnect(room2.id, { cookie, uid: "gv" + rid(), name: "GM voice" });
    const forged = voiceConnect(room2.id, { uid: "fv" + rid(), name: "Forged", headers: { "X-Tabletop-Role": "gm" } });
    const [gmHi, forgedHi] = await Promise.all([gmVoice, forged].map((c) => c.waitFor((m) => m.t === "voice.hello")));
    check(gmHi?.you.role === "gm" && forgedHi?.you.role === "player", "voice chat knows the GM by the cookie, not by a header the browser sends");
    gmVoice.ws.close();
    forged.ws.close();
    viaRoom2 = voiceConnect(room2.id, { uid: "v2" + rid(), name: "Via room 2" });
    watcher = voiceConnect(room.id, { uid: "vw" + rid(), name: "Watcher" });
    await Promise.all([viaRoom2, watcher].map((c) => c.waitFor((m) => m.t === "voice.hello")));
    viaRoom2.send({ t: "voice", on: true });
    await watcher.waitFor((m) => m.t === "voice" && m.peers.some((p) => p.name === "Via room 2"));
  }
  r = await fetch(`${BASE}/api/rooms/${room2.id}`, { method: "DELETE", headers: { Cookie: cookie } });
  check(r.ok, "the second room is deleted again");
  if (local) {
    const gone = await watcher.waitFor((m) => m.t === "voice" && !m.peers.some((p) => p.name === "Via room 2"));
    await sleep(300);
    check(Boolean(gone) && viaRoom2.closeCode === 4410, "deleting a room takes its people off voice chat and disconnects them");
    const late2 = voiceConnect(room2.id, { uid: "l2" + rid(), name: "Late" });
    await sleep(500);
    check(!late2.msgs.some((m) => m.t === "voice.hello"), "a deleted room's link no longer gets into voice chat");
    for (const c of [watcher, late2]) c.ws.close();
  }

  await exploreChecks(cookie);

  // deletion
  r = await fetch(`${BASE}/api/rooms/${room.id}`, { method: "DELETE", headers: { Cookie: cookie } });
  check(r.ok, "GM deletes the room");
  await sleep(300);
  check(alice.closeCode === 4410 && gm.closeCode === 4410, "everyone in the room is disconnected with the 'deleted' code");
  r = await fetch(`${BASE}/api/files/${room.id}/${asset.id}`);
  check(r.status === 404, "the room's images are gone from storage");
  const ghost = connect(room.id, { uid: "ghost" + rid(), name: "Ghost" });
  const nf = await ghost.waitFor((m) => m.t === "closed");
  for (let i = 0; i < 50 && ghost.closeCode === null; i++) await sleep(100);
  const ghostOk = nf?.reason === "notfound" && ghost.closeCode === 4404;
  check(ghostOk, "joining a deleted room says not found");
  if (!ghostOk) console.log(`        got message ${JSON.stringify(ghost.msgs)} and close code ${ghost.closeCode}`);

  r = await fetch(`${BASE}/api/rooms`, { headers: { Cookie: cookie } });
  const list = await r.json();
  check(!list.some((x) => x.id === room.id), "the room is gone from the GM's list");

  if (BASE.startsWith("https://")) {
    r = await fetch(BASE.replace(/^https:/, "http:") + "/r/abc", { redirect: "manual" });
    check(r.status === 308 && r.headers.get("location")?.startsWith("https://"), "plain HTTP is sent to HTTPS");
  }
  if (process.env.THROTTLE === "1") {
    const tries = await Promise.all(
      Array.from({ length: 25 }, () =>
        fetch(`${BASE}/api/login`, { method: "POST", body: JSON.stringify({ password: "wrong-" + rid() }) }).then((x) => x.status),
      ),
    );
    const wrong = tries.filter((c) => c === 401).length;
    check(wrong <= 10 && tries.filter((c) => c === 429).length >= 15, `25 guesses at once get at most 10 tries (got ${wrong})`);
  }

  for (const c of [gm, alice, bob, ghost, faker, screen]) {
    try {
      c.ws.close();
    } catch {
      // already closed
    }
  }
  console.log(failures ? `\n${failures} check(s) failed` : "\nAll checks passed");
  process.exit(failures ? 1 : 0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
