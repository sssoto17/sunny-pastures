# Order board (#1147)

- **Issue:** https://github.com/sssoto17/sunny-pastures/issues/1147 (its Resolution is the specification)
- **Approved artifact:** https://claude.ai/artifact/AdbVgcAZyYN3rZDYWa2nAJ (private), version
  `1797455696-a628`, locked by the admin on 17 Dec 2026
- **Approved variant:** the only one left in the file (`#variant-a3`, "Rebalanced"): slips in a grid
  on an oatmeal well, each with its goods side by side, its pay, a bin and Deliver.

It has two frames: a phone (360x720) and desktop (1024x680).

States a build must match, at both sizes: `mixed`, `short`, `empty`, `full`, `tooltip-missing`,
`discard` and `delivered`. `states.json` has the rest.

This folder carries its own copy of the kit's tokens, atoms and kit.js, brought up to main at
`fdb3b4a5` (one dialog header, the Coin, Tooltip, 44 px tile pictures); the art comes from
`../kit/sprites.js`. The crate on the dialog is the art export's `veggie-crate.webp`; here it is a
placeholder.

The farm, the HUD and the map are the ones locked in #1132, drawn as stand-ins: don't build them from
here. The fountain and the count-up are the game's (#1054): keep the game's own components.
