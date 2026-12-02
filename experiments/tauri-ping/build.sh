#!/bin/bash
# Build from current pinned sources, never recycle an old Electron ZIP.
set -euo pipefail
src=$(cd "$(dirname "$0")" && pwd);root=$(cd "$src/../.." && pwd);out="$root/dist/tauri-lab";app="$out/Egorov Shell Lab.app";res="$app/Contents/Resources";stage="$out/updated";export CARGO_TARGET_DIR=${CARGO_TARGET_DIR:-"$out/target"}
mkdir -p "$out";cd "$root"; if [[ ${1:-} != --reuse-verified-runtime ]]; then stage=$(mktemp -d "$out/runtime-build.XXXXXXXX");bash scripts/macos/build-runtime.sh arm64 "$stage";fi
node scripts/macos/check-runtime-pins.cjs "$stage/runtime"
build_number=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleVersion' "$src/Info.plist")
[[ "$build_number" =~ ^[0-9]+$ ]] || { echo 'Invalid CFBundleVersion' >&2; exit 1; }
VITE_EGOROV_BUILD="$build_number" npm --prefix ui run build -- --outDir "$res/ui"; "$root/ui/node_modules/.bin/esbuild" "$src/chat-sidecar.cjs" --bundle --platform=node --outfile="$res/chat-sidecar.cjs";cp "$src/start-chat.sh" "$res/";
mkdir -p "$res/extensions" "$res/src";cp "$root/extensions/personal-todos.ts" "$src/fleet-extension.ts" "$res/extensions/";cp "$root/src/todo-rpc.js" "$res/src/";
mkdir -p "$out/web" "$app/Contents/MacOS" "$res/pi-runtime";rm -f "$out/web/index.html" "$out/web/main.js";cp "$src/ping.html" "$root/ui/src/"{ping,mermaid}-poster.png "$root/ui/public/assets/mascots/"{kitsune,owl,hedgehog}-poster.png "$out/web/";"$root/ui/node_modules/.bin/esbuild" "$src/pet-entry.js" --bundle --minify --outfile="$out/web/pet.js";cd "$src";cargo build --locked --release -j 5
install -m 755 "$CARGO_TARGET_DIR/release/egorov-shell-lab" "$app/Contents/MacOS/egorov-shell-lab";strip -x "$app/Contents/MacOS/egorov-shell-lab";cp "$src"/{probe.sh,probe.cjs} "$res";cp "$root/ui/node_modules/three/LICENSE" "$res/three-LICENSE.txt";cp "$stage/pi-runtime/"{runtime.tar.gz,runtime-id} "$res/pi-runtime/";
icons="$out/pilot.iconset";mkdir -p "$icons";swift "$src/pilot-icon.swift" "$root/assets/egorov-ai.png" "$out/pilot-icon.png";for size in 16 32 128 256 512;do for scale in 1 2;do px=$((size*scale));suffix='';if [[ $scale == 2 ]];then suffix=@2x;fi;sips -z "$px" "$px" "$out/pilot-icon.png" --out "$icons/icon_${size}x${size}${suffix}.png" >/dev/null;done;done;iconutil -c icns "$icons" -o "$res/egorov-tauri.icns";
clang -mmacosx-version-min=12.0 -fobjc-arc -framework Cocoa -framework CoreGraphics -weak_framework ScreenCaptureKit "$root/scripts/macos/ping-window-shot.m" -o "$res/ping-window-shot";codesign -fs - "$res/ping-window-shot";
cp "$src/Info.plist" "$app/Contents/Info.plist";codesign -fs - "$app";codesign --verify --strict "$app";ditto -c -k --keepParent --norsrc "$app" "$out/Egorov-Shell-Lab-arm64.zip"
