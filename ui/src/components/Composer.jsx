import { useLayoutEffect, useRef, useState } from 'react';
import { Icon, SendIcon } from '../icons';
import { AddMenu, AttachmentChips } from './Attachments';
import TerminalPanel from './TerminalPanel';
import useSlashPicker from './useSlashPicker';
import Picker from './Picker';
import { t } from '../api';

export default function Composer({
  draft, hint, dismissHint, onDraft, onSend, onStop, onQueue, onInterrupt, busy, queue, canSubmitDuringRun, model, modelLabel, modelOptions, level, levelOptions, onPickModel, onPickLevel, metrics, status, attachments, onRemoveAttachment, onAddFiles, onAddImage, onPasteImages, commandPanel, workspace, sessionId,
}) {
  const [addOpen, setAddOpen] = useState(false);
  const addTrigger = useRef(null);
  const inputRef = useRef(null);
  // Older WKWebView versions don't grow textareas with field-sizing.
  useLayoutEffect(() => {
    if (CSS.supports('field-sizing', 'content')) return;
    const input = inputRef.current;
    const fit = () => {
      input.style.height = 'auto';
      input.style.height = `${input.scrollHeight}px`;
    };
    fit();
    let width = input.parentElement.clientWidth;
    const observer = new ResizeObserver(() => {
      const next = input.parentElement.clientWidth;
      if (next !== width) { width = next; fit(); }
    });
    observer.observe(input.parentElement);
    return () => observer.disconnect();
  }, [draft]);
  const [focused,setFocused]=useState(false);
  const slash=useSlashPicker(draft,onDraft,!busy&&focused,sessionId);
  const hasContent = Boolean(draft.trim() || attachments.length);
  const waiting = [...(queue?.steering || []).map(text => ({ text, steering: true })), ...(queue?.followUp || []).map(text => ({ text }))];
  const submit = (interrupt = false) => {
    if (!hasContent) return;
    if (!busy) return onSend();
    if (canSubmitDuringRun) return interrupt ? onInterrupt?.(draft) : onQueue?.(draft);
  };

  return (
    <div className="bg-surface-canvas relative z-10 w-full scrollbar-gutter-spacer">
      <div data-pi-terminal="true">
        {commandPanel.open && <TerminalPanel workspace={workspace} panel={commandPanel} blocked={busy} />}
      </div>
      <div data-pi-dock="true">
        <div className="pi-composer-dock">
          <div className="pi-dock-status">
            <span className="pi-dock-activity" title="">
              <span className="pi-think" aria-hidden="true" style={{ visibility: busy ? 'visible' : 'hidden' }}>
                <i /><i /><i />
              </span>
              <span>{status}</span>
            </span>
          </div>
        </div>
      </div>

      <form
        className="mx-auto flex w-full flex-row gap-3 transition-[max-width,margin-bottom] duration-300 motion-reduce:transition-none sm:px-2 md:max-w-3xl xl:max-w-4xl sm:mb-4"
        onSubmit={event => { event.preventDefault(); void submit(); }}
      >
        {waiting.length > 0 && <section className="pi-composer-queue" aria-label={t('Очередь сообщений', 'Message queue')}>
          <p role="status">{t('В очереди', 'Queued')} <span>{waiting.length}</span></p>
          <ol>{waiting.map(({ text, steering }, index) => (
            <li key={index} title={text || undefined}>
              {steering && <span className="pi-queue-tag">{t('Уточнение', 'Steering')}</span>}
              <span>{text.trim().replace(/\s+/g, ' ') || t('Вложение', 'Attachment')}</span>
            </li>
          ))}</ol>
        </section>}
        <div className="relative flex h-full min-w-0 flex-1 items-stretch md:flex-col">
          {slash.menu}
          <div className="relative flex w-full flex-col">
            <div className="flex w-full items-center">
              <div
                data-testid="composer-surface"
                className="rounded-t-theme-surface-lg sm:rounded-theme-surface-lg relative flex w-full grow flex-col overflow-hidden border border-border-light bg-surface-composer text-text-primary transition-all duration-200 shadow-md"
              >
                <div data-pi-composer-attachments="true">
                  <AttachmentChips files={attachments} onRemove={onRemoveAttachment} />
                </div>
                <div className="flex pi-composer-writing">
                  <div className="relative min-w-0 flex-1">
                    <textarea
                      dir={localStorage.getItem('pi-direction') || 'auto'}
                      onFocus={()=>setFocused(true)} onBlur={()=>setFocused(false)} {...slash.attrs}
                      name="text"
                      ref={inputRef}
                      placeholder={hint ? `${hint}  ⇥ Tab` : busy ? t('Напишите следующее сообщение…','Write the next message…') : t('Напишите сообщение или задачу…','Write a message or task…')}
                      id="prompt-textarea"
                      tabIndex={0}
                      data-testid="text-input"
                      rows={1}
                      autoFocus
                      aria-label="Message input"
                      aria-describedby="composer-hint-0"
                      className="composer-text md:py-3.5 m-0 w-full resize-none py-3.25 placeholder:text-text-tertiary bg-transparent max-h-[45vh] md:max-h-[55vh] px-5 !p-0 md:!p-0 focus:outline-hidden focus:ring-0 focus:ring-offset-0 scrollbar-hover transition-[max-height] duration-200"
                      value={draft}
                      onChange={event => onDraft(event.target.value)}
                      onPaste={event => {
                        if (event.clipboardData.getData('text/plain')) return;
                        const images = [...event.clipboardData.files].filter(file => /^image\/(png|jpeg|gif|webp)$/.test(file.type));
                        if (!images.length) return;
                        event.preventDefault();
                        void onPasteImages(images);
                      }}
                      onKeyDown={event => {
                        if (hint && !draft && !busy && !attachments.length && !event.nativeEvent.isComposing && !event.shiftKey && !event.ctrlKey && !event.metaKey && !event.altKey) {
                          if (event.key === 'Tab') { event.preventDefault(); onDraft(hint); dismissHint(); return; }
                          if (event.key === 'Escape') { event.preventDefault(); dismissHint(); return; }
                        }
                        if(slash.handle(event))return;
                        if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                          event.preventDefault();
                          void submit(event.metaKey || event.ctrlKey);
                        }
                      }}
                    />
                  </div>
                </div>

                {busy && <div className="pi-run-actions">
                  <button type="button" className="pi-run-action pi-run-queue" onClick={() => submit()} disabled={!hasContent || !canSubmitDuringRun} title={t('Отправится после текущего ответа · Enter', 'Send after the current response · Enter')}>{t('В очередь','Queue')}</button>
                  <button type="button" className="pi-run-action" disabled={!hasContent || !canSubmitDuringRun} onClick={() => submit(true)} title={t('Остановить текущий ответ и отправить новое сообщение · ⌘/Ctrl+Enter', 'Stop the current response and send this message · ⌘/Ctrl+Enter')}>{t('Прервать и отправить','Interrupt and send')}</button>
                </div>}
                <div className="flex flex-col gap-1.5 px-2 pb-2" data-pi-bar="">
                  <div aria-hidden="true" className="grid grid-rows-[0fr] opacity-0 transition-all duration-200">
                    <div className="overflow-hidden">
                      <div role="list" aria-label="Tools" className="flex flex-wrap items-center gap-1.5 pb-1.5" />
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <div data-pi-composer-tools="true">
                      <div className="pi-composer-tools">
                        <button ref={addTrigger} type="button" className="pi-add-trigger" aria-label="Добавить вложение" title="Добавить вложение" aria-expanded={addOpen} onClick={() => setAddOpen(value => !value)}>
                          <Icon name="plus" size={16} />
                        </button>
                        {addOpen && (
                          <AddMenu
                            trigger={addTrigger}
                            onClose={() => setAddOpen(false)}
                            onFiles={() => { setAddOpen(false); onAddFiles(); }}
                            onImage={() => { setAddOpen(false); onAddImage(); }}
                          />
                        )}
                        <div className="pi-composer-picks">
                          <Picker label="Model" value={model} fallbackLabel={modelLabel} options={modelOptions} disabled={busy || !modelOptions.length} disabledReason={busy ? 'Дождитесь окончания ответа в этом диалоге.' : 'Нет доступных моделей в выбранном списке.'} onPick={onPickModel} />
                          <Picker label="Effort" value={level} options={levelOptions} disabled={busy} disabledReason="Дождитесь окончания ответа в этом диалоге." onPick={onPickLevel} />
                        </div>
                      </div>
                    </div>
                    <span className="shrink-0" />
                    <div role="list" aria-label="Tools" className="flex min-w-0 flex-wrap items-center gap-1.5" />
                    <div className="ms-auto flex shrink-0 items-center gap-1.5">
                      <div className="grid">
                        <div className="col-start-1 row-start-1 flex items-center justify-end gap-1.5" />
                        <div aria-hidden="true" className="pointer-events-none col-start-1 row-start-1 flex origin-center scale-90 items-center justify-end px-1 opacity-0">
                          <span className="text-text-secondary text-xs tabular-nums">0:00</span>
                        </div>
                      </div>
                      <span role="status" aria-live="polite" className="sr-only" />
                      {busy ? (
                        <button type="button" aria-label="Остановить генерацию" className="rounded-full p-2" onClick={onStop}>■</button>
                      ) : (
                        <button
                          type="submit"
                          aria-label="Отправить сообщение"
                          className="shrink-0 flex items-center justify-center rounded-theme-composer-action bg-surface-inverted p-theme-compact text-text-inverted size-theme-control cursor-pointer disabled:cursor-not-allowed disabled:opacity-10"
                          data-testid="send-button"
                          disabled={!hasContent}
                        >
                          <span data-state="closed"><SendIcon /></span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              </div>
            </div>
          </div>
        </div>
        <span id="composer-hint-0" className="sr-only">{hint ? t('Tab — принять подсказку, Escape — скрыть','Tab to accept suggestion, Escape to dismiss') : '@ for models · + to attach'}</span>
      <div data-pi-composer-foot="true">
          <div className="pi-session-metrics" aria-label="Статистика текущей сессии">
            <span title="Вызовы инструментов Pi">Шагов: <strong>{metrics.steps}</strong></span>
            <span title="Токены за всю сессию: вход, выход и кэш">Токены: <strong>{metrics.tokens}</strong></span>
            <span title="Доля входных токенов, прочитанных из кэша">Кэш: <strong>{metrics.cache}</strong></span>
            <span title="Заполнение контекста">Контекст: <strong>{metrics.context}</strong></span>
            <span title="Средняя скорость последнего замера: выходные токены за время ответа модели">Скорость: <strong>{metrics.speed}</strong></span>
          </div>
        </div>
      </form>

    </div>
  );
}
