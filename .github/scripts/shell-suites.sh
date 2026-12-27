#!/usr/bin/env bash
# Runs the shell scripts' test suites (#255): every *.test.sh under scripts/ and .claude/hooks/,
# found here, so a new suite is picked up without a workflow edit. Run from the repo root:
#   bash .github/scripts/shell-suites.sh
# Tests: .github/scripts/tests/shell-suites.test.mjs
# No `set -e`: a suite's exit code is collected, never acted on, so every suite runs; the summary
# decides the exit code.
set -uo pipefail

# Each folder must hold a suite: one that was moved or renamed fails here instead of dropping
# its suites out of the run.
suites=()
for root in scripts .claude/hooks; do
  found=()
  while IFS= read -r -d '' f; do found+=("$f"); done < <(
    find "$root" -type f -name '*.test.sh' -print0 2>/dev/null | sort -z
  )
  if ((${#found[@]} == 0)); then
    echo "shell-suites: no *.test.sh suite found under $root/; run it from the repo root" >&2
    exit 1
  fi
  suites+=("${found[@]}")
done

# Every suite puts its own fake gh first on PATH. One that forgets must fail here, not reach
# GitHub: a gh that refuses every call goes ahead of the real one, with no token and an empty
# config folder behind it, so the real gh has nothing to log in with either (#255). This holds
# locally too, where the admin's gh is logged in.
block=$(mktemp -d "${TMPDIR:-/tmp}/shell-suites.XXXXXX") || exit 1
trap 'rm -rf "$block"' EXIT
mkdir "$block/bin" "$block/gh-config"
cat >"$block/bin/gh" <<'EOF'
#!/usr/bin/env bash
echo "shell-suites: a suite reached the real gh (gh $1 $2 ...); put a fake gh first on its PATH" >&2
exit 97
EOF
chmod +x "$block/bin/gh"
unset GH_TOKEN GITHUB_TOKEN GH_ENTERPRISE_TOKEN GITHUB_ENTERPRISE_TOKEN
export PATH="$block/bin:$PATH" GH_CONFIG_DIR="$block/gh-config"

# The suites run side by side, one per core: one after another they outgrew the job's time limit
# (#1435). Each gets a TMPDIR of its own, so no two can meet in a temp folder. Its log goes to a
# file and is printed whole when it ends, under a lock, so logs never mix. On Actions a log folds
# into a group and a failure is annotated on the run; a local run prints plain headers.
# Args: the folder for this suite's files, the suite. Leaves "<exit code> <seconds>" in result.
cat >"$block/run-one.sh" <<'EOF'
own=$1 f=$2
mkdir -p "$own/tmp"
start=$SECONDS
TMPDIR=$own/tmp bash "$f" </dev/null >"$own/log" 2>&1
code=$?
echo "$code $((SECONDS - start))" >"$own/result"
exec 9>>"${own%/*}/print.lock"
flock 9
if [[ ${GITHUB_ACTIONS:-} == true ]]; then echo "::group::$f"; else echo "== $f"; fi
cat "$own/log"
# A log that doesn't end its last line would hide the ::endgroup:: or the header after it.
[[ -s $own/log && -n $(tail -c 1 "$own/log") ]] && echo
if [[ ${GITHUB_ACTIONS:-} == true ]]; then
  echo "::endgroup::"
  ((code == 0)) || echo "::error title=ci / scripts::$f failed"
fi
exit 0
EOF

# The largest file starts first, a stand-in for the slowest, so a long suite isn't left to run
# alone at the end. SHELL_SUITES_JOBS=1 runs one at a time, to look into a suite that fails here.
for i in "${!suites[@]}"; do
  printf '%d %s\t%s\n' "$(wc -c <"${suites[i]}")" "$block/$i" "${suites[i]}"
done | sort -rn | sed 's/^[0-9]* //' | tr '\t\n' '\0\0' |
  xargs -0 -n 2 -P "${SHELL_SUITES_JOBS:-$(nproc)}" bash "$block/run-one.sh"

# A suite with no result never ran or was killed: that is a failure, never a gap in the summary.
passed=0 failed=() rows=()
for i in "${!suites[@]}"; do
  f=${suites[i]} code='' took=0
  [[ -f $block/$i/result ]] && read -r code took <"$block/$i/result"
  if [[ $code == 0 ]]; then
    passed=$((passed + 1)) result=ok
  else
    failed+=("$f") result=FAIL
    [[ -z $code ]] && echo "shell-suites: $f left no result; it never ran or was killed" >&2
  fi
  rows+=("$(printf '%-4s %4ds  %s' "$result" "$took" "$f")")
done

echo
printf '%s\n' "${rows[@]}"
printf '%d suites: %d passed, %d failed\n' "${#suites[@]}" "$passed" "${#failed[@]}"
if ((${#failed[@]})); then
  printf 'Failed:\n'
  printf '  %s\n' "${failed[@]}"
  exit 1
fi
