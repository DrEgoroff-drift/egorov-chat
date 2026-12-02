const { app, BrowserWindow, clipboard, dialog, ipcMain, powerSaveBlocker, shell } = require('electron');
app.commandLine.appendSwitch('disable-features', 'ServiceWorker');
const { spawn } = require('child_process');
const { PiRuntime } = require('./pi-runtime');
const { PersonalTodos } = require('./personal-todos');
const { serveTodos } = require('./todo-rpc');
const { prepareTaskExtension } = require('./task-extension');
let todoStore, todoServer, taskExtension;
function desktopRuntime(){
  return new PiRuntime({executable:piExecutable(),logger:diagnosticLog,extension:taskExtension,...whiteCodeContext(),env:piEnvironment({...process.env,EGOROV_TODO_SOCKET:todoServer?.address||''})});
}
const { Jobs } = require('./jobs');
const { Connections } = require('./connections');
const { createJobExecutor, listJobModels } = require('./job-executor');
const fs = require('fs');
const fsp = require('fs/promises');
const os = require('os');
const path = require('path');
const { createChatAdapter } = require('./chat-adapter');
const { sharedSessionLease } = require('./session-lease');
const { listSessionSummaries, collectSessionFiles, searchSessionText, rememberChat } = require('./session-catalog');
const piSettings = require('./pi-settings');
const { fetchQuota } = require('./quota');
const { diagnosticLog, logPath } = require('./diagnostic-log');
const { installPasteShortcut } = require('./paste-shortcut');
const { configurePi, findPi, gatewayProviderId, piEnvironment, setupStatus } = require('./pi-setup');
const { bundledBin, installBundledPi } = require('./bundled-pi');
const { showPiSetup, focusSetup } = require('./setup-window');
const { installMacMenu } = require('./mac-updates');
// The Finder app keeps the same profile as `npm start` (package name egorov-chat).
const packagedMac = app.isPackaged && process.platform === 'darwin';
const explicitProfile = app.commandLine.getSwitchValue('user-data-dir');
const packagedProfile = path.isAbsolute(explicitProfile) ? explicitProfile : path.join(app.getPath('appData'), 'egorov-chat');
const existingUserData = packagedMac ? packagedProfile : app.getPath('userData');
const existingSessionData = packagedMac ? packagedProfile : app.getPath('sessionData');
app.setName(packagedMac ? 'Egorov Chat' : 'Egorov AI');
app.setPath('userData', existingUserData);
app.setPath('sessionData', existingSessionData);
const appIcon = path.join(__dirname, '..', 'assets', 'egorov-ai.png');
function whiteCodeContext() {
  // Публичная сборка: корпоративный контекст не подключается.
  return {};
}

let mainWindow;
let keepAwakeId = null;
function releaseDisplayLock() {
  if (keepAwakeId !== null) powerSaveBlocker.stop(keepAwakeId);
  keepAwakeId = null;
}
let runtime;
let workspace;
let skin = '';
let activeSessionPath, activeSessionCwd;
const rpcSubscribers = new Set();
let chatAdapter;
let chatPort;
let jobs;
let jobModelsRequest;
const piAgentDir = path.join(os.homedir(), '.pi', 'agent');

function debugLog(message, fields = {}) {
  diagnosticLog('main', { line: message, ...fields });
}

function settingsPath() {
  return path.join(app.getPath('userData'), 'settings.json');
}

function loadSettings() {
  try {
    return JSON.parse(fs.readFileSync(settingsPath(), 'utf8'));
  } catch (_) {
    return {};
  }
}

function saveSettings() {
  try {
    fs.mkdirSync(path.dirname(settingsPath()), { recursive: true });
    fs.writeFileSync(settingsPath(), JSON.stringify({ workspace, skin, port: chatPort }, null, 2));
  } catch (_) {
    // A missing preference must not prevent Pi from starting.
  }
}

function readJson(filePath, fallback = {}) {
  try {
    return JSON.parse(fs.readFileSync(filePath, 'utf8'));
  } catch (_) {
    return fallback;
  }
}

function redactSecrets(value, key = '') {
  if (Array.isArray(value)) return value.map((item) => redactSecrets(item, key));
  if (!value || typeof value !== 'object') {
    return /key|token|secret|password|authorization|cookie|credential/i.test(key) ? '••••••' : value;
  }
  return Object.fromEntries(Object.entries(value).map(([childKey, childValue]) => [childKey, redactSecrets(childValue, childKey)]));
}

function piExecutable() { return findPi() || process.env.PI_CLI || 'pi'; }

const runSetup = parent => showPiSetup({
  agentDir: piAgentDir, parent,
  resources: process.resourcesPath,
});
const activeWork = () => chatAdapter?.isBusy() || Boolean(chatAdapter?.running().length || jobs?.active);
function resetPiAfterSetup() {
  if (activeWork()) return false;
  chatAdapter.resetCurrentPath();
  stopPi();
  jobModelsRequest = undefined;
  return true;
}

function notify(channel, payload) {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(channel, payload);
  }
}

let primarySessionId;
function notifyPrimary(record) {
  if (record.type === 'response' && record.command === 'get_state' && record.success && record.data?.sessionId) {
    primarySessionId = record.data.sessionId;
  }
  notify('pi:event', { ...record, sessionId: primarySessionId });
}

function subscribeRpc(listener) {
  rpcSubscribers.add(listener);
  return () => rpcSubscribers.delete(listener);
}

function writeRpc(command) { return runtime?.send(command) || false; }
function stopPi() {
  runtime?.stop();
  runtime2?.stop();
  for (const slot of extraRuntimes.values()) slot.runtime.stop();
  extraRuntimes.clear();
}

const extraRuntimes = new Map();
function openSession(sessionId, sessionPath, cwd) {
  if (!fs.existsSync(cwd)) throw new Error(`Рабочая папка недоступна: ${cwd}`);
  if (extraRuntimes.has(sessionId)) throw new Error('Сессия уже выполняется');
  let actualSessionId = sessionId;
  const slotRuntime = desktopRuntime();
  const subs = new Set();
  slotRuntime.on('record', record => {
    if (record.type === 'response' && record.command === 'get_state' && record.success) actualSessionId = record.data?.sessionId || actualSessionId;
    for (const listener of subs) {
      try { listener(record); } catch (error) { debugLog(`RPC ${sessionId}: ${error.message}`); }
    }
    notify('pi:event', { ...record, sessionId: actualSessionId });
  });
  slotRuntime.on('status', status => notify('pi:status', { ...status, sessionId: actualSessionId }));
  const api = {
    start: () => slotRuntime.start(cwd, sessionPath),
    write: (command) => slotRuntime.send(command),
    request: (command, timeout) => slotRuntime.request(command, timeout),
    subscribe(fn) { subs.add(fn); return () => subs.delete(fn); },
    stop() { slotRuntime.stop(); extraRuntimes.delete(sessionId); },
  };
  extraRuntimes.set(sessionId, { runtime: slotRuntime, api });
  return api;
}

let runtime2;
const subscribers2 = new Set();
function ensureSecond() {
  if (runtime2) return runtime2;
  runtime2 = desktopRuntime();
  runtime2.on('record', record => {
    for (const listener of subscribers2) {
      try { listener(record); } catch (error) { debugLog(`RPC second: ${error.message}`); }
    }
    notify('pi:event', { ...record, agentSlot: 2 });
  });
  runtime2.on('status', status => notify('pi:status', { ...status, agentSlot: 2 }));
  return runtime2;
}
async function startSecond(sessionPath, cwd) {
  if (!fs.existsSync(cwd)) throw new Error(`Рабочая папка недоступна: ${cwd}`);
  return ensureSecond().start(cwd, sessionPath);
}

async function startPi(sessionPath, cwd = (sessionPath && sessionPath === activeSessionPath && activeSessionCwd) || workspace) {
  if (!fs.existsSync(cwd)) throw new Error(`Рабочая папка недоступна: ${cwd}`);
  activeSessionPath = sessionPath;
  activeSessionCwd = cwd;
  if (!runtime) {
    runtime = desktopRuntime();
    runtime.on('record', record => {
      if (record.type === 'response' && record.command === 'get_state' && record.success) {
        activeSessionPath = record.data?.sessionFile;
      }
      for (const listener of rpcSubscribers) {
        try { listener(record); } catch (error) { debugLog(`RPC subscriber: ${error.message}`); }
      }
      notifyPrimary(record);
    });
    runtime.on('status', status => notify('pi:status', status));
  }
  return runtime.start(cwd, sessionPath);
}

function switchWorkspace(folder) {
  if (typeof folder !== 'string' || !path.isAbsolute(folder) || folder.includes('\0')) throw new Error('Некорректная папка');
  const next = path.resolve(folder);
  let stat;
  try { stat = fs.statSync(next); } catch { throw new Error('Папка не найдена'); }
  if (!stat.isDirectory()) throw new Error('Это не папка');
  workspace = next;
  saveSettings();
  return workspace;
}

async function requestRpc(command, timeout) {
  if (!runtime?.child) await startPi(activeSessionPath);
  return runtime.request(command, timeout);
}

async function listSessions(options = {}) {
  return listSessionSummaries(path.join(piAgentDir, 'sessions'), { days: options.days === 0 ? Infinity : options.days || 3 });
}

async function runPiCommand(args) {
  return new Promise((resolve) => {
    let settled = false;
    const child = spawn(piExecutable(), args, {
      cwd: workspace,
      env: { ...process.env, PATH: `${path.join(os.homedir(), '.local', 'bin')}:${process.env.PATH || ''}` },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    let stdout = '';
    let stderr = '';
    const finish = (result) => {
      if (settled) return;
      settled = true;
      clearTimeout(timeout);
      resolve(result);
    };
    const timeout = setTimeout(() => {
      stderr += ' timed out';
      child.kill('SIGTERM');
      finish({ code: -1, stdout, stderr });
    }, 10000);
    child.stdout.on('data', (chunk) => { stdout += chunk.toString('utf8'); });
    child.stderr.on('data', (chunk) => { stderr += chunk.toString('utf8'); });
    child.on('error', (error) => finish({ code: -1, stdout, stderr: error.message }));
    child.on('close', (code) => finish({ code, stdout, stderr }));
  });
}

async function authStatus(providers) {
  return Promise.all(providers.map(async (provider) => {
    const result = await runPiCommand(['auth', 'check', '--provider', provider, '--json', '--no-refresh']);
    let parsed;
    for (const line of result.stdout.trim().split(/\r?\n/).reverse()) {
      try { parsed = JSON.parse(line); break; } catch (_) { /* ignore diagnostics */ }
    }
    return { provider, status: parsed?.status || (result.code === 0 ? 'ready' : 'not_ready') };
  }));
}

async function settingsSnapshot() {
  const snapshot = await piSettings.snapshot(path.join(piAgentDir, 'settings.json'));
  const models = readJson(path.join(piAgentDir, 'models.json'));
  const mcp = readJson(path.join(piAgentDir, 'mcp.json'));
  const auth = readJson(path.join(piAgentDir, 'auth.json'));
  const providers = [...new Set([...Object.keys(auth), ...Object.keys(models.providers || {})])].sort();
  const resources = Object.fromEntries(['extensions', 'skills', 'prompts', 'themes'].map(name => {
    try { return [name, fs.readdirSync(path.join(piAgentDir, name))]; } catch { return [name, []]; }
  }));
  return {
    ...snapshot, agentDir: piAgentDir,
    authProviders: await authStatus(providers),
    mcpServers: Object.entries(mcp.mcpServers || mcp.servers || {}).map(([name, config]) => ({
      name, transport: config.url ? 'HTTP' : 'stdio', enabled: config.enabled !== false && !config.disabled,
    })),
    resources,
    resourceCounts: Object.fromEntries(Object.entries(resources).map(([name, rows]) => [name, rows.length])),
    projectSettings: piSettings.redact(readJson(path.join(workspace, '.pi', 'settings.json'))),
    currentSession: activeSessionPath || null,
  };
}

async function savePiSettings({ patch, revision }) {
  return piSettings.savePatch(path.join(piAgentDir, 'settings.json'), patch, revision);
}

async function connectProviderKey(provider, key) {
  if (typeof provider !== 'string' || !/^[a-z0-9][a-z0-9._-]{0,48}$/i.test(provider)) throw new Error('Некорректное имя провайдера');
  if (typeof key !== 'string' || key.trim().length < 8 || /[\u0000]/.test(key) || key.includes('••••')) throw new Error('Ключ слишком короткий');
  if (packagedMac && provider === gatewayProviderId(piAgentDir)) {
    await configurePi({ agentDir: piAgentDir, resources: process.resourcesPath, apiKey: key });
    return { provider, status: 'saved', reload: resetPiAfterSetup() ? 'ready' : 'deferred' };
  }
  const file = path.join(piAgentDir, 'auth.json');
  const auth = readJson(file);
  const existing = auth[provider];
  if (existing && existing.type && existing.type !== 'api_key') throw new Error('Этот провайдер уже входит через Pi. Ключ его не заменит.');
  auth[provider] = { type: 'api_key', key: key.trim() };
  const temporary = `${file}.${Date.now()}.tmp`;
  fs.writeFileSync(temporary, JSON.stringify(auth, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(temporary, file);
  return { provider, status: 'saved' };
}

function trustFile() {
  return path.join(piAgentDir, 'trust.json');
}

function canonicalWorkspace() {
  try { return fs.realpathSync(workspace); } catch { return path.resolve(workspace); }
}

function readTrustMap() {
  const data = readJson(trustFile());
  return data && typeof data === 'object' && !Array.isArray(data) ? data : {};
}

function trustFor(folder) {
  let current = folder;
  const data = readTrustMap();
  while (true) {
    if (data[current] === true || data[current] === false) return { trusted: data[current], path: current };
    const parent = path.dirname(current);
    if (parent === current) return { trusted: null, path: folder };
    current = parent;
  }
}

function writeTrust(folder, trusted) {
  const data = readTrustMap();
  data[folder] = Boolean(trusted);
  const file = trustFile();
  const temporary = `${file}.${Date.now()}.tmp`;
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(temporary, JSON.stringify(data, null, 2) + '\n', { mode: 0o600 });
  fs.renameSync(temporary, file);
  return { trusted: Boolean(trusted), path: folder };
}

function openPiTerminal() {
  const context = whiteCodeContext();
  const script = `on run argv
    set chosenFolder to quoted form of item 1 of argv
    set piCommand to quoted form of item 2 of argv
    set searchPath to quoted form of item 3 of argv
    set skillPath to item 4 of argv
    set rulesPath to item 5 of argv
    if skillPath is not "" then set piCommand to piCommand & " --skill " & quoted form of skillPath & " --append-system-prompt " & quoted form of rulesPath
    tell application "Terminal"
      activate
      do script "export PATH=" & searchPath & "; cd " & chosenFolder & " && " & piCommand
    end tell
  end run`;
  const child = spawn('/usr/bin/osascript', ['-e', script, canonicalWorkspace(), piExecutable(), piEnvironment().PATH, context.skill || '', context.appendPrompt || ''], { detached: true, stdio: 'ignore' });
  child.unref();
}

function isoTimestamp(value, fallback) {
  if (typeof value === 'number') return new Date(value < 10_000_000_000 ? value * 1000 : value).toISOString();
  const parsed = value ? new Date(value) : null;
  return parsed && !Number.isNaN(parsed.getTime()) ? parsed.toISOString() : new Date(fallback).toISOString();
}

function messageTimestamp(value, fallback) {
  const parsed = Date.parse(isoTimestamp(value, fallback));
  return Number.isNaN(parsed) ? Date.now() : parsed;
}

function textBlocks(content) {
  if (typeof content === 'string') return [{ type: 'text', text: content }];
  if (!Array.isArray(content)) return [];
  return content.flatMap((block) => {
    if (typeof block === 'string') return [{ type: 'text', text: block }];
    if (block.type === 'text') return [{ type: 'text', text: block.text || '' }];
    if (block.type === 'thinking') return [{ type: 'thinking', thinking: block.thinking || block.text || '' }];
    if (block.type === 'redacted_thinking') return [{ type: 'thinking', thinking: '', redacted: true }];
    if (block.type === 'image' && block.source?.data) return [{ type: 'image', data: block.source.data, mimeType: block.source.media_type || 'image/png' }];
    if (block.type === 'tool_use') return [{ type: 'toolCall', id: block.id || `imported-${Date.now()}`, name: block.name || 'tool', arguments: block.input || {} }];
    return [];
  });
}

function makeUsage(usage) {
  if (!usage) return undefined;
  const input = usage.input_tokens || usage.input || 0;
  const output = usage.output_tokens || usage.output || 0;
  const cacheRead = usage.cache_read_input_tokens || usage.cacheRead || 0;
  const cacheWrite = usage.cache_creation_input_tokens || usage.cacheWrite || 0;
  return {
    input, output, cacheRead, cacheWrite, totalTokens: input + output + cacheRead + cacheWrite,
    cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 },
  };
}

async function convertClaudeSession(filePath) {
  const raw = await fsp.readFile(filePath, 'utf8');
  const records = raw.split(/\r?\n/).filter(Boolean).map((line) => {
    try { return JSON.parse(line); } catch (_) { return null; }
  }).filter(Boolean);
  const firstWithCwd = records.find((record) => record.cwd);
  const cwd = firstWithCwd?.cwd || workspace;
  const sessionId = firstWithCwd?.sessionId || path.basename(filePath, '.jsonl');
  const safeCwd = `--${cwd.replace(/^[/\\]/, '').replace(/[/:\\]/g, '-')}--`;
  const destinationDir = path.join(piAgentDir, 'sessions', safeCwd);
  const destination = path.join(destinationDir, `claude-${path.basename(filePath)}`);
  if (fs.existsSync(destination)) return 'skipped';

  const entries = [];
  let parentId = null;
  let sessionTitle;
  const append = (type, message, timestamp, extra = {}) => {
    const id = `${Math.random().toString(16).slice(2, 10)}${entries.length.toString(16).padStart(2, '0')}`;
    entries.push({ type, id, parentId, timestamp: isoTimestamp(timestamp, Date.now()), ...extra, ...(message ? { message } : {}) });
    parentId = id;
  };

  for (const record of records) {
    if (record.type === 'custom-title' && record.customTitle) sessionTitle = record.customTitle;
    if (!['user', 'assistant'].includes(record.type) || !record.message) continue;
    const message = record.message;
    const timestamp = messageTimestamp(record.timestamp, Date.now());
    if (record.type === 'user' && Array.isArray(message.content)) {
      const userBlocks = textBlocks(message.content.filter((block) => block.type !== 'tool_result'));
      const toolResults = message.content.filter((block) => block.type === 'tool_result');
      if (userBlocks.length) append('message', { role: 'user', content: userBlocks, timestamp });
      for (const block of toolResults) {
        append('message', {
          role: 'toolResult',
          toolCallId: block.tool_use_id || block.toolCallId || 'imported-tool',
          toolName: 'imported-tool',
          content: textBlocks(block.content || block.text || ''),
          isError: Boolean(block.is_error),
          timestamp,
        });
      }
      continue;
    }
    const content = textBlocks(message.content);
    if (!content.length) continue;
    append('message', {
      role: record.type,
      content,
      api: 'anthropic-messages',
      provider: 'anthropic',
      model: message.model || record.requestedModel || 'imported',
      usage: makeUsage(message.usage) || { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, totalTokens: 0, cost: { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, total: 0 } },
      stopReason: message.stop_reason || 'stop',
      timestamp,
    });
  }

  if (!entries.length) return 'skipped';
  if (sessionTitle) append('session_info', null, Date.now(), { name: sessionTitle });
  await fsp.mkdir(destinationDir, { recursive: true });
  const header = { type: 'session', version: 3, id: sessionId, timestamp: entries[0].timestamp, cwd, source: 'claude-code-import' };
  await fsp.writeFile(destination, `${JSON.stringify(header)}\n${entries.map((entry) => JSON.stringify(entry)).join('\n')}\n`, 'utf8');
  return 'converted';
}

async function convertAllClaudeSessions() {
  const files = (await collectSessionFiles(path.join(piAgentDir, 'imports'))).filter((filePath) => !filePath.endsWith('progress.jsonl'));
  let converted = 0;
  let skipped = 0;
  let errors = 0;
  for (const filePath of files) {
    try {
      if (await convertClaudeSession(filePath) === 'converted') converted += 1;
      else skipped += 1;
    } catch (error) {
      errors += 1;
      debugLog(`Claude import failed ${filePath}: ${error.message}`);
    }
  }
  return { total: files.length, converted, skipped, errors };
}

async function readFiles(filePaths) {
  const result = [];

  for (const filePath of filePaths) {
    const stat = await fsp.stat(filePath);
    if (!stat.isFile()) continue;

    const extension = path.extname(filePath).toLowerCase();
    const imageTypes = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.gif': 'image/gif',
      '.webp': 'image/webp',
    };
    const mimeType = imageTypes[extension];
    if (stat.size > 10 * 1024 * 1024) throw new Error(`Файл больше 10 МБ: ${path.basename(filePath)}`);
    const buffer = await fsp.readFile(filePath);

    if (mimeType) {
      result.push({
        name: path.basename(filePath),
        path: filePath,
        type: 'image',
        mimeType,
        data: buffer.toString('base64'),
      });
      continue;
    }

    if (buffer.length <= 300_000) {
      result.push({
        name: path.basename(filePath),
        path: filePath,
        type: 'text',
        text: buffer.toString('utf8'),
      });
    }
  }

  return result;
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1400,
    height: 900,
    minWidth: 900,
    minHeight: 600,
    backgroundColor: '#171a19',
    title: 'Egorov AI',
    icon: appIcon,
    ...(process.platform === 'darwin' ? { titleBarStyle: 'hidden', trafficLightPosition: { x: 17, y: 14 } } : {}),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });

  // Окно должно выйти на передний план: из иконки на рабочем столе macOS не активирует его сама.
  mainWindow.once('ready-to-show', () => {
    if (!mainWindow || mainWindow.isDestroyed()) return;
    mainWindow.show();
    mainWindow.focus();
    if (process.platform === 'darwin') app.focus({ steal: true });
  });

  const origin = `http://127.0.0.1:${chatPort}`;
  const openExternal = (url) => {
    try {
      const parsed = new URL(url);
      if (parsed.protocol === 'http:' || parsed.protocol === 'https:') void shell.openExternal(parsed.href);
    } catch { /* A malformed link stays inside the app. */ }
  };
  installPasteShortcut(mainWindow.webContents);
  const petWindow=require('./pet-window');
  petWindow.installPetWindow(mainWindow,path.join(app.getPath('userData'),'pet-position.json'),openExternal);
  mainWindow.once('closed',()=>petWindow.setPetShortcut(null,false));
  mainWindow.webContents.on('will-navigate', (event, url) => {
    if (new URL(url).origin !== origin) {
      event.preventDefault();
      openExternal(url);
    }
  });
  mainWindow.webContents.on('did-finish-load', () => debugLog('renderer did-finish-load'));
  mainWindow.webContents.on('did-fail-load', (_event, code, description) => debugLog(`renderer did-fail-load code=${code} ${description}`));
  mainWindow.webContents.on('console-message', (_event, level, message, line, sourceId) => debugLog(`renderer console level=${level} ${sourceId}:${line} ${message}`));
  mainWindow.once('closed',releaseDisplayLock);
  mainWindow.webContents.on('render-process-gone',releaseDisplayLock);
  mainWindow.webContents.on('render-process-gone', (_event, details) => debugLog(`renderer gone reason=${details.reason} exitCode=${details.exitCode}`));
  const session = mainWindow.webContents.session;
  Promise.all([
    session.clearCache(),
    session.clearStorageData({ storages: ['serviceworkers', 'cachestorage'] }),
  ]).then(() => mainWindow.loadURL(`http://127.0.0.1:${chatPort}/`));

  if (process.env.PI_DESKTOP_DEVTOOLS === '1') {
    mainWindow.webContents.openDevTools();
  }
}

const gotSingleInstance = app.requestSingleInstanceLock();
if (!gotSingleInstance) app.quit();
app.on('second-instance', () => {
  if (focusSetup()) return;
  if (!mainWindow || mainWindow.isDestroyed()) {
    if (app.isReady() && chatPort) createWindow();
    return;
  }
  if (mainWindow.isMinimized()) mainWindow.restore();
  if (!mainWindow.isVisible()) mainWindow.show();
  mainWindow.focus();
  if (process.platform === 'darwin') app.focus({ steal: true });
});

app.whenReady().then(async () => {
  if (!gotSingleInstance) return;
  debugLog('app ready');
  if (process.platform === 'darwin') app.dock.setIcon(appIcon);
  if (packagedMac) {
    const home = os.homedir();
    if (fs.existsSync(path.join(bundledBin(home), 'pi'))) {
      try { await installBundledPi({ home, agentDir: piAgentDir, resources: process.resourcesPath, register: false }); }
      catch { debugLog('bundled Pi refresh failed; using the previous version'); }
    }
    const setup = setupStatus({ agentDir: piAgentDir });
    if (!setup.pi || !setup.configured || !setup.extension) await runSetup();
  }
  const settings = loadSettings();
  const home = os.homedir();
  workspace = [process.env.PI_DESKTOP_WORKSPACE, settings.workspace].find(folder => {
    if (typeof folder !== 'string' || !path.isAbsolute(folder)) return false;
    try { return fs.statSync(folder).isDirectory(); } catch { return false; }
  }) || home;
  workspace = path.resolve(workspace);
  skin = typeof settings.skin === 'string' ? settings.skin : '';
  let todoError='';
  try {
    todoStore=new PersonalTodos(path.join(app.getPath('userData'),'personal-todos'),()=>notify('todos:changed',null));
    const personalVault=path.join(os.homedir(),'Claude Personal');
    if(!todoStore.state.vault&&fs.existsSync(personalVault))todoStore.vault(personalVault);
    else if(todoStore.state.vault)todoStore.sync();
    todoServer=await serveTodos(todoStore);
    taskExtension = prepareTaskExtension(path.join(__dirname, '..'), packagedMac
      ? path.join(existingUserData, 'pi-task-extension') : undefined);
  } catch(error){
    todoError=error.message;
    debugLog('task_integration_unavailable', { error: error.message });
  }
  chatAdapter = createChatAdapter({
    petFile: path.join(app.getPath('userData'),'pet','feed.jsonl'),
    petWorkspace:path.join(app.getPath('userData'),'pet','quick-chat'),
    staticRoot: process.env.PI_UI_DIST || path.join(__dirname, '..', 'ui', 'dist'),
    sessionsRoot: path.join(piAgentDir, 'sessions'),
    acquireWriter: sharedSessionLease(path.join(piAgentDir, 'sessions')),
    getWorkspace: () => workspace,
    startPi,
    writeRpc,
    requestRpc,
    subscribeRpc,
    openSecond: {
      start: startSecond,
      write: (command) => runtime2?.send(command) || false,
      request: (command, timeout) => ensureSecond().request(command, timeout),
      subscribe(fn) { subscribers2.add(fn); return () => subscribers2.delete(fn); },
    },
    openSession,
    getJobs: () => jobs,
    getJobModels: () => jobModelsRequest ||= listJobModels({ executable: piExecutable(), env: piEnvironment(), cwd: app.getPath('userData'), logger: diagnosticLog }).catch(error => { jobModelsRequest = null; throw error; }),
    getQuota: () => fetchQuota(piAgentDir),
    logger: diagnosticLog,
    connections: new Connections(path.join(piAgentDir, 'mcp.json')),
    onRemember: (note) => rememberChat(path.join(piAgentDir, 'egorov-chat'), note).catch(() => {}),
  });
  const preferredPort = Number(process.env.PI_DESKTOP_PORT ?? settings.port ?? 0);
  if (!Number.isInteger(preferredPort) || preferredPort < 0 || preferredPort > 65535) throw new Error('Некорректный локальный порт');
  chatPort = await chatAdapter.listen(preferredPort);
  try {
    jobs = new Jobs({
    file: path.join(app.getPath('userData'), 'automation', 'jobs.json'),
    execute: createJobExecutor({ executable: piExecutable(), appendPrompt: whiteCodeContext().appendPrompt, logger: diagnosticLog, env: piEnvironment(), sessionsRoot: path.join(app.getPath('userData'), 'automation', 'sessions') }),
    capacity: () => chatAdapter.running().length === 0,
  });
    jobs.start();
  } catch {
    jobs = null;
    debugLog('planner_unavailable'); // Do not overwrite a journal we cannot read.
  }
  saveSettings();
  debugLog('app_ready', { port: chatPort, logPath });
  createWindow();
  if (packagedMac) installMacMenu({
    isBusy: activeWork,
    openSetup: async () => {
      if (activeWork()) return dialog.showMessageBox({ message: 'Дождитесь окончания работы Pi перед настройкой.' });
      try {
        const saved = await runSetup(mainWindow && !mainWindow.isDestroyed() ? mainWindow : undefined);
        if (saved && resetPiAfterSetup()) {
          if (mainWindow && !mainWindow.isDestroyed()) mainWindow.webContents.reload();
        } else if (saved) {
          await dialog.showMessageBox({ message: 'Ключ сохранён.', detail: 'После окончания ответа перезапустите Egorov Chat, чтобы Pi использовал новые настройки.' });
        }
      } catch { dialog.showErrorBox('Настройка Pi', 'Не удалось открыть мастер настройки.'); }
    },
  });

  // The preload bridge is available only to our own main-frame renderer.
  const handle = (channel, handler) => ipcMain.handle(channel, (event, ...args) => {
    if (event.sender !== mainWindow?.webContents || event.senderFrame !== event.sender.mainFrame ||
        event.senderFrame?.origin !== `http://127.0.0.1:${chatPort}`) throw new Error('Недопустимый источник IPC');
    return handler(event, ...args);
  });
  handle('pet:shortcut',(_event,enabled)=>require('./pet-window').setPetShortcut(mainWindow,enabled===true));
  handle('pet:drop',(event,point)=>require('./pet-window').dropPet(event.sender,point));
  handle('pet:control',(event,action)=>require('./pet-window').controlPet(event.sender,action));
  handle('pi:request', (_event, command, conversationId) => chatAdapter.command(command, conversationId));
  handle('pi:activate', (_event, conversationId) => chatAdapter.activate(conversationId));
  const hintControllers=new Map();
  handle('pi:reply-hint', async (event, turn) => {
    const key=`${event.sender.id}:${turn?.hintId}`, controller=new AbortController();
    const contents=event.sender, cancel=()=>controller.abort();
    const navigating=(_e,_url,inPlace,mainFrame)=>{if(mainFrame&&!inPlace)cancel();};
    contents.on('did-start-navigation',navigating);contents.once('destroyed',cancel);
    hintControllers.get(key)?.abort();hintControllers.set(key,controller);
    try{return await require('./reply-hint').replyHint(piAgentDir,turn,fetch,controller.signal);}
    finally{contents.removeListener('did-start-navigation',navigating);contents.removeListener('destroyed',cancel);if(hintControllers.get(key)===controller)hintControllers.delete(key);}
  });
  handle('pi:cancel-hint',(event,id)=>hintControllers.get(`${event.sender.id}:${id}`)?.abort());
  handle('pi:restart', async () => {
    if (chatAdapter.isBusy()) throw new Error('Сначала остановите Pi');
    const session = chatAdapter.getCurrentPath();
    chatAdapter.resetCurrentPath();
    return startPi(session);
  });
  const todos=()=>{if(!todoStore)throw new Error(todoError||'Задачи недоступны');return todoStore;};
  handle('todos:list',()=>({...todos().snapshot(),aiError:todoError}));
  handle('todos:change',(_event,op)=>{todos().apply(op);return todos().snapshot();});
  handle('todos:vault',async()=>{
    const result=await dialog.showOpenDialog(mainWindow,{title:'Выберите личный vault Obsidian',properties:['openDirectory']});
    return result.canceled?todos().snapshot():todos().vault(result.filePaths[0]);
  });
  handle('workspace:get', () => workspace);
  handle('skin:get', () => skin);
  handle('skin:set', (_event, id) => {
    if (typeof id !== 'string' || !/^[a-z]{0,16}$/.test(id)) throw new Error('Неизвестный скин');
    skin = id;
    saveSettings();
    return skin;
  });
  handle('workspace:choose', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Выберите рабочую папку',
      defaultPath: workspace,
      properties: ['openDirectory', 'createDirectory'],
    });

    if (result.canceled || !result.filePaths[0]) return null;
    return switchWorkspace(result.filePaths[0]);
  });
  handle('workspace:set', (_event, folder) => switchWorkspace(folder));

  handle('pi:start', async () => {
    if (chatAdapter.isBusy()) throw new Error('Сначала остановите Pi');
    chatAdapter.resetCurrentPath();
    await startPi();
    return workspace;
  });
  handle('pi:send', (_event, command) => {
    if (command?.type !== 'extension_ui_response') throw new Error('Используйте pi:request');
    return writeRpc(command);
  });
  handle('sessions:delete', async (_event, sessionId) => {
    const result = await chatAdapter.deleteSession(sessionId);
    debugLog(`sessions:delete ${sessionId}`);
    return result;
  });
  let pendingSearch;
  handle('sessions:search', (_event, query, project) => {
    pendingSearch?.abort(); pendingSearch = new AbortController();
    return searchSessionText(path.join(piAgentDir,'sessions'),query,{project:typeof project==='string'?project:null,signal:pendingSearch.signal});
  });
  handle('agents:running', () => chatAdapter.running());
  handle('sessions:list', async (_event, options) => {
    const sessions = await listSessions(options);
    debugLog(`sessions:list count=${sessions.length}`);
    return sessions;
  });
  handle('session:open', (_event, session) => chatAdapter.activate(session.sessionId));
  handle('settings:get', () => settingsSnapshot());
  handle('settings:overview', async () => {
    const { agentDir, authProviders, resourceCounts } = await settingsSnapshot();
    return { agentDir, authProviders, resourceCounts };
  });
  handle('settings:save', (_event, value) => savePiSettings(value));
  handle('settings:connect-key', (_event, provider, key) => connectProviderKey(provider, key));
  handle('trust:get', () => trustFor(canonicalWorkspace()));
  handle('trust:set', (_event, trusted) => writeTrust(canonicalWorkspace(), trusted));
  handle('models:scope', () => {
    const settings = readJson(path.join(piAgentDir, 'settings.json'));
    return Array.isArray(settings.enabledModels) ? settings.enabledModels.filter(item => typeof item === 'string') : [];
  });
  handle('pi:login', () => { openPiTerminal(); return true; });
  handle('system:keep-awake', (_event, enabled) => {
    if (enabled && keepAwakeId == null) keepAwakeId = powerSaveBlocker.start('prevent-display-sleep');
    if (!enabled) releaseDisplayLock();
    return enabled && keepAwakeId != null;
  });
  handle('pi:reload', async () => {
    if (chatAdapter.isBusy()) throw new Error('Дождитесь окончания ответа.');
    const session = chatAdapter.getCurrentPath();
    chatAdapter.resetCurrentPath();
    await startPi(session);
    return true;
  });
  handle('sessions:import', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Импорт диалога',
      filters: [{ name: 'Диалог Pi', extensions: ['jsonl'] }],
      properties: ['openFile'],
    });
    if (result.canceled || !result.filePaths[0]) return { imported: false };
    const source = result.filePaths[0];
    const directory = path.join(piAgentDir, 'sessions', 'imported');
    fs.mkdirSync(directory, { recursive: true });
    const destination = path.join(directory, `${Date.now()}-${path.basename(source)}`);
    fs.copyFileSync(source, destination);
    return { imported: true };
  });
  handle('settings:open-folder', () => shell.openPath(piAgentDir));
  handle('imports:convert-all', async () => {
    const result = await convertAllClaudeSessions();
    debugLog(`imports:convert-all converted=${result.converted} skipped=${result.skipped} errors=${result.errors}`);
    return result;
  });
  handle('imports:choose', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Импортировать JSONL-беседу',
      properties: ['openFile'],
      filters: [{ name: 'Pi / Claude JSONL', extensions: ['jsonl'] }],
    });
    if (result.canceled || !result.filePaths[0]) return false;
    return writeRpc({ type: 'prompt', message: `/import ${JSON.stringify(result.filePaths[0])}` });
  });

  handle('files:choose', async () => {
    const result = await dialog.showOpenDialog(mainWindow, {
      title: 'Прикрепить файлы',
      properties: ['openFile', 'multiSelections'],
    });
    if (result.canceled) return [];
    return readFiles(result.filePaths);
  });

  // Paths may only be chosen through the native dialog; no arbitrary renderer reads.

  handle('clipboard:image', () => {
    const image = clipboard.readImage();
    if (image.isEmpty()) return null;
    return { mimeType: 'image/png', data: image.toPNG().toString('base64') };
  });

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
}).catch(error => {
  debugLog(`startup failed: ${error?.code || error?.name || 'unknown'}`);
  dialog.showErrorBox('Не удалось открыть Egorov AI', error?.code === 'EADDRINUSE'
    ? 'Локальный порт приложения уже занят. Закройте другой экземпляр Egorov AI и запустите снова.'
    : `Ошибка запуска. История не удалена. Диагностика: ${logPath}`);
  app.quit();
});

app.on('window-all-closed', () => {
  // On macOS closing the last window is not Quit. Keep active work alive;
  // `before-quit` remains the single owner of process shutdown.
  if (process.platform !== 'darwin') app.quit();
});

app.on('before-quit', () => {
  todoServer?.close();todoServer=null;
  jobs?.close();
  chatAdapter?.close();
  stopPi();
});
