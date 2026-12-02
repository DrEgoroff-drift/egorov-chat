const fs = require('fs');
const fsp = require('fs/promises');
const path = require('path');

const cache = new Map();

async function* jsonlLines(input) {
  let pending = '';
  for await (const chunk of input) {
    pending += chunk;
    const lines = pending.split('\n');
    pending = lines.pop();
    yield* lines;
  }
  if (pending) yield pending;
}

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter((part) => part && ['text', 'output_text'].includes(part.type))
    .map((part) => part.text || part.value || '').join(' ');
}

function messageTime(entry) {
  const value = entry.timestamp ?? entry.message?.timestamp;
  const time = typeof value === 'number' ? value : Date.parse(value);
  return Number.isFinite(time) ? time : 0;
}

async function readSessionSummary(filePath) {
  let input;
  try {
    const stat = await fsp.stat(filePath);
    const signature = `${stat.mtimeMs}:${stat.size}`;
    const previous = cache.get(filePath);
    if (previous?.signature === signature) return previous.summary;

    input = fs.createReadStream(filePath, { encoding: 'utf8' });
    const lines = jsonlLines(input);
    let header;
    let name = '';
    let preview = '';
    const parents = new Map(), replies = new Map();
    let leaf, legacyAnswer = '';
    let firstPrompt = '';
    let sourceId;
    let imported = false;
    let subagent = path.basename(filePath).startsWith('claude-agent-');
    let userMessageCount = 0;
    let updatedAt = 0;
    for await (const line of lines) {
      if (!line.trim()) continue;
      let entry;
      try { entry = JSON.parse(line); } catch (_) { continue; } // A live final line may be incomplete.
      if (entry.type === 'session' && !header) header = entry;
      if (entry.type === 'session_info' && typeof entry.name === 'string') name = entry.name;
      if (entry.type === 'custom' && entry.customType === 'claude-code-import') {
        imported = true;
        const data = entry.data || {};
        sourceId = data.sourceSessionId;
        if (/[/\\]subagents[/\\]/.test(data.sourcePath || '')) subagent = true;
      }
      if (entry.type !== 'session' && entry.id) { parents.set(entry.id, entry.parentId); leaf = entry.id; }
      if (entry.type !== 'message') continue;
      const message = entry.message || {};
      if (!['user', 'assistant'].includes(message.role)) continue;
      updatedAt = Math.max(updatedAt, messageTime(entry));
      const text = textOf(message.content).trim();
      if (text) preview = text.slice(0, 240);
      if (message.role === 'assistant' && text && !['error','aborted','toolUse'].includes(message.stopReason)) {
        const reply = text.slice(0, 240);
        if (entry.id) replies.set(entry.id, reply); else legacyAnswer = reply;
      }
      if (message.role !== 'user') continue;
      const attachment = Array.isArray(message.content) && message.content.some(
        (part) => part && ['image', 'audio', 'file'].includes(part.type),
      );
      if (!text && !attachment) continue;
      userMessageCount += 1;
      if (!firstPrompt) firstPrompt = text || '[Вложение]';
      if (!text && attachment) preview = '[Вложение]';
    }
    if (!header?.id) return null;
    subagent ||= /^Claude · субагент ·/i.test(name);
    if (header.parentSession) updatedAt = Math.max(updatedAt, Date.parse(header.timestamp) || 0);
    const cwd = header.cwd || 'Без рабочей папки';
    const legacyId = header.source === 'claude-code-import' && path.basename(filePath).startsWith('claude-')
      ? path.basename(filePath, '.jsonl').slice('claude-'.length) : undefined;
    let lastAnswer = legacyAnswer;
    const visited = new Set();
    for (let id=leaf; id && !visited.has(id); id=parents.get(id)) {
      if (replies.has(id)) { lastAnswer=replies.get(id); break; }
      visited.add(id);
    }
    const summary = {
      path: filePath,
      cwd,
      project: path.basename(cwd) || cwd,
      sessionId: header.id,
      sourceId: subagent ? header.id : sourceId || legacyId || header.id,
      name: name || firstPrompt.slice(0, 160) || 'Новая сессия',
      preview,
      lastAnswer,
      createdAt: Date.parse(header.timestamp) || updatedAt,
      updatedAt,
      userMessageCount,
      subagent,
      imported,
      size: stat.size,
    };
    cache.set(filePath, { signature, summary });
    return summary;
  } catch (_) {
    return null;
  } finally {
    input?.destroy();
  }
}

async function collectSessionFiles(directory) {
  const result = [];
  try {
    for (const entry of await fsp.readdir(directory, { withFileTypes: true })) {
      const file = path.join(directory, entry.name);
      if (entry.isDirectory()) result.push(...await collectSessionFiles(file));
      else if (entry.isFile() && entry.name.endsWith('.jsonl')) result.push(file);
    }
  } catch (_) { /* Session directories can disappear during archival. */ }
  return result;
}

function historyCutoff(now = new Date(), days = 3) {
  const cutoff = new Date(now);
  cutoff.setHours(0, 0, 0, 0);
  cutoff.setDate(cutoff.getDate() - (days - 1));
  return cutoff.getTime();
}

async function listSessionSummaries(directory, { now = new Date(), days = 3 } = {}) {
  const files = await collectSessionFiles(directory);
  const liveFiles = new Set(files);
  for (const file of cache.keys()) if (!liveFiles.has(file)) cache.delete(file);
  const cutoff = days === Infinity ? -Infinity : historyCutoff(now, days);
  const unique = new Map();
  // Bound open file descriptors; no need to load images or tools into memory.
  for (let offset = 0; offset < files.length; offset += 12) {
    const batch = await Promise.all(files.slice(offset, offset + 12).map(readSessionSummary));
    for (const row of batch) {
      if (!row || !row.userMessageCount || row.subagent || row.updatedAt < cutoff) continue;
      const previous = unique.get(row.sourceId);
      if (!previous || row.updatedAt > previous.updatedAt ||
          (row.updatedAt === previous.updatedAt && row.imported && !previous.imported)) {
        unique.set(row.sourceId, row);
      }
    }
  }
  return [...unique.values()].sort((a, b) => b.updatedAt - a.updatedAt || a.path.localeCompare(b.path));
}

async function deleteSessionFile(sessionsRoot, sessionId) {
  if (!sessionId || typeof sessionId !== 'string' || sessionId.includes('/') || sessionId.includes('\\')) {
    throw new Error('Диалог не найден');
  }
  const root = path.resolve(sessionsRoot);
  let target;
  for (const file of await collectSessionFiles(root)) {
    const summary = await readSessionSummary(file);
    if (summary?.sessionId === sessionId) { target = path.resolve(file); break; }
  }
  if (!target || (target !== root && !target.startsWith(`${root}${path.sep}`))) throw new Error('Диалог не найден');
  await fsp.unlink(target);
  cache.delete(target);
  return target;
}

async function findTextHit(file, needle, signal) {
  const parents = new Map(), hits = new Map();
  let leaf, legacy;
  const input = fs.createReadStream(file, { encoding:'utf8', signal });
  try {
    for await (const line of jsonlLines(input)) {
      let e; try { e = JSON.parse(line); } catch { continue; }
      if (!e || e.type === 'session') continue;
      if (e.id) { parents.set(e.id,e.parentId); leaf=e.id; }
      if (e.type !== 'message' || !['user','assistant'].includes(e.message?.role)) continue;
      const text = textOf(e.message.content), at = text.toLocaleLowerCase().indexOf(needle);
      if (at < 0) continue;
      const snippet = (at > 45 ? '…' : '') + text.slice(Math.max(0,at-45),at+needle.length+75).replace(/\s+/g,' ').trim();
      if (e.id) hits.set(e.id,snippet); else legacy={snippet};
    }
  } finally { input.destroy(); }
  while (leaf && parents.has(leaf)) {
    if (hits.has(leaf)) return { matchId:leaf, snippet:hits.get(leaf) };
    const next=parents.get(leaf); parents.delete(leaf); leaf=next;
  }
  return legacy;
}

async function searchSessionText(directory, query, { limit = 40, project, signal } = {}) {
  const needle = String(query || '').trim().toLocaleLowerCase();
  if (needle.length < 2) return [];
  const hits = [];
  const summaries = await listSessionSummaries(directory,{days:Infinity});
  for (const summary of summaries) {
    if (signal?.aborted) return [];
    if (project && project !== '*' && summary.cwd !== project && !summary.cwd.startsWith(project.replace(/[/\\]+$/,'') + path.sep)) continue;
    let hit;
    try { hit=await findTextHit(summary.path,needle,signal); } catch { if(signal?.aborted)return []; }
    if (!hit && !`${summary.name} ${summary.project} ${summary.cwd}`.toLocaleLowerCase().includes(needle)) continue;
    hits.push({...summary,...hit});
    if (hits.length >= limit) break;
  }
  return hits;
}

async function rememberChat(directory, { project, title, sessionId }) {
  const name = String(title || '').replace(/\s+/g, ' ').trim().slice(0, 160);
  if (!name || !sessionId) return false;
  await fsp.mkdir(directory, { recursive: true });
  const file = path.join(directory, 'MEMORY.md');
  let existing = '';
  try { existing = await fsp.readFile(file, 'utf8'); } catch { existing = ''; }
  if (existing.includes(sessionId) && existing.includes(name.slice(0, 80))) return false;
  if (!existing) await fsp.writeFile(file, '# Egorov Chat\n\n');
  const stamp = new Date().toISOString().slice(0, 16);
  await fsp.appendFile(file, `- ${stamp} · ${project || 'проект'} · ${name} · ${sessionId}\n`);
  return true;
}

module.exports = { historyCutoff, listSessionSummaries, readSessionSummary, collectSessionFiles, deleteSessionFile, searchSessionText, rememberChat };
