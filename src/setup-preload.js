const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('setup', {
  status: () => ipcRenderer.invoke('onboarding:status'),
  gateway: () => ipcRenderer.invoke('onboarding:gateway'),
  install: () => ipcRenderer.invoke('onboarding:install'),
  save: key => ipcRenderer.invoke('onboarding:save', key),
  close: () => ipcRenderer.invoke('onboarding:close'),
});
