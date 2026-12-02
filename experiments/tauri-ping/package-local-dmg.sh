#!/bin/bash
# File-only macOS distribution for Apple Silicon. Verify the copied app, not the build directory.
set -euo pipefail
root=$(cd "$(dirname "$0")/../.." && pwd)
out="$root/dist/tauri-lab"
app="$out/Egorov Shell Lab.app"
name='Egorov chat 1.0'
image="$out/Egorov-Chat-1.0-arm64.dmg"
stage=$(mktemp -d "$out/dmg-stage.XXXXXXXX")
work=$(mktemp -d "$out/dmg-check.XXXXXXXX")
mounted=0
cleanup() {
  if [[ $mounted == 1 ]]; then hdiutil detach "$work/mount" -quiet || true; fi
  rm -rf "$stage" "$work"
}
trap cleanup EXIT
codesign --verify --strict "$app"
ditto "$app" "$stage/$name.app"
ln -s /Applications "$stage/Applications"
hdiutil create -quiet -fs HFS+ -format UDZO -volname "$name" -srcfolder "$stage" "$work/local.dmg"
mkdir "$work/mount"
hdiutil attach -quiet -readonly -nobrowse -mountpoint "$work/mount" "$work/local.dmg"
mounted=1
bundle="$work/mount/$name.app"
mkdir "$work/Applications"
copy="$work/Applications/$name.app"
ditto "$bundle" "$copy"
hdiutil detach "$work/mount" -quiet
mounted=0
codesign --verify --strict "$copy"
"$copy/Contents/MacOS/egorov-shell-lab" --probe-pi
if [[ ${1:-} == --test-chat ]]; then
  EGOROV_PILOT_APP="$copy" /usr/bin/python3 "$root/experiments/tauri-ping/smoke-chat.py"
fi
mv -f "$work/local.dmg" "$image"
shasum -a 256 "$image"
