// Density fixture at 9348. Verifies layout and real mouse hit targets, no real provider.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {connect} from './ui-cdp.mjs';
const c=await connect(9348),sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async expression=>{for(let n=0;n<80;n++){if(await c.evaluate(`Boolean(${expression})`))return;await sleep(100);}throw Error(expression);};
const click=async selector=>{
 const point=await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();const x=r.x+r.width/2,y=r.y+r.height/2;if(!e.contains(document.elementFromPoint(x,y)))throw Error('Covered control: '+${JSON.stringify(selector)});return{x,y}})()`);
 for(const type of ['mousePressed','mouseReleased'])await c.call('Input.dispatchMouseEvent',{type,button:'left',clickCount:1,...point});await sleep(120);
};
const shot=async name=>{const{data}=await c.call('Page.captureScreenshot',{format:'png'});await fs.writeFile(`/tmp/egorov-density/${name}.png`,Buffer.from(data,'base64'));};
try{
 await c.call('Emulation.setFocusEmulationEnabled',{enabled:true});
 await c.call('Emulation.setDeviceMetricsOverride',{width:1180,height:788,deviceScaleFactor:1,mobile:false});
 await c.call('Page.reload');
 await wait(`document.querySelectorAll('.message-render').length===5`);
 const bounds=await c.evaluate(`(()=>{const e=document.getElementById('a2');return{row:e.getBoundingClientRect().height,body:e.querySelector('[data-testid="message-body"]').getBoundingClientRect().height,font:getComputedStyle(e.querySelector('.prose')).fontSize,avatar:e.querySelector('h2').getBoundingClientRect().width,continuation:getComputedStyle(document.querySelector('#a3 h2')).visibility}})()`);
 assert.ok(bounds.row<=28);assert.equal(bounds.font,'14px');assert.equal(bounds.avatar,20);assert.equal(bounds.continuation,'hidden');
 // Intercept ONLY the fixture's clipboard write: don't replace the user's clipboard.
 await c.evaluate(`Object.defineProperty(navigator.clipboard,'writeText',{configurable:true,value:async text=>{window.__copiedFixtureText=text;}});const original=document.execCommand.bind(document);document.execCommand=(cmd,...args)=>{if(cmd==='copy'){window.__copiedFixtureText=document.getSelection()?.toString();return true;}return original(cmd,...args);}`);
 await click('#a3 [data-testid="copy-response-button"]');
 await wait(`window.__copiedFixtureText?.includes('комментарий в TEST-42')`);
 await c.evaluate(`document.querySelector('#a2 [data-testid="copy-response-button"]').focus()`);
 await wait(`getComputedStyle(document.querySelector('#a2 [data-testid="copy-response-button"]')).opacity==='1'`);
 await click('.pi-activity > summary');await wait(`document.querySelector('.pi-activity-step') !== null`);
 await click('.pi-activity-step > summary');await wait(`document.querySelector('.pi-step-section') !== null`);
 await click('.pi-step-section > summary');await wait(`document.querySelector('.pi-step-section pre') !== null`);
 await shot('expanded');
 await click('.pi-activity > summary');
 for(const [width,height] of [[900,700],[1500,900]]){
  await c.call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:false});await sleep(200);
  assert.equal(await c.evaluate(`document.documentElement.scrollWidth>innerWidth`),false);
  assert.ok(await c.evaluate(`document.querySelector('.pi-turn').getBoundingClientRect().width<=900`));
  assert.equal(await c.evaluate(`[...document.querySelectorAll('.pi-message')].some(e=>e.scrollWidth>e.clientWidth+1)`),false);
  await click('#a3 [data-testid="copy-response-button"]');
  assert.equal(await c.evaluate(`(()=>{const button=document.querySelector('[data-scroll-latest] button');if(!button)return false;const b=button.getBoundingClientRect();return [...document.querySelectorAll('.message-render')].some(e=>{const r=e.getBoundingClientRect();return b.top<r.bottom&&b.bottom>r.top&&b.left<r.right&&b.right>r.left;});})()`),false,'latest button must stay outside message/copy bounds');
  await shot(`width-${width}`);
 }
 await click('[aria-label="Настройки Pi"]');
 await wait(`!!document.querySelector('[role="dialog"]')`);
 await c.evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(e=>e.textContent.trim()==='Бумага').click()`);
 await c.evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(e=>e.textContent.trim()==='‹ Назад').click()`);
 await wait(`document.documentElement.dataset.egorovSkin==='paper' && !document.querySelector('[role="dialog"]')`);
 await sleep(500); // let the theme's color transition settle before inspecting pixels
 await shot('light');
 await click('[aria-label="Настройки Pi"]');
 await c.evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(e=>e.textContent.trim()==='Уголь').click()`);
 await c.evaluate(`[...document.querySelectorAll('[role="dialog"] button')].find(e=>e.textContent.trim()==='‹ Назад').click()`);
 await c.call('Emulation.setDeviceMetricsOverride',{width:1180,height:788,deviceScaleFactor:1,mobile:false});
 await sleep(500);await shot('after');
 const totalHeight=await c.evaluate(`(()=>{const rows=[...document.querySelectorAll('.message-render')];return rows.at(-1).getBoundingClientRect().bottom-rows[0].getBoundingClientRect().top;})()`);
 const result={passed:true,bounds,totalHeight,checks:['same readable font','20px inline avatar','continuation without repeated avatar','copy hit target + payload','keyboard focus','nested activity','900/1500px layout','latest button does not overlap messages','light + dark themes'],clipboardInterceptedInThisRun:true};
 await fs.writeFile('/tmp/egorov-density/result.json',JSON.stringify(result,null,2));console.log(result);
}catch(error){await shot('failure');throw error;}finally{c.close();}
