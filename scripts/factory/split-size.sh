#!/usr/bin/env bash
# Measures the work tree's diff against origin/main the way CONSTRAINTS.md, "Split size", counts a
# PR (#783): added plus deleted lines across all files, tests and Markdown included, against the
# merge base (the PR's diff); not counted: any pnpm-lock.yaml, any file marked
# linguist-generated in any .gitattributes (read from HEAD), and a pure rename. Committed, staged
# and unstaged changes to tracked files count, so a run can measure mid-build; untracked files
# don't. Binary files count 0, as GitHub shows them.
# With `<below> <branch>` it measures one part of a stack (#1113): the commits of <branch> past its
# merge base with <below>, the part under it or origin/main, and nothing of the work tree.
# Prints one line, `<n> counted lines against origin/main (cap 400; <k> not counted)`, ending in
# `: over the split size` above the cap. The cap is CONSTRAINTS.md's; change both together.
# Exit codes: 0 at or under the cap; 1 over it; 2 can't measure (no origin/main, an argument).
# /factory runs it before finish.sh open, and finish.sh open refuses a branch over the cap.
# Run from anywhere in the work tree: paths are read from its top.
# Tests: scripts/factory/split-size.test.sh. Needs bash 4+ and git 2.40+ (check-attr --source).
set -uo pipefail

cap=400
base=origin/main

if [[ ${1:-} == -h || ${1:-} == --help ]]; then
  sed -n '2,13s/^# \{0,1\}//p' "${BASH_SOURCE[0]}"
  exit 0
fi
die() {
  echo "split-size: $1" >&2
  exit 2
}
(($# == 0 || $# == 2)) || die "takes no arguments, or <below> <branch> (see --help)"
head=HEAD against=()
if (($#)); then
  for r in "$@"; do
    git rev-parse -q --verify --end-of-options "$r^{commit}" >/dev/null || die "no commit $r"
  done
  base=$1 head=$2 against=("$2")
fi
top=$(git rev-parse --show-toplevel 2>/dev/null) && cd "$top" || die "not in a git work tree"
mb=$(git merge-base "$base" "$head" 2>/dev/null) || die "no merge base with $base: fetch origin main first"

# numstat -z: `<added>\t<deleted>\t<path>\0`; a rename: `<added>\t<deleted>\t\0<old>\0<new>\0`.
paths=() added=() deleted=()
while IFS= read -r -d '' rec; do
  a=${rec%%$'\t'*} rest=${rec#*$'\t'}
  d=${rest%%$'\t'*} p=${rest#*$'\t'}
  if [[ -z $p ]]; then
    IFS= read -r -d '' _ && IFS= read -r -d '' p || die "can't read git diff's rename record"
  fi
  [[ $a == - ]] && a=0 d=0 # binary
  paths+=("$p") added+=("$a") deleted+=("$d")
done < <(git diff --no-ext-diff --numstat -M -z "$mb" ${against[@]+"${against[@]}"} --)

declare -A generated=()
if ((${#paths[@]})); then
  # check-attr -z: `<path>\0<attribute>\0<value>\0` per path; set as `x` or `x=true` reads true/set.
  while IFS= read -r -d '' p && IFS= read -r -d '' _ && IFS= read -r -d '' v; do
    [[ $v == set || $v == true ]] && generated[$p]=1
  done < <(git check-attr -z --source "$head" linguist-generated -- "${paths[@]}")
fi

counted=0 skipped=0
for i in "${!paths[@]}"; do
  n=$((added[i] + deleted[i]))
  if [[ ${paths[i]} == pnpm-lock.yaml || ${paths[i]} == */pnpm-lock.yaml || -n ${generated[${paths[i]}]:-} ]]; then
    skipped=$((skipped + n))
  else
    counted=$((counted + n))
  fi
done

line="$counted counted lines against $base (cap $cap; $skipped not counted)"
if ((counted > cap)); then
  echo "$line: over the split size"
  exit 1
fi
echo "$line"
