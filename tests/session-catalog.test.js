const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs/promises');
const os = require('os');
const path = require('path');
const { historyCutoff, listSessionSummaries, readSessionSummary, deleteSessionFile, searchSessionText, rememberChat } = require('../src/session-catalog');

const NOW = new Date(2026, 9, 30, 16, 0, 0);
const RECENT = new Date(2026, 9, 29, 12).toISOString();
const OLD = new Date(2026, 9, 27, 23, 59).toISOString();
const message = (role, content, timestamp = RECENT) => ({ type: 'message', timestamp, message: { role, content } });

async function fixture(t) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'pi-catalog-test-'));
  t.after(() => fs.rm(root, { recursive: true, force: true }));
  return {
    root,
    async session(name, entries, header = {}) {
      const file = path.join(root, name);
      await fs.writeFile(file, [
        { type: 'session', id: name, cwd: '/work', timestamp: OLD, ...header }, ...entries,
      ].map((entry) => JSON.stringify(entry)).join('\n') + '\n');
      return file;
    },
  };
}

test('preview uses the latest visible message while the title keeps the first prompt', async t => {
  const f = await fixture(t);
  const file = await f.session('preview.jsonl', [message('user', 'Название задачи'), message('assistant', 'Готовый ответ'), message('toolResult', 'Не показывать')]);
  const row = await readSessionSummary(file);
  assert.equal(row.name, 'Название задачи');
  assert.equal(row.preview, 'Готовый ответ');
  assert.equal(row.lastAnswer, 'Готовый ответ');
});

test('sidebar keeps the last completed assistant answer on the active branch after a new user message', async t => {
  const f=await fixture(t);
  const entry=(id,parentId,role,text,stopReason)=>({ ...message(role,text), id, parentId, message:{role,content:text,stopReason} });
  const file=await f.session('answers.jsonl',[
    entry('a',null,'user','Первый вопрос'),entry('b','a','assistant','Оставить этот ответ','stop'),
    entry('c','b','user','Отброшенная ветка'),entry('d','c','assistant','Не показывать этот ответ','stop'),
    entry('e','b','user','Следующий вопрос'),entry('f','e','assistant','Техническая ошибка','error'),
  ]);
  assert.equal((await readSessionSummary(file)).lastAnswer,'Оставить этот ответ');
});

test('three calendar days include midnight on the 28th', () => {
  assert.equal(historyCutoff(NOW), new Date(2026, 9, 28).getTime());
});

test('old messages stay old after import, rename or touching the file', async (t) => {
  const f = await fixture(t);
  await f.session('old.jsonl', [message('user', 'История', OLD), { type: 'session_info', name: 'Импорт', timestamp: RECENT }]);
  await f.session('recent.jsonl', [message('user', 'Продолжение')]);
  assert.deepEqual((await listSessionSummaries(f.root, { now: NOW })).map((r) => r.sessionId), ['recent.jsonl']);
});

test('empty, system-only, tool-only and subagent sessions are hidden', async (t) => {
  const f = await fixture(t);
  await f.session('empty.jsonl', [{ type: 'session_info', name: 'Техническая' }]);
  await f.session('system.jsonl', [message('system', 'System prompt')]);
  await f.session('tool.jsonl', [message('assistant', [{ type: 'toolCall', name: 'bash' }]), message('toolResult', 'ok')]);
  await f.session('blank.jsonl', [message('user', '  ')]);
  await f.session('worker.jsonl', [message('user', 'Подзадача'), { type: 'session_info', name: 'Claude · субагент · test' }]);
  await f.session('worker-path.jsonl', [message('user', 'Подзадача'), { type: 'custom', customType: 'claude-code-import', data: { sourcePath: '/project/subagents/agent-1.jsonl', sourceSessionId: 'parent' } }]);
  await f.session('claude-agent-2.jsonl', [message('user', 'Подзадача')]);
  assert.deepEqual(await listSessionSummaries(f.root, { now: NOW }), []);
});

test('messages at the beginning of a large session are not lost', async (t) => {
  const f = await fixture(t);
  const file = await f.session('long.jsonl', [message('user', 'Нужная задача'), message('toolResult', 'x'.repeat(100000))]);
  assert.equal((await readSessionSummary(file)).preview, 'Нужная задача');
  assert.equal((await listSessionSummaries(f.root, { now: NOW })).length, 1);
});

test('image-only user messages, block text and Unicode line separators survive', async (t) => {
  const f = await fixture(t);
  await f.session('image.jsonl', [message('user', [{ type: 'image', data: 'placeholder' }])]);
  const file = await f.session('text.jsonl', [message('user', [{ type: 'text', text: 'Привет\u2028мир' }])]);
  assert.equal((await readSessionSummary(file)).preview, 'Привет\u2028мир');
  assert.equal((await listSessionSummaries(f.root, { now: NOW })).length, 2);
});

test('duplicate imports use source identity but do not swallow their parent', async (t) => {
  const f = await fixture(t);
  await f.session('claude-source.jsonl', [message('user', 'Оригинал')], { id: 'source', source: 'claude-code-import' });
  await f.session('converted.jsonl', [message('user', 'Оригинал'), { type: 'custom', customType: 'claude-code-import', data: { sourceSessionId: 'source', sourcePath: '/project/source.jsonl' } }], { id: 'converted' });
  await f.session('child.jsonl', [message('user', 'Подзадача'), { type: 'custom', customType: 'claude-code-import', data: { sourceSessionId: 'source', sourcePath: '/project/subagents/agent-1.jsonl' } }]);
  const rows = await listSessionSummaries(f.root, { now: NOW });
  assert.equal(rows.length, 1);
  assert.equal(rows[0].sessionId, 'converted');
});

test('live partial line is tolerated and cache invalidates on append', async (t) => {
  const f = await fixture(t);
  const file = await f.session('live.jsonl', []);
  assert.equal((await listSessionSummaries(f.root, { now: NOW })).length, 0);
  await fs.appendFile(file, JSON.stringify(message('user', 'Появилось сообщение')) + '\n{"type":');
  assert.equal((await listSessionSummaries(f.root, { now: NOW })).length, 1);
});

test('search finds a phrase inside a chat, not only its title', async (t) => {
  const f = await fixture(t);
  await f.session('hidden.jsonl', [message('user', 'Заголовок'), message('assistant', 'Секретная фраза про оранжевый список')]);
  await f.session('other.jsonl', [message('user', 'Другой разговор')]);
  const hits = await searchSessionText(f.root, 'оранжевый');
  assert.deepEqual(hits.map((row) => row.sessionId), ['hidden.jsonl']);
});

test('project scope precedes limit; long histories return visible active-branch snippet and entry id',async t=>{
  const f=await fixture(t);
  await f.session('wrong.jsonl',[message('user','искомая фраза')],{cwd:'/work-other'});
  await f.session('long.jsonl',[
    {...message('user','Вопрос'),id:'u'},
    {...message('assistant','x'.repeat(2100000)+' искомая фраза в середине'),id:'hit',parentId:'u'},
    {...message('assistant','Отброшенная ветка'),id:'off',parentId:'u'},
    {...message('assistant','Последняя реплика'),id:'end',parentId:'hit'},
  ],{cwd:'/work/subfolder'});
  const [hit]=await searchSessionText(f.root,'искомая фраза',{project:'/work',limit:1});
  assert.equal(hit.sessionId,'long.jsonl');assert.equal(hit.matchId,'hit');assert.match(hit.snippet,/искомая фраза в середине/);
  assert.deepEqual(await searchSessionText(f.root,'Отброшенная',{project:'/work'}),[]);
});

test('memory records a chat once', async (t) => {
  const f = await fixture(t);
  const dir = path.join(f.root, 'memory');
  assert.equal(await rememberChat(dir, { project: 'Claude Work', title: 'Интерфейс на ПИ', sessionId: 'abc' }), true);
  assert.equal(await rememberChat(dir, { project: 'Claude Work', title: 'Интерфейс на ПИ', sessionId: 'abc' }), false);
  const text = await fs.readFile(path.join(dir, 'MEMORY.md'), 'utf8');
  assert.match(text, /Интерфейс на ПИ/);
  assert.equal(text.split('abc').length - 1, 1);
});

test('delete removes only the named session inside the sessions folder', async (t) => {
  const f = await fixture(t);
  await f.session('keep.jsonl', [message('user', 'Оставить')]);
  await f.session('drop.jsonl', [message('user', 'Удалить')]);
  const removed = await deleteSessionFile(f.root, 'drop.jsonl');
  assert.equal(path.basename(removed), 'drop.jsonl');
  assert.deepEqual((await listSessionSummaries(f.root, { now: NOW })).map((row) => row.sessionId), ['keep.jsonl']);
  await assert.rejects(() => deleteSessionFile(f.root, '../drop.jsonl'), /не найден/);
});

test('message timestamp, not session start or metadata, controls sort order', async (t) => {
  const f = await fixture(t);
  await f.session('first.jsonl', [message('user', 'Первый'), { type: 'session_info', name: 'Назван', timestamp: NOW.toISOString() }]);
  const later = new Date(2026, 9, 30, 10).toISOString();
  await f.session('second.jsonl', [message('user', 'Второй', later)]);
  assert.deepEqual((await listSessionSummaries(f.root, { now: NOW })).map((r) => r.sessionId), ['second.jsonl', 'first.jsonl']);
});
