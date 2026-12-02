// Synthetic fixture only: automation-preview.cjs on CDP9359, never working chats.
import assert from 'node:assert/strict';
import fs from 'node:fs/promises';
import {connect} from './ui-cdp.mjs';
const c=await connect(Number(process.argv[2]||9359)),out='/tmp/egorov-fullwidth',report={cases:[]};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const wait=async exp=>{for(let i=0;i<100;i++){try{if(await c.evaluate(exp))return;}catch{}await sleep(100)}throw Error(exp)};
const metrics=()=>c.evaluate(`(()=>{const t=document.querySelector('[data-testid=text-input]'),s=t.closest('[data-testid=composer-surface]'),b=s.querySelector('[data-pi-bar]'),pick=s.querySelector('[aria-label=Effort]'),style=getComputedStyle(s);const rect=e=>{const r=e.getBoundingClientRect();return{x:r.x,y:r.y,right:r.right,bottom:r.bottom,width:r.width,height:r.height}};return{text:rect(t),bar:rect(b),pick:rect(pick),surface:rect(s),innerWidth:s.clientWidth-parseFloat(style.paddingLeft)-parseFloat(style.paddingRight),scrollWidth:t.scrollWidth,clientWidth:t.clientWidth,value:t.value,line:getComputedStyle(t).lineHeight,overflow:document.documentElement.scrollWidth>innerWidth}})()`);
const setText=async text=>{await c.evaluate(`(()=>{const t=document.querySelector('[data-testid=text-input]');t.focus();t.select()})()`);await c.call('Input.insertText',{text});if(!text){for(const type of ['keyDown','keyUp'])await c.call('Input.dispatchKeyEvent',{type,key:'Backspace',code:'Backspace',windowsVirtualKeyCode:8})}await wait(`document.querySelector('[data-testid=text-input]').value===${JSON.stringify(text)}`);await sleep(200)};
const shot=async name=>{const{data}=await c.call('Page.captureScreenshot',{format:'png'});await fs.writeFile(`${out}/${name}.png`,Buffer.from(data,'base64'))};
try{
 await fs.mkdir(out,{recursive:true});
 assert.match(await c.evaluate('window.piDesktop.getWorkspace()'),/egorov-automation-ui-/);
 await wait(`!!document.querySelector('[aria-label=Effort]')`);
 for(const width of [1342,900]){
  await c.call('Emulation.setDeviceMetricsOverride',{width,height:824,deviceScaleFactor:1,mobile:false});
  await setText('');let m=await metrics();assert.ok(m.text.height>=18&&m.surface.height<=80,`empty composer: ${m.surface.height}px`);assert.equal(m.line,'18px');assert.ok(m.bar.y>=m.text.bottom);report.cases.push({width,kind:'empty',metrics:m});
  for(const [kind,text] of [['short','Тест'],['unbroken','d'.repeat(600)],['paragraphs','Строка на всю ширину поля. '.repeat(35)+'\nВторая строка']]){
   await setText(text);m=await metrics();report.cases.push({width,kind,metrics:m});
   assert.ok(Math.abs(m.text.width-m.innerWidth)<2,`${kind}: textarea ${m.text.width} vs available ${m.innerWidth}`);
   assert.ok(m.bar.y>=m.text.bottom,`${kind}: controls must be below all text`);
   assert.ok(m.scrollWidth<=m.clientWidth+1,'no horizontal textarea overflow');assert.equal(m.overflow,false);
   await shot(`${width}-${kind}`);
  }
  await setText('Первая');
  for(const type of ['keyDown','keyUp'])await c.call('Input.dispatchKeyEvent',{type,key:'Enter',code:'Enter',windowsVirtualKeyCode:13,modifiers:8,...(type==='keyDown'?{text:'\r'}:{})});
  await c.call('Input.insertText',{text:'Вторая'});
  await wait(`document.querySelector('[data-testid=text-input]').value==='Первая\\nВторая'`);
  assert.equal(await c.evaluate(`!!document.querySelector('.pi-activity-live')`),false,'Shift+Enter must not submit');
  await setText('');m=await metrics();assert.ok(m.text.height>=18&&m.surface.height<=80);assert.ok(m.bar.y>=m.text.bottom);await shot(`${width}-empty`);
 }
 report.ok=true;console.log('PASS: full-width text, controls below, Shift+Enter, two-row empty composer at 1342/900');
}catch(error){report.error=error.message;await shot('failure');throw error;}finally{await fs.writeFile(`${out}/result.json`,JSON.stringify(report,null,2));c.close()}
