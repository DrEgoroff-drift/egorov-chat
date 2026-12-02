# Egorov AI — передача другому ИИ

## Текущее состояние: один интерфейс

- `ui/` — единственный React + Vite клиент. Запуск из корня: `npm ci`, `npm --prefix ui ci`, `npm run build`, `npm start`. Electron и `pack-friend` используют `ui/dist`.
- Старые клиенты удалены из рабочего дерева. CI проверяет `npm test` и `npm run test:ui`; для Electron используется macOS и одноразовый профиль с синтетическими сессиями.
- При открытии диалога загружается последняя страница; старые записи подгружаются при прокрутке вверх. Служебные сводки остаются в Pi, а не в ленте.
- Ниже — история этапов, а не инструкция по сборке.

## 25.11 — личные задачи, `/`-команды, диалог настроек

- Работы 24–25.11 ранее не были описаны нигде. Все имена `librechat-*` в исторических разделах ниже — прежние: актуально `src/chat-adapter.js` и `ui/`.
- **Личные задачи.** `personal-todos.js` — store с валидацией, атомарной записью `tasks.json` в `userData/personal-todos/` и зеркалом `Задачи egorov Chat.md` в личном vault (по умолчанию `~/Claude Personal`). Зеркало защищено от внешней правки: если заметку изменили, копия не перезаписывается. Папку с сегментом `Claude Work` как vault выбрать нельзя. `todo-rpc.js` — приватный unix-сокет, каталог `0700`, единственный писатель — Electron. `extensions/personal-todos.ts` даёт Pi инструменты `egorov_todo_create` и `egorov_todo_search`. IPC: `todos:list`, `todos:change`, `todos:vault`. UI: `PersonalTodos.tsx`, `TodoQuickView.tsx`, `TodoResizeHandle.tsx` (ширина в localStorage, минимум 288 px, чат не уже 370 px, overlay при узком окне). Данные живые и на момент проверки непустые.
- **`/`-команды.** `usePiSlashMenu.tsx`: локальные `/compact`, `/settings`, `/terminal` плюс команды Pi из `get_commands` текущей сессии. Enter/Tab выбирают, Escape закрывает, IME и модификаторы не перехватываются.
- **Настройки.** `PiSettingsDialog.tsx` + `settings-panes.tsx`: разделы Аккаунт (Профиль, Интерфейс) и Pi (Чат, Подключения, Навыки), доверие папке, обновление навыков и пакетов, ключ провайдера только на запись, вход через терминал Pi, переключатели MCP правят `mcp.json` без живого disconnect.
- **`sessionMetrics.ts`** — метрики (usage, скорость) в памяти только по подтверждённому id, без `/c/new`, LRU 64, `useSyncExternalStore`.
- **Проверено 25.11:** `parallel-sessions.test.js` покрывает два transport lane на фикстуре, изоляцию snapshot, независимый Stop и владение writer'ом.
- **Не проверено:** real-provider E2E, поведение задач на рабочих сессиях после Quit/start, native-диалоги, живой `401` у jobs.
- Рабочее приложение на `127.0.0.1:61337`; в момент проверки `/api/stream-status` отдавал `active:true` — не перезапускать и не отправлять prompts.
- **Раскладка репозитория:** backend в `src/`, документация в `docs/`, тесты в `tests/`. Точка входа `src/main.js`, интерфейс `ui/dist`. Состояние основного процесса обновляется после полного перезапуска.
- Репозиторий опубликован: приватный `https://github.com/DrEgoroff-drift/egorov-ai`, ветка `main`. `node_modules`, `dist`, `coverage`, `.turbo` игнорируются; после клонирования нужен `npm ci`, `npm --prefix ui ci` и `npm run build`.

### Сверка открытых проблем с кодом (25.11)

- **Пагинация истории:** текущий клиент использует `GET /api/pi/history?conversationId&before`; восстановление live-ответа и финальные SSE-frame тоже запрашиваются постранично.
- **Пустой SSE-frame:** текущий парсер в `ui/src/api.js` пропускает пустые и некорректные фреймы. Первопричина прежнего обрезанного frame не воспроизведена.
- **auto_retry:** адаптер принимает `set_auto_retry` и `abort_retry` как команды, но состояние retry в UI не проецирует. `RetryableError` во фронте — общий компонент LibreChat, к Pi-retry отношения не имеет.
- **Jobs:** `job-executor.js` по-прежнему запускает с `--no-tools --no-mcp` (и остальными `--no-*`), модели берутся отдельным `listJobModels`. Блокер — провайдер без extensions, ответ `401 unknown_key`.
- **Single-writer:** блокировки JSONL между приложением и терминальным Pi нет — ни lease, ни lock-файла в `main.js`, `chat-adapter.js`, `session-catalog.js`, `jobs.js`.

## 16.11 — версия 0.1.1: исправление дублей и переименование

- Актуальные пути: `src/chat-adapter.js`, `tests/chat-adapter.test.js`, `ui/`; фабрика `createChatAdapter`. Имена прежних компонентов ниже относятся к историческим сборкам.
- Причина дублей: обычные сообщения Pi НЕ вызывают `entry_appended`; это событие расширений. Новый `run-identity.js` фиксирует множество ID перед prompt, затем находит новый user на активной ветке через `get_entries`. `message_end` запускает отложенное подтверждение после persistence. Snapshot использует один canonical user и один live response. Сравнения/удаления по тексту нет.
- Исправлены 25×/burst обновления sidebar (`pi-session-start` только один раз после durable acceptance), fallback заголовка, preview последнего видимого сообщения, пустые HTTP/SSE errors; удалён неиспользуемый audio iframe, заблокированный CSP. Ошибки отказа до сохранения сохраняют причину и черновик.
- Новые проверки: `chat-recovery.test.js`, `run-identity.test.js`, `tests/ui-duplicate-recovery-smoke.mjs`; fixture использует настоящие `message_start/message_end`, а не выдуманное user `entry_appended`. **92 root tests, 37 SSE tests, TypeScript, builds** проходят. A/B/A, reload, Stop одного из двух чатов, shorter canonical final, отсутствующий sessionName и нулевые history rescans на 25 SSE updates проверены в disposable Electron.
- Артефакты и резервная копия: `/tmp/egorov-repair-20261116/`. Сборка frontend `dist/` внутри этого каталога. Рабочий процесс во время публикации имеет активный ответ; НЕ перезапускать его. Новый backend применяется после Quit/start. Временная совместимая ссылка прежнего UI-пути удаляется новым main автоматически после успешного bind порта. Данные Pi/настройки не менялись.
- Не считать устранёнными все сетевые сбои: исправлен вторичный JSON.parse на пустой ошибке; первопричина прежнего truncated/malformed большого SSE frame ещё не воспроизведена. Pagination frontend остаётся незавершённой. Нет real-provider E2E, все новые prompts — fixture.

## 12.11 — текущая диагностика «думает, но не работает»; pagination WIP

- Пользователь прервал задачу «последние40 сообщений + подгрузка вверх» ради диагностики зависшего GUI при двух чатах. **Pagination НЕ завершена/НЕ опубликована.** Пока изменены только `session-transcript.js` и `librechat-adapter.js`: optional projection/page40, `/api/pi/history?conversationId&before`, tail-only file cache, opt-in `limit=40` snapshot / `piHistoryLimit` final. Frontend по-прежнему запрашивает всю историю. Checkpoint до этих правок: `/tmp/egorov-history-pages/checkpoint/`. Не считать текущий backend полностью проверенным и не публиковать незавершённый этап. Старый рабочий процесс этих правок не загружал.
- Рабочий Electron на диагностике PID67534, HTTP61337, primary Pi child67548; CDP не включён. PID исторические — перепроверять. Никаких prompts/abort/restart/reload во время диагностики не выполняли; Terminal Pi/рабочие JSONL не меняли.
- Скриншот буфера `/tmp/egorov-freeze-clipboard.png` показывает чат `Mikhail Ivchenko (CMO)`, старое `Request was aborted`, запрос «Еще раз давай» и `WebSocket error`, при этом sidebar/Stop ещё активны. Буфер только прочитан, не изменён.
- Сессия `<session-id>`, файл `~/.pi/agent/sessions/--<рабочий каталог>--/2026-11-12T13-33-19-752Z_01a1cff6-7c04-7392-953b-bc6ae001cc7a.jsonl`: user13:38:57Z, assistant13:49:24Z stopReason:error / WebSocket error / cliproxyapi,gpt-6-astra; затем без нового user assistant13:52:06Z stopReason:stop,17744 символов текста/4482 output tokens. Это завершившийся ответ, не потерянная история. На первом status-check был1run, на двух следующих0. Локальное время этих событий16:38/16:49/16:52.
- `/tmp/pi-desktop-main.log` около6470:13:39:56Z `SyntaxError: Unexpected end of JSON input`, затем `error in server stream`. В transport `librechat-ui/packages/chat/src/core/transport/sse.ts` error handler безусловно JSON.parse(e.data); пустое тело транспортной ошибки порождает вторичный SyntaxError. Существующий helper parseErrorBody уже безопасен, но send error handler его не использует. Нет доказательства, что первичный сетевой сбой вызван параллельными сессиями.
- Pi поддерживает auto_retry_start/end (`dist/core/agent-session.js`, около3103), но adapter не проецирует retry-state в UI; PiThread показывает live «думает/отвечает», не различая ожидание/retry/отсоединённый SSE. Отдельный фикс этой диагностики **ещё не внесён**. Проверить восстановление после dropped SSE без resend/abort и ясный статус ожидания/retry; не выдавать отсутствие токенов за доказательство мёртвого runtime.

## Обновление 12.11 — composer: текст во всю ширину

- Пользователь уточнил скриншотом: речь о переносе строк в поле ввода. Теперь при любом непустом тексте textarea занимает всю внутреннюю ширину, Model/Effort/send отдельной строкой снизу (не только во время queue). Пустое поле остаётся28px, controls рядом. Изменены только4 scoped selectors в `workspace.css`; не возвращать idle draft в две боковые колонки.
- Новый `ui-composer-width-smoke.mjs` прошёл после воспроизведения baseline490/690px. Теперь688/688px при viewport1342 и491/491 при900; длинные слова/абзацы/Shift+Enter/clear/overflow проверены. Images/activity/ранняя очистка sent image повторно зелёные. **85 tests, types/build зелёные**.
- Последний dist `/tmp/egorov-fullwidth/dist`, опубликован; артефакты `/tmp/egorov-fullwidth/`. Рабочее приложение не reload/restart (1 ответ), после окончания Quit/start Egorov AI. Предыдущий вопрос ниже о смысле «переноса» разрешён; проверку переноса приложения пользователь здесь не просил.

## Обновление 12.11 — отправленная картинка очищается при принятии

- Последний dist: `/tmp/egorov-attachment-ack/dist`, опубликован, рабочее окно/процесс НЕ restart/reload (1 ответ). После завершения Quit/start Egorov AI. Terminal Pi/реальные JSONL не тронуты.
- Исправлен подтверждённый баг: thumbnail ранее оставался в composer до final. Теперь `librechat-adapter.js` публикует `piAccepted` после настоящего user entry_appended в primary/secondary; `useSSE` очищает только sent attachment references при первом подтверждении. Отказ до принятия сохраняет вложение, новое вложение в процессе ответа не удаляется. Не очищать просто на первоначальном SSE publish — он идёт до write/prompt acceptance.
- **85 tests + TypeScript/build/syntax зелёные**; UI images/activity/rejection/next-draft и recovery A/B/reload/Stop прошли. Baseline новой проверки был красным. Артефакты `/tmp/egorov-attachment-ack/`. Real vision/provider не тестировались.
- Ещё вопрос пользователя «такой перенос» пока не уточнён: спросили, речь о переносе строки или переносе приложения на другой компьютер. Не утверждать, что проверили эту часть.

## Обновление 12.11 — скорость переключения и переименование

- Видимое имя теперь **Egorov AI**. Desktop launcher: `~/Desktop/Egorov AI.app` (старый каталог переименован, не дубликат); новая mint/obsidian E-иконка в `assets/egorov-ai.{svg,png,icns}`. Bundle ID/internal package/CLI не меняли. `main.js` сохраняет прежние userData/sessionData перед setName; никаких миграций/удаления историй или настроек.
- Последняя сборка `/tmp/egorov-ai-speed/dist`, опубликована. Рабочий `127.0.0.1:61337` НЕ restart/reload, последний статус 1 активный ответ. После завершения Quit/start только Egorov AI; новая Dock-иконка настроена через app.dock.setIcon и launcher ICNS, живое рабочее окно ещё старое. Metadata/иконка/права executable launcher проверены, LaunchServices зарегистрирован. Не трогать Terminal Pi.
- Live snapshots теперь попадают в общий query cache и видны немедленно после возвращения, потом серверная сверка. Не возвращать эвристику длины. Pi navigation не уничтожает кэш; explicit deletion остаётся. Sidebar не сканирует все сессии на каждый pathname; intent-prefetch одного hover/focus после120ms, без activate/prompts.
- `findSession`: bounded cache только путей + ID filename fast-path, без чтения текущего чужого JSONL. Header/content перепроверяются, импортированные имена/deletion поддержаны. Новый regression `session-lookup.test.js`.
- **83 tests, types/build/syntax зелёные**; `ui-fast-switch-smoke.mjs` доказывает немедленное отображение при latency1800ms: baseline live1841.5ms, final live48.9ms, warm37–43ms, prefetched57.3ms. Эти цифры fixture, не универсальная гарантия. Recovery A/B/reload/Stop/animation/final и 1200-history/reader-position повторно зелёные. Артефакты `/tmp/egorov-ai-speed/`. Подробности PLAN; native рабочий перезапуск остаётся пользователю после ответа.

## Обновление 12.11 — восстановление сессий, полный повторный regression

- Последняя опубликованная сборка: `/tmp/egorov-session-repair/dist`; production `librechat-ui/client/dist`, прежние assets сохранены, index заменён атомарно. Рабочий Electron НЕ перезапускался/НЕ reload: на последней read-only проверке `127.0.0.1:61337` один активный ответ. После его окончания нужен Quit/start только Egorov Chat. Не утверждать, что новый backend уже работает; Terminal Pi не трогать.
- Один `usePiRunView` observer вместо двух polls; `usePiCommandAccess` делит capability. Восстанавливаются реальные messages + pi metadata + thinking-only placeholder + startedAt. Убраны `rememberTranscript`/эвристика длины. Version/unchanged экономит чтение истории; финал всегда сверяется с canonical transcript. Старая idle-копия не мигает после SSE и не сбивает scroll/expanded details.
- Adapter удерживает владение runtime на время async final, secondary readers ждут readiness своего процесса. SSE несёт createdAt. Controls защищены от поздних ошибок/действий другой route; reset/queue/interrupt используют исходную сессию. Model/Effort не обходят primary ownership. Верхняя ошибка от другого чата больше не переносится в текущий.
- Сохранить утверждённую текущую геометрию (28px composer, footer24px, текущие compact rows51px), folder filter и shadow thinking-avatar — НЕ возвращать старые 714×103/60.5px demo-параметры. Исправлены baseline textarea, перенос text fences и видимость `/ команды` на 900px. Tool start завершает предыдущий reasoning-сегмент; summary показывает текущий шаг. Ticker виден при ручном раскрытии; карточка автоматически не открывается.
- **82 unit tests, TypeScript и build зелёные**; новые UI A/B/A + thinking/clock/reload/Stop/late-error/unchanged-poll + повторные command-access/activity-images/1200-history/automation/message-layout прошли на disposable fixtures. Старые три TS ошибки закрыты. Checkpoint/logs/screenshots `/tmp/egorov-session-repair/`. Не путать тестовые исправления селекторов/дат с продуктовым дефектом. Real-provider UI E2E не проводился; реальные истории/ключи не менялись.
- Подробности и границы — новый раздел PLAN 12.11. Text settings всё ещё blur-save. Jobs/provider/внешние разрешения/общая блокировка JSONL с Terminal остаются вне исправления.

## Обновление 12.11 — доступность Model/Effort при параллельной работе

- Текущий `dist` опубликован из `/tmp/egorov-command-fix/dist`. Рабочее окно НЕ reload/restart: одна активная генерация. Полностью применить после окончания через Quit/start только Egorov Chat.
- `usePiCommandAccess` + capability `canConfigure` в snapshot=0 предотвращают ошибку смены параметров чужого primary. Model/Effort отключены только на время недоступности; параллельная отправка остаётся. Независимая конфигурация idle/new runtime при занятом primary не реализована, это честная безопасная блокировка.
- В PiDesktopControls убран stale cache shortcut при возвращении, добавлена version-защита refresh и обновление при разблокировке. Не возвращать старую геометрию: сохранены последние пользовательские изменения composer, shadow thinking-avatar, project filter и autosave settings.
- 77 tests + build + новый fixture UI A/B/A passed; 3 прежние ошибки TypeScript остаются. Подробности PLAN 12.11. Не утверждать, что работающий пользовательский процесс уже загрузил исправление.

## Обновление 11.11 — аудит отступов и функций после редизайна

- Новейшая сборка: `/tmp/egorov-function-dist`, опубликована; рабочее пустое окно обновлено без перезапуска backend и без prompts. Проверены отсутствие генерации/черновика/вложений до reload. Старые assets сохранены.
- Полный ограниченный аудит: `design/FUNCTION_AUDIT.md`. Исправлены вертикальное смещение списка 2.5 px и высота строк; левые координаты совпали с reference. Refresh виден; shortcut hint настоящий; menu содержит jobs/settings/terminal; context закрывается собственной кнопкой.
- `PiTaskTable.tsx`/`taskTable.ts`: display-only карточки только из известных Markdown-таблиц, исходная таблица доступна. `PiTurnActions`: копирование целого ответа; `PiThread`: смена дат. Исходные JSONL не меняются, статусы/источники не выдумываются.
- **72/72** tests, types/build; новые mouse-driven message/layout tests, повторные window/automation/1200-history/activity+images прошли. Артефакты `/tmp/egorov-function-audit/`. Новые fixtures не использовать на рабочих сессиях.
- Не объявлять весь функционал проверенным: native dialogs, shell/export/compact/fork/auth не выполнялись в этом проходе. Regenerate, автоматические provenance/панель упомянутых задач из демо не реализованы. Ограничения jobs/provider и single-writer остаются.

## Обновление 11.11 — запуск восстановлен, дизайн window.html

- Актуальный визуальный эталон: `design/reference/window.html` (копия указанного Андреем localhost:8765), пояснения в `design/README.md`. Не заменять рабочий интерфейс демонстрационной страницей с фальшивыми задачами.
- Исправлено падение всего чата из-за `form.watch`, отсутствующего в CustomFormContext: теперь `useWatch` через control. Typecheck до правки воспроизводил ошибку, после — проходит.
- Добавлены `workspace.css`, `PiAvatar.tsx`/`avatar.css`, Pi titlebar/rail, согласованы история/header/composer/context. Основная геометрия совпадает с reference: 41/61/270/88 px, composer 714×103 при viewport1342×824. Это не нулевой full-image pixel diff.
- **70 unit tests**, types/build, fixture UI (новый `ui-window-smoke.mjs`), A/B/reload/Stop/jobs/MCP и 1200-history прошли. Подробности — PLAN 11.11; `/tmp/egorov-window-audit/`.
- Опубликована `/tmp/egorov-window-dist` без удаления старых assets. Рабочее приложение **запущено**, маршрут `/c/new`, тема quiet, CDP9339, runningAgents пуст. Старые записи ниже «не перезапускался» относятся к предыдущему этапу. Запуск через Desktop/Egorov Chat.app проверен. Не использовать исторические PID для cleanup.
- Реальные prompts на этом этапе не отправлялись; рабочие истории не изменялись. Ограничения jobs/auth/external automation ниже остаются.


## Обновление 10.11 — читать прежде исторического описания ниже

После команды «Все делай» реализация продолжена. Старые формулировки ниже «frontend не читает snapshot» и «последние изменения не проверены» относятся к предыдущему состоянию. Актуальный протокол — `PLAN.md`, раздел **10.11**.

- Два параллельных чата, session-scoped Stop, A→B→A и renderer reload прошли fixture UI. Два настоящих TEST runtime одновременно стартовали; abort A не остановил B. Четыре дополнительных server regression и существующие проверки переключения проходят.
- Добавлены `jobs.js`, `job-executor.js`, `connections.js`, `PiJobsDialog.tsx`, `usePiRunView.ts`, HTTP jobs/model-list/connections API. Jobs: manual/once/interval, durable journal, отмена/пауза, текстовый файл-watcher. MCP: реальное изменение enabled в пользовательской конфигурации, не live disconnect.
- **69 tests**, TypeScript/build прошли. `/tmp/egorov-automation-dist`; `/tmp/egorov-automation-audit/result.json`, screenshots и `live.json`. Новые драйверы: `tests/{automation-preview.cjs,ui-automation-smoke.mjs,live-automation-smoke.cjs}`. Только fixture и отдельные TEST-сессии.
- **Реальное исполнение jobs блокируется провайдером:** в безопасном режиме отключены extensions, поэтому cliproxyapi отсутствует; wc/gpt-6.1-sol отвечает 401 unknown_key. Успешный результат job проверен лишь на fixture. Список моделей jobs получаем отдельным `listJobModels` без extensions, а не из активного чата. Ключи не менять/не печатать; расширения не включать вслепую ради обхода.
- Рабочий Electron НЕ перезапускался. Frontend публикуется для следующего полного запуска с сохранением старых assets; новый backend загружается только после Quit/start. Не рестартовать живую рабочую генерацию. Общей блокировки JSONL против терминального Pi нет.
- Ещё нужны: работающий provider jobs, реалистичный real-provider UI E2E, lifecycle/crash coverage, добавление/login/live MCP management, разрешения и внешние writers/outbox, отдельно согласованный background worker. Файловый watcher пока только возвращает анализ в журнал, не пишет наружу.
- Main-process scheduler использует single-writer atomic JSON, не SQLite/lease. Не запускать второй worker поверх этого файла. После Quit задачи не работают, при новом запуске прерванные задачи маркируются interrupted без autoretry. После сна missed intervals coalesce.

---

Ниже — исторический контекст recovery и прежний план; при противоречиях приоритет у обновления выше.

## Корень проекта и цель

`~/Claude Personal/pi-desktop`

Это отдельный личный проект: Electron + frontend LibreChat + локальный REST/SSE адаптер к Pi RPC. Не переносить в рабочий Obsidian vault. Открыть этот каталог как project/workspace нового ИИ. Не копировать приложение в новый каталог: два дерева исходников создадут путаницу со сборками и запущенными процессами.

Задача сейчас: восстановление после переключения чатов во время генерации, затем безопасная мультисессионность. Не делать очередной визуальный редизайн вместо исправления жизненного цикла.

## Состояние на момент передачи

- Пользователь переключился с работающего диалога и вернулся. Поток UI потерян; повторное «продолжай» встретило занятого Pi. Frontend показал чужую ошибку «The model provider could not complete this request / Branch without files».
- Рабочая история сохранилась. Запрос «продолжай» в последних сохранённых user messages не найден — не считать его выполненным.
- На скриншоте есть отложенный текст `1.Не исчезают картинки, если ты их прикрепил и отправил 2. в одну строчку сделай та...`. Полный текст НЕ восстановлен. После открытия приложения ни в composer, ни в просмотренных localStorage/sessionStorage/IndexedDB его не обнаружено. Не додумывать окончание; попросить пользователя повторить, если восстановить из browser storage невозможно.
- Исходный Electron PID 29890 оставался жив, когда его окно было закрыто; `/api/stream-status` показывал active=true. Чтение `/api/messages` через requestRpc автоматически подняло idle Pi child после остановки прежнего процесса. Поэтому нельзя определять реальную генерацию одним activeStream или наличием процесса.
- С разрешения пользователя восстановить работу перезапущен только Egorov Chat, без терминальных Pi. Сохранён origin `http://127.0.0.1:50743`, запущен CDP 9339; открыт исходный диалог. Проверка после восстановления: alerts=[], runningAgents()=[], история видна. Повторный prompt НЕ отправлялся.
- Этот же диалог открыт в терминальном Pi, который выполняет текущую работу. Нельзя запускать параллельную генерацию в той же сессии из приложения! Другой ИИ должен работать в новой сессии, с корнем проекта выше.
- Было несколько чужих/предыдущих UI-fixtures на 9342/9344/9347/9348. Они не завершались при восстановлении. Перед любым cleanup проверять текущий PID, команду и владельца; исторические PID не использовать.

## Файлы текущего незавершённого исправления

### Уже изменены

1. `main.js`
   - Сохранение порта в settings, `PI_DESKTOP_PORT` для восстановления прежнего origin.
   - Повторный запуск создаёт окно, если прежнее уничтожено.
   - На macOS закрытие последнего окна больше не останавливает Pi; shutdown остаётся в before-quit.
   - Эти изменения загружены в восстановленный процесс, но полноценные lifecycle regression tests ещё не написаны.
2. `librechat-adapter.js`
   - `listen(port = 0)` с обработкой ошибки bind. Этот небольшой этап прошёл существующие 57 тестов и использован при восстановлении.
   - **ПОСЛЕДУЮЩИЕ изменения НЕ проверены и НЕ загружены в работающий процесс:** primaryRun snapshot; GET `/api/pi/run?conversationId=...`; busy refusal как SSE final/earlyAbort + piNotice вместо 409; очистка snapshot при finish.
   - Это только backend-заготовка! Frontend ещё НЕ читает `/api/pi/run`, не обрабатывает piNotice и не восстанавливает отображение активного потока. Не объявлять переключение исправленным.

### Прочитаны, но в этом проходе ещё не исправлены

- `librechat-ui/client/src/hooks/SSE/useSSE.ts`: cleanup вызывает controller.abort(), транспорт превращает это в abort-событие. Нужно отделить уход со страницы от явной остановки агента.
- `librechat-ui/packages/chat/src/core/transport/sse.ts`: signal.abort → cancel → event abort. Не ломать другие endpoints глобальной правкой.
- `librechat-ui/client/src/hooks/SSE/abort.ts`: downstream abort/final/error путь.
- `librechat-ui/client/src/hooks/Chat/provider.tsx`: query сообщений, useAdaptiveSSE, useResumeOnLoad, useQueueDrain. Pi не имеет LibreChat generation epoch/server queues.
- `librechat-ui/client/src/data-provider/Messages/queries.ts`: query key `[QueryKeys.messages, id]`, защита optimistic хвоста.
- `librechat-ui/client/src/components/Chat/Input/ChatForm.tsx`: чужая очередь DuringRunSendButton и управление stop. На скриншоте именно upstream queued draft; это не доказательство, что он поставлен в Pi follow_up.
- `librechat-ui/client/src/components/Desktop/PiDesktopControls.tsx`: refresh вызывает activate, события Pi пока не везде связаны с sessionId; возможны чужие статусы после навигации.

## Остальная архитектура

- `pi-runtime.js`: subprocess JSONL, корреляция RPC, ready/timeout, restart/stop. requestRpc в main.js автоматически запускает runtime при отсутствии child.
- `preload.js`: ограниченный IPC bridge.
- `session-transcript.js`: проекция canonical Pi history, IDs и parent links.
- `session-catalog.js`: список, поиск, удаление сессий.
- `pi-activity.js`, frontend `components/Desktop/{PiThread.tsx,PiActivity.tsx,activity.ts}`: свёрнутое дерево шагов.
- `components/Desktop/{attachments.ts,PiImage.tsx,PiMessageImages.tsx}`: вложения/preview.
- `components/Desktop/{compact.css,activity.css}`: интерфейс. Есть параллельные изменения плотности, не перетирать.
- Актуальный frontend: `librechat-ui/client/src`, отдаваемая сборка: `librechat-ui/client/dist`. Корневые `renderer.js`, `index.html`, `styles.css` — старый интерфейс, не основной.
- `PLAN.md` — история этапов и проверок; `BUTTON_AUDIT.md` — прежний протокол кнопок с обновлением статусов.

## План следующего этапа

### 1. Зафиксировать состояние и одного исполнителя

- Сначала прочитать этот файл, PLAN.md, актуальные исходники и процессы. Не стартовать генерацию в рабочем диалоге.
- Корень проекта сейчас не Git repository (у frontend может быть свой). Создать контрольную копию изменяемых файлов; при необходимости согласовать отдельную git-историю, не добавлять node_modules, сессии и секреты.
- Проверить, что предыдущий ИИ больше не редактирует эти же файлы.
- Зафиксировать результат recovery: приложение открывается, история сохранена; полный queued draft пока не восстановлен.

### 2. Воспроизвести переключение на fixture

- Синтетические диалоги A/B, длинный удерживаемый поток A.
- A → B → A во время текста и tool execution. Проверить, что prompt ушёл ровно один раз, abort не ушёл от unmount, история/статусы/кнопки привязаны к верному ID.
- Ещё один send в A во время активного запроса: не новая генерация, не provider error, текст и вложения остаются в черновике.
- Финал во время отсутствия на странице; возврат после финала; закрытие окна/повторное открытие на macOS; child crash.
- Воспроизведение зафиксировать тестом ДО продолжения правок.

### 3. Сначала один работающий агент + свободное чтение чатов

- Разделить выбранный UI-диалог и исполняемую Pi-сессию. Просмотр B не должен переключать/останавливать runtime A.
- Cleanup подписки UI — detach, не abort. Явный Stop — canonical sessionId, clear_queue → abort.
- Реализовать безопасное восстановление наблюдения за A: snapshot/poll или reconnect. Backend primaryRun уже начат, но требует тестов, parentId reconciliation, final/error/cleanup и stale-response защиты.
- Не перезаписывать живые сообщения устаревшим fetch, не добавлять optimistic дубль после canonical final. Не сохранять второй набор IDs в Pi.
- Состояние running сверять с реальным runtime, не держать вечный activeStream после stop/crash.
- Ошибки admission отделить от provider failure; убрать неподдерживаемую кнопку Branch without files для Pi.
- Отключить неподключённую upstream queue для Pi или явно связать её с Pi steer/follow_up. Сохранять текст до принятия команды.

### 4. Проверки восстановления и сохранности

- После перехода A → B → A видно промежуточный ответ без второго prompt.
- Завершённый ответ соответствует JSONL и GET history; IDs стабильны; исходная история не перезаписана.
- Черновик/вложения каждого диалога не переходят в соседний, сохраняются при refusal.
- Закрытие окна не останавливает фонового агента; Quit делает контролируемый shutdown. Повторный запуск открывает окно.
- Порт/origin сохраняется; занятый порт даёт понятную ошибку, без случайного подключения к чужому процессу.
- Один real-Pi тест только в отдельной TEST-сессии и временной папке, затем скриншоты/ручные клики.

### 5. Два одновременных агента — обязательный первый релиз

Уточнение Андрея после передачи: нужны **два реально одновременно работающих чата**, затем запуск подключений и jobs (кнопка / расписание / интервал), включая наблюдение за источниками и разрешённые внешние действия. Полный следующий план: `AUTOMATION_PLAN.md`. Этапы восстановления выше — необходимые шаги к двум чатам, а не замена этого требования режимом одного агента.

- Изолировать stream/state/events/commands/stop по sessionId и slot.
- `streamOnSecond` пока не обеспечивает полноценное live-отображение и управление. Не считать существование runtime2 готовой мультисессионностью.
- Сначала тесты двух независимых fixture runtime; потом real TEST A/B. Одну JSONL-сессию из терминала и GUI одновременно не исполнять без защиты single-writer.

## Проверки и публикация

```sh
cd '~/Claude Personal/pi-desktop'
npm test
npm run test:ui     # Vite + Electron на фикстуре
```

Существующие harness: `tests/ui-preview.cjs`, `tests/fixture-stream.cjs`, `tests/ui-cdp.mjs`, `tests/ui-stream-smoke.mjs`, `tests/long-history-preview.cjs`, `tests/visual-real-desktop.cjs`. Новые проверки 24–25.11: `ui-personal-todos-smoke.mjs`, `ui-todos-layout-smoke.mjs`, `ui-slash-menu-smoke.mjs`, `ui-settings-layers-smoke.mjs` — запускать только на disposable `automation-preview.cjs`, клики по настоящим координатам. Real тесты opt-in. Использовать свободные порты, не перезапускать рабочее приложение без необходимости.

После зелёных тестов и просмотра UI обновить PLAN.md, опубликовать сборку с сохранением прежних hashed assets. Не трогать working window без подтверждения и не писать «всё работает» по одному build.

## Артефакты восстановления

- `/tmp/egorov-recovery/clipboard.png` — исходный скриншот ошибки.
- `/tmp/egorov-recovery/restored.png` — снимок восстановленного окна.
- `/tmp/egorov-recovery/checkpoint/` — backup JSONL, settings.json, main.js, librechat-adapter.js до recovery.
- `/tmp/egorov-recovery/tests.log` — 57 PASS ДО последней backend-заготовки primaryRun.
- `/tmp/egorov-recovery/application.log` — восстановленный запуск.
- `/tmp/pi-desktop-main.log` — общий журнал нескольких экземпляров, различать origin/время.

Рабочая сессия: `<session-id>`. Реальный файл `~/.pi/agent/sessions/--<рабочий каталог>--/2026-10-29T15-18-19-181Z_01a1883d-932c-72b4-9727-e15c41f9c7bc.jsonl`. Не использовать как тестовую fixture и не запускать на неё второй prompt.
