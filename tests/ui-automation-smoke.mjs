import assert from "node:assert/strict";
import fs from "node:fs/promises";
import { connect } from "./ui-cdp.mjs";
const c = await connect(9347);
const A = "11111111-1111-4111-8111-111111111111",
  B = "22222222-2222-4222-8222-222222222222";
const dir = "/tmp/egorov-automation-audit";
await fs.mkdir(dir, { recursive: true });
const wait = async (expression) => {
  for (let i = 0; i < 120; i++) {
    try {
      if (await c.evaluate(expression)) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 100));
  }
  throw Error(expression);
};
const shot = async (name) => {
  const r = await c.call("Page.captureScreenshot", { format: "png" });
  await fs.writeFile(`${dir}/${name}.png`, Buffer.from(r.data, "base64"));
};
const input = async (selector, value) =>
  c.evaluate(
    `(()=>{const e=document.querySelector(${JSON.stringify(selector)});const p=e.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(p,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}));})()`,
  );
const click = (selector) =>
  c.evaluate(`document.querySelector(${JSON.stringify(selector)})?.click()`);
const nav = async (id) => {
  await c.evaluate(`document.querySelector('a[href="/c/${id}"]').click()`);
  await wait(`location.pathname==='/c/${id}'`);
  await new Promise((r) => setTimeout(r, 1200));
};
try {
  await wait(
    `document.querySelector('textarea') && document.querySelector('[aria-label="Model"]') && !document.querySelector('[aria-label="Model"]').disabled`,
  );
  await input("textarea", "QUESTION_ALPHA");
  await wait(`!document.querySelector('[data-testid="send-button"]').disabled`);
  await click('[data-testid="send-button"]');
  await wait(`document.body.textContent.includes('LIVE_ALPHA_123')`);
  await nav(B);
  assert.equal(
    await c.evaluate(`document.body.textContent.includes('LIVE_ALPHA_123')`),
    false,
  );
  await input("textarea", "QUESTION_BETA");
  await wait(`!document.querySelector('[data-testid="send-button"]').disabled`);
  await click('[data-testid="send-button"]');
  await wait(`document.body.textContent.includes('LIVE_BETA_456')`);
  await nav(A);
  await wait(`document.body.textContent.includes('LIVE_ALPHA_123')`);
  assert.equal(
    await c.evaluate(`document.body.textContent.includes('LIVE_BETA_456')`),
    false,
  );
  await shot("parallel-a");
  const running = await c.evaluate("window.piDesktop.runningAgents()");
  assert.deepEqual([...running].sort(), [A, B].sort());
  await c.call("Page.reload");
  await wait(`document.body.textContent.includes('LIVE_ALPHA_123')`);
  await wait(
    `!document.querySelector('[aria-label="Остановить Pi"]').disabled`,
  );
  await shot("restored-after-reload");
  await click('[aria-label="Остановить Pi"]');
  await wait(`!document.querySelector('[aria-label="Остановить Pi"]')`);
  assert.deepEqual(await c.evaluate("window.piDesktop.runningAgents()"), [B]);
  await nav(B);
  await wait(`document.body.textContent.includes('LIVE_BETA_456')`);
  await c.evaluate(`window.piDesktop.request({type:'fixture_finish'},'${B}')`);
  await wait(`!document.querySelector('[aria-label="Остановить Pi"]')`);
  assert.deepEqual(
    await c.evaluate(`window.piDesktop.request({type:'fixture_counts'})`),
    { [A]: 1, [B]: 1 },
  );
  await click('.pi-header-actions .pi-outline-button');
  await c.evaluate(`[...document.querySelectorAll('.pt-panel-head nav button')].find(e=>e.textContent==='Планировщик').click()`);
  await wait(`!!document.querySelector('.pt-scheduler')`);
  await c.evaluate(
    `[...document.querySelectorAll('.pt-scheduler nav button')].find(e=>e.textContent==='+ Создать').click()`,
  );
  await input('[aria-label="Название задания"]', "TEST UI Job");
  await input('[aria-label="Инструкция задания"]', "Составь сводку");
  await shot("job-form");
  await c.evaluate(
    `document.querySelector('.pt-scheduler form button[type="submit"]').click()`,
  );
  await wait(
    `document.querySelector('.pt-scheduler main').textContent.includes('TEST UI Job')`,
  );
  await click('.pt-scheduled-row');
  await c.evaluate(
    `[...document.querySelectorAll('.pt-scheduler main button')].find(e=>e.textContent==='Запустить').click()`, 
  );
  await c.evaluate(
    `[...document.querySelectorAll('.pt-scheduler nav button')].find(e=>e.textContent==='Запуски').click()`,
  );
  await wait(
    `document.querySelector('.pt-scheduler main').textContent.includes('FIXTURE_JOB_OK')`,
  );
  await click('.pt-scheduler summary');
  await shot("job-result");
  await click('[aria-label="Скрыть задачи"]');
  await click('[aria-label="Профиль и настройки"]');
  await wait(`!!document.querySelector('[role="dialog"]')`);
  await c.evaluate(
    `[...document.querySelectorAll('[aria-label="Разделы настроек"] button')].find(e=>e.textContent==='Подключения').click()`,
  );
  await wait(`!!document.querySelector('[aria-label="MCP fixture"]')`);
  assert.equal(
    await c.evaluate(
      `document.querySelector('[aria-label="MCP fixture"]').getAttribute('aria-checked')`,
    ),
    "true",
  );
  await click('[aria-label="MCP fixture"]');
  await wait(
    `document.querySelector('[aria-label="MCP fixture"]').getAttribute('aria-checked')==='false'`,
  );
  await shot("mcp-disabled");
  await fs.writeFile(
    `${dir}/result.json`,
    JSON.stringify(
      {
        ok: true,
        checks: [
          "parallel A/B visible snapshots",
          "A→B→A",
          "reload restoration",
          "Stop A preserves B",
          "one prompt per chat",
          "manual job UI and result",
          "real fixture MCP toggle",
        ],
      },
      null,
      2,
    ),
  );
  console.log(
    "PASS concurrent chats, reload, Stop isolation, jobs UI, MCP fixture switch",
  );
} catch (error) {
  await shot("failure");
  console.error(
    await c.evaluate(
      `({route:location.pathname,text:document.body.innerText.slice(-3500)})`,
    ),
  );
  throw error;
} finally {
  c.close();
}
