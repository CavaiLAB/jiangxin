#!/usr/bin/env bash
set -euo pipefail

/usr/local/bin/start-desktop.sh &
desktop_pid=$!
node /opt/jx-viewer/server.mjs &
viewer_pid=$!

cleanup() {
    kill "$desktop_pid" "$viewer_pid" 2>/dev/null || true
    wait "$desktop_pid" "$viewer_pid" 2>/dev/null || true
}
trap cleanup EXIT
trap 'exit 0' TERM INT HUP
wait -n "$desktop_pid" "$viewer_pid"
