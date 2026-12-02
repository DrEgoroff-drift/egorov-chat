// Opt-in real provider test. Starts ONLY from an empty /c/new and keeps its named test session.
// PI_LIVE_E2E=1 node tests/live-text-smoke.mjs
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import { connect } from './ui-cdp.mjs';
if (process.env.PI_LIVE_E2E !== '1') throw new Error('Requires PI_LIVE_E2E=1: two real provider requests');
const c = await connect(9339);
const report = { name: `TEST · Egorov Chat · live text · ${new Date().toISOString()}` };
const wait = async (expression, timeout = 150000) => {
  const until = Date.now() + timeout;
  while (Date.now() < until) {
    if (await c.evaluate(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 500));
  }
  throw new Error(`Timed out: ${expression}`);
};
const type = async (selector, text, kind = 'HTMLTextAreaElement') => {
  await c.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('Missing input');Object.getOwnPropertyDescriptor(${kind}.prototype,'value').set.call(el,${JSON.stringify(text)});el.dispatchEvent(new Event('input',{bubbles:true}));})()`);
};
const snapshot = () => c.evaluate(`({route:location.pathname,origin:performance.timeOrigin,rows:[...document.querySelectorAll('.message-render')].map(e=>({id:e.id,text:e.querySelector('.prose')?.textContent})),alerts:[...document.querySelectorAll('[role="alert"]')].map(e=>e.textContent)})`);
try {
  assert.equal(await c.evaluate(`location.pathname==='/c/new' && !document.querySelector('textarea')?.value && document.querySelectorAll('.message-render').length===0`), true, 'Refusing to touch a working chat/draft');
  assert.deepEqual(await c.evaluate('window.piDesktop.runningAgents()'), []);
  assert.equal(await c.evaluate('window.__lcRumRecoveryGuardInstalled===true'), true, 'Shell bootstrap blocked by CSP');
  report.bootstrapPong = await c.evaluate(`new Promise((resolve,reject)=>{const channel=new MessageChannel();const timer=setTimeout(()=>{channel.port1.close();channel.port2.close();reject(Error('No service-worker pong'));},1000);channel.port2.onmessage=e=>{clearTimeout(timer);channel.port1.close();channel.port2.close();resolve(e.data?.type);};navigator.serviceWorker.dispatchEvent(new MessageEvent('message',{data:{type:'LC_SW_PING'},source:channel.port1}));})`);
  assert.equal(report.bootstrapPong, 'LC_SW_PONG');
  await wait(`!!document.querySelector('[aria-label="Модель Pi"]') && !document.querySelector('[aria-label="Модель Pi"]').disabled`, 65000);
  report.session = await c.evaluate(`window.piDesktop.request({type:'get_state'},'new').then(s=>({id:s.sessionId,path:s.sessionFile,model:s.model?.id}))`);
  await fs.writeFile('/tmp/egorov-live-text-e2e.json', JSON.stringify(report, null, 2));
  await c.evaluate(`document.querySelector('[aria-label="Сессия и инструменты"]').click()`);
  await type('[aria-label="Название сессии Pi"]', report.name, 'HTMLInputElement');
  await c.evaluate(`[...document.querySelectorAll('button')].find(e=>e.textContent==='Переименовать').click()`);
  await wait(`document.querySelector('.pi-header-title p')?.textContent===${JSON.stringify(report.name)}`, 15000);
  await c.evaluate(`document.querySelector('[aria-label="Сессия и инструменты"]').click();window.__liveEvents=[];window.__liveOff=window.piDesktop.onEvent(e=>window.__liveEvents.push({type:e.type,delta:e.assistantMessageEvent?.type}));window.__liveOrigin=performance.timeOrigin;`);
  const prompts = [
    'Это TEST E2E интерфейса. Не используй инструменты, не читай файлы, не меняй настройки. Запомни проверочное слово СЕКВОЙЯ-739. Ответь только: Принято: СЕКВОЙЯ-739',
    'Какое проверочное слово я назвал в предыдущем сообщении? Ответь только этим словом. Не используй инструменты.',
  ];
  report.turns = [];
  for (let i = 0; i < prompts.length; i++) {
    await type('textarea', prompts[i]);
    await wait(`!!document.querySelector('[data-testid="send-button"]') && !document.querySelector('[data-testid="send-button"]').disabled`, 5000);
    await c.evaluate(`document.querySelector('[data-testid="send-button"]').click()`);
    await wait(`(()=>{if(window.__liveOrigin!==performance.timeOrigin)throw Error('Unexpected document navigation during response');return window.__liveEvents.filter(e=>e.type==='agent_settled').length>=${i + 1};})()`);
    await wait(`location.pathname==='/c/${report.session.id}' && document.querySelectorAll('.message-render').length===${(i + 1) * 2} && !document.querySelector('[aria-label="Модель Pi"]')?.disabled`, 15000);
    const view = await snapshot();
    assert.equal(view.rows.at(-1).text?.trim(), i === 0 ? 'Принято: СЕКВОЙЯ-739' : 'СЕКВОЙЯ-739');
    assert.deepEqual(view.alerts, []);
    const saved = await c.evaluate(`fetch('/api/messages/${report.session.id}').then(r=>r.json()).then(rows=>rows.map(r=>({id:r.messageId,text:r.text})))`);
    assert.deepEqual(view.rows.map(r=>r.id), saved.map(r=>r.id), 'Live IDs must equal persisted Pi IDs');
    assert.equal(new Set(saved.map(r=>r.id)).size, (i + 1) * 2);
    report.turns.push({view, saved});
    console.log(`Turn ${i + 1}: streamed, settled, ${saved.length} saved messages, stable IDs`);
  }
  report.events = await c.evaluate('window.__liveEvents');
  assert.ok(report.events.some(e=>e.delta==='text_delta'), 'No incremental text events');
  assert.ok(!report.events.some(e=>e.type==='tool_execution_start'), 'Test must not invoke tools');
  await c.call('Page.reload');
  await wait(`document.querySelectorAll('.message-render').length===4 && document.querySelector('.pi-header-title p')?.textContent===${JSON.stringify(report.name)}`, 65000);
  report.afterReload = await snapshot();
  assert.deepEqual(report.afterReload.rows, report.turns[1].view.rows);
  await c.evaluate(`document.querySelector('.pi-new-chat').click()`);
  await wait(`location.pathname==='/c/new' && document.querySelectorAll('.message-render').length===0`, 15000);
  await wait(`!!document.querySelector('.pi-chat-link[href="/c/${report.session.id}"]')`, 15000);
  await c.evaluate(`document.querySelector('.pi-chat-link[href="/c/${report.session.id}"]').click()`);
  await wait(`location.pathname==='/c/${report.session.id}' && document.querySelectorAll('.message-render').length===4`, 15000);
  report.afterReopen = await snapshot();
  assert.deepEqual(report.afterReopen.rows, report.turns[1].view.rows);
  report.passed = true;
  console.log('PASS: two real turns, streamed text, context recall, reload, reopen, no duplicate/lost messages or changed IDs.');
} catch (error) {
  report.error = error.message;
  try { report.failureView = await snapshot(); } catch {}
  throw error;
} finally {
  await fs.writeFile('/tmp/egorov-live-text-e2e.json', JSON.stringify(report, null, 2));
  c.close();
}
