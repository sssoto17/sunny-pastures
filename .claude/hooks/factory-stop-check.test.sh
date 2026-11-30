#!/usr/bin/env bash
# Tests for factory-stop-check.mjs, through its hook interface: Stop JSON on stdin, the factory's
# environment, a fixture repo as the working directory; on stdout either the block decision or
# nothing (#705, check 7). The first fixture is run 45928803367 (#605, 27 Nov): the chained
# `git switch -c 605-…; git commit` was denied by the Fallow gate, so the branch was never made and
# the commits landed on main, yet the turn ended `FACTORY ready: 605-chicken-pen-feed-eggs`.
# Run: bash .claude/hooks/factory-stop-check.test.sh
set -uo pipefail

hook="$(cd "$(dirname "$0")" && pwd)/factory-stop-check.mjs"
route="$(cd "$(dirname "$0")/../.." && pwd)/.github/scripts/factory-route.mjs" # #708
pass=0
fail=0
# Set in cloud sessions and Actions; each case sets its own.
unset CLAUDE_CODE_REMOTE GITHUB_ACTIONS GITHUB_WORKFLOW FACTORY_RUN
work=$(mktemp -d "${TMPDIR:-/tmp}/factory-stop-check.XXXXXX")
trap 'rm -rf "$work"' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1

BRANCH=605-chicken-pen-feed-eggs
mkdir "$work/plain" # a folder that isn't a git work tree
FACTORY_ENV=(GITHUB_ACTIONS=true GITHUB_WORKFLOW=factory) # today's factory.yml
ROUTINE_ENV=(CLAUDE_CODE_REMOTE=true FACTORY_RUN=1)       # the routine's environment (#705)

# A clone whose main matches origin/main, with one commit on it. Prints the clone's path.
fixture() { # name
  local d=$work/$1
  git init -q --bare -b main "$d.git"
  git clone -q "$d.git" "$d" 2>/dev/null
  git -C "$d" commit -q --allow-empty -m init
  git -C "$d" push -q origin main 2>/dev/null
  printf '%s' "$d"
}

# Records steps done at HEAD through factory-route.mjs, as the run does (#708).
done_steps() { # repo step...
  local d=$1 s
  shift
  for s in "$@"; do (cd "$d" && node "$route" done "$s" >/dev/null); done
}

commit_file() { # repo file
  printf 'x\n' >"$1/$2"
  git -C "$1" add "$2"
  git -C "$1" commit -q -m "feat(web): $2 (#605)"
}

# Each input gets its own session id, so the hook's per-session refusal count starts at 0, unless
# a case passes one (the loop bound's cases).
stop_input() { # cwd message [transcript] [session]
  jq -cn --arg cwd "$1" --arg msg "$2" --arg tr "${3:-}" --arg sid "${4:-t$RANDOM$RANDOM}" \
    '{session_id: $sid, transcript_path: $tr, cwd: $cwd, permission_mode: "default",
      hook_event_name: "Stop", stop_hook_active: false}
     + (if $msg == "" then {} else {last_assistant_message: $msg} end)'
}

run_hook() { # dir stdin env-assignments... -> sets code, out
  local dir=$1 input=$2
  shift 2
  out=$(cd "$dir" && env TMPDIR="$work/state" "$@" timeout 10 node "$hook" <<<"$input" 2>/dev/null)
  code=$?
}

record() { # name ok
  if [[ $2 == ok ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n  exit: %s\n  stdout: %s\n' "$1" "$code" "$out"
  fi
}

blocks() { # name dir stdin pattern env-assignments...: blocks with a reason matching pattern
  local name=$1 dir=$2 input=$3 pattern=$4
  shift 4
  run_hook "$dir" "$input" "$@"
  local ok
  ok=$(jq -r --arg p "$pattern" '.decision == "block" and (.reason | test($p))' <<<"$out" 2>/dev/null)
  [[ $code -eq 0 && $ok == true ]] && record "$name" ok || record "$name" no
}

silent() { # name dir stdin env-assignments...
  local name=$1 dir=$2 input=$3
  shift 3
  run_hook "$dir" "$input" "$@"
  [[ $code -eq 0 && -z $out ]] && record "$name" ok || record "$name" no
}

READY="The hand-off files (\`branch\`, \`pr-body.md\`, \`labels\`) are in \`../factory-out\`.

FACTORY ready: $BRANCH"

# --- the #605 fixture: the branch was never made, two commits landed on main --------------------
r605=$(fixture r605)
commit_file "$r605" pens.tsx
commit_file "$r605" plots.tsx
# The transcript holds the denied chained command, as the run's TURNS lines show it. The hook
# decides on the git state alone; the transcript is read only for the final message.
tr605=$work/r605.jsonl
jq -cn --arg b "$BRANCH" '{type: "assistant", message: {role: "assistant", content: [{type: "tool_use",
  id: "toolu_1", name: "Bash", input: {command: ("pnpm boundaries; git switch -c " + $b + "; git commit -qm \"feat(web): chicken pen (#605)\"")}}]}}' >"$tr605"
jq -cn '{type: "user", message: {role: "user", content: [{type: "tool_result", tool_use_id: "toolu_1", is_error: true,
  content: "PreToolUse:Bash hook error: fallow-gate: verdict fail, 1 finding(s) caused the block"}]}}' >>"$tr605"
jq -cn --arg m "$READY" '{type: "assistant", message: {role: "assistant", content: [{type: "text", text: $m}]}}' >>"$tr605"

blocks '#605: missing branch, in factory.yml' "$r605" "$(stop_input "$r605" "$READY" "$tr605")" \
  "branch $BRANCH doesn't exist" "${FACTORY_ENV[@]}"
blocks '#605: the reason names where the commits went' "$r605" "$(stop_input "$r605" "$READY" "$tr605")" \
  'HEAD is main, 2 commits past origin/main' "${FACTORY_ENV[@]}"
blocks '#605: the reason offers the stop line' "$r605" "$(stop_input "$r605" "$READY" "$tr605")" \
  'FACTORY stopped: <reason>' "${FACTORY_ENV[@]}"
blocks '#605: in the routine' "$r605" "$(stop_input "$r605" "$READY" "$tr605")" \
  "branch $BRANCH doesn't exist" "${ROUTINE_ENV[@]}"
blocks '#605: final message read from the transcript when the input lacks it' "$r605" \
  "$(stop_input "$r605" "" "$tr605")" "branch $BRANCH doesn't exist" "${FACTORY_ENV[@]}"

# --- the loop bound: 3 refusals per session, then the turn may end, with a warning ---------------
loop_input=$(stop_input "$r605" "$READY" "" loop1)
for i in 1 2 3; do
  blocks "#605: refusal $i of 3 in one session" "$r605" "$loop_input" "branch $BRANCH doesn't exist" "${FACTORY_ENV[@]}"
done
run_hook "$r605" "$loop_input" "${FACTORY_ENV[@]}"
ok4=$(jq -r 'has("decision") | not' <<<"$out" 2>/dev/null)
warn4=$(jq -r '.systemMessage | test("refused this FACTORY ready 3 times") and test("doesn.t exist")' <<<"$out" 2>/dev/null)
[[ $code -eq 0 && $ok4 == true && $warn4 == true ]] && record '#605: the 4th claim ends the turn with a warning' ok ||
  record '#605: the 4th claim ends the turn with a warning' no
blocks '#605: another session starts its own count' "$r605" "$(stop_input "$r605" "$READY" "" loop2)" \
  "branch $BRANCH doesn't exist" "${FACTORY_ENV[@]}"
blocks '#605: a session id it cannot use as a file name still refuses' "$r605" \
  "$(stop_input "$r605" "$READY" "" '../x')" "branch $BRANCH doesn't exist" "${FACTORY_ENV[@]}"

# --- the passing case: the branch exists, has commits past origin/main, the tree is clean -------
ok=$(fixture ok)
git -C "$ok" switch -q -c "$BRANCH"
commit_file "$ok" pens.tsx
done_steps "$ok" check:fast test:related
silent 'branch with commits, clean tree' "$ok" "$(stop_input "$ok" "$READY")" "${FACTORY_ENV[@]}"
silent 'same, in the routine' "$ok" "$(stop_input "$ok" "$READY")" "${ROUTINE_ENV[@]}"
git -C "$ok" switch -q main
silent 'same, with HEAD back on main' "$ok" "$(stop_input "$ok" "$READY")" "${FACTORY_ENV[@]}"

# --- each failing condition on its own -----------------------------------------------------------
empty=$(fixture empty)
git -C "$empty" branch "$BRANCH"
blocks 'branch with no commits past origin/main' "$empty" "$(stop_input "$empty" "$READY")" \
  "branch $BRANCH has no commits beyond origin/main" "${FACTORY_ENV[@]}"

dirty=$(fixture dirty)
git -C "$dirty" switch -q -c "$BRANCH"
commit_file "$dirty" pens.tsx
printf 'y\n' >>"$dirty/pens.tsx"
printf 'z\n' >"$dirty/untracked.ts"
blocks 'uncommitted and untracked changes' "$dirty" "$(stop_input "$dirty" "$READY")" \
  'the tree is not clean: 2 paths.*pens.tsx' "${FACTORY_ENV[@]}"

noorigin=$(fixture noorigin)
git -C "$noorigin" switch -q -c "$BRANCH"
commit_file "$noorigin" pens.tsx
git -C "$noorigin" update-ref -d refs/remotes/origin/main
blocks 'no origin/main to compare with' "$noorigin" "$(stop_input "$noorigin" "$READY")" \
  'origin/main is missing' "${FACTORY_ENV[@]}"

blocks 'FACTORY ready with no branch name' "$ok" "$(stop_input "$ok" 'FACTORY ready')" \
  'names no branch' "${FACTORY_ENV[@]}"
blocks 'a branch name git would refuse' "$ok" "$(stop_input "$ok" 'FACTORY ready: a..b')" \
  'names no branch' "${FACTORY_ENV[@]}"
blocks 'main named as the branch, though it holds the commits (#605)' "$r605" "$(stop_input "$r605" 'FACTORY ready: main')" \
  'names no branch' "${FACTORY_ENV[@]}"
blocks 'a branch name without the issue number' "$ok" "$(stop_input "$ok" 'FACTORY ready: chicken-pen')" \
  'names no branch' "${FACTORY_ENV[@]}"
blocks 'a branch name that looks like an option' "$ok" "$(stop_input "$ok" 'FACTORY ready: --all')" \
  'names no branch' "${FACTORY_ENV[@]}"
blocks 'the last FACTORY line counts, as factory.yml reads it' "$r605" \
  "$(stop_input "$r605" "FACTORY stopped: earlier draft
FACTORY ready: $BRANCH
Thanks.")" "branch $BRANCH doesn't exist" "${FACTORY_ENV[@]}"

# --- the route (#708): a FACTORY ready whose run skipped a required step is refused --------------
skip=$(fixture skip)
git -C "$skip" switch -q -c "$BRANCH"
commit_file "$skip" pens.tsx
done_steps "$skip" check:fast
blocks 'route: a required step with no record is refused' "$skip" "$(stop_input "$skip" "$READY")" \
  'required step `test:related` of the route has no record' "${ROUTINE_ENV[@]}"
done_steps "$skip" test:related
silent 'route: every required step recorded at the tip' "$skip" "$(stop_input "$skip" "$READY")" "${ROUTINE_ENV[@]}"
mkdir -p "$skip/scripts"
commit_file "$skip" scripts/x.sh
blocks 'route: steps recorded before the last commit no longer count' "$skip" "$(stop_input "$skip" "$READY")" \
  'required step `check:fast` of the route has no record' "${ROUTINE_ENV[@]}"
done_steps "$skip" check:fast test:related
blocks 'route: the branch diff is routed again, so its new rows are required' "$skip" "$(stop_input "$skip" "$READY")" \
  'required step `workflow-lint` of the route' "${ROUTINE_ENV[@]}"
done_steps "$skip" workflow-lint scripts-tests lighthouse
silent 'route: an added step beside the required ones is fine' "$skip" "$(stop_input "$skip" "$READY")" "${ROUTINE_ENV[@]}"
# The routine only (admin, 29 Nov 2026): factory.yml's prompt records no steps, so its runs keep
# the branch, commit and clean-tree checks alone until #707/#723.
norec=$(fixture norec)
git -C "$norec" switch -q -c "$BRANCH"
commit_file "$norec" pens.tsx
silent 'route: a factory.yml run with no record is not refused for steps' "$norec" \
  "$(stop_input "$norec" "$READY")" "${FACTORY_ENV[@]}"
blocks 'route: a FACTORY_RUN=1 run with no record is refused' "$norec" "$(stop_input "$norec" "$READY")" \
  'required step `check:fast` of the route has no record' "${ROUTINE_ENV[@]}"
printf 'y\n' >>"$norec/pens.tsx"
blocks 'route: a factory.yml run keeps the clean-tree check' "$norec" "$(stop_input "$norec" "$READY")" \
  'the tree is not clean' "${FACTORY_ENV[@]}"
silent 'route: outside a factory run, no output' "$r605" "$(stop_input "$skip" "$READY")"

# --- a conflict run's FACTORY merged (#771): the branch exists, is clean and its pushed head is
# the local one; the route's steps aren't checked (D12: a conflict run records none) --------------
MERGED="Merged origin/main into the branch and pushed it.

FACTORY merged: $BRANCH"
mrg=$(fixture mrg)
git -C "$mrg" switch -q -c "$BRANCH"
commit_file "$mrg" pens.tsx
blocks 'merged: a branch never pushed is refused' "$mrg" "$(stop_input "$mrg" "$MERGED")" \
  "branch $BRANCH isn't pushed" "${ROUTINE_ENV[@]}"
# A run can set its own remote-tracking ref; origin is asked (#771 review).
git -C "$mrg" update-ref "refs/remotes/origin/$BRANCH" "refs/heads/$BRANCH"
blocks 'merged: a faked origin/<branch> is refused' "$mrg" "$(stop_input "$mrg" "$MERGED")" \
  "branch $BRANCH isn't pushed" "${ROUTINE_ENV[@]}"
git -C "$mrg" push -q origin "$BRANCH" 2>/dev/null
silent 'merged: pushed, clean, no step records' "$mrg" "$(stop_input "$mrg" "$MERGED")" "${ROUTINE_ENV[@]}"
silent 'merged: same, in factory.yml' "$mrg" "$(stop_input "$mrg" "$MERGED")" "${FACTORY_ENV[@]}"
silent 'merged: same, outside a factory run' "$mrg" "$(stop_input "$mrg" "$MERGED")"
commit_file "$mrg" plots.tsx
blocks 'merged: a commit after the push is refused' "$mrg" "$(stop_input "$mrg" "$MERGED")" \
  "origin's $BRANCH isn't the local one" "${ROUTINE_ENV[@]}"
git -C "$mrg" push -q origin "$BRANCH" 2>/dev/null
printf 'y\n' >>"$mrg/pens.tsx"
blocks 'merged: an unclean tree is refused' "$mrg" "$(stop_input "$mrg" "$MERGED")" \
  'the tree is not clean: 1 path' "${ROUTINE_ENV[@]}"
git -C "$mrg" checkout -q -- pens.tsx
silent 'merged: clean again' "$mrg" "$(stop_input "$mrg" "$MERGED")" "${ROUTINE_ENV[@]}"
blocks 'merged: a branch that does not exist' "$mrg" "$(stop_input "$mrg" 'FACTORY merged: 711-no-such-branch')" \
  "branch 711-no-such-branch doesn't exist" "${ROUTINE_ENV[@]}"
blocks 'merged: no branch name' "$mrg" "$(stop_input "$mrg" 'FACTORY merged: main')" \
  'names no branch' "${ROUTINE_ENV[@]}"
blocks 'merged: the reason names the merged line' "$mrg" "$(stop_input "$mrg" 'FACTORY merged: main')" \
  'FACTORY merged' "${ROUTINE_ENV[@]}"
# main moved on and wasn't merged in, though the branch is pushed.
mrg2=$work/mrg-main
git clone -q "$work/mrg.git" "$mrg2" 2>/dev/null
commit_file "$mrg2" main-only.tsx
git -C "$mrg2" push -q origin main 2>/dev/null
git -C "$mrg" fetch -q origin 2>/dev/null
blocks 'merged: origin/main not merged in is refused' "$mrg" "$(stop_input "$mrg" "$MERGED")" \
  "origin/main isn't merged into $BRANCH" "${ROUTINE_ENV[@]}"
git -C "$mrg" merge -q --no-edit origin/main 2>/dev/null
git -C "$mrg" push -q origin "$BRANCH" 2>/dev/null
silent 'merged: merged in and pushed' "$mrg" "$(stop_input "$mrg" "$MERGED")" "${ROUTINE_ENV[@]}"
silent 'merged: a failing claim outside a factory run, no output' "$mrg" \
  "$(stop_input "$mrg" 'FACTORY merged: 711-no-such-branch')"
# An origin it can't reach: refused (fail closed), not passed.
git -C "$mrg" remote set-url origin "$work/no-such-origin.git"
blocks "merged: origin can't be read" "$mrg" "$(stop_input "$mrg" "$MERGED")" \
  "origin can't be read" "${ROUTINE_ENV[@]}"

# --- not a claim: no output ----------------------------------------------------------------------
silent 'FACTORY stopped' "$r605" "$(stop_input "$r605" 'FACTORY stopped: the Fallow gate refused the commit three times')" "${FACTORY_ENV[@]}"
silent 'FACTORY fixed (fix mode)' "$r605" "$(stop_input "$r605" 'FACTORY fixed: PR #700')" "${FACTORY_ENV[@]}"
silent 'no FACTORY line' "$r605" "$(stop_input "$r605" 'Done.')" "${FACTORY_ENV[@]}"
silent 'an earlier ready overridden by a later stopped' "$r605" \
  "$(stop_input "$r605" "FACTORY ready: $BRANCH
FACTORY stopped: changed my mind")" "${FACTORY_ENV[@]}"
silent 'ready mentioned mid-line, not at a line start' "$r605" \
  "$(stop_input "$r605" "I would write FACTORY ready: $BRANCH here.")" "${FACTORY_ENV[@]}"

# --- /factory's final messages in the routine (#707): the last FACTORY line, after other text --
STOP_Q="Triage found an open decision, posted on the issue with \`blocked:decision\`.

FACTORY stopped: needs decision: Should the trough hold 10 feed or 20?"
silent '/factory: a triage stop ends the turn' "$r605" "$(stop_input "$r605" "$STOP_Q")" "${ROUTINE_ENV[@]}"
silent '/factory: a stop after an earlier ready line' "$r605" "$(stop_input "$r605" "Drafted:
FACTORY ready: $BRANCH
Then the gate refused it.
FACTORY stopped: needs decision: Which?")" "${ROUTINE_ENV[@]}"
blocks '/factory: ready for a branch that does not exist' "$r605" "$(stop_input "$r605" "The cycle is done.
Report written to the plan comment.

FACTORY ready: 707-factory-issue-mode")" "branch 707-factory-issue-mode doesn't exist" "${ROUTINE_ENV[@]}"

# --- no FACTORY line in the routine: refused, with the bound; probe runs excepted (#707) ------
blocks 'routine: no FACTORY line' "$r605" "$(stop_input "$r605" 'Done.')" \
  'no line starting `FACTORY `' "${ROUTINE_ENV[@]}"
blocks 'routine: the reason offers the stop line' "$r605" "$(stop_input "$r605" 'Waiting for CI.')" \
  'FACTORY stopped: <reason>' "${ROUTINE_ENV[@]}"
blocks 'routine: FACTORY mid-line is not a FACTORY line' "$r605" \
  "$(stop_input "$r605" "I would end with FACTORY stopped: x")" 'no line starting' "${ROUTINE_ENV[@]}"
jq -cn '{type: "assistant", message: {role: "assistant", content: [{type: "text", text: "All done."}]}}' >"$work/done.jsonl"
blocks 'routine: no FACTORY line, read from the transcript' "$r605" "$(stop_input "$r605" "" "$work/done.jsonl")" \
  'no line starting' "${ROUTINE_ENV[@]}"
blocks 'routine: no FACTORY line outside a git repo' "$work/plain" "$(stop_input "$work/plain" 'Done.')" \
  'no line starting' "${ROUTINE_ENV[@]}"
noline=$(stop_input "$r605" 'Done.' "" noline1)
for i in 1 2 3; do
  blocks "routine: no FACTORY line, refusal $i of 3" "$r605" "$noline" 'no line starting' "${ROUTINE_ENV[@]}"
done
run_hook "$r605" "$noline" "${ROUTINE_ENV[@]}"
ok4=$(jq -r 'has("decision") | not' <<<"$out" 2>/dev/null)
warn4=$(jq -r '.systemMessage | test("refused this turn with no FACTORY line 3 times")' <<<"$out" 2>/dev/null)
[[ $code -eq 0 && $ok4 == true && $warn4 == true ]] && record 'routine: the 4th turn with no line ends, with a warning' ok ||
  record 'routine: the 4th turn with no line ends, with a warning' no
# Both kinds share one count: no line, a false ready, no line again reach MAX_REFUSALS (3), so the
# next false ready ends the turn. One count per kind would still refuse it (ready at 2 of 3).
mixed_noline=$(stop_input "$r605" 'Done.' "" mixed1)
mixed_ready=$(stop_input "$r605" "$READY" "" mixed1)
blocks 'shared count: refusal 1, no FACTORY line' "$r605" "$mixed_noline" 'no line starting' "${ROUTINE_ENV[@]}"
blocks 'shared count: refusal 2, a false ready' "$r605" "$mixed_ready" "branch $BRANCH doesn't exist" "${ROUTINE_ENV[@]}"
blocks 'shared count: refusal 3, no FACTORY line' "$r605" "$mixed_noline" 'no line starting' "${ROUTINE_ENV[@]}"
run_hook "$r605" "$mixed_ready" "${ROUTINE_ENV[@]}"
ok4=$(jq -r 'has("decision") | not' <<<"$out" 2>/dev/null)
warn4=$(jq -r '.systemMessage | test("refused this FACTORY ready 3 times")' <<<"$out" 2>/dev/null)
[[ $code -eq 0 && $ok4 == true && $warn4 == true ]] && record 'shared count: the 4th refusal of either kind ends the turn' ok ||
  record 'shared count: the 4th refusal of either kind ends the turn' no
silent 'routine: a probe run ending PROBE ok' "$r605" "$(stop_input "$r605" "Probe received.
PROBE ok 705")" "${ROUTINE_ENV[@]}"
silent 'routine: PROBE ok with a trailing blank line' "$r605" "$(stop_input "$r605" "PROBE ok 705
")" "${ROUTINE_ENV[@]}"
blocks 'routine: PROBE ok not on the last line' "$r605" "$(stop_input "$r605" "PROBE ok 705
Anything else?")" 'no line starting' "${ROUTINE_ENV[@]}"
blocks 'routine: PROBE ok without a number' "$r605" "$(stop_input "$r605" 'PROBE ok')" \
  'no line starting' "${ROUTINE_ENV[@]}"
silent 'routine: a message it cannot read (no text, no transcript)' "$r605" "$(stop_input "$r605" "")" "${ROUTINE_ENV[@]}"
silent 'factory.yml: no FACTORY line stays allowed (a later step reads it)' "$r605" \
  "$(stop_input "$r605" 'Done.')" "${FACTORY_ENV[@]}"

# --- outside a factory run: untouched, whatever the message says --------------------------------
silent 'local lane' "$r605" "$(stop_input "$r605" "$READY")"
silent 'cloud lane' "$r605" "$(stop_input "$r605" "$READY")" CLAUDE_CODE_REMOTE=true
silent 'another workflow (review.yml)' "$r605" "$(stop_input "$r605" "$READY")" GITHUB_ACTIONS=true GITHUB_WORKFLOW=review
silent 'a workflow named factory outside Actions' "$r605" "$(stop_input "$r605" "$READY")" GITHUB_WORKFLOW=factory
silent 'FACTORY_RUN other than 1' "$r605" "$(stop_input "$r605" "$READY")" CLAUDE_CODE_REMOTE=true FACTORY_RUN=true
silent 'cloud lane, no FACTORY line' "$r605" "$(stop_input "$r605" 'Done.')" CLAUDE_CODE_REMOTE=true
silent 'local lane, no FACTORY line' "$r605" "$(stop_input "$r605" 'Done.')"
silent 'FACTORY_RUN other than 1, no FACTORY line' "$r605" "$(stop_input "$r605" 'Done.')" CLAUDE_CODE_REMOTE=true FACTORY_RUN=yes

# --- input it can't read, or no repo: no output (fails open, like the other hooks) -------------
silent 'malformed stdin' "$r605" '{"hook_event_name": "Stop", ' "${FACTORY_ENV[@]}"
silent 'empty stdin' "$r605" '' "${FACTORY_ENV[@]}"
silent 'a folder that is not a git work tree' "$work/plain" "$(stop_input "$work/plain" "$READY")" "${FACTORY_ENV[@]}"

echo "factory-stop-check.test.sh: $pass passed, $fail failed"
((fail == 0))
