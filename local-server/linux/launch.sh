#!/bin/sh
# Starts __NAME__ on this computer and opens it in the browser. The terminal it runs in is the
# server: it shows the address, and Ctrl+C (or closing the terminal) stops it. Anything after
# the name is passed on, for example:  __COMMAND__ --share home-network
here=$(dirname "$(readlink -f "$0")")
"$here/node" "$here/local-server/run.mjs" --open "$@"
code=$?
# Started from the menu, the terminal would close before anyone could read what went wrong.
if [ "$code" -ne 0 ] && [ -n "${FROM_MENU:-}" ]; then
  printf 'Press Enter to close this window. '
  read -r _
fi
exit "$code"
