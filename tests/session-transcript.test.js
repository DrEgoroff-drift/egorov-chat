const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { sessionMessages, sessionMessagePage, readSession, buildChatFinal } = require('../src/session-transcript');

const root = '00000000-0000-0000-0000-000000000000';
const message = (id, parentId, role, content) => ({
  id, parentId, type: 'message', timestamp: '2026-01-01T12:00:00.000Z', message: { role, content },
});

function assertChain(rows) {
  rows.forEach((row, index) => {
    assert.equal(row.parentMessageId, index ? rows[index - 1].messageId : root);
    assert.equal(row.conversationId, 'fixture');
    assert.ok(Array.isArray(row.content));
  });
}

test('hidden system and metadata entries do not break the visible transcript chain', () => {
  const rows = sessionMessages([
    message('sys', null, 'system', 'Do not display'),
    { id: 'model', parentId: 'sys', type: 'model_change' },
    message('u', 'model', 'user', 'Привет'),
    { id: 'meta', parentId: 'u', type: 'custom', data: { private: 'not UI' } },
    message('a', 'meta', 'assistant', [{ type: 'text', text: 'Здравствуйте' }]),
  ], 'fixture');
  assert.deepEqual(rows.map(row => row.messageId), ['u', 'a']);
  assert.equal(rows[0].text, 'Привет');
  assert.equal(rows[1].text, 'Здравствуйте');
  assert.equal(rows[0].isCreatedByUser, true);
  assert.equal(rows[1].isCreatedByUser, false);
  assertChain(rows);
});

test('explicit leaf chooses a branch; file fallback follows the last appended entry', () => {
  const entries = [message('u', null, 'user', 'Вопрос'),
    message('old', 'u', 'assistant', 'Старая ветка'),
    message('new', 'u', 'assistant', 'Новая ветка')];
  assert.deepEqual(sessionMessages(entries, 'fixture', 'old').map(row => row.messageId), ['u', 'old']);
  assert.deepEqual(sessionMessages(entries, 'fixture').map(row => row.messageId), ['u', 'new']);
  assert.deepEqual(sessionMessages(entries, 'fixture', null), []);
});

test('compaction and branch summaries stay in Pi context, not in history or page slots', () => {
  const summary = '## Summary\n\n<modified-files>\n/private/fixture.ts\n</modified-files>';
  const entries = [
    message('u', null, 'user', 'Первый вопрос'),
    message('a', 'u', 'assistant', 'Файл из обычного ответа: /public/fixture.ts'),
    { id: 'compact', parentId: 'a', type: 'compaction', firstKeptEntryId: 'a', summary },
    { id: 'branch', parentId: 'compact', type: 'branch_summary', summary },
    message('u2', 'branch', 'user', 'Следующий вопрос'),
  ];
  const rows = sessionMessages(entries, 'fixture');
  assert.deepEqual(rows.map(row => row.messageId), ['u', 'a', 'u2']);
  assert.match(rows[1].text, /\/public\/fixture\.ts/);
  assertChain(rows);
  const newest = sessionMessagePage(entries, 'fixture', undefined, null, 1);
  assert.deepEqual(newest.messages, rows.slice(-1));
  assert.equal(newest.nextCursor, 'u2');
  const older = sessionMessagePage(entries, 'fixture', undefined, newest.nextCursor, 2);
  assert.deepEqual(older.messages, rows.slice(0, 2));
  assert.equal(older.hasMore, false);
  assert.equal(entries[2].summary, summary);
  assert.equal(entries[3].summary, summary);
});

test('tool calls/results and thinking-only replies remain readable', () => {
  const rows = sessionMessages([
    message('u', null, 'user', 'Проверка'),
    message('a', 'u', 'assistant', [{ type: 'toolCall', id: 'call', name: 'read', arguments: { path: 'fixture.txt' } }]),
    message('tool', 'a', 'toolResult', [{ type: 'text', text: 'Содержимое fixture' }]),
    message('think', 'tool', 'assistant', [{ type: 'thinking', thinking: 'Обдумываю результат' }]),
  ], 'fixture');
  assert.match(rows[1].text, /Инструмент: read/);
  assert.match(rows[2].text, /Содержимое fixture/);
  assert.equal(rows[3].content[0].type, 'think');
  assertChain(rows);
});

test('damaged cyclic parent links terminate without duplicating messages', () => {
  const rows = sessionMessages([
    message('a', 'b', 'user', 'A'), message('b', 'a', 'assistant', 'B'),
  ], 'fixture');
  assert.equal(rows.length, 2);
  assert.equal(new Set(rows.map(row => row.messageId)).size, 2);
  assertChain(rows);
});

test('JSONL import keeps Unicode text, latest name and tolerates a partial final line', async t => {
  const directory = await fs.mkdtemp(path.join(os.tmpdir(), 'egorov-transcript-test-'));
  t.after(() => fs.rm(directory, { recursive: true, force: true }));
  const file = path.join(directory, 'fixture.jsonl');
  const entries = [
    { type: 'session', id: 'fixture', version: 3, timestamp: '2026-01-01T12:00:00.000Z' },
    message('u', null, 'user', 'Привет\u2028мир'),
    message('a', 'u', 'assistant', [{ type: 'text', text: 'Ответ' }]),
    { type: 'session_info', id: 'name', parentId: 'a', name: 'Тестовый диалог' },
  ];
  await fs.writeFile(file, entries.map(entry => JSON.stringify(entry)).join('\n') + '\n{"type":');
  const result = await readSession(file);
  assert.equal(result.title, 'Тестовый диалог');
  assert.equal(result.messages[0].text, 'Привет\u2028мир');
  assert.equal(result.messages.length, 2);
  assertChain(result.messages);
});

test('context edits leave the original history intact', () => {
  const rows = sessionMessages([
    message('u', null, 'user', [{ type: 'text', text: 'Смотри' }, { type: 'image', mimeType: 'image/png', data: 'aGVsbG8=' }]),
    { id: 'edit', parentId: 'u', type: 'context_edit', targetId: 'u', replacement: { content: 'Исправленный текст' } },
    { id: 'drop', parentId: 'edit', type: 'context_edit', targetId: 'gone', replacement: null },
    message('gone', 'drop', 'assistant', 'Скрытый черновик'),
    { id: 'spent', parentId: 'gone', type: 'usage', kind: 'turn', provider: 'anthropic', model: 'test', usage: { totalTokens: 12, cost: { total: 0.01 } } },
    { id: 'level', parentId: 'spent', type: 'thinking_level_change', thinkingLevel: 'high' },
  ], 'fixture');
  const user = rows.find(row => row.messageId === 'u');
  assert.equal(user.text, 'Смотри');
  assert.equal(user.content[0].image_file.filepath, 'data:image/png;base64,aGVsbG8=');
  assert.equal(rows.find(row => row.messageId === 'gone').text, 'Скрытый черновик');
  assert.equal(rows.some(row => row.messageId === 'spent' || row.messageId === 'level'), false);
  assert.equal(rows.some(row => row.messageId === 'edit' || row.messageId === 'drop'), false);
  assertChain(rows);
});

test('a label is a prefix until a later empty label clears it', () => {
  const marked = sessionMessages([
    message('u', null, 'user', 'Вопрос'),
    { id: 'mark', parentId: 'u', type: 'label', targetId: 'u', label: 'важно' },
  ], 'fixture');
  assert.equal(marked[0].text, '[важно] Вопрос');
  const cleared = sessionMessages([
    message('u', null, 'user', 'Вопрос'),
    { id: 'mark', parentId: 'u', type: 'label', targetId: 'u', label: 'важно' },
    message('a', 'mark', 'assistant', 'Ответ'),
    message('side', 'a', 'user', 'Другая ветка'),
    { id: 'clear', parentId: 'side', type: 'label', targetId: 'u' },
  ], 'fixture', 'a');
  assert.equal(cleared.find(row => row.messageId === 'u').text, 'Вопрос');
  assert.equal(cleared.some(row => row.text.includes('важно')), false);
});

test('answer markdown stays its own part, and a tool call copies as a fenced block', () => {
  const [row] = sessionMessages([
    message('a', null, 'assistant', [
      { type: 'text', text: 'Смотри код:\n\n```js\nconst n = 1;\n```' },
      { type: 'toolCall', id: 'c', name: 'read', arguments: { path: 'a.txt' } },
    ]),
  ], 'fixture');
  const texts = row.content.filter(part => part.type === 'text').map(part => part.text.value);
  assert.equal(texts[0], 'Смотри код:\n\n```js\nconst n = 1;\n```');
  assert.match(texts[1], /```json/);
  assert.match(texts[1], /Инструмент: read/);
});

test('a user image is a rendered file, not a lost placeholder', () => {
  const [row] = sessionMessages([
    message('u', null, 'user', [{ type: 'image', mimeType: 'image/png', data: 'aGVsbG8=' }]),
  ], 'fixture');
  assert.equal(row.text, '');
  assert.equal(row.content.length, 1);
  assert.equal(row.content[0].type, 'image_file');
  assert.match(row.content[0].image_file.filepath, /^data:image\/png;base64,aGVsbG8=$/);
});

test('image coordinate hints stay in the raw transcript but not in projected user messages', () => {
  const hint = '[Image: original 2370x470, displayed at 2000x397. Multiply coordinates by 1.19 to map to original image.]';
  const image = { type: 'image', mimeType: 'image/png', data: 'aGVsbG8=' };
  const entries = [
    message('u', null, 'user', [{ type: 'text', text: `вот\n\n${hint}` }, image]),
    message('u2', 'u', 'user', [{ type: 'text', text: hint }, image]),
    message('u3', 'u2', 'user', [{ type: 'text', text: hint }]),
    message('u4', 'u3', 'user', [image, { type: 'text', text: 'Подпись со словами [Image: original] и [Изображение].' }]),
  ];
  const [caption, onlyImage, withoutImage, literal] = sessionMessages(entries, 'fixture');
  assert.equal(caption.text, 'вот');
  assert.equal(caption.content[1].text.value, 'вот');
  assert.equal(onlyImage.text, '');
  assert.deepEqual(onlyImage.content.map(part => part.type), ['image_file']);
  assert.equal(withoutImage.text, hint);
  assert.equal(literal.text, 'Подпись со словами [Image: original] и [Изображение].');
  assert.equal(entries[1].message.content[0].text, hint);
});

test('final frame uses Pi message ids when the turn was saved, and restores the draft when it was not', () => {
  const saved = sessionMessages([
    message('u', null, 'user', 'Вопрос'),
    message('a', 'u', 'assistant', 'Ответ'),
  ], 'session-1');
  const done = buildChatFinal({ messages: saved, conversationId: 'session-1', title: 'Вопрос', persisted: true });
  assert.equal(done.runMessages.map(row => row.messageId).join(','), 'u,a');
  assert.equal(done.requestMessage.messageId, 'u');
  assert.equal(done.responseMessage.messageId, 'a');
  assert.equal(done.earlyAbort, undefined);
  const rejected = buildChatFinal({ messages: saved, conversationId: 'session-1', userText: 'Вопрос', error: 'Запрос отклонён', persisted: false });
  assert.equal(rejected.earlyAbort, true);
  assert.equal(rejected.requestMessage.text, 'Вопрос');
  assert.equal(rejected.runMessages, undefined);
});
