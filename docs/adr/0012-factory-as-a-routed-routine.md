---
status: accepted
---

# The factory as a routed Claude routine

The factory (ADR-0002, area 2, "What the factory is") stopped three times on one class of failure:
#646, #659, and #605's run
[45928803367](https://github.com/sssoto17/sunny-pastures/actions/runs/45928803367) on 27 Nov. Each
time the agent ended `FACTORY ready`, and a later job on another runner found the branch missing.
Every factory bug so far (#582, #635, #646, #659) sits at a seam between the agent and the runner
harness that `factory.yml` builds around it: the hand-off bundle, the dependency broker, the
read-only token, the actor check. Cloud lanes, which push and open their own PRs through
`scripts/open-pr.sh`, haven't hit these, and they made 49 of the last 60 merged PRs.

This ADR records the redesign the admin settled in a grill on 28 Nov 2026 (decisions D1-D16, in
spike #705's body): the factory moves from `factory.yml` on a GitHub-hosted runner to a Claude Code
routine, the sweep stays the only dispatcher, and the routing is code. It amends ADR-0002's identity
decision (ADR-0002, area 2, "The factory's identity"; here, section 6). **Status: accepted.** It was
proposed with the runtime (sections 1 and 6) to be adopted only if spike #705's checks 1, 2 and 6
passed (held by the verify issue #719); had 1, 2 or 6 failed, `factory.yml` would have stayed and
gained only the Stop-hook check (section 7). Checks 1 and 2 passed on 28 Nov 2026 and check 6 on 29
Nov 2026 (#719; `docs/spikes/factory-routine/findings.md`), so the routine runtime was adopted and
this ADR accepted on 30 Nov 2026; `factory.yml` retired in #715. Sections 2-5 and 7 don't depend on
the runtime and go ahead either way, as the build tickets under #58.

## Patterns

- **Command composition** (Osmani, `agent-skills`, `docs/agents.md`: "the user (or a slash command)
  is the orchestrator"): one repo command, `/factory`, composes the existing commands and skills
  (triage, `/plan`, `/build`, a `/ship`-style review) in the main session. Personas never call
  personas, and subagents only check.
- **Parallel fan-out** (`/ship`): the review personas run in one turn as parallel, read-only,
  foreground subagents, and the main session merges their reports into one go/no-go.
- **Routing table as a deterministic state machine** (D8): a script with no model maps the event,
  the labels and the touched paths to the required steps; the run's mode and its steps are states,
  and the Stop hook checks the run against the route. The `factory:*` labels stay the issue's state
  machine (ADR-0002, "The factory sweep, built").
- **Dispatcher with single-flight** (D16): the sweep alone decides what runs, one run at a time,
  under a concurrency group, with `factory:working` set before it fires, and it recomputes the order
  at each dispatch rather than keeping a queue.
- **Level-triggered reconciliation** (#710; the controller loop of Kubernetes, which acts on the
  observed state, not on the event that woke it): every D11 event only wakes the sweep, which reads
  the board afresh and decides as on the hour. No event's content picks a run, so a lost, repeated
  or forged wake costs at most a sweep that could have run anyway. Alternative: edge-triggered
  handlers, one per event acting on its payload, which the review event's PR ref and the public repo
  make unsafe and which need their own dedupe.

## 1. Runtime and trigger (D2, D16)

- **A Claude Code routine with its own cloud environment, `sunny-factory`.** Its setup script is the
  one place for the factory's tools: Node and pnpm (Corepack, pinned), Supabase CLI 2.122.0,
  Playwright Chromium, and the network allowlist they need
  (`docs/spikes/factory-routine/admin-setup.md`). The environment sets `FACTORY_RUN=1`, which scopes
  the factory's hooks (section 7).
- **The sweep fires it.** `sweep.yml` stays the only dispatcher. From the runner it calls
  `POST https://api.anthropic.com/v1/claude_code/routines/{id}/fire` with only `<mode> <N>` as
  `text`. The routine has no GitHub trigger and no schedule, so no run starts that the sweep didn't
  choose. The fire token is a secret in the environment `factory-routine`, which only `main` may
  use. The sweep reaches it through `workflow_call` of `factory-fire.yml`, whose job enters that
  environment; the sweep's caller job enters none and passes `FACTORY_ROUTINE_TOKEN` by name only
  (not `secrets: inherit`, which would hand over every secret), since GitHub resolves an environment
  secret the caller didn't pass to an empty string (#777). A fire has no idempotency key, so the
  sweep never retries one that may have reached the server.
- **Risk: a sweep that a PR event starts may not reach the token.** A `pull_request_review` run
  (D11) runs on the PR's ref, not `main`, so the `factory-routine` environment, which admits `main`
  only, would refuse it the secret. **Solved (#710) with `workflow_run`:** `review-handoff.yml` runs
  on the review, holds no permission, secret or environment, and only titles its run
  `review-handoff #<PR>` when the review requests changes and comes from `sunny-reviewer[bot]` or
  the admin. `sweep.yml` has no `pull_request_review` trigger; it wakes on that run finishing, as
  `main`'s copy, and fires from there. A PR can edit its copy of the relay, but the title is only a
  wake (Patterns), read for the log. Rejected: `repository_dispatch` from the review run, which
  would need `contents: write` on a run whose workflow file the PR controls.
- **The routine wakes the sweep.** Its last step sends `repository_dispatch: factory-done`.
- **Limits (D16):** one run at a time; the open-PR cap stays 4, and a PR run (revise, conflict) is
  exempt; `FACTORY_ENABLED` stays the kill switch, read before the fire.

## 2. Events and order (D9, D11)

- **Triggers of `sweep.yml`:** `issues: labeled` with `factory:ready`;
  `pull_request_review: submitted` when the review requests changes; `push` to `main`, which scans
  each factory PR's `mergeable`; `repository_dispatch: factory-done`; and the hourly schedule, which
  is also the stale check. The `pull_request_review` event reaches the fire step only through `main`
  (section 1, the risk on the token).
- **Built (#710).** A wake runs in the group `factory-sweep`; any other event (another label, a
  review that isn't a hand-off) skips every job in a group of its own run, so it never replaces a
  pending sweep. Under the routine, which leaves no run GitHub lists, the `factory:working` claim is
  the live run: it ends once a `factory-done` arrived after it (read from the sweep's own
  `repository_dispatch` runs, so a pending sweep another replaced loses nothing; one run at a time,
  so it was that run) or after 3 hours (D7), and the claim's time is the record that keeps a PR run
  from firing twice on one head. Only the routine has a conflict mode; under `factory.yml`, until
  #715 retired it, a conflict was listed, not fired.
- **The claim's trade-off (D7, D16; #711, from PR #735's review).** A `factory-done` carries no run
  identity: the sweep reads only when each arrived, so any one after the claim ends it. Two aren't
  the live run's: one the admin sends (a probe, or the dispatch by hand) and a late one from a run
  the 3-hour check already cleared. Either ends the live claim early: the reconcile moves the
  running issue on (to `factory:review` with an open PR, else `factory:failed`) and the sweep may
  fire a second run beside the first. Accepted, not checked: the runs list the sweep reads holds no
  payload, so an identity in the dispatch would cost a read per run, and the fire returns nothing
  the sweep keeps to match it against. The cost is bounded: the second run takes another issue or
  PR, since the first's is no longer `factory:ready` or at a head no run had; each run pushes only
  its own branch, without force; and the first run's own `factory-done` lands as one more wake.
  Revisit when the Retro inbox (#55) records a doubled run.
- **Order:** PRs before issues. Among PRs, conflicts before revisions. Among issues: Priority, then
  Week, then Size (S, M, L), with no open native blocker and no `blocked:*` label. The sweep
  recomputes the order at each dispatch, so no queue label exists.

## 3. Routing and modes (D3, D4 in D5, D5, D6, D8, D11, D12, D15)

- **Code decides the route (D8).** `factory-route.mjs`, with no model, picks the required steps from
  the event, the type and area labels and the touched paths, and runs again after the build, when
  the paths are known. The agent may add verification, never skip a required step. Built in #708 as
  `.github/scripts/factory-route.mjs`: a pure `route({ mode, labels, paths })` (a lookup table,
  rather than a rules engine or a model), and a CLI whose `done <step>` records a step at `HEAD` in
  the git folder (`factory-route.json`). The Stop hook (section 7) routes the branch's own diff
  again and refuses a `FACTORY ready` that lacks a required step at the branch's tip. A route whose
  steps hold `playwright` or `screenshot` holds `db:start` too, before them, in every mode: the
  browser steps run against `next start` on the local stack (#820, after a UI revise run stopped at
  `playwright` with no stack). One rule over the steps, not an edit to the UI row alone, so any row
  that adds a browser step gets the stack.
- **Issue mode, triage (D3):** only an issue whose decisions are made enters. First the labels: the
  issue is open, at `factory:working` (the sweep's claim, section 1) or `factory:ready` (a manual
  fire), with no `blocked:*` label; any other state stops the run with nothing written (#775). An
  open decision ends the run with `FACTORY stopped: needs decision: <question>`, the question posted
  on the issue, and a `blocked:*` label. The run never waits for an answer.
- **Issue mode, the cycle (D5; D4 has no item of its own in #705's body: it is folded in here, as D5
  amends D4):** the routine runs `/factory issue <N>`: triage, `/plan`, `/build auto`, then the
  fan-out of Osmani's personas `code-reviewer`, `security-auditor` and `test-engineer` (with
  `accessibility-auditor` and `web-performance-auditor` on UI), copied into `.claude/agents/`,
  read-only by their tool lists, and given `REVIEW.md` and `CONSTRAINTS.md`. Then the merge and
  go/no-go, Required findings back to `/build`, then `scripts/open-pr.sh`.
- **The plan (D6)** and its todo live in one `**Factory plan**` comment on the issue, edited in
  place, never in git.
- **Revise mode (D11):** acts only on unresolved threads and review bodies from `sunny-reviewer` and
  the admin since the last round, never on anyone else's text (the repo is public). It ends with one
  plain PR comment mapping each finding to its commit. No thread replies or resolves:
  `block-thread-resolve.sh` stays, and the reviewer resolves its own threads on re-review. Built
  (#711): `scripts/factory/revise-findings.sh` prints the round's scope, "since the last round"
  meaning after the sweep's claim of the round that made the PR's newest `Factory-Run: revise <N>`
  commit (that commit's date, or a marker written at a run's end, would drop a review that landed
  while the round ran), and reads the D7 count from the plan comment's line
  `CI fix rounds: <k> of 2`, which the run sets; at 2 the run stops through `finish.sh cap`. The
  sweep selects it on the admin's Request changes too (`HANDOFF_REVIEWERS` in `factory-rules.mjs`).
- **Conflict mode (D12):** merge `origin/main` in (no rebase, no force-push; a stack is rebased
  instead, section 9), resolve, push. No in-run review or tests, unless a code hunk's resolution is
  neither side verbatim: then `check:fast` and the related unit tests. A lockfile is regenerated. A
  conflict plus changes requested is one revise run. Built (#711): `finish.sh conflict` and
  `finish.sh revise` refuse a branch that no longer holds the PR's head, or a new commit without
  `Factory-Run: revise|conflict <N>`, and push plainly. A conflict run ends
  `FACTORY merged: <N>-<slug>`, which the Stop hook doesn't check (section 7): its route's steps
  would void the "no tests" rule above.
- **The starting route table (D15).** Rows add up:

<!-- prettier-ignore -->
| Diff touches | Required steps | Personas |
|---|---|---|
| any code | `check:fast`, `test:related` | code-reviewer |
| docs only | `format:md` | code-reviewer |
| `packages/sim/**` | `check:task` | + test-engineer |
| UI | + `db:start`, Playwright Chromium, a screenshot as visual proof | + accessibility-auditor, web-performance-auditor |
| server, db, api, `supabase/` | + `db:start`, `db:check`, `test:acceptance` (read-only) | + security-auditor, test-engineer |
| `.github/**`, `scripts/**` | + workflow lint, `.github/scripts/tests` | + security-auditor |

## 4. Gates and limits (D1, D2, D7, D10, D14)

- **The boundary (D1):** from `factory:ready` to ready-to-merge.
- **The approval that counts (D2)** stays the CI reviewer (`review.yml`, `REVIEW.md`). In-run review
  is a pre-check.
- **Escalation (D10):** the `CONSTRAINTS.md` escalation rows decide `review:admin`. The factory
  writes a "Risk" section into the PR body and may add `review:admin`, never remove it.
- **Caps (D7):** 2 in-run review rounds, after which the PR opens with the open findings under
  Concerns; 2 CI-reviewer fix rounds per PR, counted in the plan comment; 3 hours per run, after
  which the sweep marks `factory:failed` with the session URL. At a cap: `review:admin`, one comment
  naming the findings, and the slot frees.
- **Paths (D14):** code-owned paths, `.github/workflows/` included, are allowed and held by
  code-owner review; spike check 4 showed a cloud session may push a workflow change.
  `tests/acceptance/**` stays forbidden, by a `PreToolUse` hook backed by `guard / acceptance`:
  `.claude/hooks/factory-self-edit-guard.sh` (section 5) holds the path with its file-tool and
  shell-write rules, on only when `FACTORY_RUN=1`, and names D14 when it refuses (#773). Reads and
  running the tests stay allowed, so its text rule doesn't cover the path.
  `scripts/factory/finish.sh` refuses a branch whose diff touches it, as `factory-publish.sh` did on
  the Actions exit until #715. Pattern: one more entry in the guard's path denylist, over the shared
  write detector. Alternative considered: a separate hook as a third consumer of the `check_writes`
  seam; it would repeat the guard's path resolution (worktrees, symlinks, globs, hard links), which
  `code-style.md`, "Shared logic", would then move into a lib, for a path list of one.

## 5. The improvement loop (D13)

- Every run writes a `Report` block in the plan comment: mode, route, steps, added steps, rounds,
  caps, denials with their reasons, stop reason, wall time.
- **A PR run's stop is said on the PR (#820).** A revise or conflict run ends a stop with
  `finish.sh stop --reason-file <file> --pr <N>`, which posts `FACTORY stopped: <reason>` on the PR
  as one plain comment and records it in the issue's plan comment under `**Last stop**`
  (`plan-comment.sh --stop`, which keeps the plan and its Report). Both quote the reason as text in
  a fence, cut at 500 characters, with secret-shaped text masked (the patterns are in `finish.sh`'s
  header). A revise or conflict push that fails every try posts its stop the same way. When the
  sweep's loop guard then skips the PR ("a run was claimed on #<n> … after its head"), its line says
  where the stop is, that PR comment, rather than quoting it: the sweep's gather reads labels,
  commits and reviews, never comments. Pattern: the stop rides the one exit every run already takes
  (`finish.sh`), as the push and the PR do. Alternatives considered: the gather reading each factory
  PR's newest stop comment for the line (one more read per PR on every sweep, and an author check on
  a public repo's comments, for text the admin reaches from the PR anyway); a label per stop (a
  label carries no reason).
- **An issue run's stop is said on the issue (#1383).** When the reconcile ends a run at
  `factory:failed`, the App's comment quotes the run's stop reason, since the plan comment is only
  edited, which notifies nobody. `factory-label.sh` reads the issue's comments as it writes that
  one, and `factory-stop-reason.mjs` takes the `Report` block's stop line, or triage's question. It
  reads only a trusted author's comment, written since the run's claim, and says so when it finds
  none. Pattern: a tolerant reader over the comments the run already writes. Alternatives
  considered: `finish.sh stop` posting a comment of its own (a second comment for each stop, beside
  the App's); the gather reading the comments (a read on every sweep, for text only a failed move
  needs).
- The sweep appends stops, caps, timeouts and failures to the Retro inbox (#55), and flags a class
  seen twice (`AGENTS.md`, "A mistake that happens twice").
- The factory never edits its own command, rules, routes, hooks or personas during a run. A
  `PreToolUse` hook holds it (#707): `.claude/hooks/factory-self-edit-guard.sh`, on only when
  `FACTORY_RUN=1` (silent in every other session, as under `factory.yml` until #715). The protected
  paths, in the repo and in any worktree of it: `.claude/commands/factory.md`,
  `.claude/commands/factory/**`, `scripts/factory/**`, any `factory-route.mjs`, what the run's code
  loads from `.github/scripts/` (`diff.mjs`, the route CLI's import, and `factory-review.mjs`,
  `review-merge.sh`'s parser, and `stack-base-guard.mjs`, the stack reader of `finish.sh` and
  `revise-findings.sh`; a test walks the import graph and fails on a module the list misses; #771),
  the vendored `.claude/commands/plan.md` and `build.md`, `.claude/hooks/**`, `.claude/agents/**`,
  `.claude/settings.json`, `.claude/settings.local.json`, the rules a run reads (#829:
  `.github/factory-prompt.md`, which `/factory` reads as rules, and what `/factory` and it name as
  rules, `.github/pull_request_template.md`, `.github/CODEOWNERS` and this ADR; the skills the run
  invokes, those `/factory`, `factory-prompt.md`, `/plan` and `/build` name and those they name in
  turn, under `.claude/skills/<name>/` and `.agents/skills/<name>/`, and the checklists they share
  in `.agents/references/`; a test walks the names and fails on a file or skill that is neither
  protected nor listed as left writable), and a folder that holds any of them (`.github` and
  `.github/scripts` too, which hold `factory-route.mjs`; #748; `docs`, `docs/adr`, `.claude/skills`,
  `.agents` and `.agents/skills`; #829). Left writable: `AGENTS.md`, `CONSTRAINTS.md`, `REVIEW.md`
  and `docs/agents/code-style.md`, the lane rules a run's issue may change (a retro's new standard),
  which code-owner review holds for the admin; the files a run's work changes (`package.json`,
  `pnpm-lock.yaml`, `pnpm-workspace.yaml`, `.fallowrc.jsonc`); `scripts/open-pr.sh` and
  `scripts/stack.sh`, code `finish.sh` runs, not rules; and the skills no run names (Impeccable's
  scripts write next to it). It refuses exactly (the hook's header is the full list):
  1. the file tools on a protected path, after symlinks and `..`;
  2. a Bash command whose text names `.claude/hooks`, `.claude/settings`, `.claude/agents`,
     `.claude/commands/factory`, `scripts/factory` (but not in `.github/scripts/factory-sweep.mjs`
     and its siblings), `factory-route.mjs`, one of the files #771 added above or a rule file #829
     added anywhere, unless every simple command in it is a pure read (`cat`, `head`, `tail`,
     `grep`, `ls`, `wc`, `diff`, `less` with no options, `rg` without `--pre`,
     `git diff|log|show|status|blame` without `-c`, `--output`, `--ext-diff`, `--textconv` or
     `--exec-path`, or a `scripts/factory/` script run by its path; none through `env`, since
     `GIT_PAGER`, `LESSOPEN` and the like run commands), and outright when such a command holds
     `$( … )`, backticks, `<( … )`, or an assignment or `env` in any statement as the lexer reads
     it, keywords such as `then` included (#742 review: interpreters, `dd`, `awk`, `find -delete`,
     `rsync`, `tar -C`, `curl -o`, `git checkout`/`restore`, `eval`, `| bash` and the like); and any
     command with a `$'…'` string holding a character escape (`\x68`, `\150`), which spells a path
     the text doesn't show (the shared lexer reads `$'…'` with its `\'` escape, for both hooks);
     except exactly `node .github/scripts/factory-route.mjs route …` or `… done <step>`, plain
     words, from the top of a work tree of the repo, so a run records its steps (#766);
  3. a shell write as the shared `lib/shell-writes.sh` finds it (as `block-coordinator-work.sh`
     does) whose target resolves to a protected path, including a target after a `cd` that may not
     have run, a target behind a variable or substitution (`D=.claude; rm $D/hooks/x`) unless it is
     `$TMPDIR` followed by plain path characters with no `..`, when the command's text, quotes
     removed and `$TMPDIR` taken out, holds only plain text (no other `$`, backtick, brace, glob,
     `(`, `~` or `#`), never names `TMPDIR` and runs no builtin that sets variables or runs code by
     name (`eval`, `declare`, `export`, `read`, `printf -v`, `.`, `trap` and the like) (#748; a
     folder outside the repo before a variable isn't enough, since the value can climb out with a
     `..` built from pieces), a brace pattern, a `**` glob, a glob that is or may match one,
     `sed -i` under xargs, a hard link of a protected file (`check_link_source`, an optional
     callback the coordinator guard doesn't define), and a write to any other hard-linked name of
     one.

  It can't see a path built at run time when the command's text never names one (a script written in
  one call and run in the next, such as a file written with the Write tool under `apps/` and then
  run; a variable set in an earlier call, `TMPDIR` included; `TMPDIR` set in the same call by a
  means the text doesn't name; a variable path given to a write the shared detector doesn't see,
  such as `dd of=`, `git rm`, `find -delete`, `rsync` or an interpreter), a link the text doesn't
  name used by a program, git commands that change protected files without naming them (`switch`,
  `merge`, `reset`, `stash pop`, `git checkout <rev> -- .` or `-- .claude`,
  `git restore --source=<rev> .`), git config set in an earlier call that a later read runs, and a
  recursive copy onto an existing hard link. The guard catches slips; it is not the boundary.
  **Code-owner review of the PR is the real boundary**: every change to these paths reaches the
  admin there, whatever a run did. Pattern: a **path denylist guard** over a shared write detector,
  a callback seam (`check_writes` calls each hook's `check_write`), so the coordinator guard and
  this one name only which paths they refuse. Alternatives considered: `permissions.deny` rules in
  `.claude/settings.json` (they apply to every session, not only a factory run, and match a shell
  write only by its command text); a copy of the coordinator hook's write matching (two copies
  drift, `code-style.md`, "Shared logic"); and waiting for ADR-0008's parser (the factory would run
  unguarded until it lands).

- The metric: admin touches per merged factory PR.

## 6. Identity: amends ADR-0002 (#705, "Runtime and trigger", the Identity item; untagged)

ADR-0002 (area 2, "The factory's identity", decided 8 Nov in #37) gave the factory its own App,
`sunny-factory`, running from Actions, so that GitHub sees a factory PR as someone else's, with a
read-only `GITHUB_TOKEN` and a publish job on a runner that never ran the model. **Amended:**

- **The PR opens as `sunny-factory[bot]`** through `scripts/open-pr.sh` → `open-pr.yml`, as every
  lane's does since #336 and as the Billetto factory's `factory-open-pr.yml` does. The admin stays a
  reviewer of the PR, not its author, so code-owner review and `review:admin` work unchanged.
- **Commits and pushes are the admin's account,** as a cloud lane's are: a routine acts through the
  admin's connected GitHub identity (what a routine does through it "appears as you", routines
  docs). The commits are no longer `sunny-factory[bot]`'s, so the sweep's provenance test (a factory
  PR is one with at least one commit by the App's bot user) needs a new marker.
- **The factory-PR marker (#710): the commit trailer `Factory-Run: <mode> <N>`**, on a line of its
  own, mode `issue`, `revise` or `conflict` and `N` the issue or PR (for example
  `Factory-Run: issue 605`). `/factory` adds it to every commit it makes, merges included. A factory
  PR is one `sunny-factory[bot]` opened with a factory commit: one carrying the trailer, or, while
  `factory.yml` ran, one its bot user authored and committed (still read after #715, for the PRs
  that workflow left). The sweep keeps its two readings: every commit a factory commit makes the
  factory's own PR (PR runs; a lane's or the admin's fix commit takes it out), and any factory
  commit counts it against the open-PR cap. Why: it rides with each commit whoever pushes it, so it
  reads the same under either runtime; the gather already reads each App PR's commits, so it costs
  no request; and lanes, which open PRs as the App too, never write it. Rejected: the branch's
  `<N>-` prefix with the plan comment (local lanes use `<N>-` branches too, and the comment costs a
  read per PR and is edited by hand); a PR label (anyone with triage can add or drop it, and the
  repo's labels say PRs carry only areas and `review:admin`); a marker in the PR body (lanes edit
  bodies, and it says nothing about which commits a factory run made). The honest limit holds:
  anyone who can push could write the trailer, as anyone with write access could act as the admin.
- **The read-only token GitHub enforced** is replaced by deny rules and hooks: the session holds the
  admin's write access, so `.claude/settings.json`'s deny rules, `block-thread-resolve.sh`, the
  self-edit guard (which holds `tests/acceptance/**` too, section 4) and the Stop hook are what hold
  it. ADR-0002's "The honest limit" now covers the factory too: any session on the admin's account
  is the admin to GitHub, so these are standards plus checks, not a boundary. The boundary that
  remains is GitHub's: rulesets on `main`, code-owner review, `guard / code-owned` and the reviewer
  App.
- **What goes:** `factory.yml`'s hand-off bundle, the dependency broker (#635), the publish job and
  `allowed_bots` (#582), once the routine runs (#715 retired `factory.yml`).

**Alternatives the admin rejected:**

- **A routine on a GitHub label trigger** (the Billetto factory: "Issue: Labeled" with
  `factory:ready`). Each added label starts its own session, so a picking run must stop on `busy`
  and the factory needs a stop script, a second routine for PR labels, a label handshake for draft
  PRs and per-hour event caps. With the sweep as the one dispatcher, one fire is one chosen run.
- **An LLM router** (Warp's "Build a self-improving software factory", whose triage stage has a
  model choose the route). A model can skip a required step on a plausible reading; a table can't,
  and its decisions can be tested on fixtures, as the sweep's are.
- **The Ralph loop** (Huntley: a bash loop feeding the same prompt to fresh contexts until done). It
  has no stop condition but the model's, and no route; Huntley himself: "There's no way in heck
  would I use Ralph in an existing code base". The routine's run is bounded by the caps in section 4
  and ends with a `FACTORY` line that the Stop hook checks.
- **Keep `factory.yml` and fix each seam** (the status quo, #646, #659). Each fix added harness, and
  the next failure came from the next seam. It stays the fallback if checks 1, 2 or 6 fail.

## 7. The Stop-hook check (spike check 7)

`.claude/hooks/factory-stop-check.mjs`, registered under `Stop` in `.claude/settings.json`: when the
last line of the final message that starts with `FACTORY ` starts with `FACTORY ready`, the hook
returns Claude Code's block decision, with the reason, unless the named branch is a `<N>-<slug>`
branch that exists, has commits beyond `origin/main` and the tree is clean, and, in the routine
(`FACTORY_RUN=1`) only for now, every step the route requires for the branch's diff is recorded at
the branch's tip (`factory-route.mjs`, section 3; #708). `factory.yml`'s prompt records no steps, so
its runs keep the first three conditions alone (admin, 29 Nov 2026); `/factory` records them (#707,
#723). In the routine (`FACTORY_RUN=1`) it also refuses a final message with no line starting
`FACTORY ` (#707, admin, 28 Nov 2026: no later step reads the routine's run, so it would sit in
`factory:working` until the 3 h cap), except a `probe <N>` run, whose last line is `PROBE ok <N>`;
`factory.yml` reads a missing line in a later step, so there it stays allowed. A conflict run's
`FACTORY merged: <n>-<slug>` (D12) is refused unless the branch exists, holds `origin/main`, the
tree is clean and origin has the local head, read with `git ls-remote` (a run can set its own
`refs/remotes/origin/<branch>`; an origin it can't read is a refusal); no route steps, since a
conflict run records none (#771, admin, 30 Nov 2026). Claude then carries on with the reason. The
loop has two bounds: the hook refuses at most 3 times per session (a count in a file under the temp
folder, both refusals counted together), then lets the turn end with a warning; and Claude Code's
own cap, "after stop hooks have continued the turn eight times in a row, Claude Code overrides the
next block and ends the turn. The count of consecutive continuations resets each time Claude calls a
tool" ([hooks docs](https://code.claude.com/docs/en/hooks), "Stop input", read 28 Nov 2026), which
alone doesn't bound a run that calls a tool between blocks. It acts only in a factory run:
`GITHUB_ACTIONS=true` with `GITHUB_WORKFLOW=factory` (today's `factory.yml`) or `FACTORY_RUN=1` (the
routine's environment); every other session gets no output. It ships now, whatever the spike
concludes. It needs no change to `factory.yml`, because neither routine-only condition acts there.
Tests: `.claude/hooks/factory-stop-check.test.sh`, on a fixture shaped like run 45928803367.

Alternatives considered: a `prompt` or `agent` Stop hook (a model judging the claim, the LLM-router
problem again, and a cost on every stop); a `PreToolUse` check on `git commit` (it can't see the
claim, and #605's commits did run, on `main`); a check in a later workflow step (what `factory.yml`
already has: it finds the missing branch only after the agent can no longer fix it); bash with `jq`
like the other hooks (Node reads the hook's JSON and the transcript without a parser of our own, as
`deny-prompts-when-remote.mjs` does); and scoping by `CLAUDE_CODE_REMOTE` (lanes set it too).

**Amended by #715 (30 Nov 2026).** The paragraph above records the hook as built beside
`factory.yml`. With that workflow retired, `FACTORY_RUN=1` alone scopes it: the
`GITHUB_WORKFLOW=factory` reading went, and so did the two exceptions made for `factory.yml`, so the
route's steps and the refusal of a message with no `FACTORY` line hold for every factory run.
Pattern: a **postcondition guard** on the turn's end, checked against the observed git state rather
than the agent's account of it.

## 8. The factory's rules (#780)

The routine's rules were written twice: eligibility in the gate and in `factory-sweep.mjs`, the
`Factory-Run` trailer in `factory-sweep-gather.sh` (`issue|revise|conflict`) and in
`scripts/factory/finish.sh` (`issue` only), and the four `factory:*` labels in 13 files, with no
test that the copies agree (admin's grill, 29 Nov 2026). `.github/scripts/factory-rules.mjs` owns
them: pure, with no I/O outside an `isMain` CLI (`labels` and `trailer`, as `factory-route.mjs`
does), it exports `FACTORY_LABELS` in order, `refusal()`, `compareIssues()`, `classifyCommits()` and
the trailer grammar (`TRAILER_MODES`, `readTrailer()`). Since part 2 (#781) the sweep and
`factory-label.sh` take them; the sweep keeps the D7 caps, timers and `FACTORY_MAX_OPEN_PRS`. The
gather only reads: it writes every page of each `sunny-factory[bot]` PR's commits to
`commits/<n>.json`, and the sweep's `markPulls()` classifies them. `finish.test.sh` checks the
commits `finish.sh` makes against the module's grammar through its `trailer` CLI.

Pattern: a **policy module**, one pure source for the rules, with **contract tests** guarding the
copies it can't own (`.github/scripts/tests/factory-rules.test.mjs`): one reads every mode
`finish.sh`'s trailer check accepts and fails unless the module's grammar accepts each, so revise or
conflict mode fails it until both sides agree; one fails on any `factory:<x>` literal the module
doesn't know across `.github/`, `scripts/`, `.claude/` and `docs/agents/triage-labels.md`, and
unless the module's set equals that file's factory label table, in order.

Alternatives rejected:

- **Q1, the whole factory, `factory.yml` included.** `factory-gate.sh` was called only by
  `factory.yml`, which #715 deleted; moving it in would rewrite code about to go. Both stay out of
  the module and out of the label test.
- **Q2, `finish.sh` calling the module.** `finish.sh` is under the self-edit guard (section 5), so a
  module it called would need the guard too (#771), and a factory run could no longer change its own
  rules. It keeps its own check, and the contract test holds it to the module's grammar (a
  superset).
- **Q3, every file reading its labels from the module.** Thirteen files, workflows and docs among
  them, would gain a call or a build step for four stable strings. Only `factory-label.sh` and
  `factory-sweep.mjs` take them; the rest keep literals, held by the repo-wide test.
- **Q4, the caps and timers in the module too.** They are the sweep's tuning (D7), not rules an
  issue or a commit is judged by, and the env override belongs to the sweep's workflow.
- **Q5, classifying in the gather (jq), page by page.** That is the copy that already drifted, and
  it judges each page alone; the gather becomes a plain reader of every page and the sweep
  classifies them in one list, so a lane commit on page 2 makes a PR `mixed`, not `own`.

## 9. Stacks (#1113)

A run over the split size used to stop and leave its branch for an attended split (#783). That
happened on at least 14 issues by 22 Dec 2026, though most of those runs had already made one commit
for each planned part. The run now opens the stack itself (admin, 22 Dec 2026):

- **The same run cuts, checks and opens it.** The top part is the run's branch, `<N>-<slug>`, so the
  `FACTORY ready` line, the Stop hook and the sweep's `<N>-` reading hold unchanged; the parts below
  are `<N>-<slug>-p1`, `-p2` and so on. `finish.sh stack` refuses before anything is pushed unless
  each part is built on the one below, is under the cap and has its own route's steps recorded at
  its own tip (`factory-route.mjs missing`), and then `scripts/stack.sh open` does the rest.
- **`finish.sh` holds the lower parts' steps, not the Stop hook.** CI runs typecheck, lint and test
  on the top part only (ADR-0002, area 2, "Stacks"), so this is where a part that can't pass alone
  is caught, and it has to be before the push. The hook still checks the whole diff at the top.
- **A stack is one PR to the sweep:** once against the open-PR cap, by the issue number in its
  branches, and one revise run for the findings of all its parts, counted as one round (D7). A run
  that changes one part leaves the heads below it alone, so on a stack a verdict given after the
  last claim starts a run even when the head is older; a lone PR keeps "never twice on one head".
- **A revision goes into the part that breaks** and is carried up with a rebase, then
  `finish.sh revise` pushes through `scripts/stack.sh update`. This is the one exception to "a PR
  run never rewrites history": a stack stays linear, since GitHub's restack stops on a merge commit
  (#315), and each push carries a lease on the head the run fetched.
- **Still a stop:** a part over the cap or one that can't pass alone, with the reason on the issue
  (section 5). A stack with a part that a lane or the admin pushed to gets no run.
- **A stack in conflict with `main` is found and fixed by itself (22 Dec 2026).** GitHub's
  `mergeable` compares a part with the one below, so it misses a conflict above the lowest part. The
  sweep's gather therefore moves each part's own change onto `main` in turn with `git merge-tree`,
  in a bare repo with no checkout (`stack-conflicts.mjs`), and the first part that doesn't apply is
  the one that caused it. The sweep reads every open stack on each wake, a push to `main` included.
  - _A factory stack_ gets one `conflict` run. It rebases the whole stack onto `main`, resolving in
    the part where the rebase stops, and `finish.sh conflict` pushes through
    `scripts/stack.sh update`. A part sent back gets the revise run instead, which resolves the
    conflict first (D12). A run claimed after every part's head holds the next one, so a stack whose
    run failed isn't tried again until a part moves; the run's stop is on its PR.
  - _Any other stack_ gets one comment, on the part that caused it, with the files and the commands.
    The same part, head and files never get a second one. It comes from the factory's App in a job
    of its own, with `pull-requests: write` alone. With the kill switch off the sweep reads nothing,
    so it posts nothing either.

Pattern: the **facade** `finish.sh` already is, over `scripts/stack.sh`, with the checks as
**preconditions** on the push. Alternatives considered: a `/factory stack <N>` mode fired by a later
sweep (#1113's first idea; another claim, dispatch and fresh checkout for work the run has in front
of it); reading each PR's stack from GitHub in the sweep's gather (another read a sweep, for what
the branch names say; since the conflict check the gather does read the stacks, for that alone); one
revise run for each part (each moves the parts above, so their reviews start over, and four parts
would spend the two rounds at once); one PR over the cap under `review:admin` (the review the cap
exists to prevent); and stopping, as before. For conflicts: rebasing every stack each time `main`
moves (each rebase starts CI and the review over, and most stacks merge while behind); `mergeable`
on each part (blind above the lowest one); a workflow of its own for the comments (a second reader
of the same stacks, with its own triggers); and a run that fixes lanes' stacks too (it would rewrite
branches a session may have checked out).

## Consequences

- The factory runs where lanes run, so a fix to a lane's tooling reaches it, and the seams that
  `factory.yml` built (hand-off, broker, publish, actor check) left with it in #715.
- Factory commits are the admin's, so "what the factory did" is read from the plan comment's
  `Report` and the PR's opener, no longer from commit authors.
- The sweep holds a fire token that can start runs on the admin's subscription: it sits in an
  environment only `main` may use, and the routine accepts only `<mode> <N>`.
- Runs draw down the admin's Claude Code subscription, as lanes do; the routine's hourly limits (30
  fires per routine) are far above one run at a time.
- Until checks 1, 2 and 6 ran, this ADR stayed proposed: `factory.yml` didn't change, and the one
  thing that shipped was the Stop hook in `.claude/`. They passed on 28 and 29 Nov 2026 (#719,
  `docs/spikes/factory-routine/findings.md`), so the routine runtime was adopted and this ADR
  accepted; `factory.yml` retired in #715.
