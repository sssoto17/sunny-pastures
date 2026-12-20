# Unbought lots (#1240)

- **Issue:** https://github.com/sssoto17/sunny-pastures/issues/1240 (its Resolution is the specification)
- **Approved artifact:** https://claude.ai/artifact/BH4jfgHszWYMdQ5nCG8k4Z (private), version
  `1797806390-6809`: the admin chose C on 20 Dec 2026 and approved round 2's "tag below the lot". This
  folder keeps only that variant; the artifact also holds A, B and C1, which were not chosen.
- **Approved variant:** the only one left in the file (`#variant-c`, "Tag below the lot"): a lot you can
  buy at your Level shows a ghost of its building inside a dashed, round-cornered outline and a "Buy ·
  price" tag under its front corner, which opens downward into a small offer card; a locked lot is
  only a faint outline, and a tap on it says which Level opens it.

It has two frames: a phone (360x720) and desktop (1024x680).

States a build must match, at both sizes: `for-sale`, `all-locked`, `locked-tip`, `offer`,
`offer-short`, `bought` and `later`. `states.json` says what each shows. `motion.json` has the motions:
`offer-open` (the card grows from the tag while the map pans the lot up), `offer-close`, `build-pop`,
`locked-tip` and `ghost-hover`.

The page uses the shared kit at `../kit/` (tokens, atoms, kit.js, placeholder sprites) as it was when
the admin approved it; `proposal.css` is empty: no token or atom change.

The map, the HUD, the plots, the barn and the order stall are the stand-ins of #1231 and #1132: don't
build them from here. The camera pan on open reuses the map's existing 400 ms glide. The ghost's
opacity, the outline's dash and the corner rounding (a fifth of each edge) are the values to carry
over; the sizes are map px at the game's 128 × 74 tile, so they carry as they are.
