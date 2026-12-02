// One opt-in real Pi turn, in the isolated visual-real-desktop.cjs workspace only.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {connect} from './ui-cdp.mjs';
if(process.env.PI_VISUAL_LIVE!=='1')throw Error('Requires PI_VISUAL_LIVE=1');
const c=await connect(9345), instance=JSON.parse(await fs.readFile('/tmp/egorov-visual-real-instance.json','utf8'));
const report={passed:false,intermediateTree:false,realProvider:true};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async(fn,timeout=30000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await fn())return;await sleep(100);}throw Error('Live activity timeout');};
const click=async selector=>{const point=await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled)throw Error('Unavailable');e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);for(const type of ['mousePressed','mouseReleased'])await c.call('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});};
const shot=async name=>{const{data}=await c.call('Page.captureScreenshot',{format:'png'});await fs.writeFile(`/tmp/egorov-activity-audit/${name}.png`,Buffer.from(data,'base64'));};
try{
  assert.equal(await fs.realpath(await c.evaluate('window.piDesktop.getWorkspace()')),await fs.realpath(instance.workspace));
  assert.equal(await c.evaluate(`location.pathname==='/c/new' && !document.querySelector('textarea')?.value && !document.querySelector('.pi-inline-file')`),true);
  await wait(()=>c.evaluate(`!document.querySelector('[aria-label="Модель Pi"]')?.disabled`),65000);
  const state=await c.evaluate(`window.piDesktop.request({type:'get_state'},'new')`);
  assert.equal(state.isStreaming,false);
  report.sessionId=state.sessionId;
  await c.evaluate(`window.piDesktop.request({type:'set_session_name',name:'TEST UI · дерево шагов'},'new')`);
  await click('[data-testid="text-input"]');
  await c.call('Input.insertText',{text:"Тест интерфейса. Выполни ровно один инструмент bash с командой: printf 'ACTIVITY_TOOL_OK\\n'; sleep 1. Не читай файлы, не исследуй проект, больше инструментов не нужно. Затем ответь только ACTIVITY_TREE_OK."});
  await click('[data-testid="send-button"]');
  await wait(async()=>{
    const view=await c.evaluate(`({live:!!document.querySelector('.pi-activity-live'),answer:document.body.innerText.includes('ACTIVITY_TREE_OK'),done:!document.querySelector('[aria-label="Модель Pi"]')?.disabled,route:location.pathname})`);
    if(view.live&&!report.intermediateTree){report.intermediateTree=true;await shot('real-live');}
    return view.done && view.answer && view.route===`/c/${state.sessionId}`;
  },180000);
  const rows=await c.evaluate(`fetch('/api/messages/${state.sessionId}').then(r=>r.json())`);
  const steps=rows.flatMap(row=>row.pi?.steps||[]);
  assert.ok(steps.some(step=>step.name==='bash'&&step.input?.command?.includes('ACTIVITY_TOOL_OK')));
  assert.ok(steps.some(step=>step.output?.some(part=>part.text?.includes('ACTIVITY_TOOL_OK'))));
  assert.ok(rows.some(row=>!row.isCreatedByUser&&row.pi?.answer==='ACTIVITY_TREE_OK'));
  assert.equal(await c.evaluate(`document.querySelectorAll('.pi-activity').length`),1);
  assert.equal(await c.evaluate(`document.querySelector('.pi-activity').open`),false);
  await click('.pi-activity > summary');
  await wait(()=>c.evaluate(`document.querySelector('.pi-activity-step') !== null`));
  await shot('real-tree');
  report.steps=await c.evaluate(`[...document.querySelectorAll('.pi-activity-step > summary')].map(e=>e.innerText)`);
  assert.ok(report.steps.some(text=>text.includes('Команда в терминале')));
  report.passed=true;
  console.log(report);
}catch(error){report.error=error.message;await shot('real-failure');throw error;}finally{
  await fs.writeFile('/tmp/egorov-activity-audit/real-result.json',JSON.stringify(report,null,2));c.close();
}
