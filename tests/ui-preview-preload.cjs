const { contextBridge, ipcRenderer } = require('electron');
const api={canFloatPet:true,petLargeSizes:true,petSeparatePanel:true};
for(const name of ['dropPet','controlPet','replyHint','todos','changeTodo','chooseTodoVault','getWorkspace','chooseWorkspace','setWorkspace','activate','runningAgents','listSessions','searchSessions','deleteSession','getSettings','saveSettings','getOverview','getSkin','setSkin','getModelScope','getTrust','openSettingsFolder','chooseFiles','clipboardImage','request']) api[name]=(...args)=>ipcRenderer.invoke('preview',name,...args);
api.onEvent=callback=>{const listener=(_event,record)=>callback(record);ipcRenderer.on('preview:event',listener);return()=>ipcRenderer.removeListener('preview:event',listener);};
api.onTodos=callback=>{const listener=()=>callback();ipcRenderer.on('preview:todos',listener);return()=>ipcRenderer.removeListener('preview:todos',listener);};
api.onStatus=()=>()=>{};
contextBridge.exposeInMainWorld('piDesktop',api);
