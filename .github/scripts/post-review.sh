#!/usr/bin/env bash
# Posts sunny-reviewer's review of one PR from Claude's JSON verdict (review.yml, ADR-0002 area 2).
# The verdict is data: this script, not the model, decides the review's event. It reviews and
# approves on the code alone (#566): it approves when the verdict has no Required finding and none
# of its earlier finding threads is still open, whoever opened the PR, escalated or not. The admin's
# gate is `guard / code-owned` plus review:admin, never a withheld approval ("Solo-admin approvals",
# #495). A finding about the PR body alone (path `PR body`) is never Required (#825). Escalation
# is a label for the held rows only (#987; ADR-0002, "Release gate", D6): Code-owned path, Not
# converging, UI build from a prototype (#1451) and any reason of its own. When one applies and the PR doesn't carry review:admin, it
# adds the label, then one plain PR comment `escalated: <rows>`, before it posts any review. The
# six release-checklist rows get one plain comment `release-review: <rows>` instead, once per
# distinct set of rows, which the release PR collects: no label and no hold. No review thread, no
# finding and no withheld approval for a missed row of either kind, and its escalation threads
# from before #566 are neither memory nor reopened. A PR into `release` gets nothing from it but
# auto-merge turned off: the release review is the admin's (D7.3). After an
# approval it turns on auto-merge (squash) for the reviewed head, and when it doesn't approve it
# turns off auto-merge that is on (ADR-0002 area 2, flow step 3); on the run that added the label it
# leaves auto-merge off too, since `guard / code-owned` hasn't read the label yet. It never merges:
# with the repo's allow_auto_merge off, GitHub refuses, and the review still stands (Q16). On a
# part of a native stack below its top open part, it never leaves auto-merge on (auto_merge=stacked):
# a part based on anything but DEFAULT_BRANCH (#404) would merge into the part below, and part 1 on
# DEFAULT_BRANCH would merge alone, untested, since only the top part runs typecheck, lint and test
# (#695). The stacks API names the stack and its parts (the guard's --stack-of, #1167); a stack it
# can't read, or one with no number, counts as one with a part above. A stack merges
# whole. A credential-shaped string in the verdict is posted as [redacted], and the review says how
# many (#655); only one it can't redact safely stops the post.
# Tests: .github/scripts/tests/post-review.test.mjs.
#
# HEAD, BASE, BASE_SHA, RESTORED and VERDICT are review.yml's hand-off from the job that ran the
# model (#454), so every one is checked before it is used. `--check` runs only those checks, which
# need no token and no network, and stops: review.yml's post job runs it before it mints the App's
# token, and the full run checks them again.
#
# Env: GH_TOKEN (the App's token), GITHUB_REPOSITORY, PR, HEAD (the reviewed head SHA), BOT (the
# App's slug), ADMIN, CTX (holds files.json), VERDICT,
# THREADS_QUERY, RUNNER_TEMP, DEFAULT_BRANCH, BASE and BASE_SHA (the base gather judged), RESTORED
# (the commit origin/<base> pointed at after claude-code-action's fetch, or "none"); CODEOWNERS
# (default .github/CODEOWNERS, main's copy); GUARD_STATUS (`guard / code-owned` on HEAD, optional).
# shellcheck disable=SC2016 # single-quoted jq programs, by design
set -euo pipefail

: "${DEFAULT_BRANCH:?}" "${BASE:?}" # a missing one must not read as "every PR is a stacked part"
# A commit SHA, or nothing is posted. The live head is compared with it below as well.
if [[ ! ${HEAD-} =~ ^[0-9a-f]{40}$ ]]; then
  echo "::error::the reviewed head isn't a commit SHA: nothing posted"
  exit 1
fi
set_auto() { # enable|disable: auto-merge, never a merge. Only GraphQL has it; `gh pr merge
  # --auto` merges at once when the PR is already mergeable, whatever allow_auto_merge says.
  if [[ $1 == enable ]]; then
    gh api graphql --silent -f id="$node" -f head="$HEAD" -f query='mutation($id: ID!, $head: GitObjectID!) {
      enablePullRequestAutoMerge(input: {pullRequestId: $id, expectedHeadOid: $head, mergeMethod: SQUASH}) { clientMutationId } }'
  else
    gh api graphql --silent -f id="$node" -f query='mutation($id: ID!) {
      disablePullRequestAutoMerge(input: {pullRequestId: $id}) { clientMutationId } }'
  fi
}
# A PR into `release` is the admin's release review (#987; ADR-0002, "Release gate", D7.3): the
# release mode of REVIEW.md, run by a reviewer the coordinator dispatches, never this App.
# review-gate.sh skips it before Claude runs. Should a verdict reach this script anyway, by the
# hand-off's base or by a PR retargeted to `release` after its review, it posts nothing, approves
# nothing and turns auto-merge off: a release merges as a merge commit, by the admin, never a
# squash. Nothing of the verdict is read, so a malformed one doesn't stop the turn-off.
RELEASE_BRANCH=release
release_pr() { # node auto_on: the whole run for a PR into release
  local auto=off
  node=$1
  if [[ $2 == true ]] && ! set_auto disable; then
    auto=stuck
    echo "::warning::auto-merge is on (release): turn it off by hand (gh pr merge $PR --disable-auto)"
  fi
  echo "RESULT event=none base=$RELEASE_BRANCH auto_merge=$auto: the release review is the admin's"
  exit 0
}
if [[ $BASE == "$RELEASE_BRANCH" ]]; then
  if [[ ${1-} == --check ]]; then
    echo "CHECK ok: a PR into $RELEASE_BRANCH: nothing is posted, auto-merge goes off"
    exit 0
  fi
  r="repos/$GITHUB_REPOSITORY"
  now=$(gh api "$r/pulls/$PR" --jq '[.node_id, (.auto_merge != null)] | @tsv')
  IFS=$'\t' read -r node auto_on <<<"$now"
  release_pr "$node" "$auto_on"
fi
# A stacked part (#404): claude-code-action fetched origin/<base> and restored config from it
# after gather's gate read the base's files at BASE_SHA; the model's job recorded that commit as
# RESTORED. If the part below moved in between, the review ran with config the gate never saw:
# nothing is posted, and the run fails so it shows. Both must be the same commit SHA, so two empty
# values never pass, and the base a name of git's plainest characters, as the gate requires.
if [[ $BASE != "$DEFAULT_BRANCH" ]]; then
  if [[ ! $BASE =~ ^[A-Za-z0-9._/-]+$ ]]; then
    echo "::error::the base isn't a plain branch name: nothing posted"
    exit 1
  fi
  restored=${RESTORED:-none} gate_sha=${BASE_SHA:-unknown}
  if [[ ! ${BASE_SHA-} =~ ^[0-9a-f]{40}$ || $restored != "$BASE_SHA" ]]; then
    echo "::error::the action restored config from $BASE at ${restored//[^0-9a-z]/%}, not ${gate_sha//[^0-9a-z]/%} as the gate read: nothing posted"
    exit 1
  fi
fi
v="$RUNNER_TEMP/verdict.json"
printf '%s' "$VERDICT" >"$v"
# The whole shape, or nothing is posted: a missing or null field must never read as "none".
valid='def strings(nonempty): type == "array" and all(.[]; type == "string" and (if nonempty then test("\\S") else true end));
  type == "object" and (.summary | type == "string")
  and (.escalation_rows | strings(true)) and (.resolve_threads | strings(false))
  and (.findings | type == "array" and all(.[]; type == "object" and (.path | type == "string")
    and (.line | type == "number") and (.body | type == "string")))'
if ! jq -e "$valid" "$v" >/dev/null 2>&1; then
  echo "::error::the verdict doesn't match .github/review-verdict.schema.json: nothing posted"
  exit 1
fi
# Credential-shaped strings (#655): each one is redacted, and the review says how many, so a
# verdict that quotes a test's fake key is still posted. CREDENTIAL is the check the script used to
# refuse whole verdicts with; REDACT covers every match of it, and runs to the token's end (a
# private key block to its END line). Both run on the decoded strings, so a JSON escape can't
# hide a match. Then CREDENTIAL, plus any END line left over, runs again over the raw file, every
# string and every key: whatever it still finds (a key block with no end, one whose header holds an
# END that cut the redaction short, a key name) can't be redacted safely, so nothing is posted.
# That file is written whole before grep reads it: a pipe into `grep -q` could fail its writer and,
# under pipefail, read as no match. Any grep status but 1 (no match) refuses, a read error too.
CREDENTIAL='sk-ant-|gh[opsu]_[A-Za-z0-9]{20}|github_pat_|-----BEGIN'
REDACT='sk-ant-[A-Za-z0-9_-]*|gh[opsu]_[A-Za-z0-9]{20}[A-Za-z0-9]*|github_pat_[A-Za-z0-9_]*|-----BEGIN[\s\S]*?-----END[^\n-]*-*'
MARK='[redacted]'
redacted=$(jq --arg re "$REDACT" '[.. | strings | [match($re; "g")] | length] | add // 0' "$v")
jq -c --arg re "$REDACT" --arg mark "$MARK" 'walk(if type == "string" then gsub($re; $mark) else . end)' \
  "$v" >"$v.tmp" && mv "$v.tmp" "$v"
{ cat "$v"; echo; jq -r '.. | strings' "$v"; jq -r '.. | objects | keys[]' "$v"; } >"$v.text"
left=0
grep -qE "$CREDENTIAL|-----END" "$v.text" || left=$?
if ((left != 1)); then
  echo "::error::the verdict holds a credential-shaped string it can't redact safely: nothing posted"
  exit 1
fi
if [[ ${1-} == --check ]]; then
  echo "CHECK ok: the hand-off is well formed ($redacted credential-shaped string(s) to redact)"
  exit 0
fi
r="repos/$GITHUB_REPOSITORY" t="$RUNNER_TEMP/threads.json"
# The live read, as review-gate.sh's (gather's). The stack isn't on it: GitHub stopped serving
# `stack` on GET pulls/<n> (#1167), so part_above reads it from the stacks API, on an approval only.
now=$(gh api "$r/pulls/$PR" --jq '[.head.sha, .node_id, (.auto_merge != null), .base.ref] | @tsv')
IFS=$'\t' read -r head_now node auto_on base_ref <<<"$now"
stack=unread
# Retargeted to release after its review: still the admin's, whichever head (#987).
[[ $base_ref != "$RELEASE_BRANCH" ]] || release_pr "$node" "$auto_on"
if [[ $head_now != "$HEAD" ]]; then
  echo "the head moved to $head_now: the newer run reviews it"
  exit 0
fi

comment() { # path body [line]: one review comment on the head, on a line or the whole file
  local where=(-f subject_type=file)
  [[ -z ${3-} ]] || where=(-F line="$3" -f side=RIGHT)
  gh api -X POST "$r/pulls/$PR/comments" --silent -f commit_id="$HEAD" -f path="$1" \
    "${where[@]}" -f body="$2" 2>/dev/null
}
threads() {
  gh api graphql -F owner="${GITHUB_REPOSITORY%/*}" -F name="${GITHUB_REPOSITORY#*/}" \
    -F pr="$PR" -f query="$THREADS_QUERY" --jq '.data.repository.pullRequest.reviewThreads.nodes' >"$t"
}
# Threads this App started (GraphQL logins carry no [bot]; a deleted user's author is null). An
# escalation thread (first line `escalated:`) is one it posted before #566: never a finding, and
# never touched again (ADR-0002, "Solo-admin approvals", decision 6).
defs='def own: ((.comments.nodes[0].author.login // "") | sub("\\[bot\\]$"; "")) == $bot;
  def esc: (.comments.nodes[0].body // "") | startswith("escalated:");
  def fixed: .id as $i | ($v[0].resolve_threads // []) | index($i) != null;
  def open_finding: own and (esc | not) and (.isResolved | not);'
pick() { jq -r --arg bot "$BOT" --slurpfile v "$v" "$defs $1" "$t"; }
part_above() { # sets stack (its number, none or unknown) and held: true when another open part
  # sits above this PR in its stack, else false (#695). The stack and its parts, bottom to top,
  # closed and merged ones included, come from the guard's --stack-of (#1167). In doubt, true: a
  # stack it can't read, or one with no number, keeps auto-merge off.
  local s n=-1
  s=$(node "$(dirname "${BASH_SOURCE[0]}")/stack-base-guard.mjs" --stack-of "$GITHUB_REPOSITORY" "$PR" 2>/dev/null) || {
    echo "::warning::can't read the stacks API for #$PR: auto-merge stays off (stack=unknown)"
    s=""
  }
  stack=$(jq -r 'if . == null then "none" else (.number // "unknown") end' <<<"$s" 2>/dev/null) || stack=""
  [[ -n $stack ]] || stack=unknown
  if [[ $stack == none ]]; then held=false; return; fi

  [[ $stack =~ ^[0-9]+$ ]] && n=$(jq --argjson pr "$PR" '.parts
    | (map(.number) | index($pr)) as $i
    | if $i == null then -1 else [.[$i + 1:][] | select(.state == "open")] | length end' <<<"$s") || n=-1
  if [[ $n == 0 ]]; then held=false; else held=true; fi
}

labelled=$(gh api "$r/issues/$PR/labels" --jq 'any(.[]; .name == "review:admin")')
# The rows that depend only on paths are computed here as well, so a verdict can't drop them
# (CONSTRAINTS.md, "Escalation criteria"). Code-owned path: a changed path, or a rename's old path,
# matches a pattern in CODEOWNERS (gitignore rules). Content change: a file under
# packages/sim/src/content/ other than its tests; a path can't show whether a value changed, so
# this errs towards the admin. Every other row needs reading, so it stays the verdict's.
path_rows=$(jq -rn --rawfile co "${CODEOWNERS:-.github/CODEOWNERS}" --slurpfile f "$CTX/files.json" '
  def rx: (endswith("/")) as $dir | (ltrimstr("/") | rtrimstr("/")) as $b
    | (startswith("/") or ($b | contains("/"))) as $anchored
    | $b | gsub("(?<c>[.+^$(){}|\\[\\]\\\\])"; "\\\(.c)")
    | gsub("\\*\\*/"; "\u0001") | gsub("\\*\\*"; "\u0002") | gsub("\\*"; "[^/]*") | gsub("\\?"; "[^/]")
    | gsub("\u0001"; "(.*/)?") | gsub("\u0002"; ".*")
    | (if $anchored then "^" else "(^|/)" end) + . + (if $dir then "/" else "(/|$)" end);
  [$co | split("\n")[] | sub("#.*"; "") | [splits("\\s+")] | map(select(length > 0))
    | select(length > 1) | .[0] | rx] as $owned
  | [$f[0][] | .filename, (.previous_filename // empty)] as $paths
  | (if any($paths[]; . as $p | any($owned[]; . as $r | $p | test($r))) then "Code-owned path" else empty end),
    (if any($paths[]; test("^packages/sim/src/content/") and (test("/tests/") | not)) then "Content change" else empty end)')
# Held rows and the release checklist (#987; admin, 10 Dec 2026; ADR-0002, "Release gate", D6).
# The verdict names every row it finds in one list; this script, not the model, sorts them. A row
# that is one of the six release-checklist names (case, outer spaces and a curly apostrophe aside)
# goes to `release-review:`, by its CONSTRAINTS.md name. Every other row is held: Code-owned path,
# Not converging, and any reason of the bot's own judgement, as a misnamed row is the safe way.
RELEASE='["Feature slice", "Interface change", "Security-sensitive code", "Content change",
  "PR doesn'\''t match its issue", "No linked issue"]'
sorted=$({ jq -r '.escalation_rows[]' "$v"; printf '%s\n' "$path_rows"; } | jq -Rr --argjson rel "$RELEASE" '
  def key: gsub("\u2019"; "\u0027") | ascii_downcase | gsub("^\\s+|\\s+$"; "");
  select(test("\\S")) | key as $k | ($rel | map(key) | index($k)) as $i
  | if $i == null then "held\t" + . else "release\t" + $rel[$i] end')
list() { # held|release: that kind's rows, once each, comma-separated
  awk -v kind="$1" '{ k = $0; sub(/\t.*/, "", k); sub(/^[^\t]*\t/, "") } k == kind && !seen[$0]++' <<<"$sorted" |
    paste -sd, - | sed 's/,/, /g'
}
rows=$(list held) release_rows=$(list release)
# A code-owned path the admin already signed off: `guard / code-owned` passes on this head with the
# label off, by a sign-off made here or carried over an unchanged rebase (ADR-0002, area 2,
# "Solo-admin approvals", decision 3). Labelling it again would undo that, on each rebase's review.
# Only when it's the sole held row: any other is news the sign-off didn't cover. review.yml reads
# the status with its own token; one it couldn't read, or not yet written, holds as before.
if [[ $rows == "Code-owned path" && $labelled != true && ${GUARD_STATUS:-} == success ]]; then
  echo "review:admin not added: guard / code-owned already passes on $HEAD"
  rows=""
fi
# A finding whose path is `PR body` is fixed by a body edit alone, which starts no new review
# (review.yml has no `edited`), so it never blocks (#825): listed in the body, never a thread.
body_only='(.path | ascii_downcase | gsub("^\\s+|\\s+$"; "")) == "pr body"'
body_notes=$(jq -r ".findings[] | select($body_only) | \"- \" + .body" "$v")
nbody=$(jq "[.findings[] | select($body_only)] | length" "$v")
jq "del(.findings[] | select($body_only))" "$v" >"$v.tmp" && mv "$v.tmp" "$v"
nfind=$(jq '.findings | length' "$v")

threads
# Fixed findings: only this App's own open threads that aren't escalations.
ids=$(pick '.[] | select(open_finding and fixed) | .id')
for id in $ids; do
  gh api graphql --silent -F id="$id" \
    -f query='mutation($id: ID!) { resolveReviewThread(input: {threadId: $id}) { thread { id } } }'
done
still_open=$(pick '[.[] | select(open_finding and (fixed | not))] | length')

# Escalation, before any review (#566): the label first, so no approval lands on a PR the bot
# escalated without it; a failed add stops the run here (set -e) and posts nothing. Then one plain
# comment that names the rows: the tuning data (CONSTRAINTS.md), not a gate, so a failed comment
# only warns. Neither is posted again while the label is on; each review's body names the rows.
added=false
if [[ -n $rows && $labelled != true ]]; then
  gh api -X POST "$r/issues/$PR/labels" --silent -f 'labels[]=review:admin'
  added=true
  body="escalated: $rows"$'\n\n'"sunny-reviewer added \`review:admin\`: this PR meets the rows above"
  body+=' (CONSTRAINTS.md, "Escalation criteria"). `guard / code-owned` holds it until the admin'
  body+=" removes the label on its head. The review itself is on the code alone."
  gh api -X POST "$r/issues/$PR/comments" --silent -f body="$body" ||
    echo "::warning::review:admin added, but the escalation comment wasn't posted: $rows"
fi
escalated=false
[[ -z $rows && $labelled != true ]] || escalated=true
# The release checklist (#987): one plain comment whose first line is `release-review: <rows>`,
# which the release PR collects (D7.1). No label, no hold, and never a finding or a withheld
# approval. Once per distinct set of rows: its memory is its own earlier comments only, by this
# App's login and that first line, never text a PR's author wrote; a set it posted before, in any
# order, isn't posted again. An unread memory posts anyway (a repeat is harmless, a gap isn't), and
# a failed comment only warns, as the escalation comment does.
release_review=none
if [[ -n $release_rows ]]; then
  rowset() { tr ',' '\n' | sed 's/^ *//; s/ *$//' | sort | paste -sd, -; }
  want=$(rowset <<<"$release_rows")
  earlier=$(gh api --paginate "$r/issues/$PR/comments?per_page=100" 2>/dev/null | jq -r --arg u "${BOT}[bot]" '
    .[] | select((.user.login // "") == $u) | (.body // "") | split("\n")[0]
    | select(startswith("release-review: ")) | ltrimstr("release-review: ")') ||
    echo "::warning::its earlier release-review comments couldn't be read: posting"
  seen=false
  while IFS= read -r line; do
    [[ -z $line || $(rowset <<<"$line") != "$want" ]] || seen=true
  done <<<"${earlier-}"
  if [[ $seen == true ]]; then
    release_review=repeat
  else
    body="release-review: $release_rows"$'\n\n'"sunny-reviewer: this PR meets the release-checklist rows"
    body+=' above (CONSTRAINTS.md, "Escalation criteria"). They hold nothing here: the release PR'
    body+=" collects them for the admin's release review (ADR-0002, \"Release gate\")."
    if gh api -X POST "$r/issues/$PR/comments" --silent -f body="$body"; then
      release_review=posted
    else
      release_review=failed
      echo "::warning::the release-review comment wasn't posted: $release_rows"
    fi
  fi
fi

# Required findings: a line comment, else a file comment, else listed in the review's body.
unplaced=""
while IFS= read -r f; do
  path=$(jq -r '.path // ""' <<<"$f") line=$(jq -r '.line // 0' <<<"$f") body=$(jq -r '.body // ""' <<<"$f")
  # "escalated:" marks its old escalation threads, which no finding may pass for (open_finding).
  [[ ! $body =~ ^[[:space:]]*escalated: ]] || body="Finding: $body"
  [[ $line =~ ^[0-9]+$ ]] || line=0
  if ((line > 0)) && comment "$path" "$body" "$line"; then continue; fi
  if [[ -n $path ]] && comment "$path" "Line $line: $body"; then continue; fi
  unplaced+="- ${path:-(no file)}:$line $body"$'\n'
done < <(jq -c '.findings[]' "$v")

event=APPROVE
if ((nfind > 0)) || [[ -n $unplaced ]]; then
  event=REQUEST_CHANGES
elif ((still_open > 0)); then
  event=COMMENT # its Request changes stands until the finding thread is fixed
fi
# A later COMMENT doesn't replace an APPROVE, so an earlier approval of its own that no longer
# holds is dismissed, and auto-merge must not outlive it.
if [[ $event != APPROVE ]]; then
  reviews=$(gh api --paginate "$r/pulls/$PR/reviews?per_page=100")
  ids=$(jq -r --arg u "${BOT}[bot]" '.[] | select(.user.login == $u and .state == "APPROVED") | .id' <<<"$reviews")
  for id in $ids; do
    gh api -X PUT "$r/pulls/$PR/reviews/$id/dismissals" --silent -f event=DISMISS \
      -f message="This review no longer approves the PR: $event."
  done
  if [[ $auto_on == true ]] && ! set_auto disable; then
    echo "::warning::auto-merge is still on: turn it off by hand (gh pr merge $PR --disable-auto)"
  fi
fi
body=$(jq -r .summary "$v")
[[ -z $unplaced ]] || body+=$'\n\nRequired findings without a place in the diff:\n'"$unplaced"
[[ -z $body_notes ]] || body+=$'\n\nOptional, PR body only (fix the body; no new review needed):\n'"$body_notes"
((still_open == 0)) || body+=$'\n\n'"$still_open earlier finding thread(s) still open."
[[ -z $rows ]] || body+=$'\n\n'"Escalation rows (CONSTRAINTS.md): $rows. \`review:admin\` holds the PR."
[[ $escalated != true || $event != APPROVE ]] ||
  body+=$'\n\n'"For the admin: removing \`review:admin\` is the whole sign-off. No approval from you is needed."
[[ -z $release_rows ]] || body+=$'\n\n'"Release checklist (CONSTRAINTS.md): $release_rows. Named in \`release-review:\` for the release; it holds nothing here."
((redacted == 0)) || body+=$'\n\n'"$redacted credential-shaped string(s) redacted from this review: each reads $MARK (#655)."
gh api -X POST "$r/pulls/$PR/reviews" --silent -f commit_id="$HEAD" -f event="$event" -f body="$body"
# The sign-off is removing review:admin, and this approval meets main's count, so nothing may still
# ask the admin to approve: GitHub requests a code owner by itself, and a session may too. A failed
# read or withdrawal only warns, since a request holds nothing.
if [[ $event == APPROVE ]]; then
  asked=$(gh api "$r/pulls/$PR/requested_reviewers" --jq "any(.users[]; .login == \"$ADMIN\")") || asked=unread
  if [[ $asked == unread ]] || { [[ $asked == true ]] &&
    ! gh api -X DELETE "$r/pulls/$PR/requested_reviewers" --silent -f "reviewers[]=$ADMIN"; }; then
    echo "::warning::the review request to $ADMIN may still show: no approval of theirs is needed"
  fi
fi
auto=off
held=false # a part of a native stack below its top open part, on main or not (#695)
if [[ $event == APPROVE && $base_ref != "$DEFAULT_BRANCH" ]]; then
  held=true
elif [[ $event == APPROVE ]]; then
  part_above
fi
if [[ $event == APPROVE && ($held == true || $added == true) ]]; then
  # A stacked part never auto-merges: above part 1 it would merge into the part below, and part 1
  # on main would merge alone, its typecheck, lint and test skipped for the top part's run (#695);
  # a stack merges whole, in one action. On the run that just added the label,
  # `guard / code-owned` may still read green until its `labeled` run finishes, so auto-merge waits
  # for a later head; the admin merges after the sign-off.
  auto=stacked
  [[ $added != true ]] || auto=escalated
  if [[ $auto_on == true ]] && ! set_auto disable; then
    echo "::warning::auto-merge is on ($auto): turn it off by hand (gh pr merge $PR --disable-auto)"
  fi
elif [[ $event == APPROVE ]]; then
  # Refused while allow_auto_merge is off (or the PR merges as it is): the approval stands.
  if [[ $auto_on == true ]] || set_auto enable 2>/dev/null; then auto=on; else auto=refused; fi
fi
echo "RESULT event=$event findings=$nfind body_notes=$nbody redacted=$redacted still_open=$still_open escalated=$escalated label_added=$added release_review=$release_review auto_merge=$auto stack=${stack//[^0-9a-z]/%}"
