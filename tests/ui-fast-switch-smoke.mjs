// Disposable automation-preview.cjs, CDP9358. Artificial network latency proves
// warm navigation does not await history, status or conversation requests.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {connect} from './ui-cdp.mjs';
const c=await connect(9358),A='11111111-1111-4111-8111-111111111111',B='22222222-2222-4222-8222-222222222222';
const report={samples:[]};
const wait=async exp=>{for(let i=0;i<120;i++){try{if(await c.evaluate(exp))return;}catch{}await new Promise(r=>setTimeout(r,100));}throw Error(exp)};
const nav=id=>c.evaluate(`document.querySelector('a[href="/c/${id}"]').click()`);
const visible=letter=>`document.querySelector('[data-pi-chat]')?.textContent.includes('Fixture history ${letter}')`;
try {
 assert.match(await c.evaluate('window.piDesktop.getWorkspace()'),/egorov-automation-ui-/);
 await wait(`!!document.querySelector('a[href="/c/${A}"]')`);await nav(A);await wait(visible('A'));
 await c.evaluate(`document.querySelector('a[href="/c/${B}"]').dispatchEvent(new PointerEvent('pointerover',{bubbles:true}))`);
 await new Promise(r=>setTimeout(r,1200));
 await c.call('Network.enable');
 await c.call('Network.emulateNetworkConditions',{offline:false,latency:1800,downloadThroughput:-1,uploadThroughput:-1});
 report.prefetched=await c.evaluate(`new Promise(resolve=>{const start=performance.now();document.querySelector('a[href="/c/${B}"]').click();function frame(){if(${visible('B')})return requestAnimationFrame(()=>resolve(performance.now()-start));if(performance.now()-start>4000)return resolve(9999);requestAnimationFrame(frame)}requestAnimationFrame(frame)})`);
 assert.ok(report.prefetched<400,`Hovered cold chat took ${report.prefetched}ms`);
 await wait(visible('B'));
 await new Promise(r=>setTimeout(r,1000));
 await c.call('Network.emulateNetworkConditions',{offline:false,latency:1800,downloadThroughput:-1,uploadThroughput:-1});
 for(const [id,letter,other] of [[A,'A','B'],[B,'B','A'],[A,'A','B'],[B,'B','A']]){
  const result=await c.evaluate(`new Promise(resolve=>{
   const start=performance.now();document.querySelector('a[href="/c/${id}"]').click();
   function frame(){const text=document.querySelector('[data-pi-chat]')?.textContent||'';
    if(location.pathname==='/c/${id}' && text.includes('Fixture history ${letter}') && !text.includes('Fixture history ${other}'))return requestAnimationFrame(()=>resolve({ms:performance.now()-start,ok:true}));
    if(performance.now()-start>4000)return resolve({ms:performance.now()-start,ok:false});requestAnimationFrame(frame);
   }requestAnimationFrame(frame);
  })`);
  report.samples.push({...result,id});assert.equal(result.ok,true);assert.ok(result.ms<400,`Warm switch took ${result.ms}ms with 1800ms network delay`);
 }
 await c.call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
 await nav(A);await wait(`document.querySelector('[aria-label=Model]') && !document.querySelector('[aria-label=Model]').disabled`);
 await c.evaluate(`document.querySelector('[data-testid=text-input]').focus()`);await c.call('Input.insertText',{text:'TEST live navigation'});
 await wait(`!document.querySelector('[data-testid=send-button]').disabled`);
 await c.evaluate(`document.querySelector('[data-testid=send-button]').click()`);await wait(`!!document.querySelector('.pi-activity-live')`);
 await nav(B);
 await c.evaluate(`window.piDesktop.request({type:'fixture_emit',record:{type:'tool_execution_start',toolCallId:'cached-tool',toolName:'read',args:{path:'LIVE_CACHED_STEP.md'}}},'${A}')`);
 await nav(A);await wait(`document.querySelector('.pi-activity-live')?.textContent.includes('LIVE_CACHED_STEP.md')`);
 await nav(B);await wait(visible('B'));await new Promise(r=>setTimeout(r,2500));
 await c.call('Network.emulateNetworkConditions',{offline:false,latency:1800,downloadThroughput:-1,uploadThroughput:-1});
 report.live=await c.evaluate(`new Promise(resolve=>{const start=performance.now();document.querySelector('a[href="/c/${A}"]').click();function frame(){if(document.querySelector('.pi-activity-live')?.textContent.includes('LIVE_CACHED_STEP.md'))return requestAnimationFrame(()=>resolve(performance.now()-start));if(performance.now()-start>4000)return resolve(9999);requestAnimationFrame(frame)}requestAnimationFrame(frame)})`);
 assert.ok(report.live<400,`Live snapshot took ${report.live}ms`);
 report.ok=true;console.log('PASS',report);
} catch(error){report.error=error.message;throw error;}
finally{await c.call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});await fs.writeFile('/tmp/egorov-ai-speed/switch-result.json',JSON.stringify(report,null,2));c.close();}
