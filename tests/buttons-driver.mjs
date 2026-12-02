// Helpers for the separately launched tests/buttons-desktop.cjs, never port 9339.
import { connect } from './ui-cdp.mjs';
import fs from 'node:fs/promises';
export const c = await connect(9341);
// The test window is hidden to avoid stealing focus from the working chat.
await c.call('Emulation.setFocusEmulationEnabled', { enabled: true });
const instance = JSON.parse(await fs.readFile('/tmp/egorov-buttons-instance.json', 'utf8'));
if (await fs.realpath(await c.evaluate('window.piDesktop.getWorkspace()')) !== await fs.realpath(instance.workspace)) {
  c.close(); throw new Error('Not the isolated button-test workspace');
}
export const wait = async (expression, timeout=20000) => {
  const end=Date.now()+timeout;
  while(Date.now()<end){if(await c.evaluate(expression)) return; await new Promise(r=>setTimeout(r,200));}
  throw new Error(`UI timeout: ${expression}`);
};
export const click = async label => {
  await c.evaluate(`(()=>{const el=[...document.querySelectorAll('button,a')].find(e=>(e.getAttribute('aria-label')===${JSON.stringify(label)}||e.textContent.trim()===${JSON.stringify(label)})&&e.getBoundingClientRect().width>0);if(!el||el.disabled)throw Error('Button unavailable: '+${JSON.stringify(label)});el.click();})()`);
};
export const type = async (selector,value) => {
  await c.evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});if(!e)throw Error('Missing input');const proto=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:e.tagName==='SELECT'?HTMLSelectElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event(e.tagName==='SELECT'?'change':'input',{bubbles:true}));})()`);
};
export const snapshot = () => c.evaluate(`({route:location.pathname,title:document.querySelector('.pi-header-title p')?.textContent,alerts:[...document.querySelectorAll('[role="alert"]')].map(e=>e.textContent),notice:document.querySelector('[data-pi-dock]')?.textContent,rows:[...document.querySelectorAll('.message-render')].map(e=>({id:e.id,text:e.querySelector('.prose')?.textContent})),draft:document.querySelector('textarea')?.value})`);
export const record = async (name,status,details) => {
  const file='/tmp/egorov-buttons-results.json';let rows=[];try{rows=JSON.parse(await fs.readFile(file,'utf8'));}catch{}
  rows.push({name,status,details,at:new Date().toISOString()});await fs.writeFile(file,JSON.stringify(rows,null,2));console.log(name+': '+status);
};
