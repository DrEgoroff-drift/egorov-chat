const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const test = require('node:test');
const { forkSavedAnswer, prefixThroughAnswer } = require('../src/answer-fork');
const { readSession } = require('../src/session-transcript');
const { listSessionSummaries } = require('../src/session-catalog');

const timestamp = '2023-10-12T12:00:00.000Z';
const message = (id, parentId, role, fields) => ({ type: 'message', timestamp, id, parentId, message: { role, ...fields } });
const user = message('u', null, 'user', { content: [{ type: 'image', data: 'aA==', mimeType: 'image/png' }] });
const one = message('a', 'u', 'assistant', { content: 'Первый ответ' });
const aside = message('aside', 'u', 'assistant', { content: 'Ответ из другой ветки' });
const calls = message('call', 'a', 'assistant', { content: [{ type: 'text', text: 'Проверю' }, {type:'toolCall', id:'t1'}, {type:'toolCall',id:'t2'}] });
const useful = message('r1', 'call', 'toolResult', {toolCallId:'t1'});
const paired = message('r2', 'r1', 'toolResult', {toolCallId:'t2'});
const later = message('later', 'r2', 'assistant', { content:'Поздний ответ' });

test('fork keeps the active ancestry and paired tool results, never younger messages or other branches', () => {
  const history = [user, one, aside, calls, useful, paired, later];
  assert.deepEqual(prefixThroughAnswer(history, 'a'), [user, one]);
  assert.deepEqual(prefixThroughAnswer(history, 'call'), [user, one, calls, useful, paired]);
  assert.throws(() => prefixThroughAnswer(history, 'aside'), /не найден/);
  assert.throws(() => prefixThroughAnswer(history, 'u'), /не найден/);
  assert.throws(() => prefixThroughAnswer([user, one, calls, useful], 'call'), /результаты инструментов/);
  assert.throws(() => prefixThroughAnswer([calls], 'call'), /непрерывную/);
});

test('saved fork is an independent recent session in the same working folder', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(),'answer-fork-'));
  t.after(() => fs.rm(root, {recursive:true, force:true}));
  const sourcePath = path.join(root,'old.jsonl');
  const header = {type:'session', id:'old', version:3, timestamp, cwd:root};
  const original = [header, user, one, calls, useful, paired, later].map(entry=>JSON.stringify(entry)).join('\n')+'\n';
  await fs.writeFile(sourcePath, original);
  const source = {...await readSession(sourcePath, {project:false}), path:sourcePath};
  const {conversationId} = await forkSavedAnswer(root, source, 'a');
  const summaries = await listSessionSummaries(root, {days:1});
  assert.deepEqual(summaries.map(row => row.sessionId), [conversationId]);
  const fork = await readSession(summaries[0].path);
  assert.equal(fork.header.parentSession, await fs.realpath(sourcePath));
  assert.equal(fork.header.cwd, root);
  assert.deepEqual(fork.entries.slice(1,-1), [user, one]);
  assert.equal(fork.entries.at(-1).parentId, 'a');
  assert.equal(await fs.readFile(sourcePath,'utf8'), original);
});
