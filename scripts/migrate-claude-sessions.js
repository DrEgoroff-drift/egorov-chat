#!/usr/bin/env node
const fs = require('fs/promises');
const fsSync = require('fs');
const path = require('path');
const os = require('os');

const agentDir = path.join(os.homedir(), '.pi', 'agent');
const importsDir = path.join(agentDir, 'imports');

async function collectJsonlFiles(directory) {
  let entries;
  try { entries = await fs.readdir(directory, { withFileTypes: true }); } catch (_) { return []; }
  const files = [];
  for (const entry of entries) {
    const filePath = path.join(directory, entry.name);
    if (entry.isDirectory()) files.push(...await collectJsonlFiles(filePath));
    else if (entry.isFile() && entry.name.endsWith('.jsonl') && !entry.name.endsWith('progress.jsonl')) files.push(filePath);
  }
  return files;
}

function isoTimestamp(value, fallback) {
  if (typeof value === 'number') return new Date(value < 10_000_000_000 ? value * 1000 : value).toISOString();
  const parsed = value ? new Date(value) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : new Date(fallback).toISOString();
}

function messageTimestamp(value, fallback) {
  const parsed = Date.parse(isoTimestamp(value, fallback));
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

function textBlocks(content) {
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  if (!Array.isArray(content)) return [];
  return content.flatMap((block) => {
    if (typeof block === 'string') return [{ type: 'text', text: block }];
    if (block.type === 'text') return [{ type: 'text', text: block.text || '' }];
    if (block.type === 'thinking') return [{ type: 'thinking', thinking: block.thinking || block.text || '' }];
    if (block.type === 'redacted_thinking') return [{ type: 'thinking', thinking: '', redacted: true }];
    if (block.type === 'image' && block.source?.data) return [{ type: 'image', data: block.source.data, mimeType: block.source.media_type || 'image/png' }];
    if (block.type === 'tool_use') return [{ type: 'toolCall', id: block.id || `imported-${Date.now()}`, name: block.name || 'tool', arguments: block.input || {} }];
    return [];
  });
}

function makeUsage(usage) {
  if (!usage) return undefined;
  const input = usage.input_tokens || usage.input || 0;
  const output = usage.output_tokens || usage.output || 0;
  const cacheRead = usage.cache_read_input_tokens || usage.cacheRead || 0;
  const cacheWrite = usage.cache_creation_input_tokens || usage.cacheWrite || 0;
  return { input, output, cacheRead, cacheWrite, totalTokens: input + output + cacheRead + cacheWrite, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } };
}

async function convert(filePath) {
  const raw = await fs.readFile(filePath, 'utf8');
  const records = raw.split(/\r?\n/).filter(Boolean).map((line) => { try { return JSON.parse(line); } catch (_) { return null; } }).filter(Boolean);
  const firstWithCwd = records.find((record) => record.cwd);
  const cwd = firstWithCwd?.cwd || os.homedir();
  const sessionId = firstWithCwd?.sessionId || path.basename(filePath, '.jsonl');
  const safeCwd = `--${cwd.replace(/^[/\\]/, '').replace(/[/:\\]/g, '-')}--`;
  const destinationDir = path.join(agentDir, 'sessions', safeCwd);
  const destination = path.join(destinationDir, `claude-${path.basename(filePath)}`);
  if (fsSync.existsSync(destination)) return 'skipped';

  const entries = [];
  let parentId = null;
  let title;
  const append = (message, timestamp, extra = {}) => {
    const id = `${Math.random().toString(16).slice(2, 10)}${entries.length.toString(16).padStart(2, '0')}`;
    entries.push({ type: 'message', id, parentId, timestamp: isoTimestamp(timestamp, Date.now()), message, ...extra });
    parentId = id;
  };

  for (const record of records) {
    if (record.type === 'custom-title' && record.customTitle) title = record.customTitle;
    if (!['user', 'assistant'].includes(record.type) || !record.message) continue;
    const source = record.message;
    const timestamp = messageTimestamp(record.timestamp, Date.now());
    if (record.type === 'user' && Array.isArray(source.content)) {
      const userBlocks = textBlocks(source.content.filter((block) => block.type !== 'tool_result'));
      const results = source.content.filter((block) => block.type === 'tool_result');
      if (userBlocks.length) append({ role: 'user', content: userBlocks, timestamp }, timestamp);
      for (const block of results) append({ role: 'toolResult', toolCallId: block.tool_use_id || 'imported-tool', toolName: 'imported-tool', content: textBlocks(block.content || block.text || ''), isError: Boolean(block.is_error), timestamp }, timestamp);
      continue;
    }
    const content = textBlocks(source.content);
    if (!content.length) continue;
    append({ role: record.type, content, api: 'anthropic-messages', provider: 'anthropic', model: source.model || record.requestedModel || 'imported', usage: makeUsage(source.usage) || { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } }, stopReason: source.stop_reason || 'stop', timestamp }, timestamp);
  }

  if (!entries.length) return 'skipped';
  if (title) {
    const id = `${Math.random().toString(16).slice(2, 10)}${entries.length.toString(16).padStart(2, '0')}`;
    entries.push({ type: 'session_info', id, parentId, timestamp: new Date().toISOString(), name: title });
  }
  await fs.mkdir(destinationDir, { recursive: true });
  const header = { type: 'session', version: 3, id: sessionId, timestamp: entries[0].timestamp, cwd, source: 'claude-code-import' };
  await fs.writeFile(destination, `${JSON.stringify(header)}\n${entries.map((entry) => JSON.stringify(entry)).join('\n')}\n`, 'utf8');
  return 'converted';
}

(async () => {
  const files = await collectJsonlFiles(importsDir);
  let converted = 0, skipped = 0, errors = 0;
  for (let index = 0; index < files.length; index += 1) {
    try { if (await convert(files[index]) === 'converted') converted += 1; else skipped += 1; }
    catch (error) { errors += 1; process.stderr.write(`${files[index]}: ${error.message}\n`); }
    if ((index + 1) % 25 === 0 || index + 1 === files.length) process.stdout.write(`processed ${index + 1}/${files.length}\n`);
  }
  process.stdout.write(JSON.stringify({ total: files.length, converted, skipped, errors }) + '\n');
})().catch((error) => { console.error(error); process.exitCode = 1; });
