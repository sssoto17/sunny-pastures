#!/usr/bin/env bash
# Builds apps/web for the local Supabase stack (#714): `pnpm build:stack`, run from the repo root
# after `pnpm db:env`. Next inlines NEXT_PUBLIC_* into the browser's bundle at build time (ADR-0010,
# section 5), so the build needs the stack's URL and publishable key. This reads them from ./.env
# and prints only their names (CLAUDE.md, "Never print secret values"), so `ci / ui`, the factory
# and a local session build the same way and no agent reads .env by hand (spike #705, check 5).
#
# Each value comes from NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY in .env,
# or, when one is unset or still a <placeholder> from .env.example, from SUPABASE_URL and
# SUPABASE_PUBLISHABLE_KEY, the names `pnpm db:env` writes. They reach the build in its
# environment, never in a command's arguments, which `ps` shows to every user, and any line of the
# build's output that holds either value shows <hidden> in its place.
# The hiding is exact-substring only: a value printed URL-encoded or split across lines would pass
# through unmasked. Both values are public in the browser bundle by design (ADR-0010, section 5).
# Tests: scripts/build-for-stack.test.sh
set -uo pipefail

# Prints the value of $1 in ./.env, surrounding quotes stripped; nothing if unset or a placeholder.
read_env() {
  local value
  # A .env saved with CRLF line ends would leave a \r on the value, inlined into the bundle.
  value=$(tr -d '\r' <.env | sed -n -E "s/^$1=\"?([^\"]*)\"?\$/\1/p" | tail -n 1)
  [[ $value == \<*\> ]] && value=
  printf '%s' "$value"
}

# Prints the first of the names given that .env sets, then a tab, then its value.
first_set() {
  local name value
  for name in "$@"; do
    value=$(read_env "$name")
    if [[ -n $value ]]; then
      printf '%s\t%s' "$name" "$value"
      return
    fi
  done
}

fail() {
  if [[ ${GITHUB_ACTIONS:-} == true ]]; then
    echo "::error title=build:stack::$1"
  fi
  echo "build-for-stack: $1" >&2
  exit 1
}

# Replaces each value with <hidden>, line by line, in bash: sed would take them in its arguments.
hide() {
  local line
  while IFS= read -r line || [[ -n $line ]]; do
    line=${line//"$url"/<hidden>}
    line=${line//"$key"/<hidden>}
    printf '%s\n' "$line"
  done
}

[[ -f .env ]] || fail "no .env here; run it from the repo root after pnpm db:env (which follows pnpm db:start and db:reset)."

url_entry=$(first_set NEXT_PUBLIC_SUPABASE_URL SUPABASE_URL)
key_entry=$(first_set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_PUBLISHABLE_KEY)
[[ -n $url_entry ]] || fail ".env sets neither NEXT_PUBLIC_SUPABASE_URL nor SUPABASE_URL; did pnpm db:env run?"
[[ -n $key_entry ]] || fail ".env sets neither NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY nor SUPABASE_PUBLISHABLE_KEY; did pnpm db:env run?"

url=${url_entry#*$'\t'}
key=${key_entry#*$'\t'}

echo "Building apps/web for the local stack: NEXT_PUBLIC_SUPABASE_URL from ${url_entry%%$'\t'*}, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from ${key_entry%%$'\t'*} in .env."
NEXT_PUBLIC_SUPABASE_URL=$url NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=$key \
  pnpm --filter @sunny-pastures/web build 2>&1 | hide
