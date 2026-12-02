#!/bin/zsh
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
STAGE="$(mktemp -d)/egorov-chat"
mkdir -p "$STAGE/bin" "$STAGE/extensions" "$STAGE/ui"
cd "$ROOT"
cp package.json package-lock.json open-egorov.js "$STAGE/"
cp -R src "$STAGE/src"
cp bin/egorov-chat.js "$STAGE/bin/"
cp extensions/{egorov,personal-todos}.ts "$STAGE/extensions/"
chmod +x "$STAGE/bin/egorov-chat.js"
cp -R ui/dist "$STAGE/ui/dist"
cp -R assets "$STAGE/assets"
cat > "$STAGE/README.md" <<'EOF'
# Egorov AI

Интерфейс для уже установленного Pi. Свои ключи, свои диалоги, своя папка.

1. В терминале `pi` должен открываться.
2. В этой папке: `npm install`
3. Потом: `pi install .`
4. В Pi команда `/egorov` открывает окно.
   Либо из этой папки: `npm start`
EOF
OUT="${1:-$HOME/Desktop/egorov-chat.tgz}"
tar -czf "$OUT" -C "$(dirname "$STAGE")" egorov-chat
echo "$OUT"
