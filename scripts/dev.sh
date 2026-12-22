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
# names, never a value (CLAUDE.md, "Never print secret values"), except the local art server's
# address below, which is no secret. The dev server's own output isn't masked, as build:stack masks
# the build's: `next dev` needs the terminal (colours, Ctrl+C), and it logs no variable's value. Rejected: a `$VAR` line in apps/web/.env.local, which @next/env
# expands before the root .env is loaded (#880), and loading the root .env from a next.config,
# which would reach `next build` and `next start` too.
#
# The local art (#943): the purchased sprites may not enter this public repo (#653, licence), so
# with LOCAL_ART_DIR set in .env to a folder outside it, this also serves that folder with
# python3's http.server (standard library, no dependency) on 127.0.0.1, port 3100 or
# LOCAL_ART_PORT, and hands the dev server its URL as NEXT_PUBLIC_ART_BASE_URL, in place of any in
# .env. Its answers carry `Access-Control-Allow-Origin: *`, as the storage bucket's do, since the map
# loads its pictures with crossOrigin to read their pixels (#1207, #1370); `python3 -m http.server`
# can't send that header, so a small handler does, given on stdin. The server runs in the folder, so
# the path stays out of its arguments, and a trap stops it when `pnpm dev` exits or is stopped by a
# signal (all but SIGKILL). Without LOCAL_ART_DIR, nothing here changes: the dev server is exec'd as
# before, on the placeholders. Rejected: `npx serve` or another package (a
# dependency for a dev-only convenience), and next's own public/ folder (inside the repo).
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

starting="Starting the dev server with the variables in .env: NEXT_PUBLIC_SUPABASE_URL from ${url_entry%%$'\t'*}, NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from ${key_entry%%$'\t'*}. Open http://localhost:3000."

if [[ -z $(read_env LOCAL_ART_DIR) ]]; then
  echo "$starting"
  exec pnpm --filter @sunny-pastures/web dev
fi

# --- the local art folder (#943) ----------------------------------------------------------------
# The art server's address is no secret, so this prints its port and URL, and hands the port to
# the server as its one argument; the folder's path stays out of both. python3's -I keeps the art
# folder, its working directory, off the import path.
art_dir=$(read_env LOCAL_ART_DIR)
art_port=$(read_env LOCAL_ART_PORT)
art_port=${art_port:-3100}
[[ $art_dir == "~" || $art_dir == "~/"* ]] && art_dir=$HOME${art_dir#\~}
[[ -d $art_dir ]] || fail "LOCAL_ART_DIR in .env names no folder; point it at the exported sprites, outside the repo, or empty it to use the placeholders."
[[ $art_port =~ ^0*[0-9]{1,5}$ ]] && ((10#$art_port > 0 && 10#$art_port < 65536)) ||
  fail "LOCAL_ART_PORT in .env isn't a port number; set it to a free port, or empty it for 3100."
art_port=$((10#$art_port))
command -v python3 >/dev/null || fail "LOCAL_ART_DIR needs python3 to serve the art; install it, or empty LOCAL_ART_DIR to use the placeholders."

# Something answers on the art port.
art_answers() { (exec 3<>"/dev/tcp/127.0.0.1/$art_port") 2>/dev/null; }

# Perhaps the art server of a `pnpm dev` in another terminal.
art_answers &&
  fail "port $art_port on 127.0.0.1 is in use, so the art server can't start; stop what holds it, or set LOCAL_ART_PORT in .env to a free port."

art_log=$(mktemp "${TMPDIR:-/tmp}/dev-art.XXXXXX")
art_pid=
stop_art() {
  if [[ -n $art_pid ]]; then
    kill "$art_pid" 2>/dev/null
    wait "$art_pid" 2>/dev/null
  fi
  rm -f "$art_log"
}
# Set before the server starts, so no signal falls between the two. A signal ends the script
# through exit, so the EXIT trap runs; bash runs them once `pnpm`, in the foreground, has exited.
# Only SIGKILL skips them.
trap stop_art EXIT
trap 'exit 129' HUP
trap 'exit 130' INT
trap 'exit 143' TERM
(cd "$art_dir" && exec python3 -I - "$art_port") >"$art_log" 2>&1 <<'PYTHON' &
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class ArtHandler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Access-Control-Allow-Origin", "*")
        super().end_headers()


ThreadingHTTPServer(("127.0.0.1", int(sys.argv[1])), ArtHandler).serve_forever()
PYTHON
art_pid=$!

for _ in {1..50}; do
  kill -0 "$art_pid" 2>/dev/null ||
    fail "the art server stopped as it started: $(tail -n 1 "$art_log")"
  art_answers && break
  sleep 0.1
done
# Both: what answers must be this server, not one that took the port between the check and the start.
art_answers && kill -0 "$art_pid" 2>/dev/null ||
  fail "the art server didn't start on 127.0.0.1 port $art_port within 5 seconds: $(tail -n 1 "$art_log")"

old_art=
[[ -n $(read_env NEXT_PUBLIC_ART_BASE_URL) ]] && old_art=", in place of .env's NEXT_PUBLIC_ART_BASE_URL"
export NEXT_PUBLIC_ART_BASE_URL="http://127.0.0.1:$art_port"

echo "$starting"
echo "Serving LOCAL_ART_DIR on http://127.0.0.1:$art_port as NEXT_PUBLIC_ART_BASE_URL$old_art; it stops with the dev server."
pnpm --filter @sunny-pastures/web dev
exit $?
