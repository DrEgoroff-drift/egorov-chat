const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const DEFAULT_LOG = path.join(os.tmpdir(), 'egorov-chat-debug.log');
const MAX_BYTES = 5 * 1024 * 1024;
const enabled = process.env.EGOROV_DEBUG !== '0' && process.env.EGOROV_DEBUG !== 'false';
const logPath = process.env.EGOROV_DEBUG_LOG || DEFAULT_LOG;

function redact(value, key = '') {
  if (Array.isArray(value)) return value.map(item => redact(item, key));
  if (!value || typeof value !== 'object') {
    if (/key|token|secret|password|authorization|cookie|credential/i.test(key)) return '[redacted]';
    if (typeof value === 'string') {
      return value
        .replace(/Bearer\s+\S+/gi, 'Bearer [redacted]')
        .replace(/sk-[A-Za-z0-9._-]+/g, '[redacted]')
        .slice(0, 500);
    }
    return value;
  }
  return Object.fromEntries(Object.entries(value).map(([childKey, childValue]) => {
    if (/content|message|text|prompt|arguments|data|images|stderr/i.test(childKey)) return [childKey, '[omitted]'];
    return [childKey, redact(childValue, childKey)];
  }));
}

function rotateIfNeeded() {
  try {
    if (fs.statSync(logPath).size > MAX_BYTES) fs.renameSync(logPath, `${logPath}.previous`);
  } catch { /* The log is best effort. */ }
}

function diagnosticLog(event, fields = {}) {
  if (!enabled) return;
  try {
    rotateIfNeeded();
    fs.mkdirSync(path.dirname(logPath), { recursive: true });
    fs.appendFileSync(logPath, `${JSON.stringify({
      timestamp: new Date().toISOString(),
      pid: process.pid,
      event,
      ...redact(fields),
    })}\n`, 'utf8');
  } catch { /* Diagnostics must never break the app. */ }
}

module.exports = { diagnosticLog, enabled, logPath };
