// Real Pi + pi-subagents, disposable profile; this test never prompts a model or launches a child.
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const { join, resolve } = require('node:path');
const { randomUUID } = require('node:crypto');
const { PiRuntime } = require('../../src/pi-runtime');
const { fleetRequest } = require('./fleet-client.cjs');

async function main() {
  const root = await fs.mkdtemp('/tmp/egorov-fleet-test-');
  const runtime = resolve(process.argv[2] || join(__dirname, '../../dist/tauri-lab/updated/runtime'));
  const subagents = resolve(process.argv[3] || join(runtime, 'node_modules/pi-subagents'));
  const extension = resolve(process.argv[4] || join(__dirname, 'fleet-extension.ts'));
  const agentDir = join(root, 'agent'), fleetDir = join(root, 'fleet'), sessions = join(root, 'sessions');
  const a = join(root, 'folder-a'), b = join(root, 'folder-b');
  const pi = new PiRuntime({ executable: join(runtime, 'bin/pi'), env: {
    PATH: process.env.PATH, HOME: root, PI_OFFLINE: '1', PI_CODING_AGENT_DIR: agentDir,
    EGOROV_FLEET_DIR: fleetDir, EGOROV_FLEET_DISCOVERY: join(subagents, 'src/agents/agents.js'),
  } });
  try {
    for (const directory of [agentDir, fleetDir, sessions, a, b, join(agentDir, 'agents')]) await fs.mkdir(directory);
    await fs.writeFile(join(agentDir, 'agents', 'fixture-reader.md'), '---\nname: fixture-reader\ndescription: Synthetic role; never launched\n---\nDo not run this fixture.\n');
    const reload = join(root, 'reload.ts');
    await fs.writeFile(reload, `export default (pi) => pi.registerCommand('fixture-reload', {handler: async (_args, ctx) => { await ctx.reload(); }});`);
    const saved = [];
    for (const cwd of [a, b]) {
      const id = randomUUID(), leaf = randomUUID().slice(0, 8), timestamp = new Date().toISOString();
      const file = join(sessions, `${id}.jsonl`);
      await fs.writeFile(file, [
        { type: 'session', version: 3, id, cwd, timestamp },
        { type: 'message', id: leaf, parentId: null, timestamp, message: { role: 'user', content: [{ type: 'text', text: 'Synthetic history; never send' }], timestamp: Date.now() } },
      ].map(row => JSON.stringify(row)).join('\n') + '\n');
      saved.push({ id, file, leaf, cwd });
    }
    // /tmp is symlinked on macOS; use the resolved paths that Pi returns.
    await pi.start(a, saved[0].file, ['--agent-dir', agentDir, '--session-dir', sessions, '-e', subagents, '-e', extension, '-e', reload]);
    const pid = pi.child.pid;
    const status = async (label, cwd, expectedId) => {
      const { sessionId } = await pi.request({ type: 'get_state' });
      if (expectedId) assert.equal(sessionId, expectedId, label);
      try {
        const result = await fleetRequest(fleetDir, pi, { type: 'fleet_status', sessionId, includeRoles: true });
        assert.equal(await fs.realpath(result.cwd), await fs.realpath(cwd));
        assert.equal(result.capabilities?.asyncSpawn, true);
        assert.ok(result.roles?.some(role => role.name === 'fixture-reader'), 'Role catalog absent');
        assert.equal(pi.child.pid, pid);
        console.log(`OK: ${label}`);
      } catch (error) { throw Error(`${label}: ${error.message}`, {cause:error}); }
      return sessionId;
    };
    await status('startup on saved chat A', a, saved[0].id);
    await pi.request({ type: 'switch_session', sessionPath: saved[1].file });
    await status('switch to chat B in another folder', b, saved[1].id);
    await assert.rejects(fleetRequest(fleetDir, pi, { type: 'fleet_status', sessionId: saved[0].id }), /сменился/);
    await pi.request({ type: 'new_session' });
    assert.notEqual(await status('new chat in the same process', b), saved[1].id);
    await pi.request({ type: 'switch_session', sessionPath: saved[0].file });
    await status('switch back to chat A', a, saved[0].id);
    await pi.request({ type: 'clone' });
    const clone = await status('clone with a new session ID', a);
    assert.notEqual(clone, saved[0].id);
    await pi.request({ type: 'prompt', message: '/fixture-reload' });
    await status('reload on the same session ID', a, clone);
  } finally {
    const child = pi.child;
    if (child) {
      const closed = new Promise(done => child.once('close', done));
      pi.stop();
      await closed;
    }
    await fs.rm(root, { recursive: true, force: true });
  }
}
main().catch(error => { console.error(error.message); process.exitCode = 1; });
