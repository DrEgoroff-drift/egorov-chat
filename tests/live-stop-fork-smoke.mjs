// Explicit real provider test. Only the isolated visual-real-desktop.cjs workspace.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {connect} from './ui-cdp.mjs';
if(process.env.PI_VISUAL_LIVE!=='1')throw Error('Requires PI_VISUAL_LIVE=1');
const baseline=process.env.EXPECT_BROKEN==='1';
const out='/tmp/egorov-stop-fork-audit';await fs.mkdir(out,{recursive:true});
const c=await connect(9345),instance=JSON.parse(await fs.readFile('/tmp/egorov-visual-real-instance.json','utf8'));
const report={baseline,passed:false};const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(expr,timeout=30000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await c.evaluate(`Boolean(${expr})`))return;await sleep(100);}throw Error('Timeout: '+expr);};
const click=async label=>{const point=await c.evaluate(`(()=>{const e=[...document.querySelectorAll('button,a')].find(e=>(e.getAttribute('aria-label')===${JSON.stringify(label)}||e.textContent.trim()===${JSON.stringify(label)})&&e.getBoundingClientRect().width>0);if(!e||e.disabled)throw Error('Unavailable: '+${JSON.stringify(label)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);for(const type of ['mousePressed','mouseReleased'])await c.call('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});};
const type=async(selector,value)=>c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});const proto=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
const request=(cmd,id)=>c.evaluate(`window.piDesktop.request(${JSON.stringify(cmd)},${JSON.stringify(id)})`);
const shot=async name=>{const{data}=await c.call('Page.captureScreenshot',{format:'png'});await fs.writeFile(`${out}/${baseline?'before':'after'}-${name}.png`,Buffer.from(data,'base64'));};
let source;
try{
 assert.equal(await fs.realpath(await c.evaluate('window.piDesktop.getWorkspace()')),await fs.realpath(instance.workspace));
 assert.equal(await c.evaluate(`location.pathname==='/c/new' && !document.querySelector('textarea')?.value`),true);
 await wait(`!document.querySelector('[aria-label="Модель Pi"]')?.disabled`,65000);
 source=await request({type:'get_state'},'new');assert.equal(source.isStreaming,false);
 report.source=source.sessionId;
 await request({type:'set_session_name',name:'TEST REGRESSION · Stop + fork'},'new');
 await c.evaluate(`window.__regressionEvents=[];window.piDesktop.onEvent(e=>{if(['tool_execution_start','agent_settled'].includes(e.type))window.__regressionEvents.push({type:e.type,aborted:e.aborted});})`);
 const prompt="Тест интерфейса остановки. Выполни ровно один bash: sleep 30; printf 'SHOULD_NOT_FINISH\\n'. Не читай файлы и не исследуй проект. После команды ответь коротко.";
 await type('textarea',prompt);await click('Отправить сообщение');
 await wait(`window.__regressionEvents.some(e=>e.type==='tool_execution_start')`,150000);
 assert.equal(await c.evaluate(`location.pathname`),'/c/new');
 if(!baseline) assert.equal(await c.evaluate(`document.querySelector('[data-testid="screenshot-target"]').innerText.includes(${JSON.stringify(prompt)})`),true,'optimistic user text is visible before final');
 await click('Остановить Pi');await sleep(700);
 report.stopError=await c.evaluate(`[...document.querySelectorAll('[role="alert"]')].map(e=>e.textContent).join(' | ')`);
 if(baseline){
  assert.match(report.stopError,/другому диалогу/);
  await shot('stop');
  await request({type:'clear_queue'},source.sessionId);await request({type:'abort'},source.sessionId);
 }else assert.equal(report.stopError,'');
 await wait(`window.__regressionEvents.some(e=>e.type==='agent_settled'&&e.aborted)`);
 await wait(`location.pathname==='/c/${source.sessionId}' && !document.querySelector('[aria-label="Модель Pi"]')?.disabled`);
 assert.deepEqual(await c.evaluate(`window.piDesktop.runningAgents()`),[]);
 const original=await fs.readFile(source.sessionFile,'utf8');
 await type('textarea','СОХРАНИТЬ ИСХОДНЫЙ ЧЕРНОВИК');await sleep(700);
 await click('Сессия и инструменты');await click('Ветвление');
 await wait(`document.querySelectorAll('[aria-label="Точка ветвления Pi"] option').length>1`);
 const first=await c.evaluate(`document.querySelector('[aria-label="Точка ветвления Pi"] option:nth-child(2)').value`);
 await type('[aria-label="Точка ветвления Pi"]',first);await click('Создать ветку');await sleep(2500);
 report.forkRoute=await c.evaluate('location.pathname');report.forkDraft=await c.evaluate(`document.querySelector('textarea').value`);
 if(!baseline) await wait(`document.querySelector('[data-pi-empty-history]') !== null`);
 await shot('fork');
 if(baseline){assert.equal(report.forkRoute,'/c/new');assert.notEqual(report.forkDraft,prompt);}
 else{
  assert.notEqual(report.forkRoute,'/c/new');assert.notEqual(report.forkRoute,`/c/${source.sessionId}`);assert.equal(report.forkDraft,prompt);
  const fork=await request({type:'get_state'},report.forkRoute.split('/').pop());report.fork=fork.sessionId;
  assert.equal((await c.evaluate(`fetch('/api/convos/${fork.sessionId}').then(r=>r.status)`)),200);
  // Reopen/refresh before any message materializes the new fork file.
  await c.call('Page.reload');await wait(`location.pathname==='/c/${fork.sessionId}' && document.querySelector('textarea')?.value===${JSON.stringify(prompt)}`);
  await wait(`document.querySelector('[data-pi-empty-history]') !== null`);
  await c.evaluate(`window.__regressionEvents=[];window.piDesktop.onEvent(e=>{if(e.type==='agent_settled')window.__regressionEvents.push({type:e.type,aborted:e.aborted});})`);
  await type('textarea','Тест новой ветки: ответь только FORK_CONTINUE_OK. Не используй инструменты.');await click('Отправить сообщение');
  await wait(`window.__regressionEvents.some(e=>e.type==='agent_settled')`,150000);
  await wait(`!document.querySelector('[aria-label="Модель Pi"]')?.disabled && !document.querySelector('.pi-activity-live') && [...document.querySelectorAll('.message-render')].some(e=>e.textContent.trim().includes('FORK_CONTINUE_OK'))`,150000);
  for(let i=0;i<150;i++) {
    const ready=await c.evaluate(`fetch('/api/messages/${fork.sessionId}').then(r=>r.json()).then(rows=>rows.some(m=>!m.isCreatedByUser&&m.text.includes('FORK_CONTINUE_OK')))`);
    if(ready) break;
    await sleep(200);
  }
  const history=await c.evaluate(`fetch('/api/messages/${fork.sessionId}').then(r=>r.json())`);
  assert.ok(history.some(m=>!m.isCreatedByUser&&m.text.includes('FORK_CONTINUE_OK')));
  await fs.access(fork.sessionFile);
  assert.equal(await fs.readFile(source.sessionFile,'utf8'),original,'source Pi history is unchanged');
  await c.evaluate(`document.querySelector('.pi-chat-link[href="/c/${source.sessionId}"]').click()`);
  await wait(`location.pathname==='/c/${source.sessionId}' && document.querySelector('textarea')?.value==='СОХРАНИТЬ ИСХОДНЫЙ ЧЕРНОВИК'`);
  await wait(`!document.querySelector('[data-testid="send-button"]').disabled && !document.querySelector('[aria-label="Модель Pi"]').disabled`);
  assert.deepEqual(await c.evaluate('window.piDesktop.runningAgents()'),[]);
  await shot('source-draft');
 }
 report.passed=true;console.log(report);
}catch(error){report.error=error.message;await shot('failure');throw error;}finally{
 // Clean up only our known test session if an assertion interrupted a long request.
 if(source){const active=await c.evaluate('window.piDesktop.runningAgents()').catch(()=>[]);if(active.includes(source.sessionId)){await request({type:'clear_queue'},source.sessionId).catch(()=>{});await request({type:'abort'},source.sessionId).catch(()=>{});}}
 await fs.writeFile(`${out}/${baseline?'before':'after'}.json`,JSON.stringify(report,null,2));c.close();
}
