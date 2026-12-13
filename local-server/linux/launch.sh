#!/bin/sh
# Starts __NAME__ on this computer and opens it in the browser. The terminal it runs in is the
# server: it shows the address, and Ctrl+C (or closing the terminal) stops it. Anything after
# the name is passed on, for example:  __COMMAND__ --share home-network
#
# All of it is inside one pair of braces, so the shell reads it whole before running any of
# it: an update replaces this very file while it runs.
{
  here=$(dirname "$(readlink -f "$0")")
  "$here/node" "$here/local-server/run.mjs" --open "$@"
  code=$?
  # 75: it has fetched a newer version, checked it, and noted where that installer is
  # (local-server/update.mjs).
  if [ "$code" -eq 75 ] && [ -f "$here/update-ready.txt" ]; then
    installer=$(cat "$here/update-ready.txt")
    rm -f "$here/update-ready.txt"
    printf '\nInstalling the update...\n'
    sh "$installer" --update || printf '\nThe update was not installed. Carrying on with the version you have.\n'
    # The version this was, for the one that starts now to say what happened.
    TABLETOP_UPDATED='__VERSION__ __BUILD__'
    export TABLETOP_UPDATED
    exec "$here/__COMMAND__" "$@"
  fi
  # Started from the menu, the terminal would close before anyone could read what went wrong.
  if [ "$code" -ne 0 ] && [ -n "${FROM_MENU:-}" ]; then
    printf 'Press Enter to close this window. '
    read -r _
  fi
  exit "$code"
}
