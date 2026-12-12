#!/bin/sh
# Takes __NAME__ away again: its folder, its command and its entry in the applications menu,
# and nothing else. The GM's rooms and settings stay where they are. --yes: without asking.
set -eu

NAME='__NAME__'
COMMAND='__COMMAND__'

fail() { printf '\n%s wasn'\''t removed. %s\n' "$NAME" "$*" >&2; exit 1; }

here=$(dirname "$(readlink -f "$0")")
share="${XDG_DATA_HOME:-$HOME/.local/share}"
data="$share/__DATA__"

# Only ever the folder the installer made. A copy of this script anywhere else removes nothing.
[ "$here" = "$(readlink -f "$HOME/.local/lib/$COMMAND")" ] || fail "This isn't in an installed copy of $NAME."
for must in node local-server/run.mjs dist/tabletop/index.js "$COMMAND" installed.json; do
  [ -f "$here/$must" ] || fail "This isn't in an installed copy of $NAME: $must is missing."
done

case "${1:-}" in
  --yes | -y | --quiet) ;;
  '')
    [ -t 0 ] || fail 'There is no keyboard here to ask at. Add --yes to remove it without asking.'
    printf 'Remove %s from this computer? Your rooms and settings stay where they are, in %s. [y/N] ' "$NAME" "$data"
    read -r answer
    case "$answer" in
      y | Y | yes | Yes | YES) ;;
      *)
        echo 'Nothing was changed.'
        exit 0
        ;;
    esac
    ;;
  *) fail "Not an option: $1." ;;
esac

for exe in /proc/[0-9]*/exe; do
  case "$(readlink "$exe" 2>/dev/null || true)" in
    "$here"/*) fail "$NAME is running. Stop it (Ctrl+C in its terminal), then try again." ;;
  esac
done

link="$HOME/.local/bin/$COMMAND"
if [ -L "$link" ] && [ "$(readlink -f "$link")" = "$here/$COMMAND" ]; then rm -f "$link"; fi
rm -f "$share/applications/$COMMAND.desktop" "$share/icons/hicolor/scalable/apps/$COMMAND.svg"
if command -v update-desktop-database >/dev/null 2>&1; then update-desktop-database "$share/applications" >/dev/null 2>&1 || true; fi
cd /
rm -rf "$here"

echo "$NAME has been removed."
if [ -d "$data" ]; then echo "Your rooms and settings are still in $data. Delete that folder too if you don't want them."; fi
exit 0
