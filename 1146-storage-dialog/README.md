# Storage dialog (#1146)

- **Issue:** https://github.com/sssoto17/sunny-pastures/issues/1146 (its Resolution is the specification)
- **Approved artifact:** https://claude.ai/artifact/T83NVoX4pXpXDZA7xvfnjP (private), version
  `1797795147-74a3`: the admin approved `1797793595-d0af` on 20 Dec 2026; this version adds two motion
  fixes only (a meter's fill grows on Upgrade, as its transition meant to; the scrim fades in on open
  only, not on every press)
- **Approved variant:** the only one left in the file (`#variant-c1`, "The store is a pick"): one grid
  of every good in the order board's frame; the barn and silo cards on top are picked like a good, and
  the details then show that store with one wide Upgrade and "Increase capacity 75 → 100" under it.

It has two frames: a phone (360x720) and desktop (1024x680).

States a build must match, at both sizes: `stocked`, `store`, `store-full`, `confirm`, `locked`,
`short`, `max`, `empty` and `good`. `states.json` has the rest.

This folder carries its own copy of the kit's tokens, atoms and kit.js, brought up to main at
`b1fee691` for round 2 (the header with a picture, the Dialog's dock, the order board's SheetDialog,
the slimmer Tally, Button's raised and wide, the flight's 650 ms token); the art comes from
`../kit/sprites.js`.

`proposal.css` is the Meter atom change the admin approved on 20 Dec 2026: a card meter's fill is
honey brown from 80% full and brick when full. It is its own build issue and lands before this one.

The farm, the HUD and the map are the stand-ins of #1132 and #1147: don't build them from here. The
goods' flight to Storage, its bump and "+n", and "Barn full!" are #1054's: keep the game's own
components. The page's own addresses (`#c1-phone-full-store`) still work, as `address.js` reads them.
