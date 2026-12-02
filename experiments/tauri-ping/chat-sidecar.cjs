// Local transport for the existing React client. stdout's first line is a private handshake, never a log.
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const { randomBytes } = require('node:crypto');
const { execFile, spawn } = require('node:child_process');
const { promisify } = require('node:util');
const { pathToFileURL } = require('node:url');
const { PiRuntime } = require('../../src/pi-runtime');
const { GATEWAY, isGatewayProvider, piEnvironment, bundledGatewayStatus, connectBundledGateway } = require('../../src/pi-setup');
const piSettings = require('../../src/pi-settings');
const { Connections } = require('../../src/connections');
const { SELF_PATH, fetchQuota } = require('../../src/quota');
const { createChatAdapter } = require('../../src/chat-adapter');
const { PersonalTodos } = require('../../src/personal-todos');
const { serveTodos } = require('../../src/todo-rpc');
const { Jobs } = require('../../src/jobs');
const { createJobExecutor, listJobModels } = require('../../src/job-executor');
const { searchSessionText } = require('../../src/session-catalog');
const shared = require('./shared-history.cjs');
const { sharedSessionLease } = require('../../src/session-lease');
const { fleetRequest } = require('./fleet-client.cjs');
const {replyHint} = require('../../src/reply-hint');
const allowed = new Set([
  'get_state', 'get_available_models', 'get_available_thinking_levels', 'get_entries', 'get_session_stats',
  'get_commands', 'get_last_assistant_text', 'set_model', 'set_thinking_level', 'set_session_name',
  'fork_answer', 'abort', 'abort_retry', 'clear_queue', 'follow_up', 'steer', 'bash', 'abort_bash',
  'pet_input_detail', 'pet_input_answer', 'fleet_status', 'fleet_control', 'clone', 'fork', 'compact',
  'get_tree', 'get_fork_messages', 'set_auto_compaction', 'set_steering_mode', 'set_follow_up_mode', 'export_html',
]);

function readSettings(agent) {
  try { return JSON.parse(fs.readFileSync(path.join(agent, 'settings.json'), 'utf8')); }
  catch (e) {
    if (e.code === 'ENOENT') return {};
    throw Error('Не удалось прочитать настройки Pi');
  }
}

async function start() {
  const [rt, profile, ui] = process.argv.slice(2);
  const token = randomBytes(32).toString('hex');
  const home = os.homedir();
  const agent = process.env.PI_CODING_AGENT_DIR || path.join(home, '.pi', 'agent');
  const test = process.env.EGOROV_LAB_TEST === '1';
  fs.mkdirSync(path.join(profile, 'workspace'), { recursive: true, mode: 0o700 });
  const drafts = require('./draft-store.cjs').store(path.join(profile, 'drafts'));
  const conf = shared.paths(home, agent, profile, process.env);
  const sessions = conf.root;
  const acquireWriter = sharedSessionLease(sessions);
  let cwd = conf.cwd;
  const peerBusy = test ? async () => false : shared.peerGuard(conf.port);
  const settings = readSettings(agent);
  const sources = Array.isArray(settings.packages) ? settings.packages.map(item => typeof item === 'string' ? item : item?.source) : [];
  const flags = ['--agent-dir', agent, ...(conf.override ? ['--session-dir', sessions] : []), '--tools', '+grep,+find,+ls'];
  if (test) flags.push('--model', 'local-fixture/pilot');
  else {
    // Add pinned tools to an unconfigured profile, never install anything or override a user's package selection.
    if (!Array.isArray(settings.packages)) for (const name of ['pi-web-access','@upstash/context7-pi']) {
      flags.push('-e', path.join(rt, 'node_modules', name));
    }
    // Keep the existing profile's registered extensions. An empty/offline profile uses the pinned copies.
    if (!sources.some(source => isGatewayProvider(source, home))) flags.push('-e', path.join(rt, 'packages/cliproxyapi/extensions/index.ts'));
    if (!sources.some(source => typeof source === 'string' && /(?:^|[/:])pi-subagents(?:\.git)?(?:@[^/]+)?\/?$/i.test(source))) {
      flags.push('-e', path.join(rt, 'node_modules/pi-subagents'));
    }
  }

  function setWorkspace(folder) {
    if (typeof folder !== 'string' || !path.isAbsolute(folder) || folder.includes('\0')) throw Error('Некорректная папка');
    const next = fs.realpathSync(folder);
    if (!fs.statSync(next).isDirectory()) throw Error('Это не папка');
    const dest = path.join(profile, 'workspace.json');
    const temp = dest + '.' + randomBytes(8).toString('hex');
    try {
      fs.writeFileSync(temp, JSON.stringify({ cwd: next }), { mode: 0o600, flag: 'wx' });
      fs.renameSync(temp, dest);
    } finally { fs.rmSync(temp, { force: true }); }
    return cwd = next;
  }
  async function importSession() {
    let file;
    try {
      file = test ? path.join(home, 'fixture-import.jsonl') : (await promisify(execFile)('/usr/bin/osascript', ['-e',
        'POSIX path of (choose file with prompt "Импорт диалога Pi (.jsonl)")'])).stdout.replace(/\r?\n$/, '');
    } catch (e) {
      if (e.stderr?.includes('(-128)')) return { imported:false };
      throw Error('Не удалось выбрать файл диалога');
    }
    const source = fs.realpathSync(file), info = fs.statSync(source);
    if (!info.isFile() || path.extname(source).toLowerCase() !== '.jsonl' || info.size > 50 * 1024 * 1024) throw Error('Нужен файл Pi .jsonl до 50 МБ');
    const buffer = fs.readFileSync(source);
    let header;
    try { header = JSON.parse(buffer.toString('utf8', 0, Math.min(Math.max(0, buffer.indexOf(10)), 64_000)).replace(/^\uFEFF/, '')); }
    catch { throw Error('В файле нет заголовка диалога Pi'); }
    if (header?.type !== 'session' || typeof header.id !== 'string' || !/^[\w.-]{1,200}$/.test(header.id) || !path.isAbsolute(header.cwd || '') || !Number.isFinite(Date.parse(header.timestamp))) throw Error('Это не диалог Pi');
    if (source.startsWith(path.resolve(sessions) + path.sep)) return { imported:false, sessionId:header.id };
    const release = acquireWriter(header.id);
    try {
      if (await a.hasSession(header.id)) return { imported:false, sessionId:header.id };
      const destination = path.join(sessions, 'imported');
      fs.mkdirSync(destination, { recursive:true, mode:0o700 });
      const target = path.join(destination, `${Date.now()}-${randomBytes(6).toString('hex')}.jsonl`);
      const stage = target + '.tmp';
      try { fs.writeFileSync(stage, buffer, {flag:'wx', mode:0o600}); fs.renameSync(stage, target); }
      finally { fs.rmSync(stage, {force:true}); }
      return { imported:true, sessionId:header.id };
    } finally { release(); }
  }
  async function chooseWorkspace() {
    try {
      const { stdout } = await promisify(execFile)('/usr/bin/osascript', ['-e', 'POSIX path of (choose folder with prompt "Выберите рабочую папку новых диалогов")']);
      return setWorkspace(stdout.replace(/\r?\n$/, ''));
    } catch (e) {
      if (e.stderr?.includes('(-128)')) return null;
      throw Error('Не удалось выбрать рабочую папку');
    }
  }

  // Same store for the pane and agent. Only an explicit folder-picker action enables the personal vault mirror.
  let todoRevision = 0;
  const tasks = new PersonalTodos(path.join(profile, 'personal-todos'), () => { todoRevision++; });
  async function chooseTodoVault() {
    let folder;
    try {
      folder = test ? path.join(home, 'fixture-vault') : (await promisify(execFile)('/usr/bin/osascript', ['-e',
        'POSIX path of (choose folder with prompt "Выберите личный vault Obsidian для копии задач")'])).stdout.replace(/\r?\n$/, '');
    } catch(e) { if(e.stderr?.includes('(-128)'))return tasks.snapshot(); throw Error('Не удалось выбрать личный vault.'); }
    return tasks.vault(folder);
  }
  const todos = await serveTodos(tasks);
  const fleetDir = fs.mkdtempSync('/tmp/egorov-fleet-');
  const env = piEnvironment({ ...process.env, PI_CODING_AGENT_DIR: agent, EGOROV_TODO_SOCKET: todos.address, EGOROV_FLEET_DIR: fleetDir, EGOROV_FLEET_DISCOVERY:path.join(rt,'node_modules/pi-subagents/src/agents/agents.js') });
  flags.push('-e', path.join(__dirname, 'extensions/fleet-extension.ts'));
  const requestRuntime = (proc, command, timeout) => ['fleet_status', 'fleet_control'].includes(command.type)
    ? fleetRequest(fleetDir, proc, command) : proc.request(command, timeout);
  const children = new Set();
  function runtime() {
    const proc = new PiRuntime({ executable: path.join(rt, 'bin/pi'), env, extension: path.join(__dirname, 'extensions/personal-todos.ts') });
    children.add(proc);
    return proc;
  }
  const proc = runtime();
  const subscribe = (p, fn) => {
    p.on('record', fn);
    return () => p.off('record', fn);
  };
  function openSession(_id, file, dir) {
    const child = runtime();
    return {
      start: () => child.start(dir, file, flags),
      request: (command, timeout) => requestRuntime(child, command, timeout),
      write: command => child.send(command),
      subscribe: fn => subscribe(child, fn),
      stop() { child.stop(); children.delete(child); },
    };
  }
  const settingsFile = path.join(agent, 'settings.json');
  let trustStore;
  async function trust(enabled) {
    trustStore ||= import(pathToFileURL(path.join(rt, 'node_modules/@earendil-works/pi-coding-agent/dist/core/trust-manager.js')).href)
      .then(({ ProjectTrustStore }) => new ProjectTrustStore(agent));
    const store = await trustStore;
    const folder = fs.realpathSync(cwd);
    if (typeof enabled === 'boolean') {
      if (fs.lstatSync(path.join(agent, 'trust.json'), {throwIfNoEntry:false})?.isSymbolicLink()) throw Error('trust.json — ссылка. Измените доверие в Pi.');
      store.set(folder, enabled);
    }
    const value = store.getEntry(folder);
    return { trusted:value?.decision ?? null, path:value?.path || folder };
  }
  let settingUp = false, awake;
  function setAwake(enabled) {
    if (!enabled) { awake?.kill(); awake = undefined; return false; }
    if (!awake) {
      const child = spawn('/usr/bin/caffeinate', ['-d', '-w', String(process.pid)], { stdio:'ignore' });
      awake = child;
      child.on('error', () => { if (awake === child) awake = undefined; });
      child.on('exit', () => { if (awake === child) awake = undefined; });
    }
    return true;
  }
  async function setupGateway(key) {
    if (settingUp || a.isBusy() || jobs?.active) throw Error('Дождитесь окончания работы Pi.');
    settingUp = true;
    try {
      const fetcher = test ? async (url, options) => {
        if (options.headers.Authorization !== 'Bearer sk-tauri-fixture-accepted') return new Response(null, {status:401});
        return Response.json(url.endsWith(SELF_PATH) ? {key:'fixture-account'} : {data:[{id:'fixture-model'}]});
      } : undefined;
      const result = await connectBundledGateway({ agentDir:agent, env, apiKey:key, fetcher });
      jobModels = null;
      return { ...result, restartRequired:true };
    } finally { settingUp = false; }
  }
  const open = arg => promisify(execFile)('/usr/bin/open', [arg]).then(() => null);
  const hints = new Map();
  const bridge = {
    peerBusy, version:{name:'Egorov Chat',version:'1.0.0'}, todoRevision:()=>todoRevision,
    authorized: req => req.headers['x-egorov-shell'] === token,
    async request({ op, id, command }) {
      if (test && op === 'smoke') {
        fs.writeFileSync(path.join(profile, 'smoke.json'), JSON.stringify({ ok: command?.ok === true, stage: String(command?.stage).slice(0, 180) }));
        return true;
      }
      switch (op) {
        case 'draftTexts': return drafts.texts();
        case 'draftFiles': return drafts.files();
        case 'draftSetText': return drafts.setText(command);
        case 'draftSetFiles': return drafts.setFiles(command);
        case 'draftImport': return drafts.importOnce('webkit-v1', command.text, command.files);
        case 'deleteSession': return a.deleteSession(id);
        case 'importSession': return importSession();
        case 'search': {
          const q = command?.query;
          if (typeof q !== 'string' || q.length > 2000) throw Error('Некорректный запрос поиска');
          return searchSessionText(sessions, q, { project: typeof command?.project === 'string' ? command.project : undefined });
        }
        case 'replyHint': {
          const key=command?.hintId;
          if(typeof key!=='string'||!/^[\w-]{1,80}$/.test(key))throw Error('Неверная подсказка');
          hints.get(key)?.abort();
          const ctrl=new AbortController(); hints.set(key,ctrl);
          const hintFetch=test ? async()=>Response.json({choices:[{message:{content:'Покажи пример'}}]}) : fetch;
          try{return await replyHint(agent,command,hintFetch,ctrl.signal);}finally{if(hints.get(key)===ctrl)hints.delete(key);}
        }
        case 'cancelHint': hints.get(id)?.abort(); return null;
        case 'chooseTodoVault': return chooseTodoVault();
        case 'todos': return tasks.snapshot();
        case 'changeTodo': tasks.apply(command); return tasks.snapshot();
        case 'activate': return a.activate(id);
        case 'workspace': return cwd;
        case 'keepAwake': return setAwake(command?.enabled === true);
        case 'gatewayStatus': return bundledGatewayStatus({ agentDir:agent, env });
        case 'gatewayConnect': return setupGateway(command?.key);
        case 'openGateway': return open(`${GATEWAY}/`);
        case 'openExternalLink': {
          const raw=command?.url;
          const url=typeof raw==='string'&&raw.length<=32768 ? URL.parse(raw) : null;
          if (!url||!['http:','https:'].includes(url.protocol)||url.username||url.password||url.origin===`http://127.0.0.1:${port}`) throw Error('Недопустимая веб-ссылка');
          if (test) { fs.appendFileSync(path.join(home,'external-link-smoke'),`${url.href}\n`); return null; }
          try { return await open(url.href); } catch { throw Error('Не удалось открыть ссылку в браузере'); }
        }
        case 'screenCaptureSettings': return open('x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture');
        case 'openSettingsFolder': fs.mkdirSync(agent, { recursive:true, mode:0o700 }); return open(agent);
        case 'getSettings': return piSettings.snapshot(settingsFile);
        case 'getTrust': return trust();
        case 'setTrust': return trust(command?.enabled);
        case 'saveSettings': {
          if (fs.lstatSync(settingsFile, {throwIfNoEntry:false})?.isSymbolicLink()) throw Error('settings.json — ссылка. Измените настройки в Pi.');
          fs.mkdirSync(agent, { recursive:true, mode:0o700 });
          return piSettings.savePatch(settingsFile, command?.patch, command?.revision);
        }
        case 'setWorkspace': return setWorkspace(command?.folder);
        case 'chooseWorkspace': return chooseWorkspace();
        case 'modelScope': {
          const { enabledModels } = readSettings(agent);
          return Array.isArray(enabledModels) ? enabledModels.filter(x => typeof x === 'string') : [];
        }
        case 'running': return a.running();
        case 'request':
          if (command?.type === 'export_html') {
            const dir = path.join(profile, 'exports');
            fs.mkdirSync(dir, { recursive:true, mode:0o700 });
            return a.command({ type:'export_html', outputPath:path.join(dir, `Egorov-${Date.now()}-${randomBytes(4).toString('hex')}.html`) }, id);
          }
          if (allowed.has(command?.type)) return a.command(command, id);
          break;
        case 'preferences': {
          const d = path.join(home, 'Library/Application Support/egorov-chat/migration-snapshots');
          if (!fs.existsSync(d)) return {};
          const n = fs.readdirSync(d).filter(n => /^ui-\d+\.json$/.test(n)).sort().at(-1);
          return n ? JSON.parse(fs.readFileSync(path.join(d, n), 'utf8')).values : {};
        }
      }
      throw Error('Эта операция пока не перенесена в Tauri');
    },
  };
  let jobs, jobModels;
  const automation = path.join(profile, 'automation');
  const jobRuntime = { executable: path.join(rt, 'bin/pi'), env,
    extension: test ? undefined : path.join(rt, 'packages/cliproxyapi/extensions/index.ts') };
  const a = createChatAdapter({
    staticRoot: ui, sessionsRoot: sessions, acquireWriter,
    getWorkspace: () => cwd, startPi: (file, dir) => proc.start(dir, file, flags),
    connections: new Connections(path.join(agent, 'mcp.json')),
    getQuota: test ? undefined : () => fetchQuota(agent, AbortSignal.timeout(12000)),
    getJobs: () => jobs, getJobModels: () => jobModels ||= listJobModels({ ...jobRuntime, cwd: profile }).catch(err => { jobModels = null; throw err; }),
    petWorkspace: path.join(profile, 'pet', 'quick-chat'), petFile: path.join(profile, 'pet', 'feed.jsonl'),
    requestRpc: (command, timeout) => requestRuntime(proc, command, timeout), writeRpc: command => proc.send(command),
    subscribeRpc: fn => subscribe(proc, fn), openSession, shellBridge: bridge,
  });
  const portFile = path.join(profile, 'port');
  let preferred = 0;
  try { preferred = Number(fs.readFileSync(portFile, 'utf8')); } catch (e) { if (e.code !== 'ENOENT') throw e; }
  if (!Number.isInteger(preferred) || preferred < 0 || preferred > 65535) throw Error('Некорректный порт профиля');
  const port = await a.listen(preferred);
  try {
    jobs = new Jobs({ file: path.join(automation, 'jobs.json'), capacity: () => !a.isBusy() && !settingUp,
      execute: createJobExecutor({ ...jobRuntime, sessionsRoot: path.join(automation, 'sessions') }) });
    jobs.start();
  } catch { /* Keep an unreadable journal intact; the chat is still available. */ }
  fs.writeFileSync(portFile, String(port), { mode: 0o600 });
  fs.writeFileSync(path.join(profile, 'connection.json'), JSON.stringify({
    appPid: process.ppid, port,
    homeRelay: process.env.HTTP_PROXY === 'http://127.0.0.1:7891' && process.env.HTTPS_PROXY === process.env.HTTP_PROXY &&
      process.env.NODE_USE_ENV_PROXY === '1' && ['localhost', '127.0.0.1', '::1'].every(h => (process.env.NO_PROXY || '').split(',').includes(h)),
  }), { mode: 0o600 });
  console.log(JSON.stringify({ port, token }));
  let closing = false;
  const close = () => {
    if (closing) return;
    closing = true;
    jobs?.close();
    for(const controller of hints.values())controller.abort();
    setAwake(false);
    a.close();
    for (const child of children) child.stop();
    todos.close();
    fs.rmSync(fleetDir, { recursive: true, force: true });
    setTimeout(() => process.exit(), 1800).unref();
  };
  process.stdin.resume();
  process.stdin.once('end', close);
  process.once('SIGTERM', close);
}
start().catch(() => { console.error('Не удалось запустить локальный адаптер чата'); process.exit(1); });
