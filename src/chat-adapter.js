const http = require('node:http');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const crypto = require('node:crypto');
const { liveActivity } = require('./pi-activity');
const {encodeLive} = require('./live-wire');
const {createPetProgress} = require('./pet-progress');
const { createRunIdentity } = require('./run-identity');
const { forkSavedAnswer } = require('./answer-fork');
const { listSessionSummaries, collectSessionFiles, readSessionSummary, deleteSessionFile } = require('./session-catalog');
const { readSession, sessionMessages, sessionMessagePage, sessionPickerSettings, sessionTitle, liveText, buildChatFinal } = require('./session-transcript');

function json(res, status, body) {
  if (res.writableEnded) return;
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
  res.end(JSON.stringify(body));
}
function sse(res, payload) {
  const receipt = res.piReceipt;
  if (receipt) {
    receipt.sessionId = payload.piSessionId || payload.conversation?.conversationId || receipt.sessionId;
    if (payload.piAccepted) receipt.accepted = true;
    if (payload.final) {
      receipt.finished = Date.now(); receipt.status = payload.terminalStatus;
      receipt.accepted ||= !payload.earlyAbort;
      receipt.notice = payload.piNotice || payload.error?.message;
    }
  }
  if (res.piHistoryLimit === 40 && Array.isArray(payload.runMessages)) {
    const runMessages = payload.runMessages.slice(-40);
    const hasMore = runMessages.length < payload.runMessages.length;
    payload = { ...payload, runMessages, piHistoryPage: { hasMore, nextCursor: hasMore ? runMessages[0].messageId : null } };
  }
  if (payload.final) res.releasePiWriter?.();
  if (res.writableEnded || res.destroyed) return;
  if (res.piCompact && payload.message && payload.pi) {
    const current=payload;
    payload=encodeLive(res.piPrevious,current);
    res.piPrevious=current;
  }
  res.write(`data: ${JSON.stringify(payload)}\n\n`);
}
async function readBody(req) {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 24 * 1024 * 1024) throw new Error('Слишком большой запрос (максимум 24 МБ)');
    chunks.push(chunk);
  }
  return size ? JSON.parse(Buffer.concat(chunks).toString('utf8')) : {};
}
const readCommands = new Set(['get_state', 'get_available_models', 'get_available_thinking_levels', 'get_commands', 'get_session_stats', 'get_entries', 'get_tree', 'get_messages', 'get_fork_messages', 'get_last_assistant_text']);
const mutationCommands = new Set(['set_model', 'cycle_model', 'set_thinking_level', 'cycle_thinking_level', 'set_steering_mode', 'set_follow_up_mode', 'set_auto_compaction', 'set_auto_retry', 'compact', 'set_session_name', 'clone', 'fork', 'export_html', 'bash']);
const runningCommands = new Set(['abort', 'abort_retry', 'abort_bash', 'clear_queue', 'steer', 'follow_up']);
const sessionTarget = id => id || 'new';
// agent_settled signals quiescence, not provider success. A successful retry supersedes an earlier error.
function observeAssistantEnd(run,record){if(record.type!=='message_end'||record.message?.role!=='assistant')return;const m=record.message;run.failed=m.stopReason==='error'?(m.errorMessage||'Провайдер не завершил ответ'):undefined;run.aborted=m.stopReason==='aborted';}
function settleRun(run,record,finish){const aborted=!!(record.aborted||run.aborted);return finish(aborted?undefined:run.failed,aborted);}
const pickerCommands = new Set(['set_model', 'set_thinking_level']);

function createChatAdapter({ staticRoot, sessionsRoot, getWorkspace, startPi, writeRpc, requestRpc, subscribeRpc, openSecond, openSession, onRemember, getJobs, connections, getJobModels, getQuota, logger, petFile, petWorkspace, shellBridge, acquireWriter }) {
  const pet = createPetProgress(petFile), signals=require('./pet-signals').petSignals();
  const log = typeof logger === 'function' ? logger : () => {};
  let server;
  let currentPath;
  let state;
  let selectedId;
  let primaryCwd;
  let primaryStamp;
  const writerRuns = new Set();
  const fileStamp = file => {
    if (!file) return null;
    try {
      const info = fs.statSync(file, { throwIfNoEntry: false });
      return info ? `${info.ino}:${info.size}:${info.mtimeMs}:${info.ctimeMs}` : null;
    } catch { return null; }
  };
  function stamp(id) {
    if (state?.sessionId === id) primaryStamp = fileStamp(currentPath);
  }
  function claimRun(res, id) {
    if (!acquireWriter || res.releasePiWriter) return;
    const release = acquireWriter(id);
    writerRuns.add(id);
    let released = false;
    res.releasePiWriter = () => {
      if (released) return;
      released = true;
      writerRuns.delete(id);
      try { stamp(id); release(); } catch { log('session_lease_release_failed'); }
    };
  }
  async function withWriter(id, fn) {
    if (!acquireWriter || writerRuns.has(id)) return fn();
    const release = acquireWriter(id);
    try { const result = await fn(); stamp(id); return result; } finally { release(); }
  }
  let liveHeader;
  let draftDefaults;
  let busy = false;
  let activeStream;
  let primaryRun;
  const lanes = new Map();
  const deleting = new Set();
  const primaryOwns = id => id === state?.sessionId || id === selectedId;
  const secondaryOwns = id => lanes.has(id) || (secondBusy && secondSessionId === id);
  // An idle chat need not own a Pi process yet. Hold its picker choices until
  // its own process is available; never send these mutations to another writer.
  const nextChoices = new Map();
  function detachedPicker(id) {
    return !!(busy || activeStream) && !deleting.has(id) && !primaryOwns(id) && !secondaryOwns(id);
  }
  function deferChoice(id, command) {
    const prev = nextChoices.get(id) || {};
    if (command.type === 'set_model') {
      if (!command.provider || !command.modelId) throw new Error('Не выбрана модель');
      nextChoices.set(id, {...prev,model:{provider:command.provider,id:command.modelId}});
    } else {
      if (!['off','minimal','low','medium','high','xhigh'].includes(command.level)) throw new Error('Неизвестный уровень рассуждений');
      nextChoices.set(id, {...prev,level:command.level});
    }
    return { deferred:true, state:previewChoices(id,{sessionId:id}) };
  }
  function previewChoices(id, snapshot) {
    const choice = nextChoices.get(id);
    return { ...snapshot, ...(choice?.model && { model: choice.model }), ...(choice?.level && { thinkingLevel: choice.level }) };
  }
  function consumeDraftChoice(choice) {
    if (choice && nextChoices.get('new') === choice) nextChoices.delete('new');
  }
  async function applyChoices(id, rpc, keepDraft = false) {
    const choice = nextChoices.get(id);
    if (!choice) return;
    if (choice.model) await rpc({type:'set_model', provider:choice.model.provider, modelId:choice.model.id});
    if (choice.level) await rpc({type:'set_thinking_level', level:choice.level});
    if (!keepDraft && nextChoices.get(id) === choice) nextChoices.delete(id);
  }
  // Opaque delivery IDs correlate a disconnected POST with exactly one run, even
  // before a fresh session has an ID. No transcript or attachment is retained.
  const deliveries = new Map();
  const runIdentities = new WeakMap();
  const feed = (identity,id,data) => { if(identity) void pet.record(id,identity.freshEntries(data)).catch(()=>log('pet_progress_unavailable',{})); };
  function updateRunQueue(run, record) {
    if (record.type !== 'queue_update') return false;
    const messages = value => Array.isArray(value) ? value.filter(text => typeof text === 'string') : [];
    run.queue = { steering: messages(record.steering), followUp: messages(record.followUp) };
    return true;
  }
  // queue_update can also mean clear_queue. Only a user message emitted by Pi
  // starts a new visible turn. Read after persistence, using entry IDs, not text.
  function observeUserTurn(run, record, rpc, reset, publish, settled) {
    if (record.type !== 'message_end' || record.message?.role !== 'user') return;
    const turn = run.turn = (run.turn || 0) + 1;
    if (turn === 1) return;
    reset();
    void (async () => {
      for (const delay of [0, 30, 120, 450, 1000]) {
        if (delay) await new Promise(resolve => setTimeout(resolve, delay));
        else await Promise.resolve();
        if (settled() || run.turn !== turn) return;
        const data = await rpc({ type: 'get_entries' });
        if (settled() || run.turn !== turn) return;
        const id = runIdentities.get(run)?.userAt(data, turn);
        if (!id) continue;
        run.turnUserId = id;
        publish(sessionMessagePage(data.entries, run.sessionId, id, null, 40));
        return;
      }
    })().catch(() => { /* Recovery and final history use canonical entries independently. */ });
  }
  const pendingAcknowledgements = new WeakSet();
  function resolveRunUser(run, data) {
    run.userId ||= runIdentities.get(run)?.resolve(data) || null;
    return run.userId;
  }
  function acknowledgeRun(run, rpc, publish, isSettled) {
    if (run.userId || pendingAcknowledgements.has(run)) return;
    pendingAcknowledgements.add(run);
    // message_end precedes persistence inside Pi. Defer the read beyond this
    // event dispatch; never treat opening SSE or a prompt response as durable.
    void Promise.resolve().then(() => rpc({ type: 'get_entries' })).then(data => {
      if (!isSettled() && resolveRunUser(run, data)) publish();
    }).catch(() => { /* A later snapshot retries canonical reconciliation. */ })
      .finally(() => pendingAcknowledgements.delete(run));
  }
  // Both the primary and independent lanes must deliver identical user/queue semantics.
  function consumeRunEvent(run, record, rpc, reset, publish, settled) {
    if (updateRunQueue(run,record)) { publish(); return true; }
    observeUserTurn(run,record,rpc,reset,publish,settled);
    if ((record.type==='message_end' && record.message?.role==='user') ||
        (record.type==='entry_appended' && record.entry?.message?.role==='user')) {
      acknowledgeRun(run,rpc,publish,settled);
    }
    return false;
  }
  let secondBusy = false;
  let secondSessionId;
  let activation = Promise.resolve();
  const unsubscribeState = subscribeRpc(record => {
    if (record.type === 'response' && record.command === 'get_state' && record.success) {
      state = record.data;
      currentPath = state.sessionFile;
    } else if (record.type === 'runtime_error') {
      state = undefined;
      liveHeader = undefined;
      busy = false;
    }
  });

  async function liveSession(id) {
    const before = state;
    if (!before || before.sessionId !== id) return null;
    const data = await requestRpc({ type: 'get_entries' });
    const after = await requestRpc({ type: 'get_state' });
    // A switch/fork can happen while the read is in flight. Never label another
    // runtime's entries as the requested conversation.
    if (!state || after.sessionId !== id || state.sessionId !== id || before.sessionFile !== after.sessionFile) return null;
    if (liveHeader?.id !== id) liveHeader = { type: 'session', version: 3, id, cwd: primaryCwd || getWorkspace(), timestamp: new Date().toISOString() };
    const entries = data.entries || [];
    const messages = sessionMessages(entries, id, data.leafId);
    return { path: before.sessionFile, header: liveHeader, entries, messages, title: after.sessionName || sessionTitle(entries, messages) };
  }

  // Only file locations are cached, never history or permissions. Re-read the
  // requested file and validate its header; deletion/replacement stays visible.
  const sessionPaths = new Map();
  async function readKnownSession(id, file) {
    if (!file) return null;
    try {
      const version = await fileVersion(file);
      const session = await readSession(file, {project:false});
      if (session.header.id !== id) return null;
      sessionPaths.delete(id); sessionPaths.set(id, file);
      if (sessionPaths.size > 256) sessionPaths.delete(sessionPaths.keys().next().value);
      return {path:file, ...session, fileVersion:version};
    } catch { sessionPaths.delete(id); return null; }
  }
  async function findSession(id, includeLive = false) {
    const slot = lanes.get(id);
    if (includeLive && slot?.state) {
      const data = await slot.request({ type: 'get_entries' });
      return { path: slot.state.sessionFile, header: { id, cwd: slot.cwd, timestamp: slot.run.startedAt }, entries: data.entries || [], messages: sessionMessages(data.entries || [], id, data.leafId), title: slot.state.sessionName || sessionTitle(data.entries || []) };
    }
    const known = sessionPaths.get(id) || (state?.sessionId === id ? currentPath : null);
    const cached = await readKnownSession(id, known);
    if (cached) return cached;
    // Forking before the first user message creates a valid in-memory session;
    // Pi intentionally postpones its JSONL until there is conversation content.
    if (includeLive && state?.sessionId === id) return liveSession(id);
    const files = await collectSessionFiles(sessionsRoot);
    // Canonical Pi filenames carry the session ID. Imported/custom filenames
    // retain the summary fallback; don't parse every other chat first.
    const candidates = files.filter(file => path.basename(file).endsWith(`_${id}.jsonl`) || path.basename(file) === `${id}.jsonl`);
    for (const file of candidates) {
      const found = await readKnownSession(id, file);
      if (found) return found;
    }
    for (const file of files) {
      if (candidates.includes(file)) continue;
      const summary = await readSessionSummary(file);
      if (summary?.sessionId === id) return readKnownSession(id, file);
    }
    return null;
  }
  const tailPages = new Map();
  const fileVersion = async file => { const s=await fsp.stat(file);return `${s.ino}:${s.size}:${s.mtimeMs}:${s.ctimeMs}`; };
  async function historyPage(id, before) {
    const slot=lanes.get(id);
    if (slot || state?.sessionId===id) {
      if(slot){await slot.ready;if(slot.startError)throw slot.startError;}
      const data=await (slot?.request || requestRpc)({type:'get_entries'});
      return sessionMessagePage(data.entries||[],id,data.leafId,before);
    }
    const known=sessionPaths.get(id);
    if (!before && known && tailPages.has(id)) {
      const cached=tailPages.get(id);
      try { if(cached.file===known && cached.version===await fileVersion(known)) {
        tailPages.delete(id);tailPages.set(id,cached);return cached.page;
      } } catch { /* Deleted/changed file is not a valid cached transcript. */ }
      tailPages.delete(id);
    }
    const found=await findSession(id);
    if(!found)return null;
    const page=sessionMessagePage(found.entries,id,found.leafId,before);
    // Only tail pages, never whole JSONLs/old pages; at most 32MB.
    if(!before && Buffer.byteLength(JSON.stringify(page))<=2*1024*1024) {
      tailPages.set(id,{file:found.path,version:found.fileVersion,page});
      while(tailPages.size>16)tailPages.delete(tailPages.keys().next().value);
    }
    return page;
  }
  function conversation(session) {
    return {
      conversationId: session.header.id, conversationSignature: session.header.id,
      title: session.title, user: 'local', endpoint: 'agents', model: 'pi',
      createdAt: session.header.timestamp, updatedAt: session.entries.at(-1)?.timestamp || session.header.timestamp,
      isArchived: false, isPin: false,
    };
  }
  async function allConversations(days) {
    return (await listSessionSummaries(sessionsRoot, { days })).map(row => ({
      conversationId: row.sessionId, conversationSignature: row.sessionId, title: row.name, cwd: row.cwd,
      user: 'local', endpoint: 'agents', model: 'pi', createdAt: new Date(row.createdAt).toISOString(),
      updatedAt: new Date(row.updatedAt).toISOString(), lastMessage: row.preview, lastAnswer: row.lastAnswer, isArchived: false, isPin: false,
    }));
  }

  async function startPrimary(cwd, sessionPath) {
    const started = await startPi(sessionPath, cwd);
    primaryCwd = cwd;
    return started;
  }

  const peerMessage='Pi отвечает в этом диалоге в Electron. История доступна для чтения; дождитесь окончания ответа.';
  async function peerState(id){const found=await findSession(id);return {sessionId:id,sessionName:found?.title,...sessionPickerSettings(found?.entries||[],found?.leafId),peerBusy:true};}
  async function activate(id) {
    const target = sessionTarget(id);if(await shellBridge?.peerBusy?.(target))return peerState(target);
    const operation = activation.then(async () => {
      if (deleting.has(target)) throw new Error('Диалог удаляется');
      const lane = lanes.get(target);
      if (lane) {
        await lane.ready;
        if (lane.startError) throw lane.startError;
        return { ...(await lane.request({ type: 'get_state' })), isStreaming: true };
      }
      const workspace = getWorkspace();
      const matches = (selectedId === target || state?.sessionId === target) && state && (target !== 'new' || primaryCwd === workspace);
      const changedOnDisk = matches && acquireWriter && target !== 'new' && fileStamp(currentPath) !== primaryStamp;
      if (matches && (!changedOnDisk || busy || activeStream)) return { ...state, isStreaming: !!primaryRun };
      if (busy || activeStream || secondaryOwns(target)) {
        if (target === 'new') return previewChoices(target, { sessionId: 'new', isStreaming: false, ...draftDefaults });
        const found = await findSession(target);
        if (!found) throw new Error('Диалог не найден');
        return previewChoices(target, { sessionId: target, sessionName: found.title, sessionFile: found.path, isStreaming: false, ...sessionPickerSettings(found.entries, found.leafId) });
      }
      if (target === 'new') {
        if (!state || primaryCwd !== workspace) state = await startPrimary(workspace);
        else {
          const result = await requestRpc({ type: 'new_session' });
          if (result?.cancelled) throw new Error('Создание сессии отменено расширением');
        }
      } else {
        const found = await findSession(target);
        if (!found) throw new Error('Диалог не найден');
        const cwd = found.header.cwd || workspace;
        if (!state || primaryCwd !== cwd || changedOnDisk) state = await startPrimary(cwd, found.path);
        else {
          const result = await requestRpc({ type: 'switch_session', sessionPath: found.path });
          if (result?.cancelled) throw new Error('Смена сессии отменена расширением');
        }
      }
      state = await requestRpc({ type: 'get_state' });
      if (target === 'new') draftDefaults = { model: state.model, thinkingLevel: state.thinkingLevel };
      if (nextChoices.has(target)) {
        await applyChoices(target, requestRpc, target === 'new');
        state = await requestRpc({ type: 'get_state' });
      }
      currentPath = state.sessionFile;
      if (acquireWriter) primaryStamp = fileStamp(currentPath);
      selectedId = target;
      return state;
    });
    activation = operation.catch(() => {});
    return operation;
  }

  async function deleteSession(id) {
    return withWriter(id, () => deleteSessionUnlocked(id));
  }

  async function deleteSessionUnlocked(id) {
    if (!id || id === 'new') throw new Error('Диалог не найден');
    if(await shellBridge?.peerBusy?.(id))throw Error(peerMessage);
    if (deleting.has(id)) throw new Error('Диалог уже удаляется');
    const assertIdle = () => {
      if (secondaryOwns(id) || ((busy || activeStream) && primaryOwns(id))) throw new Error('Сначала остановите Pi в этом диалоге');
    };
    assertIdle();
    // Claim just this session before reading its file. Serialize with switches
    // so the primary cannot attach to a file while it is being removed.
    deleting.add(id);
    const operation = activation.then(async () => {
      assertIdle();
      const found = await findSession(id);
      if (!found) throw new Error('Диалог не найден');
      if (primaryOwns(id) || currentPath === found.path) {
        if (busy || activeStream) throw new Error('Сначала остановите Pi в этом диалоге');
        // Detach an idle primary without restarting its process. An extension
        // veto must preserve the original file.
        const result = await requestRpc({ type: 'new_session' });
        if (result?.cancelled) throw new Error('Удаление отменено расширением');
        state = await requestRpc({ type: 'get_state' });
        currentPath = state.sessionFile;
        selectedId = 'new';
      }
      await deleteSessionFile(sessionsRoot, id);
      nextChoices.delete(id);
      sessionPaths.delete(id);
      tailPages.delete(id);
      return { deleted: true };
    }).finally(() => deleting.delete(id));
    activation = operation.catch(() => {});
    return operation;
  }

  async function renameSession(rawName, id) {
    const name = String(rawName || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 160);
    if (!name) throw new Error('Название не может быть пустым');
    const lane = lanes.get(id);
    if (lane?.request) {
      await lane.request({ type: 'set_session_name', name });
      return { state: { sessionId: lane.sessionId || id, sessionName: name } };
    }
    const onPrimary = !!state && (id === state.sessionId || id === selectedId);
    if (onPrimary) {
      if (acquireWriter && !busy && !activeStream) await activate(id);
      // Same process that is already writing the session. Do not take the busy lock:
      // clearing it here would let a second prompt start while the first is still running.
      await requestRpc({ type: 'set_session_name', name });
      state = { ...state, sessionName: name };
      return { state };
    }
    if (busy || activeStream) {
      if (!id || id === 'new') throw new Error('Сначала отправьте сообщение, потом можно назвать диалог');
      const found = await findSession(id);
      if (!found?.path) throw new Error('Диалог не найден');
      if (found.path === currentPath || found.path === state?.sessionFile) {
        await requestRpc({ type: 'set_session_name', name });
        if (state) state = { ...state, sessionName: name };
        return { state };
      }
      const leaf = [...(found.entries || [])].reverse().find(entry => entry?.id)?.id || null;
      await fsp.appendFile(found.path, `${JSON.stringify({ type: 'session_info', id: crypto.randomUUID(), parentId: leaf, timestamp: new Date().toISOString(), name })}\n`, { flag: fs.constants.O_WRONLY | fs.constants.O_APPEND });
      return { state: { sessionId: id, sessionName: name } };
    }
    await activate(id || 'new');
    await requestRpc({ type: 'set_session_name', name });
    if (state) state = { ...state, sessionName: name };
    return { state };
  }

  async function command(command, rawId) {
    const writes = mutationCommands.has(command?.type);
    return writes ? withWriter(sessionTarget(rawId), () => dispatchCommand(command, rawId)) : dispatchCommand(command, rawId);
  }

  async function dispatchCommand(command, rawId) {
    const id = sessionTarget(rawId);
    const type = command?.type;
    if(await shellBridge?.peerBusy?.(id)){if(type==='get_state')return peerState(id);if(type==='get_entries'){const s=await findSession(id);return {entries:s?.entries||[],leafId:s?.leafId};}if(readCommands.has(type))return {};throw Error(peerMessage);}
    if (deleting.has(id)) throw new Error('Диалог удаляется');
    log('desktop_command', { type, conversationId: id, textLength: typeof command?.message === 'string' ? command.message.length : 0, imageCount: Array.isArray(command?.images) ? command.images.length : 0 });
    if(type==='pet_input_detail')return signals.detail(id);
    if(type==='pet_input_answer')return signals.answer(id,command);
    if (shellBridge && (type === 'fleet_status' || type === 'fleet_control')) {
      const lane = lanes.get(id);
      if (lane) {
        await lane.ready;
        if (!lane.state || lane.state.sessionId !== id) throw Error('Диалог Fleet недоступен');
        return lane.request({ ...command, sessionId: id });
      }
      if (type === 'fleet_status' && !primaryOwns(id)) await activate(id);
      if (!primaryOwns(id) || !state?.sessionId) throw Error('Откройте нужный диалог, когда Pi освободится');
      return requestRpc({ ...command, sessionId: state.sessionId });
    }
    if (type === 'abort' || type === 'clear_queue') {
      if (typeof rawId !== 'string' || !rawId || rawId==='new' || rawId.startsWith('new:')) throw new Error('Не определён диалог для остановки');
      if (secondBusy && secondSessionId===id && openSecond?.request) return openSecond.request(command);
      if (lanes.get(id)?.run?.sessionId!==id && primaryRun?.sessionId!==id) throw new Error('Активный ответ этого диалога не найден');
    }
    if (type === 'set_session_name') return renameSession(command.name, id);
    if (type === 'fork_answer') {
      const found = await findSession(id);
      if (!found) throw new Error('Исходный диалог не найден');
      return forkSavedAnswer(sessionsRoot, found, command.entryId);
    }
    if (pickerCommands.has(type) && detachedPicker(id)) return deferChoice(id, command);
    if (!readCommands.has(type) && !mutationCommands.has(type) && !runningCommands.has(type)) throw new Error('Команда недоступна в панели Pi');
    const lane = lanes.get(id);
    if (lane) {
      await lane.ready;
      if (lane.startError) throw lane.startError;
      if (readCommands.has(type) || runningCommands.has(type)) return lane.request(command, 600000);
      throw new Error('Дождитесь окончания ответа этого диалога');
    }
    if (type === 'get_state') return activate(id);
    if (secondaryOwns(id) && !readCommands.has(type)) throw new Error('Дождитесь окончания ответа этого диалога');
    if (runningCommands.has(type)) {
      if (!primaryOwns(id)) throw new Error('Операция относится к другому диалогу');
      return requestRpc(command, 600000);
    }
    if (((busy || activeStream) && !primaryOwns(id)) || secondaryOwns(id)) {
      if (type === 'get_entries') {
        const found = await findSession(id);
        if (!found) throw new Error('Диалог не найден');
        return { entries: found.entries, leafId: found.leafId };
      }
      if (type === 'get_available_models' || type === 'get_available_thinking_levels') return requestRpc(command);
      if (readCommands.has(type)) return {};
      throw new Error('Другой диалог использует основной процесс Pi. Настройки станут доступны после его ответа; новый запрос можно отправить параллельно.');
    }
    await activate(id);
    if (deleting.has(id)) throw new Error('Диалог удаляется');
    if (pickerCommands.has(type) && detachedPicker(id)) return deferChoice(id, command);
    if (readCommands.has(type)) return requestRpc(command);
    if (busy || activeStream || !primaryOwns(id) || secondaryOwns(id)) throw new Error('Дождитесь окончания ответа Pi в этом диалоге');
    busy = true;
    try {
      const result = await requestRpc(command, 600000);
      state = await requestRpc({ type: 'get_state' });
      currentPath = state.sessionFile;
      if (id === 'new' && pickerCommands.has(type)) deferChoice(id, command);
      if (['clone', 'fork'].includes(type) && !result?.cancelled) selectedId = state.sessionId;
      return { ...result, state };
    } finally { busy = false; }
  }

  function startupConfig() {
    return {
      appTitle: 'Egorov AI', customFooter: '', allowAccountDeletion: false, helpAndFaqURL: '',
      piAnswerFork: true,
      interface: {
        landingFooter: false, mascot: false, buildInfo: false, prompts: false, bookmarks: false,
        multiConvo: false, temporaryChat: false, agents: false, mcpServers: false, modelSelect: false,
        customWelcome: 'Egorov AI работает локально на Pi', termsOfService: { modalAcceptance: false }, endpointsMenu: false,
      },
      auth: { login: false, registration: false, passwordReset: false }, allowRegistration: false, emailLogin: false,
      balance: { enabled: false }, sharedLinksEnabled: false, publicSharedLinksEnabled: false,
      search: false, fileSearch: false, webSearch: false, agents: { enabled: false }, mcp: { enabled: false },
      modelSpecs: { enforce: true, prioritize: true, list: [{ name: 'pi-local', label: 'Егоров', default: true,
        showOnLanding: true, preset: { endpoint: 'agents', model: 'pi', modelLabel: 'Егоров', chatGptLabel: 'Егоров' } }] },
    };
  }

  async function streamOnSecond(req, res, body, requestedId) {
    secondBusy = true;
    secondSessionId = requestedId;
    let found, started, identity;
    try {
      found = await findSession(requestedId);
      if (!found) { secondBusy = false; return json(res, 404, { error: 'Диалог не найден' }); }
      started = await openSecond.start(found.path, found.header.cwd);
      await applyChoices(requestedId, openSecond.request);
      identity=createRunIdentity(await openSecond.request({type:'get_entries'}));
    } catch (error) { secondBusy = false; throw error; }
    const sessionId = started?.sessionId || requestedId;
    secondSessionId = sessionId;
    const userText = body.text || body.message || body.userMessage?.text || '';
    const promptId = crypto.randomUUID();
    const responseId = body.initialResponse?.messageId || crypto.randomUUID();
    let settled = false;
    let persisted = false;
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-store', connection: 'keep-alive' });
    res.write(': connected\n\n');
    const heartbeat = setInterval(() => { if (!res.destroyed) res.write(': ping\n\n'); }, 15000);
    const finish = async (error, aborted = false) => {
      if (settled) return;
      settled = true;
      clearInterval(heartbeat);
      unsubscribe();
      let messages = null;
      let title = userText.slice(0, 100) || 'Новая сессия';
      if (persisted) {
        try {
          const data = await openSecond.request({ type: 'get_entries' });
          if(!error&&!aborted)feed(identity,sessionId,data);
          messages = sessionMessages(data.entries || [], sessionId, data.leafId ?? undefined);
          title = sessionTitle(data.entries || [], messages);
        } catch { /* The session file remains the record. */ }
      }
      const canonical = Array.isArray(messages) && messages.length ? messages : null;
      secondBusy = false;
      sse(res, buildChatFinal({
        messages: canonical, conversationId: sessionId, title, error, aborted, userText,
        persisted: !!canonical, fallbackMessages: [],
      }));
      if (!res.writableEnded) res.end();
      if (canonical) onRemember?.({ project: path.basename(found.header.cwd || getWorkspace() || ''), title, sessionId });
    };
    const outcome={};const unsubscribe = openSecond.subscribe(record => {
      observeAssistantEnd(outcome,record);
      if (record.type === 'message_end' || record.type === 'entry_appended' || record.type === 'agent_settled') persisted = true;
      if (record.type === 'agent_settled') void settleRun(outcome,record,finish);
      else if (record.type === 'runtime_error' || record.type === 'agent_error') void finish(record.error || 'Pi остановлен');
      else if (record.type === 'response' && record.id === promptId && !record.success) void finish(record.error || 'Запрос отклонён');
    });
    res.on('close', () => { /* The second agent keeps thinking after the view switches. */ });
    res.keepPiWriter = true;
    if (!openSecond.write({ id: promptId, type: 'prompt', message: userText })) await finish('Второй агент недоступен');
  }

  function rejectBusy(res, body, notice = 'Pi ещё выполняет предыдущую задачу. Новый запрос не отправлен.') {
    const frame = buildChatFinal({ conversationId: body.conversationId || 'new', userText: body.text || body.message || body.userMessage?.text || '', persisted: false });
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-store' });
    sse(res, { ...frame, piNotice: notice });
    res.end();
  }

  async function streamOnLane(req, res, body, requestedId) {
    const fresh = requestedId === 'new';
    const quick=body.piQuickChat===true;
    const draftChoice = fresh && !quick ? nextChoices.get('new') : null;
    if (!fresh && lanes.get(requestedId)?.busy) return rejectBusy(res, body);
    if (!openSession) {
      if (!fresh && openSecond && !secondBusy) return streamOnSecond(req, res, body, requestedId);
      return rejectBusy(res, body, 'Уже работают четыре диалога. Дождитесь одного из них.');
    }
    if (lanes.size >= 3) return rejectBusy(res, body, 'Уже работают четыре диалога. Дождитесь одного из них.');
    // Reserve before any await: simultaneous POSTs must not start duplicate runtimes.
    const promptId = crypto.randomUUID();
    const laneKey = fresh ? `new:${promptId}` : requestedId;
    let resolveReady;
    const slot = { busy: true, sessionId: requestedId, ready: new Promise(resolve => { resolveReady = resolve; }) };
    lanes.set(laneKey, slot);
    let found, lane;
    try {
      found = fresh ? null : await findSession(requestedId);
      if (!fresh && !found) throw new Error('Диалог не найден');
      if(quick)await fsp.mkdir(petWorkspace,{recursive:true,mode:0o700});
      lane = openSession(laneKey, found?.path, quick?petWorkspace:found?.header.cwd || getWorkspace());
    } catch (error) {
      slot.startError = error; resolveReady();
      lanes.delete(laneKey);
      return rejectBusy(res, body, error.message);
    }
    const cwd = quick?petWorkspace:found?.header.cwd || getWorkspace();
    slot.request = lane.request;
    slot.cwd = cwd;
    slot.stop = lane.stop;
    const userText = body.text || body.message || body.userMessage?.text || '';
    const responseId = body.initialResponse?.messageId || crypto.randomUUID();
    let settled = false;
    let persisted = false;
    let text = '';
    let sessionId = requestedId;
    let activity = liveActivity();
    const run = { sessionId, responseId, requestMessageId: body.userMessage?.messageId || body.messageId || crypto.randomUUID(), userText, startedAt: new Date().toISOString(), revision: 0, response: null };
    slot.run = run;
    const publish = turnPage => {
      run.revision++;
      if (run.userId) consumeDraftChoice(draftChoice);
      const pi = activity.snapshot();
      run.response = { messageId: responseId, conversationId: sessionId, parentMessageId: run.turnUserId || run.userId || run.requestMessageId, sender: 'Егоров', role: 'assistant', isCreatedByUser: false, endpoint: 'agents', model: 'pi', createdAt: run.startedAt, text, content: [{ type: 'text', text: { value: text } }], pi };
      sse(res, { message: true, text, response: text, messageId: responseId, createdAt: run.startedAt, pi, piSessionId: sessionId, piAccepted: !!run.userId, piQueue: run.queue, piTurnPage: turnPage });
    };
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-store', connection: 'keep-alive' });
    res.write(': connected\n\n');
    const finish = async (error, aborted = false) => {
      if (settled) return;
      settled = true;
      unsubscribe();
      clearInterval(heartbeat);
      let messages = null;
      let title = userText.slice(0, 100) || 'Новая сессия';
      if (persisted) {
        try {
          const data = await lane.request({ type: 'get_entries' });
          if(!error&&!aborted)feed(runIdentities.get(run),sessionId,data);
          messages = sessionMessages(data.entries || [], sessionId, data.leafId ?? undefined);
          title = sessionTitle(data.entries || [], messages);
        } catch { /* The session file remains the record. */ }
      }
      const canonical = Array.isArray(messages) && messages.length ? messages : null;
      sse(res, buildChatFinal({ messages: canonical, conversationId: sessionId, title, error, aborted, userText, persisted: !!canonical, fallbackMessages: [] }));
      if (!res.writableEnded) res.end();
      try { lane.stop?.(); } catch { /* The process already ended. */ }
      lanes.delete(laneKey);
      if (sessionId !== laneKey) lanes.delete(sessionId);
      signals.finish(sessionId,error||run.failed,aborted);
      log('lane_finish', { sessionId, laneKey, error: error || undefined, aborted, persisted, canonical: Boolean(canonical) });
      if (canonical) onRemember?.({ project: path.basename(cwd || ''), title, sessionId });
    };
    const heartbeat = setInterval(() => { if (!res.destroyed) res.write(': ping\n\n'); }, 15000);
    const unsubscribe = lane.subscribe(record => {
      signals.observe(sessionId,record,lane.write);observeAssistantEnd(run,record);
      if (consumeRunEvent(run,record,lane.request,() => {text='';activity=liveActivity();},publish,()=>settled)) return;
      activity.update(record);
      if (record.type === 'message_update' && record.assistantMessageEvent?.type === 'text_delta') text += record.assistantMessageEvent.delta || '';
      if (['message_update', 'message_end', 'tool_execution_start', 'tool_execution_end'].includes(record.type)) publish();
      if (record.type === 'message_end' || record.type === 'entry_appended' || record.type === 'agent_settled') persisted = true;
      if (record.type === 'agent_settled') void settleRun(run,record,finish);
      else if (record.type === 'runtime_error' || record.type === 'agent_error') void finish(record.error || 'Pi остановлен');
      else if (record.type === 'response' && record.id === promptId) {
        if (!record.success) void finish(record.error || 'Запрос отклонён');
        else if (record.data?.disposition === 'handled') void finish();
      }
    });
    res.on('close', () => { /* Closing the view leaves this dialog's process running. */ });
    try {
      const started = await lane.start();
      if(!quick)await applyChoices(requestedId, lane.request, fresh);
      if (settled) { slot.startError = new Error('Запуск диалога остановлен'); resolveReady(); return; }
      sessionId = started.sessionId;
      claimRun(res, sessionId);
      slot.state = started;
      runIdentities.set(run, createRunIdentity(await lane.request({ type: 'get_entries' })));
      resolveReady();
      run.sessionId = sessionId;signals.start(sessionId);
      if (sessionId !== laneKey) {
        lanes.delete(laneKey);
        slot.sessionId = sessionId;
        lanes.set(sessionId, slot);
      }
      const attachments = Array.isArray(body.piAttachments) ? body.piAttachments : [];
      const message = userText + attachments.filter(file => file.type === 'text').map(file => `\n\nФайл: ${file.name}\n${file.text}`).join('');
      const images = attachments.filter(file => file.type === 'image').map(file => ({ type: 'image', mimeType: file.mimeType, data: file.data }));
      if (Array.isArray(body.images)) images.push(...body.images);
      publish();
      res.keepPiWriter = true;
      if (!lane.write({ id: promptId, type: 'prompt', message, images })) await finish('Диалог не запустился');
    } catch (error) { slot.startError = error; resolveReady(); await finish(error.message); }
  }

  async function handleChat(req, res, body) {
    try {
      await runChat(req, res, body);
    } catch (error) {
      res.releasePiWriter?.();
      if (error.code === 'SESSION_LEASE_BUSY' && !res.headersSent) return rejectBusy(res, body, error.message);
      throw error;
    } finally {
      if (!res.keepPiWriter) res.releasePiWriter?.();
    }
  }

  async function runChat(req, res, body) {
    res.piHistoryLimit = body.piHistoryLimit;
    res.piCompact = body.piCompact === 1;
    if (body.piDeliveryId) {
      const key=body.piDeliveryId;
      if (typeof key!=='string' || !/^[\da-f-]{36}$/i.test(key)) return json(res,400,{error:'Некорректный ID отправки'});
      for(const [id,r] of deliveries) if(r.finished && (r.finished<Date.now()-3600000 || deliveries.size>=256)) deliveries.delete(id);
      if(deliveries.has(key)) return json(res,409,{error:'Эта отправка уже принята'});
      if(deliveries.size>=256) return json(res,503,{error:'Слишком много активных отправок'});
      res.piReceipt={sessionId:null,accepted:false,finished:0}; deliveries.set(key,res.piReceipt);
      res.once('finish',()=>{if(!res.piReceipt.finished && res.statusCode>=400){res.piReceipt.finished=Date.now();res.piReceipt.status='error';}});
    }
    log('chat_request', { conversationId: body.conversationId || 'new', textLength: String(body.text || body.message || body.userMessage?.text || '').length, attachmentCount: Array.isArray(body.piAttachments) ? body.piAttachments.length : 0 });
    const requestedId = sessionTarget(body.conversationId);
    if(await shellBridge?.peerBusy?.(requestedId))return rejectBusy(res,body,peerMessage);
    if (deleting.has(requestedId)) return rejectBusy(res, body, 'Диалог удаляется. Запрос не отправлен.');
    if (requestedId !== 'new') claimRun(res, requestedId);
    if(body.piQuickChat===true){if(requestedId!=='new'||!petWorkspace||!openSession)return rejectBusy(res,body,'Быстрый чат недоступен');return streamOnLane(req,res,body,'new');}
    if (secondaryOwns(requestedId)) return rejectBusy(res, body);
    const primaryBusy = busy || !!activeStream;
    const otherSession = requestedId === 'new' || (requestedId !== selectedId && requestedId !== state?.sessionId);
    if (primaryBusy && otherSession) return streamOnLane(req, res, body, requestedId);
    if (primaryBusy) return rejectBusy(res, body);
    await activate(requestedId);
    if (deleting.has(requestedId)) return rejectBusy(res, body, 'Диалог удаляется. Запрос не отправлен.');
    if (busy || activeStream || secondaryOwns(requestedId) || !primaryOwns(requestedId)) return rejectBusy(res, body);
    const sessionId = state.sessionId;
    claimRun(res, sessionId);
    activeStream = res;
    const runCwd = primaryCwd || getWorkspace();
    const draftChoice = requestedId === 'new' ? nextChoices.get('new') : null;
    selectedId = sessionId;signals.start(sessionId);
    const requestMessageId = body.userMessage?.messageId || body.messageId || crypto.randomUUID();
    const responseId = body.initialResponse?.messageId || crypto.randomUUID();
    const userText = body.text || body.message || body.userMessage?.text || '';
    const attachments = Array.isArray(body.piAttachments) ? body.piAttachments : [];
    const message = userText + attachments.filter(file => file.type === 'text').map(file => `\n\nФайл: ${file.name}\n${file.text}`).join('');
    const images = attachments.filter(file => file.type === 'image').map(file => ({ type: 'image', mimeType: file.mimeType, data: file.data }));
    if (Array.isArray(body.images)) images.push(...body.images);
    let activity = liveActivity();
    const run = { sessionId, responseId, requestMessageId, userText, userId: null, startedAt: new Date().toISOString(), revision: 0, response: null };
    primaryRun = run;
    try {
      runIdentities.set(run, createRunIdentity(await requestRpc({ type: 'get_entries' })));
    } catch (error) {
      if (activeStream === res) activeStream = null;
      if (primaryRun === run) primaryRun = null;
      throw error;
    }
    let accumulated = '';
    let currentText = '';
    let thinking = '';
    let settled = false;
    let disconnected = false;
    let aborting = false;
    let persisted = false;
    const promptId = crypto.randomUUID();
    res.writeHead(200, { 'content-type': 'text/event-stream; charset=utf-8', 'cache-control': 'no-cache, no-store', connection: 'keep-alive', 'x-accel-buffering': 'no' });
    res.write(': connected\n\n');
    const heartbeat = setInterval(() => { if (!res.destroyed) res.write(': ping\n\n'); }, 15000);
    const publish = turnPage => {
      if (run.userId) consumeDraftChoice(draftChoice);
      const live = [thinking ? `**Рассуждение**\n\n${thinking}` : '', currentText].filter(Boolean).join('\n\n');
      const text = [accumulated.trimEnd(), live].filter(Boolean).join('\n\n');
      run.revision++;
      run.response = { messageId: responseId, conversationId: sessionId, parentMessageId: run.turnUserId || run.userId || requestMessageId, sender: 'Егоров', role: 'assistant', isCreatedByUser: false, endpoint: 'agents', model: 'pi', createdAt: run.startedAt, text, content: [{ type: 'text', text: { value: text } }], pi: activity.snapshot() };
      sse(res, { message: true, text, response: text, messageId: responseId, createdAt: run.startedAt, pi: run.response.pi, piSessionId: sessionId, piAccepted: !!run.userId, piQueue: run.queue, piTurnPage: turnPage });
    };
    const finish = async (error, aborted = false) => {
      if (settled) return;
      settled = true;
      // Keep ownership while reading final history: navigation must not switch
      // this runtime underneath the final get_entries.
      clearInterval(heartbeat);
      unsubscribe();
      let messages = null;
      let title = userText.slice(0, 100) || 'Новая сессия';
      if (persisted) {
        try {
          const data = await requestRpc({ type: 'get_entries' });
          if(!error&&!aborted)feed(runIdentities.get(run),sessionId,data);
          messages = sessionMessages(data.entries || [], sessionId, data.leafId ?? undefined);
          title = sessionTitle(data.entries || [], messages);
        } catch {
          try {
            if (currentPath) {
              const session = await readSession(currentPath);
              messages = session.messages;
              title = session.title;
            }
          } catch { /* The live text below remains the fallback. */ }
        }
      }
      const live = [accumulated.trimEnd(), thinking ? `**Рассуждение**\n\n${thinking}` : '', currentText].filter(Boolean).join('\n\n');
      const fallbackText = live + (error && !live.includes(String(error)) ? `\n\nОшибка Pi: ${error}` : '');
      const pi = activity.snapshot();
      if (error && !pi.steps.some(step => step.kind === 'error' && step.error === String(error))) {
        pi.steps.push({ id: `${responseId}:error`, kind: 'error', name: 'Ошибка Pi', status: 'error', error: String(error) });
      }
      const fallbackMessages = fallbackText || pi.steps.length ? [{
        messageId: requestMessageId, conversationId: sessionId, parentMessageId: body.parentMessageId || '00000000-0000-0000-0000-000000000000',
        text: userText, isCreatedByUser: true, sender: 'User', content: [{ type: 'text', text: { value: userText } }],
      }, {
        messageId: responseId, conversationId: sessionId, parentMessageId: requestMessageId, sender: 'Егоров', isCreatedByUser: false,
        text: fallbackText, content: [{ type: 'text', text: { value: fallbackText } }], pi,
      }] : [];
      const canonical = Array.isArray(messages) && messages.length ? messages : null;
      if (activeStream === res) activeStream = null;
      if (primaryRun === run) primaryRun = null;
      signals.finish(sessionId,error||run.failed,aborted);
      log('chat_finish', { sessionId, error: error || undefined, aborted, persisted, canonical: Boolean(canonical) });
      sse(res, buildChatFinal({
        messages: canonical, conversationId: sessionId, title, error, aborted, userText,
        persisted: persisted && (!!canonical || fallbackMessages.length > 0),
        fallbackMessages: canonical ? [] : fallbackMessages,
      }));
      if (!res.writableEnded) res.end();
      if (persisted) onRemember?.({ project: path.basename(runCwd || ''), title, sessionId });
    };
    const unsubscribe = subscribeRpc(record => {
      signals.observe(sessionId,record,writeRpc);observeAssistantEnd(run,record);
      if (consumeRunEvent(run,record,requestRpc,() => {accumulated='';currentText='';thinking='';activity=liveActivity();},publish,()=>settled)) return;
      activity.update(record);
      if (['tool_execution_start', 'tool_execution_end'].includes(record.type)) publish();
      if (record.type === 'message_end' || record.type === 'entry_appended' || record.type === 'agent_settled') persisted = true;
      if (record.type === 'message_update') {
        const event = record.assistantMessageEvent || {};
        if (event.type === 'text_delta') currentText += event.delta || '';
        if (event.type === 'thinking_delta') thinking += event.delta || '';
        if (event.type === 'text_delta' || event.type === 'thinking_delta') publish();
      } else if (record.type === 'message_end' && record.message && !['user', 'system'].includes(record.message.role)) {
        const next = liveText(record.message);
        if (next) accumulated = [accumulated.trimEnd(), next].filter(Boolean).join('\n\n') + '\n\n';
        currentText = '';
        thinking = '';
        publish();
      } else if (record.type === 'agent_settled') void settleRun(run,record,finish);
      else if (record.type === 'runtime_error' || record.type === 'agent_error') void finish(record.error || 'Pi остановлен');
      else if (record.type === 'response' && record.id === promptId) {
        if (!record.success) void finish(record.error || 'Запрос отклонён');
        else if (record.data?.disposition === 'handled') void finish();
      }
    });
    res.on('close', () => {
      disconnected = true;
      // Switching chats must not stop this agent: the second slot can think at the same time.
      // The stop button still sends abort.
    });
    publish();
    // A closed SSE view only detaches the observer. The submission is already
    // admitted, so navigation must not drop the prompt between admission and
    // the RPC write.
    res.keepPiWriter = true;
    if (!writeRpc({ id: promptId, type: 'prompt', message, images })) await finish('Pi RPC недоступен');
  }

  async function handler(req, res) {
    const authority = `127.0.0.1:${server.address().port}`;
    if (req.headers.host !== authority || (req.headers.origin && req.headers.origin !== `http://${authority}`)) return json(res, 403, { error: 'Local requests only' });
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Content-Security-Policy', "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self'; worker-src 'self' blob:; media-src 'self' blob: data:; frame-src 'none'; object-src 'none'; base-uri 'self'; frame-ancestors 'none'");
    const url = new URL(req.url, `http://${authority}`);
    const pathname = url.pathname;
    try {
      if(shellBridge && pathname.startsWith('/api/')){
        if(!shellBridge.authorized(req))return json(res,403,{error:'Запрос не из окна чата'});
        if(pathname==='/api/shell/rpc' && req.method==='POST')return json(res,200,await shellBridge.request(await readBody(req)) ?? null);
      }
      if (pathname === '/health') return json(res, 200, 'OK');
      if (pathname === '/api/pi/version' && req.method === 'GET') return json(res, 200, shellBridge?.version ?? { name: 'Egorov AI', version: require('../package.json').version });
      if (pathname === '/api/pi/quota' && req.method === 'GET') {
        if (!getQuota) return json(res, 503, { error: 'Счётчик расходов недоступен' });
        return json(res, 200, await getQuota());
      }
      if (pathname === '/api/pi/job-models' && getJobModels && req.method === 'GET') return json(res, 200, { models: await getJobModels() });
      if (pathname === '/api/pi/connections' && connections) {
        if (req.method === 'GET') return json(res, 200, connections.snapshot());
        if (req.method === 'POST') return json(res, 200, connections.toggle(await readBody(req)));
        return json(res, 405, { error: 'Method not allowed' });
      }
      if (pathname === '/api/pi/jobs' && getJobs) {
        const jobs = getJobs();
        if (!jobs) return json(res, 503, { error: 'Планировщик отключён: не удалось открыть журнал automation/jobs.json. Исходный файл сохранён. Чатом можно пользоваться.' });
        if (req.method === 'GET') return json(res, 200, jobs.snapshot());
        if (req.method !== 'POST') return json(res, 405, { error: 'Method not allowed' });
        const body = await readBody(req);
        const actions = {
          create: () => jobs.create(body.job), run: () => jobs.run(body.id),
          pause: () => jobs.pause(body.id, body.paused), cancel: () => jobs.cancel(body.id),
        };
        if (!Object.hasOwn(actions, body.action)) return json(res, 400, { error: 'Неизвестное действие' });
        return json(res, 200, actions[body.action]());
      }
      if (pathname === '/api/pi/history' && req.method === 'GET') {
        const id=url.searchParams.get('conversationId'),before=url.searchParams.get('before');
        if(!id || id==='new' || (before && before.length>256))return json(res,400,{error:'Неверный запрос истории'});
        const page=await historyPage(id,before);
        return json(res,page?200:404,page||{error:'Диалог не найден'});
      }
      if (pathname === '/api/pi/delivery' && req.method === 'GET') {
        const receipt=deliveries.get(url.searchParams.get('id'));
        return json(res,receipt ? 200 : 404,receipt || {error:'Нет подтверждения отправки'});
      }
      if (pathname === '/api/pi/overview' && req.method === 'GET') {
        const active = [primaryRun,...Array.from(lanes.values(),s=>s.run)].filter(r=>r?.sessionId && r.sessionId!=='new');
        return json(res,200,{quickChat:!!petWorkspace,...(shellBridge?.todoRevision&&{todoRevision:shellBridge.todoRevision()}),...signals.snapshot(),runningIds:runningIds().filter(id=>id!=='new'&&!id.startsWith('new:')),tools:active.filter(r=>r.response?.pi?.steps?.some(s=>s.kind==='tool'&&s.status==='running')).map(r=>r.sessionId),pet:await pet.snapshot().catch(()=>null)});
      }
      if (pathname === '/api/pi/run' && req.method === 'GET') {
        const id = sessionTarget(url.searchParams.get('conversationId'));
        const run = primaryRun?.sessionId === id ? primaryRun : lanes.get(id)?.run;
        const status = () => { const canConfigure = !busy && !activeStream && !secondaryOwns(id) && !deleting.has(id); return { runningIds:runningIds(), canConfigure, canSelectModel:canConfigure || detachedPicker(id) }; };
        if (!run || url.searchParams.get('snapshot') === '0') return json(res, 200, { ...status(), run: null });
        const paged = url.searchParams.get('limit') === '40';
        const version = `${run.responseId}:${run.revision}:${paged ? 40 : 'all'}`;
        if (url.searchParams.get('version') === version) return json(res, 200, { ...status(), version, unchanged: true });
        // Never use primary entries for a secondary that is still starting.
        const slot = lanes.get(id);
        if ((slot && !slot.state) || !runIdentities.has(run)) return json(res, 200, { ...status(), run: null });
        const rpc = slot?.request || requestRpc;
        const data = await rpc({ type: 'get_entries' });
        const current = primaryRun?.sessionId === id ? primaryRun : lanes.get(id)?.run;
        if (current !== run) return json(res, 200, { ...status(), run: null });
        resolveRunUser(run, data);
        const activeUserId = (run.turn > 1 && runIdentities.get(run)?.userAt(data, run.turn)) || run.turnUserId || run.userId;
        const page = paged ? sessionMessagePage(data.entries || [], id, activeUserId || data.leafId, null, 39) : null;
        const rows = page ? page.messages : sessionMessages(data.entries || [], id, data.leafId);
        const userIndex = rows.findIndex(row => row.messageId === activeUserId || row.messageId === run.requestMessageId);
        const user = userIndex >= 0 ? rows[userIndex] : { messageId: run.requestMessageId, conversationId: id, parentMessageId: rows.at(-1)?.messageId || '00000000-0000-0000-0000-000000000000', isCreatedByUser: true, sender: 'User', createdAt: run.startedAt, text: run.userText, content: [{type:'text',text:{value:run.userText}}] };
        const visible = userIndex >= 0 ? rows.slice(0, userIndex + 1) : [...rows, user];
        const response = run.response || {messageId:run.responseId,conversationId:id,isCreatedByUser:false,sender:'Егоров',createdAt:run.startedAt,text:'',content:[],pi:{kind:'live',steps:[],answer:''}};
        visible.push({ ...response, parentMessageId: user.messageId });
        const messages = paged ? visible.slice(-40) : visible;
        const hasMore = !!page?.hasMore || messages.length < visible.length;
        const historyPage = paged ? { hasMore, nextCursor: hasMore ? messages[0].messageId : null } : undefined;
        return json(res, 200, { ...status(), version, run: { ...run, messages, historyPage } });
      }
      if (pathname === '/api/config') return json(res, 200, startupConfig());
      if (pathname === '/api/user') return json(res, 200, { id: 'local-pi-user', username: 'Andrey', name: 'Andrey', role: 'USER', email: 'local@pi.desktop' });
      if (pathname === '/api/user/terms') return json(res, 200, { termsAccepted: true });
      if (pathname === '/api/endpoints') return json(res, 200, { agents: { userProvide: false, availableModels: ['pi'], disableBuilder: true, capabilities: [] } });
      if (pathname === '/api/models') return json(res, 200, { agents: ['pi'] });
      if (pathname === '/api/search/enable') return json(res, 200, { enabled: false });
      if (pathname === '/api/agents/chat/active') return json(res, 200, { activeJobIds: [] });
      if (['/api/user/settings/favorites', '/api/user/settings/pinned-order', '/api/prompts/groups', '/api/tags', '/api/user/settings/favorites/tools', '/api/files'].includes(pathname) && req.method === 'GET') return json(res, 200, []);
      if (pathname === '/api/roles/USER') return json(res, 200, { name: 'USER', permissions: { AGENTS: { USE: true, CREATE: false, SHARE: false, SHARE_PUBLIC: false } } });
      if (pathname === '/api/banner') return json(res, 200, null);
      if (pathname === '/api/projects' && req.method === 'GET') return json(res, 200, { projects: [], nextCursor: null });
      if (pathname === '/api/agents' && req.method === 'GET') return json(res, 200, { data: [], agents: [] });
      if (pathname.startsWith('/api/assistants') && req.method === 'GET') return json(res, 200, { object: 'list', data: [] });
      if (pathname === '/api/convos' && req.method === 'GET') {
        const days = url.searchParams.get('days') === '0' ? Infinity : undefined;
        return json(res, 200, { conversations: await allConversations(days), nextCursor: null });
      }
      if (/^\/api\/convos\/[^/]+\/background-tasks$/.test(pathname) && req.method === 'GET') return json(res, 200, { tasks: [] });
      if (/^\/api\/convos\/[^/]+\/subagents$/.test(pathname) && req.method === 'GET') return json(res, 200, { children: [] });
      const conversationMatch = pathname.match(/^\/api\/convos\/([^/]+)$/);
      if (conversationMatch && req.method === 'GET') {
        const found = await findSession(decodeURIComponent(conversationMatch[1]), true);
        return json(res, found ? 200 : 404, found ? conversation(found) : { error: 'Диалог не найден' });
      }
      const messagesMatch = pathname.match(/^\/api\/messages\/([^/]+)$/);
      if (messagesMatch && req.method === 'GET') {
        const id = decodeURIComponent(messagesMatch[1]);
        if (lanes.has(id) || state?.sessionId === id) {
          const slot = lanes.get(id);
          if (slot) { await slot.ready; if (slot.startError) throw slot.startError; }
          const data = await (slot?.request || requestRpc)({ type: 'get_entries' });
          return json(res, 200, sessionMessages(data.entries, id, data.leafId));
        }
        const found = await findSession(id);
        return json(res, found ? 200 : 404, found ? sessionMessages(found.entries,id,found.leafId) : { error: 'Диалог не найден' });
      }
      if (['/api/agents/chat/agents', '/api/agents/chat'].includes(pathname) && req.method === 'POST') return await handleChat(req, res, await readBody(req));
      if (pathname === '/api/abort' || pathname.endsWith('/abort')) return json(res,410,{error:'Используйте Stop в конкретном диалоге'});
      if (pathname.startsWith('/api/stream-status')) return json(res, 200, { active: !!activeStream, status: activeStream ? 'running' : 'idle' });
      // Harmless optional probes; unsupported mutations must never report success.
      if (pathname.startsWith('/api/') && req.method === 'GET') return json(res, 200, {});
      if (pathname.startsWith('/api/')) return json(res, 501, { error: 'Действие не поддерживается локальным Pi. Используйте панель Pi.' });
      const root = path.resolve(staticRoot);
      let filePath = path.resolve(root, `.${decodeURIComponent(pathname)}`);
      if (filePath !== root && !filePath.startsWith(`${root}${path.sep}`)) return json(res, 403, { error: 'forbidden' });
      try { if (!(await fsp.stat(filePath)).isFile()) filePath = path.join(root, 'index.html'); } catch { filePath = path.join(root, 'index.html'); }
      const types = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.svg': 'image/svg+xml', '.png': 'image/png', '.mp3': 'audio/mpeg', '.woff2': 'font/woff2', '.woff': 'font/woff' };
      if (filePath === path.join(root, 'index.html')) {
        // Hash the exact shell being served, not a cached build. The bootstrap
        // answers LC_SW_PING; blocking it makes the worker reload a live chat.
        const html = await fsp.readFile(filePath, 'utf8');
        const hashes = new Set();
        for (const [, attributes, body] of html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
          if (/\bsrc\s*=/i.test(attributes) || !body.trim()) continue;
          const digest = crypto.createHash('sha256').update(body.replace(/\r\n?/g, '\n')).digest('base64');
          hashes.add(`'sha256-${digest}'`);
        }
        res.setHeader('Content-Security-Policy', res.getHeader('Content-Security-Policy')
          .replace("script-src 'self'", `script-src 'self' ${[...hashes].join(' ')}`));
        res.writeHead(200, { 'content-type': types['.html'], 'cache-control': 'no-cache' });
        return res.end(html);
      }
      res.writeHead(200, { 'content-type': types[path.extname(filePath)] || 'application/octet-stream', 'cache-control': 'no-cache' });
      fs.createReadStream(filePath).on('error', () => res.destroy()).pipe(res);
    } catch (error) {
      if (res.headersSent) { sse(res, { error: true, text: error.message }); res.end(); }
      else json(res, error.status || 500, { error: error.message });
    }
  }
  return {
    listen(port = 0) { return new Promise((resolve, reject) => {
      server = http.createServer(handler);
      server.once('error', reject);
      server.listen(port, '127.0.0.1', () => resolve(server.address().port));
    }); },
    close() { unsubscribeState(); activeStream?.end(); server?.close(); },
    getCurrentPath: () => currentPath,
    isBusy: () => busy || !!activeStream || lanes.size > 0,
    resetCurrentPath() { currentPath = undefined; selectedId = undefined; state = undefined; liveHeader = undefined; primaryCwd = undefined; },
    activate, command, deleteSession,
    hasSession: async id => !!await findSession(id),
    running: runningIds,
  };
  function primaryRunning() { return (busy || activeStream) ? (state?.sessionId || selectedId) : null; }
  function runningIds() {
    return [primaryRunning(), secondBusy ? secondSessionId : null, ...lanes.keys()].filter(Boolean);
  }
}
module.exports = { createChatAdapter, readSession };
