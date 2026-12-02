// Run against tests/automation-preview.cjs only, never a real Pi session.
// PI_UI_PREVIEW_DIST=... electron tests/automation-preview.cjs --remote-debugging-port=9369
import assert from 'node:assert/strict';
import { connect } from './ui-cdp.mjs';

const c = await connect(Number(process.env.PI_TEST_CDP_PORT || 9369));
let runId;
const marker = 'NEW_CHAT_REGRESSION';
const wait = async expression => {
  for (let i = 0; i < 120; i++) {
    if (await c.evaluate(expression)) return;
    await new Promise(resolve => setTimeout(resolve, 100));
  }
  throw Error(`Timed out: ${expression}`);
};
const newChat = () => c.evaluate(`document.querySelector('.pi-new-chat').click()`);
const clean = async () => {
  assert.equal(await c.evaluate('location.pathname'), '/c/new');
  const text = await c.evaluate(`document.querySelector('[data-pi-chat]')?.textContent || ''`);
  assert.ok(!text.includes(marker) && !text.includes('LIVE_BETA_456') && !text.includes('LATE_OLD_RESPONSE'), text);
  assert.equal(await c.evaluate(`document.querySelector('.pi-title-button')?.textContent`), 'Новый диалог');
  assert.equal(await c.evaluate(`!!document.querySelector('.pi-activity-live')`), false);
};

try {
  assert.match(await c.evaluate('window.piDesktop.getWorkspace()'), /egorov-automation-ui-/);
  await wait(`!!document.querySelector('.pi-new-chat')`);
  await newChat();
  await wait(`location.pathname === '/c/new' && !!document.querySelector('[data-testid="text-input"]')`);
  await c.evaluate(`document.querySelector('[data-testid="text-input"]').focus()`);
  await c.call('Input.insertText', { text: marker });
  await wait(`!document.querySelector('[data-testid="send-button"]').disabled`);
  await c.evaluate(`document.querySelector('[data-testid="send-button"]').click()`);
  await wait(`document.querySelector('[data-pi-chat]')?.textContent.includes('LIVE_BETA_456')`);
  [runId] = await c.evaluate('window.piDesktop.runningAgents()');
  assert.ok(runId && runId !== 'new');
  assert.equal(await c.evaluate('location.pathname'), '/c/new', 'First turn still uses the new-chat route');

  await newChat();
  await wait(`!document.querySelector('[data-pi-chat]')?.textContent.includes('${marker}') && document.querySelector('.pi-title-button')?.textContent === 'Новый диалог'`);
  await clean();
  assert.deepEqual(await c.evaluate('window.piDesktop.runningAgents()'), [runId]);
  assert.equal((await c.evaluate(`window.piDesktop.request({type:'fixture_counts'})`))[runId], 1);
  assert.deepEqual((await c.evaluate(`window.piDesktop.request({type:'fixture_audit'})`)).aborts, []);

  await c.evaluate(`window.piDesktop.request({type:'fixture_emit',record:{type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'LATE_OLD_RESPONSE'}}},'${runId}')`);
  await new Promise(resolve => setTimeout(resolve, 1200));
  await clean();
  await newChat();
  await clean();
  await c.evaluate(`window.piDesktop.request({type:'fixture_finish'},'${runId}')`);
  await new Promise(resolve => setTimeout(resolve, 1200));
  await clean();
  await wait(`!!document.querySelector('a[href="/c/${runId}"]')`);
  await c.evaluate(`document.querySelector('a[href="/c/${runId}"]').click()`);
  await wait(`document.querySelector('[data-pi-chat]')?.textContent.includes('${marker}') && document.querySelector('[data-pi-chat]')?.textContent.includes('LIVE_BETA_456')`);
  console.log('PASS: new chat clears the view, ignores old events, and preserves the background conversation');
} finally {
  c.close();
}
