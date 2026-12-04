# shellcheck shell=bash
# Reads ./.env as `pnpm db:env` writes it, sourced by scripts/build-for-stack.sh (`pnpm build:stack`)
# and scripts/dev.sh (`pnpm dev`, #880), so both map the stack's names to the browser's the same
# way. Neither function prints a value anywhere but its stdout, for the caller to capture.
# Tests: scripts/build-for-stack.test.sh, scripts/dev.test.sh.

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
