const test = require('node:test');
const assert = require('node:assert/strict');
const http = require('node:http');
const os = require('node:os');
const { createChatAdapter } = require('../src/chat-adapter');

function harness(entries, options = {}) {
  const listeners = new Set();
  const commands = [];
  const adapter = createChatAdapter({
    staticRoot: os.tmpdir(),
    sessionsRoot: os.tmpdir(),
    getWorkspace: () => '/tmp/pi-desktop-test',
    startPi: async () => ({ sessionId: 'session-1', messageCount: 0 }),
    writeRpc(command) { commands.push(command); return true; },
    requestRpc: async (command) => {
      if (command.type === 'get_state') return { sessionId: 'session-1', sessionFile: null, messageCount: 1 };
      if (command.type === 'get_entries') return { leafId: entries.at(-1)?.id || null, entries };
      return {};
    },
    subscribeRpc(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    ...options,
  });
  return { adapter, listeners, commands };
}

function emit(listeners, record) {
  for (const listener of [...listeners]) listener(record);
}

function frames(chunks) {
  return chunks.join('').split('\n\n').flatMap(block => {
    const line = block.split('\n').find(item => item.startsWith('data: '));
    return line ? [JSON.parse(line.slice(6))] : [];
  });
}

async function chat(adapter, body) {
  const port = await adapter.listen();
  return new Promise((resolve, reject) => {
    const req = http.request({
      hostname: '127.0.0.1', port, path: '/api/agents/chat', method: 'POST',
      headers: { host: `127.0.0.1:${port}`, origin: `http://127.0.0.1:${port}`, 'content-type': 'application/json' },
    }, (res) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk.toString()));
      res.on('end', () => resolve(frames(chunks)));
      res.on('error', reject);
    });
    req.on('error', reject);
    req.end(JSON.stringify(body));
  });
}

async function waitFor(predicate) {
  for (let attempt = 0; attempt < 50; attempt += 1) {
    if (predicate()) return;
    await new Promise(resolve => setTimeout(resolve, 10));
  }
  throw new Error('Событие Pi не дождалось подписки');
}

test('a held shared writer rejects the other adapter before it can send a prompt', async t => {
  const fs = require('node:fs');
  const path = require('node:path');
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'egorov-writer-http-'));
  const { sharedSessionLease } = require('../src/session-lease');
  const holder = sharedSessionLease(root)('conflict');
  const { adapter, commands } = harness([], { sessionsRoot:root, acquireWriter:sharedSessionLease(root) });
  t.after(() => { adapter.close(); holder(); fs.rmSync(root, {recursive:true,force:true}); });
  const result = await chat(adapter, {conversationId:'conflict',text:'do not send'});
  assert.equal(result.at(-1).earlyAbort, true);
  assert.match(result.at(-1).piNotice, /на запись/);
  assert.equal(commands.length, 0);
});

test('HTML CSP permits only the shipped inline bootstrap and tracks a replaced build', async (t) => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const { createHash } = require('node:crypto');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pi-csp-test-'));
  const { adapter } = harness([], { staticRoot: root, sessionsRoot: root });
  t.after(async () => { adapter.close(); await fs.rm(root, { recursive: true, force: true }); });
  const hash = body => `'sha256-${createHash('sha256').update(body.replace(/\r\n?/g, '\n')).digest('base64')}'`;
  const body = '\r\nwindow.__boot = true;\r\n';
  await fs.writeFile(path.join(root, 'index.html'), `<html><script>${body}</script><script src="/external.js"></script></html>`);
  const port = await adapter.listen();
  const first = await fetch(`http://127.0.0.1:${port}/c/new`);
  const csp = first.headers.get('content-security-policy');
  assert.ok(csp.includes(hash(body)), 'bootstrap must execute under CSP to answer service-worker pings');
  assert.ok(!csp.split(';').find(s => s.trim().startsWith('script-src')).includes('unsafe-inline'));
  assert.ok(csp.includes("frame-src 'none'"));
  assert.ok(csp.includes("object-src 'none'"));
  assert.ok(!csp.includes(hash('')));
  assert.ok(!csp.includes(hash('window.injected = true;')));
  assert.ok((await first.text()).includes(body));
  const nextBody = 'window.__boot = 2;';
  await fs.writeFile(path.join(root, 'index.html'), `<html><script>${nextBody}</script></html>`);
  const next = await fetch(`http://127.0.0.1:${port}/c/new`);
  assert.ok(next.headers.get('content-security-policy').includes(hash(nextBody)));
  assert.ok(!next.headers.get('content-security-policy').includes(hash(body)));
  await next.text();
  const foreign = await fetch(`http://127.0.0.1:${port}/c/new`, { headers: { Origin: 'https://example.com' } });
  assert.equal(foreign.status, 403);
  await foreign.text();
});

test('the browser can request full history without changing the default or losing the project', async (t) => {
  const fs = require('node:fs/promises');
  const path = require('node:path');
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pi-history-test-'));
  const { adapter } = harness([], { staticRoot: root, sessionsRoot: root });
  t.after(async () => { adapter.close(); await fs.rm(root, { recursive: true, force: true }); });
  for (const [id, age] of [['recent', 0], ['old', 45]]) {
    const timestamp = new Date(Date.now() - age * 86400000).toISOString();
    const entries = [
      { type: 'session', id, cwd: root, timestamp },
      { type: 'message', timestamp, message: { role: 'user', content: 'Fixture history' } },
    ];
    await fs.writeFile(path.join(root, `${id}.jsonl`), entries.map(JSON.stringify).join('\n'));
  }
  const port = await adapter.listen();
  const get = async (query = '') => {
    const result = await fetch(`http://127.0.0.1:${port}/api/convos${query}`);
    assert.equal(result.status, 200);
    return (await result.json()).conversations.map(row => [row.conversationId, row.cwd]);
  };
  assert.deepEqual(await get(), [['recent', root]]);
  assert.deepEqual(await get('?days=0'), [['recent', root], ['old', root]]);
});

test('empty Pi side queries preserve the chat API array contract', async () => {
  const { adapter } = harness([]);
  const port = await adapter.listen();
  const get = (path) => new Promise((resolve, reject) => {
    http.get({ hostname: '127.0.0.1', port, path, headers: { host: `127.0.0.1:${port}` } }, (res) => {
      const chunks = [];
      res.on('data', chunk => chunks.push(chunk));
      res.on('end', () => resolve(JSON.parse(Buffer.concat(chunks).toString())));
    }).on('error', reject);
  });
  assert.deepEqual(await get('/api/convos/session-1/background-tasks'), { tasks: [] });
  assert.deepEqual(await get('/api/convos/session-1/subagents'), { children: [] });
  adapter.close();
});

test('a saved Pi turn replaces temporary ids with the session entries', async () => {
  const entries = [
    { id: 'u', parentId: null, type: 'message', timestamp: '2026-01-01T12:00:00.000Z', message: { role: 'user', content: 'Вопрос' } },
    { id: 'a', parentId: 'u', type: 'message', timestamp: '2026-01-01T12:00:01.000Z', message: { role: 'assistant', content: [{ type: 'thinking', thinking: 'Сначала мысль' }, { type: 'text', text: 'Ответ' }, { type: 'toolCall', id: 'call', name: 'read', arguments: { path: 'a.txt' } }] } },
  ];
  const { adapter, listeners, commands } = harness(entries);
  const pending = chat(adapter, { conversationId: 'new', text: 'Вопрос' });
  await waitFor(() => commands.some(command => command.type === 'prompt'));
  emit(listeners, { type: 'entry_appended', entry: entries[0] });
  emit(listeners, { type: 'message_update', assistantMessageEvent: { type: 'thinking_delta', delta: 'Сначала мысль' } });
  emit(listeners, { type: 'message_end', message: entries[1].message });
  emit(listeners, { type: 'agent_settled', aborted: false });
  const events = await pending;
  const final = events.find(event => event.final);
  assert.deepEqual(final.runMessages.map(row => row.messageId), ['u', 'a']);
  assert.equal(final.responseMessage.messageId, 'a');
  assert.equal(final.responseMessage.content[0].type, 'think');
  assert.match(final.responseMessage.text, /Инструмент: read/);
  assert.equal(final.conversation.conversationId, 'session-1');
  adapter.close();
});

test('a dead Pi process is started again instead of reusing the stale session', async () => {
  let starts = 0;
  const listeners = new Set();
  const adapter = createChatAdapter({
    staticRoot: os.tmpdir(),
    sessionsRoot: os.tmpdir(),
    getWorkspace: () => '/tmp/pi-desktop-test',
    startPi: async () => { starts += 1; return { sessionId: 'session-1', messageCount: 0 }; },
    writeRpc: () => true,
    requestRpc: async (command) => command.type === 'get_state' ? { sessionId: 'session-1', messageCount: 0 } : {},
    subscribeRpc(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  });
  await adapter.activate('new');
  for (const listener of listeners) listener({ type: 'runtime_error', error: 'Pi завершился' });
  await adapter.activate('new');
  assert.equal(starts, 2);
  adapter.close();
});

test('a rejected prompt restores the typed text instead of inventing a Pi message', async () => {
  const { adapter, listeners, commands } = harness([]);
  const pending = chat(adapter, { conversationId: 'new', text: 'Не ушло' });
  await waitFor(() => commands.some(command => command.type === 'prompt'));
  emit(listeners, { type: 'response', id: commands.find(command => command.type === 'prompt').id, success: false, error: 'Запрос отклонён' });
  const final = (await pending).find(event => event.final);
  assert.equal(final.earlyAbort, true);
  assert.equal(final.requestMessage.text, 'Не ушло');
  assert.equal(final.runMessages, undefined);
  adapter.close();
});
