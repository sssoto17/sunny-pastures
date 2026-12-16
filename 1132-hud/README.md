# HUD: the save note and the phone layout (#1132)

- **Issue:** https://github.com/sssoto17/sunny-pastures/issues/1132 (its Resolution is the specification)
- **Approved artifact:** https://claude.ai/artifact/KVag2i6JpYsbH2S6oRmuCY (private), version
  `1797423530-5877`, locked by the admin on 16 Dec 2026
- **Approved variant:** the only one left in the file (`#variant-2`, "Approved"): round 10's player
  panel 2 with coin meter A.

It has three frames: a phone upright (360x720), a phone on its side (720x360) and desktop (1024x680).
`shoot.mjs` shoots all three by default.

States a build must match, at every size: `everyday`, `xp-card`, `first-visit`, `long-name` and
`refused`. `states.json` has the rest.

The farm on the map, the Storage dialog and the order board's message are stand-ins: don't build from
them. The picture avatar (`picture`) only shows that a picture fits; the game has no avatar pictures yet.
