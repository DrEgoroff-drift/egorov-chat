// Run against the disposable automation-preview.cjs fixture only.
import assert from 'node:assert/strict';
import { connect } from './ui-cdp.mjs';
const c=await connect(Number(process.argv[2])), js=c.evaluate;
const pause=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async exp=>{for(let i=0;i<90;i++){if(await js(`Boolean(${exp})`))return;await pause(70);}throw Error(exp);};
const box=s=>js(`document.querySelector(${JSON.stringify(s)}).getBoundingClientRect().toJSON()`);
const click=async s=>{const r=await box(s);for(const type of ['mousePressed','mouseReleased'])await c.call('Input.dispatchMouseEvent',{type,x:r.x+r.width/2,y:r.y+r.height/2,button:'left',clickCount:1});};
const key=async k=>{for(const type of ['keyDown','keyUp'])await c.call('Input.dispatchKeyEvent',{type,key:k,code:k});};
const viewport=width=>c.call('Emulation.setDeviceMetricsOverride',{width,height:824,deviceScaleFactor:1,mobile:false});
try{
 await wait(`document.querySelector('.pi-header-actions .pi-outline-button')`);assert.match(await js('window.piDesktop.getWorkspace()'),/egorov-automation-ui-/);
 await viewport(1342);await click('.pi-header-actions .pi-outline-button');await wait(`document.querySelector('.pt-resizer')`);
 assert(!await js(`document.querySelector('.pi-header-actions').textContent.includes('Контекст')`));
 await wait(`document.querySelector('.pi-titlebar .pi-quota')`);await click('.pi-titlebar .pi-quota');assert.match(await js(`document.querySelector('.pi-quota-panel').textContent`),/12\.34/);await key('Escape');await wait(`!document.querySelector('.pi-quota-panel')`);
 const r=await box('.pt-resizer'),w=(await box('.pt-panel')).width;const x=r.x+3,y=r.y+90;
 await c.call('Input.dispatchMouseEvent',{type:'mousePressed',x,y,button:'left',clickCount:1});await c.call('Input.dispatchMouseEvent',{type:'mouseMoved',x:x-72,y,buttons:1});await c.call('Input.dispatchMouseEvent',{type:'mouseReleased',x:x-72,y,button:'left',clickCount:1});
 await wait(`document.querySelector('.pt-panel').offsetWidth===${w+72}`);await js(`document.querySelector('.pt-resizer').focus()`);await key('ArrowRight');await wait(`document.querySelector('.pt-panel').offsetWidth===${w+52}`);
 const saved=await js(`localStorage.getItem('egorov:todos:width')`);assert.equal(+saved,w+52);
 await c.call('Page.reload');await wait(`document.querySelector('.pi-header-actions .pi-outline-button')`);await click('.pi-header-actions .pi-outline-button');await wait(`document.querySelector('.pt-panel')?.offsetWidth===${saved}`);
 const full='Длинное название диалога '.repeat(12).trim();
 await click('.pi-title-button');await c.call('Input.insertText',{text:full});await key('Enter');await wait(`document.querySelector('.pi-title-button')?.textContent.includes('Длинное название')`);
 const layouts=new Set();
 for(const width of [1132,900,1342,1680]){await viewport(width);await pause(350);
  assert(await js('document.documentElement.scrollWidth<=innerWidth'));
  const header=await box('.pi-titlebar'),actions=await box('.pi-header-actions'),title=await box('.pi-title-button'),path=await box('.pi-session-location'),meta=await box('.pi-titlebar-meta'),composer=await box('[data-testid=composer-surface]');
  assert.equal(header.height,64);assert.equal((await box('.pi-compact-header')).height,0);
  assert(actions.right<=header.right+1&&meta.right<=actions.left+1&&title.width>40&&title.top>=header.top&&title.bottom<=header.bottom);
  if(path.bottom<=title.top){layouts.add('narrow');assert(path.right<=meta.left+1&&title.top>=actions.bottom-1);}
  else{layouts.add('wide');assert(title.bottom<=path.top+1&&title.right<=meta.left+1);}
  assert(await js(`document.querySelector('.pi-title-button').scrollWidth>document.querySelector('.pi-title-button').clientWidth`));
  assert(composer.width>200&&composer.left>=header.left-1&&composer.right<=header.right+1);
  if(!await js(`document.body.hasAttribute('data-pt-overlay')`)){const task=await box('.pt-panel');assert(Math.abs(header.right-task.left)<2);}
 }
 assert.equal(layouts.size,2,'both header arrangements tested');
 await click('[aria-label="Скрыть задачи"]');await wait(`!document.body.style.getPropertyValue('--pt-width')`);
 assert.equal(await js(`!!document.querySelector('.pi-window-nav')`),false);
 await click('[aria-label="Свернуть список"]');await wait(`document.querySelector('[data-pi-sidebar]').clientWidth===0`);
 const expand='.pi-window-nav [aria-label="Показать список диалогов"]',newChat='.pi-window-nav [aria-label="Новый диалог"]';
 const left=await box(expand),right=await box(newChat);assert(left.x>=75&&left.x<=100&&left.right<=right.x&&left.y===right.y);
 await click(newChat);await wait(`location.pathname==='/c/new' && document.querySelector('.pi-title-button')?.textContent==='Новый диалог'`);
 assert.equal(await js(`document.querySelector('[data-pi-sidebar]').clientWidth`),0);
 await click(expand);await wait(`document.querySelector('[data-pi-sidebar]').clientWidth>200 && !document.querySelector('.pi-window-nav')`);
 console.log('PASS: resizable panels, titlebar layout, collapsed sidebar shortcuts, new chat without reopening sidebar');
}finally{c.close();}
