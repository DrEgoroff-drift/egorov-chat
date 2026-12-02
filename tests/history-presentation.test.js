const test = require('node:test');
const assert = require('node:assert/strict');
const { mock } = require('node:test');

test('chat badges classify titles locally; Jira gets a short display title without renaming', async () => {
  const {historyBadge} = await import('../ui/src/historyBadge.js');
  const samples = [['Задачки','task'],['Делаем интерфейс для ПИ','code'],['Еженедельный отчёт','report'],['Найти пользователя','search'],['Красивый кейс','design'],['Привет','chat'],['https://example.com/guide','link']];
  samples.forEach(([title,kind])=>assert.equal(historyBadge(title).kind,kind));
  assert.equal(historyBadge('https://jira.example.com/browse/TEST-1736').title,'TEST-1736 · Jira');
  assert.equal(historyBadge('Claude · Поиск кейса').title,'Поиск кейса');
  assert.equal(historyBadge('\n  Название\nПрочий текст').title,'Название');
});
test('relative times never round into a future hour/day and handle corrupt timestamps', async t => {
  const {relative} = await import('../ui/src/api.js');
  const now = Date.now();
  mock.method(Date,'now',()=>now);
  t.after(()=>mock.restoreAll());
  const original = Object.getOwnPropertyDescriptor(globalThis, 'localStorage');
  Object.defineProperty(globalThis, 'localStorage', {configurable:true,value:{getItem:()=>null}});
  t.after(()=>original ? Object.defineProperty(globalThis,'localStorage',original) : delete globalThis.localStorage);
  assert.equal(relative(now-59.9*60000),'59м');
  assert.equal(relative(now-23.9*3600000),'23ч');
  assert.equal(relative(now+60000),'сейчас');
  assert.equal(relative(NaN),'—');
});
