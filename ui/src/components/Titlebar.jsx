import { useEffect, useState } from 'react';
import { t } from '../api';
import { Icon } from '../icons';

export default function Titlebar({
  title, workspace, quota, info, onRename, onTasks, onStop, onMenu, onFleet, running, showSidebar,
}) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState(title);
  useEffect(() => { if (!editing) setDraft(title); }, [title, editing]);
  const submitRename = event => {
    event.preventDefault();
    const next = draft.trim();
    if (!next) return;
    void onRename?.(next);
    setEditing(false);
  };
  const folder = workspace ? workspace.split('/').filter(Boolean).pop() : '';
  return (
    <header className="pi-titlebar" data-sidebar-hidden={Boolean(showSidebar) || undefined}>
      {showSidebar && <button type="button" id="pi-sidebar-restore" className="pi-icon-button pi-sidebar-restore" aria-label="Показать боковую панель" aria-controls="pi-sidebar" title="Показать боковую панель" onClick={showSidebar}><Icon name="panelLeft" size={17} /></button>}
      <div className="pi-titlebar-inner">
        <div data-pi-window-title="true">
          <div className="pi-header-title">
            {editing ? (
              <form onSubmit={submitRename} className="pi-title-edit-form">
                <input className="pi-title-input" aria-label="Название диалога" value={draft} autoFocus onFocus={e=>e.target.select()} onChange={event => setDraft(event.target.value)} onBlur={() => setEditing(false)} onKeyDown={event => { if (event.key==='Enter' && !event.nativeEvent.isComposing) submitRename(event); else if (event.key === 'Escape') { event.preventDefault(); setEditing(false); } }} />
              </form>
            ) : (
              <button type="button" className="pi-title-button" title={title} aria-label={`Переименовать диалог: ${title}`} onClick={() => setEditing(true)}>
                {title}
              </button>
            )}
            <span className="pi-session-location" title={workspace}>
              <Icon name="folder" size={12} />
              <span>{folder}</span>
            </span>
          </div>
        </div>

        <div className="pi-titlebar-meta">
          <div className="pi-quota-wrap">
            <button
              type="button"
              className="pi-quota"
              aria-label="Расход за сегодня"
              aria-expanded={open}
              title={`Расход за сегодня: ${quota}`}
              onClick={() => setOpen(value => !value)}
            >
              {quota}
            </button>
            {open && (
              <div className="pi-quota-panel" role="dialog" aria-label="Расход за сегодня">
                <strong>Расход за сегодня</strong>
                <span>Сегодня: {quota} · {info?.windows?.[0]?.requestsUsed ?? 0} запросов</span>
                <span>За всё время: ${Number(info?.spendUsd ?? 0).toFixed(2)}</span>
                <hr />
              </div>
            )}
          </div>
          <small><i />{t('Локальное пространство','Local workspace')}</small>
        </div>

        <div data-pi-window-actions="true">
          <div className="pi-header-actions" data-chat-pane-portal="0">
            <button type="button" className="pi-outline-button" aria-expanded="false" onClick={onTasks}>
              <Icon name="listChecks" size={14} />
              {t('Задачи','Tasks')}
            </button>
            {onFleet && <button type="button" className="pi-outline-button" title="Подагенты диалога" onClick={onFleet}>Подагенты</button>}
            <span className="pi-stop-slot">
              {running && <button type="button" className="pi-stop-button" aria-label="Остановить Pi" onClick={onStop}>Стоп</button>}
            </span>
            <button type="button" className="pi-icon-button" title="Сессия и инструменты" aria-label="Сессия и инструменты" aria-expanded="false" onClick={onMenu}>
              <Icon name="ellipsis" size={17} />
            </button>
          </div>
        </div>
      </div>
    </header>
  );
}
