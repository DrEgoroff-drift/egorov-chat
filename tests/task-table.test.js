const test = require('node:test');
const assert = require('node:assert/strict');

test('Markdown tables preserve task columns, links and status in the active renderer', async () => {
  const { blocks } = await import('../ui/src/markdown.js');
  const [table] = blocks([
    '| Ключ | Задача | Ответственный | Статус |', '| --- | --- | --- | --- |',
    '| [TEST-12](https://example.invalid/TEST-12) | **Проверка** | Андрей | В работе |',
  ].join('\n'));
  assert.equal(table.type, 'table');
  assert.deepEqual(table.head, ['Ключ', 'Задача', 'Ответственный', 'Статус']);
  assert.match(table.rows[0][0], /href="https:\/\/example\.invalid\/TEST-12"/);
  assert.deepEqual(table.rows[0].slice(1), ['<strong>Проверка</strong>', 'Андрей', 'В работе']);
});

test('ordinary tables and incomplete Markdown remain readable', async () => {
  const { blocks } = await import('../ui/src/markdown.js');
  assert.deepEqual(blocks('| Статья | Бюджет |\n| --- | --- |\n| Доставка | 100 |'), [
    { type:'table', head:['Статья', 'Бюджет'], rows:[['Доставка', '100']] },
  ]);
  assert.deepEqual(blocks('| Только заголовок |'), [{ type:'p', html:'| Только заголовок |' }]);
});
