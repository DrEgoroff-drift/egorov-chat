import hljs from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import json from 'highlight.js/lib/languages/json';
import javascript from 'highlight.js/lib/languages/javascript';
import typescript from 'highlight.js/lib/languages/typescript';
import markdown from 'highlight.js/lib/languages/markdown';
import python from 'highlight.js/lib/languages/python';

hljs.registerLanguage('bash', bash);
hljs.registerLanguage('json', json);
hljs.registerLanguage('javascript', javascript);
hljs.registerLanguage('js', javascript);
hljs.registerLanguage('typescript', typescript);
hljs.registerLanguage('ts', typescript);
hljs.registerLanguage('markdown', markdown);
hljs.registerLanguage('md', markdown);
hljs.registerLanguage('python', python);
hljs.registerLanguage('py', python);

import { Icon } from '../icons';
import PiImage from './PiImage';
import { ActivityTree } from './ActivityBlock';
import { activityGroups } from '../activity';
import Mascot from './Mascot';
import UserAvatar from './UserAvatar';
import AnswerActions from './AnswerActions';

import { useEffect, useState } from 'react';
import { ago } from '../api';

// Кольца-орбиты вокруг аватара: тот же рисунок, что в текущем интерфейсе.
export function PiAvatar({ state = 'idle' }) {
  return (
    <span className="pi-avatar" data-state={state} aria-hidden="true">
      <span className="pi-avatar-halo" />
      <span className="pi-avatar-ripple" />
      <span className="pi-avatar-ripple pi-avatar-ripple-late" />
      <span className="pi-avatar-body" />
      <svg className="pi-avatar-orbits" viewBox="0 0 100 100" aria-hidden="true">
        <circle className="track" cx="50" cy="50" r="43" />
        <g className="orbit">
          <path className="tail end" d="M 11.8 69.7 A 43 43 0 0 1 8.8 37.4" />
          <path className="tail mid" d="M 8.8 37.4 A 43 43 0 0 1 24.7 15.2" />
          <path className="tail" d="M 24.7 15.2 A 43 43 0 0 1 50 7" />
          <circle className="satellite" cx="50" cy="7" r="2.8" />
        </g>
        <g className="orbit secondary">
          <path className="tail end" d="M 69 17.1 A 38 38 0 0 1 88 50" />
          <path className="tail mid" d="M 88 50 A 38 38 0 0 1 76.9 76.9" />
          <path className="tail" d="M 76.9 76.9 A 38 38 0 0 1 50 88" />
          <circle className="satellite" cx="50" cy="88" r="2" />
        </g>
      </svg>
      <b>AE</b>
    </span>
  );
}

function Actions({ text, onBranch }) {
  const copy = () => { void navigator.clipboard?.writeText(text || ''); };
  return (
    <div className="pi-message-actions">
      <button type="button" className="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-theme-control ring-offset-surface-primary transition-colors duration-theme-fast focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 hover:active:bg-surface-pressed hover-button size-auto rounded-lg p-1.5 text-text-secondary-alt hover:text-text-primary hover:bg-surface-hover group-hover:visible group-focus-visible:visible group-has-[:focus-visible:not(:is(input,textarea,[contenteditable]))]:visible group-[.final-completion]:visible transition-[opacity,color,background-color] duration-theme-normal ease-out group-hover:opacity-100 group-focus-visible:opacity-100 group-has-[:focus-visible:not(:is(input,textarea,[contenteditable]))]:opacity-100 motion-reduce:transition-none no-touch:opacity-0 group-has-[.hover-button-active]:visible group-has-[.hover-button-active]:opacity-100 focus-visible:ring-2 focus-visible:ring-text-primary focus-visible:outline-hidden" title="Ветка с этого сообщения" aria-label="Ветка с этого сообщения" onClick={() => onBranch?.()}>
        <Icon name="branch" size="1rem" />
      </button>
      <button type="button" className="inline-flex items-center justify-center gap-2 whitespace-nowrap text-sm font-theme-control ring-offset-surface-primary transition-colors duration-theme-fast focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50 hover:active:bg-surface-pressed hover-button size-auto rounded-lg p-1.5 text-text-secondary-alt hover:text-text-primary hover:bg-surface-hover group-hover:visible group-focus-visible:visible group-has-[:focus-visible:not(:is(input,textarea,[contenteditable]))]:visible group-[.final-completion]:visible transition-[opacity,color,background-color] duration-theme-normal ease-out group-hover:opacity-100 group-focus-visible:opacity-100 group-has-[:focus-visible:not(:is(input,textarea,[contenteditable]))]:opacity-100 motion-reduce:transition-none no-touch:opacity-0 group-has-[.hover-button-active]:visible group-has-[.hover-button-active]:opacity-100 focus-visible:ring-2 focus-visible:ring-text-primary focus-visible:outline-hidden" title="Копировать в буфер обмена" aria-label="Копировать в буфер обмена" onClick={copy}>
        <Icon name="copy" size="1rem" />
      </button>
    </div>
  );
}

export function UserMessage({ row, index, number, html, stamp, images = [], profile, onBranch }) {
  const [expanded, setExpanded] = useState(false);
  // Как в эталоне: длинные сообщения пользователя сворачиваются (localStorage 'collapseLongUserMessages').
  const collapse = localStorage.getItem('collapseLongUserMessages') !== 'false';
  const long = collapse && (row.text || '').length > 480;
  return (
    <div className="pi-message" data-todo-message={row.messageId} data-side="user">
      <div className="w-full border-0 bg-transparent">
        <div className="m-auto justify-center px-4 py-3 sm:px-0">
          <div
            id={row.messageId}
            role="group"
            aria-label={`Сообщение ${index}`}
            className="message-render group font-theme-ui duration-theme-normal mx-auto flex min-w-0 flex-1 transition-[max-width] motion-reduce:transition-none focus-visible:ring-text-primary focus-visible:ring-2 focus-visible:outline-hidden justify-end w-full sm:px-2 md:max-w-3xl xl:max-w-4xl"
          >
            <div className="relative flex min-w-0 flex-col user-turn ms-auto items-end w-fit max-w-[90%] sm:max-w-[85%]">
              <h2 className="sr-only">
                Промт {number ?? index}: {profile?.name || 'Вы'}
                <time className="message-timestamp text-text-secondary text-xs font-normal duration-theme-normal ms-2 transition-opacity ease-out motion-reduce:transition-none">
                  {ago(row.createdAt)}
                </time>
              </h2>
              <div className="flex w-full flex-col gap-1 items-end">
                <div
                  className="flex min-h-[1.25rem] max-w-full grow flex-col gap-0 rounded-theme-surface rounded-ee-theme-control px-theme-normal w-fit bg-surface-user-message py-2.5"
                  data-testid="message-body"
                >
                  {images.length > 0 && (
                    <div className="pi-message-images">
                      {images.map(image => (
                        <PiImage key={image.src.slice(-24) + image.name} src={image.src} name={image.name} />
                      ))}
                    </div>
                  )}
                  <div data-message-text="true" className="flex min-h-[1.25rem] flex-col items-start gap-3 overflow-visible" dir="auto">
                    <div className="markdown prose message-content light w-full break-words text-text-primary">
                      <div className="w-full min-w-0">
                        <div className="relative w-full">
                          <div className="w-full" style={long && !expanded ? { maxHeight: 240, overflow: 'hidden' } : undefined}>
                            {html.map((block, index) => (
                              block.type === 'pre'
                                ? <CodeBlock key={index} block={block} />
                                : block.type === 'list'
                                  ? (() => {
                                    const Tag = block.ordered ? 'ol' : 'ul';
                                    return (
                                      <Tag key={index}>
                                        {block.items.map((item, i) => <li key={i} dangerouslySetInnerHTML={{ __html: item }} />)}
                                      </Tag>
                                    );
                                  })()
                                  : block.type === 'table'
                                    ? (
                                      <table key={index}>
                                        <thead><tr>{block.head.map((cell, i) => <th key={i} dangerouslySetInnerHTML={{ __html: cell }} />)}</tr></thead>
                                        <tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} dangerouslySetInnerHTML={{ __html: cell }} />)}</tr>)}</tbody>
                                      </table>
                                    )
                                    : block.type === 'table'
                              ? (
                                <table key={index}>
                                  <thead><tr>{block.head.map((cell, i) => <th key={i} dangerouslySetInnerHTML={{ __html: cell }} />)}</tr></thead>
                                  <tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} dangerouslySetInnerHTML={{ __html: cell }} />)}</tr>)}</tbody>
                                </table>
                              )
                              : <p key={index} dir="auto" className="mb-2 whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: block.html }} />
                            ))}
                            <time className="pi-bubble-time" dateTime={row.createdAt}>{stamp}</time>
                          </div>
                          {long && (
                            <button
                              type="button"
                              className="text-text-secondary mt-1 inline-flex items-center gap-1 text-[11px] hover:text-text-primary"
                              onClick={() => setExpanded(value => !value)}
                            >
                              <Icon name="chevronDown" size={12} style={{ transform: expanded ? 'rotate(180deg)' : undefined }} />
                              {expanded ? 'Show less' : 'Show more'}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                  </div>
                </div>
                <div data-message-footer="true" className="w-full flex justify-end">
                  <div className="mt-1 flex gap-3 empty:hidden lg:flex min-h-[1.9375rem] text-xs justify-end">
                    <Actions text={row.text} onBranch={() => onBranch?.(row.messageId)} />
                  </div>
                </div>
              </div>
            </div>
          </div>
          <span className="pi-user-avatar" aria-hidden="true" title={profile?.name || 'Вы'}><UserAvatar profile={profile} /></span>
        </div>
      </div>
    </div>
  );
}

export function Author({ state = 'responding', label = 'отвечает', mascot }) {
  return (
    <div className="pi-author">
      <Mascot id={mascot} size={22} preview animated={state !== 'ready'} fallback={<thinking-avatar aria-hidden="true" size="22" state={state} style={{ '--size': '22px' }} />} />
      <span>Egorov</span>
      <span className="pi-model-tag">AI</span>
      {label && <span className="pi-state-label">· {label}</span>}
    </div>
  );
}

function Elapsed({ startedAt }) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);
  return startedAt ? <span className="pi-activity-elapsed" aria-label="Время выполнения">{Math.max(0, Math.floor((now - startedAt) / 1000))} с</span> : null;
}

export function Activity({ live, heading, current, startedAt, mascot, steps = [] }) {
  const [open, setOpen] = useState(false);
  if (!live && !current) return null;
  const groups = activityGroups(steps, live);
  return (
    <details
      className={`pi-activity ${live ? 'pi-activity-live' : ''}`}
      onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}
    >
      <summary>
        <Icon name="chevronRight" size={14} className="lucide-chevron-right pi-disclosure-chevron" />
        <Mascot id={mascot} size={16} animated={live} fallback={<span className="pi-step-spinner" aria-hidden="true" />} />
        <span className="pi-activity-heading">{heading}</span>
        <span className="pi-activity-current">{current}</span>
        {live && <Elapsed startedAt={startedAt} />}
        {groups.errors.length > 0 && <span className="pi-activity-errors">Ошибок: {groups.errors.length}</span>}
      </summary>
      {open && <>
        {live && !groups.active.length && <p className="pi-live-caption">{steps.length ? 'Готовлю следующий шаг' : 'Ожидаю ответ модели'}</p>}
        <ActivityTree steps={steps} live={live} groups={groups} />
      </>}
    </details>
  );
}

// Блок кода как в эталоне: рамка, шапка с языком и кнопкой копирования, тело с прокруткой.
const unescape = html => String(html || '')
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&amp;/g, '&');

function highlight(block) {
  const source = block.source ?? unescape(block.html);
  // Без языка эталон подписывает блок как markdown и подсвечивает так же.
  const language = block.lang && hljs.getLanguage(block.lang) ? block.lang : 'markdown';
  if (!block.lang) return { html: hljs.highlight(source, { language, ignoreIllegals: true }).value, language };
  try {
    return { html: hljs.highlight(source, { language, ignoreIllegals: true }).value, language };
  } catch {
    return { html: block.html, language };
  }
}

export function CodeBlock({ block, onPrepareCommand }) {
  const { html, language } = highlight(block);
  const source = block.source ?? unescape(block.html);
  const canPrepare = onPrepareCommand && block.closed && /^(?:bash|sh|shell|zsh)$/i.test(block.lang) && source.trim();
  const copy = () => navigator.clipboard?.writeText(source);

  return (
    <pre>
      <div className="border-border-inset relative w-full overflow-hidden rounded-xl border text-xs">
        <div>
          <div className="bg-surface-code text-text-secondary flex items-center justify-between px-1.5 py-1.5 font-sans text-xs">
            <span className="flex items-center gap-1.5 text-xs font-medium">
              <Icon name="terminal" size={14} />
              <span className="capitalize">{language}</span>
            </span>
            <div className="flex items-center gap-2">
              {canPrepare && <button type="button" className="pi-code-prepare" title="Открыть команду для проверки, без запуска" onClick={() => onPrepareCommand(source)}>В терминал</button>}
              <button type="button" aria-label="Копировать код" title="Копировать код" className="text-text-secondary hover:text-text-primary" onClick={copy}>
                <Icon name="copy" size={13} />
              </button>
            </div>
          </div>
        </div>
        <div dir="ltr" className="bg-surface-code-body overflow-y-auto p-4">
          <code className={`hljs whitespace-pre-wrap break-words language-${language}`} dangerouslySetInnerHTML={{ __html: html }} />
        </div>
      </div>
    </pre>
  );
}

export function AssistantText({ row, number, html, continuation, mascot, onPrepareCommand, onFork, forkAvailable }) {
  return (
    <div className="pi-message" data-todo-message={row.messageId} data-side="assistant" data-continuation={continuation ? 'true' : undefined}>
      <div className="w-full border-0 bg-transparent">
        <div className="mx-auto justify-center sm:px-0">
          <div className="message-render group font-theme-ui mx-auto flex min-w-0 flex-1 items-start w-full sm:px-2 md:max-w-3xl xl:max-w-4xl">
            <div className="relative flex min-w-0 flex-col agent-turn flex-1">
              <h2 className="text-text-primary mb-1 flex min-h-7 w-full items-center gap-2 text-sm font-semibold select-none">
                <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full">
                  <Mascot id={mascot} size={24} preview fallback={<PiAvatar state="ready" />} />
                </span>
                <span className="sr-only">Ответ {number}: </span>
              </h2>
              <div className="flex w-full flex-col gap-1">
                <div className="flex min-h-[1.25rem] max-w-full grow flex-col gap-0 w-full" data-testid="message-body">
                  <div data-message-text="true" className="flex min-h-[1.25rem] flex-col items-start gap-3 overflow-visible" dir="auto">
                    <div className="markdown prose message-content light w-full break-words text-text-primary">
                      {(html || []).map((block, index) => (
                        block.type === 'pre'
                          ? <CodeBlock key={index} block={block} onPrepareCommand={onPrepareCommand} />
                          : block.type === 'list'
                            ? (() => {
                              const Tag = block.ordered ? 'ol' : 'ul';
                              return (
                                <Tag key={index}>
                                  {block.items.map((item, i) => <li key={i} dangerouslySetInnerHTML={{ __html: item }} />)}
                                </Tag>
                              );
                            })()
                            : block.type === 'table'
                              ? (
                                <table key={index}>
                                  <thead><tr>{block.head.map((cell, i) => <th key={i} dangerouslySetInnerHTML={{ __html: cell }} />)}</tr></thead>
                                  <tbody>{block.rows.map((row2, i) => <tr key={i}>{row2.map((cell, j) => <td key={j} dangerouslySetInnerHTML={{ __html: cell }} />)}</tr>)}</tbody>
                                </table>
                              )
                              : <p key={index} dir="auto" className="mb-2 whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: block.html }} />
                      ))}
                    </div>
                  </div>
                </div>
                {!!row.text?.trim() && <AnswerActions row={row} onFork={onFork} forkAvailable={forkAvailable} />}
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AssistantMessage({ row, index, number = index, html, stamp, streaming, onBranch, continuation, mascot }) {
  return (
    <div className="pi-message" data-todo-message={row.messageId} data-side="assistant" data-continuation={continuation ? 'true' : undefined}>
      <div className="w-full border-0 bg-transparent">
        <div className="m-auto justify-center px-4 py-3 sm:px-0">
          <div
            id={row.messageId}
            role="group"
            aria-label={`Сообщение ${index}`}
            className="message-render group font-theme-ui duration-theme-normal mx-auto flex min-w-0 flex-1 transition-[max-width] motion-reduce:transition-none focus-visible:ring-text-primary focus-visible:ring-2 focus-visible:outline-hidden items-start w-full sm:px-2 md:max-w-3xl xl:max-w-4xl"
          >
            <div className="relative flex min-w-0 flex-col agent-turn flex-1">
              <h2 className="text-text-primary mb-1 flex min-h-7 w-full items-center gap-2 text-sm font-semibold select-none">
                <span aria-hidden="true" className="flex size-6 shrink-0 items-center justify-center overflow-hidden rounded-full">
                  <Mascot id={mascot} size={24} preview animated={streaming} fallback={<PiAvatar state={streaming ? 'responding' : 'ready'} />} />
                </span>
                <span className="sr-only">Ответ {number ?? index}: </span>
                <span className="min-w-0 truncate" />
                <time dateTime={row.createdAt} className="message-timestamp text-text-secondary text-xs duration-theme-normal transition-opacity ease-out motion-reduce:transition-none ms-auto shrink-0 font-normal">
                  {ago(row.createdAt)}
                </time>
              </h2>
              <div className="flex w-full flex-col gap-1">
                <div className="flex min-h-[1.25rem] max-w-full grow flex-col gap-0 w-full" data-testid="message-body">
                  <div data-message-text="true" className="flex min-h-[1.25rem] flex-col items-start gap-3 overflow-visible" dir="auto">
                    <div className={`${streaming ? 'submitting ' : ''}markdown prose message-content light w-full break-words text-text-primary`}>
                      {(html || []).map((block, index) => (
                        block.type === 'pre'
                          ? <CodeBlock key={index} block={block} />
                          : block.type === 'list'
                            ? (() => {
                              const Tag = block.ordered ? 'ol' : 'ul';
                              return (
                                <Tag key={index}>
                                  {block.items.map((item, i) => <li key={i} dangerouslySetInnerHTML={{ __html: item }} />)}
                                </Tag>
                              );
                            })()
                            : block.type === 'table'
                              ? (
                                <table key={index}>
                                  <thead><tr>{block.head.map((cell, i) => <th key={i} dangerouslySetInnerHTML={{ __html: cell }} />)}</tr></thead>
                                  <tbody>{block.rows.map((row, i) => <tr key={i}>{row.map((cell, j) => <td key={j} dangerouslySetInnerHTML={{ __html: cell }} />)}</tr>)}</tbody>
                                </table>
                              )
                              : <p key={index} dir="auto" className="mb-2 whitespace-pre-wrap" dangerouslySetInnerHTML={{ __html: block.html }} />
                      ))}
                    </div>
                  </div>
                </div>
                <div data-message-footer="true" className="w-full">
                  <div className="mt-1 flex justify-start gap-3 empty:hidden lg:flex min-h-[1.9375rem] text-xs">
                    <div className="pi-message-actions">{!streaming && <Actions text={row.text} onBranch={() => onBranch?.(row.messageId)} />}</div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
