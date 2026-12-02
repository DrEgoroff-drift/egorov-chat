import {recoverDelivery} from './recoverDelivery.js';
const bridge = () => (typeof window !== 'undefined' ? window.piDesktop : undefined);

export async function getJson(path, options) {
  const response = await fetch(path, options);
  const text = await response.text();
  const body = text ? JSON.parse(text) : {};
  if (!response.ok) throw new Error(body.error || `HTTP ${response.status}`);
  return body;
}

const pick = (item, ...keys) => keys.map(key => item?.[key]).find(value => value !== undefined && value !== null);

// Загружаем весь каталог: период в сайдбаре не должен скрывать метаданные открытого диалога.
export async function listSessions() {
  const api = bridge();
  let rows;
  if (api?.listSessions) {
    try { rows = await api.listSessions({ days: 0 }); } catch { /* Fall back to HTTP. */ }
  }
  rows ??= (await getJson('/api/convos?days=0')).conversations || [];
  return rows.map(row => ({
    id: pick(row, 'sessionId', 'conversationId', 'id'),
    title: pick(row, 'sessionName', 'title', 'name') || 'Без названия',
    preview: pick(row, 'lastMessage', 'preview') || '',
    lastAnswer: row.lastAnswer || '',
    cwd: pick(row, 'cwd', 'workspace', 'project') || '',
    updatedAt: pick(row, 'updatedAt', 'mtime', 'modifiedAt', 'createdAt') || '',
  })).filter(row => row.id).sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
}

export const history = (id, before = '', signal) =>
  getJson(`/api/pi/history?conversationId=${encodeURIComponent(id)}${before ? `&before=${encodeURIComponent(before)}` : ''}`, { signal });

export async function deleteSession(id) {
  const api = bridge();
  if (!api?.deleteSession) throw new Error('Удаление сессий недоступно');
  return api.deleteSession(id);
}

export const quota = () => getJson('/api/pi/quota');

export const workspace = async () => {
  const api = bridge();
  if (!api?.getWorkspace) return '';
  try { return (await api.getWorkspace()) || ''; } catch { return ''; }
};

export const request = async (command, conversationId) => {
  const api = bridge();
  if (!api?.request) throw new Error('IPC-мост Pi недоступен');
  return api.request(command, conversationId || 'new');
};

// Ответ приходит как SSE-поток поверх POST: строки `data: {json}`.
export async function chat({ conversationId, text, attachments = [], quickChat=false, signal, onMessage, onFinal, onRecovering }) {
  const id=crypto.randomUUID();
  let finalSeen=false, rejected=false, previous;
  try {
  const response = await fetch('/api/agents/chat', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ conversationId, text, ...(quickChat&&{piQuickChat:true}), piCompact:1, piDeliveryId:id, initialResponse:{messageId:id}, piHistoryLimit: 40, ...(attachments.length ? { piAttachments: attachments } : {}) }),
    signal,
  });
  if (!response.ok || !response.body) {
    rejected=!response.ok;
    const body = await response.text().catch(() => '');
    throw new Error(body || `HTTP ${response.status}`);
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    let cut;
    while ((cut = buffer.indexOf('\n\n')) >= 0) {
      const chunk = buffer.slice(0, cut);
      buffer = buffer.slice(cut + 2);
      const line = chunk.split('\n').find(row => row.startsWith('data:'));
      if (!line) continue;
      let frame;
      try { frame = JSON.parse(line.slice(5).trim()); } catch { continue; }
      if (frame.final) {finalSeen=true;onFinal(frame);}
      else if (frame.message) {
        if(frame.piDelta){
          if(!previous?.pi)throw Error('Нет начального снимка ответа');
          const text=previous.text+frame.text;
          frame={...frame,text,response:text,pi:{...frame.pi,answer:previous.pi.answer+frame.pi.answer,steps:frame.pi.steps??previous.pi.steps}};
        }
        previous=frame;onMessage(frame);
      }
      else if (frame.error) {finalSeen=true;onFinal({ ...frame, final: true, terminalStatus: 'error' });}
    }
  }
  } catch(error) { if(rejected || signal?.aborted)throw error; }
  if(!finalSeen) await recoverDelivery(id,{get:p=>getJson(p,{signal:AbortSignal.timeout(5000)}),onMessage,onFinal,onRecovering});
}

export function money(value) {
  const number = Number(value);
  return Number.isFinite(number) ? `$${number.toFixed(2)}` : '—';
}

export function relative(iso) {
  const stamp = iso ? new Date(iso).getTime() : NaN;
  if (!Number.isFinite(stamp) || stamp <= 0) return '—';
  const minutes = Math.floor(Math.max(0, Date.now() - stamp) / 60000);
  if (minutes < 1) return t('сейчас','now');
  if (minutes < 60) return `${minutes}${t('м','m')}`;
  const hours = Math.floor(minutes / 60);
  return hours < 24 ? `${hours}${t('ч','h')}` : `${Math.floor(hours / 24)}${t('д','d')}`;
}

export const uiLocale = () => localStorage.getItem('pi-language') === 'en' ? 'en-US' : 'ru-RU';
export const t = (ru, en) => uiLocale() === 'en-US' ? en : ru;
export function clock(iso) {
  if (!iso) return '';
  const preference = localStorage.getItem('pi-clock') || 'system';
  const options = { hour: '2-digit', minute: '2-digit', ...(preference === '12h' ? { hourCycle:'h12' } : preference === '24h' ? { hourCycle:'h23' } : {}) };
  return new Date(iso).toLocaleTimeString(uiLocale(), options);
}

export function dayTitle(iso) {
  const date = iso ? new Date(iso) : new Date();
  const today = new Date();
  const text = date.toLocaleDateString(uiLocale(), { day:'numeric',month:'long' });
  return date.toDateString() === today.toDateString() ? `${t('Сегодня','Today')}, ${text}` : text;
}

export async function todos() {
  const api = bridge();
  if (!api?.todos) throw new Error('Хранилище задач недоступно');
  return api.todos();
}

export async function changeTodo(op) {
  const api = bridge();
  if (!api?.changeTodo) throw new Error('Хранилище задач недоступно');
  return api.changeTodo(op);
}

export function onTodos(handler) {
  const api = bridge();
  return api?.onTodos ? api.onTodos(handler) : () => {};
}

export async function chooseTodoVault() {
  return bridge()?.chooseTodoVault?.();
}

const relativeFormats = Object.fromEntries(['en-US','ru-RU'].map(locale=>[locale,new Intl.RelativeTimeFormat(locale,{numeric:'auto'})]));

// «1 секунду назад», «54 секунды назад» — как в заголовках сообщений эталона.
export function ago(iso, relativeDays = 0) {
  if (!iso) return '';
  const seconds = (Date.now() - new Date(iso).getTime()) / 1000;
  if (!Number.isFinite(seconds)) return '';
  const relativeFormat=relativeFormats[uiLocale()];
  if (seconds < 60) return t('сейчас','now');
  if (seconds < 3600) return relativeFormat.format(-Math.round(seconds / 60), 'minute');
  if (seconds < 86400) return relativeFormat.format(-Math.floor(seconds / 3600), 'hour');
  if (seconds < relativeDays * 86400) return relativeFormat.format(-Math.floor(seconds / 86400), 'day');
  return new Date(iso).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short' });
}

// Картинки сообщения: из сохранённых частей контента или из вложений отправки.
export function imagesOf(row) {
  if (Array.isArray(row?.images) && row.images.length) return row.images;
  return (row?.content || [])
    .map(part => {
      if (part?.type === 'image_file' && part.image_file) {
        return { name: part.image_file.filename || 'Скриншот.png', src: part.image_file.filepath || '' };
      }
      if (part?.type === 'image_url' && part.image_url?.url) {
        return { name: 'Скриншот.png', src: part.image_url.url };
      }
      return null;
    })
    .filter(image => image && image.src);
}

export async function searchSessions(needle, project) {
  const api = bridge();
  let rows = [];
  if (api?.searchSessions) {
    rows = await api.searchSessions(needle, project) || [];
  } else {
    rows = (await listSessions()).filter(row => `${row.title} ${row.cwd}`.toLowerCase().includes(String(needle).toLowerCase()));
  }
  return rows.map(row => ({
    id: pick(row, 'sessionId', 'conversationId', 'id'),
    title: pick(row, 'sessionName', 'title', 'name') || 'Без названия',
    preview: pick(row, 'snippet', 'preview', 'lastMessage', 'title') || '',
    matchId: row.matchId,
    cwd: pick(row, 'cwd', 'workspace', 'project') || '',
    updatedAt: pick(row, 'updatedAt', 'mtime', 'modifiedAt', 'createdAt') || '',
  })).filter(row => row.id);
}
