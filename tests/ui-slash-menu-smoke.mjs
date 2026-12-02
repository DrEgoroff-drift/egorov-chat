import assert from 'node:assert/strict';
import {connect} from './ui-cdp.mjs';
const c = await connect(Number(process.argv[2]));
const input = `document.querySelector('textarea[name=text]')`, menu = `document.querySelector('.pi-slash-menu')`;
const wait = async expr => {for(let i=0;i<100;i++){if(await c.evaluate(`Boolean(${expr})`)) return;await new Promise(r=>setTimeout(r,60));}throw Error(expr);};
const key = async (key,code) => {for(const type of ['keyDown','keyUp'])await c.call('Input.dispatchKeyEvent',{type,key,code:key,windowsVirtualKeyCode:code});};
const type = text => c.call('Input.insertText',{text});
try {
  await wait(input);assert.match(await c.evaluate('window.piDesktop.getWorkspace()'),/egorov-automation-ui-/);
  await c.evaluate(`${input}.focus()`);await type('/');await wait(`${menu}?.textContent.includes('/skill:demo')`);
  await key('ArrowDown',40);await key('Tab',9);await wait(`${input}.value==='/settings ' && !${menu}`);
  await key('Enter',13);await wait(`document.querySelector('.pi-settings')`);await key('Escape',27);await wait(`!document.querySelector('.pi-settings')`);
  await c.evaluate(`${input}.focus()`);await type('/ski');await wait(`${menu}?.querySelectorAll('button').length===1`);
  const {x,y,ok} = await c.evaluate(`(()=>{const a=${menu}.querySelector('button'),r=a.getBoundingClientRect(),x=r.left+r.width/2,y=r.top+r.height/2;return {x,y,ok:a.contains(document.elementFromPoint(x,y))&&r.bottom<=${input}.getBoundingClientRect().top};})()`);assert(ok,'clickable above composer');
  for(const event of ['mousePressed','mouseReleased'])await c.call('Input.dispatchMouseEvent',{type:event,button:'left',clickCount:1,x,y});await wait(`${input}.value==='/skill:demo ' && !${menu}`);
  await c.evaluate(`${input}.select()`);await type('/com');await wait(`${menu}?.textContent.includes('/compact')`);await key('Escape',27);await wait(`!${menu} && ${input}.value==='/com'`);
  await c.evaluate(`${input}.select()`);await type('путь /');await wait(`!${menu}`);
  console.log('PASS: slash, runtime skill, prefix, arrows, Tab, click, Escape, settings submission and literal slash.');
} finally {c.close();}
