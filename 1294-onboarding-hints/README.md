# Onboarding hints (#1294)

- **Issue:** https://github.com/sssoto17/sunny-pastures/issues/1294 (its Resolution is the specification)
- **Approved artifact:** https://claude.ai/artifact/3YhqptavpQ7gokwmU2tRzU (private), version
  `1797963494-8781`: the admin chose A, "Tag on the piece", on 22 Dec 2026. This folder keeps only
  that variant; the artifact also holds B (a note in the corner) and C (a hand that shows the
  gesture), which were not chosen.
- **Approved variant:** the only one left in the file (`#variant-a`): a few words hang on the thing to
  press next, from planting the first wheat to buying the first building.

It has two frames: a phone (360x720) and desktop (1024x680).

States a build must match, at both sizes: `first-visit`, `plant`, `crop-strip`, `more`, `growing`,
`ripe`, `deliver`, `board-open`, `buy` and `done`. `states.json` says what each shows. `motion.json`
has the motions: `tag-in`, `tag-out` (none, it goes at once) and `to-first-building` (the map glides
to the feed mill).

The page uses the shared kit at `../kit/` (tokens, atoms, kit.js, placeholder sprites); it was made
with the same `tokens.css`, `atoms.css` and `kit.js`. `proposal.css` is empty: no token changes, and
the tag is one new atom, drawn in `proto.css` under "THE HINTS".

Wheat grows ten times faster here than in the game, and the times shown are the game's. The map, the
HUD, the crop bubbles, the order board, the lots for sale and the level-up dialog are stand-ins: don't
build them from here. The stall's bell is drawn over the feed mill's Buy tag here; the game draws the
Buy tag over the bell. The artifact also has the carrot basket on the map, which has no placeholder.
