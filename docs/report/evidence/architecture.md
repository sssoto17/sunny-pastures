# Evidence: architecture decisions

Sources read: `docs/adr/0001`–`0012`, `docs/reviews/architecture-2026-11-22.md`,
`docs/reviews/architecture-2026-12-22.md`, `docs/spikes/`; gathered 21 Dec 2026, refreshed 23 Dec
2026 from `main` at 16e0c39.

## ADR index

Status is each ADR's front matter (line 2). "Decided" comes from each ADR's own text. The first
commit of each file on `main` (`git log --diff-filter=A --follow --format='%h %as' -- <file>` on a
full clone, 23 Dec 2026): 0001 5 Nov (a8c3c61), 0002 7 Nov (c6f168e), 0003 8 Nov (dbf3a0f), 0004 9
Nov (b82fc1f), 0005 9 Nov (d51d884), 0006 11 Nov (fcf5bf5), 0007 19 Nov (38c3fcf), 0008 21 Nov
(7b24f67), 0009 22 Nov (da2c67c), 0010 23 Nov (6800cb0), 0011 26 Nov (902fd2f), 0012 28 Nov
(36a6139).

<!-- prettier-ignore -->
| ADR | Title | Status | Decided | Decision (short) | Source |
| --- | --- | --- | --- | --- | --- |
| 0001 | Persistence model: one state row or an action log with snapshots | accepted | matrix run 6 Nov 2026 (`docs/adr/0001-persistence-model.md:234`) | Store B100: an append-only action log per farm, a snapshot after every 100th action; chosen by a decision rule fixed before measuring | `docs/adr/0001-persistence-model.md:163`, `:323` |
| 0002 | How the project uses GitHub | accepted | accepted 12 Nov 2026 (`docs/adr/0002-github-platform.md:13`) | Trunk-based branching, rulesets, a reviewer bot with the admin on sensitive and escalated PRs, production follows `release` | `docs/adr/0002-github-platform.md:3185-3215` |
| 0003 | Simulation design: rules as a function of content, next-event advance, hash and randomness inside | accepted | kickoff grill 8 Nov 2026 (`docs/adr/0003-simulation-design.md:16`) | `packages/sim` is the one simulation client and server both run; content passed as a value, next-event `advance`, hash and seeded randomness in the sim | `docs/adr/0003-simulation-design.md:7-12` |
| 0004 | Floor guard and coverage gate: how a change to the bar reaches the admin | proposed | 9 Nov (`docs/adr/0004-floor-guard-and-coverage-gate.md:18`, `:150`) | A change to `CONSTRAINTS.md` produces a change report for the admin; scoped, expiring Exceptions rows | `docs/adr/0004-floor-guard-and-coverage-gate.md:33-37` |
| 0005 | Module and file organisation, and the code conventions | accepted | grill 9 Nov 2026 (`docs/adr/0005-module-and-file-organisation.md:17`) | A module is a folder with one `index.ts` entry; `packages/sim` splits by feature; tests in `<module>/tests/` | `docs/adr/0005-module-and-file-organisation.md:34-36`, `:117` |
| 0006 | Rules versions: replay never crosses a version, and a base snapshot holds the farm after its version upgrade | accepted | grill 11 Nov 2026 (`docs/adr/0006-rules-versions-and-replay.md:18`) | Every log row and snapshot records its rules version; a version upgrade at the crossing seq, then replay under the later version | `docs/adr/0006-rules-versions-and-replay.md:30-33` |
| 0007 | `apps/web` and the game API: layout, contract, auth, schema and tests | proposed | grills 16–19 Nov 2026 (`docs/adr/0007-apps-web-and-game-api.md:19-20`) | Next 16 App Router; `route.ts` as a thin adapter into `server/api`; server-only modules; bearer auth; Drizzle schema | `docs/adr/0007-apps-web-and-game-api.md:75-85`, `:330`, `:476` |
| 0008 | Guarding the main folder: effect checks behind a parsed denylist | proposed | grill 21 Nov 2026 (`docs/adr/0008-main-folder-guard.md:16`) | The effect check is the guard; a denylist over a parsed syntax tree runs in front | `docs/adr/0008-main-folder-guard.md:24-29` |
| 0009 | A devcontainer for the load run | accepted | grill 22 Nov 2026 (`docs/adr/0009-devcontainer-for-the-load-run.md:14`) | No app container anywhere; a devcontainer for the load run only | `docs/adr/0009-devcontainer-for-the-load-run.md:9-10` |
| 0010 | Game frontend | proposed | 22–23 Nov 2026; amendments 10–13 Dec (`docs/adr/0010-game-frontend.md:18`, `:25-27`) | DOM map with canvas as the upgrade path; Zustand store; one gateway module for the server; a `components/ui` design-system seam | `docs/adr/0010-game-frontend.md:83-86`, `:198`, `:249`, `:278` |
| 0011 | Browser tests for the `ui` checks | proposed | grill 26 Nov 2026 (`docs/adr/0011-browser-tests.md:15`) | `@playwright/test` against the built app; WebKit stands in for Safari in CI; a probe injected by the test for BASE-05 | `docs/adr/0011-browser-tests.md:32-33`, `:43`, `:58` |
| 0012 | The factory as a routed Claude routine | accepted | grill 28 Nov; accepted 30 Nov 2026 (`docs/adr/0012-factory-as-a-routed-routine.md:16`, `:24`) | The factory moves from `factory.yml` to a Claude Code routine; the sweep stays the only dispatcher; routing is code | `docs/adr/0012-factory-as-a-routed-routine.md:16-19` |

## Named patterns per ADR

<!-- prettier-ignore -->
| ADR | Patterns named | Source |
| --- | --- | --- |
| 0001 | Repository; Strategy (+ factory); Functional core, imperative shell; Optimistic Offline Lock; Idempotent Receiver; Event Sourcing + Snapshot; Interface Segregation; Shared gateway, injected | `docs/adr/0001-persistence-model.md:124-136` |
| 0002 | Trunk-based development; Policy as code; Peer review by a bot; Quality gate; Single writer, capability record; Credential broker; Least privilege; Convention over configuration; Single source of truth; Release gate | `docs/adr/0002-github-platform.md:3185-3199` |
| 0002 (release gate) | Trunk-based development with a release branch; promotion by PR; two-stage environment pipeline; revert-first | `docs/adr/0002-github-platform.md:1149-1155` |
| 0002 (status automation) | Reconciler | `docs/adr/0002-github-platform.md:819-820` |
| 0003 | Dependency injection through a factory function; Discrete-event simulation, next-event time advance; Total ordering by a single tie key; Result-typed refusals; Error codes as data, phrased at the edge; Functional core, imperative shell; Plain immutable data, discriminated unions; Single source of truth for derived values; Canonical serialization plus cryptographic hash; Seeded PRNG, independent streams per purpose; Property-based testing; Integer fixed-point arithmetic; Policy function; Queue with stored end times; Strategy (`StepSource`); Shared module for a repeated rule (also generic over the entry); Discriminated union per animal / per slot, stored end time; Level-triggered automated steps; Table-driven rules; Seeded draw from a pool filtered first; Notification, table-driven validation; Observer on the step loop | `docs/adr/0003-simulation-design.md:845-873` |
| 0004 | Maker–checker (four eyes); Tripwire at warning severity; Word-level diff (LCS) | `docs/adr/0004-floor-guard-and-coverage-gate.md:94-101` |
| 0004 (Exceptions rows) | Allowlist; Fail closed; Two readers, one strict and one wide; Adapter; Derived state; Single source of truth (+ dependency-graph walk) | `docs/adr/0004-floor-guard-and-coverage-gate.md:186-193`, `:234`, `:265`, `:296-297` |
| 0004 (guard and gate) | Diff-scoped check; Trusted code judges; Fail closed; Denylist of weakening forms; Structural diff of `CONSTRAINTS.md`; Formatting is not content; Time-boxed, scoped waiver; Allowlist for one known change; Parse, don't pattern-match; Guard the guards; Diff coverage; Reuse the artifact; Ratchet with tolerance; Completeness check | `docs/adr/0004-floor-guard-and-coverage-gate.md:318-329`, `:394-396`, `:420-426`, `:442` |
| 0005 | Module pattern, information hiding; Deep modules; Facade; Shared kernel by concept; Package by feature, shared kernel; DRY at the second occurrence, by concept; Co-located tests in a subfolder; Compiled internal package (Turborepo's "Compiled package") | `docs/adr/0005-module-and-file-organisation.md:410-421`, `:333` |
| 0006 | Event Sourcing with versioned events and snapshots; Registry; Upcaster, chained; Lazy migration on the next write; Feature switch in content; Monotonic version with fix-forward; Golden-file tests plus property-based tests | `docs/adr/0006-rules-versions-and-replay.md:337-348` |
| 0007 | Composition Root, DI by argument; Lazy initialisation, memoised; Humble Object; Functional core, imperative shell; Facade with a Strategy slot; Decorator; Layered architecture, enforced; "Me" resource; Idempotent Receiver; Parse, don't validate; Table-driven dispatch; Factory with a closed message catalogue; Envelope; Version negotiation by tag; Account linking; Authorization Code flow with PKCE (RFC 7636); Bearer token (RFC 6750); Claims-based authorisation (#877); Result type; Cache-aside; Event Sourcing with Snapshots; Optimistic Offline Lock; Rate limiter, sliding-window log; Repository (×2); Deferred work after the response; Feature flag; Least privilege, defence in depth; Schema as code; Test pyramid by I/O boundary; Contract test; Fake object; Data isolation by key; Golden master; Black-box contract test, protected test oracle | `docs/adr/0007-apps-web-and-game-api.md:904-943` |
| 0008 | Defence in depth; Chain of Responsibility; Snapshot and compare (memento); Parse, don't validate; Fail-safe defaults, per layer | `docs/adr/0008-main-folder-guard.md:164-173` |
| 0009 | A reproducible build environment per the dev container spec, used as a test harness | `docs/adr/0009-devcontainer-for-the-load-run.md:86-91` |
| 0010 | Clamped camera; browser as the hit tester; Observable store with selectors; Provider plus facade; Fine-grained subscriptions; Presentation Model; Gateway; Strangler; Table-driven default with per-entry override; Table of placements with a derived file name | `docs/adr/0010-game-frontend.md:45`, `:124`, `:200`, `:225`, `:230`, `:244`, `:249`, `:333`, `:378`, `:391` |
| 0011 | Black-box browser tests against the built app, with a probe injected by the test | `docs/adr/0011-browser-tests.md:26-28` |
| 0012 | Command composition; Parallel fan-out; Routing table as a deterministic state machine; Dispatcher with single-flight; Level-triggered reconciliation; Path denylist guard over a shared write detector | `docs/adr/0012-factory-as-a-routed-routine.md:27-47`, `:277-278` |

## Alternatives considered, per ADR

### ADR-0001

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| A, one state row per farm (measured in the matrix) | Not chosen under the rule fixed before measuring: every B variant passed step 2; the tie-break on bytes per player-hour picked B100 | `docs/adr/0001-persistence-model.md:15-16`, `:326-333` |
| B1, B25 (other snapshot intervals) | Tied on p95; B100 won the tie-break (200,704 vs 201,114 and 208,350 bytes per player-hour) | `docs/adr/0001-persistence-model.md:331-333` |
| The store runs `apply` itself | Couples persistence to the rules | `docs/adr/0001-persistence-model.md:140-141` |
| Active Record | Mixes rules and I/O, which the sim's zero-dependency boundary forbids | `docs/adr/0001-persistence-model.md:142-143` |
| Pessimistic locking (`SELECT … FOR UPDATE`, advisory locks) | Holds a lock across the sim call and serialises reads | `docs/adr/0001-persistence-model.md:144-145` |
| Template Method base class | The stores share almost no steps | `docs/adr/0001-persistence-model.md:146` |
| Direct gift delivery | Lock ordering across two farms; unchosen actions in the recipient's history | `docs/adr/0001-persistence-model.md:147-149` |
| The client resolves conflicts (409 and resend) | Two open tabs would keep failing each other | `docs/adr/0001-persistence-model.md:150-151` |
| An event-store library | Deferred (COULD-04) | `docs/adr/0001-persistence-model.md:152` |
| `inbox` field on the commit entry; inbox writes outside the transaction | A second description that could disagree; a crash could lose or double a gift | `docs/adr/0001-persistence-model.md:153-156` |
| Duplicate detection only in `commit`; `load` returning a stored answer | A refused resend never reaches `commit`; `load` would do two jobs | `docs/adr/0001-persistence-model.md:157-161` |

### ADR-0002 (main alternatives; the ADR lists more per area)

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| GitHub flow | Nearly the same; trunk-based named for its lifetime limit and "main always deployable" | `docs/adr/0002-github-platform.md:114-116` |
| git-flow | A long-lived `develop` is a hidden cost; Vercel previews already serve its purpose | `docs/adr/0002-github-platform.md:117-119` |
| `<type>/<N>-<slug>` branch names; free-form commit messages | The worktree name would differ from the branch name, and the type is already in the PR title; the PR-title check and the release notes both read the prefix | `docs/adr/0002-github-platform.md:141-142`, `:183-184` |
| Tag per merge or CalVer; semantic-release or Changesets; no changelog | No consumer per merge; a new dependency; the report needs a readable history | `docs/adr/0002-github-platform.md:215-220` |
| Who gates a PR: admin on every PR; auto-merge outside admin paths; three tiers with the agent's verdict | Admin chose a reviewer bot that approves, with the admin on sensitive and escalated PRs | `docs/adr/0002-github-platform.md:3203-3205` |
| Classic branch protection | One rule per branch pattern, no tag targets | `docs/adr/0002-github-platform.md:2162-2163` |
| Admin bypass "Always" | Any session could push to `main` (happened 15 times) | `docs/adr/0002-github-platform.md:2164-2165` |
| No protection, rely on discipline | The factory removes the admin from the loop | `docs/adr/0002-github-platform.md:2166-2167` |
| Admin approves every PR; two tiers | Admin becomes the bottleneck; too much merges unreviewed | `docs/adr/0002-github-platform.md:2168-2171` |
| One identity for everyone vs a factory App; self-hosted runner, Claude self-hosted env, own dispatcher | #37 chose a factory App on GitHub-hosted runners | `docs/adr/0002-github-platform.md:3206-3209` |
| Lanes push as the App; `workflow_dispatch`; the key in the cloud env; a second key; PRs as the admin | Proxy swaps credentials; needs `actions: write`; prompt injection could take the key; one App is one identity; bypass merges | `docs/adr/0002-github-platform.md:2285-2299` |
| Squash only; merge commits only; rebase only | Loses the spike evidence trail; save points on `main`; rejected earlier | `docs/adr/0002-github-platform.md:2459-2463` |
| Every merge deploys production | Nothing between an agent-reviewed change and players | `docs/adr/0002-github-platform.md:2640-2642` |
| `production` branch moved by the admin; staged build promoted by hand | Migration order on two systems; staged build runs with production variables | `docs/adr/0002-github-platform.md:2643-2650` |
| For merging a stack (#1381): the reviewer turning on auto-merge for the whole stack; a job in `merge-closes.yml` or `review.yml`; a merge queue | Misses a later sign-off or check, and a skipped check counts as passed; neither sees every event a stack waits for; not available on this repo | `docs/adr/0002-github-platform.md:1275-1280` |
| For a sign-off kept over an unchanged rebase (#1395): comparing GitHub's patches; `git patch-id`; `git range-diff` | Cut short for large files, and a twin block looks unchanged; the same twin block; a squashed part never matches | `docs/adr/0002-github-platform.md:922-925` |
| Go public now; Renovate; disabling Dependabot security updates | Admin kept private until M3–M4; a second App for the same job; hides a known vulnerability | `docs/adr/0002-github-platform.md:3133-3138` |
| Adding PRs to the Project; Actions for every move; a Status column for blocked | Two cards per change; 3-repetition rule and a PAT each; blocked is a label | `docs/adr/0002-github-platform.md:2904-2906` |

### ADR-0003

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| Content imported as module constants | Binds the rules to one content version; replay would need a second copy of the rules | `docs/adr/0003-simulation-design.md:62-64` |
| A version field in the state | Would pre-empt #31's decision | `docs/adr/0003-simulation-design.md:65` |
| Fixed ticks | 604,800 steps per entity per week; arbitrary tick length | `docs/adr/0003-simulation-design.md:85-86` |
| A closed form per entity | Breaks once automated steps share storage | `docs/adr/0003-simulation-design.md:87-89` |
| Seconds as sim time; floats or `Date` | Off-by-one at the boundary; rounding in the hash, `Date` not plain JSON | `docs/adr/0003-simulation-design.md:108-111` |
| Throwing on a refusal | A refusal is an expected outcome | `docs/adr/0003-simulation-design.md:127` |
| `Map`, `Set` or classes in state | Don't survive JSON; insertion order forbidden by MUST-10.6 | `docs/adr/0003-simulation-design.md:147-149` |
| Storing derived values; goods as arrays | Two copies can disagree; indexes shift in old snapshots | `docs/adr/0003-simulation-design.md:150-152` |
| Non-cryptographic 53–64-bit hash; hashing outside the sim | Collisions; two implementations that drift, async `crypto.subtle` | `docs/adr/0003-simulation-design.md:172-174` |
| One shared PRNG stream | A draw in one rule would shift the others | `docs/adr/0003-simulation-design.md:190` |
| sfc32 or xoshiro128\*\* | 128-bit state is four numbers per stream; mulberry32 is one safe integer | `docs/adr/0003-simulation-design.md:191-193` |
| A hash per draw | Too slow for `advance`'s budget | `docs/adr/0003-simulation-design.md:194` |
| Designing for 7 days | `CONSTRAINTS.md` is canonical | `docs/adr/0003-simulation-design.md:205` |
| Example-based tests only; a fresh seed per run | Can't reach generated tie and storage cases; failures not reproducible | `docs/adr/0003-simulation-design.md:260-262` |
| Floats rounded at the end; `bigint`; a deterministic maths library | Engines differ before rounding; not plain JSON; more code to verify | `docs/adr/0003-simulation-design.md:296-300` |
| Storing the Level; one unlock map per kind; a purchase rule per feature; `Math.pow` curve | Disagreeing copies; interface widening; drift; engine-dependent floats | `docs/adr/0003-simulation-design.md:344-352` |
| Quick wheat only before the first harvest; a stored count of plantings; a shorter time shown only in the client (#1439) | Leaves the other five plots slow; a new fact in the state for one rule; the server would refuse the harvest | `docs/adr/0003-simulation-design.md:371-373` |
| Quick feed at a Level; new content in version 5 (#1439) | A player can stay at that Level for many batches; farms may act under a version once it is on `main` | `docs/adr/0003-simulation-design.md:387-389` |
| Slot array with holes; "done" without a step; start time stored; one goods store | Order stored twice; Collector needs a step; tuning would move work in flight; spec gives two capacities | `docs/adr/0003-simulation-design.md:427-438` |
| One status per pen; shared end time; eating at the next step | Animals eat at different times; loses stored end time; idle beside a full trough | `docs/adr/0003-simulation-design.md:476-483` |
| Slots as a formula in code; seconds list per recipe; price curve per facility | Spec puts numbers in content; more numbers to tune | `docs/adr/0003-simulation-design.md:511-519` |
| Rejection sampling for orders | Unbounded draws, each shifting the stream | `docs/adr/0003-simulation-design.md:572-574` |
| Collector only on job finish; moves at the same ms; Loop holding when the barn is full | Goods stall; a move would fall behind a step already run; admin chose the queue as the limit | `docs/adr/0003-simulation-design.md:645-657` |
| Starting the Loop inside actions | Each action would need to know the add-ons | `docs/adr/0003-simulation-design.md:658-661` |
| Throwing on the first content failure; a schema library; checking inside `createSim` | Hides the rest; runtime dependency (MUST-10.1); test content bends rules on purpose | `docs/adr/0003-simulation-design.md:758-763` |
| A generic `OwnedList` object; copies per module; one shared `Catalogue` | A wrapper for no gain; copies had drifted; couples rule shapes | `docs/adr/0003-simulation-design.md:788-793` |
| Steps returning what they did; diffing before and after | Changes every `StepSource.run`; loses times and order | `docs/adr/0003-simulation-design.md:814-816` |
| Player names in sim content; `Refusal` on `apply`; rewording the sentence in the web | Names are copy; every refusal test changes; parsing breaks | `docs/adr/0003-simulation-design.md:833-837` |

### ADR-0004

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| Fail on a narrowing, cleared by an Exceptions row | Rejected by the admin (9 Nov): expiring rows for approved carve-outs | `docs/adr/0004-floor-guard-and-coverage-gate.md:105-109` |
| Fail, cleared by an admin label | Agents can add labels too | `docs/adr/0004-floor-guard-and-coverage-gate.md:110-111` |
| A PR comment instead of annotations | Needs `pull-requests: write` and a new job | `docs/adr/0004-floor-guard-and-coverage-gate.md:112-114` |
| Judge meaning with a model | Not deterministic; most open to manipulation | `docs/adr/0004-floor-guard-and-coverage-gate.md:117-118` |
| An AST-based checker inside the guard | Floor job ran with Node only, no install; moved to ESLint (#135) | `docs/adr/0004-floor-guard-and-coverage-gate.md:333-337` |
| Running the PR's own guard | A PR could switch it off | `docs/adr/0004-floor-guard-and-coverage-gate.md:338` |
| A review bot instead of a script | Not deterministic | `docs/adr/0004-floor-guard-and-coverage-gate.md:339-340` |
| `mdast-util-from-markdown`; `markdown-it` | Larger install footprint (1.97 MB, 2.81 MB vs 1.26 MB) | `docs/adr/0004-floor-guard-and-coverage-gate.md:236-240` |
| Codecov or Coveralls; Vitest `coverage.thresholds`; rerunning tests | External service and token; whole-project only, editable; doubles test time | `docs/adr/0004-floor-guard-and-coverage-gate.md:430-434` |
| `pnpm -r exec tsc --noEmit`; one root tsconfig | Loses build-mode caching; loses per-package `lib` and `types` | `docs/adr/0004-floor-guard-and-coverage-gate.md:447-449` |

### ADR-0005

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| A module is a file; a folder with no single entry | Boundaries by convention only; insides leak | `docs/adr/0005-module-and-file-organisation.md:57-59` |
| A re-export-only barrel | Makes the module look shallow; the admin deleted barrels before | `docs/adr/0005-module-and-file-organisation.md:60-61` |
| Entry named after its folder; start as a file; flat modules only | Not the admin's habit; the move happens one level down; big modules go flat again | `docs/adr/0005-module-and-file-organisation.md:62-66` |
| Main code in the package `index.ts`; subpath exports | Every edit triggers the "Interface change" row; a wider interface | `docs/adr/0005-module-and-file-organisation.md:104-107` |
| Split by layer | Every ticket would touch every folder | `docs/adr/0005-module-and-file-organisation.md:164` |
| Content split per feature; `shared/`/`utils/` drawer; helper stays where first written | The content row would watch every folder; no owner; accidental owners | `docs/adr/0005-module-and-file-organisation.md:165-170` |
| Rule of three; doc-only dedup; waiting for #41 | Admin asked for strict; mechanical mistakes become checks | `docs/adr/0005-module-and-file-organisation.md:171-173` |
| Tests beside the code; a central `src/tests/` mirror; package-level `test/` | Replaced layout; lint exceptions and drift; glob changes | `docs/adr/0005-module-and-file-organisation.md:202-207` |
| kebab-case everywhere | Buys only npm-style consistency | `docs/adr/0005-module-and-file-organisation.md:236-237` |
| Webpack `extensionAlias`; a custom Turbopack loader | Gives up Next's default bundler; a regex that misses dynamic imports | `docs/adr/0005-module-and-file-organisation.md:334-336` |
| `@stylistic/eslint-plugin`; no formatter | Slower, weaker auto-fix; drift between agents | `docs/adr/0005-module-and-file-organisation.md:272-273` |

### ADR-0006

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| Each action replayed under its own version, no upgrade step | No defined point where the state's shape changes | `docs/adr/0006-rules-versions-and-replay.md:44-46` |
| A migration that rewrites old logs | Breaks the append-only log and the audit's history | `docs/adr/0006-rules-versions-and-replay.md:47-48` |
| Only rules changes that never refuse an old action | Can't hold for tuning; replay can still reach a different farm | `docs/adr/0006-rules-versions-and-replay.md:49-51` |
| Content hash as the version; hand-bumped integer without a hash check | 64 hex digits with no order; in-place edits unnoticed | `docs/adr/0006-rules-versions-and-replay.md:95-98` |
| Eager deploy job writing a base for every farm; base on first load | Needs downtime or the lazy path anyway; breaks "reads never write" | `docs/adr/0006-rules-versions-and-replay.md:127-130` |
| Advancing under N up to the release time | Deploys aren't atomic across instances | `docs/adr/0006-rules-versions-and-replay.md:142-144` |
| Tolerant reading with additive-only content | Defaults spread through every rule; no removals | `docs/adr/0006-rules-versions-and-replay.md:190-192` |
| Storing a job's start time | A tuning would apply retroactively | `docs/adr/0006-rules-versions-and-replay.md:205-206` |
| Old sim builds side by side; a live-version DB row; rollbacks with the whole registry | Several sim copies; an extra deploy step; a registry that never shrinks | `docs/adr/0006-rules-versions-and-replay.md:228-235` |
| Generated logs only; real logs only | Covers only generator paths; none before playtest 1, need pseudonymising | `docs/adr/0006-rules-versions-and-replay.md:315-317` |
| Shipping the registry to the client | Bundle grows; the client never replays an old log | `docs/adr/0006-rules-versions-and-replay.md:334-335` |

### ADR-0007

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| Pages Router; a separate API server (Hono, Fastify) | Legacy; a second deploy target | `docs/adr/0007-apps-web-and-game-api.md:168-170` |
| Server actions or tRPC | Acceptance tests and Locust need plain HTTP | `docs/adr/0007-apps-web-and-game-api.md:171-172` |
| A DI container or service locator; eager construction | Classes out of `apps/web`; `next build` would need a DB URL | `docs/adr/0007-apps-web-and-game-api.md:173-176` |
| `replay` in the sim or in `game/` | The client never replays; mixes loop and rules bookkeeping | `docs/adr/0007-apps-web-and-game-api.md:177-179` |
| ESLint `no-restricted-imports` or dependency-cruiser | Fallow already runs and is named in `CONSTRAINTS.md` | `docs/adr/0007-apps-web-and-game-api.md:180-181` |
| Idempotency key in the body; Zod or Valibot | Non-standard; a second definition of `Action` | `docs/adr/0007-apps-web-and-game-api.md:316-319` |
| `@supabase/ssr` cookie; `getUser` per request; `jose` | CSRF and middleware; an Auth round trip; a second auth dependency | `docs/adr/0007-apps-web-and-game-api.md:366-374` |
| A test-only auth bypass | A backdoor; "Rejected outright" | `docs/adr/0007-apps-web-and-game-api.md:377-378` |
| Email code; magic link; password; GitHub; merging farms | SMTP limits; cross-browser PKCE; credential stuffing; no account; merging is what a cheater wants | `docs/adr/0007-apps-web-and-game-api.md:424-435` |
| An `admins` table; a custom access-token hook (the admin role, #339) | A migration and a store read per call; the most moving parts | `docs/adr/0007-apps-web-and-game-api.md:463-468` |
| Tables in `public`; connecting as `postgres`; `json`; `bigint` mode | PostgREST exposure; append-only by convention; key order not needed; `BigInt` spread | `docs/adr/0007-apps-web-and-game-api.md:588-595` |
| Supabase declarative schemas; Drizzle 1.0 rc | A second schema tool; not stable | `docs/adr/0007-apps-web-and-game-api.md:598-599` |
| In-memory counter; Vercel Firewall; Upstash Redis (rate limit) | No shared memory; per IP not per farm; a new service and secret | `docs/adr/0007-apps-web-and-game-api.md:651-654` |
| Separate integration job; store tested only via acceptance; truncating between tests | A second stack; coverage floor fails; serial, hides concurrency bugs | `docs/adr/0007-apps-web-and-game-api.md:882-889` |
| Attack tests as agent-owned tests; acceptance tests importing the sim | The agent writing the defence would write its proof; the contract moves with the code | `docs/adr/0007-apps-web-and-game-api.md:897-900` |

### ADR-0008

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| An allowlist of command shapes | False denies on real commands until tuned, and tuning never ends | `docs/adr/0008-main-folder-guard.md:33-36` |
| `shfmt` binary | New install path everywhere, the 7-day rule checked by hand | `docs/adr/0008-main-folder-guard.md:71` |
| `mvdan-sh` on npm; `bash-parser`, `bashlex` | Deprecated; old and incomplete | `docs/adr/0008-main-folder-guard.md:72-73` |
| Keep the hand lexer, frozen | Superseded once the parser came in | `docs/adr/0008-main-folder-guard.md:74` |

### ADR-0009

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| A production image | Vercel is the only deploy path | `docs/adr/0009-devcontainer-for-the-load-run.md:77` |
| Next.js `standalone` image | Matches neither Vercel nor CI | `docs/adr/0009-devcontainer-for-the-load-run.md:78` |
| Postgres service container in CI | Lacks Auth; duplicates `supabase-stack` | `docs/adr/0009-devcontainer-for-the-load-run.md:79` |
| `docker-in-docker` | `--privileged` and nested storage add I/O and latency | `docs/adr/0009-devcontainer-for-the-load-run.md:80` |
| Hand-written VM script; `typescript-node` image; `pnpm dlx` | No pinned base or CI build; bigger publisher; no lockfile integrity | `docs/adr/0009-devcontainer-for-the-load-run.md:81-83` |
| A devcontainer for development too | Would move the sandbox, hooks and credentials; parked as #502 | `docs/adr/0009-devcontainer-for-the-load-run.md:84` |

### ADR-0010

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| Own Canvas 2D renderer | Camera, depth sort, hit-testing, a hidden DOM layer; CI can't see pixels; 2–3 tickets first | `docs/adr/0010-game-frontend.md:96-99` |
| PixiJS; Konva | Heaviest dependency, accessibility layer without roles; no documented accessibility | `docs/adr/0010-game-frontend.md:100-102` |
| Hit-testing in code; per-move pixel reads | Re-creating the browser's hover and `elementFromPoint` | `docs/adr/0010-game-frontend.md:144-150` |
| WCAG 2.2 AA for everything; game guidelines only | Fights the genre on motion; the interface is a web UI | `docs/adr/0010-game-frontend.md:172-174` |
| `useReducer` + context; own `useSyncExternalStore` store | Every tick re-renders every consumer; ours to maintain | `docs/adr/0010-game-frontend.md:214-217` |
| Module singleton; store as a prop; React Compiler | Shared across tests and requests; prop drilling; no help | `docs/adr/0010-game-frontend.md:226-231` |
| Every derivation as a selector; deriving in render | One wide module; restated rules | `docs/adr/0010-game-frontend.md:244-245` |
| `fetch` from components; Axios | Couples screens to the contract; a dependency for one function | `docs/adr/0010-game-frontend.md:195-196`, `:270-271` |
| Styling per screen ticket; a styled kit | Design judgement CI can't check; fights the look | `docs/adr/0010-game-frontend.md:292-294` |
| Big-bang refactor; new structure for new code only | Rejected in favour of strangler | `docs/adr/0010-game-frontend.md:333-334` |
| For the pen animals' walk (#1321): a `requestAnimationFrame` loop; a Web Animations timeline; hand-drawn paths | Script on every frame; an effect and a ref for a seek nothing needs; each new spot needs drawing again | `docs/adr/0010-game-frontend.md:359-363` |
| Build-time asset download; a private submodule | A secret and a build step; fights the sandbox | `docs/adr/0010-game-frontend.md:395-397` |
| Library alternatives (Base UI, Radix, CSS Modules, `cva`, `happy-dom`, Phosphor) | Listed per package | `docs/adr/0010-game-frontend.md:182-189` |

### ADR-0011

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| Real Safari in CI via WebdriverIO on macOS | One Safari version, `postinstall` scripts, axe peer gap | `docs/adr/0011-browser-tests.md:35-39` |
| Vitest Browser Mode | Renders components, not the page; needs MSW | `docs/adr/0011-browser-tests.md:49-50` |
| Cypress | Experimental WebKit, no touch events, `postinstall` | `docs/adr/0011-browser-tests.md:52-53` |
| App-side `performance.mark`; test-side clock | Test code in the app; protocol overhead | `docs/adr/0011-browser-tests.md:81-82` |
| A matrix job per browser | 3× the Supabase setup minutes | `docs/adr/0011-browser-tests.md:112` |

### ADR-0012

<!-- prettier-ignore -->
| Alternative | Why rejected | Source |
| --- | --- | --- |
| Edge-triggered handlers per event | Unsafe with the review event's PR ref on a public repo; need their own dedupe | `docs/adr/0012-factory-as-a-routed-routine.md:45-47` |
| A routine on a GitHub label trigger (Billetto factory) | Each label starts a session; stop scripts, handshakes, event caps | `docs/adr/0012-factory-as-a-routed-routine.md:327-330` |
| An LLM router (Warp) | A model can skip a required step; a table can be tested | `docs/adr/0012-factory-as-a-routed-routine.md:331-333` |
| The Ralph loop (Huntley) | No stop condition but the model's, no route | `docs/adr/0012-factory-as-a-routed-routine.md:334-337` |
| Keep `factory.yml` and fix each seam | Each fix added harness; next failure at the next seam | `docs/adr/0012-factory-as-a-routed-routine.md:338-339` |
| `permissions.deny` rules; a copy of the coordinator hook; waiting for ADR-0008's parser | Apply to every session; copies drift; unguarded meanwhile | `docs/adr/0012-factory-as-a-routed-routine.md:279-283` |
| For the factory's stacks (#1113): a `/factory stack` mode; one revise run per part; one PR over the cap; stopping, as before | Another claim and checkout for work the run has in front of it; each run restarts the reviews above it; the review the cap exists to prevent | `docs/adr/0012-factory-as-a-routed-routine.md:461-467` |
| A `prompt` or `agent` Stop hook; `PreToolUse` on `git commit`; a later workflow step | The LLM-router problem; can't see the claim; too late to fix | `docs/adr/0012-factory-as-a-routed-routine.md:369-372` |

## Spikes that fed an ADR

<!-- prettier-ignore -->
| Spike | Issue | Fed | Source |
| --- | --- | --- | --- |
| `docs/spikes/persistence/gate.md` (equivalence gate) | #9 | ADR-0001, Decision rule step 1 | `docs/spikes/persistence/gate.md:3`; `docs/adr/0001-persistence-model.md:236` |
| `docs/spikes/persistence/results.md`, `matrix/README.md`, `concurrency.md` (cited, not on `main`; PR #27 merged into `prototype/persistence`) | #11 | ADR-0001, Results | `docs/adr/0001-persistence-model.md:202`, `:234`, `:275`; `gh api repos/sssoto17/sunny-pastures/pulls/27 --jq .base.ref` (23 Dec 2026) |
| `docs/spikes/code-style/findings.md` (conventions C1–C20) | #123 | ADR-0005 | `docs/spikes/code-style/findings.md:3`; `docs/adr/0005-module-and-file-organisation.md:17-18` |
| `docs/spikes/frontend/options.md` | #128 | ADR-0010, Libraries | `docs/spikes/frontend/options.md:5`; `docs/adr/0010-game-frontend.md:24` |
| `docs/spikes/factory-routine/findings.md`, `admin-setup.md` | #705 | ADR-0012, runtime adopted after checks 1, 2, 6 | `docs/adr/0012-factory-as-a-routed-routine.md:20-24`, `:54` |
| `docs/spikes/research-factory-identity.md` (on branch `research/factory-identity`) | #60 | ADR-0002, the factory's identity | `docs/adr/0002-github-platform.md:1580-1582` |
| `docs/spikes/research-browser-test-tools.md` (on branch `research/browser-test-tools`) | #61 | ADR-0011 | `docs/adr/0011-browser-tests.md:20-22` |
| `docs/spikes/floor-guard/fallow-diff-risk.md` | #505 | No ADR cites it (`grep -rn fallow-diff-risk docs/adr` finds nothing); answer: no part of the floor guard should be deleted | `docs/spikes/floor-guard/fallow-diff-risk.md:3-7` |

## Architecture review, M3 (22 Nov 2026)

Scope: `packages/sim`, `apps/web`, `scripts/`, `.github/scripts/` at `da2c67c`, with Fallow 3.43.1
(`docs/reviews/architecture-2026-11-22.md:3-12`).

<!-- prettier-ignore -->
| ID | Candidate | Strength | Issue | Source |
| --- | --- | --- | --- | --- |
| A1 | One owned-entry list for facilities and pens (copies drifted: `buyPen` latent bug) | Strong | #541 | `docs/reviews/architecture-2026-11-22.md:23` |
| A2 | Features own their unlock Levels | Strong | #542 | `docs/reviews/architecture-2026-11-22.md:24` |
| A3 | A feature descriptor: one registration point per sim feature | Worth exploring | — | `docs/reviews/architecture-2026-11-22.md:25` |
| A4 | A seam for "the action alone"; property oracle as a table | Worth exploring | — | `docs/reviews/architecture-2026-11-22.md:26` |
| A5 | "Producible" asked of each feature | Speculative | — | `docs/reviews/architecture-2026-11-22.md:27` |
| B1 | A seam in the composition root, so `api/` tests stop mocking modules | Strong | #543 | `docs/reviews/architecture-2026-11-22.md:28` |
| B2 | The rules version owned once | resolved | #443, merged as #529 | `docs/reviews/architecture-2026-11-22.md:29` |
| B3 | One "snapshot + rows → farm" fold for both store adapters | Worth exploring | — | `docs/reviews/architecture-2026-11-22.md:30` |
| B4 | One request pipeline (`respond`) | Worth exploring | — | `docs/reviews/architecture-2026-11-22.md:31` |
| B5 | Timing as a decorator over the store | Speculative | — | `docs/reviews/architecture-2026-11-22.md:32` |
| C1 | One module for the lane rules (four copies, drifted) | Strong | #544 | `docs/reviews/architecture-2026-11-22.md:33` |
| C2 | A guard runtime beside `diff.mjs` | Strong | #545 | `docs/reviews/architecture-2026-11-22.md:34` |
| C3 | One dispatch-and-wait module for `open-pr.sh` and `pr-draft.sh` | Strong | #546 | `docs/reviews/architecture-2026-11-22.md:35` |
| C4 | `project-rest.sh` deepened into the one Project reader | Strong | #547 | `docs/reviews/architecture-2026-11-22.md:36` |
| C5 | Inline `gh` fakes moved onto `gh-rest-fake.sh` | Worth exploring | — | `docs/reviews/architecture-2026-11-22.md:37` |
| C6 | GitHub's closing keywords encoded once | Speculative | — | `docs/reviews/architecture-2026-11-22.md:38` |

- Top recommendation: A1 (#541), "the one candidate where duplication has already become a wrong
  result in the rules" (`docs/reviews/architecture-2026-11-22.md:40-41`).
- Top hotspot: `.github/scripts/floor-guard.mjs`, score 98.9, 21 commits, churn 4549
  (`docs/reviews/architecture-2026-11-22.md:68`).
- Complexity: 35 functions over the defaults: 22 in `.github/scripts`, 13 in `packages/sim`, 0 in
  `apps/web` (`docs/reviews/architecture-2026-11-22.md:91-93`).
- Duplication: 31 clone groups, 648 duplicated lines (2.2%); none in `packages/sim`
  (`docs/reviews/architecture-2026-11-22.md:104-105`).
- Cycles and boundaries: "No issues found" (`docs/reviews/architecture-2026-11-22.md:119`).
- ADR conflicts: none contradicts an ADR; B1 and B5 bring code back in line with ADR-0007
  (`docs/reviews/architecture-2026-11-22.md:281-282`).

## Architecture review, M8 (22 Dec 2026)

Scope: `packages/sim`, `apps/web` and `scripts/` with `.github/scripts/`, `main` at `fedc6f2`, with
Fallow 3.53.0 (`docs/reviews/architecture-2026-12-22.md:3-12`). #551, PR #1423.

<!-- prettier-ignore -->
| ID | Candidate | Strength | Issue (state 23 Dec 2026) | Source |
| --- | --- | --- | --- | --- |
| W1 | One reading of what a Level unlocks (two have drifted) | Strong | #1425 (open, M6) | `docs/reviews/architecture-2026-12-22.md:22` |
| W2 | The sim answers questions about a job and a good | Strong | — | `docs/reviews/architecture-2026-12-22.md:23` |
| W3 | A camera module and a lot module out of `map/index.tsx` | Worth exploring | — | `docs/reviews/architecture-2026-12-22.md:24` |
| W4 | One owner of which panel is open | Worth exploring | — | `docs/reviews/architecture-2026-12-22.md:25` |
| W5 | One lot shell for a facility and a pen | Worth exploring | — | `docs/reviews/architecture-2026-12-22.md:26` |
| S1 | One request pipeline that authenticates by default (M3's B4) | Strong | #1426 (open, Shoulds) | `docs/reviews/architecture-2026-12-22.md:27` |
| S2 | One log-to-farm fold, and a read of the log (M3's B3) | Worth exploring | — | `docs/reviews/architecture-2026-12-22.md:28` |
| R1 | The property suite plays the current rules version | Strong | #1429 (closed completed 23 Dec) | `docs/reviews/architecture-2026-12-22.md:29` |
| R2 | A feature descriptor (M3's A3) | Worth exploring | — | `docs/reviews/architecture-2026-12-22.md:30` |
| T1 | Tooling: the lane rules, the guard runtime, the Stack reader, `floor-guard.mjs` | Strong | #544, #545, #772, #530 | `docs/reviews/architecture-2026-12-22.md:31` |

- Top recommendation: W1, where "duplicated knowledge has already become a wrong result that a
  player sees" (`docs/reviews/architecture-2026-12-22.md:33-34`). For the research question "R1
  matters most: it is a gap in the evidence, not a fault in the rules"
  (`docs/reviews/architecture-2026-12-22.md:36-37`).
- Five of the seven filed M3 candidates were built: #541, #542, #543, #546, #547
  (`docs/reviews/architecture-2026-12-22.md:47`, `:55`).
- ADR conflicts: W2 and R2 would need an amendment to ADR-0003; no other candidate contradicts an
  ADR (`docs/reviews/architecture-2026-12-22.md:269-275`).
- Top hotspot: still `.github/scripts/floor-guard.mjs`, score 45.6; the centre of change has moved
  from the rules and the guards to the web app (`docs/reviews/architecture-2026-12-22.md:85-92`).

Both commits measured with Fallow 3.53.0, so M3's figures differ from the ones above
(`docs/reviews/architecture-2026-12-22.md:59-72`):

<!-- prettier-ignore -->
| Measure | M3, `da2c67c` | M8, `fedc6f2` |
| --- | ---: | ---: |
| Functions analysed | 3,099 | 9,013 |
| Functions over the default thresholds | 35 (1.1%) | 66 (0.7%) |
| Duplicated lines | 455 (1.6%) | 431 (0.5%) |
| Boundary violations | 0 | 0 |
| Import cycles | not run again | 0 |

## Missing

- The persistence spike's `results.md`, `matrix/README.md` and `concurrency.md`: cited by ADR-0001
  but not on `main` (`ls docs/spikes/persistence` lists only `gate.md`; they are on branch
  `prototype/persistence`, per
  `gh api "repos/sssoto17/sunny-pastures/contents/docs/spikes/persistence?ref=prototype/persistence"`,
  23 Dec 2026); no issue yet to bring them to `main`.
