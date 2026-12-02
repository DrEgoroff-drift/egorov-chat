const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createChatAdapter } = require('../src/chat-adapter');

test('new chats use the chosen folder even after opening history in another folder', async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'egorov-workspace-'));
  const home = path.join(root, 'Home');
  const project = path.join(root, 'New Project');
  const oldFile = path.join(root, 'existing.jsonl');
  await fs.writeFile(oldFile, `${JSON.stringify({ type: 'session', id: 'existing', cwd: home })}\n`);
  const starts = [];
  let workspace = home, rpcState;
  const adapter = createChatAdapter({
    staticRoot: root, sessionsRoot: root, getWorkspace: () => workspace,
    async startPi(file, cwd) {
      starts.push([file, cwd]);
      return rpcState = { sessionId: file ? 'existing' : `new-${starts.length}`, sessionFile: file };
    },
    requestRpc: async command => {
      assert.equal(command.type, 'get_state', 'a session in a different folder needs a different Pi process');
      return rpcState;
    },
    subscribeRpc: () => () => {},
  });
  t.after(async () => { adapter.close(); await fs.rm(root, { recursive: true, force: true }); });

  await adapter.activate('new');
  workspace = project;
  assert.equal((await adapter.activate('new')).sessionId, 'new-2', 'invalidate idle new-chat runtime after changing workspace');
  assert.equal((await adapter.activate('existing')).sessionId, 'existing');
  assert.equal((await adapter.activate('new')).sessionId, 'new-4');
  assert.deepEqual(starts, [[undefined, home], [undefined, project], [oldFile, home], [undefined, project]]);
});
