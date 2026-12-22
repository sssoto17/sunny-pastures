#!/usr/bin/env bash
# Tests for split-size.sh through its command line: real git, a clone of a throwaway bare origin,
# so `origin/main` is a real remote-tracking ref as in a run.
# Run: bash scripts/factory/split-size.test.sh
set -uo pipefail

here="$(cd "$(dirname "$0")" && pwd)"
script=$here/split-size.sh
pass=0
fail=0
work=$(mktemp -d "${TMPDIR:-/tmp}/split-size-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
export GIT_AUTHOR_NAME=t GIT_AUTHOR_EMAIL=t@example.com GIT_COMMITTER_NAME=t GIT_COMMITTER_EMAIL=t@example.com
export GIT_CONFIG_GLOBAL=/dev/null GIT_CONFIG_NOSYSTEM=1

reset() { # -> $repo on a branch off origin/main, which holds one 10-line file `base`
  rm -rf "$work/origin.git" "$work/repo"
  git init -q --bare -b main "$work/origin.git"
  git clone -q "$work/origin.git" "$work/repo" 2>/dev/null
  repo=$work/repo
  seq 10 >"$repo/base"
  git -C "$repo" add base && git -C "$repo" commit -qm init && git -C "$repo" push -q origin main 2>/dev/null
  git -C "$repo" switch -q -c 1-work
}
lines() { # path count: write a new file of <count> lines and commit it
  mkdir -p "$(dirname "$repo/$1")"
  seq "$2" | sed "s/^/$RANDOM /" >"$repo/$1"
  git -C "$repo" add -- "$1" && git -C "$repo" commit -qm "add $1"
}
run() { # args... -> code, out, err
  out=$(cd "$repo" && bash "$script" "$@" 2>"$work/err")
  code=$?
  err=$(cat "$work/err")
}
check() { # name command...
  if "${@:2}"; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    printf 'FAIL: %s\n  exit: %s\n  stdout: %s\n  stderr: %s\n' "$1" "$code" "$out" "$err"
  fi
}
counted() { [[ $out == "$1 counted lines against origin/main (cap 400"* ]]; }

# --- under, at and over the cap ---------------------------------------------------------------
reset
lines src/a.ts 120
run
check 'under: exits 0' test "$code" -eq 0
check 'under: prints the count' counted 120

reset
lines src/a.ts 300
lines 'docs/with space.md' 100
run
check 'at the cap (400): exits 0, Markdown counts' test "$code" -eq 0
check 'at the cap: 400 counted' counted 400

reset
lines src/a.ts 401
run
check 'over: exits 1' test "$code" -eq 1
check 'over: prints the count' counted 401
check 'over: says it is over the split size' grep -q 'over the split size' <<<"$out"

# --- what counts: added plus deleted lines, tests included -------------------------------------
reset
lines src/a.test.ts 250
git -C "$repo" rm -q base && git -C "$repo" commit -qm 'drop base'
seq 200 | sed 's/^/x/' >"$repo/src/a.test.ts" && git -C "$repo" commit -qam 'rewrite'
run
# 200 added; base's 10 deleted (the test file is new against main, so only its last form counts)
check 'added plus deleted: 210' counted 210

# --- not counted: pnpm-lock.yaml and linguist-generated files ----------------------------------
reset
lines pnpm-lock.yaml 900
lines data/out.json 900
lines nested/gen/x.sql 900
lines src/a.ts 50
printf 'data/*.json linguist-generated=true\n' >"$repo/.gitattributes"
printf 'gen/** linguist-generated\n' >"$repo/nested/.gitattributes"
git -C "$repo" add -A && git -C "$repo" commit -qm attrs
run
# 50 + the two .gitattributes lines; the lockfile and both generated files left out
check 'exclusions: exits 0' test "$code" -eq 0
check 'exclusions: lockfile and generated files left out' counted 52
check 'exclusions: names what was left out' grep -q '2700 not counted' <<<"$out"

# A nested pnpm-lock.yaml is left out too (the rule names the file, not a path); a lookalike name
# and a generated flag set false count.
reset
lines apps/x/pnpm-lock.yaml 30
lines apps/x/not-pnpm-lock.yaml 5
lines data/out.json 40
printf 'data/*.json linguist-generated=false\n' >"$repo/.gitattributes"
git -C "$repo" add -A && git -C "$repo" commit -qm attrs
run
check 'nested lockfile out; lookalike and generated=false count' counted 46

# From a subfolder: diff paths are the top's, so attributes must be read from the top too.
reset
lines sub/g.json 490
printf '/g.json linguist-generated\n' >"$repo/sub/.gitattributes"
git -C "$repo" add -A && git -C "$repo" commit -qm attrs
out=$(cd "$repo/sub" && bash "$script" 2>"$work/err")
code=$?
err=$(cat "$work/err")
check 'from a subfolder: exits 0' test "$code" -eq 0
check 'from a subfolder: the generated file left out' counted 1

# A path with a tab or a newline in it is read whole.
reset
lines $'odd\tname\nx.json' 30
printf '%s\n' '*x.json linguist-generated' >"$repo/.gitattributes"
git -C "$repo" add -A && git -C "$repo" commit -qm attrs
run
check 'odd path: read whole, so its attribute applies' counted 1

# --- a pure rename counts 0 ----------------------------------------------------------------------
reset
git -C "$repo" mv base renamed && git -C "$repo" commit -qm rename
run
check 'pure rename: 0 counted' counted 0

# --- against the merge base: main moving on doesn't count ---------------------------------------
reset
lines src/a.ts 30
git -C "$repo" switch -q main
lines src/main-only.ts 500
git -C "$repo" push -q origin main 2>/dev/null
git -C "$repo" fetch -q origin
git -C "$repo" switch -q 1-work
run
check 'merge base: only the branch counts' counted 30

# --- uncommitted work counts too: the run measures before it commits the last step --------------
reset
lines src/a.ts 30
seq 20 >"$repo/src/b.ts"
git -C "$repo" add src/b.ts
seq 15 >"$repo/base"
run
check 'uncommitted: staged and unstaged changes count' counted 55

# --- one part of a stack: against the part below, committed work only (#1113) --------------------
reset
lines src/a.ts 300
git -C "$repo" branch 1-work-p1
lines src/b.ts 250
seq 99 >"$repo/base"
run 1-work-p1 1-work
check 'a part: exits 0' test "$code" -eq 0
check 'a part: its own commits alone' grep -q '^250 counted lines against 1-work-p1 (cap 400' <<<"$out"
run origin/main 1-work-p1
check 'the lowest part: against origin/main' counted 300
git -C "$repo" checkout -q base
lines src/c.ts 151
run 1-work-p1 1-work
check 'a part over the cap: exits 1' test "$code" -eq 1
run 1-work-p1 1-none
check 'no such part: exits 2' test "$code" -eq 2

# --- refusals ------------------------------------------------------------------------------------
reset
git -C "$repo" remote remove origin
run
check 'no origin/main: exits 2' test "$code" -eq 2
check 'no origin/main: says so' grep -q 'origin/main' <<<"$err"

reset
run extra
check 'an argument: exits 2' test "$code" -eq 2
run --help
check '--help: exits 0' test "$code" -eq 0

printf '%s: %d passed, %d failed\n' "$(basename "$0")" "$pass" "$fail"
((fail == 0))
