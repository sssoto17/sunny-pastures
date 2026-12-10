# Research: UI conventions of casual mobile farming and idle sims

Ticket: #1000, part of the UX overhaul wayfinder (#999); feeds the UI critique (#1003).
Researched 10 Dec 2026.

**Question.** What are the established UI conventions of casual mobile farming and idle sims that a
UI critique of Sunny Pastures should check the game against?

**Scope.** Conventions only. No game's look, names, art or layout is recorded here to be copied; the
output feeds an original design (`PRODUCT.md`, "Licensed art only"; `DESIGN.md`).

## How to read this

Each topic says what is **near-universal**, what **varies**, and **why it works**. Every claim is
tagged with how well it is sourced:

- **[P] Primary**: a platform guideline, a standard, or peer-reviewed or first-party research (Apple
  HIG, Android / Material, WCAG, W3C, NN/g studies, Steven Hoober's observation studies, CHI papers).
- **[D] Developer**: a first-party statement by the people who made a farming or idle game, or a
  practitioner talk or write-up (GDC talks, studio interviews, Epic's mobile design guide).
- **[O] Observed**: a pattern shared across the genre for which no primary write-up was found. These
  are the genre's common vocabulary, recorded from general familiarity with the genre; treat them as
  hypotheses for the critique to check against players, not as rules.

Honest limit: the farming genre has few public UI write-ups. Studios publish economy and live-ops
talks, not HUD rationales, so the genre-specific rows lean on [O], and the "why it works" reasoning
leans on the platform guidelines and HCI research underneath them.

A unit note: on phones, browsers map one CSS pixel to about one iOS point or Android dp, roughly
0.16 mm, so 44 CSS px is about 7 mm and 56 CSS px about 9 mm. This is an approximation; physical size
varies by device.

---

## 1. HUD and resource bar

**Near-universal**

- A persistent strip along the **top edge** shows the player's standing: level with an XP bar,
  then the currencies (soft currency, and the rare currency if there is one). [O] Epic's mobile
  guide states the general rule behind it: information "like maps, timers, and scores belong at the
  top center, or should be collapsible", while "the thumb zone (the bottom corners of the screen) is
  where primary actions take place" [D: Epic]. Apple's layout guidance agrees on reading order:
  "place the most important items near the top and leading side" [P: HIG Layout].
- **Level on the leading side, currencies on the trailing side.** [O]
- Every currency number has an **icon beside it**, uses tabular figures, and animates when it
  changes (counts up, or pulses as goods arrive). [O] The genre's draw is "constant positive growth
  and feedback" where everything is "going up" (Pecorella, GDC 2015, reported in Game Developer)
  [D: Parkin].
- The HUD respects the **safe area** (notches, rounded corners, home indicator). [P: HIG Designing
  for games; HIG Layout]
- **Storage is a capacity**, shown as `used / max` or a fill meter, reachable from the HUD or from
  the storage building on the map. Storage caps that fill up and are raised by upgrading are a
  documented staple of the genre (Koistila, Game Developer, 2014) [D: Koistila].

**Varies**

- Whether currencies are **tappable** (open a shop or a breakdown) or display-only.
- Whether storage lives **in the HUD** or only **on the map** as a building.
- Whether the HUD is a **single bar** or **separate pills** per value.
- How much the HUD **collapses** in context: Epic recommends HUDs that "expand and collapse based on
  what the player is doing", with "no more than 5–6 active controls" visible at once [D: Epic].

**Why it works.** Status that sits passively near the top can be read at a glance without acting:
Apple's feedback guidance is to "display status information in a passive way so that people can view
it when they need it" [P: HIG Feedback]. Keeping it out of the bottom corners keeps it out of the way
of the thumb and of the actions placed there [D: Epic].

## 2. Order and request boards

**Near-universal** [O]

- A **grid of order cards**, each showing the goods asked for as pictures with a `have / need`
  count, and the **reward** (coins, XP, sometimes an item) as icons with numbers.
- A clear **ready-to-deliver state** per card (a check, a highlight), and an **attention badge** on
  the board's entry point counting deliverable orders, so the player can see from the main view that
  something is ready.
- **Discard or skip** an order, followed by a **cooldown** before a replacement appears, shown as a
  timer in the empty slot.
- **No failure for ignoring orders.** In the calm end of the genre, missed or ignored orders cost
  nothing; one farming game's own help pages describe its board this way (a new order is always
  available; nothing accumulated is lost) [D: Century Games help centre].

**Varies**

- Board as a **map building** that opens a sheet, or a **HUD button**, or both.
- **Timed** orders (a vehicle that leaves) vs **untimed** orders that wait. Timed orders add urgency,
  which our product principles rule out (`PRODUCT.md`, principle 4).
- Whether a card can be delivered **from the card** in one tap or only from a detail panel.
- Whether the board **filters** to orders that can be filled now. One guide describes a split
  between "orders that can be fulfilled immediately" and the full board [O].

**Why it works.** The order board turns production into goals: it tells the player what to make next
without a quest log. Showing need against have on the card is status "near the items it describes",
so the player doesn't have to open storage to check [P: HIG Feedback]. A discoverability failure is
reported in player feedback on small farming games: players miss that orders can be opened at all
unless there is a visual cue on the entry point [O: itch.io comments, weak evidence].

## 3. Build, upgrade and production dialogs and queues

**Near-universal** [O, except where noted]

- **Tap the building on the map** to open its production UI; the UI names the building and shows
  its recipes.
- **Recipe tiles** show the output picture, the inputs with `have / need`, and the duration. A
  recipe the player cannot afford is still **visible but marked** (dimmed, with the missing input
  highlighted), not hidden.
- A **queue of slots**: the running item with a **progress bar and time left**, waiting items, and
  **empty slots** that look like spaces waiting to be filled. Extra slots are a common upgrade.
- **Finished items wait in the building** (or in an output tray) until collected; the building
  shows a ready cue on the map.
- **Skip with a rare currency** shows its price on the button. Timers sped up with premium currency
  are documented for the genre [D: Koistila]; in Sunny Pastures the rare currency is earned in play
  only (`PRODUCT.md`, SHOULD-06).
- **Upgrade panels** show *current → next* values side by side (capacity, speed, slots), the cost,
  and the level required.
- **Locked content is shown with its unlock level**, so levelling up has visible goals. "Items
  unlocking at certain levels" is listed as a genre driver of curiosity [D: Koistila]; XP from
  actions unlocking "new ways to produce resources" is described by the original product lead of a
  leading farming game [D: Katkoff interview].

**Varies**

- **Modal sheet** vs **popover anchored to the building** vs a **radial menu** around it.
- Whether a recipe is queued by **tap** or by **drag onto the building**.
- Whether collecting is **per building** or **collect-all**.
- Whether the queue runs **one at a time** or several slots in parallel.

**Why it works.** Production UIs are short, scoped tasks related to what is on screen, which is what
sheets and popovers are for [P: HIG Sheets; HIG Modality: "Aim to keep modal tasks simple, short,
and streamlined"]. Showing unaffordable recipes with the reason teaches the production chain and
gives the next goal, where hiding them would hide the goal [P: HIG Feedback: "Show people when a
command can't be carried out and help them understand why"]. Idle games move players "from playing
to planning" (Alharthi et al., CHI 2018) [P]; a visible queue with time left is the planning surface.

## 4. Collect and harvest feedback

**Near-universal** [O]

- A **ready cue on the map** over the thing that is done (a bubble, an icon, a bounce), so the map
  itself says what needs the player.
- **Tap to collect**; on fields, often **drag across** tiles to harvest or plant several at once.
  First-party developers of a leading farming game name "the touch controls for simple actions like
  weeding or sowing crops" as the moment the concept worked [D: PocketGamer.biz 2022].
- The collected goods **fly from the source to their destination** in the HUD (the coin meter, the
  storage button), and the destination **ticks up** as they land, often with a floating `+n`.
- **Sound and, on phones, a light haptic** on collect.
- When storage is **full**, collecting is refused at the source with a message that names the
  store and offers the way out (open storage, upgrade it). [O]

**Varies**

- How much **juice**: particles, squash and stretch, screen shake (rare in calm games).
- Whether goods fly **one by one** or as a **single bundle with a count**.

**Why it works.** The flight connects cause and effect: it shows *where* the goods went, which
teaches the HUD's meaning. Game-feel research calls this amplification: juicing "aims to empower the
player and make feedback clearer by signaling how important game events are" (Pichlmair & Johansen,
*Designing Game Feel: A Survey*, 2020/21) [P], building on Jonasson & Purho's "Juice it or lose it"
talk [D]. The same survey notes that not all juice is good juice; Apple's guidance is to match
feedback to significance and keep haptics consistent, short, complementary to visuals and optional
[P: HIG Feedback; HIG Playing haptics]. Motion must still be stoppable: WCAG 2.3.3 (AAA) and the Game
Accessibility Guidelines' "Provide an option to turn off / hide background movement" [P].

## 5. Reward and level-up moments

**Near-universal** [O]

- **Level-up is the one interrupting celebration**: a centred card with the new level number, a
  short flourish, and a **list of what unlocked** (new crops, buildings, slots), with one button to
  continue. It appears at a safe moment, not over another task.
- **Order rewards** are shown before delivery (on the card) and **fly to the HUD** on delivery,
  rather than in a confirmation dialog.
- **Small rewards are inline, big ones are moments**: everyday collection never interrupts; level-up
  and first unlocks do.
- **Return after time away** gets a "while you were away" summary of what was produced. Offline
  progress "became standard" in idle games, creating "a celebratory moment every time that you
  return" (Pecorella, GDC 2015) [D: Parkin].

**Varies**

- Whether level-up is a **modal** or a **banner/toast** that expands on tap.
- Whether unlocks link **straight to the new thing** ("Build it") or just list it.
- Whether the away summary is a **pop-up on open** or a **dismissable banner**. Sunny Pastures has
  chosen the banner (`PRODUCT.md`, "Positioning").

**Why it works.** Apple's guidance: "match the significance of the information to the way it's
delivered"; alerts "lose their impact if you use them too often"; and confirm completion only for
"activities that are sufficiently important" [P: HIG Feedback]. A level-up is significant and rare;
a harvest is neither, so it stays inline.

## 6. Refusal and "not enough" states

**Near-universal** [O, with the principles sourced]

- The action stays **visible**; the reason is shown **at the control**, before the tap if possible
  (a dimmed button with the missing input, or a red `have / need`).
- If the player taps anyway, the refusal **says what is short and by how much** ("Need 3 more
  wheat") and **offers the route** to fix it: where it is made, or a shortcut to that building. In
  monetised games the route is usually "buy the missing items with premium currency"; in a game
  without monetisation the route is the production chain.
- **Storage full** is the most common refusal, and it offers *open storage / upgrade*.
- Refusals use **neutral wording**; the game never scolds.

**Varies**

- Disabled button vs **enabled button that explains on tap**. Dimmed controls can be skipped by
  assistive tech and give no reason on touch (there is no hover), so some games keep the button
  live and answer with the shortfall.
- Toast vs inline message vs a small dialog.

**Why it works.** NN/g's error-message guidelines: show the message "close to the error's source",
give "descriptions of the exact problems", "offer some potential remedies", and don't use "phrasing
that blames users" [P: NN/g]. Apple: "Show people when a command can't be carried out and help them
understand why" [P: HIG Feedback]. WCAG 3.3.1 Error Identification and 3.3.3 Error Suggestion (AA)
say the same for forms, and 4.1.3 Status Messages (AA) requires the message to reach screen readers
without moving focus [P: WCAG 2.2].

## 7. Tap-target sizes and thumb reach

**Near-universal** [P]

- Platform minimums: **44 × 44 pt** on iOS ("a hit region of at least 44x44 pt"; 28 × 28 pt is the
  floor for games) [P: HIG Buttons; HIG Designing for games]; **48 × 48 dp** on Android ("Larger is
  even better") [P: Android accessibility]; physical **about 1 cm × 1 cm** (NN/g) [P: NN/g Touch
  target size].
- WCAG 2.2: **24 × 24 CSS px** at AA (2.5.8, with a spacing exception: a 24 px circle centred on a
  smaller target must not hit another target), **44 × 44 CSS px** at AAA (2.5.5); W3C encourages
  2.5.5 "for important links and controls" [P: W3C Understanding 2.5.8].
- **Spacing counts as much as size**: Apple suggests about 12 pt of padding around bezelled
  elements and 24 pt around unbezelled ones [P: HIG Accessibility]; NN/g: targets "must first be big
  enough, and then also spaced well enough" [P: NN/g].
- Game Accessibility Guidelines, basic tier: "Ensure interactive elements / virtual controls are
  large and well spaced, particularly on small or touch screens", and make accuracy-dependent menu
  items "stationary" (intermediate) [P: GAG].

**Thumb reach (what the evidence actually says)**

- Grips: of 780 people seen touching their phones, 49% used one hand, 36% cradled it, 15% used two
  hands; people switch grips often [P: Hoober 2013].
- Hoober's later work: people tap **most accurately at the centre**; targets can be about **7 mm in
  the centre** but need about **12 mm in the corners**; top and bottom edges suit secondary actions
  [P: Hoober 2017]. He later asked readers to ignore his early coarse reach drawings [P: Hoober 2013,
  editor's note]. NN/g calls the claim that bottom sheets improve reach "largely incorrect", since
  the middle of the screen is easiest [P: NN/g Bottom sheets].
- So the robust rule is **not** "everything at the bottom", but: frequent actions near the centre or
  bottom, status at the top, and anything in a corner sized up.

**Varies.** Where the menu or shop buttons go (bottom bar vs top corners vs side rail). Games that put
buttons in top corners make them large tiles.

**Why it works.** Fitts's law: "the time to reach a target depends on the distance to the target and
the size of the target"; small targets cause slips onto neighbours [P: NN/g Touch target size].

## 8. Panels and sheets over the farm view

**Near-universal**

- The farm stays **visible behind** the UI. Short tasks open as a **sheet or popover** over a
  dimmed farm, not a separate screen. [O] Sheets "preserve substantial visibility of the underlying
  information" [P: NN/g Bottom sheets].
- **One sheet at a time.** "Display only one sheet at a time from the main interface"; if a sheet
  leads to another, "close the first sheet before displaying the new one" [P: HIG Sheets]. NN/g: a
  sheet "should not be used on top of other bottom sheets" [P]. A confirmation alert over a sheet is
  the accepted exception [P: HIG Modality, alerts].
- An **obvious close**: a visible close button, tap on the scrim, and Back / Escape. "Always give
  people an obvious way to dismiss a modal view" [P: HIG Modality]; NN/g recommends "a clear Close
  button" rather than relying on the grab handle, and support for Back [P: NN/g].
- **Modal sheets get a scrim**; non-modal panels don't [P: Material bottom sheet docs].
- **No "app inside the app"**: avoid deep hierarchies inside a modal [P: HIG Modality].

**Varies**

- **Bottom sheet** (phone portrait) vs **centred card** (tablet, desktop) vs **side panel**
  (landscape). [O; P: HIG Sheets, iPad "page or form sheet" centred styles]
- Whether a sheet has **detents** (half and full height) or one fixed height [P: HIG Sheets].
- Tabs inside one sheet (inventory with a tab per store) vs separate sheets. [O]

**Why it works.** Keeping the farm visible preserves the player's context and lets the map keep
signalling ("goods set out, waiting"); modality is justified only "when there's a clear benefit"
[P: HIG Modality]. Stacked sheets make players track a stack and confuse "close this" with "close
all" [P: NN/g].

## 9. Onboarding and first-session hints

**Near-universal**

- **Teach by doing, one step at a time, in context**: a pointer or highlight on the next thing to
  tap (plant a field, collect, fill the first order), not pages of instructions. Apple: "Teach
  through interactivity", prefer "a collection of context-specific tips instead of a single
  onboarding flow", and display tips "near that area" [P: HIG Onboarding]; for games, "Teach through
  play" and let people play at once [P: HIG Designing for games]. Game Accessibility Guidelines,
  basic tier: "Include interactive tutorials"; intermediate: "allow reminder of controls during
  gameplay" [P: GAG].
- **Unlock UI as it becomes relevant**: buttons and buildings appear with the level that needs them,
  so the first screen is sparse. [O]
- **Defer everything that is not play**: settings, sign-in, ratings come later [P: HIG Onboarding,
  "Postpone nonessential setup flows"].

**Varies**

- **Guided first session** (a scripted pointer path) vs **no forced tutorial**. The original product
  lead of a leading farming game describes no forced tutorial, missions or quests: players learn by
  exploring, with mechanics logical enough to need no instruction [D: Katkoff interview]. The same
  studio later rebuilt its onboarding because it felt slow to newer players [D: Supercell 2026].
- Skippable tutorial vs non-skippable; Apple recommends optional, and "don't present it again" once
  skipped, with a way to find it later [P: HIG Onboarding].

**Why it works.** People "grasp and retain information better when they can actually perform the
task"; teaching too much at once overwhelms [P: HIG Onboarding]. Celia Hodent's GDC 2016 talk
covers the same ground from cognitive science ("UX of Onboarding and Player Engagement", section
"Learning: Active Tutorials") [D: Hodent, GDC Vault]; its detailed content was not checked for this
note.

## 10. Phone portrait, landscape and desktop

**Near-universal**

- **Layout follows the space, not the device**: decide by size class, not by orientation or device
  type [P: HIG Layout: "Determine layout based on size classes, not device type or orientation"].
  Android's breakpoints: compact width under 600 dp (99.96% of phones in portrait), compact height
  under 480 dp (99.78% of phones in landscape) [P: Android window size classes].
- **Phone landscape is the hard case**: a medium-ish width with a **compact height**, where
  "two pane layouts are not practical" and tall sheets overflow [P: Android]. Games move the HUD to
  the sides or shrink it, and sheets become side panels or full-height cards. [O]
- **Menus must stay usable in both orientations** where supported, "without obscuring other
  content", using relative, not fixed, layouts [P: HIG Designing for games].
- **Wide screens cap sheet width** and centre it (Material's bottom sheet defaults to a 640 dp
  max width) [P: Material bottom sheet docs]; on iPad, sheets become centred form sheets [P: HIG
  Sheets].
- **Pointer and keyboard on desktop**: hover states, keyboard focus, Escape to close; targets can be
  smaller for precise pointers (Apple's macOS minimum is 20 × 20 pt) but touch sizes still apply to
  touch laptops [P: HIG Designing for games; Android accessibility note on pointer input].
- **No orientation lock** for web content unless essential [P: WCAG 1.3.4 Orientation, AA].
- **Reflow to 320 CSS px** without two-way scrolling [P: WCAG 1.4.10 Reflow, AA].

**Varies.** Many mobile farming games lock to one orientation; a browser game cannot (WCAG 1.3.4)
and Sunny Pastures doesn't (`PRODUCT.md`, "Accessibility & Inclusion").

**Why it works.** Players expect the experience "to remain familiar when they rotate their device,
resize a window" [P: HIG Layout].

---

## Implications for Sunny Pastures' critique

Checks the critique (#1003) should run, against the current system in `DESIGN.md`. Each is a
question to answer with screenshots at 360 × 740 portrait, 740 × 360 landscape and 1440 × 900
desktop.

1. **HUD reading order.** Level leads, coins trail, every value has an icon and tabular figures
   (already in `DESIGN.md`). Check the coin meter visibly ticks up as goods land, and the HUD stays
   within the safe area in both phone orientations.
2. **HUD actions vs status.** Orders and Storage are tiles in the top-right corner: the hardest
   one-handed spot. At 56 px (about 9 mm) they are under Hoober's ~12 mm for corners. Check
   reachability on a real phone and whether they should grow, or move toward the bottom edge on a
   phone.
3. **Every touch control is at least 44 CSS px.** `sm` buttons (32 px) and the PickTile's 28 px
   corner discard pass WCAG 2.5.8 AA only via spacing; check where they appear on touch layouts,
   and that the 28 px corner × doesn't sit within 24 px of another target.
4. **Order board.** The Orders tile's badge counts deliverable orders (it does: "Orders 2 to
   deliver"); check that a card shows ready-to-deliver at a glance without picking it, and that no
   order wording creates urgency.
5. **Production queues.** Check each production UI shows recipes that can't be afforded (not
   hidden) with the missing input marked, the running item's progress and time left, empty slots as
   wells, and finished goods waiting with a map cue.
6. **Locked content shows its unlock level.** Check the player can see what the next Level brings.
7. **Collect feedback.** Goods fly to the HUD destination they belong to (coins to the coin meter,
   goods to Storage), with a `+n`; under reduced motion the count still updates and a non-motion
   cue remains.
8. **Level-up moment.** Check there is one, that it lists what unlocked, appears only when no other
   dialog is open, needs one tap to continue, and is the only interrupting celebration.
9. **Refusals.** Every "not enough" says what, how many, and where to get it; storage-full offers
   Storage; wording is neutral; reasons are visible before the tap on touch (no hover-only
   tooltips); the danger toast reaches screen readers as a status message (WCAG 4.1.3).
10. **One sheet at a time.** No dialog opens a second sheet; only a confirmation alert may sit over
    a sheet (the order board's discard confirm is that case). Every sheet closes by its close
    button, the scrim and Escape / Back.
11. **The farm stays visible.** Check how much of the map each dialog covers on a phone, and
    whether the SheetDialog (38 rem on a phone) fits a 360 px-tall landscape screen or becomes a
    side or full-height layout there.
12. **First session.** Check a new player is led by in-context hints to the first plant, collect
    and order delivery, without pages of text; that hints sit near the thing they point at; that
    the UI is sparse at Level 1; and that a skipped hint can be found again.
13. **Away summary.** The banner shows what the farm made, with collection one tap away, and never
    blocks the farm (`PRODUCT.md`, MUST-07).
14. **Desktop.** Sheets cap their width and centre; hover and keyboard focus are visible; Escape
    closes; nothing relies on hover alone.
15. **Calm check.** Across all of the above: no countdown alarms, no failing timers, no nagging
    badges, and attention cues rest after their three pulses (`DESIGN.md`, Badges).

## Sources

Platform guidelines and standards [P]

- Apple Human Interface Guidelines (read 10 Dec 2026 via developer.apple.com):
  [Designing for games](https://developer.apple.com/design/human-interface-guidelines/designing-for-games),
  [Accessibility](https://developer.apple.com/design/human-interface-guidelines/accessibility),
  [Buttons](https://developer.apple.com/design/human-interface-guidelines/buttons),
  [Layout](https://developer.apple.com/design/human-interface-guidelines/layout),
  [Sheets](https://developer.apple.com/design/human-interface-guidelines/sheets),
  [Modality](https://developer.apple.com/design/human-interface-guidelines/modality),
  [Feedback](https://developer.apple.com/design/human-interface-guidelines/feedback),
  [Onboarding](https://developer.apple.com/design/human-interface-guidelines/onboarding),
  [Playing haptics](https://developer.apple.com/design/human-interface-guidelines/playing-haptics).
- Android Developers, [Make apps more accessible](https://developer.android.com/guide/topics/ui/accessibility/apps)
  (48 dp targets) and [Use window size classes](https://developer.android.com/develop/ui/compose/layouts/adaptive/use-window-size-classes).
- Material Components for Android, [Bottom sheet docs](https://github.com/material-components/material-components-android/blob/master/docs/components/BottomSheet.md)
  (modal vs standard, scrim, 640 dp max width, 48 dp drag handle).
- W3C, [Understanding SC 2.5.8 Target Size (Minimum)](https://www.w3.org/WAI/WCAG22/Understanding/target-size-minimum.html);
  WCAG 2.2 SC [1.3.4](https://www.w3.org/WAI/WCAG22/Understanding/orientation.html),
  [1.4.10](https://www.w3.org/WAI/WCAG22/Understanding/reflow.html),
  [2.3.3](https://www.w3.org/WAI/WCAG22/Understanding/animation-from-interactions.html),
  [2.5.5](https://www.w3.org/WAI/WCAG22/Understanding/target-size-enhanced.html),
  [3.3.1](https://www.w3.org/WAI/WCAG22/Understanding/error-identification.html),
  [3.3.3](https://www.w3.org/WAI/WCAG22/Understanding/error-suggestion.html),
  [4.1.3](https://www.w3.org/WAI/WCAG22/Understanding/status-messages.html).
- [Game Accessibility Guidelines, full list](https://gameaccessibilityguidelines.com/full-list/).

Research [P]

- Steven Hoober, [How Do Users Really Hold Mobile Devices?](https://www.uxmatters.com/mt/archives/2013/02/how-do-users-really-hold-mobile-devices.php),
  UXmatters, 2013 (with the 2017 editor's note), and
  [Design for Fingers, Touch, and People, Part 1](https://www.uxmatters.com/mt/archives/2017/03/design-for-fingers-touch-and-people-part-1.php),
  UXmatters, 2017.
- NN/g: [Touch Targets on Touchscreens](https://www.nngroup.com/articles/touch-target-size/);
  [Bottom Sheets](https://www.nngroup.com/articles/bottom-sheet/) (Laubheimer, 2023);
  [Error-Message Guidelines](https://www.nngroup.com/articles/error-message-guidelines/).
- Pichlmair & Johansen, [Designing Game Feel: A Survey](https://arxiv.org/abs/2011.09201),
  arXiv 2020 (abstract read).
- Alharthi et al., [Playing to Wait: A Taxonomy of Idle Games](https://doi.org/10.1145/3173574.3174195),
  CHI 2018 (abstract-level claims only; the PDF could not be read in this session).

Developer statements and practitioner sources [D]

- Epic Games, [Designing for mobile in Fortnite](https://dev.epicgames.com/documentation/fortnite/designing-for-mobile-in-fortnite).
- Simon Parkin, [The rise of games you (mostly) don't play](https://www.gamedeveloper.com/design/the-rise-of-games-you-mostly-don-t-play),
  Game Developer, 2015, reporting Anthony Pecorella's GDC talk.
- Pete Koistila, [Game monetization design: Analysis of Hay Day](https://gamedeveloper.com/business/game-monetization-design-analysis-of-hay-day),
  Game Developer, 2014 (genre mechanics only; nothing about its look is used here).
- Michail Katkoff, [Behind the Success of Hay Day](https://www.deconstructoroffun.com/blog//2013/01/behind-success-of-hay-day.html),
  Deconstructor of Fun, 2013 (interview with the original product lead).
- PocketGamer.biz, [Supercell: looking back on 10 years of Hay Day, part one](https://www.pocketgamer.biz/supercell-looking-back-10-years-of-hay-day-part-one/),
  2022; Supercell, [Nothing bad happens in Hay Day](https://supercell.com/en/news/nothing-bad-happens-in-hay-day/), 2026.
- Century Games help centre, [Daily orders / order board](https://centurygames.helpshift.com/hc/en/3-family-farm-seaside/faq/1472-daily-orders-order-board).
- Celia Hodent, [The Gamer's Brain, Part 2: UX of Onboarding and Player Engagement](https://gdcvault.com/play/1022951/),
  GDC 2016 (talk listing only; content not reviewed).
- Martin Jonasson & Petri Purho, "Juice it or lose it", 2012 talk (via the Pichlmair & Johansen
  survey; not watched).

Not reachable in this session: the Game UI Database (403), Material 3's site (client-rendered, no
text), and Stanislav Stankovic's "Simulation games: quirks of genre" (403).
