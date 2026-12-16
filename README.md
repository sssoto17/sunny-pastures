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

Pictures don't show motion. For that, run `node "$proto/shoot.mjs" --serve`, open the printed address
and read the durations in the prototype's `proto.js`. The states `collecting`, `delivering` and
`panel-refused` are caught part-way through a motion, so they differ slightly from run to run.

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
5. Run `./check-art.sh` before you commit and `./check-art.sh --commits` before you push. Stage files
   by name.

**No real art, ever.** The repo is public, and the art packs are licensed for the game, not for sharing
(`CREDITS.md` and `docs/assets.md` on `main`). `check-art.sh` refuses raster images and raster data
URIs. If real art gets into a commit, don't push: deleting it in a later commit leaves it in the
history. Start the branch again from `origin/prototypes`.

`apps/web/vercel.json` is here only to stop Vercel from deploying this branch.
