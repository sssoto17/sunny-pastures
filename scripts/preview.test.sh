#!/usr/bin/env bash
# Tests for preview.sh through its command line: real git against a throwaway bare remote, and a
# fake gh that answers the PRs and Vercel's deployment from files. It never reaches GitHub.
# Run: bash scripts/preview.test.sh (needs jq)
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/preview.sh"
pass=0
fail=0
command -v jq >/dev/null || { echo "jq is not installed: install it to run these tests" >&2; exit 1; }

work=$(mktemp -d "${TMPDIR:-/tmp}/preview-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/bin"
export WORK=$work GIT_CONFIG_GLOBAL=$work/gitconfig GIT_CONFIG_NOSYSTEM=1 PREVIEW_POLL=0 PREVIEW_TIMEOUT=0
git config --global user.name "preview test"
git config --global user.email "preview-test@example.invalid"
git config --global init.defaultBranch main

cat >"$work/bin/gh" <<'GH'
#!/usr/bin/env bash
[[ $1 == api && $3 == --jq ]] || { echo "fake gh: unexpected call: $*" >&2; exit 99; }
case $2 in
  */pulls/*) file=$WORK/pulls/${2##*/}.json ;;
  */deployments\?sha=*\&environment=Preview) file=$WORK/deployments.json ;;
  */deployments/7/statuses) file=$WORK/statuses.json ;;
  *) echo "fake gh: unexpected path: $2" >&2; exit 99 ;;
esac
[[ -f $file ]] || exit 1
jq -r "$4" "$file"
GH
chmod +x "$work/bin/gh"

g() { git -C "$work/repo" "$@"; }
remote() { git -C "$work/remote.git" "$@"; }
pull() { # n state branch [repo]
  jq -n --arg s "$2" --arg h "$(g rev-parse "$3")" --arg r "${4:-sssoto17/sunny-pastures}" \
    '{state: $s, head: {sha: $h, repo: {full_name: $r}}}' >"$work/pulls/$1.json"
}
branch() { # name path content -> a branch off main with one commit, pushed
  g switch -q -c "$1" main
  mkdir -p "$(dirname "$work/repo/$2")"
  echo "$3" >"$work/repo/$2"
  g add . && g commit -qm "$1" && g push -q origin "$1"
  g switch -q main
}
vercel() { # state -> what the build of any commit reports
  echo '[{"id": 7}]' >"$work/deployments.json"
  jq -n --arg s "$1" '[{state: $s, target_url: "https://vercel.example/build"}, {state: "pending"}]' \
    >"$work/statuses.json"
}
reset() {
  rm -rf "$work/remote.git" "$work/repo" "$work/pulls"
  mkdir -p "$work/pulls"
  git init -q --bare "$work/remote.git"
  git init -q "$work/repo"
  g remote add origin "$work/remote.git"
  echo base >"$work/repo/game.txt"
  g add . && g commit -qm base && g push -q origin main main:release
  branch one one.txt one
  branch two two.txt two
  branch clash game.txt clash
  branch tables supabase/migrations/0002_new.sql "create table new();"
  # main moves on after the branches were cut
  echo later >"$work/repo/later.txt" && echo moved >"$work/repo/game.txt"
  g add . && g commit -qm later && g push -q origin main
  pull 1 open one
  pull 2 open two
  pull 3 open clash
  pull 4 open tables
  pull 5 closed one
  pull 6 open one someone/fork
  vercel success
}
run() { # args... -> code, out, err
  out=$(cd "$work/repo" && PATH="$work/bin:$PATH" bash "$script" "$@" 2>"$work/err")
  code=$?
  err=$(cat "$work/err")
}
tip() { remote rev-parse -q --verify refs/heads/preview || echo none; }

expect_eq() { # label got want
  if [[ $2 == "$3" ]]; then pass=$((pass + 1)); return; fi
  fail=$((fail + 1))
  printf "FAIL: %s\n  got:  %s\n  want: %s\n  stderr: %s\n" "$1" "$2" "$3" "${err-}"
}
expect_err() { # label text
  if [[ $err == *"$2"* ]]; then pass=$((pass + 1)); return; fi
  fail=$((fail + 1))
  printf 'FAIL: %s\n  stderr: %s\n  lacks: %s\n' "$1" "$err" "$2"
}
refused() { # label text args... -> exit 2, says why, pushes nothing
  local before
  before=$(tip)
  run "${@:3}"
  expect_eq "$1: exit" "$code" 2
  expect_err "$1: why" "$2"
  expect_eq "$1: nothing pushed" "$(tip)" "$before"
}

reset
refused "no PR" "usage:"
refused "not a number" "usage:" one
refused "a closed PR" "#5 is closed" 5
refused "a fork's PR" "from a fork" 6
refused "a conflict with main" "game.txt" 3
refused "a migration main lacks" "supabase/migrations/0002_new.sql" 4

run --dry-run 1
expect_eq "dry run: exit" "$code" 0
expect_eq "dry run: nothing pushed" "$(tip)" none

heads=$(remote for-each-ref --format='%(refname) %(objectname)')
run '#1'
first=$(tip)
expect_eq "first: exit" "$code" 0
expect_eq "first: prints the address alone" "$out" https://sunny-pastures-git-preview-sotos-playground.vercel.app
expect_eq "first: the PR merged with main" "$(remote ls-tree --name-only preview | xargs)" "game.txt later.txt one.txt"
expect_eq "first: on top of main" "$(remote rev-parse preview^)" "$(remote rev-parse main)"
expect_eq "first: no other branch moved" \
  "$(remote for-each-ref --format='%(refname) %(objectname)' | grep -v refs/heads/preview)" "$heads"
expect_eq "first: the working tree is untouched" "$(g status --porcelain)$(g branch --show-current)" main

run 1
expect_eq "again: exit" "$code" 0
expect_eq "again: no second deployment" "$(tip)" "$first"

refused "another open PR holds it" "#1 is on the preview" 2
run --replace 2
expect_eq "replace: exit" "$code" 0
expect_eq "replace: only the new PR" "$(remote ls-tree --name-only preview | xargs)" "game.txt later.txt two.txt"
expect_eq "replace: a fast-forward" "$(remote rev-parse preview^)" "$first"
pull 2 closed two
run 1
expect_eq "a closed PR gives the address up" "$code" 0

reset
vercel failure
run 1
expect_eq "failed build: exit" "$code" 1
expect_err "failed build: the link" "https://vercel.example/build"
expect_eq "failed build: no address" "$out" ""
echo '[]' >"$work/deployments.json"
run 1
expect_eq "no deployment: exit" "$code" 1
expect_err "no deployment: says so" "no finished Vercel deployment"

echo "$pass passed, $fail failed"
((fail == 0))
