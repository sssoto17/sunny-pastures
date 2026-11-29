# shellcheck shell=bash disable=SC2034,SC2154 # shares globals with the hooks: name, here, cmd_redirs, optv
# Sourced by the PreToolUse hooks that guard writes, after lib/shell-lexer.sh; not run on its own.
# It names the paths a simple command writes, so each hook decides only which paths it refuses:
# block-coordinator-work.sh (#75: a lane's files, from the main folder) and
# factory-self-edit-guard.sh (#707: the factory's own command, routes, hooks, personas and
# settings, in a factory run; ADR-0012, D13). Moved here from block-coordinator-work.sh unchanged
# when the second hook came (code-style.md, "Shared logic").
# check_writes "$@" takes one simple command's words, as walk_commands hands them to the hook's
# check_command (with `name`, `here` and `cmd_redirs` set), and calls back into the hook:
# - check_write <word> <what> [<from dir>] [rm]: for each path written: the output redirects,
#   `tee`, `sed -i`, `perl -i`, `cp`, `mv` (its sources too: it removes them), `install`, `ln`,
#   `rm`, `unlink`, `touch`, `truncate`, `git apply` (its directory) and `patch`. `rm` marks a
#   removal (`rm`, `unlink`), which removes a link itself, not its target.
# - write_unknown <what>: for a write whose paths can't be read from the text (`sed -i` or
#   `perl -i` under xargs, which takes its files from stdin).
# - check_link_source <word> <what>, only when the hook defines it: for each source that `ln`
#   (without -s) or `cp -l` hard-links, since writing to the new name later edits the source.
# The known misses are the coordinator hook's (its header lists them). Tests: the two hooks'
# *.test.sh files, through the hook interface.

# Split the words after a command into operands and option values. $1 lists the short options
# that take a value; $2 maps long ones that take a value to a letter ("name:letter …"). Sets
# operands and optv[letter] (the last value given).
declare -A optv
split_args() {
  local takes=$1 longs=" $2 " w name letter val e re="^-[^$1]*([$1])(.*)$"
  shift 2
  operands=()
  optv=()
  while (($#)); do
    w=$1
    shift
    case $w in
      --) operands+=("$@"); break ;;
      --*)
        name=${w#--} name=${name%%=*}
        # As getopt_long: the exact name, else the one long name it is a prefix of (`--target`).
        letter=''
        if [[ $longs == *" $name:"* ]]; then
          letter=${longs#*" $name:"} letter=${letter:0:1}
        else
          for e in $longs; do [[ ${e%%:*} == "$name"* ]] && letter+=${e##*:}; done
        fi
        ((${#letter} == 1)) || continue
        if [[ $w == *=* ]]; then
          val=${w#*=}
        elif [[ $longs == *" $name:"* ]]; then
          val=${1:-}
          shift
        else
          # An abbreviation the program may read as a flag (cp --o is --one-file-system, not
          # --owner): the next word counts as its value and as an operand both.
          val=${1:-}
        fi
        optv[$letter]=$val
        ;;
      -?*)
        [[ -n $takes && $w =~ $re ]] || continue
        letter=${BASH_REMATCH[1]} val=${BASH_REMATCH[2]}
        if [[ -z $val ]]; then val=${1:-}; shift; fi
        optv[$letter]=$val
        ;;
      *) operands+=("$w") ;;
    esac
  done
}

# `sed`/`perl` words after the name: return 0 when they edit in place (`-i`), with the files in
# operands. In an option cluster, a letter in $1 takes a value (the rest of the cluster or the
# next word; `e`, `E` and `f` give the script), and a letter in $2 takes the rest of the cluster.
inplace_targets() {
  local ends=$1 rest=$2 inplace=0 script=0 w c k
  shift 2
  operands=()
  while (($#)); do
    w=$1
    shift
    case $w in
      --) operands+=("$@"); break ;;
      --in-place | --in-place=*) inplace=1 ;;
      --expression=* | --file=*) script=1 ;;
      --expression | --file) script=1; shift ;;
      --*) ;;
      -?*)
        for ((k = 1; k < ${#w}; k++)); do
          c=${w:k:1}
          [[ $c == i ]] && inplace=1 && break # the rest of the cluster is a backup suffix
          [[ -n $rest && $rest == *"$c"* ]] && break
          [[ $ends == *"$c"* ]] || continue
          [[ $c == [eEf] ]] && script=1
          ((k + 1 == ${#w})) && shift # the value is the next word
          break
        done
        ;;
      *) if ((script)); then operands+=("$w"); else script=1; fi ;;
    esac
  done
  ((inplace))
}

# `cp`/`ln` words after the name ($1 is the name): return 0 when the command makes hard links of
# its sources (`ln` without -s, `cp` with -l), which give a file a second name. A value-taking
# letter (t, S, m, o, g) ends a cluster: the rest of it is the value.
hard_links() {
  local name=$1 w c k link=0 sym=0
  shift
  for w; do
    case $w in
      --) break ;;
      --sy*) sym=1 ;; # getopt takes any unambiguous prefix: --symbolic, --symbolic-link
      --l*) link=1 ;;  # cp's --link
      --*) ;;
      -?*)
        for ((k = 1; k < ${#w}; k++)); do
          c=${w:k:1}
          [[ $c == [tSmog] ]] && break
          [[ $c == s ]] && sym=1
          [[ $c == l ]] && link=1
        done
        ;;
    esac
  done
  case $name in
    ln) ((!sym)) ;;
    cp) ((link && !sym)) ;;
    *) return 1 ;;
  esac
}

check_patch() {
  [[ " $* " == *' --dry-run '* ]] && return 0
  split_args dioprFBVzYDg 'directory:d input:i output:o strip:p reject-file:r fuzz:F prefix:B' "$@"
  local pdir=${optv[d]:-.} target
  # With -d, patch works in that directory; it writes -o, else the named file, else the patch's.
  if [[ -n ${optv[o]:-} ]]; then
    target=${optv[o]}
  elif ((${#operands[@]})); then
    target=${operands[0]}
  else
    target=.
  fi
  [[ $target == /* ]] || target=$pdir/$target
  check_write "$target" '`patch`'
}

# `git apply` writes in its directory (after `-C`), unless it only reads the patch.
check_git_apply() {
  gdir=$here
  parse_git_args "$@"
  [[ $git_sub == apply ]] || return 0
  local a readonly=0 apply=0
  for a in "${git_rest[@]}"; do
    case $a in
      --check | --stat | --numstat | --summary) readonly=1 ;;
      --apply) apply=1 ;;
    esac
  done
  ((readonly && !apply)) || check_write . '`git apply`' "$gdir"
  return 0
}

check_writes() {
  local r
  for r in "${cmd_redirs[@]}"; do check_write "$r" 'a redirect'; done
  case $name in
    git) check_git_apply "${@:2}" ;;
    tee)
      split_args '' '' "${@:2}"
      for r in "${operands[@]}"; do check_write "$r" '`tee`'; done
      ;;
    sed | perl)
      local ends=efl rest=''
      [[ $name == perl ]] && ends=eE rest=MmIlx0CdD
      if inplace_targets "$ends" "$rest" "${@:2}"; then
        # Under xargs the files come from stdin, so they can't be checked.
        ((via_xargs)) && write_unknown "\`$name -i\` through xargs"
        for r in "${operands[@]}"; do check_write "$r" "\`$name -i\`"; done
      fi
      ;;
    cp | install | ln | mv)
      split_args tSmog 'target-directory:t suffix:S mode:m owner:o group:g' "${@:2}"
      [[ -n ${optv[t]:-} ]] && check_write "${optv[t]}" "\`$name\`"
      if declare -F check_link_source >/dev/null && hard_links "$name" "${@:2}"; then
        local sources=("${operands[@]}")
        [[ -z ${optv[t]:-} ]] && ((${#sources[@]} >= 2)) && unset 'sources[-1]'
        for r in "${sources[@]}"; do check_link_source "$r" "\`$name\`"; done
      fi
      if [[ $name == cp || $name == ln || ($name == install && ! " ${*:2} " =~ \ (-d|--directory)\ ) ]]; then
        # Into a folder, each source lands at <folder>/<its name>, which may already exist.
        local dest=${optv[t]:-} into=("${operands[@]}")
        if [[ -z $dest ]] && ((${#into[@]} >= 2)); then
          dest=${into[-1]}
          unset 'into[-1]'
        fi
        if [[ -n $dest ]]; then
          for r in "${into[@]}"; do check_write "${dest%/}/${r##*/}" "\`$name\`"; done
        fi
      fi
      if [[ $name == mv ]] || [[ $name == install && " ${*:2} " =~ \ (-d|--directory)\  ]]; then
        for r in "${operands[@]}"; do check_write "$r" "\`$name\`"; done # mv removes its sources
      elif [[ -z ${optv[t]:-} ]] && ((${#operands[@]} >= 2)); then
        check_write "${operands[-1]}" "\`$name\`"
      elif [[ $name == ln && ${#operands[@]} -eq 1 ]]; then
        check_write "${operands[0]##*/}" '`ln`' # a link in the current directory
      fi
      ;;
    rm | unlink | touch | truncate)
      case $name in
        rm | unlink) split_args '' '' "${@:2}" ;;
        touch) split_args dtr 'date:d reference:r' "${@:2}" ;;
        truncate) split_args sr 'size:s reference:r' "${@:2}" ;;
      esac
      local mode=''
      [[ $name == rm || $name == unlink ]] && mode='rm'
      for r in "${operands[@]}"; do check_write "$r" "\`$name\`" "$here" "$mode"; done
      ;;
    patch) check_patch "${@:2}" ;;
    link)
      # `link <file> <new name>`: a hard link, so the source is checked too.
      split_args '' '' "${@:2}"
      ((${#operands[@]} >= 2)) || return 0
      declare -F check_link_source >/dev/null && check_link_source "${operands[0]}" '`link`'
      check_write "${operands[1]}" '`link`'
      ;;
  esac
  return 0
}
