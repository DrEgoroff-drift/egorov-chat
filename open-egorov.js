const { spawn } = require('child_process');
const fs = require('fs');
const path = require('path');

function openEgorov() {
  const root = path.resolve(__dirname);
  let electronPath;
  try {
    electronPath = require('electron');
  } catch {
    throw new Error('В папке Egorov AI ещё нет Electron. Открой её в терминале и выполни npm install.');
  }
  if (typeof electronPath !== 'string' || !fs.existsSync(electronPath)) {
    throw new Error('Electron не найден. В папке Egorov AI выполни npm install.');
  }
  const child = spawn(electronPath, [root], {
    detached: true,
    stdio: 'ignore',
    cwd: root,
    env: process.env,
  });
  child.unref();
}

module.exports = { openEgorov };
