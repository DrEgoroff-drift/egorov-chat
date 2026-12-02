const { GATEWAY } = require('../src/gateway');
// Runs the actual renderer, preload and wizard IPC against an in-process fake gateway.
const { app, BrowserWindow } = require('electron');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { spawn } = require('node:child_process');
const http = require('node:http');
const { once } = require('node:events');
const resources = path.join(path.resolve(process.argv[2]), 'Contents', 'Resources');
const { showPiSetup } = require(path.join(resources, 'app.asar/src/setup-window'));
const { bundledBin } = require(path.join(resources, 'app.asar/src/bundled-pi'));
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'egorov-wizard-smoke-'));
const agentDir = path.join(home, '.pi', 'agent');
const key = 'sk-fixture-wizard-not-real';
process.env.HOME = home;
process.env.PATH = '/usr/bin:/bin';
delete process.env.PI_CLI;
delete process.env.CLIPROXYAPI_PROVIDER_ID;
app.setPath('userData', path.join(home, 'profile'));
app.setPath('sessionData', path.join(home, 'profile'));
app.on('window-all-closed', () => {});
const requests = [];
const accountUrl = GATEWAY + '/v0/resource/plugins/cpa-user-quota/me';
const modelsUrl = GATEWAY + '/v1/models?client_version=pi';

app.whenReady().then(async () => {
  const finished = showPiSetup({ agentDir, resources, fetcher: async (url, options) => {
    requests.push(url);
    assert.equal(options.headers.Authorization, `Bearer ${key}`);
    if (url === accountUrl) {
      if (requests.length === 1) return new Response(null, { status: 401 });
      return Response.json({ key: 'fixture-account' });
    }
    assert.equal(url, modelsUrl);
    return Response.json({ data: [{ id: 'fixture-model' }] });
  } });
  const win = BrowserWindow.getAllWindows()[0];
  const evaluate = script => win.webContents.executeJavaScript(script);
  const until = async expression => {
    for (let i = 0; i < 300; i++) {
      if (await evaluate(expression).catch(() => false)) return;
      await sleep(100);
    }
    assert.fail(`Wizard timed out: ${expression}`);
  };
  await until(`document.querySelector('#state')?.textContent==='Pi пока не установлен'`);
  await evaluate(`(() => {
    const input = document.querySelector('#key');
    input.value = ${JSON.stringify(key)};
    input.dispatchEvent(new Event('input'));
    document.querySelector('#save').click();
  })()`);
  await until(`document.querySelector('#message').textContent.includes('не принял ключ') && !document.querySelector('#save').disabled`);
  assert.ok(fs.existsSync(path.join(bundledBin(home), 'pi')), 'the first submit installed bundled Pi');
  assert.equal(fs.existsSync(path.join(agentDir, 'auth.json')), false);
  assert.equal(await evaluate(`document.querySelector('#key').value === ${JSON.stringify(key)}`), true);
  void evaluate(`document.querySelector('#save').click()`).catch(() => {});
  assert.equal(await Promise.race([finished, sleep(15000, false, { ref: false })]), true);
  assert.deepEqual(requests, [accountUrl, accountUrl, modelsUrl]);
  const read = file => JSON.parse(fs.readFileSync(path.join(agentDir, file), 'utf8'));
  const auth = read('auth.json'), config = read('cliproxyapi.json');
  const login = auth.cliproxyapi;
  assert.equal(login.type, 'oauth');
  assert.equal(login.access, key);
  assert.ok(login.expires > Date.now());
  assert.deepEqual(JSON.parse(login.refresh), { baseUrl: GATEWAY });
  assert.equal(config.baseUrl, GATEWAY);
  assert.equal(config.apiKey, key);

  // Change only the destination in this disposable profile. Pi must read its
  // credentials from the wizard, not from a test environment variable or /login.
  let recordInference;
  const reached = new Promise(resolve => { recordInference = resolve; });
  const server = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    if (req.url.split('?')[0] === '/v1/models') {
      res.end(JSON.stringify({ models: [{ slug: 'fixture-model', display_name: 'Fixture', visibility: 'list', supported_in_api: true, context_window: 16384, max_tokens: 2048 }] }));
    } else {
      if (req.method === 'POST' && req.url.endsWith('/responses')) recordInference(req.headers.authorization === `Bearer ${key}`);
      res.writeHead(400).end(JSON.stringify({ error: { message: 'End of auth smoke test' } }));
    }
  });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  let child, ended;
  try {
    const baseUrl = `http://127.0.0.1:${server.address().port}`;
    login.refresh = JSON.stringify({ ...JSON.parse(login.refresh), baseUrl });
    fs.writeFileSync(path.join(agentDir, 'auth.json'), JSON.stringify(auth));
    fs.writeFileSync(path.join(agentDir, 'cliproxyapi.json'), JSON.stringify({ ...config, baseUrl }));
    child = spawn(path.join(bundledBin(home), 'pi'), ['--mode','json','--no-session','--model','cliproxyapi/fixture-model','Reply OK'], {
      env: { HOME: home, PATH: '/usr/bin:/bin:/usr/sbin:/sbin', TMPDIR: home }, cwd: home, stdio: 'ignore',
    });
    ended = once(child, 'close');
    assert.equal(await Promise.race([reached, ended.then(() => 'Pi exited before inference'), sleep(20000, 'Inference timed out', { ref: false })]), true);
  } finally {
    if (child && child.exitCode === null && child.signalCode === null) child.kill();
    if (ended) await ended;
    server.closeAllConnections();
    server.close();
  }
  console.log('OK: packaged wizard rejects an invalid key; bundled Pi authenticates first inference without /login');
}).then(() => app.exit(0), error => { console.error(error); app.exit(1); });
app.on('quit', () => fs.rmSync(home, { recursive: true, force: true }));
