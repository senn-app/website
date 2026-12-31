#!/bin/sh
# Installs Senn, a free checkup for your Linux server: https://getsenn.dev
#
#   curl -fsSL https://getsenn.dev/install.sh | sh
#
# What it does:
# - It loads the newest Senn from its releases on GitHub, over https only.
# - It compares the file with the checksum in the same release, and stops when they differ.
# - As root it installs to /usr/local/bin/senn, with any other account to ~/.local/bin/senn.
#   Running the line above again updates it. It replaces that one file, unless it is a link; then it stops.
#
# What it doesn't do:
# - It doesn't start Senn, and it makes no timer and no service.
# - It never calls sudo, and it doesn't change your PATH or your .profile.
# - It keeps nothing else. What it loads goes to a temporary folder, and it deletes that at the end.
#
# The checksum finds a broken download. It comes from the same place as the file, so it does not find
# somebody who took over the release. GitHub's tool gh, signed in, can tell you more: that the file was
# built on GitHub, in the repository of Senn. It does not tell you whether the code is good. Best run it
# on another computer, with a copy of the installed file:
#
#   gh attestation verify senn --repo senn-app/senn
#
# To install a certain version instead of the newest:
#
#   curl -fsSL https://getsenn.dev/install.sh | SENN_VERSION=0.1.0 sh
#   curl -fsSL https://getsenn.dev/install.sh | sudo SENN_VERSION=0.1.0 sh

# The shell reads up to the last bracket before it runs anything. So a download that is cut off runs nothing.
{
set -u
umask 022
LC_ALL=C
export LC_ALL

releases=https://github.com/senn-app/senn/releases
# The oldest glibc that Senn runs with is 2.29. The program promises it in .github/scripts/glibc.sh.
oldest_minor=29

# All that has to go away at the end, however it ends.
work=''
new=''
made_folder=''
made_parent=''
is_root=0
sudo_prefix=''

say() {
  printf '%s\n' "$@"
}

stop() {
  trap '' HUP INT QUIT PIPE TERM
  say "$@" 'Nothing was installed.' >&2
  exit 1
}

clean() {
  trap '' HUP INT QUIT PIPE TERM
  [ -z "$new" ] || rm -f -- "$new"
  [ -z "$work" ] || rm -rf -- "$work"
  [ -z "$made_folder" ] || rmdir -- "$made_folder" 2>/dev/null || :
  [ -z "$made_parent" ] || rmdir -- "$made_parent" 2>/dev/null || :
}

interrupted() {
  trap '' HUP INT QUIT PIPE TERM
  say '' 'Stopped. Nothing was installed.' >&2
  exit "$1"
}

# As mktemp, but it cannot be stopped between making something and saying its name. We could not delete it then.
# A stop that comes in this moment counts right after.
make_temporary() {
  trap '' HUP INT QUIT PIPE TERM
  mktemp "$@"
}

need_tools() {
  for tool in "$@"; do
    command -v "$tool" >/dev/null || stop "This script needs $tool, and it is not here. Install it, then try again."
  done
}

# Sets "file", the name of the file for this system. Stops on a system that Senn doesn't run on.
look_at_system() {
  need_tools uname getconf
  system=$(uname -s)
  [ "$system" = Linux ] || stop "Senn runs on Linux only. This system is $system."

  processor=$(uname -m)
  case $processor in
    x86_64) file=senn-linux-x64 ;;
    aarch64) file=senn-linux-arm64 ;;
    *) stop "Senn runs on x86_64 and aarch64 only. This processor is $processor." ;;
  esac

  # Only glibc answers this, with "glibc 2.39".
  libc=$(getconf GNU_LIBC_VERSION 2>/dev/null) || libc=''
  case $libc in
    'glibc '[0-9]*.[0-9]*) ;;
    *)
      for musl in /lib/ld-musl-*; do
        [ ! -e "$musl" ] || stop 'Senn needs the C library glibc. This system has musl, as Alpine does.'
      done
      stop 'Senn needs the C library glibc. We could not find it on this system.'
      ;;
  esac
  version=${libc#glibc }
  major=${version%%.*}
  minor=${version#*.}
  minor=${minor%%[!0-9]*}
  case $major.$minor in
    .* | *. | *[!0-9.]* | *.*.*) stop "We could not read the version of glibc here. It says: $libc" ;;
  esac
  if [ "$major" -lt 2 ] || { [ "$major" -eq 2 ] && [ "$minor" -lt "$oldest_minor" ]; }; then
    stop "Senn needs glibc 2.$oldest_minor or newer. This system has $version." \
      'Ubuntu has it from 20.04 on, and Debian from 11 on.'
  fi

  # A 32-bit system can run on a 64-bit processor. There Senn would not start.
  [ "$(getconf LONG_BIT)" = 64 ] || stop 'Senn needs a 64-bit system. This one is 32-bit, on a 64-bit processor.'
}

# True when $1 is three numbers separated by dots, such as 0.1.0.
valid_version() {
  case $1 in
    '' | *[!0-9.]* | .* | *. | *..* | *.*.*.*) return 1 ;;
    *.*.*) return 0 ;;
    *) return 1 ;;
  esac
}

# Checks SENN_VERSION if set. The newest release is looked up later, once traps are in place.
check_wish() {
  wish=${SENN_VERSION:-}
  [ -z "$wish" ] || valid_version "$wish" || stop "SENN_VERSION has to be three numbers, such as 0.1.0. It is: $SENN_VERSION"
}

# Sets "from" and "release". Looks up releases/latest once so both files come from the same release.
choose_release() {
  if [ -z "$wish" ]; then
    latest=$(curl -q --fail --silent --show-error --head --location --proto '=https' --proto-redir '=https' --tlsv1.2 \
      --connect-timeout 30 --speed-limit 1 --speed-time 30 \
      --output /dev/null --write-out '%{url_effective}' -- "$releases/latest") \
      || stop "We could not find the newest release at $releases/latest"
    case $latest in
      "$releases/tag/v"*) wish=${latest#"$releases/tag/v"} ;;
      *) stop "We could not find the newest release at $releases/latest" ;;
    esac
    valid_version "$wish" || stop "The newest release has a version we cannot read: $wish"
  fi
  from=$releases/download/v$wish
  release="version $wish"
}

# Sets "folder", "target", "is_root" and "sudo_prefix". Looks at the place before anything is loaded.
choose_place() {
  if [ -e /usr/bin/senn ] || [ -L /usr/bin/senn ]; then
    stop 'Something is already at /usr/bin/senn, the place of the Senn package.' \
      'If you installed that package, update it the way you installed it, not with this script.'
  fi
  if [ "$(id -u)" = 0 ]; then
    is_root=1
    [ -z "${SUDO_USER:-}" ] || sudo_prefix='sudo '
    folder=/usr/local/bin
  else
    case ${HOME:-} in
      /*) ;;
      *) stop 'We do not know your home folder: HOME is not set, or is no full path.' ;;
    esac
    [ -d "$HOME" ] || stop "Your home folder is not there: $HOME"
    folder=${HOME%/}/.local/bin
  fi
  target=$folder/senn
  look_at_place
}

look_at_place() {
  if [ -e "$folder" ]; then
    [ -d "$folder" ] || stop "$folder is not a folder."
    [ -w "$folder" ] && [ -x "$folder" ] || stop "This account may not write to $folder."
  fi
  if [ "$is_root" = 1 ] && [ "$folder" = /usr/local/bin ] && [ -d "$folder" ] && everybody_may_write "$folder"; then
    stop '/usr/local/bin can be changed by everybody. That is not safe for a program that root runs.' \
      'Only root, or a group such as staff, should be able to write there.'
  fi
  if [ -L "$target" ]; then
    stop "$target is a link, and we do not replace links." \
      'Look where it leads. If you do not need it, delete it and try again.'
  elif [ -d "$target" ]; then
    stop "$target is a folder, and Senn would have to be there."
  elif [ -e "$target" ] && [ ! -f "$target" ]; then
    stop "$target is not a normal file, and we do not replace it."
  fi
}

# True when $1 is a real folder, owned by root or this account, where no other account can move our files.
safe_tmp() {
  [ -d "$1" ] || return 1
  # shellcheck disable=SC2012
  ls -ldn -- "$1/." | {
    read -r mode _ owner _ || exit 1
    if [ "$owner" != 0 ] && [ "$owner" != "$(id -u)" ]; then exit 1; fi
    case $mode in
      d????????[tT]* | d????-??-?*) exit 0 ;;
      *) exit 1 ;;
    esac
  }
}

# True when everybody may write to $1. A group such as staff may, that is fine.
everybody_may_write() {
  # shellcheck disable=SC2012
  ls -ldn -- "$1" | {
    read -r mode _ _ _ || exit 1
    case $mode in
      d???????w*) exit 0 ;;
      *) exit 1 ;;
    esac
  }
}

make_work() {
  if [ "$is_root" = 1 ]; then
    unset TMPDIR
    safe_tmp /tmp || stop 'As root we only use /tmp when it is a normal folder of root, and no other account can move our files in it.' \
      'Here that is not so.'
    work=$(make_temporary -d -- /tmp/senn.XXXXXX) || stop 'We could not make a temporary folder.'
  else
    place=${TMPDIR:-/tmp}
    if [ -e "$place" ] && ! safe_tmp "$place"; then
      owner=$(ls -ldn -- "$place/." 2>/dev/null | {
        read -r mode _ owner _ && printf '%s' "$owner"
      })
      if [ "$owner" = "$(id -u)" ]; then
        fix="Make it yours alone with: chmod 700 $place"
      else
        fix='Use a folder of your own: chmod 700 FOLDER. Or use /tmp with the sticky bit.'
      fi
      stop "We do not use $place as a temporary folder when another account can move our files in it." "$fix"
    fi
    work=$(make_temporary -d) || stop 'We could not make a temporary folder.'
  fi
}

# load NAME: gets one file of the release into the temporary folder.
load() {
  # -q: no .curlrc, because a line such as "insecure" there would take the check of the address away.
  # The two speeds: a server that says nothing for 30 seconds is given up.
  curl -q --fail --silent --show-error --location --proto '=https' --proto-redir '=https' --tlsv1.2 \
    --connect-timeout 30 --speed-limit 1 --speed-time 30 \
    --output "$work/$1" -- "$from/$1" || stop "We could not load $from/$1"
  [ -s "$work/$1" ] || stop "This file came empty: $from/$1"
}

# Sets "wanted", the checksum that the release names for our file. There has to be exactly one.
read_list() {
  wanted=''
  lines=0
  while IFS= read -r line || [ -n "$line" ]; do
    case $line in
      *"  $file")
        lines=$((lines + 1))
        wanted=${line%"  $file"}
        ;;
    esac
  done <"$work/SHA256SUMS"
  if [ "$lines" -eq 0 ]; then
    stop "SHA256SUMS has no line for $file. Maybe something else than GitHub answered."
  fi
  [ "$lines" -eq 1 ] || stop "SHA256SUMS of this release has $lines lines for $file, and it must have one."
  case $wanted in
    *[!0-9a-f]*) wanted='' ;;
  esac
  [ "${#wanted}" -eq 64 ] || stop "The line for $file in SHA256SUMS has no checksum that we can read."
}

# is_wanted PATH: is this the file that the release names? Read from stdin, no path can change the answer.
is_wanted() {
  sum=$(sha256sum <"$1") && [ "${sum%% *}" = "$wanted" ]
}

# Puts the file beside its place first, whole and checked again, and then renames it. That is one step:
# at every moment there is the old file or the new one, never half of one.
put_in_place() {
  parent=${folder%/*}
  [ -z "$parent" ] || [ -e "$parent" ] || made_parent=$parent
  [ -e "$folder" ] || made_folder=$folder
  mkdir -p -- "$folder" || stop "We could not make the folder $folder"

  # Random name from our private $work folder; set -C creates it with O_EXCL so it never writes through a link.
  # Then write, chmod, sync and check through the open file descriptor (/proc/self/fd/3).
  tag=$(make_temporary -- "$work/name.XXXXXX") || stop 'We could not make a temporary folder.'
  new=$folder/.senn.${tag##*.}
  (
    umask 077
    set -C
    exec 3>"$new" || exit 2
    set +C
    cat <"$work/$file" >&3 || exit 2
    chmod 755 -- /proc/self/fd/3 || exit 2
    # Old BusyBox sync takes no file, so then sync everything.
    { sync -- /proc/self/fd/3 2>/dev/null || sync; } || exit 2
    is_wanted /proc/self/fd/3 || exit 3
  )
  code=$?
  if [ "$code" -eq 3 ]; then
    stop "The copy in $folder is not whole."
  elif [ "$code" -ne 0 ]; then
    stop "We could not write to $folder"
  fi
  [ ! -L "$new" ] || stop "We could not write to $folder"

  # Loading took a while. The place may have changed since.
  look_at_place
  # From here on it cannot be stopped, so that what we say at the end is true.
  trap '' HUP INT QUIT PIPE TERM
  mv -f -- "$new" "$target" || stop "We could not put the file at $target"
  new=''
  made_folder=''
  made_parent=''
  if [ -L "$target" ] || ! is_wanted "$target"; then
    say "Something else is at $target now. Another account changed it while we installed Senn." >&2
    exit 1
  fi
}

# Sets "typed", the path as somebody can type it into a shell.
as_typed() {
  typed=$1
  case $1 in
    *[!A-Za-z0-9/._-]*)
      sq="'"
      rest=$1
      typed=$sq
      while :; do
        case $rest in
          *"$sq"*)
            typed="$typed${rest%%"$sq"*}$sq\\$sq$sq"
            rest=${rest#*"$sq"}
            ;;
          *)
            typed="$typed$rest$sq"
            break
            ;;
        esac
      done
      ;;
  esac
}

report() {
  as_typed "$target"
  next=$typed
  why=''
  # The short name is only right when it leads to this file, and not to another senn.
  found=$(command -v senn 2>/dev/null) || found=''
  if [ "$found" = "$target" ]; then
    next=senn
  elif [ -n "$found" ]; then
    why="Another senn comes first in your PATH: $found"
  else
    why="$folder is not in your PATH yet."
  fi
  update="curl -fsSL https://getsenn.dev/install.sh | ${sudo_prefix}sh"
  if [ -n "$sudo_prefix" ]; then
    records='Delete the folder with its records too, also with sudo. It is usually /root/.local/state/senn.'
  elif [ "$is_root" = 1 ]; then
    records='Delete the folder with its records too, usually /root/.local/state/senn.'
  else
    records='Delete the folder with its records too, usually ~/.local/state/senn.'
  fi
  say '' "Senn is installed: $target" \
    'The file fits the checksum of the release.'
  if [ "$is_root" = 0 ] && [ -f /usr/local/bin/senn ]; then
    say 'Root has a Senn too, at /usr/local/bin/senn.' \
      'Each account has its own answers and records.'
  fi
  say '' 'Now let it look at this server:' "  $sudo_prefix$next checkup"
  [ -z "$why" ] || say "$why"
  say '' 'To update it:' "  $update" \
    '' 'To remove it:' "  ${sudo_prefix}rm $typed" \
    "$records"
}

main() {
  [ $# -eq 0 ] || stop 'This script takes no options. To choose a version, set SENN_VERSION.'
  look_at_system
  [ -d /proc/self/fd ] || stop 'This script needs /proc, and it is not here.'
  need_tools id ls curl sha256sum mktemp mkdir cat chmod sync mv rm rmdir
  check_wish
  choose_place

  trap clean EXIT
  trap 'interrupted 129' HUP
  trap 'interrupted 130' INT
  trap 'interrupted 131' QUIT
  trap 'interrupted 141' PIPE
  trap 'interrupted 143' TERM

  choose_release
  make_work

  say "Loading $file, $release, from $from"
  load SHA256SUMS
  read_list
  load "$file"
  is_wanted "$work/$file" || stop \
    "$file does not fit its checksum in SHA256SUMS. The download may be broken." \
    'Try again. If it happens again, please tell us: security@getsenn.dev'
  put_in_place
  report
}

main "$@"; }
