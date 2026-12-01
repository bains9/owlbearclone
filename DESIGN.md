---
name: Tabletop
description: A private virtual tabletop for one group's campaign, dark and quiet round a bright map.
colors:
  slate-room: "#121419"
  slate-well: "#0d0f13"
  slate-panel: "#1a1d24"
  slate-raised: "#22262f"
  slate-hover: "#2a2f3a"
  slate-line: "#2f3441"
  chalk: "#e7e9ee"
  ash: "#98a0ad"
  signal-cyan: "#4fd1ff"
  signal-cyan-deep: "#1fb4ea"
  signal-ink: "#06222d"
  alarm-red: "#ff6464"
  go-green: "#5bd88f"
  caution-amber: "#f3a712"
  player-ember: "#e4572e"
  player-marigold: "#f3a712"
  player-lemon: "#e8d33f"
  player-moss: "#5bba6f"
  player-teal: "#29bf9b"
  player-sky: "#4f9dde"
  player-iris: "#6c63ff"
  player-violet: "#b45fd6"
  player-rose: "#e45fa5"
  player-pewter: "#9aa3ad"
typography:
  headline:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "22px"
    fontWeight: 700
    lineHeight: 1.2
  title:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "16px"
    fontWeight: 600
    lineHeight: 1.2
  body:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.45
  body-small:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "13px"
    fontWeight: 400
    lineHeight: 1.45
  label:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "12px"
    fontWeight: 600
    lineHeight: 1.2
    letterSpacing: "0.06em"
  guide-body:
    fontFamily: "Inter, system-ui, -apple-system, Segoe UI, Roboto, sans-serif"
    fontSize: "14px"
    fontWeight: 400
    lineHeight: 1.6
rounded:
  sm: "6px"
  md: "8px"
  lg: "10px"
  bar: "12px"
  card: "14px"
  pill: "999px"
spacing:
  xs: "4px"
  sm: "8px"
  md: "14px"
  lg: "18px"
components:
  button:
    backgroundColor: "{colors.slate-raised}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
    padding: "7px 14px"
  button-hover:
    backgroundColor: "{colors.slate-hover}"
  button-primary:
    backgroundColor: "{colors.signal-cyan}"
    textColor: "{colors.signal-ink}"
    rounded: "{rounded.md}"
    padding: "7px 14px"
  button-primary-hover:
    backgroundColor: "{colors.signal-cyan-deep}"
  button-danger:
    textColor: "{colors.alarm-red}"
    rounded: "{rounded.md}"
    padding: "7px 14px"
  button-small:
    rounded: "{rounded.md}"
    padding: "5px 10px"
  icon-button:
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
    size: "34px"
  tool-button:
    textColor: "{colors.chalk}"
    rounded: "9px"
    size: "40px"
  tool-button-active:
    backgroundColor: "{colors.signal-cyan}"
    textColor: "{colors.signal-ink}"
  segmented-active:
    backgroundColor: "{colors.signal-cyan}"
    textColor: "{colors.signal-ink}"
    rounded: "{rounded.sm}"
    height: "28px"
  input:
    backgroundColor: "{colors.slate-well}"
    textColor: "{colors.chalk}"
    rounded: "{rounded.md}"
    padding: "7px 10px"
  card:
    backgroundColor: "{colors.slate-panel}"
    rounded: "{rounded.card}"
    padding: "18px"
  chip:
    backgroundColor: "{colors.slate-raised}"
    rounded: "{rounded.pill}"
    padding: "3px 8px"
  side-panel:
    backgroundColor: "{colors.slate-panel}"
    width: "340px"
  top-bar:
    backgroundColor: "{colors.slate-panel}"
    height: "48px"
  die-button:
    backgroundColor: "{colors.slate-raised}"
    rounded: "{rounded.md}"
    height: "32px"
---

# Design System: Tabletop

## Overview

**Creative North Star: "The GM's Screen"**

Tabletop is the screen a GM runs the game from: a dark, quiet console whose one bright thing is the map. Everything that isn't the map is slate, drawn back so the battle map, the tokens and the dice carry the colour. Controls are dense and close to hand, because the GM works them mid-session with players waiting; nothing decorates, and nothing moves unless the game moved it.

The interface sits in two layers. The frame (a 48 px top bar and a 340 px side panel) is solid slate and holds the room's panels. Over the map float translucent slate bars with rounded corners and a deep shadow: the tools rail on the left, a tool's options along the top, the selection bar along the bottom, the zoom bar bottom right, and a character's or monster's card above it. One cyan signal marks what is on: the tool in hand, the open panel, the primary action.

The dice are the one place with flair. Each set has its own painted look (gradients, an edge colour, an ink, sometimes a glow or a sheen), so a roll in the chat reads as dice, not numbers. That flair is kept to the dice and to tokens; it never spreads into the frame.

There is no light theme. The room is dark by design, so a bright map stands out on a laptop, an iPad and a TV across a room.

**Key Characteristics:**
- Slate frame, bright map, one cyan signal.
- Floating translucent bars over the map, each a rounded slate tile with a deep shadow.
- Icon-first controls with a full name in every `title` and `aria-label`; short labels under the icons on touch screens where they exist (the selection bar).
- Small, dense type (12 to 14 px) for a working surface; uppercase micro-labels for section heads.
- Painted dice and coloured player identities are the only saturated colour beyond the signal.

## Colors

A cool slate ramp with one cyan signal, three status colours, and ten player colours that belong to people, not to the interface.

### Primary
- **Signal Cyan** (signal-cyan): the active tool, the open panel's button, the primary button, focus borders on fields, links, checkboxes and sliders. Its dark text partner is **Signal Ink** (signal-ink) wherever cyan is filled. **Signal Cyan Deep** (signal-cyan-deep) is its hover.

### Neutral
- **Slate Room** (slate-room): the page and the space around the map.
- **Slate Well** (slate-well): inside fields, segmented controls and other sunken wells.
- **Slate Panel** (slate-panel): the top bar, the side panel, cards, dialogs; at 94 to 97% opacity, every floating bar over the map.
- **Slate Raised** (slate-raised): buttons, chips, dice buttons.
- **Slate Hover** (slate-hover): hover on buttons and icon buttons.
- **Slate Line** (slate-line): every 1 px border and divider.
- **Chalk** (chalk): text.
- **Ash** (ash): secondary text, hints, field labels, section heads.

### Status
- **Alarm Red** (alarm-red): delete, errors, the unread badge, damage.
- **Go Green** (go-green): success, "Players see this", HP bars.
- **Caution Amber** (caution-amber): warnings and the preview banner ("Only you can see this scene"), set on a dark amber ground with an amber border.

### Player colours
Ten colours a player picks when they join (player-ember through player-pewter). They mark that person everywhere: their dot, their name in chat, their pointer. Five of them, with white, are also the token status rings, and the draw tool's colours are drawn from the same set.

### Named Rules
**The One Signal Rule.** Cyan means "on" or "do this". It never decorates, and it never marks a player.

**The Map Is the Light Rule.** Nothing in the frame is brighter or more saturated than the map. New surfaces use the slate ramp; colour comes from the map, the tokens and the dice.

## Typography

**Body Font:** Inter, falling back to the device's own interface font (Segoe UI on Windows, San Francisco on Apple devices). No web font is loaded, so on most devices the fallback is what shows.
**Label/Mono Font:** ui-monospace, only for codes and keys.

**Character:** One plain sans at small working sizes, weight doing the work of hierarchy: 600 and 700 for names and titles, 400 for everything else.

### Hierarchy
- **Headline** (700, 22 px, 1.2): page titles on the start page and the guide's title.
- **Title** (600, 16 px, 1.2): panel titles, card titles, dialog titles.
- **Body** (400, 14 px, 1.45): the default for the app.
- **Body small** (400, 13 px): controls, dice buttons, panel contents; 12 px for hints and field labels.
- **Label** (600, 12 px, uppercase, 0.06 em tracking, Ash): section heads inside panels ("WHAT PLAYERS CAN DO", "PLACES").
- **Guide body** (400, 14 px, 1.6, a column of at most 780 px): the guide.

### Named Rules
**The Working Size Rule.** The app's text lives between 12 and 16 px. Bigger type is for the start page, the guide and the roll totals in chat, where a number has to be read at a glance.

## Layout

- **The room:** a 48 px top bar (room and scene name on the left; people, season, the More menu and the panel buttons on the right), then the map filling the rest, and a 340 px side panel on the right when a panel is open.
- **Over the map:** the tools rail top left (40 px tools in a column, 10 px from the edges), a tool's options in a bar beside it along the top, the selection bar centred along the bottom, the zoom bar bottom right, the character or monster card above the zoom bar, toasts and roll results bottom left. Each bar measures itself so the others keep clear (`layoutCheck.ts`).
- **Narrow screens** (760 px and below): the side panel covers the map instead of sitting beside it, the zoom bar stands up the right side, the selection bar and cards stack, and some top-bar buttons hide.
- **Start pages:** one centred column, 440 px (620 px for the GM's rooms), of cards.
- **Spacing:** a tight 4 / 8 / 14 / 18 px rhythm; panels pad 10 to 14 px, cards 18 px.

## Elevation & Depth

Two levels. The frame is flat and divided by 1 px Slate Line borders. Everything floating over the map is lifted with one deep shadow and a slightly translucent slate, so the map reads as the surface underneath. Dialogs sit over a 55% black scrim.

### Shadow Vocabulary
- **Float** (`box-shadow: 0 10px 30px rgba(0, 0, 0, 0.45)`): floating bars, cards over the map, menus, toasts, dialogs.

### Named Rules
**The Flat Frame Rule.** The top bar and side panel never cast shadows; only what floats over the map does.

## Shapes

Gently rounded everywhere, larger for larger things: 6 px for segment buttons, 8 px for buttons and fields, 9 to 12 px for tools and floating bars, 14 px for cards and dialogs, full pills for chips and badges. Swatches and player dots are circles. Dice in chat keep their real silhouettes (a d4's triangle, a d10's kite, a d20's gem).

## Components

### Buttons
- **Shape:** gently rounded (8 px), 1 px Slate Line border, 500 weight.
- **Default:** Slate Raised with Chalk text, 7 px by 14 px; Slate Hover on hover.
- **Primary:** Signal Cyan filled with Signal Ink text, 600 weight; Signal Cyan Deep on hover. Disabled buttons drop to 45% opacity.
- **Danger:** transparent with an Alarm Red border and text; a faint red wash on hover.
- **Small:** 5 px by 10 px, 13 px text.

### Icon buttons and tools
- **Icon button:** 34 px square, transparent, Chalk icon (Lucide, 18 px); Slate Hover on hover; when on, a 16% cyan wash with a cyan icon. Used in the top bar, panel heads and rows.
- **Tool:** 40 px square, 9 px corners, in the tools rail; the tool in hand is filled cyan.
- **Touch labels:** on touch screens the selection bar's icon buttons show a 10 px word under the icon (Turn, Flip, Snap, Lock…).

### Segmented controls
A Slate Well track with 2 px padding; 28 px segments; the chosen one filled cyan with ink text.

### Cards and containers
- **Card:** Slate Panel, 1 px Slate Line border, 14 px corners, 18 px padding (start pages, Contents in the guide).
- **Side panel:** 340 px, Slate Panel, a head with the panel's title and a close button, then a scrolling body.
- **Floating bar:** Slate Panel at 94 to 96%, 1 px border, 12 px corners, the Float shadow.
- **Character card:** a floating card (up to 340 px): name, who plays them and their summary; an HP bar with numbers; AC, initiative and spell points; Adv and Dis for the next roll; each attack's to-hit and damage as small buttons; spells as chips with their cost.

### Inputs / Fields
- **Style:** Slate Well, 1 px Slate Line border, 8 px corners, 7 px by 10 px.
- **Focus:** the border turns Signal Cyan; there is no outline ring on fields.
- **Labels:** above the field, 12 px Ash.

### Chips
Slate Raised pills, 12 px text, for spells, tags and who's in the room.

### Dialogs
Slate Panel, 14 px corners, the Float shadow, over a 55% black scrim; title top left with a close button, the main action bottom right.

### The dice
Each dice set paints its dice with its own variables (`--d-paint`, `--d-edge`, `--d-ink`, a glow, a sheen). A roll in the chat is a card with the total large and the dice drawn in their real shapes; a roll kept by advantage shows the kept pair and the other struck through. 3D dice tumble across the map when someone rolls.

## Do's and Don'ts

### Do:
- **Do** keep every new surface on the slate ramp, with Signal Cyan only for what is on or what to do next.
- **Do** float controls over the map in the floating-bar style (translucent Slate Panel, 12 px corners, Float shadow), and let them keep clear of each other.
- **Do** give every icon button a plain-words `title` and `aria-label`, and a visible word under it on touch screens.
- **Do** keep text between 12 and 16 px in the room; reserve big numbers for roll totals.
- **Do** keep colour that means a person (player colours) separate from colour that means state (cyan, red, green, amber).

### Don't:
- **Don't** add a light theme or a bright surface beside the map.
- **Don't** use cyan for decoration, for a player, or for anything that isn't on or the next action.
- **Don't** put shadows on the top bar or the side panel.
- **Don't** let the dice's painted effects (gradients, glows, sheens) spread to buttons or panels.
- **Don't** carry meaning by colour alone: every status ring, dice result and visibility state also has a word, an icon or a shape.
