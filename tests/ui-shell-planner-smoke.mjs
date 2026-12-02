// Disposable automation-preview.cjs instance only; no live provider or tasks.
import assert from 'node:assert/strict';
import { connect } from './ui-cdp.mjs';
const c=await connect(Number(process.argv[2])),js=c.evaluate;
const wait=async expr=>{for(let i=0;i<120;i++){if(await js(`Boolean(${expr})`))return;await new Promise(r=>setTimeout(r,70));}throw Error(expr);};
const hit=async(selector,label)=>{const exp=`Array.from(document.querySelectorAll(${JSON.stringify(selector)})).find(el=>el.textContent.trim()===${JSON.stringify(label)})`;await wait(exp);await js(`${exp}.click()`);};
const click=selector=>js(`document.querySelector(${JSON.stringify(selector)}).click()`);
try{
 await wait(`document.querySelector('.pi-wordmark img')?.naturalWidth`);assert.match(await js(`window.piDesktop.getWorkspace()`),/egorov-automation-ui-/);
 assert.equal(await js(`document.querySelector('.pi-history').getBoundingClientRect().top`),0);assert.equal(await js(`!!document.querySelector('.pi-rail')`),false);
 await click('[aria-label="Свернуть список"]');await wait(`document.querySelector('[data-pi-sidebar]').clientWidth===0`);await click('[aria-label="Показать список диалогов"]');await wait(`document.querySelector('[data-pi-sidebar]').clientWidth>200`);
 await hit('.pi-header-actions button','Задачи');await hit('.pt-panel-head nav button','Планировщик');await hit('.pt-scheduler nav button','+ Создать');await wait(`document.querySelector('[aria-label="Модель задания"]')?.value`);
 for(const [k,v] of [['Название задания','Проверка переноса'],['Инструкция задания','Собери сводку']]){await js(`document.querySelector('[aria-label="${k}"]').focus()`);await c.call('Input.insertText',{text:v});}
 await hit('.pt-scheduler form button','Создать задание');await wait(`document.querySelector('.pt-scheduled-row')`);await click('.pt-scheduled-row');await wait(`document.querySelector('.pt-scheduler article h3')?.textContent==='Проверка переноса'`);
 await hit('.pt-scheduler article button','Запустить');await hit('.pt-scheduler article button','История запусков');await wait(`document.querySelector('.pt-scheduler main')?.textContent.includes('FIXTURE_JOB_OK')`);
 await js(`(()=>{const r=document.createRange();const el=document.querySelector('[data-todo-message] .prose')||document.querySelector('[data-todo-message] [data-message-text]');r.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(r)})()`);await wait(`document.querySelector('.pt-capture')`);await click('.pt-capture');await wait(`document.querySelector('.pt-entry input')?.value`);assert.equal(await js(`!!document.querySelector('.pt-scheduler')`),false);
 await js(`document.querySelector('.pt-compose').requestSubmit()`);await wait(`document.querySelector('.pt-row-body')`);await click('.pt-row-body');await wait(`document.querySelector('.pt-quick-open')`);await click('.pt-quick-open');await click('.pt-more summary');await click('.pt-more button');await wait(`document.querySelector('[aria-label="Название задания"]')?.value`);assert.equal(await js(`fetch('/api/pi/jobs').then(r=>r.json()).then(v=>v.jobs.length)`),1);
 console.log('PASS: full-height history, collapse/restore, embedded planner create/run/results, capture → personal task → unsaved automation draft');
}finally{c.close();}
