# Order stall bell (#1231)

- **Issue:** https://github.com/sssoto17/sunny-pastures/issues/1231 (its Resolution is the specification)
- **Approved artifact:** https://claude.ai/artifact/FEMVS8Uy3CFZiuQBJL8ZBj (private), version
  `1797797241-1a40` (round 3), locked by the admin on 20 Dec 2026
- **Approved variant:** A, the bell alone, with the round 3 choices fixed in the file (the choice chips
  are gone):
  - **The look:** the goods token's round linen pill (the same shadow, 44 px minimum, and its size kept
    at every zoom) holding a handbell in place of a good's picture. The handbell is a simple icon in
    lucide's style, its bell filled with the scene's gold, tilted 20deg to the left at rest. No count on
    it: the Orders tile's badge carries the number.
  - **The place:** the pill's middle on the stall art's upper left corner, 0.1 of the art's width in
    from its left edge and 0.25 of its height down from its top, so it overlaps the stall a little.
  - **When:** only while at least one order can be delivered (as #1217's slips judge it). A tap opens
    the order board.
  - **The ring:** the pen feed's ring exactly (#1056): every 4 s, first 1 s after it shows, about 0.9 s
    of movement, also under reduced motion.

It has two frames: a phone (360x720) and desktop (1024x680). `#a-<frame>-<none|one|two|three>` fixes the
count; `-panned` brings the stall into view, `-board` opens the order board.

States a build must match, at both sizes: `ready-one`, `ready-three`, `none-ready`, `board-open` and
`delivered-last`; `starting-view` shows where the stall sits at the game's starting zoom. `states.json`
has the steps, and `motion.json` has every motion.

## Since the artifact

- "Pan to the stall" is now part of the address (`-panned`), so changing the count keeps the stall in
  view; the artifact panned without it. Only the prototype's own controls changed.
- The ring is a CSS animation with the feed's own keyframes (880 ms of movement in 4 s), where the
  artifact computed the same keyframes in script so its timing could be chosen.

## What is not decided here

- **The order board.** The board here is a stand-in; its look is #1147's.
- **The stall's place on the map.** At the starting view the stall is cut by the desktop's left edge
  and off the phone's screen; the Orders tile's badge is the sign then. Moving the stall or the starting
  view is not part of this.
- **Reduced motion.** The ring runs under reduced motion by the admin's decision, as the feed's does.
  That misses WCAG 2.3.3 (AAA); the build keeps it this short and small.

## Files and art

The kit is the branch's `../kit/` (tokens, atoms and kit.js are the same as the artifact's). `chrome.css`
is the 1056 prototype's page chrome. The art is the kit's placeholders: the stall's carrot basket prop
is left out, since the kit has no placeholder for it. Never commit the art itself: the repo is public.
