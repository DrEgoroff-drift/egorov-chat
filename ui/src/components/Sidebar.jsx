import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons';
import { badgeLabels, historyBadge } from '../historyBadge';
import { relative, searchSessions, t } from '../api';
import Wordmark from './Wordmark';
import PanelDivider from './PanelDivider';
import UserAvatar from './UserAvatar';

const ALL_PROJECTS = '*';
const folderName = value => String(value || '').split(/[/\\]/).filter(Boolean).at(-1) || '';
const inProject = (cwd, root) => {
  if (!root || root === ALL_PROJECTS) return true;
  const left = String(cwd || '').replace(/[\\/]+$/, '');
  const right = String(root).replace(/[\\/]+$/, '');
  return left === right || left.startsWith(`${right}/`) || left.startsWith(`${right}\\`);
};

function Row({ item, active, onOpen, onAskDelete, streaming, searching }) {
  const {title, kind} = historyBadge(item.title || '');
  const preview = String((searching ? item.preview : item.lastAnswer) || '').trim().replace(/^(?:#{1,6}|[-*])\s+/,'').replace(/\s+/g,' ');
  return (
    <div className="pi-chat-row" data-active={active ? 'true' : undefined}>
      <a
        className="pi-chat-link"
        href={`/c/${item.id}`}
        title={`${item.title || ''}\n${item.cwd || ''}`}
        aria-current={active ? 'page' : undefined}
        onClick={event => { event.preventDefault(); onOpen(item.id, item.matchId); }}
      >
        <span className="pi-chat-glyph" data-kind={kind} title={`${badgeLabels[kind]} · по названию`}>
          <Icon name={kind === 'design' ? 'palette' : kind === 'search' ? 'scanSearch' : kind} size={14} stroke={1.8} />
        </span>
        <span className="pi-chat-copy">
          <span className="pi-chat-title">{title}</span>
          {preview && <span className="pi-chat-preview">{preview}</span>}
        </span>
        {streaming.has(item.id) ? (
          <span className="pi-chat-time pi-think" role="status" aria-label="Pi работает"><i /><i /><i /></span>
        ) : (
          <time
            className="pi-chat-time"
            dateTime={item.updatedAt || undefined}
            title={item.updatedAt ? new Date(item.updatedAt).toLocaleString('ru-RU') : undefined}
          >
            {relative(item.updatedAt)}
          </time>
        )}
      </a>
      <button
        type="button"
        className="pi-chat-delete"
        aria-label={`Удалить ${title}`}
        disabled={streaming.has(item.id)}
        onClick={() => onAskDelete(item.id)}
      >
        <Icon name="trash" size={13} />
      </button>
    </div>
  );
}

export default function Sidebar({
  sessions, historyStatus, current, workspace, query, onQuery, range, onRange, mascot,
  onOpen, onDelete, onRefresh, onNew, onWorkspace, terminalOpen, terminalBusy, onTerminal, onImport, profile, onProfile, collapsed, onCollapse, streaming, resize,
}) {
  const [confirm, setConfirm] = useState('');
  const [allProjects, setAllProjects] = useState(() => localStorage.getItem('pi:project') === ALL_PROJECTS);
  const [projectOpen, setProjectOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(Boolean(query));
  const [filterOpen, setFilterOpen] = useState(false);
  const [groupMode, setGroupMode] = useState(() => localStorage.getItem('pi-sidebar-group') || 'workspace');
  const [sortMode, setSortMode] = useState(() => localStorage.getItem('pi-sidebar-sort') || 'updated');
  const searchInput = useRef(null);
  const searchToggle = useRef(null);
  const topMenu = useRef(null);
  const closeSearch = () => {
    setSearchOpen(false);
    onQuery('');
    requestAnimationFrame(() => searchToggle.current?.focus());
  };
  const [found, setFound] = useState(null);
  const [waiting, setWaiting] = useState(false);
  const needle = query.trim();

  useEffect(() => {
    if (searchOpen) requestAnimationFrame(() => searchInput.current?.focus());
  }, [searchOpen]);

  useEffect(() => {
    const close = event => {
      if (!topMenu.current?.contains(event.target)) { setProjectOpen(false); setFilterOpen(false); }
    };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, []);

  useEffect(() => {
    if (!needle) { setFound(null); setWaiting(false); return undefined; }
    setWaiting(true);
    let active=true; setFound(null);
    const timer = setTimeout(() => {
      searchSessions(needle, allProjects ? null : workspace)
        .then(rows => { if(active)setFound(rows); })
        .catch(() => { if(active)setFound([]); })
        .finally(() => { if(active)setWaiting(false); });
    }, 250);
    return () => { active=false; clearTimeout(timer); };
  }, [needle, allProjects, workspace]);

  const days = range === '3 дня' ? 3 : range === '30 дней' ? 30 : 0;
  const searching = Boolean(needle);
  const project = allProjects ? ALL_PROJECTS : workspace;
  const pickWorkspace = async folder => {
    setProjectOpen(false);
    if (!await onWorkspace(folder)) return;
    setAllProjects(false);
    localStorage.removeItem('pi:project');
  };
  const filtered = useMemo(() => {
    const edge = new Date();
    edge.setHours(0, 0, 0, 0);
    edge.setDate(edge.getDate() - (days - 1));
    const source = searching ? (found || []) : sessions;
    const rows = source.filter(row => (searching || !days || !row.updatedAt || new Date(row.updatedAt) >= edge) && inProject(row.cwd, project));
    // While searching, keep the backend's relevance order and show matching snippets.
    if (searching) return rows;
    return rows.sort((a, b) => sortMode === 'title'
      ? String(a.title || '').localeCompare(String(b.title || ''), 'ru', { numeric: true })
      : String(b.updatedAt || '').localeCompare(String(a.updatedAt || '')));
  }, [sessions, found, searching, days, project, sortMode]);
  const loadingHistory = !searching && historyStatus === 'loading';
  const countLabel = loadingHistory ? t('Загрузка истории…', 'Loading history…')
    : !searching && historyStatus === 'error' ? t('Не удалось загрузить историю', 'Could not load history')
    : waiting ? 'Поиск…' : searching ? `${filtered.length}${filtered.length >= 40 ? ' первых' : ''} · поиск по всем датам` : `Диалогов: ${filtered.length}`;

  const groups = useMemo(() => {
    if (groupMode === 'flat' || searching) return [['', filtered]];
    const buckets = new Map();
    for (const row of filtered) {
      const key = row.cwd || '';
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(row);
    }
    return [...buckets.entries()];
  }, [filtered, groupMode, searching]);
  const groupByFolder = groupMode === 'workspace' && !searching;
  const showGroups = groupByFolder && (!project || project === ALL_PROJECTS || groups.length > 1);
  const projects = useMemo(() => {
    const found = new Map();
    if (workspace) found.set(workspace, { cwd: workspace, title: folderName(workspace), count: 0 });
    for (const row of sessions) {
      const cwd = row.cwd || '';
      const current = found.get(cwd);
      if (!current) found.set(cwd, { cwd, title: folderName(cwd), count: 1 });
      else current.count += 1;
    }
    return [...found.values()].filter(row => row.cwd);
  }, [sessions, workspace]);
  return (
    <aside
      id="pi-sidebar"
      data-pi-sidebar="true"
      aria-hidden={collapsed || undefined}
      inert={collapsed || undefined}
      data-expanded={collapsed ? 'false' : 'true'}
      className="relative flex h-full shrink-0 overflow-hidden"
      aria-label="Контрольная панель"
      style={{ width: collapsed ? 0 : resize.width }}
    >
      <div className="flex h-full w-full overflow-hidden">
        <nav className="border-border-light bg-surface-sidebar min-h-0 flex-1 overflow-hidden border-e opacity-100" aria-hidden="false">
          <div className="flex h-full min-h-0 flex-col overflow-y-auto overflow-x-hidden text-text-primary">
            <section className="pi-history" aria-label="История Pi">
              <div className="pi-sidebar-chrome">
                <button type="button" id="pi-sidebar-collapse" className="pi-icon-button" aria-label="Свернуть список" aria-controls="pi-sidebar" title="Свернуть боковую панель" onClick={() => { setProjectOpen(false); setFilterOpen(false); onCollapse(); }}>
                  <Icon name="panelLeft" size={16} />
                </button>
              </div>
              <div className="pi-sidebar-brand">
                <Wordmark mascot={mascot} size={32} />
              </div>

              <a className="pi-new-chat" aria-keyshortcuts="Meta+Shift+O" href="/c/new" onClick={event => { event.preventDefault(); onNew(); }}>
                <Icon name="plus" size={16} />{t('Новый диалог','New chat')}<kbd>⌘ ⇧ O</kbd>
              </a>
              <div className="pi-sidebar-top" ref={topMenu} onKeyDown={event => {
                if (event.key !== 'Escape' || !(searchOpen || filterOpen || projectOpen)) return;
                event.preventDefault(); event.stopPropagation();
                if (searchOpen) closeSearch();
                else {
                  topMenu.current?.querySelector('[aria-expanded=true]')?.focus();
                  setProjectOpen(false); setFilterOpen(false);
                }
              }}>
                <div className="pi-sidebar-search-swap" data-search-open={searchOpen}>
                <div className="pi-sidebar-toolbar" inert={searchOpen} aria-hidden={searchOpen || undefined}>
                  <button type="button" className="pi-workspace-button pi-workspace-button-top" aria-haspopup="listbox" aria-expanded={projectOpen} aria-label="Рабочая папка" title={workspace || 'Рабочая папка'} onClick={() => { setProjectOpen(open => !open); setFilterOpen(false); }}>
                    <span className="pi-workspace-mark"><Icon name="folder" size={15} /></span>
                    <span className="pi-workspace-copy">
                      <span className="pi-workspace-name">{!project || project === ALL_PROJECTS ? 'Все проекты' : folderName(project)}</span>
                    </span>
                    <Icon name="chevronDown" size={13} />
                  </button>
                  <button type="button" ref={searchToggle} className="pi-icon-button" aria-label="Открыть поиск" title="Поиск по диалогам" onClick={() => { setSearchOpen(true); setProjectOpen(false); setFilterOpen(false); }}><Icon name="search" size={17} /></button>
                  <button type="button" className="pi-icon-button" aria-label="Фильтры и порядок" title="Фильтры и порядок" aria-expanded={filterOpen} onClick={() => { setFilterOpen(open => !open); setProjectOpen(false); }}><Icon name="sliders" size={17} /></button>
                  <button type="button" className="pi-icon-button" aria-label="Добавить рабочую папку" title="Добавить рабочую папку" onClick={() => { setFilterOpen(false); void pickWorkspace(); }}><Icon name="folderPlus" size={17} /></button>
                </div>
                <div className="pi-history-search pi-history-search-expanded" role="search" inert={!searchOpen} aria-hidden={!searchOpen || undefined}>
                  <Icon name="search" size={15} />
                  <input ref={searchInput} aria-label="Поиск по чатам" placeholder={t('Поиск по диалогам…','Search chats…')} value={query} onChange={event => onQuery(event.target.value)} />
                  <button type="button" className="pi-icon-button" aria-label="Закрыть поиск" title="Закрыть поиск · Esc" onClick={closeSearch}><Icon name="x" size={15} /></button>
                </div>
                </div>

                <div className="pi-sidebar-menu" role="group" aria-label="Фильтры и порядок" hidden={!filterOpen}>
                  <span className="pi-sidebar-menu-label">Группировать по</span>
                  <button type="button" aria-pressed={groupMode === 'workspace'} onClick={() => { setGroupMode('workspace'); localStorage.setItem('pi-sidebar-group', 'workspace'); }}><Icon name="folder" size={15} />Рабочая папка{groupMode === 'workspace' && <b>✓</b>}</button>
                  <button type="button" aria-pressed={groupMode === 'flat'} onClick={() => { setGroupMode('flat'); localStorage.setItem('pi-sidebar-group', 'flat'); }}><Icon name="listChecks" size={15} />В одном списке{groupMode === 'flat' && <b>✓</b>}</button>
                  <hr />
                  <span className="pi-sidebar-menu-label">Сортировать по</span>
                  <button type="button" aria-pressed={sortMode === 'updated'} onClick={() => { setSortMode('updated'); localStorage.setItem('pi-sidebar-sort', 'updated'); }}><Icon name="refresh" size={15} />Последнее обновление{sortMode === 'updated' && <b>✓</b>}</button>
                  <button type="button" aria-pressed={sortMode === 'title'} onClick={() => { setSortMode('title'); localStorage.setItem('pi-sidebar-sort', 'title'); }}><Icon name="listChecks" size={15} />По названию{sortMode === 'title' && <b>✓</b>}</button>
                  <hr />
                  <span className="pi-sidebar-menu-label">Показать диалоги</span>
                  <div className="pi-history-filter" role="group" aria-label="Период истории Pi">
                    {['3 дня', '30 дней', 'Все'].map(label => <button key={label} type="button" disabled={searching} aria-pressed={!searching && range === label} onClick={() => onRange(label)}>{t(label,{'3 дня':'3 days','30 дней':'30 days','Все':'All'}[label])}</button>)}
                  </div>
                  <button type="button" onClick={() => { setFilterOpen(false); onRefresh(); }}><Icon name="refresh" size={15} />Обновить историю</button>
                  <button type="button" onClick={() => { setFilterOpen(false); onImport(); }}><Icon name="folder" size={15} />Импортировать диалог</button>
                </div>

                {projectOpen && <div className="pi-project-menu pi-project-menu-top" role="listbox" aria-label="Проекты">
                  <button type="button" role="option" aria-selected={!project || project === ALL_PROJECTS} onClick={() => { setAllProjects(true); localStorage.setItem('pi:project', ALL_PROJECTS); setProjectOpen(false); }}><span>{!project || project === ALL_PROJECTS ? '✓' : ''}</span><span>Все проекты<small>Диалоги всех папок</small></span></button>
                  {projects.map(row => <button type="button" role="option" aria-selected={project === row.cwd} key={row.cwd} title={row.cwd} onClick={() => void pickWorkspace(row.cwd)}><span>{project === row.cwd ? '✓' : ''}</span><span>{row.title}<small>{row.cwd === workspace ? `Новые диалоги · ${row.cwd}` : `${row.count} · ${row.cwd}`}</small></span></button>)}
                  <button type="button" className="pi-project-pick" onClick={() => void pickWorkspace()}><span /><span>Выбрать папку…</span></button>
                </div>}
              </div>

              <p className={searching || historyStatus === 'error' ? 'pi-sidebar-status' : 'sr-only'} role="status">{countLabel}</p>

              {confirm && (
                <div role="alertdialog" aria-label="Удаление диалога" className="pi-delete-confirm">
                  <strong>Удалить «{(sessions.find(row => row.id === confirm)?.title || '').split('\n')[0]}»?</strong>
                  <p>Файл диалога будет удалён без возможности восстановления.</p>
                  <div>
                    <button type="button" onClick={() => setConfirm('')}>Отмена</button>
                    <button type="button" onClick={() => { onDelete(confirm); setConfirm(''); }}>Удалить</button>
                  </div>
                </div>
              )}

              <div className="pi-history-list" aria-busy={loadingHistory || waiting}>
                {groups.map(([cwd, rows]) => (
                  <section className="pi-project-group" aria-label={cwd || 'Все диалоги'} key={cwd || 'none'}>
                    {showGroups && <h3 title={cwd}><Icon name="folder" size={13} /><span>{folderName(cwd)}</span><small>{rows.length}</small></h3>}
                    {rows.map(item => (
                      <Row
                        key={item.id}
                        item={item}
                        active={item.id === current}
                        streaming={streaming}
                        onOpen={onOpen}
                        searching={searching}
                        onAskDelete={setConfirm}
                      />
                    ))}
                  </section>
                ))}
                {!filtered.length && (searching ? !waiting : historyStatus === 'ready') && (
                  <p className="pi-history-empty">{searching ? 'Ничего не найдено.' : project && project !== ALL_PROJECTS ? 'В этой папке за выбранный срок нет диалогов.' : days ? 'За выбранный срок нет диалогов.' : 'Здесь появятся ваши диалоги.'}</p>
                )}
              </div>

              <footer className="pi-sidebar-footer">
                <button className="pi-sidebar-account" type="button" aria-label="Профиль и настройки" title={profile?.name || 'Профиль и настройки'} onClick={onProfile}>
                  <UserAvatar profile={profile} />
                </button>
                {import.meta.env.VITE_EGOROV_BUILD && <span className="pi-sidebar-build">{t('Сборка','Build')} <b>{import.meta.env.VITE_EGOROV_BUILD}</b></span>}
                <button type="button" className="pi-sidebar-terminal pi-icon-button" aria-label="Терминал" title="Терминал (⌘J / Ctrl+J)" aria-pressed={terminalOpen} data-busy={terminalBusy || undefined} onClick={onTerminal}>
                  <Icon name="terminal" size={17} />
                </button>
              </footer>
            </section>
          </div>
        </nav>
      </div>
      {!collapsed && <PanelDivider side="left" label={t('Ширина списка диалогов', 'Sidebar width')} {...resize} />}
    </aside>
  );
}
