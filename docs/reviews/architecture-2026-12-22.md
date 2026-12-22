# Architecture review, M8 (2026-12-22)

The M8 architecture review (#551): the `improve-codebase-architecture` skill over `packages/sim`,
`apps/web` and `scripts/` (with `.github/scripts/`), fed by Fallow. It is evidence for the report,
not report text, and it changes no code. The vocabulary is the `codebase-design` skill's (module,
interface, depth, seam, adapter, leverage, locality) and `GLOSSARY.md`'s. It follows the M3 review,
[`architecture-2026-11-22.md`](architecture-2026-11-22.md), whose candidates are cited as "M3's A1".

- **Code reviewed:** `main` at `fedc6f2`. Line references are at that commit. `main` has since moved
  to `4051c67` (#1409, the sign-off command), which touches none of the files cited here.
- **Tool:** Fallow 3.53.0 (`pnpm exec fallow`, config `.fallowrc.jsonc`), on a full clone.
- **What filing means:** W1 (#1425), S1 (#1426) and R1 (#1429) are filed in Backlog with
  `scripts/new-issue.sh`, as proposals the admin decides on at Ready. The others are recorded here
  and not filed. The hand-in is 5 January, so the default is that no candidate starts before it,
  except where an open M6 issue already changes the same code.

## Summary

<!-- prettier-ignore -->
| ID | Candidate | Strength | Effort | Payoff | Open work it touches |
|---|---|---|---|---|---|
| W1 | One reading of what a Level unlocks (two have drifted: the level-up dialog leaves out upgrades) (#1425) | Strong | S | high | #1293 (M6) |
| W2 | The sim answers questions about a job and a good (the job bar jumps back after a tier is bought) | Strong | S–M | med | none |
| W3 | A camera module and a lot module out of `map/index.tsx` | Worth exploring | M | med–high | #1293, #1294, #1241, #1046 (M6) |
| W4 | One owner of which panel is open | Worth exploring | S–M | med | #1293, #1294 (M6) |
| W5 | One lot shell for a facility and a pen | Worth exploring | M | med | #1369 (M5; drafts #1419, #1420, #1422) |
| S1 | One request pipeline that authenticates by default (M3's B4) (#1426) | Strong | S–M | high | #877, #878, #879, #338 (M6) |
| S2 | One log-to-farm fold, and a read of the log (M3's B3) | Worth exploring | M | high with the audit | #878, #879 (M6) |
| R1 | The property suite plays the current rules version (#1429) | Strong | M | high | #1191 (M5) |
| R2 | A feature descriptor (M3's A3) | Worth exploring | M | med | #874, #875 (Shoulds) |
| T1 | Tooling: the lane rules, the guard runtime, the Stack reader, `floor-guard.mjs` | Strong | already filed | med | #544, #545, #772, #530 (frozen) |

**Top recommendation: W1.** Duplicated knowledge has already become a wrong result that a player
sees at every Level from 2 to 5. It is small, and #1293 redesigns that very dialog from the Level
table, so the fix fits inside work already planned. Next is S1, because the audit route is about to
become the fourth handler, and the first that needs a role check. For the research question itself,
R1 matters most: it is a gap in the evidence, not a fault in the rules.

**M8's own open work** (#411, #502, #993 beside this issue) touches no candidate. The column above
lists the open M5, M6 and later issues and PRs instead.

## What became of the M3 candidates

<!-- prettier-ignore -->
| M3 candidate | Now |
|---|---|
| A1 (#541), A2 (#542), B1 (#543), C3 (#546), C4 (#547) | done, closed as completed |
| B2 | settled by #529 |
| C1 (#544), C2 (#545) | open in the frozen Tooling backlog; C2 has grown from three REST clients to four (T1) |
| B3, B4 | not filed then; both weigh more now that the audit route comes (S2, S1) |
| A3 | half done for facilities only, so there are now two dispatch styles (R2) |
| A4 | not done; its oracle grew from cyclomatic 73 to 102 (R1) |
| A5, B5, C5, C6 | not filed; this review found nothing that raises them |

Five of the seven filed candidates have been built.

## Fallow's findings

Run from the repo root at `fedc6f2`. Fallow reads JS and TS only, so the shell scripts were reviewed
by reading them. The M3 commit (`da2c67c`) was measured again with today's version and its own
config, so the two columns compare like with like. That is why its duplication differs from the 2.2%
the M3 review printed with Fallow 3.43.1.

<!-- prettier-ignore -->
| Measure | Command (exit code at `fedc6f2`) | M3, `da2c67c` | Now, `fedc6f2` |
|---|---|---|---|
| Functions analysed | `health --complexity` (1: findings) | 3,099 | 9,013 |
| Functions over the default thresholds | same | 35 (1.1%) | 66 (0.7%) |
| Duplicated lines | `dupes` (0) | 455 (1.6%) | 431 (0.5%) |
| Boundary violations | `architecture` (0) | 0 | 0 |
| Import cycles | `architecture --cycles` (0) | not run again | 0 |
| Dead code | `dead-code` (0) | not run again | 0 |

The code has nearly tripled while the duplicated lines stayed level, and the boundaries held. Fallow
finds copied text, though. W1, W2 and S2 are the same knowledge written in different words, which no
check here catches. In W1 the copies have already drifted into a wrong result.

### Hotspots: `fallow health --hotspots --targets --top 40` (exit 0)

94,240 LOC · avg cyclomatic 1.7 · p90 3 · maintainability 91.4 · 52 change-coupled pairs.

<!-- prettier-ignore -->
| Score | File | Commits | Churn | Trend | Candidate |
|---|---|---|---|---|---|
| 45.6 | `.github/scripts/floor-guard.mjs` | 29 | 4,944 | cooling | T1 |
| 34.0 | `apps/web/src/components/map/index.tsx` | 52 | 2,320 | accelerating | W3 |
| 29.6 | `packages/sim/src/sim/tests/properties.test.ts` | 25 | 1,910 | cooling | R1 |
| 27.3 | `apps/web/src/components/Game/index.tsx` | 36 | 801 | accelerating | W4 |
| 23.1 | `apps/web/src/components/words/index.ts` (fan-in 33) | 21 | 647 | stable | none: a flat list of copy |

The centre of change has moved from the rules and the guards to the web app. `sim/index.ts` was
third in the M3 list and is eleventh now.

### Complexity and duplication

The 66 functions over the thresholds: 35 in `.github/scripts` (3 in tests), 17 in `packages/sim` (11
in tests), 10 in `apps/web` (3 in tests) and 4 in `tools/load`. Outside `floor-guard.mjs`, the worst
is the MUST-14.5 oracle in `properties.test.ts:967` (cyclomatic 102, cognitive 80; R1). The worst
rule in the sim itself is `setLoop` (`facilities/index.ts:384`, cognitive 14).

Of the 55 clone instances in 26 groups, 53 are in test files. The other two are in `apps/web`.

## Candidates: `apps/web`

**W1. One reading of what a Level unlocks. Strong; effort S, payoff high.**

- **Files:** `components/levelUp/rewards.ts:16-45` (the level-up dialog),
  `components/hud/view.ts:84-119` (the XP card), `client/unlocks/index.ts:7`, against
  `packages/sim/src/content/unlocks.ts:7-26`.
- **Problem:** the sim names eight kinds of unlock. The dialog and the card each walk a `LevelRow`
  by hand, and they have drifted. The dialog never reads `penUpgrades` or `storageUpgrades`, which
  came later; the card counts them but leaves out the order goods. On the current content, Levels 2
  to 5 each unlock a storage step and Levels 3 to 5 a pen upgrade. The card promises "and upgrades"
  at each, and the dialog that follows names none. A new kind compiles without either of them
  noticing.
- **Solution:** one module in the client that lists a row's unlocks as data, one variant per kind,
  with a `satisfies` table over the kinds so that a new one fails the build. The dialog and the card
  become two ways to show the same list.
- **Benefits:** locality (one place knows the kinds) and one test over the real Level table. #1293
  needs exactly this list for its pictures and its "go to" links, so it is best built there.

**W2. The sim answers questions as well as actions. Strong; effort S for the shared formula, M with
the bar's fix; payoff medium.**

- **Files:** `packages/sim/src/facilities/index.ts:160`,
  `components/facilities/view.ts:193, 214, 286-293`; `packages/sim/src/storage/index.ts:159`,
  `client/store/index.ts:334-339`.
- **Problem:** the job time formula, rounding included, is written once in the sim and twice in the
  view. Which store holds a good is private to the sim and written again in the client, and
  `isOrderReady` restates part of `deliver`'s check. The formulas agree today. The job bar does not:
  it divides by the time at the facility's tier _now_, while a running job keeps its finish
  (MUST-06.7). A 60 s job at half time shows 50%, then 38% once tier 2 is bought and 17% after
  tier 3.
- **Solution:** export the job time and the good's store from the sim beside `capacityOf` and
  `levelOf`, and have the view ask. That removes the copies but not the jump, because a job stores
  no start, duration or tier. The bar's fix needs one of them in the state, or a client that
  remembers it.
- **Benefits:** leverage from an interface that already exists. A stored field changes the persisted
  format, so that half is the admin's decision and needs a version upgrade (ADR-0006).

**W3. A camera module and a lot module out of the map. Worth exploring; effort M, payoff medium to
high.**

- **Files:** `components/map/index.tsx` (1,128 lines), beside the pure `components/map/view.ts`
  (321).
- **Problem:** the file holds two concepts. The camera is spread over `setView` (192), `useLotPans`
  (368), `useGlide` (432) and `readVisible` (532). The lots, with their buttons, tags, tips and
  outlines, fill the file from 629. A caller of `setView` has to know when a move may go unclamped:
  the comment at 190 says "a glide alone", and `openOffer` (388-393) passes the flag too.
- **Solution:** a camera module whose interface is the moves a player makes (pan, zoom, recentre,
  bring a lot into view, open an offer) and which keeps clamping to itself. The lots move to a
  module of their own that is handed those moves.
- **Benefits:** the camera's rules become testable through named moves. Four open M6 issues are
  likely to change this file, so split it before or after them, never beside them.

**W4. One owner of which panel is open. Worth exploring; effort S–M, payoff medium.**

- **Files:** `components/Game/index.tsx:178-219`.
- **Problem:** "one panel at a time" is a rule held by hand over four pieces of state: storage,
  orders, the open lot and where the map glides. Each new surface has to remember to call
  `closePanel`.
- **Solution:** one value for the open surface (a facility, a pen, storage, orders or none), with
  the glide derived from it. Two open panels then can't be written down.
- **Benefits:** the rule holds by construction, and a hint (#1294) or a "go to" link (#1293) opens a
  surface with one call.

**W5. One lot shell for a facility and a pen. Worth exploring; effort M, payoff medium.**

- **Files:** `components/facilities/index.tsx:53-121`, `components/pens/index.tsx:45-115`,
  `components/facilities/hover.tsx`, `components/pens/badge.tsx`.
- **Problem:** both wire a lot's button to a badge, a hover card, a drag check and a panel. They
  already differ: the pen passes the hover on to the button it was given (`pens/index.tsx:70`) and
  the facility doesn't, and only the facility has a long press.
- **Solution:** one shell that takes the badge, the card and the panel. Two callers make it a real
  seam.
- **Benefits:** hover and focus rules are fixed once. #1369's three draft PRs are changing both
  files now, so look again when they have merged: part of this may be done by then.

## Candidates: the server (`apps/web/src/server`)

**S1. One request pipeline that authenticates by default (M3's B4). Strong; effort S–M, payoff
high.**

- **Files:** `api/farmRoutes.ts:69-70, 88-89, 113-114`, `http/index.ts:106-114`.
- **Problem:** all three handlers begin with the same two lines, `readPlayer` and then
  `unauthorized`. A handler that forgets them still compiles and serves. The check for a query sits
  in a different place in each: in the handler, after the body's checks, and inside
  `readNameRequest`.
- **Solution:** `respond` takes who may call the route and how its request is read, and gives the
  handler a verified player and a checked value. A public route then has to say that it is one.
- **Benefits:** T5 and T6 hold by construction, and the audit route's admin role becomes one more
  value instead of a fourth copy. #877 is being built now, so agree the order with it: let it land
  as it is and do this straight after, or start #877 from this seam.

**S2. One log-to-farm fold, and a read of the log (M3's B3). Worth exploring; effort M, payoff high
once the audit needs it.**

- **Files:** `store/index.ts:327-381`, `store/tests/memoryStore.ts:62-86, 185-195`,
  `packages/sim/src/versions/index.ts:282`.
- **Problem:** the database store and its fake each write "a new farm, or the newest snapshot, then
  the rows after it". The rule for the newest snapshot is written three times, once as SQL order.
  The contract tests keep the two stores equal, so nothing is wrong today. The audit needs two reads
  the `GameStore` interface doesn't have: the log up to a time `t` (#878), and every snapshot
  (#879).
- **Solution:** the stores return rows and snapshots, and one pure function builds the farm. The
  audit and normal play then share it.
- **Benefits:** the audit checks the same code that serves the farm. Do it as #878's first step.

## Candidates: `packages/sim`

**R1. The property suite plays the current rules version. Strong; effort M, payoff high.**

- **Files:** `sim/tests/properties.test.ts:426-429, 894-899, 967`, `state/tests/farms.ts:107-137`,
  `sim/tests/playScript.ts:49`.
- **Problem:** the properties (MUST-14) and the determinism script run over the slice's content and
  variants of it, not over the content players get. The generators never produce `setAddOn` or
  `setLoop`, and never corn, strawberries, cows or the dairy. Those have example tests, and the
  versions check replays steered logs, but no generated play reaches them. The MUST-14.5 oracle is
  one function with a branch per action, and an action it doesn't know falls through to the last
  `else`.
- **What a one-off probe found:** 1,433 random farms of up to 120 steps on the current content, both
  missing actions included, gave **no fault**. It checked that many small steps equal one jump, that
  a JSON round trip keeps the farm, whole numbers, storage capacity and coins of 0 or more. It is
  not a gate and is not in the repo. It was thin in places: 27 collects, 10 product collects, no
  gifts.
- **Solution:** build the generators from the content they are given, so any rules version can be
  played, and write the oracle as a table keyed by action type that fails the build when one is
  missing.
- **Benefits:** the claim "deterministic and conserving" would then cover the game as shipped. Until
  then, the report should say which content the properties cover. The determinism script is
  code-owned.

**R2. A feature descriptor (M3's A3). Worth exploring; effort M, payoff medium.**

- **Files:** `sim/index.ts:126-157`, `facilities/index.ts:73-111`.
- **Problem:** facilities dispatch their own actions, and every other feature is a case in the sim's
  switch. A new feature has two examples to follow.
- **Solution:** give each feature the shape facilities have: its actions, its rules and its
  automated steps, registered once.
- **Benefits:** a feature is added in one place. Wait until after the hand-in: the switch is
  exhaustive and correct, and the only features near it are gifts (#874, #875).

## Candidates: `scripts/` and `.github/scripts/`

**T1. Four candidates that are already issues. Strong; nothing new to file.** The Tooling backlog is
frozen until the hand-in, so this only updates what the issues say:

- **#544, the lane rules:** still written three times (`scripts/open-pr.sh:119`,
  `.github/scripts/open-pr.sh:30`, `.github/scripts/pr-draft.sh:21`), with looser branch patterns in
  `scripts/board-status.sh:259` and `pr-body-guard.mjs:66`. The first copy lacks the others' check
  against a name made only of dots.
- **#545, the guard runtime:** four guards now have a REST client of their own
  (`acceptance-guard.mjs:157`, `code-owned-guard.mjs:472`, `stack-merge.mjs:225`,
  `stack-base-guard.mjs:167`). The last one ignores `GITHUB_API_URL`.
- **#772, one Stack reader:** partly delivered by `stackOf` in `stack-base-guard.mjs`.
  `stack-merge.mjs:131` and `factory-sweep-gather.sh:127` still read the stacks API on their own,
  and `factory-sweep.mjs:359` has its own `stackOf`, which groups PRs by the issue in their branch
  name.
- **#530, `floor-guard.mjs`:** 2,122 lines, up from 1,845 at M3, and still the top hotspot.

## Checked and fine

- **The composition root:** M3's B1 is done. No test mocks a server module any more.
- **The rules versions registry, the owned-entry list and the three server stores** (game, metrics,
  profiles): each passes the deletion test.
- **`words/index.ts`:** large and used everywhere, but it is one flat list of copy.
- **The new sign-off scripts:** they build on `stackOf` instead of reading stacks again.

## ADR conflicts

- **W2** meets ADR-0003, section 12, which rejects storing a job's start time _and deriving its end_
  from it. Storing what the bar needs beside the kept finish is a different design, but an amendment
  should say so.
- **R2** extends ADR-0003's wiring and would need a section there. No other candidate contradicts an
  ADR.

## How this review was run

1. Read #551, the M3 review, `GLOSSARY.md`, the ADRs, `code-style.md` and the two skills.
2. Ran Fallow on a full clone, and again on `da2c67c` for the comparison.
3. Read the sim, the server, the web app and the scripts in one session, without sub-agents.
4. Checked W1, W2 and R1 by running code: two temporary Vitest probes against the real content, both
   deleted. The rest was checked by reading. No browser was opened, so W1 and W2 are shown from the
   functions that feed the screen, not from a screenshot.

The skill's HTML report and grilling loop are for an interactive session, so the report is this
file.
