// Run against the real isolated test app after opening a TEST BUTTONS session.
import assert from 'node:assert/strict';
import { c, wait, click, type, record } from './buttons-driver.mjs';
try {
  assert.ok((await c.evaluate(`document.querySelector('.pi-header-title p')?.textContent`)).startsWith('TEST BUTTONS'));
  assert.equal(await c.evaluate(`document.querySelector('#prompt-textarea').value`), '');
  await click('Настройки Pi');
  await click('Навыки');
  await wait(`document.querySelectorAll('[role="dialog"] section button').length>0`, 35000);
  const command = await c.evaluate(`(()=>{const b=[...document.querySelectorAll('[role="dialog"] section button')].find(e=>e.querySelector('p')?.textContent.startsWith('/'));const text=b.querySelector('p').textContent;b.click();return text;})()`);
  await wait(`document.querySelector('#prompt-textarea').value===${JSON.stringify(command+' ')}`, 4000);
  assert.equal(await c.evaluate(`document.querySelector('[data-testid="send-button"]').disabled`), false);
  assert.equal(await c.evaluate(`!!document.querySelector('[role="dialog"]')`), false);
  await record('Навыки — вставка команды после исправления', 'PASS', {command});
  await type('#prompt-textarea', '');
  await click('Настройки Pi');
  await c.call('Input.dispatchKeyEvent', {type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await c.call('Input.dispatchKeyEvent', {type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});
  await wait(`!document.querySelector('[role="dialog"]')`);
  await record('Закрытие настроек Escape', 'PASS');
  await click('Pi');
  await wait(`!!document.querySelector('[aria-label="Pi — локальное окружение"]')`);
  await click('Настройки и подключения Pi');
  await wait(`!!document.querySelector('[role="dialog"]')`);
  await click('‹ Назад');
  await click('Диалоги');
  await record('Pi / настройки из боковой панели / Диалоги', 'PASS');
} finally {c.close();}
