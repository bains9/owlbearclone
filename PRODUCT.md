# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **The GM** runs a tabletop role-playing campaign for a small group. Before a session they make rooms, bring in maps (uploads, Universal VTT files, Owlbear Rodeo backups, or maps from Dungeon, the map maker beside Table), place monsters and NPCs, and set up fog, lighting, sound and the calendar. During a session they run everything at once: reveal the map, move tokens, roll in secret, track initiative and hit points, cast spells on the map, and keep an eye on chat and voice.
- **The players**, each joining a room from a link the GM sends: no account, just a name and a colour. They move their own tokens, roll dice, read their character's card (hit points, armour, attacks, spells), cast from it, chat and talk.
- **A table display**: the map alone on a TV or second screen, as the players see it, for the group when they meet in person.

The group plays both online, each at home, and in person round one table, and it varies from session to session. They play on laptops and desktops, on tablets and iPads, and with the map on a TV. Some of their devices are older or slower.

## Product Purpose

A private virtual tabletop for one group's campaign, in the spirit of Owlbear Rodeo, built and run by the group itself. It exists so the GM has the tools their campaign needs (the group's own rules, spells and calendar, their own maps) and so the players need nothing but a link.

Success is a session where nobody thinks about the software: the GM finds every control without hunting, players never get lost, nothing secret leaks to a player's screen, and no change is ever lost or applied twice.

## Positioning

It carries the group's own rules rather than a generic system: two d10s to hit with their crits, advantage as the whole roll made twice, spell points, rests, and character sheets read live from the group's spreadsheets. It also shares one drawing library and one file format with Dungeon, so a map made there comes into Table whole: walls, doors, lights, heights, seasons and its 3D view.

## Operating Context

- One Cloudflare Worker with Durable Objects (a room each, plus a directory) and an R2 bucket for images. The client is Preact with a Konva canvas for the map and three.js for the 3D view and 3D dice.
- Sessions mix online play (Table's own voice chat, or another voice app) and in-person play (a laptop for the GM, the table display on a TV, players on tablets or laptops).
- The GM signs in with Google (a fixed list of accounts) or a password. Players never sign in.
- Each page knows its build: an out-of-date tab is told to reload, and a table display reloads itself.

## Capabilities and Constraints

**Surfaces, and what a visitor there is trying to do (impeccable mode):**

| Surface | Who | Mode |
|---|---|---|
| Start page (`/`): join a game by link, GM sign-in, and the GM's list of rooms | Everyone | Operate |
| Join screen: a name and a colour before entering a room | Players | Operate |
| The room, the play screen: the map, the tools rail, the top bar, the side panels (Chat & dice, Tokens & images with Party, Monsters, NPCs and Maps, Initiative, Calendar, Sound, Campaign notes, Handouts, Scenes, Room settings), the selection bar, character and monster cards, the Spells, Build, Fog, Draw and Measure tools, voice chat | GM and players | Operate |
| The map in 3D (inside the room; also framed by Dungeon as its builder's 3D view, `/look3d`) | GM and players | Operate |
| Table display: the map alone on a second screen | The group, in person | Experience: the map fills the screen and the interface recedes |
| The guide (`/guide`): step by step for players and the GM, newest changes first | Everyone | Read |

The start page is a utility today. If the planned public release gives it the job of explaining Table to strangers, that part becomes a Persuade surface of its own; the room, the editor-like tools and the guide never do.

**Constraints:**

- **Never forked.** Table and Dungeon are never forked and always compatible. Dungeon's drawing library is copied into Table only by its sync script, and tests fail on any drift. File formats stay readable both ways. A feature both could use is built once and shared.
- **Secrets stay on the GM's side.** Hidden tokens, secret doors, GM-only labels and hidden rolls are never sent to players' browsers. Design must never rely on hiding something with CSS alone.
- **Dark by design.** The room is a dark interface around a bright map. There is no light theme.
- **Older and slower devices** must still run a session: the board, the 3D view and the dice all have lighter paths, and per-device settings turn off seasons and the 3D view.
- **Touch matters.** Tablets are in regular use, so nothing important can depend on hover or a right-click alone.
- **The public release** (planned in stages, nothing published yet): nothing in the code says whose table it is. Real names, the table's own address and campaign details live in a local settings file, never in the repository, and a private-words check fails the tests and the deploy if one turns up. Still undecided: the public name, the licence, the owning account, how rules systems other than the group's handbook are offered, and whether Dungeon goes public too.

## Brand Commitments

- The name shown in the app is **Tabletop**, with its logo: a d20 inside a hexagon, outlined in the accent colour.
- Words are plain and direct, in Canadian spelling ("colour", "metres"). Buttons and the guide use the same labels, and the guide quotes them exactly.
- Monster and NPC icons are from game-icons.net (CC BY 3.0, credited in the repository). Interface icons are Lucide.

## Evidence on Hand

- The guide (`src/client/guide.ts`), with a dated What's new list of every user-visible change.
- The test suite, the layout check (`npm run smoke:layout`: phone, tablet and laptop sizes) and the end-to-end smoke test.
- No testimonials, outside users, pricing or public claims exist. Do not invent any.

## Product Principles

1. **The GM never hunts.** Mid-session, every control the GM needs is one click or one key away, and a player needs nothing but the link.
2. **Never leak a secret.** What the GM hides is never sent, not merely not drawn.
3. **One source with Dungeon.** Shared look, shared library, shared formats; never two copies drifting apart.
4. **Works on the group's real devices:** a laptop, an iPad, a TV, an old machine.
5. **Plain words everywhere.** A label says what happens; the guide uses the same words as the screen.

## Accessibility & Inclusion

No specific needs are known in the group beyond older and slower devices. Keep text readable on a TV across a room, keep touch targets usable on a tablet, keep everything reachable by keyboard for the GM, and never carry meaning by colour alone (status rings, dice results, who can see what).
