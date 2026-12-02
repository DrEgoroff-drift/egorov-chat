const fs=require('node:fs');
const {screen,globalShortcut}=require('electron');
const {placePetPanel}=require('./pet-placement.mjs');
const {petSizes,windowSize}=require('./pet-sizes.mjs');
const registered=new WeakMap();
function menuBounds(win){const anchor=win.getBounds();const {x,y,width,height}=placePetPanel(anchor,screen.getDisplayMatching(anchor).workArea);return {x,y,width,height};}
function bounded(point,width,height){const area=screen.getDisplayNearestPoint(point).workArea;
  return {x:Math.max(area.x,Math.min(point.x,area.x+area.width-width)),y:Math.max(area.y,Math.min(point.y,area.y+area.height-height)),width,height};}
// Only called from the verified main renderer; the child gets no privileged bridge.
function controlPet(contents,action){const item=registered.get(contents);if(!item||item.win.isDestroyed())return false;
  if(action==='tail-capabilities')return {tailLens:process.platform==='darwin'?1:0};
  const {win}=item,b=win.getBounds(),cursor=item.cursorPoint();
  if(typeof action==='string'&&Object.hasOwn(petSizes,action)){
    const size=windowSize(action);win.setBounds(bounded({x:b.x,y:b.y},size.width,size.height));
    if(item.menu&&!item.menu.isDestroyed())item.menu.setBounds(menuBounds(win));
  }else if(action==='start'||action==='tail-start'){
    item.tail=action==='tail-start'?{at:Date.now(),cursor}:null;
    item.offset={x:cursor.x-b.x,y:cursor.y-b.y};
  }
  else if(action==='move'&&item.offset){const {x,y}=bounded({x:cursor.x-item.offset.x,y:cursor.y-item.offset.y},b.width,b.height);win.setPosition(x,y);}
  else if(action==='end'){item.tail=null;item.offset=null;item.save();}
  else if(action==='chat'&&!item.headless){if(item.parent.isMinimized())item.parent.restore();item.parent.show();item.parent.focus();}
  return true;
}
const shortcut=process.platform==='win32'?'Super+Alt+P':'Alt+Space';
function setPetShortcut(parent,enabled){
 if(globalShortcut.isRegistered(shortcut))globalShortcut.unregister(shortcut);
 if(!enabled)return false;
 return globalShortcut.register(shortcut,()=>{if(parent.isDestroyed())return;const win=registered.get(parent.webContents)?.win;
   if(win&&!win.isDestroyed()){if(win.isVisible()){registered.get(parent.webContents)?.menu?.close();win.hide();return;}win.show();win.focus();}
   else{if(parent.isMinimized())parent.restore();parent.show();parent.focus();}parent.webContents.send('pet:show');});
}
function installPetWindow(parent,file,external=()=>{},{headless=false,cursorPoint=()=>screen.getCursorScreenPoint(),capture=(p,ids)=>require('./pet-capture').capturePetWindow(p,ids)}={}){
 // Keep the real detached windows and geometry in UI tests without putting a second pet on the user's desktop.
 const visibility=headless?{show:false,focusable:false,alwaysOnTop:false}:{};
 const contents=parent.webContents;
 contents.setWindowOpenHandler(({url,frameName})=>{
   const pet=registered.get(contents);
   if(url==='about:blank'&&frameName==='pi-pet-panel'&&pet&&!pet.win.isDestroyed()&&(!pet.menu||pet.menu.isDestroyed())){
     return {action:'allow',overrideBrowserWindowOptions:{...menuBounds(pet.win),title:'Управление питомцем',frame:false,transparent:true,backgroundColor:'#00000000',hasShadow:false,resizable:false,alwaysOnTop:true,fullscreenable:false,minimizable:false,maximizable:false,skipTaskbar:true,...visibility,webPreferences:{...(headless&&{backgroundThrottling:false}),sandbox:true,nodeIntegration:false,contextIsolation:true,preload:undefined}}};
   }
   if(url!=='about:blank'||frameName!=='pi-floating-pet'||pet){external(url);return {action:'deny'};}
   let {x,y}=parent.getBounds();try{const p=JSON.parse(fs.readFileSync(file,'utf8'));if(Number.isInteger(p.x)&&Number.isInteger(p.y))({x,y}=p);}catch{}
   return {action:'allow',overrideBrowserWindowOptions:{...bounded({x,y},104,80),title:'Питомец · Egorov Chat',frame:false,transparent:true,backgroundColor:'#00000000',hasShadow:false,roundedCorners:false,resizable:false,alwaysOnTop:true,fullscreenable:false,minimizable:false,maximizable:false,autoHideMenuBar:true,...visibility,webPreferences:{...(headless&&{backgroundThrottling:false}),sandbox:true,nodeIntegration:false,contextIsolation:true,preload:undefined}}};
 });
 contents.on('did-create-window',(win,{frameName})=>{
   if(frameName!=='pi-floating-pet'&&frameName!=='pi-pet-panel')return;
   win.webContents.setWindowOpenHandler(()=>({action:'deny'}));win.webContents.on('will-navigate',event=>event.preventDefault());
   if(frameName==='pi-pet-panel'){
     const item=registered.get(contents);if(!item){win.close();return;}
     item.menu=win;win.once('closed',()=>{if(item.menu===win)item.menu=null;});return;
   }
   const save=()=>{try{const {x,y}=win.getBounds();fs.writeFileSync(file,JSON.stringify({x,y}),{mode:0o600});}catch{}};
   registered.set(contents,{win,parent,save,headless,cursorPoint,capture});
   // React never unmounts during Cmd+R. Native children are owned by the old document.
   const close=()=>{if(!win.isDestroyed())win.close();};
   const onNavigation=(event,_url,inPlace,mainFrame)=>{if((event.isMainFrame??mainFrame)&&!(event.isInPlace??inPlace))close();};
   contents.on('did-start-navigation',onNavigation);
   contents.on('render-process-gone',close);
   parent.once('closed',close);
   win.once('closed',()=>{
     const menu=registered.get(contents)?.menu;if(menu&&!menu.isDestroyed())menu.close();
     registered.delete(contents);parent.removeListener('closed',close);
     contents.removeListener('did-start-navigation',onNavigation);contents.removeListener('render-process-gone',close);
   });
 });
}
async function dropPet(contents,point){
 const item=registered.get(contents),tail=item?.tail;
 if(!tail||!item.offset||item.win.isDestroyed()||item.capturing)throw Error('Для снимка возьмите Пинга за хвост на рабочем столе.');
 item.tail=null;item.offset=null;item.save();const cursor=item.cursorPoint();
 if(!Number.isFinite(point?.x)||!Number.isFinite(point?.y)||Math.hypot(cursor.x-point.x,cursor.y-point.y)>40||Date.now()-tail.at>90000||Math.hypot(tail.cursor.x-point.x,tail.cursor.y-point.y)<8)throw Error('Бросок отменён — повторите движение за хвост.');
 const skip=[item.win,item.menu].filter(w=>w&&!w.isDestroyed()).map(w=>Number(w.getMediaSourceId().split(':')[1]));
 if(skip.some(id=>!Number.isInteger(id)||id<=0))throw Error('Не удалось исключить окно Пинга из захвата.');
 item.capturing=true;try{return await item.capture(point,skip);}finally{item.capturing=false;}
}
module.exports={installPetWindow,controlPet,setPetShortcut,dropPet};
