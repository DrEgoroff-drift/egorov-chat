// Inspect the exact staged native pet UI with synthetic window/capture commands.
// Run with node_modules/.bin/electron after building Tauri. Never captures the screen.
const {app,BrowserWindow}=require('electron');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.resolve(__dirname,'..'), web=path.join(root,'dist/tauri-lab/web');
const dir=fs.mkdtempSync(path.join(os.tmpdir(),'egorov-pet-menu-'));
app.setPath('userData',path.join(dir,'profile'));app.dock?.hide();
const pause=ms=>new Promise(r=>setTimeout(r,ms));
app.whenReady().then(async()=>{
  const copy=path.join(dir,'web');fs.cpSync(web,copy,{recursive:true});
  const html=path.join(copy,'ping.html');
  fs.writeFileSync(html,fs.readFileSync(html,'utf8').replace('<script src="pet.js">',`<script>
    window.__EGOROV_PET__={character:'hedgehog',calm:true};window.calls=[];
    window.__TAURI__={core:{invoke:async (cmd,args)=>{calls.push([cmd,args]);}}};
  </script><script src="pet.js">`));
  const win=new BrowserWindow({show:false,frame:false,transparent:true,width:256,height:192,webPreferences:{backgroundThrottling:false}});
  await win.loadFile(html);const wc=win.webContents,js=source=>wc.executeJavaScript(source);
  const hidden=()=>js('document.querySelector("#menu").hidden');
  const send=(type,x,y)=>wc.debugger.sendCommand('Input.dispatchMouseEvent',{type,x,y,button:type==='mouseMoved'?'none':'left',buttons:type==='mouseReleased'?0:1,clickCount:1});
  const click=async(x,y)=>{await send('mousePressed',x,y);await send('mouseReleased',x,y);};
  const press=async key=>{for(const type of ['keyDown','keyUp'])await wc.debugger.sendCommand('Input.dispatchKeyEvent',{type,key,windowsVirtualKeyCode:key==='Escape'?27:13});};
  wc.debugger.attach('1.3');
  assert(await hidden());await click(120,116);assert.equal(await hidden(),false);
  assert.deepEqual(await js('calls'),[],'a tap must not drag or capture');
  const metrics=()=>js(`(()=>{const m=document.querySelector('#menu'),rows=[...document.querySelectorAll('#actions button:not([hidden])')],b=m.getBoundingClientRect();return{width:b.width,height:b.height,top:b.top,rows:rows.map(r=>r.offsetHeight)}})()`);
  const main=await metrics();assert.equal(main.width,166);assert(main.height<130&&main.rows.every(h=>h<=24));
  if(process.env.PI_PET_MENU_SHOTS){
    fs.mkdirSync(process.env.PI_PET_MENU_SHOTS,{recursive:true});
    fs.writeFileSync(path.join(process.env.PI_PET_MENU_SHOTS,'menu.png'),(await wc.capturePage()).toPNG());
  }
  await js('document.querySelector("#tricks").click()');
  const row=await js(`(()=>{const l=document.querySelector('#trick-list');return{h:l.firstElementChild.offsetHeight,scroll:l.scrollHeight>l.clientHeight};})()`);
  assert.deepEqual(row,{h:23,scroll:true});
  if(process.env.PI_PET_MENU_SHOTS)fs.writeFileSync(path.join(process.env.PI_PET_MENU_SHOTS,'tricks.png'),(await wc.capturePage()).toPNG());
  await press('Escape');assert(await hidden());
  await send('mousePressed',120,105);await send('mouseMoved',135,125);await send('mouseMoved',160,145);await send('mouseReleased',160,145);await pause(70);
  assert(await hidden());const drag=await js('calls.splice(0)');
  assert.equal(drag[0][0],'arm_pet_lens');assert.equal(drag[0][1].capture,false);
  assert(drag.some(([cmd])=>cmd==='move_pet_lens'));assert.deepEqual(drag.at(-1),['drop_pet_lens',{cancelled:false}]);
  await js("egorovSetPet({character:'dolphin',calm:true})");
  await click(120,145);await js('document.querySelector("#tail").click()');
  assert(await hidden());assert(await js('document.querySelector("#pet").hasAttribute("data-capture")'));
  await press('Escape');assert.equal(await js('document.querySelector("#pet").hasAttribute("data-capture")'),false);
  assert.deepEqual(await js('calls'),[],'arming then cancelling must not request a screenshot');
  await click(120,145);assert.equal(await hidden(),false);await js('document.querySelector("#tail").click()');
  await send('mousePressed',120,100);await send('mouseMoved',135,121);await send('mouseMoved',155,134);await pause(90);
  assert(await js('calls.some(([cmd])=>cmd==="arm_pet_lens")'),'armed drag did not start');
  await press('Escape');await send('mouseReleased',155,134);await pause(70);
  const cancelled=await js('calls.splice(0)');assert.equal(cancelled[0][1].capture,true);assert.deepEqual(cancelled.at(-1),['drop_pet_lens',{cancelled:true}]);
  await click(120,145);await js('document.querySelector("#close").click()');assert.deepEqual(await js('calls.map(([name])=>name)'),['close_pet']);
  console.log('OK: ordinary click, compact rows, scroll, Escape, body drag, capture opt-in/cancel, Return to chat',main,row);
  win.destroy();app.quit();
}).catch(error=>{console.error(error);app.exit(1);});
app.on('quit',()=>fs.rmSync(dir,{recursive:true,force:true}));
