# UI builds from a prototype

Read this before you prototype a UI change or build one from an approved prototype. Screenshots
beside the prototype didn't catch drift: they showed the placeholder art and no movement (admin, 22
Dec 2026). So the admin plays the build before it merges.

## The approved version is built in the game

- Sketches while a direction is open can be artifacts or a `prototype/<name>` branch.
- Once the admin picks one, build the version they approve in the game itself, on its map, sizes and
  art, and put it on the preview (below). The build finishes that code; nothing is translated from a
  second page. It meets the usual bar (tests, `CONSTRAINTS.md`) before it's ready for review.

## A prototype that lives outside the game

Its pixel and millisecond values were tuned for another screen, so don't copy them. Carry over what
they stand for, then tune by feel on the preview:

- **Travel:** a speed, so the duration follows the distance (the coin flight, `DESIGN.md`,
  "Motion").
- **Size and offset:** a share of the building, the panel or the screen it belongs to.
- **Order:** what starts, overlaps and settles after what.
- States, words and colours carry over as they are, through the tokens in `DESIGN.md`.

## The last PR waits for the admin

1. The whole build is one PR or one stack, so none of it merges before the admin has tried it.
2. The PR, or the stack's top part, carries `review:admin` (`CONSTRAINTS.md`, "Escalation
   criteria").
3. Its body has a section **Try on the preview**: three to six taps to make and what should happen,
   on phone and desktop, and a link to the prototype.
4. When CI is green, put it on the preview with `scripts/preview.sh <PR>` (a stack's top part) and
   give the admin the address it prints. Run it when a build is ready to be tried, not on every
   push: Vercel allows 100 deployments a day, and staging and production share them.
5. The admin tries it, asks for changes or signs off. After changes, run the script again.

## The preview

One address, one build at a time: the PR merged with `main`, real art, staging's database, never
production's. The script refuses to replace another open PR without `--replace`; ask the admin
first, unless that PR is a lower part of the same stack. It also refuses a PR with a migration
`main` doesn't have: merge the migration first, in a PR of its own (expand/contract keeps that
safe).

Farms on the preview are saved on staging. Play a new guest farm there, not one linked to Google: a
linked farm is the same farm on staging.

## Real art

Check your own work with the real art too: set `NEXT_PUBLIC_ART_BASE_URL` for a local run. The
address isn't in the repo; ask for it if your session wasn't given it. Pictures that show the real
art never go into the repo, a PR, an issue or a comment (the licence, #653).
