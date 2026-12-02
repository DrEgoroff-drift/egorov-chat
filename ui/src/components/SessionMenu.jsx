import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon } from '../icons';
import { request } from '../api';

const treeLines = (tree, depth = 0) => (tree || []).flatMap(node => [`${'  '.repeat(depth)}${node.label || node.id || ''}`, ...treeLines(node.children, depth + 1)]);

const BTN = 'rounded-md border border-border-medium bg-transparent px-2 py-1 text-xs text-text-primary disabled:opacity-50';
const FIELD = 'rounded-md border border-border-medium bg-transparent px-2 py-1 text-xs text-text-primary disabled:opacity-50';

// Развёрнутый блок «Сессия и инструменты» — тот же набор действий, что в текущем интерфейсе.
export default function SessionMenu({ sessionId, sessionName, onOpenSettings, onOpenMcp, onOpenPetSettings, onTerminal, onRename, onNotice, onFork, onCommand, onError }) {
  const [name, setName] = useState(sessionName || '');
  const [stats, setStats] = useState(null);
  const [spend, setSpend] = useState(null);
  const [commands, setCommands] = useState([]);
  const [queueText, setQueueText] = useState('');
  const [compaction, setCompaction] = useState(true);
  const [steering, setSteering] = useState('one-at-a-time');
  const [followUp, setFollowUp] = useState('one-at-a-time');
  const [busy, setBusy] = useState(false);
  const [tree, setTree] = useState(null);
  const [forks, setForks] = useState([]);
  const [forkId, setForkId] = useState('');
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    const load = async () => {
      const [state, all, usage] = await Promise.all([
        request({ type: 'get_state' }, sessionId),
        request({ type: 'get_commands' }, sessionId),
        request({ type: 'get_session_stats' }, sessionId),
      ]);
      if (!mounted.current) return;
      const data = state?.data || state || {};
      setStats(usage?.data || usage || null);
      if (Array.isArray(all?.commands)) setCommands(all.commands);
      if (data.autoCompactionEnabled != null) setCompaction(!!data.autoCompactionEnabled);
      if (data.steeringMode) setSteering(data.steeringMode);
      if (data.followUpMode) setFollowUp(data.followUpMode);
    };
    void load().catch(error => { if (mounted.current) onNotice?.(`Ошибка загрузки: ${error.message}`); });
    const statsTimer = setInterval(() => {
      void request({ type: 'get_session_stats' }, sessionId).then(result => {
        const data = result?.data || result;
        if (mounted.current && data) setStats(data);
      }).catch(() => {});
    }, 4000);
    void fetch('/api/pi/quota').then(r => r.json()).then(value => { if (mounted.current) setSpend(value); }).catch(() => {});
    return () => { mounted.current = false; clearInterval(statsTimer); };
  }, [sessionId]);

  const run = async (command, label) => {
    setBusy(true);
    try {
      const result=await request(command, sessionId);
      if(result?.cancelled) return false;
      if(command.type==='set_session_name') onRename?.(command.name);
      if(command.type==='clone' && result?.state?.sessionId) onFork?.(result.state.sessionId);
      if(command.type==='clear_queue') setQueueText([...(result.steering||[]),...(result.followUp||[])].join('\n'));
      if (label) onNotice?.(command.type==='export_html' && result?.path ? `${label}: ${result.path}` : label);
      return true;
    } catch(e){onError(e.message);return false;} finally { setBusy(false); }
  };

  const copyAnswer = async () => {
    setBusy(true);
    try {
      const result = await request({ type: 'get_last_assistant_text' }, sessionId);
      await navigator.clipboard?.writeText(result?.text || '');
      onNotice?.(result?.text ? 'Последний ответ скопирован' : 'В сессии ещё нет ответа');
    } catch(e){onError(e.message);} finally { setBusy(false); }
  };

  const summary = useMemo(() => {
    const tokens = Number(stats?.tokens?.total ?? 0).toLocaleString('ru-RU');
    const context = stats?.contextUsage?.percent != null ? `${Number(stats.contextUsage.percent).toFixed(1)}%` : 'нет оценки';
    const cost = stats?.costUsd ?? stats?.cost?.usd ?? stats?.cost?.total ?? 0;
    return `Сообщений: ${stats?.totalMessages ?? ''} · Токенов: ${tokens} · Стоимость: $${Number(cost).toFixed(4)} · Контекст: ${context}`;
  }, [stats, spend]);

  return (
    <div role="region" aria-label="Действия с диалогом" className="pi-session-menu space-y-3 text-sm">
      <div className="pi-session-access flex flex-wrap gap-2">
        <button type="button" className={BTN} onClick={onOpenSettings}>Настройки</button>
        <button type="button" className={BTN} onClick={onTerminal}>Терминал</button>
      </div>

      <p className="text-text-secondary text-[11px]">Этот диалог</p>
      <div className="flex flex-wrap gap-2">
        <input aria-label="Название сессии Pi" className={FIELD} placeholder="Название диалога" value={name} onChange={event => setName(event.target.value)} />
        <button type="button" className={BTN} disabled={busy || !name.trim()} onClick={() => void run({ type: 'set_session_name', name }, 'Имя сохранено')}>Переименовать</button>
        <button type="button" className={BTN} disabled={busy} onClick={() => void run({ type: 'clone' }, 'Создана копия ветки')}>Копия ветки</button>
        <button type="button" className={BTN} disabled={busy} onClick={() => void run({ type: 'export_html' }, 'Экспорт готов')}>Экспорт HTML</button>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} disabled={busy} onClick={() => void copyAnswer()}>Скопировать ответ</button>
        <button type="button" className={BTN} onClick={() => void request({ type: 'get_session_stats' }, sessionId).then(result => setStats(result?.data || result)).catch(e=>onError(e.message))}>Расход и контекст</button>
        <button type="button" className={BTN} disabled={busy} onClick={() => void run({ type: 'compact' }, 'Контекст сжат')}>Сжать контекст</button>
        <button type="button" className={BTN} onClick={() => void request({ type: 'get_tree' }, sessionId).then(setTree).catch(e=>onError(e.message))}>Дерево записей</button>
        <button type="button" className={BTN} onClick={() => void request({ type: 'get_fork_messages' }, sessionId).then(result => setForks(result?.messages || [])).catch(e=>onError(e.message))}>Ветвление</button>
      </div>

      <p>{summary}</p>

      <p className="text-text-secondary text-[11px]">Очередь</p>
      {tree && (
        <pre className="max-h-40 overflow-auto text-[11px] leading-4 text-text-secondary">
          {treeLines(tree.tree).join('\n') || 'В сессии ещё нет записей'}
        </pre>
      )}
      {forks.length > 0 && (
        <div className="flex gap-2">
          <select aria-label="Точка ветвления Pi" className={`${FIELD} min-w-0 flex-1`} value={forkId} onChange={event => setForkId(event.target.value)}>
            <option value="">Выберите сообщение…</option>
            {forks.map(row => <option key={row.entryId} value={row.entryId}>{(row.text || '').slice(0, 120)}</option>)}
          </select>
          <button
            className={BTN}
            disabled={!forkId || busy}
            onClick={() => void request({ type: 'fork', entryId: forkId }, sessionId).then(result => {
              const id = result?.state?.sessionId;
              if (id && !result.cancelled) onFork?.(id, result.text || '');
            }).catch(e=>onError(e.message))}
          >Создать ветку</button>
        </div>
      )}
      <div className="flex flex-wrap gap-3">
        <label>
          <input
            type="checkbox"
            checked={compaction}
            disabled={busy} onChange={async event => { const enabled=event.target.checked;if(await run({type:'set_auto_compaction',enabled}))setCompaction(enabled); }}
          /> Автосжатие
        </label>
        <label>
          Уточнения{' '}
          <select aria-label="steeringMode" className={FIELD} value={steering} disabled={busy} onChange={async event => { const mode=event.target.value;if(await run({type:'set_steering_mode',mode}))setSteering(mode); }}>
            <option value="one-at-a-time">По одному</option>
            <option value="all">Все</option>
          </select>
        </label>
        <label>
          Очередь{' '}
          <select aria-label="followUpMode" className={FIELD} value={followUp} disabled={busy} onChange={async event => { const mode=event.target.value;if(await run({type:'set_follow_up_mode',mode}))setFollowUp(mode); }}>
            <option value="one-at-a-time">По одному</option>
            <option value="all">Все</option>
          </select>
        </label>
      </div>

      <div className="flex flex-wrap gap-2">
        <input aria-label="Сообщение в очередь Pi" className={`${FIELD} flex-1`} placeholder="Уточнение или следующий шаг во время работы" value={queueText} onChange={event => setQueueText(event.target.value)} />
        <button type="button" className={BTN} disabled={busy || !queueText.trim()} onClick={async () => { if(await run({ type:'steer', message:queueText }, 'Отправлено уточнение')) setQueueText(v=>v===queueText?'':v); }}>Уточнить</button>
        <button type="button" className={BTN} disabled={busy || !queueText.trim()} onClick={async () => { if(await run({type:'follow_up', message:queueText}, 'Добавлено в очередь')) setQueueText(v=>v===queueText?'':v); }}>Следом</button>
        <button type="button" className={BTN} disabled={busy} onClick={() => void run({ type: 'clear_queue' }, 'Очередь очищена')}>Забрать очередь</button>
      </div>

      {onOpenPetSettings && <div><button type="button" className={BTN} onClick={onOpenPetSettings}>Настройки питомца…</button></div>}
      <p className="text-text-secondary text-[11px]">Подключение</p>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={BTN} onClick={() => window.piDesktop?.openPiLogin ? void window.piDesktop.openPiLogin() : onOpenMcp()}>Войти в провайдера</button>
        <span className="text-text-secondary self-center text-xs">Выход выполняется через Pi CLI</span>
        <button type="button" className={BTN} onClick={onOpenMcp}>MCP</button>
        {window.piDesktop?.reloadPi && <button type="button" className={BTN} disabled={busy} onClick={() => void window.piDesktop.reloadPi().then(() => onNotice?.('Ресурсы перезагружены')).catch(e=>onError(e.message))}>Перезагрузить ресурсы</button>}
      </div>

      <details className="pi-extension-commands">
        <summary>Команды расширений · {commands.length}</summary>
        <div className="mt-2 flex flex-wrap gap-2">
          {commands.map(command => (
            <button key={`${command.source}:${command.name}`} className={BTN} title={command.description || ''} onClick={() => onCommand(`/${command.name} `)}>/{command.name}</button>
          ))}
        </div>
      </details>
    </div>
  );
}
