// The words of the user guide (/guide). Steps are one action each; **bold** marks a
// label exactly as the app shows it, `code` marks something to type. Written from the
// app's code and checked against it, area by area. {here} stands for this table's own
// address, which the code doesn't know: the page puts in the address it was opened at.
//
// A section or a part marked "only": "own-computer" is shown only by a table that runs on its
// GM's own computer (local-server/): how to start it, share it, keep it and mend it there.

/**
 * Where a section, or one part of one, is shown. "own-computer": only on a table that runs on
 * its GM's own computer (the local server), which is the only place it's true.
 */
export type GuideOnly = "own-computer";

export interface GuidePart {
  title: string;
  steps: string[];
  notes: string[];
  only?: GuideOnly;
}

export interface GuideSection {
  id: string;
  title: string;
  audience: "gm" | "player" | "everyone";
  intro: string;
  parts: GuidePart[];
  only?: GuideOnly;
}

/** The guide as a table shows it: everything, less what's only for a table on its GM's own computer when this isn't one. */
export function guideFor(ownComputer: boolean, guide: GuideSection[] = GUIDE): GuideSection[] {
  const shown = (x: { only?: GuideOnly }) => !x.only || ownComputer;
  return guide.filter(shown).map((s) => (s.parts.every(shown) ? s : { ...s, parts: s.parts.filter(shown) }));
}

export const GUIDE: GuideSection[] = [
  {
    "id": "whats-new",
    "title": "What's new",
    "audience": "everyone",
    "intro": "What's changed in Tabletop, newest first. The latest updates came out on 23 December 2026. If a Tabletop page shows **Update: Reload** in its top bar, click it to get the newest version.",
    "parts": [
      {
        "title": "GM: an opening crawl for session night (23 December 2026)",
        "steps": [
          "Click **More** (the three dots) in the top bar, then **Opening crawl**. Or open a note in **Campaign notes** and click **Opening crawl** there, to start with that note's words.",
          "Give it a **Heading** (it starts as \"Last time…\") and type, paste or change the **Words**: the story so far.",
          "Pick how it looks, **Leaning** (the words on a page that leans back into the distance, as a film's opening does) or **Flat**, and a speed. The window says how long it will run.",
          "Click **Preview** to see it on your own screen only, then **Play for everyone**.",
          "Everyone in the room gets it at once, over the map: the heading, then your words rising slowly up the screen. Read it aloud if you like: it has no sound."
        ],
        "notes": [
          "While it plays, your screen has **Pause** and **Stop for everyone** along the top. A player has **Close**, which closes it on their own screen only.",
          "Only the words in the box go to the players, up to 4,000 characters. Nothing else of a note goes, and Tabletop writes none of it for you.",
          "It isn't kept anywhere. Someone who joins after it starts doesn't see it.",
          "On a device set to reduced motion, it's the same words as a still page to scroll.",
          "See **An opening crawl for session night** in **Campaign notes and handouts (GM)**."
        ]
      },
      {
        "title": "A magic weapon's step, drawn out on the map (13 December 2026)",
        "steps": [
          "Click your character's token and open their card. A weapon that lets them step has a button under their attacks, such as **Step 10 m**, with how many are left today.",
          "Click it, then draw out from the token to where they arrive. A ring shows how far they can go, and the line stops there.",
          "Let go. They're there at once: a doorway of light opens where they left and another where they arrive, on everyone's screen, and a line in the chat says so."
        ],
        "notes": [
          "It has to be a free place they can see. The circle where they'd land is red when it isn't, and nothing's used up.",
          "Walls between don't stop it.",
          "It's used for the day once they've gone. **New day for the party** gives it back, and so does **Give it back** on the card.",
          "To give a weapon one, add the words to its last column under Attacks on the sheet: `step 10 m, 1/day`, with your own distance and number. See **A character's card** in **Character sheets**."
        ]
      },
      {
        "title": "GM: move a map to another room (12 December 2026)",
        "steps": [
          "Open **Scenes** and click **Move to another room** on the map's row (the open door).",
          "Choose the **Room** and click **Move**.",
          "The map arrives there as a new scene, after that room's own, with everything on it: its picture, its map data from Dungeon, its grid, fog, lighting and walls, what the party has explored, its drawings and notes, and every token with its picture, stats and HP. It leaves this room.",
          "The window says where it went, such as \"“Coast” moved to “Northreach”\". Click **Open** and the room's name to go there and look at it."
        ],
        "notes": [
          "Until now only tokens could go from one room to another. A map had to be saved with **Download backup** and brought back with **Restore…**, which brings every scene of the room and leaves the tokens' stats behind.",
          "Players in that room don't see it until you click **Show to players** on it.",
          "Nothing leaves this room until the other room has all of it. If anything goes wrong on the way, nothing moves, and the window says why.",
          "A map players are on doesn't move, and the window says so: show them another map first. A room's only map can go.",
          "Tick **Leave a copy here** to copy it instead. The map stays in this room too, and the two are separate from then on.",
          "A map with levels goes with all of them, unless you untick the box that names them.",
          "In **Scenes**, a row with five buttons or more now puts them under the scene's name, so the name stays readable.",
          "See **Move a map to another room** in **Scenes**."
        ]
      },
      {
        "title": "Weather: a warm and a cold temperate region (6 December 2026)",
        "steps": [
          "GM: click **Calendar**, then open **Set the date, region and weather**.",
          "Under **The region the party is in**, pick **Temperate, warm** (fruit country: mild winters with hardly any snow, warm summers, and about half as many wet days as **Temperate**) or **Temperate, cold** (snowy winters and cool summers).",
          "For one map somewhere else than the party, pick it under **Weather region** in **Edit scene** instead."
        ],
        "notes": [
          "They're in the calendar you already have: nothing to bring in again. **Temperate** and the other regions are unchanged, and your weather stays as it is until you pick another region.",
          "Picking a region changes the weather on every day, today's and those before it too. Weather you wrote in your own words stays.",
          "**Warm and rainy** has warm days but very cold nights: well below freezing in winter. For somewhere mild, pick **Temperate, warm**."
        ]
      },
      {
        "title": "Long rest on your own character's card (6 December 2026)",
        "steps": [
          "Players: click your character's token. While a long rest would give them HP, spell points or ki back, their card has **Long rest**, with what it gives: **+9 HP**, **+12 SP**, **ki**.",
          "Click it when the GM says you've rested. What comes back goes on your character's sheet, and a line in the chat tells everyone."
        ],
        "notes": [
          "Clicked it by mistake? **Undo the long rest** is beside it for half an hour, as long as you don't reload the page.",
          "No **Long rest** on their card? Either nothing would come back (a character who has lost body points gets no HP until those are healed), or Tabletop doesn't know they're yours: open **Tokens & images** and click **I play** beside them.",
          "GM: **Long rest** on a character's card now shows whenever their HP, spell points or ki are below full, not only when the rest would give something back. Before, a character who had lost body points, or whose sheet's script was older than version 11, had no button at all, which looked like the rest was missing.",
          "GM: when their body points are down, the button says **HP held** instead: heal those first, then the rest gives HP again. When the sheet's script is older than version 11 it says **HP (sheet script 11)**: see **Set up the character sheets (GM)**.",
          "**Long rest for the party** and **New day for the party**, under the **Party** in **Tokens & images**, are unchanged."
        ]
      },
      {
        "title": "3D: figures you can see from above (1 December 2026)",
        "steps": [
          "In 3D, tilt the view to look down from high up: each figure leans back towards you and settles onto its stand as you go, and from overhead it lies on its stand with its picture fitted in the token, as on the flat map, and its name and health bar under it. Before, a figure seen from above was a thin sliver.",
          "Tilt back down and they stand up again. From the side and at the angle the 3D view opens at, they stand as they always have."
        ],
        "notes": [
          "A tall figure gets smaller as it leans, so it stays over its own square, not its neighbours' or through a wall. A wide picture (a coach, a rider on a mount's two squares) keeps its size.",
          "Mirror Image's and Blur's copies, and Haste's after-images, lean and lie down with their figure. A character standing as a pose's 3D model stays as it is."
        ]
      },
      {
        "title": "Poses in 3D: your character standing as a 3D model (1 December 2026)",
        "steps": [
          "Open **Tokens & images** and click the poses button beside your character in the **Party** (the GM has one beside every character).",
          "Beside a pose, click the 3D model button (a box) and choose its model: one `.glb` file.",
          "Pick that pose on your character's card. In 3D your tokens stand as the model, at its real size (on a mount's two squares too), turned the way the token is turned on the flat map. The flat map keeps the pose's picture."
        ],
        "notes": [
          "So the 3D view stays quick on every device, a model can be 2 MB at most, with up to 10,000 triangles and one texture up to 1024 pixels, or none. Table says what's wrong with one that isn't, and doesn't keep it.",
          "On a slow device, untick **Characters as 3D models** under **Change your name or colour** in **Chat & dice**: there, characters stand as their pictures. Everyone else still sees the models.",
          "See **Poses in 3D: a model instead of the picture** in **Character sheets**."
        ]
      },
      {
        "title": "Mounts: a pose two squares wide, on horseback or another big mount (1 December 2026)",
        "steps": [
          "Open **Tokens & images**, then the poses button beside the character in the **Party**. Under a pose's name, tick **Mount: 2 squares**.",
          "Pick that pose on their card, under **Pose**: their tokens become two squares at once, in every room, for everyone, on the flat map and in 3D.",
          "**Usual**, or a pose without the tick, puts each token back to the size it was, where it was."
        ],
        "notes": [
          "A token grows and shrinks where it stands, and stays on the grid. One the GM had made another size goes back to that size.",
          "A mount's picture: twice as wide as a one-square pose's, at the same scale. See **Poses: pictures of your character lunging, crouching, on horseback** in **Character sheets**."
        ]
      },
      {
        "title": "GM: poses for every character (1 December 2026)",
        "steps": [
          "GM: open **Tokens & images**. Beside any character in the **Party**, played or not, click the poses button (a row of pictures), then **Add a pose** and choose one picture or several. Change a name in its box; the picture button beside a pose gives it a new picture, and the bin takes it away.",
          "On their card, click a pose under **Pose**, or **Usual** to put them back in their usual picture or figure. Their tokens change at once, in every room, for everyone."
        ],
        "notes": [
          "Their player still does all of this for their own character. Whoever picks last, it's theirs, and every page shows it. Other players can't."
        ]
      },
      {
        "title": "Poses: a character in another picture, lunging, crouching, on horseback (1 December 2026)",
        "steps": [
          "Players: open **Tokens & images**. Beside your character in the **Party**, click the poses button (a row of pictures), then **Add a pose** and choose one picture or several: each becomes a pose, named after its file. Change a name in its box.",
          "On your character's card, click the pose under **Pose**. **Usual** puts you back in your usual picture or figure.",
          "Your tokens change to it at once, in every room, for everyone, on the flat map and in 3D, keeping their place in Initiative, the spells on them and their rings."
        ],
        "notes": [
          "Only you and the GM add, change or pick your character's poses, not other players. See **Poses: pictures of your character lunging, crouching, on horseback** in **Character sheets**."
        ]
      },
      {
        "title": "CRIT! and FUMBLE! across the screen (1 December 2026)",
        "steps": [
          "Roll a natural 20 to hit, both d10 showing 10, and a big red **CRIT!** slams across everyone's screen with a deep arcade boom, the name of whoever rolled it underneath.",
          "Roll a natural 2, both showing 1, and **FUMBLE!** droops across the screen in a sickly green as the colour drains out, to a falling \"you lose\" tune.",
          "It comes for a card's roll to hit, and for **2d10**, **Advantage** and **Disadvantage** in the dice tray. At advantage or disadvantage only the roll that's kept counts."
        ],
        "notes": [
          "Never for damage, initiative or any other dice.",
          "A roll made with **Hidden** or **To GM** splashes only for those who see it: the GM and whoever rolled it.",
          "With the dice thrown on the map, it comes as they land. It's gone in under two seconds, and it's never in the way of a click or a drag.",
          "The sound plays at full volume, whatever your sound volume or mute. To turn off the splash and its sound on your device, untick **Crit and fumble splashes** under **Change your name or colour** in **Chat & dice**.",
          "See **CRIT! and FUMBLE!** in **Dice and chat**."
        ]
      },
      {
        "title": "Hidden in the dice tray shows when it's ticked (1 December 2026)",
        "steps": [
          "GM: **Hidden** in the dice tray now shows its tick box, as on a monster's card. Ticked, it turns amber, like **Only you can see this scene**, and only you see the result. Until now it read Hidden whether it was on or not.",
          "Players: **To GM** works the same way. Ticked and amber, only you and the GM see the roll."
        ],
        "notes": [
          "**Tab** reaches it and **Space** ticks it, like any tick box."
        ]
      },
      {
        "title": "GM: a character's new picture reaches their tokens on the map (1 December 2026)",
        "steps": [
          "Give a character a picture of your own (or a figure) in **Tokens & images** › **Party**, and their tokens already on the map change to it, where they stand.",
          "Nothing on the token is lost: their place in **Initiative**, the spells on them, their rings, a token you've turned or mirrored, hidden or locked all stay as they were. There's no need to delete them and place them again any more."
        ],
        "notes": [
          "A room you're in changes at once; any other room the next time you open it (the change is made from the GM's page).",
          "It isn't an undo step, so Undo doesn't put the old picture back. To go back to their figure, click the arrow under the figure button."
        ]
      },
      {
        "title": "Spell effects for the new fourth-level mage spells (30 November 2026)",
        "steps": [
          "Every spell that's new in the mage book of 30 November 2026 now has an effect in the **Spells** tool and on a caster's card: the 41 fourth-level spells (Magic Mirror among them) and the cantrip Chill/Heat.",
          "The ones you can see look the part: Dark Lightning is a bolt of black lightning, Dimension Door a jump, Dispel Illusion a ripple like Dispel Magic's, Fear and Fatigue a fan of dread or weariness from the caster, Tentacles black tentacles writhing up from the ground, Blacksphere a sphere of black force that no one sees into, and Dig a pit.",
          "On a token: Bands of Ice binds it in ice, Contagion gives it a sickly tint and sores, Watery Form turns it into a puddle, Wraithform makes it see-through, Magic Mantle is a close shell, and Magic Weapon a blade glowing violet. Mystic Record's quill floats beside its caster, writing.",
          "Invisible Claw's claw can't be seen, but its target shows three slashes each time it strikes.",
          "Spells with nothing physical to see get a short **sign** on the token they're cast on: an eye for a divination (Detect Scrying, Wizard Sight...), a spiral for a charm or a spell on the mind (Charm Monster, Modify Memory, Confusion...), a shield of runes for a ward (Spell Immunity, Shockward), a star for making or changing things (Craft Potion, Craft Scroll, Duplicate...), a gate for Conjure elemental and a veil for Disguise II."
        ],
        "notes": [
          "A sign is drawn under the fog and the dark, and only those who see its token see it: not a hidden token's, and an unseen token's (Invisibility) only for its owner and the GM.",
          "Spells on the caster themself (Detect Scrying, Magic Mantle, Wraithform...) need only a click anywhere when cast from their card. Ward, Proof against Teleportation and Turn Elemental are marked round them.",
          "**GM: Secret** in the Spells bar casts so only you see it. A spell that goes off once plays on your screen alone; one that stays is hidden from players until you show it (**H**).",
          "Open pages need reloading to show the new looks; Tabletop asks them to."
        ]
      },
      {
        "title": "GM: a monk woman for the party's tokens (30 November 2026)",
        "steps": [
          "Open **Tokens & images**. Beside a character in the **Party**, click the figure button (a standing person) and choose **Monk (woman)**: the monk's high kick, with a long ponytail flying back.",
          "The high kick a monk gets is now called **Monk (man)** in that list. It's the same figure as before, and it's still every monk's own."
        ],
        "notes": [
          "Any character can have either one, whatever their class. It's drawn in their race's colour, with their own class's rim and shield.",
          "A token already on the map keeps its picture: delete it and place them again.",
          "See **A character's figure, or a picture of your own (GM)** in **Character sheets**."
        ]
      },
      {
        "title": "Advantage and disadvantage by the handbook (30 November 2026)",
        "steps": [
          "**Advantage** and **Disadvantage** in the dice tray now go by the group's handbook, not D&D: your 2d10 and your bonus are rolled twice, and the higher total is kept for advantage, the lower for disadvantage. Until now they rolled two d20s.",
          "The chat shows both rolls, each with its total. The one not kept is faded and struck through. The big number is the total that counts.",
          "Beside them, **2d10** rolls 2d10 and your bonus once: the handbook's roll for combat and saves. Roll a save at advantage with **Advantage** and your bonus in the **+0** box.",
          "Pick dice first and **Advantage** or **Disadvantage** rolls those twice instead, for anything else rolled with advantage, like a ranger's herbs or damage rolled at advantage.",
          "On a character's or a monster's card, click **Adv** or **Dis** above the attacks, then roll to hit or damage. That one roll is made twice, and the card goes back to normal after it."
        ],
        "notes": [
          "A critical hit counts only on the roll that's kept: both of its d10 show 10. A natural 20 on the struck-out roll counts for nothing, and the damage button turns into **Crit** only for a kept one. At advantage, a critical failure needs both rolls to be double 1.",
          "It isn't the best two of four d10. 10 and 1, then 6 and 6, keeps the 12: the best pair, as the handbook says.",
          "Advantage with a bonus, such as +4: click **Advantage** with 4 in the **+0** box. The bonus is added to both rolls, which comes to the same as adding it to the one kept. A penalty, like an attack at disadvantage less the body points lost, is a minus number there.",
          "Advantage and disadvantage on the same roll: the handbook doesn't say. The GM decides; pick one, or neither.",
          "Type it too: `/r adv 2d10+3` or `/r dis 1d6`. **To GM** and **Hidden** keep them private as before.",
          "The dice thrown on the map throw both rolls at once. When they land, the roll not kept fades."
        ]
      },
      {
        "title": "GM: a long rest gives HP back too (29 November 2026)",
        "steps": [
          "A long rest now gives back HP as well as spell points, on each character's sheet. The HP is what their sheet's **Long rest (8 hours)** says: their class's hit die at its most, plus their CON bonus.",
          "Only someone at full body points gets it. A character whose HP is below their body points has lost some, and gets none. Only fatigue comes back, never past their Maximum HP.",
          "**New day for the party** comes with the rest you pick beside it under **Rest**: **Long rest**, **Successive long rest** (a second day of rest, for spell points) or **No rest**.",
          "**Long rest for the party** is the rest without a new day: 8 hours, prayers kept, ki full. Use it for a second or third long rest in a day. Each one gives the HP again.",
          "Either one asks first and lists what each character gets back. Untick someone's HP to leave it out, then click **Start the new day** or **Give the long rest**.",
          "On a character's card, **Long rest** gives that one character the same. It replaces the battery that was beside a caster's spell points."
        ],
        "notes": [
          "Why the tick: a sheet keeps one HP number. Someone who dropped into their body points and then got fatigue back with a combat rest shows HP above their body points, so the sheet can't tell that their body points are still down. Untick them until those heal.",
          "A line in the chat says who got what back.",
          "For half an hour, **Undo the long rest** (or **Undo the new day**) takes it back, newest first. The HP and spell points it gave come off again, but HP no lower than their body points, so damage taken since still counts.",
          "This needs the sheets' script's new version (11). See **Set up the character sheets (GM)**. Until it's updated, a long rest gives spell points only, and the list says so."
        ]
      },
      {
        "title": "GM: move tokens to another room (22 November 2026)",
        "steps": [
          "Select an NPC, a monster or anything else of yours on the map, or several, and click **Move to another room** on the bar (the open door).",
          "Choose the **Room**, then the **Map** in it, and click **Move**.",
          "They arrive in the middle of that map, standing as they stood, with their pictures, their stats and HP, their campaign notes and the spells on them, and they leave this room.",
          "The window says where they went, such as \"Goblin and 2 others moved to “Northreach” › “Coast”\". Click **Open** and the room's name to go there and see them."
        ],
        "notes": [
          "Until now each room kept its own tokens, and nothing took one from one room to another.",
          "Nothing leaves this room until the other room has all of it. If anything goes wrong on the way, nothing moves, and the window says why.",
          "Characters' tokens stay: their players would be left here without them. Put characters in the other room from its **Party**, at the top of **Tokens & images**.",
          "Tokens players put down stay theirs, in this room, and a compass stays with its map. Point at the button to see which of those you've selected stay.",
          "Nobody's view changes: nobody goes with them. Anyone on that map sees them arrive, unless they're hidden.",
          "See **GM: move tokens to another room** in **Tokens**."
        ]
      },
      {
        "title": "GM: NPCs that travel with the party (22 November 2026)",
        "steps": [
          "Select an NPC, a monster or anything else of yours on the map, and click **Travel with the party** on its bar (the footprints). It lights up.",
          "From then on, **Take the party here** and the levels' **Take the party** ▲ **Up** and ▼ **Down** take it along with the characters: it stands where it stood beside them, with the spells on it.",
          "Click the footprints again to leave it behind next time."
        ],
        "notes": [
          "Until now only the characters' tokens, and the ones players put down, went with the party. Anything else stayed on the map it was on, to be put down again on the new one.",
          "Select several tokens and click the footprints to mark them all at once. Only you see the button, and only you can mark a token.",
          "A hidden token goes along hidden, and a prop goes too.",
          "A marked token stays marked for every move after, until you click the footprints again. **Send here**, for sending some of the party off on their own, lists it too, under the map it's on: tick it to send it with them. Your other NPCs and creatures are there as well, folded under **NPCs and creatures**, to send without marking them.",
          "With tokens selected, **Take the party** ▲ **Up** or ▼ **Down** still takes just those.",
          "See **Take the party to another map** in **Scenes**."
        ]
      },
      {
        "title": "GM: your tokens are in every room (15 November 2026)",
        "steps": [
          "Pictures you upload in **Tokens & images** › **Tokens** now go into **Your tokens**, at the top of that tab, and they're there in every one of your rooms. So do pictures you drop or paste on the map.",
          "For the ones you uploaded before, in each room: open **Tokens**, click **Select**, **Pick all**, then **Keep in every room**. They move up into **Your tokens**.",
          "Click one to place it in the middle of your view, or drag it onto the map, as before."
        ],
        "notes": [
          "Tokens of them already on maps stay as they are.",
          "On each one in **Your tokens**: **Rename**, **Move to…** (Monsters or NPCs), and **Take out of the library** (the bin), for every room.",
          "Players' own uploads stay in their room, and theirs: they're listed under **Only in this room**. So do the pictures the Party makes for characters' tokens (named like Aldwyn · figure 1k3x9): it makes them in each room.",
          "See **Upload pictures for tokens** in **Tokens**."
        ]
      },
      {
        "title": "Voice chat reconnects by itself (15 November 2026)",
        "steps": [
          "Nothing to do: join voice chat from **Chat & dice** as before."
        ],
        "notes": [
          "When a call to someone drops, it looks for another way through by itself within seconds, with fresh passwords for the relay, and keeps trying for as long as you're both in voice chat. Before, it gave up after three quick tries, until one of you left and joined again.",
          "**can't connect** beside a name still shows after a few tries, but now it keeps trying.",
          "To find out why calls drop, Table keeps a record for the GM: who joined and left voice chat, when each call connected or dropped and how long that took, each person's browser, and what kind of route their calls found (straight through, or through a relay). Never what's said: the talking goes between browsers and never through Table. The newest 2,000 entries are kept.",
          "See **Voice chat**."
        ]
      },
      {
        "title": "Everyone has the 3D button (15 November 2026)",
        "steps": [
          "Click **3D** by the zoom buttons to see the map in 3D, and again for the flat map."
        ],
        "notes": [
          "Until now each player had to turn it on for themselves first, so most never saw it. Now every device has the button.",
          "The map still opens flat: nothing changes until someone clicks **3D**.",
          "To take the button away on a device, untick **Offer a 3D view of the map** under **Change your name or colour** in **Chat & dice**.",
          "See **The map in 3D**."
        ]
      },
      {
        "title": "Whisper in the chat (15 November 2026)",
        "steps": [
          "Type `/w`, a space, someone's name and your message, for example `/w Rowan meet me by the well`, and press Enter. Or click their name at the top of **Chat & dice** to start one.",
          "To send a message to the GM only, type `/gm` and your message, for example `/gm I pocket the ring`.",
          "To answer a whisper, click **Reply** beside it."
        ],
        "notes": [
          "A whisper is seen only by the two of you: nobody else gets it, the GM included, nor a table display. A message sent with `/gm` is seen by you and the GM.",
          "Both show shaded in the chat, marked **whisper** or **to GM**, as private rolls are.",
          "You can whisper to anyone in the room right now. Names are matched in full and in any case, so `/w sir aldwyn` finds Sir Aldwyn.",
          "See **Whisper in the chat** in **Chat and dice**."
        ]
      },
      {
        "title": "Walls keep the look they're built in (15 November 2026)",
        "steps": [
          "GM: in the Build tool, pick **Walls**, then pick a look in **Plain walls** (it shows the look picked): the walls you build from then on have it.",
          "To change walls already built, pick the look, then **Repaint**, and drag along the walls."
        ],
        "notes": [
          "Picking another look no longer changes the walls you've already built: those keep theirs, whether you drew them or they came round a room you painted. Before, it changed every wall in the scene.",
          "Maps you've already built look just as they did. **Undo** puts back a look you picked by mistake.",
          "Doors and windows sit in their wall's look, and a secret door has the look of the wall it's in, so players still can't tell it from the wall.",
          "In the 3D view, each wall stands in its own look. Dungeon works the same way, and a map from Dungeon comes in with each wall as it was built there."
        ]
      },
      {
        "title": "Secret notes from Dungeon (15 November 2026)",
        "steps": [
          "In Dungeon, tick \"Only the GM sees this\" on a label, such as `An assassin waits in the cupboard`.",
          "GM: bring the map in with **From Dungeon**, or click **Update from Dungeon** on its scenes."
        ],
        "notes": [
          "Each of those labels comes in as a secret note, where it is on the map, in its colour and size. Only you see it: players never receive it, and Dungeon leaves it out of the map's picture.",
          "**Update from Dungeon** keeps the notes in step, with no copies: a label changed in Dungeon changes its note, a new one adds a note, and one deleted or unticked there takes its note away. A note you've shown to players stays shown, and one you've deleted here stays deleted.",
          "See **Maps from Dungeon** under **Adding maps**."
        ]
      },
      {
        "title": "Windows in the walls you build (15 November 2026)",
        "steps": [
          "GM: in the Build tool, pick **Doors**, then **Window**.",
          "Click a wall: a pane of glass goes in, one square long."
        ],
        "notes": [
          "With lighting on, players see through a window and light shines through it, but their tokens can't pass it, as with a wall.",
          "In the 3D view a window is wall below and above a pane of glass you can see through.",
          "Click it again with **Window**, or Alt+click it, to put the wall back. In **Select** (**X**), click it and press **Delete**.",
          "Also new: clicking something you built with **Move & select** says how to move or delete it (press **X** for the Build tool's **Select**). And where an object stands over a door, a second click in **Select** picks the object, and dragging there moves it."
        ]
      },
      {
        "title": "Take the party to another map (8 November 2026)",
        "steps": [
          "GM: open **Scenes** and click the map the party's going to. Only you see it for now.",
          "Click **Take the party here** at the top right of the map, then click where they arrive. Dashed circles show where each of them will stand.",
          "Their tokens go there as they stood, with the spells on them, and players see that map."
        ],
        "notes": [
          "Until now, showing players another map left the party's tokens behind, and each character had to be put down again.",
          "The party is the characters' tokens and the tokens players put down (not hidden ones or props). They land on the new map's grid; hold **Alt** as you click to put them down off it.",
          "They arrive selected, so you can drag them all together. **Cancel**, or Escape, stops without moving anyone.",
          "Everyone is still always on the same scene: Tabletop can't put players on different maps at once.",
          "See **Take the party to another map** in **Scenes**."
        ]
      },
      {
        "title": "GM: find a creature from the initiative list (6 November 2026)",
        "steps": [
          "In **Initiative**, click the coloured dot at the left of a creature's row.",
          "Rings pulse on its token on your map, and it's selected, so its card shows. If it's out of view, your map moves to it. If it's already in view, your map stays where it is.",
          "**Next turn** and **Previous turn** show the same rings on the creature whose turn it is."
        ],
        "notes": [
          "Only you see it. Nothing goes to the players or a table display, so a rogue hiding in the bushes stays hidden. A table display following your view isn't led to a hidden creature, by either of these.",
          "See **Find a creature on the map** in **Initiative**."
        ]
      },
      {
        "title": "Your table's background sound: a tavern, a storm, war drums (6 November 2026)",
        "steps": [
          "GM: click **Sound** in the top bar (the musical note). There are 25 to choose from: places, the outdoors, weather and moods.",
          "Click the headphones beside one to hear it yourself first, then **Add**, and everyone hears it. Add a second to layer them, such as a tavern with a storm outside, up to four at once. **Switch** changes over to that one, and **Stop all** stops them.",
          "Everyone: you set how loud it is for you under **Your volume** in **Sound** (on a phone, it's under **More**), or turn it off on your device with the speaker button. Nobody else is affected."
        ],
        "notes": [
          "Each browser makes the sounds itself, so there's nothing to download. A browser only plays sound after you've clicked on the page: if yours is holding it back, a notice over the map says so.",
          "See **Background sound**."
        ]
      },
      {
        "title": "GM: monsters with HP, AC and attacks that roll two d10 (6 November 2026)",
        "steps": [
          "Select a monster or NPC and click **Give it stats** on its bar (the heart). Fill in its HP, AC, initiative and attacks.",
          "Its card then shows when it's selected: roll an attack's two d10 to hit and its damage with a click, and type an amount to **Damage** or **Heal** it.",
          "Fill in a goblin once: every new goblin starts with those stats, unhurt, in every room. **Ctrl+D** copies one with its stats too."
        ],
        "notes": [
          "Only you see its stats, and its HP bar on the map. Players' browsers are never sent them.",
          "A natural 20 is a critical hit and a natural 2 a critical failure, as for characters. Tick **Hidden** on its card to keep its rolls to yourself.",
          "See **Give a monster stats and attacks** in **Monsters**."
        ]
      },
      {
        "title": "GM: everything backed up to Google Drive, every night (6 November 2026)",
        "steps": [
          "**Backups** on your start page sends a copy of everything to a folder in Google Drive each night: every room, picture and map, the calendar, your monsters and NPCs, your campaign notes, and Dungeon's maps. Only what's new is sent, and nothing is kept on Cloudflare.",
          "One GM sets it up, once, in their own Google account: make a folder, click **Copy the script**, paste it in at script.google.com, deploy it, and paste its address back. The steps are right there.",
          "To get something back, click **Put something back** and open a backup. A deleted room comes back at its old link; one that's still there comes back as a copy beside it."
        ],
        "notes": [
          "**Backups** says when the last one was, and warns you in orange if a night's been missed. Your campaign notes are encrypted in the backups.",
          "See **Backups in Google Drive** for what's in a backup, and how to rebuild Table from one."
        ]
      },
      {
        "title": "GM: your Obsidian notes in Table, and handouts for the players (4 November 2026)",
        "steps": [
          "Click **Campaign notes** in the top bar (the open book), then **Choose your vault's folder** and pick the folder Obsidian opens as your vault, or the folder holding all your vaults to bring them all in. Your notes and their pictures come in, on Windows, a Mac or Ubuntu.",
          "Find a note in its folders or with **Find in your notes**, and read it as Obsidian shows it: links to other notes open them, and its pictures, callouts and properties show.",
          "Click **Read wide** at the top of the panel to read as in Obsidian, across most of the screen: your notes' list down the left, the note beside it, and the map still in play beside them. Drag the panel's edge to make it wider or narrower; **Side panel** puts it back.",
          "Click **Show to players** to give the players the note as a handout, or highlight part of it first to show only that part. Your properties, your **%% comments %%** and your own callouts (`> [!secret]`, `> [!gm]`) stay hidden.",
          "To link a token to a note, select the token, open the note and click **Link to** with the token's name. After that, the book button on the token's bar opens its note."
        ],
        "notes": [
          "Only you see your notes, and the players never see their names. They see only the handouts you show them, in **Handouts** in the top bar, which opens for them when you show one.",
          "When your notes change, click **Update** and pick the folder again: notes you've taken out of the vault go from Table too, and pictures that haven't changed aren't sent again.",
          "Keep several vaults? Each comes in under its folder's name and stays separate: the **Vault** menu at the top shows one of them or all (each room remembers which), and a note's links open notes in its own vault.",
          "Your notes are the same in every room. Handouts and token links belong to the room they're made in.",
          "If your vault is in Google Drive, Table can bring it in from there instead: see **Keep it in step with Google Drive** in **Campaign notes and handouts**."
        ]
      },
      {
        "title": "Dice as they are: shaped in the chat, and thrown across the map (4 November 2026)",
        "steps": [
          "Every die in the chat has its own shape now: a d4 is a triangle, a d6 a square, a d8 a diamond, a d10 a kite, a d12 a pentagon and a d20 a gem, painted in the set it was rolled in. The highest face is edged in green, a 1 in red, and the total is outlined as on Roll20: green when a die rolled its highest face, red for a 1, blue for both. A roll to hit goes by the handbook: green for a critical hit, red for a critical failure.",
          "When anyone rolls, the dice are thrown across the map in 3D, in that roll's set, and land on the result. The server rolls first, so the dice only act it out. As on Roll20, they stay where they land until you click the map or someone rolls again.",
          "Everyone who sees a roll sees it thrown: one sent **To GM** only for the roller and the GM, and the GM's **Hidden** rolls only for the GM."
        ],
        "notes": [
          "If rolls make a device slow, untick **Throw the dice on the map (3D)** under **Change your name or colour** in **Chat & dice**: rolls still show in the chat. Each device has its own setting; one set to reduce motion starts with it off.",
          "A d10 that rolls 10 shows 0 on the thrown die, as real d10s do; the chat says 10. A d100 is thrown as two dice, tens and units: 00 and 0 make 100.",
          "Up to 30 dice are thrown for one roll; the chat shows them all. A new roll takes the place of the last one's dice.",
          "The first roll after a page opens takes a moment longer while the dice load."
        ]
      },
      {
        "title": "GM: your own monsters and NPCs, in every room (4 November 2026)",
        "steps": [
          "Move the token pictures you've uploaded into **Monsters** or **NPCs**: in **Tokens & images** › **Tokens**, click **Select**, click the pictures (or **Pick all**), then **Move to Monsters** or **Move to NPCs**. For one picture, use the folder button on it.",
          "They're listed at the top of the **Monsters** or **NPCs** tab, under **Your monsters** or **Your NPCs**, in every room, not just the one you uploaded them in.",
          "To add new ones, click **Upload** in the **Monsters** or **NPCs** tab: they go straight there.",
          "Click one to put it in the middle of your view, or drag it onto the map. It's named after its picture (Goblin, then Goblin 2), joins the initiative list like your other creatures, and **Add hidden** works as for the built-in ones."
        ],
        "notes": [
          "The pictures you move leave this room's **Tokens** tab; tokens of them already on maps stay as they are.",
          "The first time you place one in another room, it takes a moment while its picture is copied there; after that it's at once.",
          "On each one: rename it, move it to the other tab (the two arrows), or take it out (the bin), for every room. Tokens of it on maps stay.",
          "Players don't see these lists. They see the tokens you place, as always."
        ]
      },
      {
        "title": "Every character rolls in dice of their own, and the GM in the villains' (4 November 2026)",
        "steps": [
          "Each character in the **Party** has dice of their own, painted. Their rolls show in the chat in them, for everyone: rolls from their card (attacks, damage, initiative), whoever clicks, and rolls from the dice tray of the player who plays them.",
          "To choose, open **Tokens & images** and click the die beside your character in the **Party**, under **I play** (click **I play** first if you haven't), then pick a set from the list.",
          "The sets: Classic (plain grey, as before), Pearl (pearl paint with a purple shimmer, gold numbers), Bone, Ruby, Emerald, Sapphire, Amethyst, Copper, Frost and Night sky. No two characters share one: a set another character has shows their name in the list and can't be picked.",
          "GM: your own rolls from the dice tray come in the villains' dice, which only the GM rolls: **Obsidian and bone** (black, bone-white numbers, a blood-red glow), **Blood and bone** (deep red, bone-white numbers) or **Hellfire** (black, fire-gold numbers, an ember glow). Pick yours with the die at the end of your dice tray, beside **Hidden**: it's the same on every device and in every room. Their numbers are plain and solid, to read at a glance. A roll from a character's card comes in that character's dice, even when you roll it (a party character you run as an NPC, say).",
          "GM: you choose any character's dice with the die beside them in the **Party**, next to who plays them."
        ],
        "notes": [
          "The dice in your dice tray are painted in the dice you roll in: the villains' for the GM, your character's for a player.",
          "A die that rolled its highest face gets a green ring, and a 1 a red one, so the paint stays. Classic dice are framed and tinted in the colour of whoever rolled them (the one beside their name), and turn green and red as before.",
          "A character's dice are the same in every room. Rolls made before today stay Classic.",
          "A browser plays one character at a time. To roll from the tray in another character's dice, click **I play** beside them; rolls from a card always come in that character's own.",
          "A new roll's painted dice tumble in, and they shimmer now and then; Pearl rolls show their total in gold. On a device set to reduce motion they keep still.",
          "To change your colour, for Classic dice, open **Chat & dice** and click the pen after the names at the top (**Change your name or colour**)."
        ]
      },
      {
        "title": "Combat rest from a character's card (3 November 2026)",
        "steps": [
          "After a fight, select a character's token and click **Combat rest** on their card. The dice their sheet works out for their class are rolled into the chat, and the roll is added to their **Current HP** on their sheet.",
          "The dice follow the class, as the sheet's Ref Classes has them from the handbook (p90): Fighters, Crusaders, Rangers and War Clerics d3 + d(half their F-level, at most d5); a Samurai d4 + d(their level); a Rogue d3 + d(a third of their F-level, at most d3); everyone else d2. A character with two classes rests by the better one, as the sheet does.",
          "A spellcaster whose class gives the choice (a Mage or a Shaman, as the sheet has it now) also gets **Magical damage**: after a fight where at least half the damage was magical, d3 + d(the highest spell level they cast) instead. Not both after one fight.",
          "A combat rest gives back fatigue only: body points they've lost stay lost, so their HP stops short of their maximum until those heal. The button shows only while there's fatigue to get back."
        ],
        "notes": [
          "Only the character's player and the GM see the buttons. Everyone sees the roll in the chat, a line with their HP before and after, and their HP bar change.",
          "GM: this needs the sheets' script's new version (10). See **Set up the character sheets (GM)**. Until it's updated, the card has no Combat rest button."
        ]
      },
      {
        "title": "Every room measures in metres (3 November 2026)",
        "steps": [
          "Every room now measures in metres, the ones made before 4 October too. Their scenes in feet switched once: 5 ft became 1.5 m a square, 10 ft became 3 m.",
          "The ruler, spell areas, and sight and light read in metres, for example \"9 m\" or \"6 m radius\". Nothing on the maps moved: each square is the same square, now 1.5 m."
        ],
        "notes": [
          "GM: to measure a room in feet again, untick **Measure in metres (1.5 m a square)** in **Room settings** and click **Switch them too**: 1.5 m goes back to 5 ft.",
          "A room whose GM had already chosen feet stays in feet. Scenes in other units, like squares or km, weren't changed.",
          "Spell sizes on the character sheets were in metres already, so spells cover the same ground as before."
        ]
      },
      {
        "title": "Initiative fills itself in: rolls from a character's card, and creatures the GM places (1 November 2026)",
        "steps": [
          "Click **Initiative** on a character's card: the roll (a d10 with their INT bonus from their sheet) goes in the chat as before, and now into the **Initiative** list too. Already in the list? Their number changes to the new roll.",
          "Initiative is 10 at most, by the handbook: a d10 and a bonus that come to more count as 10. The chat shows the roll and says \"(10 at most)\"; the list gets 10.",
          "GM: a creature you put on the scene everyone's on (from **Monsters**, **NPCs**, a picture or a plain token, or a copy of one) rolls a d10 and joins the list by itself.",
          "Players don't see the creatures' rolls: those rows show only to the GM, with a dashed edge. GM: click the eye on a row to show it to the players, or to keep it to yourself again.",
          "GM: untick **Creatures I place roll and join, hidden from players** at the bottom of the **Initiative** panel to add them yourself instead (each device remembers)."
        ],
        "notes": [
          "Players see one another's rolls, and everyone sees whose turn it is. When it's a creature's turn they can't see, the list says so.",
          "**Add selected token** and **Add to initiative** roll too now: a character a d10 with their INT bonus (10 at most), anything else a d10 (they used to start at 0). The GM's creatures added that way are kept from the players as well. The panel's dice button rolls a d10 now (it was a d20).",
          "A token taken off the map (a creature killed, say) leaves the list with it.",
          "Creatures set out on a scene that isn't the one everyone's on don't join: they'd take turns in a fight somewhere else. Select them and click **Add selected tokens** when the fight starts."
        ]
      },
      {
        "title": "The campaign's calendar: the date, the moons, the weather, and what happens when (31 October 2026)",
        "steps": [
          "Click **Calendar** in the top bar (or the date beside the room's name). The day the game is at is at the top, with its season, the weather and the moons.",
          "Click a day in the month to see what's on it, or double-click to go straight to its events and add or change them. GM: double-click an entry to change it, or a day with one entry to open that entry. None of this moves the game's date. The arrows go a month back or on, and **Today** beside the date (or the month's name) goes back to today.",
          "GM: the arrows beside the date ask about the day before or after, one day further with each click, and the month shows that day; **Change the date** moves the game there, **Cancel** leaves it. To go further, click a day in the month and then **Make it the game's date**, which asks the same way. Under **Set the date, region and weather**, type in any day, pick the region the party is in (its weather follows), and put today's weather in your own words.",
          "GM: **Add an event** on the day shown: once, every year or month on that day, or every so many days. Tick **The GM's eyes only** for one the players shouldn't see. **The party's log for today** takes a line about what happened.",
          "**Coming up** lists what starts in the next 30 days; **Find an event** jumps to the next day an event falls on. Anyone can add a line to **The party's log for today**: a player's goes in with their name.",
          "GM: under **Set the date, region and weather**, three more ticks: rain and snow falling on the map on a wet day; the moons lighting night scenes (lighting on, set to night) as bright as they are that night; and scenes with a season following the calendar's, winter when it's winter (pin a scene's season in its **Season** pop-up to keep it). **New day for the party** sits under the date too.",
          "GM: the **time of day** (morning, midday, evening, night) sits under the date; a new day starts in the morning. A scene whose lighting has **Day and night follow the calendar's time of day** ticked (Edit scene › Lighting) turns to day or night with it, and the moons light it at night. In **Edit scene**, **Weather region** gives a scene weather of its own place. **Weather on this map** (in Edit scene, and in the calendar under today's weather) is **Automatic**, **Always** or **Never**: Automatic leaves out a scene whose lighting is dark (not by day, not by night) or whose Dungeon map looks mostly indoors, and says why. If it guesses wrong (a world map that reads as indoors, say), choose **Always**.",
          "GM: under **Bring in, keep a copy, or take away**, paste a public Fantasy Calendar link and click **Bring it in**: its months, weekdays, moons, seasons, regions, categories and events all come over, and its hidden events stay the GM's eyes only. **Sync** later brings its changes over again and keeps what was made here."
        ],
        "notes": [
          "The moons' phases, the day of a season and the days a repeating event falls on (the last Tenday of a month, the night two moons are full) are worked out as Fantasy Calendar does, and checked against it.",
          "The weather is rolled day by day for the region, the same every time it's looked at: a cold spell lasts a few days, rain is likelier in a wet season. A click rolls today's again; **New weather for the whole calendar** rolls every day afresh. There are twelve regions to pick from, beside any the calendar brought with it, with three temperate ones: **Temperate**, **Temperate, warm** (milder and drier) and **Temperate, cold** (snowy winters, cool summers).",
          "Leap days and months that come only some years don't come over from Fantasy Calendar: every year is the same length here.",
          "The calendar is one for all your rooms, like the party. Everyone sees the date change the moment the GM moves it.",
          "The date and today's weather show at the top right of every map, table displays included; a click opens the panel. GM: untick **Show the date and weather on every map** to keep them to the panel.",
          "The speaker button beside today's weather plays a soft rain or wind on wet or windy days, on that device only (off unless turned on; browsers only play after a click). With scenes following the calendar's season, winter snow lies deeper for a few days after it falls, and a thaw clears it.",
          "A table display shows the day at a glance for a minute when the day changes: the date, the weather, the moons and what's on. **A copy for Fantasy Calendar** (under Bring in, keep a copy, or take away) is a file in Fantasy Calendar's own shape, with the events and log made here, for importing there.",
          "When the GM moves the day, a line in the chat says where the game is now and what the weather's like, and everyone gets a note of what's on that day (the GM's eyes-only events only to the GM).",
          "Also new: a **Full screen** button at the end of the zoom buttons (bottom right), for everyone. Click it again, or press Escape, to leave."
        ]
      },
      {
        "title": "New day asks first and can be undone, one character's spell points, and problems on devices (31 October 2026)",
        "steps": [
          "GM: **New day for the party** now says what it's about to do, and to how many characters. Click **Start the new day** to go ahead, or **Cancel**. Spell points come back by the handbook's rule, not to full: a **long rest** gives 3 × caster level + CON bonus + spell-stat bonus (WIS for clerics and their kind, INT for mages); a **successive long rest** (a second day of rest) 3 × (level + CON + stat); or leave them alone.",
          "For half an hour after, **Undo the new day** puts everyone's prayers and ki back as they were, and takes the spell points it added back off their sheets (a spell cast since still counts).",
          "GM: when a character is short of spell points, the battery beside **SP** on their card gives that one a long rest's spell points on their sheet.",
          "GM: if something couldn't be shown on someone's screen (their card, a bar), an amber dot appears on **More**. Open **More** › **Problems on devices** to see who, on what device, and what went wrong, and **Clear the list** when it's dealt with."
        ],
        "notes": [
          "Prayers come from the character sheet now: what its **Prayed for today** list says was prayed for, less what's been cast, is what the card counts. Casting a prayed spell from Table ticks **Cast** on the sheet. A sheet with nothing on that list still uses **Pray for today** on the card. (The sheets' script's version 9.)",
          "Whatever failed is left out and the rest of the page carries on; a reload often fixes it. The list helps find what keeps going wrong, on a player's tablet say.",
          "The sheets' script's version 8 reads how each caster's spell points come back (the class with spell-point dice, its level, CON and spell-stat bonuses), and says its version, so the party in **Tokens & images** tells the GM when a newer one is out."
        ]
      },
      {
        "title": "A new day for the party, ki on a Samurai's card, and lights you place yourself (31 October 2026)",
        "steps": [
          "GM: in **Tokens & images**, under the party, **New day for the party** clears everyone's prayers and fills their ki. Ticked, it also puts everyone's spell points back to full on their sheets.",
          "A Samurai's card shows their **Ki**: the pool for their level, what's left today, and their ki abilities. Click one to use it: its ki comes off, and a line goes in the chat.",
          "GM: in **Edit scene** › **Lighting and line of sight**, **Add a light**, then click the map where it goes. Drag a light's marker to move it; its **Light** bar now has **Reach** and **Remove**."
        ],
        "notes": [
          "Ki left today is kept in Tabletop, like what's been prayed for; a new day fills it.",
          "GM: spell points back to full and ki need the sheets' script's new version (6). See **Set up the character sheets (GM)**.",
          "To see how smoothly the map runs on a device, add ?fps to the room's link: the frames a second show at the top right (?fps=0 takes it away).",
          "On a tablet with the side panel open, the map is as narrow as a phone's, so its bars now stack as they do on a phone: the card over the selection bar, the zoom buttons at the top right, and nothing covering anything."
        ]
      },
      {
        "title": "Tidier bars: spells on the map, the character card, and phones (31 October 2026)",
        "steps": [
          "With more than three spells on the map, the **Spells** bar shows one **On the map** button with how many. Click it for the list, newest first, and click a spell's × to end it.",
          "A character's card now sits on the right, above the bar at the bottom, so it doesn't cover the token you picked. Click the arrow at its top to fold it to their name, HP, AC, initiative and spell points; click again for attacks and spells. Each device remembers which.",
          "On a phone the card starts folded, and the bar at the bottom shows every button in rows (it used to scroll some out of sight). On touch screens each button says what it is.",
          "**Copy invite link**, **Help & shortcuts**, and for the GM **Table display** and **Dungeon**, are now under **More** (the three dots) in the top bar, so it stays short. On a phone that's also how to reach them.",
          "Spells a character can cast now come first on their card; the greyed ones follow.",
          "Messages, the level bar, who's speaking and the bars along the bottom each keep to their own place, so none lands on another."
        ],
        "notes": [
          "Tabletop also has about a third less to download before the map shows: Dungeon's objects and the season work load only when a map needs them."
        ]
      },
      {
        "title": "A map's levels as one: up, down, and taking the party (31 October 2026)",
        "steps": [
          "A map with levels is now one entry in **Scenes**: click it to open its levels.",
          "GM: on a level, the bar at the top right of the map says which one, with ▲ and ▼ to look at the level above or below. Players stay where they are.",
          "On the level players see, **Take the party** ▲ **Up** or ▼ **Down** takes the party's tokens, and the spells on them, to the same squares on that level, and shows it to players. With tokens selected, it takes those instead."
        ],
        "notes": [
          "Each level keeps its own fog, drawings and lighting.",
          "A map's levels brought in from a file before today are still separate scenes: bring the file in again to have them as one. Maps brought in from Dungeon already are."
        ]
      },
      {
        "title": "Coloured and flickering lights, and walls that stop tokens (31 October 2026)",
        "steps": [
          "With lighting on, players' tokens no longer go through walls or shut doors: dragged into one, a token stops there. The GM's tokens go anywhere.",
          "GM: each light now has a marker on the map, a dot of its colour. Click it to give the light a colour, or tick **Flickers** for a torch or a fire.",
          "In the dark or at night, a coloured light tints what it falls on, and a flickering one wavers."
        ],
        "notes": [
          "A light's colour in a map from Dungeon comes with it, unless the map has its lighting drawn into the picture.",
          "To let players' tokens through walls on a scene, untick **Walls and shut doors stop players' tokens** in **Edit scene**."
        ]
      },
      {
        "title": "Every spell on a caster's card, even with nothing to show on the map (31 October 2026)",
        "steps": [
          "A caster's card now lists all their spells. One with nothing to show on the map (Detect Magic, Omen...) has a dashed chip.",
          "Click it, choose its **Level** if it can take more points, and click **Cast**. It goes in the chat and uses up its prayer and spell points, as other casts do."
        ],
        "notes": [
          "Only the GM and the character's player can cast these from the card."
        ]
      },
      {
        "title": "Spells that end by themselves, casts in the chat, and casting at a higher level (31 October 2026)",
        "steps": [
          "Leaving a spell on the map, set **Lasts** in the **Spells** bar to how many rounds it lasts. Initiative counts them down, and it ends by itself when they're up. Empty: until it's ended, as before.",
          "Casting from a character's card puts a line in the chat: who cast what, on whom, what it cost.",
          "A spell the sheet marks + can be cast at a higher level: choose **Level** in the bar. It costs that level's spell points, and a spell whose area grows with its level is drawn bigger."
        ],
        "notes": [
          "Ending a spell by hand works as before, any time.",
          "Spell sizes now follow the sheets' own wording: a sphere's metres are its radius (Fog Cloud: an 8 m radius a level). Fog Cloud, Fireball, Sunburst, Tiny Hut and a few others are bigger than they were. See **Spell effects**."
        ]
      },
      {
        "title": "Cast a character's spells from their card: prayers and spell points used up (31 October 2026)",
        "steps": [
          "Click a caster's token: their card lists their **Spells** that show on the map, from their sheet's Spells tab.",
          "Click one. The **Spells** tool is picked with it, cast from that character: a bolt or a fan needs only a click on the target."
        ],
        "notes": [
          "Casting it takes its spell points off the character's sheet (its cost at its own level; a cantrip costs none). A spell they can't afford is greyed out and isn't cast.",
          "Spells the sheet marks Pray or Memorize can be cast as many times as they've been prayed for today. Their player or the GM chooses that on the card with **Pray for today**; each cast uses one up, and **New day** starts again. It's chosen in Tabletop, not on the sheet.",
          "Spells the sheet says can't be cast yet are listed under the rest, not to be clicked.",
          "GM: the sheets' script needs its new version for this. See **Set up the character sheets (GM)**."
        ]
      },
      {
        "title": "Every spell look: Fireball, Lightning Bolt, Web, Haste and more (31 October 2026)",
        "steps": [
          "With **Spells** (**S**), the bar now has a look for every spell on the list: Fireball and the other fire bursts, Burning Hands, Snowball Storm, Hail of Stones, Stormvoice, Sunburst; Lightning Bolt, Flame Arrow, Ice Lance, Acid Arrow; Circle of Flame, Acid Rain, Web, Grease, Tiny Hut and the other force domes; and Mirror Image, Blur, Blink and Haste on a token.",
          "Cast them as before: click for a burst, drag from the caster for a bolt, click or drag for a spell that stays, and click a token for a spell on a token."
        ],
        "notes": [
          "Circle of Flame lights up the dark around it when lighting is on. Acid Arrow's splash keeps bubbling for a couple of seconds.",
          "The looks already there got the rest of their spells too: Smoke Sphere, Dancing Lights, Lightning Ball, Healing word, Dispel Magic and more. See **Spell effects**."
        ]
      },
      {
        "title": "Spells on tokens, and conjured things (31 October 2026)",
        "steps": [
          "With **Spells** (**S**), pick a spell under **On a token** in the bar: Faerie Fire, Invisibility, Mage Armor, Sanctuary, Barkskin, Heat Metal, Ice Blade, Hold Person, Slow, Fly, Treeform, Summon Insects, Spectral animal and more.",
          "Click a token to put it on. It goes where the token goes until it's ended; click the token again to end it."
        ],
        "notes": [
          "Invisibility and the like hide the token from everyone but the GM and its owner, who see it faint. Faerie Fire on it shows it to everyone.",
          "Fly lifts the token's picture above its shadow, Treeform draws the token as a tree, and a spectral creature is see-through and leaves an after-image as it moves.",
          "Under **Things that appear**: Spiritual Weapon (a glowing mace its caster drags round), Moonbridge, Shimmering Stairs and Plant Door.",
          "A selected token lists the spells on it, each with an × that ends it. The GM can end any spell; a player, the ones they cast. See **Spell effects**."
        ]
      },
      {
        "title": "Spells that stay: fog, darkness, light and more (31 October 2026)",
        "steps": [
          "With **Spells** (**S**), pick a spell under **Zones that stay** in the bar: Fog Cloud, Wall of Fog, Acid Cloud, Darkness, Light, Moonbeam, Entangle, Spike Growth, Pit, Silence and more.",
          "Click to leave it at the spell's own size, or drag to size it: a circle from its middle out, a rectangle corner to corner (for a wall)."
        ],
        "notes": [
          "With lighting on, fog and clouds hide what's in and behind them from players, darkness does that and puts out the lights in it, and Light and Moonbeam light up the dark.",
          "It stays until it's ended: the **Spells** bar lists what's **On the map**, each with an × that ends it, and a spell you select has **End spell**. The GM can end any of them; a player, the ones they cast. **Undo** brings one back.",
          "Players can leave a spell when the GM lets them draw. See **Spell effects**."
        ]
      },
      {
        "title": "Spell effects: cast a spell everyone sees (31 October 2026)",
        "steps": [
          "Pick **Spells** in the toolbar (the wand), or press **S**.",
          "Choose the spell in the bar: Magic Missile, Chromatic Orb, Frost Hands, Colour Spray, Cloudburst, Call lightning and the rest of the party's spells that go off once.",
          "Click where it goes, or drag from the caster to the target, as the bar says. It plays on everyone's screen, the table display too."
        ],
        "notes": [
          "Sizes come from the spell lists on the character sheets: Cloudburst rains on a 5 m radius, Frost Hands is a 2 m fan.",
          "Press on a token to cast from it, and let go on a token to aim at it.",
          "Spells that stay on the map, and spells on tokens, came the same day (above). See **Spell effects**."
        ]
      },
      {
        "title": "Scatter forests on the fly (31 October 2026)",
        "steps": [
          "GM: in the Build tool's **Objects**, pick **Scatter**, pick a tree (Nature › Leafy trees or Evergreens), and drag over the map. Trees appear under the brush at random, each turned its own way and a little bigger or smaller.",
          "With **Mix leafy trees** (or whichever group the object is in) ticked, it mixes every tree in that group; untick it to scatter only the one you picked.",
          "Pick the brush's size (2 to 12 squares across, or **[** and **]**) and how close together: **Sparse**, **Medium** or **Dense**."
        ],
        "notes": [
          "Going over the same ground again fills the gaps and no more, so you can't pile trees on trees. Treetops spread over flowers and fallen leaves, and bushes fit under trees.",
          "Each drag is one step for **Undo**. Hold **Alt** and drag to erase objects instead.",
          "It works for any object: rocks, bushes, mushrooms, gravestones. See **Scatter a forest** under **Building a map**."
        ]
      },
      {
        "title": "Place tokens and objects anywhere (31 October 2026)",
        "steps": [
          "GM: in **Room settings**, under **Placing things**, tick **Never snap to the grid**. In every scene, tokens and the Build tool's objects then go exactly where they're put: a forest can be as dense as you like, and a crowd of monsters can stand shoulder to shoulder.",
          "On a phone or tablet, which has no Alt key: select a token and tap the magnet in its bar. Tokens you let go of on that device then stay exactly where you put them. Tap it again to snap them to the grid."
        ],
        "notes": [
          "The magnet works on a computer too, for instance where Alt and a drag moves windows instead. It's remembered on each device, and it only shows in a scene that snaps.",
          "Picture files dropped on the map from your computer now go exactly where you let go with **Alt** held, like tokens dragged in from the panels.",
          "With **Never snap to the grid** ticked, each scene's **Snap tokens** box and the Build tool's **Snap to squares** are greyed out, and rulers and spell areas aren't snapped either."
        ]
      },
      {
        "title": "Erasing what you built (31 October 2026)",
        "steps": [
          "GM: in the Build tool's **Objects**, pick **Erase** (it was **Remove**) and drag over objects to erase every one the drag passes over, such as a row of trees. A click still erases just the one on top. With a mouse, holding **Alt** does the same while you place objects.",
          "The floor under them stays. To erase floors too, use **Erase** in **Building**; for grass, water and lava, **Erase** in **Terrain**."
        ],
        "notes": [
          "The toolbar's **Eraser** (**E**) is for drawings, notes and tokens, and never takes what was built. If you drag it over built floors or objects, a message now says where the Build tool's eraser is.",
          "These work on anything built, from any session. **Undo** only reaches back to when the page was opened."
        ]
      },
      {
        "title": "Lighting and line of sight (29 October 2026)",
        "steps": [
          "GM: open **Edit scene** and tick **On for this scene** under **Lighting and line of sight**.",
          "Players now see only what the party can see: walls and shut doors block their sight, out to 18 m (**How far the party sees**). Choose **Dark** and they see only what the map's lights, or the party's own light, fall on. Choose **Night** and characters with nightvision see further, in black and white.",
          "Click a door's marker on the map to open or shut it."
        ],
        "notes": [
          "The walls, doors and lights come from the map: a map from Dungeon (and any Universal VTT file) has them, and walls and doors made with the Build tool count too. For a scene brought in before today, use **Update from Dungeon**, or **Load walls, doors and lights from a map file**.",
          "The party sees from the characters' tokens and the tokens players put down.",
          "Places the party has explored stay on the map for players, dimmed, once it moves on (without the tokens in them).",
          "GM: tick **Each player sees only through their own character** and each player sees only what their own character sees, and keeps their character's own explored map. Players pick who they play in the **Party** list.",
          "See **Lighting and line of sight**."
        ]
      },
      {
        "title": "Flip a token to face the other way (29 October 2026)",
        "steps": [
          "Click a token with a picture to select it.",
          "Click **Flip** in the bar at the bottom, beside the rotate buttons: its picture is mirrored, so it faces the other way. Click it again to flip it back."
        ],
        "notes": [
          "Only the picture flips; its name, rings and HP bar stay as they are.",
          "Players can flip the tokens they can move."
        ]
      },
      {
        "title": "The party's own tokens, cards and rolls, from their character sheets (28 October 2026)",
        "steps": [
          "Open **Tokens & images**: the party is at the top, each character in their own token, a full-body figure of their class in action. Click one to place them.",
          "Click a character's token on the map: their card shows their HP, AC, initiative and spell points as their sheet has them now, and each attack as a roll to hit and a roll for damage."
        ],
        "notes": [
          "The party comes from the group's character sheets in Google Sheets, read every minute while the room is open. Change a sheet and Tabletop follows; nothing in the sheets is changed from here.",
          "A character's token has an HP bar under it, green, then amber, then red.",
          "**Add selected token** in the initiative list rolls a d10 with the character's initiative bonus (their INT bonus) from their sheet. Their attacks roll two d10 to hit, with the sheet's to-hit: a natural 20 is a critical hit (the chat says so, and the damage button adds the most the weapon's dice can roll), a natural 2 a critical failure.",
          "GM: set it up once in **Room settings** › **Character sheets**. You can choose a character's figure (their class's, or another, such as a bowwoman), or give them a picture of your own, for every room (29 October).",
          "See **Character sheets**."
        ]
      },
      {
        "title": "Maps straight from Dungeon, and updated from it (28 October 2026)",
        "steps": [
          "GM: open **Scenes**, click **New scene**, then **From Dungeon**.",
          "Click one of your maps. Dungeon draws it and Tabletop brings it in: a scene for each level, named after the map and the level.",
          "Changed the map in Dungeon since? Click **Update from Dungeon** (the circling arrows) on one of its scenes, then **Update**."
        ],
        "notes": [
          "Every map you've saved in Dungeon is listed, newest first. Dungeon saves a map by itself a few seconds after each change, so you get it as you left it.",
          "There's no file to export or upload, and nothing is saved twice: the map stays in Dungeon until you bring it in.",
          "Dungeon draws it just as its Export does: the picture with its exact grid, and Dungeon's map data for exact seasons. **Detail** sets how many pixels each square gets (128 to begin with, remembered in this browser). A big map is drawn no more than 10,240 pixels across, the most Tabletop keeps for a map, so it's never shrunk afterwards: a Dungeon map up to 200 squares a side keeps at least 51 pixels a square.",
          "Tabletop has no lighting of its own: tick **Paint Dungeon's lighting into the picture** to keep the light and dark Dungeon shows.",
          "**Update from Dungeon** gives the scenes that came in with that one their new pictures, in place: tokens, fog, drawings and the grid stay as they are, and the old pictures are deleted once no scene uses them, so updating takes no more room than before. Levels are matched by name. If the map has gained, lost or moved levels, the window shows what will happen first, and you tick which new levels to bring in.",
          "A scene you've given a picture of your own (**Choose uploaded** or **Upload new**) isn't Dungeon's any more, and is left alone.",
          "Dungeon signs itself in with your GM sign-in. If it says it can't, sign out of Tabletop and in again.",
          "While Dungeon draws, this page pauses for a moment for each level; everyone else's carries on.",
          "See **Maps from Dungeon** under **Adding maps**."
        ]
      },
      {
        "title": "Objects and tokens anywhere, not only on squares (27 October 2026)",
        "steps": [
          "GM: in the Build tool, untick **Snap to squares** in the bar, in **Objects** or **Select**.",
          "Click to place objects exactly where you click, to a sixteenth of a square: chairs close round a table, bottles along a shelf, rocks in a heap.",
          "In **Select**, drag objects to move them smoothly, or press the arrow keys to move them a quarter square (**Shift**: a square).",
          "To put a new token between squares, hold **Alt** as you let go of it on the map, from the **Tokens**, **Monsters** or **NPCs** tab, as you already could when moving one."
        ],
        "notes": [
          "Tick **Snap to squares** again for whole squares. Objects already off the grid stay where they are; moved with it ticked, they move a square at a time and keep their place within the square.",
          "Each 16 by 16 squares of the map now holds 256 objects, up from 64.",
          "With it unticked, **Ctrl+V** pastes copies centred on the pointer itself, and several objects turn exactly round their middle.",
          "It's ticked to begin with, and remembered in this browser.",
          "Everyone needs the new version to see objects off the grid: a page left open from before today is asked to reload.",
          "See **Place objects** in **Building a map: floors, walls, doors and objects**."
        ]
      },
      {
        "title": "Over 2,200 objects from Dungeon in the Build tool (27 October 2026)",
        "steps": [
          "GM: in the Build tool, pick **Objects**, then click the object shown in the bar to choose from all 2381: Tabletop's own sixteen and 2,365 from Dungeon, the map maker.",
          "Open a category, then a group inside it (Furniture, then Tables), or type in **Search 2381 objects**: a name, a version (\"walnut\", \"open\", \"crimson\") or a group."
        ],
        "notes": [
          "Seven new categories: Washroom (toilets in porcelain, brass and more, privy seats, squat holes and latrines, clawfoot and other tubs, basins, the sauna, laundry and towels), Library & magic, Workshop & smithy, Ship & dock, Farm & village, Temple & graveyard, Arms & armour, and many more objects in the first seven. The baths and washstands that were in Furniture are in the Washroom now. Most come in several versions: woods, stones, metals, colours, open or shut.",
          "Outdoors they change with **Seasons** as before: snow on everything in winter, and trees, bushes, flowers, grass, reeds, mushrooms and the farm's crops changing all year.",
          "Search shows up to 120 matches; type more to narrow them."
        ]
      },
      {
        "title": "Maps with levels from Dungeon (26 October 2026)",
        "steps": [
          "GM: in Dungeon, export a map with levels as Universal VTT, with \"Every level in one file\" chosen.",
          "Bring the file in with **New scene**, or drop it on the map."
        ],
        "notes": [
          "You get a scene for each level, in order, named after the map and the level, such as \"Old Keep: Cellar\".",
          "Each scene gets its grid, and exact seasons, from its own level.",
          "Change levels the way you change scenes: **Show to players** on the next level's scene. Tokens and fog belong to each scene, so move the party's tokens across yourself."
        ]
      },
      {
        "title": "All of Dungeon's objects and textures in the Build tool (26 October 2026)",
        "steps": [
          "GM: in the Build tool, pick **Objects**, then click the object shown in the bar (the one you're placing) to choose from all 151: Tabletop's own sixteen and the 135 from Dungeon, the map maker.",
          "Type in **Search 151 objects**, or open a group: Tabletop, Furniture, Containers, Kitchen & tavern, Nature, Camp & outdoors, Dungeon or Light. **Enter** picks the first match.",
          "Floors work the same way: in **Building** and **Terrain**, click the floor shown in the bar to choose from Tabletop's own and Dungeon's textures: marble, mosaics, carpets and parquet for rooms; meadows, moss, heather, sand, gravel, snow, ice, caves, water and lava for the ground.",
          "In **Walls**, the walls' look: plain, or one of Dungeon's 16, from brick and logs to marble and ice. (Since 15 November 2026 each wall keeps the look it's built in.)"
        ],
        "notes": [
          "A Dungeon object starts at its own size: a dining table 2½ squares, an oak tree 3. **Size** and **Turn** work as before.",
          "Rugs, flowers, trapdoors and the like always lie under what stands on them, and treetops, tents and chandeliers are over everything, whatever order you put them down in.",
          "Outdoors they change with **Seasons**: snow on everything in winter, and the trees and plants turning all year (pines stay green). See **What changes, and what doesn't** under **Seasons**.",
          "Ground painted with one of Dungeon's textures keeps it in every season, with the season over it: frost and snow in winter, fallen leaves in autumn, dust in a drought. Water still freezes over.",
          "The last few objects you picked stay in the bar beside it, one click away.",
          "Everyone needs the new version to see them: a page left open from before today is asked to reload.",
          "See **Place objects** in **Building a map: floors, walls, doors and objects**."
        ]
      },
      {
        "title": "Maps from Dungeon get exact seasons (26 October 2026)",
        "steps": [
          "In Dungeon, click **Export**, then **Universal VTT (.dd2vtt)**.",
          "GM: bring the file into Tabletop as you would any map: **New scene**, or drop it on the map."
        ],
        "notes": [
          "There's nothing to pair: the map's own data comes inside the file, so the scene gets exact seasons straight away, as a Dungeondraft map does with its project file. The report says \"map data from Dungeon attached\".",
          "As with Dungeondraft maps, exact seasons work on maps drawn in winter for now; a green map's data is kept until green maps get exact seasons.",
          "A map exported from Dungeon before this update doesn't carry the data: export it again.",
          "See **Exact seasons for maps from Dungeon** under **Seasons**."
        ]
      },
      {
        "title": "Dungeon signs in with Tabletop (26 October 2026)",
        "steps": [
          "GM: click **Dungeon** on your list of rooms, or **More** › **Dungeon, the map maker** in a room's top bar. Dungeon, the map maker, opens in its own tab.",
          "In Dungeon, click **Table** to come back."
        ],
        "notes": [
          "Dungeon is for the GM now, and uses this sign-in: signed in here, you go straight in. If you aren't, you sign in here first and carry on to Dungeon.",
          "Once both are open, **Dungeon** and **Table** bring the other tab forward instead of opening another, so the room, voice chat and your map stay as they were.",
          "See **Open Dungeon, the map maker** in **Your rooms: the GM's start page**."
        ]
      },
      {
        "title": "Extend a map past its edges (26 October 2026)",
        "steps": [
          "GM: open **Scenes** and click the pencil on the scene (**Edit scene and grid**).",
          "Under **Extend the map**, type how many squares to add in **Left**, **Top**, **Right** or **Bottom**, and press Enter."
        ],
        "notes": [
          "The new area has the scene's **Background** colour. Build on it, put tokens there and fog it like the rest; players see the bigger map straight away.",
          "Nothing already on the map moves, so tokens, drawings, fog and built squares stay put.",
          "See **Extend the map past its edges** in **The scene editor: grid and map**."
        ]
      },
      {
        "title": "Voice chat follows the group to other rooms (25 October 2026)",
        "steps": [
          "GM: to move the game to another of your rooms, open **Room settings**, choose the room under **Move the group**, and click **Send everyone**."
        ],
        "notes": [
          "Everyone's page switches to that room, and voice chat carries on without a break: it now belongs to the whole table, not a room, so whoever is in it stays in it, whichever of your rooms they're in.",
          "Table displays stay where they are: open the new room's display link on them.",
          "See **Move everyone to another room** in **Room settings and backups**."
        ]
      },
      {
        "title": "Roll several dice at once (25 October 2026)",
        "steps": [
          "In **Chat & dice**, click the dice you want: each click picks one more, so three clicks on **d6** picks 3d6. Then click **Roll**.",
          "Change how many with **−** and **+**, or click **×2** to double every die for a critical hit."
        ],
        "notes": [
          "You can mix dice, such as 1d8 and 2d6 for a smite, and your bonus from the **+0** box is added once.",
          "A die button no longer rolls on its own: a single d20 is **d20**, then **Roll**. **Advantage** and **Disadvantage** still roll at once.",
          "See **Roll dice from the dice tray** in **Dice and chat**."
        ]
      },
      {
        "title": "Voice chat: the microphone works now (25 October 2026)",
        "steps": [
          "Reload any Tabletop page that was open, then click **Join voice** again. When your browser asks to use your microphone, allow it."
        ],
        "notes": [
          "On 24 October, browsers wouldn't let Tabletop use a microphone at all, whatever you allowed: the site itself was still telling them not to. That's fixed.",
          "If your browser still won't, see **Voice chat: Tabletop can't use your microphone** in **Troubleshooting**.",
          "Also new: if your browser holds back the others' sound (Brave can), a notice says so at the top of the map. Click it, or anywhere on the page, to hear them."
        ]
      },
      {
        "title": "Voice chat (24 October 2026)",
        "steps": [
          "Open **Chat & dice** and click **Join voice** at the top of the panel. When your browser asks to use your microphone, allow it.",
          "Players use push to talk: hold **Left Shift** while you speak, or press and hold the **Hold to talk** button. The GM's microphone is open: click **Mute** to stop the others hearing you.",
          "Whoever is talking shows at the top right of the map, with their name and moving bars."
        ],
        "notes": [
          "It's all in the browser: nothing to install, and nobody needs an account. Up to 8 people can be in voice chat at once, and the GM can always join.",
          "Wear headphones if you can, so the others don't hear themselves through your speakers.",
          "See **Voice chat** to change the push-to-talk key, switch between push to talk and an open microphone, or turn one person up or down."
        ]
      },
      {
        "title": "\"Only you can see this scene\" moved to the top bar (22 October 2026)",
        "steps": [
          "GM: when you look at a scene the players aren't on, look at the top bar, beside the scene's name. It says **Only you can see this scene.** and has **Show to players**, and **Back to live scene** when the players are on a scene."
        ],
        "notes": [
          "It used to be a banner across the top of the map, which could cover the Build tool's objects and couldn't be moved out of the way. In the top bar it never covers the map or a tool's options.",
          "On a narrower window it's shorter: a crossed-out eye stands in for the words, and **Back to live scene** is the curved-arrow button beside **Show to players**. Point at it, or tap the eye, to read it all, including which scene the players are on.",
          "To make room beside it on a narrower window, the coloured circles showing who's in the room stop at four (three, narrower still), the last one counting the rest, and **Update: Reload** says just **Reload** (just its round-arrow icon, narrower still). Point at the circles to see everyone.",
          "On a narrow screen, such as a phone held upright, where the top bar has no room, it's still a banner near the bottom of the map.",
          "See **GM: \"Only you can see this scene\"** in **Finding your way around a room**."
        ]
      },
      {
        "title": "Clearer messages after an update (5 October 2026)",
        "steps": [
          "If something says \"Tabletop has been updated. Reload this page to …\", click **Reload** (or **Update: Reload** in the top bar), or reload the page yourself (F5, or Cmd+R on a Mac)."
        ],
        "notes": [
          "Some parts of Tabletop load only when they're first opened: the **Monsters** and **NPCs** tabs and reading Dungeondraft files. On a page that was already open when Tabletop was updated, they may not load any more. They used to tell you to check the connection or to use another browser; now they say Tabletop has been updated, and the tabs have a **Reload** button.",
          "When it's the connection that failed, they say to check it (the tabs with **Try again**). Reading Dungeondraft files no longer blames the browser for a dropped connection.",
          "If the guide itself can't load, it now says why, with a **Reload** button, instead of showing \"Loading…\" for ever.",
          "GM: dropping a monster on the map when the monsters can't load now says so, as NPCs already did. Before, nothing happened."
        ]
      },
      {
        "title": "Exact seasons from Dungeondraft files (4 October 2026, evening)",
        "steps": [
          "GM: in Dungeondraft, save the map (the .dungeondraft_map file) and export it (**Universal VTT** or PNG).",
          "Bring both files into Tabletop together: drop them on the map, or click **Import Dungeondraft map** in the Build tool's bar and pick both. If they're in different folders, bring one and then the other: the **New scene** window waits for the second.",
          "For a scene you already have: open **Edit scene**, and under **Map** click **Attach…** next to **Dungeondraft data**; or click **Attach its project file** in the season box.",
          "Pick the level if asked, check that the preview lines up (try **Compare**), and click **Attach**."
        ],
        "notes": [
          "A map made in Dungeondraft can now bring its project file along with its picture. With it, seasons know exactly where the snow, grass, water, buildings and trees are, instead of guessing from the picture: on a winter map, Spring, Summer and Autumn melt the snow only where it's painted, leaves come only on the trees you placed and by their kind (pines stay green in autumn), and water, buildings and caves stay exact.",
          "This works on winter maps now; green maps follow in a later update, and their data is kept for then. Without a project file, seasons work as before, guessed from the picture.",
          "Things placed from asset packs stay as drawn, unless you pick **Guess from the picture** under **Asset-pack items** in the season box; paths, ground and roofs from asset packs always do. Bare trees come into leaf on a winter map: **Bare trees** in the season box changes that, and **This map is drawn in** corrects which season the picture shows.",
          "The project file itself is never uploaded: only what seasons need from the one level you pick. Players can't see other levels, secret doors, notes or the file's name.",
          "A project file brought in by itself still tells you it has no picture in it and what to do. See **Exact seasons for Dungeondraft maps** under **Seasons**."
        ]
      },
      {
        "title": "NPC tokens by race and class (4 October 2026, later)",
        "steps": [
          "GM: click **Tokens & images** in the top bar, then the **NPCs** tab.",
          "Pick a race and a class, then click **Place** to put the NPC in the middle of your view, or drag the picture onto the map."
        ],
        "notes": [
          "A token for any of the 17 races and 14 classes in the group's own campaign handbook, from a Nyloran Mage to an Urk Death Knight: the race's head on a dark disc, a ring in the class's colour and a small badge with the class's emblem. The picture in the panel shows it before you place it.",
          "It's named after the pair, \"Octran Crusader\", numbered like duplicates when the scene already has one, and sized for the map's squares by the race's D&D size (one square: gnomes, goblins and kobolds are Small, the rest Medium).",
          "**Add hidden** works as on the **Monsters** tab, and is the same setting: tick it on either tab and both add hidden.",
          "NPC tokens work like any picture token, on every page and on the table display. Only the **NPCs** tab needs a reload (**Update: Reload**) on a page opened before this update.",
          "See **NPC tokens by race and class**."
        ]
      },
      {
        "title": "Measure in metres (4 October 2026)",
        "steps": [
          "GM: open **Room settings** (the gear) and, under **Measuring**, tick **Measure in metres (1.5 m a square)**.",
          "If the room has scenes measured in feet, choose **Switch them too** to change them to metres as well, or **Only new scenes** to leave them as they are."
        ],
        "notes": [
          "With it ticked, every new scene in the room starts with one square being 1.5 m: uploaded maps, maps from the library, blank grids, Universal VTT (Dungeondraft) maps and Owlbear Rodeo scenes. Owlbear scenes measured in feet come over in metres (5 ft becomes 1.5 m), and ones already in metres keep their scale.",
          "The ruler and spell areas then read in metres, for example \"4.5 m\", \"6 m radius\" or \"7.5 m cone\".",
          "New rooms measure in metres from the start. Rooms made before this update keep measuring in feet, and none of their scenes change, until the GM ticks the box.",
          "Switching the scenes changes 5 ft to 1.5 m and 10 ft to 3 m (feet times 0.3, to the nearest 0.1 m). Scenes in metres or other units, like squares, stay as they are. Unticking the box offers the same the other way: 1.5 m back to 5 ft. **Undo** (Ctrl+Z) switches the scenes back in one step.",
          "Any scene can still have its own distance, under **Distance** in **Edit scene**.",
          "See **Measure in metres** in **Room settings and backups**."
        ]
      },
      {
        "title": "Monsters ready to use (3 October 2026, later)",
        "steps": [
          "GM: click **Tokens & images** in the top bar, then the **Monsters** tab.",
          "Click a monster to put it in the middle of your view, or drag it onto the map."
        ],
        "notes": [
          "55 ready-made monsters, from goblins and skeletons to an ancient dragon, each a light picture on a dark disc with a coloured ring for its kind of creature.",
          "Each one comes in at its D&D size, so it fits the map's squares: a Large ogre covers 2 by 2, a Huge giant 3 by 3.",
          "Tick **Add hidden** to set up an ambush: the monsters you add are hidden from players until you show them.",
          "The size list in the token bar now says which D&D sizes go with each size, for every token: **½×½ (Tiny)**, **1×1 (Small/Medium)**, **2×2 (Large)**, **3×3 (Huge)**, **4×4 (Gargantuan)**.",
          "Monsters work like any picture token, on every page and on the table display. Only the **Monsters** tab needs a reload (**Update: Reload**) on a page opened before this update.",
          "See **Monsters**."
        ]
      },
      {
        "title": "A compass for any map (3 October 2026)",
        "steps": [
          "GM: click **Tokens & images** in the top bar, then **Compass**.",
          "Turn it with the dial in the bar at the bottom until its red N points to the map's north."
        ],
        "notes": [
          "A compass rose you put on the map, like a prop. Everyone sees it, the table display too, and fog never hides it. Only the GM can move, turn, size, lock or delete it.",
          "North can point any way: the dial turns it in 5° steps, the arrow buttons 15°, and with a mouse the wheel turns the selected compass under the pointer (15° a notch, 5° with **Z** held).",
          "Pages opened before this update don't show compasses: they're asked to reload (**Update: Reload**).",
          "See **A compass on the map**."
        ]
      },
      {
        "title": "Maps say when they're loading (3 October 2026)",
        "steps": [],
        "notes": [
          "While a scene's map is still on its way, the board says **Loading map…** in the middle. It only shows when the map takes more than a moment, so a map your browser already has just appears, and it goes as soon as the map is there.",
          "A table can have lines of its own for the wait: one shows under **Loading map…**, a different one each time. It doesn't make the map any faster.",
          "If the map can't load, the board says \"Couldn't load the map, trying again…\" while it tries again by itself (no line then: that's a real problem). If it still can't, it says \"Couldn't load the map. Check the connection, then try again.\", with a **Try again** button.",
          "While a season is being made for the map, a small note in a corner says **Making the season…** until the seasonal look appears. A device with seasons turned off never shows it.",
          "Everyone sees these, the table display too (in bigger letters). None of them gets in the way: the board under them works as usual.",
          "See \"The map doesn't appear\" in **Troubleshooting**."
        ]
      },
      {
        "title": "Dungeondraft project files explained (30 September 2026)",
        "steps": [
          "GM: in Dungeondraft, choose **Export** and set the export mode to **Universal VTT**.",
          "Bring the .dd2vtt file it makes into Tabletop: **Import Dungeondraft map**, **New scene**, or drop it on the map."
        ],
        "notes": [
          "Dungeondraft's own project file (its name ends in .dungeondraft_map) has the map's data but no picture, so Tabletop can't make a scene from it alone. Bringing one in by itself now says so, instead of doing nothing. Since 4 October it's useful too: brought in with its export, or attached to a scene, it gives that scene exact seasons (see **Exact seasons from Dungeondraft files** above).",
          "See **Coming from Dungeondraft**."
        ]
      },
      {
        "title": "Pointing on the table display (29 September 2026, later)",
        "steps": [
          "Press **P** (or click **Pointer**) and click a spot on the map, without dragging."
        ],
        "notes": [
          "A click with the pointer now pings: rings pulse there for a few seconds, on everyone's screen and on the table display.",
          "Holding the pointer still keeps it showing instead of fading away, and on the table display it's twice as big, so the table can see what the GM points at.",
          "The pointer also keeps up with the mouse more closely. See **Pointing at things**."
        ]
      },
      {
        "title": "Select, turn and size objects, like Dungeondraft (29 September 2026)",
        "steps": [
          "GM: in **Build the map**, press **X** or pick **Select** (the dashed box with a pointer).",
          "Click an object, or drag a box over several.",
          "Drag them to move them, scroll the mouse wheel to turn them, or press **Delete**."
        ],
        "notes": [
          "**Select** works like Dungeondraft's Select tool: selected objects have a blue outline and the one under the pointer a yellow one. **Shift**+click adds or takes away, a box over empty floor selects several, **Shift**+drag adds a box. Drag to move, the arrow keys nudge a square, the mouse wheel turns 15° a notch (hold **Z** for 5°), a right-click turns 90°, and **Alt**+wheel changes the size. **Delete** removes, **Ctrl+D** duplicates, **Ctrl+C** and **Ctrl+V** copy and paste (into another scene or room too), **Escape** deselects, and **X** again goes back to what you were using.",
          "Turning several objects turns them together, so a table keeps its chairs.",
          "Objects can now be turned in 5° steps and sized from ½ to 3 squares in quarter squares. While you place one in **Objects**, the mouse wheel turns it and **Alt**+wheel sizes it before you click, and the bar has **Size** and **Turn** controls.",
          "In **Objects**, a click now always places a new object, even on top of another; turn, move or delete placed ones in **Select**. **Alt**+click still removes one, and with a mouse you can still drag one to move it.",
          "In **Objects**, and in **Select** with objects selected, the mouse wheel turns objects: zoom with **Ctrl** and the wheel, or pinch. A trackpad still moves the map. If your mouse wheel moves the map instead of turning, or you use a trackpad, hold **Z** while you scroll, or see **Place objects**.",
          "Doors and secret doors can be clicked in **Select**, and **Delete** takes them away.",
          "Pages opened before this update don't show built maps until they're reloaded (**Update: Reload**)."
        ]
      },
      {
        "title": "Seasons in one click (28 September 2026)",
        "steps": [
          "GM: in the top bar, click the season button (a sun behind a cloud, left of **More**, the three dots).",
          "Pick **Spring**, **Summer**, **Autumn** or **Winter**, then how drastic."
        ],
        "notes": [
          "Put a scene in season with one click: Winter snow (**Frost**, **Snow**, **Deep snow**), Autumn leaves (**Turning**, **Autumn**, **Late autumn**), Spring blossom (**Budding**, **Blossom**, **Full bloom**) or Summer (**Lush**, **Dry**, **Drought**). **As drawn** puts the map back.",
          "It works on uploaded maps, Dungeondraft ones included, and on maps you build. Mostly plants, water and open ground change, and in winter things out in the open, like rocks, wells and small roofs, get snow on top: dungeons and rooms stay as drawn, and tokens, drawings and fog never change.",
          "Autumn trees turn a mix of red, orange, yellow and some green, and lose more leaves the stronger it is.",
          "The same buttons are in the scene editor, under **Season**. Everything is in **Seasons: snow, autumn leaves, blossom and drought**.",
          "For everyone: if maps are slow to appear on a device, seasons can be turned off on it, under **Change your name or colour** in **Chat & dice**. A table display always shows the season, even one opened on a computer where they're turned off."
        ]
      },
      {
        "title": "Build like Dungeondraft (27 September 2026, night)",
        "steps": [
          "Pick **Build the map** (**B**). On a computer, the controls for each mode are listed along the bottom of the map."
        ],
        "notes": [
          "The Build tool's modes now follow Dungeondraft's tools: **Building** (rooms), **Walls**, **Doors**, **Terrain** (grass, water and lava, which go under buildings) and **Objects**. **Building a map: floors, walls, doors and objects** now starts with a part for Dungeondraft users.",
          "Dungeondraft habits work: hold Alt to cut out part of a room, right-click to turn the next object, and use Ctrl and the mouse wheel to zoom (with a mouse wheel it used to jump; now it zooms gently). Here Alt also erases terrain (in Dungeondraft you paint over it) and removes walls, doors and objects (in Dungeondraft, the Select tool does that).",
          "With a mouse, walls can be placed by clicking corners, and finished with a double-click, a right-click or **Enter**.",
          "Doors now have styles: **Door**, **Secret** and **Opening** (a gap in the wall). A click finds the nearest wall.",
          "With a mouse, drag an object to move it.",
          "Rooms can be ovals as well as rectangles, and the brush size is picked with buttons from 1 to 5.",
          "Rooms now get walls where they meet grass, water or lava, not only where they meet empty space. A path or bridge painted in stone, wood or dirt before this update now has walls along the terrain beside it: open them with **Walls**, **Remove**, or paint it again with **No wall**.",
          "**Import Dungeondraft map** in the Build tool's bar brings in a Dungeondraft Universal VTT export as a new scene.",
          "Redo is **Ctrl+Y** as well as **Ctrl+Shift+Z**."
        ]
      },
      {
        "title": "Pages tell you when to reload (27 September 2026, later that evening)",
        "steps": [
          "When **Update: Reload** shows in the top bar, click it, or reload the page yourself (F5, or Cmd+R on a Mac)."
        ],
        "notes": [
          "When Tabletop is updated while you have a room open, the page now tells you: a message says \"Tabletop has been updated. Reload this page to get the new version.\" and **Update: Reload** appears in the top bar. Until you reload, that page keeps the old version, without any new tools.",
          "A table display reloads itself when Tabletop is updated, so the screen at the table keeps up without anyone touching it.",
          "Pages opened before this change get the message but not the button. A table display opened before it can't show the message either, so the GM is told to reload it instead.",
          "GM: if a tool you've read about isn't in your toolbar (the hammer for **Build the map**, say), reload first. See **Troubleshooting**."
        ]
      },
      {
        "title": "GM: build your own maps (27 September 2026, evening)",
        "steps": [
          "Click **Scenes** in the top bar.",
          "Click **New scene**.",
          "Choose **Blank grid**.",
          "Click **Create**. The Build tool is picked for you.",
          "In the Build tool's bar, check that **Building**, **Rectangle** (the square) and stone (the first floor) are picked. They are to begin with.",
          "Drag from one corner of a room to the opposite corner. You get a stone room with walls round it.",
          "Pick **Doors**.",
          "Click one of the room's walls. It becomes a door.",
          "When it's ready, click **Show to players** beside \"Only you can see this scene\" in the top bar."
        ],
        "notes": [
          "You can now build a battle map right on the grid with the Build tool: click **Build the map** (the hammer) in the toolbar, or press **B**.",
          "Paint rooms (stone, wood or dirt) in **Building** and grass, water or lava in **Terrain**, with a rectangle or a brush. Rooms get walls by themselves; you can turn that off to patch an uploaded map.",
          "Draw or remove walls along the grid lines. In **Doors**, click a wall to put a door in it, or pick **Secret** first for a secret door: you see a purple **S** on it, and players see an ordinary wall.",
          "Place objects such as tables, beds, chests, stairs, trees and a campfire, from 1×1 to 3×3 squares.",
          "Build on a blank grid, or over an uploaded map to patch it or add rooms. It needs a square grid.",
          "When you build on the scene players are on, they see each change as you make it, unless it's under fog. The bar then says \"Players see this scene as you build.\" To build in secret, cover the scene in fog first, or build on another scene.",
          "Each drag or click is one step for **Undo**. **Clear build** removes everything built on the scene, after asking you. What you build is saved with the scene and included in backups, and deleting the scene deletes it too.",
          "On a phone or tablet, one finger paints floors and draws walls. For doors and objects, tap: a drag moves the map instead.",
          "The full how-to is in **Building a map: floors, walls, doors and objects**."
        ]
      },
      {
        "title": "Also in this update",
        "steps": [],
        "notes": [
          "For players: maps the GM builds show up like any other map, under the fog. On the scene you're on, they appear as the GM builds them. A secret door looks like an ordinary wall.",
          "Blank grids (GM): **Blank grid** in **New scene** now has a **Start covered in fog** tick box, unticked to begin with. **Create** now takes you straight to the Build tool instead of the scene editor, and on a phone the **Scenes** panel closes so you can see the map. See **Adding maps**.",
          "Pages left open from before the update: reload them. An older page can't show built maps. It leaves them out, and a message that starts \"Tabletop has been updated.\" asks you to reload. See **Troubleshooting**.",
          "An out-of-date table display (GM): a table display can't show messages, so when it's the display's page that needs reloading, you get a message that starts \"A table display is running an older version of Tabletop\". Reload the page on the display's screen, or in the TV's browser.",
          "The table display while you build (GM): with **What I'm looking at, while I'm on the live scene** picked, the display now stays where it is while you use the Build tool, so the table doesn't jump around as you zoom in to build. It follows you again when you pick another tool. See **Showing the map on a second screen or a TV**.",
          "The \"Only you can see this scene\" banner (GM): it now sits just below a tool's options bar instead of covering it. On a phone it's still near the bottom of the map. See **Finding your way around a room**.",
          "New keyboard shortcuts (GM): **B** picks **Build the map**. In the Build tool, **[** and **]** make the floor brush smaller or bigger, or turn the next object before you place it. They're in the **Help & shortcuts** box and in **Keyboard shortcuts**."
        ]
      },
      {
        "title": "Earlier updates, also on 27 September 2026",
        "steps": [],
        "notes": [
          "The eraser takes tokens too (earlier that evening): drag the **Eraser** over tokens as well as drawings and notes. Locked tokens are never erased, and players can only erase their own drawings, notes and tokens. See **Drawing and notes**.",
          "This guide: step-by-step help for players and the GM. Open it from **How to use Tabletop** on the start page, or from **Read the full guide** in a room's **Help & shortcuts** box. When something goes wrong, look in **Troubleshooting**.",
          "The table display (GM): show the map on a second screen or a TV, exactly as players see it. Click **More** (the three dots) in the top bar, then **Table display** and **Open display window**. See **Showing the map on a second screen or a TV**.",
          "Google sign-in (GM): sign in with **Sign in with Google** on the start page instead of typing the GM password. See **Signing in as the GM**.",
          "Bringing in maps (GM): **New scene** takes Owlbear Rodeo backups (.ob2) with their fog and tokens, and Dungeondraft and other Universal VTT files with their exact grid. You can also drop or paste a map straight onto the board, and the grid can be read from a file name such as `Crypt 30x20.jpg`. See **Moving from Owlbear Rodeo** and **Adding maps**.",
          "Steadier connections (everyone): when a dropped connection comes back, the changes you made meanwhile now arrive exactly once. None go missing (as long as you don't reload the page), and none are applied twice.",
          "The first version of Tabletop: rooms players join with a link, tokens, drawing and notes, measuring, the pointer, dice and chat, initiative, scenes, fog of war, backups, and GM sign-in with a password. Players can start with **Joining a game**, and everyone with **Finding your way around a room**."
        ]
      }
    ]
  },
  {
    "id": "joining-a-game",
    "title": "Joining a game",
    "audience": "player",
    "intro": "Players don't need an account. All you need is the room link your GM sends you.",
    "parts": [
      {
        "title": "Join with the room link",
        "steps": [
          "Click the room link your GM sent you.",
          "On the **Join the game** screen, type your name in **Your name**.",
          "If you like, click a different colour under **Your colour**.",
          "Click **Join**, or press Enter.",
          "Wait a moment while it says \"Joining the room…\"."
        ],
        "notes": [
          "A colour is already picked for you at random.",
          "**Join** stays greyed out until you've typed a name. Names can be up to 32 characters.",
          "Your colour marks you in the chat and in the top bar. Your drawings start in your colour (you can pick another in **Draw**), and your pointer trail is always in your colour.",
          "This browser remembers your name and colour, so next time the link takes you straight in.",
          "In a private or incognito window, the browser can forget your name, colour and which tokens are yours when you close it. Use a normal window if you can.",
          "Use the same device and browser each session if you can. That's how the table knows which tokens and drawings are yours.",
          "On a different device or browser, the table treats you as someone new. You can't erase or move your old drawings, or delete your old tokens. You can still move and change unlocked tokens if the GM has **Move any unlocked token** turned on.",
          "The GM sees this same screen the first time they open a room in a new browser."
        ]
      },
      {
        "title": "Paste the link on the start page instead",
        "steps": [
          "Go to {here}.",
          "Paste the room link into the box under **Join a game**.",
          "Click **Join**.",
          "Choose your name and colour as above."
        ],
        "notes": [
          "**Join** only becomes clickable once what you pasted contains a whole room link. Pasting just the 12-character code from the end of the link works too.",
          "You can ignore the **GM sign in** box. It's only for the GM."
        ]
      },
      {
        "title": "Change your name or colour later",
        "steps": [
          "Click the speech-bubble button in the top bar to open **Chat & dice**.",
          "At the top of the panel, next to the list of who's here, click the person-and-pencil button (**Change your name or colour**).",
          "Change your name, your colour, or both.",
          "Click **Save**."
        ],
        "notes": [
          "Everyone in the room sees the change straight away, and this browser remembers it for next time.",
          "Messages you already sent keep your old name.",
          "The GM changes their name and colour the same way."
        ]
      }
    ]
  },
  {
    "id": "finding-your-way-around",
    "title": "Finding your way around a room",
    "audience": "everyone",
    "intro": "A room has the map in the middle, a bar along the top, tools down the left side and zoom buttons in a corner. Hover over a button to see its name, and its keyboard shortcut if it has one.",
    "parts": [
      {
        "title": "The top bar",
        "steps": [
          "Look at the top left for the room's name. The name of the scene you're looking at is just underneath it, in smaller grey text.",
          "GM: click the house button (**All rooms**) at the far left to go back to your list of rooms.",
          "Hover over the coloured circles to see who's in the room.",
          "Click **More** (the three dots) and **Copy invite link** to copy the room link. A message says it's copied.",
          "Click **More** and **Help & shortcuts** to see the keyboard shortcuts.",
          "Click one of the buttons at the right-hand end to open a panel."
        ],
        "notes": [
          "Each circle shows a person's first letter in their colour. After six people, the rest are shown as \"+\" and a number. GM: while \"Only you can see this scene\" is in a narrower top bar, they stop at four (three, narrower still), the last one counting the rest.",
          "The GM's circle has an orange ring around it, and in the list you see when hovering, the GM is marked \"(GM)\". In **Chat & dice**, the GM has a **GM** tag.",
          "Everyone is counted once for each tab or window they have the room open in. If a name shows up twice, that person has the room open twice.",
          "Players see the Tabletop logo where the GM has the house button.",
          "If your browser won't let the page copy, a message pops up showing the invite link so you can copy it yourself.",
          "**More** › **Table display** (GM only) is for showing the map on a second screen (see \"Showing the map on a second screen or a TV\"). **More** shows a green dot while a display is connected.",
          "**More** › **Dungeon, the map maker** (GM only) opens Dungeon in its own tab (see \"Open Dungeon, the map maker\")."
        ]
      },
      {
        "title": "The panels",
        "steps": [
          "Click a panel button in the top bar to open that panel on the right.",
          "Click the same button again, or the **X** (**Close**) at the top of the panel, to close it."
        ],
        "notes": [
          "**Chat & dice**: messages, dice rolls and who's here. A number on the button counts messages you haven't seen.",
          "**Tokens & images**: quick coloured tokens and uploaded images to put on the map. If the GM has turned this off for players, the panel says \"The GM has turned off adding tokens for players.\"",
          "**Initiative**: the turn order for combat.",
          "**Sound**: your own volume for the background sound, and for the GM, the sounds to put on.",
          "**Scenes** (GM only): every scene in the room. Preview one privately, or show it to the players.",
          "**Room settings** (GM only): the room's name, the invite link, what players are allowed to do, whether distances are in metres, backups, and deleting the room.",
          "Only one panel is open at a time. On a large screen, **Chat & dice** opens by itself when you enter a room."
        ]
      },
      {
        "title": "Help and keyboard shortcuts",
        "steps": [
          "Click **More** (the three dots) in the top bar, then **Help & shortcuts**.",
          "Read the list in the **Help & shortcuts** box.",
          "Press Esc, click the **X**, or click outside the box to close it."
        ],
        "notes": [
          "The most useful ones: V, D, E, M and P pick the tools (F picks fog, GM only); + and − zoom in and out; 0 fits the whole scene on screen; Ctrl+Z undoes and Ctrl+Shift+Z (or Ctrl+Y) redoes.",
          "On a Mac, use Cmd instead of Ctrl: Cmd+Z undoes, Cmd+Shift+Z or Cmd+Y redoes, and Cmd+D duplicates.",
          "Shortcuts don't work while you're typing in a box, or while a box like this one is open.",
          "There's no Help button on narrow screens such as phones."
        ]
      },
      {
        "title": "The toolbar on the left",
        "steps": [
          "Click a tool to pick it. The tool you're using is highlighted.",
          "Use the options that appear to the right of the toolbar for the tool you picked.",
          "Click **Undo** or **Redo** at the bottom of the toolbar to step back or forward."
        ],
        "notes": [
          "**Move & select (V)**: move tokens, select things, and drag empty space to move around the map.",
          "**Draw (D)**: freehand, lines, rectangles, ellipses and text notes. Players can only draw if the GM allows it. If the GM hasn't, you'll see \"The GM has turned drawing off.\" when you try.",
          "**Eraser (E)**: drag over drawings, notes or tokens to erase them. Locked tokens stay put. Players can only erase their own drawings and tokens. The tool's options also have **Clear my drawings** (for the GM, **Clear all drawings**), which asks you to confirm first. Undo brings them back.",
          "**Fog of war (F)**: GM only. Hide and reveal parts of the map.",
          "**Build the map (B)**: GM only. Paint rooms, walls, doors, terrain and objects onto the grid, with modes named after Dungeondraft's tools.",
          "**Measure (M)**: a ruler and spell areas.",
          "**Pointer (P)**: hold and drag to point. Everyone sees the trail.",
          "**Spells (S)**: cast a spell's effect, such as Magic Missile or Cloudburst, that everyone sees play.",
          "**Undo (Ctrl+Z)** and **Redo (Ctrl+Shift+Z)** only cover your own changes on the scene you're looking at. They're greyed out when there's nothing to undo or redo.",
          "Undo only remembers changes you've made since you opened the page. Reloading clears it."
        ]
      },
      {
        "title": "The selection bar",
        "steps": [
          "With **Move & select**, click a token, drawing or note on the map.",
          "Use the bar that appears along the bottom of the map to change it.",
          "Click an empty part of the map, or press Esc, when you're done."
        ],
        "notes": [
          "For one token you'll find its **Name**, its size in squares (from ½×½ up to 6×6), a colour for plain coloured tokens, status rings, **Rotate left ([)** and **Rotate right (])**, a button that makes it a prop that sits under characters, **Add to initiative**, **Duplicate (Ctrl+D)**, **Bring to front**, **Send to back** and **Delete (Del)**.",
          "To rename a token, type in the **Name** box, then press Enter or click somewhere else to save it. Press Esc to cancel what you typed.",
          "Each click of **Rotate left** or **Rotate right** turns the token 45°. On the keyboard, [ and ] do the same, and Shift+[ or Shift+] turns it 15°.",
          "**Flip** (beside the rotate buttons, for a token with a picture) mirrors its picture so it faces the other way. Click it again to flip it back. Its name and rings stay as they are.",
          "Clicking **Add to initiative** for a token that's already in the turn order just opens the **Initiative** panel.",
          "GM only: the eye button hides a token from players or shows it again (H), and the padlock button locks it so players can't move it (L).",
          "GM only: the footprints button, **Travel with the party**, on a token that isn't a character's (an NPC, a monster), takes it along whenever you take the party to another map or level. Click it again to leave it behind.",
          "GM only: the open door, **Move to another room**, on the same tokens, takes them to a map in another of your rooms, with their pictures, stats and HP (see **GM: move tokens to another room** in **Tokens**).",
          "For drawings and notes: a colour, **Edit note** for text notes, and (GM only) the eye button.",
          "Select several things and the bar shows how many, for example \"3 selected\" (or \"3 drawings\" when they're all drawings or notes), with the buttons that work on all of them.",
          "Shift+click adds something to the selection, or takes it out if it's already selected. Shift+drag on empty space draws a box to select everything inside it.",
          "The arrow keys move selected tokens one square. Delete or Backspace removes what's selected.",
          "You only see buttons for what you're allowed to change, and you can only delete things you're allowed to. Players only get **Duplicate** when the GM lets players add tokens.",
          "GM: objects made with the Build tool (a stove, a table) are part of the map, so **Move & select** passes over them. To move or delete one, press **X** for the Build tool's **Select** and click it; **X** again comes back. Clicking one with **Move & select** says so."
        ]
      },
      {
        "title": "Moving around the map and zooming",
        "steps": [
          "With **Move & select**, drag an empty part of the map to move around.",
          "Scroll the mouse wheel to zoom in or out at the spot under your pointer.",
          "Use the zoom buttons in the bottom-right corner: **Zoom out (−)**, **Zoom in (+)** and **Fit the scene (0)**.",
          "Click the percentage between the zoom buttons to fit the whole scene on screen."
        ],
        "notes": [
          "With any tool, you can move around by dragging with the right (or middle) mouse button, or by holding Space and dragging.",
          "On a laptop trackpad, scroll with two fingers to move around and pinch to zoom.",
          "On the keyboard, + zooms in, − zooms out and 0 fits the scene.",
          "GM: in the Build tool's **Objects**, and in **Select** with objects selected, the wheel turns objects instead; zoom with **Ctrl** and the wheel."
        ]
      },
      {
        "title": "Pop-up messages",
        "steps": [
          "Read the message that pops up at the bottom left of the map.",
          "Click it to make it go away, or wait and it disappears by itself."
        ],
        "notes": [
          "Error messages stay up a little longer than other messages.",
          "New chat messages and dice rolls pop up here while the **Chat & dice** panel is closed."
        ]
      },
      {
        "title": "GM: \"Only you can see this scene\"",
        "steps": [
          "When you look at a scene the players aren't on, look at the top bar, beside the scene's name. It says \"Only you can see this scene.\" and, on a wide window, names the scene the players are on.",
          "Click **Show to players** to move everyone to the scene you're looking at.",
          "Or click **Take the party here** at the top right of the map, then click where they arrive: the party's tokens come too, and players see this scene.",
          "Or click **Back to live scene** to return to the scene the players can see."
        ],
        "notes": [
          "Players only ever get the scene you've shown them. A scene you're previewing is never sent to them.",
          "In the **Scenes** panel, the players' scene is tagged \"Players see this\" and the one you're looking at is marked \"Previewing\".",
          "It sits in the top bar, so it never covers the map or a tool's options. On a narrower window it's shorter: a crossed-out eye stands in for the words, and **Back to live scene** is the curved-arrow button beside **Show to players**. Point at it, or tap the eye, to read it all, including which scene the players are on. On a narrow screen, such as a phone held upright, where the top bar has no room, it's a banner near the bottom of the map instead."
        ]
      },
      {
        "title": "\"Connection lost. Reconnecting…\"",
        "steps": [
          "If you see \"Connection lost. Reconnecting…\" near the top of the map, wait. Tabletop keeps trying to reconnect by itself.",
          "Keep playing if you like. Changes you make meanwhile are sent as soon as the connection is back.",
          "If the message doesn't go away, check your Wi-Fi or mobile data.",
          "If it still won't reconnect, reload the page."
        ],
        "notes": [
          "It tries again quickly at first, then about every 10 seconds.",
          "Coming back to the tab, or your device getting its connection back, makes it try again straight away.",
          "Nothing gets applied twice when it reconnects.",
          "Changes waiting to be sent are only kept while the page stays open, so reloading throws them away. Reload only if waiting doesn't help.",
          "When you first open a room it says \"Joining the room…\" while the room loads. A big room on a slow connection can take a little while."
        ]
      },
      {
        "title": "When the GM plays an opening crawl",
        "steps": [
          "Watch, or read along: a heading fills your screen, then the story so far rises slowly up it, over the map.",
          "To get back to the map before it ends, click **Close** at the top right, or press Esc. It closes on your own screen only."
        ],
        "notes": [
          "It ends by itself, and the map comes back.",
          "**Paused by the GM** at the top means the GM is holding it there. It carries on when they're ready.",
          "On a device set to reduced motion, you get the same words as a still page: scroll it, then click **Close**.",
          "It has no sound."
        ]
      }
    ]
  },
  {
    "id": "phone-and-tablet",
    "title": "Using a phone or tablet",
    "audience": "everyone",
    "intro": "Tabletop works in the web browser on phones and tablets too. The map works with touch, and the screen rearranges itself to fit.",
    "parts": [
      {
        "title": "Touch controls",
        "steps": [
          "Tap a token to select it.",
          "Drag a token to move it, if you're allowed to.",
          "With **Move & select**, drag an empty part of the map with one finger to move around.",
          "Pinch with two fingers to zoom in and out.",
          "Move two fingers together to slide the map, whatever tool you've picked.",
          "Tap an empty part of the map when you're done with a selection."
        ],
        "notes": [
          "With **Draw**, the **Eraser**, **Measure**, **Pointer**, or (GM) **Fog of war** or **Build the map** picked, one finger uses the tool. Use two fingers to move around, or switch back to **Move & select**.",
          "The zoom buttons work on touch screens too.",
          "Selecting several things at once needs Shift+click or Shift+drag, so it needs a keyboard.",
          "Tokens snap to the grid when you let go, and there's no Alt key to stop it. Select a token and tap the magnet in its bar: tokens you let go of then stay exactly where you put them, on this device, until you tap it again."
        ]
      },
      {
        "title": "How the screen changes on a small screen",
        "steps": [
          "Tap a panel button in the top bar. The panel opens on top of the map.",
          "Tap the **X** (**Close**) at the top of the panel to see the map again."
        ],
        "notes": [
          "On narrow screens, the coloured circles showing who's here are hidden to save space (and, for the GM, the season button). You can still see who's here at the top of the **Chat & dice** panel; **Help & shortcuts** and **Table display** are under **More**.",
          "The zoom buttons move to the top-right corner (or the bottom right while a tool's options are showing), and the percentage is hidden.",
          "The selection bar becomes a single row. Swipe it sideways to reach more buttons.",
          "With a phone held sideways, the toolbar scrolls if it doesn't fit.",
          "**Chat & dice** doesn't open by itself on smaller screens. Tap its button when you want it."
        ]
      },
      {
        "title": "If a very big map is slow, or closes the browser",
        "steps": [
          "Open **Chat & dice**.",
          "Click the person-and-pencil button (**Change your name or colour**).",
          "Under **This device**, set **Sharp maps on this device** to **Never**."
        ],
        "notes": [
          "A very big map is shown from a smaller copy until you zoom in. **Never** keeps it that way on this device: zoomed right in, the map is a little softer, and the device needs less memory.",
          "**Automatic** does the same by itself on a device with little memory (most phones and tablets), and fetches the whole map when you zoom in on one with plenty. **Always, when zoomed in** fetches the whole map on any device.",
          "It's only for this device, and anyone can set it, players too.",
          "It makes no difference to a map that has no smaller copy yet. The GM's page makes one the first time it shows the map (see **Very big maps** under **Adding maps**).",
          "If maps are still slow to appear, see **If maps are slow to appear on a device** under **Seasons**."
        ]
      }
    ]
  },
  {
    "id": "map-3d",
    "title": "The map in 3D",
    "audience": "everyone",
    "intro": "The 3D view shows the map tilted, like a map on a table: walls and shut doors stand up out of it in their own colours, a built map's trees, rocks and furniture stand up too, its buildings have roofs, tokens stand on it as cardboard figures, and the day's rain and snow fall on it. It shows what you'd see on the flat map, it follows the game as it happens, and each device turns it on for itself with the **3D** button by the zoom buttons.",
    "parts": [
      {
        "title": "Turn it on",
        "steps": [
          "Click **3D** by the zoom buttons to see the map in 3D.",
          "Click it again for the flat map."
        ],
        "notes": [
          "It's only on this device: other players, the GM and the table display don't change.",
          "Every device has the button. To take it away on one, open **Chat & dice**, click **Change your name or colour** and, under **This device**, untick **Offer a 3D view of the map**. Tick it to have the button back.",
          "A device that was showing 3D when it was closed opens in 3D next time.",
          "If a device can't show 3D (an old one, or one without WebGL), a message says so and the map stays flat."
        ]
      },
      {
        "title": "Look around",
        "steps": [
          "Drag with the mouse, or one finger, to swing round the map and tilt it.",
          "Zoom with the mouse wheel, by pinching, or with the **+** and **−** buttons (or the + and − keys).",
          "Slide along the map with a right-drag, or two fingers.",
          "Click **Fit the scene** (or press 0) to see the whole scene again, from the south."
        ],
        "notes": [
          "It opens looking at the part of the map you were looking at on the flat map, with north away from you."
        ]
      },
      {
        "title": "What it shows",
        "steps": [
          "The floor is the map exactly as the flat map shows it: the picture, a built map, the grid, drawings, and the fog and darkness over them.",
          "Walls and shut doors stand up: walls from a map brought in from Dungeon or a Universal VTT file, and walls built with the Build tool. Open doors are gaps. A window built with the Build tool is wall below and above a pane of glass you can see through.",
          "Walls stand in their own colours, as the map paints them, so stone, brick and wooden walls look like themselves. On a built map with one of Dungeon's wall textures (**Plain walls** in the Build tool's **Walls** bar), the Build tool's walls wear that texture.",
          "On a map with open ground (grass, or trees outside, or an outdoor picture), the rooms of a map made with the Build tool, or of a map brought in from Dungeon or with its Dungeondraft project file, are buildings, and each has a roof. So are rooms a map's walls close off (walls loaded from its Dungeondraft or Universal VTT file under **Lighting and line of sight** in **Edit scene**), when nothing else says where its rooms are. When one of the party's characters (or a token a player put down) goes inside, its roof lifts off so everyone sees in, and it comes back when they leave. Rooms on a map with no open ground are underground: no roofs. A roof rises with its building's width, so a great hall's roof stands far above a cottage's (up to 12 m over its walls). Walls stand 3 m, except a Dungeon map's walls made taller or lower there (2 to 10 m): they stand at their height, a building's roof starts on top of its walls, and doors and windows keep their size. A scene shows those heights once it's updated from Dungeon.",
          "On a map made with the Build tool, its objects stand up too, every one in a shape of its own made for it: a table's top on four legs, a chair with its back, a bed with its pillow and cover, a bookcase as tall as a person with its shelves of books, barrels with their hoops, a tub you can see into, trees with trunks under their crowns, evergreens as tall cones, a bare tree's branches. Each is in its own colours (leaves in their drawing's, so they change with the seasons), at its real height, with flames and glowing magic lit by themselves. A tankard, a candle or a platter put on a table sits on the table. Rugs, stains, trapdoors and the ways to other levels (stairs, ladders, hatches) lie flat, painted on the floor.",
          "A map brought in from Dungeon, or a Dungeondraft map with its project file (**Dungeondraft data** under **Map** in **Edit scene**), knows where its trees, bushes, rocks, stumps and fallen logs are: they stand up where the picture paints them, as big as it paints them, in its colours, and the painted ones come off the floor under them, with the ground from nearby in their place (on a big map this takes a moment after the 3D view opens). Buildings, water and cliffs under a tree stay as painted. A Dungeondraft map's furniture stays painted; a map made in Dungeon has everything placed in it stand up, in the same shapes as the Build tool's, turned as placed, while rugs, stains and the like stay painted. A map brought in from Dungeon before 15 November 2026 needs bringing in again for that.",
          "A Dungeondraft map's cliffs (its cliff paths, Dungeondraft's own or an asset pack's) stand up as rock along where the picture paints them, as wide as they're drawn, once its project file is attached. Where cliffs cut land off from the rest of the map (running from edge to edge, pieces a few squares apart, say either side of a building, counting as one), they're a drop: the larger part stays level with the cliffs' tops, and the land cut off lies a cliff's height below, with everything standing on it. A cliff that cuts nothing off stands as a ridge of rock.",
          "A cave or dungeon map drawn on black stands its black up as solid rock, a wall's height, round its tunnels, caverns and rooms, so they're walled in with no walls loaded, and no rain or snow falls there in 3D. Labels written on the black, and small dark shadows on the floor, don't count.",
          "A map that's just a picture, with no map data, has its trees, bushes, bare trees and rocks found by their colour against the ground round them: they stand up where they're painted, as big as they're painted, and the painted ones come off the floor. A cliff drawn as a long band of cool grey rock stands up as rock along it, as Dungeondraft's own do. It works best on open ground in one colour (snow, grass, sand); buildings, paths, walls and things the ground's own colour (a snow-covered rock on snow) stay painted.",
          "Everything stands at real-world size, a square being 1.5 m (5 ft): walls and rock 3 m, doors 2.1 m, a pine about three times as tall as its crown is wide, a leafy tree about one and a half times, cliffs from 2.4 m to 6 m.",
          "Tokens stand up as figures, their pictures turned towards you, on a stand in their colour. Props (furniture, doors and other objects put down as tokens) lie flat.",
          "Look down from higher up and the figures lean back towards you and settle onto their stands, so you still see their pictures, not their edges. From overhead each lies on its stand with its picture fitted in the token, as on the flat map, its name under it. A tall figure gets smaller as it leans, so it stays over its own square; a wide picture keeps its size. Tilt back down and they stand up again.",
          "A token whose middle is over something it can stand on stands on top of it: a pillar, a plinth, a statue's base, a crate, a barrel, a table, a rock. Move it off and its figure steps down. A token under a tree, a tent or a market stall's awning stays under it, and one in a bush stays in it.",
          "A token's name is on a plate at the front of its stand, turned towards you, just as the flat map shows it under the token (a prop's lies on the floor below it). Seen from above, it moves out in front of the stand, under the picture. Its health bar is over the name, as on the flat map: a character's for everyone, a monster's for the GM alone. Names and bars fade away as you zoom out, so a crowded map doesn't fill with writing; zoom in to read them.",
          "When someone moves a token on the flat map, its figure slides there in 3D.",
          "Spells show too, moving as on the flat map, and as tall as the spell list makes them. Fog Cloud, Darkness and the other spheres are domes as tall as they're wide. Wall of Fog, Stinking Cloud, Acid Rain and the other cubes rise as tall as their side. Moonbeam is a column of light 15 m high, Tiny Hut and the other force domes a glowing dome, and Wall of Water and the other walls stand 3 m high. Entangle, Web and Circle of Flame rise a metre or two, and Grease, Spike Growth, a pit and water lie on the floor.",
          "Spells on tokens stand round their figures. Shield, Mage Armor and the other shells are a bubble over the figure, Faerie Fire glows all the way up it, Heat Metal glows over its body, and Hold Person binds it with rings at three heights. A burning or icy blade is held at its hand, and a swarm of insects buzzes all round it. Treeform stands it as a tree, Mirror Image and Blur stand faint copies of it beside it, and Haste leaves after-images standing where it was a moment ago.",
          "A spell being cast plays where it goes: a Fireball and the other bursts swell as a sphere where they land, Cloudburst falls as a column of rain 20 m high, a bolt or ray flies at chest height, and a sign rises round its figure as rings of light. Tentacles writhe up to 3 m, Blacksphere is a dome of black force, Mystic Record's quill writes at chest height, and someone in Watery Form lies flat in their puddle.",
          "The day's weather falls on the map: rain slanting with the wind, snow drifting down, mist over the far end of the map in heavy weather or under an overcast sky, and now and then lightning in a storm (heavy rain with a strong wind).",
          "Where the weather reaches the map, it sits in a landscape: a sky in the day's weather, the map's ground running on to the horizon, and ranges of hills or mountains round it, by the scene's **Weather region**: jagged snow-capped peaks for Mountains, white rolling hills for Tundra, flat-topped mesas for a desert, the sea on one side for Coast, green hills elsewhere. A cold day puts snow on the tops; rain and snow fade the far ranges, and a storm hides them. Indoors, underground and in a cave there's none."
        ],
        "notes": [
          "Players never see more in 3D than on the flat map. Walls stand only where you've seen: under the fog, or in darkness the party hasn't explored, there's nothing to give a room's shape away. Walls in places explored earlier are darker.",
          "Spell areas and the spells on tokens under the fog, or in the dark, are hidden as on the flat map, the sides of a dome or a column too. A spell being cast shows over the fog, as it does on the flat map, but for a sign (a divination's eye, a charm's spiral), which the fog and the dark hide.",
          "A pit doesn't go down into the floor in 3D: it's drawn on it, as on the flat map. No spell stands taller than 20 m, so a huge cloud is a low dome rather than a sky-high one.",
          "A token or a built map's object under the fog doesn't stand up for players either, and a building's roof shows to a player only once they've seen the building, from inside or out. The GM sees everything, with the fog and the dark dimmed, as on the flat map, and roofs half see-through.",
          "On a map that's just a picture, what's found is a good guess, not the map maker's word: a green flag can stand up as a bush, and a pale tree on snow can be missed. Houses stay flat. For exact trees and buildings, build them with the Build tool, or bring the map in from Dungeon or with its Dungeondraft project file.",
          "A map drawn on dark stone rather than black stays flat when its floors are much the same colour as the stone round them: there's no telling them apart.",
          "A tree painted over a building, water or a cliff stays painted there, under the one standing up.",
          "A project file attached before cliffs came in (15 November 2026) has no cliffs in it: attach it again (**Dungeondraft data** › **Change…**) for them to stand up. A cliff is known by its path's picture having \"cliff\" in its file name; a cliff path named otherwise stays flat.",
          "The weather is the calendar's, where rain and snow fall on this map: GM, see **Weather on this map** in **Calendar**. On a device set to reduce motion, nothing falls in 3D and there's no lightning: only the mist shows.",
          "It only shows the map. Moving tokens, drawing, measuring, the fog and the Build tool all work on the flat map: picking a tool goes back to it, but for the Build tool, which keeps the 3D view to check the build by (see **GM: check a build in 3D**). The arrow keys still move a selected token.",
          "Pings, rulers and compass roses show on the flat map only.",
          "On a phone or tablet the 3D view uses a smaller picture of the map, to stay quick. If it makes a device slow, click **3D** to go back to the flat map, or untick it under **This device**."
        ]
      },
      {
        "title": "GM: check a build in 3D",
        "steps": [
          "Pick the Build tool, then click **3D**.",
          "On a computer or a big tablet, the 3D view opens beside the flat map: build on the flat map on the left, and every wall, door, roof and object shows on the right as you put it down.",
          "Drag in the 3D view to swing round what you've built, and use the wheel or a pinch there to look closer. The zoom buttons work the flat map.",
          "Click **3D** again for the flat map alone."
        ],
        "notes": [
          "Picking another tool goes back to the flat map, as it does from the 3D view anywhere.",
          "On a phone there's no room for both: the 3D view takes the map's place, and the Build tool stays picked, so clicking **3D** again brings you back to building where you were.",
          "Dungeon has the same 3D view beside its map, with its own **3D** button: see its guide."
        ]
      },
      {
        "title": "GM: the table display in 3D",
        "steps": [
          "Click **More** (the three dots) in the top bar, then **Table display**.",
          "Tick **Show the map in 3D on the display (new)**.",
          "Click **Open display window**, or **Copy display link**: the link now opens the display in 3D."
        ],
        "notes": [
          "The display shows what players see, in 3D. With **What I'm looking at** picked, its camera swings to wherever you point it on your flat map.",
          "Move the mouse over the display to show its **Flat map (2D)** button, and click it to go back to the flat map there."
        ]
      }
    ]
  },
  {
    "id": "tokens",
    "title": "Tokens",
    "audience": "everyone",
    "intro": "Tokens are the markers for characters, monsters and objects on the map. A plain coloured token is a circle. A picture token shows the picture in its own shape. You can add either kind, then move them, name them, size them and mark them with status rings.",
    "parts": [
      {
        "title": "Add a quick coloured token",
        "steps": [
          "Click the **Tokens & images** button (the pictures icon) in the top bar.",
          "Under **Quick token**, type a name in the **Name (optional)** box, if you want one.",
          "Click one of the coloured circles."
        ],
        "notes": [
          "The token appears in the middle of your view, on the nearest square that doesn't already have a token on it. It starts one square in size.",
          "A coloured token shows the first letters of its name, with the full name underneath.",
          "The name box empties after each quick token, ready for the next name.",
          "The new token is selected straight away and the **Move & select** tool is switched on, so you can drag it at once.",
          "If the GM has turned off adding tokens for players, the panel only says **The GM has turned off adding tokens for players.**"
        ]
      },
      {
        "title": "Upload pictures for tokens",
        "steps": [
          "Click **Tokens & images** in the top bar.",
          "If you're the GM, make sure the **Tokens** tab is chosen. (Players see **Your images** here instead.)",
          "Click **Upload**.",
          "Choose one or more picture files.",
          "Click a picture in the list to place it in the middle of your view, or drag it onto the map and let go where you want it."
        ],
        "notes": [
          "A token you drag in snaps into the square where you let go, when the scene's **Snap tokens** box is ticked. To put it between squares, hold **Alt** as you let go. This works for monsters and NPCs too.",
          "Uploading only adds pictures to the list. Nothing appears on the map until you click or drag one.",
          "While files are uploading, the button shows how many are still going.",
          "If you've typed something in the **Name (optional)** box, a picture you click gets that name (a picture you drag in doesn't). The name stays in the box, so every picture you click gets it until you clear the box.",
          "The picture keeps its shape and is fitted inside the token's square. If it has a name, the name is shown underneath.",
          "Players only see the pictures they uploaded themselves, and can have up to 100. After that they see **You've uploaded as many images as a player can. Delete some of yours first.**",
          "GM: what you upload goes into **Your tokens**, at the top of the **Tokens** tab, and it's there in every one of your rooms (the library holds up to 1,500 pictures). On each one: **Rename**, **Move to…** (Monsters or NPCs), and **Take out of the library** (the bin), for every room; tokens of it on maps stay.",
          "GM: under **Only in this room**, your **Tokens** tab lists the pictures players have uploaded, and any you uploaded before 15 November 2026. To have yours in every room, click **Select**, **Pick all**, then **Keep in every room**, or use the folder button on one. A player's picture stays theirs.",
          "GM: the **Monsters** tab has 55 ready-made monsters, sized for the map. See **Monsters**.",
          "GM: the **NPCs** tab makes a token for any race and class from the campaign handbook. See **NPC tokens by race and class**.",
          "The GM's **Maps** tab holds map pictures. You use those from the **Scenes** panel."
        ]
      },
      {
        "title": "Rename or delete a picture",
        "steps": [
          "In the **Tokens & images** list, point at the picture. Two small buttons appear in its top-right corner.",
          "Click **Rename** (the pencil).",
          "Type the new name in the **Rename image** window.",
          "Click **Rename**."
        ],
        "notes": [
          "On a phone or tablet, the two buttons are always showing.",
          "Each uploaded picture starts out named after its file.",
          "To delete a picture, click **Delete** (the bin). You're asked **Delete image?** first, and then it's removed for good.",
          "The warning says anything using the picture will show a blank. On the map, a token that used it turns into a plain coloured circle showing the first letters of its name. A scene that used it as its map shows just its background, with the message that it couldn't load the map.",
          "GM: you can rename or delete any picture, including the ones players uploaded. Players can only rename or delete their own."
        ]
      },
      {
        "title": "Drop or paste picture files onto the map",
        "steps": [
          "Drag one or more picture files from your computer onto the map.",
          "Let go where you want them."
        ],
        "notes": [
          "Each picture is uploaded and becomes a token where you let go. If you drop several, they're laid out in a row, one square apart.",
          "GM: the pictures you drop or paste go into **Your tokens** too, for every room.",
          "They snap into the square where you let go, when the scene snaps. To put them exactly where you let go, hold **Alt** as you drop them (or turn snapping off with the magnet in a token's bar).",
          "You can also copy a picture and press **Ctrl+V** with the map in front of you. It becomes a token in the middle of your view.",
          "GM: a big picture (1600 pixels or more along its longest side), a Dungeondraft or other Universal VTT file, or an Owlbear Rodeo backup opens the **New scene** window instead of making a token. Pictures dropped together with a Dungeondraft project file (.dungeondraft_map) all go to the **New scene** window, whatever their size, and the project file's data is attached to the new scene for exact seasons. A project file dropped on its own onto a scene whose picture could be its export opens the **Dungeondraft data** window for that scene; otherwise it waits in the **New scene** window for its export.",
          "If a player drops a map file (a Dungeondraft or other Universal VTT file, a Dungeondraft project file, or an Owlbear Rodeo backup), they see **Only the GM can add maps.** A big picture that a player drops or pastes simply becomes a token."
        ]
      },
      {
        "title": "Move a token",
        "steps": [
          "Choose the **Move & select** tool (the arrow in the toolbar on the left), or press **V**.",
          "Drag the token to where you want it.",
          "Let go. The token snaps into the square.",
          "To place a token between squares, hold **Alt** as you let go."
        ],
        "notes": [
          "Tokens only snap when the scene's **Snap tokens** box is ticked. The GM sets this in the **Scenes** panel, under **Grid**, and it's on by default. With **Never snap to the grid** ticked in **Room settings**, tokens never snap, in any scene.",
          "Without Alt (on a phone or tablet, say): select the token and click or tap the magnet in its bar. Tokens you let go of on this device then stay exactly where you put them. Click it again to snap them. The magnet only shows where the scene snaps.",
          "Everyone else looking at the same scene sees the token move while you drag it.",
          "To nudge a token one square, select it and press an arrow key. On a hex grid it moves to the next hex.",
          "Dragging empty map moves your view instead of a token.",
          "If you're a player and aren't allowed to move a token, dragging it moves the map instead.",
          "Players can't pick up anything that's under fog."
        ]
      },
      {
        "title": "Select several things and move them together",
        "steps": [
          "With **Move & select** on, click the first token.",
          "Hold **Shift** and click more tokens, drawings or notes to add them. Shift+click one again to take it out.",
          "Or hold **Shift** and drag a box, starting on empty map, to select everything inside it.",
          "Drag any of the selected tokens to move the whole group."
        ],
        "notes": [
          "The box picks up tokens whose centre is inside it, and drawings and notes that are completely inside it. If you already had something selected, the box adds to it.",
          "Tokens, drawings and notes all move together. The token you're holding snaps to the grid and everything else keeps its place around it. Tokens that were on the grid stay on the grid.",
          "Selected tokens get a dashed light-blue circle, and selected drawings glow light blue.",
          "To clear the selection, click empty map or press **Escape**.",
          "Arrow keys, rotating and duplicating work on every selected token at once."
        ]
      },
      {
        "title": "Change a token with the bar that appears",
        "steps": [
          "Click a token to select it. A bar with its settings appears at the bottom of the map.",
          "Type a name in the **Name** box.",
          "Press **Enter**, or click somewhere else, to save the name.",
          "Choose a size from the **Size in squares** list: ½×½ (Tiny), 1×1 (Small/Medium), 2×2 (Large), 3×3 (Huge), 4×4 (Gargantuan) or 6×6.",
          "For a plain coloured token, click a colour dot to change its colour.",
          "Click one of the six hollow coloured rings to put that ring around the token. Click it again to take it off.",
          "Click **Rotate left** or **Rotate right** to turn the token 45 degrees.",
          "Click the armchair button, **Make it a prop (sits under characters)**, to make the token a prop.",
          "Click the crossed-swords button, **Add to initiative**, to put the token in the initiative list."
        ],
        "notes": [
          "Press **Escape** in the **Name** box to cancel a name change.",
          "The names in brackets are the D&D sizes of creature that take up that much of the map: a Tiny creature half a square, Small and Medium ones a square, Large 2 by 2, Huge 3 by 3 and Gargantuan 4 by 4.",
          "A ring brightens when it's on. Pointing at the rings shows **Status rings**. The six colours are red, orange, green, blue, purple and white, and a token can wear several at once.",
          "Props, such as doors, chests or furniture, always sit underneath characters. Click the armchair again to turn a prop back into a character.",
          "**Add to initiative** adds the token with its name and a roll (a d10, with a character's INT bonus from their sheet), then opens the **Initiative** panel. If the token is already there, it just opens the panel.",
          "Tokens with a picture don't have colour dots.",
          "If you're a player and aren't allowed to move a token, you can still click it to select it. Its name and size are greyed out and most buttons don't appear, but you can still click **Add to initiative**, and **Duplicate (Ctrl+D)** if the GM lets players add tokens."
        ]
      },
      {
        "title": "Duplicate, stack and delete",
        "steps": [
          "Select one or more tokens.",
          "To copy them, click **Duplicate (Ctrl+D)** (the two-pages button) or press **Ctrl+D**.",
          "To change which token is drawn on top, click **Bring to front** or **Send to back**.",
          "To remove the selection, click **Delete (Del)** (the bin) or press **Delete**."
        ],
        "notes": [
          "You can also erase tokens with the **Eraser** (**E**): drag it over them.",
          "Copies appear one square to the right and get numbered names: \"Goblin\" becomes \"Goblin 2\", then \"Goblin 3\", always one higher than the highest number already on the scene. Unnamed tokens stay unnamed.",
          "The copies are selected afterwards, so you can drag them straight away.",
          "When a player copies a GM's token, the copy is never hidden or locked.",
          "Props stay underneath characters even if you bring a prop to the front.",
          "If you delete something by mistake, press **Ctrl+Z** to undo it."
        ]
      },
      {
        "title": "GM: move tokens to another room",
        "steps": [
          "Select the tokens: an NPC, a monster, a prop, one or several.",
          "Click **Move to another room** on the bar (the open door).",
          "Under **Room**, choose one of your other rooms.",
          "Under **Map**, choose the map they go to. The one that room's players see is chosen first, marked \"(players see this)\".",
          "Click **Move**.",
          "When the window says where they went, click **Open** and the room's name to go there, or **Close** to stay here."
        ],
        "notes": [
          "They land in the middle of that map, standing around each other as they stand now: they keep the same number of squares between them, at that map's squares, and land on its grid. Drag them where they belong once you're there.",
          "Each keeps its name, size, colour, rings, turn, flip, hidden or shown, lock, prop or character, and **Travel with the party**. Its picture comes too (the other room gets its own copy, unless it has that picture already), and so do its stats and HP, the campaign note it's linked to, and the spells on it, with the rounds they have left.",
          "Nothing leaves this room until the other room has all of it. If something goes wrong on the way (that map has as much on it as a map can hold, say, or that room is full), nothing moves, and the window says why.",
          "Once they're there, they leave this room: its map and its initiative list. **Undo** can't bring them back here; to bring them back, move them back the same way.",
          "Only your own tokens move. Characters' tokens stay, because their players would be left here without them: put characters in the other room from its **Party**, at the top of **Tokens & images**. Tokens players put down stay theirs, in this room, and a compass stays with its map. With some of those selected too, the rest move and the window says who stays.",
          "Nobody's view changes: nobody goes with them. Anyone on that map sees them arrive, unless they're hidden.",
          "To take everyone, people and all, to another room instead, see **Move everyone to another room** in **Room settings**.",
          "To move a whole map with everything on it, see **Move a map to another room** in **Scenes**."
        ]
      },
      {
        "title": "Undo and redo",
        "steps": [
          "To take back your last change, click **Undo (Ctrl+Z)** or press **Ctrl+Z**.",
          "To put it back again, click **Redo (Ctrl+Shift+Z)** or press **Ctrl+Shift+Z**."
        ],
        "notes": [
          "The two buttons are the curved arrows at the bottom of the toolbar on the left.",
          "Undo only takes back your own changes on the scene you're looking at. The buttons are greyed out when there's nothing of yours to undo or redo there.",
          "Undo remembers up to 200 of your changes, and only in the browser tab where you made them. If you reload the page or close the tab, you can't undo them any more."
        ]
      }
    ]
  },
  {
    "id": "lighting",
    "title": "Lighting and line of sight",
    "audience": "everyone",
    "intro": "With lighting on, players see only what the party can see. Walls and shut doors block sight, and in the dark only what a light, or the party's own light, falls on shows. The rest of the map is dark, and so is anything on it.",
    "parts": [
      {
        "title": "Turn it on (GM)",
        "steps": [
          "Open **Edit scene** (the pencil beside the scene) and find **Lighting and line of sight**.",
          "Tick **On for this scene**.",
          "Choose **Daylight** (lit all over: only walls block sight), **Night: moon or starlight** or **Dark: underground** (only lights show). At night or in the dark, set how far **The party's own light** reaches (6 m, or 20 ft, to begin with).",
          "At night, characters with nightvision see more, in black and white: the elves (Nyloran, Sylvan, Duga) to 100 m and half-elves to 50 m, as the handbook has it (and as far as **How far the party sees** at most). It comes from their sheet's race. Everyone else sees only what the lights and the party's own light show, as in the dark.",
          "Set **How far the party sees** (18 m, or 60 ft, to begin with): their sight fades out there, light or dark. 0 lets them see as far as the walls allow."
        ],
        "notes": [
          "Both are distances in the scene's own unit, metres or feet, with the squares they come to beside them. They stay the same distance on a map whose squares are bigger or smaller.",
          "You see the players' dark dimmed, so you can still see the whole map. To see it as players do, use the fog tool's player view.",
          "The fog of war still covers what it covers: players see only where both let them.",
          "It's set for each scene. A map from Dungeon whose light is dark starts on **Dark**."
        ]
      },
      {
        "title": "Doors (GM)",
        "steps": [
          "With lighting on, each door has a marker on the map: brown when it's shut, green when it's open.",
          "Click a marker to open or shut its door. Players' sight changes at once."
        ],
        "notes": [
          "A token standing on the marker is picked instead: move it aside first.",
          "Secret doors made with the Build tool are walls to the players' sight.",
          "Windows made with the Build tool have no marker: players always see through them, and their tokens are stopped by them as by walls."
        ]
      },
      {
        "title": "Lights (GM)",
        "steps": [
          "With lighting on, each light from the map has a marker: a dot of its colour (pale yellow for plain light), dashed round when it flickers.",
          "Click a marker. The **Light** bar shows: pick a colour, **Plain** for none, tick **Flickers** for a torch or a fire, set how far its light **Reach**es, or **Remove** it.",
          "Drag a marker to move its light.",
          "To add a light of your own, open **Edit scene** › **Lighting and line of sight**, click **Add a light**, then click the map where it goes (Esc to cancel).",
          "Click anywhere else on the map, or the ×, when you're done."
        ],
        "notes": [
          "In the dark or at night, a coloured light tints what it falls on, only as far as its light goes (never through a wall), and a flickering one wavers. By day they look the same as plain light.",
          "A light's colour in a map from Dungeon comes with it, unless the map has its lighting drawn into the picture. Bringing a map in again from Dungeon keeps the colour and flicker you gave a light in the same spot, and the lights you added."
        ]
      },
      {
        "title": "Walls stop tokens",
        "steps": [
          "With lighting on, a player's token dragged into a wall or a shut door stops there. Take it round through a doorway.",
          "The arrow keys don't step a player's token through a wall either."
        ],
        "notes": [
          "The GM's tokens go anywhere. To let players' tokens through on a scene, untick **Walls and shut doors stop players' tokens** in **Edit scene** › **Lighting and line of sight**.",
          "Fog and darkness from spells block sight, but not tokens."
        ]
      },
      {
        "title": "Who the party sees with",
        "steps": [
          "The party sees from every character token (placed from the **Party**) and every token a player put down, shown and not a prop.",
          "Players share what all of them see, unless the GM gives each player their own sight (below)."
        ],
        "notes": [
          "Monsters and other tokens the GM put down don't see for the party.",
          "With no party token on the scene, players see only dark (and what the party has explored)."
        ]
      },
      {
        "title": "What the party has explored",
        "steps": [
          "Wherever the party has seen stays on the map for players after it moves on, dimmed: the map shows, but not the tokens on it, so a monster isn't seen until someone's looking.",
          "Places never seen stay black. What the party sees now shows in full."
        ],
        "notes": [
          "It's kept for each scene, for everyone, from one session to the next.",
          "GM: **Edit scene** says how much of the scene has been explored. **Forget what the party has explored** makes it all dark again."
        ]
      },
      {
        "title": "Each player's own sight",
        "steps": [
          "GM: in **Edit scene**, under **Lighting and line of sight**, tick **Each player sees only through their own character**.",
          "Each player says who they play: in **Tokens & images**, click the person button beside their character in the **Party** (it lights up). The GM can set it for them with the person button on the GM's side.",
          "Each player then sees only through their character's token and the tokens they put down. Only the tokens in their own sight show, other characters' too, and each character keeps an explored map of their own."
        ],
        "notes": [
          "A player with no token of their own on the scene sees with the whole party.",
          "Who plays whom is kept for every room, for each browser: on a new browser or a phone, pick again.",
          "GM: you see what the whole party sees, and everything any character has explored. To see one player's view, use the fog tool's **Player view** and choose them under **Look as**.",
          "While the party sees together, what it explores is kept for every character on the scene too, so turning this on later keeps it. A character's own map grows while their player is at the table."
        ]
      },
      {
        "title": "Walls, doors and lights",
        "steps": [
          "A map from Dungeon brings its walls, doors and lights, and so does any Universal VTT file (.dd2vtt, .uvtt). Walls and doors made with the Build tool count too.",
          "For a scene brought in before 29 October 2026: **Update from Dungeon** brings them, or click **Load walls, doors and lights from a map file** in **Edit scene** and choose the map's file."
        ],
        "notes": [
          "Edit scene says how many walls, doors and lights the scene has from its map."
        ]
      }
    ]
  },
  {
    "id": "character-sheets",
    "title": "Character sheets",
    "audience": "everyone",
    "intro": "The party's characters come from the group's character sheets in Google Sheets: their tokens, their cards, the HP bars under their tokens, their attack rolls and their initiative. Tabletop reads the sheets every minute while a room is open and never changes them.",
    "parts": [
      {
        "title": "Place your character",
        "steps": [
          "Click the **Tokens & images** button in the top bar.",
          "The **Party** is at the top. Click your character to put them in the middle of your view."
        ],
        "notes": [
          "Each character's token is a full-body figure of their class in action (an archer for a ranger, a hooded rogue for a rogue), or another the GM chose for them, in their race's colouring, with their classes' emblems at their feet. A character with a picture the GM chose shows that instead.",
          "The token is named after them and stands for their sheet: its card, HP bar and rolls come from there.",
          "Players can place characters when the GM lets players add tokens (**Room settings**).",
          "Click the person button beside your character to say you play them (it lights up). With each player's own sight on (**Lighting and line of sight**), you see through their token."
        ]
      },
      {
        "title": "A character's card",
        "steps": [
          "Click a character's token on the map.",
          "Their card shows on the right, above the bar at the bottom (on a phone, over the bar): HP, AC (in brackets, with a shield on the attack's side), initiative and spell points.",
          "Click an attack's first button to roll to hit (two d10 with the sheet's to-hit, its DEX bonus and the rest), and its second to roll damage (the weapon's dice with the sheet's damage bonus). The rolls go in the chat for everyone.",
          "A natural 20 to hit (both d10 show 10) is a critical hit: the chat says **Critical hit!**, and that attack's damage button turns into **Crit**, which adds the most the weapon's dice can roll, without the bonuses (a 1d8 weapon adds 8, a 2d6 weapon 12). A natural 2 (both show 1) is a critical failure: the chat says **Critical failure!**.",
          "A rogue: for a hit that's a sneak attack, tick **Sneak attack** on the card before you roll damage. The damage adds a d6 for each rank of their Sneak Attack skill (one fewer with a bow, crossbow or thrown weapon), and the box unticks itself after the roll.",
          "At advantage or disadvantage: click **Adv** or **Dis** beside **Next roll**, above the attacks, then roll to hit or damage. That roll is made twice, and the higher total kept (the lower for **Dis**). The buttons say **adv** or **dis** while it's on, and the card goes back to normal after the one roll. Click it again to turn it off without rolling.",
          "Click the arrow at the top right to open the character's sheet.",
          "Click the arrow beside it to fold the card to their name, HP, AC, initiative and spell points, and again to open it. Each device remembers which (a phone starts folded)."
        ],
        "notes": [
          "Click **Initiative** on the card to roll it (a d10 with their INT bonus, 10 at most): in the chat, and into the **Initiative** list (their number changes if they're in it already).",
          "The **Crit** button is on the card of whoever rolled the critical hit, until they roll its damage.",
          "At advantage, a critical hit counts only on the roll that's kept, so **Crit** shows only when that one is a natural 20.",
          "A weapon the sheet gives a thrown to-hit, like a dagger, has a second line for throwing it, with that to-hit.",
          "The sneak attack dice follow their Sneak Attack rank on the sheet, so they go up when it does.",
          "**A magic weapon's step:** a weapon whose last column under Attacks on the sheet has words like `step 10 m, 1/day` has a button under the attacks, **Step 10 m**. Their player or the GM clicks it and draws out from the token to a free place they can see, up to that far (hold Alt to land off the grid). Walls don't stop it. It counts as used until a new day; **Give it back** undoes a mistake.",
          "A caster's card lists their **Spells**: click one to cast it from them, and its spell points come off their sheet. See **Spell effects**.",
          "A bow or crossbow matched to the character's strength adds their STR bonus to its damage, as a melee weapon does. GM: click **STR** beside it on their card to mark it (every room); it lights up, and everyone's card adds the bonus.",
          "What the card shows is the sheet as last read, a minute or so ago at most (if the sheets can't be read for a while, the card keeps their last reading). To change HP or spell points, change them in the sheet.",
          "**Ki:** a Samurai's card shows the ki pool for their level (from their sheet), what's left today, and the ki abilities they have, each with its cost. Their player or the GM clicks one to use it (its ki comes off, and a line goes in the chat), or sets what's left with − and +. **New day** on the card, the GM's **New day for the party**, or a long rest fills it.",
          "**New day for the party** and **Long rest for the party** (GM, in **Tokens & images** under the party, and under the date): see **A long rest, and a new day (GM)**.",
          "**Long rest** on your own character's card gives them a long rest: 8 hours, prayers kept. It shows while the rest would give them HP, spell points or ki back; lost body points have to be healed before it gives HP. For half an hour after (until you reload the page), **Undo the long rest** beside it takes it back.",
          "GM: you have **Long rest** on every character's card, whenever their HP, spell points or ki are below full. See **A long rest, and a new day (GM)**."
        ]
      },
      {
        "title": "A long rest, and a new day (GM)",
        "steps": [
          "Under the party in **Tokens & images**, or under the date in the calendar, pick the rest under **Rest**: **Long rest**, **Successive long rest** or **No rest**.",
          "Click **New day for the party** for a new day: every character's prayers cleared and ki full, with that rest. Or click **Long rest for the party** for the rest alone: 8 hours, prayers kept, ki full.",
          "Tabletop lists what each character gets back on their sheet. Untick a character's HP to leave it out.",
          "Click **Start the new day** or **Give the long rest**, or **Cancel**."
        ],
        "notes": [
          "HP: what their sheet's **Long rest (8 hours)** says (their class's hit die at its most, plus their CON bonus), up to their Maximum HP, and only at full body points: someone whose HP is below their body points has lost some, and gets none. Long rests can follow each other, each giving the HP again.",
          "Untick someone who dropped into their body points and has since got fatigue back (a combat rest, say): their HP is above their body points again, so their sheet can't show that some are still lost.",
          "Spell points: a **long rest** gives 3 × caster level + CON bonus + spell-stat bonus; a **successive long rest** (a second day of rest) 3 × (level + CON + stat), up to their maximum.",
          "A line in the chat says who got what back.",
          "Players can give their own character a long rest from their card, so agree on who clicks: theirs and yours both count.",
          "For half an hour after, **Undo the long rest** (or **Undo the new day**) puts prayers and ki back as they were and takes the HP and spell points it gave off their sheets again (a spell cast since still counts, and HP goes no lower than their body points). Several can be undone, newest first."
        ]
      },
      {
        "title": "Initiative from the sheet",
        "steps": [
          "Select the characters' tokens.",
          "Open **Initiative** and click **Add selected token** (or **Add 2 selected tokens**, and so on)."
        ],
        "notes": [
          "Each character is added with a d10 rolled and their initiative bonus (their INT bonus) from their sheet added, as the handbook has it. Other tokens roll a d10 alone.",
          "The **Add to initiative** button on a character's bar at the bottom does the same."
        ]
      },
      {
        "title": "Set up the character sheets (GM)",
        "steps": [
          "In Google Drive, put the party's character sheets in one folder. Moving a sheet keeps its links working.",
          "At script.google.com, make a new project and paste in the script from Tabletop's code (scripts/character-sheets.gs). In **Project Settings**, add a script property called FOLDER_ID with the folder's id (the last part of the folder's address).",
          "Deploy it as a web app that runs as you and that anyone can use, and allow it when Google asks (it calls it unverified because it's your own).",
          "In Tabletop, open **Room settings**, paste the web app's address under **Character sheets**, and click **Save**. Tabletop reads the sheets at once and says who it found."
        ],
        "notes": [
          "The script reads only the sheets in that folder, and only what the cards show. Nothing has to be shared with anyone.",
          "What it changes: a character's **Current spell points**, when they cast a spell from their card (never below 0) or after a rest; a prayed spell's **Cast**; their **Current HP** after a **Combat rest** from their card (version 10 on), never past what fatigue gives back; and their **Current HP** after a long rest (version 11 on), only at full body points, and off again for **Undo**. Never a cell the sheet works out with a formula. Tabletop sends a key with each change, which the script keeps the first time (TABLE_KEY in its properties); after that it takes changes from that Tabletop only.",
          "A new version of the script (from 31 October 2026) reads each sheet's Spells tab and takes spell points off, for the **Spells** on casters' cards; its version 6 also reads a Samurai's ki and puts spell points back to full for **New day for the party**, version 7 says which it is, so the party in **Tokens & images** tells you when a newer one is out, version 10 (3 November 2026) reads each character's combat rest and adds a **Combat rest** to their HP, and version 11 (29 November 2026) gives back the HP of their sheet's **Long rest (8 hours)** on a long rest. To update yours, paste the new script over the old one, then **Deploy** › **Manage deployments** › edit › **New version**: its address stays the same.",
          "A new character: make a copy of a sheet in the folder. They show up within a minute or two.",
          "It's set once for all your rooms: the party (their names, players, cards and HP) shows in every room, to everyone in it. A card's link to a sheet opens it only for those the sheet is shared with in Google."
        ]
      },
      {
        "title": "A character's figure, or a picture of your own (GM)",
        "steps": [
          "Open **Tokens & images**.",
          "Beside a character in the **Party**, click the figure button (a standing person) and choose their figure: their class's, or any other (a bowwoman, a swordwoman, a monk woman, a fencer, a duelist with a rapier and a short sword...).",
          "Or click the picture button and choose an image of your own (a full-body picture with a see-through background looks best). To go back to their figure, click the arrow under the figure button."
        ],
        "notes": [
          "A figure or picture is used in every room. Their tokens already on the map change to it too, keeping their place in Initiative and the spells on them: in a room you have open at once, in any other the next time you open it."
        ]
      },
      {
        "title": "Poses: pictures of your character lunging, crouching, on horseback",
        "steps": [
          "Open **Tokens & images**.",
          "Beside your character in the **Party**, click the poses button (a row of pictures). If it isn't there, click **I play** first. Your poses open under your character.",
          "Click **Add a pose** and choose a picture, or several at once: each becomes a pose, named after its file (rogue-lunge.png is \"Rogue lunge\").",
          "To rename one, click its name, type, and press Enter. The picture button beside it gives it a new picture; the bin takes it away.",
          "To strike a pose, click it on your character's card, under **Pose**. **Usual** puts you back.",
          "For a pose on horseback or another big mount, tick **Mount: 2 squares** under its name. While you're in it, your tokens are two squares; out of it, each is the size it was again, where it was.",
          "The GM: the poses button is beside every character in the **Party**, played or not. Add and change their poses there the same way, and pick one on their card."
        ],
        "notes": [
          "Your tokens show the pose at once, in every room, for everyone, on the flat map and in 3D: they keep their place in Initiative, the spells on them and their rings. Nobody needs a room open for it.",
          "A pose is a picture of your own: a full-body picture with a see-through background looks best, and one the same height as your usual picture keeps you the same size.",
          "A mount's picture: twice as wide. A picture fills its token's width, so a two-square pose's picture twice as wide as a one-square pose's, drawn at the same scale with the feet on its bottom edge, shows rider and mount at their true size next to everyone else.",
          "If the GM makes a mounted token another size, it keeps the GM's size when you get down.",
          "A character can have 12 poses, kept for every room, like their dice. Their own player and the GM add, change and pick them, not other players. Whoever picks last, it's theirs."
        ]
      },
      {
        "title": "Poses in 3D: a model instead of the picture",
        "steps": [
          "Open your poses: in **Tokens & images**, the poses button beside your character in the **Party**.",
          "Beside a pose, click the 3D model button (a box) and choose the pose's model: one `.glb` file (binary glTF).",
          "Under the pose, **3D model** shows how tall it stands. Click the box again for a new model, or **Remove** to take it away; the pose and its picture stay.",
          "Pick the pose on your character's card, under **Pose**."
        ],
        "notes": [
          "In 3D your tokens in that pose stand as the model, turned the way the token is turned on the flat map (rotate it there to face another way). The flat map always shows the pose's picture.",
          "Models are in metres, as glTF is: a person stands about 1.8 m, and a model stands as tall as it says. One made at the wrong size (centimetres, say) is refused.",
          "So the 3D view stays quick on an old iPad or a TV, a model can be 2 MB at most, with up to 10,000 triangles and one texture of up to 1024 by 1024 pixels for the whole model, or no texture (each part its own colour). It can't need compression (Draco or meshopt), and its texture must be inside the file. Table says what's wrong with one that isn't, and doesn't keep it.",
          "The picture stands while the model loads, and stays if it can't be shown. Each device downloads a model once.",
          "On a slow device, untick **Characters as 3D models** under **Change your name or colour** in **Chat & dice**: characters stand as their pictures on that device only."
        ]
      },
      {
        "title": "A character's dice",
        "steps": [
          "Open **Tokens & images**.",
          "A player: beside your character in the **Party**, click **I play** if you haven't, then the die under it. The GM: click the die beside any character, next to who plays them.",
          "Pick a set from the list. Their next roll comes in it, in the chat for everyone."
        ],
        "notes": [
          "Rolls from a character's card come in their dice, whoever rolls. Rolls from the dice tray come in the dice of the character that browser plays, and the GM's own in the villains' set the GM picks (Obsidian and bone, Blood and bone or Hellfire), which only the GM rolls.",
          "No two characters share a set, Classic aside. A set another character has shows their name in the list and can't be picked until they choose another.",
          "Only a character's player and the GM change their dice. Hover over the die to see which set they have. Their dice are the same in every room."
        ]
      }
    ]
  },
  {
    "id": "hide-and-lock-tokens",
    "title": "Hiding and locking tokens",
    "audience": "gm",
    "intro": "As the GM, you can keep tokens secret until the players find them, and fix tokens in place so players can't move them.",
    "parts": [
      {
        "title": "Hide a token from players",
        "steps": [
          "Select the token, or several tokens.",
          "Click the eye button (**Visible to players (H)**) or press **H**.",
          "To show the token again, click the crossed-out eye (**Hidden from players (H)**) or press **H** again."
        ],
        "notes": [
          "You see hidden tokens as see-through, with a dashed white ring. Players' browsers never receive them at all.",
          "Players can't see a hidden token's initiative entry either.",
          "When several things are selected and at least one is a token, the button is called **Hide or show (H)**. If any of them are showing, it hides them all. If they're all hidden, it shows them all.",
          "If you've selected only drawings and notes, you get the drawing eye button instead (**Players can see this (H)** or **Only you can see this (H)**).",
          "When you switch on **Player view** in the fog tool, hidden tokens disappear, so you see exactly what the players see. **Player view** switches itself off when you choose another tool."
        ]
      },
      {
        "title": "Lock a token in place",
        "steps": [
          "Select the token.",
          "Click the open padlock (**Unlocked (L)**) or press **L**.",
          "To unlock it, click the closed padlock (**Locked: players can't move it (L)**) or press **L** again."
        ],
        "notes": [
          "Players can't move, change or delete a locked token, but you still can.",
          "With several tokens selected, the button is called **Lock or unlock (L)**.",
          "A player who's allowed to add tokens can still copy a locked token. The copy isn't locked and belongs to that player, so they can move and delete it."
        ]
      }
    ]
  },
  {
    "id": "monsters",
    "title": "Monsters",
    "audience": "gm",
    "intro": "Tabletop comes with 55 ready-made monsters, from goblins and skeletons to an ancient dragon. Each is a token that comes in at its D&D size, so it fits the map's squares, named after the creature. Only you can see the list.",
    "parts": [
      {
        "title": "Place a monster",
        "steps": [
          "Click the **Tokens & images** button (the pictures icon) in the top bar.",
          "Click the **Monsters** tab, between **Tokens** and **Maps**.",
          "To find one, type part of its name in the **Search monsters** box, or pick a kind of creature from the **All types** list.",
          "Click the monster to put it in the middle of your view, or drag it onto the map and let go where you want it."
        ],
        "notes": [
          "A monster you click lands on the nearest free square to the middle of your view; one you drag lands where you let go. It's selected, with **Move & select** switched on, so you can drag it at once (on a phone the panel closes to show it). Adding it is one step for **Undo** (Ctrl+Z).",
          "Each monster is a light picture on a dark disc, with a coloured ring for its kind: gold for humanoids, teal for undead, green for beasts, orange for monstrosities, brown for giants, red for dragons, pink for fiends, blue for elementals, grey for constructs, yellow-green for plants and purple for fey.",
          "The first time you use a monster in a room it takes a moment: its picture is made and uploaded, and a monster you clicked is dimmed in the list until it's on the map. After that it's instant. The picture then also sits in your **Tokens** tab, named \"Monster: \" and the creature's name. If you rename or delete it, the next one you place makes a new picture.",
          "Once it's on the map, a monster is an ordinary picture token: rename it, give it status rings, add it to initiative, turn it, duplicate it or delete it as usual. Players and the table display see it like any token, as long as it isn't hidden.",
          "The list loads the first time you open the tab. If it can't, it says \"Couldn't load the monsters. Check the connection, then try again.\": check the connection and click **Try again**. If it says \"Tabletop has been updated. Reload this page to use the monsters.\", the page is from before an update: click **Reload**."
        ]
      },
      {
        "title": "NPC tokens by race and class",
        "steps": [
          "Click the **Tokens & images** button (the pictures icon) in the top bar.",
          "Click the **NPCs** tab, between **Monsters** and **Maps**.",
          "Pick a race from the **Race** list and a class from the **Class** list. The picture below shows the token as it will look.",
          "Click **Place** (or the picture) to put it in the middle of your view, or drag the picture onto the map and let go where you want it."
        ],
        "notes": [
          "An NPC you place with **Place** or a click lands on the nearest free square to the middle of your view; one you drag lands where you let go. It's selected, with **Move & select** switched on, so you can drag it at once (on a phone the panel closes to show it). Adding it is one step for **Undo** (Ctrl+Z).",
          "The races and classes are the group's own, from the campaign handbook: the races in the groups Elves (Nyloran, Sylvan, Duga, Half-elf), Dwerves and gnomes (Dwerv, Gnome), Humans (Oesir, Firgald, Wyddin, Danae, Octran) and NPC races (Goblin, Hobgoblin, Lizardfolk, Kobold, Sea Elf, Urk); the classes in Classes (Fighter, Crusader, Samurai, Ranger, Cleric, War Cleric, Nature Cleric, Rogue, Monk, Mage, Shaman) and NPC classes (Necromancer, Death Knight, Bog Witch).",
          "The token is the race's head, in the race's colour, on a dark disc, with a ring in the class's colour and a small round badge at the bottom right in the same colour, holding the class's emblem. The token's own colour (the one its initiative entry gets) is the class's too.",
          "It's named after the pair, \"Octran Crusader\", and numbered when the scene already has one: \"Octran Crusader 2\", then one higher than the highest number there, as duplicates are. Other scenes don't count.",
          "Each comes in at the race's D&D size: Gnome, Goblin and Kobold are Small, every other race Medium, and both are one square. Pointing at the picture or **Place** says so, for example \"Octran Crusader: Medium, 1×1 squares\". To change it, select the token and pick another size from the **Size in squares** list in the bar.",
          "**Add hidden** is the same setting as on the **Monsters** tab, remembered on this device: tick it on either tab and both add hidden, until you untick it. Hidden NPCs work like hidden monsters: see **Add hidden, for ambushes**.",
          "The first time you use a race and class together in a room it takes a moment: its picture is made and uploaded, and the picture is dimmed and **Place** waits until it's on the map. After that it's instant. The picture then also sits in your **Tokens** tab, named \"NPC: \" and the pair's name. If you rename or delete it, the next one you place makes a new picture.",
          "Once it's on the map, an NPC is an ordinary picture token: rename it, give it status rings, add it to initiative, turn it, duplicate it or delete it as usual. Players and the table display see it like any token, as long as it isn't hidden.",
          "The tab loads its pictures the first time you open it. If it can't, it says \"Couldn't load the NPCs. Check the connection, then try again.\": check the connection and click **Try again**. If it says \"Tabletop has been updated. Reload this page to use the NPCs.\", the page is from before an update: click **Reload**."
        ]
      },
      {
        "title": "Sizes",
        "steps": [],
        "notes": [
          "The letter in the corner of each monster is its D&D size: **T** Tiny, **S** Small, **M** Medium, **L** Large, **H** Huge, **G** Gargantuan.",
          "Each size covers as many squares as in D&D: Tiny half a square, Small and Medium one square, Large 2 by 2, Huge 3 by 3 and Gargantuan 4 by 4.",
          "Pointing at a monster in the list shows its size and kind, for example \"Ogre: Large giant, 2×2 squares\".",
          "To change a monster's size on the map, select it and pick another from the **Size in squares** list in the bar. The list says which D&D sizes go with each size, for every token."
        ]
      },
      {
        "title": "Add hidden, for ambushes",
        "steps": [
          "Tick **Add hidden**, above the monsters.",
          "Place the monsters as usual.",
          "When the players spring the trap, select the monsters and press **H** (or click the crossed-out eye in the bar) to show them."
        ],
        "notes": [
          "Hidden monsters are see-through for you, with a dashed white ring, and players' browsers never receive them, so they can't be spotted early. Their initiative entries are hidden from players too.",
          "**Add hidden** stays ticked on this device (the browser remembers it) until you untick it, so remember to untick it when you want monsters in plain sight."
        ]
      },
      {
        "title": "Several of the same monster",
        "steps": [
          "Click the same monster again for each one you want, or select one on the map and press **Ctrl+D**."
        ],
        "notes": [
          "They get numbered names, as duplicates do: the first is \"Goblin\", the next \"Goblin 2\", then \"Goblin 3\", always one higher than the highest number already on the scene.",
          "Monsters on other scenes don't count, so each scene starts again at \"Goblin\"."
        ]
      },
      {
        "title": "Give a monster stats and attacks",
        "steps": [
          "Select the monster or NPC on the map and click **Give it stats** on its bar (the heart).",
          "Fill in its **Max HP**, **AC** and **Initiative**. Leave **HP now** empty and it starts at full.",
          "For each attack, give its name, its **To hit** bonus and its **Damage**, like 1d8+1, then click **Save**.",
          "Its card now shows whenever it's selected. Click an attack's first button to roll to hit, and its second to roll damage.",
          "To hurt or heal it, type the amount on its card and click **Damage** or **Heal**. The pencil on its card changes its stats."
        ],
        "notes": [
          "Attacks roll as characters' do: two d10 with its bonus. Both tens is a natural 20, a critical hit: the chat says so, and its damage button turns into **Crit**, which adds the most its dice can roll. Both ones is a natural 2, a critical failure.",
          "**Adv** and **Dis** above its attacks make its next roll, to hit or damage, one made twice, as on a character's card. **Hidden** keeps it to you as before.",
          "Only you see a monster's stats and HP: they're never sent to players' browsers or table displays. Its HP bar on the map is only on your screen, and it goes while you're looking through **Player view**, as the players never see it.",
          "Its rolls go in the chat for everyone, in your dice. Tick **Hidden** on its card for only you to see them; each device remembers.",
          "The first time you fill in a kind of creature, **Every new Goblin starts with these** is ticked (it names the creature), so each new one starts with these stats, unhurt, in every room, however you place it. Untick it if this one's a one-off, like a named NPC using a common picture.",
          "After that, changing a token changes only that token, such as one boss among its goblins. To change what every new one starts with, tick **Make these what every new Goblin starts with**. **Forget what every new Goblin starts with** takes them away.",
          "Tokens already on the map keep what they have. One without stats picks up the saved ones when you click **Give it stats**: just click **Save**. A plain coloured token has no picture to go by, so it isn't remembered.",
          "Press **Ctrl+D** to copy a monster with its own stats, unhurt, even if they differ from what its kind starts with.",
          "**Initiative** on its card rolls into the list with its bonus, and so does it joining the list any other way.",
          "Stats are in your nightly backups to Google Drive, but not in a room's **Download backup** file."
        ]
      },
      {
        "title": "Your own monsters and NPCs, in every room",
        "steps": [
          "Open **Tokens & images** › **Tokens**, click **Select**, and click the pictures you want (they get a tick), or **Pick all**.",
          "Click **Move to Monsters** or **Move to NPCs**. They leave **Tokens** and show at the top of that tab, under **Your monsters** or **Your NPCs**, in every one of your rooms.",
          "Or upload straight there: click **Upload** in the **Monsters** or **NPCs** tab.",
          "Click one to place it in the middle of your view, or drag it onto the map."
        ],
        "notes": [
          "One picture at a time: the folder button on it in **Tokens** (hover over it on a computer) has **Monsters** and **NPCs**.",
          "A placed one is named after its picture, numbered when the scene has one already, joins the initiative list like the GM's other creatures, and follows **Add hidden**.",
          "Over 8 of them, a box finds one by name.",
          "On each one: **Rename**, **Move to NPCs** (or **Monsters**, the two arrows), and **Take out of the library** (the bin). Taking one out takes it out of every room's list; tokens of it on maps stay, and a room that used it gets its picture back in **Tokens**.",
          "The first time one goes on a map in a room, its picture is copied into that room (it takes a moment); after that it's placed at once. Players see its tokens as they do any other picture's.",
          "The library holds up to 1,500 pictures."
        ]
      },
      {
        "title": "Where the pictures come from",
        "steps": [],
        "notes": [
          "Monster icons by Lorc, Delapouite, Caro Asercion, Cathelineau and Skoll (recoloured and set on token discs), from [game-icons.net](https://game-icons.net), under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/).",
          "The same credit is at the bottom of the **Monsters** tab.",
          "NPC icons by Delapouite, Lorc, Cathelineau and Caro Asercion (recoloured and set on token discs), from [game-icons.net](https://game-icons.net), under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). The races and classes themselves are the group's own, from its campaign handbook. The same credit is at the bottom of the **NPCs** tab.",
          "Character figures by Cathelineau, DarkZaitzev, Lorc and Delapouite (recoloured and outlined), from [game-icons.net](https://game-icons.net), under [CC BY 3.0](https://creativecommons.org/licenses/by/3.0/). Three were changed for Tabletop: the bowwoman is Lorc's bowman with long hair and a tunic, the duelist is Cathelineau's swordwoman with a rapier for her shield and long hair, and the monk woman is Delapouite's high kick with a ponytail."
        ]
      }
    ]
  },
  {
    "id": "player-permissions",
    "title": "What players are allowed to do",
    "audience": "everyone",
    "intro": "The GM decides whether players can add tokens, move other people's tokens and draw. The GM can always do everything.",
    "parts": [
      {
        "title": "Change what players can do (GM)",
        "steps": [
          "Click **Room settings** (the gear) in the top bar.",
          "Under **What players can do**, tick or untick **Add tokens and upload token images**.",
          "Tick or untick **Move any unlocked token (off: only the ones they placed)**.",
          "Tick or untick **Draw on the map**."
        ],
        "notes": [
          "All three are ticked in a new room."
        ]
      },
      {
        "title": "The rules for players",
        "steps": [],
        "notes": [
          "Adding tokens, uploading token pictures and duplicating tokens only work when **Add tokens and upload token images** is ticked.",
          "With it unticked, your **Tokens & images** panel only shows **The GM has turned off adding tokens for players.**, so you can't use pictures you uploaded before either. Dropping or pasting a picture shows an error instead of adding a token.",
          "With **Move any unlocked token** ticked, you can move and change any token that isn't locked or hidden. With it unticked, you can only move and change the tokens you placed.",
          "You can only delete tokens you placed yourself, and never locked ones.",
          "Only the GM can hide or lock things.",
          "Drawing, adding notes and pinning spell areas only work when **Draw on the map** is ticked. Otherwise you'll see **The GM has turned drawing off.** (or, when you pin a spell area, **The GM has turned drawing off, so templates can't be pinned.**).",
          "You can only move, recolour, edit or erase your own drawings and notes. You can still do this after the GM turns drawing off.",
          "Anyone can measure and use the pointer, whatever the settings.",
          "Your tokens, drawings, notes and uploaded pictures belong to the browser you joined from. If you join from a different device or browser, or clear this site's data, the app treats you as a new player. You can't move or delete your old things (though you can still move your old tokens if **Move any unlocked token** is ticked), and your old pictures won't show under **Your images**."
        ]
      }
    ]
  },
  {
    "id": "drawing-and-notes",
    "title": "Drawing and notes",
    "audience": "everyone",
    "intro": "Draw on the map to sketch a route, circle a trap or label a room. Everyone looking at that scene sees your drawings and notes as soon as you make them, except the GM's secret ones. Players only ever see the scene the GM is showing them.",
    "parts": [
      {
        "title": "Draw a shape",
        "steps": [
          "Click **Draw** (the pencil) in the toolbar, or press **D**.",
          "In the bar that appears, pick a shape: **Freehand**, **Line**, **Rectangle** or **Ellipse**.",
          "Click a colour, or click the last circle (**Pick any colour**) to choose any colour you like.",
          "Pick a line width: 2, 4, 8 or 16 px.",
          "For a rectangle or ellipse, tick **Fill** if you want it shaded inside.",
          "Drag on the map to draw."
        ],
        "notes": [
          "You start with **Freehand**, in your own colour, 4 px wide.",
          "The width is how thick the line looks at your current zoom. A line drawn while zoomed out is thicker on the map.",
          "**Fill** adds a see-through shade of the same colour.",
          "Tiny shapes you make by accident are ignored. A single click with **Freehand** leaves a dot.",
          "Drawings sit underneath tokens."
        ]
      },
      {
        "title": "Add a text note",
        "steps": [
          "Click **Draw**, or press **D**.",
          "Click the **T** button (**Text note: click where it goes**).",
          "Pick a colour.",
          "Pick a line width. A bigger width gives bigger text.",
          "Click the map where you want the note. That spot becomes the note's top-left corner.",
          "Type your note in the **Text** box.",
          "Press **Enter**, or click **Add note**."
        ],
        "notes": [
          "Press **Shift+Enter** to start a new line.",
          "A note can be up to 500 characters.",
          "The text is sized to look right at your current zoom.",
          "If you drag instead of clicking, the map moves and no note is added.",
          "To close the window without adding anything, click **Cancel** or press **Escape**. Clicking outside the window also closes it and throws away what you typed."
        ]
      },
      {
        "title": "Edit a note or change a drawing's colour",
        "steps": [
          "Choose **Move & select**, or press **V**.",
          "Click the note to select it.",
          "Click **Edit note** in the bar.",
          "Change the text.",
          "Click **Save**."
        ],
        "notes": [
          "To change the colour, select only drawings or notes (no tokens) and click one of the eight colours in the bar. The rainbow **Pick any colour** circle is only in the **Draw** bar, not here.",
          "The same bar has **Bring to front**, **Send to back** and **Delete (Del)**.",
          "Players can only edit their own notes. For anyone else's, the bar just says **Note**."
        ]
      },
      {
        "title": "Move drawings and notes",
        "steps": [
          "With **Move & select** on, click the drawing or note once to select it.",
          "Drag it to its new place."
        ],
        "notes": [
          "A drawing only moves once it's selected, so dragging across a big drawing moves the map instead of grabbing it.",
          "Shift+click tokens as well to move tokens and drawings together."
        ]
      },
      {
        "title": "Erase drawings and tokens",
        "steps": [
          "Click the **Eraser** in the toolbar, or press **E**.",
          "Drag over the drawings, notes or tokens you want to get rid of."
        ],
        "notes": [
          "The eraser removes whole drawings, notes, pinned spell areas and tokens. It never touches fog.",
          "Locked tokens aren't erased; you'll see a message saying so. Unlock one first (select it, then the lock button or **L**) if you really want it gone.",
          "Players can only erase their own drawings and their own unlocked tokens.",
          "Each drag is one step for **Undo**, which brings everything back.",
          "You can also select something and press **Delete**.",
          "GM: it leaves alone what was built with the **Build** tool: floors, walls, doors and objects such as trees. Erase those with **Erase** in the Build tool (**B**), in **Building**, **Terrain** or **Objects**."
        ]
      },
      {
        "title": "Clear all drawings at once",
        "steps": [
          "Click the **Eraser**, or press **E**.",
          "In the eraser's bar, click **Clear all drawings** (GM) or **Clear my drawings** (player).",
          "Click **Clear** to confirm."
        ],
        "notes": [
          "It only clears the scene you're looking at.",
          "**Undo** brings the drawings back."
        ]
      }
    ]
  },
  {
    "id": "campaign-notes",
    "title": "Campaign notes and handouts (GM)",
    "audience": "gm",
    "intro": "Bring your Obsidian vault into Table to read your notes during a game, show the players a note (or part of one) as a handout, and link notes to tokens. Only you see your notes.",
    "parts": [
      {
        "title": "Bring in your vaults",
        "steps": [
          "Click **Campaign notes** in the top bar (the open book).",
          "Click **Choose your vault's folder** and pick the folder Obsidian opens as your vault. To bring in several at once, pick the folder holding them all.",
          "Wait while your notes, then their pictures, come in: the panel says how it's going."
        ],
        "notes": [
          "It works the same on Windows, a Mac and Ubuntu, in Chrome, Edge or Firefox. Your vault stays where it is; Table keeps a copy.",
          "Obsidian's own settings (its .obsidian folder) and its bin don't come in. Pictures do (PNG, JPEG, GIF and WebP, up to 15 MB each); other files are left out.",
          "Each vault comes in under its folder's name and is kept apart from the others. A folder is taken as a vault when Obsidian's own .obsidian folder, or notes, are at its top; otherwise each folder in it is a vault. With several, the **Vault** menu at the top of the panel shows one or all; each room remembers which.",
          "When your notes change, click **Update** and pick the folder again (the vault's, or the one holding them all): only the vaults in it are brought in again. Notes taken out of a vault go from Table too, and pictures that haven't changed aren't sent again.",
          "**Take a vault out of Table**, at the bottom of the list, removes one vault (or all of them) and its pictures from Table; your vaults themselves aren't touched."
        ]
      },
      {
        "title": "Find and read a note",
        "steps": [
          "Open a folder in the list and click a note, or type in **Find in your notes** to search their names and words.",
          "Click a link in a note to open the note it points to. The arrow at the top goes back.",
          "To read as in Obsidian, click **Read wide** at the top of the panel: it opens out across most of the screen, with your notes' list down the left and the note you open beside it."
        ],
        "notes": [
          "A note shows as Obsidian's reading view does: headings, lists, tables, **bold** and *italics*, ==highlights==, callouts, its pictures (`![[picture.png]]`, with a width like `![[picture.png|300]]`), and its properties as a small table at the top.",
          "Your **%% comments %%** never show. Coloured words written as HTML (a `span` with a colour) keep their colour; anything else in HTML that isn't plain formatting is left out.",
          "A link to a note that isn't in the vault shows in grey.",
          "Reading wide, the map keeps the rest of the screen and still works: select a token to link it, or click its book button to open its note. Drag the panel's left edge to make it wider or narrower (double-click the edge for the usual width), and click **Side panel** to put it back. Each device remembers which you like; on a screen narrower than a laptop's, the notes stay in the side panel."
        ]
      },
      {
        "title": "Show the players a handout",
        "steps": [
          "Open the note.",
          "To show only part of it, highlight that part. To show it all, highlight nothing.",
          "Click **Show to players**."
        ],
        "notes": [
          "The players get it in **Handouts** in the top bar, which opens for them by itself unless they've a panel open, and a message says so.",
          "A whole note leaves out its properties and your own callouts: those typed secret, gm, dm, spoiler or hidden (`> [!secret]`). Your comments never go. Links to your notes are only words for the players.",
          "Handouts belong to the room. To take one back, click the X on it in **Handouts**."
        ]
      },
      {
        "title": "An opening crawl for session night",
        "steps": [
          "Click **More** (the three dots) in the top bar, then **Opening crawl**.",
          "Type a **Heading**, or leave it as \"Last time…\".",
          "Type or paste the **Words**: the story so far. A blank line starts a new paragraph.",
          "To start from one of your notes instead, type its name under **Take the words from a note** and click it. Or open the note in **Campaign notes** and click **Opening crawl** there; highlight part of the note first to take only that part.",
          "Pick a **Look**. **Leaning** puts the words on a page that leans back from the bottom of the screen, each line smaller as it climbs into the distance, as a film's opening does. **Flat** keeps them full size all the way up, which is the easiest to read from across a room.",
          "Pick a speed: **Slow**, **Medium** or **Fast**. Beside it, **Runs** says how long it will take.",
          "Click **Preview** to play it on your own screen only. **Close preview** brings the window back.",
          "When everyone's ready, click **Play for everyone**."
        ],
        "notes": [
          "Everyone in the room sees it at once, over the map and their panels: the heading by itself for a moment, then the words rising slowly up the screen and fading out near the top. A table display shows it too.",
          "It has no sound, so you can read it aloud, or put something on from **Sound** first.",
          "While it plays, your own screen has a bar along the top, which says how long is left. **Pause** holds it for everyone where it is, and **Resume** carries on. **Stop for everyone** takes it off every screen.",
          "A player has **Close**, which closes it on their own screen and nobody else's.",
          "Only the words in the box go to the players, as plain words, and no more than 4,000 characters. The window counts them, and says how many are too many rather than cutting any.",
          "Words taken from a note leave out its properties, its pictures, your comments and your own callouts (those typed secret, gm, dm, spoiler or hidden), as **Show to players** does. Read them over in the box all the same. **Put back what was there** undoes it.",
          "Tabletop writes nothing for you: every word is yours.",
          "The room never keeps it. Someone who joins after it starts doesn't see it: to show them, play it again.",
          "The window keeps your heading, words, look and speed on this device, for this room, so you can write it before the game and play it on the night.",
          "On a device set to reduced motion, the crawl is a still page, whichever look you picked: the same heading and words, to scroll, until it's closed or you stop it.",
          "It takes the same time on every screen, whatever its size, and the same time **Leaning** as **Flat**. Everyone gets the look you picked.",
          "**Leaning** tips the letters at the edges of a line towards the middle, as anything on a leaning page does. **Preview** both and see which you like; the window remembers your pick."
        ]
      },
      {
        "title": "Link a token to a note",
        "steps": [
          "Select the token on the map.",
          "Open its note in **Campaign notes** and click **Link to** with the token's name.",
          "From then on, click the book button on the token's bar to open its note."
        ],
        "notes": [
          "Players don't see which token has a note, or the note's name.",
          "Click **Unlink** on the note, with the token selected, to undo it. A token without a note: the book button opens your notes, to pick one."
        ]
      },
      {
        "title": "Keep it in step with Google Drive",
        "steps": [
          "In **Campaign notes**, click **Or use Google Drive** (or **Use Google Drive** under your notes), then **Copy the script**.",
          "At script.google.com, in the Google account whose Drive has your vault, make a new project and paste the script in.",
          "In **Project Settings**, add a script property called FOLDER_ID: the id (the last part of its address in Drive) of your vault's folder, or of the folder holding all your vaults.",
          "Click **Deploy** › **New deployment** › **Web app**, with Execute as **Me** and Who has access **Anyone**, and let it read your Drive when Google asks.",
          "Paste the web app's address (it ends /exec) into Table and click **Save**, then **Sync from Google Drive**."
        ],
        "notes": [
          "After that, **Sync** brings your vault in again from Drive, and opening **Campaign notes** syncs by itself when it's been more than 15 minutes. Pictures that haven't changed in Drive aren't fetched again.",
          "The script only reads, hands over only the notes and pictures in your vault folder, and answers only this Table: it keeps the first key Table sends it.",
          "Your vault has to be in Google Drive for this. On Windows or a Mac, Google's Drive app keeps a folder in step; on Ubuntu, use a tool such as rclone or Insync, or pick your vault's folder instead (**Update**).",
          "**Unlink Google Drive** forgets the script's address; your notes stay in Table until you bring them in again or take them out."
        ]
      }
    ]
  },
  {
    "id": "gm-only-notes",
    "title": "Notes and drawings only you can see",
    "audience": "gm",
    "intro": "As the GM, you can put private reminders on the map, such as a trap, a secret door or a monster's hit points, that players never see.",
    "parts": [
      {
        "title": "Add a secret note",
        "steps": [
          "Click **Draw**, then the **T** button.",
          "Click the map where you want the note.",
          "Type the note.",
          "Tick **Only I can see this note**.",
          "Press **Enter**, or click **Add note**."
        ],
        "notes": [
          "Players never receive the note.",
          "You see secret notes and drawings as see-through. They disappear when you switch on **Player view** in the fog tool.",
          "The tick box only appears when you add a new note.",
          "A map from Dungeon brings its own: labels ticked \"Only the GM sees this\" there come in as secret notes. See **Maps from Dungeon** under **Adding maps**."
        ]
      },
      {
        "title": "Hide or show a note or drawing later",
        "steps": [
          "Select the note or drawing.",
          "Click the eye button in the bar, or press **H**."
        ],
        "notes": [
          "The button shows how it's set now: **Players can see this (H)** or **Only you can see this (H)**.",
          "This works for any drawing or pinned spell area, not just notes."
        ]
      }
    ]
  },
  {
    "id": "measuring",
    "title": "Measuring distances and spell areas",
    "audience": "everyone",
    "intro": "Use the Measure tool to check how far something is, or to show exactly what a spell covers. Everyone looking at the same scene sees it as you drag.",
    "parts": [
      {
        "title": "Measure a distance",
        "steps": [
          "Click **Measure** (the ruler) in the toolbar, or press **M**.",
          "Choose **Ruler** in the bar that appears.",
          "Drag from the starting point to where you want to go.",
          "Read the distance on the label at the end, for example \"9 m\" (or \"30 ft\" in a room set to feet).",
          "Let go to clear the ruler."
        ],
        "notes": [
          "When the scene's **Snap tokens** box is ticked (in the **Scenes** panel, under **Grid**), the ruler runs from the centre of one square to the centre of another. With it unticked, the ruler measures from exactly where you press.",
          "The bar tells you how distance is counted, for example: One square is 1.5 m; diagonals count as one square. In a room set to feet it says One square is 5 ft.",
          "Depending on how the GM has set up the scene, diagonals count as one square, alternate one and two squares, or use straight-line distance. On hex grids, distance is always counted in hexes.",
          "Distances are rounded to a tenth: \"7.5 m\", \"6 m\" (never \"6.0 m\").",
          "GM: you set this in the **Scenes** panel, under **Distance**. Set **One square is** (1.5 to start with, or 5 in a room set to feet), **Unit** (m, or ft) and **Diagonals**: **Count as one square (D&D 5e)**, **Alternate 1, 2, 1 (Pathfinder)** or **Straight-line distance**. Whether new scenes start in feet or metres is set for the whole room: see **Measure in metres** in **Room settings and backups**."
        ]
      },
      {
        "title": "Show a spell area",
        "steps": [
          "Click **Measure**, or press **M**.",
          "Pick a shape: **Circle (radius from a point)**, **Cone**, **Cube** or **Line (one square wide)**.",
          "Drag outwards from where the spell starts.",
          "Read the size on the label, for example \"6 m radius\" or \"4.5 m cone\" (in a room set to feet, \"20 ft radius\" or \"15 ft cone\").",
          "Let go to clear it."
        ],
        "notes": [
          "A circle is centred where you start dragging. A cone is as wide at its far end as it is long. A cube grows from the corner where you start. A line is one square wide.",
          "When **Snap tokens** is ticked, areas start on a grid corner and grow a whole square at a time. With it unticked, they start exactly where you press, and sizes aren't rounded to whole squares."
        ]
      },
      {
        "title": "Leave a spell area on the map",
        "steps": [
          "Pick one of the spell shapes.",
          "Tick **Pin to map**.",
          "Drag out the area.",
          "Let go. The area stays on the map."
        ],
        "notes": [
          "A pinned area becomes a shaded shape in your colour. You can select, move, recolour, erase or delete it like any drawing.",
          "**Pin to map** stays ticked until you untick it, and it isn't offered for the ruler.",
          "Players can only pin areas when drawing is allowed. Otherwise they see **The GM has turned drawing off, so templates can't be pinned.**"
        ]
      },
      {
        "title": "What everyone else sees",
        "steps": [],
        "notes": [
          "While you drag, everyone looking at the same scene sees your ruler or spell area in your colour, with its label.",
          "It disappears for everyone when you let go, unless you pinned it.",
          "If you hold a ruler or spell area still for more than about 8 seconds, it disappears for everyone else until you move it again.",
          "GM: if you're looking at a scene the players aren't on, they don't see your ruler, spell areas, pointer or token drags."
        ]
      }
    ]
  },
  {
    "id": "spells",
    "title": "Spell effects",
    "audience": "everyone",
    "intro": "The **Spells** tool shows a spell on the map for everyone in the room. Most go off once: a fan of frost, darts of force, rain, lightning from the sky. Some stay until they're ended: fog, darkness, light, plants, a pit, a bridge; others go on a token: a glowing outline, a shell, flames along a blade, wings. A spell with nothing physical to see (a divination, a charm, a ward) shows a short sign. Nothing is rolled: the dice and the GM decide what a spell does.",
    "parts": [
      {
        "title": "Cast a spell",
        "steps": [
          "Pick **Spells** in the toolbar (the wand), or press **S**.",
          "Choose the spell from **Spell** in the bar.",
          "Do what the bar says: click where it goes for an area, drag from the caster the way it goes for a fan, or drag from the caster to the target for a bolt or a ray.",
          "Let go. It plays for everyone, the table display too."
        ],
        "notes": [
          "Press on a token to cast from its middle, and let go on a token to aim at its middle.",
          "Before you click, a dashed outline shows where an area spell will land and how big it is. While you drag, it shows the fan or the line.",
          "Sizes come from the spell lists on the character sheets, in metres, and fit any scene: Cloudburst rains on a 5 m radius, Earthmaw opens 5 m across, Call lightning strikes 3 m round, Frost Hands is a 2 m fan of 120°, Colour Spray a 7 m fan.",
          "Players can cast too. Effects play over everything, fog and darkness included, so a player sees a spell go off even where they can't see the map. Signs are the one exception (below)."
        ]
      },
      {
        "title": "The spells so far",
        "steps": [],
        "notes": [
          "**Bursts:** fire: Fireball, Elemental Burst, Fire burst, Fiery Cube, Fire Rain; freezing mist: Frost bolt, Snowball Storm; falling stones: Hail of Stones, Scatterspray; a thunderclap: Stormvoice, Breath of Bewilderment, Battering Ram I, Battering Ram II; a holy flash: Sunburst, Return to earth; rain: Cloudburst; the ground biting: Earthmaw; flying needles or splinters: Needlestorm, Splinter Wood; a sparkle: Bless, Cure wounds, Healing word; from the sky: Call lightning.",
          "**Fans from the caster:** Burning Hands (fire), Frost Hands (frost), Colour Spray; waves of dread or weariness: Fear, Fatigue (60°, 20 m).",
          "**Bolts and rays:** darts: Magic Missile, Magic Fist, Bladeleap; an orb: Chromatic Orb, Ball Lightning, Lightning Ball, Fog bolt; lightning: Lightning Bolt, Lightning Strike, Lightning Lance, Static Shock, and black: Dark Lightning; fire: Flame Arrow, Fire Arrows, Fire Lance, Minute Meteors, Scorcher; a shard of ice: Ice bolt, Ice Lance, Ice knife; acid: Acid Arrow (its splash bubbles on the target for a couple of seconds); holy: Divine bolt, Retribution, Fist of retribution; rays: Paralysis Bolt, Ray of Fatigue, Ray of clumsiness, Ray of weakness.",
          "**Comings and goings:** Portal I, Misty Step, Teleport Object, Dimension Door, Dispel Magic and Dispel Illusion: a puff of mist where it starts and another where it ends. Move the token yourself.",
          "**Zones that stay:** fog and smoke: Fog Cloud, Wall of Fog, Magic Mist, Smoke Sphere, Create Smoke, Inkwater, Pyrotechnics; poison cloud: Stinking Cloud, Acid Cloud; darkness: Darkness, Blackness, Chilling Darkness, Light (reversed), Lasting Light (reversed); light: Light, Light (cantrip), Lasting flame, Lasting Light, Continual Light, Daylight, Dancing Lights, Glowing Globe, Enchanted Torch, Forge fire, Flare, Banner; moonlight: Moonbeam, Wall of Moonlight, Beam of Light; a ring of fire, which lights the dark too: Circle of Flame, Affect Fires; plants: Entangle, Plant Growth, Briartangle, Hold Plant, Earthen Grasp; spikes: Spike Growth, Foothold; a pit: Pit, Entomb, Soften earth and stone; acid: Acid Rain, Corrosive Solvent; a web over whoever's in it: Web, Mystic Rope; slippery ground: Grease, Lubricity; water: Wall of Water, Create Spring, Spring, Lower Water, Still Water; a force dome or wall: Force Umbrella, Tiny Hut, Minor Ward, Magic Circle, Protection from Spirits, Ward against Undead, Spell Vortex, Forceward, Line of defence; swirling colours: Hypnotic Pattern, Minor Illusion; black tentacles: Tentacles; a sphere of black force that no one sees into: Blacksphere; a hole: Dig; a dashed outline with the spell's name: Silence, Battle Song, Zone of Truth, Prayer, Hallucinatory Forest, Sound Bubble, and round the caster Ward, Proof against Teleportation, Turn Elemental.",
          "**On a token:** Faerie Fire, Aura fire and Brightmantle (a glowing outline); Invisibility, Chameleon, Camouflage, Meld into Stone and Fireform (unseen); Mage Armor, Shield, Improved Shield, Sanctuary, Shield of Faith, Divine Armour, Barkskin, Shellskin and Plant Armour (a shell: blue for force, gold for holy, brown for bark, green for leaves); Flame Blade, Bladefire, Blazing Sword, Ice Blade and Ice Claws (a burning or icy blade); Heat Metal (red-hot); Hold Person, Hold animal, Hold Undead and Slow (bound); Fly, Levitate and Feather Fall (flying); Treeform (a tree); Summon Insects (a swarm); Spectral animal, Fire Phantom, Raging Griffon, Guardian and Phantom Steed (spectral); Mirror Image (copies round it); Blur, Displace Self and Duplicate self (a blurred copy); Blink and Shadow Blink (it flickers out and back); Haste (after-images and speed lines as it moves); Bands of Ice (bound in ice); Magic Mantle (a violet shell); Magic Weapon (a blade glowing violet); Wraithform (spectral); Watery Form (a puddle); Contagion (a sickly tint and sores); Invisible Claw (slashes each time it strikes).",
          "**Things that appear:** Spiritual Weapon, Moonbridge, Shimmering Stairs, Plant Door and Mystic Record (a quill).",
          "**Signs**, for spells with nothing physical to see: an eye for a divination: Detect Scrying, Extend Divination, Penetrate Disguise, Wizard Sight, Magic Mirror, Know Identity, Psychic Impression; a spiral for a charm or a spell on the mind: Charm Monster, Modify Memory, Command Elemental, Control Elemental, Confusion (over its whole area); a shield of runes for a ward: Spell Immunity, Shockward; a star for making or changing things: Chill/Heat, Alter Reality 1, Craft Potion, Craft Scroll, Duplicate, Encrypt; a gate: Conjure elemental (put the elemental's token down yourself); a veil: Disguise II."
        ]
      },
      {
        "title": "Put a spell on a token",
        "steps": [
          "Pick **Spells** in the toolbar, or press **S**.",
          "Under **On a token** in **Spell**, choose the spell. A dashed ring shows which token it would go on.",
          "Click the token. The spell's look goes with it wherever it's moved, until the spell is ended."
        ],
        "notes": [
          "**Unseen** (Invisibility and the like): the GM and the token's owner see it faint; nobody else sees it or can pick it. Faerie Fire on it too shows it, faint, to everyone.",
          "**Flying:** the token's picture floats and bobs above its shadow; its rings and name stay on the ground.",
          "**Treeform:** the token is drawn as a tree. **Spectral:** see-through, glowing, with an after-image as it moves.",
          "**Mirror Image** and **Blur:** faint copies of the token round it. **Blink:** the token flickers out and back. **Haste:** golden arcs round it, and after-images and speed lines as it moves.",
          "For a spectral creature, put a creature's token on the map first, then the spell on it.",
          "Players can put spells on any token they can see, when the GM lets them draw."
        ]
      },
      {
        "title": "Signs, and casting in secret",
        "steps": [
          "Under **Signs (nothing physical)** in **Spell**, choose the spell.",
          "Click the token it's cast on (or a spot). A ring of its colour draws itself round it, its sign shows in the middle, and it fades in under two seconds.",
          "Cast from a character's card, a spell on themself (Detect Scrying, Wizard Sight, Magic Mirror...) shows on their token wherever you click."
        ],
        "notes": [
          "A sign is drawn under the fog and the dark, so a player sees it only where they can see the map. And only those who see the token it's on are sent it: a hidden token's sign is the GM's alone, and an unseen token's (Invisibility) its owner's and the GM's.",
          "**GM: Secret** (a tick in the Spells bar) casts so only you see it: a spell that goes off once plays on your screen alone, and one left on the map or on a token is hidden from players, at half strength for you, until you show it with **Hide or show** (**H**). Untick it to cast for everyone again."
        ]
      },
      {
        "title": "Conjure a weapon, a bridge or a path",
        "steps": [
          "Under **Things that appear** in **Spell**, choose the spell.",
          "**Spiritual Weapon:** click where it appears. Drag it round by its middle with **Move & select**, like a token.",
          "**Moonbridge**, **Shimmering Stairs** or **Plant Door:** click to lay one across the map at the spell's size, or drag corner to corner to set its length and which way it goes.",
          "**Mystic Record:** click beside the caster. Its quill writes in the air until the spell is ended."
        ],
        "notes": [
          "A bridge and a path are drawn under tokens, so tokens stand on them; the weapon floats over them.",
          "They're ended like any spell that stays (below)."
        ]
      },
      {
        "title": "Leave a spell on the map",
        "steps": [
          "Pick **Spells** in the toolbar, or press **S**.",
          "Under **Zones that stay** in **Spell**, choose the spell.",
          "Click to leave it at the spell's own size (the bar says how big), or drag to size it: a circle from its middle out, a rectangle corner to corner. A long thin rectangle makes a wall."
        ],
        "notes": [
          "Fog, clouds, darkness and the swirling pattern are drawn over tokens; light, plants, spikes, a pit and water under them.",
          "With lighting on: players can't see into or through fog, clouds or darkness; darkness also puts out any light inside it; Light and Moonbeam light the dark around them, and Daylight a 20 m circle.",
          "It's a drawing underneath: drag its dashed outline to move it, and hide it from players (**H**) like any drawing. Players can leave spells when the GM lets them draw.",
          "**Lasts:** before you place it, set how many rounds it lasts in the bar (the sheets' rounds are filled in where they give them, like Wall of Fog's 9). As initiative goes round, its rounds count down (the bar's list shows how many are left), and it ends by itself when none are left. Leave it empty for a spell that lasts until it's ended. Going back a turn past the top of a round gives it its round back; clearing initiative doesn't end it."
        ]
      },
      {
        "title": "Cast from a character's card",
        "steps": [
          "Click the character's token. Their card lists their **Spells** (spell points beside each).",
          "Click a spell. The **Spells** tool is picked with it, and the bar says **As** and their name: it's cast from their token, which has a dashed ring.",
          "Cast it as usual, but a bolt, a fan or a jump needs only a click: on the target, the way it goes, or where they arrive.",
          "To cast as nobody, click the × beside their name in the bar."
        ],
        "notes": [
          "Their spells come first in the bar's **Spell** list while you cast as them.",
          "**Prayed for:** a spell the sheet marks Pray or Memorize can be cast as many times as it's been prayed for today (×1, ×2 on the card; – for none). Their player or the GM clicks **Pray for today** on the card and sets each with − and +, then **Done**. Each cast uses one up; with none left it isn't cast. **New day** clears them all.",
          "What's been prayed for is kept in Tabletop, for every room, not read from the sheet.",
          "**Spell points:** each cast takes the spell's cost off the character's sheet (the card's SP number at its own level; a cantrip costs none), and the card shows what's left. A spell that costs more than they have left is greyed out and isn't cast.",
          "**A higher level:** a spell the sheet marks with + (it can take more points) can be cast at a higher level, up to the highest they cast at: choose it under **Level** in the bar, which says what each costs (the sheets' 1, 2, 3, 5, 8...). Spells whose area grows with the level (Fog Cloud 8 m a level, Fireball, Hail of Stones, Entangle, Wall of Fog...) are drawn that much bigger, and Wall of Fog lasts longer.",
          "**In the chat:** each cast says who cast what, at what level, on whom, what it cost and how many prayers are left (\"Testa casts Fog Cloud at level 2 (2 SP).\"), so the table sees it and a slip can be put right on the sheet.",
          "Spells the sheet says can't be cast yet (\"not castable yet\") are listed under the rest, greyed. Ask DM ones say so when you point at them.",
          "**Nothing on the map:** a spell with nothing to show (Detect Magic, Omen...) has a dashed chip. Click it, choose its **Level** if it can take more points, and click **Cast**: it goes in the chat and uses up its prayer and spell points, with nothing drawn. Only the GM and the character's player can cast these."
        ]
      },
      {
        "title": "End a spell",
        "steps": [
          "With **Spells** picked, click the × beside a spell under **On the map** in the bar. With more than three, click **On the map** first for the list of them all, newest first.",
          "Or select the spell (click its dashed outline with **Move & select**) and click **End spell**.",
          "A spell on a token: select the token and click the × on the spell in its bar, or click the token again with the same spell picked."
        ],
        "notes": [
          "A spell placed with rounds to last ends by itself when initiative has counted them down; ending it by hand still works any time.",
          "The GM can end any spell; a player, only the ones they cast.",
          "**Undo** (Ctrl+Z) brings an ended spell back. The **Eraser** ends one that stays on the map. Deleting a token ends the spells on it."
        ]
      }
    ]
  },
  {
    "id": "pointer",
    "title": "Pointing at things",
    "audience": "everyone",
    "intro": "The pointer works like a laser pointer. It draws a short glowing trail so you can show everyone where you mean.",
    "parts": [
      {
        "title": "Point at something",
        "steps": [
          "Click **Pointer** (the pointing hand) in the toolbar, or press **P**.",
          "Hold down the mouse button (or your finger) and drag over the map."
        ],
        "notes": [
          "The trail is in your colour and fades away in under a second. While you hold the button (or your finger) still, the pointer stays where it is.",
          "Everyone looking at the same scene sees it, including the table display, where it's drawn twice as big so the table can see it.",
          "The pointer doesn't leave anything behind on the map."
        ]
      },
      {
        "title": "Ping a spot",
        "steps": [
          "Click **Pointer** (the pointing hand) in the toolbar, or press **P**.",
          "Click (or tap) the spot, without dragging."
        ],
        "notes": [
          "Rings in your colour pulse there for a few seconds, on everyone's screen and on the table display, then fade.",
          "Each person has one ping at a time: a new one replaces your last."
        ]
      }
    ]
  },
  {
    "id": "dice-and-chat",
    "title": "Dice and chat",
    "audience": "everyone",
    "intro": "Everyone talks and rolls dice in the **Chat & dice** panel. The server makes every roll in the chat, not your browser, so nobody can fudge a result.",
    "parts": [
      {
        "title": "Open the chat",
        "steps": [
          "Click the speech-bubble button **Chat & dice** in the top bar.",
          "To close the panel, click **Chat & dice** again or click **Close** (the X) at the top of the panel."
        ],
        "notes": [
          "The row at the top of the panel shows who is in the room. The GM is marked **GM**.",
          "If the GM has a table display connected, it also shows up in that row as **Table display**.",
          "Under that row is **Voice chat**: see **Voice chat** to talk to each other.",
          "While the panel is closed, a number on the **Chat & dice** button counts new messages. Past 99 it shows 99+. Opening the panel clears the count."
        ]
      },
      {
        "title": "Send a message",
        "steps": [
          "Click the box that says **Message, or /r 2d6+3** at the bottom of the panel.",
          "Type your message.",
          "Press Enter or click **Send** (the paper-plane button)."
        ],
        "notes": [
          "A message can be up to 1000 characters long.",
          "Everyone sees plain messages. Only rolls can be private.",
          "When you join or reload, you see up to the last 150 messages you're allowed to see. The room keeps the latest 300."
        ]
      },
      {
        "title": "Roll dice from the dice tray",
        "steps": [
          "If you have a bonus, type it in the small box that shows **+0**, for example `5` or `-1`.",
          "Click the dice you want to roll: **d4**, **d6**, **d8**, **d10**, **d12**, **d20** or **d100**. Each click picks one more, so three clicks on **d6** picks 3d6, and a number on the button shows how many.",
          "To change how many, click **−** or **+** beside a picked die, or click **×2** to double every die (for a critical hit).",
          "Click **Roll**. The dice and your bonus roll together, and the result shows in the chat."
        ],
        "notes": [
          "You can mix dice, such as 1d8 and 2d6 for a smite: up to 100 of one die, and 200 in all.",
          "To put the picked dice back without rolling, click the X beside **Roll** (**Put the picked dice back**).",
          "The bonus is added once to the whole roll, to **2d10**, and to each roll of **Advantage** and **Disadvantage**. It isn't added to rolls you type.",
          "Hover over **Roll** to see exactly what it will roll, for example \"Roll 2d6+1d8+5\".",
          "GM: the die at the end of the row with **Hidden** picks the villains' dice your rolls come in: **Obsidian and bone**, **Blood and bone** or **Hellfire**, for every room and device.",
          "The box takes a whole number of up to four digits, with or without a + or - in front. If you type anything else, the app ignores it and rolls with no bonus.",
          "The bonus stays in the box while the **Chat & dice** panel is open. If you close the panel or open a different panel, the box empties, so type your bonus again next time. Any dice you've picked are put back too."
        ]
      },
      {
        "title": "Advantage and disadvantage",
        "steps": [
          "If you have a bonus, type it in the **+0** box.",
          "Click **Advantage**: your 2d10 and bonus are rolled twice, and the higher total is kept. Or click **Disadvantage** to keep the lower total.",
          "To roll other dice with advantage, pick them first (for example **d6** for a ranger's herbs), then click **Advantage** or **Disadvantage**. Those dice are rolled twice instead of 2d10."
        ],
        "notes": [
          "This is the group's handbook's advantage: the better of two whole rolls, not D&D's two d20s, and not the best two of four d10.",
          "The chat shows both rolls with their totals. The one not kept is faded and struck through, and doesn't count.",
          "A critical hit or failure counts only on the roll that's kept.",
          "Advantage with a bonus, such as +4: type 4 in the **+0** box. The bonus goes on both rolls, which comes to the same as adding it to the one kept.",
          "The handbook doesn't say what happens when a roll has both advantage and disadvantage. The GM decides.",
          "For a plain save or combat roll, **2d10** rolls 2d10 and your bonus once.",
          "Hover over **Advantage** or **Disadvantage** to see exactly what it will roll."
        ]
      },
      {
        "title": "CRIT! and FUMBLE!",
        "steps": [
          "Roll to hit from a card, or roll **2d10**, **Advantage** or **Disadvantage** in the dice tray.",
          "If both d10 come up 10 (a natural 20), **CRIT!** fills the screen with a deep sound. If both come up 1 (a natural 2), **FUMBLE!** does, with a falling one."
        ],
        "notes": [
          "At advantage or disadvantage only the roll that's kept counts, as for a critical hit.",
          "A roll you type counts too when it's just 2d10 and a bonus, such as `/r 2d10+3` or `/r adv 2d10`. So do two picked d10 with nothing else: that's the same roll as **2d10**.",
          "Damage never does, and nor do other dice.",
          "Everyone who sees the roll in the chat sees it. A roll made with **Hidden** or **To GM** shows it only to the GM and whoever rolled it.",
          "It comes only for rolls made while you're in the room, never for the chat you see when you join, reload or come back. Two close together play one after the other.",
          "In the chat, a card's roll says **Critical hit!** or **Critical failure!**, and **2d10** says **Natural 20!** or **Natural 2!**, since it may be a save.",
          "The sound ignores your sound volume and mute, so everyone hears it. A browser plays no sound until you've clicked on the page: before that you see it without hearing it.",
          "To turn the splash and its sound off on your device only, click **Change your name or colour** at the top of **Chat & dice** and untick **Crit and fumble splashes** under **This device**.",
          "On a device set to reduce motion, it fades in and out without shaking or moving. A table display doesn't show it."
        ]
      },
      {
        "title": "Whisper in the chat",
        "steps": [
          "Type `/w`, a space, the person's name as it shows at the top of the panel, a space and your message, for example `/w Rowan meet me by the well`. Press Enter.",
          "Or click their name at the top of the panel: `/w` and their name go in the message box, ready for your message.",
          "To send a message to the GM only, type `/gm`, a space and your message.",
          "To answer, click **Reply** beside a whisper or a message to the GM: `/w` and their name go in the message box."
        ],
        "notes": [
          "A whisper is seen only by you and the one you whisper to. Nobody else gets it, the GM included, nor a table display. It stays in the chat for the two of you after a reload.",
          "A message sent with `/gm` is seen only by you and the GM, as a roll sent **To GM** is.",
          "In the chat they're shaded, marked **whisper** (with who it's to) or **to GM**.",
          "You can whisper to anyone in the room right now, players and the GM. If nobody of that name is here, a message says so and nothing is sent.",
          "Names are matched in full and in any case: `/w sir aldwyn` finds Sir Aldwyn, and Sir Aldwyn rather than someone called Sir.",
          "For spoken whispers, see **Whisper to one person** under voice chat."
        ]
      },
      {
        "title": "Private rolls",
        "steps": [
          "Tick **To GM** in the dice tray. If you're the GM, this box is called **Hidden** instead.",
          "Make your roll as usual: **Roll**, **2d10**, **Advantage**, **Disadvantage**, or a roll you type.",
          "When you want everyone to see your rolls again, untick the box."
        ],
        "notes": [
          "When a player rolls with **To GM** ticked, only that player and the GM see the roll. Other players never receive it.",
          "When the GM rolls with **Hidden** ticked, only the GM sees it. The box's tooltip says **Only you see the result**. Players never receive it.",
          "The chat marks private rolls **private** and shades them. They stay private after a reload, and people who join later don't see them either.",
          "The box only stays ticked while the **Chat & dice** panel stays open. If you close the panel or open a different panel, the box unticks itself and your next roll is public. Check the box every time you open the panel to make a private roll."
        ]
      },
      {
        "title": "Type a roll",
        "steps": [
          "Click the message box.",
          "Type `/r` (or `/roll`), a space, and the dice, for example `/r 2d6+3`.",
          "Press Enter."
        ],
        "notes": [
          "You can also type just the dice (for example `3d8+2`) and click the dice button next to the message box. Its tooltip says **Roll what's typed as dice (e.g. 3d8+2)**.",
          "Typed rolls follow the **To GM** or **Hidden** box, but the bonus in the **+0** box isn't added. Include your bonus in what you type.",
          "If the app can't read your roll, a pop-up tells you why (for example \"At most 100 dice at once\") and nothing is rolled.",
          "The message box empties as soon as you press Enter or click the dice button, even if the roll didn't work. Type the roll again after fixing it."
        ]
      },
      {
        "title": "Dice you can type",
        "steps": [],
        "notes": [
          "`d20`: one twenty-sided die. For a single die, you can leave out the number in front.",
          "`2d6+3`: two six-sided dice plus 3. You can join up to 20 parts with + and -, for example `1d8+1d6-2`.",
          "`4d6dl1`: roll four d6 and drop the lowest one. `dh` drops the highest instead. A plain `d` means `dl`, so `4d6d1` is the same as `4d6dl1`.",
          "`adv 2d10+3`: roll 2d10+3 twice and keep the higher total (the handbook's advantage). `dis 2d10+3` keeps the lower total (disadvantage). It works with any roll, such as `adv 1d6`, and after it too: `2d10+3 adv`.",
          "`2d20kh1`: roll two d20 and keep the highest one. `kl` keeps the lowest. A plain `k` means `kh`. This keeps single dice, so `4d10kh2` is not the handbook's advantage: use `adv`.",
          "If you leave out the number after `kh`, `kl`, `dh` or `dl`, the app uses 1. So `2d20kh` is the same as `2d20kh1`.",
          "You can't keep or drop more dice than you roll. For example, `2d20kh3` gives \"Can't keep or drop 3 of 2 dice\".",
          "`d%`: a percentile die, the same as `d100`.",
          "`4dF`: four Fudge (Fate) dice. Each one comes up +, - or 0 and counts +1, -1 or 0.",
          "Spaces and capital letters don't matter, so `2D6 + 3` works too.",
          "Limits: 100 dice in one part, 200 dice in one roll, 20 parts, 1 to 1000 sides per die, plain numbers up to 100000, and 120 characters in total."
        ]
      },
      {
        "title": "Read a roll",
        "steps": [],
        "notes": [
          "The big number is the total. Next to it is the roll as the app read it, for example 1d20+5.",
          "Below the total, each die is shown in its shape (a d4 a triangle, a d6 a square, a d8 a diamond, a d10 a kite, a d12 a pentagon, a d20 a gem). A die that rolled its highest face is edged in green, and a 1 in red. Dice in a character's own set, or the GM's, keep their paint and get a green or red ring instead (see **A character's dice** in **Character sheets**).",
          "Dropped dice, and dice that weren't kept, are faded and crossed out. They don't count toward the total.",
          "A roll made twice (advantage or disadvantage) shows both rolls, each with its total. The one not kept is faded, struck through and marked **not kept**.",
          "Hover over a die to see which part of the roll it belongs to, for example 4d6dl1."
        ]
      },
      {
        "title": "Pop-ups when the chat is closed",
        "steps": [
          "Close the **Chat & dice** panel or open a different panel.",
          "Watch the bottom left of the map. New rolls and messages pop up there.",
          "To dismiss a pop-up early, click it."
        ],
        "notes": [
          "A roll pop-up shows who rolled, the total and the roll. If the roll was private, it adds (private). It stays for about 6 seconds.",
          "A message pop-up shows the sender's name and the message for about 4 seconds.",
          "Up to five pop-ups show at once. When there are more, the oldest ones make way.",
          "Everything also goes into the chat, so you can open **Chat & dice** later to read it."
        ]
      },
      {
        "title": "Change your name or colour",
        "steps": [
          "Click **Change your name or colour** (the button with a person and a pen) at the top of the **Chat & dice** panel.",
          "Type a new name under **Your name**.",
          "Pick a colour under **Your colour**.",
          "Click **Save**."
        ],
        "notes": [
          "Names can be up to 32 characters.",
          "Everyone's player list updates straight away.",
          "This browser remembers your new name and colour for next time.",
          "Messages you've already sent keep your old name, and initiative entries keep the colour they had when they were added."
        ]
      },
      {
        "title": "Dice thrown on the map",
        "steps": [
          "Roll as usual. The dice are thrown across the map in 3D, in the roll's dice set, and land on what the server rolled.",
          "To stop them on this device, open **Chat & dice**, click **Change your name or colour** and untick **Throw the dice on the map (3D)**."
        ],
        "notes": [
          "Everyone who sees a roll sees it thrown: a private roll only for the roller and the GM, a hidden one only for the GM.",
          "They stay where they land until you click the map or someone rolls again (at most half a minute, for a screen nobody touches), then fade. They're never in the way of a click.",
          "A thrown d10 shows 0 for a 10, as real d10s do; a d100 is two dice, tens and units. Up to 30 dice are thrown for one roll.",
          "A device set to reduce motion starts with them off."
        ]
      }
    ]
  },
  {
    "id": "voice",
    "title": "Voice chat",
    "audience": "everyone",
    "intro": "Talk to each other while you play, right in Tabletop: no other app, and nobody needs an account. Voice chat is near the top of the **Chat & dice** panel. It's one voice chat for the whole table, not each room, so it carries on when the GM moves the game to another room. Up to 8 people can be in it at once (each browser tab in it counts), and the GM can always join.",
    "parts": [
      {
        "title": "Join and leave voice chat",
        "steps": [
          "Click **Chat & dice** in the top bar.",
          "Under the row of names at the top of the panel, beside **Voice chat**, click **Join voice**.",
          "If your browser asks to use your microphone, allow it.",
          "To leave, click **Leave**. Closing the page leaves too."
        ],
        "notes": [
          "The list under **Voice chat** shows who's in it, even before you join. A crossed-out microphone means that person's microphone is off right now, and a green ring means they're talking.",
          "When you arrive while people are in voice chat, or someone starts it while you're not in it, a message says so.",
          "Wear headphones if you can. Your browser cancels echo, but headphones stop the others hearing themselves through your speakers.",
          "If a message says Tabletop isn't allowed to use your microphone, allow it for this site: click the icon at the left of the address bar, turn on the microphone, then click **Join voice** again.",
          "If you lose your connection for a moment, Tabletop puts you back in voice chat when it comes back.",
          "If your call to someone drops (a network hiccup, a laptop waking up), it looks for another way through by itself within seconds, and keeps trying for as long as you're both in voice chat.",
          "To find out why calls drop, Table keeps a record for the GM: who joined and left voice chat, when each call connected or dropped and how long that took, each person's browser, and what kind of route their calls found (straight through, or through a relay). Never what's said: the talking goes between browsers and never through Table. The newest 2,000 entries are kept.",
          "A table display doesn't join voice chat.",
          "It's one voice chat for all the GM's rooms: anyone with a link to any of them can see who's in it and join. When the GM deletes a room, the people who came in through it are taken off voice chat too."
        ]
      },
      {
        "title": "Push to talk (players)",
        "steps": [
          "Hold **Left Shift** while you talk, and let go when you're done.",
          "Or press and hold the **Hold to talk** button in the panel (it names your key, such as **Hold to talk (Left Shift)**), or the microphone button beside the zoom buttons. That's the way on a phone or tablet."
        ],
        "notes": [
          "Players start with push to talk, so nobody hears everything going on in everyone's room. Your microphone is on only while you hold the key or the button, and the others see a crossed-out microphone beside your name the rest of the time.",
          "Typing in a box, such as the chat, never talks, so **Shift** still types capital letters there.",
          "To use another key: while you're in voice chat, click **Change** beside **Key:**, then press the key you want (**Esc** keeps the old one). It's remembered in this browser. A letter or another ordinary key then only talks, even if the map uses it as a shortcut; Shift, Ctrl, Alt and Cmd keep their usual jobs too.",
          "While you hold **Left Shift** to talk, the map takes your clicks and drags as plain ones, so you can move tokens and the map as you talk. To select several things with Shift+click, untick **Push to talk** or choose another key."
        ]
      },
      {
        "title": "An open microphone (the GM)",
        "steps": [
          "The GM starts with an open microphone: the others hear you whenever you talk.",
          "Click **Mute** to turn your microphone off, and **Unmute** to turn it back on. The microphone button beside the zoom buttons does the same."
        ],
        "notes": [
          "Anyone can switch: while you're in voice chat, untick **Push to talk** for an open microphone, or tick it for push to talk. The choice is remembered in this browser."
        ]
      },
      {
        "title": "See who's talking",
        "steps": [
          "While you're in voice chat, look at the top right of the map: whoever is talking shows there, with their name and moving bars."
        ],
        "notes": [
          "You show there too, as **You**, so you can tell your microphone is picking you up.",
          "It never gets in the way of a click on the map, and it moves down out of the way of a tool's options.",
          "On a narrow screen, such as a phone held upright, it's just their coloured circles, at the top right of the map.",
          "In the list under **Voice chat**, whoever is talking has a green ring."
        ]
      },
      {
        "title": "Turn one person up or down",
        "steps": [
          "While you're in voice chat, drag the slider beside their name in the list under **Voice chat**."
        ],
        "notes": [
          "It changes how loud they are for you only, and it's remembered in this browser.",
          "An iPhone or iPad has no sliders, because those devices set the volume themselves: use the device's volume buttons."
        ]
      },
      {
        "title": "Whisper to one person",
        "steps": [
          "While you're in voice chat, click **Whisper** beside someone's name in the list under **Voice chat**.",
          "Talk as usual (with push to talk, hold your key or the button). Only they hear you. Beside your name, their list says **whispering to you**.",
          "To talk to everyone again, click **Talk to everyone**, or **Stop** beside their name."
        ],
        "notes": [
          "Nobody else can tell, the GM included: everyone else hears nothing and sees your microphone as off while you whisper.",
          "To answer, click **Whisper** beside their name and talk back.",
          "Whispering to someone else ends the first whisper. Leaving voice chat ends it too.",
          "If they leave voice chat while you're whispering, nobody hears you until you click **Talk to everyone**: a whisper never goes back to everyone by itself.",
          "Over the map, a whisper shows as \"You, to\" and their name on yours, and as your name \"to you\" on theirs."
        ]
      },
      {
        "title": "On a table that runs on your own computer",
        "only": "own-computer",
        "steps": [
          "On the computer running Tabletop, voice chat works as it does anywhere: click **Join voice**.",
          "On devices that joined by your home-network address it can't work. Use another app for talking."
        ],
        "notes": [
          "A browser gives a page the microphone only over HTTPS, or on the computer itself, and a table shared inside a house is plain HTTP.",
          "A table shared over the internet is HTTPS, so players who joined by that link can use voice chat."
        ]
      }
    ]
  },
  {
    "id": "sound",
    "title": "Background sound",
    "audience": "everyone",
    "intro": "The GM can put on background sound for the whole table: one place or mood, or a few layered together. Everyone hears it, each at their own volume. **Sound** in the top bar (the musical note) has it all.",
    "parts": [
      {
        "title": "Put on a sound (GM)",
        "steps": [
          "Click **Sound** in the top bar.",
          "Find one in the list. To hear it first, click the headphones beside it: only you hear that, and it stops when you click them again or close the panel.",
          "Click **Add**. It fades in for everyone.",
          "To layer another with it, click **Add** on that one too, up to four at once: a **Tavern** with a **Thunderstorm** outside, say, or a **Campfire** in the **Woods at night**.",
          "To change over to a different one, click **Switch** beside it: what's playing fades out as it fades in.",
          "Under **Playing for everyone**, drag a sound's slider to set how loud it is for everyone, and click its **X** to stop it. **Stop all** stops everything."
        ],
        "notes": [
          "**Places:** Tavern, Cantina, Town street, Temple, Dungeon, Cave, Ship at sea.",
          "**Outdoors:** Campfire, Forest by day, Woods at night, Swamp, River, Seashore.",
          "**Weather:** Steady rain, Thunderstorm, Howling wind, Blizzard.",
          "**Mood:** War drums, Dread, Dark throne, Gregorian chant, Bwah, Magic, Quiet harp, Minstrel's lute, Diwali night.",
          "What's playing belongs to the room: it's still on when you come back, and it changes when you move the group to another room. It carries on when you change scene.",
          "Players see the names of what's playing, so a name won't stay a surprise. A table display plays no sound: the GM's own device is the one to play it from at a table."
        ]
      },
      {
        "title": "Fire one hit (GM)",
        "steps": [
          "Click **Sound** in the top bar.",
          "Under **One hit, for everyone**, click **Play** beside **BWAH**. Everyone hears a breath in, a moment of silence, then one huge brass hit, a second and a half after your click: for the moment the dragon appears."
        ],
        "notes": [
          "Whatever's playing drops away for the silence and comes back in under the hit.",
          "The headphones beside it play it for you alone, to try it first.",
          "It's for that moment only: someone who joins, reloads or reconnects afterwards doesn't hear it, and nor does a browser that hasn't been clicked on yet."
        ]
      },
      {
        "title": "Set your own volume",
        "steps": [
          "Click **Sound** in the top bar (on a phone, it's under **More**, the three dots).",
          "Drag **Your volume**. It's for this device only, and it doesn't change anyone else's.",
          "To turn background sound off on this device, click the speaker button beside it. Click it again to turn it back on."
        ],
        "notes": [
          "A browser only plays sound after you've clicked on the page. If yours is holding it back, a notice over the map says so: click anywhere and it starts.",
          "Voice chat has its own volume, and today's rain and wind have their own button in the **Calendar** panel.",
          "If a device struggles, turning background sound off there gives it the work back.",
          "The sound of a **CRIT!** or **FUMBLE!** ignores your volume and the speaker button: it plays at full volume. Turn it off with **Crit and fumble splashes** under **Change your name or colour** in **Chat & dice**."
        ]
      }
    ]
  },
  {
    "id": "initiative",
    "title": "Initiative",
    "audience": "everyone",
    "intro": "The **Initiative** panel keeps track of turn order in a fight. Anyone at the table can add people, edit the list and move the turn along. Only the GM can end combat.",
    "parts": [
      {
        "title": "Open the initiative list",
        "steps": [
          "Click the crossed-swords button **Initiative** in the top bar."
        ],
        "notes": [
          "Everyone sees the same list, except for hidden creatures (explained below) and the rows the GM keeps to themself. The list is still there next session.",
          "If two people add someone at the same moment, both entries are kept."
        ]
      },
      {
        "title": "Add someone by name",
        "steps": [
          "Type the name in the **Name** box at the bottom of the panel.",
          "Type their initiative in the **#** box, or click the dice button (**Roll a d10**) to fill in a random number from 1 to 10.",
          "Click **Add** (the plus button) or press Enter."
        ],
        "notes": [
          "**Roll a d10** only fills in the box. It doesn't add a bonus and doesn't post anything in the chat, so add your bonus to the number yourself (10 at most, by the handbook) before you click **Add**.",
          "Unlike rolls in the chat, the **Roll a d10** number is picked in your own browser, not by the server.",
          "If you leave the **#** box empty, the entry gets 0.",
          "The entry takes your colour.",
          "The list sorts itself with the highest number first. Equal numbers stay in the order they were added.",
          "Names can be up to 40 characters.",
          "The list holds up to 100 entries. After that, adding someone shows \"That initiative change wasn't allowed.\""
        ]
      },
      {
        "title": "Add tokens from the map",
        "steps": [
          "Click a token on the map to select it. To select more than one, Shift+click the others.",
          "In the **Initiative** panel, click **Add selected token**. With several tokens selected, the button says, for example, **Add 3 selected tokens**.",
          "Each is added with a roll: a character a d10 with their INT bonus from their sheet (10 at most), anything else a d10. To change one, click its number, type the new one and press Enter."
        ],
        "notes": [
          "The entry uses the token's name (or \"Token\" if the token has no name) and the token's colour.",
          "GM: a creature you add (not one of the party's characters) is kept from the players: its row has a dashed edge. Click its eye to show it to them. Creatures you place on the scene everyone's on join by themselves, unless you untick **Creatures I place roll and join, hidden from players** at the bottom of the panel.",
          "A token taken off the map leaves the list with it.",
          "Tokens that are already in the list are skipped. The button only shows up when at least one selected token isn't in the list yet.",
          "A quicker way for one token: click the token, then click **Add to initiative** (the crossed-swords button) on the bar that appears at the bottom of the map. The token joins the list with a roll and the **Initiative** panel opens. If the token is already in the list, the button just opens the panel. Anyone can use it."
        ]
      },
      {
        "title": "Change or remove an entry",
        "steps": [
          "Click the name or the number on someone's row.",
          "Type the change.",
          "Press Enter or click somewhere else to save it. Press Escape to cancel instead.",
          "To take someone out of the list, click **Remove** (the X) on their row."
        ],
        "notes": [
          "When a number changes, the list sorts itself again and the turn stays with the same person.",
          "If you remove the person whose turn it is, the turn passes to the next person. If they were last in the list, a new round starts."
        ]
      },
      {
        "title": "Take turns",
        "steps": [
          "When someone finishes their turn, click **Next turn**. The row whose turn it is gets highlighted.",
          "If you went too far, click **Previous turn** (the left arrow) to step back."
        ],
        "notes": [
          "**Round** at the top counts the rounds. After the last person, the turn goes back to the top of the list and the round number goes up by one.",
          "If you step back from the first person, the turn goes to the last person of the previous round. The round never drops below 1.",
          "Anyone can use these buttons, players included. If two people click **Next turn** at the same moment, the turn only moves once.",
          "When you click **Next turn** or **Previous turn** and the turn lands on a token, the app selects that token, pulses gold rings on it and moves your map to it, as long as the token is on the scene you're looking at. This only happens on the screen of the person who clicked.",
          "GM: if a table display is following your view and the turn lands on a hidden creature, your map stays where it is, so the table isn't led straight to it. If that leaves the creature out of view, a message tells you."
        ]
      },
      {
        "title": "End combat (GM only)",
        "steps": [
          "Click **End combat** at the bottom of the **Initiative** panel.",
          "In the **End combat?** box, click **End combat** to confirm, or click **Cancel** to keep the list."
        ],
        "notes": [
          "This clears the whole list and sets **Round** back to 1.",
          "Only the GM sees this button. Players can remove entries one at a time, but they can't end combat."
        ]
      },
      {
        "title": "Hidden creatures (GM)",
        "steps": [
          "Select the creature's token on the map.",
          "Press H to hide it.",
          "With the token still selected, click **Add selected token** in the **Initiative** panel.",
          "Click the new entry's number.",
          "Type the creature's initiative.",
          "Press Enter."
        ],
        "notes": [
          "Players don't see entries for tokens they can't see. That means hidden tokens, and tokens on a scene you haven't shown them.",
          "Your own list looks the same for hidden and visible entries. Nothing marks which ones players can't see, so keep track of which monsters you hid.",
          "Everyone sees an entry you add by typing a name, because it isn't linked to a token. To keep a monster secret, add it from its hidden token.",
          "When it's a hidden creature's turn, no row is highlighted for players. If they can see at least one entry, they also see the line \"It's the turn of someone you can't see.\"",
          "Players can still click **Next turn** to move past the hidden creature. They can't edit or remove entries they can't see.",
          "If every entry in the list is hidden from players, their list looks empty and their **Next turn** and **Previous turn** buttons are greyed out.",
          "Players aren't sent any change you make to a hidden entry, so nothing gives it away.",
          "When you reveal the token, its entry appears in the players' list.",
          "If you delete a token that's in the list, its entry stays in your list but players stop seeing it. To take it out, click **Remove** (the X) on its row."
        ]
      },
      {
        "title": "Find a creature on the map (GM)",
        "steps": [
          "Click **Initiative** in the top bar.",
          "Click the coloured dot at the left of a row.",
          "Rings pulse on that token for a few seconds. It stays selected, so its card shows and you can see where it stands.",
          "Your map moves to it only if it's out of view. If it's already in view, your map stays where it is, so you can click down the list without losing your place."
        ],
        "notes": [
          "It's for your eyes only: players don't see the rings or the selection, and their dots aren't buttons.",
          "Only rows tied to a token can be found. A name typed into the list has nothing to find, so its dot isn't a button.",
          "If the token's on another scene, a message names that scene. If it's gone from the map, a message says so.",
          "On a phone, the panel closes so you can see the map.",
          "If a table display is following your view and the creature is hidden, your map stays put even when it's out of view, so the table isn't led straight to it. A message tells you."
        ]
      }
    ]
  },
  {
    "id": "undo-redo",
    "title": "Undo and redo",
    "audience": "everyone",
    "intro": "**Undo** and **Redo** take back your own changes on the scene you're looking at, not other people's. If someone else changed the same thing after you (say, moved the same token again), undoing your change still puts it back the way it was before your change.",
    "parts": [
      {
        "title": "Undo and redo",
        "steps": [
          "To undo, click **Undo** (the curved arrow pointing left, below the tool buttons in the toolbar at the top left of the map) or press Ctrl+Z.",
          "To redo, click **Redo** (the arrow pointing right) or press Ctrl+Shift+Z. Ctrl+Y also works."
        ],
        "notes": [
          "On a Mac, use Cmd instead of Ctrl.",
          "The buttons are greyed out when there's nothing on this scene to undo or redo.",
          "The keys don't work while you're typing in a box or while a dialog is open.",
          "The app remembers your last 200 changes, counting all scenes together. Anything older can't be undone.",
          "If you undo something and then make a new change, you can't redo the steps you undid."
        ]
      },
      {
        "title": "What undo covers",
        "steps": [],
        "notes": [
          "Undo covers your changes to tokens, drawings and notes on the map: adding, moving, changing, hiding, locking, duplicating and deleting them. Changes to a note's text count too.",
          "Spell templates you pin to the map can be undone.",
          "For fog, each brush stroke, rectangle, polygon and lasso shape is one undo step. **Cover all** and **Clear all** are one step each.",
          "**Clear all drawings** (GM) and **Clear my drawings** can be undone as well.",
          "GM: giving a scene a different map counts as one undo step. **Undo** brings back the old map and its fog. Other scene changes, such as its name or grid, can't be undone.",
          "Undo doesn't cover chat messages and rolls, the initiative list, room settings, or scenes brought in from a backup or an Owlbear Rodeo file.",
          "GM: one exception to \"the scene you're looking at\": switching the room's scenes between feet and metres (**Measure in metres** in **Room settings**) is one undo step for all of them, and **Undo** reaches it from any scene. It puts back each scene's distance unit and nothing else; the room setting itself stays as you set it.",
          "Each scene keeps its own undo history. If you switch to another scene, **Undo** works on that scene. When you come back, you can still undo your earlier changes there, as long as they're among your last 200.",
          "Deleting a scene throws away its undo history.",
          "Your undo history only lasts while the page is open. If you reload the page, it starts fresh."
        ]
      }
    ]
  },
  {
    "id": "gm-sign-in",
    "title": "Signing in as the GM",
    "audience": "gm",
    "intro": "Only the GM signs in. Signing in lets you create rooms and gives you the GM's controls inside them. Players never need an account.",
    "parts": [
      {
        "title": "Sign in with Google",
        "steps": [
          "Go to {here}.",
          "In the **GM sign in** box, click **Sign in with Google**.",
          "On Google's page, choose the Google account the GM uses.",
          "If Google shows a page of its own before sending you back, such as a warning that it hasn't verified the app, follow Google's prompts to carry on (see the next part).",
          "You come back to Tabletop, which now shows **Your rooms** and \"Signed in as the GM.\""
        ],
        "notes": [
          "Google asks you to choose an account every time, so you can pick the right one if you have more than one.",
          "Only the Google accounts on this table's GM list can sign in. Any other account gets a message instead, and nothing changes.",
          "Finish signing in within 10 minutes of clicking **Sign in with Google**, or you'll be asked to try again.",
          "If you click **Sign in with Google** again elsewhere in the same browser (in another tab, say) before you finish, only the newest attempt works.",
          "You stay signed in on that browser for 30 days, or until you click **Sign out**.",
          "If an address is taken off the GM list, that account stops being the GM even if it was already signed in. The start page, and any room it opens after that, treat it as a player. A room it already has open keeps the GM's controls until that page is reloaded or reconnects.",
          "The **Sign in with Google** button only appears once Google sign-in has been set up for the table."
        ]
      },
      {
        "title": "If Google shows a page of its own",
        "steps": [
          "Check that the page appeared straight after you clicked **Sign in with Google** on Tabletop.",
          "Follow Google's prompts to carry on.",
          "Finish signing in as normal."
        ],
        "notes": [
          "A page like this, for example a warning that Google hasn't verified the app, belongs to Google, not Tabletop.",
          "Tabletop only asks Google for your email address, so it can check that you're on the GM list."
        ]
      },
      {
        "title": "Sign in with the GM password",
        "steps": [
          "Go to {here}.",
          "In the **GM sign in** box, type the password into the **GM password** box.",
          "Click **Sign in**, or press Enter."
        ],
        "notes": [
          "This option only appears if the table has a GM password. When Google sign-in is also set up, the password box is under the words \"or with the GM password\".",
          "**Sign in** stays greyed out until you've typed a password.",
          "\"Wrong password.\" means just that. Check Caps Lock and try again.",
          "After 10 wrong guesses from your connection, you'll see \"Too many wrong passwords. Try again in 15 minutes.\" The 15 minutes count from your first wrong guess. Wait, then try again.",
          "A successful sign-in clears your wrong guesses.",
          "You can also see \"Too many wrong passwords. Try again in 15 minutes.\" without typing a wrong password yourself, if lots of wrong passwords have been tried from elsewhere in the last 15 minutes. A connection you've signed in from in the last 90 days isn't blocked by this. Wait it out, or use **Sign in with Google**.",
          "Being locked out of password sign-in doesn't affect **Sign in with Google**. If it's set up, you can use it straight away.",
          "A password sign-in also lasts 30 days on that browser. If the password is changed, everyone signed in with the old one is signed out."
        ]
      },
      {
        "title": "Dungeon uses this sign-in",
        "steps": [
          "Click **Dungeon** on your list of rooms, or go straight to Dungeon's own address.",
          "If you're signed in here, Dungeon opens. If you aren't, you come to the start page: sign in as the GM, and Dungeon opens once you have."
        ],
        "notes": [
          "Dungeon, the map maker, is an app of its own. A table that doesn't have one shows no **Dungeon** button, and none of this applies.",
          "While Dungeon is waiting for you, the **GM sign in** box says \"Sign in as the GM to open Dungeon, the map maker.\"",
          "Google sign-in works too: after Google, you carry on to Dungeon. Sign in within 10 minutes, or you stay on your list of rooms instead (click **Dungeon** there).",
          "Dungeon checks your sign-in with Tabletop again after 12 hours. While you're still signed in here, you won't notice.",
          "Changing the GM password, or taking a Google account off the GM list, signs Dungeon out too.",
          "Signing out here doesn't close a Dungeon tab that's already open.",
          "Anyone who isn't the GM can't open Dungeon: they're asked to sign in as the GM."
        ]
      },
      {
        "title": "What the sign-in messages mean",
        "steps": [
          "Read the message that appears under the sign-in buttons.",
          "Find it in the list below and do what it says."
        ],
        "notes": [
          "\"That Google account isn't one of this table's GMs. Try again and pick the account the GM uses.\": you chose a Google account that isn't on the GM list. Click **Sign in with Google** again and choose the GM's account.",
          "\"Google sign-in was cancelled.\": you backed out on Google's page. Nothing is wrong; try again when you're ready.",
          "\"That sign-in took too long, or was started in another tab. Try again.\": you took more than 10 minutes, or you clicked **Sign in with Google** again elsewhere in this browser (in another tab, say) before finishing, so only the newest attempt works. Start again and finish within 10 minutes.",
          "\"That Google account's email address isn't verified with Google.\": Google hasn't confirmed that account's email address. Confirm it with Google, or use another GM account.",
          "\"Google sign-in didn't work. Try again in a moment.\": something went wrong while talking to Google. Wait a moment and try again.",
          "\"Google sign-in isn't set up on this server.\" or \"GM sign-in hasn't been set up on the server yet.\": sign-in isn't ready yet. Ask whoever runs the table.",
          "\"The GM password hasn't been set on the server yet.\": the password option isn't ready. Use **Sign in with Google**, or ask whoever runs the table.",
          "\"Couldn't reach the server. Check your connection.\": your device couldn't reach Tabletop. Check your internet, then try again. If this message fills the start page, click **Try again**."
        ]
      },
      {
        "title": "On a table that runs on your own computer",
        "only": "own-computer",
        "steps": [
          "Sign in with the password you chose the first time you started Tabletop.",
          "To change it, or if you've forgotten it, start Tabletop with `--setup`."
        ],
        "notes": [
          "There's no **Sign in with Google** here unless you set Google sign-in up yourself. The password is all you need.",
          "See **Tabletop on your own computer** for the rest."
        ]
      }
    ]
  },
  {
    "id": "gm-start-page",
    "title": "Your rooms: the GM's start page",
    "audience": "gm",
    "intro": "Once you're signed in, the start page lists your rooms. From here you make a new room, send its link to your players, delete old rooms and sign out.",
    "parts": [
      {
        "title": "Create a room",
        "steps": [
          "Type a name in the **New room** box, for example your campaign's name.",
          "Click **Create**. The new room opens straight away.",
          "If this is the first time you've opened a room in this browser, join it the same way players do (see \"Joining a game\")."
        ],
        "notes": [
          "If you leave the name empty, the room is called \"New room\". You can rename it later in **Room settings**.",
          "Room names can be up to 60 characters.",
          "A new room starts with one blank grid scene called \"Scene 1\", which players see as soon as they join.",
          "New rooms start with players allowed to add tokens, move any unlocked token, and draw on the map. To change that, open **Room settings** and untick the boxes under **What players can do**.",
          "New rooms measure in metres: \"Scene 1\" and every new scene start with one square being 1.5 m. To use feet instead, untick **Measure in metres (1.5 m a square)** in **Room settings**.",
          "Until you make your first room, the list says \"No rooms yet. Create one above.\""
        ]
      },
      {
        "title": "Open Dungeon, the map maker",
        "steps": [
          "Click **Dungeon** next to **Sign out**. In a room, click **More** (the three dots) in the top bar, then **Dungeon, the map maker**.",
          "Dungeon opens in a tab of its own. Draw your map there; Dungeon saves it in this browser as you go.",
          "To come back, click **Table** in Dungeon's top bar."
        ],
        "notes": [
          "You don't sign in to Dungeon separately: it uses this sign-in (see \"Dungeon uses this sign-in\").",
          "With both open, **Dungeon** and **Table** bring the other tab forward instead of opening another, so you keep your place in the room and stay in voice chat.",
          "If your browser won't switch tabs for a page, the other one loads again in its tab instead. Dungeon opens your map where it was saved.",
          "To use a Dungeon map in a room, export it from Dungeon as Universal VTT (a .dd2vtt file) and bring it in as you would a Dungeondraft one: **Import Dungeondraft map**, **New scene**, or drop it on the map. A map with levels makes a scene for each level, in order."
        ]
      },
      {
        "title": "Open a room",
        "steps": [
          "Click the room's name in the list."
        ],
        "notes": [
          "Under each name you can see when you last opened it, for example \"Last opened 2 h ago\". Players joining don't change this.",
          "The room you opened most recently is at the top.",
          "Inside a room, click the house button at the top left (**All rooms**) to come back to this list."
        ]
      },
      {
        "title": "Send a room's link to your players",
        "steps": [
          "Find the room in the list.",
          "Click the copy button next to it (**Copy invite link**).",
          "Wait for the button to say **Copied**.",
          "Paste the link into your group chat, email or message."
        ],
        "notes": [
          "Anyone with the link can join as a player, so keep it within your group.",
          "A room link is the site's address, then /r/, then a 12-character code of letters and numbers.",
          "If **Copied** doesn't appear on the start page, your browser didn't allow the copy, and no message appears. Open the room, open **Room settings**, click in the **Invite link** box (it selects the whole link) and copy it yourself.",
          "You can also copy the link from inside the room: use **More** › **Copy invite link** in the top bar, or **Invite link** and **Copy** in **Room settings**."
        ]
      },
      {
        "title": "Delete a room",
        "steps": [
          "Click the bin button next to the room (**Delete room**).",
          "Read the warning in the **Delete room?** box.",
          "Click **Delete room** to delete it, or **Cancel** to keep it."
        ],
        "notes": [
          "This can't be undone. The room's scenes, tokens, uploaded images and chat are deleted for good.",
          "Anyone still in the room is disconnected and sees **This room was deleted**.",
          "If you might want the maps and tokens again, open the room first and use **Download backup** in **Room settings**.",
          "You can also delete a room from inside it: open **Room settings**, click **Delete this room**, then click **Delete room**. You're taken back to the start page."
        ]
      },
      {
        "title": "Sign out",
        "steps": [
          "Click **Sign out** at the top right of the start page."
        ],
        "notes": [
          "You're back on the ordinary start page, the one players see.",
          "Signing out only affects the browser you're using. On a shared computer, always sign out: otherwise anyone using that browser has the GM's controls for up to 30 days.",
          "Signing out doesn't affect a room you already have open in another tab. That tab keeps the GM's controls until you reload it, so close or reload any room tabs too."
        ]
      }
    ]
  },
  {
    "id": "moving-from-owlbear-rodeo",
    "title": "Moving from Owlbear Rodeo",
    "audience": "gm",
    "intro": "You can bring your Owlbear Rodeo scenes over with their maps, grids, fog and tokens. First you export a backup file from Owlbear, then you add it here as new scenes.",
    "parts": [
      {
        "title": "Step 1: Export a backup from Owlbear Rodeo",
        "steps": [
          "Go to owlbear.rodeo and sign in.",
          "Open **Manage Storage**. Inside a room it's in the **Extras** menu at the bottom-left. You can also use the **Manage Storage** button on your **Profile** page.",
          "Click **Export Backup** (the cloud with a down arrow).",
          "Choose the collection your scenes are in.",
          "Tick every scene you want to bring over.",
          "Tick the map image each of those scenes uses.",
          "Tick any token images you want to bring along too.",
          "Click **Export**.",
          "Save the file it downloads. Its name ends in .ob2."
        ],
        "notes": [
          "Owlbear's screens change now and then; if a button looks different, look for **Manage Storage** and **Export Backup**.",
          "Ticking the scene isn't enough on its own. If you don't tick a scene's map image, that scene is skipped and the report asks you to export again with the map image ticked.",
          "Tokens whose pictures you didn't tick are left out. The report tells you how many were left out.",
          "If you tick a map image but not its scene, it still comes over as a scene of its own. It uses the grid size Owlbear saved for that map, always as squares. It has no fog and no tokens."
        ]
      },
      {
        "title": "Step 2: Add the backup to Tabletop",
        "steps": [
          "Open your room while signed in as the GM.",
          "Click the **Scenes** button in the top bar (the stack-of-layers icon).",
          "Click **New scene**.",
          "Make sure **Upload a map** is selected.",
          "Drag your .ob2 file onto the **Choose or drop maps** box, or click the box and pick the file.",
          "Wait while it reads the file and uploads the maps and token pictures. The box shows how far it has got.",
          "Read the **Maps brought in** report (see below).",
          "Click **Done**. The scene editor opens on the first new scene so you can check its grid."
        ],
        "notes": [
          "Anything you type in **Name** is ignored. Each scene keeps its name from Owlbear.",
          "**Start with the map covered in fog** makes no difference here, because each scene's fog comes from Owlbear.",
          "You can choose several .ob2 files at once.",
          "You can also drop the .ob2 file straight onto the map in your room. That opens the same **New scene** window and starts right away. In that case **Done** opens the **Scenes** list instead of the scene editor, so open the editor yourself with the pencil button.",
          "New scenes go to the bottom of the scene list. Players can't see them until you show them one (see Scenes below).",
          "Very large maps are shrunk to 10,240 pixels on their longest side. Fog and tokens are scaled to match.",
          "Owlbear backups go in through **New scene**. The **Restore…** button in **Room settings** is only for Tabletop's own backups."
        ]
      },
      {
        "title": "What the \"Maps brought in\" report means",
        "steps": [
          "Read the first line. It names each new scene.",
          "Check what it says about the grid.",
          "If a grid was guessed, line it up with **Edit scene** (see The scene editor below).",
          "If there's a **Left out:** list, read it to see what didn't come over.",
          "Click **Done**."
        ],
        "notes": [
          "With one scene the report says **Its grid came from the file.** or **Its grid was guessed: check it with Edit scene.** With several it says **Their grids came from the files.** or how many of them **had their grid in the file**.",
          "For every Owlbear backup the report adds \"Fog and tokens from Owlbear came too.\"",
          "\"… has 2 map images; only the biggest was brought in.\" In Owlbear the scene had more than one map image. Only the largest one came over.",
          "\"… its map image isn't in the file.\" You didn't tick the scene's map image when you exported. Export again with it ticked.",
          "\"… has a video map, which can't be used here.\" Animated (video) maps are skipped.",
          "\"… has no map image, so it wasn't brought in.\" A scene with no map is skipped.",
          "\"… uses an isometric grid, which isn't supported: it has a square grid here for now.\" That scene gets a square grid, and its size is guessed. Line it up with **Edit scene**.",
          "\"… the map is rotated or stretched in Owlbear, so its grid was guessed.\" The scene gets a square grid, even if it had hexes in Owlbear. Line it up with **Edit scene**, and pick a hex grid there if you need one.",
          "\"… tokens left out because their images weren't in the file.\" Export again with those token images ticked, or add those tokens yourself.",
          "\"… drawings and text items weren't brought in.\" Owlbear drawings, text and notes stay behind.",
          "\"… has more fog shapes and tokens than a scene can hold; some were left out.\" A scene can hold 5,000 fog shapes and tokens in total.",
          "If nothing at all could be brought in, you get messages with a red border at the bottom-left of the map instead of the report, and the **New scene** window stays open. The messages disappear after a few seconds, or you can click one to close it."
        ]
      },
      {
        "title": "What comes over, and what doesn't",
        "steps": [],
        "notes": [
          "Comes over: the map image. If a scene has several, only the biggest comes over.",
          "Comes over: the grid, as squares or hexes, the same size and lined up the same way as in Owlbear. The exception is an isometric grid, or a map that was rotated or stretched in Owlbear. Those get a square grid with a guessed size, and the report tells you so. Line them up with **Edit scene**.",
          "Comes over: the fog. That includes whether the scene started fully covered, plus every fog shape you added and every cut you made.",
          "Comes over: tokens (characters, mounts and props) whose pictures were in the backup. They keep their place, size, turn and name.",
          "Tokens keep their layer order: props sit under characters, and mounts come over as ordinary tokens.",
          "Tokens that were hidden in Owlbear stay hidden from players. Locked tokens stay locked.",
          "The token pictures are also added to the **Tokens & images** panel.",
          "Doesn't come over: drawings, text and notes.",
          "Doesn't come over: walls and lights.",
          "Doesn't come over: tokens whose pictures you didn't tick when you exported.",
          "Doesn't come over: video maps.",
          "Distance: in a room that measures in metres, each scene comes over with Owlbear's scale in metres. 5ft becomes 1.5 m and 10ft becomes 3 m; a scale already in metres, or in other units, stays as it is. In a room that measures in feet, every scene starts with one square being 5 ft, whatever Owlbear says. Either way diagonals are counted the D&D 5e way. You can change this in **Edit scene**.",
          "Grid display settings aren't read from Owlbear either. Every scene starts with the grid lines showing (faint black) and tokens snapping to the grid. Change these under **Grid** in **Edit scene**."
        ]
      },
      {
        "title": "Check each scene afterwards",
        "steps": [
          "In **Scenes**, click the pencil button on the scene (**Edit scene and grid**).",
          "Check that the grid lines sit on the map's printed squares. If they don't, fix them (see The scene editor below).",
          "Click **Done**.",
          "Pick the **Fog of war** tool on the toolbar, or press F.",
          "Click **Player view**.",
          "Check that the right areas are covered and uncovered, and that hidden tokens have disappeared.",
          "Click **Player view** again to go back to your normal view."
        ],
        "notes": [
          "As the GM you normally see fog half see-through, and hidden tokens half see-through with a dashed white ring around them. **Player view** shows you exactly what players see, so hidden tokens disappear.",
          "Switching to another tool also turns **Player view** off."
        ]
      },
      {
        "title": "Old Owlbear Rodeo 1 files (.owlbear)",
        "steps": [
          "Go to 1to2.owlbear.app, Owlbear's own converter.",
          "Convert your .owlbear file there.",
          "Add the .ob2 file it gives you, as in Step 2."
        ],
        "notes": [
          "Tabletop can't read an .owlbear file directly. If you pick one, a message tells you to convert it at 1to2.owlbear.app first."
        ]
      }
    ]
  },
  {
    "id": "adding-maps",
    "title": "Adding maps",
    "audience": "gm",
    "intro": "Every map lives in a scene. You can make a scene from an image, from a map maker's file, from a map you've already uploaded, or from a plain grid. Only the GM can add maps.",
    "parts": [
      {
        "title": "Upload map images",
        "steps": [
          "Click the **Scenes** button in the top bar (the stack-of-layers icon).",
          "Click **New scene**.",
          "Type a **Name**, or leave it empty to use the map's name.",
          "Choose **Upload a map**.",
          "Tick or untick **Start with the map covered in fog**.",
          "Click the **Choose or drop maps** box and pick one or more images, or drag them onto the box.",
          "Wait for the upload to finish. The scene editor then opens on the new scene so you can check the grid."
        ],
        "notes": [
          "Images can be PNG, JPEG or WebP. GIF and AVIF work too.",
          "If you add several images at once, each one gets its own scene named after its file. Underscores become spaces, and grid sizes and words like \"gridless\" are dropped. A name you type is only used when you add a single map.",
          "A message tells you how the grid was set, for example \"Grid guessed at 30 × 20 squares: check it with Edit scene.\" When you add several images, it says how many scenes were made and how many had their grid in the file, for example \"Created 3 scenes, one per map. 1 had their grid in the file.\"",
          "When nothing tells the app the grid size, it tries common map sizes (such as 70 or 140 pixels a square). If none fit, it guesses about 70 pixels a square.",
          "Big images are shrunk to 10,240 pixels on their longest side, and the grid is scaled to match.",
          "If any file you chose can't be used (for example a file that isn't an image, or an old .owlbear file), the **Maps brought in** window appears. It lists the problems under **Left out:**. Click **Done** to carry on.",
          "If an upload fails, a message with a red border appears at the bottom-left of the map and tells you why. It disappears after a few seconds, or you can click it to close it.",
          "A room can hold up to 100 scenes."
        ]
      },
      {
        "title": "Maps from Dungeon",
        "steps": [
          "Click the **Scenes** button in the top bar.",
          "Click **New scene**, then **From Dungeon**. Your maps in Dungeon are listed, newest first.",
          "Choose the **Detail**, and tick **Paint Dungeon's lighting into the picture** if you want Dungeon's light and dark kept.",
          "Click a map. Dungeon draws it, and Tabletop makes a scene for each level."
        ],
        "notes": [
          "A map is listed once Dungeon has saved it online, which it does by itself a few seconds after each change. There's no file to export, and nothing is saved twice.",
          "To bring a map in again after changing it in Dungeon, click **Update from Dungeon** (the circling arrows) on one of its scenes in **Scenes**, then **Update**. The scenes that came in with it get their new pictures: tokens, fog, drawings and the grid stay put, and the old pictures are deleted once no scene uses them. Levels are matched by name; if they've changed, you see what will happen before anything does. Clicking the map in **From Dungeon** again makes new scenes instead, updated on their own.",
          "Labels ticked \"Only the GM sees this\" in Dungeon aren't in the picture. Each comes in as a secret note that only you see, on its level's scene, where the label is, in its colour and size (level, and in Tabletop's lettering: notes here don't turn). Players never receive it. Hide or show it later as any note, with the eye button.",
          "**Update from Dungeon** keeps those notes in step, with no copies: a label changed in Dungeon changes its note (where it is, its words, colour and size), a new label adds a note, and one deleted or unticked there takes its note away. Whether players see a note stays as you set it here, and a note you've deleted here stays deleted. Notes of your own are never touched.",
          "A Universal VTT file exported from Dungeon and dropped on the map brings its secret notes too, but they aren't kept in step: there's no Dungeon map to update them from.",
          "The map's walls, doors and lights come with it too, for lighting and line of sight: tick **On for this scene** under **Lighting and line of sight** in **Edit scene** to use them (see **Lighting and line of sight**). Dungeon's map data comes with it as well, for exact seasons.",
          "Your other maker's files still come in with **Upload a map**."
        ]
      },
      {
        "title": "Put the grid size in the file name",
        "steps": [
          "Before you upload, rename the image so its name includes the number of squares across and down, like `Crypt 30x20.jpg` or `Crypt [22x30].png`, or the pixels per square, like `Cave 140ppi.png` or `Cave 70px.png`.",
          "Upload it as above. The grid is set from the name."
        ],
        "notes": [
          "Many map makers already name their files this way.",
          "The order doesn't matter. On a wide map, \"20x30\" is read as 30 across and 20 down.",
          "The numbers are only used if they give square squares on that image (to within about 3%). If they don't, the grid is guessed.",
          "Numbers over 200, like \"4096x2048\", are taken to be the picture's size and are ignored.",
          "\"dpi\" and \"ppg\" are recognised as well as \"ppi\" and \"px\"."
        ]
      },
      {
        "title": "Dungeondraft and other Universal VTT files",
        "steps": [
          "In Dungeondraft (or DungeonFog, Dungeon Alchemist, Arkenforge and similar programs), export your map as a Universal VTT file. Its name ends in .dd2vtt, .uvtt or .df2vtt.",
          "In Tabletop, click **Scenes**.",
          "Click **New scene**.",
          "Choose **Upload a map**.",
          "Drop the file onto **Choose or drop maps**, or click the box and pick it."
        ],
        "notes": [
          "You get the map picture and its exact grid, and the message says \"Grid set from the file\".",
          "The picture and the grid are used, and its walls, doors and lights for **Lighting and line of sight** (with a Dungeondraft project file, they also help tell which level the picture shows).",
          "Universal VTT files saved with a .json ending work too.",
          "Dungeondraft's own project file (.dungeondraft_map) isn't a map picture, so on its own it can't make a scene, and Tabletop tells you so. Bring it in together with the export, though, and seasons use the map's own terrain, water, buildings and trees: see **Exact seasons for Dungeondraft maps** under **Seasons**.",
          "A map made in Dungeon carries its own data inside its .dd2vtt, so seasons know its ground, water, rooms and trees with nothing else to bring in: see **Exact seasons for maps from Dungeon** under **Seasons**.",
          "A map from Dungeon with levels, exported with every level in one file, makes a scene for each level, in order, named after the map and the level (\"Old Keep: Cellar\"), and listed as one map in **Scenes**. See **A map with levels** under **Scenes**."
        ]
      },
      {
        "title": "Drop or paste a map straight onto the board",
        "steps": [
          "Drag a map image, or a .dd2vtt, .uvtt, .df2vtt or .ob2 file, from your computer onto the map in your room.",
          "Wait while the **New scene** window opens and brings it in. It starts right away.",
          "If a **Maps brought in** report appears, click **Done**.",
          "Look at the new scene. The **Scenes** list opens with you looking at it.",
          "To paste instead, copy an image and press Ctrl+V while you're looking at the map."
        ],
        "notes": [
          "The scene editor doesn't open by itself here. To check the grid, click the pencil button on the new scene in the **Scenes** list.",
          "Big images (1600 pixels or more on the longest side) start a new scene. Smaller images become tokens: where you drop them, or in the middle of your view if you paste them.",
          "Maps you drop or paste start covered in fog. To uncover everything, use **Clear all** in **Edit scene**.",
          "Pasting only works when a scene is on screen, no window is open, and you're not typing in a box. Dropping works even when there's no scene yet.",
          "Only the GM can start scenes by dropping or pasting. If a player drops a map file, they see \"Only the GM can add maps.\" If a player drops a big picture, it becomes a token, not a scene."
        ]
      },
      {
        "title": "Use a map you've already uploaded",
        "steps": [
          "Click **Scenes**.",
          "Click **New scene**.",
          "Type a **Name**, or leave it empty to use the map's name.",
          "Choose **Uploaded maps**.",
          "Tick or untick **Start with the map covered in fog**.",
          "Click the map you want."
        ],
        "notes": [
          "This shows every map image uploaded to this room, newest first. That includes maps used by other scenes and maps uploaded in the **Maps** tab of the **Tokens & images** panel.",
          "If there are none, it says \"No maps uploaded yet.\"",
          "The grid is guessed, so check it in the scene editor that opens."
        ]
      },
      {
        "title": "Start from a blank grid",
        "steps": [
          "Click **Scenes**.",
          "Click **New scene**.",
          "Type a **Name**, or leave it empty to get \"Scene 2\", \"Scene 3\" and so on.",
          "Choose **Blank grid**.",
          "Set **Columns** and **Rows**.",
          "Click **Create**."
        ],
        "notes": [
          "**Columns** and **Rows** can each be 1 to 200. They start at 30 and 20.",
          "A blank grid has 70-pixel squares on a dark grey background. The Build tool is picked for you, to build a map on it (see **Building a map**).",
          "Tick **Start covered in fog** if players shouldn't see it until you reveal it. It starts unticked.",
          "You can change its size later in **Edit scene** (**Width (px)** and **Height (px)**), or give it a map there.",
          "Every new room starts with **Scene 1**, a blank 30 by 20 grid, and that's the scene players see at first."
        ]
      },
      {
        "title": "The \"Start with the map covered in fog\" option",
        "steps": [
          "In **New scene**, choose **Upload a map** or **Uploaded maps**.",
          "Leave **Start with the map covered in fog** ticked to hide the whole map from players, or untick it to let them see all of it."
        ],
        "notes": [
          "Its tooltip says: \"Players see nothing until you reveal it with the fog tool\".",
          "It's ticked unless you untick it.",
          "For **Blank grid** it's called **Start covered in fog**, and it starts unticked.",
          "It doesn't apply to Owlbear backups, because their fog comes from Owlbear.",
          "You can change your mind later with **Cover all** or **Clear all**, in **Edit scene** or on the fog tool."
        ]
      },
      {
        "title": "Very big maps",
        "steps": [
          "Add the map as usual (see **Upload map images**).",
          "Read the message at the bottom-left of the map, if one appears. It gives the map's size in pixels and about how much memory it takes on every device that opens it.",
          "Open the new scene yourself once before the game, and leave it open for a few seconds. Your page makes a smaller copy of the map for everyone."
        ],
        "notes": [
          "A map longer than 4,096 pixels on a side gets a smaller copy, 4,096 pixels on its longest side. Every device shows that copy until someone zooms in closer than the copy is sharp. That device then fetches the whole map, and goes back to the copy when they zoom out again.",
          "The copy is made by the GM's page, the first time it shows the map. Until then everyone gets the whole map. Maps already in your rooms get theirs the same way: open each big scene once.",
          "A scene in season always uses the smaller copy. A seasonal picture is never made much sharper than that.",
          "A device with little memory never fetches the whole map by itself: zoomed right in, the map is a little softer there, and the device keeps running. That's one whose browser says it has 4 GB or less, and a touch device whose browser doesn't say (an iPhone or iPad, for one). Anyone can change that for their own device: see **Sharp maps on this device** under **Using a phone or tablet**.",
          "The message appears for a map of about 6,800 by 6,800 pixels or more (about 175 MB once a browser has opened it). The biggest a map can be, 10,240 pixels a side, is about 400 MB.",
          "About 100 to 150 pixels per square is plenty for any map. A smaller picture is quicker for everyone, and kinder to phones and tablets.",
          "Deleting the map deletes its smaller copy. Backups leave the copy out: after a restore it's made again the first time you show the map."
        ]
      }
    ]
  },
  {
    "id": "building-maps",
    "title": "Building a map: floors, walls, doors and objects",
    "audience": "gm",
    "intro": "The Build tool lets you make a battle map right on the grid, or add to a map you uploaded. Its modes are named after Dungeondraft's tools: **Building** for rooms, **Walls**, **Doors** (Dungeondraft's portals), **Terrain** for grass, water and lava, and **Objects**, plus **Select** (**X**) to move, turn, size, copy or delete what you've placed. Players see what you build (under fog, like any map), and it's saved with the scene.",
    "parts": [
      {
        "title": "Coming from Dungeondraft",
        "steps": [
          "Keep making maps in Dungeondraft if you like. In Dungeondraft, choose **Export**, set the export mode to **Universal VTT**, and export each level as its own file.",
          "In Tabletop, click **Import Dungeondraft map** in the Build tool's bar, or drop the file on the map. The **New scene** window opens with it. For exact seasons, pick or drop the map's .dungeondraft_map file along with it."
        ],
        "notes": [
          "The picture and its grid come across exactly, and so do the file's walls (those round objects too), doors and lights, for lighting and line of sight: tick **On for this scene** under **Lighting and line of sight** in **Edit scene** to use them (see **Lighting and line of sight**).",
          "Keep the .dungeondraft_map file Dungeondraft saves: attached to its scene, it makes seasons exact (see **Exact seasons for Dungeondraft maps** under **Seasons**). On its own it has no picture in it, so it can't make a scene, and Tabletop tells you so if you try.",
          "About 100 to 150 pixels per square is plenty. Tabletop shrinks map pictures to 10,240 pixels on their long side, so a very big map at Dungeondraft's usual 256 pixels per square is scaled down anyway, and a big picture takes a lot of memory on every device (see **Very big maps** under **Adding maps**).",
          "Tools: Dungeondraft's Building tool is **Building** here (its Cave brush is Building's brush with dirt), the Wall tool is **Walls**, the Portal tool is **Doors**, the Terrain and Water brushes are **Terrain**, the Object tool is **Objects**, and the Select tool is **Select** (press **X**, and **X** again to go back).",
          "The same as in Dungeondraft: Space and drag, or drag with the middle mouse button, moves the map; Ctrl and the mouse wheel zoom; Ctrl+Z undoes and Ctrl+Y redoes; **[** and **]** change the brush size; holding Alt takes away instead of adding. In **Objects**, the wheel turns the next object 15° (**Z**+wheel 5°), **Alt**+wheel sizes it and a right-click turns it 90°. In **Select**, click or drag a box, **Shift** adds, **Delete** deletes, and **Ctrl+C** and **Ctrl+V** copy and paste, even between rooms.",
          "Different: walls follow grid lines, and objects stand on whole squares unless you untick **Snap to squares** (then anywhere, to a sixteenth of a square), turn in 5° steps and size from ½ to 3 squares. In **Select** the wheel turns 15° a notch (Dungeondraft: 30°) and **Z**+wheel 5° (Dungeondraft: 10°). Walls and floors can't be selected (floors can't in Dungeondraft either); doors can be selected only to delete them, and openings not at all. There's no mirror, layers, locking, lighting or levels (a scene is a level).",
          "A **Blank grid**'s **Columns** and **Rows** are Dungeondraft's new map size in squares."
        ]
      },
      {
        "title": "Start a map to build on",
        "steps": [
          "Click **Scenes**, then **New scene**.",
          "Choose **Blank grid**, set **Columns** and **Rows**, and click **Create**.",
          "The Build tool opens in **Building**: start painting rooms."
        ],
        "notes": [
          "Tick **Start covered in fog** to build in secret, then reveal it with the fog tool as the party explores.",
          "You can build on any scene with a square grid, including over an uploaded map, to patch it or add rooms to it."
        ]
      },
      {
        "title": "Open the Build tool",
        "steps": [
          "Click **Build the map** (the hammer) in the toolbar, or press **B**.",
          "In its bar, pick a mode: **Building** (the castle), **Walls** (the bricks), **Doors** (the door), **Terrain** (the trees), **Objects** (the armchair) or **Select** (the dashed box with a pointer, or press **X**). On a phone the names are hidden and only the pictures show."
        ],
        "notes": [
          "Only the GM has the Build tool.",
          "It needs a square grid. On a hex grid its bar says \"Building works on a square grid.\": change the grid to squares in **Edit scene** first.",
          "On a computer, the mouse and key controls for the mode you're in are listed along the bottom of the map.",
          "While you build on the scene players are on, the bar says \"Players see this scene as you build.\" To build unseen, cover the scene first (**Fog of war**, then **Cover all**), or build on another scene and show it when it's ready.",
          "While you're building, a table display that follows your view stays where it is, so the table doesn't jump around with you."
        ]
      },
      {
        "title": "Building: rooms",
        "steps": [
          "Pick **Building**.",
          "Pick a floor: click the one shown in the bar to choose Tabletop's stone, wood or dirt, or one of Dungeon's textures (marble, tiles, cobbles, carpets, planks, cave floors and more), in groups or by typing its name. The last few you picked stay beside it.",
          "Pick a shape: **Rectangle** (the square) or **Oval** (the circle), then drag from one corner of the room to the opposite corner.",
          "Or pick **Brush** (the paintbrush), pick its size (1 to 5 squares, or press **[** and **]**), and drag to paint square by square."
        ],
        "notes": [
          "Rooms get walls automatically wherever they meet empty space, grass, water or lava. Rooms painted next to each other join up with no wall between them.",
          "Pick **No wall** (the X) to paint rooms without walls from then on, for example to patch an uploaded map; **Wall** (the bricks) turns walls on again for rooms you paint after that. (Rooms already painted keep what they had: paint them again to change it.) On a scene with an uploaded map it starts on **No wall**. Your choice is kept for each scene until you reload the page.",
          "Dirt with the brush makes caves, like Dungeondraft's Cave brush.",
          "Paint one floor over another to change it.",
          "Each of Dungeon's textures is a stone, wooden or earth floor underneath, which decides how its room behaves, as Tabletop's own do: carpets and planks are wooden floors, marble and cobbles stone, cave floors and sand earth.",
          "A texture shows its colour for a moment the first time anyone uses it on a map, while Tabletop makes it."
        ]
      },
      {
        "title": "Cut out and erase",
        "steps": [
          "Hold **Alt** and drag over part of a room to cut it out, with the rectangle, the oval or the brush.",
          "Or pick **Erase** (the eraser after the floors) and drag."
        ],
        "notes": [
          "In **Building**, erasing takes rooms: their floor, and the walls, doors and objects on it. Terrain stays where it was. In **Terrain**, it takes only the grass, water and lava: walls, doors and objects stay.",
          "Unlike Dungeondraft, cutting out part of a room also takes the objects on those squares.",
          "To erase only objects (trees on an uploaded map, say) and leave the floor, use **Erase** in **Objects**: see **Place objects**.",
          "The **Eraser** in the toolbar (**E**) doesn't take anything built here: it's for drawings, notes and tokens.",
          "**Clear build** removes everything built on the scene, after asking you. Undo brings it back."
        ]
      },
      {
        "title": "Terrain: grass, water and lava",
        "steps": [
          "Pick **Terrain**.",
          "Pick grass, water or lava, or one of Dungeon's ground textures (click the floor shown in the bar), and a shape (it starts on **Brush**).",
          "Drag to paint."
        ],
        "notes": [
          "Terrain goes under buildings, as in Dungeondraft: painting it never covers a room's floor, so you can paint the outdoors right up to your rooms. Each square holds one floor, though: painting a room over terrain replaces the terrain there, and cutting the room out later leaves empty squares, which you can paint with terrain again.",
          "Terrain never gets walls of its own, but rooms get walls where they meet it.",
          "Hold **Alt** while you drag to take terrain away.",
          "Dungeon's ground textures are terrain like grass (water and lava are water and lava): they go under buildings, are outdoors for **Seasons**, and the eraser takes them."
        ]
      },
      {
        "title": "Walls",
        "steps": [
          "Pick **Walls**, then **Add**, **Remove** or **Repaint**.",
          "Drag along the grid lines where the wall goes.",
          "Or click grid corners one after another: each click adds a wall from the last corner, straight across or straight down.",
          "Finish with a double-click, a right-click or **Enter**. Clicking the first corner again closes the loop and finishes too."
        ],
        "notes": [
          "While you're placing corners, **Backspace** takes the last one back and **Escape** cancels.",
          "Hold **Alt** to remove walls instead of adding them.",
          "**Remove** also opens up a wall that was drawn automatically: an archway, or an opening into a cave.",
          "On a touch screen, drag along the lines, or tap a single grid line.",
          "The walls' look: click **Plain walls** in the bar (it shows the look picked) to pick plain or one of Dungeon's 17 wall textures (brick, stone, logs, plaster, half-timbered, marble, iron, ice and more). Walls keep the look they're built in: what you pick is for the walls you build from then on, drawn here or round the rooms you paint in **Building**, and the walls already built stay as they are. **Undo** puts back a look picked by mistake.",
          "**Repaint** changes walls already built: pick the look, pick **Repaint**, and drag along the walls (or click corners, as with **Add**). A wall round a room changes only where you drag. Doors and windows in it change with it; a secret door keeps the look of the wall it's in."
        ]
      },
      {
        "title": "Doors, secret doors, windows and openings",
        "steps": [
          "Pick **Doors**.",
          "Pick a style: **Opening** (the X: a gap in the wall), **Door**, **Secret** (a secret door) or **Window**.",
          "Click a wall. The wall nearest your click is used, so you don't need to hit the line exactly."
        ],
        "notes": [
          "To take a door, secret door, window or opening away again, click it with the same style, or hold **Alt** and click it. It goes back to exactly what was there: the wall it was cut into, or a bare grid line. A secret door just stops being secret, leaving the wall players have seen all along. Alt+click where there's no door, window or opening does nothing.",
          "A window is a pane of glass in the wall, one square long. With lighting on, players see through it and light shines through it, but their tokens can't pass it, as with a wall. It never opens: to let them through, make it a door.",
          "Players see a secret door as an ordinary wall; you see it marked with a purple **S**. Their browsers are never even told it's there.",
          "An opening only goes where there's a wall to open.",
          "To see the map as players do, pick **Fog of war** and click **Player view**: the secret doors' marks disappear."
        ]
      },
      {
        "title": "Place objects",
        "steps": [
          "Pick **Objects**.",
          "Pick an object. The bar shows the one you're placing, with the last few you picked beside it: click one of those, or click the object you're placing to choose from all 2381. Type in **Search 2381 objects**, or open a group: **Tabletop** (Tabletop's own sixteen: table, chair, bed, chest, barrel, crate, bookshelf, stairs, pillar, statue, well, tree, bush, rock, campfire and rubble), then Dungeon's fourteen categories (Furniture, Containers, Kitchen & tavern, Washroom, Nature, Camp & outdoors, Dungeon, Light, Library & magic, Workshop & smithy, Ship & dock, Farm & village, Temple & graveyard, Arms & armour), each folding into its groups. **Enter** picks the first match; **Esc** or a click outside closes it.",
          "Set its **Size** (½ to 3 squares) and **Turn** in the bar. With a mouse you can instead scroll the wheel to turn it 15° a notch (hold **Z** for 5°), hold **Alt** and scroll to change its size, or right-click to turn it 90°, as in Dungeondraft.",
          "Click the map where it goes. With a mouse, a faded copy shows exactly where it will land and how it's turned."
        ],
        "notes": [
          "To place objects closer together than squares allow, untick **Snap to squares** in the bar (in a room with **Never snap to the grid** ticked in **Room settings**, it's already off and greyed out). Each then goes exactly where you click, to a sixteenth of a square. Tick it again for whole squares. It's remembered in this browser.",
          "A click always places a new object, even on top of another (a chair at a table), but never an exact copy on top of the same object. To move, turn or delete objects already placed, use **Select**. With a mouse you can also drag one to move it without switching.",
          "While you place objects, the mouse wheel turns them: zoom with **Ctrl** and the wheel, or pinch on a trackpad. Two fingers on a trackpad still move the map.",
          "If your mouse wheel moves the map instead of turning (smooth-scrolling mice, and most mice on a Mac), or you use a trackpad, hold **Z** while you scroll to turn the object 5° at a time, or press **[** and **]** to turn it 15° (**Shift**: 5°). To make the wheel, and two fingers up and down a trackpad, turn objects 15° at a time, pick **Always turns them (smooth-scrolling mice, Mac mice)** for **Mouse wheel over objects (Build tool)**, under **Change your name or colour** in **Chat & dice**. Holding **Alt** while you scroll changes an object's size, not its turn. All of this works the same for the selected objects in **Select**.",
          "An object stands on whole squares: one bigger than 1¼ squares stands on 2×2, one bigger than 2¼ on 3×3. Turned or sized, it's drawn centred on them. Placed with **Snap to squares** unticked, it stands on every square it overlaps: erasing any of them takes it away, and a tree there makes them all outdoors.",
          "Each 16 by 16 squares of the map holds up to 256 objects.",
          "One of Dungeon's objects starts at its own size (its longer side: a dining table 2½ squares, an oak tree 3, a chair ½); picking one of Tabletop's sixteen after it goes back to 1. Change it with **Size** as usual.",
          "Objects are drawn in three layers, as in Dungeon: what lies on the floor (rugs, flowers, a trapdoor, a magic circle) is always under what stands on it, and treetops, tents, market stalls and chandeliers are over both. Within a layer, the one put down last is on top; clicking where they overlap picks the top one first. Tabletop's own sixteen all stand on the floor, so maps built before stay as they were.",
          "To take objects away, pick **Erase** in the bar (or hold **Alt**): click an object to erase the one on top there, or drag over several to erase every object the drag passes over. The floor under them stays. Each click or drag is one step for **Undo**.",
          "Objects are part of the map, under tokens and drawings, so nobody picks one up by accident: **Move & select** passes over them. To move or delete one, press **X** for **Select**. For something players should move or find (a chest to reveal later), use a token instead."
        ]
      },
      {
        "title": "Scatter a forest",
        "steps": [
          "Pick **Objects**, then **Scatter** (the spray can).",
          "Pick an object, for example a tree from **Nature** › **Leafy trees** or **Evergreens**.",
          "Leave **Mix** ticked to mix every object in its group (it names the group: **Mix leafy trees**), or untick it to scatter only the one you picked.",
          "Pick the brush's size in squares across (**2** to **12**, or press **[** and **]**) and how close together: **Sparse**, **Medium** or **Dense**.",
          "Drag over the map. A dashed circle shows the brush."
        ],
        "notes": [
          "Each object goes anywhere, not on whole squares, turned at random and up to a fifth bigger or smaller than its own size. To change one afterwards, use **Select**.",
          "Going over the same ground again only fills the gaps: **Sparse** leaves space between them, **Medium** lets them touch, and **Dense** lets treetops crowd over each other.",
          "Only objects of the same layer keep apart: treetops spread over flowers and fallen leaves, and bushes fit under trees. So scatter the trees first, then bushes or flowers under them.",
          "Each drag is one step for **Undo**. Hold **Alt** and drag to erase objects instead, or pick **Erase**.",
          "On a phone or tablet, drag with one finger to scatter; two fingers move the map. A single tap scatters once, where you tap.",
          "A part of the map 16 by 16 squares holds up to 256 objects. When the brush reaches that, a message says so and it scatters only where there's room.",
          "Only Dungeon's objects come in groups. With one of Tabletop's own sixteen picked, **Mix** is greyed out and the brush scatters just that one.",
          "Dungeon has the same brush (its **Objects** tool, **Mode** › **Scatter**), so a forest made in Dungeon and brought in looks like one scattered here."
        ]
      },
      {
        "title": "Select: move, turn, size, copy and delete",
        "steps": [
          "Press **X**, or pick **Select** in the Build tool's bar. **X** again, or **Back** in the bar, goes back to what you were using.",
          "Click an object to select it. **Shift**+click adds another, or takes it out again. Where objects overlap, click again to pick the one underneath.",
          "To select several, drag a box over them, starting on empty floor, or hold **Shift** to start anywhere and add to what's selected. Every object whose middle is in the box is selected.",
          "Drag a selected object to move everything selected, a square at a time, or press the arrow keys (**Shift**: five squares).",
          "Turn them with the mouse wheel (15° a notch; hold **Z** for 5°), **[** and **]**, or a right-click (90°). Hold **Alt** and scroll to make them bigger or smaller.",
          "**Delete** removes them. **Ctrl+D** duplicates them next to themselves. **Ctrl+C** copies them and **Ctrl+V** pastes them under the pointer, in any scene or room. **Escape** deselects."
        ],
        "notes": [
          "Selected objects have a blue outline, and the one under the pointer a yellow one, as in Dungeondraft. The bar has the same actions as buttons.",
          "With **Snap to squares** unticked, dragging moves them smoothly, the arrow keys move them a quarter square (**Shift**: a square), and **Ctrl+V** pastes centred on the pointer itself. Objects off the grid keep their place within the square when moved with it ticked.",
          "Several objects turn together, round the middle of the squares they stand on: a quarter turn keeps a table and its chairs exactly as they were. Turned by less, objects on the grid keep to it, so they can shift a little; turn on and they fall back into place. With **Snap to squares** unticked, or any of them off the grid, they turn exactly round their middle. Sizing sizes each object where it stands.",
          "Doors, secret doors and windows can be clicked to select them, and **Delete** takes them away, leaving what was there before (a wall, or nothing). They can't be moved or copied: use **Doors**. Openings, walls and floors can't be selected, so an object across a wall is picked like any other.",
          "Where an object covers a door, the first click picks the door (it's drawn on top) and a second click the object. Dragging there always moves the object.",
          "Each move, delete, duplicate or paste is one step for **Undo**, and so is each burst of turning, sizing or nudging. Undo also clears the selection.",
          "With nothing selected, the mouse wheel zooms as usual. With objects selected it turns them; **Ctrl** and the wheel always zoom. If your wheel or trackpad moves the map instead, hold **Z** while you scroll, or see **Place objects**.",
          "In a season, moving, turning or sizing a tree can change which kind of tree it is, because that depends on where it stands.",
          "On a phone or tablet: tap an object to select it (tap again for the one underneath), drag it to move it, or drag across the map to select several with a box; two fingers move the map. The bar at the bottom turns, sizes, duplicates and deletes. **Copy** (two overlapping squares) and **Paste** (a clipboard) are in the Build tool's bar at the top; on a phone, swipe that bar sideways to reach them. **Paste** puts the copies in the middle of the screen, so move the map to where they go first."
        ]
      },
      {
        "title": "Undo, saving and touch screens",
        "steps": [
          "Press **Ctrl+Z** (or click **Undo**) to take back your last drag or click, and **Ctrl+Y** or **Ctrl+Shift+Z** to redo it."
        ],
        "notes": [
          "Each drag or click is one step for undo, and so is a wall placed corner by corner. In **Select**, a burst of turning, sizing or nudging is one step.",
          "Undo only takes back what that step changed. If you build in two tabs at once (a laptop and a tablet, say), undoing in one never wipes what you built in the other.",
          "What you build is saved with the scene straight away, and it's included in the room's backups.",
          "Changing the grid's size or offset in **Edit scene** moves the build along with it.",
          "On a phone or tablet, one finger paints floors and draws walls. In **Doors** and **Objects**, tap; dragging moves the map instead, except with **Scatter** or **Erase** picked in **Objects**, when a drag scatters or erases. In **Select**, a drag selects with a box or moves what's selected, and two fingers move the map. Alt, right-clicks and the mouse wheel need a mouse; the bars have buttons for turning and sizing."
        ]
      }
    ]
  },
  {
    "id": "scenes",
    "title": "Scenes: preview, show, rename, delete",
    "audience": "gm",
    "intro": "The Scenes panel lists every scene in the room. You can look at any scene on your own, then choose which one players see. Only the GM has this panel.",
    "parts": [
      {
        "title": "Look at a scene on your own",
        "steps": [
          "Click the **Scenes** button in the top bar.",
          "Click a scene in the list. It opens for you only, and its row says **Previewing**.",
          "Look at the top bar: beside the scene's name it says **Only you can see this scene.** (just a crossed-out eye, on a narrower window; on a phone, a banner near the bottom of the map says it).",
          "When you're done, click **Back to live scene** there (the curved-arrow button beside **Show to players**, on a narrower window) to return to the scene players see."
        ],
        "notes": [
          "The **Scenes** button is an icon, a stack of layers. Hover over it to see the name **Scenes**. Only the GM has it, and the **Room settings** button.",
          "The scene players are on says **Players see this** in the list.",
          "Players' browsers only ever get the scene they're on, so nobody can peek at a scene you're previewing.",
          "You can set up fog, tokens and the grid while you preview, then show the scene when you're ready."
        ]
      },
      {
        "title": "Show a scene to players",
        "steps": [
          "Open **Scenes**.",
          "On the scene's row, click the play button (**Show to players**)."
        ],
        "notes": [
          "While you're previewing a scene you can also click **Show to players** in the top bar (in the banner near the bottom of the map, on a phone).",
          "Everyone moves to that scene at once, and its row now says **Players see this**.",
          "The party's tokens stay on the scene they were on. To bring them too, see **Take the party to another map**.",
          "The scene players are already on has no play button."
        ]
      },
      {
        "title": "Take the party to another map",
        "steps": [
          "Open **Scenes** and click the map the party's going to. Only you see it for now.",
          "At the top right of the map, click **Take the party here**.",
          "Point where they arrive: dashed circles show where each of them will stand. Click.",
          "Their tokens leave the scene players were on and stand there as they stood before, with the spells on them, and players see this map."
        ],
        "notes": [
          "The party is the characters' tokens and the tokens players put down, on the scene players are on (not hidden ones or props). Monsters and NPCs stay where they were, unless you mark them to travel with the party.",
          "To take an NPC or a monster along: select it and click **Travel with the party** on its bar (the footprints), before you move. It goes with the party every time after, hidden or a prop as it may be, until you click the footprints again. Select several to mark them all.",
          "They keep the same number of squares between them, at the new map's squares, and land on its grid. Hold **Alt** as you click to put them down off the grid.",
          "They arrive selected, so you can drag them all together if they need to move.",
          "**Cancel**, or Escape, stops without moving anyone. On a phone or tablet there are no circles: tap where they arrive.",
          "Initiative carries on as it was.",
          "On a map with levels, **Take the party** ▲ **Up** or ▼ **Down** takes them to the same squares on the next level instead (see **A map with levels**).",
          "Anyone you sent off on their own stays where they are when the party moves (see **Split the party: send some to another map**)."
        ]
      },
      {
        "title": "Split the party: send some to another map",
        "steps": [
          "Open **Scenes** and, on the map they're going to, click **Send someone here** (the forked arrow). Or open that map and click **Send here** at its top right.",
          "It lists the party's characters on the other maps, with who plays each one, and any NPCs you've marked **Travel with the party** (\"travels with the party\"). Your other NPCs and creatures on those maps are folded under **NPCs and creatures**: click it to see them.",
          "Tick who's going (from one map at a time), and click **Send them here**.",
          "Point where they arrive and click. Their tokens move there, and the people who play them see this map from now on. Everyone else stays where they were."
        ],
        "notes": [
          "Each person sees one map: the party's, or the one you last sent them to. They see nothing of any other map, and nobody else is told where they went. Only you, the GM, see where everyone is.",
          "A player with two characters, one with the party and one off on their own: tick the one going, and that player sees its map, not the party's, until you bring them back. They see one map at a time.",
          "To bring them back, look at the party's map and use **Send here** again: tick them, click **Send them here**, then click where they arrive.",
          "A character whose token is already on this map, but whose player is elsewhere, is listed first: ticking them sends only the player.",
          "A character with no token on any map someone's on, such as a new one, is listed last: their token is put down where you click.",
          "To send an NPC or creature, open **NPCs and creatures** under the map it's on and tick it, with the characters it's going with or on its own: it goes only where you send it, and nobody's view changes because of it. One marked **Travel with the party** (the footprints on its bar) is listed with the characters, without opening anything. Props aren't listed unless they're marked.",
          "**Send someone here** shows only on maps someone could be sent to. On the party's map it shows once someone is away, to bring them back.",
          "The **Scenes** panel says who's on each map: \"The party sees this\" on the party's, and who sees each of the others.",
          "**Show to players** on any map brings everyone together there again. **Take the party here**, and the levels' **Up** and **Down**, move the party only: anyone off on their own stays where they are.",
          "While you look at someone's map, the top bar says who else can see it, such as \"Only you and Sam can see this scene.\"",
          "Chat, dice and the initiative list are shared, but each player sees initiative only for tokens on their own map. Private rolls and voice chat's **Whisper** keep secrets.",
          "The table display stays with the party."
        ]
      },
      {
        "title": "Rename a scene",
        "steps": [
          "Open **Scenes**.",
          "Click the pencil button on the scene's row (**Edit scene and grid**).",
          "Change the **Name**.",
          "Press Enter or click somewhere else.",
          "Click **Done**."
        ],
        "notes": [
          "Press Escape instead of Enter to cancel.",
          "An empty name isn't saved. Names can be up to 60 characters."
        ]
      },
      {
        "title": "A map with levels",
        "steps": [
          "A map brought in with several levels (from Dungeon, or a file with every level in it) is one entry in **Scenes**, with its number of levels. Click it to open or close its levels; each level is a scene of its own.",
          "On a level, the bar at the top right of the map says which one it is (\"Cellar, 2 of 3\"). Click ▲ or ▼ to look at the level above or below: players stay where they are.",
          "When the party goes up or down the stairs, go to the level players see and click **Take the party** ▲ **Up** or ▼ **Down**. Their tokens go to the same squares on that level, with the spells on them, and players see that level."
        ],
        "notes": [
          "The party is the characters' tokens and the tokens players put down (not hidden ones or props), and any token you've marked **Travel with the party**. Select tokens first to take just those, monsters too.",
          "Each level keeps its own fog, drawings and lighting. Initiative carries on as it was.",
          "Show any level to players with **Show to players** on its row, as with any scene."
        ]
      },
      {
        "title": "The order of scenes",
        "steps": [],
        "notes": [
          "Scenes are listed in the order you made them, and each new one goes to the bottom. You can't move them around in the list."
        ]
      },
      {
        "title": "Move a map to another room",
        "steps": [
          "Open **Scenes**.",
          "Click the open door on the map's row (**Move to another room**).",
          "Under **Room**, choose one of your other rooms.",
          "Click **Move**.",
          "When the window says where it went, click **Open** and the room's name to go there and look at it, or **Close** to stay here."
        ],
        "notes": [
          "It arrives as a new scene at the bottom of that room's list. Nobody there sees it until you click **Show to players** on it.",
          "Everything on it goes with it: the map's picture, its map data from Dungeon and its link to Dungeon (so **Update from Dungeon** still works there), its grid, background, season and weather, the fog, lighting and walls, what the party has explored, drawings and notes, built floors, walls and objects, compasses, and every token, whoever put it down, with its picture, its stats and HP, the campaign note it's linked to and the spells on it.",
          "Characters' tokens and tokens players put down go too, because the map they stand on is leaving. That's why a map players are on doesn't move.",
          "Nothing leaves this room until the other room has all of it. If something goes wrong on the way (that room is full, say, or has as many scenes as a room can hold), nothing moves, and the window says why.",
          "A map players see doesn't move, nor one you've sent someone to on their own: the window says \"Players see\" and the map's name. Show them another map first (**Show to players** on its row), or bring them back to the party. A room's only map can go: its players then have no map, as when you delete it.",
          "To copy it instead, tick **Leave a copy here**; the button then says **Copy**. The map stays in this room, players on it or not, and the copy is a map of its own from then on: changing one doesn't change the other.",
          "A map with levels goes with all its levels, and they're still one map there. To move just the level you clicked, untick the box that names them, such as \"All 3 levels of “Keep”\".",
          "Its pictures are copied to that room first, which can take a moment for a big map: the window counts them. They stay in this room too, as a deleted scene's do: use them again from **Uploaded maps**, or delete them under **Maps** in **Tokens & images**.",
          "A token's place in **Initiative** doesn't go with it: initiative belongs to the room.",
          "**Undo** can't bring it back here. To bring it back, move it back the same way.",
          "In a room that measures in metres, a map measured in feet comes in switched to metres (5 ft becomes 1.5 m), as a restored scene does.",
          "To move a few tokens and leave the map, see **GM: move tokens to another room** in **Tokens**."
        ]
      },
      {
        "title": "Delete a scene",
        "steps": [
          "Open **Scenes**.",
          "Click the bin button on the scene's row (**Delete scene**).",
          "Read the warning.",
          "Click **Delete scene**."
        ],
        "notes": [
          "Every token, drawing and fog shape on the scene is deleted too. You can't undo this.",
          "If players were on that scene, they move to the first scene in the list. If it was the only scene, players have no scene.",
          "The map image stays in the room, so you can use it again from **Uploaded maps**."
        ]
      },
      {
        "title": "Delete a map image for good",
        "steps": [
          "Open the **Tokens & images** panel.",
          "Click **Maps**.",
          "Click the bin button (**Delete**) on the image."
        ],
        "notes": [
          "Any scene still using that image shows a blank instead."
        ]
      }
    ]
  },
  {
    "id": "scene-editor",
    "title": "The scene editor: grid and map",
    "audience": "gm",
    "intro": "**Edit scene** is where you line the grid up with the map's printed squares, set distances and swap the map. Changes save as you make them, and players on that scene see them straight away.",
    "parts": [
      {
        "title": "Open the scene editor",
        "steps": [
          "Open **Scenes**.",
          "Click the pencil button on the scene (**Edit scene and grid**).",
          "When you've finished, click **Done** at the bottom."
        ],
        "notes": [
          "Opening the editor also shows you that scene. If players are on a different scene, they can't see it.",
          "The editor also opens by itself after you make a new scene with **New scene** in the **Scenes** panel. When you drop or paste a map onto the map, the **Scenes** list opens instead.",
          "Changes in the number boxes take effect when you press Enter or click somewhere else.",
          "Undo doesn't cover the grid settings, the **Name** or the map's **Remove** button. Only a map change (**Choose uploaded** or **Upload new**), attaching or removing **Dungeondraft data**, and **Cover all** / **Clear all** can be undone. If you change a grid setting by mistake, set it back by hand."
        ]
      },
      {
        "title": "Extend the map past its edges",
        "steps": [
          "Under **Extend the map**, type how many squares (or hexes) to add on each side in **Left**, **Top**, **Right** and **Bottom**, and press Enter.",
          "To go back to the map's own size, click **Back to the picture's size** (**Back to the map's size** on a scene without a picture)."
        ],
        "notes": [
          "The extra room has the scene's **Background** colour. Build on it with **Build**, put tokens there, and fog it like the rest of the map; **Cover all** covers it too.",
          "Nothing already on the map moves when you extend it, so tokens, drawings, fog and built squares stay where they are.",
          "Up to 200 squares on each side.",
          "Going back hides anything out there, but doesn't delete it: extend again to see it.",
          "Undo doesn't cover these boxes: type the old numbers back, or click **Back to the picture's size**."
        ]
      },
      {
        "title": "Choose squares or hexes",
        "steps": [
          "Under **Grid**, click **Squares**, **Hex (rows)** or **Hex (columns)**, whichever matches the map."
        ],
        "notes": [
          "With hexes, the boxes become **Hexes across**, **Hexes down** and **Hex width (px)**.",
          "While a hex grid is picked, the box-drawing tool and **Diagonals** are hidden. Click **Squares** to get them back."
        ]
      },
      {
        "title": "Line up the grid by drawing a box (quickest)",
        "steps": [
          "Under **Grid**, pick how many squares your box will cover, from **1×1 squares** to **5×5 squares**.",
          "Click **Draw it on the map**.",
          "Zoom in on the map until you can see its printed squares clearly.",
          "Drag a box exactly over that many squares, from one corner to the opposite corner.",
          "Let go. The grid is resized to fit, and a message shows the new square size, for example \"Grid set: 70 px squares.\""
        ],
        "notes": [
          "Covering more squares gives a more accurate result.",
          "The box stays square while you drag it.",
          "A box that's too small does nothing and the bar stays up, so zoom in and try again.",
          "While the bar across the top is showing, you can still move around with a right-drag or Space + drag, and zoom with the mouse wheel.",
          "To stop, click **Cancel** in the bar or press Escape. If you press Escape while you're still dragging, only that box is cancelled; press Escape again, or click **Cancel**, to stop.",
          "This tool always sets a square grid and turns **Show grid** on."
        ]
      },
      {
        "title": "Set squares across and down",
        "steps": [
          "Count how many squares the map has from side to side.",
          "Type that number in **Squares across**.",
          "Press Enter.",
          "Change **Offset X** and **Offset Y** until the lines sit on the map's own lines."
        ],
        "notes": [
          "You can type in **Squares down** instead. Both set the same square size, so changing one updates the other.",
          "Half squares are allowed."
        ]
      },
      {
        "title": "Square size, fine tune and offset",
        "steps": [
          "Type the size of one square, in pixels, in **Square size (px)**. For hexes the box is **Hex width (px)**.",
          "Under **Fine tune**, click **−** for smaller squares or **+** for bigger ones. Each click changes the size by half a pixel.",
          "Type in **Offset X** to slide the grid sideways.",
          "Type in **Offset Y** to slide the grid up or down."
        ],
        "notes": [
          "The smallest square size is 4 pixels."
        ]
      },
      {
        "title": "Show grid, snap, colour and opacity",
        "steps": [
          "Tick **Show grid** to draw the grid lines, or untick it to hide them.",
          "Tick **Snap tokens** to make tokens land on squares.",
          "Click **Colour** and choose a colour for the lines.",
          "Drag **Line opacity** to make the lines fainter or stronger."
        ],
        "notes": [
          "When snapping is on, you can hold Alt as you let go of a token you're moving on the map, to place it anywhere. New tokens dragged in from the **Tokens & images** panel snap too, unless you hold Alt as you let go of them.",
          "With **Never snap to the grid** ticked in **Room settings**, **Snap tokens** is greyed out and unticked: no scene snaps."
        ]
      },
      {
        "title": "Units and diagonals",
        "steps": [
          "Under **Distance**, set **One square is**, for example 1.5 (or 5 for feet).",
          "Set **Unit**, for example m (or ft).",
          "For square grids, choose how **Diagonals** count: **Count as one square (D&D 5e)**, **Alternate 1, 2, 1 (Pathfinder)** or **Straight-line distance**."
        ],
        "notes": [
          "New scenes start with one square being 1.5 m (5 ft in a room the GM has set to feet), and diagonals counted the D&D 5e way. Which one is a room setting: see **Measure in metres** in **Room settings and backups**. When the room measures in metres, the editor says so under **Distance**.",
          "To change every scene in the room between feet and metres at once, use **Measure in metres** in **Room settings** rather than each scene.",
          "The ruler uses these settings."
        ]
      },
      {
        "title": "Change the map",
        "steps": [
          "Under **Map**, click **Choose uploaded**.",
          "In **Choose a map**, click the map you want."
        ],
        "notes": [
          "To use an image from your computer instead, click **Upload new** and pick it. It takes one image and doesn't read a grid size from the file name.",
          "If the new map is the same size as the old one (a night version of the same map, say), the grid and fog stay exactly as they were.",
          "If it's a different size, the grid is guessed again, all fog shapes are removed and the whole map starts covered. A message says \"The map starts covered in fog. Reveal areas with the fog tool.\"",
          "The same happens when you give a map to a scene that had none, such as a blank grid: the whole scene starts covered in fog and the grid size is guessed.",
          "Undo (Ctrl+Z) puts the old map and its fog back.",
          "**Dungeondraft data** under **Map** shows whether the scene has its Dungeondraft project file's data for exact seasons: **Attach…**, or the data's name and how many things it holds, with **Change…** and **Remove**. Changing the picture keeps the data but pauses it until you click **Use it with this picture** in the season box. See **Exact seasons for Dungeondraft maps** under **Seasons**.",
          "**Remove** takes the map off and leaves the plain background. **Width (px)** and **Height (px)** boxes then appear so you can set the scene's size.",
          "**Background** sets the colour behind the map."
        ]
      },
      {
        "title": "Cover or clear the whole scene",
        "steps": [
          "Under **Fog**, click **Cover all** to hide the whole scene from players, or **Clear all** to show them all of it.",
          "Click the button of the same name in the window that opens to confirm."
        ],
        "notes": [
          "Both buttons remove the fog shapes you've drawn so far. **Undo** brings them back."
        ]
      }
    ]
  },
  {
    "id": "seasons",
    "title": "Seasons: snow, autumn leaves, blossom and drought",
    "audience": "gm",
    "intro": "One click puts a scene's map in season: Winter snow, Autumn leaves, Spring blossom or a Summer drought, each at three strengths. It works on uploaded maps and on maps you build. Tokens, drawings, notes, fog and the grid stay exactly as they are.",
    "parts": [
      {
        "title": "Put a scene in season",
        "steps": [
          "Go to the scene: the live one, or one you're previewing.",
          "In the top bar, click the season button (a sun behind a cloud, left of **More**, the three dots).",
          "Pick **Spring**, **Summer**, **Autumn** or **Winter**.",
          "Pick how drastic, gentlest first: **Frost**, **Snow** or **Deep snow** for Winter; **Turning**, **Autumn** or **Late autumn**; **Budding**, **Blossom** or **Full bloom**; **Lush**, **Dry** or **Drought**.",
          "To go back to the map as it was drawn, pick **As drawn**."
        ],
        "notes": [
          "On a phone, or if you prefer, the same buttons are under **Season** in the scene editor (**Edit scene and grid**).",
          "On the live scene, players see the change straight away. On a scene you're previewing, they see it when you show it to them.",
          "Each click is one step for **Undo** (Ctrl+Z).",
          "The shuffle button next to the strengths keeps the season but moves the snow drifts, fallen leaves or flowers to other places.",
          "Picking a season starts at the strength you last used for it on this device (the middle one the first time).",
          "The season button in the top bar shows the scene's season: a snowflake for Winter, a leaf for Autumn, a flower for Spring and a sun for Summer.",
          "The first time a screen shows a season, it redraws the map: a rough version appears first, then the sharp one a moment later. Going back to a season used a moment ago is instant.",
          "If that takes more than a moment, a small note in a corner of the board says **Making the season…** (bottom right; at the top on a phone) until the season appears. Meanwhile the map shows as drawn, or in the season it had before."
        ]
      },
      {
        "title": "What each season does",
        "steps": [],
        "notes": [
          "Winter: **Frost** frosts the grass and cools the colours. **Snow** covers most open ground in drifts, with snow on the trees and ice along the shores. **Deep snow** turns open ground white and freezes ponds and rivers; big lakes and the sea keep open water in the middle.",
          "Autumn: trees turn a mix of red, orange, yellow and some green, different on every tree, and grass goes towards straw, with fallen leaves on the ground. The stronger it is, the more trees turn and the thinner their leaves get: **Late autumn** has bare branches showing and leaves everywhere.",
          "Spring: greens get fresher, with blossom on the trees and wildflowers in the grass. **Full bloom** has the most.",
          "Summer: **Lush** makes greens deeper. **Dry** browns the grass in patches. **Drought** leaves straw-coloured grass, cracked bare earth and murky water."
        ]
      },
      {
        "title": "What changes, and what doesn't",
        "steps": [],
        "notes": [
          "On an uploaded map, mainly plants, water and the open ground between them change, and only out in the open, where there are plenty of plants around. Dungeons, caves and sewers keep their water and floors, so an indoor map barely changes. The season box says so when the map looks like an indoor one.",
          "Ink lines, walls, lava, fires, red roofs, rugs and labels never change. Small roofs and props on grass get snow on top; wide roofs, streets and paved squares keep their colour.",
          "Snow drifts and leaves are sized by the grid, so line the grid up with the map first (see **The scene editor: grid and map**). With Dungeondraft data, sizes come from the map itself.",
          "On a map you built: grass, trees, bushes, and ponds, lakes and rivers that touch grass change, and paths near grass get snow or leaves. In winter, rocks, rubble and wells near grass get frost or snow on top (a well freezes over in **Deep snow**), and the snow melts round a campfire. Rooms with walls stay as they are inside, and walls, doors and lava never change.",
          "Dungeon's objects on a built map change too, outdoors only. In winter every one of them gets frost or snow on top, kept to its own shape, never over its outlines or a flame. Its trees, bushes, flowers, grass, reeds and crops change all year, as Tabletop's own tree does: fresher in spring, with blossom on some trees and bushes (a few cherry pink); dry in a **Drought**; red, orange and yellow in autumn, with some leaves gone by **Late autumn**, while pines and firs stay green; and in **Deep snow** most broadleaf trees are bare. Like Tabletop's tree, a Dungeon plant makes the squares it stands on outdoors.",
          "The table display always shows the season, like any player's screen, even when it's opened on a computer where seasons are turned off."
        ]
      },
      {
        "title": "Exact seasons for Dungeondraft maps",
        "steps": [
          "In Dungeondraft, save the map (the .dungeondraft_map file) and export it (**Universal VTT** or PNG).",
          "Bring both into Tabletop: drop them together, or use **Import Dungeondraft map**. If they're in different folders, bring one and then the other: the **New scene** window waits for the second. For a scene you already have: **Edit scene**, then under **Map**, **Dungeondraft data**, **Attach…**; or the **Attach its project file** link in the season box.",
          "Pick the level if asked, check that the preview lines up (try **Compare**), and click **Attach**."
        ],
        "notes": [
          "With the project file, seasons know exactly what's in the map: snow melts only where it's painted, leaves grow only on the trees you placed and by their kind (pines stay green in autumn), and water, buildings and caves are exact. Without it, seasons are guessed from the picture, as on any other map.",
          "The project file must be the one the picture was exported from. If you change the map in Dungeondraft, export it again and attach it again. The window checks that the file lines up with the picture, and says so when it can't be sure or when the map seems to have grown since the export.",
          "Things placed from asset packs stay as drawn in every season, because Tabletop can't tell what they are. If you'd rather the trees and snow the picture shows on them changed with the season, judged by their colours, pick **Guess from the picture** under **Asset-pack items** in the season box (it's shown when the map has any). **Leave as drawn** is the default. Paths, ground and roofs from asset packs stay as drawn either way.",
          "A bare tree comes into leaf on a snowy map and stays dead on a green one: change it under **Bare trees**. If Tabletop mistakes which season your map shows, change **This map is drawn in**.",
          "Exact seasons work on winter maps now; green maps follow in a later update. A green map's data is kept, and its seasons are guessed from the picture until then.",
          "The project file itself is never uploaded, only what seasons need from the one level: players can't see other levels, secret doors, notes or the file's name.",
          "Changing the scene's picture keeps the data but pauses it, since it was lined up with the old picture: the season box offers **Use it with this picture** (for a day and night version of the same map, say) or **Remove**. **Remove** (there, or under **Map** in the scene editor) takes the data off and seasons go back to guessing; Undo puts it back.",
          "A project file brought in on its own, with no picture, can't make a scene: Tabletop says so, and tells you to bring the export in with it, or to attach it to a scene."
        ]
      },
      {
        "title": "Exact seasons for maps from Dungeon",
        "steps": [
          "In Tabletop, open **Scenes**, click **New scene**, then **From Dungeon**, and click the map.",
          "Or, in Dungeon, click **Export**, then **Universal VTT (.dd2vtt)**, and bring the file in as you would any map: **Scenes**, **New scene**, **Upload a map**, or drop it onto the map."
        ],
        "notes": [
          "That's all. The map's data is inside the file, lined up with the picture by Dungeon itself, so there's no project file to add, no level to pick and nothing to check. The **Maps brought in** report says \"map data from Dungeon attached\".",
          "Seasons then know exactly where Dungeon put the ground, water, rooms, caves, paths and trees: snow melts on the open ground, never on a room's floor, and pines stay green in autumn.",
          "Man-made things (furniture, wells, statues and the like) stay as drawn in every season, as they do on Dungeondraft maps. So do pictures you imported into Dungeon, since Tabletop can't tell what they are.",
          "Exact seasons work on maps drawn in winter now; green maps follow in a later update. A green map's data is kept, and its seasons are guessed from the picture until then.",
          "If you change the map in Dungeon, click **Update from Dungeon** on its scenes: they get the new pictures and data in place (see **Maps from Dungeon** under **Adding maps**). A file exported again comes in as a new scene, since there's no project file to attach to a scene you already have. **Remove** in the season box, or under **Map** in the scene editor, takes the data off.",
          "Only what seasons need from the map is uploaded, never the file's own data."
        ]
      },
      {
        "title": "If maps are slow to appear on a device",
        "steps": [
          "Open **Chat & dice**.",
          "Click the person-and-pencil button (**Change your name or colour**).",
          "Under **This device**, untick **Show seasons (snow, autumn leaves) on maps**."
        ],
        "notes": [
          "That device then shows every map as drawn. Everyone else still sees the season, and so does a table display, even one you open on this device. Tick it again to see seasons.",
          "Players can do this too, on their own devices."
        ]
      }
    ]
  },
  {
    "id": "compass",
    "title": "A compass on the map",
    "audience": "gm",
    "intro": "Put a compass rose on any map and turn it so its N points to that map's north, whichever way that is on the picture. It's part of the map: everyone sees it, players and the table display too, and only you can move or change it.",
    "parts": [
      {
        "title": "Add a compass",
        "steps": [
          "Go to the scene you want it on: the live one, or one you're previewing.",
          "Click the **Tokens & images** button (the pictures icon) in the top bar.",
          "Click **Compass**, under the quick tokens."
        ],
        "notes": [
          "A compass rose two squares across appears in the middle of your view, North pointing up. It's selected, and **Move & select** is switched on, so you can turn or drag it at once. On a phone the panel closes, so you can see it and its bar.",
          "It belongs to that scene. Each scene can have its own, and a scene can have several (up to 20), though one is usual. At 20, **Compass** and **Duplicate** say so and add no more.",
          "It sits on top of the map and drawings and under the characters' tokens. Fog never hides it, so players can find their bearings even on a map that's still covered.",
          "Players and the table display see it, but players can't select, move, turn, size or delete it: a click on it goes to whatever is under it.",
          "Adding it is one step for **Undo** (Ctrl+Z)."
        ]
      },
      {
        "title": "Turn it so N points north",
        "steps": [
          "With **Move & select** (**V**), click the middle of the compass (where the points meet) to select it.",
          "In the bar at the bottom, drag the dial until the red N points to the map's north. The number beside it is how far North is turned, clockwise from straight up."
        ],
        "notes": [
          "The arrow buttons either side of the dial turn it 15° at a time. On a phone or tablet, drag the dial with your finger.",
          "With a mouse, point at the selected compass and scroll the wheel: it turns 15° a notch, as objects do in the Build tool. To turn it 5° at a time, hold **Z** while you scroll. **Alt** and the wheel make it bigger or smaller. Away from the compass, the wheel zooms as usual.",
          "To zoom while the pointer is over the selected compass (when it fills the view, say), hold **Ctrl** as you scroll, or press **Escape** to let go of the compass first.",
          "If your mouse wheel moves the map instead of turning it, or you use a trackpad, hold **Z** while you scroll, or use the dial.",
          "**[** and **]** turn it 45° (15° with **Shift**), as they turn any token.",
          "One drag of the dial, or one quick run of wheel turns, is one step for **Undo**."
        ]
      },
      {
        "title": "Move, size, lock or delete it",
        "steps": [
          "Drag the compass to move it. It snaps to the grid; hold **Alt** as you let go to put it anywhere.",
          "To change its size, pick one in the bar (½ to 6 squares).",
          "To lock it, click the padlock in the bar, or press **L**.",
          "To remove it, press **Delete**, or click the bin in the bar."
        ],
        "notes": [
          "A locked compass stays exactly as it is, even for you: it can't be dragged, turned or sized until you unlock it (click the padlock or press **L** again). You can still delete it.",
          "A compass doesn't get in the way of what's under it. While it isn't selected, only its middle picks it: a click elsewhere on it goes to a prop, drawing or note underneath. Once it's selected, you can grab it anywhere.",
          "The eraser leaves compasses alone and erases what's under them. To remove a compass, select it and press **Delete**.",
          "The eye button (**H**) hides it from players, as with tokens. You see a hidden compass dimmed.",
          "**Duplicate** (Ctrl+D) puts a copy one square to the right.",
          "Each move, turn, size change and delete is one step for **Undo**.",
          "A page opened before 3 October 2026 doesn't show compasses. It's asked to reload (**Update: Reload**); if the table display is one, you're told so you can reload it."
        ]
      }
    ]
  },
  {
    "id": "fog-tool",
    "title": "Fog of war: the fog tool",
    "audience": "gm",
    "intro": "Fog of war hides parts of the map from your players, and you uncover them as the party explores. Only the GM has the fog tool.",
    "parts": [
      {
        "title": "Open the fog tool",
        "steps": [
          "Click the **Fog of war** button (the cloud) in the toolbar down the left side of the map, or press **F**.",
          "Use the row of fog options that appears to choose what to do."
        ],
        "notes": [
          "Players don't have this button, and pressing **F** does nothing for them.",
          "While the fog tool is on, the pointer turns into a crosshair.",
          "To move around the map while the fog tool is on, hold **Space** and drag, or drag with the right or middle mouse button. The mouse wheel still zooms.",
          "On a touch screen, one finger draws fog and two fingers move and zoom the map. Putting a second finger down throws away the stroke the first finger started.",
          "Fog always goes on the scene you're looking at, even if players are on a different scene.",
          "The fog tool keeps your choices (**Reveal** or **Hide**, the shape, the brush size and **Snap**) while the room is open, even when you switch to another tool and back. Reloading the page resets them to **Reveal**, **Brush**, 2 squares and **Snap** ticked.",
          "Fog keys don't work while you're typing in a box, while a dialog is open, or while a slider or tick box still has the keyboard.",
          "The main fog keys (**F**, **[** and **]**, the polygon keys, Undo and Redo) are also listed under **Help & shortcuts**, under **More** (the three dots) in the top bar. **Esc** isn't on that list."
        ]
      },
      {
        "title": "Reveal or Hide",
        "steps": [
          "Click **Reveal** to uncover areas so players can see them.",
          "Click **Hide** to cover areas with fog again."
        ],
        "notes": [
          "While you draw, the shape shows in green for Reveal and orange for Hide.",
          "Players see nothing change until you let go (or finish a polygon), so they never catch a half-drawn shape.",
          "Each new shape goes on top of the ones before, so you can hide part of an area you revealed, then reveal it again later."
        ]
      },
      {
        "title": "Brush",
        "steps": [
          "Click the **Brush** button (the paintbrush).",
          "Set the size with the slider that appears next to the shape buttons, or press **[** for smaller and **]** for bigger.",
          "Drag over the map to paint.",
          "Let go to finish the stroke."
        ],
        "notes": [
          "The slider has no label. Hover over it and it says \"Brush size in squares ([ and ] change it)\".",
          "The size is in grid squares, from 0.5 to 20. The number next to the slider shows it (for example **2 sq**).",
          "**[** and **]** change the size by half a square. Hold **Shift** to change it by 2 squares.",
          "**[** and **]** only resize the brush while the fog tool and the Brush are chosen. The rest of the time they rotate the selected token.",
          "If **[** or **]** does nothing right after you've used the slider, click the **Brush** button and try again.",
          "With a mouse, a dashed circle follows your pointer and shows exactly how wide the brush paints: green for Reveal, orange for Hide.",
          "Click without moving to make a single round dab.",
          "Press **Esc** before you let go to throw the stroke away."
        ]
      },
      {
        "title": "Rectangle",
        "steps": [
          "Click the **Rectangle** button (the square).",
          "Press where one corner of the area should be.",
          "Drag to the opposite corner.",
          "Let go."
        ],
        "notes": [
          "With **Snap** ticked, the corners jump to the grid, so a room lines up with its squares.",
          "A click without dragging does nothing.",
          "Press **Esc** before you let go to cancel."
        ]
      },
      {
        "title": "Polygon",
        "steps": [
          "Click the **Polygon** button (the five-sided shape).",
          "Click each corner of the area in turn.",
          "Finish by clicking the first corner again, by right-clicking, or by pressing **Enter**."
        ],
        "notes": [
          "You need at least three corners. If you press **Enter** or right-click with only one or two, the polygon is thrown away.",
          "Clicking the last corner a second time (a double-click) also finishes the shape.",
          "The first corner shows as a dot, and a dashed line follows your mouse to show the next edge.",
          "While you're placing corners, press **Backspace** or **Delete** to take away the last corner. If only one corner is left, this throws the polygon away.",
          "Press **Esc** to throw the whole polygon away.",
          "Careful: when no polygon is in progress, **Backspace** and **Delete** delete whatever is selected, such as a token. **Undo** brings it back.",
          "Dragging while the polygon tool is on moves the map instead of adding a corner, so you can pan between clicks.",
          "Switching between Reveal and Hide, or choosing another shape or tool, throws away an unfinished polygon."
        ]
      },
      {
        "title": "Lasso",
        "steps": [
          "Click the **Lasso** button (the loop).",
          "Press and trace around the area you want.",
          "Let go. The shape closes itself between where you started and where you let go."
        ],
        "notes": [
          "The lasso follows your hand and doesn't snap to the grid. It suits caves and odd shapes.",
          "Press **Esc** before you let go to cancel."
        ]
      },
      {
        "title": "Snap",
        "steps": [
          "Choose **Rectangle** or **Polygon**.",
          "Tick or untick **Snap**."
        ],
        "notes": [
          "The **Snap** box only shows for Rectangle and Polygon.",
          "When it's ticked, corners jump to where the grid lines cross (its tooltip says \"Snap corners to the grid\"). On a hex grid, they jump to the nearest corner of a hex.",
          "Untick it to put corners anywhere."
        ]
      },
      {
        "title": "Player view",
        "steps": [
          "Click **Player view** in the fog options.",
          "Look over the map: the fog is now solid, just as players see it.",
          "Click **Player view** again to go back to dimmed fog."
        ],
        "notes": [
          "In Player view, hidden tokens, drawings and notes disappear, as they do for players.",
          "You can keep revealing and hiding while Player view is on.",
          "Choosing another tool turns Player view off.",
          "The eye on the button is crossed out while Player view is on."
        ]
      },
      {
        "title": "Cover all and Clear all",
        "steps": [
          "Click **Cover all** to put the whole map under fog, or **Clear all** to remove all fog.",
          "Read the box that asks you to confirm: **Cover the whole map?** or **Remove all fog?**",
          "Click **Cover all** (or **Clear all**) in the box to go ahead, or **Cancel** to leave things as they are."
        ],
        "notes": [
          "Both buttons remove every fog shape drawn on this scene so far, then start fresh: all covered, or all clear.",
          "After **Cover all**, the tool switches to **Reveal**, ready for you to open up areas.",
          "One **Undo** puts the fog back exactly as it was.",
          "The same two buttons are in the scene's settings, under **Fog**.",
          "A scene holds up to 5000 things in total: fog shapes, tokens, drawings and notes. One very long brush stroke can count as several.",
          "If a fog shape you draw disappears again and you see \"Some of that wasn't allowed, so it was undone.\", the scene may be full. **Cover all** or **Clear all** removes its fog shapes and makes room.",
          "If you see \"This room is full. Delete some drawings or fog shapes (or old scenes) to make room.\", **Cover all** or **Clear all** removes all of a scene's fog shapes at once."
        ]
      },
      {
        "title": "Undo and redo fog",
        "steps": [
          "Click **Undo** in the toolbar, or press **Ctrl+Z**, to take back your last change.",
          "Click **Redo**, or press **Ctrl+Shift+Z** (or **Ctrl+Y**), to put it back."
        ],
        "notes": [
          "Each brush stroke (however long), rectangle, polygon or lasso is one step. So is **Cover all** or **Clear all**.",
          "Undo only takes back your own changes, and only on the scene you're looking at. **Undo** is greyed out when there's nothing of yours left to undo on this scene.",
          "Undo remembers your last 200 changes of every kind (fog, tokens, drawings and notes together).",
          "It only covers changes made in this browser tab since you opened the room. Reloading the page starts a fresh history.",
          "If you undo something and then draw something new, you can't redo what you undid.",
          "On a Mac, **Cmd** works as well as Ctrl."
        ]
      }
    ]
  },
  {
    "id": "fog-recipes",
    "title": "Fog of war: step by step",
    "audience": "gm",
    "intro": "Quick recipes for the things you'll do most often with fog during a game.",
    "parts": [
      {
        "title": "Reveal a room as the party walks in",
        "steps": [
          "Press **F** (or click **Fog of war**).",
          "Click **Reveal**.",
          "Click **Rectangle**.",
          "Check that **Snap** is ticked.",
          "Drag from one corner of the room to the opposite corner.",
          "Let go. The room opens up for your players straight away."
        ],
        "notes": [
          "For an odd-shaped room, use **Polygon**: click around its corners, then press **Enter**.",
          "For a winding corridor or cave, use the **Brush** and paint along it. Press **]** to widen the brush."
        ]
      },
      {
        "title": "Hide something again",
        "steps": [
          "With the fog tool on, click **Hide**.",
          "Choose a shape, for example **Rectangle** or **Brush**.",
          "Draw over the area. It goes dark for players when you let go.",
          "Click **Reveal** again before you carry on uncovering."
        ],
        "notes": [
          "In Hide, the shape and the brush circle show in orange.",
          "Hide lays fog over exactly the area you draw, including any part you'd revealed before. If you cover too much, press **Ctrl+Z**."
        ]
      },
      {
        "title": "Check what players see",
        "steps": [
          "With the fog tool on, click **Player view**.",
          "Look over the map. The fog is solid, and hidden tokens, drawings and notes are gone.",
          "Click **Player view** again, or choose another tool, to go back to your normal view."
        ],
        "notes": [
          "Don't click on the map to test this. The fog tool is still on, so a click draws fog. With the Brush on Reveal, one click uncovers a spot for your players.",
          "If the top bar says **Only you can see this scene.** (or shows a crossed-out eye beside **Show to players**, on a narrower window; a banner near the bottom of the map, on a phone), your players are on a different scene. Click **Show to players** when you're ready for them to see this one."
        ]
      },
      {
        "title": "Start over with the whole map covered",
        "steps": [
          "Press **F** for the fog tool.",
          "Click **Cover all**.",
          "In the **Cover the whole map?** box, click **Cover all**.",
          "Uncover the first area the party can see. The tool is already on **Reveal**."
        ],
        "notes": [
          "Changed your mind? Press **Ctrl+Z** and the old fog comes back.",
          "To show the whole map instead, use **Clear all**."
        ]
      },
      {
        "title": "Undo an accidental reveal",
        "steps": [
          "Make sure you're still looking at the same scene.",
          "Press **Ctrl+Z**, or click **Undo** in the toolbar. The whole last stroke or shape turns back into fog at once.",
          "If you undid one step too many, press **Ctrl+Shift+Z** or click **Redo**."
        ],
        "notes": [
          "Undo takes back your newest change of any kind on this scene. If you've moved a token or drawn something since the reveal, keep pressing it until the reveal is gone.",
          "If Undo can't reach it (for example after you've reloaded the page), click **Hide** and paint the fog back over that spot."
        ]
      }
    ]
  },
  {
    "id": "fog-scenes",
    "title": "How scenes start: covered or clear",
    "audience": "gm",
    "intro": "Each scene has a starting fog setting. Covered means players see nothing until you reveal it. Uncovered means players see everything until you hide it.",
    "parts": [
      {
        "title": "New scenes from a map",
        "steps": [
          "Open **Scenes** in the top bar.",
          "Click **New scene**.",
          "Choose **Upload a map**, **Uploaded maps** or **From Dungeon**.",
          "Leave **Start with the map covered in fog** ticked so players see nothing until you reveal it, or untick it to show the whole map.",
          "Add the map. In **Upload a map**, click the box that says **Choose or drop maps** and pick your map file, or drop the file onto that box. In **Uploaded maps** or **From Dungeon**, click the map."
        ],
        "notes": [
          "The scene is made as soon as you add the map, so set the tick box first. It starts ticked.",
          "An image you drop or paste straight onto the map only counts as a map if its longer side is at least 1600 pixels. Then it starts a new scene, covered in fog. A smaller image becomes a token instead. Pasting only works while a scene is showing.",
          "For **Blank grid** the box is called **Start covered in fog**, and it starts unticked. Use **Hide** or **Cover all** later if you want fog after all.",
          "An Owlbear Rodeo backup brings its own fog: the cover and every area you'd revealed or hidden in Owlbear, whatever the tick box says.",
          "Afterwards, a box called **Maps brought in** lists the new scenes and says \"Fog and tokens from Owlbear came too.\" Anything that didn't come over is listed under **Left out:**, for example fog shapes and tokens beyond what one scene can hold. Click **Done** to close it.",
          "Fog that came in from Owlbear isn't in your Undo history. Use **Clear all** or **Cover all** if you want to start fresh."
        ]
      },
      {
        "title": "The Fog section in a scene's settings",
        "steps": [
          "Open **Scenes** in the top bar.",
          "Click the pencil button (**Edit scene and grid**) on the scene.",
          "Scroll down to **Fog**. The line there tells you whether the scene starts covered or uncovered.",
          "Click **Cover all** or **Clear all**.",
          "Confirm in the box (**Cover the whole scene?** or **Remove all fog?**).",
          "Click **Done**."
        ],
        "notes": [
          "Clicking the pencil button also switches your own view to that scene. Players stay where they are.",
          "Both buttons remove the fog shapes drawn so far. **Undo** brings them back."
        ]
      },
      {
        "title": "Changing a scene's map",
        "steps": [
          "In the scene's settings, under **Map**, click **Choose uploaded** or **Upload new**.",
          "Pick the new map."
        ],
        "notes": [
          "A map of a different size starts fully covered again, and the old fog shapes are removed, because they wouldn't line up. The same happens when the scene had no map before (a **Blank grid** scene), whatever the size.",
          "When that happens you'll see \"The map starts covered in fog. Reveal areas with the fog tool.\" The grid size is also guessed again, so check the grid.",
          "A map of exactly the same size (a night version of the same map, say) keeps the fog as it is.",
          "**Undo** puts back the old map together with its fog."
        ]
      },
      {
        "title": "Set up the fog before players see a scene",
        "steps": [
          "In **Scenes**, click a scene to look at it on your own.",
          "Set up the fog with the fog tool.",
          "Click **Show to players** when you're ready."
        ],
        "notes": [
          "While you're looking at a scene your players aren't on, the top bar says **Only you can see this scene.** (just a crossed-out eye, on a narrower window) and has a **Show to players** button. When players are on a scene, it also has **Back to live scene** (the curved-arrow button beside **Show to players**, on a narrower window) to take you back to it. On a wide window it names the scene players are on, or says **Players have no scene.**; on a narrower one, point at it or tap its crossed-out eye to read that. On a phone the same notice is a banner near the bottom of the map.",
          "You can also click the play button (**Show to players**) next to a scene in the list."
        ]
      }
    ]
  },
  {
    "id": "fog-what-players-see",
    "title": "What fog looks like for players and the GM",
    "audience": "everyone",
    "intro": "Fog is drawn over the map and everything on it. Players see it as solid darkness. The GM sees through it.",
    "parts": [
      {
        "title": "For players",
        "steps": [],
        "notes": [
          "Fog is solid and dark. It covers the map, tokens, drawings and notes underneath.",
          "You can't select, move or erase anything under the fog. With **Move & select**, dragging on fog just moves your view of the map.",
          "Selecting with a box (**Shift** and drag) skips anything under the fog.",
          "Rulers, spell areas while they're being dragged, and pointer trails show on top of the fog.",
          "Anything you draw or write on top of the fog ends up underneath it, so you won't see it, but the GM will. This includes a spell area you keep with **Pin to map**.",
          "Only the GM can change the fog."
        ]
      },
      {
        "title": "For the GM",
        "steps": [],
        "notes": [
          "You see the fog dimmed, at half strength, so you can still see the map and tokens under it.",
          "You can select and move things under the fog as usual.",
          "Use **Player view** in the fog options to see the fog exactly as your players do. It belongs to the fog tool and turns off as soon as you choose another tool.",
          "A table display (the screen button in the top bar) shows the fog solid, exactly as players see it.",
          "Fog only covers things up on screen. For a monster that must stay secret, also hide its token (select it and press **H**). Hidden tokens are never sent to players at all.",
          "The same goes for notes: a note under the fog still reaches players' browsers. For a note players must never read, tick **Only I can see this note** when you add it, or select it and press **H**."
        ]
      },
      {
        "title": "Fog is saved with the scene",
        "steps": [],
        "notes": [
          "Each scene has its own fog, stored with the scene, so it's still there next session and whenever you go back to that scene.",
          "**Download backup** in **Room settings** saves the fog along with everything else.",
          "Deleting a scene deletes its fog too, and this can't be undone."
        ]
      }
    ]
  },
  {
    "id": "second-screen",
    "title": "Showing the map on a second screen or a TV",
    "audience": "gm",
    "intro": "The table display shows the map on another screen at the table, exactly as players see it: no hidden tokens, no GM-only notes, and solid fog. Nothing can be changed from it.",
    "parts": [
      {
        "title": "Open the display",
        "steps": [
          "In your room, click **More** (the three dots) in the top bar, then **Table display**. The **Table display** box opens.",
          "Click **Open display window**. A new window opens with just the map.",
          "Drag that window onto your second monitor.",
          "Double-click the map for full screen. Double-click again to leave full screen."
        ],
        "notes": [
          "For a TV, click **Copy display link** and open the link in the TV's browser, or cast the display window from Chrome (the **⋮** menu, then **Cast**).",
          "Keep the display link to yourself. Anyone with it sees the map as players do, and where you're looking.",
          "**More** (the three dots) in the top bar shows a green dot while a display is connected."
        ]
      },
      {
        "title": "Choose what the display shows",
        "steps": [
          "Open **Table display** again from **More** in the top bar.",
          "Under **The display shows**, pick **The whole live scene** to fit the whole map to the screen.",
          "Or pick **What I'm looking at, while I'm on the live scene**: the display then zooms and pans along with you."
        ],
        "notes": [
          "The display always shows the scene players are on. Previewing another scene yourself never moves it.",
          "When you show players a new scene, the display switches to it and shows all of it until you point it somewhere.",
          "During combat, the display shows the round and whose turn it is in the bottom corner.",
          "The display always shows the scene's season, if it has one, even on a computer where seasons are turned off (see **Seasons: snow, autumn leaves, blossom and drought**).",
          "The mouse pointer on the display hides itself after a few seconds. You can still drag and scroll on the display to move it yourself.",
          "While you use the Build tool, the display stays where it is rather than following you.",
          "The display can show the map in 3D: see **GM: the table display in 3D** in **The map in 3D**."
        ]
      }
    ]
  },
  {
    "id": "backups",
    "title": "Backups in Google Drive (GM)",
    "audience": "gm",
    "intro": "Table sends a copy of everything to a folder in a GM's Google Drive every night, and only what's new since the night before. They're kept in Drive alone: nothing is kept on Cloudflare but a note of how it's going.",
    "parts": [
      {
        "title": "Set them up",
        "steps": [
          "Sign in as the GM. **Backups** is on your start page, below your rooms. One GM sets it up, in their own Google account; every GM then sees how it's going and can put things back.",
          "In Google Drive, make a folder for the backups. Its id is the last part of its address.",
          "Click **Copy the script**. At script.google.com, in that same Google account, make a new project and paste it in.",
          "In **Project Settings**, add a script property called FOLDER_ID: your folder's id.",
          "Click **Deploy** › **New deployment** › **Web app**, with Execute as **Me** and Who has access **Anyone**, and let it use your Drive when Google asks.",
          "Paste the web app's address (it ends /exec) into **Backups** and click **Save**. Click **Back up now** for the first one, or leave it for tonight."
        ],
        "notes": [
          "The first backup sends everything, so it can take a while, and it's fine to close the page: it carries on by itself. If Google says no for now, it tries again later, and the next night picks up where it stopped.",
          "The script answers only this Table: it keeps the first key Table sends it. It works only inside your folder, and can only list, add and read: it never deletes or changes anything in Drive."
        ]
      },
      {
        "title": "What's in a backup",
        "steps": [
          "Every room: its scenes, tokens, drawings, fog, what's been explored, chat and rolls, handouts, initiative and settings.",
          "Every picture and map in Table, and Dungeon's maps.",
          "The calendar, your own monsters and NPCs, your campaign notes, and characters' figures and dice and who plays them."
        ],
        "notes": [
          "Character sheets aren't in it: they're in Google Sheets, which keeps its own history (**File** › **Version history**).",
          "Sign-in keys and the addresses of your scripts aren't in it either. They're safer made again: on a new Table you sign in as usual and paste the addresses in again.",
          "Your campaign notes are encrypted before they leave Table: their words, their names, their pictures and your tokens' links to them. Anyone who can open the folder can't read them. The key stays in Table and never goes to Drive. Everything else in a backup isn't encrypted: anyone who can open the folder could read the rooms (hidden tokens and secret map notes among them) and the calendar, and see the maps."
        ]
      },
      {
        "title": "Know it's working",
        "steps": [
          "**Backups** on your start page says when the last one was and what it held, with a green tick.",
          "If a night's been missed, or something wouldn't go, it says so there in orange, and why.",
          "Click **Back up now** before anything you're nervous about."
        ],
        "notes": [
          "Backups run at about 3:30 in the morning, Atlantic time (4:30 in summer).",
          "Nothing is ever deleted from Drive, so each backup stays until you delete it. What's the same from night to night is kept only once, so they take little room. To make room by hand, delete old lists in the nights folder; leave the snapshots and files folders alone, because other nights use what's in them."
        ]
      },
      {
        "title": "Put a room back",
        "steps": [
          "On your start page, in **Backups**, click **Put something back** and open a backup.",
          "Click **Put it back** beside the room.",
          "A room you've deleted comes back at its old link. A room that's still there isn't touched: the backup comes back beside it as a copy, with the backup's date in its name."
        ],
        "notes": [
          "With a copy, you can look it over and carry on in whichever you like. **Move everyone to another room** in **Room settings** takes the players across."
        ]
      },
      {
        "title": "Put the rest of the table back",
        "steps": [
          "Open a backup under **Put something back**, and tick what you want under **The rest of the table**: the calendar, your monsters and NPCs, campaign notes, characters' figures and dice, or Dungeon's maps.",
          "Click **Put these back** and confirm."
        ],
        "notes": [
          "What's there of those now goes, for every room. So a backup of how things are now is taken first, and you can undo it by putting that one back. Anyone with a room open should reload it."
        ]
      },
      {
        "title": "If Table has lost everything",
        "steps": [
          "Sign in as the GM on the new Table.",
          "In your backup script's **Project Settings**, delete the script property TABLE_KEY, so it answers the new Table.",
          "Paste the script's address into **Backups** and click **Save**.",
          "Click **Put something back**, open the newest backup, and put back the rest of the table but **Campaign notes**, then each room. Rooms come back at their old links."
        ],
        "notes": [
          "All this needs is your Drive folder and the script, except your campaign notes: they're encrypted with a key that was in the old Table, so they can't be opened. Bring them in again from Obsidian, and link your tokens to them again.",
          "Set your character sheets and vault scripts up again the same way: delete TABLE_KEY in each and paste its address back in."
        ]
      },
      {
        "title": "On a table that runs on your own computer",
        "only": "own-computer",
        "steps": [
          "The simplest copy needs no Google account: stop Tabletop and copy its data folder. See \"Where your rooms are kept, and keeping a copy\" in **Tabletop on your own computer**.",
          "Backups in Google Drive work here too, once set up. Click **Back up now** when you want one."
        ],
        "notes": [
          "The nightly backup only runs by itself if Tabletop is running, and online, at that time of night."
        ]
      }
    ]
  },
  {
    "id": "room-settings",
    "title": "Room settings and backups",
    "audience": "gm",
    "intro": "Only the GM has the **Room settings** panel. It holds the room's name, the invite link, what players are allowed to do, whether the room measures in metres, whether anything snaps to the grid, backups, and the option to delete the room.",
    "parts": [
      {
        "title": "Open Room settings",
        "steps": [
          "Click the gear button **Room settings** in the top bar."
        ],
        "notes": [
          "Players don't have this button."
        ]
      },
      {
        "title": "Rename the room",
        "steps": [
          "Click the **Room name** box.",
          "Type the new name.",
          "Press Enter or click somewhere else. Press Escape to cancel instead."
        ],
        "notes": [
          "Room names can be up to 60 characters.",
          "Everyone in the room sees the new name straight away. The name also changes in your list of rooms."
        ]
      },
      {
        "title": "Share the invite link",
        "steps": [
          "Click **Copy** next to **Invite link**. The button says **Copied** for a moment.",
          "Paste the link wherever your group talks, for example your group chat."
        ],
        "notes": [
          "Anyone with this link can join as a player, so only share it with your group.",
          "**Copy invite link**, under **More** in the top bar, copies the same link. Players have it too.",
          "If your browser won't copy, **Copy invite link** shows the link in a message instead, so you can copy it yourself."
        ]
      },
      {
        "title": "Choose what players can do",
        "steps": [
          "Under **What players can do**, tick or untick a box."
        ],
        "notes": [
          "**Add tokens and upload token images**: when this is ticked, players can put tokens on the map, upload token images and duplicate tokens. When it's unticked, a player's **Tokens & images** panel only says \"The GM has turned off adding tokens for players.\", the **Duplicate** button is gone, and a player who drops or pastes an image onto the map gets a message ending \"You can't upload that kind of image to this room.\"",
          "**Move any unlocked token (off: only the ones they placed)**: when this is ticked, players can move and change any token that isn't locked or hidden. Changing means renaming, resizing, rotating, recolouring and setting status rings. When it's unticked, they can only move and change the tokens they placed themselves. Either way, players can only delete tokens they placed themselves.",
          "**Draw on the map**: when this is ticked, players can draw, add notes and pin spell templates to the map. When it's unticked, a player who tries to draw sees \"The GM has turned drawing off.\" They can still move and erase the drawings they made before.",
          "In a new room, all three boxes are ticked. Changes take effect for everyone straight away.",
          "Players can never move a hidden or locked token, whatever these boxes say. As the GM, you can always do everything."
        ]
      },
      {
        "title": "Measure in metres",
        "steps": [
          "Under **Measuring**, tick **Measure in metres (1.5 m a square)** to measure in metres, or untick it to measure in feet.",
          "If some of the room's scenes are measured in the other unit, a window asks about them. Click **Switch them too** (**Switch it too** for one scene) to change them as well, **Only new scenes** to leave them as they are, or **Cancel**."
        ],
        "notes": [
          "Ticked, every new scene starts with one square being 1.5 m: uploaded maps, maps from the library, blank grids, Universal VTT (Dungeondraft) maps, Owlbear Rodeo scenes, and scenes restored from a backup that were in feet. Unticked, new scenes start at 5 ft.",
          "The line under the box says what new scenes start with, for example \"New scenes start with one square being 1.5 m.\"",
          "Every room has the box ticked unless its GM unticks it. Rooms made before the setting existed were switched to metres on 3 November 2026: their scenes in feet became 1.5 m a square.",
          "Switching to metres changes each scene measured in feet (ft, ft., feet or foot): 5 ft becomes 1.5 m, 10 ft becomes 3 m, and any other number is multiplied by 0.3 and rounded to the nearest 0.1 m. Unticking offers the reverse: 1.5 m becomes 5 ft, 3 m becomes 10 ft. Scenes in other units, like squares or km, are never changed.",
          "A square that isn't a whole number of feet comes back slightly changed after a second switch, because of that rounding: 7.5 ft becomes 2.3 m, and switching back makes it 7.7 ft. **Undo** is the exact way back.",
          "Switching the scenes is one step for **Undo** (Ctrl+Z), from whichever scene you're looking at. It puts back each scene's distance unit only: a grid you lined up since stays lined up. The box stays as you set it; untick it yourself if you meant to.",
          "A message says how many scenes were switched, for example \"Switched 3 scenes to metres. Undo (Ctrl+Z) switches them back.\" If no scene needs switching, the box just changes, with no window.",
          "Everyone's rulers and spell areas follow straight away. Each scene can still have its own distance under **Distance** in **Edit scene**."
        ]
      },
      {
        "title": "Never snap to the grid",
        "steps": [
          "Under **Placing things**, tick **Never snap to the grid**."
        ],
        "notes": [
          "In every scene of this room, for everyone, tokens go exactly where they're put or let go of, and so do the Build tool's objects: dense forests, or a crowd of monsters bunched up.",
          "Each scene's **Snap tokens** box and the Build tool's **Snap to squares** are greyed out while it's ticked, and rulers and spell areas aren't snapped either.",
          "Untick it and each scene's **Snap tokens** box decides again, as before. Tokens and objects already placed stay where they are.",
          "Walls, doors and floors still follow the grid lines: only tokens and objects go anywhere.",
          "A part of the map 16 by 16 squares holds up to 256 objects, however close together they are."
        ]
      },
      {
        "title": "Move everyone to another room",
        "steps": [
          "Open **Room settings**.",
          "Under **Move the group**, choose the room in the list.",
          "Click **Send everyone**, then **Send everyone** again to confirm."
        ],
        "notes": [
          "Everyone in this room, you too, goes there. Their pages switch to it without reloading, so voice chat carries on.",
          "Each person sees \"The GM moved the game to\" and the room's name.",
          "Table displays stay where they are: open the new room's display link on them.",
          "The list shows your other rooms. If there aren't any, make one on the start page first.",
          "To move some tokens there and leave everyone here, see **GM: move tokens to another room** in **Tokens**.",
          "To move a map there, see **Move a map to another room** in **Scenes**."
        ]
      },
      {
        "title": "Download a backup",
        "steps": [
          "Click **Download backup**.",
          "Wait while it counts through the images (for example \"Fetching images 3 of 12…\") and then shows \"Packing…\".",
          "Keep the file your browser saves. Its name is the room's name and the date, and it ends in .tabletop.zip."
        ],
        "notes": [
          "The file holds every scene, token, drawing and note, the fog, and all uploaded images.",
          "It doesn't hold the chat or the initiative list.",
          "Download a backup before big changes, and before you delete a room."
        ]
      },
      {
        "title": "Restore a backup",
        "steps": [
          "Go into the room you want the scenes in. It can be a brand-new room.",
          "Open **Room settings**.",
          "Click **Restore…**.",
          "Choose a backup file made with **Download backup**.",
          "Wait while it uploads the images and adds the scenes."
        ],
        "notes": [
          "The backup's scenes are added as new scenes, after the scenes already in the room. Nothing already in the room changes, including its name and what players can do.",
          "Restored scenes don't change what players see. To show one, open **Scenes** and click **Show to players** on it.",
          "When the restore is done, a message tells you how much came back, for example \"Restored 3 scenes and 12 images from “Room name”.\"",
          "If you restore the same backup twice, you get two copies of each scene. The images are uploaded again too, so it uses twice as much of the room's image space.",
          "**Undo** can't take back a restore.",
          "In a room that measures in metres, restored scenes measured in feet come in switched to metres (5 ft becomes 1.5 m), and the message ends \"… measured in feet and now measure in metres, like this room.\" In a room that measures in feet, restored scenes keep their distances as they were.",
          "A room can hold at most 100 scenes. Once it's full, any more scenes from the backup are refused with \"A room can hold at most 100 scenes.\"",
          "If the room runs out of space for images, the restore stops with \"This room has as many images as it can hold. Delete some first.\"",
          "If the file isn't a Tabletop backup, you see a message such as \"That isn't a Tabletop backup (no room.json).\"",
          "**Restore…** only takes backups made by Tabletop. To bring in an Owlbear Rodeo backup (.ob2), use **New scene** in the **Scenes** panel instead.",
          "To take one map to another of your rooms, with its tokens' stats and HP, there's no need for a backup: see **Move a map to another room** in **Scenes**."
        ]
      },
      {
        "title": "Delete the room",
        "steps": [
          "Under **Danger zone**, click **Delete this room**.",
          "Click **Delete room** to confirm, or click **Cancel**."
        ],
        "notes": [
          "This deletes the room and everything in it (scenes, tokens, uploaded images and chat) for good.",
          "When it's done, you go back to the start page. Everyone still in the room is disconnected and sees \"This room was deleted\".",
          "If you might want any of it again, download a backup first."
        ]
      }
    ]
  },
  {
    "id": "shortcuts",
    "title": "Keyboard shortcuts",
    "audience": "everyone",
    "intro": "Shortcuts work anywhere in the room, except while you're typing in a box, while a drop-down list (such as a token's size) is still selected, or while a window is open. If a shortcut doesn't respond, click the map first. On a Mac, use Cmd wherever it says Ctrl.",
    "parts": [
      {
        "title": "See the list in the app",
        "steps": [
          "Click **More** (the three dots) in the top bar, then **Help & shortcuts**."
        ],
        "notes": [
          "On narrow screens such as phones, this button is hidden."
        ]
      },
      {
        "title": "Tools",
        "steps": [],
        "notes": [
          "**V**: Move & select",
          "**D**: Draw",
          "**E**: Eraser (drawings, notes and tokens)",
          "**M**: Measure",
          "**P**: Pointer",
          "**S**: Spells",
          "**F**: Fog of war (GM)",
          "**B**: Build the map (GM)",
          "**X**: **Select** in Build the map, and back again (GM)"
        ]
      },
      {
        "title": "Moving around the map",
        "steps": [],
        "notes": [
          "**Drag empty map**: move your view, while **Move & select** is on",
          "**Right- or middle-button drag**: move your view, with any tool",
          "**Space+drag**: move your view, with any tool",
          "**Mouse wheel**: zoom in and out around the pointer (GM: in the Build tool's **Objects**, and in **Select** with objects selected, it turns objects instead, and over a selected compass it turns the compass)",
          "**Ctrl+mouse wheel**: zoom, always, even where the wheel turns objects or moves the map (small, smooth wheel steps are treated like a trackpad scroll)",
          "**Pinch** on a trackpad: zoom",
          "**Two-finger scroll** on a trackpad: move your view",
          "**Two-finger pinch** on a phone or tablet: zoom",
          "**Two-finger drag** on a phone or tablet: move your view, with any tool. With **Move & select** on, one finger on empty map also moves it.",
          "**+** (or **=**): zoom in",
          "**−** (or **_**): zoom out",
          "**0**: fit the whole scene on screen",
          "At the bottom right of the map are **Zoom out (−)**, the zoom percentage (click it to fit the scene), **Zoom in (+)** and **Fit the scene (0)**. On narrow screens the percentage is hidden."
        ]
      },
      {
        "title": "Selecting and changing things",
        "steps": [],
        "notes": [
          "**Shift+click**: add something to the selection, or take it out",
          "**Shift+drag** on empty map: select everything inside a box (in the Build tool's **Select**, a plain drag on empty floor does it)",
          "**Right-click** a token or drawing: select it (except while you're drawing a fog polygon or placing wall corners, where a right-click finishes, and in the Build tool, where it never selects tokens and in **Objects** and **Select** turns objects 90°)",
          "**Escape**: stop what you're in the middle of (a drag, a drawing, a measurement), or clear the selection",
          "**Arrow keys**: move the selected tokens one square (or one hex)",
          "**[** and **]**: rotate the selected tokens 45 degrees (hold **Shift** for 15 degrees)",
          "**Mouse wheel** over a selected compass: turn it 15°; **Z**+wheel 5°; **Alt**+wheel: bigger or smaller; **Ctrl**+wheel still zooms (GM)",
          "**Alt** while letting go of a token you're dragging, or a new one you're dragging onto the map: don't snap to the grid",
          "**H**: hide or show the selected tokens, drawings and notes (GM)",
          "**L**: lock or unlock the selected tokens (GM)",
          "**Delete** or **Backspace**: delete the selection",
          "**Ctrl+D**: duplicate the selected tokens (copies are numbered)"
        ]
      },
      {
        "title": "Undo and paste",
        "steps": [],
        "notes": [
          "**Ctrl+Z**: undo your own last change on this scene",
          "**Ctrl+Shift+Z** or **Ctrl+Y**: redo",
          "**Ctrl+V**: paste a picture as a token. For the GM, a big picture opens the **New scene** window instead. In the Build tool's **Select**, it pastes objects you copied (GM)",
          "**Ctrl+C** in the Build tool's **Select**: copy the selected objects (GM)"
        ]
      },
      {
        "title": "Fog of war (GM)",
        "steps": [],
        "notes": [
          "**[** and **]** with the fog brush: make the brush half a square smaller or bigger, or two squares with **Shift** held (GM)",
          "**Enter** or a right-click while drawing a fog polygon: close it, same as clicking the first point (GM)",
          "**Backspace** while drawing a fog polygon: remove the last corner (GM)",
          "**Escape** while drawing a fog polygon: cancel it (GM)"
        ]
      },
      {
        "title": "Building a map (GM)",
        "steps": [],
        "notes": [
          "**[** and **]** with the brush in **Building** or **Terrain**: make the brush a square smaller or bigger (GM)",
          "**[** and **]** with **Objects**: turn the next object 15° (**Shift**: 5°); in **Select**, the selected objects (GM)",
          "**Mouse wheel** with **Objects**: turn the next object 15°; **Z**+wheel 5°; **Alt**+wheel: bigger or smaller. In **Select**, the same for the selected objects (GM)",
          "**Right-click** with **Objects**: turn the next object 90°; in **Select**, the selected objects (or the one under the pointer); with **Walls**, finish the walls you're placing corner by corner (GM)",
          "**X**: **Select**, and back (GM)",
          "In **Select**: **Delete** removes, **Ctrl+D** duplicates, **Ctrl+C** and **Ctrl+V** copy and paste, the arrow keys move (**Shift**: five squares; with **Snap to squares** unticked, a quarter square, **Shift**: a square), **Escape** deselects (GM)",
          "**Alt** while you drag or click: take away instead of adding (cut out a room, erase terrain, remove walls, doors or objects) (GM)",
          "**Enter** or a double-click: finish walls placed corner by corner; **Backspace** takes the last corner back (GM)",
          "**Escape** while dragging or placing corners: stop without changing anything (GM)",
          "**Ctrl+mouse wheel**: zoom, as in Dungeondraft"
        ]
      },
      {
        "title": "In boxes and windows",
        "steps": [],
        "notes": [
          "**Enter** in the note window: add the note",
          "**Shift+Enter** in the note window: start a new line",
          "**Enter** in a token's **Name** box: save the name",
          "**Escape** in a token's **Name** box: cancel the change",
          "**Escape**: close any open window. Clicking outside a window also closes it."
        ]
      }
    ]
  },
  {
    "id": "own-computer",
    "title": "Tabletop on your own computer",
    "audience": "gm",
    "only": "own-computer",
    "intro": "This table runs on a computer of your own, not on the internet. This chapter is about what that changes: starting and stopping it, letting the people in your house join, letting players anywhere join, Dungeon, keeping your rooms safe, and updates. The chapter after it is for when something goes wrong.",
    "parts": [
      {
        "title": "Start it and stop it",
        "steps": [
          "On Windows, open Tabletop from the Start menu or the desktop. On Linux, open it from your applications menu, or type `tabletop` in a terminal.",
          "A window opens and shows the address to use: `http://localhost:5230` unless you chose another port. Your browser opens there by itself.",
          "In the **GM sign in** box, type the password you chose the first time you started it.",
          "To stop it, close that window, or click in it and press Ctrl+C."
        ],
        "notes": [
          "That window is the table. While it's open, the table is running. Once it's closed nobody can reach the table, and nothing is lost: everything is saved as it happens.",
          "The window also shows Dungeon's address, the address for other devices if you've let them in, where your rooms are kept, and whether a newer version is out.",
          "You're reading this at {here}, which is this computer's own name for the table."
        ]
      },
      {
        "title": "Let the people in your house join",
        "steps": [
          "The first time you start Tabletop it asks \"Who can join your table?\". Type `2` and press Enter.",
          "To answer again later, start it with `--setup`. On Windows, open its folder and run `Tabletop.cmd --setup`. On Linux, run `tabletop --setup`. It asks you to choose the GM password again, then asks the same question.",
          "The window now shows a second address, like `http://192.168.1.20:5230`. Players on the same Wi-Fi or network open that address, or a room's invite link.",
          "If your computer's firewall asks about \"workerd\", allow it. That's the program that runs the table."
        ],
        "notes": [
          "Invite links you copy on this computer with **Copy invite link** use that second address, so they open on the players' devices.",
          "Inside your house it's plain HTTP: only as private as your network is. Nobody outside your network can reach the table.",
          "Voice chat works only on the computer running Tabletop. A browser gives a page the microphone only over HTTPS, or on the computer itself.",
          "Players outside the house can't join this way: see \"Let players anywhere join\"."
        ]
      },
      {
        "title": "Let players anywhere join",
        "steps": [
          "Start Tabletop with `--setup`. On Windows, open its folder and run `Tabletop.cmd --setup`. On Linux, run `tabletop --setup`.",
          "Choose the GM password. For this it has to be at least 12 characters, because anyone who has the link can try to guess it.",
          "At \"Who can join your table?\", type `3` and press Enter.",
          "It asks whether you have a web address of your own for it. Type `n` and press Enter.",
          "The window now shows a link that starts with `https://` and ends with `trycloudflare.com`. Send it to your players, or copy a room's link with **Copy invite link**."
        ],
        "notes": [
          "The link works while the window is open. Closing the window closes the way in.",
          "On some days Cloudflare takes a few minutes to make a new link work. The window then says it isn't shared yet, and keeps trying for a quarter of an hour: leave it open, and the link shows there when it works.",
          "The link is new every time you start Tabletop. Send your players the new one each session.",
          "A player's browser remembers who they are for one address. At a new link every player joins as a new person: they type their name again, and their tokens and characters aren't theirs until you hand them back.",
          "So this link suits a one-night game, or trying it out. For a campaign, see \"Keep the same link every time\".",
          "The link is made by Cloudflare, a company that carries web traffic. They offer this kind of link free for testing and don't promise it stays up. Tabletop carries their program, cloudflared, and runs it while the window is open.",
          "Players on the link can use voice chat: the link is HTTPS.",
          "Anyone who has the link can reach your sign-in page, and any room they know the link of. Your GM password keeps the rest.",
          "Dungeon and **From Dungeon** work only on the computer running Tabletop.",
          "People in your house use the same link. A table is shared one way at a time: with the house, or over the internet."
        ]
      },
      {
        "title": "Keep the same link every time",
        "steps": [
          "You need a domain name that's on Cloudflare, and a tunnel made in your Cloudflare account that sends your address to `http://localhost:5230`. Cloudflare's own guide to tunnels says how.",
          "Copy the tunnel's token from Cloudflare's page for it. It's one long run of letters and numbers.",
          "Start Tabletop with `--setup`, choose the GM password, and type `3` at \"Who can join your table?\".",
          "When it asks whether you have a web address of your own, type `y` and press Enter.",
          "Type your address, like `https://table.example.com`, then paste the token.",
          "The window shows your address once the address has answered. It's the same every time you start Tabletop."
        ],
        "notes": [
          "With an address that stays, players keep who they are from one session to the next, and old invite links keep working.",
          "Tabletop keeps the token in `settings.json`, beside the GM password, in the folder your rooms are in. Anyone who can read that file can run your tunnel.",
          "If you use another port, the tunnel has to send your address to that port.",
          "To go back to a link made each time, start it with `--setup` again and type `n` at the question about an address of your own."
        ]
      },
      {
        "title": "Dungeon, the map maker",
        "steps": [
          "Sign in as the GM. On **Your rooms**, click **Dungeon**. It opens in a tab of its own.",
          "Draw a map. It's saved by itself, on this computer.",
          "In a room, open **Scenes**, click **New scene**, then **From Dungeon**, and pick the map."
        ],
        "notes": [
          "Dungeon has a guide of its own, behind its Guide button. Where that guide says your maps are kept online, here it means on this computer, in the same folder as your rooms.",
          "Dungeon is at the port after Tabletop's: 5231 beside 5230. The window shows its address.",
          "Only the GM can open Dungeon. Anyone else is sent to this table to sign in."
        ]
      },
      {
        "title": "Where your rooms are kept, and keeping a copy",
        "steps": [
          "Stop Tabletop.",
          "Copy the whole data folder somewhere safe. On Windows it's `%LOCALAPPDATA%\\Tabletop`: paste that into File Explorer's address bar. On Linux it's `~/.local/share/tabletop`.",
          "To put a copy back, stop Tabletop and copy the folder back to the same place."
        ],
        "notes": [
          "Everything is in that folder: your rooms, pictures and maps, Dungeon's maps, your campaign notes, and `settings.json`, which holds the GM password.",
          "For one room, **Room settings** has **Download backup** and **Restore…**: one file to keep, or to bring into another Tabletop.",
          "**Backups** on your start page can send a copy to Google Drive as well. Here it runs by itself only if Tabletop is running at that time of night, so click **Back up now** when you want one.",
          "Removing Tabletop from the computer leaves the data folder alone."
        ]
      },
      {
        "title": "Get a newer version",
        "steps": [
          "Start Tabletop. If a newer version is out, the window says so, with what's new in it.",
          "Type `u` in that window and press Enter.",
          "Wait about a minute. It fetches the new version, checks it, installs it, and starts again in the same window.",
          "Reload any Tabletop pages you have open."
        ],
        "notes": [
          "Your rooms and settings stay as they were.",
          "It only installs a version signed by whoever made your copy. Anything else is ignored.",
          "When it starts, it asks the update address one question and sends nothing about you or your table. To stop it asking, add `\"updates\": \"off\"` to `settings.json` in the data folder.",
          "To look for a newer version and install it in one go, start it with `--update`.",
          "You can always do it by hand: close Tabletop, then run a newer installer. It replaces the program and keeps your rooms."
        ]
      },
      {
        "title": "Change the GM password, the port, or who may join",
        "steps": [
          "For the password, or who may join: start it with `--setup` and answer the questions.",
          "For the port: stop Tabletop, open `settings.json` in the data folder, change the number after `\"port\"`, save, and start it again."
        ],
        "notes": [
          "Changing the password signs every browser out.",
          "Dungeon takes the port after Tabletop's. To give it another, add `\"dungeonPort\": 5241` to `settings.json`.",
          "`settings.json` is plain text. Keep its commas and quote marks as they are, or Tabletop will say it can't read the file."
        ]
      }
    ]
  },
  {
    "id": "own-computer-problems",
    "title": "On your own computer: when something goes wrong",
    "audience": "gm",
    "only": "own-computer",
    "intro": "Fixes you can do yourself, on the computer that runs Tabletop. Start with Tabletop's own window: when something fails, it says what and usually how to fix it.",
    "parts": [
      {
        "title": "The window closes, or says a port is taken",
        "steps": [
          "Read the last lines in the window. On Windows it stays open after a failure so you can.",
          "If it says a port is taken, Tabletop is probably running already. Look for its other window and use that one.",
          "If another program has the port, start Tabletop on a different one: `Tabletop.cmd --port 5240` on Windows, `tabletop --port 5240` on Linux."
        ],
        "notes": [
          "\"Port 5231 is taken, and Dungeon would be there\" is about Dungeon's port. Give it another: add `--dungeon-port 5241`.",
          "To keep a new port for good, change it in `settings.json`: see \"Change the GM password, the port, or who may join\"."
        ]
      },
      {
        "title": "The browser can't open the table",
        "steps": [
          "Check Tabletop's window is still open. If it isn't, start Tabletop again.",
          "Use the address the window shows, starting `http://` and not `https://`.",
          "If the browser changes it to `https://` by itself, turn off its HTTPS-only setting for this address."
        ],
        "notes": [
          "If the page opens but looks old or broken after an update, reload it."
        ]
      },
      {
        "title": "Other devices in the house can't open it",
        "steps": [
          "Look in Tabletop's window for the address for other devices. If there isn't one, the table isn't shared: see \"Let the people in your house join\".",
          "On the other device, type that address exactly, with `http://` at the start and the port, like `:5230`, at the end.",
          "Check both devices are on the same network: the same Wi-Fi, not a guest network, and no VPN on either.",
          "Allow \"workerd\" through this computer's firewall. On Windows: Settings › Privacy & security › Windows Security › Firewall & network protection › Allow an app through firewall."
        ],
        "notes": [
          "If the window lists more than one address, try each in turn. A computer on both Wi-Fi and a cable has one for each.",
          "The address can change when the computer or the router restarts. The window always shows the current one. Invite links copied before the change stop working: copy them again.",
          "Some routers keep Wi-Fi devices from seeing each other. Look for \"client isolation\" or \"AP isolation\" in the router's settings and turn it off."
        ]
      },
      {
        "title": "An invite link starts with localhost",
        "steps": [
          "That link opens on this computer only. Share the table with your home network, or over the internet: see \"Let the people in your house join\" and \"Let players anywhere join\".",
          "Copy the link again with **Copy invite link**. It now starts with the address other devices use."
        ],
        "notes": [
          "While the table isn't shared, **Room settings** says so under **Invite link**."
        ]
      },
      {
        "title": "The window says NOT shared over the internet",
        "steps": [
          "The table is running, for this computer only. The line after \"NOT shared over the internet\" says why.",
          "If it says the GM password is too short: start Tabletop with `--setup` and choose one of at least 12 characters.",
          "If it says the tunnel didn't start, or didn't give an address in time: check this computer is online, close the window, and start Tabletop again.",
          "If it says the link didn't answer as this table: close the window and start Tabletop again. A new link is made.",
          "If it says the link still hadn't started answering after a quarter of an hour: Cloudflare was slow to make new links work. Start Tabletop again later. A web address of your own doesn't have this wait.",
          "If it says Cloudflare isn't giving this computer a new link just now: Tabletop was started too many times in a short while. Wait an hour or so, then start it again.",
          "If it says your address didn't answer as this table: in Cloudflare, check the tunnel's address is the one you typed, and that it sends visitors to `http://localhost:5230`, or to your port if you changed it.",
          "If it says the tunnel program isn't in this copy: run the newest installer. It keeps your rooms."
        ],
        "notes": [
          "If the tunnel stops while you play, Tabletop starts it again by itself, a few times. If it can't, the window says the tunnel keeps stopping: start Tabletop again.",
          "A network that blocks Cloudflare's tunnels, as some offices and schools do, can't be shared from."
        ]
      },
      {
        "title": "A player's link has stopped working",
        "steps": [
          "Check Tabletop's window is still open. The link only works while it is.",
          "Look in the window for a line saying the link has changed. If the tunnel had to start again, the link is a new one: send it to your players.",
          "If you started Tabletop again since you sent the link, the link is new. Copy it from the window, or copy the room's link again with **Copy invite link**."
        ],
        "notes": [
          "A player who opens the new link joins as a new person. See \"Let players anywhere join\".",
          "With an address of your own the link never changes: see \"Keep the same link every time\"."
        ]
      },
      {
        "title": "Voice chat doesn't work on a player's device",
        "steps": [
          "On a device that joined by your home-network address it can't: their browser won't give the microphone to a page on plain HTTP.",
          "Use voice chat on the computer running Tabletop, or another app for talking."
        ],
        "notes": [
          "On the computer running Tabletop it works as usual: click **Join voice**.",
          "Players who joined by a link over the internet can use voice chat: that link is HTTPS. See \"Let players anywhere join\"."
        ]
      },
      {
        "title": "There's no Dungeon button, or Dungeon won't open",
        "steps": [
          "Sign in as the GM first. The **Dungeon** button is on **Your rooms**.",
          "Check Tabletop's window has a line for Dungeon. If it doesn't, your copy came without it: run the newest installer.",
          "If nothing opens when you click it, your browser blocked the new tab. Allow pop-ups for this address, or open Dungeon's address from the window."
        ],
        "notes": [
          "If Dungeon says it couldn't check your sign-in, go back to Tabletop's start page, sign in, and click **Dungeon** again."
        ]
      },
      {
        "title": "You've forgotten the GM password",
        "steps": [
          "Stop Tabletop.",
          "Start it with `--setup`: `Tabletop.cmd --setup` in its folder on Windows, `tabletop --setup` on Linux.",
          "Choose a new password. Your rooms are untouched."
        ],
        "notes": [
          "Anyone who can use this computer can do this, so the table is as safe as the computer is.",
          "After 10 wrong passwords, sign-in pauses for 15 minutes. Choosing a new password with `--setup` doesn't wait for that."
        ]
      },
      {
        "title": "An update didn't install",
        "steps": [
          "The window says so and carries on with the version you have. Type `u` and press Enter to try again.",
          "If it fails again, close Tabletop, download the newest installer, and run it yourself."
        ],
        "notes": [
          "\"The update feed isn't signed by the key this copy was built with\" means what it found isn't from whoever made your copy, so it left it alone. Get the installer from them directly.",
          "On Windows the reason is in `Tabletop-setup.log` in your temporary folder: type `%TEMP%` into File Explorer's address bar.",
          "A virus scanner can hold the new files for a moment. Wait a minute and try again."
        ]
      },
      {
        "title": "Windows warns about the installer",
        "steps": [
          "The installer isn't signed, so Windows shows \"Windows protected your PC\".",
          "If you got it from someone you trust, click \"More info\", then \"Run anyway\"."
        ],
        "notes": [
          "It installs in your own folder and never asks for an administrator. If something asks for one, it isn't Tabletop's installer."
        ]
      },
      {
        "title": "Linux: it won't install, or the command isn't found",
        "steps": [
          "Run the installer as yourself, without sudo: `sh` followed by the file's name.",
          "If it says the runtime doesn't run on this system, the Linux is too old. It needs a 64-bit Intel or AMD computer and a Linux from 2022 or later, such as Ubuntu 22.04.",
          "If `tabletop` isn't found, run `~/.local/lib/tabletop/tabletop`, or add `~/.local/bin` to your PATH."
        ],
        "notes": [
          "To remove it, run `~/.local/lib/tabletop/uninstall.sh`. Your rooms stay in `~/.local/share/tabletop`."
        ]
      },
      {
        "title": "Start again with an empty table",
        "steps": [
          "Stop Tabletop.",
          "Rename the data folder, to `Tabletop-old` say. Don't delete it.",
          "Start Tabletop. It makes a new, empty folder and asks you to choose a password."
        ],
        "notes": [
          "Your old rooms are still in the renamed folder. To go back to them, stop Tabletop and swap the folders' names."
        ]
      },
      {
        "title": "Asking someone for help",
        "steps": [
          "Copy what Tabletop's window says, from the line \"Tabletop … is running on this computer\" down. The first line has your version.",
          "Say what you did, what you expected, and what happened instead."
        ],
        "notes": [
          "Don't send `settings.json`: the GM password is in it.",
          "To copy from the window on Windows, drag over the text and press Enter."
        ]
      }
    ]
  },
  {
    "id": "troubleshooting",
    "title": "Troubleshooting",
    "audience": "everyone",
    "intro": "Quick fixes for the problems people run into most often.",
    "parts": [
      {
        "title": "Voice chat: Tabletop can't use your microphone",
        "steps": [
          "Reload the page, click **Join voice**, and allow the microphone when your browser asks.",
          "If it doesn't ask, click the icon at the left of the address bar, set the microphone to allow for this site, reload, and click **Join voice** again.",
          "Check your computer lets the browser use the microphone: on Windows, Settings › Privacy & security › Microphone; on a Mac, System Settings › Privacy & Security › Microphone; on Ubuntu, Settings › Privacy › Microphone."
        ],
        "notes": [
          "On Ubuntu, Firefox and Chromium usually come from the Snap Store, and a snap needs permission to record sound. In a terminal, run `sudo snap connect firefox:audio-record` (or `chromium:audio-record`), then close the browser completely and open it again. It does no harm if it's already allowed.",
          "To check the microphone itself works, speak and watch its level move in your computer's sound settings (on Ubuntu, Settings › Sound › Input)."
        ]
      },
      {
        "title": "Voice chat: you can't hear someone, or they can't hear you",
        "steps": [
          "Check you're both in voice chat: both names are in the list under **Voice chat**.",
          "If their name has a crossed-out microphone, they're muted, or not holding their push-to-talk key.",
          "If it says **can't connect** beside their name, wait a moment: it keeps trying by itself. If it's still there after a minute, both of you click **Leave**, then **Join voice** again.",
          "If a message says your browser is holding back voice chat's sound, click it, or anywhere on the page."
        ],
        "notes": [
          "Check the slider beside their name, and your device's volume.",
          "In Brave, if you still hear nobody: click the icon at the left of the address bar, open **Site settings**, and allow **Sound** and **Autoplay** for this site, then reload.",
          "Calls go straight from browser to browser where they can, and through a relay where a network won't let them. A network that blocks even the relay (some workplaces) can't connect: try another, such as home Wi-Fi."
        ]
      },
      {
        "title": "The GM can't sign in",
        "steps": [
          "Read the message under the sign-in buttons and look it up in \"What the sign-in messages mean\".",
          "If it says the Google account isn't one of this table's GMs, click **Sign in with Google** again and choose the account the GM uses.",
          "If it says the sign-in took too long, click **Sign in with Google** again and finish within 10 minutes, without starting another sign-in in this browser meanwhile.",
          "If there's no **Sign in with Google** button, use the GM password, or ask whoever runs the table to finish setting up sign-in."
        ],
        "notes": [
          "\"Too many wrong passwords. Try again in 15 minutes.\" means password sign-in is paused for your connection. Wait it out, or use **Sign in with Google** if it's set up.",
          "If the start page says \"Couldn't reach the server. Check your connection.\", check your internet, then click **Try again**.",
          "A page from Google during sign-in, such as a warning that it hasn't verified the app, isn't a Tabletop error. Follow Google's prompts to carry on."
        ]
      },
      {
        "title": "I'm the GM, but the room treats me as a player",
        "steps": [
          "Go to {here} in the same browser.",
          "Sign in.",
          "Open the room again from **Your rooms**."
        ],
        "notes": [
          "Whether you're the GM is decided when the room opens, by whether that browser is signed in. On a new device or a different browser, sign in there first.",
          "Signs that you're in as a player: no **Scenes** or **Room settings** buttons, no **Fog of war** tool, and the logo instead of the house button at the top left."
        ]
      },
      {
        "title": "The room link doesn't work",
        "steps": [
          "If you see **That room link isn't complete**, the link was cut short. A room link ends in a 12-character code.",
          "Copy the whole link again, or ask the GM to send it again.",
          "Once you have the whole link, you can also click **Go to the start page** and paste it into the **Join a game** box."
        ],
        "notes": [
          "Pasting the cut-short link on the start page won't help: **Join** stays greyed out until what you pasted contains a whole room link or code.",
          "Copy and paste links rather than typing them. The code mixes capital and small letters, and the difference matters.",
          "**Nothing here** (\"That page doesn't exist.\") means the address isn't a Tabletop page at all. Check the start of the link."
        ]
      },
      {
        "title": "\"Room not found\" or \"This room was deleted\"",
        "steps": [
          "If you see **Room not found**, check the link with your GM.",
          "Ask the GM for the link again. The room may have been deleted.",
          "Click **Go to the start page** to leave the message."
        ],
        "notes": [
          "**This room was deleted** means the GM deleted the room and everything in it. It's gone for good.",
          "If an image upload fails with \"This room doesn't exist.\", the room has been deleted too."
        ]
      },
      {
        "title": "Lost connection",
        "steps": [
          "Wait while \"Connection lost. Reconnecting…\" is showing. It reconnects by itself.",
          "Check your Wi-Fi or mobile data if it doesn't clear.",
          "Reload the page if it still won't reconnect."
        ],
        "notes": [
          "Changes you made while disconnected are sent once the connection is back, as long as you haven't reloaded.",
          "On a phone, switching back to the browser makes it try again straight away."
        ]
      },
      {
        "title": "The map doesn't appear",
        "steps": [
          "If the board says **Loading map…**, wait: a big map on a slow connection can take a little while. Tokens, the grid and fog are there meanwhile.",
          "If it says \"Couldn't load the map, trying again…\", it's already trying again by itself. Check your Wi-Fi or mobile data.",
          "If it says \"Couldn't load the map. Check the connection, then try again.\", it has stopped trying. Check the connection, then click **Try again**.",
          "If it still won't load, reload the page."
        ],
        "notes": [
          "If the map never loads for anyone, its picture may have been deleted from **Tokens & images**. GM: pick a map for the scene again in the scene editor.",
          "No message and no map: the scene doesn't have a map (a blank grid, or a map you build).",
          "**Making the season…** in a corner isn't a problem: the map is there, and its seasonal look follows in a moment. If seasons are slow on a device, see \"If maps are slow to appear on a device\" in **Seasons: snow, autumn leaves, blossom and drought**."
        ]
      },
      {
        "title": "A player can't see something the GM can",
        "steps": [
          "GM: select the token, drawing or note and look at the eye button in the selection bar.",
          "If it says **Hidden from players (H)**, click it (or press H) so it says **Visible to players (H)**.",
          "Look for \"Only you can see this scene.\" in the top bar (just a crossed-out eye beside **Show to players**, on a narrower window; a banner near the bottom of the map, on a phone). If it's there, you're previewing a scene the players can't see.",
          "Click **Show to players** to bring everyone to this scene, or **Back to live scene** to see theirs.",
          "For fog, pick **Fog of war** and click **Player view** to see the fog exactly as players do."
        ],
        "notes": [
          "For a drawing or note, the eye button says **Only you can see this (H)** while it's hidden.",
          "Hidden tokens, drawings and notes look faded to the GM. Players' browsers never receive them at all.",
          "The GM sees fog dimmed, so the map shows through it. Players see it solid and can't select anything under it.",
          "While **Player view** is on, hidden tokens and GM-only drawings and notes disappear from your map as well, so you see exactly what players see. **Player view** turns off when you pick another tool.",
          "Initiative entries for hidden tokens aren't shown to players. When it's that token's turn, players see \"It's the turn of someone you can't see.\"",
          "A GM roll with **Hidden** ticked is seen only by the GM. A player's roll with **To GM** ticked is seen only by that player and the GM.",
          "Players never get the **Scenes** or **Room settings** panels, or the **Fog of war** and **Build the map** tools."
        ]
      },
      {
        "title": "\"Tabletop has been updated. Reload this page to get the new version.\"",
        "steps": [
          "Click **Update: Reload** in the top bar (just **Reload**, or its round-arrow icon, on a narrower window), or reload the page yourself (F5, or Cmd+R on a Mac)."
        ],
        "notes": [
          "It shows on a page that was already open when Tabletop was updated. That page is still running the old version: it doesn't have the new tools, and it can't show everything on a newer map (a built map, say) until it's reloaded.",
          "On such a page, the parts that load only when first opened may not load any more: the **Monsters** and **NPCs** tabs and reading Dungeondraft files. They say \"Tabletop has been updated. Reload this page to …\" instead (to use the monsters, to read Dungeondraft files, and so on). Reload the page, as above.",
          "A table display reloads itself when Tabletop is updated. A display opened before this reload notice existed can't, and can't show messages either, so the GM is told instead: \"A table display is running an older version of Tabletop. Reload the display's page.\" Reload the page on the display's screen.",
          "If a GM tool you've read about isn't in your toolbar (the hammer for **Build the map**, say), reload first. If it's still missing, check you're signed in as the GM: see \"I'm the GM, but the room treats me as a player\"."
        ]
      },
      {
        "title": "This table runs on your own computer",
        "only": "own-computer",
        "steps": [
          "For problems with the program itself (it won't start, other devices can't open it, a forgotten password, an update that didn't install), see **On your own computer: when something goes wrong**."
        ],
        "notes": []
      }
    ]
  }
];
