#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/../.."
[[ $(uname -s) == Darwin ]] || { echo 'Сборка DMG выполняется на macOS.' >&2; exit 1; }
arch=$(uname -m)
[[ $arch == x86_64 ]] && arch=x64
release=0
for arg in "$@"; do
  case "$arg" in
    arm64|x64) arch=$arg ;;
    --release) release=1 ;;
    *) echo 'Usage: npm run pack:mac -- [arm64|x64] [--release]' >&2; exit 1 ;;
  esac
done

if [[ $release == 1 ]]; then
  : "${CSC_NAME:?Set CSC_NAME to the Developer ID Application identity in the signing keychain}"
  : "${APPLE_KEYCHAIN:?Set APPLE_KEYCHAIN for notarytool}"
  : "${APPLE_KEYCHAIN_PROFILE:?Set APPLE_KEYCHAIN_PROFILE for notarytool}"
  : "${EGOROV_UPDATE_URL:?Set EGOROV_UPDATE_URL to the HTTPS root of release artifacts}"
  /usr/bin/security find-identity -v -p codesigning | grep -F -- "\"Developer ID Application: $CSC_NAME\"" >/dev/null || {
    echo 'Signing identity not found. CSC_NAME must omit the prefix Developer ID Application:.' >&2; exit 1;
  }
  export EGOROV_MAC_FEED=$(node -e 'const url=new URL(process.argv[1]); if(url.protocol!=="https:" || url.username || url.password || url.search || url.hash) process.exit(1); console.log(url.href.replace(/\/+$/, "")+"/"+process.argv[2]+"/")' "$EGOROV_UPDATE_URL" "$arch")
  [[ -n "$EGOROV_MAC_FEED" ]] || { echo 'Invalid update URL' >&2; exit 1; }
fi

export EGOROV_MAC_RELEASE=$release
mode=pilot
[[ $release == 1 ]] && mode=release
export EGOROV_MAC_OUTPUT="$PWD/dist/macos/$mode/$arch"
mkdir -p "$PWD/dist/macos"
EGOROV_MAC_STAGING=$(mktemp -d "$PWD/dist/macos/.staging.XXXXXX")
export EGOROV_MAC_STAGING
trap 'rm -rf -- "$EGOROV_MAC_STAGING"' EXIT
bundle="$EGOROV_MAC_STAGING/Pi Terminal.app"
contents="$bundle/Contents"
mkdir -p "$contents/MacOS" "$contents/Resources" "$EGOROV_MAC_STAGING/PiTerminal.iconset"
install -m 755 scripts/macos/pi-terminal.command "$contents/Resources/Pi Terminal.command"
version=$(node -p 'require("./package.json").version')
cat > "$contents/Info.plist" <<PLIST
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0"><dict>
<key>CFBundleExecutable</key><string>Pi Terminal</string>
<key>CFBundleIconFile</key><string>PiTerminal.icns</string>
<key>CFBundleIdentifier</key><string>dev.egorov.chat.terminal</string>
<key>CFBundleName</key><string>Pi Terminal</string>
<key>CFBundlePackageType</key><string>APPL</string>
<key>CFBundleShortVersionString</key><string>$version</string>
<key>CFBundleVersion</key><string>$version</string>
<key>LSBackgroundOnly</key><true/>
<key>LSMinimumSystemVersion</key><string>12.0</string>
</dict></plist>
PLIST
nativeArch=$arch
[[ $arch == x64 ]] && nativeArch=x86_64
/usr/bin/clang -arch "$nativeArch" -mmacosx-version-min=12.0 -fobjc-arc -framework Cocoa -framework CoreGraphics -weak_framework ScreenCaptureKit scripts/macos/ping-window-shot.m -o "$EGOROV_MAC_STAGING/ping-window-shot"
if [[ $release == 1 ]]; then /usr/bin/codesign --force --sign "Developer ID Application: $CSC_NAME" --options runtime --timestamp "$EGOROV_MAC_STAGING/ping-window-shot"; else /usr/bin/codesign --force --sign - "$EGOROV_MAC_STAGING/ping-window-shot"; fi
/usr/bin/clang -arch "$nativeArch" -mmacosx-version-min=12.0 -fobjc-arc -framework Foundation scripts/macos/terminal-launcher.m -o "$contents/MacOS/Pi Terminal"
/usr/bin/sips -s format png assets/pi-terminal.svg --out "$EGOROV_MAC_STAGING/icon.png" >/dev/null
for size in 16 32 128 256 512; do
  /usr/bin/sips -z "$size" "$size" "$EGOROV_MAC_STAGING/icon.png" --out "$EGOROV_MAC_STAGING/PiTerminal.iconset/icon_${size}x${size}.png" >/dev/null
  /usr/bin/sips -z "$((size * 2))" "$((size * 2))" "$EGOROV_MAC_STAGING/icon.png" --out "$EGOROV_MAC_STAGING/PiTerminal.iconset/icon_${size}x${size}@2x.png" >/dev/null
done
/usr/bin/iconutil -c icns "$EGOROV_MAC_STAGING/PiTerminal.iconset" -o "$contents/Resources/PiTerminal.icns"
if [[ $release == 1 ]]; then
  /usr/bin/codesign --force --sign "Developer ID Application: $CSC_NAME" --options runtime --timestamp "$bundle"
  /usr/bin/ditto -c -k --keepParent "$bundle" "$EGOROV_MAC_STAGING/terminal.zip"
  /usr/bin/xcrun notarytool submit "$EGOROV_MAC_STAGING/terminal.zip" --keychain "$APPLE_KEYCHAIN" --keychain-profile "$APPLE_KEYCHAIN_PROFILE" --wait
  /usr/bin/xcrun stapler staple "$bundle"
else
  /usr/bin/codesign --force --sign - "$bundle"
fi
bash scripts/macos/build-runtime.sh "$arch" "$EGOROV_MAC_STAGING"
npm run build
./node_modules/.bin/electron-builder --config scripts/macos/electron-builder.cjs --mac "--$arch" --publish never
