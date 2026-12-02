// Explicit real-provider visual audit, port 9345 ONLY. No global settings/auth changes.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {connect} from './ui-cdp.mjs';
if(process.env.PI_VISUAL_LIVE!=='1')throw Error('Requires PI_VISUAL_LIVE=1 (one provider request)');
const c=await connect(9345);
const instance=JSON.parse(await fs.readFile('/tmp/egorov-visual-real-instance.json','utf8'));
const report={checks:[],notTested:['provider login/logout','global settings save','MCP management','native file/folder dialogs','compaction','shell/queue execution','abort','fork creation'],session:null};
const wait=async(e,timeout=20000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await c.evaluate(`Boolean(${e})`))return;await new Promise(r=>setTimeout(r,100));}throw Error('Timeout: '+e);};
const click=async label=>{
 const rect=await c.evaluate(`(()=>{const el=[...document.querySelectorAll('button,a')].find(e=>(e.getAttribute('aria-label')===${JSON.stringify(label)}||e.textContent.trim()===${JSON.stringify(label)})&&e.getBoundingClientRect().width>0);if(!el||el.disabled)throw Error('Unavailable: '+${JSON.stringify(label)});el.scrollIntoView({block:'nearest'});return el.getBoundingClientRect().toJSON();})()`);
 const point={x:rect.x+rect.width/2,y:rect.y+rect.height/2,button:'left',clickCount:1};
 await c.call('Input.dispatchMouseEvent',{type:'mousePressed',...point});await c.call('Input.dispatchMouseEvent',{type:'mouseReleased',...point});
};
const type=async(selector,text)=>c.evaluate(`(()=>{const el=document.querySelector(${JSON.stringify(selector)});const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:el.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,${JSON.stringify(text)});el.dispatchEvent(new Event(el.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
const run=async(name,fn)=>{try{await fn();report.checks.push({name,ok:true});console.log('PASS',name);}catch(e){report.checks.push({name,ok:false,error:e.message});console.log('FAIL',name,e.message);throw e;}};
const shot=async name=>{const{data}=await c.call('Page.captureScreenshot',{format:'png'});await fs.writeFile('/tmp/egorov-visual-audit/'+name+'.png',Buffer.from(data,'base64'));};
const state=()=>c.evaluate(`window.piDesktop.request({type:'get_state'},location.pathname.split('/').pop())`);
const historyClick=async id=>{
 await c.evaluate(`(()=>{const e=document.querySelector('.pi-chat-link[href="/c/${id}"]');if(!e)throw Error('Missing test history row');e.click();})()`);
 await wait(`location.pathname==='/c/${id}' && document.querySelectorAll('.message-render').length===2`);
};
try{
 assert.equal(await fs.realpath(await c.evaluate('window.piDesktop.getWorkspace()')),await fs.realpath(instance.workspace));
 assert.equal(await c.evaluate(`location.pathname==='/c/new' && !document.querySelector('textarea')?.value`),true);
 await wait(`!document.querySelector('[aria-label="Модель Pi"]')?.disabled`,65000);
 report.session=await state();
 const name='TEST VISUAL · '+new Date().toISOString();
 await run('New chat / rename',async()=>{await click('Сессия и инструменты');await type('[aria-label="Название сессии Pi"]',name);await click('Переименовать');await wait(`document.querySelector('.pi-header-title p')?.textContent===${JSON.stringify(name)}`);await click('Сессия и инструменты');});
 await run('Send via button / real reply',async()=>{await type('textarea','TEST UI: ответь только VISUAL_BUTTON_OK. Не используй инструменты, не читай файлы.');await click('Отправить сообщение');await wait(`location.pathname==='/c/${report.session.sessionId}' && document.querySelectorAll('.message-render').length===2 && document.querySelectorAll('.message-render')[1].textContent.includes('VISUAL_BUTTON_OK') && !document.querySelector('[aria-label="Модель Pi"]').disabled`,150000);});
 await run('Thinking selection round-trip',async()=>{const initial=(await state()).thinkingLevel;await type('[aria-label="Рассуждения Pi"]','low');await wait(`!document.querySelector('[aria-label="Рассуждения Pi"]').disabled`);assert.equal((await state()).thinkingLevel,'low');await type('[aria-label="Рассуждения Pi"]',initial);await wait(`!document.querySelector('[aria-label="Рассуждения Pi"]').disabled`);assert.equal((await state()).thinkingLevel,initial);});
 await click('Сессия и инструменты');
 await run('Stats / tree / fork list',async()=>{await click('Расход и контекст');await wait(`document.querySelector('[aria-label="Управление Pi"]').textContent.includes('Сообщений:')`);await click('Дерево записей');await wait(`!!document.querySelector('[aria-label="Управление Pi"] pre')`);await click('Ветвление');await wait(`document.querySelectorAll('[aria-label="Точка ветвления Pi"] option').length>1`);});
 await run('Export HTML',async()=>{await click('Экспорт HTML');await wait(`document.querySelector('[data-pi-dock]')?.textContent.includes('Экспорт сохранён:')`);const text=await c.evaluate(`document.querySelector('[data-pi-dock]').textContent`);report.exportNotice=text;});
 let clone;
 await run('Clone / navigate back and forth',async()=>{await click('Копия ветки');await wait(`location.pathname!=='/c/${report.session.sessionId}' && location.pathname!=='/c/new' && !document.querySelector('[aria-label="Модель Pi"]')?.disabled`);clone=(await state()).sessionId;assert.notEqual(clone,report.session.sessionId);assert.equal(await fs.realpath(await c.evaluate('window.piDesktop.getWorkspace()')),await fs.realpath(instance.workspace));await historyClick(report.session.sessionId);await historyClick(clone);await historyClick(report.session.sessionId);});
 await run('History date filters / search clear',async()=>{for(const label of ['30 дней','Все','3 дня'])await click(label);await type('[aria-label="Поиск по чатам"]','TEST VISUAL');await wait(`!document.querySelector('.pi-history-count').textContent.includes('Поиск…')`);assert.ok(await c.evaluate(`document.querySelectorAll('.pi-chat-row').length>=2`));await click('Очистить поиск');});
 await run('Delete test clone: cancel then confirm',async()=>{
   const rows=await c.evaluate(`fetch('/api/messages/${clone}').then(r=>r.json())`);assert.ok(rows.some(m=>m.text==='VISUAL_BUTTON_OK'));
   const open=()=>c.evaluate(`document.querySelector('.pi-chat-link[href="/c/${clone}"]').closest('.pi-chat-row').querySelector('.pi-chat-delete').click()`);
   await open();await click('Отмена');assert.ok(await c.evaluate(`!!document.querySelector('.pi-chat-link[href="/c/${clone}"]')`));await open();await click('Удалить');await wait(`!document.querySelector('.pi-chat-link[href="/c/${clone}"]')`);
 });
 await click('Настройки Pi');
 await wait(`!!document.querySelector('[aria-label="Разделы настроек"]')`);
 const tabs=await c.evaluate(`[...document.querySelectorAll('[aria-label="Разделы настроек"] button')].map(e=>e.textContent.trim())`);
 for(const tab of tabs)await run('Settings tab: '+tab,async()=>{await click(tab);await wait(`document.querySelector('[role="dialog"] h2')?.textContent===${JSON.stringify(tab)}`);});
 await run('Theme light/dark (isolated profile only)',async()=>{await click('Оформление');await click('Бумага');await wait(`document.documentElement.dataset.egorovSkin==='paper'`);await shot('real-settings-light');const names=await c.evaluate(`[...document.querySelectorAll('[role="dialog"] button')].map(e=>e.textContent.trim())`);const dark=names.find(n=>/Графит|Уголь/.test(n));if(!dark)throw Error('Dark theme missing');await click(dark);});
 await click('‹ Назад');
 await shot('real-buttons-after');
}catch(e){report.error=e.message;try{await shot('real-buttons-failure');}catch{}throw e;}
finally{await fs.writeFile('/tmp/egorov-visual-audit/buttons-result.json',JSON.stringify(report,null,2));c.close();}
