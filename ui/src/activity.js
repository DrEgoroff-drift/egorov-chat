// Порт activity.ts: разделение сообщения на шаги и видимую часть.
const labels = {
  bash: 'Команда в терминале', read: 'Чтение файла', write: 'Запись файла', edit: 'Изменение файла',
  grep: 'Поиск в файлах', find: 'Поиск файла', ls: 'Список файлов',
  web_search: 'Поиск в интернете', fetch_content: 'Чтение страницы',
};

export function splitActivity(message) {
  const info = message?.isCreatedByUser ? undefined : message?.pi;
  if (!info || (!info.steps?.length && info.kind !== 'live')) return { steps: [], visible: message };
  const images = (message.content || []).filter(part => part?.type === 'image_file');
  const content = [
    ...(info.kind === 'toolResult' ? [] : images),
    ...(info.answer ? [{ type: 'text', text: { value: info.answer } }] : []),
  ];
  return {
    steps: info.steps || [],
    visible: content.length ? { ...message, content, text: info.answer } : null,
  };
}

export function mergeActivity(messages) {
  const steps = new Map();
  for (const message of messages) {
    for (const step of splitActivity(message).steps) {
      const old = steps.get(step.id);
      steps.set(step.id, { ...old, ...step, status: old?.output && step.status === 'pending' ? old.status : step.status });
    }
  }
  return [...steps.values()];
}

export function activityGroups(steps, live) {
  const running = [], pending = [], errors = [], rest = [];
  for (const step of steps) {
    if (live && step.status === 'running') running.push(step);
    else if (live && step.status === 'pending') pending.push(step);
    else if (step.status === 'error') errors.push(step);
    else rest.push(step);
  }
  return { active: [...running.reverse(), ...pending], errors: errors.reverse(), rest };
}

export function stepCount(count) {
  const mod100 = count % 100;
  const mod10 = count % 10;
  return `${count} ${mod100 >= 11 && mod100 <= 14 ? 'шагов' : mod10 === 1 ? 'шаг' : mod10 >= 2 && mod10 <= 4 ? 'шага' : 'шагов'}`;
}

export function stepLabel(step) {
  if (step.kind === 'thinking') return 'Рассуждения';
  const name = step.name || 'Инструмент';
  return labels[name] || labels[String(name).split('.').at(-1) || ''] || name;
}

export function stepHint(step) {
  const input = step.input;
  if (!input || typeof input !== 'object') return '';
  const hint = input.path || input.url || input.query || input.pattern || input.command;
  if (!hint) return '';
  const text = String(hint);
  return text.length > 70 ? `…${text.slice(-70)}` : text;
}

// Строка текущего шага в живом блоке: то же поведение, что в эталоне.
export function liveLine(steps = []) {
  const { active } = activityGroups(steps, true);
  const step = active[0] || steps.at(-1);
  if (!step) return 'Ожидаю ответ модели';
  if (step.kind === 'thinking') {
    const clean = String(step.text || '').replace(/\s+/g, ' ').trim();
    if (!clean) return 'Рассуждаю';
    return clean.length > 96 ? `…${clean.slice(-96)}` : clean;
  }
  const hint = stepHint(step);
  return hint ? `${stepLabel(step)} · ${hint}` : stepLabel(step);
}
