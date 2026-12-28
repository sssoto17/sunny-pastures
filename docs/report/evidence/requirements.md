# Evidence: requirements

Sources read: `docs/requirements/moscow.md`, `docs/requirements/spec.md`, `tests/acceptance/`,
`packages/sim/src/sim/tests/properties.test.ts`, GitHub issues and PRs; gathered 21 Dec 2026,
refreshed 23 Dec 2026 from `main` at 16e0c39. Rows MUST-06, MUST-17, MUST-18, SHOULD-05 and
SHOULD-10 updated 28 Dec 2026.

## How the status was set

- Issue and PR states: `gh api "repos/sssoto17/sunny-pastures/issues?state=all&per_page=100&page=N"`
  for N = 1–14, run 23 Dec 2026 (1,395 issues and PRs; `state`, `state_reason`,
  `pull_request.merged_at`). A PR is linked to an issue by `Closes #N` in its body.
- **met**: every delivering issue listed is closed as `completed` and its closing PR is merged, and
  no criterion of the item waits on a `playtest` or `metric` result or an open issue, and every
  `accept`-tagged criterion has a test in `tests/acceptance/`.
- **partly**: some delivering issues are closed and merged, and at least one criterion waits on an
  open issue, a playtest or a metric, or is tagged `accept` with no test found in
  `tests/acceptance/`.
- **not**: the item's own evidence doesn't exist yet.
- Criterion tags (`unit`, `prop`, `bench`, `content`, `accept`, `attack`, `ui`, `ci`, `playtest`,
  `metric`, `review`) are defined at `docs/requirements/spec.md:59-71`.
- Moved items: MUST-06.1 → SHOULD-10 (27 Dec 2026, #1531: the rules support buying plots, but no
  screen offers it, so players couldn't buy one on 23 December either); MUST-08 → SHOULD-09,
  SHOULD-04 → MUST-20, SHOULD-01 → COULD-10 (#1218, PR #1219 merged;
  `docs/requirements/moscow.md:11-13`); SHOULD-07 → WONT-08 (#1053;
  `docs/requirements/moscow.md:129`).

## Acceptance tests (`tests/acceptance/`)

<!-- prettier-ignore -->
| File | What it covers (from its `describe`/`it` lines or header comment) |
| --- | --- |
| `tests/acceptance/actions.test.ts` | `POST /api/farm/actions`: commit at seq 1, resent `Idempotency-Key`, a refused action is 422 and writes nothing (`tests/acceptance/actions.test.ts:9-53`) |
| `tests/acceptance/errors.test.ts` | 401 with no token or a token Auth never issued, 400, 413, 415 (`tests/acceptance/errors.test.ts:11-91`) |
| `tests/acceptance/farm.test.ts` | `GET /api/farm` loads a new farm at seq 0 under rules version 13 (`tests/acceptance/farm.test.ts:6-7`) |
| `tests/acceptance/player.test.ts` | `PUT /api/player`, display name (#872; MUST-08.1, MUST-09.1; T8) (`tests/acceptance/player.test.ts:5-61`) |
| `tests/acceptance/audit.test.ts` | `GET /api/audit`: a farm rebuilt at a past time, a future time refused, an untouched farm not flagged (#878, #879; MUST-16.2, MUST-16.3) (`tests/acceptance/audit.test.ts:25-118`) |
| `tests/acceptance/linking.test.ts` | A player who links an account opens the same farm, with the same state hash, in another browser, and plays on there (#1250; MUST-20.1, MUST-20.2) (`tests/acceptance/linking.test.ts:11`, `:36`) |
| `tests/acceptance/attack/t1-forged-clock.test.ts` … `t16-after-sign-out.test.ts` | T1–T5, T7, T8, T10, T11, T12, T14, T15, T16 (see [security.md](security.md)) |

Plant and harvest of wheat are the only actions the acceptance tests send (`grep -n "type:"` over
`tests/acceptance/`: `harvest` and `plant` only, e.g. `tests/acceptance/attack/t7-spam.test.ts:36`).

## Must have

<!-- prettier-ignore -->
| ID | Requirement (short) | Status | Evidence |
| --- | --- | --- | --- |
| MUST-01 | Crops: wheat, corn, strawberries (`docs/requirements/moscow.md:23`) | met | #82 (PR #156), #601 (PR #683), #857 corn (PR #912), #861 strawberries (PR #982), #1091 (PR #1131), #1439 quick first wheat (rules version 5), all closed completed, PRs merged. Spec `docs/requirements/spec.md:95-106` (MUST-01.1–01.5). Prop: `packages/sim/src/sim/tests/properties.test.ts:659`. Accept: `tests/acceptance/actions.test.ts` (wheat) |
| MUST-02 | Animals: chickens and cows (`docs/requirements/moscow.md:24`) | partly | #86 (PR #168), #605 (PR #721), #859 cows (PR #924), #862 pens (PR #937). Spec `docs/requirements/spec.md:108-119`. Accept tests for MUST-02.2, 02.4: none found in `tests/acceptance/` |
| MUST-03 | Facilities with timed queues: feed mill, bakery, dairy (`docs/requirements/moscow.md:25`) | partly | #84 (PR #164), #85 (PR #189), #603 (PR #704), #860 (PR #928), #1439 quick first chicken feed (rules version 6). Spec `docs/requirements/spec.md:121-133`. Prop: `packages/sim/src/sim/tests/properties.test.ts:747`, `packages/sim/src/sim/tests/properties.test.ts:1293`. Accept tests for MUST-03.2, 03.4: none found in `tests/acceptance/` |
| MUST-04 | NPC order board (`docs/requirements/moscow.md:26`) | partly | #87 (PR #195), #606 (PR #682), #914 (PR #922), #1217 (PR #1227). Spec `docs/requirements/spec.md:135-147`. Prop: `packages/sim/src/sim/tests/properties.test.ts:1369-1432`. Accept test for MUST-04.4: none found in `tests/acceptance/` |
| MUST-05 | Coins, XP, levels that unlock content (`docs/requirements/moscow.md:27`) | partly | #83 (PR #160), #602 (PR #690), #607 (PR #694). Spec `docs/requirements/spec.md:151-163`. Prop: `packages/sim/src/sim/tests/properties.test.ts:1174`, `packages/sim/src/sim/tests/properties.test.ts:1311`, `packages/sim/src/sim/tests/properties.test.ts:1325`. Accept test for MUST-05.1: none found in `tests/acceptance/` |
| MUST-06 | Upgrades: tiers 1–3, pens, silo and barn; Loop and Collector (`docs/requirements/moscow.md:28`) | met | #85 (PR #189), #88 (PR #177), #862 (PR #937), #866 silo and barn (PR #1130), #941 (PR #944), #942 (PR #973). Spec `docs/requirements/spec.md:165-179` |
| MUST-07 | Offline progress (`docs/requirements/moscow.md:29`) | partly | #863 (PR #902), #867 (PR #908), #1053 (PR #1059, drops the away summary), #864 bench (PR #1004). Spec `docs/requirements/spec.md:188-198`. MUST-07.3 is verified by `ui`, `playtest` (`docs/requirements/spec.md:197`): playtest not run (#1019 open); #613, the admin's own play and return on staging, closed completed 22 Dec |
| MUST-09 | Play without a sign-up form (`docs/requirements/moscow.md:31`) | met | #596 (PR #652), #869 (PR #897), #872 (PR #1093). Spec `docs/requirements/spec.md:211-222`. Accept: `tests/acceptance/player.test.ts`; MUST-09.4 (T5): `tests/acceptance/attack/t5-other-farm.test.ts` |
| MUST-20 | Link Google to an anonymous player (`docs/requirements/moscow.md:32`) | partly | #1247 (PR #1266), #1248 (PR #1273), #1249 (PR #1316), #1250 acceptance and attack tests (PR #1480). Spec `docs/requirements/spec.md:224-242`. Accept: `tests/acceptance/linking.test.ts` (with an email and password in place of Google, see [security.md](security.md)). Open: #1251 (end-to-end check with Google on staging and production) |
| MUST-10 | One deterministic sim shared by client and server (`docs/requirements/moscow.md:39`) | met | #80 ADR-0003 (PR #100), #393 (PR #428), #48 determinism gate (PR #280), #41 sim boundaries (PR #378). Spec `docs/requirements/spec.md:246-258` |
| MUST-11 | Server authority: server time, server-side validation (`docs/requirements/moscow.md:40`) | met | #395 (PR #432), #396 (PR #459), #387 T1/T2 attack tests (PR #511); #332 closed completed (decision issue, no PR). Spec `docs/requirements/spec.md:260-271`. Attack: `tests/acceptance/attack/t1-forged-clock.test.ts`, `tests/acceptance/attack/t2-client-result.test.ts` |
| MUST-12 | Optimistic prediction, reconciled (`docs/requirements/moscow.md:41`) | partly | #597 (PR #664), #868 (PR #896), #674 BASE-05 test (PR #810). Spec `docs/requirements/spec.md:273-285`. MUST-12.4 is `unit`, `metric` (`docs/requirements/spec.md:283`): no measured data yet, see MUST-19 |
| MUST-13 | Persistence: sequence numbers, idempotency keys (`docs/requirements/moscow.md:42`) | met | #373 (PR #441), #383 (PR #445), #396 (PR #459), #154 rules-version check (PR #539), #388 load run (PR #580). Spec `docs/requirements/spec.md:287-307`; MUST-13.4 and 13.5 moved to SHOULD-09 (`docs/requirements/spec.md:301-302`). Accept: `tests/acceptance/actions.test.ts`; attack: `tests/acceptance/attack/t3-replay.test.ts`, `tests/acceptance/attack/t4-race.test.ts` |
| MUST-14 | Property tests for the sim (`docs/requirements/moscow.md:43`) | met | #82–#89 (PRs #156, #160, #164, #189, #168, #195, #177, #222), #678 (PR #680), #213 (PR #224), #1429 the properties over the current rules version's content (PRs #1468, #1469, #1471–#1474). Spec `docs/requirements/spec.md:309-323`. Prop: `packages/sim/src/sim/tests/properties.test.ts` lines 681 (14.1), 696 (14.2), 716 (14.3), 1174 (14.4), 1241 and 1267 (14.5), 728 (14.6), 767 (14.7); `packages/sim/src/sim/tests/ties.test.ts:191`, `:241` (14.8) |
| MUST-15 | Protected acceptance tests (`docs/requirements/moscow.md:44`) | met | #386 (PRs #426, #488), #384 `guard / acceptance` (PR #424), #49 CI stack (PR #508), #1085 (PR #1109), #989 (PR #1006). Spec `docs/requirements/spec.md:325-334`. `CONSTRAINTS.md:125-126`. Open hardening: #1112 (Tooling backlog) |
| MUST-16 | Cheat-attack tests, threat model, OWASP (`docs/requirements/moscow.md:45`) | partly | #387 T1–T5, T8 (PR #511), #871 T7 (PR #1094), the audit route: #877 (PRs #1427, #1430, #1464), #878 (PRs #1440, #1441, #1443, #1464), #879 with T10 (PRs #1459, #1460, #1462, #1464), #1250 T11, T12, T14, T15, T16 (PR #1480). Every threat that applies now has a test; T6 and T9 come with SHOULD-09. Spec `docs/requirements/spec.md:344-379`. Open: #1251 (T14's fallback, checked by hand on staging; `docs/requirements/spec.md:375`). Detail: [security.md](security.md) |
| MUST-17 | CI on every PR; Vercel with Supabase Postgres (`docs/requirements/moscow.md:46`) | partly | #49 (PR #508), #51 staging deploy (PR #663), #984 release CI (PR #996), #42 scans (PR #277). Spec `docs/requirements/spec.md:381-391`. Production follows the `release` branch (`.github/workflows/release-migrate.yml`): v0.5.0 on 27 Dec 2026 (PR #1535), then v0.6.0 (PR #1544), v0.6.1 (PR #1552) and v0.6.2 (PR #1561) on 28 Dec, and `release / migrate` succeeded for all four; #590 and #993 are closed. The tag only records the release (ADR-0002). Open: #1562 (the hand-in release, M9). #1110 (PR #1111) turned off Vercel previews for PR branches; since #1451 (PR #1452) one shared preview is deployed on demand (`scripts/preview.sh:2-6`; `apps/web/vercel.json:3`). MUST-17.3 asks for a preview per PR (`docs/requirements/spec.md:390`) |
| MUST-18 | One unattended playtest, open to anyone with the link (`docs/requirements/moscow.md:53`) | not | #968 (PR #1020) delivered the protocol, questionnaire and templates (`docs/playtests/`); PR #1410 made it unattended on production, with a deadline of Sun 3 Jan 2027 at 20:00 (`docs/playtests/playtest.md:3-14`); since 27 Dec it is open to anyone with the link (#1019). Spec `docs/requirements/spec.md:395-419`. Not run: #1019 open |
| MUST-19 | System metrics: latency, rollbacks, unlock curves (`docs/requirements/moscow.md:54`) | partly | #966 (PRs #978, #979, #981) delivered the tables, the client reports and the export; PR #1410 added `supabase/snippets/playtest-export.sql`. Spec `docs/requirements/spec.md:421-428`. No measured data yet |

## Should have

<!-- prettier-ignore -->
| ID | Requirement (short) | Status | Evidence |
| --- | --- | --- | --- |
| SHOULD-02 | Free game assets, licences in `CREDITS.md` (`docs/requirements/moscow.md:87`) | partly | #1044 `CREDITS.md` (PR #1071), #1311 disclosed AI-assisted art (PR #1325). Spec `docs/requirements/spec.md:451`. #1238 (animals on the map) closed completed 22 Dec. Open: #1037 (art for 11 missing sprites) |
| SHOULD-03 | Locust load tests, analysed in `tools/analysis` (`docs/requirements/moscow.md:88`) | partly | #388 (PR #580): Locust in `tools/load/` against `next start` and the local stack on a cloud VM (#388 body). Spec `docs/requirements/spec.md:452` asks for the deployed stack at 200 players. `tools/analysis/` doesn't exist at 16e0c39 (`ls tools/`) |
| SHOULD-05 | Farmhands and the Foreman (`docs/requirements/moscow.md:90`) | not | Open: #1532 (milestone Shoulds), with COULD-06. Spec `docs/requirements/spec.md:454` |
| SHOULD-06 | Clovers (`docs/requirements/moscow.md:91`) | not | No issue found. Spec `docs/requirements/spec.md:455` |
| SHOULD-08 | Facility tiers 4–5, Collector for pens (`docs/requirements/moscow.md:93`) | not | No issue found. Spec `docs/requirements/spec.md:457` |
| SHOULD-09 | Gifting to a friend (`docs/requirements/moscow.md:94`) | partly | #865 gift actions in the sim (PR #884). Spec `docs/requirements/spec.md:458-478`. Open (milestone Shoulds): #341, #870, #873, #874 (T6), #875 (T9), #876 |
| SHOULD-10 | Buying extra plots (was MUST-06.1) (`docs/requirements/moscow.md:95`) | partly | #83 (PR #160) built the rule. No button and no map places. Open: #1531 (milestone Shoulds) |

SHOULD-01, -04 and -07 are moved items (`docs/requirements/moscow.md:86`,
`docs/requirements/moscow.md:89`, `docs/requirements/moscow.md:92`).

## Could have and won't have (IDs only)

- COULD-01 to COULD-10: `docs/requirements/moscow.md:104-113`.
- WONT-01 to WONT-08: `docs/requirements/moscow.md:122-129`.
- Baseline qualities BASE-01 to BASE-05: `docs/requirements/moscow.md:64-68` (not graded in this
  sheet).

## Missing

- MUST-18 playtest sessions, SUS scores and notes: #1019 (recruit, signed-off build); the playtest's
  deadline is Sun 3 Jan 2027.
- MUST-19 measured latency p50/p95, reconciliation rate and unlock curves from the playtest:
  produced by the export #966 delivered, once the playtest (#1019) runs; no separate issue found.
- MUST-07.3 (`playtest`): #1019.
- MUST-20 end-to-end check with Google on staging and production, and T14's fallback on staging
  (MUST-16.1): #1251.
- The hand-in release, the last part of MUST-17.2: #1562.
- Acceptance tests for MUST-02.2, 02.4, 03.2, 03.4, 04.4, 05.1 (tagged `accept` in
  `docs/requirements/spec.md` lines 116, 118, 129, 131, 145, 158): no issue yet.
- SHOULD-03 on the deployed stack and `tools/analysis/`: no issue yet.
- SHOULD-05, SHOULD-06, SHOULD-08: no issue yet.
