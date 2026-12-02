import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons';
import TodoQuickView from './TodoQuickView';
import Planner from './Planner';
import PanelDivider from './PanelDivider';
import { changeTodo, chooseTodoVault, onTodos, todos } from '../api';

const day = (offset = 0) => {
  const d = new Date();
  d.setDate(d.getDate() + offset);
  return [d.getFullYear(), String(d.getMonth() + 1).padStart(2, '0'), String(d.getDate()).padStart(2, '0')].join('-');
};

const label = due => !due ? 'Без срока'
  : due === day() ? 'Сегодня'
  : due === day(1) ? 'Завтра'
  : new Date(`${due}T12:00:00`).toLocaleDateString('ru-RU', { month: 'short', day: 'numeric' });

const chips = [['today', 'Сегодня'], ['tomorrow', 'Завтра'], ['week', 'На неделю'], ['none', 'Без срока']];

function parse(value, fallback) {
  let title = value.trim();
  let due = fallback;
  const token = title.match(/(?:^|\s)(сег\.?|сегодня|завтра|на неделю|без срока|\d{4}-\d\d-\d\d|\d{1,2}\.\d{1,2}(?:\.\d{4})?)$/iu);
  if (token) {
    const key = token[1].toLowerCase();
    due = /^сег/.test(key) ? 'today' : key === 'завтра' ? 'tomorrow' : key === 'на неделю' ? 'week' : key === 'без срока' ? 'none' : key;
    if (due.includes('.')) {
      const [d, m, y] = due.split('.');
      due = `${y || new Date().getFullYear()}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }
    title = title.slice(0, token.index).trim();
  }
  return { title, due };
}

const clean = error => String(error?.message || error || '').replace(/^Error invoking remote method '[^']+':\s*(?:Error:\s*)?/, '');

export default function TaskPanel({ capture,clearCapture,sessionId, sessionName, workspace, onAsk, onJump, working, resize, onClose, revision }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [tab, setTab] = useState('today');
  const [activeId, setActiveId] = useState('');
  const [previewId, setPreviewId] = useState('');
  const [q, setQ] = useState('');
  const [draft, setDraft] = useState('');
  const [quick, setQuick] = useState('today');
  const [dates, setDates] = useState(false);
  const [settings, setSettings] = useState(false);
  const [planner, setPlanner] = useState(false);
  const [undo, setUndo] = useState(null);
  const [notice, setNotice] = useState('');
  const [step, setStep] = useState('');
  const [automation, setAutomation] = useState(null);
  const [clock, setClock] = useState(day());
  const input = useRef(null);
  const search = useRef(null);
  const sending = useRef(false);

  useEffect(()=>{
    if(!capture)return;
    setPlanner(false);setSettings(false);setPreviewId('');setActiveId('');setTab('today');setQ('');setDraft(capture.quote.slice(0,500));
    const frame=requestAnimationFrame(()=>input.current?.focus());return ()=>cancelAnimationFrame(frame);
  },[capture]);

  const load = useCallback(async () => {
    try { setData(await todos()); } catch (problem) { setError(clean(problem)); }
  }, []);

  useEffect(() => {
    let live = true;
    let seq = 0;
    const refresh = () => {
      const n = ++seq;
      void todos().then(value => { if (live && seq === n) setData(value); }, problem => { if (live) setError(clean(problem)); });
    };
    const off = onTodos(refresh);
    refresh();
    const timer = setInterval(() => setClock(day()), 30000);
    return () => { live = false; off(); clearInterval(timer); };
  }, [revision]);

  const change = async op => {
    setError('');
    try {
      setData(await changeTodo(op));
      return true;
    } catch (problem) { setError(clean(problem)); return false; }
  };

  const query = q.trim().toLocaleLowerCase();
  const all = data?.tasks || [];
  const rows = useMemo(() => all
    .filter(task => tab === 'trash' ? task.deleted : !task.deleted)
    .filter(task => query
      ? query.split(/\s+/).every(word => [task.title, task.note, task.quote, task.link, task.sessionName, ...task.steps.map(s => s.text)].join(' ').toLowerCase().includes(word))
      : tab !== 'today' || (task.due && task.due <= clock))
    .sort((a, b) => (a.due || '9999').localeCompare(b.due || '9999') || b.created - a.created), [all, tab, query, clock]);

  const live = rows.filter(task => !task.closed);
  const done = rows.filter(task => task.closed);
  const task = all.find(item => item.id === activeId && !item.deleted);
  const preview = all.find(item => item.id === previewId && !item.deleted);

  const create = async () => {
    if (sending.current) return;
    const parsed = parse(draft, quick);
    if (!parsed.title) { setError('Введите название'); return; }
    sending.current = true;
    try {
      if (await change({ action: 'create', ...parsed, ...(capture || {sessionId,sessionName}) })) {
        clearCapture();setDraft(''); setQ(''); setUndo(null);
        setNotice(tab === 'today' && !['today', 'tomorrow', 'week', 'none'].includes(parsed.due) ? 'Добавлено во «Все задачи»' : 'Задача добавлена');
        input.current?.focus();
      }
    } finally { sending.current = false; }
  };

  const remove = async item => {
    if (await change({ action: 'delete', id: item.id })) {
      setUndo({ id: item.id, deleted: true }); setActiveId(''); setNotice('Задача в корзине');
    }
  };

  const complete = async (item, value) => {
    if (await change({ action: 'complete', id: item.id, value })) {
      setUndo(value ? { id: item.id, deleted: false } : null);
      setNotice(value ? 'Задача выполнена' : 'Задача снова в работе');
    }
  };

  const row = item => (
    <div className="pt-row" key={item.id}>
      {tab !== 'trash' && (
        <input aria-label={`Выполнено: ${item.title}`} type="checkbox" checked={!!item.closed} onChange={event => void complete(item, event.target.checked)} />
      )}
      <button
        type="button"
        className="pt-row-body"
        disabled={tab === 'trash'}
        aria-haspopup="dialog"
        title="Быстрый просмотр задачи"
        onClick={() => { setPreviewId(item.id); setNotice(''); setError(''); }}
      >
        <strong>{item.title}</strong>
        <small className={!item.closed && item.due && item.due < clock ? 'pt-late' : ''}>
          {[
            tab === 'today' && !query && item.due === clock ? '' : label(item.due),
            item.steps?.length ? `Пункты: ${item.steps.filter(s => s.done).length}/${item.steps.length}` : '',
            ...(item.issues || []).map(issue => issue.key),
            item.quote ? 'из чата' : '',
          ].filter(Boolean).join(' · ')}
        </small>
      </button>
      {tab === 'trash'
        ? <button type="button" onClick={() => void change({ action: 'restore', id: item.id })}>Вернуть</button>
        : <button type="button" className="pt-delete" aria-label={`В корзину: ${item.title}`} onClick={() => void remove(item)}><Icon name="trash" size={14} /></button>}
    </div>
  );

  const group = (heading, items) => items.length > 0 && (
    <section key={heading}>
      <h4 className={heading === 'Просрочено' ? 'pt-late' : ''}>{heading} · {items.length}</h4>
      {items.map(row)}
    </section>
  );

  const parsed = parse(draft, quick);
  const chip = chips.find(([key]) => key === parsed.due)?.[1] || parsed.due;

  return (
    <aside className="pt-panel" aria-label="Личные задачи">
      <PanelDivider side="right" label="Ширина панели задач" {...resize} />
      <header className="pt-panel-head">
        <nav aria-label="Раздел панели">
          <button type="button" aria-pressed={!planner} onClick={() => { setPlanner(false); setSettings(false); setActiveId(''); }}>Мои задачи</button>
          <button type="button" aria-pressed={planner} onClick={() => { setPlanner(true); setSettings(false); setNotice(''); setActiveId(''); }}>Планировщик</button>
        </nav>
        <button
          type="button"
          className="pt-ai-button"
          aria-label="Позвать ИИ"
          disabled={working}
          title={working ? 'В этом чате уже идёт ответ' : 'Позвать ИИ в текущий чат'}
          onClick={async () => {
            const text = draft.trim()
              ? `Разбери текст из поля задачи и помоги превратить его в личные задачи. Если есть явная просьба создать задачи — используй egorov_todo_create. Текст: ${draft.trim()}`
              : 'Проверь мои личные задачи на сегодня через egorov_todo_search и кратко предложи порядок действий. Ничего не создавай без явной просьбы.';
            if(await onAsk?.(text)){setDraft(old=>old===draft?'':old);setNotice('Запрос отправлен в чат.');}
          }}
        >
          <Icon name="sparkles" size={15} />
          <span>ИИ</span>
        </button>
        <button type="button" aria-label="Настройки задач" onClick={() => { setPlanner(false); setSettings(value => !value); setActiveId(''); }}>
          <Icon name="settings2" size={16} />
        </button>
        <button type="button" aria-label="Скрыть задачи" onClick={onClose}>
          <Icon name="x" size={17} />
        </button>
      </header>

      {(error || data?.warning || data?.aiError) && <p className="pt-alert" role="alert">{error || data?.warning || data?.aiError}</p>}

      {planner ? (
        <Planner workspace={workspace} draft={automation} />
      ) : settings ? (
        <div className="pt-scroll">
          <h3>Vault и Jira</h3>
          <p>Markdown-копия обновляется после изменений. История чата не экспортируется — только задачи и выбранные цитаты.</p>
          <small>{data?.vault || 'Личный vault не подключён'}</small>
          <button type="button" className="pt-pill" onClick={() => void chooseTodoVault().then(load, problem => setError(clean(problem)))}>
            Выбрать папку Obsidian…
          </button>
          <form
            key={data?.jira}
            onSubmit={event => {
              event.preventDefault();
              const value = new FormData(event.currentTarget).get('jira');
              void change({ action: 'jira', value }).then(ok => ok && setSettings(false));
            }}
          >
            <label>Адрес Jira для ключей без ссылки<input name="jira" type="url" defaultValue={data?.jira} placeholder="https://…" /></label>
            <button className="pt-pill">Сохранить</button>
          </form>
          <button type="button" className="pt-pill" onClick={() => { setSettings(false); setTab('trash'); }}>
            <Icon name="trash" size={13} /> Корзина
          </button>
        </div>
      ) : task ? (
        <div className="pt-scroll" key={task.id}>
          <button type="button" className="pt-back" onClick={() => setActiveId('')}><Icon name="arrowLeft" size={14} /> К списку</button>
          <h3>{task.title}</h3>
          <label>Дедлайн<input aria-label="Дедлайн" type="date" value={task.due || ''} onChange={event => void change({ action: 'due', id: task.id, value: event.target.value })} /></label>
          <details className="pt-more">
            <summary>Действия</summary>
            <button
              type="button"
              className="pt-back"
              onClick={() => {
                setAutomation({ name: task.title.slice(0, 120), prompt: [task.title, task.note, ...task.steps.map(item => item.text)].filter(Boolean).join('\n') });
                setPlanner(true);
                setNotice('');
              }}
            >
              Создать автоматизацию из задачи…
            </button>
          </details>
          <div className="pt-line">
            <h4>Пункты · {task.steps.filter(s => s.done).length}/{task.steps.length}</h4>
            <button type="button" className="pt-pill" aria-pressed={task.numbered} aria-label="Нумерация" onClick={() => void change({ action: 'numbered', id: task.id, value: !task.numbered })}>1. 2. 3.</button>
          </div>
          {task.steps.map((item, index) => (
            <label key={item.id} className="pt-step">
              <input type="checkbox" checked={item.done} onChange={event => void change({ action: 'step', id: task.id, step: item.id, value: event.target.checked })} />
              {task.numbered ? `${index + 1}. ` : ''}{item.text}
            </label>
          ))}
          <form onSubmit={event => { event.preventDefault(); if (step.trim()) void change({ action: 'steps', id: task.id, value: step }).then(ok => ok && setStep('')); }}>
            <textarea
              value={step}
              onChange={event => setStep(event.target.value)}
              aria-label="Добавить пункты"
              placeholder="Пункт или несколько строк…"
              rows={2}
              onKeyDown={event => {
                if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                  event.preventDefault();
                  event.currentTarget.form?.requestSubmit();
                }
              }}
            />
            <button className="pt-pill" disabled={!step.trim()}>Добавить пункты</button>
          </form>
          {task.sessionId && (
            <button type="button" className="pt-source" onClick={() => onJump?.(task.sessionId, task.messageId)}>
              <Icon name="message" size={15} />
              <span>К исходной сессии<small>{task.sessionName || task.sessionId}</small></span>
            </button>
          )}
          {task.quote && <blockquote>{task.quote}</blockquote>}
          {(task.issues || []).map(issue => (
            <p key={issue.key}>
              {issue.href
                ? <a href={issue.href} target="_blank" rel="noreferrer">{issue.key} ↗</a>
                : <button type="button" onClick={() => setSettings(true)}>{issue.key} · указать адрес Jira</button>}
            </p>
          ))}
          <form onSubmit={event => { event.preventDefault(); void change({ action: 'link', id: task.id, value: new FormData(event.currentTarget).get('link') }); }}>
            <label>Прикрепить ссылку<input type="url" name="link" defaultValue={task.link} placeholder="https://…" /></label>
            <button className="pt-pill">Сохранить ссылку</button>
            {task.link && <a href={task.link} target="_blank" rel="noreferrer">Открыть ↗</a>}
          </form>
          <label>
            Заметка
            <textarea key={task.id} defaultValue={task.note} rows={2} onBlur={event => { if (event.target.value !== task.note) void change({ action: 'note', id: task.id, value: event.target.value }); }} />
          </label>
        </div>
      ) : (
        <>
          <div className="pt-tools">
            <label className="pt-find">
              <Icon name="search" size={15} />
              <input ref={search} type="search" aria-label="Поиск по задачам" placeholder="Найти задачу…" value={q} onChange={event => setQ(event.target.value)} />
            </label>
          </div>
          <div className="pt-scroll">
            <div className="pt-filter-heading">
              <div className="pt-select-list">
                <select aria-label="Список задач" value={tab} onChange={event => { setTab(event.target.value); setQ(''); setNotice(''); }}>
                  <option value="today">Сегодня</option>
                  <option value="all">Все задачи</option>
                  {tab === 'trash' && <option value="trash">Корзина</option>}
                </select>
                <Icon name="chevronDown" size={13} />
              </div>
              <small>{query ? 'Результаты поиска' : tab === 'today' ? new Date(`${clock}T12:00:00`).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long' }) : ''}</small>
            </div>
            {!data ? <p>Загрузка…</p> : !rows.length ? (
              <p>{query ? 'Ничего не найдено' : tab === 'today' ? 'На сегодня задач нет.' : 'Пока пусто.'}</p>
            ) : query || tab === 'trash' ? rows.map(row) : (
              <>
                {group('Просрочено', live.filter(item => item.due && item.due < clock))}
                {tab === 'today' && !live.some(item => item.due && item.due < clock) ? live.filter(item => item.due === clock).map(row) : group('Сегодня', live.filter(item => item.due === clock))}
                {group('Позже', live.filter(item => item.due > clock))}
                {group('Без срока', live.filter(item => !item.due))}
                {done.length > 0 && <details><summary>Выполненные ({done.length})</summary>{done.map(row)}</details>}
              </>
            )}
          </div>
          {tab !== 'trash' && (
            <form className="pt-compose" onSubmit={event => { event.preventDefault(); void create(); }}>
              {capture && <div className="pt-line"><small className="pt-cut" title={capture.quote}>{capture.quote}</small><button type="button" aria-label="Убрать цитату" onClick={clearCapture}>×</button></div>}
              <div className="pt-entry">
                <input
                  ref={input}
                  value={draft}
                  maxLength={500}
                  aria-label="Новая задача"
                  placeholder="Что нужно сделать?"
                  onChange={event => setDraft(event.target.value)}
                  onFocus={() => setDates(true)}
                />
                <button aria-label="Добавить задачу" disabled={!draft.trim()}><Icon name="plus" size={16} /></button>
              </div>
              <div className="pt-deadline">
                <button type="button" aria-expanded={dates} onClick={() => setDates(!dates)}>
                  <Icon name="calendar" size={12} />{chip} ▾
                </button>
                <small>↵ Добавить</small>
              </div>
              {dates && (
                <div className="pt-chips">
                  {chips.map(([key, value]) => (
                    <button
                      className="pt-pill"
                      type="button"
                      key={key}
                      aria-pressed={parsed.due === key}
                      onClick={() => { setDraft(parse(draft, quick).title); setQuick(key); input.current?.focus(); }}
                    >
                      {value}
                    </button>
                  ))}
                </div>
              )}
            </form>
          )}
        </>
      )}

      {preview && (
        <TodoQuickView
          task={preview}
          due={preview.closed ? label(preview.due) : label(preview.due)}
          error=""
          dismiss={() => setPreviewId('')}
          openCard={() => { setActiveId(preview.id); setPreviewId(''); }}
          toggle={(stepId, value) => void change({ action: 'step', id: preview.id, step: stepId, value })}
        />
      )}

      {notice && (
        <div role="status" className="pt-notice">
          {notice}{' '}
          {undo && (
            <button type="button" onClick={() => void change({ action: undo.deleted ? 'restore' : 'complete', id: undo.id, value: false }).then(ok => { if (ok) { setUndo(null); setNotice('Восстановлено'); } })}>
              Отменить
            </button>
          )}
        </div>
      )}
    </aside>
  );
}
