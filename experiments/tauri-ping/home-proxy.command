#!/bin/bash
# Egorov Tauri home launcher v1. No tokens, no global proxy changes, no process kills.
set -euo pipefail
relay=127.0.0.1:7891; target="$HOME/Desktop/Egorov chat 1.0.app"; [[ -x "$target/Contents/MacOS/egorov-shell-lab" ]] || { echo 'Не найден Egorov chat 1.0 на рабочем столе';exit 1; }
if ! /usr/bin/nc -z -G 1 127.0.0.1 7891 2>/dev/null;then
 /bin/launchctl kickstart "gui/$(id -u)/com.egorov.proxyrelay" >/dev/null 2>&1 || true
 for i in {1..16};do /usr/bin/nc -z -G 1 127.0.0.1 7891 2>/dev/null && break;sleep .25;done
fi
/usr/bin/nc -z -G 1 127.0.0.1 7891 2>/dev/null || { echo 'Relay не отвечает. Чат без прокси не запущен.';exit 1; }
export HTTP_PROXY="http://$relay" HTTPS_PROXY="http://$relay" NO_PROXY='localhost,127.0.0.1,::1' NODE_USE_ENV_PROXY=1
export http_proxy="$HTTP_PROXY" https_proxy="$HTTPS_PROXY" no_proxy="$NO_PROXY";unset ALL_PROXY all_proxy
if [[ ${1:-} == --check ]];then echo 'Relay готов; внешние запросы Pi через прокси, localhost напрямую';exit 0;fi
# LaunchServices does not inject a new environment into an already running app.
if ! /usr/bin/python3 - "$target" <<'PY'
import json,subprocess as s,pathlib,sys
h=pathlib.Path.home(); exe=(pathlib.Path(sys.argv[1])/'Contents/MacOS/egorov-shell-lab').resolve(); rows=s.check_output(['/bin/ps','-axww','-o','pid=,comm='],text=True).splitlines();running=[(int(r.split(None,1)[0]),r.split(None,1)[1]) for r in rows if r.strip() and r.rstrip().endswith('/Contents/MacOS/egorov-shell-lab')];
if not running:raise SystemExit(0)
try:m=json.loads((h/'Library/Application Support/Egorov Tauri Pilot/connection.json').read_text());ok=all(pid==m['appPid'] and pathlib.Path(p)==exe and m['homeRelay'] is True for pid,p in running)
except (OSError,KeyError,ValueError):ok=False
raise SystemExit(0 if ok else 1)
PY
then echo 'Уже запущен другой Tauri или запуск без домашнего прокси. Завершите только Tauri через ⌘Q после ответа и откройте этот ярлык ещё раз.';exit 1;fi
exec /usr/bin/open --env HTTP_PROXY="$HTTP_PROXY" --env HTTPS_PROXY="$HTTPS_PROXY" --env NO_PROXY="$NO_PROXY" --env http_proxy="$http_proxy" --env https_proxy="$https_proxy" --env no_proxy="$no_proxy" --env NODE_USE_ENV_PROXY=1 "$target"
