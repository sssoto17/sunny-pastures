#!/usr/bin/env bash
# Tests for scripts/dev.sh (`pnpm dev`, #880) through its command line, in a throwaway folder under
# $TMPDIR. `pnpm` is a fake on PATH: it records its arguments and the variables it was given, and
# exits 3 when $work/fail-dev exists. What's checked: the web app's dev script gets every variable
# of a fixture .env with dummy values, plus the stack's URL and publishable key under the
# NEXT_PUBLIC_* names the browser reads, and no value appears in the script's output or in any
# command's arguments. `supabase` and `psql` are fakes too, for the stack check (#895): a stopped
# stack or a DATABASE_URL that can't sign in names the step to run and starts nothing. The local art
# server (#943) runs for real: `python3` is a wrapper that records its arguments and runs the real
# one, on a free port, over a throwaway folder holding a text file named like a sprite (never art),
# and the fake pnpm fetches that file from NEXT_PUBLIC_ART_BASE_URL, as the browser would.
# Run: bash scripts/dev.test.sh
set -uo pipefail

script="$(cd "$(dirname "$0")/.." && pwd)/scripts/dev.sh"
pass=0
fail=0

real_python=$(command -v python3) || {
  echo "dev.test: needs python3, as LOCAL_ART_DIR does" >&2
  exit 1
}
work=$(mktemp -d "${TMPDIR:-/tmp}/dev-test.XXXXXX")
blocker=
trap '[[ -n $blocker ]] && kill "$blocker" 2>/dev/null; rm -rf "$work"' EXIT
mkdir -p "$work/bin" "$work/repo" "$work/art"

cat >"$work/bin/pnpm" <<'FAKE'
#!/usr/bin/env bash
dir=$(dirname "$0")/..
printf '%s\n' "$*" >"$dir/pnpm-args"
for name in NEXT_PUBLIC_SUPABASE_URL NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY DATABASE_URL SUPABASE_URL SUPABASE_PUBLISHABLE_KEY NEXT_PUBLIC_ART_BASE_URL; do
  printf '%s=%s\n' "$name" "${!name-<unset>}"
done >"$dir/pnpm-env"
# The art server, as the browser would ask it: the status line, headers and body of one sprite's file.
if [[ ${NEXT_PUBLIC_ART_BASE_URL-} =~ ^http://127\.0\.0\.1:([0-9]+)$ ]] &&
  exec 3<>"/dev/tcp/127.0.0.1/${BASH_REMATCH[1]}"; then
  printf 'GET /wheat.webp HTTP/1.0\r\n\r\n' >&3
  tr -d '\r' <&3 >"$dir/pnpm-art"
  exec 3<&-
  # Another loopback address: a server bound to every address would answer there too.
  (exec 3<>"/dev/tcp/127.0.0.2/${BASH_REMATCH[1]}") 2>/dev/null && touch "$dir/pnpm-art-elsewhere"
fi
# `pnpm dev` stopped by a signal (Ctrl+C, a closed terminal): dev.sh is this process's parent,
# unless it exec'd pnpm, when the parent is the suite itself and must not be signalled.
if [[ -f $dir/signal-dev ]]; then
  ps -o args= -p "$PPID" | grep -q 'dev\.sh' && kill -TERM "$PPID" && touch "$dir/signal-sent"
  exit 0
fi
if [[ -f $dir/fail-dev ]]; then
  exit 3
fi
FAKE
# The art server's python3: records its arguments, then runs the real one.
printf '#!/usr/bin/env bash\nprintf "%%s\\n" "$*" >"$(dirname "$0")/../python-args"\nexec %q "$@"\n' \
  "$real_python" >"$work/bin/python3"
# The stack check (`supabase/db.sh check`, #895): supabase status fails when $work/stack-stopped
# exists; psql fails, as a wrong password does, when $work/fail-psql exists.
cat >"$work/bin/supabase" <<'FAKE'
#!/usr/bin/env bash
[[ -f $(dirname "$0")/../stack-stopped ]] && exit 1
exit 0
FAKE
cat >"$work/bin/psql" <<'FAKE'
#!/usr/bin/env bash
dir=$(dirname "$0")/..
cat >/dev/null
if [[ -f $dir/fail-psql ]]; then
  echo 'psql: error: FATAL:  password authentication failed for user "game_api"' >&2
  exit 2
fi
FAKE
chmod +x "$work/bin/pnpm" "$work/bin/supabase" "$work/bin/psql" "$work/bin/python3"
export PATH="$work/bin:$PATH"

check() {
  if [[ $2 == ok ]]; then
    pass=$((pass + 1))
  else
    fail=$((fail + 1))
    echo "FAIL: $1" >&2
  fi
}

# Dummy values. Each publishable key is built at runtime from a short word, so no literal in this
# file looks like a secret to gitleaks (as in scripts/build-for-stack.test.sh).
dummy_publishable() { printf 'sb_publishable_%s%s%s' "$1" "$1" "$1"; }
url=http://dummy-stack-host.invalid:61234
pub=$(dummy_publishable farmdummy)
next_url=http://dummy-next-host.invalid:61235
next_pub=$(dummy_publishable bakedummy)
db=postgresql://game_api:dummypw0123@127.0.0.1:55322/postgres

run_dev() {
  rm -f "$work/pnpm-args" "$work/pnpm-env" "$work/pnpm-art" "$work/pnpm-art-elsewhere" "$work/python-args"
  (cd "$work/repo" && bash "$script") >"$work/out" 2>&1
  status=$?
}

# The variable $1 reached the dev script with the value $2.
got() { grep -qxF "$1=$2" "$work/pnpm-env"; }

# None of the values given appears in the output or in pnpm's arguments, whole or in part.
hidden() {
  local args=() v
  for v in "$@"; do args+=(-e "$v" -e "${v: -8}"); done
  ! grep -qF "${args[@]}" "$work/out" && ! grep -qsF "${args[@]}" "$work/pnpm-args"
}

# --- .env as `pnpm db:env` writes it ------------------------------------------------------------
printf 'DATABASE_URL=%s\nSUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' "$db" "$url" "$pub" >"$work/repo/.env"
run_dev
check "exits 0 when the dev server stops cleanly" "$([[ $status -eq 0 ]] && echo ok)"
check "runs @sunny-pastures/web's dev script" "$(grep -qx -- '--filter @sunny-pastures/web dev' "$work/pnpm-args" && echo ok)"
check "hands the server every variable in .env" \
  "$(got DATABASE_URL "$db" && got SUPABASE_URL "$url" && got SUPABASE_PUBLISHABLE_KEY "$pub" && echo ok)"
check "hands the browser SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY as NEXT_PUBLIC_*" \
  "$(got NEXT_PUBLIC_SUPABASE_URL "$url" && got NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY "$pub" && echo ok)"
check "shows no value" "$(hidden "$db" "$url" "$pub" && echo ok)"
check "names where each NEXT_PUBLIC_* value came from" \
  "$(grep -q 'NEXT_PUBLIC_SUPABASE_URL from SUPABASE_URL' "$work/out" && grep -q 'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY from SUPABASE_PUBLISHABLE_KEY' "$work/out" && echo ok)"

# --- the NEXT_PUBLIC_* names in .env win; quotes stripped; an empty value stays empty ------------
printf 'DATABASE_URL=%s\nSUPABASE_URL="%s"\nSUPABASE_PUBLISHABLE_KEY=%s\nNEXT_PUBLIC_SUPABASE_URL="%s"\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=%s\nNEXT_PUBLIC_ART_BASE_URL=\n' \
  "$db" "$url" "$pub" "$next_url" "$next_pub" >"$work/repo/.env"
run_dev
check "prefers NEXT_PUBLIC_* in .env, quotes stripped" \
  "$(got NEXT_PUBLIC_SUPABASE_URL "$next_url" && got NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY "$next_pub" && got SUPABASE_URL "$url" && echo ok)"
check "passes an empty optional variable as unset" "$(got NEXT_PUBLIC_ART_BASE_URL '<unset>' && echo ok)"
check "shows none of the four values" "$(hidden "$url" "$pub" "$next_url" "$next_pub" && echo ok)"

# --- placeholders from .env.example and CRLF line ends -------------------------------------------
printf 'DATABASE_URL=%s\r\nNEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable key>\r\nSUPABASE_URL=%s\r\nSUPABASE_PUBLISHABLE_KEY=%s\r\n' \
  "$db" "$url" "$pub" >"$work/repo/.env"
run_dev
check "falls back past a <placeholder> to SUPABASE_PUBLISHABLE_KEY, without carriage returns" \
  "$([[ $status -eq 0 ]] && got NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY "$pub" && got SUPABASE_URL "$url" && echo ok)"

# --- the dev server fails -----------------------------------------------------------------------
printf 'DATABASE_URL=%s\nSUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' "$db" "$url" "$pub" >"$work/repo/.env"
touch "$work/fail-dev"
run_dev
rm -f "$work/fail-dev"
check "exits with the dev server's failure" "$([[ $status -eq 3 ]] && echo ok)"

# --- an incomplete .env -------------------------------------------------------------------------
printf 'DATABASE_URL=%s\nSUPABASE_URL=%s\n' "$db" "$url" >"$work/repo/.env"
run_dev
check "fails without a publishable key, and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && echo ok)"
check "names the missing key and db:env, without a value" \
  "$(grep -q 'SUPABASE_PUBLISHABLE_KEY' "$work/out" && grep -q 'pnpm db:env' "$work/out" && hidden "$db" "$url" && echo ok)"

rm -f "$work/repo/.env"
run_dev
check "fails without a .env, and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && grep -q 'pnpm db:env' "$work/out" && echo ok)"

# --- the stack check (#895): name the missing step instead of a farm that won't load -------------
printf 'DATABASE_URL=%s\nSUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' "$db" "$url" "$pub" >"$work/repo/.env"
touch "$work/stack-stopped"
run_dev
rm -f "$work/stack-stopped"
check "with the stack stopped, names pnpm db:start and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && grep -q 'pnpm db:start' "$work/out" && hidden "$db" "$url" "$pub" && echo ok)"

touch "$work/fail-psql"
run_dev
rm -f "$work/fail-psql"
check "when .env's DATABASE_URL can't sign in (a reset, another folder's password), names pnpm db:env and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && grep -q 'pnpm db:env' "$work/out" && echo ok)"
check "shows neither psql's error nor any value" \
  "$(! grep -q 'FATAL' "$work/out" && hidden "$db" "$url" "$pub" && echo ok)"

printf 'SUPABASE_URL=%s\nSUPABASE_PUBLISHABLE_KEY=%s\n' "$url" "$pub" >"$work/repo/.env"
run_dev
check "with no game_api DATABASE_URL in .env, names pnpm db:env and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args ]] && grep -q 'pnpm db:env' "$work/out" && echo ok)"

# --- the local art folder (#943) ----------------------------------------------------------------
# A free port on the loopback, so the suite never meets a dev server's art server on its default.
free_port() {
  "$real_python" -c 'import socket; s = socket.socket(); s.bind(("127.0.0.1", 0)); print(s.getsockname()[1])'
}
# Something answers on 127.0.0.1:$1.
listening() { (exec 3<>"/dev/tcp/127.0.0.1/$1") 2>/dev/null; }

art=$work/art
port=$(free_port)
printf 'a text file named like a sprite, not art\n' >"$art/wheat.webp"
base="DATABASE_URL=$db"$'\n'"SUPABASE_URL=$url"$'\n'"SUPABASE_PUBLISHABLE_KEY=$pub"

# Not configured: the checks above ran without LOCAL_ART_DIR; this one keeps .env.example's placeholder.
printf '%s\nLOCAL_ART_DIR=</path/to/exported/sprites>\n' "$base" >"$work/repo/.env"
run_dev
check "without LOCAL_ART_DIR, starts no art server and leaves the placeholders" \
  "$([[ $status -eq 0 && ! -f $work/python-args ]] && got NEXT_PUBLIC_ART_BASE_URL '<unset>' && ! grep -qi 'art server' "$work/out" && echo ok)"

printf '%s\nLOCAL_ART_DIR=%s\nLOCAL_ART_PORT=%s\n' "$base" "$art" "$port" >"$work/repo/.env"
run_dev
check "with LOCAL_ART_DIR, the dev server gets the art server's URL as NEXT_PUBLIC_ART_BASE_URL" \
  "$([[ $status -eq 0 ]] && got NEXT_PUBLIC_ART_BASE_URL "http://127.0.0.1:$port" && echo ok)"
check "the art server serves the folder's files while the dev server runs" \
  "$(grep -qx 'HTTP/1.0 200 OK' "$work/pnpm-art" && grep -qx 'a text file named like a sprite, not art' "$work/pnpm-art" && echo ok)"
check "the art server's answers let another origin read them, as the map's crossOrigin images need (#1370)" \
  "$(grep -qix 'Access-Control-Allow-Origin: \*' "$work/pnpm-art" && echo ok)"
check "the art server answers on 127.0.0.1 only" "$([[ -f $work/pnpm-art && ! -f $work/pnpm-art-elsewhere ]] && echo ok)"
check "the art server is python3 with only the port as its argument, never the folder" \
  "$(grep -qx -- "-I - $port" "$work/python-args" && ! grep -qF "$art" "$work/python-args" && echo ok)"
check "stops the art server when pnpm dev exits" "$(! listening "$port" && echo ok)"
check "names the art server's address, but not the folder or any other value" \
  "$(grep -q "LOCAL_ART_DIR on http://127.0.0.1:$port" "$work/out" && hidden "$art" "$db" "$url" "$pub" && echo ok)"

printf '%s\nLOCAL_ART_DIR=~/art\nLOCAL_ART_PORT=0%s\n' "$base" "$port" >"$work/repo/.env"
HOME=$work run_dev
check "reads a LOCAL_ART_DIR under ~ and a port with a leading zero" \
  "$([[ $status -eq 0 ]] && grep -qx 'HTTP/1.0 200 OK' "$work/pnpm-art" && ! listening "$port" && echo ok)"

printf '%s\nNEXT_PUBLIC_ART_BASE_URL=https://bucket.invalid/art\nLOCAL_ART_DIR=%s\nLOCAL_ART_PORT=%s\n' "$base" "$art" "$port" >"$work/repo/.env"
run_dev
check "the local folder wins over a NEXT_PUBLIC_ART_BASE_URL in .env, and says so" \
  "$(got NEXT_PUBLIC_ART_BASE_URL "http://127.0.0.1:$port" && grep -q 'in place of .env.s NEXT_PUBLIC_ART_BASE_URL' "$work/out" && hidden https://bucket.invalid/art && echo ok)"

printf '%s\nLOCAL_ART_DIR=%s\nLOCAL_ART_PORT=%s\n' "$base" "$art" "$port" >"$work/repo/.env"
touch "$work/fail-dev"
run_dev
rm -f "$work/fail-dev"
check "exits with the dev server's failure, and stops the art server" \
  "$([[ $status -eq 3 ]] && ! listening "$port" && echo ok)"

touch "$work/signal-dev"
rm -f "$work/signal-sent"
run_dev
rm -f "$work/signal-dev"
check "stops the art server when pnpm dev is stopped by a signal, exiting as the signal says" \
  "$([[ -f $work/signal-sent && $status -eq 143 && -f $work/python-args ]] && ! listening "$port" && echo ok)"

printf '%s\nLOCAL_ART_DIR=%s\nLOCAL_ART_PORT=%s\n' "$base" "$work/no-such-folder" "$port" >"$work/repo/.env"
run_dev
check "with a LOCAL_ART_DIR that names no folder, fails and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args && ! -f $work/python-args ]] && echo ok)"
check "names LOCAL_ART_DIR, but not the path" \
  "$(grep -q 'LOCAL_ART_DIR' "$work/out" && hidden "$work/no-such-folder" && echo ok)"

# Something else on the port: a server of the suite's own, stopped by the EXIT trap if a check fails.
"$real_python" -m http.server --bind 127.0.0.1 "$port" >/dev/null 2>&1 &
blocker=$!
for _ in {1..50}; do listening "$port" && break; sleep 0.1; done
printf '%s\nLOCAL_ART_DIR=%s\nLOCAL_ART_PORT=%s\n' "$base" "$art" "$port" >"$work/repo/.env"
run_dev
check "with the art port in use, fails before the dev server starts, naming the port and LOCAL_ART_PORT" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args && ! -f $work/python-args ]] && grep -q "port $port" "$work/out" && grep -q 'LOCAL_ART_PORT' "$work/out" && echo ok)"
check "leaves the port's own server running" "$(listening "$port" && echo ok)"
kill "$blocker" 2>/dev/null
wait "$blocker" 2>/dev/null
blocker=

printf '%s\nLOCAL_ART_DIR=%s\nLOCAL_ART_PORT=not-a-port\n' "$base" "$art" >"$work/repo/.env"
run_dev
check "with a LOCAL_ART_PORT that isn't a port number, fails and starts nothing" \
  "$([[ $status -ne 0 && ! -f $work/pnpm-args && ! -f $work/python-args ]] && grep -q 'LOCAL_ART_PORT' "$work/out" && echo ok)"

echo "dev: $pass passed, $fail failed"
((fail == 0))
