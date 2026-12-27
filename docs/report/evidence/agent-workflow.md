# Evidence: agent workflow in this codebase

Sources read: `AGENTS.md` (`CLAUDE.md` is a symlink to it), `docs/agents/*.md`, `CONSTRAINTS.md`,
`REVIEW.md`, `.claude/hooks/`, `.claude/settings.json`, `.claude/skills/`, `skills-lock.json`,
ADR-0002, ADR-0012, `.github/factory-prompt.md`, `scripts/`, `.github/workflows/`; gathered 21 Dec
2026, refreshed 23 Dec 2026 from `main` at 16e0c39.

## Rules

- `CLAUDE.md` is a symlink to `AGENTS.md` (`ls -la CLAUDE.md AGENTS.md`, 23 Dec 2026); 109 lines.
- `AGENTS.md` sections: Layout (`AGENTS.md:8`), Rules (`AGENTS.md:23`), Agent skills
  (`AGENTS.md:88`).

<!-- prettier-ignore -->
| Rule | Source |
| --- | --- |
| pnpm only; no npm or yarn | `AGENTS.md:25` |
| Ask before adding a dependency; exact pins; `minimumReleaseAge` 7 days | `AGENTS.md:27` |
| A new `packages/` package needs a second consumer, an enforced boundary or a separate toolchain | `AGENTS.md:30` |
| Name each module's design pattern(s) and alternatives in its ADR | `AGENTS.md:32` |
| No committed secrets; no printed secret values | `AGENTS.md:34-35` |
| Read `CONSTRAINTS.md` before code; don't weaken it | `AGENTS.md:40` |
| Read `docs/agents/code-style.md` before TypeScript; `docs/agents/sandbox.md` before commands | `AGENTS.md:41`, `:45` |
| Read `docs/agents/ui-builds.md` before prototyping a UI change or building one; the admin plays the build on the shared preview before it merges | `AGENTS.md:43-44` |
| Parallel sessions never share a branch; worktrees under `.claude/worktrees/<N>-<slug>` | `AGENTS.md:48` |
| The coordinating session briefs, dispatches, relays, keeps the board | `AGENTS.md:54` |
| Check before you state | `AGENTS.md:65` |
| A mistake that happens twice is a missing safeguard | `AGENTS.md:68` |
| Every review follows `REVIEW.md` from `origin/main`; agents never merge; PRs via `scripts/open-pr.sh` | `AGENTS.md:75-79` |

`docs/agents/` (line counts from `wc -l`, 23 Dec 2026):

<!-- prettier-ignore -->
| File | Lines | What it holds | Source |
| --- | ---: | --- | --- |
| `code-style.md` | 127 | TypeScript conventions no config checks (ADR-0005); sections Modules, apps/web components, Shared logic, Tests, Names, Imports, Values/errors/async, Comments, Checks | `docs/agents/code-style.md:3-5` |
| `domain.md` | 59 | How skills read `GLOSSARY.md` and ADRs; flag ADR conflicts | `docs/agents/domain.md:3-4`, `:53-55` |
| `github-rest.md` | 121 | The cloud proxy refuses GraphQL (403); every GraphQL call's REST equivalent | `docs/agents/github-rest.md:3-6` |
| `issue-tracker.md` | 440 | Conventions, closing issues, releases, board and milestones, Tooling backlog, issue fields, workstreams, priority, status rules | `docs/agents/issue-tracker.md:8`, `:51`, `:75`, `:146`, `:207`, `:226`, `:254`, `:310`, `:323` |
| `sandbox.md` | 231 | Sandbox pitfalls, each hit in this repo, with the way around it | `docs/agents/sandbox.md:3-5` |
| `triage-labels.md` | 206 | Types, areas, triage, blocked, factory labels; `factory:ready` is the only label for work without the admin | `docs/agents/triage-labels.md:31`, `:54`, `:77`, `:98`, `:118-120` |
| `ui-builds.md` | 52 | A UI build from a prototype: approved inside the game, played by the admin on one shared preview before it merges (22 Dec 2026) | `docs/agents/ui-builds.md:3-14` |

## Constraints (`CONSTRAINTS.md`, 576 lines)

- Purpose: "Agents write most of the code, so the bar lives in checks that run in the loop instead
  of in a reviewer's head" (`CONSTRAINTS.md:3-5`).
- Only the admin loosens anything; CODEOWNERS makes the file need the admin's approval
  (`CONSTRAINTS.md:21-22`).

<!-- prettier-ignore -->
| Section | Content | Source |
| --- | --- | --- |
| Floor (always enforced) | `guard / floor` diffs against the merge base; a weakened bar (suppression comment, skipped/deleted test, cut property runs, moved threshold, loosened tool config) is blocked unless the PR adds an Exceptions row | `CONSTRAINTS.md:30-60` |
| Enforced with numbers | Rows from Types to Prediction (BASE-05), each with a rule, a reason, a check and a required check name | `CONSTRAINTS.md:101-134` |
| Timing checks | Sub-table of timing rows | `CONSTRAINTS.md:146` |
| Ratchets | Project coverage 99.8%, first-load JS (not yet recorded), CI runner time 15.1 minutes per PR, reviewer cost $0.31 per reviewed PR | `CONSTRAINTS.md:167-179` |
| Checked by review | BASE-01, BASE-03, migrations expand/contract | `CONSTRAINTS.md:195-207` |
| Stages | After each edit `pnpm check:fast` (under 5 s); task end `pnpm check:task` (≤ 90 s); every PR CI; every preview deploy; milestone gate | `CONSTRAINTS.md:209-220` |
| Tools are dependencies | Every tool needs the admin's approval and an exact pin; Actions pinned by SHA | `CONSTRAINTS.md:230-239` |
| Admin review | The reviewer bot approves (auto-merge) or requests changes; `review:admin` holds a PR; since 10 Dec it holds only code-owned and Not converging PRs, since 22 Dec also a UI build from a prototype, plus can't-split and bot judgement | `CONSTRAINTS.md:241-257` |
| Escalation criteria | Held per PR: Code-owned path, Not converging, UI build from a prototype. Release checklist (`release-review: <rows>`): Feature slice, Interface change, Security-sensitive code, Content change, PR doesn't match its issue, No linked issue | `CONSTRAINTS.md:280-290` |
| Not converging | Bot requested changes 3 times; escalates instead of a 4th | `CONSTRAINTS.md:289` |
| Agents never resolve review threads / never submit reviews | admin, 15 Nov 2026 (#264); 22 Nov 2026 (#497) | `CONSTRAINTS.md:295-312` |
| Split size | At most 400 changed lines; above that the bot requests changes asking for a split | `CONSTRAINTS.md:316-317` |
| Split mechanics | `Part of #N` / `Closes #N`; native stack via `scripts/stack.sh`; a fix goes into the part that breaks; a stack merges whole, through `stack-merge.yml` (#1381) | `CONSTRAINTS.md:319-341` |
| What counts / Why 400 | Added plus deleted lines; lockfile and `linguist-generated` excluded; SmartBear/Cisco and Google small-CL sources | `CONSTRAINTS.md:342-355` |
| Guarding the bar | Five ways a bar gets lowered, checked at review | `CONSTRAINTS.md:372-390` |
| Exceptions | One weakened bar, one path, expiry ≤ 30 days and never past the hand-in on 5 Jan 2027; IDs never reused; table empty on 23 Dec 2026 | `CONSTRAINTS.md:435-489` |

## Hooks (`.claude/hooks/`, wired in `.claude/settings.json`)

<!-- prettier-ignore -->
| File | Event | What it does | Source |
| --- | --- | --- | --- |
| `block-secret-paste.sh` | UserPromptSubmit | Refuses a prompt containing a secret before the model reads it | `.claude/hooks/block-secret-paste.sh:2-5` |
| `block-branch-switch.sh` | PreToolUse Bash | Denies a branch switch outside `.claude/worktrees/<name>` and a top-level `cd` into a worktree from the main folder; skips remote sessions | `.claude/hooks/block-branch-switch.sh:2-9` |
| `fallow-gate.sh` | PreToolUse Bash | Blocks `git commit`/`git push` when `fallow audit` fails; local addition blocks a new clone group (#504) | `.claude/hooks/fallow-gate.sh:6-7`, `:11-13` |
| `block-thread-resolve.sh` | PreToolUse Bash and MCP | Denies resolving review threads, submitting a PR review or replying on a thread (#264, #497) | `.claude/hooks/block-thread-resolve.sh:2-12` |
| `block-coordinator-work.sh` | PreToolUse Bash, file tools | In the main folder: denies file edits outside `.scratch/`, `.remember/` and review copies, common shell writes, `git commit`, opening PRs (#75) | `.claude/hooks/block-coordinator-work.sh:3-11` |
| `factory-self-edit-guard.sh` | PreToolUse Bash, file tools | A factory run never edits its own command, rules, routes, hooks, personas or settings (#707; ADR-0012, D13); also `tests/acceptance/**` (D14) | `.claude/hooks/factory-self-edit-guard.sh:3-11`, `:26-27` |
| `deny-prompts-when-remote.mjs` | PermissionRequest | In a cloud session, answers every permission prompt with a deny so unattended runs don't stall (#574) | `.claude/hooks/deny-prompts-when-remote.mjs:2-9` |
| `after-edit.sh` | PostToolUse Edit/Write | Runs `pnpm check:fast`; formats Markdown with Prettier first (#111, #344) | `.claude/hooks/after-edit.sh:2-9` |
| `factory-stop-check.mjs` | Stop | Refuses a factory turn ending `FACTORY ready` unless the branch exists with commits, a clean tree and the route's steps recorded (#705) | `.claude/hooks/factory-stop-check.mjs:1-11` |

- Shared shell parsing: `.claude/hooks/lib/shell-lexer.sh`, `.claude/hooks/lib/shell-writes.sh`.
- Each hook except `block-secret-paste.sh` has a `.test.sh` beside it, plus
  `factory-md-guard.test.sh` (the `factory.md` ↔ guard contract, #769;
  `.claude/hooks/factory-md-guard.test.sh:3-5`) (`ls .claude/hooks`, 23 Dec 2026).

## Settings (`.claude/settings.json`)

- Top-level keys: `permissions`, `sandbox`, `hooks`, `env`, `remote`; 58 allow, 53 ask, 95 deny
  rules
  (`python3 -c "import json; p=json.load(open('.claude/settings.json'))['permissions']; print(len(p['allow']), len(p['ask']), len(p['deny']))"`,
  23 Dec 2026).
- Deny list `.claude/settings.json:118-214`, including: reading `.env*` (`:119-124`),
  `supabase start` (`:125-126`), `printenv` (`:130-131`), `gh auth token` (`:132`), force pushes and
  pushes to `main` (`:135-146`), `gh pr merge --admin` (`:147`), removing `review:admin` and the
  label writes that could (`:148-163`), the admin's `scripts/approve-stack.sh` (`:164-168`),
  resolving review threads (`:169-170`), `gh pr review` (`:171-174`), review and review-comment
  writes via `gh api`, `curl` and GraphQL (`:175-206`), `gh repo delete` (`:207`), bare shells
  (`:209-213`).
- Ask list includes `gh pr merge` (`:64-65`), `gh ruleset` (`:95`).
- `env`: `GH_TELEMETRY` (PR #275), `IMPECCABLE_LIVE_COPY_AGENT`.

## Skills, commands and personas

- `.claude/skills/`: 55 entries, 51 symlinks into `.agents/skills/`; real folders `fallow`,
  `fallow-setup`, `impeccable`, `modern-web-guidance` (`ls -la .claude/skills`, 23 Dec 2026).
- `skills-lock.json`: 52 skills; sources `mattpocock/skills` 26, `addyosmani/agent-skills` 25,
  `GoogleChrome/modern-web-guidance` 1 (`python3` count over `skills-lock.json`, 23 Dec 2026).
- Workflow skills in `skills-lock.json`: `code-review` (`skills-lock.json:32`), `implement`
  (`:165`), `retro` (`:242`), `to-tickets` (`:319`), `triage` (`:326`), `wayfinder` (`:347`);
  `REVIEW.md:3-4` names `/implement` and the CI reviewer App.
- `.claude/commands/`: `build.md`, `factory.md`, `plan.md`.
- `.claude/agents/` (review personas): `accessibility-auditor`, `code-reviewer`, `security-auditor`,
  `test-engineer`, `web-performance-auditor`.

## The factory (ADR-0012)

- Moved from `factory.yml` on a GitHub-hosted runner to a Claude Code routine; accepted 30 Nov 2026;
  `factory.yml` retired in #715 (`docs/adr/0012-factory-as-a-routed-routine.md:16-24`).
- Motivation: cloud lanes "made 49 of the last 60 merged PRs"
  (`docs/adr/0012-factory-as-a-routed-routine.md:14`).
- Patterns: command composition, parallel fan-out, routing table as a deterministic state machine
  (D8), dispatcher with single-flight (D16), level-triggered reconciliation (alternative:
  edge-triggered handlers) (ADR-0012, "Patterns",
  `docs/adr/0012-factory-as-a-routed-routine.md:27-47`).
- Gates and limits: boundary `factory:ready` → ready-to-merge (D1); the approval that counts stays
  the CI reviewer (D2); 2 in-run review rounds, 2 CI-reviewer fix rounds, 3 hours per run (D7);
  `tests/acceptance/**` forbidden (D14) (ADR-0012, section 4,
  `docs/adr/0012-factory-as-a-routed-routine.md:164-185`).
- Improvement loop: every run writes a `Report` block in its plan comment (ADR-0012, section 5,
  `docs/adr/0012-factory-as-a-routed-routine.md:187-190`).
- Rules file: `.github/factory-prompt.md` (108 lines): "Nobody is watching and nobody can answer a
  question: … take the safest reading and record it in the PR body under 'Concerns'"
  (`.github/factory-prompt.md:5-7`).
- Since 22 Dec 2026 a run over the split size opens its own stack instead of stopping (#1113, PR
  #1399), and the `factory:failed` comment quotes the run's stop reason (PR #1386) (ADR-0012,
  section 9, `docs/adr/0012-factory-as-a-routed-routine.md:422-467`;
  `docs/retros/2026-12-20.md:262-266`).
- Scripts (`scripts/factory/`, header lines 2-4 of each): `finish.sh` (every run ends here),
  `factory-done.sh` (wakes the sweep), `plan-comment.sh` (one plan comment per issue),
  `review-merge.sh` (personas' reports → go/no-go), `revise-findings.sh`, `split-size.sh` (measures
  the diff as "Split size" counts it, #783), `stack-up.sh` (Docker and Supabase when the route needs
  them), `triage-stop.sh` (an open decision posts a question and adds `blocked:decision`).

## Review

- `REVIEW.md` (224 lines) governs the coordinator's reviewer, a lane's self-review and the CI
  reviewer App `sunny-reviewer`; read from `origin/main` (`REVIEW.md:3-7`).
- Always check: 11 items, from acceptance criteria to knock-on edits (`REVIEW.md:76-112`).
- Severity Required / Optional / Nit; Confirmed / Unverified (`REVIEW.md:114-135`).
- Review kinds: full, delta, split stack, release mode, self-review (`REVIEW.md:166-191`).
- ADR-0002 "Approvals" (7 Nov): the bot approves (auto-merge) or requests changes; the admin
  approves only what is sensitive (`docs/adr/0002-github-platform.md:397-402`).
- Reviewer identity: `sunny-reviewer[bot]`, from Actions
  (`docs/adr/0002-github-platform.md:559-560`).
- Solo-admin approvals: removing `review:admin` on the head is the sign-off (#495)
  (`docs/adr/0002-github-platform.md:845`). Since 22 Dec 2026 a push that only rebases the PR, its
  own diff identical, keeps it (#1395; `docs/adr/0002-github-platform.md:909-925`).
- Release gate (10 Dec 2026): "the admin signed off 79 PRs by hand"; of 96 PRs merged 30 Nov–10 Dec,
  87 carried `review:admin`; decision: PRs into `main` merge on green CI plus the bot's approval,
  the admin reviews the release PR `main` → `release`
  (`docs/adr/0002-github-platform.md:1012-1024`).
- Control paths kept per PR: `.github/`, `.claude/`, `.agents/`, `AGENTS.md`, `CONSTRAINTS.md`,
  `REVIEW.md`, `tests/acceptance/`, check configs, dependencies
  (`docs/adr/0002-github-platform.md:1044-1056`).
- Lanes open PRs as `sunny-factory` via `scripts/open-pr.sh` and `repository_dispatch` (#336)
  (`docs/adr/0002-github-platform.md:2192-2206`).

## Stacks

- `scripts/stack.sh`: "The one way to build a split as a native GitHub stack (#264)", over REST
  since `gh stack`/`gh pr` reach GraphQL (`scripts/stack.sh:2-4`).
- ADR-0002 "Stacks": one entry point (`open`, `add`, `update`, `refresh`, `status`); linear;
  `--force-with-lease` on part branches only, never `main`
  (`docs/adr/0002-github-platform.md:1198-1205`).
- Merging: `stack-merge.yml` merges a stack once every open part is out of draft, approved, green
  and without `review:admin` (#1381, 22 Dec 2026). It is a fixed script from `main`, and no model
  runs in it (`docs/adr/0002-github-platform.md:1245-1280`).
- `scripts/approve-stack.sh`: the admin's sign-off on a whole stack with one command (#1388), never
  an agent's (`.claude/settings.json:164-168`).

## CI checks and guards (`.github/workflows/`)

<!-- prettier-ignore -->
| Workflow | Job names | Source |
| --- | --- | --- |
| `ci.yml` | `ci / gate`, `stack`, `typecheck`, `lint`, `test`, `acceptance`, `ui`, `determinism`, `boundaries`, `bench`, `mutation`, `scripts`; `guard / floor` | `.github/workflows/ci.yml:51-601` |
| `security.yml` | `security / gate`, `guard / secrets`, `ci / audit`, `guard / code-scan` | `.github/workflows/security.yml:34-117` |
| `pr-body.yml` | `pr-body / gate`, `guard / pr-body`, `guard / stack-base` | `.github/workflows/pr-body.yml:39-88` |
| `acceptance-guard.yml` | `guard / acceptance` | `.github/workflows/acceptance-guard.yml:19` |
| `code-owned.yml` | `code-owned (run)` | `.github/workflows/code-owned.yml:35` |
| `review.yml` | `review`, `post` | `.github/workflows/review.yml:69`, `:287` |
| `workflow-lint.yml` | `ci / workflows` | `.github/workflows/workflow-lint.yml:27` |

Other workflows (by `name:`): `board`, `board-branch`, `check-68-factory-resolve`, `devcontainer`,
`factory-fire`, `factory-switch`, `issue-closed`, `Labeler`, `merge-closes`, `milestone-review`,
`open-pr`, `pr-draft`, `release` (`release-migrate.yml`), `review-handoff`, `reviewer-stopped`,
`stack-merge`, `staging` (`staging-migrate.yml`), `sweep`
(`grep -m1 '^name:' .github/workflows/*.yml`, 23 Dec 2026).

## Counts from GitHub

All run 23 Dec 2026 as
`gh api -X GET search/issues -f q='repo:sssoto17/sunny-pastures <query>' --jq .total_count`. Labels
are read as they are now, not as they were at merge.

<!-- prettier-ignore -->
| Query | Count |
| --- | ---: |
| `is:pr is:merged` | 730 |
| `is:pr is:merged author:app/sunny-factory` | 534 |
| `is:pr is:merged author:sssoto17` | 179 |
| `is:pr is:merged author:app/dependabot` | 17 |
| `is:pr is:merged -author:app/sunny-factory -author:sssoto17 -author:app/dependabot` | 0 |
| `is:pr is:closed is:unmerged` | 51 |
| `is:pr label:review:admin` | 268 |
| `is:pr is:merged label:review:admin` | 235 |
| `is:pr is:merged -label:review:admin` | 495 |
| `is:pr is:merged "Part of" in:body` | 426 |
| `is:pr reviewed-by:app/sunny-reviewer` | 606 |
| `is:pr is:merged reviewed-by:app/sunny-reviewer` | 575 |
| `is:pr is:merged review:approved` | 383 |
| `is:pr review:changes_requested` (current review decision) | 6 |
| `is:pr "escalated:" in:comments` | 233 |
| `is:pr "release-review:" in:comments` | 268 |
| `is:pr is:merged merged:>=2026-12-10` | 303 |
| `is:issue` | 611 |
| `is:issue is:closed reason:completed` | 497 |
| `is:issue label:factory:ready` | 0 |
| `is:issue label:factory:failed` | 0 |

## Missing

- Count of Request changes reviews by `sunny-reviewer[bot]` (all reviews, not the current decision):
  needs per-PR `pulls/<N>/reviews` reads; no issue yet.
- Count of split-size requests by the bot: no query isolates them; no issue yet.
- Count of factory runs and their stop reasons: the `Report` blocks in plan comments (ADR-0012,
  section 5); no issue yet.
