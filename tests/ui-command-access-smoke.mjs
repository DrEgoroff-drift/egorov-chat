// Disposable automation-preview.cjs on 9356, never a working Pi session.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {connect} from './ui-cdp.mjs';
const c=await connect(Number(process.argv[2] || 9356)), A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const wait=async exp=>{for(let n=0;n<150;n++){if(await c.evaluate(exp))return;await new Promise(r=>setTimeout(r,100));}throw Error(exp);};
const click=async selector=>{const p=await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return{x:r.x+r.width/2,y:r.y+r.height/2}})()`);for(const type of ['mousePressed','mouseReleased'])await c.call('Input.dispatchMouseEvent',{type,...p,button:'left',clickCount:1});};
const shot=async name=>{const{data}=await c.call('Page.captureScreenshot',{format:'png'});await fs.writeFile(`/tmp/egorov-command-fix/${name}.png`,Buffer.from(data,'base64'));};
try{
 await fs.mkdir('/tmp/egorov-command-fix',{recursive:true});
 assert.match(await c.evaluate('window.piDesktop.getWorkspace()'),/egorov-automation-ui-/);
 await wait(`document.querySelector('[aria-label=Effort]') && !document.querySelector('[aria-label=Effort]').disabled`);
 await click('[aria-label=Effort]');await wait(`!!document.querySelector('[role=listbox][aria-label=Effort]')`);
 await click('[data-testid=text-input]');await c.call('Input.insertText',{text:'TEST independent controls'});await click('[data-testid=send-button]');
 await wait(`document.body.textContent.includes('LIVE_ALPHA_123')`);
 await wait(`document.querySelector('[aria-label=Effort]').disabled && !document.querySelector('[role=listbox][aria-label=Effort]')`);
 assert.equal(await c.evaluate(`(()=>{const e=document.querySelector('.pi-activity-live .pi-step-spinner');if(!e)return false;const summary=e.closest('summary');summary.style.width='175px';const ok=e.offsetWidth===12&&e.offsetHeight===12;summary.style.removeProperty('width');return ok;})()`),true);
 await click(`a[href="/c/${B}"]`);await wait(`location.pathname==='/c/${B}' && !document.querySelector('[aria-label=Effort]').disabled`);
 await click('[aria-label=Model]');await wait(`!!document.querySelector('[role=listbox][aria-label=Model]')`);await click('[role=listbox][aria-label=Model] [role=option]');
 await wait(`!document.querySelector('[aria-label=Effort]').disabled`);await click('[aria-label=Effort]');await wait(`!!document.querySelector('[role=listbox][aria-label=Effort]')`);
 await click('[role=listbox][aria-label=Effort] [role=option]:last-child');await wait(`document.querySelector('[aria-label=Effort]').textContent.includes('High')`);
 assert.equal(await c.evaluate(`document.body.textContent.includes('Этот диалог сейчас отвечает в своём процессе')`),false);
 assert.equal(await c.evaluate(`document.querySelector('[data-testid=text-input]').disabled`),false);
 assert.deepEqual(await c.evaluate(`window.piDesktop.runningAgents()`),[A]);
 await shot('other-chat');
 await click(`a[href="/c/${A}"]`);await wait(`location.pathname==='/c/${A}'`);
 assert.equal(await c.evaluate(`document.querySelector('[aria-label=Effort]').disabled`),true);
 await c.evaluate(`window.piDesktop.request({type:'fixture_finish'},'${A}')`);
 await wait(`!document.querySelector('[aria-label=Effort]').disabled`);
 await click('[aria-label=Effort]');await wait(`!!document.querySelector('[role=listbox][aria-label=Effort]')`);
 const counts=await c.evaluate(`window.piDesktop.request({type:'fixture_counts'})`);assert.equal(counts[A],1);assert.ok(!counts[B]);
 await shot('available-after-final');
 console.log('PASS: A/B/A, independent model/effort, fixed spinner, open menu safety, auto-unlock, no extra prompts');
}catch(error){await shot('failure');throw error;}finally{c.close();}
