# Evidence pack

Sourced fact sheets for the bachelor report (#1327; parent #411). Gathered 21 Dec 2026 from `main`
at 279defb. Each fact links its source; a fact with no source is left out. The sheets hold no report
prose.

## The research question

> how can the game's progression be modelled as one deterministic simulation that runs on both
> client and server, so progress continues offline and stays consistent and cheat-resistant, and how
> does that affect the player experience?

(`CLAUDE.md:4-6`)

## Parts of the question and their sheets

<!-- prettier-ignore -->
| Part of the question | Sheets |
|---|---|
| "one deterministic simulation" | [simulation.md](simulation.md), [architecture.md](architecture.md) (ADR-0003, ADR-0006) |
| "runs on both client and server" | [simulation.md](simulation.md), [architecture.md](architecture.md) (ADR-0007, ADR-0010) |
| "progress continues offline" | [simulation.md](simulation.md), [requirements.md](requirements.md) |
| "stays consistent" | [simulation.md](simulation.md), [performance.md](performance.md) (MUST-13), [architecture.md](architecture.md) (ADR-0001) |
| "cheat-resistant" | [security.md](security.md) (T1–T16, MUST-16) |
| "how does that affect the player experience" | [requirements.md](requirements.md) (MUST-18, MUST-19); the playtest data is under [Missing](#missing) |
| How the app is reasoned about: the ADRs' alternatives and named patterns (#411) | [architecture.md](architecture.md) |
| What this codebase needs for an agent to work in it effectively (#411) | [agent-workflow.md](agent-workflow.md) |
| Planned and actual course of the project | [process.md](process.md) |
| Literature and standards the docs cite | [sources.md](sources.md) |

## Sheets

<!-- prettier-ignore -->
| Sheet | Covers |
|---|---|
| [architecture.md](architecture.md) | Each ADR's decision, named patterns and alternatives considered; the architecture review; the spikes behind the ADRs |
| [simulation.md](simulation.md) | The sim package, determinism and its checks, replay and rules versions, client prediction and offline progress |
| [requirements.md](requirements.md) | Every MUST and SHOULD with its status and evidence |
| [security.md](security.md) | The threat model T1–T16, mitigations, attack-test status, OWASP mapping |
| [performance.md](performance.md) | The load results against MUST-13, benchmarks and timing checks |
| [process.md](process.md) | Milestones planned and actual, the 7 Dec re-plan, the retros' findings |
| [agent-workflow.md](agent-workflow.md) | Rules, constraints, hooks, factory, review and stacks, with counts from GitHub |
| [sources.md](sources.md) | Literature and standards the repo's docs cite |

## Missing

Each sheet ends with its own `Missing` list. Across the pack:

<!-- prettier-ignore -->
| Missing evidence | Part of the question | Issue that will produce it | Sheet |
|---|---|---|---|
| MUST-18 playtest sessions, SUS scores and notes | player experience | #1019, #613 | [requirements.md](requirements.md#missing) |
| MUST-19 measured latency, reconciliation rate and unlock curves from real play | player experience, consistent | the export #966 delivered, once #1019's playtest runs; no separate issue found | [requirements.md](requirements.md#missing), [performance.md](performance.md#missing), [simulation.md](simulation.md#missing) |
| MUST-07.3 (`playtest`) | progress continues offline | #1019 | [requirements.md](requirements.md#missing) |
| Recorded logs that reach the storage upgrades and the add-ons | one deterministic simulation | no issue yet | [simulation.md](simulation.md#missing) |
| Real-player logs in the rules-version check | one deterministic simulation | no issue yet | [simulation.md](simulation.md#missing) |
| Attack tests for T11, T12, T14, T15, T16 and MUST-20 | cheat-resistant | #1250 (and #1251 for T14's hosted check) | [security.md](security.md#missing) |
| Audit route and the T10 attack test (MUST-16.2–16.5) | cheat-resistant | #338, #877, #878, #879 | [security.md](security.md#missing) |
| T6 and T9 attack tests | cheat-resistant | #874, #875 | [security.md](security.md#missing) |
| OWASP 2025 mapping check (spec open question 3) | cheat-resistant | no issue yet | [security.md](security.md#missing), [sources.md](sources.md#missing) |
| Load run on rules version 4, against the deployed stack (SHOULD-03), and `tools/analysis/` | consistent | no issue yet | [performance.md](performance.md#missing) |
| B100 re-measured against A at stress level (ADR-0001's revisit trigger) | consistent | no issue yet | [performance.md](performance.md#missing) |
| Preview and production latency, Lighthouse | player experience | #43 | [performance.md](performance.md#missing) |
| Gift-and-harvest concurrency (SHOULD-09.9) | consistent | #876 | [performance.md](performance.md#missing) |
| Production release by `v*` tag (MUST-17.2) | — | #590, #993 | [requirements.md](requirements.md#missing) |
| Acceptance tests for the `accept` criteria of MUST-02 to MUST-05 that have none | — | no issue yet | [requirements.md](requirements.md#missing) |
| A Vercel preview per PR (MUST-17.3); previews were turned off by PR #1111 (#1110) | — | no issue yet | [requirements.md](requirements.md#must-have) |
| SHOULD-05, SHOULD-06, SHOULD-08 | — | no issue yet | [requirements.md](requirements.md#missing) |
| Week-4 and week-7 retros on `main`; the playtest's dates and outcome | — | #763 closed unmerged; PR #1262 open; M5 open | [process.md](process.md#missing) |
| The week-9 architecture review | how the app is reasoned about | #551 | [process.md](process.md#missing) |
| ADR decision dates from git history (the clone is shallow) | how the app is reasoned about | no issue yet | [architecture.md](architecture.md#missing) |
| The persistence spike's result files on `main` | how the app is reasoned about | no issue yet | [architecture.md](architecture.md#missing) |
| Counts of the bot's Request changes reviews, split-size requests and factory runs | agent workflow | no issue yet | [agent-workflow.md](agent-workflow.md#missing) |
