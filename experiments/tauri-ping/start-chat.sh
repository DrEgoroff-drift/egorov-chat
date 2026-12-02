#!/bin/bash
set -euo pipefail
res=$(cd "$(dirname "$0")" && pwd -P);base="$HOME/Library/Application Support/Egorov Tauri Pilot";umask 077; mkdir -p "$base/runtime";read -r id < "$res/pi-runtime/runtime-id"; [[ $id =~ ^[0-9a-f]{64}$ ]] || exit 1;rt="$base/runtime/$id";
if [[ ! -x "$rt/bin/pi" ]];then
 sum=$(shasum -a 256 "$res/pi-runtime/runtime.tar.gz"); [[ ${sum%% *} == "$id" ]] || exit 1
 tmp=$(mktemp -d "$base/runtime/.install.XXXXXXXX");trap 'rm -rf "$tmp"' EXIT;tar -xzf "$res/pi-runtime/runtime.tar.gz" -C "$tmp";[[ -x "$tmp/bin/pi" && -x "$tmp/bin/node" ]]; /bin/mv "$tmp" "$rt";trap - EXIT
fi
exec "$rt/bin/node" "$res/chat-sidecar.cjs" "$rt" "$base" "$res/ui"
