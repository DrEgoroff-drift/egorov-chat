// Disposable automation-preview.cjs only. Never open a real file chooser or clipboard.
import assert from 'node:assert/strict';
import {connect} from './ui-cdp.mjs';
const c=await connect(Number(process.argv[2])),js=c.evaluate;
const wait=async expr=>{for(let i=0;i<80;i++){if(await js(`Boolean(${expr})`))return;await new Promise(r=>setTimeout(r,80));}throw Error(expr);};
const click=async selector=>{const xy=await js(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});let r=e.getBoundingClientRect();const x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,hit:e.contains(document.elementFromPoint(x,y))}})()`);assert(xy.hit,selector+' covered');for(const type of ['mousePressed','mouseReleased'])await c.call('Input.dispatchMouseEvent',{type,x:xy.x,y:xy.y,button:'left',clickCount:1});};
try{
 await wait(`document.querySelector('.pi-add-trigger')`);assert.match(await js(`window.piDesktop.getWorkspace()`),/egorov-automation-ui-/);
 assert(!await js(`document.querySelector('.pi-compose-folder')`));
 for(const name of ['Прикрепить файлы','Скриншот из буфера']){await click('.pi-add-trigger');await click(`[aria-label="${name}"]`);await wait(`document.querySelector('.pi-inline-files')`);}
 await wait(`document.querySelectorAll('.pi-inline-file').length===2`);
 const emit=record=>js(`window.piDesktop.request({type:'fixture_emit',record:${JSON.stringify(record)}},'11111111-1111-4111-8111-111111111111')`);
 const cells=()=>js(`Array.from(document.querySelectorAll('.pi-session-metrics span'),s=>{const r=s.getBoundingClientRect();return [r.x,r.y,r.width,r.height]})`);
 await wait(`document.querySelector('.pi-session-metrics')?.textContent.includes('140 ток.')`);
 const before=await cells();assert.equal(before.length,5);assert(before.every(r=>r[1]===before[0][1]));
 await emit({type:'message_start',message:{role:'assistant'}});await new Promise(r=>setTimeout(r,250));await emit({type:'message_end',message:{role:'assistant',usage:{output:67}}});
 const speed=`document.querySelector('.pi-session-metrics span:last-child').textContent`;
 await wait(`/\\d/.test(${speed})`);const last=await js(speed);assert.deepEqual(await cells(),before);
 await emit({type:'agent_start'});assert.equal(await js(speed),last);assert.deepEqual(await cells(),before);await emit({type:'agent_settled'});
 await click('a[href="/c/22222222-2222-4222-8222-222222222222"]');await wait(`location.pathname.endsWith('222222222222') && ${speed}==='— ток/с'`);
 await click('a[href="/c/11111111-1111-4111-8111-111111111111"]');await wait(`${speed}===${JSON.stringify(last)}`);
 assert(!await js(`document.querySelector('.pi-session-metrics').textContent.includes('Ходов')`));console.log('PASS: attachments, stable metric cell geometry, last speed retained per session across runs and navigation');
}finally{c.close();}
