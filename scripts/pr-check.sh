#!/usr/bin/env bash
# Runs every check a PR must pass before it is pushed (#768, part 1 of #764): `pnpm pr:check`, from
# the repo root or any folder of any worktree. The set is what `ci / lint`, `ci / typecheck` and
# `ci / boundaries` run and the floor guard, all without a database: typecheck, the full ESLint run,
# Prettier on code and on Markdown (`format:md`, the cause of #754 and #734), the floor guard,
# boundaries, the changed-code audit and the migration checks. Tests, coverage, benchmarks,
# determinism, the browser and acceptance tests stay in CI (and `check:task`): they take minutes or a
# database. Every check runs, even after one fails, so one run names every failure.
# Fails closed: no git repo, no pnpm or no node_modules is a failure that says how to fix it.
# Tests: scripts/pr-check.test.sh
set -uo pipefail

usage() {
  cat <<'EOF'
Usage: scripts/pr-check.sh [--base <ref>]   (or: pnpm pr:check)

Runs the pre-push checks and prints each one's name and result. Exits non-zero
naming every check that failed, with its output.

  --base <ref>  what the floor guard and the changed-code checks (audit:changed,
                db:check) compare with; default origin/main
  --help        print this and exit
EOF
}

die() {
  echo "pr-check: $1" >&2
  exit 2
}

base=origin/main
while (($#)); do
  case $1 in
    --help | -h)
      usage
      exit 0
      ;;
    --base)
      [[ -n ${2:-} ]] || die "--base needs a ref"
      base=$2
      shift 2
      ;;
    *) die "unknown argument: $1 (see --help)" ;;
  esac
done

root=$(git rev-parse --show-toplevel 2>/dev/null) || die "not inside a git repository; run it from the repo or a worktree"
cd "$root" || die "can't enter $root"
command -v pnpm >/dev/null 2>&1 || die "pnpm isn't on PATH; run \`corepack enable\` (the version is pinned in package.json), then \`pnpm install\`"
[[ -d node_modules ]] || die "no node_modules in $root; run \`pnpm install\` there first"

# Each check: its name, then the pnpm script and its arguments.
checks=(
  "typecheck|typecheck"
  "lint|lint"
  "format:check|format:check"
  "format:md|format:md"
  "guard:floor|guard:floor --base $base"
  "boundaries|boundaries"
  "audit:changed|audit:changed --base $base"
  "db:check|db:check $base"
)

log=$(mktemp "${TMPDIR:-/tmp}/pr-check.XXXXXX") || die "can't make a temp file"
trap 'rm -f "$log"' EXIT
failed=()
started=$(date +%s)
for entry in "${checks[@]}"; do
  name=${entry%%|*}
  read -ra cmd <<<"${entry#*|}"
  t=$(date +%s)
  if pnpm -s "${cmd[@]}" >"$log" 2>&1; then
    echo "$name ... ok ($(($(date +%s) - t))s)"
  else
    echo "$name ... FAILED ($(($(date +%s) - t))s)"
    cat "$log"
    failed+=("$name")
  fi
done

if ((${#failed[@]})); then
  echo "pr-check: ${#failed[@]} failed in $(($(date +%s) - started))s: ${failed[*]}"
  exit 1
fi
echo "pr-check: all ${#checks[@]} passed in $(($(date +%s) - started))s"
