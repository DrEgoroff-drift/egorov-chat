const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');

const SELF_PATH = '/v0/resource/plugins/cpa-user-quota/me';
const DEFAULT_BASE_URL = 'http://127.0.0.1:8317';

function readJson(file, fallback = {}) {
  try { return JSON.parse(fs.readFileSync(file, 'utf8')); } catch { return fallback; }
}

function firstNonEmpty(...values) {
  return values.find(value => typeof value === 'string' && value.trim())?.trim();
}

function resolveConnection(agentDir) {
  const config = readJson(path.join(agentDir, 'cliproxyapi.json'));
  const auth = readJson(path.join(agentDir, 'auth.json')).cliproxyapi || {};
  let refresh = {};
  try { refresh = JSON.parse(typeof auth.refresh === 'string' ? auth.refresh : '{}'); } catch { /* use config/default */ }
  const baseUrl = firstNonEmpty(
    process.env.CLIPROXYAPI_BASE_URL,
    config.baseUrl,
    refresh.baseUrl,
    DEFAULT_BASE_URL,
  );
  const apiKey = firstNonEmpty(process.env.CLIPROXYAPI_API_KEY, config.apiKey, auth.access, auth.key);
  if (!apiKey) return null;
  return { rootOrigin: new URL(baseUrl).origin, apiKey };
}

function number(value) {
  return typeof value === 'number' && Number.isFinite(value) ? value : 0;
}

function parseQuota(payload) {
  if (!payload || typeof payload !== 'object' || typeof payload.key !== 'string') {
    throw new Error('Неожиданный ответ сервиса расходов');
  }
  return {
    name: typeof payload.name === 'string' ? payload.name : undefined,
    spendUsd: number(payload.spend_usd),
    unpricedRecords: number(payload.unpriced_records),
    onSubscription: payload.on_subscription === true,
    modelSpend: Array.isArray(payload.model_spend) ? payload.model_spend
      .filter(row => row && typeof row.model === 'string')
      .map(row => ({
        model: row.model,
        requests: number(row.requests),
        tokens: number(row.tokens),
        inputTokens: number(row.input_tokens),
        outputTokens: number(row.output_tokens),
        cacheReadTokens: number(row.cache_read_tokens),
        cacheWriteTokens: number(row.cache_write_tokens),
        reasoningTokens: number(row.reasoning_tokens),
        costUsd: number(row.cost_usd),
        priced: row.priced === true,
        lastSeen: typeof row.last_seen === 'string' ? row.last_seen : '',
      })) : [],
    windows: Array.isArray(payload.models) ? payload.models
      .filter(row => row && typeof row.model === 'string')
      .map(row => ({
        model: row.model,
        window: typeof row.window === 'string' ? row.window : '',
        resetsAt: typeof row.resets_at === 'string' ? row.resets_at : '',
        requestsUsed: number(row.requests_used),
        tokensUsed: number(row.tokens_used),
        costUsedUsd: number(row.cost_used_usd),
        requestLimit: typeof row.request_limit === 'number' ? row.request_limit : null,
        tokenLimit: typeof row.token_limit === 'number' ? row.token_limit : null,
        costLimitUsd: typeof row.cost_limit_usd === 'number' ? row.cost_limit_usd : null,
        enforcement: typeof row.enforcement === 'string' ? row.enforcement : '',
      })) : [],
  };
}

async function fetchQuota(agentDir, signal) {
  const connection = resolveConnection(agentDir);
  if (!connection) throw new Error('CLIProxyAPI не подключён');
  const response = await fetch(`${connection.rootOrigin}${SELF_PATH}`, {
    headers: {
      Authorization: `Bearer ${connection.apiKey}`,
      Accept: 'application/json',
      'X-Pi-Client': 'egorov-chat',
      'User-Agent': `pi (${process.platform}; node/${process.versions.node}; ${process.arch})`,
      ...(process.env.PIBOX_CONFINED ? { 'X-Pibox': process.env.PIBOX_CONFINED } : {}),
    },
    signal,
    redirect: 'manual',
  });
  if (response.status === 401) throw new Error('CLIProxyAPI отклонил ключ');
  if (response.status === 404) throw new Error('Сервис расходов недоступен');
  if (!response.ok) throw new Error(`CLIProxyAPI: HTTP ${response.status}`);
  return parseQuota(await response.json());
}

module.exports = { SELF_PATH, fetchQuota, parseQuota, resolveConnection };
