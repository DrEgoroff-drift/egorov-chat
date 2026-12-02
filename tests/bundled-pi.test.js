const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { execFileSync } = require('node:child_process');
const { createHash } = require('node:crypto');
const { installBundledPi, bundledBin, bundledProvider } = require('../src/bundled-pi');
const { configurePi, findPi } = require('../src/pi-setup');

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'egorov-bundled-pi-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const resources = path.join(home, 'Resources');
  const payload = path.join(resources, 'pi-runtime');
  const source = path.join(home, 'runtime');
  const agentDir = path.join(home, '.pi', 'agent');
  const defaults = path.join(source, 'packages', 'tsunami-pi', 'config', 'defaults');
  const env = { PATH: '/usr/bin:/bin' };
  await fs.mkdir(payload, { recursive: true });
  await fs.mkdir(path.join(source, 'bin'), { recursive: true });
  await fs.mkdir(path.join(source, 'packages', 'cliproxyapi'), { recursive: true });
  await fs.writeFile(path.join(source, 'packages', 'cliproxyapi', 'package.json'), '{}');
  await fs.mkdir(defaults, { recursive: true });
  for (const [name, content] of Object.entries({ settings: { tuiMode:'fullscreen' }, zentui: {}, 'sea-compass': {}, mcp: { fixture: true } })) {
    await fs.writeFile(path.join(defaults, `${name}.json`), JSON.stringify(content));
  }
  const pack = async marker => {
    for (const executable of ['pi', 'node']) await fs.writeFile(path.join(source, 'bin', executable), `#!/bin/bash\n# ${marker}\nexit 0\n`, { mode: 0o755 });
    const archive = path.join(payload, 'runtime.tar.gz');
    execFileSync('/usr/bin/tar', ['-czf', archive, '-C', source, '.']);
    const id = createHash('sha256').update(await fs.readFile(archive)).digest('hex');
    await fs.writeFile(path.join(payload, 'runtime-id'), `${id}\n`);
    return id;
  };
  await pack('first');
  return { home, resources, agentDir, env, pack, payload };
}

test('offline Pi is discoverable; refresh swaps the runtime without rewriting settings or duplicating packages', async t => {
  const f = await fixture(t);
  await installBundledPi(f);
  const pi = path.join(bundledBin(f.home), 'pi');
  assert.equal(findPi(f.env, f.home), pi);
  const file = path.join(f.agentDir, 'settings.json');
  const before = await fs.readFile(file, 'utf8');
  assert.equal(JSON.parse(before).packages.length, 6);
  assert.equal(JSON.parse(before).tuiMode, 'fullscreen');
  await assert.rejects(fs.access(path.join(f.agentDir, 'mcp.json')), { code:'ENOENT' });
  await installBundledPi(f);
  assert.equal(await fs.readFile(file, 'utf8'), before);
  const next = await f.pack('second');
  await installBundledPi({ ...f, register:false });
  assert.match(await fs.realpath(pi), new RegExp(next));
  assert.equal(await fs.readFile(file, 'utf8'), before);
});

test('existing Pi is preserved and the missing provider is registered locally without Git', async t => {
  const f = await fixture(t);
  const external = path.join(f.home, '.local', 'bin', 'pi');
  await fs.mkdir(path.dirname(external), { recursive:true });
  await fs.writeFile(external, '#!/bin/bash\nexit 0\n', { mode:0o755 });
  await fs.mkdir(f.agentDir, { recursive:true });
  const file = path.join(f.agentDir, 'settings.json');
  await fs.writeFile(file, JSON.stringify({ theme:'original', packages:['./other'] }));
  await configurePi({ ...f, apiKey:'sk-fixture-0123456789', fetcher: async url => Response.json(
    url.endsWith('/me') ? { key:'fixture-account' } : [{ slug:'fixture-model' }],
  ), run: assert.fail });
  assert.equal(findPi(f.env, f.home), external);
  assert.deepEqual(JSON.parse(await fs.readFile(file, 'utf8')), {
    theme:'original', packages:['./other', { source:bundledProvider(f.home), extensions:['-extensions/tps.ts'] }],
  });
  await assert.rejects(fs.access(path.join(f.agentDir, 'zentui.json')), { code:'ENOENT' });
});

test('a corrupted bundled archive is rejected before extraction', async t => {
  const f = await fixture(t);
  await fs.appendFile(path.join(f.payload, 'runtime.tar.gz'), 'corruption');
  await assert.rejects(installBundledPi(f), /Пакет Pi повреждён/);
  await assert.rejects(fs.access(path.join(bundledBin(f.home), 'pi')), { code:'ENOENT' });
});
