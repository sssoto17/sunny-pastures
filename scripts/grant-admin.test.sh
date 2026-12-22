#!/usr/bin/env bash
# Tests for scripts/grant-admin.sh (#877) with a fake curl on PATH that records its arguments and
# stdin and answers $work/status. What's checked: the request, that a missing variable is named, and
# that the key reaches curl's stdin only, never its arguments or the script's output.
# Run: bash scripts/grant-admin.test.sh
set -uo pipefail

script="$(cd "$(dirname "$0")" && pwd)/grant-admin.sh"
work=$(mktemp -d "${TMPDIR:-/tmp}/grant-admin-test.XXXXXX")
trap 'rm -rf "$work"' EXIT
mkdir "$work/bin"
cat >"$work/bin/curl" <<'FAKE'
#!/usr/bin/env bash
dir=$(dirname "$0")/..
printf '%s\n' "$*" >"$dir/args"
cat >"$dir/stdin"
echo "fake curl's stderr" >&2
[[ $(<"$dir/status") != down ]] || exit 7
cat "$dir/status"
FAKE
chmod +x "$work/bin/curl"
export PATH="$work/bin:$PATH"

id=6f0c2a3e-8a8b-4c1d-9e2f-0123456789ab
url=https://project.test
key=dummy-secret-key
pass=0 fail=0

check() { # name, then a command that must succeed
  if "${@:2}"; then pass=$((pass + 1)); else
    fail=$((fail + 1))
    echo "FAIL: $1" >&2
  fi
}
lacks() { ! grep -qF -- "$1" "$2"; }

# Runs the script with Auth answering $1, SUPABASE_URL=$2, SUPABASE_SECRET_KEY=$3 and the user id
# $4, traced as a caller's `bash -x` would; checks the exit code $5 and that the output says $6.
run() {
  rm -f "$work/args" "$work/stdin"
  printf '%s' "$1" >"$work/status"
  SUPABASE_URL=$2 SUPABASE_SECRET_KEY=$3 bash -x "$script" "$4" >"$work/out" 2>&1
  check "exit $5 for: $6" test $? -eq "$5"
  check "says: $6" grep -qF -- "$6" "$work/out"
  [[ -z $3 ]] || check "never prints the key: $6" lacks "$3" "$work/out"
}

run 200 "$url" "$key" "$id" 0 "is now an admin"
check "calls the account's admin endpoint" grep -qF -- "-X PUT" "$work/args"
check "names the account" grep -qF -- "$url/auth/v1/admin/users/$id" "$work/args"
check "sets app_metadata.role only" grep -qF -- '-d {"app_metadata":{"role":"admin"}} ' "$work/args"
check "keeps the key out of curl's arguments" lacks "$key" "$work/args"
check "sends a secret key as apikey only" test "$(<"$work/stdin")" = "apikey: $key"

run 200 "$url" eyJdummy.jwt.key "$id" 0 "is now an admin"
check "sends a legacy key as a bearer token too" grep -qx "Authorization: Bearer eyJdummy.jwt.key" "$work/stdin"

run 401 "$url" "$key" "$id" 1 "refused SUPABASE_SECRET_KEY (HTTP 401)"
run 404 "$url" "$key" "$id" 1 "no account $id"
run 500 "$url" "$key" "$id" 1 "HTTP 500"
run down "$url" "$key" "$id" 1 "couldn't reach Supabase Auth"

# Refused before any request, so curl never runs.
refuse() {
  run 200 "$1" "$2" "$3" 2 "$4"
  check "sends nothing: $4" test ! -e "$work/args"
}
refuse "$url" "" "$id" "SUPABASE_SECRET_KEY is not set"
refuse "" "$key" "$id" "SUPABASE_URL is not set"
refuse http://project.test "$key" "$id" "SUPABASE_URL must be an https origin"
refuse "https://user@project.test" "$key" "$id" "SUPABASE_URL must be an https origin"
refuse "$url" "$key"$'\nX-Other: 1' "$id" "not shaped like a key"
refuse "$url" "$key" "../users" "must be a lower-case UUID"

echo "$pass passed, $fail failed"
((fail == 0))
