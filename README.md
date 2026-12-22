# Approved prototypes

The UI prototypes the admin approved, so a build can open them, screenshot them and compare its own
work with them. This branch shares no history with `main` and is never merged. The prototypes are
throwaway code: match how they look and behave, don't copy their code into the game.

| Folder | What it shows | Issue |
| --- | --- | --- |
| `1055-facility-panel/` | Facility popover and dialog: the hover, the panel, the Loop and add-ons | #1055 |
| `1070-plot-popover/` | Plot popover, planting and harvesting | #1070 |
| `1054-goods-waiting/` | Goods waiting on the map, collecting, order coins | #1054 |
| `1132-hud/` | HUD: player panel, XP card, coin meter, save note, phone layouts | #1132 |
| `1147-order-board/` | Order board: slips with ready state, have / need, pay, Deliver and discard | #1147 |
| `1056-pen-popover/` | Pen popover: animals on the map, drag-to-feed, egg badge and hover, production panel | #1056 |
| `1146-storage-dialog/` | Storage dialog: every good in one grid, the barn and silo picked for their upgrade | #1146 |
| `1231-order-stall/` | Order stall bell: the ringing handbell on the stall while an order can be delivered | #1231 |
| `1240-unbought-lots/` | Unbought lots: the ghost, rounded outline and Buy tag under the lot, the offer card, the locked tooltip | #1240 |
| `1294-onboarding-hints/` | Onboarding hints: the tag on the piece to press next, from planting wheat to the first building | #1294 |

Each folder's README names the approved version and variant. The issue's Resolution comment is the
specification; where a picture and the Resolution disagree, ask on the issue.

## Compare a build with a prototype

From the root of your own checkout of the game, with `pnpm install` done:

```sh
git fetch origin prototypes
proto=$(mktemp -d)
git archive FETCH_HEAD | tar -x -C "$proto"
node "$proto/shoot.mjs" 1055 --list                          # its states
node "$proto/shoot.mjs" 1055 --out "$proto/shots"            # all of them, at 360x720 and 1024x680 (or the sizes its states.json names)
node "$proto/shoot.mjs" 1055 hover-queue panel-loop --out "$proto/shots"
```

Then screenshot your build in the same states at the same two sizes, and look at each pair side by
side. In the prototype a size is the game frame alone, so use it as the viewport size of your build.
Expect the same layout, type, colours, spacing and words, not the same pixels: the map, the numbers
and the sample farm differ.

`git worktree add --detach <folder> FETCH_HEAD` works in place of the archive, outside Claude Code's
sandbox. `shoot.mjs` uses the Playwright of the checkout it is run from (`--repo <path>` names another
one) and its Chromium. `--size 390x844` shoots another size; under 700 px wide is the phone frame.
The HUD also has a landscape phone frame, for sizes under 500 px tall.

The states `collecting`, `delivering` and `panel-refused` are caught part-way through a motion, so
they differ slightly from run to run: compare motion with the film strips below, not with them.

## Motion: the sheet and the film strips

A duration alone doesn't specify a motion. Two builds got the end states right and the motion wrong:
the goods' flight (#1164) took the prototype's 650 ms over a flight three times as long, so it looked
two to three times too fast, on another path and easing; the hover card (#1173) took the right 260 ms
but opened a circle to 150% with another easing, so it was fully open after about 70 ms instead of
about 210 ms, and its fade and its closing were missing. So each prototype has two more things:

- **`<folder>/motion.json`, the motion sheet.** One entry per motion a player sees, opening and
  closing: what triggers it and what moves, where it starts and ends (relative to something the game
  also has, with the prototype's px and the size they are relative to beside them), its path or shape,
  its exact easing, delays, stagger and fades, its time, what it does under reduced motion, and where
  it is in `proto.js` or the CSS. Where a later issue decided otherwise, the entry says so and names the
  issue; that decision wins over the prototype. "Not decided" means ask on the issue, don't invent.
- **Film strips.** `shoot.mjs --motion` runs a motion, freezes it every 40 ms (plus a frame before the
  trigger and the last frame) and writes one picture per motion and size, the frames in order, each
  labelled with its time. It freezes the animations (`pause()` and `currentTime`, with the page's clock
  held), it never waits for them, so two runs give the same frames. Next to each picture a `.json`
  lists every animation it caught: keyframes, easing, delay, duration and start. Strips are pictures:
  write them outside the checkout (`--out`, or the default under the system's temp folder) and never
  commit them.

**Copy a size or a distance as a ratio or a speed, never as the prototype's px.** The prototype's
scene is small; the game's map is not. "0.05 of the plot's width" or "492 px per second, 650 to
1,400 ms" carries over; "6 px" or "650 ms over 545 px" does not, unless the sheet says the px are fixed.

### A build, step by step

1. **Before writing any animation**, read the motion sheet of the prototype the issue names, and the
   issue's own decisions. Build from the sheet's values, not from a duration in prose.
2. Make the prototype's strips: `node "$proto/shoot.mjs" 1055 --motion --out "$proto/strips"` (all
   its motions at its usual sizes), or name some: `... 1055 --motion hover-card-open hover-card-close`.
   `--list` with `--motion` lists them; `--every 20` freezes more often.
3. Make the build's strips of the same motions **with the same code and the same moments**: call
   `filmStrip` from `strip.mjs` on your own page. The trigger is whatever starts the motion in the game.

   ```js
   // film.mjs, in your checkout: node film.mjs (the dev server running at :3000)
   import { chromium } from "@playwright/test";
   import { filmStrip, motionArgs } from "<proto>/strip.mjs"; // the folder you extracted above

   const browser = await chromium.launch({ args: motionArgs }); // the same pixels on every run
   const page = await browser.newPage({ viewport: { width: 1024, height: 680 } });
   await page.clock.install({ time: 0 }); // before goto: the strip drives the page's timers
   await page.goto("http://localhost:3000/");
   // ...bring the game to the moment before the motion (as the sheet's strip.setup does)...
   const bakery = page.getByRole("button", { name: /bakery/i });
   await filmStrip(page, {
   	trigger: () => bakery.hover(), // what starts the motion
   	shoot: page.locator("main"), // what each frame shows (or a clip {x, y, width, height})
   	only: "[role=group][aria-label=Bakery]", // the motion's elements, as the sheet's strip.only
   	out: "strips/hover-card-open-1024x680.png",
   	title: "build · hover-card-open · 1024x680",
   });
   await browser.close();
   ```

   Options match the sheet's `strip`: `every` (40), `until`, `only`, `restart`, `still`, `max`; the
   full list is at the top of `strip.mjs`. A pointer that leaves (`away` in the sheet) is a
   `page.mouse.move` off the element. For a click, hover the element and wait a moment first, then
   trigger with the press alone (`page.mouse.down()` and `page.mouse.up()`), as `shoot.mjs` does:
   what the hover starts is then the scene, not the motion. It returns the times of the frames and
   the animations it caught.
4. **Put each pair side by side in the PR**: the prototype's strip and the build's, motion by motion
   and size by size. Frames with the same label are the same moment after the motion starts.
5. **Fix or list every difference**: in path, easing, timing, what fades and when, the closing, and
   reduced motion. A difference the sheet marks as decided by an issue is the issue's to explain.

## Art and fonts

- **Art:** sprites are the repo's placeholder SVGs by default. To see the real art, pass its address
  when you run: `--art <base URL or folder>`, or set `NEXT_PUBLIC_ART_BASE_URL` as the game does. In a
  browser, add `?art=<base URL>`. Shoot your build with the same kind of art. Placeholders are square,
  so a building or crop has another height, and what is placed against it can move (the crop strip on
  desktop opens below the plot instead of above it). The approved look is with the real art.
- **Fonts:** Nunito and Fredoka come from Google Fonts. If they can't load, `shoot.mjs` says so, and
  line breaks and widths are then not the approved ones.

## Add the next approved prototype

1. Work in a worktree of this branch. Make `<issue>-<name>/` with the approved artifact's page files
   (`index.html`, `proto.js`, `proposal.css`), and point the page at `../kit/`. Never copy the
   artifact's `kit/sprites.js`: it has the real art inside it.
2. Compare the artifact's `tokens.css`, `atoms.css` and `kit.js` with `kit/`. If one differs, keep
   that version in the prototype's own folder, so the others still look as approved. A sprite missing
   from `kit/` needs its placeholder SVG from `main` and its name in `kit/sprites.js`.
3. Write its `README.md` (issue, artifact link and version, approved variant) and `states.json`: the
   variant, and for each state what it shows and the steps to it (`control`, `click`, `hover`, `drag`,
   `tick`, `wait`, `away`; see `run` in `shoot.mjs`).
4. Shoot it and compare the pictures with the artifact.
5. Write its `motion.json`: every motion a player sees, opening and closing, as the other sheets do,
   with the values read from its code and from the running page (`document.getAnimations()`: the
   keyframes, the timing, the element's box), not from prose. Give each one a `strip` (`state` and
   `setup` to get to the moment before it, `trigger` to start it, `only` for its elements). Run
   `shoot.mjs <issue> --motion` and look at every strip: each shows the whole motion, opening and
   closing, and two runs give the same pictures.
6. Run `./check-art.sh` before you commit and `./check-art.sh --commits` before you push. Stage files
   by name.

**No real art, ever.** The repo is public, and the art packs are licensed for the game, not for sharing
(`CREDITS.md` and `docs/assets.md` on `main`). `check-art.sh` refuses raster images and raster data
URIs. If real art gets into a commit, don't push: deleting it in a later commit leaves it in the
history. Start the branch again from `origin/prototypes`.

`apps/web/vercel.json` is here only to stop Vercel from deploying this branch.
