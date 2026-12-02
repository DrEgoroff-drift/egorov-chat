const fs = require('node:fs');
const path = require('node:path');
const { app, dialog, Menu, MenuItem } = require('electron');

function installMacMenu({ openSetup, isBusy }) {
  const menu = Menu.getApplicationMenu();
  const appMenu = menu?.items[0]?.submenu;
  if (!appMenu) return false;
  appMenu.insert(1, new MenuItem({ label: 'Настроить Pi…', click: openSetup }));
  if (!fs.existsSync(path.join(process.resourcesPath, 'app-update.yml'))) {
    Menu.setApplicationMenu(menu);
    return true;
  }
  const { autoUpdater } = require('electron-updater');
  autoUpdater.autoDownload = false;
  autoUpdater.autoInstallOnAppQuit = false;
  autoUpdater.allowDowngrade = false;
  autoUpdater.logger = null;
  let available, downloaded, checking = false, askedVersion;
  autoUpdater.on('update-available', info => { available = info.version; });
  autoUpdater.on('update-downloaded', info => { downloaded = info.version; });
  autoUpdater.on('error', () => {}); // handled by the initiating promise, without leaking URLs or credentials
  const note = (message, detail) => dialog.showMessageBox({ message, detail, buttons: ['OK'], noLink: true });

  const check = async (manual = false) => {
    if (checking) return;
    checking = true;
    try {
      if (!downloaded) {
        available = null;
        await autoUpdater.checkForUpdates();
        if (!available) { if (manual) await note('Установлена актуальная версия Egorov Chat.'); return; }
        if (!manual && (isBusy() || askedVersion === available)) return;
        askedVersion = available;
        const { response } = await dialog.showMessageBox({
          message: `Доступен Egorov Chat ${available}`,
          buttons: ['Скачать', 'Позже'], defaultId: 0, cancelId: 1, noLink: true,
        });
        if (response !== 0) return;
        await autoUpdater.downloadUpdate();
      }
      if (!downloaded) return;
      if (isBusy()) {
        if (manual) await note('Обновление скачано.', 'Дождитесь окончания ответов и задач Pi, затем снова выберите «Проверить обновления…».');
        return;
      }
      const { response } = await dialog.showMessageBox({
        message: `Установить Egorov Chat ${downloaded}?`,
        detail: 'Окно перезапустится, история и настройки Pi останутся на месте.',
        buttons: ['Установить и перезапустить', 'Позже'], defaultId: 0, cancelId: 1, noLink: true,
      });
      if (response === 0) {
        if (isBusy()) await note('Pi ещё работает. Установите обновление, когда он закончит.');
        else autoUpdater.quitAndInstall();
      }
    } catch { if (manual) await note('Не удалось обновить Egorov Chat.', 'Проверьте подключение к корпоративной сети или повторите позже.'); }
    finally { checking = false; }
  };
  appMenu.insert(2, new MenuItem({ label: 'Проверить обновления…', click: () => void check(true) }));
  Menu.setApplicationMenu(menu);
  const start = setTimeout(() => void check(), 30_000);
  const timer = setInterval(() => { if (!downloaded) void check(); }, 6 * 3600_000);
  app.once('before-quit', () => { clearTimeout(start); clearInterval(timer); });
  return true;
}

module.exports = { installMacMenu };
