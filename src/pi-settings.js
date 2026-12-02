const fs = require('node:fs/promises');
const crypto = require('node:crypto');
const schema = require('./pi-settings-schema.json');
const forbidden = new Set(['__proto__', 'constructor', 'prototype']);
const MASK = '••••••';
const secretKey = /^(api[-_]?key|.*token|secret|password|authorization|cookie|credential|headers|env)$/i;
function redact(value, key = '') {
  if (secretKey.test(key) && typeof value !== 'number' && typeof value !== 'boolean') return MASK;
  if (Array.isArray(value)) return value.map(item => redact(item));
  if (value && typeof value === 'object') return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, redact(v, k)]));
  if (typeof value === 'string') {
    if (/^(?:sk-|Bearer\s)/i.test(value)) return MASK;
    if (/^https?:\/\//.test(value)) {
      try { const url = new URL(value); if (url.password || url.username || url.search) return MASK; } catch {}
    }
  }
  return value;
}
function revision(raw) { return crypto.createHash('sha256').update(raw).digest('hex'); }
async function snapshot(file) {
  let raw = '{}';
  try { raw = await fs.readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  return { settings: redact(JSON.parse(raw)), revision: revision(raw), schema };
}
function validatePatch(patch) {
  if (!patch || typeof patch !== 'object' || Array.isArray(patch)) throw new Error('Ожидаются изменения настроек');
  for (const [name, value] of Object.entries(patch)) {
    const field = schema.find(field => field.name === name);
    if (!field || name.split('.').some(part => forbidden.has(part))) throw new Error(`Неизвестная настройка: ${name}`);
    if (JSON.stringify(value).includes(MASK)) throw new Error('Скрытые секреты менять через эту форму нельзя');
    if (value === null) continue; // Unset => Pi default.
    if (field.options.length && !field.type.includes('boolean') && !field.type.includes('number') && !field.options.includes(value)) throw new Error(`Недопустимое значение: ${name}`);
    if (field.type === 'boolean' && typeof value !== 'boolean') throw new Error(`Нужен boolean: ${name}`);
    if (field.type === 'string' && typeof value !== 'string') throw new Error(`Нужна строка: ${name}`);
    if (field.type === 'number' && (!Number.isSafeInteger(value) || value < 0)) throw new Error(`Нужно неотрицательное целое: ${name}`);
    if (['array', 'string[]'].includes(field.type) && !Array.isArray(value)) throw new Error(`Нужен массив: ${name}`);
    if (field.type === 'string[]' && value.some(item => typeof item !== 'string')) throw new Error(`Нужен массив строк: ${name}`);
    if (field.type === 'object' && (!value || typeof value !== 'object' || Array.isArray(value))) throw new Error(`Нужен объект: ${name}`);
  }
}
async function savePatch(file, patch, expectedRevision) {
  validatePatch(patch);
  let raw = '{}';
  try { raw = await fs.readFile(file, 'utf8'); } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (revision(raw) !== expectedRevision) throw new Error('Настройки изменены другим окном. Обновите форму перед сохранением.');
  const settings = JSON.parse(raw);
  for (const [name, value] of Object.entries(patch)) {
    const parts = name.split('.');
    let target = settings;
    for (const part of parts.slice(0, -1)) {
      if (!target[part] || typeof target[part] !== 'object' || Array.isArray(target[part])) target[part] = {};
      target = target[part];
    }
    if (value === null) delete target[parts.at(-1)];
    else target[parts.at(-1)] = value;
  }
  // Backup and atomic replace. Unedited plugin settings and secrets stay byte-for-value intact.
  await fs.writeFile(`${file}.desktop-backup-${Date.now()}`, raw, { mode: 0o600 });
  const temporary = `${file}.${crypto.randomUUID()}.tmp`;
  await fs.writeFile(temporary, JSON.stringify(settings, null, 2) + '\n', { mode: 0o600 });
  await fs.rename(temporary, file);
  return snapshot(file);
}
module.exports = { snapshot, savePatch, redact, validatePatch };
