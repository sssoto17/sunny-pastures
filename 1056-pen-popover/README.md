# Pen popover (#1056)

- **Issue:** https://github.com/sssoto17/sunny-pastures/issues/1056 (its Resolution is the specification)
- **Approved artifact:** https://claude.ai/artifact/2u9bPqEYPKhvuaih4e4oAf (private), version
  `1797565116-aa85`, locked by the admin on 20 Dec 2026
- **Approved variant:** H, "all together", the only one left in the file (`#variant-h`):
  - **On the map:** the animals stand on the map, and each hungry one is pale with its own feed
    thought. The feed bubble waits over the trough with the barn's count. Drag the feed across the
    animals to feed each one you pass, or hold it over the pen to keep pouring. A tap on the bubble or
    on a hungry animal feeds one. Every 4 s the feed rings like a bell in its bubble.
  - **Badge and hover:** the pen's badge is the egg on its way, with its progress ring. The desktop
    hover card is the head only, grown from the badge. There is no queue: a pen makes one good.
  - **Panel:** the pen in small and its egg line, then "Where chicken feed comes from": wheat, feed
    mill, chicken feed. Each stop is a round bubble with its label in a tooltip, and the stop that
    holds things up has an amber ring. Then the hint line and the upgrades. Feeding is not in the
    panel; it stays on the map.

It has two frames: a phone (360x720) and desktop (1024x680). Each address starts on the closed map;
`-open`, `-hover` and `-mill` open those views.

States a build must match, at both sizes unless `states.json` says otherwise: `map-hungry`,
`map-short`, `fed-by-sweep`, `refused-mid-drag`, `hover-working` and `hover-idle` (desktop),
`panel-working`, `panel-short`, `panel-coming`, `panel-nomill`, `tooltip-feed` (desktop) and `mill`.
`states.json` has the rest, and `motion.json` has every motion.

## Since the artifact

- A drag closes the hover card and none opens while the mouse button is down: the card would sit
  over the animals being fed. It was found while shooting the states, after the approval.
- A "Last feed" state (one feed, three hungry chickens) was added for the refusal strip.

## What is not decided here

- **Where the animals stand.** Their places in the pen are a guess, left to #1238.
- **The cow.** The game has no cow picture; the cow here is a stand-in drawing.
- **The mill panel.** It is #1055's, unchanged. The admin said it needs no "Back to the chicken pen"
  button, but that is #1055's panel to change, not this one.
- **Reduced motion.** The feed's bell nudge runs under reduced motion by the admin's decision: it is
  the one sign that the feed can be picked up. That misses WCAG 2.3.3 (AAA); the build keeps it short
  and small.

## Files and art

This folder carries its own copy of the kit's tokens, atoms and kit.js, because they differ from the
branch's `kit/`. The art comes from `../kit/sprites.js` (placeholders). `parts.js` is the pens' parts
from #952, with the game's sizes and places.

`art.js` shows the game's own props and chicken when you add `?art=<base>`, where `<base>` is a folder
or URL holding the art export's `props/` and `farm-animals-hd/`. Without it, or when a file is
missing, the placeholders stay. Never commit the art itself: the repo is public.
