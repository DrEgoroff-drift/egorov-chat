// Display-only metadata; original Pi entries and projected text remain untouched.
function completedDuration(message) {
  const duration = message.durationMs;
  if (message.role === 'assistant' && !['error', 'aborted'].includes(message.stopReason) &&
      Number.isFinite(duration) && duration > 0) return duration;
}

function outputSpeed(message, duration) {
  const output = message.usage?.output;
  if (!Number.isFinite(output) || output <= 0 || duration === undefined) return undefined;
  const speed = output / duration * 1000;
  return Number.isFinite(speed) ? speed : undefined;
}

function messageActivity(message = {}, id = 'message') {
  const content = typeof message.content === 'string' ? [{ type:'text', text:message.content }] : Array.isArray(message.content) ? message.content : [];
  const steps = [];
  for (const [index, part] of content.entries()) {
    if (part?.type === 'thinking' && (part.thinking || part.redacted)) steps.push({
      id: `${id}:thinking:${index}`, kind: 'thinking', name: 'Рассуждения',
      text: part.redacted ? 'Скрыто провайдером' : part.thinking, status: 'done',
    });
    if (part?.type === 'toolCall') steps.push({
      id: part.id || `${id}:tool:${index}`, kind: 'tool', name: part.name || 'Инструмент',
      input: part.arguments ?? {}, status: part.argumentsError ? 'error' : 'pending',
      ...(part.argumentsError ? { error: part.argumentsError } : {}),
    });
  }
  if (message.role === 'toolResult') steps.push({
    id: message.toolCallId || id, kind: 'tool', name: message.toolName || 'Инструмент',
    output: content, status: message.isError ? 'error' : 'done',
    ...(message.nestedCalls ? { nestedCalls: message.nestedCalls } : {}),
  });
  if (message.role === 'bashExecution') steps.push({
    id, kind: 'tool', name: 'bash', input: { command: message.command || '' },
    output: [{type:'text', text:message.output || ''}], status: message.cancelled ? 'aborted' : message.exitCode ? 'error' : 'done',
  });
  const stopped = message.stopReason === 'aborted';
  const error = message.role === 'assistant' && !stopped && typeof message.errorMessage === 'string' && message.errorMessage.trim();
  if (error) steps.push({ id: `${id}:error`, kind: 'error', name: 'Ошибка Pi', status: 'error', error });
  const answer = message.role === 'assistant'
    ? content.filter(p => ['text','output_text'].includes(p?.type)).map(p => typeof p.text === 'string' ? p.text : p.text?.value || '')
        .filter(text => !error || (text.trim() !== error && text.trim() !== `Ошибка Pi: ${error}`)).join('\n\n')
    : '';
  const durationMs = completedDuration(message);
  const speed = outputSpeed(message, durationMs);
  return { kind: message.role || 'note', ...(message.role === 'assistant' && message.stopReason === 'stop' && !message.errorMessage && { completedReply: true, replyProvider: message.provider }), steps, answer: [answer, stopped ? 'Остановлено' : ''].filter(Boolean).join('\n\n'), ...(speed !== undefined && { speed }), ...(durationMs !== undefined && { durationMs }) };
}

function mergeSteps(target, incoming) {
  for (const step of incoming) {
    const at = target.findIndex(old => old.id === step.id);
    if (at < 0) target.push(step);
    else {
      const old = target[at];
      // A late assistant toolCall must not reset a completed result to pending.
      target[at] = { ...old, ...step, status: old.output && step.status === 'pending' ? old.status : step.status };
    }
  }
}

function liveActivity() {
  const steps = [];
  const answers = [];
  let thinking = '', text = '', phase = 0, speed;
  return {
    update(record) {
      const event = record.assistantMessageEvent || {};
      if (record.type === 'message_update') {
        if (event.type === 'thinking_delta') thinking += event.delta || '';
        if (event.type === 'text_delta') text += event.delta || '';
      } else if (record.type === 'tool_execution_start') {
        // The reasoning segment preceding a tool is no longer the active step.
        // Keep it in details, but do not let its tail mask the running tool.
        if (thinking) {
          mergeSteps(steps, [{id:`live-${phase}:thinking:0`,kind:'thinking',name:'Рассуждения',text:thinking,status:'done'}]);
          thinking = '';
        }
        mergeSteps(steps, [{id:record.toolCallId,kind:'tool',name:record.toolName,input:record.args,status:'running'}]);
      } else if (record.type === 'tool_execution_end') {
        mergeSteps(steps, [{id:record.toolCallId,kind:'tool',output:record.result?.content || [],status:record.isError?'error':'done'}]);
      } else if (record.type === 'message_end' && !['user','system'].includes(record.message?.role)) {
        const projected = messageActivity(record.message, `live-${phase}`);
        mergeSteps(steps, projected.steps);
        if (projected.answer) answers.push(projected.answer);
        if (projected.speed !== undefined) speed = projected.speed;
        if (record.message.role === 'assistant') { thinking = ''; text = ''; phase++; }
      }
    },
    snapshot() {
      return {kind:'live', steps:[...steps, ...(thinking ? [{id:`live-${phase}:thinking:0`,kind:'thinking',name:'Рассуждения',text:thinking,status:'running'}] : [])], answer:[...answers,text].filter(Boolean).join('\n\n'), ...(speed !== undefined && { speed })};
    },
  };
}
module.exports = { messageActivity, liveActivity };
