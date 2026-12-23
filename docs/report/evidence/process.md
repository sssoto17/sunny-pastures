# Evidence: process

Sources read: `CLAUDE.md`, `docs/retros/*.md`, `docs/diagrams/workflow.md`, ADR-0002, #55, #844 and
the 7 Dec re-plan comments; gathered 21 Dec 2026, refreshed 23 Dec 2026 from `main` at 16e0c39.

## Timeline

- Project period: "Nov 2026 to Jan 2027" (`CLAUDE.md:4`).
- Release cadence as planned: `v0.5.0` by Sun 13 Dec for Playtest 1 (15–17 Dec), `v0.7.0` at the
  freeze (Sun 20 Dec) for Playtest 2 (21–23 Dec), `v1.0.0` by Sat 2 Jan, before the report on 3 Jan
  (`docs/adr/0002-github-platform.md:1139-1141`). None of these tags exists: `git tag` lists only
  `m4` (23 Dec 2026).

## Milestones: planned and actual

Command:
`gh api "repos/sssoto17/sunny-pastures/milestones?state=all&per_page=100" --jq '.[] | [.number,.title,.due_on,.closed_at,.state,.open_issues,.closed_issues] | @tsv'`,
run 23 Dec 2026.

<!-- prettier-ignore -->
| # | Title | Due | Closed | State | Open | Closed issues |
| ---: | --- | --- | --- | --- | ---: | ---: |
| 1 | M1 Persistence spike | 2026-11-08 | 2026-11-06T23:34:28Z | closed | 0 | 12 |
| 2 | M2 Sim properties + factory | 2026-11-15 | 2026-11-16T00:15:31Z | closed | 0 | 40 |
| 3 | M3 Actions persist end to end | 2026-11-22 | 2026-11-22T20:29:06Z | closed | 0 | 80 |
| 4 | M4 Playable slice live | 2026-12-06 | 2026-12-14T01:59:13Z | closed | 0 | 124 |
| 5 | M5 Playtest 1 | 2027-01-03 | — | open | 5 | 107 |
| 6 | M6 All Musts | 2027-01-02 | — | open | 6 | 85 |
| 7 | M7 Playtest 2 | 2026-12-23 | 2026-12-14T01:45:46Z | closed | 0 | 2 |
| 8 | M8 Full report draft | 2027-01-03 | — | open | 2 | 2 |
| 9 | M9 Hand-in | 2027-01-05 | — | open | 1 | 1 |
| 10 | Tooling backlog | — | — | open | 59 | 73 |
| 11 | Shoulds | — | — | open | 8 | 2 |

Due-date moves recorded in the retros:

- M4: 29 Nov → 6 Dec (`docs/retros/2026-12-06.md:16`; earlier due 29 Nov in
  `docs/retros/2026-11-22.md:59`).
- M5: 2 Dec → 6 Dec (`docs/retros/2026-12-06.md:17`), then 17 Dec (`docs/retros/2026-12-13.md:19`),
  then Fri 18 Dec (`docs/retros/2026-12-13.md:198-199`), then Sun 3 Jan 2027 (decided 22 Dec,
  `docs/retros/2026-12-20.md:256-258`).
- M6: 13 Dec → 20 Dec, "now the feature freeze" (`docs/retros/2026-12-13.md:20`), then Sat 2 Jan
  2027 (decided 22 Dec, `docs/retros/2026-12-20.md:256-258`).
- M7 closed: "the combined playtest (#968) replaced it, and the load tests belong in M8"
  (`docs/retros/2026-12-13.md:199-200`).
- M2 scope kept on 8 Nov: "the sim stays in M2"; #37, #41, #42, #48, #67 moved to M3
  (`docs/retros/2026-11-08.md:187-188`).
- M3 date kept on 15 Nov; Wk 3 given to game API persistence, tooling only if ahead
  (`docs/retros/2026-11-15.md:239-242`).

## The 7 Dec re-plan

- Recorded as "The admin's re-plan of 7 Dec moved the leftover issues"
  (`docs/retros/2026-12-06.md:228-229`).
- "The re-plan of 7 Dec froze the Tooling backlog until after the playtests"
  (`docs/retros/2026-12-06.md:230-231`).
- Posted on 16 issues as comments (`docs/retros/2026-12-13.md:40-41`). Examples (comment dates from
  `gh api "repos/sssoto17/sunny-pastures/issues/<N>/comments?per_page=100"`, 23 Dec 2026):
  - #553 (2026-12-07T18:31:05Z): "one architecture review in week 9 (#551, M8) replaces the
    per-milestone reviews, written to feed the report."
  - #43, #410, #590 (18:30): "the playtests run on staging, so this moves out of the product
    milestones to the Tooling backlog."
  - #878, #879 (18:30): "pulled into M6, which now ends at the feature freeze on 20 Dec."
- Re-plan cuts: five architecture reviews became one (#551); four verify issues folded into two
  (#955, #975 into #653; #956 into #965); staging-only issues moved to the Tooling backlog
  (`docs/retros/2026-12-13.md:43-45`).
- The re-plan's working file: `.scratch/replan-2026-12-07.md`, cited for the freeze's exception
  (`docs/adr/0002-github-platform.md:1143-1144`).

## Ship decisions

- #844 "Ship decision, M4 Playable slice live: run /ship over the milestone's merged range": opened
  2026-12-04T18:44:08Z, closed 2026-12-07T14:56:56Z
  (`gh api repos/sssoto17/sunny-pastures/issues/844`, 23 Dec 2026).
- Three `/ship` runs: NO-GO 4 Dec 21:19 (#881 `main` red, #882 failed token refresh swaps the farm),
  NO-GO 6 Dec 01:10 (#926, rules version 2 edited while live on staging), GO 6 Dec 02:09 at 6e3b500
  (`docs/retros/2026-12-06.md:16`).
- Its findings became #881, #882, #926 and #938 (`docs/retros/2026-12-06.md:109`).
- `m4` tagged at 6e3b500; #844 closed 7 Dec (`docs/retros/2026-12-06.md:228`).
- #845 (Tooling backlog) would file a ship decision per milestone (`docs/retros/2026-12-06.md:30`).

## Retro mechanism

- Retro inbox #55: opened 2026-11-07T16:24:46Z, open, 51 comments
  (`gh api repos/sssoto17/sunny-pastures/issues/55`, 23 Dec 2026). Body: one comment per finding
  (date, category, what happened with a count, a proposed check/standard/issue); a routine every
  Sunday drafts the retro as a draft PR, at 07:40 Copenhagen time since PR #1450
  (`docs/diagrams/workflow.md:131`); comments are never edited or deleted.
- Rule: "A mistake that happens twice is a missing safeguard"; mechanical mistakes become checks,
  judgement calls become standards (`docs/diagrams/workflow.md:152-155`).
- While a product milestone is active (admin, 22 Nov 2026, #573), a second occurrence is first an
  inbox comment; it becomes an issue when the retro or admin decides, in the Tooling backlog by
  default (`docs/diagrams/workflow.md:159-165`).
- Loops table: complexity/coupling, property failures, repeated review findings, playtests, load
  tests, repeated manual steps (`docs/diagrams/workflow.md:168-175`).
- Three weekly questions: repeated mistakes, repeated manual steps, unused tool output
  (`docs/diagrams/workflow.md:177-182`).
- Automation stages: 0 by hand; 1 `/today` landed 9 Nov (#117), coordinator mode 11 Nov (#157); 2
  ~week 4 (#109) (`docs/diagrams/workflow.md:284-286`).
- "Automate a step only after doing it by hand 3 times with the same result"
  (`docs/diagrams/workflow.md:288`).

## Retros

### 2026-11-06 (light, M1)

- M1 closed Friday; ADR-0001 accepted (B100, #3) (`docs/retros/2026-11-06.md:3-5`).
- Repeats: coordinator `cd` into worktrees ×3; facts stated unchecked ×3; closing without the
  admin's ask ×2 (`docs/retros/2026-11-06.md:30-32`).
- Actions: #16 widened to block `cd`; "Check before you state" standard added; #32 (issue-fields
  script); #33 (M3 response-time criteria) (`docs/retros/2026-11-06.md:54-63`).
- Found after: `CONSTRAINTS.md` had not been written (`docs/retros/2026-11-06.md:65-71`).

### 2026-11-08 (Wk 1)

- 70 issues and PRs opened, 21 PRs merged (`docs/retros/2026-11-08.md:18`).
- All 21 merged PRs had 0 reviews; findings only in commit messages
  (`docs/retros/2026-11-08.md:37-39`).
- #36 needed four security-review rounds (`docs/retros/2026-11-08.md:34-36`).
- Repeats: coordinator lane work (4 kinds, 1 day); shell slips setting issue fields ×3; missing
  workstream parents (`docs/retros/2026-11-08.md:47-49`).
- Filed: #75 (coordinator guard), #76 (workstream parents), #77 (post-merge script), #78 (`/today`
  stage 1), #79 (review/research output); parents #73 "Agent workflow", #74 "Game API persistence"
  (`docs/retros/2026-11-08.md:181-195`).

### 2026-11-15 (Wk 2)

- M2 met: 40 closed, 1 open; sim slice landed (#81–#89, #31) (`docs/retros/2026-11-15.md:14`).
- M3's goal not started: `apps/web` did not exist (`docs/retros/2026-11-15.md:15`).
- 96 PRs merged, 92 carried `review:admin` (`docs/retros/2026-11-15.md:18-19`).
- #68 closed with 7 criteria unticked; reopened 15 Nov, blocked by #264
  (`docs/retros/2026-11-15.md:39-40`, `:233-238`).
- Decisions: stacks via the native tool (#264 rewrites "Split size"); escalation comments retired;
  `GH_TELEMETRY=false` (PR #275) (`docs/retros/2026-11-15.md:243-252`, `:265-266`).
- Filed: #269–#274 (A–F) (`docs/retros/2026-11-15.md:254-260`).

### 2026-11-22 (Wk 3)

- M3: "Code met, proof not"; ADR-0007 landed 19 Nov (#392) (`docs/retros/2026-11-22.md:58`).
- 87 PRs merged, 79 carried `review:admin`; repo went public after #70's answer (16 Nov)
  (`docs/retros/2026-11-22.md:61-63`).
- Repeats: 5 issues closed on merge with work left; reviewer subagent in the main folder ×2; PR body
  vs diff (5 PRs, 7 findings); stale knock-on docs ×5 (`docs/retros/2026-11-22.md:97-102`).
- Safeguard issues filed 22 Nov: #483, #494, #495, #499, #569 (`docs/retros/2026-11-22.md:39-51`).
- Outcomes: #512 (a merge always closes its issue; verify issues for admin steps); architecture
  review per milestone (#517, #518); Dependabot exemption (#516); #513, #514, #515, #522; ideas
  #519–#521 (`docs/retros/2026-11-22.md:258-281`).

### 2026-11-29 (Wk 4)

- Draft #763, never merged; closed unmerged 10 Dec; the 6 Dec retro carries its open items
  (`docs/retros/2026-12-06.md:6-7`, `:234`).

### 2026-12-06 (Wk 5)

- 72 PRs merged; 57 issues opened, 71 closed, none reopened (`docs/retros/2026-12-06.md:21-23`).
- `main` red twice (date bomb ~62 hours; coverage ratchet skipped, #881) — 3 red `main`s in two
  weeks (`docs/retros/2026-12-06.md:45-49`).
- Admin signed off by hand 79 times (69 the week before) (`docs/retros/2026-12-06.md:54`).
- Factory: 4 silent stops; 3 over the 400-line cap (#856 432, #859 575, #862 782 lines)
  (`docs/retros/2026-12-06.md:68-69`).
- Outcomes (10 Dec): Proposed A–F not filed because of the tooling freeze; admin opened a decision
  to move the admin gate from each PR to releases (`docs/retros/2026-12-06.md:235-239`).

### 2026-12-13 (Wk 6)

- 38 PRs merged; two working days (7 and 10 Dec) (`docs/retros/2026-12-13.md:12-13`, `:24`).
- Admin gate moved to releases on 10 Dec: #983 decided, #990, #991, #994–#997, #1006 built
  (`docs/retros/2026-12-13.md:30-32`).
- `review:admin` removals: 48 on 38 merged PRs (79 the week before)
  (`docs/retros/2026-12-13.md:87`).
- Repeats: stale knock-on text (5 PRs this week, 7 over three weeks); fix added as a new stack part
  on a red lower part; admin reopening bot PRs for `guard / acceptance` ×2
  (`docs/retros/2026-12-13.md:67-69`).
- Outcomes (14 Dec): playtest kept on 16–18 Dec on staging; M7 and M4 closed; #1085, #1089 filed;
  `release` branch and ruleset (id 29442795) created; #993 to M8 `blocked:admin`
  (`docs/retros/2026-12-13.md:197-216`).

### 2026-12-20 (Wk 7)

- Drafted 20 Dec by the weekly routine; merged 22 Dec with the admin's outcomes (PR #1262).
- 123 PRs merged; 63 issues opened, 70 closed (`docs/retros/2026-12-20.md:25-27`).
- The playtest window (16–18 Dec) passed with no record that it ran
  (`docs/retros/2026-12-20.md:47-48`).
- `review:admin` removals: 79 on 59 PRs, after the release gate (48 the week before)
  (`docs/retros/2026-12-20.md:49-51`).
- 13 PRs got a Required "this claimed behaviour has no test" finding
  (`docs/retros/2026-12-20.md:52-53`).
- A live rules version was edited a third time (#1127, found by #1191)
  (`docs/retros/2026-12-20.md:54-56`).
- Factory: 14 failures, none with a reason; 6 runs stopped over the split size
  (`docs/retros/2026-12-20.md:57-58`).
- Outcomes (22 Dec, `docs/retros/2026-12-20.md:252-296`): M5 and M6 get new due dates and the
  playtest runs unattended on production, by Sun 3 Jan at 20:00; a check that freezes a rules
  version when it merges is filed (#1448) for after the hand-in; the factory opens its own stacks
  (#1113, PR #1399) and its failure comment quotes the stop reason (PR #1386); `stack.sh` labels
  parts one by one (PR #1389); the admin plays each UI build from a prototype on one shared preview
  before it merges.

## Missing

- A retro for Wk 4 (2026-11-29) on `main`: draft #763 closed unmerged.
- The playtest's outcome: not run; its deadline is Sun 3 Jan 2027 at 20:00
  (`docs/playtests/playtest.md:12-14`; #1019 open).
- The hand-in release and its tag: #1354 (open, M9).
