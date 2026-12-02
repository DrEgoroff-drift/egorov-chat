// Deterministic, local-only asset render. No working Electron profile/session.
const {app,BrowserWindow}=require('electron');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'egorov-icon-'));
app.setPath('userData',root);
app.whenReady().then(async()=>{
 const win=new BrowserWindow({width:1024,height:1024,useContentSize:true,show:false,transparent:true,webPreferences:{offscreen:true,contextIsolation:true,nodeIntegration:false}});
 await win.loadFile(path.join(__dirname,'../assets/egorov-ai.svg'));
 const png=await win.webContents.capturePage();
 fs.writeFileSync(path.join(__dirname,'../assets/egorov-ai.png'),png.toPNG());
 win.destroy();app.quit();
}).catch(error=>{console.error(error);app.exit(1)});
