import { useEffect, useRef } from 'react';
import { Icon } from '../icons';

export default function TerminalPanel({ workspace, panel, blocked }) {
  const input = useRef(null);
  const { draft, result, busy, stopping, include, stopError, setDraft, setInclude, run, stop, close } = panel;
  const canRun = !busy && !blocked && !!draft.trim();
  useEffect(() => { input.current?.focus({ preventScroll: true }); }, []);

  const output = (result?.error || result?.output || '').replace(/\x1b\[[0-?]*[ -/]*[@-~]/g, '');
  const status = busy ? (stopping ? 'Останавливаю…' : 'Выполняется…') : result?.error ? 'Не удалось выполнить' : result?.cancelled ? 'Остановлено'
    : result?.exitCode === 0 ? 'Готово' : result?.exitCode != null ? 'Команда завершилась с ошибкой' : result ? 'Команда завершилась' : '';
  const folder = workspace?.split(/[\\/]/).filter(Boolean).pop() || workspace || 'Рабочая папка';
  return (
    <form className="pi-terminal pi-command-panel" aria-label="Локальный терминал" onSubmit={event => { event.preventDefault(); if (canRun) void run(); }}>
      <div className="pi-command-surface">
        <header className="pi-command-header">
          <span className="pi-command-mark" aria-hidden="true"><Icon name="terminal" size={15} /></span>
          <strong>Терминал</strong>
          <span className="pi-command-folder" title={workspace}>{folder}</span>
          <button type="button" className="pi-icon-button pi-command-close" aria-label="Закрыть терминал" title="Скрыть терминал" onClick={close}><Icon name="x" size={15} /></button>
        </header>
        <div className="pi-command-body">
          <div className="pi-command-actions">
            <div className="pi-command-editor">
              <span aria-hidden="true">$</span>
              <textarea ref={input} aria-label="Команда терминала" dir="ltr" placeholder="Введи команду…" rows={1} spellCheck={false} disabled={busy}
                value={draft} onChange={event => setDraft(event.target.value)}
                onKeyDown={event => {
                  if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || event.nativeEvent.isComposing) return;
                  event.preventDefault();
                  if (canRun) void run();
                }} />
            </div>
            {busy ? <button type="button" className="pi-run-action pi-command-stop" disabled={stopping} onClick={() => void stop()}>Остановить</button>
              : <button type="submit" className="pi-run-action pi-command-run" title="⌘Enter / Ctrl+Enter" disabled={!canRun}>Выполнить</button>}
          </div>
          <div className="pi-command-meta">
            <label title="Добавить вывод в контекст Pi"><input type="checkbox" checked={include} disabled={busy} onChange={event => setInclude(event.target.checked)} /> Вывод в контекст Pi</label>
            {blocked && !busy && <span className="pi-command-wait" role="status">Доступно после ответа Pi</span>}
          </div>
          {stopError && <p className="pi-command-hint" role="alert">{stopError}</p>}
        </div>
        {status && (
          <section className="pi-command-result" aria-label="Результат команды">
            <div className="pi-command-result-bar">
              <span role="status" data-running={busy || undefined} data-error={!!result?.error || (result?.exitCode != null && result.exitCode !== 0)}>{status}</span>
              {result?.exitCode != null && <span className="pi-command-exit">Код {result.exitCode}</span>}
              {!!output && <button type="button" className="pi-icon-button" aria-label="Копировать вывод" title="Копировать вывод" onClick={() => void navigator.clipboard.writeText(output).catch(() => {})}><Icon name="copy" size={14} /></button>}
            </div>
            {result && <pre tabIndex={output ? 0 : undefined} dir="ltr">{output || 'Нет вывода'}</pre>}
            {result?.truncated && <p className="pi-command-hint" title={result.fullOutputPath}>Вывод сокращён{result.fullOutputPath ? ` · ${result.fullOutputPath}` : ''}</p>}
          </section>
        )}
      </div>
    </form>
  );
}
