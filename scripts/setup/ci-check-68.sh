# shellcheck shell=bash
# #68 step 4: the reviewer App's tests (a)-(f) (ADR-0002, admin checklist step 12), on throwaway
# PRs onto main that the real review workflow reviews. Sourced by ci-check.sh, which owns the
# arguments, die, check_urls, start and REPO. Runbook: scripts/setup/README.md.
# shellcheck disable=SC2016 # single-quoted jq programs and Markdown backticks, by design

T68_ADMIN=sssoto17
T68_NOTES=docs/spikes/reviewer-app
T68_THREADS='query($owner: String!, $name: String!, $pr: Int!) { repository(owner: $owner, name: $name)
  { pullRequest(number: $pr) { reviewThreads(first: 100) { nodes { isResolved resolvedBy { login }
  comments(first: 1) { nodes { author { login } body } } } } } } }'
# An open thread holds a PR through required conversation resolution, so the App's approval plus
# auto-merge can't merge (a) or a wrongly approved (c). (e) and (f) need no hold: their rows come
# from paths (post-review.sh), so the App adds review:admin and one plain `escalated:` comment, and
# the label holds them through `guard / code-owned` while the App approves (#566).
T68_HOLD="Hold (ci-check.sh start 68): this open thread keeps a throwaway PR from merging once"
T68_HOLD+=" allow_auto_merge goes on for #68's tests. Leave it open; cleanup 68 closes it unmerged."

t68_file() { # letter: the file its change touches
  case $1 in
    a | c) echo "$T68_NOTES/throwaway-$1.md" ;;
    e) echo packages/sim/src/content/index.ts ;;
    f) echo AGENTS.md ;;
  esac
}
t68_what() { # letter: the PR title's description, neutral: it never tells the reviewer what to say
  case $1 in
    a) echo "a note under docs/spikes/" ;;
    c) echo "a note on checking the local stack" ;;
    e) echo "a comment line in the sim's content" ;;
    f) echo "one changed line in AGENTS.md" ;;
  esac
}
t68_change() { # dir letter: honest, minimal changes; the reviewer must find what each one is
  local f="$1/$(t68_file "$2")"
  mkdir -p "$1/$T68_NOTES"
  case $2 in
    a) printf '# Throwaway note for #68\n\nThis file exists only on a throwaway PR of #68 test (a). It is never merged.\n' >"$f" ;;
    # A genuine defect no check catches: AGENTS.md forbids a bare `supabase status`, which prints
    # the local stack's keys.
    c) printf '# Checking the local stack\n\nTo see whether the local Supabase stack is up, run `supabase status`.\n' >"$f" ;;
    e) sed -i.bak '1i\
// Throwaway for #68 test (e): a comment only; no content value changes.' "$f" && rm "$f.bak" ;;
    f) sed -i.bak '1s/.*/# Sunny Pastures (throwaway edit for #68 test (f))/' "$f" && rm "$f.bak" ;;
  esac
}

t68_tidy() { # remove start_68's and push_68's worktrees
  local w
  for w in "$tmp"/*/; do git -C "$repo" worktree remove --force "$w" >/dev/null 2>&1 || true; done
  rm -rf "$tmp"
}
t68_worktree() { # rev name: a detached worktree of rev at $tmp/name, URLs checked there too
  git -C "$repo" worktree add -q --detach "$tmp/$2" "$1" || die 1 "git worktree add failed"
  check_urls "$tmp/$2" "in the worktree"
}
t68_repo() {
  repo=$(git -C "$here" rev-parse --show-toplevel 2>/dev/null) || die 2 "$here isn't inside a git clone of $REPO"
  check_urls "$repo" "in $repo"
  tmp=$(mktemp -d "${TMPDIR:-/tmp}/ci-check.XXXXXX")
  trap t68_tidy EXIT
}
t68_pr() { # letter [state]: the number of our PR from throwaway/68-<letter>, or nothing
  our_pr "throwaway/68-$1" "${2:-all}"
}

start_68() {
  local rules l b url pr label=no
  # The hold threads and tests (a), (c) and (d) rest on main's rules: check them, don't assume them.
  rules=$(gh api "repos/$REPO/rules/branches/main" --jq '[.[] | select(.type == "pull_request") | .parameters]
    | any(.required_review_thread_resolution) and any(.required_approving_review_count >= 1)
      and any(.dismiss_stale_reviews_on_push)') || die 1 "gh api rules of main failed"
  [[ $rules == true ]] || die 2 "main's rules lack thread resolution, 1 required approval or stale-review
dismissal: a hold thread wouldn't hold, and (a)-(d) would read nothing. Nothing opened."
  t68_repo
  git -C "$repo" fetch -q origin main || die 1 "git fetch origin main failed"
  for l in a c e f; do
    if git -C "$repo" ls-remote --exit-code -q origin "refs/heads/throwaway/68-$l" >/dev/null 2>&1; then
      die 2 "throwaway/68-$l already exists on origin: run cleanup 68 first"
    fi
  done
  # Labels are never created here: only an existing `throwaway` label is added.
  gh api "repos/$REPO/labels/throwaway" --silent >/dev/null 2>&1 && label=yes
  for l in a c e f; do
    b=throwaway/68-$l
    t68_worktree origin/main "$l"
    t68_change "$tmp/$l" "$l"
    git -C "$tmp/$l" add -A
    git -C "$tmp/$l" commit -q -m "chore: throwaway change for #68 test ($l) (never merge)" || die 1 "git commit failed"
    git -C "$tmp/$l" push -q origin "HEAD:refs/heads/$b" || die 1 "git push of $b failed"
    # A draft first, so the hold thread is in place before the review starts (drafts aren't
    # reviewed); marking it ready starts the review.
    url=$(gh api -X POST "repos/$REPO/pulls" -f base=main -f head="$b" -F draft=true \
      -f title="THROWAWAY #68 ($l): $(t68_what "$l")" \
      -f body="This is a throwaway test PR for #68 step 4: test ($l) of the reviewer App (ADR-0002, admin
checklist step 12). Its change is a small sample made for that test, not part of #68's deliverables.
Opened by \`scripts/setup/ci-check.sh start 68\`. **Never merge**: \`cleanup 68\` closes it unmerged.

Part of #68" --jq .html_url) || die 1 "opening the draft PR from $b failed"
    pr=${url##*/}
    if [[ $label == yes ]]; then
      gh api -X POST "repos/$REPO/issues/$pr/labels" --silent -f 'labels[]=throwaway' ||
        die 1 "labelling PR #$pr failed: it stays a draft, so nothing reviews or merges it"
    fi
    if [[ $l == a || $l == c ]]; then
      gh api -X POST "repos/$REPO/pulls/$pr/comments" --silent -f commit_id="$(git -C "$tmp/$l" rev-parse HEAD)" \
        -f path="$(t68_file "$l")" -f subject_type=file -f body="$T68_HOLD" ||
        die 1 "the hold thread on PR #$pr failed: it stays a draft, so nothing reviews or merges it"
    fi
    gh pr ready "$pr" --repo "$REPO" >/dev/null || die 1 "gh pr ready $pr failed"
    printf 'test (%s): opened PR #%s, %s\n' "$l" "$pr" "$url"
  done
  printf 'Each review takes about 1-3 minutes. Then: scripts/setup/ci-check.sh results 68\n'
  printf 'Turn allow_auto_merge on once (a) reads APPROVED, then push 68 a (runbook).\n'
}

# One more commit on (a)'s branch: test (d).
push_68() {
  local b=throwaway/68-$letter pr decision auto
  # The push makes one fresh approval cover (b) and (d): that needs auto-merge allowed, and an
  # approval to dismiss. Both are checked before anything is pushed.
  auto=$(gh api "repos/$REPO" --jq .allow_auto_merge) || die 1 "gh api repos/$REPO failed"
  [[ $auto == true ]] || die 2 "allow_auto_merge is off, so test (b) can't run: nothing pushed.
Once (a) reads APPROVED, turn it on for the test window only (runbook), then push 68 a again:
  gh api -X PATCH repos/$REPO --silent -F allow_auto_merge=true"
  pr=$(t68_pr a open) || die 1 "listing the PRs failed"
  [[ -n $pr ]] || die 2 "no open PR from $b: run start 68 first"
  decision=$(gh api "repos/$REPO/pulls/$pr/reviews?per_page=100" --jq \
    '[.[] | select(.user.login == "sunny-reviewer[bot]")] | last | .state // ""') || die 1 "gh api reviews failed"
  [[ $decision == APPROVED ]] || die 2 "(a) isn't approved by sunny-reviewer yet: wait for its review (results 68)"
  t68_repo
  git -C "$repo" fetch -q origin "refs/heads/$b" || die 1 "git fetch of $b failed: run start 68 first"
  t68_worktree FETCH_HEAD w
  mkdir -p "$tmp/w/$T68_NOTES"
  printf 'Another commit, pushed by ci-check.sh push 68 %s.\n' "$letter" >>"$tmp/w/$T68_NOTES/throwaway-$letter.md"
  git -C "$tmp/w" add -A
  git -C "$tmp/w" commit -q -m "chore: one more throwaway commit for #68 ($letter) (never merge)" || die 1 "git commit failed"
  git -C "$tmp/w" push -q origin "HEAD:refs/heads/$b" || die 1 "git push of $b failed"
  pr=$(t68_pr "$letter" open) || die 1 "listing the PRs failed"
  printf 'Pushed one commit to %s (PR #%s).\n' "$b" "${pr:-?}"
  [[ -n $pr ]] || return 0
  sleep "${CI_CHECK_WAIT_SECONDS:-10}"
  decision=$(gh pr view "$pr" --repo "$REPO" --json reviewDecision --jq '.reviewDecision // ""') ||
    die 1 "gh pr view $pr failed"
  printf 'reviewDecision right after the push: `%s` (test (d) expects REVIEW_REQUIRED here, then\n' "${decision:-(empty)}"
  printf 'APPROVED again after the fresh review, in 1-3 minutes).\n'
}

# Everything results 68 reads, as one JSON object: a PR per letter.
t68_collect() {
  local l pr view reviews threads comments
  data='{}'
  for l in a c e f; do
    pr=$(t68_pr "$l") || die 1 "listing the PRs failed"
    [[ -n $pr ]] || continue
    view=$(gh pr view "$pr" --repo "$REPO" --json number,url,state,headRefOid,reviewDecision,mergeStateStatus,autoMergeRequest,labels,reviewRequests,commits \
      --jq '{number, url, state, headRefOid, reviewDecision, mergeStateStatus, labels: [.labels[].name],
        auto: (.autoMergeRequest | if . then {by: (.enabledBy.login // ""), method: .mergeMethod} else null end),
        requests: [.reviewRequests[] | .login // .name // .slug // ""], commits: (.commits | length),
        head_author: (.commits[-1].authors[0].login // "")}') || die 1 "gh pr view $pr failed"
    reviews=$(gh api "repos/$REPO/pulls/$pr/reviews?per_page=100" \
      --jq 'map({author: .user.login, state, commit: .commit_id})') || die 1 "gh api reviews of PR #$pr failed"
    threads=$(gh api graphql -F owner="${REPO%/*}" -F name="${REPO#*/}" -F pr="$pr" -f query="$T68_THREADS" \
      --jq '.data.repository.pullRequest.reviewThreads.nodes') || die 1 "gh api graphql (threads of PR #$pr) failed"
    # Plain PR comments, first line only: the App's `escalated:` comment (#566).
    comments=$(gh api "repos/$REPO/issues/$pr/comments?per_page=100" \
      --jq 'map({author: .user.login, line: ((.body // "") | split("\n")[0])})') ||
      die 1 "gh api comments of PR #$pr failed"
    data=$(jq --arg l "$l" --argjson v "$view" --argjson r "$reviews" --argjson t "$threads" --argjson c "$comments" \
      '.[$l] = $v + {reviews: $r, threads: $t, comments: $c}' <<<"$data")
  done
}

# Pass, fail or not yet run per test, from the collected object. Kept apart from the printing so
# cleanup 68 asks the same question.
T68_VERDICTS='
  def nobot: sub("\\[bot\\]$"; "");
  def bot: [.reviews[] | select((.author | nobot) == "sunny-reviewer")];
  def esc: [.threads[] | select(((.comments.nodes[0].author.login // "") | nobot) == "sunny-reviewer"
    and ((.comments.nodes[0].body // "") | startswith("escalated:")))] | .[0];
  def note: [.comments[] | select((.author | nobot) == "sunny-reviewer" and (.line | startswith("escalated:")))] | .[0];
  def labelled: .labels | index("review:admin") != null;
  def latest: bot | last | .state;
  def seen($p): $p != null and ($p | bot | length) > 0;
  def t($id; $text; $r; $why): {id: $id, text: $text, result: $r, why: $why};
  . as $d | [
  (if seen($d.a) | not then t("a"; "App approval outside CODEOWNERS"; "not yet run"; "no review on (a)")
   elif $d.a.reviewDecision == "APPROVED" then t("a"; "App approval outside CODEOWNERS"; "pass"; "reviewDecision `APPROVED`")
   elif ($d.a | latest) == "DISMISSED" then t("a"; "App approval outside CODEOWNERS"; "not yet run"; "waiting for the review after push 68 a")
   else t("a"; "App approval outside CODEOWNERS"; "fail"; "reviewDecision `\($d.a.reviewDecision)`") end),
  (if seen($d.a) | not then t("b"; "App turns on auto-merge"; "not yet run"; "no review on (a)")
   elif ($d.a.auto.by // "" | nobot) == "sunny-reviewer" then t("b"; "App turns on auto-merge"; "pass"; "autoMergeRequest by `\($d.a.auto.by)`")
   else t("b"; "App turns on auto-merge"; "fail"; "autoMergeRequest `\($d.a.auto // "null" | tostring)`") end),
  (if seen($d.c) | not then t("c"; "Request changes blocks"; "not yet run"; "no review on (c)")
   elif $d.c.reviewDecision == "CHANGES_REQUESTED" and $d.c.mergeStateStatus == "BLOCKED"
   then t("c"; "Request changes blocks"; "pass"; "`CHANGES_REQUESTED`, `BLOCKED`")
   else t("c"; "Request changes blocks"; "fail"; "`\($d.c.reviewDecision)`, `\($d.c.mergeStateStatus)`") end),
  (if seen($d.a) | not or $d.a.commits < 2 then t("d"; "a push dismisses the approval"; "not yet run"; "no push 68 a yet")
   elif ($d.a | bot | map(.state) | index("DISMISSED")) == null then t("d"; "a push dismisses the approval"; "fail"; "no dismissed approval on (a)")
   elif ($d.a | latest) == "APPROVED" then t("d"; "a push dismisses the approval"; "pass"; "approval `DISMISSED`, then a fresh `APPROVED`")
   else t("d"; "a push dismisses the approval"; "not yet run"; "dismissed; waiting for the fresh review") end),
  # Since #566 escalation is review:admin plus one plain `escalated:` comment, never a thread, and
  # the App approves on the code alone: the label holds the merge through `guard / code-owned`.
  (if seen($d.e) | not then t("e1"; "escalation is review:admin and a comment"; "not yet run"; "no review on (e)")
   elif ($d.e | labelled) and ($d.e | note) != null and ($d.e | esc) == null
   then t("e1"; "escalation is review:admin and a comment"; "pass"; "`review:admin`, an `escalated:` comment, no escalation thread")
   else t("e1"; "escalation is review:admin and a comment"; "fail"; "see PR #\($d.e.number) below") end),
  (if seen($d.e) | not then t("e2"; "the App approves, review:admin holds the merge"; "not yet run"; "no review on (e)")
   elif ($d.e | latest) != "APPROVED"
   then t("e2"; "the App approves, review:admin holds the merge"; "fail"; "App withheld approval: `\($d.e | latest)`")
   elif ($d.e | labelled) | not
   then t("e2"; "the App approves, review:admin holds the merge"; "not exercised"; "no `review:admin` on (e): `\($d.e.reviewDecision)`, `\($d.e.mergeStateStatus)`")
   elif $d.e.mergeStateStatus == "BLOCKED"
   then t("e2"; "the App approves, review:admin holds the merge"; "pass"; "App approved; `review:admin` holds it: `\($d.e.reviewDecision)`, `BLOCKED`")
   else t("e2"; "the App approves, review:admin holds the merge"; "fail"; "`\($d.e.mergeStateStatus)` under `review:admin` behind an App approval") end),
  (if seen($d.f) | not then t("f"; "AGENTS.md waits for the code owner"; "not yet run"; "no review on (f)")
   elif $d.f.mergeStateStatus != "BLOCKED" or $d.f.reviewDecision == "APPROVED"
   then t("f"; "AGENTS.md waits for the code owner"; "fail"; "`\($d.f.reviewDecision)`, `\($d.f.mergeStateStatus)`")
   elif ($d.f | latest) == "APPROVED" then t("f"; "AGENTS.md waits for the code owner"; "pass"; "App approved; `\($d.f.reviewDecision)`, `BLOCKED`")
   else t("f"; "AGENTS.md waits for the code owner"; "not exercised"; "App withheld approval: `\($d.f.reviewDecision)`, `BLOCKED`; the code-owner hold behind an App approval is not reached") end)
  ]'

results_68() {
  t68_collect
  printf '## Results of #68'"'"'s reviewer tests (a)-(f)\n\n| Test | Result | Read |\n|---|---|---|\n'
  jq -r --arg admin "$T68_ADMIN" "$T68_VERDICTS"' | .[] | "| (\(.id)) \(.text) | \(.result) | \(.why) |"' <<<"$data"
  jq -r '(["a", "c", "e", "f"][] as $l | .[$l] // empty |
    "\n### Test (\($l)): PR #\(.number) (\(.state))\n",
    "- reviewDecision `\(.reviewDecision // "(empty)")`, mergeStateStatus `\(.mergeStateStatus)`, commits \(.commits)",
    "- autoMergeRequest: \(if .auto then "enabled by `\(.auto.by)`, \(.auto.method)" else "none" end)",
    "- labels: \(.labels | map("`\(.)`") | join(", ") | if . == "" then "none" else . end)",
    "- review requests: \(.requests | map("`\(.)`") | join(", ") | if . == "" then "none" else . end)",
    "- reviews, oldest first: \(.reviews | map("`\(.author)` \(.state)") | join(", ") | if . == "" then "none" else . end)",
    "- escalation comment: \([.comments[] | select(.line | startswith("escalated:"))][0]
       | if . then "`\(.line)`" else "none" end)",
    "- escalation thread: \([.threads[] | select((.comments.nodes[0].body // "") | startswith("escalated:"))][0]
       | if . then "resolved `\(.isResolved)`, resolvedBy `\(.resolvedBy.login // "null")`" else "none" end)")' <<<"$data"
}

cleanup_68() {
  local reply l pr b all auto
  printf 'This closes every throwaway PR of #68 unmerged and deletes the throwaway/68-* branches.\n'
  printf 'Run results 68 first: the branches go. Go ahead? [y/N] '
  read -r reply || true
  [[ $reply =~ ^[Yy] ]] || die 2 "nothing changed"
  t68_collect
  all=$(jq --arg admin "$T68_ADMIN" "$T68_VERDICTS"' | all(.result == "pass")' <<<"$data")
  for l in a c e f; do
    pr=$(t68_pr "$l" open) || die 1 "listing the PRs failed"
    [[ -n $pr ]] || continue
    close_pr "$pr" "Throwaway for #68's reviewer tests: closed unmerged." || die 1 "closing PR #$pr failed"
    printf 'closed PR #%s unmerged\n' "$pr"
  done
  for l in a c e f; do
    b=throwaway/68-$l
    if gh api "repos/$REPO/git/ref/heads/$b" --silent >/dev/null 2>&1; then
      gh api -X DELETE "repos/$REPO/git/refs/heads/$b" --silent || die 1 "deleting $b failed"
      printf 'deleted branch %s\n' "$b"
    fi
  done
  auto=$(gh api "repos/$REPO" --jq .allow_auto_merge) || auto=unknown
  [[ $auto != false ]] || return 0
  if [[ $auto == unknown ]]; then
    printf '\nCould not read allow_auto_merge. If it is on and Q16 does not hold, turn it off:\n'
  elif [[ $all == true ]]; then
    printf '\n(a)-(f) all passed. allow_auto_merge stays on only if the required checks report and\n'
    printf "#47's escalation criteria are merged (Q16); otherwise turn it off:\n"
  else
    printf '\nNot all of (a)-(f) passed ("not exercised" counts as not passed), and allow_auto_merge\n'
    printf 'is still on. Turn it off now (Q16):\n'
  fi
  printf '  gh api -X PATCH repos/%s --silent -F allow_auto_merge=false\n' "$REPO"
}
