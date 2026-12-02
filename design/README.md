# Утверждённый эталон Egorov Chat

`reference/window.html` и `reference/avatar.js` — снимок макета, который Андрей указал по адресу `http://127.0.0.1:8765/window.html` (11 ноября 2026). Файлы скопированы без изменений из `/tmp/egorov-thinking`, чтобы эталон не исчез при очистке временных файлов.

Это **дизайн-превью**, не рабочий чат. Пример задач Jira, статусы, комментарии и тексты в нём демонстрационные. Не переносить их в реальные JSONL или рабочие ответы.

Рабочий интерфейс: `librechat-ui/client/src/components/Desktop/{workspace.css,PiAvatar.tsx,avatar.css}` вместе с существующими Pi controls/history/thread. Layout остаётся LibreChat/Pi, не iframe с демо. У макета убраны только внешняя подложка страницы и панель управления демонстрацией; macOS traffic lights — настоящие кнопки Electron.

Геометрия при viewport приложения 1342×824 (внутренняя часть `.app` макета при viewport страницы 1400×900): titlebar 41 px, rail 61 px, sidebar 270 px, header 88 px, composer 714×103 px. Точное совпадение x/y/width/height четырёх основных областей записано в `/tmp/egorov-window-audit/geometry-diff.json`. Это **не** утверждение о нулевой разнице всех пикселей: реальные сообщения, время, настройки и дополнительные функциональные элементы отличаются от демонстрационных.

Дополнительная сверка отступов, группировки сообщений и функций: [FUNCTION_AUDIT.md](FUNCTION_AUDIT.md). Восемь элементов sidebar совпадают по x/y/width/height; карточки строятся только из явных таблиц задач, с возвратом к исходной таблице. Доступны copy всего ответа и разделители смены даты. Демонстрационные regenerate, provenance и панель упомянутых задач не считаются реализованными.

Проверки:

```sh
npm test
npm run typecheck
npm --prefix librechat-ui/client run build -- --outDir /tmp/egorov-window-dist --emptyOutDir
./node_modules/.bin/electron tests/reference-window.cjs
PI_UI_PREVIEW_DIST=/tmp/egorov-window-dist ./node_modules/.bin/electron tests/automation-preview.cjs --remote-debugging-port=9347
node tests/ui-window-smoke.mjs
```

`ui-automation-smoke.mjs` запускать на отдельном свежем fixture instance: драйверы меняют синтетическое состояние. Нельзя направлять их на рабочую сессию.
