import {WebGLRenderer} from '../../ui/node_modules/three/build/three.module.js';
import {pingScene} from '../../ui/src/pingScene.js';
import {posePing} from '../../ui/src/pingMesh.js';
import {characters} from '../../ui/src/characters/index.js';
import {petCharacters,normalizePet,nextPetMove} from '../../ui/src/petCharacters.js';
import {makePetClock,petPixelRatio} from '../../src/pet-frame.mjs';
const q=s=>document.querySelector(s),invoke=window.__TAURI__.core.invoke;
const c=q('canvas'),poster=q('#poster'),pet=q('#pet'),panel=q('#menu'),status=q('#status');
const title=q('#menu-title'),actions=q('#actions'),buttons=q('#trick-list'),back=q('#back'),tricks=q('#tricks'),tail=q('#tail'),size=q('#size');
let active=null,swallowClick=false,capture=false,statusTimer=0,compact=window.__EGOROV_PET_COMPACT__===true;
let pointerQueue=Promise.resolve();
function pointerAction(run){const result=pointerQueue.then(run);pointerQueue=result.catch(()=>{});return result;}
const error=e=>{
  clearTimeout(statusTimer);status.textContent=String(e);
  statusTimer=setTimeout(()=>{status.textContent='';},3600);
};
function setCapture(on){
  clearTimeout(statusTimer);capture=on;pet.toggleAttribute('data-capture',on);
  status.textContent=on?'Перетащите Пинга на нужное окно. Esc — отмена.':'';
}
function page(showTricks,focus=true){
  title.textContent=showTricks?'Трюки':petCharacters[character].name;
  actions.hidden=showTricks;buttons.hidden=!showTricks;back.hidden=!showTricks;
  if(showTricks)buttons.scrollTop=0;
  if(focus)(showTricks?back:actions.querySelector('button:not([hidden])'))?.focus({preventScroll:true});
}
function hideMenu(focus=true){
  panel.hidden=true;pet.setAttribute('aria-expanded','false');
  if(focus)pet.focus({preventScroll:true});
}
function showMenu(){
  setCapture(false);panel.hidden=false;pet.setAttribute('aria-expanded','true');page(false);
}
const toggleSizeLabel=()=>{size.textContent=compact?'Увеличить':'Уменьшить';};
toggleSizeLabel();
pet.onclick=e=>{
  if(e.detail&&swallowClick){swallowClick=false;return;}
  if(capture){setCapture(false);return;}
  if(panel.hidden)showMenu();else hideMenu();
};
pet.oncontextmenu=e=>{e.preventDefault();if(panel.hidden)showMenu();else hideMenu();};
tricks.onclick=()=>page(true);
back.onclick=()=>page(false);
q('#dismiss').onclick=()=>hideMenu();
q('#close').onclick=()=>void invoke('close_pet').catch(e=>{hideMenu();error(e);});
tail.onclick=()=>{hideMenu();setCapture(true);};
size.onclick=async()=>{
  size.disabled=true;
  try{await invoke('resize_pet',{compact:!compact});compact=!compact;toggleSizeLabel();hideMenu();}
  catch(e){hideMenu();error(e);}finally{size.disabled=false;}
};
addEventListener('keydown',e=>{
  if(e.key==='Escape'&&(!panel.hidden||capture)){
    e.preventDefault();if(active?.capture)active.cancelled=true;
    hideMenu();setCapture(false);
  }
});
addEventListener('blur',()=>hideMenu(false));
pet.onpointerdown=e=>{
  if(!e.isTrusted||e.button!==0||!e.isPrimary||active)return;
  swallowClick=false;pet.setPointerCapture(e.pointerId);
  active={id:e.pointerId,x:e.screenX,y:e.screenY,capture,moved:false,ready:null,busy:false,cancelled:false};
};
pet.onpointermove=e=>{
  const d=active;if(!e.isTrusted||d?.id!==e.pointerId)return;
  if(!d.moved&&Math.hypot(e.screenX-d.x,e.screenY-d.y)<4)return;
  if(!d.moved){
    d.moved=true;
    d.ready=pointerAction(()=>invoke('arm_pet_lens',{capture:d.capture})).then(()=>true).catch(err=>{error(err);return false;});
    hideMenu(false);
  }
  if(d.busy)return;
  d.busy=true;void pointerAction(async()=>{if(await d.ready)await invoke('move_pet_lens');}).catch(error).finally(()=>{d.busy=false;});
};
function release(e,cancelled){
  const d=active;if(!e.isTrusted||d?.id!==e.pointerId)return;
  active=null;
  if(!d.moved)return;
  swallowClick=true;if(d.capture)setCapture(false);
  // Wait for the final native move before letting go of the window.
  void pointerAction(async()=>{if(await d.ready)await invoke('drop_pet_lens',{cancelled:cancelled||d.cancelled});}).catch(error);
}
pet.onpointerup=e=>release(e,false);
pet.onpointercancel=pet.onlostpointercapture=e=>release(e,true);
const media=matchMedia('(prefers-reduced-motion: reduce)'), smoke=window.__EGOROV_PET_SMOKE__===true;
let gpu,view,pose,rig,character,calm,timer,frameId,frames=0,moveKey='',started=0,next=0,last='',bag=[];
const clock=makePetClock();
const stop=()=>{clearTimeout(timer);cancelAnimationFrame(frameId);clock.pause();};
const fallback=()=>{stop();c.hidden=true;poster.hidden=false;tricks.hidden=true;hideMenu(false);};
const dispose=()=>{const mats=new Set(),geoms=new Set();view?.scene.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.isMesh){geoms.add(o.geometry);(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>mats.add(m));}});geoms.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());};
const play=(key,now=performance.now())=>{moveKey=key;last=key;started=now;};
function draw(now=performance.now()){
  clearTimeout(timer);cancelAnimationFrame(frameId);
  if(c.hidden||(!smoke&&document.hidden)||gpu.getContext().isContextLost()){clock.pause();return;}
  const still=media.matches,book=petCharacters[character].moves,custom=character!=='dolphin';
  const t=clock.sample(now,still||smoke?Infinity:custom&&moveKey?60:30);
  if(t===null){frameId=requestAnimationFrame(draw);return;}
  if(moveKey && now-started>=book[moveKey][1]){moveKey='';next=now+10000+Math.random()*5000;}
  if(!calm&&!still&&!moveKey&&panel.hidden&&!capture&&!active&&now>=next)play(nextPetMove(book,bag,last),now);
  pose(rig,t,{phase:'idle',heading:'right',elapsed:still?0:(now-started)/1000,trick:still?'':moveKey,still,calm});
  gpu.render(view.scene,view.camera);
  if(++frames===3&&smoke){const gl=gpu.getContext(),w=c.width,h=c.height,b=new Uint8Array(w*h*4);gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,b);let visible=0,transparent=0;for(let i=3;i<b.length;i+=4){if(b[i]>128)visible++;else if(!b[i])transparent++;}void invoke('ping_ready',{frames,character,alpha:gl.getContextAttributes().alpha,visiblePixels:visible,transparentPixels:transparent});}
  // Draw enough frames for the native smoke probe even with Reduce Motion on.
  if(smoke&&frames<3)timer=setTimeout(draw,37);
  else if(!still)frameId=requestAnimationFrame(draw);
}
function setPet(options={}){
  const id=normalizePet(options.character), info=petCharacters[id];
  calm=options.calm===true;
  if(id===character){if(calm)moveKey='';next=performance.now()+10000;if(gpu&&view)draw();return;}
  character=id;moveKey='';bag=[];last='';next=performance.now()+6500;hideMenu(false);setCapture(false);
  tail.hidden=id!=='dolphin';poster.src=`${info.poster}-poster.png`;pet.setAttribute('aria-label',`${info.name}: меню питомца`);document.title=`${info.name} · Egorov Chat`;
  buttons.replaceChildren(...Object.entries(info.moves).map(([key,[label]])=>{const b=document.createElement('button');b.type='button';b.textContent=label;b.onclick=()=>{hideMenu();play(key);draw();};return b;}));
  if(!gpu){fallback();return;}
  stop();dispose();const custom=characters[id];view=pingScene(gpu,true,{includePing:!custom,zoom:custom?.zoom||1});
  rig=custom?custom.make({detailed:true}):view.rig;pose=custom?custom.pose:posePing;if(custom)view.scene.add(rig.root);
  c.hidden=false;poster.hidden=true;tricks.hidden=false;resize();
}
function resize(){
  if(!gpu||!view||c.hidden)return;
  gpu.setPixelRatio(character!=='dolphin'?petPixelRatio(innerWidth,innerHeight,devicePixelRatio):Math.min(2,devicePixelRatio||1));
  view.resize(innerWidth,innerHeight);draw();
}
try{gpu=new WebGLRenderer({canvas:c,alpha:true,antialias:true,powerPreference:'low-power'});gpu.setPixelRatio(Math.min(2,devicePixelRatio||1));}catch{fallback();}
window.egorovSetPet=setPet;
setPet(window.__EGOROV_PET__);
c.addEventListener('webglcontextlost',e=>{e.preventDefault();fallback();});
c.addEventListener('webglcontextrestored',()=>{const id=character;character=undefined;setPet({character:id,calm});});
addEventListener('resize',resize);
document.addEventListener('visibilitychange',()=>{if(document.hidden){if(active?.capture)active.cancelled=true;hideMenu(false);setCapture(false);}if(gpu&&view)draw();});
media.addEventListener('change',()=>{if(gpu&&view)draw();});
