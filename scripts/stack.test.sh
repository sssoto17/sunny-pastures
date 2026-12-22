#!/usr/bin/env bash
# Tests for stack.sh through its command line: real git against a throwaway bare remote, and a fake
# `gh` on PATH that keeps PRs and stacks as JSON files, shaped as GitHub's REST API returns them.
# It never reaches GitHub. Run: bash scripts/stack.test.sh (needs jq, git 2.38+)
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/stack.sh"
pass=0
fail=0

if ! command -v jq >/dev/null; then
  echo "jq is not installed: install it to run these tests" >&2
  exit 1
fi

work=$(mktemp -d "${TMPDIR:-/tmp}/stack-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
export GIT_CONFIG_GLOBAL=$work/gitconfig GIT_CONFIG_NOSYSTEM=1
git config --global user.name "stack test"
git config --global user.email "stack-test@example.invalid"
git config --global init.defaultBranch main
git config --global advice.detachedHead false

# --- fake gh ----------------------------------------------------------------------------------
# scripts/lib/gh-fake.sh (its header says what it keeps), with the real workflow step behind
# POST dispatches, so a part opens as sunny-factory[bot] and the App links the stack (#336).
cp "$(dirname "$script")/lib/gh-fake.sh" "$work/bin/gh"
chmod +x "$work/bin/gh"
export FAKE_WORKFLOW_SCRIPT OPEN_PR_POLL=0 PR_DRAFT_POLL=0 STACK_WAIT_POLL=0
FAKE_WORKFLOW_SCRIPT="$(cd "$(dirname "$script")/.." && pwd)/.github/scripts/open-pr.sh"
# A git on PATH that records each push's arguments, and in the fake's events (#358) which PRs were
# drafts as it pushed, then runs the real git.
cat >"$work/bin/git" <<EOF
#!/usr/bin/env bash
if [[ \$1 == push ]]; then
  printf '%s\n' "\$*" >>"$work/pushes"
  echo "push drafts=\$(cat "$work"/gh/pulls/*.json 2>/dev/null | jq -rs '[.[] | select(.draft) | .number] | join(",")')" \
    >>"$work/gh/events"
fi
exec "$(command -v git)" "\$@"
EOF
chmod +x "$work/bin/git"

# --- fixtures ---------------------------------------------------------------------------------
# A bare remote with main, and a clone in $repo where the parts are built. Branch names follow the
# lanes' naming, which the workflow step checks: <N>-<slug>.
reset() {
  rm -rf "$work/pushes" "$work/gh" "$work/remote.git" "$work/repo" "$work/bodies"
  mkdir -p "$work/gh/pulls" "$work/gh/stacks" "$work/gh/runs" "$work/bodies"
  echo 400 >"$work/gh/next"
  printf 'review:admin\narea:ci-cd\n' >"$work/gh/labels"
  git init -q --bare "$work/remote.git"
  git init -q "$work/repo"
  repo=$work/repo
  git -C "$repo" remote add origin "$work/remote.git"
  echo base >"$repo/README"
  git -C "$repo" add README
  git -C "$repo" commit -qm "base"
  git -C "$repo" push -q origin main
}
part() { # branch from file [content] -> commits file on a new branch made from <from>
  git -C "$repo" branch -q "$1" "$2"
  git -C "$repo" switch -q "$1"
  echo "${4:-$1}" >"$repo/$3"
  git -C "$repo" add "$3"
  git -C "$repo" commit -qm "$1: $3"
}
body() { # name title -> a body file whose first line is the title
  printf '%s\n\nPart of #264.\n' "$2" >"$work/bodies/$1.md"
  printf '%s' "$work/bodies/$1.md"
}
three_parts() {
  part 7-p1 main a.txt
  part 7-p2 7-p1 b.txt
  part 7-p3 7-p2 c.txt
}
pr_field() { jq -r "$2" "$work/gh/pulls/$1.json"; }
events() { grep -v '^opened ' "$work/gh/events" 2>/dev/null; } # the drafts, pushes and ready marks
drafts() { cat "$work"/gh/pulls/*.json | jq -rs '[.[] | select(.draft) | .number] | join(",")'; }
pr_draft_sends() { # how many dispatches went to the pr-draft workflow
  [[ -f $work/gh/dispatches ]] || { echo 0; return; }
  jq -s '[.[] | select(.event_type == "pr-draft")] | length' "$work/gh/dispatches"
}

run() { # args... -> sets code, out, err, calls
  out=$(cd "$repo" && PATH="$work/bin:$PATH" bash "$script" "$@" 2>"$work/err")
  code=$?
  err=$(cat "$work/err")
  calls=$(cat "$work/gh/calls" 2>/dev/null || true)
}

ok() { pass=$((pass + 1)); }
bad() { # message
  fail=$((fail + 1))
  printf 'FAIL: %s\n  args: %s\n  exit: %s\n  stdout: %s\n  stderr: %s\n' \
    "$1" "${args[*]-}" "$code" "$out" "$err"
}
assert() { # message command...
  if "${@:2}"; then ok; else bad "$1"; fi
}
contains() { [[ $1 == *"$2"* ]]; }
expect_code() { assert "expected exit $1" test "$code" -eq "$1"; }
expect_err() { assert "expected stderr to contain: $1" contains "$err" "$1"; }
expect_out() { assert "expected stdout to contain: $1" contains "$out" "$1"; }
expect_eq() { # message actual expected
  if [[ $2 == "$3" ]]; then ok; else bad "$1: expected '$3', got '$2'"; fi
}
# One run per head (#809): each PR's `pull_request` runs of the draft-gated workflows, read through
# the fake, which starts the runs still queued as GitHub would after the command ends. Prints
# "<pr>:<runs whose gate read draft=false, per workflow>" for each, and "opened-ran" after a PR
# whose `opened` run read draft=false (the draft gate, #460, didn't hold).
gated_runs() { # pr...
  local n sha
  for n in "$@"; do
    sha=$(remote_sha "$(pr_field "$n" .head.ref)")
    PATH="$work/bin:$PATH" gh api "repos/sssoto17/sunny-pastures/actions/runs?head_sha=$sha&event=pull_request" >/dev/null
    cat "$work"/gh/pr_runs/*.json | jq -rs --argjson n "$n" '[.[] | select(.pr == $n)]
      | "\($n):" + ([group_by(.path)[] | map(select(.gate_draft == false)) | length | tostring] | join(","))
        + (if any(.action == "opened" and .gate_draft != true) then " opened-ran" else "" end)'
  done | paste -sd' ' -
}
call_lines() { awk '$0 == "--" { print line; line = ""; next } { line = line (line == "" ? "" : " ") $0 }' <<<"$calls"; }
has_call() { local lines; lines=$(call_lines); grep -qF -- "$1" <<<"$lines"; }
expect_no_call() { if has_call "$1"; then bad "expected no gh call containing: $1"; else ok; fi; }
expect_call() { if has_call "$1"; then ok; else bad "expected a gh call containing: $1"; fi; }
remote_sha() { git -C "$work/remote.git" rev-parse -q --verify "refs/heads/$1" || echo none; }
case_() { args=("$@"); run "$@"; }

# --- usage ------------------------------------------------------------------------------------
reset
case_ --help
expect_code 0
expect_err "usage:"
case_
expect_code 2
expect_err "usage:"
case_ frobnicate
expect_code 2
expect_err "unknown command"

# --- open: creates each PR on the part below, then the native stack ----------------------------
reset
three_parts
case_ open --label review:admin 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')" 7-p3="$(body 7-p3 'feat: three')"
expect_code 0
expect_eq "7-p1 pushed" "$(remote_sha 7-p1)" "$(git -C "$repo" rev-parse 7-p1)"
expect_eq "7-p3 pushed" "$(remote_sha 7-p3)" "$(git -C "$repo" rev-parse 7-p3)"
expect_eq "part 1 on main" "$(pr_field 400 .base.ref)" main
expect_eq "part 2 on part 1" "$(pr_field 401 .base.ref)" 7-p1
expect_eq "part 3 on part 2" "$(pr_field 403 .base.ref)" 7-p2
expect_eq "title from the body file's first line" "$(pr_field 401 .title)" "feat: two"
expect_eq "body without the title line" "$(pr_field 401 .body)" "Part of #264."
expect_eq "stack holds the parts in order" "$(jq -c .prs "$work/gh/stacks/402.json")" "[400,401,403]"
# #1167: GitHub no longer puts `stack` on a PR; the stacks API alone places part 3.
expect_eq "no PR carries the dropped stack field" "$(jq -s 'map(select(has("stack"))) | length' "$work"/gh/pulls/*.json)" 0
expect_eq "part 3 knows its position" "$(PATH="$work/bin:$PATH" node "$(dirname "$script")/../.github/scripts/stack-base-guard.mjs" --stack-of sssoto17/sunny-pastures 403 | jq .position)" 3
expect_call "api -X POST repos/sssoto17/sunny-pastures/issues/403/labels --silent -f labels[]=review:admin"
expect_eq "opened by the App" "$(pr_field 400 .user.login) $(pr_field 403 .user.login)" "sunny-factory[bot] sunny-factory[bot]"
expect_no_call "api -X POST repos/sssoto17/sunny-pastures/stacks/402/add -F pull_requests[]=403 --jq"
expect_eq "the App's parts marked ready through the pr-draft workflow" \
  "$(jq -r 'select(.event_type == "pr-draft") | .client_payload.prs' "$work/gh/dispatches")" "400,401,403"
expect_out "stack #402"
# #358, #809: each part opens as a draft, and the run links parts 2 and 3 but leaves them drafts;
# once the stack exists and the opened runs have finished, pr-draft marks every part ready. A push
# to open is no update.
expect_eq "every part opened as a draft" "$(grep -c 'draft=true' "$work/gh/events")" 3
expect_eq "every part kept a draft, then marked ready after the links" "$(events)" \
  $'push drafts=\nready 400,401,403\nmarked 400 ready\nmarked 401 ready\nmarked 403 ready'
expect_eq "no draft left" "$(drafts)" ""
expect_eq "one run per gated workflow on each head, the opened runs skipped" "$(gated_runs 400 401 403)" \
  "400:1,1,1 401:1,1,1 403:1,1,1"
# the push never forces and never sets an upstream
assert "pushed" test -s "$work/pushes"
assert "no forced push" bash -c "! grep -qE -- ' (-f|--force[^ ]*|\+[^ ]+)( |$)' '$work/pushes'"
assert "no upstream recorded" test -z "$(git -C "$repo" config --get branch.7-p1.remote)"

# open again: reuses the PRs and the stack, creates nothing
case_ open 7-p1="$work/bodies/7-p1.md" 7-p2="$work/bodies/7-p2.md" 7-p3="$work/bodies/7-p3.md"
expect_code 0
expect_eq "no new PR or stack" "$(cat "$work/gh/next")" 404
expect_out "stack #402"

# --- open: labels per part ----------------------------------------------------------------------
labels_on() { # pr -> the labels POSTed on it, in order
  call_lines | grep -F "issues/$1/labels " | grep -oE 'labels\[\]=[^ ]+' | cut -d= -f2 | paste -sd, -
}
reset
three_parts
echo area:tools >>"$work/gh/labels"
case_ open --label area:ci-cd --label 7-p2=review:admin 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 0
expect_eq "part 1 gets the shared label only" "$(labels_on 400)" area:ci-cd
expect_eq "part 2 gets the shared label and its own" "$(labels_on 401)" area:ci-cd,review:admin
# run again: a reused PR gets its own labels only
rm -f "$work/gh/calls"
case_ open --label 7-p1=area:tools 7-p1="$work/bodies/7-p1.md" 7-p2="$work/bodies/7-p2.md"
expect_code 0
expect_eq "reused part 1 gets its label" "$(labels_on 400)" area:tools
expect_eq "reused part 2 gets none" "$(labels_on 401)" ""
case_ add 401 --label 7-p3=review:admin 7-p3="$(body 7-p3 'feat: three')"
expect_code 0
expect_eq "add takes the same form" "$(labels_on 403)" review:admin
# a label for a branch that isn't a part here, or with no name, is refused before anything runs
reset
three_parts
for bad_label in 7-p3=review:admin 7-p1= =review:admin; do
  case_ open --label "$bad_label" 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
  expect_code 2
  expect_err "--label $bad_label"
done
expect_eq "nothing pushed" "$(remote_sha 7-p1)" none

# the opened runs haven't finished when the wait ends: the parts stay drafts, so the ready mark
# can't start a run beside them, and running open again marks them ready with one run each (#809)
reset
three_parts
touch "$work/gh/runs_hold"
STACK_WAIT_TIMEOUT=0 case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 1
expect_err "#400 #401"
expect_err "run the same command again"
expect_eq "both still drafts" "$(drafts)" 400,401
expect_eq "nothing asked of the pr-draft workflow" "$(pr_draft_sends)" 0
rm "$work/gh/runs_hold"
case_ open 7-p1="$work/bodies/7-p1.md" 7-p2="$work/bodies/7-p2.md"
expect_code 0
expect_eq "ready on the second run" "$(drafts)" ""
expect_eq "one run per gated workflow on each head" "$(gated_runs 400 401)" "400:1,1,1 401:1,1,1"

# part 1 built on an older main still opens: GitHub diffs it from the merge base
reset
part 7-p1 main a.txt
part 7-p2 7-p1 b.txt
git -C "$repo" switch -q --detach main
git -C "$repo" commit -q --allow-empty -m "main moves on" && git -C "$repo" push -q origin HEAD:main
case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 0
expect_eq "part 1 on main" "$(pr_field 400 .base.ref)" main

# --- open: refusals change nothing ---------------------------------------------------------------
reset
three_parts
case_ open 7-p1="$(body 7-p1 'feat: one')"
expect_code 2
expect_err "at least 2 parts"
reset
part 7-p1 main a.txt
part 7-p2 main b.txt # not on top of 7-p1: a hand-made chain the stack can't hold
case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 2
expect_err "7-p2 is not built on 7-p1"
expect_eq "nothing pushed" "$(remote_sha 7-p1)" none
expect_eq "no PR" "$(cat "$work/gh/next")" 400
reset
part 7-p1 main a.txt
git -C "$repo" branch -q 7-p2 7-p1 # no commit of its own
case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 2
expect_err "7-p2 has no commits of its own"
reset
three_parts
printf '\n' >"$work/bodies/empty.md"
case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$work/bodies/empty.md"
expect_code 2
expect_err "no title"
# #471: each part's title is a conventional one, checked before anything is pushed or opened
case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'Part of #264.')"
expect_code 2
expect_err "7-p2: the title is the body file's first line, which here is the link \"Part of #264.\""
expect_eq "nothing pushed" "$(remote_sha 7-p1)" none
expect_eq "no PR" "$(cat "$work/gh/next")" 400
case_ open 7-p1="$(body 7-p1 'Closes #264')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 2
expect_err "7-p1: the title is the body file's first line, which here is the link"
case_ open 7-p1="$(body 7-p1 'Add the stack')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 2
expect_err "7-p1: the title \"Add the stack\" doesn't start with a conventional type"
expect_eq "nothing pushed" "$(remote_sha 7-p1)" none
case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$work/bodies/missing.md"
expect_code 2
expect_err "can't read"
case_ open 7-p1="$(body 7-p1 'feat: one')" nosuch="$(body 7-p2 'feat: two')"
expect_code 2
expect_err "no local branch nosuch"
case_ open --base nosuch 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 2
expect_err "no branch nosuch on origin"
# an open PR for a part on another base is a hand-chained PR: refuse rather than stack it
git -C "$repo" push -q origin 7-p1 7-p2
printf '{"number":390,"state":"open","head":{"ref":"7-p2","sha":"x"},"base":{"ref":"main"},"stack":null}' \
  >"$work/gh/pulls/390.json"
case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 2
expect_err "#390 already has 7-p2 on main"
expect_eq "no PR created" "$(cat "$work/gh/next")" 400

# a failed stack call leaves the PRs and says how to retry
reset
three_parts
echo "gh: Forbidden (HTTP 403)" >"$work/gh/fail_POST_repos_sssoto17_sunny-pastures_stacks"
case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 1
expect_err "PRs #400 #401 are open but not stacked"
expect_err "run the same command again"
rm "$work/gh/fail_POST_repos_sssoto17_sunny-pastures_stacks"
case_ open 7-p1="$work/bodies/7-p1.md" 7-p2="$work/bodies/7-p2.md"
expect_code 0
expect_eq "retry stacks the same PRs" "$(jq -c .prs "$work/gh/stacks/402.json")" "[400,401]"

# open-pr.sh fails for part 1 (no run answers): stop there, before part 2 is dispatched
reset
three_parts
touch "$work/gh/no_workflow"
OPEN_PR_TIMEOUT=0 case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
expect_code 1
expect_err "no PR for 7-p1"
expect_eq "one dispatch only" "$(wc -l <"$work/gh/dispatches")" 1
rm "$work/gh/no_workflow"

# the App's token can't link the stack (#336 records whether /stacks takes it): the PRs stay the
# App's, and the lane's own token links the parts the run left out
reset
three_parts
echo "gh: Resource not accessible by integration (HTTP 403)" \
  >"$work/gh/fail_app_POST_repos_sssoto17_sunny-pastures_stacks"
case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')" 7-p3="$(body 7-p3 'feat: three')"
expect_code 0
expect_eq "still the App's PRs" "$(pr_field 402 .user.login)" "sunny-factory[bot]"
expect_eq "linked here, in order" "$(jq -c .prs "$work/gh/stacks/403.json")" "[400,401,402]"
expect_err "as stack #403 with your token"
# the App starts the stack but can't add to it: only the missing part is added here
reset
three_parts
echo "gh: Resource not accessible by integration (HTTP 403)" \
  >"$work/gh/fail_app_POST_repos_sssoto17_sunny-pastures_stacks_402_add"
case_ open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')" 7-p3="$(body 7-p3 'feat: three')"
expect_code 0
expect_eq "completed here" "$(jq -c .prs "$work/gh/stacks/402.json")" "[400,401,403]"

# --- --as-admin (#385): each part opened as the admin, and linked with the lane's token ----------
# The admin's parts are marked ready with the session's own credentials, never by the pr-draft
# workflow, which GitHub refuses on a PR the admin opened (#739). session_graphql: a local session.
reset
three_parts
touch "$work/gh/session_graphql"
OPEN_PR_AS_ADMIN=264 case_ open --as-admin 7-p1="$(body 7-p1 'test: one')" 7-p2="$(body 7-p2 'test: two')"
expect_code 0
expect_eq "opened by the admin" "$(pr_field 400 .user.login) $(pr_field 401 .user.login)" "sssoto17 sssoto17"
expect_eq "linked by stack.sh" "$(jq -c .prs "$work/gh/stacks/402.json")" "[400,401]"
expect_eq "drafts until linked, then ready with the admin's credentials" "$(events)" $'push drafts=\nmarked 400 ready\nmarked 401 ready'
expect_eq "no pr-draft dispatch" "$(pr_draft_sends)" 0
expect_err "pr-draft: #400 #401 ready, with your own credentials"
rm -f "$work/gh/events"
OPEN_PR_AS_ADMIN=264 case_ add 401 --as-admin 7-p3="$(body 7-p3 'test: three')"
expect_code 0
expect_eq "the added part by the admin" "$(pr_field 403 .user.login)" sssoto17
expect_eq "added to the stack" "$(jq -c .prs "$work/gh/stacks/402.json")" "[400,401,403]"
expect_eq "the added part a draft until linked" "$(events)" $'push drafts=\nmarked 403 ready'
expect_eq "still no pr-draft dispatch" "$(pr_draft_sends)" 0
# update moves the admin's parts: drafts and ready marks with the admin's credentials too
git -C "$repo" switch -q 7-p1
echo more >"$repo/a2.txt"
git -C "$repo" add a2.txt
git -C "$repo" commit -qm "7-p1: more"
rm -f "$work/gh/events"
case_ update 400
expect_code 0
expect_eq "update marks the admin's parts itself" "$(events)" \
  $'marked 400 draft\nmarked 401 draft\nmarked 403 draft\npush drafts=400,401,403\nmarked 400 ready\nmarked 401 ready\nmarked 403 ready'
expect_eq "update sends no pr-draft dispatch" "$(pr_draft_sends)" 0
# a session whose GraphQL is refused (the cloud proxy): the message names the command that fixes it
reset
three_parts
OPEN_PR_AS_ADMIN=264 case_ open --as-admin 7-p1="$(body 7-p1 'test: one')" 7-p2="$(body 7-p2 'test: two')"
expect_code 1
expect_err "gh pr ready 400"
expect_err "gh pr ready 401"
expect_err "for a part opened as the admin, run the gh pr ready"
expect_eq "both left drafts" "$(drafts)" 400,401
expect_eq "nothing asked of the pr-draft workflow" "$(pr_draft_sends)" 0
reset
three_parts
case_ open --as-admin 7-p1="$(body 7-p1 'test: one')" 7-p2="$(body 7-p2 'test: two')"
expect_code 2
expect_err "OPEN_PR_AS_ADMIN"
# a part whose open PR the App opened can't be reused as the admin's
reset
three_parts
run open 7-p1="$(body 7-p1 'test: one')" 7-p2="$(body 7-p2 'test: two')"
OPEN_PR_AS_ADMIN=264 case_ open --as-admin 7-p1="$work/bodies/7-p1.md" 7-p2="$work/bodies/7-p2.md"
expect_code 2
expect_err "#400 was opened by sunny-factory[bot]"

# --- add: appends a part on the top open part ----------------------------------------------------
reset
three_parts
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
rm -f "$work/gh/events"
case_ add 401 7-p3="$(body 7-p3 'feat: three')"
expect_code 0
expect_eq "new part on the top part" "$(pr_field 403 .base.ref)" 7-p2
expect_eq "the run links it, then marks it ready" "$(events)" $'push drafts=\nmarked 403 ready'
expect_eq "appended to the stack" "$(jq -c .prs "$work/gh/stacks/402.json")" "[400,401,403]"
reset
three_parts
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
part 7-p4 7-p1 d.txt
case_ add 400 7-p4="$(body 7-p4 'feat: four')"
expect_code 2
expect_err "7-p4 is not built on 7-p2"
case_ add 401 7-p3="$(body 7-p3 'Closes #264')"
expect_code 2
expect_err "7-p3: the title is the body file's first line, which here is the link"
expect_eq "no new part" "$(remote_sha 7-p3)" none
case_ add 999 7-p3="$(body 7-p3 'feat: three')"
expect_code 1
expect_err "#999"
# a hand-chained PR for the new part is refused before anything is pushed
printf '{"number":390,"state":"open","head":{"ref":"7-p3","sha":"x"},"base":{"ref":"main"},"stack":null}' \
  >"$work/gh/pulls/390.json"
case_ add 400 7-p3="$(body 7-p3 'feat: three')"
expect_code 2
expect_err "#390 already has 7-p3 on main"
expect_eq "7-p3 not pushed" "$(remote_sha 7-p3)" none
reset
part 7-p1 main a.txt
git -C "$repo" push -q origin 7-p1
printf '{"number":390,"state":"open","head":{"ref":"7-p1","sha":"x"},"base":{"ref":"main"},"stack":null}' \
  >"$work/gh/pulls/390.json"
part 7-p2 7-p1 b.txt
case_ add 390 7-p2="$(body 7-p2 'feat: two')"
expect_code 2
expect_err "#390 is not in a stack"

# --- auto-merge (#720): a part that gains a part above never keeps auto-merge on -----------------
# An approved PR with auto-merge on would merge alone once a part sits above it, so open and add
# refuse to link it before anything is pushed, and name the fix.
auto_merge_on() { # pr
  jq '.auto_merge = {"merge_method":"squash"}' "$work/gh/pulls/$1.json" >"$work/tmp" &&
    mv "$work/tmp" "$work/gh/pulls/$1.json"
}
plain_pr() { # branch base title -> a PR opened alone, as open-pr.sh opens it
  git -C "$repo" push -q origin "$1"
  (cd "$repo" && PATH="$work/bin:$PATH" bash "$(dirname "$script")/open-pr.sh" --base "$2" "$1" "$(body "$1" "$3")") \
    >/dev/null 2>&1
}
reset
part 7-p1 main a.txt
part 7-p2 7-p1 b.txt
plain_pr 7-p1 main 'feat: one'
auto_merge_on 400
case_ open 7-p1="$work/bodies/7-p1.md" 7-p2="$(body 7-p2 'feat: two')"
expect_code 2
expect_err "#400 (7-p1) has auto-merge on"
expect_err "turn auto-merge off on #400, then run this again"
expect_eq "nothing pushed" "$(remote_sha 7-p2)" none
expect_eq "no PR created" "$(cat "$work/gh/next")" 401
jq '.auto_merge = null' "$work/gh/pulls/400.json" >"$work/tmp" && mv "$work/tmp" "$work/gh/pulls/400.json"
case_ open 7-p1="$work/bodies/7-p1.md" 7-p2="$work/bodies/7-p2.md"
expect_code 0
expect_eq "with auto-merge off, part 1 is reused and stacked" "$(jq -c .prs "$work/gh/stacks/402.json")" "[400,401]"
# the top part has no part above it, so its auto-merge doesn't block running open again
auto_merge_on 401
case_ open 7-p1="$work/bodies/7-p1.md" 7-p2="$work/bodies/7-p2.md"
expect_code 0
# add: the open parts all end below the new one
reset
three_parts
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
auto_merge_on 401
case_ add 401 7-p3="$(body 7-p3 'feat: three')"
expect_code 2
expect_err "#401 (7-p2) has auto-merge on"
expect_eq "the new part not pushed" "$(remote_sha 7-p3)" none
expect_eq "no PR created" "$(cat "$work/gh/next")" 403
jq '.auto_merge = null' "$work/gh/pulls/401.json" >"$work/tmp" && mv "$work/tmp" "$work/gh/pulls/401.json"
auto_merge_on 400
case_ add 401 7-p3="$work/bodies/7-p3.md"
expect_code 2
expect_err "#400 (7-p1) has auto-merge on"

# --- update: an edit to a lower part restacks the parts above it --------------------------------
# GitHub's "Rebase stack" fails on a merge commit that replays empty after a squash (throwaway
# stack #315, 16 Nov), so the stack stays linear: rebase, then push with a lease on each branch.
reset
three_parts
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')" 7-p3="$(body 7-p3 'feat: three')"
git -C "$repo" switch -q 7-p1
echo fix >"$repo/a.txt"
git -C "$repo" commit -qam "7-p1: fix"
git -C "$repo" switch -q 7-p3
rm -f "$work/pushes"
fetched_p2=$(remote_sha 7-p2)
rm -f "$work/gh/events"
case_ update 403
expect_code 0
# #358: the moved parts are drafts while pushed, then ready once GitHub shows the new heads
expect_eq "drafts around the push" "$(events)" \
  $'draft 400,401,403\nmarked 400 draft\nmarked 401 draft\nmarked 403 draft\npush drafts=400,401,403\nready 400,401,403\nmarked 400 ready\nmarked 401 ready\nmarked 403 ready'
expect_eq "no draft left" "$(drafts)" ""
assert "7-p2 is on the new 7-p1" git -C "$repo" merge-base --is-ancestor 7-p1 7-p2
assert "7-p3 is on the new 7-p2" git -C "$repo" merge-base --is-ancestor 7-p2 7-p3
expect_eq "no merge commits" "$(git -C "$repo" rev-list --merges main..7-p3 | wc -l)" 0
expect_eq "7-p2 adds only its own commit" "$(git -C "$repo" rev-list --count 7-p1..7-p2)" 1
expect_eq "7-p3 still checked out, with the fix" "$(git -C "$repo" branch --show-current) $(cat "$repo/a.txt")" "7-p3 fix"
expect_eq "7-p1 pushed" "$(remote_sha 7-p1)" "$(git -C "$repo" rev-parse 7-p1)"
expect_eq "7-p3 pushed" "$(remote_sha 7-p3)" "$(git -C "$repo" rev-parse 7-p3)"
assert "the lease is the fetched head" grep -q -- "--force-with-lease=refs/heads/7-p2:$fetched_p2" "$work/pushes"
assert "never a bare force" bash -c "! grep -qE -- ' (-f|--force)( |$)| \+' '$work/pushes'"
rm -f "$work/gh/events"
case_ update 403
expect_code 0
expect_out "up to date"
expect_eq "nothing pushed, nothing switched" "$(events)" ""
# an edit to part 2 moves parts 2 and 3 only: part 1's head is unchanged, so it stays ready and
# gets no second run
git -C "$repo" switch -q 7-p2
git -C "$repo" commit -q --allow-empty -m "7-p2: more"
rm -f "$work/gh/events"
case_ update 403
expect_code 0
expect_eq "only the moved parts as drafts" "$(events | head -n4)" \
  $'draft 401,403\nmarked 401 draft\nmarked 403 draft\npush drafts=401,403'
# GitHub hasn't shown the new heads before the timeout: fail loudly, the pushed parts stay drafts;
# once it shows them, update again marks them ready without pushing
git -C "$repo" switch -q 7-p1
git -C "$repo" commit -q --allow-empty -m "7-p1: again"
touch "$work/gh/stale_heads"
STACK_WAIT_TIMEOUT=0 case_ update 403
expect_code 1
expect_err "after 0 s GitHub doesn't show the pushed heads of #400 #401 #403"
expect_err "they stay drafts"
expect_err "scripts/pr-draft.sh ready 400 401 403"
expect_eq "pushed" "$(remote_sha 7-p3)" "$(git -C "$repo" rev-parse 7-p3)"
expect_eq "still drafts" "$(drafts)" "400,401,403"
rm "$work/gh/stale_heads" "$work/gh/events"
case_ update 403
expect_code 0
expect_eq "marked ready, nothing pushed" "$(events)" $'ready 400,401,403\nmarked 400 ready\nmarked 401 ready\nmarked 403 ready'
if contains "$out" "(draft)"; then bad "status shows no draft after ready"; else ok; fi
# the wait reads the base too: a part whose base GitHub doesn't show at the new head of the part
# below isn't ready yet (here the base points at a branch the fake can't resolve)
git -C "$repo" switch -q 7-p1
git -C "$repo" commit -q --allow-empty -m "7-p1: base"
jq '.base.ref = "7-p1-old"' "$work/gh/pulls/401.json" >"$work/t" && mv "$work/t" "$work/gh/pulls/401.json"
STACK_WAIT_TIMEOUT=0 case_ update 403
expect_code 1
expect_err "pushed heads of #401"
# a part that already sits on the part below but holds a merge commit (the old merge-upward
# update made them) is rebuilt as one commit with the same tree, so the stack turns linear
reset
part 7-p1 main a.txt
git -C "$repo" switch -q -c 7-p2 7-p1
echo b >"$repo/b.txt" && git -C "$repo" add b.txt
git -C "$repo" commit -q -m "7-p2: b.txt" -m "Why it's here." -m "Co-Authored-By: T <t@example.invalid>"
echo b2 >"$repo/b2.txt" && git -C "$repo" add b2.txt && git -C "$repo" commit -qm "7-p2: b2.txt"
part 7-p3 7-p2 c.txt
git -C "$repo" switch -q 7-p1
echo more >"$repo/a2.txt" && git -C "$repo" add a2.txt && git -C "$repo" commit -qm "7-p1: more"
git -C "$repo" switch -q 7-p2 && git -C "$repo" merge -q --no-edit 7-p1
git -C "$repo" switch -q 7-p3 && git -C "$repo" merge -q --no-edit 7-p2
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')" 7-p3="$(body 7-p3 'feat: three')"
tree_p3=$(git -C "$repo" rev-parse '7-p3^{tree}')
case_ update 403
expect_code 0
expect_eq "now linear" "$(git -C "$repo" rev-list --merges main..7-p3 | wc -l)" 0
expect_eq "7-p3's content unchanged" "$(git -C "$repo" rev-parse '7-p3^{tree}')" "$tree_p3"
expect_eq "7-p2 is one commit on 7-p1" "$(git -C "$repo" rev-list --count 7-p1..7-p2)" 1
expect_eq "its first commit's subject kept" "$(git -C "$repo" log -1 --format=%s 7-p2)" "7-p2: b.txt"
expect_eq "its trailers stay trailers" "$(git -C "$repo" log -1 --format='%(trailers:only,unfold)' 7-p2 | sed '/^$/d')" \
  "Co-Authored-By: T <t@example.invalid>"
assert "the other commits listed" bash -c "git -C '$repo' log -1 --format=%B 7-p2 | grep -q '^- 7-p2: b2.txt$'"
expect_eq "7-p3 pushed" "$(remote_sha 7-p3)" "$(git -C "$repo" rev-parse 7-p3)"
# the rebuild finds the part's first commit without a pipe that closes early: `rev-list | head -n1`
# raced git's per-line writes, so pipefail stopped update with SIGPIPE (exit 141, no message) now
# and then on the case above (#418). A part longer than a pipe's buffer (2000 commits, about 80 KB
# of SHAs) makes that race certain.
reset
part 7-p1 main a.txt
part 7-p2 7-p1 b.txt
for i in $(seq 2000); do
  ((i > 1)) || from="from refs/heads/7-p2^0"$'\n'
  printf 'commit refs/heads/7-p2\ncommitter T <t@example.invalid> %s +0000\ndata <<E\n7-p2: step %s\nE\n%s\n' \
    $((1700000000 + i)) "$i" "${from-}"
  from=""
done | git -C "$repo" fast-import --quiet
git -C "$repo" reset -q --hard 7-p2
git -C "$repo" switch -q 7-p1
echo more >"$repo/a2.txt" && git -C "$repo" add a2.txt && git -C "$repo" commit -qm "7-p1: more"
git -C "$repo" switch -q 7-p2 && git -C "$repo" merge -q --no-edit 7-p1
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
case_ update 401
expect_code 0
expect_eq "a long part: now linear" "$(git -C "$repo" rev-list --merges main..7-p2 | wc -l)" 0
expect_eq "a long part: one commit on 7-p1" "$(git -C "$repo" rev-list --count 7-p1..7-p2)" 1
expect_eq "a long part: its first commit's subject kept" "$(git -C "$repo" log -1 --format=%s 7-p2)" "7-p2: b.txt"
expect_eq "a long part: pushed linear" "$(git -C "$work/remote.git" rev-list --merges main..7-p2 | wc -l)" 0
# a conflict changes nothing: no branch moves, nothing is pushed, no rebase is left open
reset
part 7-p1 main a.txt
part 7-p2 7-p1 a.txt "two"
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
git -C "$repo" switch -q 7-p1
echo "one changed" >"$repo/a.txt"
git -C "$repo" commit -qam "7-p1: change"
before_p1=$(remote_sha 7-p1) before_p2=$(git -C "$repo" rev-parse 7-p2)
case_ update 400
expect_code 2
expect_err "rebasing 7-p2 onto 7-p1 conflicts"
expect_eq "7-p2 unmoved" "$(git -C "$repo" rev-parse 7-p2)" "$before_p2"
expect_eq "nothing pushed" "$(remote_sha 7-p1)" "$before_p1"
expect_eq "back on 7-p1, no rebase open" "$(git -C "$repo" branch --show-current)" 7-p1
# uncommitted work stops it: restacking checks branches out
echo dirty >>"$repo/README"
case_ update 400
expect_code 2
expect_err "uncommitted"
git -C "$repo" checkout -q -- README
# it never force-pushes main, whatever the stack says
jq '.head.ref = "main"' "$work/gh/pulls/400.json" >"$work/t" && mv "$work/t" "$work/gh/pulls/400.json"
case_ update 400
expect_code 2
expect_err "never force-pushes main"

# GitHub's branch moved since this clone last saw it: refuse rather than force-push over it,
# even though the lease (the fetched head) would let the push through
reset
three_parts
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
git -C "$repo" switch -q --detach "$(remote_sha 7-p2)"
echo theirs >"$repo/t.txt" && git -C "$repo" add t.txt && git -C "$repo" commit -qm "7-p2: pushed elsewhere"
git -C "$repo" push -q origin HEAD:7-p2
theirs=$(git -C "$repo" rev-parse HEAD)
git -C "$repo" switch -q 7-p1
git -C "$repo" commit -q --allow-empty -m "7-p1: one more"
case_ update 400
expect_code 2
expect_err "rebase or fast-forward"
expect_eq "their commit kept" "$(remote_sha 7-p2)" "$theirs"
# GitHub's branch holds an evil merge or dropped a commit, which `git cherry` can't see: only a
# head this clone once held may be pushed over.
for change in merge rewrite; do
  reset
  part 7-p1 main a.txt
  part 7-p2 7-p1 b.txt
  echo c >"$repo/c.txt" && git -C "$repo" add c.txt && git -C "$repo" commit -qm "7-p2: c.txt"
  run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
  if [[ $change == merge ]]; then
    git -C "$repo" switch -q -c side main
    echo s >"$repo/s.txt" && git -C "$repo" add s.txt && git -C "$repo" commit -qm "7-p2: s.txt"
    git -C "$repo" switch -q --detach "$(remote_sha 7-p2)"
    git -C "$repo" merge -q --no-ff --no-commit side
    echo resolved >"$repo/m.txt" && git -C "$repo" add m.txt && git -C "$repo" commit -qm "Merge side"
    git -C "$repo" push -q origin HEAD:7-p2
    git -C "$repo" switch -q 7-p2
    echo s >"$repo/s.txt" && git -C "$repo" add s.txt && git -C "$repo" commit -qm "7-p2: s.txt"
  else
    git -C "$repo" switch -q --detach 7-p1
    git -C "$repo" cherry-pick "$(git -C "$repo" rev-parse 7-p2)" >/dev/null # keeps c.txt, drops b.txt
    git -C "$repo" push -q -f origin HEAD:7-p2
  fi
  theirs=$(remote_sha 7-p2)
  git -C "$repo" switch -q 7-p1
  git -C "$repo" commit -q --allow-empty -m "7-p1: one more"
  case_ update 400
  expect_code 2
  expect_err "rebase or fast-forward"
  expect_eq "GitHub's $change kept" "$(remote_sha 7-p2)" "$theirs"
done

# a lane that rebased its parts itself (same commits, new SHAs) can still push them
reset
three_parts
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
git -C "$repo" switch -q 7-p1
git -C "$repo" commit -q --allow-empty -m "7-p1: one more"
git -C "$repo" switch -q 7-p2
git -C "$repo" rebase -q 7-p1
case_ update 400
expect_code 0
expect_eq "rebased 7-p2 pushed" "$(remote_sha 7-p2)" "$(git -C "$repo" rev-parse 7-p2)"

# a push GitHub refuses: exit 1, every branch back where it was, nothing reported as done
reset
three_parts
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
git -C "$repo" switch -q 7-p1
git -C "$repo" commit -q --allow-empty -m "7-p1: one more"
was_p1=$(git -C "$repo" rev-parse 7-p1) was_p2=$(git -C "$repo" rev-parse 7-p2)
printf '#!/bin/sh\necho "refused by test" >&2\nexit 1\n' >"$work/remote.git/hooks/pre-receive"
chmod +x "$work/remote.git/hooks/pre-receive"
case_ update 400
expect_code 1
expect_err "push refused"
expect_eq "7-p2 restored" "$(git -C "$repo" rev-parse 7-p2)" "$was_p2"
expect_eq "7-p1 kept" "$(git -C "$repo" rev-parse 7-p1)" "$was_p1"
expect_eq "still on 7-p1" "$(git -C "$repo" branch --show-current)" 7-p1
expect_eq "the moved parts stay drafts: no second run on an unchanged head" "$(drafts)" "400,401"
rm "$work/remote.git/hooks/pre-receive"
case_ update 400
expect_code 0
expect_eq "run again: pushed, and ready" "$(drafts) $(remote_sha 7-p2)" " $(git -C "$repo" rev-parse 7-p2)"
printf '#!/bin/sh\nexit 1\n' >"$work/remote.git/hooks/pre-receive"
rm "$work/remote.git/hooks/pre-receive"

# --- refresh: restack the open parts after a lower part merged -----------------------------------
# GitHub squash-merges #400, retargets #401 to main and keeps it in the stack, but doesn't rebase
# it (throwaway stack #315): 7-p2 still holds 7-p1's own commit, which the squash already has.
reset
three_parts
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')" 7-p3="$(body 7-p3 'feat: three')"
old_p1=$(git -C "$repo" rev-parse 7-p1)
git -C "$repo" switch -q --detach main
git -C "$repo" merge -q --squash 7-p1 && git -C "$repo" commit -qm "feat: one (#400)"
git -C "$repo" push -q origin HEAD:main
jq '.state = "closed" | .merged_at = "2026-11-16T12:00:00Z"' "$work/gh/pulls/400.json" >"$work/t" && mv "$work/t" "$work/gh/pulls/400.json"
jq '.base.ref = "main"' "$work/gh/pulls/401.json" >"$work/t" && mv "$work/t" "$work/gh/pulls/401.json"
git -C "$repo" switch -q 7-p2
echo local >"$repo/l.txt" && git -C "$repo" add l.txt && git -C "$repo" commit -qm "7-p2: local only"
git -C "$repo" switch -q 7-p3
case_ refresh 403
expect_code 0
expect_out "#400 merged"
assert "7-p2 is on the new main" git -C "$repo" merge-base --is-ancestor origin/main 7-p2
assert "7-p1's own commit is gone from 7-p2" bash -c "! git -C '$repo' merge-base --is-ancestor $old_p1 7-p2"
expect_eq "7-p2 carries its two commits" "$(git -C "$repo" log --format=%s origin/main..7-p2 | sort | tr '\n' ,)" "7-p2: b.txt,7-p2: local only,"
expect_eq "7-p3 adds one commit on 7-p2" "$(git -C "$repo" rev-list --count 7-p2..7-p3)" 1
expect_eq "7-p2 pushed" "$(remote_sha 7-p2)" "$(git -C "$repo" rev-parse 7-p2)"
expect_eq "7-p3 pushed" "$(remote_sha 7-p3)" "$(git -C "$repo" rev-parse 7-p3)"
expect_eq "7-p3 still checked out" "$(git -C "$repo" branch --show-current)" 7-p3
expect_eq "refresh pushes the open parts as drafts" "$(grep '^push' "$work/gh/events" | tail -n1)" "push drafts=401,403"
expect_eq "then marks them ready" "$(drafts)" ""

# --- refresh: main moved and no part has merged ---------------------------------------------------
main_moves() { # file content -> one more commit on origin's main, from a detached HEAD
  git -C "$repo" switch -q --detach origin/main
  echo "$2" >"$repo/$1" && git -C "$repo" add "$1" && git -C "$repo" commit -qm "main: $1"
  git -C "$repo" push -q origin HEAD:main
}
reset
three_parts
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')" 7-p3="$(body 7-p3 'feat: three')"
rm -f "$work/gh/events"
case_ refresh 401
expect_code 0
expect_out "up to date"
expect_eq "main hasn't moved: nothing pushed, nothing switched" "$(events)" ""
main_moves m.txt moved
git -C "$repo" switch -q 7-p3
rm -f "$work/gh/events" "$work/pushes"
case_ refresh 401
expect_code 0
assert "7-p1 is on the new main" git -C "$repo" merge-base --is-ancestor "$(remote_sha main)" 7-p1
for pair in origin/main..7-p1 7-p1..7-p2 7-p2..7-p3; do
  expect_eq "$pair is the part's own commit" "$(git -C "$repo" rev-list --count "$pair")" 1
done
for b in 7-p1 7-p2 7-p3; do expect_eq "$b pushed" "$(remote_sha "$b")" "$(git -C "$repo" rev-parse "$b")"; done
expect_eq "every part a draft during the push" "$(grep '^push' "$work/gh/events")" "push drafts=400,401,403"
expect_eq "then ready" "$(drafts)" ""
assert "main isn't pushed" bash -c "! grep -qE 'main' '$work/pushes'"
expect_eq "7-p3 still checked out" "$(git -C "$repo" branch --show-current)" 7-p3
# part 1 edited and part 2 rebased on it here, neither pushed: part 2 replays its own commits only.
# Replaying part 1's two edits of one file as well would conflict.
git -C "$repo" switch -q 7-p1
for i in 1 2; do echo "edit $i" >"$repo/a.txt" && git -C "$repo" commit -qam "7-p1: edit $i"; done
git -C "$repo" rebase -q --onto 7-p1 "$(remote_sha 7-p1)" 7-p2
main_moves m2.txt again
git -C "$repo" switch -q 7-p3
case_ refresh 401
expect_code 0
expect_eq "7-p1 carries its three commits" "$(git -C "$repo" rev-list --count origin/main..7-p1)" 3
expect_eq "7-p2 its own" "$(git -C "$repo" rev-list --count 7-p1..7-p2)" 1
expect_eq "7-p3 its own" "$(git -C "$repo" rev-list --count 7-p2..7-p3)" 1
# a conflict with main names main, and changes nothing
main_moves a.txt theirs
git -C "$repo" switch -q 7-p3
before=$(for b in 7-p1 7-p2 7-p3; do git -C "$repo" rev-parse "$b"; remote_sha "$b"; done)
case_ refresh 401
expect_code 2
expect_err "rebasing 7-p1 onto main conflicts"
expect_eq "no branch moved, here or on GitHub" \
  "$(for b in 7-p1 7-p2 7-p3; do git -C "$repo" rev-parse "$b"; remote_sha "$b"; done)" "$before"
expect_eq "back on 7-p3" "$(git -C "$repo" branch --show-current)" 7-p3
expect_eq "no draft left" "$(drafts)" ""

# --- status: each part with its base, approvals and checks ---------------------------------------
reset
three_parts
run open 7-p1="$(body 7-p1 'feat: one')" 7-p2="$(body 7-p2 'feat: two')"
printf '[{"user":{"login":"sunny-reviewer[bot]"},"state":"CHANGES_REQUESTED"},{"user":{"login":"sunny-reviewer[bot]"},"state":"APPROVED"}]' \
  >"$work/gh/reviews_400.json"
printf '{"total_count":4,"check_runs":[{"id":4,"name":"ci / test","status":"completed","conclusion":"success"},{"id":3,"name":"ci / test","status":"completed","conclusion":"cancelled"},{"id":2,"name":"ci / test","status":"completed","conclusion":"failure"},{"id":1,"name":"guard / floor","status":"completed","conclusion":"failure"}]}' \
  >"$work/gh/checks_$(git -C "$repo" rev-parse 7-p1).json"
rm -f "$work/gh/calls"
case_ status 401
expect_code 0
expect_out "stack #402 on main"
expect_out "1/2 #400"
expect_out "approved"
expect_out "failing: guard / floor"
expect_out "1 passing, failing: guard / floor;"
expect_out "2/2 #401"
expect_out "base 7-p1"
jq '.draft = true' "$work/gh/pulls/401.json" >"$work/t" && mv "$work/t" "$work/gh/pulls/401.json"
case_ status 401
expect_out "2/2 #401 7-p2 (draft) base 7-p1"
# status never writes
expect_no_call "-X POST"
expect_no_call "-X PATCH"
# no merge, ever: the script has no command that merges, and no call to a merge endpoint
assert "no merge endpoint in the script" bash -c "! grep -qE '/merge|unstack' '$script'"

# #483: a required check with any failed or cancelled run on the head is failing, even beside a
# later passing twin; a check the ruleset doesn't require keeps its latest run that wasn't cancelled.
printf '[{"type":"required_status_checks","parameters":{"required_status_checks":[{"context":"ci / test"},{"context":"guard / pr-body"},{"context":"ci / lint"}]}},{"type":"deletion"}]' \
  >"$work/gh/rules_main.json"
printf '{"total_count":7,"check_runs":[{"id":4,"name":"ci / test","status":"completed","conclusion":"success"},{"id":3,"name":"ci / test","status":"completed","conclusion":"cancelled"},{"id":5,"name":"guard / pr-body","status":"completed","conclusion":"failure"},{"id":6,"name":"guard / pr-body","status":"completed","conclusion":"success"},{"id":9,"name":"ci / lint","status":"completed","conclusion":"success"},{"id":7,"name":"review","status":"completed","conclusion":"cancelled"},{"id":8,"name":"review","status":"completed","conclusion":"success"}]}' \
  >"$work/gh/checks_$(git -C "$repo" rev-parse 7-p1).json"
case_ status 401
expect_code 0
expect_out "1/2 #400"
expect_out "2 passing, failing: ci / test, guard / pr-body;"
expect_call "repos/sssoto17/sunny-pastures/rules/branches/main?per_page=100"
expect_call "--paginate"
# Every run of a required check passed, one still running: pending, not failing.
printf '{"total_count":3,"check_runs":[{"id":4,"name":"ci / test","status":"completed","conclusion":"success"},{"id":5,"name":"ci / test","status":"in_progress","conclusion":null},{"id":6,"name":"guard / pr-body","status":"completed","conclusion":"success"}]}' \
  >"$work/gh/checks_$(git -C "$repo" rev-parse 7-p1).json"
case_ status 401
expect_out "1 passing, 1 pending;"
# A failed read of the ruleset fails the command, rather than reading every check as optional.
echo "gh: Server Error (HTTP 502)" >"$work/gh/fail_GET_repos_sssoto17_sunny-pastures_rules_branches_main"
case_ status 401
expect_code 1
expect_err "main's required checks"
rm -f "$work/gh/fail_GET_repos_sssoto17_sunny-pastures_rules_branches_main" "$work/gh/rules_main.json"

echo "stack.test.sh: $pass passed, $fail failed"
((fail == 0))
