const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const { createChatAdapter } = require('../src/chat-adapter');

function harness() {
  const root = require('node:fs').mkdtempSync(require('node:path').join(os.tmpdir(), 'pi-switch-isolated-'));
  const listeners = new Set();
  const commands = [];
  const adapter = createChatAdapter({
    staticRoot: os.tmpdir(),
    sessionsRoot: root,
    getWorkspace: () => '/tmp/pi-desktop-switch',
    startPi: async () => ({ sessionId: 'session-a', messageCount: 0 }),
    writeRpc(command) { commands.push(command); return true; },
    requestRpc: async (command) => {
      if (command.type === 'get_state') return { sessionId: 'session-a', sessionFile: null, messageCount: 1 };
      if (command.type === 'get_entries') return { leafId: null, entries: [] };
      return {};
    },
    subscribeRpc(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  });
  return { adapter, listeners, commands };
}

function frames(chunks) {
  return chunks.join('').split('\n\n').flatMap(block => {
    const line = block.split('\n').find(item => item.startsWith('data: '));
    return line ? [JSON.parse(line.slice(6))] : [];
  });
}

function emit(listeners, record) {
  for (const listener of [...listeners]) listener(record);
}

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('Событие не дождалось условия');
}

function getJson(port, path) {
  return new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port, path, headers: { host: `127.0.0.1:${port}` } }, (res) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve(JSON.parse(Buffer.concat(chunks).toString())));
    }).on('error', reject);
  });
}

test('a detached view cannot drop an admitted prompt before the RPC write', async () => {
  const root = require('node:fs').mkdtempSync(require('node:path').join(os.tmpdir(), 'pi-switch-admitted-'));
  const listeners = new Set();
  const commands = [];
  let releaseEntries;
  let markEntriesStarted;
  const entriesStarted = new Promise(resolve => { markEntriesStarted = resolve; });
  const adapter = createChatAdapter({
    staticRoot: os.tmpdir(),
    sessionsRoot: root,
    getWorkspace: () => '/tmp/pi-desktop-switch',
    startPi: async () => ({ sessionId: 'session-a', messageCount: 0 }),
    writeRpc(command) { commands.push(command); return true; },
    requestRpc: async (command) => {
      if (command.type === 'get_state') return { sessionId: 'session-a', sessionFile: null, messageCount: 0 };
      if (command.type === 'get_entries') {
        markEntriesStarted?.();
        return new Promise(resolve => { releaseEntries = () => resolve({ leafId: null, entries: [] }); });
      }
      return {};
    },
    subscribeRpc(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  });
  const port = await adapter.listen();
  const req = http.request({
    hostname: '127.0.0.1', port, path: '/api/agents/chat', method: 'POST',
    headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' },
  }, res => res.resume());
  req.on('error', () => {});
  req.end(JSON.stringify({ conversationId: 'new', text: 'Принятый запрос' }));
  await entriesStarted;
  req.destroy();
  await new Promise(resolve => setTimeout(resolve, 10));
  releaseEntries();
  await waitFor(() => commands.some(command => command.type === 'prompt'));
  assert.equal(commands.filter(command => command.type === 'prompt').length, 1);
  emit(listeners, { type: 'agent_settled', aborted: false });
  await new Promise(resolve => setTimeout(resolve, 20));
  adapter.close();
});

test('switching away from a live chat does not abort it or start a second prompt', async () => {
  const { adapter, listeners, commands } = harness();
  const port = await adapter.listen();
  const stream = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port, path: '/api/agents/chat', method: 'POST',
      headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' },
    }, (res) => resolve({ req, res }));
    req.on('error', reject);
    req.end(JSON.stringify({ conversationId: 'new', text: 'Первый вопрос' }));
  });
  await waitFor(() => commands.some(command => command.type === 'prompt'));
  emit(listeners, { type: 'message_update', assistantMessageEvent: { type: 'text_delta', delta: 'Промежуточный ответ A' } });
  stream.req.destroy();
  await new Promise(resolve => setTimeout(resolve, 30));

  assert.equal(commands.filter(command => command.type === 'prompt').length, 1);
  assert.equal(commands.some(command => command.type === 'abort'), false);
  assert.equal(commands.some(command => command.type === 'switch_session'), false);

  const other = await getJson(port, '/api/messages/session-b');
  assert.equal(other.error, 'Диалог не найден');
  assert.equal(commands.some(command => command.type === 'switch_session' || command.type === 'abort'), false);

  assert.equal((await adapter.activate('session-a')).isStreaming, true, 'Reopening a primary run must expose Stop');
  const run = await getJson(port, '/api/pi/run?conversationId=session-a');
  assert.equal(run.runningIds.includes('session-a'), true);
  assert.equal(run.run.response.text.includes('Промежуточный ответ A'), true);

  const refused = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port, path: '/api/agents/chat', method: 'POST',
      headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' },
    }, (res) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk.toString()));
      res.on('end', () => resolve(frames(chunks)));
    });
    req.on('error', reject);
    req.end(JSON.stringify({ conversationId: 'session-a', text: 'Продолжай' }));
  });
  assert.equal(refused.at(-1).earlyAbort, true);
  assert.equal(refused.at(-1).piNotice, 'Pi ещё выполняет предыдущую задачу. Новый запрос не отправлен.');
  assert.equal(refused.at(-1).requestMessage.text, 'Продолжай');
  assert.equal(commands.filter(command => command.type === 'prompt').length, 1);
  emit(listeners, { type: 'agent_settled', aborted: false });
  await new Promise(resolve => setTimeout(resolve, 20));
  adapter.close();
});

test('two other dialogs keep their own processes while the first is still answering', async () => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pi-lanes-'));
  const header = (id) => JSON.stringify({ type: 'session', id, cwd: '/tmp/pi-desktop-switch', timestamp: '2026-01-01T00:00:00.000Z' }) + '\n';
  await fs.writeFile(path.join(root, 'b.jsonl'), header('session-b'));
  await fs.writeFile(path.join(root, 'c.jsonl'), header('session-c'));
  const lanes = new Map();
  const { adapter, listeners, commands } = harness();
  adapter.close();
  const isolated = createChatAdapter({
    staticRoot: root,
    sessionsRoot: root,
    getWorkspace: () => '/tmp/pi-desktop-switch',
    startPi: async () => ({ sessionId: 'session-a', messageCount: 0 }),
    writeRpc(command) { commands.push(command); return true; },
    requestRpc: async (command) => {
      if (command.type === 'get_state') return { sessionId: 'session-a', sessionFile: null, messageCount: 1 };
      if (command.type === 'get_entries') return { leafId: null, entries: [] };
      return {};
    },
    subscribeRpc(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    openSession(sessionId) {
      const bucket = { prompts: [], listeners: new Set() };
      lanes.set(sessionId, bucket);
      return {
        start: async () => ({ sessionId }),
        write(command) { bucket.prompts.push(command); return true; },
        request: async command => command.type === 'get_state' ? { sessionId } : ({ entries: [], leafId: null }),
        subscribe(fn) { bucket.listeners.add(fn); return () => bucket.listeners.delete(fn); },
        stop() {},
      };
    },
  });
  const port = await isolated.listen();
  const first = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port, path: '/api/agents/chat', method: 'POST',
      headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' },
    }, () => resolve(req));
    req.on('error', reject);
    req.end(JSON.stringify({ conversationId: 'new', text: 'Вопрос A' }));
  });
  await waitFor(() => commands.some(command => command.type === 'prompt'));
  for (const id of ['session-b', 'session-c']) {
    await new Promise((resolve, reject) => {
      const req = http.request({
        hostname: '127.0.0.1', port, path: '/api/agents/chat', method: 'POST',
        headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' },
      }, () => resolve());
      req.on('error', reject);
      req.end(JSON.stringify({ conversationId: id, text: `Вопрос ${id}` }));
    });
    await waitFor(() => lanes.get(id)?.prompts.length === 1);
  }
  await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port, path: '/api/agents/chat', method: 'POST',
      headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' },
    }, (res) => {
      res.resume();
      resolve();
    });
    req.on('error', reject);
    req.end(JSON.stringify({ conversationId: 'new', text: 'Новый диалог пока первый ещё отвечает' }));
  });
  await waitFor(() => [...lanes.keys()].some(key => key.startsWith('new:')));
  const fresh = [...lanes.keys()].find(key => key.startsWith('new:'));
  assert.equal(lanes.get(fresh).prompts.length, 1);
  const viewed = await isolated.activate('session-b');
  assert.equal(viewed.sessionId, 'session-b');
  assert.equal(viewed.isStreaming, true);
  assert.equal(commands.some(command => command.type === 'switch_session' || command.type === 'abort'), false);
  assert.equal(commands.filter(command => command.type === 'prompt').length, 1);
  assert.equal(lanes.get('session-b').prompts.length, 1);
  assert.equal(lanes.get('session-c').prompts.length, 1);
  const status = await getJson(port, '/api/pi/run?conversationId=session-b');
  assert.equal(status.runningIds.includes('session-a'), true);
  assert.equal(status.runningIds.includes('session-b'), true);
  assert.equal(status.runningIds.includes('session-c'), true);
  first.destroy();
  emit(listeners, { type: 'agent_settled', aborted: false });
  for (const bucket of lanes.values()) {
    for (const listener of bucket.listeners) listener({ type: 'agent_settled', aborted: false });
  }
  await new Promise(resolve => setTimeout(resolve, 20));
  isolated.close();
  await fs.rm(root, { recursive: true, force: true });
});

test('renaming the live dialog does not abort it or start another prompt', async () => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pi-rename-'));
  const header = (id) => `${JSON.stringify({ type: 'session', id, cwd: '/tmp/pi-desktop-switch', timestamp: '2026-01-01T00:00:00.000Z' })}\n`;
  await fs.writeFile(path.join(root, 'b.jsonl'), header('session-b'));
  await fs.writeFile(path.join(root, 'd.jsonl'), header('session-d'));
  const rpc = [];
  const laneCalls = [];
  const laneListeners = new Set();
  const { adapter, listeners, commands } = harness();
  adapter.close();
  const isolated = createChatAdapter({
    staticRoot: root,
    sessionsRoot: root,
    getWorkspace: () => '/tmp/pi-desktop-switch',
    startPi: async () => ({ sessionId: 'session-a', sessionFile: path.join(root, 'a.jsonl'), messageCount: 0 }),
    writeRpc(command) { commands.push(command); return true; },
    requestRpc: async (command) => {
      rpc.push(command);
      if (command.type === 'get_state') return { sessionId: 'session-a', sessionFile: path.join(root, 'a.jsonl'), sessionName: 'Старое', messageCount: 1 };
      if (command.type === 'get_entries') return { leafId: null, entries: [] };
      return {};
    },
    subscribeRpc(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    openSession(sessionId) {
      return {
        start: async () => ({ sessionId }),
        write() { return true; },
        request: async (command) => { laneCalls.push({ sessionId, command }); return { sessionId }; },
        subscribe(fn) { laneListeners.add(fn); return () => laneListeners.delete(fn); },
        stop() {},
      };
    },
  });
  const port = await isolated.listen();
  const stream = await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port, path: '/api/agents/chat', method: 'POST',
      headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' },
    }, () => resolve(req));
    req.on('error', reject);
    req.end(JSON.stringify({ conversationId: 'new', text: 'Первый вопрос' }));
  });
  await waitFor(() => commands.some(command => command.type === 'prompt'));
  const renamed = await isolated.command({ type: 'set_session_name', name: '  Задачи на лендинге \n' }, 'session-a');
  assert.equal(renamed.state.sessionName, 'Задачи на лендинге');
  assert.equal(rpc.some(command => command.type === 'set_session_name' && command.name === 'Задачи на лендинге'), true);
  assert.equal(commands.filter(command => command.type === 'prompt').length, 1);
  assert.equal(commands.some(command => command.type === 'abort' || command.type === 'switch_session'), false);
  assert.equal(isolated.isBusy(), true);
  await new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port, path: '/api/agents/chat', method: 'POST',
      headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' },
    }, (res) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk.toString()));
      // The stream intentionally remains open until agent_settled below.
      // Wait for admission, not final, before exercising live rename.
      resolve(req);
    });
    req.on('error', reject);
    req.end(JSON.stringify({ conversationId: 'session-b', text: 'Второй' }));
  });
  await isolated.command({ type: 'set_session_name', name: 'Второй диалог' }, 'session-b');
  assert.equal(laneCalls.some(call => call.sessionId === 'session-b' && call.command.type === 'set_session_name'), true);
  const idle = await isolated.command({ type: 'set_session_name', name: 'Спокойный' }, 'session-d');
  assert.equal(idle.state.sessionName, 'Спокойный');
  const stored = await fs.readFile(path.join(root, 'd.jsonl'), 'utf8');
  assert.equal(stored.includes('"name":"Спокойный"'), true);
  assert.equal(commands.some(command => command.type === 'switch_session' || command.type === 'abort'), false);
  await assert.rejects(() => isolated.command({ type: 'set_session_name', name: '   ' }, 'session-a'), /пустым/);
  stream.destroy();
  emit(listeners, { type: 'agent_settled', aborted: false });
  for (const listener of laneListeners) listener({ type: 'agent_settled', aborted: false });
  await new Promise(resolve => setTimeout(resolve, 20));
  isolated.close();
  await fs.rm(root, { recursive: true, force: true });
});
