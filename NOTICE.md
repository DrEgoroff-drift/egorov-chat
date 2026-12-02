# Сторонний код и лицензии

Egorov Chat распространяется по лицензии MIT (см. `LICENSE`). В проекте используется
сторонний код, лицензии которого сохраняются за его авторами.

## Интерфейс

- **LibreChat** — https://github.com/danny-avila/LibreChat, лицензия MIT.
  Основа визуального языка: собранный CSS (`ui/public/css/fork.css`, `hooks.*.css`,
  `Footer.*.css`, `math-katex.*.css`), палитры, разметка чата, composer, меню и
  диалогов настроек. Код интерфейса переписан на React в `ui/src/`, но стили и
  приёмы вёрстки происходят из LibreChat.

## Иконки

- **Lucide** — https://lucide.dev, лицензия ISC.
  SVG-пути иконок в `ui/src/icons.jsx` и классы `lucide-*` взяты из набора Lucide.

## Библиотеки

- **React** и **React DOM** — MIT, https://react.dev
- **three.js** — MIT, https://threejs.org (3D-сцены Пинга и персонажей)
- **highlight.js** — BSD-3-Clause, https://highlightjs.org (подсветка кода)
- **Vite** и **@vitejs/plugin-react** — MIT, https://vite.dev (сборка; только dev-зависимости)

## Шрифты

Шрифты в `ui/public/css/fonts/` распространяются по лицензиям их авторов:
Inter (SIL OFL 1.1), Roboto Mono и Inconsolata (SIL OFL 1.1).

## Что не входит

В репозитории нет кода Pi Coding Agent и пакетов, устанавливаемых через `pi install`;
они остаются под своими лицензиями и скачиваются отдельно.
