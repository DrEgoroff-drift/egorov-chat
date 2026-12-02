// Real main.js + preload + adapter + Pi, but with a separate Electron profile/workspace.
// No fake RPC. Global provider configuration is shared for authentication; tests must not save it.
// ./node_modules/.bin/electron tests/buttons-desktop.cjs --remote-debugging-port=9341
const { app } = require('electron');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const root = process.env.PI_BUTTONS_ROOT || fs.mkdtempSync(path.join(os.tmpdir(), 'egorov-buttons-'));
if (!path.basename(root).startsWith('egorov-buttons-')) throw new Error('Test root required');
const workspace = path.join(root, 'workspace');
fs.mkdirSync(workspace, { recursive: true });
fs.mkdirSync(path.join(root, 'profile'), { recursive: true });
app.setPath('userData', path.join(root, 'profile'));
process.env.PI_DESKTOP_WORKSPACE = workspace;
fs.writeFileSync('/tmp/egorov-buttons-instance.json', JSON.stringify({ root, workspace, pid: process.pid }, null, 2));
app.on('browser-window-created', (_event, window) => {
  window.webContents.setBackgroundThrottling(false);
  window.hide();
});
if (process.env.PI_BUTTONS_DIST) {
  const adapter = require('../src/chat-adapter');
  const create = adapter.createChatAdapter;
  adapter.createChatAdapter = options => create({ ...options, staticRoot: process.env.PI_BUTTONS_DIST });
}
require('../src/main.js');
