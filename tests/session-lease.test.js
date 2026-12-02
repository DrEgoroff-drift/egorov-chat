const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { spawn } = require('node:child_process');
const { once } = require('node:events');
const { sharedSessionLease } = require('../src/session-lease');

test('real processes exclude the same session, and recover an owner killed without cleanup', async t => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'egorov-writer-'));
  const child = spawn(process.execPath, ['-e', `
    require(process.argv[1]).sharedSessionLease(process.argv[2])('one');
    process.stdout.write('ready\\n'); process.stdin.resume();
  `, require.resolve('../src/session-lease'), root]);
  t.after(() => { child.kill(); fs.rmSync(root, { recursive:true, force:true }); });
  const [chunk] = await once(child.stdout, 'data');
  assert.equal(String(chunk), 'ready\n');
  const claim = sharedSessionLease(root);
  assert.throws(() => claim('one'), { code:'SESSION_LEASE_BUSY' });
  const other = claim('two'); other();
  const finished = once(child, 'exit');
  child.kill('SIGKILL'); await finished;
  const release = claim('one');
  assert.throws(() => claim('one'), { code:'SESSION_LEASE_BUSY' });
  release();
  const successor = claim('one');
  release();
  assert.throws(() => claim('one'), { code:'SESSION_LEASE_BUSY' });
  successor();
});
