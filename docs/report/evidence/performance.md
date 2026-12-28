# Evidence: performance and load

Sources read: `docs/load/m3/` (README, `results.csv`, `machine.json`, per-run `verify.json` and
`errors.json`), ADR-0001, ADR-0007, ADR-0009, `tools/load/`, spec.md, moscow.md, CONSTRAINTS.md,
`packages/sim/src/sim/tests/advance.bench.ts`, CI logs, GitHub issues; gathered 21 Dec 2026,
refreshed 23 Dec 2026 from `main` at 16e0c39.

## Targets

<!-- prettier-ignore -->
| ID | Target | Source |
| --- | --- | --- |
| MUST-13 | Persistence that survives concurrent actions and retries (sequence numbers, idempotency keys) | `docs/requirements/moscow.md:42` |
| MUST-13.1 | Every accepted action gets the farm's next seq, with no gaps | `docs/requirements/spec.md:298` |
| MUST-13.2 | Resending an idempotency key returns the first answer unchanged | `docs/requirements/spec.md:299` |
| MUST-13.3 | Concurrent actions never lose an update; conflict retried at most 3 times, then 503 | `docs/requirements/spec.md:300` |
| MUST-13.4, 13.5 | Moved to SHOULD-09.8 and SHOULD-09.9 (#1218) | `docs/requirements/spec.md:301-302` |
| MUST-13.7 | Every commit query in its transaction; a saturating stress run shows 0 `UNSAFE_TRANSACTION` and 0 lost updates (#28) | `docs/requirements/spec.md:304` |
| MUST-13.8 | Action latency at 200 players: p95 < 28 ms for `POST /api/farm/actions` (Locust); server `total` p95 also < 28 ms | `docs/requirements/spec.md:305` |
| MUST-13.9 | Worst-case load: p95 < 50 ms for the server's `load` with a 99-action tail | `docs/requirements/spec.md:306` |
| MUST-13.10 | Method: ADR-0001's on the load VM, in M3's load run (#388), never in CI; 1 min warm-up + 5 min measured, 3 runs per player count; stress run reported, not judged | `docs/requirements/spec.md:307` |
| MUST-07.4 | Advancing the most-automated farm 30 days takes ≤ 50 ms on the server | `docs/requirements/spec.md:198` |
| MUST-19.1 | Latency p50 and p95 per route from `Server-Timing` (load, sim, commit, total) | `docs/requirements/spec.md:426` |
| MUST-19.2 | Reconciliation rate: reconciliations ÷ predicted actions, reported by the client in batches | `docs/requirements/spec.md:427` |
| MUST-19.3 | Unlock curves: time from farm creation to each Level and tier, in an append-only metrics table | `docs/requirements/spec.md:428` |
| BASE-04 | Action latency on the deployed stack has p95 < 300 ms | `docs/requirements/spec.md:442` |
| BASE-05 | A prediction shows within 100 ms of a tap | `docs/requirements/spec.md:443` |
| SHOULD-03 | Locust against the deployed stack at 200 players, p95 within BASE-04; analysed in `tools/analysis` | `docs/requirements/spec.md:452` |

### CONSTRAINTS.md timing rows

<!-- prettier-ignore -->
| Row | Rule | Check | Source |
| --- | --- | --- | --- |
| Sim speed | `advance()` 30 days on the largest content farm ≤ 50 ms; `apply()` ≤ 1 ms per call; "the sim may use at most a sixth of" the 300 ms p95 budget | `ci / bench` (#41) | `CONSTRAINTS.md:122` |
| Page performance | Lighthouse mobile: LCP ≤ 2500 ms, CLS ≤ 0.1, TBT ≤ 200 ms | `preview / lighthouse` (#43) | `CONSTRAINTS.md:130` |
| Action latency (BASE-04) | p95 < 300 ms on the deployed stack | `preview / latency` (#43) | `CONSTRAINTS.md:132` |
| Prediction (BASE-05) | Shows ≤ 100 ms after a tap | `ci / ui` (#674) | `CONSTRAINTS.md:134` |

- Timing checks never judge one measurement: warm-up discarded, median (or p95) of a set, one full
  re-measure when over budget (`CONSTRAINTS.md:146-165`).
- `ls .github/workflows` (23 Dec 2026) holds no `preview / lighthouse` or `preview / latency` job;
  `grep -rn "preview / latency" .github/workflows` finds nothing.

## ADR-0001 decision rule and spike baseline

- Limits fixed before measuring: A's p95 at 200 players is 8 ms, so the limit is max(2 × 8, 8 + 20)
  = 28 ms; worst-case load limit 50 ms (`docs/adr/0001-persistence-model.md:328`;
  `docs/requirements/spec.md:307`).
- Spike p95 at 200 players: B1 9 ms, B25 8 ms, B100 8 ms; B100 worst-case load p95 2.46 ms
  (`docs/adr/0001-persistence-model.md:328-330`).
- Scope: verdict holds up to 200 concurrent players, about 37 requests/s
  (`docs/adr/0001-persistence-model.md:340-341`).
- Named risk: in the stress runs (about 1,450 requests/s) client action p95 85 ms for A and 100 ms
  for B100; B100's server action p95 24.1 ms against A's 14.7 ms; B100's worst-case load p95 rises
  from 2.46 to 13.4 ms (`docs/adr/0001-persistence-model.md:343-346`).
- Replay cost: B100 3.3 µs per action (3.4 for reads, 3.5 for actions)
  (`docs/adr/0001-persistence-model.md:348-349`).
- Revisit trigger: re-measure B100 against A before real concurrency approaches the stress level
  (`docs/adr/0001-persistence-model.md:388-389`).
- Spike baseline named in MUST-13.10: action `total` p95 24.07 ms (`load` 15.14, `sim` 0.15,
  `commit` 16.29); read `total` 13.08; worst-case load 13.44 (`docs/requirements/spec.md:307`).

## M3 load run (#388)

### Setup

- Run on 22 Nov 2026 by `tools/load/matrix.sh`, `next start` plus the local Supabase stack, inside
  the load devcontainer (`docs/load/m3/README.md:3-7`). #388 closed 22 Nov 2026
  (`gh api repos/sssoto17/sunny-pastures/issues/388`, 21 Dec 2026).
- Machine (`docs/load/m3/machine.json`): Intel Xeon @ 2.10 GHz, 4 vCPUs, 15.7 GiB, kernel
  6.18.44-fc-v726, Debian 12 container, Docker 29.10.0, PostgreSQL 17.11 (`supabase_db` container),
  Node v24.22.3, Python 3.13.18, uv 0.13.6, Locust 2.47.0, recorded `2026-11-22T19:41:34Z`.
- Locust, `next start` and Postgres share the machine (`docs/load/m3/README.md:27-28`).
- Method differences from ADR-0001: Postgres in a container (spike: native PGDG Postgres 17); the
  real app (Next.js, Supabase Auth verified per request, Drizzle over postgres.js 4.1.1, pool of 10)
  instead of a bare `node:http` server (`docs/load/m3/README.md:30-34`).
- Seeding: farm _i_ gets 1,000 + (_i_ × 37) mod 100 accepted actions so tails spread across 0 to 99;
  written with the same rules and `stateHash` the server runs (`tools/load/seed.mjs`)
  (`docs/load/m3/README.md:40-44`).
- Mix: 80% active players (a tap every 2–8 s, 15% `GET /api/farm`), 20% returning players whose
  history ends 8 hours before the run; no clock header in the API (`docs/load/m3/README.md:45-49`;
  ADR-0007, "Load and concurrency").
- Lost-update check: each farm's seq rebuilt from its log must equal seeded seq plus accepted
  actions, and every key at its answered seq (`seed.mjs verify`) (`docs/load/m3/README.md:55-57`).
- Percentiles are nearest-rank over pooled histograms (Locust's for client, 0.1 ms buckets for
  server) (`docs/load/m3/README.md:64-65`).
- Python deps: `locust==2.47.0`, `exclude-newer = "2026-11-15T00:00:00Z"`
  (`tools/load/pyproject.toml:11`, `:19`).

### Verdict (`docs/load/m3/README.md:11-20`)

<!-- prettier-ignore -->
| Criterion | Limit | Measured | Pass |
| --- | --- | --- | --- |
| MUST-13.8, action p95 at 200 players (Locust, 3 runs pooled) | < 28 ms | 20 ms (n = 8,666) | yes |
| MUST-13.8, server `total` p95 at 200 players | < 28 ms | 14.5 ms | yes |
| MUST-13.9, worst-case `load` p95 (99-action tail, every normal run) | < 50 ms | 6.6 ms (n = 629) | yes |
| Lost updates, every run | 0 | 0 | yes |
| `UNSAFE_TRANSACTION` in the server log, every run | 0 | 0 | yes |
| Concurrency: 1,000 harvest-and-harvest pairs | 0 lost | 0 lost, 988 collisions | yes |
| Stress: failures / lost updates / `UNSAFE_TRANSACTION` | reported | 0 / 0 / 0 | n/a |

### `results.csv` (`docs/load/m3/results.csv`, line per group)

<!-- prettier-ignore -->
| Group (line) | Requests | Failures | rps | POST n | POST p50 / p95 / p99 (ms) | Server `load` / `sim` / `commit` / `total` p95 (ms) | Tail-99 `load` p95 (n) | Offline return p95 (n) | Lost / gaps / unsafe |
| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |
| u50, 3 runs (2) | 8491 | 0 | 9.4 | 1932 | 12.0 / 20.0 / 31.0 | 7.5 / 0.8 / 6.6 / 15.5 | 6.7 (97) | 12.0 (228) | 0 / 0 / 0 |
| u200, 3 runs (3) | 33692 | 0 | 37.4 | 8666 | 11.0 / 20.0 / 30.0 | 7.3 / 0.5 / 6.4 / 14.5 | 6.6 (532) | 13.0 (952) | 0 / 0 / 0 |
| every normal run (4) | 42183 | 0 | 23.4 | 10598 | 12.0 / 20.0 / 30.0 | 7.3 / 0.6 / 6.4 / 14.7 | 6.6 (629) | 13.0 (1180) | 0 / 0 / 0 |
| stress-u200 (5) | 50731 | 0 | 422.7 | 1332 | 800.0 / 1000.0 / 1100.0 | 773.0 / 0.6 / 263.2 / 985.4 | 516.9 (893) | – (0) | 0 / 0 / 0 |
| r1-u200 (6) | 11201 | 0 | 37.3 | 2776 | 11.0 / 19.0 / 28.0 | 7.3 / 0.6 / 6.2 / 14.3 | 5.7 (172) | 12.0 (317) | 0 / 0 / 0 |
| r1-u50 (7) | 2816 | 0 | 9.4 | 527 | 12.0 / 19.0 / 27.0 | 6.6 / 0.7 / 6.2 / 13.6 | 4.7 (6) | 10.0 (77) | 0 / 0 / 0 |
| r2-u200 (8) | 11289 | 0 | 37.6 | 2881 | 11.0 / 19.0 / 30.0 | 7.1 / 0.5 / 6.2 / 14.0 | 7.0 (176) | 13.0 (318) | 0 / 0 / 0 |
| r2-u50 (9) | 2832 | 0 | 9.4 | 710 | 13.0 / 21.0 / 27.0 | 7.9 / 0.8 / 6.8 / 15.9 | 8.4 (14) | 13.0 (77) | 0 / 0 / 0 |
| r3-u200 (10) | 11202 | 0 | 37.3 | 3009 | 12.0 / 21.0 / 31.0 | 7.5 / 0.4 / 6.8 / 15.3 | 7.0 (184) | 14.0 (317) | 0 / 0 / 0 |
| r3-u50 (11) | 2843 | 0 | 9.5 | 695 | 13.0 / 22.0 / 42.0 | 7.8 / 0.8 / 6.4 / 16.1 | 6.6 (77) | 16.0 (74) | 0 / 0 / 0 |

- Server p50s for the u200 group: `load` 3.8, `sim` 0.2, `commit` 2.8, `total` 8.1 ms
  (`docs/load/m3/results.csv:3`).
- The README rounds the stress rps to 423 per second (`docs/load/m3/README.md:92-93`).

### Per-run `verify.json` and `errors.json`

<!-- prettier-ignore -->
| Run | Farms | Accepted | Lost updates | Gaps | Unanswered | Mismatched | `unsafeTransaction` | `errorLines` |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| r1-u50 | 140 | 674 | 0 | 0 | 0 | 0 | 0 | 0 |
| r2-u50 | 140 | 888 | 0 | 0 | 0 | 0 | 0 | 0 |
| r3-u50 | 140 | 869 | 0 | 0 | 0 | 0 | 0 | 0 |
| r1-u200 | 560 | 3401 | 0 | 0 | 0 | 0 | 0 | 0 |
| r2-u200 | 560 | 3472 | 0 | 0 | 0 | 0 | 0 | 0 |
| r3-u200 | 560 | 3691 | 0 | 0 | 0 | 0 | 0 | 0 |
| stress-u200 | 240 | 2618 | 0 | 0 | 0 | 0 | 0 | 0 |
| concurrency | 1000 | 2000 | 0 | 0 | 0 | 0 | 0 | 0 |

Command: `cat docs/load/m3/<run>/verify.json docs/load/m3/<run>/errors.json` (21 Dec 2026).

### Stress run (reported, not judged; `docs/load/m3/README.md:90-110`)

<!-- prettier-ignore -->
| Server p95 (ms) | M3 | Spike B100 |
| --- | --- | --- |
| Action `total` | 985.4 | 24.07 |
| Action `load` / `sim` / `commit` | 773.0 / 0.6 / 263.2 | 15.14 / 0.15 / 16.29 |
| Read `total` | 512.3 | 13.08 |
| Worst-case `load` | 516.9 (n = 893) | 13.44 |
| Client action p50 / p95 | 800 / 1,000 | – / 100 |

- 50,731 requests at 423 per second, 0 failures; `load` includes waiting for one of postgres.js's 10
  pooled connections (`docs/load/m3/README.md:92-94`).
- 1,332 measured requests were actions (all accepted); the whole run committed 2,618 actions, about
  11 commits per second (`docs/load/m3/README.md:105-109`).

### Concurrency (M3's stand-in for MUST-13.5, now SHOULD-09.9)

- 1,000 pairs, each on its own farm, two harvests sent at once with `expectedSeq: 2`
  (`docs/load/m3/README.md:58-60`, `:114-117`).
- `jq -c 'del(.pairs)' docs/load/m3/concurrency/concurrency.json`:
  `{"statuses":{"200":2000}, "collisions":988,"rebased":1000}`.
- 988 pairs collided and the loser committed on a retry; 12 ran after the first committed; every
  farm's log ends at seq 4 (`docs/load/m3/README.md:119-124`).

### Run history

- Four attempts; the first r1-u50 had one failed action from Node's 5 s keep-alive timeout, so
  `run.sh` now gives `next start` a 65 s keep-alive and every run was redone
  (`docs/load/m3/README.md:140-148`).
- Docker Hub answered 429 on the image pull; `mirror.gcr.io` served the same digest
  (`docs/load/m3/README.md:132`).
- `tools/load` unit tests: `Ran 7 tests`, `OK` (`docs/load/m3/README.md:137`).

## Load harness and environment

<!-- prettier-ignore -->
| File | Role (from its header) |
| --- | --- |
| `tools/load/locustfile.py` | The M3 load profile (#388), ported from the spike's |
| `tools/load/prepare.py` | Signs up one run's players and writes the plan `seed.mjs` seeds |
| `tools/load/seed.mjs` | Seeds the farms and checks them afterwards through the admin connection |
| `tools/load/run.sh` | One load run inside the load devcontainer |
| `tools/load/matrix.sh` | The whole M3 load run, resumable |
| `tools/load/concurrency.py` | Two harvests on one farm at the same moment, per pair farm |
| `tools/load/results.py` | The run's numbers, with ADR-0001's and MUST-13.8–13.10's definitions |

- ADR-0009: no app container anywhere; a devcontainer for the load VM only (sections 1, 2);
  `docker-outside-of-docker` with `--network=host`, Postgres in a container (section 3); base image
  `node:24-bookworm` pinned by digest (section 4). Decided with the admin on 22 Nov 2026 in #39;
  built by #501.
- Load runs once per milestone on a cloud VM, "never in CI: shared runners make timings noise, and
  Actions minutes are tight" (ADR-0007, "Load and concurrency").

## Sim benchmark (`ci / bench`)

- Only bench file: `packages/sim/src/sim/tests/advance.bench.ts`
  (`grep -rln "bench(" apps packages tests`, 23 Dec 2026).
- Largest farm read from `currentContent`: every plot, every facility at its highest tier with a
  full queue, every pen and upgrade, every order slot refilling, every add-on
  (`packages/sim/src/sim/tests/advance.bench.ts:6-21`).
- Runs: `{ warmupIterations: 3, warmupTime: 0, iterations: 5, time: 0 }`; budgets 50 ms and 1 ms
  (`packages/sim/src/sim/tests/advance.bench.ts:144-146`).
- CI on 16e0c39 (`gh api repos/sssoto17/sunny-pastures/check-runs/158476818976/annotations`, 23 Dec
  2026; the job runs the bench in the `unit` and `ui` projects): `advance()` 30 days, median of 5:
  0.881 ms and 0.711 ms (budget 50 ms); `apply()` per call, median of 5: 0.004 ms and 0.006 ms
  (budget 1 ms). The `apply` bench calls 1068 varied actions per run (job log).

## Prediction timing (BASE-05, `ci / ui`)

- `apps/web/e2e/prediction.test.ts`, budget 100 ms (`apps/web/e2e/prediction.test.ts:14`), #674
  closed 30 Nov 2026.
- CI on 16e0c39 (`gh api repos/sssoto17/sunny-pastures/actions/jobs/158476818795/logs`, 23 Dec
  2026), set 1 medians: chromium-phone-timing 31.1 ms, firefox-phone-timing 19 ms,
  webkit-phone-timing 21 ms (budget 100).

## Playtest metrics (MUST-19, #966)

- #966 closed 10 Dec 2026, milestone M6 All Musts
  (`gh api repos/sssoto17/sunny-pastures/issues/966`, 21 Dec 2026).
- Delivered: tables `latency_samples`, `reconciliation_reports`, `unlock_events` in the `game`
  schema, insert-only for `game_api`, written in Next's `after()` behind `METRICS_ENABLED=true`
  (ADR-0007, "The playtest metrics (MUST-19; #966)"); migration
  `supabase/migrations/20261210095502_metrics_tables.sql`; export
  `supabase/snippets/metrics-export.sql`; `METRICS_ENABLED=` placeholder at `.env.example:24`.
- Open point: every request writes a sample, an unauthenticated 401 included; the #871 limiter
  covers neither a 401 nor `GET /api/farm` (ADR-0007, "The playtest metrics").
- Both exports, the metrics and `supabase/snippets/playtest-export.sql` (what each participant did,
  from the action log; PR #1410), run on the production database after the deadline:
  `docs/playtests/playtest.md:95`; template section "Visits and metrics window (MUST-19)" at
  `docs/playtests/results-template.md:6`.

## Related issues (`gh api repos/sssoto17/sunny-pastures/issues/<N>`, 23 Dec 2026)

<!-- prettier-ignore -->
| Issue | Title | State | Milestone |
| --- | --- | --- | --- |
| #15 | Spike: cloud environment for the load matrix | closed 6 Nov | M1 Persistence spike |
| #28 | Check transaction use under load: postgres.js UNSAFE_TRANSACTION in the B100 stress run | closed 23 Nov | Tooling backlog |
| #33 | Spec: response-time criteria for M3 from the load matrix | closed 19 Nov | M3 Actions persist end to end |
| #41 | CI: sim boundaries, benchmark budget and mutation score | closed 19 Nov | M3 Actions persist end to end |
| #43 | Preview gates: Lighthouse, axe, bundle ratchet and latency smoke | open | Tooling backlog |
| #388 | M3 load run: Locust against the game API | closed 22 Nov | M4 Playable slice live |
| #876 | 1,000 gift-and-harvest pairs on one farm (MUST-13.5) | open | Shoulds |
| #966 | System metrics for the playtests: reconciliation rate, unlock curves and latency samples (MUST-19) | closed 10 Dec | M6 All Musts |
| #1019 | Verify the combined playtest is recruited, booked and on a signed-off staging build (#968) | open | M5 Playtest 1 |

## Missing

- Load run on the current content (rules version 13, `packages/sim/src/content/index.ts:1103`): the
  M3 run is from 22 Nov 2026; no issue yet.
- Load against the deployed stack (SHOULD-03) and `tools/analysis/` (`ls tools` shows only `load`):
  no issue yet.
- Production or preview latency (BASE-04, `preview / latency`) and Lighthouse
  (`preview / lighthouse`): #43 (open, Tooling backlog).
- Playtest metrics data (MUST-19.1–19.3): no exported data in the repo (the export query
  `supabase/snippets/metrics-export.sql` exists, #966); #1019 (open, M5 Playtest 1) covers the
  playtest, which runs on production with `METRICS_ENABLED=true`
  (`docs/playtests/playtest.md:46-48`); no issue yet for the analysis.
- Gift-and-harvest concurrency (SHOULD-09.9, was MUST-13.5): #876 (open, Shoulds).
- B100 re-measured against A at stress level (ADR-0001 revisit trigger): no issue yet.
