const { BrowserWindow, ipcMain, shell } = require('electron');
const path = require('node:path');
const { pathToFileURL } = require('node:url');
const os = require('node:os');
const { installBundledPi } = require('./bundled-pi');
const { GATEWAY, setupStatus, configurePi } = require('./pi-setup');
const { installPasteShortcut } = require('./paste-shortcut');

let wizard;

function focusSetup() {
  if (!wizard || wizard.isDestroyed()) return false;
  wizard.show();
  wizard.focus();
  return true;
}

function showPiSetup({ agentDir, resources, parent, fetcher }) {
  if (focusSetup()) return Promise.resolve(false);
  const file = path.join(__dirname, 'setup.html');
  const expected = pathToFileURL(file).href;
  const win = new BrowserWindow({
    parent, modal: Boolean(parent), show: false, width: 550, height: 510, resizable: false,
    title: 'Настройка Egorov Chat', backgroundColor: '#1b2422',
    webPreferences: { preload: path.join(__dirname, 'setup-preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true },
  });
  wizard = win;
  const channels = [];
  let busy = false, saved = false;
  const handle = (name, handler) => {
    const channel = `onboarding:${name}`;
    channels.push(channel);
    ipcMain.handle(channel, (event, ...params) => {
      if (event.sender !== win.webContents || event.senderFrame !== event.sender.mainFrame || event.senderFrame?.url !== expected) {
        throw new Error('Недопустимый источник IPC');
      }
      return handler(...params);
    });
  };
  const currentStatus = () => setupStatus({ agentDir });
  handle('status', currentStatus);
  handle('gateway', () => shell.openExternal(`${GATEWAY}/`));
  async function ensurePi() {
    if (currentStatus().pi) return;
    try { await installBundledPi({ home: os.homedir(), agentDir, resources }); }
    catch (error) {
      if (/settings\.json/.test(error.message)) throw error;
      throw new Error('Не удалось установить Pi из пакета. Проверьте свободное место и права на домашнюю папку.');
    }
  }
  function setupAction(action) {
    return async (...args) => {
      if (busy) return { error: 'Настройка уже выполняется.' };
      busy = true;
      try { await action(...args); return { success: true }; }
      catch (error) { return { error: error.message }; }
      finally { busy = false; }
    };
  }
  handle('install', setupAction(ensurePi));
  handle('save', setupAction(async key => {
    await ensurePi();
    await configurePi({ agentDir, resources, apiKey: key, fetcher });
    saved = true;
  }));
  handle('close', () => { if (!busy) win.close(); });
  installPasteShortcut(win.webContents);
  win.webContents.on('will-navigate', event => event.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.on('close', event => { if (busy) event.preventDefault(); });
  win.once('ready-to-show', () => focusSetup());
  return new Promise((resolve, reject) => {
    win.once('closed', () => {
      wizard = null;
      channels.forEach(channel => ipcMain.removeHandler(channel));
      resolve(saved);
    });
    win.loadFile(file).catch(error => { reject(error); if (!win.isDestroyed()) win.destroy(); });
  });
}

module.exports = { showPiSetup, focusSetup };
