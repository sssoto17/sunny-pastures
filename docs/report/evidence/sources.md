# Evidence: sources the repo cites

Sources read: grep over `docs/` (without `docs/report/`), `CONSTRAINTS.md`, `REVIEW.md`,
`GLOSSARY.md`, `CLAUDE.md`, `AGENTS.md`, `README.md`; gathered 21 Dec 2026, refreshed 23 Dec 2026
from `main` at 16e0c39.

## Simulation and netcode

<!-- prettier-ignore -->
| Reference as cited | Where cited |
| --- | --- |
| mulberry32 (PRNG, "as in the spike"); sfc32 and xoshiro128\*\* named as rejected | `docs/adr/0003-simulation-design.md:176`, `:183`, `:191-193` |
| Event Sourcing + Snapshot; Optimistic Offline Lock; Idempotent Receiver (pattern names, no author given) | `docs/adr/0001-persistence-model.md:132-134`; `docs/adr/0007-apps-web-and-game-api.md:917`, `:929-930` |
| `draft-ietf-httpapi-idempotency-key-header` | `docs/adr/0007-apps-web-and-game-api.md:225` |
| "the controller loop of Kubernetes, which acts on the observed state, not on the event that woke it" | `docs/adr/0012-factory-as-a-routed-routine.md:42-43` |

## Security

<!-- prettier-ignore -->
| Reference as cited | Where cited |
| --- | --- |
| OWASP Top 10 (2025) | `docs/requirements/spec.md:346`, `:353` (threat table column "OWASP 2025", e.g. T1 "A06 Insecure Design", T2 "A08 Software or Data Integrity Failures"); `docs/requirements/moscow.md:45`; `docs/adr/0007-apps-web-and-game-api.md:67` |
| "The OWASP 2025 mapping in MUST-16: check it against the published list before the report cites it" (Open question 3) | `docs/requirements/spec.md:534-535` |
| Semgrep `p/owasp-top-ten` "may follow the 2021 list rather than MUST-16's 2025 mapping" | `CONSTRAINTS.md:129` (quote); `docs/adr/0002-github-platform.md:3063` (names the pack) |
| RFC 7636 (Authorization Code flow with PKCE) | `docs/adr/0007-apps-web-and-game-api.md:419`, `:924` |
| RFC 6750 (Bearer token) | `docs/adr/0007-apps-web-and-game-api.md:925` |

## Review and process

<!-- prettier-ignore -->
| Reference as cited | Where cited |
| --- | --- |
| "SmartBear's study of about 2,500 reviews at Cisco found that reviewers stop catching defects past roughly 200–400 lines" | `CONSTRAINTS.md:350-351` |
| "Google's small-CL guidance calls about 100 lines reasonable and 1,000 usually too large" | `CONSTRAINTS.md:351-352` |
| Addy Osmani's `git-workflow-and-versioning` skill (`.agents/skills/git-workflow-and-versioning/SKILL.md`), cited as "skill, _section_" | `docs/adr/0002-github-platform.md:76-78` |
| Osmani, `agent-skills`, `docs/agents.md`: "the user (or a slash command) is the orchestrator" | `docs/adr/0012-factory-as-a-routed-routine.md:29-30` |
| Osmani's personas `code-reviewer`, `security-auditor`, `test-engineer` | `docs/adr/0012-factory-as-a-routed-routine.md:128` |
| "Addy Osmani's skills own the gates … Matt Pocock's skills own the design depth and the tracker loop" | `docs/diagrams/workflow.md:3-5` |
| Trunk-based development, GitHub flow, git-flow (via the skill, _Trunk-Based Development_) | `docs/adr/0002-github-platform.md:114-122`, `:3190` |
| Conventional Commits | `docs/adr/0002-github-platform.md:161`; `docs/adr/0005-module-and-file-organisation.md:399`; `docs/spikes/code-style/findings.md:363` |
| The Billetto factory (Billetto is "work code"; "Issue: Labeled" trigger, `factory-open-pr.yml`) | `docs/spikes/code-style/findings.md:12`; `docs/adr/0012-factory-as-a-routed-routine.md:294`, `:327`; `docs/spikes/factory-routine/findings.md:72`, `:224`; `docs/diagrams/workflow.md:286` |
| Warp's "Build a self-improving software factory" | `docs/adr/0012-factory-as-a-routed-routine.md:331` |
| The Ralph loop (Huntley): "There's no way in heck would I use Ralph in an existing code base" | `docs/adr/0012-factory-as-a-routed-routine.md:334-336` |
| MoSCoW prioritisation (method; no author cited) | `docs/requirements/moscow.md:1`; `docs/requirements/spec.md:36` |

## Usability and playtest

<!-- prettier-ignore -->
| Reference as cited | Where cited |
| --- | --- |
| J. Brooke, "SUS: a 'quick and dirty' usability scale", in _Usability Evaluation in Industry_, 1996 | `docs/playtests/questionnaire.md:33`, `:77`, `:87-88` |
| J. Sauro, _A Practical Guide to the System Usability Scale_, 2011 ("Sauro's average of about 68") | `docs/playtests/questionnaire.md:79`, `:88` |
| Nielsen, "Why You Only Need to Test with 5 Users", Nielsen Norman Group, 2000 (31 % per user; Nielsen and Landauer's projects) | `docs/requirements/spec.md:405-412` |
| J. Nielsen, "Severity Ratings for Usability Problems", Nielsen Norman Group, 1994 | `docs/playtests/results-template.md:37`, `:59-60` |
| WCAG 2.2 AA (and WCAG 2.5.7) | `docs/requirements/moscow.md:66`; `docs/requirements/spec.md:441`; `CONSTRAINTS.md:206`; `docs/adr/0010-game-frontend.md:67`, `:156`, `:172`; `docs/spikes/frontend/options.md:77` |
| The Game Accessibility Guidelines' basic tier | `docs/adr/0010-game-frontend.md:166-167` |

## Architecture and design

<!-- prettier-ignore -->
| Reference as cited | Where cited |
| --- | --- |
| Turborepo's "Compiled package", as against "Just-in-Time" | `docs/adr/0005-module-and-file-organisation.md:333` |
| The dev container spec (https://containers.dev/) | `docs/adr/0009-devcontainer-for-the-load-run.md:91`, `:116-117` |
| `codebase-design` skill vocabulary (module, interface, depth, seam, adapter, leverage, locality); `improve-codebase-architecture` skill | `docs/reviews/architecture-2026-11-22.md:3-6`, `:286-287`; `docs/reviews/architecture-2026-12-22.md:3-6` |
| Pattern names per ADR (Repository, Strategy, Facade, Humble Object, Decorator, Chain of Responsibility, Presentation Model, Strangler and others) are named without an author or book | see `docs/report/evidence/architecture.md`, "Named patterns per ADR" |

## Tools and platform documentation

<!-- prettier-ignore -->
| Reference as cited | Where cited |
| --- | --- |
| GitHub Docs (docs.github.com), e.g. [REST: check runs](https://docs.github.com/en/rest/checks/runs) and workflow commands; lines per file from `grep -rn "docs.github.com" docs CONSTRAINTS.md REVIEW.md AGENTS.md | grep -v docs/report/` (23 Dec 2026): 44 in ADR-0002, 2 in ADR-0004, 1 in `docs/agents/github-rest.md` | `docs/adr/0004-floor-guard-and-coverage-gate.md:40`, `:43`; `docs/adr/0002-github-platform.md` (throughout); `docs/agents/github-rest.md:28` |
| Vercel docs: promoting a deployment; environment variables; Git; limits; git configuration; Ignored Build Step; protection bypass; GitHub Actions guide | `docs/adr/0002-github-platform.md:354`, `:2484-2485`, `:2494`, `:2505`, `:2509`, `:2517`, `:2583`, `:2588`, `:2602`, `:2648` |
| Claude Code docs: hooks; routines; cloud environments; sandboxing; permission modes; routines-fire API | `docs/adr/0008-main-folder-guard.md:100`; `docs/adr/0012-factory-as-a-routed-routine.md:362`; `docs/agents/sandbox.md:72`, `:150`, `:170`; `docs/spikes/factory-routine/admin-setup.md:8-10`; `docs/spikes/factory-routine/findings.md:43-44` |
| Next.js docs (CSS, fonts, CSS-in-JS, lazy loading, view transitions); React `ViewTransition`; Tailwind compatibility; React Aria quality; PixiJS accessibility; Motion; Base UI, Radix, shadcn, Headless UI, Mantine, Panda CSS, vanilla-extract, Lucide, npm package pages | `docs/spikes/frontend/options.md:61-64`, `:83`, `:114-122`, `:147-152`, `:168-171`, `:190`, `:210` |
| Ubuntu blog, "Ubuntu 23.10 restricted unprivileged user namespaces" | `docs/adr/0002-github-platform.md:2011` |
| Playwright: "doesn't work with the branded version of Safari" (Documented, #61) | `docs/adr/0011-browser-tests.md:37-38` |
| Event Timing API: duration rounded to 8 ms, no entry for untrusted events (Documented, #61) | `docs/adr/0011-browser-tests.md:84-85` |
| Locust (tool named for the load tests; no documentation link cited) | `CLAUDE.md` Layout (`tools/load/`); `docs/adr/0007-apps-web-and-game-api.md:171-172`, `:925` |
| Art packs and licences (Kenney, OpenGameArt, itch.io packs, Microsoft Fluent Emoji, game-icons.net) | `docs/assets.md:38-67`; `docs/spikes/frontend/options.md:45`, `:255` |

## Asked for but not cited

A grep over the Markdown in the same files for each of these found no citation (23 Dec 2026): Glenn
Fiedler / Gaffer on Games, Gabriel Gambetta, CRDTs, Fowler, Gang of Four / Gamma, Ousterhout,
ISO/IEC 25010, Kleppmann, game-design literature (Schell, Koster, Juul), Locust's documentation.

Command:
`grep -rniE --include="*.md" "Fiedler|Gaffer|Gambetta|CRDT|Fowler|Gang of Four|Gamma|Ousterhout|25010|Kleppmann|Schell|Koster|Juul|locust.io" docs CONSTRAINTS.md REVIEW.md GLOSSARY.md CLAUDE.md AGENTS.md README.md | grep -v docs/report/`.

## Missing

- The OWASP 2025 mapping check against the published list (`docs/requirements/spec.md:534-535`;
  placed in M8 by `docs/adr/0007-apps-web-and-game-api.md:67`): no issue found
  (`gh api -X GET search/issues -f q='repo:sssoto17/sunny-pastures is:issue "OWASP" mapping in:title,body'`,
  23 Dec 2026).
