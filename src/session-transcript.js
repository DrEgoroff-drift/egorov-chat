const fsp = require('node:fs/promises');
const { messageActivity } = require('./pi-activity');

function textOf(content) {
  if (typeof content === 'string') return content;
  if (!Array.isArray(content)) return '';
  return content.filter(part => part && ['text', 'output_text'].includes(part.type))
    .map(part => typeof part.text === 'string' ? part.text : part.text?.value || part.value || '').join('');
}

function imagePart(part) {
  if (!part || part.type !== 'image' || typeof part.data !== 'string' || typeof part.mimeType !== 'string') return null;
  if (!/^image\/[a-z0-9.+-]+$/i.test(part.mimeType)) return null;
  const data = part.data.replace(/\s/g, '');
  if (!data || data.length > 12 * 1024 * 1024 || !/^[A-Za-z0-9+/]+=*$/.test(data)) return null;
  return {
    type: 'image_file',
    image_file: { file_id: 'pi', filename: 'Изображение', filepath: `data:${part.mimeType};base64,${data}`, width: 0, height: 0 },
  };
}

// The host appends this coordinate hint for the model. Keep it in the raw session,
// but omit it from the UI projection when a real image is rendered.
const imageCoordinateHint = /(?:^|\r?\n)[ \t]*\[Image: original \d+[x×]\d+,\s+displayed at \d+[x×]\d+\.\s+Multiply coordinates by \d+(?:\.\d+)? to map to original image\.\][ \t\r\n]*$/u;

function toolLine(part) {
  const error = part.argumentsError ? `\n\n${part.argumentsError}` : '';
  return `**Инструмент: ${part.name || 'tool'}**\n\n\`\`\`json\n${JSON.stringify(part.arguments ?? {}, null, 2)}\n\`\`\`${error}`;
}

/** Readable transcript plus the structured parts rendered by Egorov AI. */
function projectMessage(message) {
  if (!message || message.role === 'system') return null;
  if (message.role === 'bashExecution') {
    const note = message.excludeFromContext ? '\n\nНе входит в контекст модели' : '';
    const stopped = message.cancelled ? '\n\nОстановлено' : '';
    const text = `**Терминал**\n\n\`\`\`sh\n${message.command || ''}\n\`\`\`\n\n${message.output || ''}${note}${stopped}`;
    return { text, content: [{ type: 'text', text: { value: text } }] };
  }
  if (message.role === 'toolResult') {
    const parts = Array.isArray(message.content) ? message.content : [];
    const images = parts.map(imagePart).filter(Boolean);
    const nested = message.nestedCalls?.calls?.map(call => `${call.name} (${call.status})`).join(', ');
    const lines = [
      `**${message.isError ? 'Ошибка инструмента' : 'Результат'}: ${message.toolName || 'tool'}**`,
      textOf(message.content),
      nested ? `Вложенные вызовы: ${nested}` : '',
      message.nestedCalls && message.nestedCalls.complete === false ? 'Список вложенных вызовов неполный' : '',
    ].filter(Boolean);
    const text = lines.join('\n\n');
    return { text, content: [...images, { type: 'text', text: { value: text } }] };
  }
  if (!['user', 'assistant', 'custom'].includes(message.role)) return null;
  if (message.role === 'custom' && message.display === false) return null;
  const parts = typeof message.content === 'string' ? [{ type: 'text', text: message.content }] : message.content || [];
  const thinking = [];
  const images = [];
  const blocks = [];
  for (const part of parts) {
    if (!part) continue;
    if (part.type === 'thinking') {
      thinking.push({ type: 'think', think: part.redacted ? 'Рассуждение скрыто провайдером' : (part.thinking || '') });
    } else if (part.type === 'image') {
      const image = imagePart(part);
      if (image) images.push(image);
    } else if (part.type === 'text' || part.type === 'output_text') {
      const text = textOf([part]);
      if (text) blocks.push(text);
    } else if (part.type === 'toolCall') blocks.push(toolLine(part));
  }
  if (message.errorMessage && !blocks.some(block => block.includes(message.errorMessage))) blocks.push(`Ошибка Pi: ${message.errorMessage}`);
  if (message.stopReason === 'aborted' && !blocks.some(block => block.includes('Остановлено'))) blocks.push('Остановлено');
  const visibleBlocks = message.role === 'user' && images.length
    ? blocks.map(block => imageCoordinateHint.test(block) ? block.replace(imageCoordinateHint, '').trimEnd() : block).filter(Boolean)
    : blocks;
  const text = visibleBlocks.join('\n\n');
  const content = [
    ...thinking.filter(part => part.think),
    ...images,
    ...visibleBlocks.map(block => ({ type: 'text', text: { value: block } })),
  ];
  return { text, content };
}

function rawProjection(entry) {
  // These summaries are model context, not messages. Keep their entries in
  // the branch so we can still walk through them to the original conversation.
  if (entry.type === 'compaction' || entry.type === 'branch_summary') return null;
  if (['model_change', 'thinking_level_change', 'usage', 'label', 'context_edit', 'custom', 'session_info'].includes(entry.type)) return null;
  if (entry.type === 'custom_message') {
    if (!entry.display) return null;
    return projectMessage({ role: 'user', content: entry.content });
  }
  return projectMessage(entry.message);
}

function displayProjection(entry, { label = '' } = {}) {
  const projected = rawProjection(entry);
  if (!projected) return null;
  if (!label) return projected;
  const text = projected.text ? `[${label}] ${projected.text}` : `[${label}]`;
  const structured = projected.content.filter(part => part.type !== 'text');
  return { text, content: [...structured, { type: 'text', text: { value: text } }] };
}

/** Labels are file-order state. A later empty label clears the earlier one, including off the viewed branch. */
function activeLabels(entries) {
  const labels = new Map();
  for (const entry of entries) {
    if (entry.type !== 'label') continue;
    if (entry.label) labels.set(entry.targetId, entry.label);
    else labels.delete(entry.targetId);
  }
  return labels;
}

function displayText(entry) {
  const projected = displayProjection(entry);
  return projected ? projected.text : null;
}

/** Live bubble text, including reasoning that the settled message renders as its own part. */
function liveText(message) {
  const projected = projectMessage(message);
  if (!projected) return '';
  const thinking = projected.content.filter(part => part.type === 'think').map(part => part.think).filter(Boolean).join('\n\n');
  return [thinking ? `**Рассуждение**\n\n${thinking}` : '', projected.text].filter(Boolean).join('\n\n');
}

function activeBranch(entries, leafId) {
  const indexed = new Map(entries.filter(entry => entry.id && entry.type !== 'session').map(entry => [entry.id, entry]));
  const branch = [];
  const visited = new Set();
  let current = leafId === undefined ? [...indexed.values()].at(-1)?.id : leafId;
  while (current && indexed.has(current) && !visited.has(current)) {
    visited.add(current);
    const entry = indexed.get(current);
    branch.push(entry);
    current = entry.parentId;
  }
  return branch.reverse();
}

function sessionPickerSettings(entries, leafId) {
  let model, lastResponseModel, thinkingLevel;
  const branch = activeBranch(entries, leafId);
  for (let i = branch.length - 1; i >= 0; i--) {
    const entry = branch[i];
    if (!model && entry.type === 'model_change' && entry.provider && entry.modelId) {
      model = { provider: entry.provider, id: entry.modelId };
    }
    if (!thinkingLevel && entry.type === 'thinking_level_change' && entry.thinkingLevel) thinkingLevel = entry.thinkingLevel;
    const message = entry.message;
    if (!lastResponseModel && message?.role === 'assistant' && message.provider && message.model && !['error','aborted'].includes(message.stopReason)) {
      lastResponseModel = { provider: message.provider, id: message.model };
    }
    if (model && thinkingLevel) break;
  }
  // Keep an explicitly recorded selection: responses may name a physical model
  // behind a virtual one. Older chats without a selection can use their reply.
  return { model: model || lastResponseModel, thinkingLevel };
}

/** Active path retains pre-compaction history; hidden metadata never breaks message parents. */
function sessionMessages(entries, conversationId, leafId, page) {
  const branch = activeBranch(entries, leafId);
  const labels = activeLabels(entries);
  let selected = branch;
  let hasMore = false;
  let parentMessageId = '00000000-0000-0000-0000-000000000000';
  if (page) {
    const end = page.before ? branch.findIndex(entry => entry.id === page.before) : branch.length;
    if (end < 0) { const error = new Error('История ветки изменилась. Откройте диалог заново.'); error.status = 409; throw error; }
    const rows = [];
    // Only project the requested window, not every old tool result/image.
    for (let index=end-1;index>=0;index--) {
      const entry=branch[index];
      const projected=displayProjection(entry,{label:labels.get(entry.id)||''});
      if (!projected || (!projected.text && !projected.content.length)) continue;
      if (rows.length === page.limit) { parentMessageId=entry.id;hasMore=true;break; }
      rows.push({entry,projected});
    }
    selected=rows.reverse();
  }
  const messages = selected.flatMap(item => {
    const entry = page ? item.entry : item;
    const projected = page ? item.projected : displayProjection(entry, { label: labels.get(entry.id) || '' });
    if (!projected) return [];
    const message = entry.message || {};
    const isUser = message.role === 'user' || entry.type === 'custom_message';
    if (!projected.text && !projected.content.length) return [];
    const result = {
      messageId: entry.id, conversationId, parentMessageId,
      sender: isUser ? 'User' : 'Егоров', role: isUser ? 'user' : 'assistant',
      isCreatedByUser: isUser, text: projected.text,
      content: projected.content,
      pi: messageActivity(message, entry.id),
      createdAt: entry.timestamp || new Date(message.timestamp || 0).toISOString(),
      model: message.model || 'pi', endpoint: 'agents', unfinished: false,
    };
    parentMessageId = entry.id;
    return [result];
  });
  return page ? {messages,hasMore,nextCursor:hasMore ? messages[0]?.messageId : null} : messages;
}

function sessionMessagePage(entries, conversationId, leafId, before = null, limit = 40) {
  return sessionMessages(entries, conversationId, leafId, {before,limit});
}

function sessionTitle(entries, messages = []) {
  const name = [...entries].reverse().find(entry => entry.type === 'session_info' && entry.name)?.name;
  if (name) return name;
  return messages.find(message => message.isCreatedByUser)?.text.slice(0, 160) || 'Новая сессия';
}

function buildChatFinal({ messages, conversationId, title, error, aborted = false, userText = '', persisted = false, fallbackMessages = [] }) {
  const conversation = { conversationId, title: title || 'Новая сессия', endpoint: 'agents', model: 'pi' };
  if (!persisted) {
    return {
      final: true, earlyAbort: true, terminalStatus: 'error', conversation,
      requestMessage: {
        messageId: 'pi-unsent', conversationId, text: userText, isCreatedByUser: true, sender: 'User',
        content: [{ type: 'text', text: { value: userText } }],
      },
      responseMessage: null,
      ...(error ? { error: { message: String(error) }, piNotice: String(error) } : {}),
    };
  }
  const rows = Array.isArray(messages) && messages.length ? messages : fallbackMessages;
  return {
    final: true,
    terminalStatus: error ? 'error' : aborted ? 'aborted' : 'complete',
    conversation,
    requestMessage: [...rows].reverse().find(row => row.isCreatedByUser) || null,
    responseMessage: [...rows].reverse().find(row => !row.isCreatedByUser) || null,
    runMessages: rows,
    ...(error ? { error: { message: String(error) } } : {}),
  };
}

async function readSession(filePath, { project = true } = {}) {
  const entries = (await fsp.readFile(filePath, 'utf8')).split('\n').flatMap(line => {
    try { return [JSON.parse(line)]; } catch { return []; }
  });
  const header = entries.find(entry => entry.type === 'session') || {};
  const messages = project ? sessionMessages(entries, header.id) : [];
  const firstUser = !project ? entries.find(entry => entry.message?.role === 'user') : null;
  return { header, messages, entries, title: sessionTitle(entries, firstUser ? [{isCreatedByUser:true,text:textOf(firstUser.message.content)}] : messages) };
}
module.exports = { readSession, sessionMessages, sessionMessagePage, sessionPickerSettings, sessionTitle, textOf, liveText, buildChatFinal };
