// Separate visual audit instance, with independent browser storage and artifact names.
// PI_VISUAL_DIST=... electron tests/visual-real-desktop.cjs --remote-debugging-port=9345
const {app}=require('electron');
const fs=require('node:fs');
const path=require('node:path');
const os=require('node:os');
const root=fs.mkdtempSync(path.join(os.tmpdir(),'egorov-visual-real-'));
const workspace=path.join(root,'workspace');
for(const dir of ['workspace','profile','browser'])fs.mkdirSync(path.join(root,dir),{recursive:true});
app.setPath('userData',path.join(root,'profile'));
app.setPath('sessionData',path.join(root,'browser'));
process.env.PI_DESKTOP_WORKSPACE=workspace;
fs.writeFileSync('/tmp/egorov-visual-real-instance.json',JSON.stringify({root,workspace,pid:process.pid}));
app.on('browser-window-created',(_event,window)=>{window.webContents.setBackgroundThrottling(false);window.hide();});
const adapter=require('../src/chat-adapter');
const create=adapter.createChatAdapter;
adapter.createChatAdapter=options=>create({...options,...(process.env.PI_VISUAL_DIST?{staticRoot:process.env.PI_VISUAL_DIST}:{})});
require('../src/main.js');
