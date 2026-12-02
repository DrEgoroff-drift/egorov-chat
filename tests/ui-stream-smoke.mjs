// Isolated preview only: PI_PREVIEW_STREAM=1 electron tests/ui-preview.cjs --remote-debugging-port=9342
import assert from 'node:assert/strict';
import {connect} from './ui-cdp.mjs';
const c=await connect(9342);
const wait=async expression=>{const end=Date.now()+12000;while(Date.now()<end){if(await c.evaluate(expression))return;await new Promise(r=>setTimeout(r,100));}throw Error(`UI condition failed: ${expression}`);};
try {
  await wait(`document.querySelectorAll('.message-render').length===2 && !document.querySelector('[aria-label="Модель Pi"]')?.disabled`);
  const before=await c.evaluate(`({ids:[...document.querySelectorAll('.message-render')].map(e=>e.id),origin:performance.timeOrigin})`);
  await c.evaluate(`window.__streamSettled=false;window.piDesktop.onEvent(e=>{if(e.type==='agent_settled')window.__streamSettled=true;});const input=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(input,'TEST stream fixture');input.dispatchEvent(new Event('input',{bubbles:true}));`);
  await wait(`!document.querySelector('[data-testid="send-button"]').disabled`);
  await c.evaluate(`document.querySelector('[data-testid="send-button"]').click()`);
  await wait(`document.querySelectorAll('.message-render').length===4 && [...document.querySelectorAll('.message-render .prose')].some(e=>e.textContent.includes('Видимый незавершённый ответ fixture'))`);
  assert.equal(await c.evaluate('window.__streamSettled'),false,'Must observe intermediate rendering, not final');
  assert.equal(await c.evaluate('performance.timeOrigin'),before.origin);
  assert.deepEqual(await c.evaluate(`[...document.querySelectorAll('.message-render')].slice(0,2).map(e=>e.id)`),before.ids);
  assert.equal(await c.evaluate(`document.querySelector('[aria-label="Остановить Pi"]')?.disabled`),false);
  assert.equal(await c.evaluate(`document.querySelectorAll('.message-render')[2].textContent.includes('TEST stream fixture')`),true);
  assert.equal(await c.evaluate(`document.querySelector('.pi-activity-live')?.open`),false);
  await c.evaluate(`document.querySelector('.pi-activity-live > summary').click()`);
  await wait(`document.querySelector('.pi-activity-live .pi-activity-step') !== null`);
  await c.evaluate(`document.querySelector('.pi-activity-live .pi-activity-step > summary').click()`);
  await wait(`document.querySelector('.pi-activity-live .pi-step-text')?.textContent.includes('Промежуточное рассуждение fixture')`);
  console.log('PASS before final: history + user text + partial reply + expandable reasoning; Pi stop enabled (abort not exercised).');
  await c.evaluate(`window.piDesktop.request({type:'fixture_finish'})`);
  await wait(`window.__streamSettled && !!document.getElementById('stream-assistant')`);
  assert.equal(await c.evaluate(`document.querySelectorAll('.message-render').length`),4);
  console.log('PASS after final: four canonical rows, no duplicates.');
} finally { c.close(); }
