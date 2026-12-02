// Requires the isolated tests/ui-preview.cjs window on 9340; never targets the working app.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { connect } from './ui-cdp.mjs';
const c=await connect(9340);
const wait=async expression=>{
  const end=Date.now()+5000;
  while(Date.now()<end){if(await c.evaluate(expression))return;await new Promise(r=>setTimeout(r,50));}
  throw new Error(`UI condition failed: ${expression}`);
};
const search=async value=>c.evaluate(`(()=>{const el=document.querySelector('[aria-label="Поиск по чатам"]');Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(el,${JSON.stringify(value)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
const screenshot=async name=>{const {data}=await c.call('Page.captureScreenshot',{format:'png'});await fs.writeFile(`/tmp/pi-desktop-debug/${name}.png`,Buffer.from(data,'base64'));};
try{
  await wait(`document.querySelectorAll('.pi-chat-row').length===8`);
  assert.equal(await c.evaluate(`document.querySelectorAll('.pi-project-group').length`),2);
  assert.equal(await c.evaluate(`!!document.querySelector('[data-testid="composer-surface"] select[aria-label="Модель Pi"]')`),true);
  assert.equal(await c.evaluate(`getComputedStyle(document.querySelector('.prose')).fontSize`),'14px');
  assert.equal(await c.evaluate(`document.querySelector('[aria-label="Управление Pi"]').getBoundingClientRect().height<=54`),true);
  assert.equal(await c.evaluate(`document.querySelectorAll('[data-testid="regenerate-generation-button"]').length`),0);
  assert.equal(await c.evaluate(`getComputedStyle(document.querySelector('[data-kind="code"]')).color===getComputedStyle(document.querySelector('[data-kind="task"]')).color`),false);
  await screenshot('ui-compact-dark');
  await c.evaluate(`document.querySelector('.pi-chat-delete').click()`);
  assert.equal(await c.evaluate(`document.querySelector('[role="alertdialog"]').textContent.includes('без возможности восстановления')`),true);
  await c.evaluate(`document.querySelector('[role="alertdialog"] button').click()`);
  await search('slow');await wait(`document.querySelector('[role="status"]')?.textContent==='Поиск…'`);
  await new Promise(r=>setTimeout(r,300)); // ensure the deliberately delayed fixture request started
  await search('Задачки');await wait(`document.querySelectorAll('.pi-chat-row').length===1 && document.querySelector('.pi-chat-title')?.textContent==='Задачки на продукты'`);
  await new Promise(r=>setTimeout(r,850)); // stale "slow" response must not replace the new result
  assert.equal(await c.evaluate(`document.querySelector('.pi-chat-title')?.textContent`),'Задачки на продукты');
  await search('error');await wait(`document.querySelector('[role="alert"]')?.textContent.includes('Поиск недоступен')`);
  await search('');await wait(`document.querySelectorAll('.pi-chat-row').length===8`);
  await c.evaluate(`document.querySelectorAll('.pi-chat-link')[1].click()`);
  await wait(`location.pathname.endsWith('000000000002') && document.querySelector('[data-testid="composer-surface"] select[aria-label="Модель Pi"]') && !document.querySelector('select[aria-label="Модель Pi"]').disabled`);
  assert.equal(await c.evaluate(`document.querySelectorAll('select[aria-label="Модель Pi"]').length`),1);
  await c.evaluate(`document.querySelector('[aria-label="Прикрепить файлы"]').click()`);
  await wait(`document.querySelector('[data-pi-dock]')?.textContent.includes('preview.md')`);
  await c.evaluate(`document.querySelector('[aria-label="Убрать preview.md"]').click()`);
  await c.evaluate(`document.querySelector('[aria-label="Настройки Pi"]').click()`);
  await wait(`!!document.querySelector('[role="dialog"]')`);
  await c.evaluate(`(()=>{const buttons=[...document.querySelectorAll('[aria-label="Разделы настроек"] button')];buttons.find(b=>/Оформление|Внешний вид/.test(b.textContent))?.click();})()`);
  await wait(`[...document.querySelectorAll('[role="dialog"] button')].some(b=>b.textContent==='Бумага')`);
  await c.evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent==='Бумага').click()`);
  await wait(`document.documentElement.dataset.egorovSkin==='paper'`);
  await c.evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(b=>b.textContent.includes('Назад')).click()`);
  assert.equal(await c.evaluate(`getComputedStyle(document.querySelector('[data-kind="code"]')).color`),'rgb(69, 110, 166)');
  await wait(`document.getAnimations().every(a=>a.playState!=='running' || a.effect?.getTiming().iterations===Infinity)`);
  await screenshot('ui-compact-light');
  await c.call('Emulation.setDeviceMetricsOverride',{width:900,height:700,deviceScaleFactor:1,mobile:false});
  assert.equal(await c.evaluate(`(()=>{const e=document.querySelector('.pi-composer-tools');return e.scrollWidth<=e.clientWidth;})()`),true);
  assert.equal(await c.evaluate(`document.documentElement.scrollWidth<=innerWidth`),true);
  await screenshot('ui-compact-narrow');
  console.log('PASS: fixture history, grouping, search race/error/recovery, delete warning, composer portal after navigation, attachment removal, theme switch, 900px layout. No Pi process or real data accessed.');
} finally {c.close();}
