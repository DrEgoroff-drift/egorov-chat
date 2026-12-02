// Display only: never change the session name or classify message contents.
export const badgeLabels = { task: 'Задачи', code: 'Разработка', report: 'Отчёты', search: 'Поиск', design: 'Дизайн', link: 'Ссылка', chat: 'Диалог' };

export function historyBadge(name = '') {
  const firstLine = name.split(/\r?\n/).map(s => s.trim()).find(Boolean)?.replace(/^Claude\s*·\s*/i, '') || 'Новый диалог';
  let title = firstLine;
  const isUrl = /^https?:\/\/\S+$/i.test(firstLine);
  if (isUrl) {
    try {
      const url = new URL(firstLine);
      const ticket = url.pathname.match(/\/browse\/([A-Z][A-Z0-9]*-\d+)/i);
      title = ticket ? `${ticket[1]} · Jira` : url.hostname + (url.pathname === '/' ? '' : url.pathname);
    } catch { /* Keep malformed links readable. */ }
  }
  const kind = rules.find(([, pattern]) => pattern.test(title))?.[0] || (isUrl ? 'link' : 'chat');
  return { title, kind };
}

const rules = [
  ['task', /тестир|тест визуала|задач|\bjira\b|\b[A-Z]+-\d+\b/i],
  ['code', /интерфейс|разработ|\b(?:ui|api|rpc)\b|(?:^|\P{L})код(?:$|\P{L})|баг|дебаг|исправ/iu],
  ['report', /отч[её]т|испытал|критерии|метрик|\bokr\b|аналитик/i],
  ['design', /дизайн|визуал|презентац|макет|логотип|кейс|иконк/i],
  ['search', /най[дт]|поищи|поиск|ищем|исслед/i],
];
