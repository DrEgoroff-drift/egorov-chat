// Capture the approved local reference. No Pi or user data is loaded.
const { app, BrowserWindow } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
app.setPath('userData', fs.mkdtempSync('/tmp/egorov-reference-profile-'));
app.whenReady().then(async () => {
  const window = new BrowserWindow({ width:1400, height:900, useContentSize:true, show:false, webPreferences:{contextIsolation:true,nodeIntegration:false,backgroundThrottling:false} });
  await window.loadFile(path.resolve(__dirname, '../design/reference/window.html'));
  await window.webContents.executeJavaScript('new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)))');
  const dir='/tmp/egorov-window-audit';fs.mkdirSync(dir,{recursive:true});
  fs.writeFileSync(path.join(dir,'reference.png'),(await window.webContents.capturePage()).toPNG());
  const metrics=await window.webContents.executeJavaScript(`Object.fromEntries(['.app','.titlebar','.rail','.sidebar','.conversation-header','.composer','.messages','.sidebar-head','.new-chat','.search','.filters','.group-label','.chat-item','.chat-icon','.chat-name','.chat-preview'].map(s=>{const e=document.querySelector(s),r=e.getBoundingClientRect(),c=getComputedStyle(e);return[s,{x:r.x,y:r.y,width:r.width,height:r.height,background:c.backgroundColor,padding:c.padding}]}))`);
  fs.writeFileSync(path.join(dir,'reference-metrics.json'),JSON.stringify(metrics,null,2));
  window.destroy();app.quit();
}).catch(error=>{console.error(error.message);app.exit(1);});
