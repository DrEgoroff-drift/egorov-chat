// Only port 9344: independent long-history preview, no providers or working chats.
import fs from 'node:fs/promises';
import assert from 'node:assert/strict';
import {connect} from './ui-cdp.mjs';
const c=await connect(9344);
const report={checks:[],errors:[]};
const wait=async(expression,timeout=25000)=>{const end=Date.now()+timeout;while(Date.now()<end){if(await c.evaluate(`Boolean(${expression})`))return;await new Promise(r=>setTimeout(r,100));}throw Error('Timeout: '+expression);};
const sample=()=>c.evaluate(`(()=>{const s=document.querySelector('[data-pi-chat] .scrollbar-gutter-stable');return {route:location.pathname,top:s?.scrollTop,height:s?.scrollHeight,viewport:s?.clientHeight,bottom:s?s.scrollHeight-s.scrollTop-s.clientHeight:null,rows:document.querySelectorAll('.message-render').length,dock:document.querySelector('[data-pi-dock]')?.getBoundingClientRect().height};})()`);
const shot=async name=>{const{data}=await c.call('Page.captureScreenshot',{format:'png'});await fs.writeFile('/tmp/egorov-visual-audit/'+name+'.png',Buffer.from(data,'base64'));};
const click=async selector=>{const r=await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e||e.disabled)throw Error('Unavailable: '+${JSON.stringify(selector)});return e.getBoundingClientRect().toJSON();})()`);await c.call('Input.dispatchMouseEvent',{type:'mousePressed',x:r.x+r.width/2,y:r.y+r.height/2,button:'left',clickCount:1});await c.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:r.x+r.width/2,y:r.y+r.height/2,button:'left',clickCount:1});};
const check=(name,ok,data)=>{report.checks.push({name,ok,data});console.log(name,ok?'PASS':'FAIL',data);};
try{
  await fs.mkdir('/tmp/egorov-visual-audit',{recursive:true});
  await wait(`document.getElementById('history-1199') && document.querySelector('[aria-label="Model"]') && !document.querySelector('[aria-label="Model"]').disabled`);
  await new Promise(r=>setTimeout(r,1200));
  const opened=await sample();check('Open long chat at latest',opened.bottom<5,opened);await shot('long-open');
  for(const n of [2,3,1]){
    const id=`00000000-0000-4000-8000-${String(n).padStart(12,'0')}`;
    await click(`.pi-chat-link[href="/c/${id}"]`);
    await wait(`location.pathname==='/c/${id}' && document.getElementById('history-1199')`);
    await new Promise(r=>setTimeout(r,1000));
    const current=await sample();check('Switch to '+n,current.bottom<5,current);
  }
  await c.evaluate(`(()=>{const e=document.querySelector('textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,'TEST long streaming');e.dispatchEvent(new Event('input',{bubbles:true}));})()`);
  await click('[data-testid="send-button"]');
  await wait(`document.querySelectorAll('.message-render').length===1202`);
  await c.evaluate(`window.__auditSamples=[];window.__auditMeasure=true;const tick=()=>{if(!window.__auditMeasure)return;const s=document.querySelector('[data-pi-chat] .scrollbar-gutter-stable');window.__auditSamples.push({t:performance.now(),top:s.scrollTop,bottom:s.scrollHeight-s.scrollTop-s.clientHeight,height:s.scrollHeight,viewport:s.clientHeight,dock:document.querySelector('[data-pi-dock]').getBoundingClientRect().height});requestAnimationFrame(tick);};requestAnimationFrame(tick);`);
  await c.evaluate(String.raw`(async()=>{for(let i=0;i<15;i++){await window.piDesktop.request({type:'fixture_delta',delta:'\n\nНовая строка '+i+' для проверки плавного вывода.',status:i%2?'Читает файл':'\x1b[38;5;5msearch:native-pi-search\x1b[39m',notice:i%3===0?'Уведомление '.repeat(35):''});await new Promise(r=>setTimeout(r,100));}})()`);
  const dockText=await c.evaluate(`document.querySelector('[data-pi-dock]').innerText`);check('No terminal codes/status IDs',!/[\x1b]|native-pi-search/.test(dockText),dockText);
  await new Promise(r=>setTimeout(r,800));
  const following=await sample();check('Stream follows until reader scrolls away',following.bottom<8,following);
  await shot('long-stream');
  const rect=await c.evaluate(`document.querySelector('[data-pi-chat] .scrollbar-gutter-stable').getBoundingClientRect().toJSON()`);
  await c.call('Input.dispatchMouseEvent',{type:'mouseWheel',x:rect.x+rect.width/2,y:rect.y+rect.height/2,deltaX:0,deltaY:-500});
  await new Promise(r=>setTimeout(r,400));
  const detached=await sample();
  await c.evaluate(String.raw`window.piDesktop.request({type:'fixture_delta',delta:'\n\n'+('Ещё текст. '.repeat(200)),status:'Проверяет результат',notice:''})`);
  await new Promise(r=>setTimeout(r,400));
  const after=await sample();check('Reading older text stays put',Math.abs(after.top-detached.top)<3,{before:detached,after});
  await c.evaluate(`window.__auditMeasure=false`);
  report.samples=await c.evaluate('window.__auditSamples');
  const range=key=>Math.max(...report.samples.map(r=>r[key]))-Math.min(...report.samples.map(r=>r[key]));
  check('Stable dock/viewport during stream',range('dock')<=1&&range('viewport')<=1,{dock:range('dock'),viewport:range('viewport')});
  await c.evaluate(`window.piDesktop.request({type:'fixture_finish'})`);
  await wait(`!!document.getElementById('stream-assistant')`);
  await new Promise(r=>setTimeout(r,300));const final=await sample();check('Final does not send reader to start',final.top>after.top-100,{before:after,final});
  await shot('long-final');
}catch(error){report.errors.push(error.message);throw error;}
finally{await fs.writeFile('/tmp/egorov-visual-audit/long-history-result.json',JSON.stringify(report,null,2));c.close();}
assert.equal(report.checks.filter(row=>!row.ok).length,0,'Visual checks failed; see report');
