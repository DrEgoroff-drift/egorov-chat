const fs = require('node:fs/promises');
const path = require('node:path');
const { randomUUID, randomBytes } = require('node:crypto');

function prefixThroughAnswer(entries, entryId) {
  const byId = new Map(entries.filter(entry => entry.type !== 'session' && entry.id).map(entry => [entry.id, entry]));
  const branch = [];
  const seen = new Set();
  let id = [...byId.keys()].at(-1);
  while (id != null) {
    const entry = byId.get(id);
    if (!entry || seen.has(id)) throw new Error('Не удалось прочитать непрерывную историю диалога');
    seen.add(id);
    branch.push(entry);
    id = entry.parentId;
  }
  branch.reverse();
  let end = branch.findIndex(entry => entry.id === entryId && entry.type === 'message' && entry.message?.role === 'assistant');
  if (end < 0) throw new Error('Ответ не найден в сохранённой истории диалога');

  // A saved assistant turn with tool calls must keep their paired results. Do
  // not include a later answer or user message, or accidentally rerun a tool.
  const content = branch[end].message.content;
  const pending = new Set(Array.isArray(content) ? content.filter(part => part?.type === 'toolCall').map(part => part.id) : []);
  while (pending.size) {
    const entry = branch[++end];
    if (!entry || entry.type === 'compaction' || entry.type === 'branch_summary' ||
        (entry.type === 'message' && (entry.message?.role !== 'toolResult' || !pending.delete(entry.message.toolCallId)))) {
      throw new Error('Ветка станет доступна, когда сохранятся результаты инструментов');
    }
  }
  return branch.slice(0, end + 1);
}

async function forkSavedAnswer(sessionsRoot, source, entryId) {
  const prefix = prefixThroughAnswer(source.entries, entryId);
  const [root, original] = await Promise.all([fs.realpath(sessionsRoot), fs.realpath(source.path)]);
  const relative = path.relative(root, original);
  if (relative === '..' || relative.startsWith(`..${path.sep}`) || path.isAbsolute(relative)) throw new Error('Исходный диалог находится вне хранилища Pi');
  const id = randomUUID();
  const timestamp = new Date().toISOString();
  const file = path.join(path.dirname(original), `${timestamp.replace(/[:.]/g, '-')}_${id}.jsonl`);
  const staged = `${file}.tmp`;
  const header = { type: 'session', version: source.header.version, id, timestamp, cwd: source.header.cwd, parentSession: original };
  const occupied = new Set(prefix.map(entry => entry.id));
  let nameId;
  do { nameId = randomBytes(4).toString('hex'); } while (occupied.has(nameId));
  const name = { type: 'session_info', id: nameId, parentId: prefix.at(-1).id, timestamp, name: `Ветка · ${source.title.slice(0, 140)}` };
  const handle = await fs.open(staged, 'wx', 0o600);
  try {
    try { await handle.writeFile([header, ...prefix, name].map(entry => JSON.stringify(entry)).join('\n') + '\n'); }
    finally { await handle.close(); }
    await fs.rename(staged, file);
  } finally { await fs.rm(staged, { force: true }); }
  return { conversationId: id };
}

module.exports = { forkSavedAnswer, prefixThroughAnswer };
