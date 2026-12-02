// Use only with automation-preview.cjs (offline synthetic Pi sessions).
import assert from 'node:assert/strict';
import {connect} from './ui-cdp.mjs';
const c=await connect(Number(process.argv[2])), js=c.evaluate;
const wait=async s=>{for(let i=0;i<100;i++){if(await js(`Boolean(${s})`))return;await new Promise(r=>setTimeout(r,75));}throw Error(s);};
const click=s=>js(`document.querySelector(${JSON.stringify(s)}).click()`);
const panel=async()=>{await wait(`document.querySelector('.pi-header-actions .pi-outline-button')`);if(!await js(`!!document.querySelector('.pt-panel')`))await click('.pi-header-actions .pi-outline-button');await wait(`document.querySelector('.pt-ai-button')`);};
const geometry=()=>js(`['.pi-header-actions .pi-outline-button','.pt-ai-button','.pt-panel-head nav','.pt-panel-head [aria-label="Настройки задач"]','.pt-panel-head [aria-label="Скрыть задачи"]'].map(s=>{const r=document.querySelector(s).getBoundingClientRect();return [r.x,r.y,r.width,r.height]})`);
const send=async()=>{const before=await geometry();await click('.pt-ai-button');await wait(`document.querySelector('[data-pi-chat]').textContent.includes('LIVE_')`);await wait(`document.querySelector('.pt-ai-button')?.disabled`);assert.deepEqual(await geometry(),before);assert(!await js(`document.body.textContent.includes('Команда недоступна')`));const id=(await js('window.piDesktop.runningAgents()'))[0];assert(id&&id!=='new');await js(`window.piDesktop.request({type:'fixture_finish'},${JSON.stringify(id)})`);await wait(`!document.querySelector('.pt-ai-button')?.disabled`);return id;};
try{
 assert.match(await js('window.piDesktop.getWorkspace()'),/egorov-automation-ui-/);await panel();const a=await send();assert.equal(a,'11111111-1111-4111-8111-111111111111');
 await click('.pi-new-chat');await wait(`location.pathname==='/c/new'`);await panel();const b=await send();assert.notEqual(b,a);const counts=await js(`window.piDesktop.request({type:'fixture_counts'})`);assert.equal(counts[a],1);assert.equal(counts[b],1);console.log('PASS: task AI uses visible chat submit in saved and new sessions; stable header geometry while streaming');
}finally{c.close();}
