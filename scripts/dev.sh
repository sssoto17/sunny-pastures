#!/usr/bin/env bash
# Starts the game's dev server on the local Supabase stack (#880): `pnpm dev`, run from the repo
# root after `pnpm db:start` and `pnpm db:env` (once per folder). It first checks the stack runs
# and .env's DATABASE_URL signs in (`supabase/db.sh check`, #895). `pnpm db:env` writes ./.env at the
# root, but `next dev` runs in apps/web and Next reads .env files from there only, so this hands
# the dev server every variable in ./.env through its environment. The browser's Supabase client
# reads NEXT_PUBLIC_SUPABASE_URL and NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY (ADR-0010, section 5),
# taken as `pnpm build:stack` takes them (scripts/build-for-stack.sh): from those names in .env,
# or, when one is unset or a <placeholder>, from SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY.
#
# Pattern: the same .env reader as build:stack (scripts/lib/stack-env.sh), and the values travel
# in the environment only, never in a command's arguments, which `ps` shows. This script prints
# names, never a value (CLAUDE.md, "Never print secret values"). The dev server's own output isn't
# masked, as build:stack masks the build's: `next dev` needs the terminal (colours, Ctrl+C), and
# it logs no variable's value. Rejected: a `$VAR` line in apps/web/.env.local, which @next/env
# expands before the root .env is loaded (#880), and loading the root .env from a next.config,
# which would reach `next build` and `next start` too.
# Tests: scripts/dev.test.sh
set -uo pipefail

# shellcheck source=scripts/lib/stack-env.sh
. "$(dirname "$0")/lib/stack-env.sh"

fail() {
  echo "dev: $1" >&2
  exit 1
}

[[ -f .env ]] || fail "no .env here; run it from the repo root after pnpm db:start and pnpm db:env."

# A stopped stack or a DATABASE_URL that can't sign in used to show up only in the browser, as a
# farm that wouldn't load (#895): name the step instead, before the server starts.
if ! problem=$(bash "$(dirname "$0")/../supabase/db.sh" check 2>&1); then
  fail "$problem"
fi

url_entry=$(first_set NEXT_PUBLIC_SUPABASE_URL SUPABASE_URL)
key_entry=$(first_set NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY SUPABASE_PUBLISHABLE_KEY)
[[ -n $url_entry ]] || fail ".env sets neither NEXT_PUBLIC_SUPABASE_URL nor SUPABASE_URL; did pnpm db:env run?"
[[ -n $key_entry ]] || fail ".env sets neither NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY nor SUPABASE_PUBLISHABLE_KEY; did pnpm db:env run?"

# Every NAME=value line, as read_env reads it: an empty value or a <placeholder> stays unset.
while IFS= read -r name; do
  value=$(read_env "$name")
  [[ -n $value ]] && export "$name=$value"
done < <(env_names)

export NEXT_PUBLIC_SUPABASE_URL=${url_entry#*$'\t'}
export NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=${key_entry#*$'\t'}

echo "Starting the dev server with the variables in .env: NEXT_PUBLIC_SUPABASE_URL from ${url_entry%%$'\t'*}, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from ${key_entry%%$'\t'*}. Open http://localhost:3000."
exec pnpm --filter @sunny-pastures/web dev
