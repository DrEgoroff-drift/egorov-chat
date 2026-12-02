// Run only with the disposable automation-preview.cjs fixture.
import assert from 'node:assert/strict';
import { connect } from './ui-cdp.mjs';
const {evaluate:js,call,close}=await connect(Number(process.argv[2]));
async function waitFor(expr){for(let i=0;i<80;i++){if(await js(`Boolean(${expr})`))return;await new Promise(r=>setTimeout(r,100));}throw Error(expr);}
try{
  await waitFor(`document.querySelector('[data-todo-message]')`);
  assert.equal(await js(`document.querySelector('.pi-title-button').textContent`),'TEST A');
  const p="document.querySelector('.pt-panel')";
  assert.match(await js('window.piDesktop.getWorkspace()'),/egorov-automation-ui-/);
  const quote='Fixture history A. '+('Длинная цитата из чата. ').repeat(22)+'https://example.test/'+('a'.repeat(160));
  await js(`localStorage.setItem('egorov:todos:width','288')`);
  await js(`(()=>{let el=document.querySelector('[data-todo-message] .prose')||document.querySelector('[data-todo-message] [data-message-text]');el.textContent=${JSON.stringify(quote)};const r=document.createRange();r.selectNodeContents(el);getSelection().removeAllRanges();getSelection().addRange(r)})()`);
  await waitFor(`document.querySelector('.pt-capture')`);await js(`document.querySelector('.pt-capture').click()`);await waitFor(`${p}?.querySelector('.pt-entry input')?.value`);
  await waitFor(`document.activeElement===${p}.querySelector('.pt-entry input')`);
  for(const width of [1250,760]) {
    await call('Emulation.setDeviceMetricsOverride',{width,height:824,deviceScaleFactor:1,mobile:false});
    await waitFor(`${p}.offsetWidth===288 && document.body.hasAttribute('data-pt-overlay')===${width<=800}`);
    const layout=await js(`(()=>{const panel=${p},form=panel.querySelector('.pt-compose'),preview=form.querySelector('.pt-cut'),controls=[...form.querySelectorAll('input,button'),panel.querySelector('.pt-panel-head')],r=panel.getBoundingClientRect();return {scroll:panel.scrollLeft,overflow:form.scrollWidth-form.clientWidth,trimmed:preview.scrollWidth>preview.clientWidth,inside:controls.every(el=>{const b=el.getBoundingClientRect();return b.left>=r.left&&b.right<=r.right+1})}})()`);
    assert.deepEqual(layout,{scroll:0,overflow:0,trimmed:true,inside:true},`capture layout at ${width}px: ${JSON.stringify(layout)}`);
  }
  await call('Emulation.clearDeviceMetricsOverride');
  await js('new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve)))');
  await js(`(()=>{const el=${p}.querySelector('[aria-label="Добавить задачу"]'),b=el.getBoundingClientRect(),top=document.elementFromPoint(b.left+b.width/2,b.top+b.height/2);if(!el.contains(top))throw Error('Add button covered');el.click()})()`);
  await waitFor(`${p}.querySelector('.pt-row-body')`);
  await js(`${p}.querySelector('.pt-row-body').click()`);await waitFor(`${p}.querySelector('dialog[open]')`);assert.match(await js(`${p}.querySelector('dialog').textContent`),/Пунктов пока нет/);await js(`${p}.querySelector('.pt-quick-open').click()`);await waitFor(`${p}.querySelector('.pt-source')`);
  assert.equal(await js(`${p}.querySelector('blockquote').textContent`),quote);
  await js(`${p}.querySelector('.pt-scroll textarea').focus()`);await call('Input.insertText',{text:'1. Проверка\n2. Готово'});await js(`${p}.querySelector('.pt-scroll form').requestSubmit()`);await waitFor(`${p}.querySelectorAll('.pt-step').length===2`);
  await js(`${p}.querySelector('.pt-step input').click()`);await waitFor(`${p}.querySelector('h4').textContent.includes('1/2')`);
  const task=await js(`window.piDesktop.todos().then(s=>s.tasks[0])`);assert(task.numbered&&task.sessionId==='11111111-1111-4111-8111-111111111111'&&task.messageId);
  await js(`${p}.querySelector('.pt-back').click()`);await js(`${p}.querySelector('.pt-row-body small').click()`);await waitFor(`${p}.querySelectorAll('.pt-quick-step').length===2`);assert.match(await js(`${p}.querySelector('.pt-quick-step').textContent`),/1\. Проверка/);await js(`${p}.querySelector('.pt-quick-step input').click()`);await waitFor(`${p}.querySelector('.pt-quick-content h4').textContent.includes('0/2')`);await call('Input.dispatchKeyEvent',{type:'keyDown',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await call('Input.dispatchKeyEvent',{type:'keyUp',key:'Escape',code:'Escape',windowsVirtualKeyCode:27});await waitFor(`!document.querySelector('.pt-quick-view')`);assert.match(await js(`${p}.querySelector('.pt-row-body').textContent`),/Пункты: 0\/2/);await js(`${p}.querySelector('.pt-delete').click()`);await waitFor(`!${p}.querySelector('.pt-row-body')`);
  await js(`${p}.querySelector('.pt-notice button').click()`);await waitFor(`${p}.querySelector('.pt-row-body')`);
  await call('Page.reload');await waitFor(`document.querySelector('.pi-header-actions')`);await js(`Array.from(document.querySelectorAll('.pi-header-actions button')).find(b=>b.textContent==='Задачи').click()`);await waitFor(`${p}.querySelector('.pt-row-body')`);
  console.log('OK: selection → persisted task → numbered steps → trash → undo → reload');
}finally{close();}
