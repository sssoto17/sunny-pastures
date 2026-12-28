# Evidence: simulation and determinism

Sources read: ADR-0001, ADR-0003, ADR-0006, ADR-0010, GLOSSARY.md, CONSTRAINTS.md, spec.md,
`packages/sim/`, `.github/scripts/determinism-gate.mjs`, `.fallowrc.jsonc`, `eslint.config.mjs`,
`vitest.config.mts`, `apps/web/src/client/` and `apps/web/src/server/game/`, CI logs; gathered 21
Dec 2026, refreshed 23 Dec 2026 from `main` at 16e0c39.

## Requirements the sim answers

<!-- prettier-ignore -->
| ID | What it asks | Source |
| --- | --- | --- |
| MUST-10 | One deterministic simulation (`packages/sim`) shared by client and server | `docs/requirements/moscow.md:39` |
| MUST-10.1 | Zero runtime dependencies, no I/O, no `Date.now()`, `Math.random()` or `node:*`; a CI check, not review | `docs/requirements/spec.md:253` |
| MUST-10.2 | Client and server run the same sim code and reach the same state hash | `docs/requirements/spec.md:254` |
| MUST-10.3 | All randomness from the farm's seeded PRNG, seeded from the farm's id | `docs/requirements/spec.md:255` |
| MUST-10.5 | State hash inside the sim: canonical JSON, pure-TypeScript SHA-256, exported as `stateHash` | `docs/requirements/spec.md:257` |
| MUST-07.1 | While away the farm does what it would have done if watched; one step or many gives the same farm | `docs/requirements/spec.md:195` |
| MUST-07.4 | Advancing the most-automated farm 30 days takes ≤ 50 ms on the server | `docs/requirements/spec.md:198` |
| MUST-12.2 | Reconciliation: the client takes the server's farm and reapplies its unconfirmed actions | `docs/requirements/spec.md:281` |
| MUST-12.4 | A silent difference snaps to the server's farm and counts in the reconciliation metric | `docs/requirements/spec.md:283` |
| MUST-13.6 | Logs written under an earlier rules version still load and rebuild to the same farm | `docs/requirements/spec.md:303` |
| MUST-14.1–14.8 | Property tests: time-splitting, replay equals prediction, determinism, bounds, conservation, refusals, time order, ties | `docs/requirements/spec.md:316-323` |

## Glossary terms

<!-- prettier-ignore -->
| Term | Definition (short) | Source |
| --- | --- | --- |
| Snapshot | Stored copy of a farm after one seq; the log is the source of truth, a snapshot a cache | `GLOSSARY.md:34` |
| Rules version | A whole number naming one set of content; never changes once released | `GLOSSARY.md:38` |
| Version upgrade | Bringing a farm from one rules version's shape to the next | `GLOSSARY.md:42` |
| Base snapshot | The snapshot just after a farm's version upgrade, written with its first action under it | `GLOSSARY.md:46` |
| Server time | The only clock the game trusts | `GLOSSARY.md:53` |
| Offline progress | What a farm produces while away, computed on return, not while away | `GLOSSARY.md:56` |
| Automated step | A change the farm makes by itself at a server time, with no action behind it | `GLOSSARY.md:60` |
| Prediction | The client's own result of an action, shown before the server confirms it | `GLOSSARY.md:163` |
| Reconciliation | Replacing a prediction with the server's result, then reapplying unconfirmed actions | `GLOSSARY.md:166` |
| State hash | A fingerprint of a farm's state, used to tell whether two copies agree exactly | `GLOSSARY.md:170` |

## Public API (`packages/sim/src/index.ts`)

<!-- prettier-ignore -->
| Export | Kind | Line |
| --- | --- | --- |
| `currentContent`, `currentRulesVersion`, `sliceContent` | values | `packages/sim/src/index.ts:3` |
| `AddOn`, `Content`, `Crop`, `Facility`, `FacilityTier`, `GoodCount`, `LevelRow`, `OrderGood`, `Pen`, `PenUpgrade`, `PenUpgradeStep`, `Recipe`, `Store`, `StoreId`, `TierRow` | content types | `packages/sim/src/index.ts:4-20` |
| `isOn` | function | `packages/sim/src/index.ts:21` |
| `FacilityAction`, `Job`, `OwnedFacility` | types | `packages/sim/src/index.ts:22` |
| `GiftAction` | type | `packages/sim/src/index.ts:23` |
| `stateHash` | function | `packages/sim/src/index.ts:24` |
| `Order`, `OrderAction`, `OrderSlot` | types | `packages/sim/src/index.ts:25` |
| `createSim` | function | `packages/sim/src/index.ts:26` |
| `Sim` | type | `packages/sim/src/index.ts:27` |
| `findNextUpgrade`, `troughCapacityOf` | functions | `packages/sim/src/index.ts:28` |
| `Animal`, `OwnedPen`, `PenAction` | types | `packages/sim/src/index.ts:29` |
| `growMsOf` | function | `packages/sim/src/index.ts:30` |
| `Plot`, `PlotAction` | types | `packages/sim/src/index.ts:31` |
| `capacityOf`, `findNextStorageUpgrade` | functions | `packages/sim/src/index.ts:32` |
| `StorageAction` | type | `packages/sim/src/index.ts:33` |
| `mulberry32` | function | `packages/sim/src/index.ts:34` |
| `levelOf` | function | `packages/sim/src/index.ts:35` |
| `Action`, `ApplyResult`, `Attempt`, `FarmState`, `Refusal` | types | `packages/sim/src/index.ts:36` |

- Second entry point `./versions` (server-only registry): `packages/sim/package.json` `exports`
  (`jq '.exports | keys' packages/sim/package.json` gives `"."`, `"./versions"`).
- `Sim` interface: `newFarm(farmId)`, `apply(state, action, at)`, `attempt(state, action, at)`,
  `advance(state, to)`: `packages/sim/src/sim/index.ts:41-61`; `createSim(content)` at
  `packages/sim/src/sim/index.ts:63`.
- Runtime dependencies: `jq .dependencies packages/sim/package.json` gives `null` (23 Dec 2026).
  Only devDependency: `"fast-check": "4.11.0"` (`packages/sim/package.json:23`).
- Modules under `packages/sim/src/`: `advance`, `content`, `facilities`, `gifts`, `hash`,
  `invariants`, `orders`, `owned`, `pens`, `plots`, `progress`, `random`, `sim`, `state`, `storage`,
  `versions` (`ls packages/sim/src`).

## Design decisions (ADR-0003)

<!-- prettier-ignore -->
| Decision | Pattern named | Alternatives rejected | Source |
| --- | --- | --- | --- |
| Rules are a function of content: `createSim(content)`; the state has no version field | Dependency injection through a factory; content as data | content as module constants (spike's `GROW_MS`); a version field in the state | ADR-0003, section 1 (D5) |
| `advance` takes the earliest automated step ≤ `to` until none is left; steps at exactly `to` run; ties broken by MUST-10.6's key | Discrete-event simulation, next-event time advance | fixed ticks (604,800 steps per entity per week at 1 s); a closed form per entity | ADR-0003, section 2 (D6) |
| `time`, `at`, `to` are integer ms; content timers whole seconds, converted once in `createSim`; `advance` to an earlier time is a no-op; `apply` before `s.time` is refused | none (representation) | seconds as sim time; fractional numbers or `Date` objects | ADR-0003, section 3 (D7) |
| `apply` returns `{ ok: true, state }` or `{ ok: false, reason }`; throws only for programmer errors | Result-typed refusals | throwing on a refusal | ADR-0003, section 4 (D15) |
| State is plain JSON: no `Map`, `Set`, `Date`, `bigint`, `undefined`, classes; derived values (Level, unlocks) computed, not stored | Plain immutable data; single source of truth; discriminated unions | `Map`/`Set`/classes; storing derived values; goods as arrays | ADR-0003, section 5 (D12) |
| `stateHash`: canonical JSON (keys sorted) + pure-TypeScript SHA-256, 64 lowercase hex digits; tested against NIST vectors and 55/56/63/64/65-byte inputs | Canonical serialization plus cryptographic hash | a 53–64-bit non-cryptographic hash; hashing outside the sim (`crypto.subtle` is async) | ADR-0003, section 6 (D8) |
| One mulberry32 stream per purpose (`yields`, `orders`); seed = first 32 bits of `stateHash(farmId + ":" + purpose)`; stream state lives in the farm state | Seeded PRNG, independent streams per purpose | one shared stream; sfc32 or xoshiro128\*\*; a hash per draw | ADR-0003, section 7 (D9) |
| Speed budget: `advance()` 30 days ≤ 50 ms, `apply()` ≤ 1 ms | none (a budget) | designing for 7 days | ADR-0003, section 8 (D13) |
| Every number a safe integer; no transcendental maths; no 32-bit operators on times; keys sorted by UTF-16 code unit; non-finite numbers throw | Integer fixed-point arithmetic (per-mille, floor division) | floats rounded at the end; `bigint`; a deterministic maths library | ADR-0003, section 10 (D16) |
| Content check `checkContent(content)` returns every broken rule as data; not run inside `createSim` | Notification; table-driven validation; least fixed point | throwing on first failure; a schema library (zod); checking in `createSim`; properties over generated content | ADR-0003, section 17 (#89) |
| Quick wheat at Level 1: `firstLevelGrowSeconds`, 12 s against 120 s, from rules version 5 (22 Dec 2026, #1439) | Feature switch in content (ADR-0006, section 8) | quick only before the first harvest; a stored count of plantings; a shorter time shown only in the client | `docs/adr/0003-simulation-design.md:355-373` |
| A quick first job: `firstJobSeconds`, chicken feed 15 s against 60 s, from rules version 6 (22 Dec 2026, #1439) | the same switch, as an optional content field | quick feed at a Level; new content in version 5 | `docs/adr/0003-simulation-design.md:375-389` |
| Level 1 wheat ripens together, a grow time after the last planting: `firstLevelRipensTogether`, from rules version 8 (26 Dec 2026, #1514) | the same switch | the new plot taking the first one's time; a time rounded to a clock mark; a client that hides ripe crops | ADR-0003, section 21 |
| Level 2 at 8 XP in place of 10, so any first order reaches it, from rules version 9 (27 Dec 2026, #1526) | content as data, with a declared version upgrade that pays the Level's coins | larger wheat orders at Level 1; more XP for wheat | ADR-0003, section 22 |
| Trough steps of 5 and 10 portions for chickens, 3 and 6 for cows, in place of 2 and 3, from rules version 10 (27 Dec 2026, #1527) | content as data, with a declared version upgrade that keeps the steps a farm bought | keeping 2 and 3; a capacity counted per animal | ADR-0003, section 23 |
| 15 Levels in place of 5, each with one thing that stands for it, from rules version 11 (27 Dec 2026, #1533) | content as data, with a declared version upgrade that lifts a saved farm to the Level that keeps its unlocks | ten Levels; higher prices; leaving saved farms at their XP | ADR-0003, section 24 |
| One cow in a new cow pen in place of two, the second sold at Level 10, from rules version 12 (28 Dec 2026, #1553) | content as data | the second cow at Level 8; the third cow at Level 12 | ADR-0003, section 25 |
| Collecting from a pen takes what the barn has room for: `pensCollectWhatFits`, from rules version 13 (28 Dec 2026, #1566) | Feature switch in content (ADR-0006, section 8) | refusing to feed a pen whose pile would outgrow the barn; a larger barn | ADR-0003, section 26 |
| A refusal carries a `Refusal` (kind + numbers, no words) via `attempt`; client phrases it | Error codes as data, phrased at the edge | player names in sim content; `Refusal` on `apply`'s result; rewording the sim's sentence | ADR-0003, section 20 (#1052) |

- Why integers: `Math.pow`/`exp`/`log` results "can differ between V8 and JavaScriptCore, which
  would split client and server hashes" (ADR-0003, section 10).
- Time-splitting (MUST-14.1) "holds by construction" because steps at exactly `to` are processed
  (ADR-0003, section 2).
- The ADR's Patterns table lists 24 patterns with where and why (ADR-0003, "Patterns").
- Code: `streamSeed` at `packages/sim/src/random/index.ts:20-22`, `mulberry32` at
  `packages/sim/src/random/index.ts:25-31`; `stateHash` at `packages/sim/src/hash/index.ts:9-11`;
  canonical JSON key sort at `packages/sim/src/hash/canonicalJson.ts:39`; `StepSource` (Strategy) at
  `packages/sim/src/advance/index.ts:52`; `FarmState.streams` at
  `packages/sim/src/state/index.ts:41`.

## Purity enforcement (MUST-10.1)

<!-- prettier-ignore -->
| Mechanism | What it blocks | Source |
| --- | --- | --- |
| CONSTRAINTS.md row "Boundaries: sim purity" | 0 violations; imports, `node:*`, `Date.now`, `Math.random`, `performance.now`, `crypto.getRandomValues`, `crypto.randomUUID`, `fetch`, `setTimeout`, `setInterval`, `setImmediate`, argument-less `new Date()`; tests may import only `vitest` and `fast-check`; check `ci / boundaries` and `ci / lint`; enforced by #41 | `CONSTRAINTS.md:118` |
| Fallow zones | `sim` (`packages/sim/src/**`) and `simVersions` (`packages/sim/src/versions/**`) | `.fallowrc.jsonc:103-104` |
| Fallow zone rule | `sim` may import from no other zone (`allow: []`) | `.fallowrc.jsonc:180` |
| Fallow `calls.forbidden` | the nine banned callees, for `sim` and `simVersions` | `.fallowrc.jsonc:210-241` |
| ESLint `Date` | `Date` identifier except `new Date(value)`, `Date.UTC`, `Date.parse` | `eslint.config.mjs:231-235` |
| ESLint `Intl.DateTimeFormat()` | no-argument form (formats current time) | `eslint.config.mjs:236-241` |
| ESLint dynamic import | `import(…)` in the sim | `eslint.config.mjs:242-245` |
| ESLint classes | `ClassDeclaration`, `ClassExpression` | `eslint.config.mjs:246-251` |
| ESLint 32-bit ops | bitwise ops on time-named identifiers; `\| 0` | `eslint.config.mjs:252-260` |
| ESLint imports | packages and `node:*` in sim source | `eslint.config.mjs:485` |
| ESLint properties | `Date.now`, `Math.random` | `eslint.config.mjs:493-497` |
| ESLint sim tests | imports other than `vitest`, `fast-check`, sim files | `eslint.config.mjs:514` |

## Verification

### Property tests (fast-check)

- Fixed seed `0x5eed`, run count from `SIM_PROPERTY_RUNS`: `vitest.config.mts:10`, `:55`. Default
  100 when unset (`vitest.config.mts:10`); `ci / test` sets `'1000'`
  (`.github/workflows/ci.yml:196`).
- Timeout 15 ms per run, never below 5 s: `vitest.config.mts:16`; at 1,000 runs that is 15 s, "4×
  the slowest property measured in CI on main (3.7 s)" (ADR-0003, section 9).
- Task end runs 1,000 when the branch changes `packages/sim` (`.github/scripts/sim-changed.mjs`;
  `package.json:37`), after #175 and #176 passed at 100 and failed in CI (ADR-0003, section 9,
  "Applied 16 Nov, #272").
- Lint enforces the opt-in: `inject('fastCheck')` only through `requireProvided` and with the
  property timeout (`eslint.config.mjs:211-226`; ADR-0003, section 9, #208, #213).
- Files reading `inject('fastCheck')` (`grep -rl` over `packages/sim/src`):
  `hash/tests/index.test.ts`, `random/tests/index.test.ts`, `sim/tests/properties.test.ts`,
  `sim/tests/ties.test.ts`, `state/tests/index.test.ts`, `versions/tests/check.test.ts`,
  `versions/tests/grownContent.test.ts`, `versions/tests/record.ts`,
  `versions/tests/rulesVersionCheck.test.ts`.
- Reach tests assert each case at least once per 20 runs (`reachMargin`) (ADR-0003, section 9;
  `packages/sim/src/sim/tests/ties.test.ts:218`).

<!-- prettier-ignore -->
| Property | Test | Source |
| --- | --- | --- |
| MUST-14.1 time-splitting | "advancing in two steps equals advancing in one" | `packages/sim/src/sim/tests/properties.test.ts:681` |
| MUST-14.2 replay equals prediction (restated: replay from serialized mid-run snapshot) | "replaying from a serialized mid-run snapshot equals the uninterrupted run" | `packages/sim/src/sim/tests/properties.test.ts:696` |
| MUST-14.3 determinism (two fresh `createSim` instances) | "two fresh sims give the same farm for the same id, actions and times" | `packages/sim/src/sim/tests/properties.test.ts:716` |
| MUST-14.4 bounds | "coins, goods, plots, queues and pens stay within their bounds, as safe integers" | `packages/sim/src/sim/tests/properties.test.ts:1174` |
| MUST-14.5 conservation | two tests | `packages/sim/src/sim/tests/properties.test.ts:1241`, `:1267` |
| MUST-14.6 refusals | "a refused action leaves the farm unchanged" | `packages/sim/src/sim/tests/properties.test.ts:728` |
| MUST-14.7 time order | "time never runs backwards…" | `packages/sim/src/sim/tests/properties.test.ts:767` |
| Idempotent `advance` (added) | "advance is idempotent…" | `packages/sim/src/sim/tests/properties.test.ts:795` |
| MUST-14.8 ties | "give the same hash when advance is split at the tie, or a ms before it, or the farm's keys are in another order" | `packages/sim/src/sim/tests/ties.test.ts:191`; over the current content `:241` |

- Since #1429 (closed 23 Dec 2026) the properties run over three contents: the slice, one that
  reaches every Level, and the current rules version's
  (`packages/sim/src/sim/tests/properties.test.ts:648-654`). Before that they never played the
  current version (`docs/reviews/architecture-2026-12-22.md:29`, candidate R1).
- A reach test asserts that the current version's runs have every action type accepted and every
  crop, pen and facility worked (`packages/sim/src/sim/tests/properties.test.ts:859-860`).
- MUST-14.5's oracle is a dispatch table keyed by action type, so a new type without an entry fails
  the build (`packages/sim/src/sim/tests/properties.test.ts:356-359`).
- `ci / test` on 16e0c39: 5,085 tests passed in 228 files
  (`gh api repos/sssoto17/sunny-pastures/actions/jobs/158476920203/logs`, 23 Dec 2026).

### Determinism gate (`ci / determinism`, #48)

- CONSTRAINTS.md row: "The same recorded action script gives the same state hash in two separate
  runs", runs at task end and CI (`CONSTRAINTS.md:123`).
- The recorded 500-step script plays in two separate Node processes; fails unless both end on the
  same state hash and plain JSON and match the recorded hash
  (`.github/scripts/determinism-gate.mjs:2-5`).
- The sim is built with the repo's `tsc` and `tsconfig.build.json`, the JavaScript Next bundles
  (`.github/scripts/determinism-gate.mjs:8-9`).
- Process 1: `TZ=UTC`, `LANG=C.UTF-8`; process 2: `TZ=Pacific/Chatham`, `LANG=da_DK.UTF-8`
  (`.github/scripts/determinism-gate.mjs:53-59`). Each also plays the script twice and replays it
  from JSON snapshots (`.github/scripts/determinism-gate.mjs:10-12`).
- Floors: at least 10 refused and 400 accepted; an 8-hour gap
  (`.github/scripts/determinism-gate.mjs:46-50`).
- Script: `jq '.steps|length'` gives 500, `farmId` `determinism-gate`
  (`packages/sim/src/sim/tests/determinismScript.json`); played under `sliceContent`
  (`packages/sim/src/sim/tests/playScript.ts:49`).
- Recorded hash: `5aa92b602401b04115c6723bc87ccdd672c0779e90910782151c52f14b12dccd`
  (`packages/sim/src/sim/tests/determinismScript.hash`).
- CI run on 16e0c39 (`gh api repos/sssoto17/sunny-pastures/actions/jobs/158476819066/logs`, 23 Dec
  2026): process 1 "time zone UTC, locale en-US", process 2 "time zone Pacific/Chatham, locale
  da-DK"; each "475 accepted, 25 refused, state hash 5aa92b60…2dccd"; "pass, both processes match …
  (0.8 s)".
- A released rules version's hash never changes; a new version adds its own
  (`.github/scripts/determinism-gate.mjs:18`; ADR-0006, Consequences).
- Origin: the persistence spike's step 0 ran the 500-action script (seed 42, an 8-hour gap, 44
  refused actions) twice with replays from snapshots at N = 1, 25 and 100
  (`docs/spikes/persistence/gate.md:10-13`).

### Sim speed bench (`ci / bench`, #41)

- Row: `advance()` across 30 days on the largest content farm ≤ 50 ms; `apply()` ≤ 1 ms per call
  (`CONSTRAINTS.md:122`). Measured with 3 warm-up runs discarded, median of 5, one re-measure if
  over (`CONSTRAINTS.md:155-162`; `packages/sim/src/sim/tests/advance.bench.ts:146`).
- Largest farm is built from `currentContent` (`packages/sim/src/sim/tests/advance.bench.ts:21`).
- Results on 16e0c39 (`gh api repos/sssoto17/sunny-pastures/check-runs/158476818976/annotations`, 23
  Dec 2026; run once per Vitest project, `unit` and `ui`, per the job log): `advance()` 30 days,
  median of 5: 0.881 ms and 0.711 ms (budget 50 ms); `apply()` per call, median of 5: 0.004 ms and
  0.006 ms (budget 1 ms).

### Other sim checks

- Mutation score ≥ 60% on changed `packages/sim` files, _warn_, `ci / mutation`
  (`CONSTRAINTS.md:124`).
- Changed-line coverage ≥ 90% for `packages/sim` (`CONSTRAINTS.md:116`).

## Rules versions (ADR-0006)

<!-- prettier-ignore -->
| Decision | Pattern named | Rejected | Source |
| --- | --- | --- | --- |
| Every log row and snapshot records its rules version; replay never crosses a version; a version upgrade at the boundary | Event Sourcing with versioned events and snapshots; Upcaster; Registry | each action under its own version without an upgrade step; rewriting old logs; only non-refusing changes; eager rewrite at deploy | ADR-0006, section 1 |
| Versions are sequential integers with frozen content; `stateHash(content)` recorded at release | Registry; content as data | content hash as version; hand-bumped integer without hash check; check that current version is released | ADR-0006, section 2 |
| Base snapshot written lazily by the first commit after release | Lazy migration on the next write | eager deploy job; writing the base on first load | ADR-0006, section 3 |
| Offline gap across a release advances under the new version | none | advance under N up to a release time | ADR-0006, section 4 |
| `upgrade(farm)` per version, chained, total | Upcaster | tolerant reading with additive-only content | ADR-0006, section 6 |
| Work in flight keeps its stored end time | store facts, not derived values | store start time, derive the end | ADR-0006, section 7 |
| One sim reproduces every kept version; behaviour changes are content switches; versions only go forward; rollback is a new version | Feature switch in content; monotonic version with fix-forward | old sim builds side by side; code changes altering old outcomes; DB row naming the live version | ADR-0006, section 8 |
| Rules-version check: frozen content, old logs replay, upgrades total, boundary replay | Golden-file tests plus property-based tests | generated logs only; real logs only | ADR-0006, section 10 |

- Registry (`packages/sim/src/versions/index.ts:150-229`): v1 `sliceContent`, contentHash
  `4977eba6…ffcaef`; v2 `v2Content`, contentHash `c65f0f3c…fcdf9e`; v3 `v3Content`, contentHash
  `2ce9520e…495a36`; v4 `v4Content`, contentHash `bc1856a6…2fd518`, `upgrade: switchAddOnsOn`,
  `changes: ["facilities"]`; v5 `v5Content`, contentHash `afc69a6a…fddfd1`; v6 `v6Content`,
  contentHash `9ebedea8…d449fe`; v7 `v7Content`, contentHash `7b4c42fd…59e50b`; v8 `v8Content`,
  contentHash `ebcc16a1…1d905d`; v9 `v9Content`, contentHash `690cceb5…bb1e7b`,
  `upgrade: payPassedLevels`, `changes: ["coins"]`; v10 `v10Content`, contentHash `bd6d6956…af75a6`,
  `upgrade: enlargeTroughs`, `changes: ["pens"]`; v11 `v11Content`, contentHash `7b7650fc…4d5568`,
  `upgrade: spreadLevels`, `changes: ["xp", "coins", "plots"]`; v12 `v12Content`, contentHash
  `3dac79dd…1bc384`; v13 `v13Content`, contentHash `0f60ecaa…813a7d`.
- Comment: v1 released for playtest 1; v2 adds corn, cows, dairy, pen upgrades; v3 adds strawberries
  and strawberry cake (#861); v4 turns on the add-on switches (#1144); v3 and v4 released once
  staging farms had played them (#1191); v5 makes wheat quick at Level 1 and v6 the feed mill's
  first job (#1439), both released before the testers' farms play them; v7 gives the cow pen its
  upgrades (#1502), v8 lets the wheat of Level 1 ripen together (#1514), v9 puts Level 2 at 8 XP
  (#1526), v10 makes the trough steps larger (#1527), v11 spreads the unlocks over 15 Levels
  (#1533), v12 starts the cow pen with one cow (#1553) and v13 lets a pen's collect take what the
  barn has room for (#1566), all released the same way
  (`packages/sim/src/versions/index.ts:133-149`).
- `currentRulesVersion = 13` (`packages/sim/src/content/index.ts:1103`);
  `currentContent = v13Content` (`packages/sim/src/content/index.ts:1106`);
  `v4Content = { ...v3Content, addOnSwitches: true }` (`packages/sim/src/content/index.ts:715`).
- Recorded logs: `rulesVersion1`, and a generated and a steered one each for versions 2 to 13
  (`packages/sim/src/versions/tests/recordings.ts:32-58`).
- "Released" amended 6 Dec 2026 (#926): when a farm first persists an action row or snapshot under
  it; v2 released 7 Dec 2026, v3 and v4 frozen 22 Dec 2026 (#1191), v5 and v6 frozen 23 Dec 2026
  (#1439), v7 frozen 24 Dec 2026 (#1502), v8 frozen 26 Dec 2026 (#1514), v9 frozen 27 Dec 2026
  (#1526), v10 frozen 27 Dec 2026 (#1527), v11 frozen 27 Dec 2026 (#1533), v12 frozen 28 Dec 2026
  (#1553), v13 frozen 28 Dec 2026 (#1566) (ADR-0006, section 2).
- Accepted trade-offs: rules code frozen only by sampled logs; versions and content switches
  accumulate; offline time across a release follows the new rules; nothing fails when `main` serves
  an open version (ADR-0006, Consequences). A CI check that freezes a version when it merges is
  filed for after the hand-in: #1448 (`docs/retros/2026-12-20.md:259-261`).

## Persistence and offline progress (ADR-0001)

- Store B100: append-only action log per farm, snapshot after every 100th action (ADR-0001,
  Decision).
- "Both compute offline progress lazily: nothing runs while a player is away; the next request
  advances the farm to server time in memory. Reads never write." (ADR-0001, Candidates).
- Handler loop:
  `processed? → load → advance(state, at) → apply(state, action, at) → commit → on conflict: retry (max 3)`
  (ADR-0001, Store interface).
- Patterns: Repository, Strategy (+ factory), Functional core / imperative shell, Optimistic Offline
  Lock, Idempotent Receiver, Event Sourcing + Snapshot, Interface Segregation, shared gateway
  (ADR-0001, Patterns).
- Server time read once per request, never from the client (T1, MUST-11.1):
  `apps/web/src/server/game/index.ts:92`; clamp `at = Math.max(stampedAt, farm.state.time)`:
  `apps/web/src/server/game/index.ts:108`.
- `GET /api/farm` returns the loaded farm unadvanced: `loadFarm`,
  `apps/web/src/server/game/index.ts:151-156`; every response carries a `Rules-Version` header
  (`apps/web/src/server/http/index.ts:259`).

## Client prediction and reconciliation (ADR-0010, ADR-0006 "The client")

- One client sim: `export const clientSim: Sim = createSim(currentContent)`
  (`apps/web/src/client/sim/index.ts:16`); rejected: a sim per component (three before #1014),
  restating a rule in the UI (`apps/web/src/client/sim/index.ts:10-14`).
- Store holds the confirmed envelope, pending actions (each with its idempotency key), `now`;
  predicted farm = confirmed state + pending actions applied in order, advanced to `now`; offline
  return "falls out of this" (ADR-0010, section 4). Pattern: observable store with selectors
  (Zustand); rejected `useReducer` + context, own `useSyncExternalStore` store (ADR-0010, section
  4).
- `predict`: `apps/web/src/client/store/predict.ts:13-25`; an action now refused stays pending but
  is left out.
- `isReconciled`: server answer differs from the sim's prediction at the server's time, compared by
  `stateHash` (`apps/web/src/client/store/predict.ts:33-41`); counted at
  `apps/web/src/client/store/sync.ts:109`.
- Clock: `Math.max(Date.now(), confirmed.at, now)`, never backwards (MUST-11.3)
  (`apps/web/src/client/store/index.ts:116`).
- Rules-version mismatch: reload instead of predicting (`apps/web/src/client/store/index.ts:133`;
  message at `:101`). Pattern: version negotiation by tag; rejected: shipping the registry to the
  client (ADR-0006, "The client").
- 422 refusal rolls the prediction back; `busy`, `internal` and network failures retry with the same
  idempotency key (ADR-0010, section 5). Pattern: gateway module.
- Reconciliation counts are sent as an optional `report: { predicted, reconciled }`, validated at
  `apps/web/src/server/http/index.ts:327-341`, stored in `reconciliation_reports`
  (`apps/web/src/server/store/index.ts:270-271`; `apps/web/src/server/store/schema.ts:136`) (#966).
- BASE-05 (prediction ≤ 100 ms after a tap), CI 16e0c39, `ci / ui` log
  (`gh api repos/sssoto17/sunny-pastures/actions/jobs/158476818795/logs`, 23 Dec 2026): chromium
  median 31.1 ms, firefox 19 ms, webkit 21 ms (budget 100).

## Spikes

- `docs/spikes/persistence/gate.md`: equivalence gate, one script, one hash, every store (#9); added
  a fixed audit time in the 8-hour gap for #15 (`docs/spikes/persistence/gate.md:25-29`).
- The spike's sim (`prototypes/persistence/src/sim.ts`, unmerged branch) is a reference, not a port:
  it imports `node:crypto` (ADR-0003, "How this was decided").

## Missing

- Recorded logs that reach the storage upgrades, the add-ons, their switches and the Loop's recipe:
  the steered farm buys none of them (`packages/sim/src/versions/tests/steer.test.ts:4`; #1191): no
  issue yet. The property tests do play every action type since #1429.
- Real-player logs in the rules-version check (ADR-0006, section 10, "After playtest 1, a sample of
  real logs is added"): no issue yet.
- Reconciliation rate from real play (MUST-19.2): the export query exists
  (`supabase/snippets/metrics-export.sql:34`, #966) but no exported playtest data is in the repo;
  #1019 (open, M5) covers the playtest, which runs with `METRICS_ENABLED=true`
  (`docs/playtests/playtest.md:46-48`).
