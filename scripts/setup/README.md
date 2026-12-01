# Setup scripts

Scripts the admin runs by hand; each header says what it does. Runbooks of several commands:

## #106: the factory's kill switch

`scripts/setup/factory-switch.sh`, on your own machine: it sets the repo variable `FACTORY_ENABLED`
to `false` (after asking) and reads it back. Re-running it is safe.

Flipping the switch later: ADR-0002, area 2, "The kill switch, built (#106)".

## #103, #454: the Claude seat token

`scripts/setup/ci-claude.sh`, on your own machine: it stores a `claude setup-token` from your
employer seat as `CLAUDE_CODE_OAUTH_TOKEN` in the environment `claude-seat`, and only there (#454).
`review.yml`'s `review` job, the one job that runs Claude (the factory's runs are a routine since
#715), enters `claude-seat`; `factory` and `review` hold the Apps' keys and never the seat token
(ADR-0002, area 2, "Which environment holds which secret"). The wizard stops before asking for the
token unless `claude-seat` exists and admits `main` alone. You paste the token at a hidden prompt
and it goes straight to `gh secret set` on stdin. The wizard then adds the pinned
`claude-code-action` to "Allowed actions" (after asking), and lists the secrets of `claude-seat`,
`factory` and `review` by name only. While `factory` or `review` still holds
`CLAUDE_CODE_OAUTH_TOKEN`, it warns and prints the `gh secret delete` command, which prints nothing
secret; it never deletes anything itself. Re-running is safe.

## #336: lanes open PRs as sunny-factory

`scripts/setup/factory.sh`, on your own machine, before merging #336's PR: it checks that #101's
environment `factory` may be used by `main` alone (and says how to remove any other rule), keeps its
sunny-factory key unless you replace it (a new key goes from the `.pem` through stdin, then the file
is deleted), sets or confirms the client ID, and checks the App's installation. It reads each result
back and stops at the first failed check; re-running is safe. The throwaway test's steps are in
#336's PR, "For the admin".

## #68: the reviewer App's tests (a)-(f)

ADR-0002, admin checklist step 12. `ci-check.sh` opens throwaway PRs onto `main`, the real review
workflow reviews them, and `results 68` reads the outcome. Run from your own clone, outside the
sandbox (`git worktree add` and `git push`). Every PR it opens is a throwaway: titled
`THROWAWAY #68 (x):`, "Never merge" in the body. (a) and (c) also carry your open "Hold" thread,
which keeps them from merging once auto-merge is on; leave it open. `allow_auto_merge` stays off
until (a) has shown `APPROVED` (#68 asks for that first); then one fresh approval covers (b) and
(d).

Before you start: the `post-review.sh` change that turns on auto-merge is merged to `main`; the
review runs from `main`'s copy (`pull_request_target`). So is
`.github/workflows/check-68-factory-resolve.yml`, which step 5 dispatches. `main`'s ruleset has 1
required approval, stale-review dismissal and thread resolution (on since 12 Nov); `start 68` checks
them.

<!-- prettier-ignore -->
| # | Command or step | By hand? | Wait | Tests |
|---|---|---|---|---|
| 1 | `scripts/setup/ci-check.sh start 68`, with `allow_auto_merge` off: (a)'s review logs `auto_merge=refused` | | 2-3 min a review | (a), (c), (e1), (f) |
| 2 | `scripts/setup/ci-check.sh results 68`: (a) must read `APPROVED` | | | read them |
| 3 | `gh api -X PATCH repos/sssoto17/sunny-pastures --silent -F allow_auto_merge=true` | yes | | (b) needs it |
| 4 | `scripts/setup/ci-check.sh push 68 a > .scratch/68-push-a.md`; it refuses unless 3 is done and (a) is approved | | 2-3 min | (b), (d) |
| 5 | `scripts/setup/ci-check.sh resolve 68` (once (e1) reads pass) | | up to 20 min, usually 3-5 | (e2) |
| 6 | Resolve (e)'s `escalated:` thread in the PR's UI | yes | | |
| 7 | `scripts/setup/ci-check.sh push 68 e` | | 2-3 min | (e3) |
| 8 | `scripts/setup/ci-check.sh results 68 > .scratch/68-results.md`, add step 4's line, then `gh api repos/sssoto17/sunny-pastures/issues/68/comments --silent -F body=@.scratch/68-results.md` | | | all |
| 9 | `scripts/setup/ci-check.sh cleanup 68` | | | closes the PRs unmerged |
| 10 | `gh api -X PATCH repos/sssoto17/sunny-pastures --silent -F allow_auto_merge=false`, unless Q16 holds | yes | | |

- **While auto-merge is on (steps 3-10),** every real PR the App approves gets auto-merge too, and
  merges once its checks are green. Keep the window short, and open no other PRs during it.
- **Follow the reviews** with `gh run list --repo sssoto17/sunny-pastures --workflow review.yml`. A
  row reads "not yet run" until its review has landed.
- **Step 5** dispatches `check-68-factory-resolve.yml` on `main` (`gh workflow run`, which needs
  `actions: write`: your account has it, a lane's token doesn't). The `factory` environment admits
  `main` only (#336), so the workflow can't run from a throwaway branch. As `sunny-factory`, the run
  resolves the thread, pushes one commit to (e), and waits for the reviewer: it fails unless the
  reviewer reopened the thread. `results 68` reads the newest dispatch.
- **Step 6 before step 7:** (e3) passes when the thread is resolved by you and the App has reviewed
  the newest head. Resolve first, then push; a thread open again after step 7 is a fail.
- **"Not exercised" is never a pass.** Your account opened (e) and (f), so you can't approve them,
  and since #322 the App approves an escalated PR your account opened when it finds it clean: the
  open escalation thread alone holds the merge, which (e4) reads (`APPROVED`, `BLOCKED`, thread
  open). Before #566, though, the `review:admin` the App adds when it escalates held its approval on
  (e) and (f), so (e4) and (f) read "not exercised"; since #495 (built in #566) it no longer does.
  (e1) passed before #566, while the label held the approval; since #495 (built in #566) the App
  approves (e) too, so a run now reads (e1) as a fail. (f)'s code-owner hold rests on the ruleset's
  `require_code_owner_review` (`gh api repos/sssoto17/sunny-pastures/rules/branches/main`: `true`).
- **To run one test again,** fix the cause, then `cleanup 68` and start over from step 1. For step 5
  alone, run it again: `results 68` reads the newest dispatch only.
- **Afterwards,** once the results comment is on #68, remove
  `.github/workflows/check-68-factory-resolve.yml` from `main` in a PR of its own (code-owned).
