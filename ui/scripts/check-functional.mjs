// Проверка основных сценариев тонкого интерфейса на фикстурном стенде.
// Запуск: node ui/scripts/check-functional.mjs 9351
import { connect } from '../../tests/ui-cdp.mjs';

const port = Number(process.argv[2] || 9351);
const client = await connect(port);
const results = [];
const check = (name, value) => results.push(`${value ? 'ok' : 'ПРОВАЛ'} — ${name}`);

try {
  const base = await client.evaluate('location.origin');
  await client.call('Page.reload');
  await new Promise(resolve => setTimeout(resolve, 4000));
  await client.call('Page.navigate', { url: `${base}/c/11111111-1111-4111-8111-111111111111` });
  await new Promise(resolve => setTimeout(resolve, 2500));

  const type = (selector, text) => client.evaluate(`(() => { const i = document.querySelector(${JSON.stringify(selector)}); if (!i) return false; const setter = Object.getOwnPropertyDescriptor(window.HTMLInputElement.prototype, 'value').set; setter.call(i, ${JSON.stringify(text)}); i.dispatchEvent(new Event('input', { bubbles: true })); return true; })()`);

  check('поле поиска работает', await type('.pi-history-search input', 'test a'));
  await new Promise(resolve => setTimeout(resolve, 900));
  check('поиск переключает счётчик', String(await client.evaluate(`document.querySelector('.pi-history-count')?.textContent`)).includes('поиск'));

  await client.evaluate(`document.querySelector('.pi-history-search button')?.click(), true`);
  await new Promise(resolve => setTimeout(resolve, 500));
  check('очистка поиска возвращает список', await client.evaluate(`document.querySelectorAll('.pi-chat-link').length > 0`));

  await client.evaluate(`[...document.querySelectorAll('.pi-chat-delete')].pop()?.click(), true`);
  await new Promise(resolve => setTimeout(resolve, 500));
  check('удаление спрашивает подтверждение', await client.evaluate(`Boolean(document.querySelector('.pi-delete-confirm'))`));
  await client.evaluate(`[...document.querySelectorAll('.pi-delete-confirm button')][0]?.click(), true`);
  await new Promise(resolve => setTimeout(resolve, 400));
  check('отмена закрывает подтверждение', await client.evaluate(`!document.querySelector('.pi-delete-confirm')`));

  await client.evaluate(`document.dispatchEvent(new KeyboardEvent('keydown', { key: 'j', metaKey: true, bubbles: true })), true`);
  await new Promise(resolve => setTimeout(resolve, 600));
  check('терминал открывается по ⌘J', await client.evaluate(`Boolean(document.querySelector('.pi-terminal'))`));
  await client.evaluate(`document.querySelector('.pi-terminal button')?.click(), true`);
  await new Promise(resolve => setTimeout(resolve, 400));
  check('терминал закрывается', await client.evaluate(`!document.querySelector('.pi-terminal')`));

  await client.evaluate(`document.querySelector('.pi-sidebar-account')?.click(), true`);
  await new Promise(resolve => setTimeout(resolve, 900));
  check('настройки открываются', await client.evaluate(`Boolean(document.querySelector('.pi-pref-aside'))`));

  console.log(results.join('\n'));
  process.exitCode = results.some(line => line.startsWith('ПРОВАЛ')) ? 1 : 0;
} finally {
  client.close();
}
