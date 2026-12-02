import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { getJson, chat, clock, dayTitle, history, imagesOf, listSessions, money, quota as fetchQuota, request, deleteSession, workspace as fetchWorkspace, t } from './api';
import {useComposerDraft} from './useComposerDraft';
import { browserAttachments } from './browserAttachments';
import usePanelWidths from './usePanelWidths';
import { stopRun } from './stopRun';
import { MODEL_SCOPE_CHANGED, modelId, modelsInScope } from './modelScope';
import { blocks } from './markdown';
import Sidebar from './components/Sidebar';
import FleetPanel from './components/FleetPanel';
import DeskPet from './components/DeskPet';
import {usePetMode, enablePet, setPetMode} from './petMode';
import { InputPrompt } from './components/PetControls';
import QuoteCapture from './components/QuoteCapture';
import TaskPanel from './components/TaskPanel';
import SettingsDialog from './components/SettingsDialog';
import SessionMenu from './components/SessionMenu';
import DropOverlay from './components/DropOverlay';
import ActivityBlock from './components/ActivityBlock';
import { useReplyHint } from './useReplyHint';
import useRunOverview from './useRunOverview';
import { liveLine, mergeActivity, splitActivity } from './activity';
import { sessionMetrics } from './sessionMetrics';
import { loadUserProfile, saveProfileAvatar, saveProfileName } from './userProfile';
import useCommandPanel from './useCommandPanel';
import Titlebar from './components/Titlebar';
import Composer from './components/Composer';
import Wordmark from './components/Wordmark';
import { MASCOT_KEY, normalizeMascot } from './mascots';
import { PET_CHARACTER_KEY, normalizePet } from './petCharacters';
import { Activity, AssistantMessage, AssistantText, Author, UserMessage } from './components/Thread';

const idFromPath = () => {
  const match = /^\/c\/([^/?#]+)/.exec(location.pathname);
  return match && match[1] !== 'new' ? decodeURIComponent(match[1]) : '';
};

const describe = state => {
  const model = state?.model?.name || state?.model?.id || '';
  const level = state?.thinkingLevel || state?.thinking?.level || '';
  return { model, level: level ? level[0].toUpperCase() + level.slice(1) : '' };
};

const visibleRows = rows => rows.map(row => splitActivity(row).visible).filter(Boolean);
const emptyPage = { hasMore: false, cursor: null };
const pageOf = data => ({ hasMore: !!data.hasMore, cursor: data.nextCursor || null });
const bottomGap = node => node.scrollHeight - node.clientHeight - node.scrollTop;

// Номера строк как в эталоне: позиция записи в истории диалога, а не в ходе.
const numbersOf = rows => {
  const map = new Map();
  rows.forEach((row, index) => map.set(row.messageId, index + 1));
  return map;
};

export default function App() {
  const [sessions, setSessions] = useState([]);
  const [historyStatus, setHistoryStatus] = useState('loading');
  const [current, setCurrent] = useState(idFromPath);
  const [workspace, setWorkspace] = useState('');
  const [fleetOpen, setFleetOpen] = useState(false);
  const [query, setQuery] = useState('');
  const [range, setRange] = useState('30 дней');
  const [collapsed, setCollapsed] = useState(false);
  const toggleSidebar = () => {
    const next = !collapsed;
    setCollapsed(next);
    requestAnimationFrame(() => document.getElementById(next ? 'pi-sidebar-restore' : 'pi-sidebar-collapse')?.focus({ preventScroll: true }));
  };
  const [capture,setCapture]=useState(null);
  const [jumpTarget,setJumpTarget]=useState(null);
  const [tasksOpen, setTasksOpen] = useState(false);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState('profile');
  const openPingSettings=useCallback(()=>{setMenuOpen(false);setSettingsTab('ping');setSettingsOpen(true);},[]);
  const [profile, setProfile] = useState(loadUserProfile);
  const updateProfileName = value => {
    const name = saveProfileName(value);
    setProfile(old => ({ ...old, name }));
    return name;
  };
  const updateProfileAvatar = value => {
    const avatar = saveProfileAvatar(value);
    setProfile(old => ({ ...old, avatar }));
  };
  const [mascot, setMascot] = useState(() => normalizeMascot(localStorage.getItem(MASCOT_KEY)));
  const pickMascot = id => {
    const next = normalizeMascot(id);
    localStorage.setItem(MASCOT_KEY, next);
    setMascot(next);
  };
  const [petCharacter, setPetCharacter] = useState(() => normalizePet(localStorage.getItem(PET_CHARACTER_KEY) ?? localStorage.getItem(MASCOT_KEY)));
  const pickPet = id => {
    const next = normalizePet(id);
    localStorage.setItem(PET_CHARACTER_KEY, next);
    setPetCharacter(next);
  };
  const [menuOpen, setMenuOpen] = useState(false);
  const currentSession = sessions.find(item => item.id === current);
  const chatWorkspace = currentSession?.cwd || workspace;
  const commandPanel = useCommandPanel(current, chatWorkspace);
  const toggleTerminal = commandPanel.toggle;
  const [notice, setNotice] = useState('');
  const [dragging, setDragging] = useState(false);
  const {fileWarning,savingDraftFiles,draft,setDraft,attachments,setAttachments,move:moveDraft,begin:beginDraft,acknowledge:ackDraft,reject:rejectDraft,forget:forgetDraft} = useComposerDraft(current);
  const panelWidths = usePanelWidths(tasksOpen, collapsed);
  const [{ rows, page }, setTranscript] = useState({ rows: [], page: emptyPage });
  const [loadedHistory, setLoadedHistory] = useState(null);
  const loadingHistory = !!current && loadedHistory !== current;
  const setRows = update => setTranscript(old => ({ ...old, rows: update(old.rows) }));
  const applyTail = useCallback((data, preserve = false) => {
    const messages = data.messages || [];
    setTranscript(old => {
      // Keep pages already scrolled into view as long as they join the new tail.
      const start = preserve && messages.length ? old.rows.findIndex(row => row.messageId === messages[0].messageId) : -1;
      return start > 0 && data.hasMore
        ? { rows: [...old.rows.slice(0, start), ...messages], page: old.page }
        : { rows: messages, page: pageOf(data) };
    });
  }, []);
  const messageNumbers = useMemo(() => numbersOf(rows), [rows]);
  const [live, setLive] = useState('');
  const overview=useRunOverview();
  const runs = useRef(new Map());
  const [, refreshRuns] = useState(0);
  const activeRun = runs.current.get(current || 'new');
  const busy = !!activeRun;
  const {offer: offerHint, dismiss: dismissHint, hint} = useReplyHint(current, busy, draft, attachments.length);
  const liveSteps = activeRun?.steps || [];
  const [error, setError] = useState('');
  const [spend, setSpend] = useState('—');
  const [quotaInfo, setQuotaInfo] = useState(null);
  const [pickerValues, setPickerValues] = useState(() => new Map());
  const { model = '', level = '' } = pickerValues.get(current) || {};
  const rememberPicker = (id, values) => {
    setPickerValues(previous => new Map(previous).set(id, { ...previous.get(id), ...values }));
  };
  const forgetPicker = id => setPickerValues(previous => {
    if (!previous.has(id)) return previous;
    const next = new Map(previous);
    next.delete(id);
    return next;
  });
  const moveDraftPicker = id => setPickerValues(previous => {
    if (!previous.has('')) return previous;
    const next = new Map(previous).set(id, { ...previous.get(''), ...previous.get(id) });
    next.delete('');
    return next;
  });
  const [modelCatalog, setModelCatalog] = useState([]);
  const [modelScope, setModelScope] = useState(null);
  const modelOptions = useMemo(() => modelsInScope(modelCatalog, modelScope).map(item => ({ value: modelId(item), label: item.name || item.id })), [modelCatalog, modelScope]);
  const selectedModelLabel = modelCatalog.find(item => modelId(item) === model)?.name || model.split('/').slice(1).join('/') || model;
  const [levelOptions, setLevelOptions] = useState([]);
  const pickerRevision = useRef({ model: 0, level: 0 });
  const [sessionStats, setSessionStats] = useState(null);
  const latestSpeed = useMemo(() => rows.findLast(row => row.pi?.speed != null)?.pi.speed, [rows]);
  const metrics = sessionMetrics(sessionStats?.id === current ? sessionStats.data : null, activeRun?.speed ?? latestSpeed);
  const [preferenceVersion, setPreferenceVersion] = useState(0);
  const [credentialsRevision, setCredentialsRevision] = useState(0);
  const runChanged = () => refreshRuns(n=>n+1);
  const routeRef = useRef(current);
  routeRef.current = current;
  const historyRequestRef = useRef(0);
  const workspaceRevision = useRef(0);
  const scroller = useRef(null);
  const stickToBottom = useRef(true);
  const pendingBottom = useRef(true);
  const prependAnchor = useRef(null);
  const pagePending = useRef(null);

  const refresh = useCallback(async () => {
    try {
      const revision = workspaceRevision.current;
      const pendingQuota = fetchQuota().catch(() => null);
      const [list, folder] = await Promise.all([listSessions(), fetchWorkspace()]);
      setSessions(list);
      if (revision === workspaceRevision.current) setWorkspace(folder || '');
      setHistoryStatus('ready');
      const quota = await pendingQuota;
      const window = quota?.windows?.[0];
      if (quota) { setQuotaInfo(quota); setSpend(money(window?.costUsedUsd ?? quota.spendUsd)); }
      // Не открываем сессию сами: маршрут задаёт URL, /c/new остаётся новым диалогом.
    } catch (problem) { setHistoryStatus('error'); setError(problem.message); }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const [answerForkAvailable, setAnswerForkAvailable] = useState(false);
  useEffect(() => {
    const controller = new AbortController();
    void getJson('/api/config', { signal: controller.signal }).then(config => setAnswerForkAvailable(config.piAnswerFork === true)).catch(() => {});
    return () => controller.abort();
  }, []);

  useEffect(() => {
    const changed = () => setPreferenceVersion(value => value + 1);
    const linkError = () => setError(t('Не удалось открыть ссылку в браузере.', 'Could not open the link in your browser.'));
    window.addEventListener('pi-preference-change', changed);
    window.addEventListener('pi-external-link-error', linkError);
    return () => {
      window.removeEventListener('pi-preference-change', changed);
      window.removeEventListener('pi-external-link-error', linkError);
    };
  }, []);

  useEffect(() => {
    let version = 0;
    const load = async () => {
      const requestVersion = ++version;
      const reader = window.piDesktop?.getModelScope;
      if (!reader) return;
      try {
        const scope = await reader();
        if (version === requestVersion && Array.isArray(scope)) setModelScope(scope);
      } catch { /* Keep the last known scope, or fail closed on initial load. */ }
    };
    void load();
    window.addEventListener(MODEL_SCOPE_CHANGED, load);
    window.addEventListener('focus', load);
    return () => {
      ++version;
      window.removeEventListener(MODEL_SCOPE_CHANGED, load);
      window.removeEventListener('focus', load);
    };
  }, []);

  // Состояние процесса и параметры текущей сессии.
  useEffect(() => {
    let active=true;
    const { model: modelRevision, level: levelRevision } = pickerRevision.current;
    const fail=problem=>{if(active)setError(problem.message);};
    // Browsing history doesn't need a Pi session switch before the first paint.
    const timer = setTimeout(() => {
      void request({ type: 'get_state' }, current).then(state => {
        if (!active || !state) return;
        const data = state.data || state;
        if(data.peerBusy)setNotice('Этот диалог сейчас отвечает в Electron. Здесь можно читать историю.');
        const described = describe(data);
        const next = {};
        if (modelRevision === pickerRevision.current.model) {
          if (data?.model) next.model = `${data.model.provider}/${data.model.id}`;
          else if (described.model) next.model = described.model;
        }
        if (levelRevision === pickerRevision.current.level) {
          if (data?.thinkingLevel) next.level = String(data.thinkingLevel);
          else if (described.level) next.level = described.level;
        }
        if (Object.keys(next).length) rememberPicker(current, next);
      }).catch(fail);
      void request({ type: 'get_available_models' }, current).then(result => {
        if (!active) return;
        const list = result?.models || result?.data?.models || [];
        if (Array.isArray(list)) setModelCatalog(list);
      }).catch(fail);
      void request({ type: 'get_available_thinking_levels' }, current).then(result => {
        if (!active) return;
        const list = result?.levels || result?.data?.levels || [];
        if (Array.isArray(list)) {
          setLevelOptions(list.map(item => {
            const value = typeof item === 'string' ? item : item.id || item.level;
            return { value, label: typeof item === 'string' ? item[0].toUpperCase() + item.slice(1) : item.name || value };
          }));
        }
      }).catch(fail);
    }, 150);
    return ()=>{active=false;clearTimeout(timer);};
  }, [current, credentialsRevision]);

  // Read totals after Pi settles, not per streamed fragment. Keep results scoped to the viewed conversation.
  useEffect(() => {
    if (busy) return;
    let cancelled = false;
    const timer = setTimeout(() => {
      void request({ type: 'get_session_stats' }, current).then(result => {
        if (!cancelled) setSessionStats({ id: current, data: result?.data || result });
      }).catch(() => { /* The chat remains usable when stats are unavailable. */ });
    }, 150);
    return () => { cancelled = true; clearTimeout(timer); };
  }, [current, busy, credentialsRevision]);

  const open = useCallback(id => {
    setMenuOpen(false);
    if (id === routeRef.current) return;
    routeRef.current = id;
    ++historyRequestRef.current;
    pagePending.current?.controller.abort();
    pagePending.current = null;
    prependAnchor.current = null;
    pendingBottom.current = stickToBottom.current = true;
    setCurrent(id);
    setLoadedHistory(null);
    setJumpTarget(null);
    setTranscript({ rows: [], page: emptyPage });
    setLive(runs.current.get(id)?.live || '');
    setError('');
    setNotice('');
  }, []);

  useEffect(() => {
    if (!current) return;
    const requestId = ++historyRequestRef.current;
    const controller = new AbortController();
    const isCurrent = () => routeRef.current === current && requestId === historyRequestRef.current && !controller.signal.aborted;
    history(current, '', controller.signal).then(data => {
      if (!isCurrent()) return;
      applyTail(data);
      setLoadedHistory(current);
    }).catch(problem => {
      if (!isCurrent()) return;
      setError(problem.message);
      setLoadedHistory(current);
    });
    return () => controller.abort();
  }, [current, applyTail]);

  // A renderer reload disconnects SSE, not Pi. Recover only this session and
  // stop polling once its authoritative run disappears. Never re-send a prompt.
  useEffect(()=>{
    if(!current || runs.current.has(current)) return;
    let active=true, timer, restored, version='';
    const release=()=>{
      if(!restored)return;
      if(runs.current.get(current)===restored)runs.current.delete(current);
      restored.resolve();restored=null;runChanged();window.dispatchEvent(new Event('pi-run-changed'));
    };
    const poll=async()=>{
      try {
        const path=`/api/pi/run?limit=40&conversationId=${encodeURIComponent(current)}&version=${encodeURIComponent(version)}`;
        const snapshot=await getJson(path);
        if(!active || (runs.current.has(current)&&runs.current.get(current)!==restored))return;
        if(!snapshot.runningIds?.includes(current)){
          if(restored){
            const seq=++historyRequestRef.current;
            try {
              const data = await history(current);
              if (active && seq === historyRequestRef.current && routeRef.current === current) {
                applyTail(data, true);
                setLoadedHistory(current);
                setLive('');
                offerHint(current, data.messages);
              }
            }
            finally {release();}
          }
          return;
        }
        if(!restored){restored={id:current,origin:current};restored.finished=new Promise(resolve=>{restored.resolve=resolve;});runs.current.set(current,restored);runChanged();}
        if(snapshot.run){
          if (!version) ++historyRequestRef.current;
          version=snapshot.version;
          const entries=snapshot.run.messages || [];
          restored.steps = snapshot.run.response?.pi?.steps;
          restored.speed = snapshot.run.response?.pi?.speed;
          restored.queue = snapshot.run.queue;
          restored.startedAt = Date.parse(snapshot.run.startedAt) || Date.now();
          applyTail({ ...snapshot.run.historyPage, messages: entries.filter(row => row.messageId !== snapshot.run.responseId) }, true);
          setLoadedHistory(current);
          setLive(snapshot.run.response?.pi?.answer ?? snapshot.run.response?.text ?? '');
        }
      } catch(problem){if(active)setError(problem.message);}
      if(active && restored)timer=setTimeout(poll,450);
    };
    void poll();return ()=>{active=false;clearTimeout(timer);release();};
  },[current, applyTail, offerHint]);

  useEffect(() => {
    const awake = localStorage.getItem('pi-keepAwake') === 'true' && busy;
    void window.piDesktop?.setKeepAwake?.(awake);
  }, [busy, preferenceVersion]);

  const followBottom = !busy || localStorage.getItem('pi-autoScroll') !== 'false';
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node || loadingHistory) return;
    const anchor = prependAnchor.current;
    prependAnchor.current = null;
    if (pendingBottom.current) {
      node.scrollTop = node.scrollHeight;
      pendingBottom.current = false;
    } else if (anchor?.node === node) {
      node.scrollTop = node.scrollHeight - anchor.offset;
    } else if (followBottom && stickToBottom.current) {
      node.scrollTop = node.scrollHeight;
    }
  }, [current, loadingHistory, rows, live, followBottom]);

  // Images and composer resizing can change the viewport after the first paint.
  const showThread = !!current || !!rows.length || busy;
  useLayoutEffect(() => {
    const node = scroller.current;
    if (!node || loadingHistory || !followBottom) return;
    const observer = new ResizeObserver(() => {
      if (stickToBottom.current) node.scrollTop = node.scrollHeight;
    });
    observer.observe(node);
    observer.observe(node.firstElementChild);
    return () => observer.disconnect();
  }, [current, loadingHistory, showThread, followBottom]);

  const earlier = useCallback(async () => {
    if (!page.hasMore || !page.cursor || !current || pagePending.current) return;
    const pending = { controller: new AbortController() };
    pagePending.current = pending;
    const version = historyRequestRef.current;
    const isCurrent = () => routeRef.current === current && version === historyRequestRef.current && !pending.controller.signal.aborted;
    try {
      const next = await history(current, page.cursor, pending.controller.signal);
      if (!isCurrent()) return;
      const node = scroller.current;
      if (node) prependAnchor.current = { node, offset: node.scrollHeight - node.scrollTop };
      stickToBottom.current = false;
      setTranscript(old => ({ rows: [...(next.messages || []), ...old.rows], page: pageOf(next) }));
    } catch (problem) {
      if (isCurrent()) { setError(problem.message); setJumpTarget(null); }
    } finally {
      if (pagePending.current === pending) pagePending.current = null;
    }
  }, [page, current]);

  useLayoutEffect(() => {
    if (jumpTarget?.id !== current || !jumpTarget?.message || loadingHistory) return;
    const el = scroller.current?.querySelector(`[data-todo-message="${CSS.escape(jumpTarget.message)}"]`);
    if (el) {
      stickToBottom.current = false;
      el.scrollIntoView({ block: 'center' });
      el.animate([{ outline: '2px solid #72dec1' }, { outline: '2px solid transparent' }], { duration: 1400 });
      setJumpTarget(null);
    } else if (page.hasMore) {
      void earlier();
    } else {
      setJumpTarget(null);
      setNotice('Сообщение не найдено в истории диалога.');
    }
  }, [jumpTarget, current, loadingHistory, rows, page.hasMore, earlier]);

  const onScroll = event => {
    const node = event.currentTarget;
    const gap = bottomGap(node);
    stickToBottom.current = gap < 24;
    if (node.scrollTop < 80 && gap > 1) void earlier();
  };

  const send = async (requestedText = draft, target = current || 'new', shot = null) => {
    if(shot&&(target!==routeRef.current||!current||busy||overview.runningIds.includes(target)))return false;
    const files=shot?[shot]:attachments;
    const text = requestedText.trim();
    if(!attachments.length && /^\/pet(?: (?:on|off))?$/.test(text)){
      if(text==='/pet off')setPetMode('off');else{if(petMode==='off')enablePet();setTimeout(()=>window.dispatchEvent(new Event('pi-show-pet')),0);}setDraft('');return true;
    }
    if(!attachments.length&&text==='/fleet'&&window.piDesktop?.supportsFleet){setFleetOpen(true);setDraft('');return true;}
    if ((!text && !attachments.length) || runs.current.has(target)) return false;
    const local=/^\/(compact|settings|terminal)(?:\s+([\s\S]*))?$/.exec(text);
    if(local && (local[1]==='compact'||!local[2])){
      try {
        if(local[1]==='compact'){await request({type:'compact',...(local[2]&&{customInstructions:local[2]})},target);setNotice('Контекст сжат');}
        else if(local[1]==='settings')setSettingsOpen(true);else toggleTerminal();
        setDraft(old=>old.trim()===text?'':old);return true;
      } catch(e){setError(e.message);return false;}
    }
    const conversationId = target;
    const operation = {id: target === 'new' ? null : target, origin: current, accepted: false, startedAt: Date.now()};
    operation.finished = new Promise(resolve => { operation.resolve = resolve; });
    dismissHint();
    runs.current.set(target,operation); runChanged();
    const visible = () => routeRef.current === operation.origin || routeRef.current === operation.id;
    if(!shot)beginDraft(text);
    setError('');
    setLive('');
    let final = null;
    const optimistic = {
      messageId: `local-${Date.now()}`, text, isCreatedByUser: true, createdAt: new Date().toISOString(),
      images: files.filter(file => file.type === 'image').map(file => ({ name: file.name, src: `data:${file.mimeType};base64,${file.data}` })),
    };
    ++historyRequestRef.current;
    setLoadedHistory(current);
    stickToBottom.current = true;
    setRows(old => [...old, optimistic]);
    try {
      await chat({
        conversationId,
        text,
        attachments:files,
        onRecovering: () => { operation.recovering=true; if(visible())runChanged(); },
        onMessage: frame => {
          if(operation.recovering){operation.recovering=false;if(visible())runChanged();}
          operation.id ||= frame.piSessionId;
          if (operation.id && !runs.current.has(operation.id)) { runs.current.set(operation.id,operation); runChanged(); }
          // В эталоне видимый текст ответа — это pi.answer: вызовы инструментов и рассуждения
          // живут в «Ходе работы» и не должны разворачиваться в переписке.
          const shown = typeof frame.pi?.answer === 'string' ? frame.pi.answer : (frame.text || frame.response || '');
          operation.live = shown;
          // The adapter publishes one activity snapshot per run, including tool-only updates.
          if (frame.piQueue) operation.queue = frame.piQueue;
          if (Array.isArray(frame.pi?.steps)) operation.steps = frame.pi.steps;
          if (frame.pi?.speed != null) operation.speed = frame.pi.speed;
          if (visible() && (frame.piQueue || frame.pi?.steps)) runChanged();
          if(frame.piAccepted && !operation.accepted) {
            operation.accepted=true;if(!shot){ackDraft();setAttachments(old=>old.filter(f=>!files.includes(f)));}
            if(target==='new' && operation.id && visible()) {
              moveDraft('new',operation.id);moveDraftPicker(operation.id);runs.current.delete('new');operation.origin=operation.id;
              routeRef.current=operation.id;setCurrent(operation.id);window.history.replaceState(null,'',`/c/${operation.id}`);
            }
            // Новый диалог появляется в списке сразу, ещё до первого ответа — как в эталоне.
            if(operation.id && visible()) {
              const preview = text.replace(/\s+/g, ' ').slice(0, 120) || '[Вложение]';
              setSessions(list => list.some(row => row.id === operation.id) ? list : [{
                id: operation.id, title: preview.slice(0,100) || 'Новая сессия', preview, cwd: workspace,
                updatedAt: new Date().toISOString(),
              }, ...list]);
            }
          }
          if (visible() && frame.piTurnPage) {
            ++historyRequestRef.current;
            applyTail(frame.piTurnPage, true);
            setLoadedHistory(operation.id);
          }
          if(visible()) setLive(shown);
        },
        onFinal: frame => { final = frame; },
      });
      if(!final || final.earlyAbort) throw Error(final?.piNotice || final?.error?.message || 'Не получено подтверждение Pi. Проверьте историю диалога.');
      if(!shot){ackDraft();setAttachments(old=>old.filter(f=>!files.includes(f)));}
      if(!visible()) return shot?final:true;
      const nextId = final?.conversation?.conversationId;
      if (nextId && nextId !== conversationId && nextId !== routeRef.current) {
        moveDraft('new',nextId);
        moveDraftPicker(nextId);
        setCurrent(nextId);
        routeRef.current = nextId;
        window.history.replaceState(null, '', `/c/${nextId}`);
      } else {
        // A first-page read from before the run completed must not replace its final state.
        const seq = ++historyRequestRef.current;
        if (final?.runMessages?.length) {
          applyTail({ ...final.piHistoryPage, messages: final.runMessages }, true);
          setLoadedHistory(routeRef.current);
        } else if (current) {
          const nextPage = await history(current).catch(() => null);
          if (nextPage && visible() && seq === historyRequestRef.current) {
            applyTail(nextPage, true);
            setLoadedHistory(current);
          }
        }
      }
      if (final?.terminalStatus === 'error') setError(final.error?.message || 'Pi завершил запрос с ошибкой');
      if (final?.terminalStatus === 'complete') offerHint(nextId, final.runMessages, final.requestMessage);
      return shot?final:true;
    } catch(problem) {
      if(!shot&&!operation.accepted) rejectDraft(text);
      if(visible()) {setError(problem.message); setRows(old=>old.filter(row=>row!==optimistic));}
      return false;
    } finally {
      if(visible()) setLive('');
      for(const [key,run] of runs.current) if(run===operation) runs.current.delete(key);
      operation.resolve(); runChanged(); window.dispatchEvent(new Event('pi-run-changed')); void refresh();
    }
  };

  const hasWaiting = run => Boolean(run?.queue?.followUp?.length || run?.queue?.steering?.length);

  const stop = async () => {
    const run = activeRun;
    if (!run?.id) { setError('Дождитесь подтверждения активной сессии'); return; }
    if (run.delivering || (hasWaiting(run) && !window.confirm('Остановить ответ и очистить очередь?'))) return;
    run.delivering = true; runChanged();
    try { await stopRun(request, run.id); }
    catch (problem) { setError(problem.message); }
    finally { run.delivering = false; runChanged(); }
  };

  const queueDuringRun = async (text, mode) => {
    const message = String(text || '').trim();
    if(message==='/pet'&&!attachments.length)return send(message);
    const run=activeRun;
    if ((!message && !attachments.length) || !run || run.delivering) return;
    if (!run.id || (routeRef.current!==run.origin && routeRef.current!==run.id)) {setError('Дождитесь активного диалога');return;}
    if (mode === 'interrupt' && hasWaiting(run) && !window.confirm('Прервать текущий ответ и очистить очередь перед отправкой нового сообщения?')) return;
    run.delivering=true; runChanged();
    try {
      if (mode === 'interrupt') {
        if (hasWaiting(run)) await request({type:'clear_queue'},run.id);
        await request({type:'abort'},run.id);
        await run.finished;
        if(routeRef.current===run.origin || routeRef.current===run.id) await send(message,run.id);
      } else {
        const queued=message+attachments.filter(f=>f.type==='text').map(f=>`\n\nФайл: ${f.name}\n${f.text}`).join('');
        await request({ type: 'follow_up', message:queued, images:attachments.filter(f=>f.type==='image').map(({data,mimeType})=>({type:'image',data,mimeType})) }, run.id);
        setAttachments(old=>old.filter(f=>!attachments.includes(f)));
        setDraft(old=>old.trim()===message?'':old);
        setNotice('Добавлено в очередь');
      }
    } catch (problem) { setError(problem.message); } finally { run.delivering=false; runChanged(); }
  };

  useEffect(() => {
    const enter = event => { if (event.dataTransfer?.types?.includes('Files')) setDragging(true); };
    const leave = event => { if (!event.relatedTarget) setDragging(false); };
    const drop = () => setDragging(false);
    window.addEventListener('dragenter', enter);
    window.addEventListener('dragleave', leave);
    window.addEventListener('drop', drop);
    return () => {
      window.removeEventListener('dragenter', enter);
      window.removeEventListener('dragleave', leave);
      window.removeEventListener('drop', drop);
    };
  }, []);

  // URL — источник маршрута: назад/вперёд и прямые переходы /c/<id> и /c/new.
  // ⌘J / Ctrl+J открывает и закрывает терминал, как в эталоне.
  useEffect(() => {
    const onKey = event => {
      if (!(event.metaKey || event.ctrlKey) || String(event.key).toLowerCase() !== 'j') return;
      event.preventDefault();
      toggleTerminal();
    };
    window.addEventListener('keydown', onKey);
    const newChat = event => {
      if (!(event.metaKey || event.ctrlKey) || !event.shiftKey || String(event.key).toLowerCase() !== 'o') return;
      event.preventDefault();
      open(''); window.history.pushState(null, '', '/c/new');
    };
    window.addEventListener('keydown', newChat);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keydown', newChat);
    };
  }, [open, toggleTerminal]);

  useEffect(() => {
    const sync = () => open(idFromPath());
    window.addEventListener('popstate', sync);
    return () => window.removeEventListener('popstate', sync);
  }, [open]);

  const quoteToChat = ({ quote, sessionId }) => {
    if (sessionId !== routeRef.current) return;
    const block = quote.split(/\r?\n/).map(line => `> ${line}`).join('\n');
    setDraft(text => `${text}${text && !text.endsWith('\n\n') ? (text.endsWith('\n') ? '\n' : '\n\n') : ''}${block}\n\n`);
    requestAnimationFrame(() => {
      if (sessionId !== routeRef.current) return;
      const input = document.getElementById('prompt-textarea');
      if (!input) return;
      input.focus({ preventScroll: true });
      input.setSelectionRange(input.value.length, input.value.length);
      input.scrollTop = input.scrollHeight;
    });
  };

  const branch = async entryId => {
    try {
      const result = await request({ type: 'fork', entryId }, current);
      const id = result?.state?.sessionId;
      if (id && !result.cancelled) { await open(id); window.history.pushState(null, '', `/c/${id}`); void refresh(); }
    } catch (problem) { setError(problem.message); }
  };

  const forkAnswer = async entryId => {
    const source = current;
    try {
      const result = await request({ type: 'fork_answer', entryId }, source);
      if (result?.conversationId && routeRef.current === source) {
        const destination = result.conversationId;
        open(destination);
        window.history.pushState(null, '', `/c/${destination}`);
      }
      void refresh();
    } catch (problem) { if (routeRef.current === source) setError(problem.message); }
  };

  const pickForConversation = async (field, value, command) => {
    const revision = ++pickerRevision.current[field];
    const stillCurrent = () => routeRef.current === current && revision === pickerRevision.current[field];
    try {
      await request(command, current);
      if (revision === pickerRevision.current[field]) rememberPicker(current, { [field]: value });
    } catch (problem) {
      if (stillCurrent()) setError(problem.message.replace(/^Error invoking remote method '[^']+': Error: /, ''));
    }
  };

  const chooseWorkspace = async folder => {
    try {
      const next = folder ? await window.piDesktop?.setWorkspace?.(folder) : await window.piDesktop?.chooseWorkspace?.();
      if (typeof next !== 'string' || !next) return null;
      ++workspaceRevision.current;
      setWorkspace(next);
      setError('');
      if (routeRef.current && next !== workspace) setNotice(`Новые диалоги будут открываться в ${next}`);
      return next;
    } catch (problem) {
      setError(problem.message);
      return null;
    }
  };

  const importSession = async () => {
    try {
      const result = await window.piDesktop?.importSession?.();
      if (result?.imported) setNotice('Диалог импортирован.');
    } catch (problem) { setError(problem.message); }
    await refresh();
  };

  const filePicker = useRef(null);
  const addFiles = async browserFiles => {
    if (!browserFiles && !window.piDesktop?.chooseFiles) {
      filePicker.current?.click();
      return;
    }
    const target = routeRef.current;
    try {
      const picked = browserFiles ? await browserAttachments(browserFiles) : await window.piDesktop.chooseFiles();
      if (!picked?.length || routeRef.current !== target) return;
      setAttachments(current => [...current, ...picked.map(file => ({
      id: globalThis.crypto?.randomUUID?.() || String(Math.random()),
      type: file.type === 'image' ? 'image' : 'text',
      name: file.name || (file.type === 'image' ? 'Скриншот.png' : 'файл.txt'),
      ...(file.type === 'image' ? { data: file.data, mimeType: file.mimeType || 'image/png' } : { text: file.text || '' }),
      }))].slice(0, 8));
    } catch (problem) { if (routeRef.current === target) setError(problem.message); }
  };

  const addImage = async () => {
    const target = routeRef.current;
    try {
      let image;
      if (window.piDesktop?.clipboardImage) image = await window.piDesktop.clipboardImage();
      else {
        const items = await navigator.clipboard?.read?.() || [];
        const item = items.find(row => row.types.includes('image/png'));
        if (item) [image] = await browserAttachments([new File([await item.getType('image/png')], 'Скриншот.png', {type:'image/png'})]);
      }
      if (!image || routeRef.current !== target) return;
      setAttachments(current => [...current, {
        id: crypto.randomUUID(), type: 'image', name: 'Скриншот.png', data: image.data, mimeType: image.mimeType || 'image/png',
      }].slice(0, 8));
    } catch { if (routeRef.current === target) setError('Не удалось прочитать буфер обмена. Вставьте снимок через ⌘V.'); }
  };

  const pasteImages = async files => {
    try {
      const images = await Promise.all(files.slice(0, 8).map(async file => {
        if (file.size > 10 * 1024 * 1024) throw new Error('Изображение из буфера больше 10 МБ');
        const bytes = new Uint8Array(await file.arrayBuffer());
        return { id: crypto.randomUUID(), type: 'image', name: file.name || 'Скриншот', mimeType: file.type, data: bytes.toBase64() };
      }));
      setAttachments(current => [...current, ...images].slice(0, 8));
    } catch (problem) { setError(problem.message); }
  };

  const groups = useMemo(() => {
    const out = [];
    for (const row of rows) {
      const isUser = row.isCreatedByUser;
      const last = out[out.length - 1];
      const day = dayTitle(row.createdAt);
      if (isUser || !last) {
        out.push({ day, rows: [row], separator: out.length === 0 || out[out.length - 1].day !== day });
      } else {
        last.rows.push(row);
      }
    }
    return out;
  }, [rows]);

  const title = (currentSession?.title || '').split('\n')[0] || 'Новый диалог';

  useEffect(() => {
    document.title = localStorage.getItem('pi-displayTitle') !== 'false' ? title : 'Egorov AI';
  }, [title, preferenceVersion]);

  const status = activeRun?.recovering ? 'Восстанавливаю ответ…' : busy ? 'Pi отвечает' : '';

  const landing = !showThread;
  const composerBlock = (
    <>
      {current && overview.needsInput?.includes(current) && (
        <div className="pi-inline-confirmation" role="region" aria-label="Pi ждёт решения">
          <InputPrompt key={overview.inputRequests?.[current] || current} session={current} onDone={() => window.dispatchEvent(new Event('pi-run-changed'))} />
        </div>
      )}
                      <Composer
                        draft={draft}
                        hint={hint}
                        dismissHint={dismissHint}
                        onDraft={setDraft}
                        onSend={send}
                        onStop={stop}
                        onQueue={text => void queueDuringRun(text, 'queue')}
                        onInterrupt={text => void queueDuringRun(text, 'interrupt')}
                        busy={busy}
                        queue={activeRun?.queue}
                        canSubmitDuringRun={!!activeRun?.id && !activeRun.delivering}
                        model={model}
                        modelOptions={modelOptions}
                        modelLabel={selectedModelLabel}
                        level={level}
                        levelOptions={levelOptions}
                        attachments={attachments}
                        onRemoveAttachment={id => setAttachments(current => current.filter(file => file.id !== id))}
                        onAddFiles={() => void addFiles()}
                        onAddImage={() => void addImage()}
                        onPasteImages={pasteImages}
                        commandPanel={commandPanel}
                        workspace={current ? currentSession?.cwd : workspace}
                        sessionId={current}
                        status={status}
                        metrics={metrics}
                        onPickModel={value => {
                          const [provider, ...rest] = String(value).split('/');
                          return pickForConversation('model', value, { type: 'set_model', provider, modelId: rest.join('/') });
                        }}
                        onPickLevel={value => pickForConversation('level', value, { type: 'set_thinking_level', level: value })}
    />
    </>
  );

  const petMode=usePetMode(), petEnabled=petMode!=='off', petShortcut=localStorage.getItem('pi:pet:shortcut')==='true';
  const [nativeShortcutError,setNativeShortcutError]=useState(''),[petDesktop,setPetDesktop]=useState(false);
  useEffect(()=>{const api=window.piDesktop;return api?.onPetLocation?.(desktop=>setPetDesktop(desktop===true));},[]);
  useEffect(()=>{const api=window.piDesktop;if(!api?.configurePet)return;let alive=true;
    api.configurePet(petEnabled,petEnabled&&petShortcut,petCharacter,petMode==='calm').then(result=>{if(alive){setNativeShortcutError(result.shortcutOk?'':'Сочетание занято другой программой');setPetDesktop(result.desktop===true);}}).catch(e=>{if(alive)setError('Не удалось переключить Пинга: '+String(e));});
    return()=>{alive=false;};
  },[petEnabled,petShortcut,petCharacter,petMode]);
  const streaming=new Set([...overview.runningIds,...Array.from(runs.current.values(),run=>run.id).filter(Boolean)]);
  const openListed=(id,message)=>{open(id);if(message)setJumpTarget({id,message});if(id!==current)window.history.pushState(null,'',`/c/${id}`);};
  return (
    <div data-saving-draft-files={savingDraftFiles||undefined} className="pi-workspace-layout flex" data-maximize={localStorage.getItem('pi-maximizeChatSpace') === 'true' ? 'true' : undefined} data-task-overlay={panelWidths.overlay || undefined} style={{ height: '100dvh', '--pt-width': `${panelWidths.right.width}px` }}>
      <input type="file" hidden multiple data-testid="attachment-picker" ref={filePicker} onChange={event => {
        const files = Array.from(event.currentTarget.files || []);
        event.currentTarget.value = '';
        void addFiles(files);
      }} />
      <div className="relative z-0 flex h-full w-full overflow-hidden" style={{ '--mobile-drawer-width': '100%' }}>
        <Sidebar
          mascot={mascot}
          sessions={sessions}
          historyStatus={historyStatus}
          current={current}
          workspace={workspace}
          query={query}
          onQuery={setQuery}
          range={range}
          onRange={setRange}
          collapsed={collapsed}
          resize={panelWidths.left}
          streaming={streaming}
          onCollapse={toggleSidebar}
          onOpen={openListed}
          onDelete={async id => {
            try { await deleteSession(id); forgetDraft(id); forgetPicker(id); setSessions(old => old.filter(row => row.id !== id)); if(routeRef.current===id){open('');window.history.replaceState(null,'','/c/new');} }
            catch (problem) { setError(problem.message); }
          }}
          onRefresh={() => void refresh()}
          onNew={() => { open(''); window.history.pushState(null, '', '/c/new'); }}
          onWorkspace={chooseWorkspace}
          terminalOpen={commandPanel.open}
          terminalBusy={commandPanel.busy}
          onTerminal={toggleTerminal}
          onImport={() => void importSession()}
          profile={profile}
          onProfile={() => setSettingsOpen(true)}
        />

        {petEnabled && <DeskPet desktop={petDesktop} onSettings={openPingSettings} nativeShortcutError={nativeShortcutError} onShot={(text,target,file)=>send(text,target,file)} onRefresh={()=>void refresh()} characterId={petCharacter} streaming={streaming} overview={overview} mode={petMode} current={current} sessions={sessions} onOpen={openListed} />}
        <div data-testid="app-pane" tabIndex={-1} className="relative isolate flex h-full max-w-full flex-1 flex-col overflow-hidden focus:outline-hidden">
          <Titlebar
            title={title}
            workspace={chatWorkspace}
            quota={spend}
            info={quotaInfo}
            running={busy}
            showSidebar={collapsed ? toggleSidebar : undefined}
            onStop={stop}
            onTasks={() => setTasksOpen(value => !value)}
            onMenu={() => setMenuOpen(value => !value)}
            onFleet={window.piDesktop?.supportsFleet ? () => setFleetOpen(value => !value) : undefined}
            onRename={async name => {
              try {
                await request({ type: 'set_session_name', name }, current);
                setSessions(rows => rows.map(row => row.id === current ? { ...row, title: name } : row));
              } catch (problem) { setError(problem.message); }
            }}
          />

          {fleetOpen && <FleetPanel key={current || 'new'} sessionId={current || 'new'} modelOptions={modelOptions} workspace={chatWorkspace} close={() => setFleetOpen(false)} />}
          <div className="contents">
            <div className="bg-surface-canvas relative flex h-full w-full grow overflow-hidden">
              <div className="relative min-w-0 flex-1">
                <main className="flex h-full flex-col overflow-y-auto" role="main">
                  <div className="relative flex h-full w-full flex-col">
                    <div className="flex h-full w-full flex-col">
                      <h1 className="sr-only">{title}</h1>
                      <section aria-label="Управление Pi" className="pi-compact-header" data-docked="true">
                        <div className="pi-header-line" />
                        {menuOpen && (
                          <SessionMenu
                            sessionId={current}
                            sessionName={title}
                            onOpenSettings={() => { setMenuOpen(false); setSettingsOpen(true); }}
                            onOpenMcp={() => { setMenuOpen(false); setSettingsTab('connections'); setSettingsOpen(true); }}
                            onOpenPetSettings={openPingSettings}
                            onTerminal={() => { setMenuOpen(false); toggleTerminal(); }}
                            onNotice={message=>{setError(''); setNotice(message);}}
                            onError={message=>{setNotice(''); setError(message);}}
                            onCommand={text=>{setDraft(text);setMenuOpen(false);document.querySelector('#prompt-textarea')?.focus();}}
                            onRename={name=>setSessions(list=>list.map(row=>row.id===current?{...row,title:name}:row))}
                            onFork={async (id, text) => {
                              if (text) setDraft(text);
                              await open(id);
                              window.history.pushState(null, '', `/c/${id}`);
                              setMenuOpen(false);
                            }}
                          />
                        )}
                      </section>
                      {error && <p role="alert" className="px-6 py-2 text-sm text-text-destructive">{error}</p>}
                      {fileWarning && <p role="status" className="px-6 py-1 text-xs text-text-secondary">{fileWarning}</p>}
                      {notice && <p role="status" className="px-6 py-1 text-xs text-text-secondary">{notice}</p>}
                      <div data-pi-chat="" className="flex h-full flex-col overflow-y-auto">
                        {landing ? (
                          <div className={`flex flex-col relative scrollbar-gutter-spacer flex-1 items-center justify-end ${localStorage.getItem('pi-centerFormOnLanding') !== 'false' ? 'sm:justify-center' : ''}`} style={{ paddingLeft: 4 }}>
                            <div className="bg-surface-canvas relative z-10 w-full scrollbar-gutter-spacer">
                              <div className="pi-landing-brand"><Wordmark mascot={mascot} size={72} /></div>
                              {composerBlock}
                            </div>
                          </div>
                        ) : (
                          <>
                        <div className="relative flex-1 overflow-hidden overflow-y-auto">
                          <div className="relative h-full">
                            <div className="scrollbar-gutter-stable overflow-y-auto" data-chat-scroll="" ref={scroller} onScroll={onScroll} style={{ height: '100%', width: '100%', overflowAnchor: 'none' }}>
                              <div className="flex flex-col pi-thread-content py-4">
                                {loadingHistory && !rows.length && <p role="status" className="text-text-secondary py-3 text-center text-sm">Загружаю диалог…</p>}
                                {page.hasMore && <button type="button" className="pi-run-action mx-auto mb-3" onClick={() => void earlier()}>Загрузить предыдущие сообщения</button>}
                                <div data-conversation-id={current}>
                                  {groups.map((group, index) => (
                                    <section
                                      key={group.rows[0]?.messageId || index}
                                      className="pi-turn"
                                      data-live={busy && index === groups.length - 1 ? 'true' : undefined}
                                      data-grouped-answer={busy && index === groups.length - 1 ? 'true' : undefined}
                                    >
                                      {group.separator && <div className="pi-day">{group.day}</div>}
                                      {visibleRows(group.rows).filter(row => row.isCreatedByUser).map((row, rowIndex) => (
                                        <UserMessage
                                          key={row.messageId}
                                          row={row}
                                          index={rowIndex + 1}
                                          number={messageNumbers.get(row.messageId)}
                                          stamp={clock(row.createdAt)}
                                          html={blocks(row.text)}
                                          images={imagesOf(row)}
                                          profile={profile}
                                          onBranch={branch}
                                        />
                                      ))}
                                      {(!busy || index !== groups.length - 1) && <ActivityBlock steps={mergeActivity(group.rows)} mascot={mascot} />}
                                      {visibleRows(group.rows).filter(row => !row.isCreatedByUser).map((row, rowIndex) => (
                                        <AssistantText
                                          key={row.messageId}
                                          row={row}
                                          number={messageNumbers.get(row.messageId)}
                                          html={blocks(row.text)}
                                          mascot={mascot}
                                          continuation={rowIndex > 0}
                                          onPrepareCommand={row.pi?.kind === 'assistant' ? commandPanel.prepare : undefined}
                                          onFork={row.pi?.kind === 'assistant' ? forkAnswer : undefined}
                                          forkAvailable={answerForkAvailable}
                                        />
                                      ))}
                                      {busy && index === groups.length - 1 && (
                                        <>
                                          <Author state="responding" label="отвечает" mascot={mascot} />
                                          <Activity live heading="Работаю над ответом" current={liveLine(liveSteps)} startedAt={activeRun.startedAt} steps={liveSteps} mascot={mascot} />
                                          <AssistantMessage
                                            row={{ messageId: 'live', text: live, createdAt: new Date().toISOString() }}
                                            index={group.rows.length}
                                            stamp=""
                                            html={blocks(live)}
                                            mascot={mascot}
                                            streaming
                                          />
                                        </>
                                      )}
                                    </section>
                                  ))}
                                </div>
                                <div id="messages-end" className="group h-0 w-full shrink-0" />
                              </div>
                            </div>
                          </div>
                        </div>
{composerBlock}
                          </>
                        )}
                      </div>
                    </div>
                  </div>
                </main>
              </div>
            </div>
          </div>
        </div>

        <QuoteCapture sessionId={current} sessionName={title} onQuote={quoteToChat} onCapture={source=>{setCapture(source);setTasksOpen(true);}} />
        {tasksOpen && (
          <TaskPanel revision={overview.todoRevision} capture={capture} clearCapture={()=>setCapture(null)}
            sessionId={current}
            sessionName={title}
            workspace={workspace}
            working={busy}
            resize={panelWidths.right}
            onClose={() => {setTasksOpen(false);setCapture(null);}}
            onAsk={text => { if(draft.trim()||attachments.length){setError('Сначала отправьте или очистите черновик чата.');return false;} return send(text); }}
            onJump={(id,message) => { open(id);setJumpTarget({id,message});if(id!==current)window.history.pushState(null, '', `/c/${id}`); }}
          />
        )}
      </div>

      {settingsOpen && <SettingsDialog key={settingsTab} initialTab={settingsTab} petDesktop={petDesktop} petCharacter={petCharacter} onPetCharacter={pickPet} nativeShortcutError={nativeShortcutError} sessionId={current} mascot={mascot} onMascot={pickMascot}
        profile={profile} onProfileName={updateProfileName} onProfileAvatar={updateProfileAvatar}
        onClose={() => { setSettingsOpen(false); setSettingsTab('profile'); }} onCredentialsChanged={() => { setCredentialsRevision(n => n + 1); void refresh(); }}
        onCommand={text=>{setDraft(old=>old.startsWith(text)?old:`${text}${old}`);}} />}
      <DropOverlay active={dragging} />
    </div>
  );
}
