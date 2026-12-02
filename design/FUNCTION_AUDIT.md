# Аудит после переноса window.html · 11.11.2026

## Исправлено

- Левые отступы уже соответствовали эталону. Исправлены высота поиска (42 → 44.5 px, список был выше на 2.5 px), высота строки (61 → 60.5 px) и межстрочные интервалы. При viewport 1342×824 x/y/width/height заголовка, нового диалога, поиска, фильтров, группы, первой строки и значка точно совпадают с нормализованным reference. Текст начинается на x=123, значок — x=87.
- Refresh истории виден без hover. Подсказка нового чата берётся из настоящей привязки shortcuts (по умолчанию macOS ⌘⇧O), а не фиктивного ⌘N из макета.
- «Задания», «Настройки Pi» и «Терминал» дополнительно доступны через меню ⋯. У контекста есть собственная кнопка закрытия.
- Один блок действий на весь ответ из нескольких assistant entries: копируется весь видимый ответ в исходном Markdown, без user message и скрытых tool results. Добавлены разделители смены даты, а не только дата самого первого хода.
- `PiTaskTable` показывает карточки для Markdown-таблиц с явной колонкой «Задача»/«Название»/Task/Title/Summary и только известными полями key/detail/status. Ссылки и содержимое ячеек сохраняются через прежний Markdown renderer. Статус берётся из текста, не определяется по успешности инструмента. Кнопка «Исходная таблица» возвращает исходное представление. Неизвестные схемы и неполные строки остаются обычной таблицей. JSONL/экспорт не изменяются.
- Кнопки очереди разрешают перенос composer toolbar вместо выталкивания остальных controls за границу.

## Проверено

| Область | Свидетельство и граница проверки |
|---|---|
| Запуск, composer/model/thinking, sidebar | Рабочее окно CDP9339 после idle reload: `/c/new`, пустой draft, `runningAgents=[]`; скриншот `application.png`. Реальные prompts не отправлялись. |
| Карточки, таблица, код, списки, даты, copy | Новый `ui-message-layout-smoke.mjs`: реальные CDP mouse events, проверка hit target, две части assistant answer, точное Markdown copy. Clipboard замокан только внутри fixture, системный буфер не изменён. |
| Контекст, меню, terminal, collapse/restore | Открытие/закрытие через UI. Наличие остальных session actions проверено отдельно от их выполнения. Shell-команды, login/logout, export/compact/fork этим тестом не выполнялись. |
| A/B, reload, Stop, jobs/MCP | `ui-automation-smoke.mjs` на свежем fixture; два удерживаемых потока, независимый Stop, один prompt на чат, синтетические job и MCP. Не real-provider E2E. |
| Вложения и activity | `ui-activity-smoke.mjs`: lazy tree, параметры/результат, клавиатура, hover/modal/Escape, image-only send, optimistic image, ошибка, reload, сохранение нового вложения и rejected draft. Нужен `PI_PREVIEW_IMAGE`; первый запуск без него ожидаемо показал «В буфере нет изображения», после задания синтетической PNG весь прогон прошёл. |
| Геометрия и длинная история | `ui-window-smoke.mjs` и `ui-long-history-smoke.mjs`: 900 px, live/settled avatar, 1200 fixture записей, reader position/dock стабильны. |
| Код | 72/72 unit tests, TypeScript и production build проходят. |

## Что НЕ реализовано из демонстрации

- Кнопка «обновить ответ» — не добавлена как пустая кнопка: у Pi adapter нет upstream regenerate mutation. Продолжение/ветвление остаётся в существующих реальных controls.
- Автоматическое извлечение задач из произвольной прозы, панель упомянутых задач, агрегирование provenance/«3 источника» и проверка их достоверности. Ссылка в тексте или карточке — лишь исходная ссылка, не подтверждение проверки.
- Обещание «Только чтение · ничего не меняю в Jira»: нельзя выводить без реально обеспеченной политики доступа.
- Карточки не предоставляют новых Jira API/actions. Исторические ограничения jobs/auth/external automation сохраняются.
- Нулевое расхождение всех пикселей не заявляется: проверена указанная геометрия и поведение, не равенство реального контента демонстрационному.

## Воспроизведение

```sh
npm test
npm run typecheck
npm --prefix librechat-ui/client run build -- --outDir /tmp/egorov-function-dist --emptyOutDir
./node_modules/.bin/electron tests/reference-window.cjs
PI_UI_PRESENTATION=1 PI_UI_PREVIEW_DIST=/tmp/egorov-function-dist ./node_modules/.bin/electron tests/automation-preview.cjs --remote-debugging-port=9351
node tests/ui-message-layout-smoke.mjs
```

Остальные UI-драйверы запускать на собственных свежих fixtures; не направлять их на порт рабочего приложения. Изображения и журнал: `/tmp/egorov-function-audit/{result.json,cards.png,original-table.png,session-menu.png,narrow.png,application.png}`. Временные artifacts могут быть очищены; код тестов остаётся в проекте.

Опубликована `/tmp/egorov-function-dist`, старые hashed assets сохранены, HTML заменён атомарно. Проверки рабочих running agents, route, draft и attachments выполнены до reload; backend/терминальный Pi не перезапускались. Тестовые процессы закрыты по проверенным PID/командам.
