#!/bin/bash
set -eu
cd "$(dirname "$0")"
d=$(mktemp -d "${TMPDIR:-/tmp}/egorov-shell-probe.XXXXXXXX"); trap 'rm -rf "$d"' EXIT
sha=$(shasum -a 256 pi-runtime/runtime.tar.gz); test "${sha%% *}" = "$(<pi-runtime/runtime-id)"
mkdir -p "$d/runtime" "$d/home" "$d/work"; /usr/bin/tar -xzf pi-runtime/runtime.tar.gz -C "$d/runtime"
export HOME="$d/home" PI_CODING_AGENT_DIR="$d/home/agent"; rt="$d/runtime"; src=$PWD; cd "$d/work"; "$rt/bin/node" "$src/probe.cjs" "$rt"
