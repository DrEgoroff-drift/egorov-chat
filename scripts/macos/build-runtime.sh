#!/bin/bash
set -euo pipefail
arch=${1:?Expected arch}
stage=${2:?Expected staging directory}
nodeVersion=24.22.3
fdVersion=10.3.0
case "$arch" in
  arm64) nodeSum=ff6e17d4874b76d272212b908cc020d6e815fba5a6c7eaaa06add725840307fd; fdArch=aarch64; fdSum=0570263812089120bc2a5d84f9e65cd0c25e4a4d724c80075c357239c74ae904 ;;
  x64) nodeSum=977614af0504c81045e7fd85596dbca0e5f951b96681516dadafedcca8c447f7; fdArch=x86_64; fdSum=50d30f13fe3d5914b14c4fff5abcbd4d0cdab4b855970a6956f4f006c17117a3 ;;
  *) exit 2 ;;
esac

# Источники закреплённых пакетов задаются локальным файлом (он не в Git) или переменными окружения.
if [ -f scripts/macos/sources.local.sh ]; then . scripts/macos/sources.local.sh; fi
: "${TSUNAMI_SOURCE:?Задайте TSUNAMI_SOURCE (git-адрес пакета tsunami-pi)}"
: "${PROVIDER_SOURCE:?Задайте PROVIDER_SOURCE (git-адрес провайдера cliproxyapi)}"

cache="$PWD/dist/macos/.vendor-cache"
payload="$stage/pi-runtime"
runtime="$stage/runtime"
mkdir -p "$cache" "$payload" "$runtime/packages" "$runtime/licenses" "$runtime/bin"

fetch_checked() {
  local url=$1 sha=$2 archive="$cache/${1##*/}" tmp="$stage/download-${1##*/}"
  if ! printf '%s  %s\n' "$sha" "$archive" | shasum -a 256 -c -s 2>/dev/null; then
    curl --proto '=https' --proto-redir '=https' --fail --silent --show-error --location --retry 2 "$url" -o "$tmp"
    printf '%s  %s\n' "$sha" "$tmp" | shasum -a 256 -c -s
    mv -f "$tmp" "$archive"
  fi
  printf '%s\n' "$archive"
}

snapshot() {
  local url=$1 sha=$2 out=$3
  shift 3
  local mirror="$cache/git-$sha"
  if ! git -C "$mirror" cat-file -e "$sha^{commit}" 2>/dev/null; then
    mkdir -p "$mirror"
    git -C "$mirror" init -q --bare
    GIT_TERMINAL_PROMPT=0 git -C "$mirror" fetch --quiet --depth=1 "$url" "$sha"
  fi
  mkdir -p "$out"
  git -C "$mirror" archive "$sha" "$@" | /usr/bin/tar -xf - -C "$out"
  find "$out" -type f -name '*.test.ts' -delete
}

printf 'Собираю локальный Pi для %s…\n' "$arch"
nodeArchive=$(fetch_checked "https://nodejs.org/dist/v$nodeVersion/node-v$nodeVersion-darwin-$arch.tar.gz" "$nodeSum")
nodeRoot="node-v$nodeVersion-darwin-$arch"
/usr/bin/tar -xf "$nodeArchive" -C "$runtime" --strip-components=1 "$nodeRoot/bin/node" "$nodeRoot/bin/npm" "$nodeRoot/bin/npx" "$nodeRoot/lib/node_modules/npm"
/usr/bin/tar -xOf "$nodeArchive" "$nodeRoot/LICENSE" > "$runtime/licenses/node-LICENSE"
fdName="fd-v$fdVersion-$fdArch-apple-darwin"
fdArchive=$(fetch_checked "https://github.com/sharkdp/fd/releases/download/v$fdVersion/$fdName.tar.gz" "$fdSum")
/usr/bin/tar -xf "$fdArchive" -C "$stage"
install -m 755 "$stage/$fdName/fd" "$runtime/bin/fd"
cp "$stage/$fdName"/LICENSE* "$runtime/licenses/"

cp scripts/macos/runtime/package{,-lock}.json "$runtime/"
npm --prefix "$runtime" ci --os=darwin --cpu="$arch" --ignore-scripts --no-audit --no-fund
rg=$(find "$runtime/node_modules/@vscode/ripgrep-darwin-$arch" -name rg -type f -print -quit)
astgrep=$(find "$runtime/node_modules/@ast-grep/cli-darwin-$arch" -name ast-grep -type f -print -quit)
if [[ -z $astgrep ]]; then astgrep=$(find "$runtime/node_modules/@ast-grep/cli-darwin-$arch" -name sg -type f -print -quit); fi
[[ -n $rg && -n $astgrep ]] || { echo 'Missing architecture-specific search binaries' >&2; exit 1; }
ln -s "../${rg#"$runtime/"}" "$runtime/bin/rg"
ln -s "../${astgrep#"$runtime/"}" "$runtime/bin/ast-grep"
ln -s ast-grep "$runtime/bin/sg"
install -m 755 scripts/macos/runtime/launch-pi.sh "$runtime/bin/pi"

snapshot "$TSUNAMI_SOURCE" e06bc2ef0f3c26a7fdbe367a11b73b1528fbb460 "$runtime/packages/tsunami-pi" \
  package.json versions.json README.md config/defaults extensions prompts scripts skills themes
snapshot "$PROVIDER_SOURCE" 2e448c9c943deaa527ee0ddc4c520a640714329f "$runtime/packages/cliproxyapi" \
  package.json README.md LICENSE extensions

node scripts/macos/check-runtime-pins.cjs "$runtime"
/usr/bin/tar -czf "$payload/runtime.tar.gz" -C "$runtime" .
shasum -a 256 "$payload/runtime.tar.gz" | awk '{print $1}' > "$payload/runtime-id"
