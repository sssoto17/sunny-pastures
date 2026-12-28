---
name: Sunny Pastures
description: A cosy farm and bakery idle game, laid out like goods on a Sunday market stall.
colors:
  ground: "#dfe5d3"
  card: "#f7f2e7"
  inset: "#ebe3d1"
  edge: "#d9cfb9"
  ink: "#3a332b"
  muted: "#665b4d"
  accent: "#a3502f"
  accent-ink: "#8f4428"
  on-accent: "#ffffff"
  focus: "#2f5d8a"
  success: "#4f6b2e"
  warning: "#8a5a12"
  danger: "#a3322a"
  scene-grass: "#b3c294"
  scene-grass-2: "#9aac78"
  scene-grass-3: "#86985f"
  scene-soil: "#b8946c"
  scene-soil-2: "#987553"
  scene-wheat: "#d8b25a"
  scene-wall: "#ece2cc"
  scene-wall-2: "#d2c3a3"
  scene-roof: "#a8553a"
  scene-roof-2: "#8c4630"
  scene-gold: "#d9a93a"
typography:
  display:
    fontFamily: "Fredoka, Nunito, ui-rounded, system-ui, sans-serif"
    fontSize: "1.953125rem"
    fontWeight: 600
    lineHeight: 1.2
  headline:
    fontFamily: "Fredoka, Nunito, ui-rounded, system-ui, sans-serif"
    fontSize: "1.5625rem"
    fontWeight: 600
    lineHeight: 1.25
  title:
    fontFamily: "Fredoka, Nunito, ui-rounded, system-ui, sans-serif"
    fontSize: "1.25rem"
    fontWeight: 600
    lineHeight: 1.4
  body:
    fontFamily: "Nunito, ui-rounded, system-ui, sans-serif"
    fontSize: "1rem"
    fontWeight: 400
    lineHeight: 1.5
  label:
    fontFamily: "Nunito, ui-rounded, system-ui, sans-serif"
    fontSize: "0.875rem"
    fontWeight: 700
    lineHeight: 1.45
  caption:
    fontFamily: "Nunito, ui-rounded, system-ui, sans-serif"
    fontSize: "0.8rem"
    fontWeight: 600
    lineHeight: 1.5
rounded:
  sm: "0.5rem"
  md: "0.75rem"
  lg: "1rem"
  xl: "1.375rem"
spacing:
  base: "0.25rem"
  sm: "0.5rem"
  md: "1rem"
  lg: "1.5rem"
---

# Design System: Sunny Pastures

The tokens live in `apps/web/src/app/globals.css` (Tailwind CSS v4 `@theme`), which is the source of
truth; this file names their roles and records the decisions behind them (ADR-0010, section 6;
#610). The game's primitives are styled in #611 and the screens in #612.

## Overview

**Creative North Star: "The Sunday Market Stall"**

The farm is laid out like a market stall on a slow Sunday: linen cards on a sage-green ground, goods
set out beside whoever made them, waiting to be picked up. Nothing calls out or hurries the player.
Colour is earthy and sun-faded; the one warm voice is a softened barn red, kept for the thing to do
next. Type is rounded and friendly (Fredoka) over a sturdy, readable body (Nunito).

The map is the stall itself and fills the screen; the interface sits on top of it as a few soft,
raised cards that cast warm shadows. Motion is slow and quiet: a gentle bob on things at rest, a
soft pulse where something is ready, and both stop entirely for a player who asks for reduced
motion.

The palette comes from the Harvest linen direction chosen on 18 Nov and confirmed on 19 Nov (#127).
Success, warning, danger and accent-ink were added on 4 Dec so status text meets WCAG 2.2 AA on
every surface.

**Key Characteristics:**

- Linen cards on a sage ground; the farm leads, the interface follows.
- One warm accent (barn red) for the next action; everything else is earth and grain.
- Rounded type and soft, rounded pieces, like a board game's cards and tokens.
- Warm, soft shadows with a 1 px edge; no hard or coloured halos.
- Slow motion; the map's own motion plays for every player, the interface's rests under reduced
  motion.

## Colors

Sun-faded earth: sage, linen and grain, with a single softened barn-red accent.

### Primary

- **Barn Red** (`accent`): the next thing to do. Fills primary buttons, badges, the level token and
  progress, always with on-accent text. As a fill or border it clears 3:1 on every surface, but as
  text it is 4.39:1 on inset and ground, so it is never used as text.
- **Barn Red Ink** (`accent-ink`): the accent as text, for links and accent labels on any surface.
- **On Accent** (`on-accent`): text and icons on any accent or status fill.
- **Slate Blue** (`focus`): the keyboard focus ring and nothing else, so focus never looks like an
  action or a status.

### Secondary

- **Hedge Green** (`success`): done, collected, enough. Text on any surface, or a fill under
  on-accent text.
- **Honey Brown** (`warning`): running low, nearly full, needs attention soon.
- **Brick** (`danger`): can't be done or something failed. Rare in a calm game; the message always
  says what to do next.

### Neutral

- **Sage Field** (`ground`): the page and the open map behind everything.
- **Linen** (`card`): cards, panels, popovers and the tab bar.
- **Oatmeal** (`inset`): rows, tracks and wells inside a card: job rows, meter tracks, the segmented
  control's well.
- **Seam** (`edge`): the 1 px edge under a card. Decorative only (1.39:1 on card), so it is never a
  component's only boundary.
- **Walnut** (`ink`): body text and headings.
- **Weathered Wood** (`muted`): secondary text, meta, timestamps and inactive tabs.

### Scene

The `scene-*` colours (grass, soil, wheat, wall, roof and gold) are for the placeholder art and the
map's fills. They carry no text and no state.

### Contrast (WCAG 2.2 AA)

Ratios are WCAG 2.x relative-luminance contrast, computed from the token values. Text needs 4.5:1,
and UI parts (component boundaries, focus indicators, meter fills) need 3:1.

<!-- prettier-ignore -->
| Use  | Foreground               | On card | On inset | On ground | Needs | AA   |
| ---- | ------------------------ | ------- | -------- | --------- | ----- | ---- |
| Text | `ink`                    | 11.14   | 9.74     | 9.65      | 4.5:1 | Pass |
| Text | `muted`                  | 5.94    | 5.19     | 5.14      | 4.5:1 | Pass |
| Text | `accent-ink`             | 6.22    | 5.43     | 5.38      | 4.5:1 | Pass |
| Text | `success`                | 5.41    | 4.73     | 4.69      | 4.5:1 | Pass |
| Text | `warning`                | 5.30    | 4.63     | 4.59      | 4.5:1 | Pass |
| Text | `danger`                 | 6.17    | 5.40     | 5.34      | 4.5:1 | Pass |
| UI   | `accent`                 | 5.02    | 4.39     | 4.35      | 3:1   | Pass |
| UI   | `focus`                  | 6.16    | 5.38     | 5.33      | 3:1   | Pass |
| Text | `on-accent` on `accent`  | 5.61    |          |           | 4.5:1 | Pass |
| Text | `on-accent` on `success` | 6.04    |          |           | 4.5:1 | Pass |
| Text | `on-accent` on `warning` | 5.91    |          |           | 4.5:1 | Pass |
| Text | `on-accent` on `danger`  | 6.89    |          |           | 4.5:1 | Pass |

Not for text or state: `edge` (1.39:1 on card), and the scene colours (`scene-grass-2` is 2.20:1 and
`scene-gold` 1.94:1 on card).

### Named Rules

**The One Red Rule.** The barn red marks the next action. If two things on a screen are red, one of
them is wrong. A list of choices (crops, recipes) has no single next action, so its buttons are
secondary; where one row is the next action (eggs to collect before feeding), only that row's button
is primary (#612). The map carries no attention badge: a ready plot says it with its picture and its
hop (#1178), and the Orders tile's count is the HUD's. The order board is the exception (#1147):
every ready order's Deliver is barn red, because each is an equal choice and a player reads which
orders can go at a glance; a short order's Deliver is switched off, with no fill.

**The Accent Is Not Ink Rule.** Red text is always `accent-ink`; `accent` is only a fill or border.

**The Never Colour Alone Rule.** Status always comes with a word or an icon, never as colour alone
(WCAG 1.4.1).

## Typography

**Display Font:** Fredoka (with Nunito, then the system's rounded sans) **Body Font:** Nunito (with
the system's rounded sans)

**Character:** Fredoka's soft, chunky rounds read like the lettering on a hand-painted stall sign;
Nunito keeps the numbers and labels steady and legible at small sizes. Both load through `next/font`
and are self-hosted at build time.

### Hierarchy

The scale is a major third (1.25) from a 16 px base, in rem so the player's browser text size
applies. Label sits off the ratio, at 14 px, for dense secondary text.

- **Display** (Fredoka 600, 1.953rem / 31.25 px, 1.2): the Level on the level-up's disc.
- **Headline** (Fredoka 600, 1.5625rem / 25 px, 1.25): dialog titles, the level-up's included.
- **Title** (Fredoka 600, 1.25rem / 20 px, 1.4): panel, popover and card titles.
- **Body** (Nunito 400, 1rem / 16 px, 1.5): running text, rows and descriptions.
- **Label** (Nunito 700, 0.875rem / 14 px, 1.45): buttons, tabs, chips and HUD values.
- **Caption** (Nunito 600, 0.8rem / 12.8 px, 1.5): meta, timestamps and badges.

### Named Rules

**The Tabular Numbers Rule.** Every count, price, timer and coin total uses tabular numerals
(`tabular-nums`), so values don't shift as they tick.

**The Weight Not Caps Rule.** Emphasis is weight or size, never all-caps.

## Layout

The map fills the viewport and the interface floats over it (#612):

- **HUD (#1132's Resolution; #1177):** the player's own pieces at the screen's corners, 16 px from
  its edges (12 px on a phone), or the notch and the home bar where those are wider. Top left, the
  player panel (a ProfileButton) and, under it, the reconnecting notice; top right, the coin meter
  (a Tally). The panel is up to 380 px wide (204 px on an upright phone, 300 px on its side) and
  shrinks before the coins, 8 px from them. Hovering the panel with a mouse for 250 ms, or pressing
  it, shows the XP card (a Flyout). Bottom left, a row: ⓘ, then the Orders and Storage tiles (#911);
  on a phone the three stand in a rail in the bottom right corner instead, and the map has no
  buttons. ⓘ shows the save note, "Where your farm is saved" (MUST-09.3), which opens itself once,
  on the first visit: over the row at its left, 18 rem wide, or left of the rail with its top on the
  rail's, 260 px wide on an upright phone. A phone is a coarse pointer under 700 px wide or 500 px
  tall (the `phone` variant, `globals.css`; `phone-side` is one on its side); a tablet or a narrow
  desktop window keeps the desktop layout and its map buttons, so every screen can zoom.
- **Storage dialog (#1265, decided in #1146):** the Storage tile, or the map's barn, opens a
  SheetDialog over the map, which never moves: "Storage" in its header with a ×, the barn building
  standing on its corner, and no tabs. In the oatmeal well, the barn's and the silo's cards side by
  side on top (each a PickTile: picture, name, "n / cap" and the warn Meter, an UpgradeMark on its
  corner), then every good the farm's Level makes, and any it holds besides, in one grid of
  PickTiles five across (picture, count, the store's picture in the corner; faded with 0 when the
  farm has none). Whatever is picked, a good or a store card, shows its details in a Panel: right of
  the grid once the well is 36 rem wide, under it on a phone. A good's: picture, "Eggs ×9", where it
  comes from and which store keeps it, what it makes or feeds, and what the orders ask (a Note,
  green "you have enough" or brick "you need 2 more"). A store's: picture, "Barn 75 / 75", what
  lands there, one wide Upgrade with ↑ and the price after a divider, and 6 px under it a StepLine,
  "Increase capacity" over "75 → 100". An upgrade that can't be bought has a quiet, faded Upgrade
  and its Reason under it ("Reach Level 4 to unlock", "Needs 112 more coins."); a full one says
  "Fully upgraded: it holds as much as it can." with no button. Upgrade asks in place: "Upgrade the
  barn?", centred over Cancel and Upgrade, above the same StepLine. It repeats neither the price,
  which the button it replaces showed, nor the coins left (admin, 28 Dec 2026), and ignores a press
  on its Upgrade in the first 500 ms, so a double tap on the first one never buys. Escape or Cancel
  puts the button back; Escape again closes the sheet. Confirming sends the sim's `upgradeStorage`,
  and the store's meter moves to its new share in 400 ms. The sheet opens on the first good the farm
  holds, and a pick swaps at once.
- **Order board (#1147):** the Orders tile shows the veggie crate, with a badge counting the orders
  ready to deliver, and opens a SheetDialog over the map, which never moves: "Orders" in its header
  with a summary ("2 ready to deliver", "None ready yet" or "Next order in 34 s"), and the crate
  standing on its top left corner. The slips sit in an oatmeal well, two across on a phone (one in a
  well under 18 rem, as at 320 px, where two can't hold three goods each) and three on a wider
  screen, each slot in its own place: orders never move between slots. Every slip is an OrderSlip,
  one height whatever it holds. An order's goods stand side by side as GoodCounts, its pay is one
  quiet line (the Coin and the XP sprite with their numbers) under a dashed seam, and its foot is
  the bin beside a wide Deliver. A ready order is a raised linen slip with a barn red Deliver; a
  short one is flat and its Deliver is switched off, with no fill. Deliver delivers in one tap, with
  the coin fountain and count-up (#1054), and the slip turns into the wait for its next order. The
  bin turns the slip into "Discard order?" and the Level's wait, with a brick Discard on top and
  Keep it where Deliver was, so a double tap discards nothing; Escape keeps the order first, then
  closes the board. With its art, an order list stands in the crate's place on the corner (#1580).
- **Map controls:** drag to pan everywhere. On desktop, the wheel, the zoom in, zoom out and
  recentre buttons on a small linen tray in the bottom right corner, and the keys (arrows, `+`, `−`,
  `0`; Ctrl or Cmd with `+` and `−` stay the browser's). On a phone, pinch, and double tap on the
  grass: the spot comes to the middle 1.6 times closer, and past twice the starting view's scale it
  goes back to the starting view (#1177). The closed hand shows only while a drag moves the map,
  from 4 px after the press. A drag pans from a piece as from the grass (#1206): under 4 px the
  press is the piece's tap; past it the piece drops its pressed look and opens nothing, and its
  hover card closes. A ripe plot keeps its drag for the swipe that harvests.
- **Toasts:** bottom centre, 92 px up, just over the bottom row; on a phone, at the top, 80 px down,
  under the player panel and the coins (#1177).
- **Popovers and dialogs** on demand; the HUD sits at `z-40`, under the dialogs' scrim (`z-50`).
- **What the HUD covers (#1177):** the map's box is the screen less 84 px at the top and 88 px at
  the bottom on desktop, and less 76 px at the top and on the right on a phone (the rail). The HUD
  measures that box, kept by an invisible element, and publishes how far in it starts from each edge
  through `Game`'s layout context. The map centres the farm in it, and pans a lot that gets keyboard
  focus out from under the HUD (WCAG 2.4.11). Popovers scroll inside the height React Aria gives
  them, so no button falls off the screen (WCAG 1.4.10); the HUD's pieces no longer scroll.

Spacing follows Tailwind's 4 px step (`--spacing: 0.25rem`): 8 px inside tight groups, 12 to 16 px
inside cards, and 16 px or more between cards and the screen's edge. Sizes are in rem, so text can
grow to 200% without breaking.

## Elevation & Depth

Layered and lifted: cards sit on the map like pieces on a table. Every raised piece has a 1 px
`edge` line under it plus a soft, warm drop shadow; the further it floats, the softer and wider the
shadow. Shadows are warm brown (`rgb(60 40 20)`), never grey or coloured.

### Shadow Vocabulary

- **Flat** (`0 1px 0 edge`): chips, HUD values and buttons resting on a card.
- **Raised** (`0 1px 0 edge, 0 6px 18px rgb(60 40 20 / 0.08)`): panels and the away banner.
- **Float** (`0 1px 0 edge, 0 10px 24px rgb(60 40 20 / 0.18)`): popovers over the map.
- **Sheet** (`0 -8px 24px rgb(60 40 20 / 0.12)`): the phone's bottom sheet, casting upward.
- **Rise** (`--text-shadow-rise`: `0 1px 4px rgb(60 40 20 / 0.85), 0 1px 2px rgb(60 40 20 / 0.6)`;
  `--drop-shadow-rise`: `0 1px 3px rgb(60 40 20 / 0.5)` on its pictures): white RisingWords over the
  map and the HUD, soft and blurred so they read on busy art, never a hard outline (#1133).

### Named Rules

**The Warm Shadow Rule.** A shadow always has an offset and a soft blur, in warm brown. No hard
offset blocks and no zero-offset glows.

**The Forced Colours Rule.** In forced colours (Windows high contrast), shadows and backgrounds
vanish, so depth can't be what outlines a piece. Every raised primitive (Panel, Popover, Dialog,
Toast, Button) carries a transparent 1 px border that becomes `CanvasText` (`ButtonText` on buttons)
under `forced-colors: active`. The focus ring turns `Highlight`, and disabled controls turn
`GrayText`. `forced-color-adjust: none` is used only where colour is the information, such as a
meter's fill, which keeps `Highlight`; never just to keep the look (#842).

## Shapes

Soft and rounded, like card stock and wooden tokens. Corners grow with the piece: 8 px (`sm`) for
rows and small controls, 12 px (`md`) for buttons and job rows, 16 px (`lg`) for panels and cards,
and 22 px (`xl`) for popovers. Coins, level tokens and badges are full circles or pills.

## Components

The primitives in `apps/web/src/components/ui/` wrap React Aria, one file per atom behind an
export-only `index.tsx` (#1016). Each file holds its markup and its styles through
`tailwind-variants`, keyed on its props (`variant`, `size`, `tone`). Callers never pass classes
(ADR-0010, section 6; #611).

### Buttons

- **Shape:** gently rounded (12 px), never pills; pills are for badges and tokens.
- **Size:** `sm` is 32 px tall and wide at least, `md` 44 px; both clear WCAG 2.5.8's 24 px, and
  `md` is the touch size. IconButton is a square of the same sizes.
- **Primary:** barn red with white text and the flat edge; one per screen (The One Red Rule).
- **Secondary:** oatmeal on the flat edge, for ordinary actions. Oatmeal rather than linen, so it
  still reads as a button inside a linen card.
- **Quiet:** no fill until hovered, for actions inside a card (close, more).
- **Raised:** a round linen piece on the raised shadow, floating under the pointer: an IconButton
  standing on the map, as the HUD's ⓘ (#1177).
- **Refused:** faded like a disabled button but still focusable (`aria-disabled`), so the light
  Tooltip on it can say why on hover, focus or a press (the panel's upgrade, #1144).
- **Wide:** the row's whole width at 52 px tall, its content centred, in place of a size: a panel's
  last action under a hairline, like the facility panel's "Upgrade to tier 2 | 60" with a 1 px
  divider before the price (#1144). That one asks in place as Storage does: "Upgrade the bakery?"
  over Cancel and Upgrade, above the same line of what the tier brings, with no price and no coins
  left (admin, 28 Dec 2026).
- **Danger:** brick with white text, for selling or discarding.
- **Danger quiet:** brick text on a brick edge, tinted brick only under the pointer: a destructive
  action beside the screen's primary, where a brick fill would be a second red. Its confirm then
  uses the full Danger button.
- **States:** hover and press darken the fill (accent to accent-ink; oatmeal 8% and brick 20% toward
  walnut; quiet to oatmeal; danger quiet to a 10% brick tint); a press also shrinks to 97% when
  motion is allowed. Keyboard focus is a solid 3 px slate-blue ring 2 px out, with a 2 px linen halo
  in the gap so it holds 6.16:1 over any map colour.
- **Disabled (#1051):** one look for every button: its own variant's colour at half opacity, with a
  not-allowed cursor, and a Reason beside it saying why. A button never changes variant because it
  is off: a short order's Deliver stays barn red, faded.

### AddOnTile

An add-on in a facility's panel (#1144, the prototype's icon, admin 14 Dec 2026): a 76 px disc with
the add-on's 32 px icon and no label; a Tooltip carries its name, price and what it does ("Loop · 80
coins. Starts …"). Its badge sits on the lower right, standing 4 px proud. Locked, the disc is an
oatmeal well at half opacity, the icon greyed, the badge a 26 px linen circle with a lock; a press
opens the Tooltip with the Level to reach. To buy, the disc is linen with an edge and the flat
shadow, the badge a 28 px accent "+" bubble that grows to 120% on hover or focus; a press asks under
the icon on one line in small type, "Buy **Loop**? 80" with the Coin, over a red × and a green ✓ (30
px each, with a 46 px target), as wide as it needs. Short of coins, the disc fades, the bubble goes
linen, and a press opens the Tooltip with the reason. Bought, it is a switch: on, filled hedge green
with a linen icon, the raised shadow and a 24 px linen check badge; off, a dashed edge outline with
a muted icon and no badge. The Tooltip says which ("Loop is on. … Click to turn it off.").

### Badges

Small pills (12.8 px bold, tabular numerals). Neutral is oatmeal, success is hedge green, and
attention is barn red, pulsing three times (1600 ms each) when it appears, never under reduced
motion. A badge always carries its words; the colour is never the only signal. A lifted badge, one
standing on the map rather than on a card (a lot for sale's price, a growing plot's time), casts a
soft warm drop shadow that follows its pill.

### Cards / Containers

- **Panel:** linen, 16 px corners, raised shadow, 16 px padding, 12 px gaps.
- **The header (#1051):** every popover and dialog opens on the same header: its title, an `h3` in
  Fredoka at 18 px, and a quiet 44 px × close in the top corner, because Escape doesn't exist on
  touch. A frame never draws its own title.
- **Popover:** linen, 22 px corners, float shadow, with an arrow toward its trigger 12 px away,
  under the header. It fades in, and slides 4 px only when motion is allowed. A popover may drop its
  whole header, title and × both (`isHeadingHidden`, #1139), only when it is a strip of choices over
  the piece its trigger already names, such as an empty plot's crop bubbles: it keeps an accessible
  name ("Plant on plot 1"), and closes on a tap outside it and on Escape. Every other popover keeps
  its header. A drag from one of its crop bubbles (#1158) closes it as the press passes 4 px, and
  from then on the crop's picture (a CarriedGood) follows the pointer until the drag ends: centred
  on a mouse, whose cursor is hidden for the drag, and 24 px above a finger, so the finger doesn't
  cover it. A tap on a bubble shows no picture. A harvest with a mouse shows the pitchfork (a
  ToolCursor).
- **Tooltip (#1091):** a few words on a light card above its trigger, 8 px away: linen, ink text, 12
  px corners, no border, and the soft layer of the Float shadow without its edge line, so it reads
  lighter than a popover. Hover (after 400 ms) or keyboard focus opens it; on touch its owner opens
  it on a tap for about 2 s. It only adds words to something that already works, such as a locked
  crop's "Reach Level 4 to unlock". Its label tone, bold at the base size, names a stop of a Chain
  ("Wheat", "Feed!") rather than explaining it (#1263).
- **Dialog:** a centred linen card (at most 28 rem wide, 24 px padding) over a 40% walnut scrim,
  under the header. It fades in, and scales up from 95% only when motion is allowed. A question the
  game waits on (the first visit's name, #872) can't be dismissed: the header drops its ×, and
  neither Escape nor the scrim closes it. Beside its building (`placement="beside"`, a facility's or
  a pen's panel, #1144, #1359, #1412), it keeps the map in view. On a tablet and a desktop (640 px
  wide and up) it is no modal and has no scrim: a 400 px card 12 px right of the building, their
  middles level as it opens, sliding in from the right. Without room there it opens on the left, and
  without room on either side on the roomier one, over the building. It always shifts to stay on
  screen, below the HUD's top row and 16 px in from the other edges, and it follows the building as
  the map moves. The map around it stays in use, its cursors and hovers too: a tap on the grass
  closes it, and so does anything that opens a panel, dialog or popover of its own, at the same tap;
  a drag, a zoom or a press that opens none (a harvest, a goods token, a feed) leaves it open. Once
  the player has moved the map, closing it never glides the map back. On a phone it is a modal sheet
  on a lighter 15% scrim, up from the bottom, at most 64% of the screen high, rounded at its top
  corners. Its header carries the building's picture (40 px) before the name, and one muted line
  under the name ("Tier 1 of 3 · 2 slots"); its padding is 16 px at the sides and 14 px between
  sections, as the prototype's (#1055).
- **Toast:** a raised linen card at the bottom centre (the top on a phone), with a quiet close
  button; up to three stack. `showToast(message, { tone })` takes one of three tones, `neutral` by
  default (#847). Each pairs its colour with a leading 20 px icon and the message's words (The Never
  Colour Alone Rule); the icon is hidden from screen readers, since the words carry the meaning.
  - **Neutral:** Lucide `Info` in `muted` (5.94:1 on card), on the plain card. News that needs
    nothing from the player. Stays 5 s.
  - **Success:** Lucide `CircleCheck` in `success` (5.41:1), with a 4 px `success` edge on the left.
    Done, collected, delivered. Stays 5 s.
  - **Danger:** Lucide `CircleAlert` in `danger` (6.17:1), with a 4 px `danger` edge on the left.
    The server refused or undid an action; the words say what to do next. Stays 8 s, longer to read.
    The game's refusals use it.
  - **Forced colours:** the edges and icons turn `CanvasText`, so the icon's shape and the edge tell
    the tones apart: neutral keeps a 1 px border, success a 4 px left edge, and danger also thickens
    to 2 px all round. React Aria pauses a toast's timer while the region is hovered or focused.

### TileButton

A HUD button (#911): a 56 px linen tile showing only its picture, raised; its name is for assistive
tech. An attention count sits on the top corner as a badge, and the name reads it in words ("Orders
2 to deliver"). Hover grows it to 108% over the base duration and lifts its shadow to float;
pressing settles it to 97%. The scale also runs under reduced motion: it is small, follows the
pointer and never loops (admin, 5 Dec).

### TabbedDialog

A Dialog of tabs (#911; #1051): the Dialog frame and header, then the tabs in an oatmeal well, like
pieces in a tray. An unselected tab shows only its picture in muted ink; the selected one is a linen
piece on the flat edge that shows its name in Fredoka beside its picture. The panel has one height
for every tab, and its content scrolls inside it.

### SheetDialog

The order board's frame (#1147): a linen sheet with the float shadow over the 40% walnut scrim, 640
px wide on a wider screen and the screen's width less 16 px a side on a phone, centred between 112
px below the top, so the coin meter stays in view, and 24 px above the bottom. Art stands on its top
left corner, 100 px wide and 32 px above it, as decoration only; the header (title, a muted subtitle
and the ×) keeps 132 px clear on its left. The content sits in an oatmeal well with 12 px padding
that scrolls inside the sheet. It opens and closes as every dialog does.

### OrderSlip

One slot of the order board (#1147), 178 px tall whatever it holds, with room for three goods.
`ready`: a raised linen slip. `short`: flat, between linen and oatmeal (`card` 40% into `inset`),
with an `edge` line. `waiting`: a dashed outline with an hourglass and the time to the next order.
`asking`: linen with a brick edge, the question in Fredoka over its wait, and the answers stacked
where the foot was. An order's pay is `text-sm` with 16 px icons, centred under a dashed seam.

### GoodCount

One good of an order (#1147): its picture (40 px on a phone, 46 px wider) over `have/need`. In
store: full colour, a 17 px hedge-green tick on the picture's lower right corner, and the whole
count in `success`. Missing: the picture faded (opacity 0.55, 55% greyscale) and the have in
`danger`. A three-digit count steps down to 12 px on a phone. It is a button, so hover, keyboard
focus or a tap shows the light Tooltip: the good's name, or what the farm still lacks ("Missing 2
eggs"); a tap's stays 3 s.

### Coin

The one picture of money (#1051): the art's gold coin (#1037), and until its file has loaded, or
when there is none, a gold coin with a stamped rim and a sprig, drawn in the scene colours in the
same box. Every price and reward shows it beside its number (16 px in text and on the sale badge, 28
px beside a reward, 48 px on the coin meter), and the words carry the value; Lucide's `Coins` is not
used.

### GoodPicture

A good's picture (#914; #1002): its sprite in one of three square boxes, contained, so a sprite that
isn't square keeps its shape and is never stretched (#1133). `md` (48 px) is the default, for a good
on its own: a storage slot. A good with no sprite yet shows Lucide's `Package` in `muted` ink in the
same box, inset 6 px so its line sits like a drawing, and a sprite whose art file is missing shows
its placeholder (#1036), so new content always shows something. It is decoration: the good's name is
always text beside it, so the picture is hidden from assistive tech.

### TextField

One line of text (#872): a bold 14 px label above an oatmeal field, 44 px tall like an `md` button,
with 12 px corners and the buttons' focus ring. A 1 px `muted` border outlines it (the oatmeal fill
alone is under 3:1 on linen, and `edge` is decorative), turning `CanvasText` in forced colours.

### TextLink

A link inside a sentence (#1362): `accent-ink`, always underlined so colour never carries it alone,
at the size of the words around it, turning `ink` under the pointer. The buttons' focus ring. It
opens in the same tab.

### Reason

Why a button is off (#1051; BASE-03): a short line of 14 px text in body colour, not muted, on its
own row under the button. Its wording is the sim's or the feature's sentence.

### PickTile

One of a set the player picks from, whose details show beside it (#1265, decided in #1146):
Storage's store cards and goods. A toggle button at least 44 × 44 px with 2 px edges. Unpicked: 40%
linen over oatmeal (`card` 40% into `inset`), a good's tile with an `edge` line; under the pointer
it turns oatmeal. Picked: linen, raised, with a barn red (`accent`) edge, swapped at once, since
nothing moves on a pick. A good the farm has none of fades its picture (opacity 0.4, 80% greyscale)
and mutes its count. A small piece sits in its corner: the store's 18 px picture on a good's top
left, the UpgradeMark on a store card's top right (on its corner on a phone). A good's count sits
under its picture, bold and tabular. In forced colours the picked one's edge is Highlight, since its
fill and shadow vanish there.

### UpgradeIcon

The picture on the wide Upgrade button of a building and of a store (#1580): the art's, 32 px, in
place of the arrow it has without it. The button's words and height stay.

### UpgradeMark

The small ↑ on a store card (#1265): a 20 px disc that says an upgrade is there, never a button of
its own. Barn red with a white arrow only when the store is full and its upgrade can be bought now;
linen with a muted arrow otherwise; that at half opacity when the upgrade is locked or short of
coins; a hedge green tick once the store is fully upgraded. In forced colours the hot disc is
Highlight. The card's name says the same in words.

### UpgradeRow

One upgrade in a panel (admin, 28 Dec 2026), in place of a button that needs a tooltip: a 48 px
picture, the words, and what it costs at the end. The words are the title (14 px bold), or a Meter
where the piece holds something ("Trough 2 / 5"), then the step now and after (12.8 px bold,
tabular) and one muted line of what it brings; short of coins, the reason takes that line's place in
body colour. At the end stands a secondary Button with ↑ (larger) or + (one more) and the Price;
locked, no button but a lock and "Level 12" in muted; at the most, a `done` Note ("Largest", "Full
pen"). When the last step takes the button away, focus moves to the row.

### Note

A short bold 14 px line whose colour backs up its words (#1265): `ok` in hedge green ("Ask for 3,
you have enough"), `short` in brick ("you need 2 more"), `done` muted after an 18 px hedge green
tick ("Fully upgraded: it holds as much as it can."), or `plain` in body colour (the upgrade's
question).

### Details

The details of what is picked (#1265): a raised linen panel, 16 px in, with a 48 px picture, a
Fredoka 18 px title and its tabular value ("Eggs ×9", "Barn 75 / 75"), a muted 14 px line under it,
then its facts as terms (bold) and details, a detail being words or 24 px pictures beside their
names; what the player can do comes last. Beside a grid, the picture stands over the title; on a
phone it sits left of it.

### Price

A price: the 16 px coin and the number, bold and tabular, never broken; after a thin line at 35% of
the text colour on a wide button ("Upgrade | 150").

### StepLine

What a purchase changes (#1265; the admin's round 4 in #1146): a 24 px picture, an 8 px gap, then a
heading (12 px, semibold, muted) over the step ("75 → 100", 14 px bold, tabular), at a line height
of 1.15. The step never breaks across lines. A screen reader hears its words instead ("Holds 75 now,
100 after").

### BubbleButton

A round choice in a strip over the map (#1091): a 56 px linen bubble, raised, holding a picture,
with two short lines under it in bold extra-small ink (a price with the coin, a time). Hover grows
the bubble to 105%; a press shrinks it to 97%. A locked one has its picture faded and greyed, with a
small walnut lock badge on its top corner; one the player can't afford now only has its picture
faded. The lines and the lock never fade, so they keep their contrast. Its name is for assistive
tech ("Plant wheat, 2 coins, 2 min"), since what it shows is pictures and short lines.

### CarriedGood

A good held under the pointer while a drag carries it across the map (#1158): its picture at a crop
bubble's size (40 px), with no frame, over a lifted Badge's soft drop shadow. It never takes the
pointer, so the plots under it still answer the drag, and it is hidden from assistive tech, since
the field's live region says what was planted. When the drag stops planting (no coins left, or the
sim refuses), it fades to half and shakes once; under reduced motion it only fades, and it still
follows the pointer, since that is direct manipulation, not decoration.

### ToolCursor

A tool in place of a mouse's cursor over something ready (#1174): the pitchfork over a ripe plot,
three quarters of the plot's width on the screen at every zoom, over a CarriedGood's shadow and
centred on the pointer. It pulses like the attention cue (to 108%, 1600 ms); that is the map's own
motion, so it runs for every player. From the press it holds still and follows a drag across the
field, and the release, or a cancelled drag, gives the cursor back at once: over a crop still ripe,
the pitchfork returns only after the pointer has left that plot. A finger gets none, and neither
does a plot that is empty or growing, or any plot while the game reconnects. Hidden from assistive
tech, since the plot's name says "Harvest the wheat".

### Meter

The label (bold) and its value in words (muted, tabular) share a line above an 8 px oatmeal track.
The fill is hedge green, which clears 3:1 on the track.

A store's meter warns as it fills (`warn`, #1264): hedge green below 80%, honey brown (`warning`)
from 80%, and brick (`danger`) when full, the colour changing in 240 ms (`--duration-base`), eased
out. Its fill also moves to a new share in 400 ms (`--duration-slow`), eased out, as when an upgrade
raises the store's capacity (#1265). Only Storage turns it on: a full plot or XP bar is good news,
so it stays hedge green. The value in words still says how full it is, so colour is never the only
signal. Where a card meter sits on oatmeal (`surface="inset"`, an unpicked store card in Storage),
its track is linen, since an oatmeal track can't be seen there. Hedge green, honey brown and brick
each clear 4.6:1 on oatmeal and 5.3:1 on linen. In forced colours the fill stays Highlight.

The `inline` variant puts the value, short (`18 / 30 XP`), on a 20 px track: white over the fill,
walnut over the rest (the XP card, #1177). Its label is for assistive tech only, which hears the
value in words. The `hud` variant, the old Level meter (#907), gave way to the ProfileButton.

### ProfileButton

The player panel (#1177): a 60 px round avatar with the name's first letter, ringed in 3 px of
linen, standing over the left end of a 52 px linen panel, with the Level on a 26 px hedge-green
badge on the avatar's lower right edge. The name (Fredoka, 16 px, cut with "…") and `18 / 30 XP` (12
px bold, never cut) share a line over a 10 px bar. The whole piece is one button; its name for
assistive tech says the Level and the XP to go in words.

### Flyout

A card under a HUD piece (#1177): 18 rem wide (480 px on a phone on its side, its sections side by
side), linen on the float shadow, no arrow, 10 px under its piece. A mouse resting on the piece
holds it open; a press pins it as a dialog with a ×, which Escape or a press outside closes. Off a
phone, it can line up with a part of its piece instead, from that part's start to its end: the XP
card under the player panel's XP bar (#1245).

### PictureList

A row of pictures, 44 × 40 px, each with its name under it in 12 px semibold, sharing the row
evenly: the XP card's unlocks and ways to earn XP (#1177). A tall picture shrinks to fit its box, so
it never covers its name. A pen's picture is its animal, here and in the pen's own panel.

### Tally

A count on a HUD pill (#907): its picture (the drawn coin, 48 px) stands bare on the pill's left end
with a soft warm drop shadow, and the count is shown in Fredoka at `lg` (20 px) on the pill. The
pill is 36 px tall (#1176): fully round, 12 px of padding on the right and 28 px on the left, under
the coin, with no minimum width, so it grows with the count and 128,450 fits on one line at 360 px.
Its words ("1,234 coins") are for assistive tech.

### GoodsToken

Finished goods waiting on the map (#1054): standing above its building's or pen's art, its bottom
edge 4 px clear of the picture's top at every zoom (#1133), a linen pill, raised, with up to three
of the pieces' sprites fanned in it, each leaning a little, and "×n" in Fredoka beside them from 2
on. Eggs wait as egg baskets and milk as milk pails (`eggBasket`, `milkPail`), here only: the pieces
that rise and fly from it, and every count elsewhere, show the single egg and milk (#1365). Its tap
area is at least 44 × 44 px at every map zoom: it grows back by `max(1, 1 / --map-zoom)`. Every 6 s
its sprites hop 7 px in turn (520 ms each, 90 ms apart). A collect pops it (to 112%, then to
nothing, 220 ms); a refused tap shakes it. Its name says what a tap does ("Collect 3 bread from the
bakery").

### BellToken

A sign on the map that something waits there (#1275, decided in #1231): the GoodsToken's linen pill,
raised, 44 × 44 px at least at every map zoom, holding a handbell at a good's picture size (28 px).
The handbell is the `bell` sprite, the Farm Animals HD pack's picture (#1353), mirrored so its own
tilt leans the other way (#1364); its placeholder is a gold bell in ink outline. It grows back from
its middle, which marks its place. Every 4 s, the first 1 s after it shows, the bell alone rings
(`feed-ring`, the pen feed's own ring from #1056): it lifts 0.11 of its height and swings from its
top for 880 ms, for every player. It pops away as the GoodsToken does. Its name says what a tap
opens and why.

### MapAnimal

An animal standing in its pen on the map (#1263, decided in #1056): its picture, a SheetSprite on
its ground shadow (#1320), with a hit area at least 44 px wide. A hungry one thinks of its feed in a
ThoughtBubble over its head and keeps its full colours: paler, it looked like art that didn't fit
the map (admin, 22 Dec 2026). As its feed lands it squashes and stretches about its feet (320 ms),
for every player (The Still Stall Rule). Its name says what a press does.

### SheetSprite

A creature from its sprite sheets, each one row of 6 square cells, standing on a soft oval ground
shadow in `scene-soil-2`, never baked into the art (#1320). It fills its box, one cell's size, and
steps through one sheet at 250 ms a cell (`steps(6)`, moving the sheet under the clipped cell): the
idle, eat or walk sheet its Walker names, mirrored when it heads left; the shadow stays. It starts
at its own point in the loop, so a group never moves in step. Motion always on (The Still Stall
Rule). Decoration: hidden from assistive tech; its owner takes any press. The pens' animals.

### Walker

A box that walks a fixed loop of rests and walks for ever, over every other motion of what it holds
(#1321; ADR-0010, section 6c). It moves in a straight line at one speed, stacks by its feet, and
tells the SheetSprite inside which sheet to show and which way to face. Motion always on (The Still
Stall Rule). A press works while it walks. The pens' animals.

### ThoughtBubble

A thought over the map (#1263, decided in #1056): a linen bubble with a small round tail, raised,
the same size on screen at every zoom. Over a hungry animal's head it is 34 px with a 24 px picture
and drifts up 3 px every 3 s, each animal a second apart. Over a pen's trough it is the 52 px feed
bubble, a button with the barn's count on its corner: every 4 s, from 1 s after it shows, the feed
in it rings like a bell (it lifts 11% of its height tilting left, holds, swings from its top and
settles in about 0.9 s) while the bubble stays still. Short of feed, the picture fades and greys,
with nothing on its corner (#1371). Both loops run under reduced motion too: the bell is the one
sign that the feed can be picked up (admin, #1056), short of WCAG 2.3.3 (AAA).

### Chain

Where a good comes from (#1263, decided in #1056): a row of stops on the oatmeal inset joined by
muted arrows, each a 60 px raised linen bubble with its picture (42 px) and its count on the corner.
The stop that holds things up wears a 3 px amber ring, and its label says why, so colour is never
the only sign. Each stop is a button: hover or focus shows its label in the Tooltip's bold label
tone, and on touch a tap on a stop with nothing to do shows it for 2.2 s.

### RingBadge

A working building's badge on the map (#1144): a 48 px linen disc with what is being made (a
GoodPicture at `xs`), ringed 4 px by the job's progress in hedge green over a pale linen track, on
the float shadow. It stands over the building's top right while a job runs, in front of every
building and decoration on the map (#1508), and the building breathes meanwhile (SpriteButton's
`breathe`: a slow swell from its base on the ambient beat, resting under reduced motion). On a
desktop, a pointer on the badge opens the HoverCard, and one elsewhere on the building or pen opens
nothing; a press on it opens the panel (#1369). It shrinks as the map zooms out, and grows no
further than its 48 px as it zooms in, round its own middle (#1558). Decoration: the building's name
and its hover say it in words.

### HoverCard

A card over the map about one piece (#1144): linen on the float shadow, 30 px at the corner its disc
sits in and 24 px elsewhere (a pill when it is its head alone). Its head is a 48 px disc (a
RingBadge), the name in Fredoka at 18 px and one bold muted line; what follows lines up under the
name. It covers the badge it opens from, its disc drawn as large as the badge, so the good's picture
keeps one size and place from the badge into the card and back; the words keep their own size
(#1369). It grows out of its disc as the prototype's does (#1173): a round box 2 px clear of the
disc grows to the card's own edges in 260 ms (`cubic-bezier(.3,0,.15,1)`) while its words fade in
from 30% of that time and the disc stays solid (#1558). When the pointer leaves, after a 300 ms
wait, it shrinks back into the disc in 160 ms (`cubic-bezier(.4,0,1,1)`) and goes; coming back while
it shrinks opens it again. Both run for every player (a jump is harder to follow, #1055). Keyboard
focus moving onto a building or pen with a badge opens it too; it follows its badge as the keys move
the map, and Escape closes it (#1369). A building's desktop hover stands it with its disc on the
badge, its queue under the name: each slot's disc and its word, so the card is as tall as the head,
the discs and their words (#1203).

**The Opening Badge Rule.** A hover card is its badge, opened (admin, #1055, 28 Dec 2026). It grows
out of the badge and stays attached to it: the picture never moves, fades or changes size, and the
card never stands apart from it. Every lot's card is this one shell; only its body differs (a queue,
the Loop, a trough).

### SlotDisc

One slot of a facility's queue, in its hover and its panel (#1144): a 48 px disc with a word under
it in 11 px bold. The running job is a plain disc on the oatmeal inset with a slim bar under it, 40
by 5 px, hedge green on an oatmeal track, that moves as the job does, and the time left under that
in ink; only the head's disc above it is ringed, so the job isn't shown twice (#1203). A job waiting
behind it sits faded on the inset with "Next" in muted; a done job stands raised on the raised
shadow with a green check and "Ready"; a free slot is a dashed well with a "+" (20 px) and "Add", a
button whose edge and "+" turn accent on hover and which opens the facility's panel. Its dashed edge
stays `muted` where the prototype has `edge`, since `edge` is never a component's only boundary
(#1203). Its name says the slot in words ("Bread, running, 2 min left", "Free slot: add a recipe"),
so the word and the bar are hidden from assistive tech. In the hover the slots stand 12 px apart,
the first disc under the name; in the panel, 10 px. A long press on a phone shows the hover's head
alone, centred below the building.

### LoopPill

The Loop's card, in the queue's place in a facility's hover and panel while the Loop is on (#1144):
an oatmeal pill with the looped recipe's picture in a 48 px linen disc carrying the loop mark (a 22
px accent dot with the repeat icon), then each input as its picture (24 px) and "have / need" in
bold tabular figures, a short have in the danger red. While an input is short and no job of the
looped recipe is queued, it is stopped: its pictures grey and fade. Its name says it in words
("Bread, looped, stopped"; "Wheat: 1 of 3"), never in the colour alone. In the panel, on a phone, it
is a control and stands raised: linen on the raised shadow, its disc in oatmeal, ending in a raised
oatmeal "Change ˄" chip ("Change the looped recipe") that opens the recipes to pick another (#1173).
The hover's pill stays flat.

### SupplyPill

What a pen's larger trough stores, in its hover card's body (#1558): the LoopPill's flat pill with
no loop mark, the trough's picture (32 px) in the 48 px linen disc, then the feed (24 px) and how
much ("7 / 10"). So a pen's card has the size and the weight of a facility's. Its name says it in a
sentence.

### PhoneSheet

The recipes' sheet in a facility's panel, on a phone only (#1144): a linen sheet with rounded top
corners on the float shadow that slides up over the panel's lower rows, edge to edge (slow beat,
eased out; no slide under reduced motion) to just under the queue. Its 44 px bar holds a short muted
grab pill in the middle, which a swipe down of more than 48 px closes, by touch or a mouse, and a
quiet × on the right. Closed, it is out of sight and out of reach. On a desktop it is a plain
section in the panel's flow, with no bar.

### RecipeTile

A recipe in a facility's panel (#1144, the prototype's card, admin 14 Dec 2026): an oatmeal card
(radius `lg`), three across at an 8 px gap, each row as tall as its tallest card. In its top left
the job's time in bold muted figures after a small clock; then the good (GoodPicture, 44 px), its
name in Fredoka on up to two lines (never cut to one), and its inputs inside the card as small
pictures with "have/need", a short have in the danger red. A locked card fades to half and reads
"Tier 2" or "Level 5" after a lock in the inputs' place; a card that can't start now greys its
picture. Both show the sim's reason ("Reach Level 5 to unlock", "The queue is full.") in a Tooltip
on hover or focus, and stay focusable (`aria-disabled`). A press on a locked one opens the Tooltip;
a press on one that can't start is refused beside the building, and the card shakes. The inputs also
follow as a visually hidden list for assistive tech. The looped recipe carries the loop mark on its
corner. Hover lifts it to 104%, a press presses it to 97%.

### RisingWords

A short line rising off the board (#1054). Plain is bold Nunito in white at the large size (20 px,
large text) over the soft warm Rise shadow, with no card or outline, rising and fading in 1.2 s:
collected goods and a plot's harvest as each good's GoodPicture (`xs`, casting the same shadow
lighter) then "+n", with no goods name (RisingGoods; #1133, and #1140 for the harvest, admin 14 Dec
2026), and an order's coins as the Coin then "+18". It rises from the GoodsToken's place, above the
building, above the harvested plot, and under the Storage tile where the goods land. Under forced
colours the shadows drop and the text takes `CanvasText`. Danger ("Barn full!", with the alert icon)
is bold Nunito at the small size in the danger red on a small linen plate, rising slowly (600 ms)
and gone by 2.5 s. The plate is there because the danger red is 3.6:1 on the grass, under AA for
small text; it is 6.2:1 on card (#1069 review; a decision for the admin, who chose no card).
Decoration: the caller announces the same words in a live region.

### Flight and CoinFountain

Pieces crossing the screen (#1054). A Flight sends each piece from the map to the Storage tile's
middle the way the prototype does (#1164): on a quadratic Bézier whose control point sits half way
across, 110 px above the higher end, with one `cubic-bezier(0.45, 0, 0.55, 1)` along the path, so it
lifts off gently, glides and settles. It shrinks from 100% to 55% with no turn and fades to half
near the end. The pieces fan 16 px apart, 12 px above the start, and leave 110 ms apart from the
tap. Each flight takes the Fly time for its length. A CoinFountain springs 12 coins out of a button
that fall back with gravity in 850 ms: a loose spray, never a shape (#1135). The coins launch
staggered, a few tens of ms apart and all within 200 ms, each on its own reach and height, and
tumble, turning as they fly. Both sit in a portal over the HUD and are hidden from assistive tech.
The Storage tile (a TileButton's `bump`) bumps once to 110% and back in 240 ms, eased out, as the
last piece lands (the prototype's bump, #1164); the coin meter (a Tally's `bumpKey`) bumps to 112%
when a number passes.

### LeafBurst

What an upgrade adds, landing on the map (#1527). The new piece falls 96 map px, squashes and
settles in 640 ms (`dropIn`); as it lands, half way through, the level-up's leaves burst out at a
smaller size and what was gained rises in RisingWords ("Holds 2 portions", "+1 chicken"). It stands
over the dialogs' scrim, so it shows above a phone's sheet. Motion always on (The Still Stall Rule).
Decoration: the panel's live region says the same.

### Tray

A small linen tray of IconButtons, raised, in the bottom right corner of its parent, clear of the
home bar: the map's zoom and recentre, on desktop; a phone has none (#1177).

### HintTag

The onboarding tag (#1439, decided in #1294): a few words on what to press next, hanging at that
piece. A linen card with 12 px corners, 8 px by 12 px of padding and the Tooltip's soft shadow, at
most 210 px wide, its words centred in bold at `text-sm`, with an optional quiet line under them in
`muted` at `text-xs`, and a 14 × 7 px arrow to its piece. Near the screen's edge the card moves in
to stay 8 px inside it, and the arrow stays on the piece. It fades in and rises 4 px over Base with
`ease-out`, and goes at once; under reduced motion it only fades. It takes no press, so what is
under it does. It is hidden from assistive tech: a polite live region says each step once, in words,
without the countdown.

It hangs under its piece by default. `side="over"` stands it above, its arrow pointing down, and
`side="tile"` is for the Orders tile: over it, and left of it on a phone, where the tiles are at the
right edge.

### StageDialog

The one big moment, the level-up (#1486, decided in #1293): a modal with no card, whose pieces stand
on the scrim over the farm, one column in the middle of the screen with 14 px between them. From the
top: a linen ribbon with a 60 px `success` disc holding the Level in Display, the title in Headline
and a small line under it; one to three big pieces, the middle one of three 14 px higher; the farm's
veggie crate, 104 px; and a linen cloth, at most 440 px wide, with "Also new", the small pieces and
Continue, the screen's one barn red. Continue and Escape close it, and a tap beside the pieces
doesn't. It scrolls only on a screen too short for it. With its art, a crate of its own, shut and
then open, takes the veggie crate's place (#1580).

It starts with the crate alone. The crate pops up shut at about twice its size, wiggles and
squashes, and after 900 ms opens by itself; a tap anywhere opens it at once. It shrinks to its place
while the big pieces spring out of it one after another, 130 ms apart, each in an arc to its own
spot, and 30 leaves in the scene colours fly up and fall. The ribbon rises in with them and the
cloth last, all in place about 1.1 s after the crate opens. Each flight starts at the crate, so its
length follows the layout.

A delivery opens it at once, before the server answers, so a new player can't deliver a second order
first; if the server refuses the delivery, it closes again. Any other action's level-up waits for
the answer.

While the level-up is open, the farm behind it waits: the lots the Level opens keep their locked
look, and the coin meter its old number. Both change as it closes, so the player sees the Buy tags
appear and the coins count up.

### TipPicture

A picture that says what it is in a tooltip (#1486): what a Level unlocks. **Big**, it is a 100 px
round linen bubble with the Float shadow (132 px on a wide stage), its name in bold on a small linen
pill over the bubble's lower edge. **Small**, it is a 48 px oatmeal tile, with a mark on its top
right corner: ↑ for an upgrade, "+2" for a count, nothing for something new. The tooltip is a linen
card with the Tooltip's soft shadow and an arrow, at most 232 px wide: the name, one sentence on
what the thing makes or helps with, and, for a producer, what goes in and what comes out as 30 px
pictures joined by an arrow, centred, 12 px under the sentence. Hover opens it after 200 ms, and
keyboard focus and a tap at once; a second tap, a tap elsewhere and Escape close it. A press does
nothing else (admin, 23 Dec 2026). Its accessible name is the name and the sentence.

### The map (#612)

- **Tablecloth:** the loading and error states sit on a sage gingham (`bg-tablecloth`): two bands of
  white at 20% crossing over `ground`. The map never shows it.
- **Field (#950):** the map is a field of grass that runs past the screen: the `grassTile` sprite
  repeated as a background, on a 128 × 74 grid. The camera keeps to the lots and a margin of a tile
  and a half around them, zooms out until they all fit (a phone stops at 0.6×, before that), and the
  grass fills the rest of the screen, so its edge never shows (#1040).
- **Lot for sale (#950, #1240, #1288):** no building, only its footprint's diamond, dashed, with
  each corner cut a fifth along both edges and joined by a curve through the corner.
  - **Locked** (its Level not reached): a faint outline (`scene-soil-2` at 45%, 4/8 dashes, no fill)
    with no ghost and no tag. A tap shows a lifted Badge under the front corner, with a lock and
    "Bakery opens at Level 3", for 2.4 s or until the next tap.
  - **Can be bought at your Level:** a firmer line (`scene-soil-2`, 2.5 px, 8/6 dashes) over a linen
    wash (`card` at 45%). Inside it stands a ghost of the building: its own picture at 32%, greyed
    (grayscale 0.7, sepia 0.2), at 50% on hover and 55% while its offer is open, fading over Base as
    a SpriteButton's brightening does (`spriteGhostClass`, beside that atom, #1345). A pen has no
    picture of its own, so its ghost is the parts it shows once bought. A lifted Badge reading
    **Buy**, the coin and the price hangs with its top centre 4 map px under the front corner. It
    grows back to its real size when the map is zoomed out, and its hit area reaches 44 px. It shows
    whether or not you have the coins.
  - **The offer:** a tap on the lot or its tag opens a Popover under the lot, its arrow pointing up
    at the front corner. It shows the name and ×, what the lot makes as two pictures with an arrow
    (the first recipe's input and output, or the pen's feed and product, in words for screen
    readers), and a full-width primary **Buy** with the price. While the coins fall short, Buy is
    off and a Reason under it says "You need 10 more coins. Deliver orders to earn them." The map
    stays where it is (admin, 22 Dec 2026, #1439), so the Popover opens over a lot with no room
    under it. ×, Escape or a tap elsewhere closes the offer, and Buy closes it too. A key that opens
    the offer gives Buy the focus, and after Buy the bought lot's button takes it back.
  - **Bought:** the building pops in, 86% to full size and 40% to full opacity over Base with
    `ease-out` (`popIn` in `components/ui`, #1345). This is the map's own motion, so it plays under
    reduced motion too.
- **SpriteButton:** a lot's button is only its picture. Hover brightens every piece alike
  (brightness 1.1, saturation 1.05) and moves none (#1189, as the facility prototype's buildings);
  the brightening fades over Base (240 ms) with `ease-in-out`, on and off, for every player, since
  it changes colour, not position. Focus is the shared ring. What you see is what you hit (#1207): a
  piece takes the pointer on its tiles and wherever its picture is visible, the piece drawn in front
  winning where two show, and never on a picture's see-through parts; a plot's tile is always its
  own, and a lot for sale's price tag counts. ADR-0010, "Hit areas", has the rule. While a plot's
  popover is open it lifts 6 px over a warm drop shadow and stays bright, with no outline (#1091):
  the lift at Fast with `ease-out`, the shadow fading in with the brightening. A ripe crop hops 7 px
  every 6 s, as waiting goods do; a harvest the silo can't take shakes it.
- **Cue:** a ready plot carries no badge or label: its ripe picture and its hop say it, and its name
  says a press harvests it (#1178, as the prototype in #1070). A building or pen with finished goods
  shows a GoodsToken above its art (#1054, #1133). The order stall shows a BellToken while at least
  one order can be delivered, its middle on the art's upper left corner, 0.1 of its width in and
  0.25 of its height down, with no count (the Orders tile's badge has it); a tap opens the order
  board, as the stall does, and the bell pops away when the last ready order goes (#1275). "Barn
  full!" rises to the right of the building, or to the left where the right has no room.
- **Onboarding hints (#1439, decided in #1294):** until the farm feeds its first animal, a HintTag
  says the step that waits. On the field it hangs under a plot, its arrow on the front corner, the
  plot that fits nearest the middle of the first view: "Tap a plot to plant wheat", "Plant the other
  plots too", "Ripe! Tap it, or swipe across the field", or the plot's time left. While the crop
  bubbles are open it hangs under their plot. It lies over every lot and Buy tag, moves with the
  map, and is never drawn under its real size. It hides while the save note, a dialog, a panel or a
  growing plot's time left is open, and during a drag that plants or harvests. The farm alone says
  which step waits, so a reload keeps it. Off the field it says "You can deliver an order" at the
  Orders tile and, while the order stall is on screen, under the stall too (admin, 26 Dec 2026), the
  one step with two tags; and from Level 2 "Buy your first building" over the feed mill's ghost,
  hidden while a lot's offer is open. As that last one first shows on a visit, the map glides at its
  own zoom to bring the mill's lot to the middle, 0.4 down what the HUD leaves, unless the lot, the
  tag and its Buy tag already fit in view. It is the onboarding's only glide; after a reload it
  comes with the mill's first tag, whichever step that is. The first level-up dialog takes the order
  board's place, so a new player closes one dialog, not two. Then (admin, 22 Dec 2026): "Make
  chicken feed here" under the mill, "Now buy the chicken pen" over the pen's ghost, "Feed ready in
  45 s" and "The feed is ready. Collect it" under the mill, and "Tap a chicken to feed it, or drag
  the feed across them" over the pen, above its feed bubble. Short of wheat for the feed, the
  field's steps come back. Feeding ends the hints with one success toast, "You've finished the
  introduction. Keep playing to take care of your farm.", and the browser remembers it, so they stay
  away once the eggs are sold; a new farm starts them over.
- **Pens (#1263, decided in #1056):** a pen is fed on the map, never in a panel. Its animals stand
  in it as MapAnimals, each on its own patch, so none covers another, but for two pairs that overlap
  a little, chickens 2 and 5 and cows 2 and 3 (#1241, ADR-0010 6c); each hungry one thinks of its
  feed, and the feed bubble (a ThoughtBubble) waits over the trough with the barn's count. A tap on
  the bubble or a hungry animal feeds one, which the feed flies to; a drag from either across the
  animals feeds each one it passes, and holding it over the pen feeds one at once and then one every
  450 ms until every animal has eaten or the sim refuses. Running out mid-drag says the sim's reason
  once, rising at the pointer. Short of feed, the bubble and the thoughts show only the feed, faded,
  and a tap on either opens the pen's panel; nothing on the map shows the feed mill (#1371). The
  pen's badge is its product on the way in a RingBadge, and a desktop hover on the badge grows the
  head of a HoverCard out of it, with no queue: the animals are the queue. A press on the pen, its
  parts, its badge or a fed animal opens its panel beside it, as a facility's: its animal in small
  and its product line, "Where chicken feed comes from" as a Chain, the hint line and the upgrades;
  short of feed, "No chicken feed left." and the one red, "Make chicken feed", which opens the
  mill's panel as its Chain stop does, while the map glides the mill and its panel into view (400
  ms, `ease-in-out`). On a phone the pen's own panel glides the pen to the top middle, over the
  sheet.
- **A pen's upgrades (#1527; admin, 28 Dec 2026):** two UpgradeRows under a hairline, the trough and
  the animals, ruled by an `edge` divider. Each prints what the pen has and what the next step
  brings, in content's numbers ("Holds 5 → 10 portions", "Feeds them while you're away."), so
  neither has a Tooltip or an ⓘ. A larger trough stores feed, which the animals eat by themselves:
  the panel's row meters how much, and the pen's hover card shows it in a SupplyPill, never the map
  (admin, 27 Dec). Once every animal has eaten, the feed bubble waits there at rest while the trough
  has room and the barn holds feed. A tap on it fills the trough; a hold over the pen feeds the
  animals and then fills it. The first trough stores nothing. Buying plays a LeafBurst in the pen: a
  larger trough drops in with its new sack or hay (it falls 96 map px, squashes and settles in 640
  ms, `dropIn`), and a new animal drops onto its spot.
- **Rows in popovers and dialogs:** lists of choices are ruled with `edge` dividers, not boxed, so
  their oatmeal buttons stay visible. Queue slots are oatmeal wells, like spaces waiting for a
  piece. Reasons a button is off are a Reason under it.

## Motion

Calm and unhurried (admin, 4 Dec). The durations are `--duration-*` tokens, used as
`duration-(--duration-base)`:

- **Instant** (80 ms): press feedback.
- **Fast** (150 ms): hover, colour and focus changes, except a map piece's hover brightening, which
  fades over Base with `ease-in-out` (#1189).
- **Base** (240 ms): a popover or panel coming in; a map piece brightening on hover.
- **Slow** (400 ms): dialogs.
- **Fly** (a speed, not one length): each piece of goods flying from the map to the Storage tile at
  the prototype's on-screen speed, 650 ms per 320 px of the flight's length, never under 650 ms and
  never over 1,400 ms, so a far flight still lands before the player loses it (#1054; #1164,
  replacing #1133's fixed 850 ms). The token holds the floor; each Flight sets its own.
- **Cue** (1600 ms, looping): the attention pulse on something ready (`animate-cue`). An attention
  Badge pulses three cycles of it, then rests.
- **Ambient** (2400 ms, looping): the idle bob of things at rest (`animate-ambient`).

Easing is `ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`) for things arriving and `ease-in-out`
(`cubic-bezier(0.65, 0, 0.35, 1)`) for loops and a map piece's hover brightening (#1189).

### Named Rules

**The Still Stall Rule.** The map's motion runs for every player (admin, 14 Dec 2026, #1054;
BASE-03): the goods' wave loops while goods wait, the harvest pitchfork pulses, and the map's glides
(admin, 22 Dec 2026, #1439), the collect flight, the "Barn full!" line, the coin fountain, the
count-up, a pen upgrade's drop and leaves (#1527) and the level-up's crate (#1486) play under
`prefers-reduced-motion: reduce` too, with what they show also in words. The interface's own loops
(`animate-cue`, `animate-ambient`) and the movement and scaling of its primitives still rest under
`reduce`, turned off with `motion-safe:` in that primitive (#611), not by a global 0.01 ms rule.

## Do's and Don'ts

### Do:

- **Do** use the token utilities (`bg-card`, `text-muted`, `rounded-lg`, `shadow-raised`) and never
  a raw hex in a component.
- **Do** put on-accent text on every accent or status fill.
- **Do** use `accent-ink`, not `accent`, for red text.
- **Do** pair every status colour with a word or an icon.
- **Do** use tabular numerals for every number that changes.

### Don't:

- **Don't** use `edge` or a scene colour as text, or as a component's only boundary.
- **Don't** put a second barn-red element on a screen that already has one.
- **Don't** start an interface loop without `animate-cue` or `animate-ambient`, which respect
  reduced motion; the map's own motion (the goods' wave) runs for every player (#1054).
- **Don't** use grey or coloured shadows, or a zero-offset glow.
- **Don't** use all-caps for emphasis.
