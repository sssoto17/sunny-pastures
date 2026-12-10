#!/usr/bin/env bash
# Opens the release PR, main onto release, as sunny-factory[bot] (ADR-0002, "Release gate", D7.1,
# which #983 adds; #986). It writes a body that gathers the release checklist from release..main, as origin has them,
# and opens it with scripts/open-pr.sh --release. It only reads: it never merges, tags or approves.
# The PRs are the squash merges in the range, found by their subject's "(#N)" and read over REST
# (the cloud proxy refuses GraphQL). A PR comment is data: only a first line that starts
# "release-review:" is read, split into its rows, and each row printed in a code span, never run.
# Any commenter's row counts: a row only adds a box for the admin to tick.
# Tests: scripts/release-pr.test.sh. Needs bash 4+, git, jq and an authenticated gh.
set -euo pipefail
shopt -s inherit_errexit

P=repos/sssoto17/sunny-pastures
here=$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)

usage() {
  cat >&2 <<'EOF'
usage: scripts/release-pr.sh <version> [--dry-run]

  Opens the release PR, main onto release, titled "release: <version>" (v0.5.0, say), as
  sunny-factory[bot], and prints its number. Its body lists, for release..main on origin: the PRs,
  their release-review: rows as a checklist, new migrations, content and rules-version changes,
  dependency changes and the admin's steps. The admin reviews, merges and tags it.
  --dry-run  print the body, open nothing.
Exit codes: 0 opened (or printed); 1 a git or gh command failed; 2 refused, nothing opened.
EOF
}

die() { # code message
  printf 'release-pr: %s\n' "$2" >&2
  exit "$1"
}

version="" dry=0
while (($#)); do
  case $1 in
    -h | --help) usage; exit 0 ;;
    --dry-run) dry=1 ;;
    -*) usage; die 2 "unknown option: $1" ;;
    *) [[ -z $version ]] || { usage; die 2 "one version only"; }; version=$1 ;;
  esac
  shift
done
[[ $version =~ ^v[0-9]+\.[0-9]+\.[0-9]+$ ]] ||
  { usage; die 2 "the version '$version' isn't v<major>.<minor>.<patch>, such as v0.5.0"; }

main=refs/remotes/origin/main rel=refs/remotes/origin/release
git fetch -q origin "+refs/heads/main:$main" "+refs/heads/release:$rel" ||
  die 2 "couldn't fetch main and release from origin; the admin creates release (ADR-0002, \"Release gate\")"
range=$rel..$main since=$rel...$main # since: what main changed after the fork point
fork=$(git merge-base "$rel" "$main")
[[ -n $(git rev-list -n1 "$range") ]] || die 2 "$range is empty: nothing to release"

# --- the PRs ------------------------------------------------------------------------------------
prs=() unnumbered=()
declare -A titles=() seen=()
while IFS=$'\t' read -r sha subject; do
  if [[ ! $subject =~ \(#([0-9]+)\)$ ]]; then unnumbered+=("${sha:0:7} $subject"); continue; fi
  n=${BASH_REMATCH[1]}
  [[ -v seen[$n] ]] || prs+=("$n") # a PR merged twice (a revert, a reland) is one PR
  seen[$n]=1
done < <(git log --reverse --format='%H%x09%s' "$range")

pr_lines=() rows=()
for n in ${prs[@]+"${prs[@]}"}; do
  pr=$(gh api "$P/pulls/$n") || die 1 "couldn't read PR #$n"
  titles[$n]=$(jq -r .title <<<"$pr")
  pr_lines+=("$(jq -r '"- #\(.number) \(.title)" + ([(.body // "")
    | scan("(?i)(?<![a-z])(?:close[sd]?|fix(?:e[sd])?|resolve[sd]?|part of):?\\s+#([0-9]+)")[0]]
    | if length > 0 then " (issue #\(.[0]))" else "" end)
    + if .merged_at == null then " (not merged: check it)" else "" end' <<<"$pr")")
  page=1
  while :; do # every comment, a page of 100 at a time
    got=$(gh api "$P/issues/$n/comments?per_page=100&page=$page") || die 1 "couldn't read #$n's comments"
    while IFS= read -r row; do
      row=${row//\`/\'} row=${row#"${row%%[![:space:]]*}"} row=${row%"${row##*[![:space:]]}"}
      [[ -n $row ]] && rows+=("${row:0:80}"$'\t'"$n")
    done < <(jq -r '.[] | (.body // "") | split("\n")[0] | rtrimstr("\r")
      | select(startswith("release-review:")) | ltrimstr("release-review:") | split(",")[]
      | gsub("[[:cntrl:]]"; "")' <<<"$got")
    (($(jq length <<<"$got") == 100)) || break
    page=$((page + 1))
  done
done

# --- the body -----------------------------------------------------------------------------------
body=$(mktemp "${TMPDIR:-/tmp}/release-pr.XXXXXX")
trap 'rm -f "$body"' EXIT
changed() { git diff --name-only "$since" -- "$@"; }
{
  printf 'Release %s: `release..main`, %s onto %s, %d PRs.\n\n' "$version" \
    "$(git rev-parse --short "$main")" "$(git rev-parse --short "$rel")" "${#prs[@]}"

  echo "## PRs in this release"
  echo
  if ((${#prs[@]})); then printf '%s\n' "${pr_lines[@]}"; else echo "No merged PRs."; fi
  for c in ${unnumbered[@]+"${unnumbered[@]}"}; do printf -- '- a commit with no PR number: `%s`\n' "${c//\`/\'}"; done

  printf '\n## Release checklist\n\nEach `release-review:` row on these PRs, one box per PR and row.\n'
  last=""
  while IFS=$'\t' read -r row n; do
    [[ $row == "$last" ]] || printf '\n**`%s`**\n\n' "$row"
    last=$row
    printf -- '- [ ] #%s %s\n' "$n" "${titles[$n]}"
  done < <(((${#rows[@]})) && printf '%s\n' "${rows[@]}" | sort -t$'\t' -k1,1 -k2,2n -u)
  [[ -n $last ]] || printf '\nNo `release-review:` comments.\n'

  printf '\n## Migrations\n\n'
  mapfile -t migrations < <(git diff --name-only --diff-filter=A "$since" -- supabase/migrations/)
  for m in ${migrations[@]+"${migrations[@]}"}; do printf -- '- [ ] `%s`: expand/contract checked\n' "$m"; done
  if ((${#migrations[@]})); then
    echo '- [ ] Take a `supabase db dump` of production before merging'
  else
    echo "No new migrations."
  fi

  printf '\n## Content and rules versions\n\n'
  for path in packages/sim/src/content/ packages/sim/src/versions/index.ts; do
    files=$(changed "$path" | sed 's/.*/`&`/' | paste -sd, - | sed 's/,/, /g')
    printf -- '- `%s`: %s\n' "$path" "${files:-unchanged}"
  done

  printf '\n## Dependencies\n\n'
  mapfile -t manifests < <(changed ':(glob)**/package.json' pnpm-lock.yaml)
  for f in ${manifests[@]+"${manifests[@]}"}; do
    if [[ $f == pnpm-lock.yaml ]]; then echo '- `pnpm-lock.yaml` changed'; continue; fi
    deps=$(jq -rn --argjson a "$(git show "$fork:$f" 2>/dev/null || echo '{}')" \
      --argjson b "$(git show "$main:$f" 2>/dev/null || echo '{}')" '
      "dependencies", "devDependencies", "peerDependencies", "optionalDependencies" | . as $k
      | (($a[$k] // {}) + ($b[$k] // {}) | keys[]) as $n | [$a[$k][$n]?, $b[$k][$n]?]
      | select(.[0] != .[1]) | "  - `\($n)` (\($k)): \(.[0] // "added") → \(.[1] // "removed")"')
    printf -- '- `%s`%s\n' "$f" "${deps:+$'\n'$deps}"
    [[ -n $deps ]] || echo "  - no dependency changed (other fields did)"
  done
  ((${#manifests[@]})) || echo "No changes to \`package.json\` or \`pnpm-lock.yaml\`."

  printf '\n## Admin steps\n\n'
  echo "- [ ] Read the release reviewer's verdict"
  echo "- [ ] Tried \`main\`'s staging build"
  echo "- [ ] Ran Lighthouse on staging"
  echo "- [ ] After the merge, tagged it: \`git tag -a $version\` on the merge commit, then pushed the tag"
} >"$body"

if ((dry)); then
  cat "$body"
  exit 0
fi
"$here/open-pr.sh" --release "$version" "$body"
