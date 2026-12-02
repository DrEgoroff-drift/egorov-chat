#!/bin/bash
export PATH="$HOME/.local/bin:$PATH:/opt/homebrew/bin:/usr/local/bin:/usr/bin:/bin:$HOME/Library/Application Support/egorov-chat/pi-runtime/current/bin"
resources=$(cd "$(dirname "$0")" && pwd -P)
skill="$resources/corporate-context/SKILL.md"
cd "$HOME" || exit 1
if ! command -v pi >/dev/null 2>&1; then
  printf 'Сначала откройте Egorov Chat и установите Tsunami Pi в мастере настройки.\n'
  /usr/bin/open -b dev.egorov.chat || true
  exit 1
fi
rules="$resources/corporate-context/working-rules.md"
if [[ ! -r "$skill" || ! -s "$rules" ]]; then
  printf 'Неполная корпоративная сборка. Установите Pi Terminal из корпоративного DMG заново.\n' >&2
  exit 1
fi
exec pi --skill "$skill" --append-system-prompt "$rules"
