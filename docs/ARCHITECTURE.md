# Egorov AI / Egorov Chat — архитектура

## 1. Что это

**Egorov Chat** — локальное desktop-приложение для macOS на Electron, которое даёт графический интерфейс к уже установленному **Pi Coding Agent**.

Это не отдельный AI-сервер и не самостоятельная модель. Приложение:

- запускает локальный `pi --mode rpc`;
- передаёт ему команды через JSONL RPC по stdin/stdout;
- показывает события Pi в React-интерфейсе;
- хранит историю в штатных JSONL-сессиях Pi;
- использует настроенный провайдер `cliproxyapi` для обращения к моделям;
- не передаёт API-ключи в браузер.

Главная идея: **Pi остаётся источником истины**, а Egorov Chat — оболочкой и адаптером.

## 2. Схема компонентов

```text
┌─────────────────────────────────────────────┐
│ Electron window                              │
│ React UI: ui/dist                          │
└───────────────┬─────────────────────────────┘
                │ preload / IPC
                ▼
┌─────────────────────────────────────────────┐
│ main.js                                      │
│ Electron lifecycle, settings, IPC, jobs     │
└───────────────┬─────────────────────────────┘
                │ local HTTP + SSE
                ▼
┌─────────────────────────────────────────────┐
│ chat-adapter.js                              │
│ REST compatibility layer, sessions, streams │
└───────────────┬─────────────────────────────┘
                │ PiRuntime
                ▼
┌─────────────────────────────────────────────┐
│ pi --mode rpc                                │
│ Pi session runtime, tools, extensions        │
└───────────────┬─────────────────────────────┘
                │ provider API
                ▼
        CLIProxyAPI / модели
```

### Electron main process

`main.js`:

- выбирает рабочую папку;
- создаёт локальный HTTP-сервер адаптера;
- запускает и останавливает Pi-процессы;
- принимает безопасные IPC-вызовы от renderer;
- открывает настройки, файлы, терминал и внешние ссылки;
- запускает фоновые задания;
- отдаёт счётчик расходов CLIProxyAPI.

### Preload

`preload.js` — единственная поверхность, доступная renderer через `window.piDesktop`.

В bridge вынесены только конкретные операции:

- `activate`, `request`, `restart`;
- workspace и сессии;
- настройки Pi;
- подключение ключей;
- MCP;
- файлы и clipboard;
- события `pi:event` и `pi:status`.

Renderer не получает `ipcRenderer` и не может произвольно вызвать Electron API.

### PiRuntime

`pi-runtime.js` — обёртка над одним дочерним процессом Pi.

Протокол:

```text
команда:  { type, id, ...payload }\n
ответ:    { type: "response", id, command, success, data/error }\n
событие:  { type: "message_update", ... }\n```

Каждый RPC-запрос получает UUID. Ответ сопоставляется по `id`, а не по порядку прихода. Это важно: Pi одновременно отдаёт потоковые события, ответы на команды и события расширений.

Один `PiRuntime` обслуживает только один активный Pi-процесс и одну сессию.

## 3. Запуск приложения

1. Electron запускает `main.js`.
2. Выбирается workspace из настроек или домашняя папка.
3. Запускается локальный HTTP-сервер на `127.0.0.1`.
4. Создаётся окно Electron.
5. При первом обращении запускается:

```bash
pi --mode rpc
```

6. `PiRuntime` отправляет `get_state`.
7. После успешного ответа интерфейс получает модель, thinking level и session ID.

Готовность не определяется таймером: приложение ждёт реальный RPC-ответ Pi.

## 4. Как проходит обычное сообщение

```text
Пользователь нажал Enter
        │
        ▼
React ChatForm
        │ POST /api/agents/chat
        ▼
chat-adapter.handleChat()
        │
        ├─ создаётся run identity
        ├─ фиксируется session ID
        ├─ открывается SSE-ответ
        └─ отправляется RPC prompt
                │
                ▼
        Pi --mode rpc
                │
                ├─ message_start
                ├─ message_update / text_delta
                ├─ tool_execution_start/end
                ├─ message_end
                └─ agent_settled
                │
                ▼
SSE-события → React UI
                │
                ▼
get_entries после persistence
                │
                ▼
каноническая история сессии
```

`message_end` может прийти раньше, чем запись окончательно попадёт в JSONL. Поэтому адаптер не считает сообщение окончательно сохранённым сразу: он делает отложенный `get_entries` и сверяет реальную запись.

Это защищает от:

- дублей сообщений;
- потери user-message при быстрых переходах;
- подмены одной сессии другой при гонке переключения;
- неправильного parent ID.

## 5. Потоковые ответы и SSE

Для каждого активного ответа адаптер держит SSE-соединение.

Primary, secondary и lane-процессы отправляют heartbeat:

```text
: ping

```

каждые 15 секунд. Это не сообщение модели, а технический комментарий SSE, который удерживает соединение живым через прокси.

Закрытие вкладки или переход в другой чат **не останавливает Pi**. Пользовательское Stop отправляет отдельные RPC-команды `clear_queue` и `abort`.

## 6. Параллельные диалоги

Есть основной runtime и дополнительные lanes:

- primary — текущий основной чат;
- second — отдельный слот для совместимости;
- lanes — до трёх дополнительных процессов.

Итого приложение допускает до четырёх одновременно работающих диалогов. У каждого процесса:

- свой cwd;
- свой session path;
- свои RPC listeners;
- свой run state;
- свой SSE-поток.

Ёмкость проверяется как `lanes.size >= 3`; отказ приходит через `rejectBusy`, а не как 409. Primary удерживает владение writer'ом до конца асинхронного чтения финальной истории, а запускающийся secondary ждёт готовности своего процесса, а не primary. Это покрыто `parallel-sessions.test.js`: два реальных transport lane, изоляция snapshot, независимый Stop и запрет второго writer'а.

Нельзя использовать entries одного runtime для другого. Поэтому при чтении состояния проверяются и `sessionId`, и `sessionFile`.

## 7. Очередь сообщений

В Pi есть два типа сообщений во время работы агента:

- `steer` — уточнение текущего ответа;
- `follow_up` — следующий шаг после текущего ответа.

В интерфейсе:

- «В очередь» отправляет `follow_up`;
- «Перебить» сначала делает `abort`, затем повторно отправляет текст как новый prompt;
- «Уточнить» отправляет `steer`;
- «Следом» отправляет `follow_up`.

Локальный список очереди — только UI-представление. Сообщение исчезает из него после реального `message_end` user-message от Pi, а не просто после клика.

## 8. Слэш-команды в composer

`components/Desktop/usePiSlashMenu.tsx` открывает меню, когда поле ввода начинается с `/` без пробела.

- Локальные команды: `/compact` (RPC `compact`; текст после команды уходит в `customInstructions`), `/settings`, `/terminal` — две последние без аргументов.
- Остальные команды приходят из RPC `get_commands` для конкретной сессии; выбор вставляет `/имя `.
- Enter/Tab выбирают, Escape закрывает меню; IME-композиция и Shift/Ctrl/Alt/Meta не перехватываются.

`submitLocalSlash` обрабатывает только локальные команды и возвращает `false` для остальных, чтобы их отправил обычный prompt.

## 9. История и сессии

Pi сам хранит сессии в:

```text
~/.pi/agent/sessions/
```

Формат — JSONL с деревом записей:

- session header;
- message entries;
- tool calls/results;
- usage;
- model changes;
- compaction;
- session metadata.

`session-catalog.js` отвечает за:

- список сессий;
- поиск по тексту;
- проекты и cwd;
- безопасное удаление одного JSONL;
- сохранение короткой памяти Egorov Chat.

`session-transcript.js` строит видимую ветку сообщений из дерева Pi. Служебные записи не показываются как обычный текст.

При fork/clone исходный файл не переписывается. Новая ветка получает собственную идентичность.

`GET /api/pi/history?conversationId&before` отдаёт `{messages, hasMore, nextCursor}` страницами до 40 записей. При открытии `ui/` берёт последнюю страницу, прокручивает вниз и подгружает прежние записи вверх без сброса позиции. Снимок ответа и финальный SSE-frame тоже ограничены страницей.

## 10. Личные задачи

Панель задач живёт отдельно от JSONL Pi и не попадает в историю сессии.

- `personal-todos.js` — store с валидацией, atomic JSON `tasks.json` в `userData/personal-todos/` и зеркалом в заметку `Задачи egorov Chat.md` личного vault (по умолчанию `~/Claude Personal`).
- Зеркало защищено: если заметку изменили извне, копия не перезаписывается, а в UI уходит предупреждение.
- Папку, содержащую сегмент `Claude Work`, выбрать как личный vault нельзя.
- `todo-rpc.js` поднимает приватный unix-сокет (каталог `0700`, таймаут 5 с). Писатель один — Electron.
- `extensions/personal-todos.ts` даёт Pi инструменты `egorov_todo_create` и `egorov_todo_search`; они ходят в сокет через `EGOROV_TODO_SOCKET`.

UI: `PersonalTodos.tsx` (панель, сроки, поиск), `TodoQuickView.tsx` (просмотр из сообщения), `TodoResizeHandle.tsx` (ширина в localStorage, минимум 288 px, чат не уже 370 px, overlay при узком окне).

## 11. Настройки и модели

Глобальные настройки Pi:

```text
~/.pi/agent/settings.json
```

Конфигурация моделей:

```text
~/.pi/agent/models.json
```

Авторизация:

```text
~/.pi/agent/auth.json
```

Сейчас включены модели `cliproxyapi`, в том числе:

- `gpt-6.2-sol`;
- `gpt-6.2-astra`;
- GPT 6.1/6.0 и GPT 5.6.

Список `enabledModels` используется для ограничения моделей, которые показываются в UI.

Секреты в окно не возвращаются: настройки проходят через redaction, а API-ключи принимаются только отдельным backend IPC-вызовом.

Диалог настроек (`PiSettingsDialog.tsx`, `settings-panes.tsx`) сгруппирован: **Аккаунт** — Профиль, Интерфейс; **Pi** — Чат, Подключения, Навыки. В нём есть доверие папке, обновление навыков и пакетов, запись ключа провайдера (ключ уходит в Pi и обратно не показывается), вход через терминал Pi и переключатели MCP. Переключатели правят `mcp.json`, но не разрывают живые соединения: добавление серверов и проверка соединения остаются в CLI.

## 12. Счётчик расходов

Backend endpoint:

```text
GET /api/pi/quota
```

Он читает credential Pi локально и обращается к:

```text
/v0/resource/plugins/cpa-user-quota/me
```

Ключ не попадает в browser.

В UI отображается стоимость текущего quota window — обычно за сегодня. В раскрытии также доступны:

- стоимость за всё время;
- количество запросов за день;
- топ моделей по расходу;
- записи без цены.

## 13. Фоновые задания

Файлы:

- `jobs.js` — расписание и журнал;
- `job-executor.js` — изолированный Pi runtime для job;
- `PiJobsDialog.tsx` — интерфейс.

Фоновое задание запускается без инструментов и MCP:

```text
--no-tools
--no-mcp
--no-skills
--no-prompt-templates
--no-context-files
--no-approve
```

Фоновые задания работают, пока приложение запущено и Mac не спит. Они не запускаются, если обычные чаты заняли доступную capacity.

Модели для заданий запрашиваются отдельно (`listJobModels`), без расширений, поэтому список у задания может отличаться от активного чата. Реальный запуск упирается в провайдера: в безопасном режиме cliproxyapi не подключён, ответ — `401 unknown_key`. Успешное выполнение пока проверено только на fixture.

## 14. Безопасность

- HTTP-сервер слушает только `127.0.0.1`.
- Проверяются `Host` и `Origin`.
- Electron IPC разрешён только main frame нашего окна.
- Включён CSP, запрещены frames/objects и внешние подключения.
- Внешние HTTP(S)-ссылки открываются через системный браузер.
- API-ключи не передаются в React.
- Диагностический лог не пишет prompt, текст сообщений, изображения и секреты.

## 15. Диагностический лог

Временно включён лог:

```text
${os.tmpdir()}/egorov-chat-debug.log
```

На macOS это `/var/folders/.../T/egorov-chat-debug.log`; путь задаёт `diagnostic-log.js`. Переопределяется `EGOROV_DEBUG_LOG`.

Он пишет JSONL-события:

- `runtime_start`, `runtime_stop`, `runtime_close`;
- `rpc_send`, `rpc_response`, `rpc_timeout`;
- `rpc_event` с типом Pi-события;
- `pi_stderr`;
- `chat_request`, `chat_finish`, `lane_finish`;
- ошибки процесса и отклонённые pending RPC.

Текст сообщений и секреты исключаются. После 5 МБ файл переезжает в `.previous`.

Настройки:

```bash
# выключить
EGOROV_DEBUG=0 npm start

# другой путь
EGOROV_DEBUG_LOG=/tmp/my-egorov.log npm start
```

После изменения кода приложение нужно перезапустить через Quit → Start. Закрытие окна macOS не всегда останавливает backend.

## 16. Работа при блокировке Mac

В `~/.pi/agent/settings.json` установлено:

```json
"httpIdleTimeoutMs": 0
```

Это отключает пятиминутный idle timeout Pi для provider/WebSocket.

Но закрытие крышки Mac обычно переводит систему в sleep и останавливает сеть/таймеры. Для настоящей фоновой работы нужны:

- открытая крышка + `caffeinate`;
- или clamshell-режим: питание, внешний монитор и клавиатура.

## 17. Важные ограничения

- Это локальное приложение: удалённого server-side worker нет.
- При полном sleep Mac модель не продолжает нормально работать.
- При закрытии окна backend может остаться жить до Quit.
- Терминальные панели расширений Pi не поддерживаются через RPC; обычные confirm/select/input работают.
- `typecheck` относится к frontend-пакетам Egorov, а backend smoke и основной runtime проверяются отдельным `npm test`.
- Собственная модельная логика не реализуется: модельный transport и provider auth остаются ответственностью Pi/CLIProxyAPI.

## 18. Карта файлов

```text
pi-desktop/
├── src/                        backend
│   ├── main.js                 Electron main process
│   ├── preload.js              безопасный IPC bridge
│   ├── chat-adapter.js         локальный REST/SSE адаптер
│   ├── pi-runtime.js           один Pi RPC child process
│   ├── session-catalog.js      список, поиск и удаление сессий
│   ├── session-transcript.js   проекция JSONL → видимые сообщения
│   ├── run-identity.js         защита от дублей и гонок persistence
│   ├── jobs.js                 планировщик фоновых заданий
│   ├── job-executor.js         изолированный runtime для заданий
│   ├── personal-todos.js       личные задачи: store и зеркало vault
│   ├── todo-rpc.js             unix-сокет для инструментов Pi
│   ├── quota.js                расходы CLIProxyAPI
│   ├── connections.js          подключения и MCP
│   ├── pi-settings.js          настройки Pi и схема
│   ├── pi-activity.js          дерево шагов ответа
│   ├── diagnostic-log.js       структурированный лог
│   └── generate-settings-schema.js
├── ui/                         React + Vite; prod-сборка в ui/dist
├── extensions/                 расширения Pi (egorov.ts, personal-todos.ts)
├── tests/                      unit-тесты и UI/CDP-стенды
├── docs/                       ARCHITECTURE, HANDOFF, PLAN, AUTOMATION_PLAN, BUTTON_AUDIT
├── assets/                     иконки приложения
├── design/                     визуальный эталон интерфейса
├── scripts/                    pack-friend, рендер иконки, миграция сессий
├── bin/                        CLI egorov-chat
├── open-egorov.js              запуск Electron из CLI
└── package.json
```

Точка входа приложения — `src/main.js` (поле `main` в `package.json`). Electron раздаёт `ui/dist`; `PI_UI_DIST` позволяет указать другую тестовую сборку того же клиента. `scripts/pack-friend.sh` упаковывает готовый `ui/dist`.

Компоненты задач, настроек и меню `/` живут в `ui/src/components/`. `ui/src/api.js` связывает окно с HTTP и IPC, `ui/src/activity.js` разделяет ответ и шаги. `extensions/personal-todos.ts` даёт Pi инструменты для задач.

## 19. Команды разработчика

Из корня проекта:

```bash
npm install
npm start
npm test
npm run typecheck
npm run build
```

Проверка Pi RPC вручную:

```bash
pi --mode rpc
```

Проверка расхода:

```bash
curl -s http://127.0.0.1:<port>/api/pi/quota
```

Проверка версии backend:

```bash
curl -s http://127.0.0.1:<port>/api/pi/version
```
