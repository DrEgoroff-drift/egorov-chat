// Only against the disposable automation-preview.cjs instance. Click actual screen coordinates.
import assert from 'node:assert/strict';
import {connect} from './ui-cdp.mjs';
const c=await connect(Number(process.argv[2])),js=c.evaluate;
const wait=async exp=>{for(let i=0;i<100;i++){if(await js(`Boolean(${exp})`))return;await new Promise(r=>setTimeout(r,50));}throw Error(exp);};
async function hit(exp){await js(`(${exp}).scrollIntoView({block:'nearest'})`);await new Promise(r=>setTimeout(r,300));const p=await js(`(()=>{const el=${exp},r=el.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2,top=document.elementFromPoint(x,y);return {x,y,ok:el.contains(top),top:top?.outerHTML.slice(0,950)}})()`);assert(p.ok,`${exp} covered: ${p.top}`);for(const type of ['mousePressed','mouseReleased'])await c.call('Input.dispatchMouseEvent',{type,x:p.x,y:p.y,button:'left',clickCount:1});}
const el=s=>`document.querySelector(${JSON.stringify(s)})`, opt=`[...document.querySelectorAll('[role=option]')].filter(o=>o.getClientRects().length)`,panel=el('.pi-settings');
const escape=async()=>{for(const type of ['keyDown','keyUp'])await c.call('Input.dispatchKeyEvent',{type,key:'Escape',code:'Escape',windowsVirtualKeyCode:27});};
try{
 await wait(el('.pi-sidebar-account'));assert.match(await js('window.piDesktop.getWorkspace()'),/egorov-automation-ui-/);
 const message=el('.pi-message .prose p'),size=()=>js(`parseFloat(getComputedStyle(${message}).fontSize)`);await wait(message);const before=await size();
 await hit(el('.pi-sidebar-account'));await wait(panel);await hit(`[...document.querySelectorAll('.pi-pref-aside button')].find(b=>b.textContent==='Интерфейс')`);
 const triggers=await js(`[...document.querySelectorAll('.pi-pref-interface [data-testid][aria-expanded]')].map(b=>b.dataset.testid)`);assert(triggers.includes('font-size-selector')&&triggers.length>=5,JSON.stringify(triggers));
 for(const id of triggers){const trigger=el(`[data-testid="${id}"]`);await hit(trigger);await wait(`${opt}.length`);
   // Outside a native window, "visible" is not enough: the clickable option must win hit testing.
   if(id==='font-size-selector'){await hit(`${opt}.at(-1)`);await wait(`${trigger}.getAttribute('aria-expanded')!=='true'`);assert((await size())>before);}
   else{const target={'theme-selector':'dark','dropdown-menu':'ru-RU',chatDirection:'ltr','clock-format-selector':'24h'}[id];assert(target,id);const option=`${opt}.find(o=>o.dataset.theme===${JSON.stringify(target)})`;const label=await js(`(${option}).textContent.trim()`);await hit(option);await wait(`${trigger}.getAttribute('aria-expanded')!=='true' && ${trigger}.textContent.includes(${JSON.stringify(label)})`);}
   assert(await js(`!!${panel}`),id);console.log(id,'OK');
 }
 const font=el('[data-testid="font-size-selector"]');await hit(font);await wait(`${opt}.length`);await escape();await wait(`!${opt}.length`);assert(await js(`!!${panel}`));
 const scale=()=>js('getComputedStyle(document.documentElement).fontSize');const normal=await scale();await hit(el('[data-testid="ui-scale-increase"]'));await wait(`getComputedStyle(document.documentElement).fontSize!==${JSON.stringify(normal)}`);await hit(el('[data-testid="ui-scale-decrease"]'));await wait(`getComputedStyle(document.documentElement).fontSize===${JSON.stringify(normal)}`);
 await hit(el('[aria-label="Закрыть настройки"]'));await wait(`!${panel}`);await c.call('Page.reload');await wait(message);assert((await size())>before);
 console.log('PASS: real option clicks, nested Escape, UI scale, visible font change and persistence');
}finally{c.close();}
