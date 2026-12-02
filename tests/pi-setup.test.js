const { GATEWAY } = require('../src/gateway');
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { configurePi, setupStatus, findPi, piEnvironment } = require('../src/pi-setup');

async function fixture(t) {
  const home = await fs.mkdtemp(path.join(os.tmpdir(), 'egorov-pi-setup-'));
  t.after(() => fs.rm(home, { recursive: true, force: true }));
  const dir = path.join(home, '.pi', 'agent');
  const bin = path.join(home, '.local', 'bin');
  const pi = path.join(bin, 'pi');
  await fs.mkdir(bin, { recursive: true });
  await fs.writeFile(pi, '#!/bin/bash\nexit 0\n', { mode: 0o700 });
  await fs.mkdir(dir, { recursive: true });
  return { home, bin, pi, agentDir: dir, env: { PATH: '/usr/bin:/bin' }, file: path.join(dir, 'cliproxyapi.json') };
}
const key = 'sk-fixture-0123456789';

test('Finder PATH resolves a Tsunami launcher and detects GitLab provider forms without exposing the key', async t => {
  const f = await fixture(t);
  const launcher = path.join(f.home, 'tsunami-pi', 'pi');
  await fs.mkdir(path.dirname(launcher));
  await fs.rename(f.pi, launcher);
  await fs.symlink(launcher, f.pi);
  assert.equal(findPi(f.env, f.home), f.pi);
  assert.equal(findPi({ ...f.env, PI_CLI: '/missing-pi' }, f.home), null);
  assert.ok(piEnvironment(f.env, f.home).PATH.split(':').includes('/opt/homebrew/bin'));
  await fs.writeFile(f.file, JSON.stringify({ apiKey: key }));
  const file = path.join(f.agentDir, 'settings.json');
  for (const source of ['git:git.example.invalid/infra/pi-cliproxyapi-provider', 'git:git@git.example.invalid:infra/pi-cliproxyapi-provider.git@deadbeef']) {
    await fs.writeFile(file, JSON.stringify({ packages: [{ source }] }));
    assert.deepEqual(setupStatus(f), { pi: true, tsunami: true, extension: true, configured: true });
  }
});

const accountUrl = GATEWAY + '/v0/resource/plugins/cpa-user-quota/me';
const modelsUrl = GATEWAY + '/v1/models?client_version=pi';
const accountDetails = () => Response.json({ key: 'fixture-account' });
const modelCatalog = () => Response.json({ data: [{ id: 'fixture-model' }] });
const authorized = async url => url === accountUrl ? accountDetails() : modelCatalog();

test('validates the account before checking models, merges settings and writes mode 600 without passing the key to the installer', async t => {
  process.env.PI_PROVIDER_SOURCE = 'git:git@git.example.invalid:infra/pi-cliproxyapi-provider.git@deadbeef';
  t.after(() => { delete process.env.PI_PROVIDER_SOURCE; });
  const f = await fixture(t);
  await fs.writeFile(f.file, JSON.stringify({ fast: true }), { mode: 0o644 });
  let installed = 0;
  const requested = [];
  await configurePi({ ...f, apiKey: ` ${key} `, fetcher: async (url, options) => {
    requested.push(url);
    assert.equal(options.headers.Authorization, `Bearer ${key}`);
    assert.equal(options.redirect, 'error');
    return authorized(url);
  }, run: async (file, argv, options) => {
    installed++;
    assert.equal(file, f.pi);
    assert.equal(argv[0], 'install');
    assert.match(argv[1], /pi-cliproxyapi-provider/);
    assert.equal(JSON.stringify({ argv, options }).includes(key), false);
  } });
  assert.equal(installed, 1);
  assert.deepEqual(requested, [accountUrl, modelsUrl]);
  assert.deepEqual(JSON.parse(await fs.readFile(f.file, 'utf8')), { fast: true, apiKey: key, baseUrl: GATEWAY });
  assert.equal((await fs.stat(f.file)).mode & 0o777, 0o600);
  assert.equal((await fs.readdir(f.agentDir)).length, 2);
  const auth = path.join(f.agentDir, 'auth.json');
  const login = JSON.parse(await fs.readFile(auth, 'utf8')).cliproxyapi;
  assert.equal(login.type, 'oauth');
  assert.equal(login.access, key);
  assert.deepEqual(JSON.parse(login.refresh), { baseUrl: GATEWAY });
  assert.ok(login.expires > Date.now());
  assert.equal((await fs.stat(auth)).mode & 0o777, 0o600);
});

test('a public model catalog cannot authenticate a rejected key or replace an existing key', async t => {
  const f = await fixture(t);
  const auth = path.join(f.agentDir, 'auth.json');
  const saved = JSON.stringify({ cliproxyapi: { type: 'api_key', key: 'fixture-existing-key' } });
  await fs.writeFile(auth, saved);
  const requested = [];
  const fetcher = async url => {
    requested.push(url);
    return url === accountUrl ? new Response(null, { status: 401 }) : modelCatalog();
  };
  await assert.rejects(configurePi({ ...f, apiKey: key, fetcher, run: assert.fail }), /не принял ключ/);
  assert.deepEqual(requested, [accountUrl]);
  assert.equal(await fs.readFile(auth, 'utf8'), saved);
  await assert.rejects(fs.access(f.file), { code: 'ENOENT' });
});

test('unexpected account responses, unavailable gateway and invalid certificate fail closed', async t => {
  const f = await fixture(t);
  const args = { ...f, apiKey: key, run: assert.fail };
  await assert.rejects(configurePi({ ...args, fetcher: async () => modelCatalog() }), /не удалось подтвердить ключ/i);
  await assert.rejects(configurePi({ ...args, fetcher: async () => new Response(null, { status: 403 }) }), /не принял ключ/);
  await assert.rejects(configurePi({ ...args, fetcher: async () => new Response(null, { status: 503 }) }), /шлюз временно недоступен/);
  await assert.rejects(configurePi({ ...args, fetcher: async () => {
    throw new TypeError('fetch failed', { cause: { code: 'CERT_HAS_EXPIRED' } });
  } }), /автоматическую установку даты и времени/);
  await assert.rejects(fs.access(f.file), { code: 'ENOENT' });
});

test('missing models, failed install, different gateway and symlinks do not change existing config', async t => {
  process.env.PI_PROVIDER_SOURCE = 'git:git@git.example.invalid:infra/pi-cliproxyapi-provider.git@deadbeef';
  t.after(() => { delete process.env.PI_PROVIDER_SOURCE; });
  const f = await fixture(t);
  const config = JSON.stringify({ fast: true });
  await fs.writeFile(f.file, config);
  const run = async () => { throw new Error('Git failure'); };
  const fetcher = async url => url === accountUrl ? accountDetails() : Response.json({ models: [] });
  await assert.rejects(configurePi({ ...f, apiKey: key, fetcher, run: assert.fail }), /не вернул доступные модели/);
  await assert.rejects(configurePi({ ...f, apiKey: key, fetcher: authorized, run }), /источнику провайдера/);
  assert.equal(await fs.readFile(f.file, 'utf8'), config);
  await fs.writeFile(f.file, JSON.stringify({ baseUrl: 'https://elsewhere.invalid' }));
  await assert.rejects(configurePi({ ...f, apiKey: key, fetcher: authorized, run }), /другой шлюз/);
  const backup = `${f.file}.original`;
  await fs.rename(f.file, backup);
  await fs.symlink(backup, f.file);
  await assert.rejects(configurePi({ ...f, apiKey: key, fetcher: authorized, run }), /ссылка/);
  assert.equal((await fs.lstat(f.file)).isSymbolicLink(), true);
});

test('the wizard refuses to replace OAuth, corrupt and symlinked auth records before contacting the gateway', async t => {
  const f = await fixture(t);
  const auth = path.join(f.agentDir, 'auth.json');
  const args = { ...f, apiKey: key, fetcher: assert.fail, run: assert.fail };
  await fs.writeFile(auth, JSON.stringify({ cliproxyapi: { type: 'oauth', access: key } }));
  await assert.rejects(configurePi(args), /через \/login/);
  await fs.writeFile(auth, 'not JSON');
  await assert.rejects(configurePi(args), /не удалось прочитать существующий auth.json/i);
  await fs.rename(auth, `${auth}.backup`);
  await fs.symlink(`${auth}.backup`, auth);
  await assert.rejects(configurePi(args), /auth.json — ссылка/);
  await assert.rejects(fs.readFile(f.file), { code: 'ENOENT' });
});

test('explicit save upgrades legacy credentials and rotates a gateway login without touching other providers', async t => {
  const f = await fixture(t);
  const file = path.join(f.agentDir, 'auth.json');
  const other = { type: 'api_key', key: 'other-fixture' };
  await fs.writeFile(file, JSON.stringify({ other, cliproxyapi: { type: 'api_key', key: 'legacy-fixture' } }));
  for (const apiKey of [key, 'fixture-replacement-key']) {
    await configurePi({ ...f, apiKey, fetcher: authorized, run: async () => {} });
    const saved = JSON.parse(await fs.readFile(file, 'utf8'));
    assert.equal(saved.cliproxyapi.access, apiKey);
    assert.equal(saved.cliproxyapi.type, 'oauth');
    assert.deepEqual(saved.other, other);
  }
  await fs.writeFile(file, JSON.stringify({ cliproxyapi: { type: 'oauth', access: key, refresh: JSON.stringify({ baseUrl: 'https://another.invalid' }) } }));
  await assert.rejects(configurePi({ ...f, apiKey: key, fetcher: assert.fail, run: assert.fail }), /через \/login/);
});

test('existing auth.json credentials count as configured', async t => {
  const f = await fixture(t);
  await fs.writeFile(path.join(f.agentDir, 'settings.json'), JSON.stringify({ packages: [{ source: 'npm:pi-cliproxyapi-provider' }] }));
  await fs.writeFile(path.join(f.agentDir, 'auth.json'), JSON.stringify({ cliproxyapi: { type: 'api_key', key } }));
  assert.equal(setupStatus(f).configured, true);
});
