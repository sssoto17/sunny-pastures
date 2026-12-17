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
is primary (#612). The attention badges on the map are an exception: each marks a different thing
that is ready. The order board is another (#1147): every ready order's Deliver is barn red, because
each is an equal choice and a player reads which orders can go at a glance; a short order's Deliver
is switched off, with no fill.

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

- **Display** (Fredoka 600, 1.953rem / 31.25 px, 1.2): the level-up dialog's heading.
- **Headline** (Fredoka 600, 1.5625rem / 25 px, 1.25): dialog titles.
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

- **HUD:** the player's own board along the top edge, in pieces rather than one card. On the left,
  the Level meter (#907): a linen pill with a hedge-green Level token over its left end, the XP bar
  and `n / m XP`; under it, the note that the farm is saved in this browser only (MUST-09.3). On the
  right: the coin meter (the Coin on a pill), then the Orders and Storage tiles, Storage at the edge
  (#911). On a phone the Level and the coins share the first row, the note and the tiles the second.
- **Storage dialog (#911):** the Storage tile opens a TabbedDialog, "Storage" in its header, with a
  tab per store, Barn first. Each tab holds a grid of oatmeal tiles, one per good (picture, name,
  `×n` in the corner), and an oatmeal sidebar the panel's full height on the right (a band across
  the top on a phone) with the store's picture and its meter. The store's level and upgrade button
  will join the sidebar with #866.
- **Order board (#1147):** the Orders tile shows the veggie crate, with a badge counting the orders
  ready to deliver, and opens a SheetDialog over the map, which never moves: "Orders" in its header
  with a summary ("2 ready to deliver", "None ready yet" or "Next order in 34 s"), and the crate
  standing on its top left corner. The slips sit in an oatmeal well, two across on a phone and three
  on a wider screen, each slot in its own place: orders never move between slots. Every slip is an
  OrderSlip, one height whatever it holds. An order's goods stand side by side as GoodCounts, its
  pay is one quiet line (the Coin and the XP sprite with their numbers) under a dashed seam, and its
  foot is the bin beside a wide Deliver. A ready order is a raised linen slip with a barn red
  Deliver; a short one is flat and its Deliver is switched off, with no fill. Deliver delivers in
  one tap, with the coin fountain and count-up (#1054), and the slip turns into the wait for its
  next order. The bin turns the slip into "Discard order?" and the Level's wait, with a brick
  Discard on top and Keep it where Deliver was, so a double tap discards nothing; Escape keeps the
  order first, then closes the board.
- **Map controls:** zoom in, zoom out and recentre on a small linen tray in the bottom right corner,
  clear of the home bar (`env(safe-area-inset-bottom)`).
- **Toasts:** bottom centre, 4.25 rem above where the map controls' tray sits
  (`max(0.75rem, env(safe-area-inset-bottom))`), so they clear the tray at 360 px: 5 rem up with no
  home bar, and higher with one (#847).
- **Popovers and dialogs** on demand; the HUD sits at `z-40`, under the dialogs' scrim (`z-50`).
- **What the HUD covers:** the HUD measures its own box (a strip across the top or a corner card)
  and publishes it through `Game`'s layout context. The map centres the farm in what is left, and
  pans a lot that gets keyboard focus out from under the HUD (WCAG 2.4.11). On a short screen (under
  32 rem tall) the HUD scrolls, and popovers scroll inside the height React Aria gives them, so no
  button falls off the screen (WCAG 1.4.10).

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
- **Refused:** faded like a disabled button but still focusable (`aria-disabled`), so the light
  Tooltip on it can say why on hover, focus or a press (the panel's upgrade, #1144).
- **Wide:** the row's whole width at 52 px tall, its content centred, in place of a size: a panel's
  last action under a hairline, like the facility panel's "Upgrade to tier 2 | 60" with a 1 px
  divider before the price (#1144).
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
standing on the map rather than on a card (a lot's cue or price), casts a soft warm drop shadow that
follows its pill.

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
  cover it. A tap on a bubble shows no picture. A harvest with a mouse shows the shovel (a
  ToolCursor).
- **Tooltip (#1091):** a few words on a light card above its trigger, 8 px away: linen, ink text, 12
  px corners, no border, and the soft layer of the Float shadow without its edge line, so it reads
  lighter than a popover. Hover (after 400 ms) or keyboard focus opens it; on touch its owner opens
  it on a tap for about 2 s. It only adds words to something that already works, such as a locked
  crop's "Reach Level 4 to unlock".
- **Dialog:** a centred linen card (at most 28 rem wide, 24 px padding) over a 40% walnut scrim,
  under the header. It fades in, and scales up from 95% only when motion is allowed. A question the
  game waits on (the first visit's name, #872) can't be dismissed: the header drops its ×, and
  neither Escape nor the scrim closes it. Docked (`placement="dock"`, a facility's panel, #1144), it
  keeps the map in view on a lighter 15% scrim: a 400 px card on the right below the HUD on a
  desktop, sliding in from the right, and a sheet up from the bottom on a phone, at most 64% of the
  screen high, rounded at its top corners. Its header carries the building's picture (40 px) before
  the name, and one muted line under the name ("Tier 1 of 3 · 2 slots"); its padding is 16 px at the
  sides and 14 px between sections, as the prototype's (#1055).
- **Toast:** a raised linen card at the bottom centre, with a quiet close button; up to three stack.
  `showToast(message, { tone })` takes one of three tones, `neutral` by default (#847). Each pairs
  its colour with a leading 20 px icon and the message's words (The Never Colour Alone Rule); the
  icon is hidden from screen readers, since the words carry the meaning.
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
px wide and centred on a wider screen, and on a phone the screen's width less 16 px a side, from 112
px below the top, so the coin meter stays in view, to 24 px above the bottom. Art stands on its top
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

The one picture of money (#1051): a gold coin with a stamped rim and a sprig, drawn in the scene
colours. Every price and reward shows it beside its number (16 px in text and on the sale badge, 28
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

### Reason

Why a button is off (#1051; BASE-03): a short line of 14 px text in body colour, not muted, on its
own row under the button. Its wording is the sim's or the feature's sentence.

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

A tool in place of a mouse's cursor over something ready (#1174): the shovel over a ripe plot, at a
CarriedGood's size (40 px) and shadow, centred on the pointer. It pulses with the attention cue
(`animate-cue`, so it rests under reduced motion, while still following the pointer). From the press
it holds still and follows a drag across the field, and the release, or a cancelled drag, gives the
cursor back at once: over a crop still ripe, the shovel returns only after the pointer has left that
plot. A finger gets none, and neither does a plot that is empty or growing, or any plot while the
game reconnects. Hidden from assistive tech, since the plot's name says "Harvest the wheat".

### Meter

The label (bold) and its value in words (muted, tabular) share a line above an 8 px oatmeal track.
The fill is hedge green, which clears 3:1 on the track.

The `hud` variant is the HUD's Level meter (#907): a 48 px hedge-green token, ringed in linen, over
the left end of a linen pill that holds a 12 px track and the value, short (`n / m XP`). Its label
is for assistive tech only, which hears the value in words.

### Tally

A count on a HUD pill (#907): its picture (the drawn coin) stands bare on the pill's left end with a
soft warm drop shadow, and the count is shown in Fredoka on the pill. Its words ("1,234 coins") are
for assistive tech. It shares the Level meter's pill.

### GoodsToken

Finished goods waiting on the map (#1054): standing above its building's or pen's art, its bottom
edge 4 px clear of the picture's top at every zoom (#1133), a linen pill, raised, with up to three
of the pieces' sprites fanned in it, each leaning a little, and "×n" in Fredoka beside them from 2
on. Its tap area is at least 44 × 44 px at every map zoom: it grows back by
`max(1, 1 / --map-zoom)`. Every 6 s its sprites hop 7 px in turn (520 ms each, 90 ms apart). A
collect pops it (to 112%, then to nothing, 220 ms); a refused tap shakes it. Its name says what a
tap does ("Collect 3 bread from the bakery").

### RingBadge

A working building's badge on the map (#1144): a 48 px linen disc with what is being made (a
GoodPicture at `xs`), ringed 4 px by the job's progress in hedge green over a pale linen track, on
the float shadow. It stands over the building's top right while a job runs, and the building
breathes meanwhile (SpriteButton's `breathe`: a slow swell from its base on the ambient beat,
resting under reduced motion). Decoration: the building's name and its hover say it in words.

### HoverCard

A card over the map about one piece (#1144): linen on the float shadow, 30 px at the corner its disc
sits in and 24 px elsewhere (a pill when it is its head alone). Its head is a 48 px disc (a
RingBadge), the name in Fredoka at 18 px and one bold muted line; what follows lines up under the
name. It grows out of its disc, a circle opening to the whole card in 260 ms, for every player (a
jump is harder to follow, #1055). A building's desktop hover stands it with its disc on the badge.

### SlotDisc

One slot of a facility's queue in its hover (#1144): a 48 px disc. The running job is ringed by its
progress as the RingBadge is; a job waiting behind it sits faded in a linen well; a done job stands
raised on the raised shadow; a free slot is a dashed muted well with a "+" (20 px), a button that
turns accent on hover and opens the facility's panel. Its name says the slot in words ("Bread,
running, 2 min left", "Free slot: add a recipe"). A long press on a phone shows the hover's head
alone, centred below the building. In the panel's queue, on a phone only, a word stands under each
disc in 11 px bold: "Add" under a free slot's "+", the time left under the running job in ink,
"Next" under a waiting one, and a green check with "Ready" under a done one (the prototype, admin 14
Dec 2026).

### LoopPill

The Loop's card, in the queue's place in a facility's hover and panel while the Loop is on (#1144):
an oatmeal pill with the looped recipe's picture in a 48 px linen disc carrying the loop mark (a 22
px accent dot with the repeat icon), then each input as its picture (24 px) and "have / need" in
bold tabular figures, a short have in the danger red. While an input is short and no job of the
looped recipe is queued, it is stopped: its pictures grey and fade. Its name says it in words
("Bread, looped, stopped"; "Wheat: 1 of 3"), never in the colour alone. In the panel it ends in a
raised linen "Change ˄" chip ("Change the looped recipe"), which opens the recipes to pick another.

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

### Tray

A small linen tray of IconButtons, raised, in the bottom right corner of its parent, clear of the
home bar: the map's zoom and recentre. Toasts sit 4.25 rem above it.

### The map (#612)

- **Tablecloth:** the loading and error states sit on a sage gingham (`bg-tablecloth`): two bands of
  white at 20% crossing over `ground`. The map never shows it.
- **Field (#950):** the map is a field of grass that runs past the screen: the `grassTile` sprite
  repeated as a background over the lots and a 3-tile margin around them, on a 128 × 74 grid. The
  camera is clamped to it, so its edge never shows.
- **Lot for sale (#950):** no sprite: its footprint's diamond as a dashed `scene-soil` outline, and
  a neutral Badge with a coin and the price where the cue stands.
- **SpriteButton:** a lot's button is only its picture. Hover brightens it and lifts it 2 px when
  motion is allowed; focus is the shared ring. Its hit area is the tile's diamond (#699). A plot
  (#1091) only brightens on hover (brightness 1.1, saturation 1.05), and while its popover is open
  it lifts 6 px over a warm drop shadow and stays bright, with no outline. A ripe crop hops 7 px
  every 6 s, as waiting goods do; a harvest the silo can't take shakes it.
- **Cue:** the attention Badge stands over a ready plot's top corner, like a flag on the piece, with
  its words. A building or pen with finished goods shows a GoodsToken above its art instead (#1054,
  #1133). "Barn full!" rises to the right of the building, or to the left where the right has no
  room.
- **Rows in popovers and dialogs:** lists of choices are ruled with `edge` dividers, not boxed, so
  their oatmeal buttons stay visible. Queue slots are oatmeal wells, like spaces waiting for a
  piece. Reasons a button is off are a Reason under it.

## Motion

Calm and unhurried (admin, 4 Dec). The durations are `--duration-*` tokens, used as
`duration-(--duration-base)`:

- **Instant** (80 ms): press feedback.
- **Fast** (150 ms): hover, colour and focus changes.
- **Base** (240 ms): a popover or panel coming in.
- **Slow** (400 ms): dialogs.
- **Fly** (a speed, not one length): each piece of goods flying from the map to the Storage tile at
  the prototype's on-screen speed, 650 ms per 320 px of the flight's length, never under 650 ms and
  never over 1,400 ms, so a far flight still lands before the player loses it (#1054; #1164,
  replacing #1133's fixed 850 ms). The token holds the floor; each Flight sets its own.
- **Cue** (1600 ms, looping): the attention pulse on something ready (`animate-cue`). An attention
  Badge pulses three cycles of it, then rests.
- **Ambient** (2400 ms, looping): the idle bob of things at rest (`animate-ambient`).

Easing is `ease-out` (`cubic-bezier(0.22, 1, 0.36, 1)`) for things arriving and `ease-in-out`
(`cubic-bezier(0.65, 0, 0.35, 1)`) for loops.

### Named Rules

**The Still Stall Rule.** The map's motion runs for every player (admin, 14 Dec 2026, #1054;
BASE-03): the goods' wave loops while goods wait, and the collect flight, the "Barn full!" line, the
coin fountain and the count-up play under `prefers-reduced-motion: reduce` too, with what they show
also in words. The interface's own loops (`animate-cue`, `animate-ambient`) and the movement and
scaling of its primitives still rest under `reduce`, turned off with `motion-safe:` in that
primitive (#611), not by a global 0.01 ms rule.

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
