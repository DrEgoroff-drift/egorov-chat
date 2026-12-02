// Проверка, что собранный интерфейс вообще стартует: пустой #root = сломанная сборка.
// Запуск (из корня проекта):
//   env -u ELECTRON_RUN_AS_NODE PI_UI_PREVIEW_DIST="$PWD/ui/dist" \
//     ./node_modules/.bin/electron tests/automation-preview.cjs --remote-debugging-port=9352 &
//   node ui/scripts/check-boot.mjs 9352
import { connect } from '../../tests/ui-cdp.mjs';

const port = Number(process.argv[2] || 9352);
const client = await connect(port);
try {
  await client.call('Page.reload');
  await new Promise(resolve => setTimeout(resolve, 4000));
  const state = await client.evaluate(`JSON.stringify({
    root: document.getElementById('root')?.children.length ?? 0,
    composer: Boolean(document.querySelector('#prompt-textarea')),
    sidebar: Boolean(document.querySelector('.pi-history')),
    text: (document.body.innerText || '').slice(0, 60),
  })`);
  const parsed = JSON.parse(state);
  const ok = parsed.root > 0 && parsed.composer && parsed.sidebar;
  console.log(ok ? 'ok: интерфейс стартовал' : `ПРОВАЛ: ${state}`);
  process.exitCode = ok ? 0 : 1;
} finally {
  client.close();
}
