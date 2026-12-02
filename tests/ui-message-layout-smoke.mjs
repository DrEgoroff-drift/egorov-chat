// Synthetic presentation fixture ONLY (PI_UI_PRESENTATION=1, CDP 9351).
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {connect} from './ui-cdp.mjs';
const c=await connect(9351), dir='/tmp/egorov-function-audit', report={checks:[]};
await fs.mkdir(dir,{recursive:true});
const wait=async expression=>{for(let i=0;i<100;i++){if(await c.evaluate(expression))return;await new Promise(r=>setTimeout(r,100));}throw Error(expression);};
const click=async selector=>{
 const r=await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled)throw Error('Unavailable: '+${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect(),x=r.x+r.width/2,y=r.y+r.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Covered: '+${JSON.stringify(selector)});return{x,y};})()`);
 for(const type of ['mousePressed','mouseReleased'])await c.call('Input.dispatchMouseEvent',{type,...r,button:'left',clickCount:1});
};
const shot=async name=>{const {data}=await c.call('Page.captureScreenshot',{format:'png'});await fs.writeFile(`${dir}/${name}.png`,Buffer.from(data,'base64'));};
try {
 assert.match(await c.evaluate('window.piDesktop.getWorkspace()'),/egorov-automation-ui-/);
 await c.call('Emulation.setDeviceMetricsOverride',{width:1342,height:824,deviceScaleFactor:1,mobile:false});
 await wait(`document.querySelectorAll('.pi-task-card').length===2`);
 assert.equal(await c.evaluate(`document.querySelectorAll('.pi-turn-actions').length`),2);
 assert.equal(await c.evaluate(`document.querySelectorAll('.pi-day').length`),2);
 assert.equal(await c.evaluate(`document.querySelectorAll('.markdown-table-wrapper table').length`),1);
 assert.equal(await c.evaluate(`document.querySelector('.pi-task-card a').getAttribute('href')`),'https://example.invalid/browse/TEST-101');
 assert.ok(await c.evaluate(`document.querySelector('pre')?.textContent.includes('console.log(x)')`));
 report.checks.push('cards preserve actual text/status/link; unknown table/code/list preserved; two dates and two turn action bars');
 await c.evaluate(`document.querySelector('.pi-task-cards').scrollIntoView({block:'center'})`);await shot('cards');
 await click('.pi-table-toggle');await wait(`document.querySelectorAll('.markdown-table-wrapper table').length===2`);
 assert.equal(await c.evaluate(`document.querySelector('.pi-task-presentation table').textContent.includes('Тестовый участник')`),true);
 await shot('original-table');await click('.pi-table-toggle');
 await c.evaluate(`window.__copied='';navigator.clipboard.writeText=async text=>{window.__copied=text}`);
 await click('.pi-turn-actions button');
 const copied=await c.evaluate('window.__copied');assert.ok(copied.startsWith('Первая часть ответа.\n\nПроверка оформления'));assert.ok(copied.includes('| Ключ | Задача |'));assert.ok(!copied.includes('Fixture history A'));
 report.checks.push('table/card toggle and full Markdown copy across assistant entries; OS clipboard untouched');
 const metrics=await c.evaluate(`Object.fromEntries(['.pi-history','.pi-history-heading','.pi-new-chat','.pi-history-search','.pi-history-filter','.pi-chat-row','.pi-chat-glyph','.pi-chat-title','.pi-chat-preview'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect();return[s,{x:r.x,y:r.y,width:r.width,height:r.height,padding:getComputedStyle(e).padding}]}))`);
 report.sidebar=metrics;
 assert.equal(metrics['.pi-history'].y,0);
 assert.equal(metrics['.pi-chat-glyph'].x-metrics['.pi-chat-row'].x,9);
 assert.equal(metrics['.pi-chat-title'].x-metrics['.pi-chat-glyph'].x,34);
 // Current project-folder filter intentionally replaced the old group heading.
 // Do not reintroduce the demo's obsolete row Y positions or depend on /tmp.
 assert.equal(metrics['.pi-chat-row'].height,51);
 assert.equal(metrics['.pi-history-search'].height,35);
 assert.equal(await c.evaluate(`getComputedStyle(document.querySelector('.pi-task-cards')).paddingLeft`),'0px');
 assert.equal(await c.evaluate(`getComputedStyle(document.querySelector('.pi-task-card')).marginTop`),'0px');
 assert.ok(Number(await c.evaluate(`getComputedStyle(document.querySelector('[aria-label="Обновить историю"]')).opacity`))>0);
 assert.notEqual(await c.evaluate(`document.querySelector('.pi-new-chat kbd').textContent`),'⌘ N');
 report.checks.push('sidebar left offsets and visible refresh; shortcut hint uses actual binding');
 await click('.pi-outline-button');await wait(`!!document.querySelector('.pt-panel')`);await click('[aria-label="Скрыть задачи"]');await wait(`!document.querySelector('.pt-panel')`);
 await click('[aria-label="Сессия и инструменты"]');
 const labels=await c.evaluate(`[...document.querySelectorAll('.pi-session-menu button')].map(e=>e.textContent.trim())`);
 for(const label of ['Настройки','Терминал','Копия ветки','Экспорт HTML','Расход и контекст','Сжать контекст','Ветвление','Уточнить','Следом','MCP'])assert.ok(labels.includes(label),label);
 report.reachableSessionActions=labels;await shot('session-menu');
 await click('.pi-session-access button:nth-child(2)');await wait(`!!document.querySelector('.pi-terminal')`);await click('[aria-label="Закрыть терминал"]');
 await click('[aria-label="Свернуть список"]');await wait(`document.querySelector('[data-pi-sidebar]').dataset.expanded!=='true'`);await click('[aria-label="Показать список диалогов"]');await wait(`document.querySelector('[data-pi-sidebar]').dataset.expanded==='true'`);
 report.checks.push('tasks close, menu actions reachable, terminal open/close, sidebar collapse/restore');
 await c.call('Emulation.setDeviceMetricsOverride',{width:900,height:700,deviceScaleFactor:1,mobile:false});
 await new Promise(r=>setTimeout(r,300));assert.equal(await c.evaluate('document.documentElement.scrollWidth<=innerWidth'),true);
 await c.evaluate(`document.querySelector('.pi-task-cards').scrollIntoView({block:'center'})`);await shot('narrow');
 report.ok=true;console.log('PASS',report.checks);
} catch(error){report.error=error.message;await shot('failure');throw error;}
finally{await fs.writeFile(`${dir}/result.json`,JSON.stringify(report,null,2));c.close();}
