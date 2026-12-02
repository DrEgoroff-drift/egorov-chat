#!/bin/bash
set -euo pipefail
root=$(cd "$(dirname "$0")/.." && pwd -P)
export PATH="$root/bin:$root/node_modules/.bin:$PATH"
export TSUNAMI_HARNESS=tsunami-pi
export TSUNAMI_UPDATE_CHECK=off
export TSUNAMI_STATUSBAR="${TSUNAMI_STATUSBAR:-zentui}"
exec "$root/bin/node" "$root/node_modules/@earendil-works/pi-coding-agent/dist/bundle/cli.js" "$@"
