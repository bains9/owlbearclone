#!/bin/sh
# The Linux installer for __NAME__ __LABEL__. Run it as yourself, with no sudo:
#
#   sh __SETUP__-__VERSION__-linux-x64.sh            asks once, then installs
#   sh __SETUP__-__VERSION__-linux-x64.sh --yes      installs without asking
#   sh __SETUP__-__VERSION__-linux-x64.sh --unpack <folder>   only unpacks it there, to look at
#   sh __SETUP__-__VERSION__-linux-x64.sh --update   as a copy puts in a newer version it fetched:
#                                                   without asking, once that copy has stopped
#
# It carries the whole program folder after its last line, and puts it in ~/.local/lib/__COMMAND__
# for the person running it alone. It adds the command __COMMAND__ in ~/.local/bin, and an entry
# in the applications menu. uninstall.sh in that folder takes all of that away again. Neither
# touches the GM's rooms and settings, which live apart in ~/.local/share/__DATA__.
#
# Made by local-server/package.mjs from local-server/linux/setup.sh.
set -eu

NAME='__NAME__'
COMMAND='__COMMAND__'
LABEL='__LABEL__'
ABOUT='__ABOUT__'
SUM='__SUM__'
BYTES='__BYTES__'

say() { printf '%s\n' "$*"; }
fail() { printf '\n%s wasn'\''t installed. %s\n' "$NAME" "$*" >&2; exit 1; }

# What follows the last line of this script: the folder, packed.
packed() { tail -c "$BYTES" "$0"; }

ask=yes
unpack=
update=
while [ $# -gt 0 ]; do
  case "$1" in
    --yes | -y | --quiet) ask= ;;
    --update)
      ask=
      update=yes
      ;;
    --unpack)
      [ $# -ge 2 ] || fail '--unpack needs a folder after it.'
      unpack=$2
      shift
      ;;
    --help | -h)
      sed -n '2,15p' "$0" | sed 's/^# \{0,1\}//'
      exit 0
      ;;
    *) fail "Not an option: $1. Try --help." ;;
  esac
  shift
done

[ "$(uname -s)" = Linux ] || fail 'This is the Linux installer.'
case "$(uname -m)" in
  x86_64 | amd64) ;;
  *) fail "It's made for 64-bit Intel and AMD computers, and this one is $(uname -m)." ;;
esac
# Under sudo it would land in the wrong person's folder, or leave them files they can't change.
[ -z "${SUDO_USER:-}" ] || fail 'Run it as yourself, without sudo: it installs for you alone.'
[ -n "${HOME:-}" ] && [ -d "$HOME" ] || fail 'There is no home folder to put it in.'
for tool in tail tar gzip sha256sum readlink; do
  command -v "$tool" >/dev/null 2>&1 || fail "It needs $tool, which isn't on this computer."
done

# A download that stopped half way shows here, before anything is changed.
[ "$(packed | sha256sum | cut -d ' ' -f 1)" = "$SUM" ] || fail 'This file is damaged or incomplete. Download it again.'

if [ -n "$unpack" ]; then
  mkdir -p "$unpack"
  packed | tar -xzf - -C "$unpack"
  say "Unpacked into $unpack."
  exit 0
fi

dir="$HOME/.local/lib/$COMMAND"
bin="$HOME/.local/bin"
share="${XDG_DATA_HOME:-$HOME/.local/share}"
menu="$share/applications/$COMMAND.desktop"
icon="$share/icons/hicolor/scalable/apps/$COMMAND.svg"

if [ -n "$ask" ]; then
  [ -t 0 ] || fail 'There is no keyboard here to ask at. Add --yes to install without asking.'
  printf 'Install %s %s on this computer, for you? It goes in %s. [y/N] ' "$NAME" "$LABEL" "$dir"
  read -r answer
  case "$answer" in
    y | Y | yes | Yes | YES) ;;
    *)
      say 'Nothing was changed.'
      exit 0
      ;;
  esac
fi

# A copy that's running isn't replaced under it.
running() {
  for exe in /proc/[0-9]*/exe; do
    case "$(readlink "$exe" 2>/dev/null || true)" in
      "$dir"/*) return 0 ;;
    esac
  done
  return 1
}
# An update is started by the copy that's stopping to make way for it: give that a moment.
if [ -n "$update" ]; then
  tries=0
  while running && [ "$tries" -lt 30 ]; do
    sleep 1
    tries=$((tries + 1))
  done
fi
if running; then fail "$NAME is running. Stop it (Ctrl+C in its terminal), then run this again."; fi
# Only an earlier copy of this is ever replaced.
if [ -e "$dir" ] && [ ! -f "$dir/installed.json" ]; then fail "$dir is there already, and isn't a copy of $NAME."; fi

# Unpacked beside where it goes, checked, then swapped in: a failure half way leaves an older copy working.
# The older copy is set aside until the new one is in its place, and put back if that doesn't happen.
fresh="$dir.new"
aside="$dir.old"
rm -rf "$fresh"
mkdir -p "$fresh"
trap 'rm -rf "$fresh"' EXIT
say "Unpacking $NAME..."
packed | tar -xzf - -C "$fresh"
for must in node local-server/run.mjs dist/tabletop/index.js "$COMMAND" uninstall.sh installed.json; do
  [ -f "$fresh/$must" ] || fail "The installer is incomplete: $must is missing."
done
"$fresh/node" --version >/dev/null 2>&1 || fail 'The Node it carries does not run on this system.'
runtime="$fresh/node_modules/@cloudflare/workerd-linux-64/bin/workerd"
"$runtime" --version >/dev/null 2>&1 || fail 'The runtime it carries does not run on this system. It needs a Linux from 2022 or later (glibc 2.35), and not Alpine.'
rm -rf "$aside"
if [ -e "$dir" ]; then mv "$dir" "$aside"; fi
if ! mv "$fresh" "$dir"; then
  if [ -e "$aside" ] && [ ! -e "$dir" ]; then mv "$aside" "$dir"; fi
  fail "It couldn't be put in $dir."
fi
trap - EXIT
rm -rf "$aside" || true

# The command, unless something else already has the name.
mkdir -p "$bin"
start="$dir/$COMMAND"
if [ -L "$bin/$COMMAND" ] && [ "$(readlink "$bin/$COMMAND")" = "$dir/$COMMAND" ]; then start=$COMMAND
elif [ -e "$bin/$COMMAND" ] || [ -L "$bin/$COMMAND" ]; then say "$bin/$COMMAND is something else, so it was left alone."
else
  ln -s "$dir/$COMMAND" "$bin/$COMMAND"
  start=$COMMAND
fi
case ":${PATH:-}:" in
  *":$bin:"*) ;;
  *) start="$dir/$COMMAND" ;;
esac

# The applications menu.
mkdir -p "$(dirname "$menu")" "$(dirname "$icon")"
cp "$dir/$COMMAND.svg" "$icon"
cat >"$menu" <<MENU
[Desktop Entry]
Type=Application
Name=$NAME
Comment=$ABOUT
Exec=env FROM_MENU=1 "$dir/$COMMAND"
Icon=$COMMAND
Terminal=true
Categories=Game;
MENU
if command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database "$share/applications" >/dev/null 2>&1 || true; fi

say "$NAME $LABEL is installed."
# Put in as an update, the copy that asked starts it again by itself: nothing more to tell.
[ -z "$update" ] || exit 0
say ''
say "  Start it:   $start"
say '              or from your applications menu'
say "  Remove it:  $dir/uninstall.sh"
say "  Your rooms and settings are kept in $share/__DATA__."
say ''
say "The first time, it asks you to choose the GM's password. After that it opens in your browser."
exit 0
