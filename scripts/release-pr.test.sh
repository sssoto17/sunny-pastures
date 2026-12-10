#!/usr/bin/env bash
# Tests for release-pr.sh through its command line: real git against a throwaway bare remote whose
# main runs ahead of release, and the fake gh in scripts/lib/gh-fake.sh, which answers the PRs and
# their comments from files and opens the PR through the real workflow step as sunny-factory[bot].
# It never reaches GitHub.
# Run: bash scripts/release-pr.test.sh (needs jq)
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/release-pr.sh"
pass=0
fail=0
command -v jq >/dev/null || { echo "jq is not installed: install it to run these tests" >&2; exit 1; }

work=$(mktemp -d "${TMPDIR:-/tmp}/release-pr-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
cp "$(dirname "$script")/lib/gh-fake.sh" "$work/bin/gh"
chmod +x "$work/bin/gh"
export GIT_CONFIG_GLOBAL=$work/gitconfig GIT_CONFIG_NOSYSTEM=1 OPEN_PR_POLL=0
export GIT_AUTHOR_DATE=2026-12-09T10:00:00Z GIT_COMMITTER_DATE=2026-12-09T10:00:00Z # fixed shas
export FAKE_WORKFLOW_SCRIPT
FAKE_WORKFLOW_SCRIPT="$(cd "$(dirname "$script")/.." && pwd)/.github/scripts/open-pr.sh"
git config --global user.name "release-pr test"
git config --global user.email "release-pr-test@example.invalid"
git config --global init.defaultBranch main

commit() { # subject path content -> a commit on main
  mkdir -p "$repo/$(dirname "$2")"
  printf '%s\n' "$3" >"$repo/$2"
  git -C "$repo" add "$2" && git -C "$repo" commit -qm "$1"
}
merged() { # n title body -> the PR as GitHub returns it once merged
  jq -n --argjson n "$1" --arg t "$2" --arg b "$3" '{number: $n, state: "closed", title: $t,
    body: $b, merged_at: "2026-12-09T10:00:00Z", head: {ref: "x"}, base: {ref: "main"}}' \
    >"$work/gh/pulls/$1.json"
}
# A release cut at #300, then on main: #401 (content and a migration), #402 (a dependency) and a
# commit with no PR number.
reset() {
  rm -rf "$work/gh" "$work/remote.git" "$work/repo"
  mkdir -p "$work/gh/pulls" "$work/gh/stacks" "$work/gh/runs"
  echo 500 >"$work/gh/next"
  git init -q --bare "$work/remote.git"
  git init -q "$work/repo"
  repo=$work/repo
  git -C "$repo" remote add origin "$work/remote.git"
  commit "feat: released already (#300)" package.json '{"dependencies": {"left-pad": "1.0.0", "gone": "2.0.0"}}'
  git -C "$repo" push -q origin main main:release
  commit "feat(sim): the dairy (#401)" packages/sim/src/content/index.ts "milk"
  commit "feat(sim): the dairy's table (#401)" supabase/migrations/0002_dairy.sql "create table dairy();"
  commit "chore(deps): bump left-pad (#402)" package.json '{"dependencies": {"left-pad": "1.1.0", "new": "3.0.0"}}'
  commit "a commit without a PR" notes.txt "x"
  git -C "$repo" push -q origin main
  merged 300 "feat: released already" "Closes #299"
  merged 401 "feat(sim): the dairy" $'Closes #390\n\nMore.'
  merged 402 "chore(deps): bump left-pad" "Part of #391"
  jq -n '[{body: "release-review: Feature slice, Content change\n$(touch pwned) second line"},
    {body: "release-review: Feature slice"}, {body: "Not release-review: Interface change"},
    {body: "release-review: `$(touch pwned)`"}]' >"$work/gh/comments_401.json"
  jq -n '[{body: "release-review: Feature slice\r\n"}]' >"$work/gh/comments_402.json"
}
run() { # args... -> code, out, err
  out=$(cd "$repo" && PATH="$work/bin:$PATH" bash "$script" "$@" 2>"$work/err")
  code=$?
  err=$(cat "$work/err")
}

ok() { pass=$((pass + 1)); }
bad() {
  fail=$((fail + 1))
  printf 'FAIL: %s\n  exit: %s\n  stdout: %s\n  stderr: %s\n' "$1" "$code" "$out" "$err"
}
has() { if [[ $out == *"$2"* ]]; then ok; else bad "$1: expected stdout to contain: $2"; fi; }
lacks() { if [[ $out != *"$2"* ]]; then ok; else bad "$1: expected stdout not to contain: $2"; fi; }
expect_code() { if [[ $code == "$1" ]]; then ok; else bad "expected exit $1"; fi; }
expect_eq() { if [[ $2 == "$3" ]]; then ok; else bad "$1: expected '$3', got '$2'"; fi; }

# --- usage and refusals ---------------------------------------------------------------------------
reset
run --help
expect_code 0
for args in "" "0.5.0" "v0.5" "v0.5.0 v0.6.0" "v0.5.0 --nope"; do
  # shellcheck disable=SC2086 # the words are the arguments
  run $args
  expect_code 2
done

# --- --dry-run: the body, read from release..main, nothing opened ---------------------------------
reset
run v0.5.0 --dry-run
expect_code 0
for s in "PRs in this release" "Release checklist" "Migrations" "Content and rules versions" \
  "Dependencies" "Admin steps"; do
  has "section $s" "## $s"$'\n'
done
has "the range" 'Release v0.5.0: `release..main`'
has "each PR with its issue" $'\n- #401 feat(sim): the dairy (issue #390)\n- #402 chore(deps): bump left-pad (issue #391)\n'
expect_eq "#401 listed once" "$(grep -c '^- #401 ' <<<"$out")" 1
has "a commit with no PR number" '- a commit with no PR number: `'
lacks "#300 is released already" "#300"
has "rows grouped, one box per PR and row" \
  $'**`Content change`**\n\n- [ ] #401 feat(sim): the dairy\n\n**`Feature slice`**\n\n- [ ] #401 feat(sim): the dairy\n- [ ] #402 chore(deps): bump left-pad\n'
has "a row is text, never run" "**\`'\$(touch pwned)'\`**"
lacks "the first line only" "second line"
lacks "only a first line that starts release-review:" "Interface change"
expect_eq "no comment ran" "$(find "$work" -name pwned)" ""
has "the migration" $'- [ ] `supabase/migrations/0002_dairy.sql`: expand/contract checked\n- [ ] Take a `supabase db dump` of production before merging\n'
has "content changed" '- `packages/sim/src/content/`: `packages/sim/src/content/index.ts`'
has "registry unchanged" '- `packages/sim/src/versions/index.ts`: unchanged'
has "dependencies, names and versions" \
  $'- `package.json`\n  - `gone` (dependencies): 2.0.0 → removed\n  - `left-pad` (dependencies): 1.0.0 → 1.1.0\n  - `new` (dependencies): added → 3.0.0\n'
has "the tag step" '`git tag -a v0.5.0` on the merge commit'
expect_eq "nothing dispatched or opened" "$(cat "$work/gh/dispatches" "$work/gh/pulls/500.json" 2>/dev/null)" ""

# --- no migration in the range: no dump line -----------------------------------------------------
reset
git -C "$repo" rm -q supabase/migrations/0002_dairy.sql
git -C "$repo" commit -qm "a migration removed" && git -C "$repo" push -q origin main
git -C "$repo" push -q origin main:release
commit "fix: a fix (#403)" apps/web/x.ts "x" && git -C "$repo" push -q origin main
merged 403 "fix: a fix" "Closes #392"
jq '.merged_at = null' "$work/gh/pulls/403.json" >"$work/t" && mv "$work/t" "$work/gh/pulls/403.json"
run v0.5.1 --dry-run
expect_code 0
has "a PR GitHub doesn't show merged" "- #403 fix: a fix (issue #392) (not merged: check it)"
has "no migrations" $'## Migrations\n\nNo new migrations.\n'
lacks "no dump line" "db dump"
has "no comments" 'No `release-review:` comments.'
has "no dependency changes" 'No changes to `package.json` or `pnpm-lock.yaml`.'

# --- opened: one PR, main onto release, as the App -----------------------------------------------
reset
run v0.5.0 --dry-run
dry=$out
run v0.5.0
expect_code 0
expect_eq "stdout is the PR number" "$out" 500
pr=$(jq -c '{user: .user.login, head: .head.ref, base: .base.ref, title}' "$work/gh/pulls/500.json")
expect_eq "the release PR" "$pr" \
  '{"user":"sunny-factory[bot]","head":"main","base":"release","title":"release: v0.5.0"}'
expect_eq "its body is the dry run's" "$(jq -r .body "$work/gh/pulls/500.json")" "$dry"
expect_eq "one dispatch" "$(wc -l <"$work/gh/dispatches")" 1

# --- nothing to release, or no release branch ----------------------------------------------------
git -C "$repo" push -q origin main:release
run v0.5.0
expect_code 2
[[ $err == *"empty: nothing to release"* ]] && ok || bad "an empty range"
reset
git -C "$repo" push -q origin --delete release
run v0.5.0 --dry-run
expect_code 2
[[ $err == *"the admin creates release"* ]] && ok || bad "no release branch"

echo "release-pr.test.sh: $pass passed, $fail failed"
((fail == 0))
