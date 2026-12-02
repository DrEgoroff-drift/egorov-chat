import {useEffect,useRef} from 'react';
import * as T from 'three';
import {pingScene} from '../pingScene';
import {characters,triangles} from '../characters/index.js';
import {makePetClock,petPixelRatio} from '../../../src/pet-frame.mjs';

// Общий рендерер для персонажей из ui/src/characters. Контракт намеренно такой же,
// как у Ping3D и Mermaid3D: персонаж не знает о DOM и только меняет свой rig.
export default function Character3D({characterId,detailed,...props}){
 const character=characters[characterId];
 const canvas=useRef(null),live=useRef(props);live.current=props;
 useEffect(()=>{
  const el=canvas.current,win=el.ownerDocument.defaultView,doc=el.ownerDocument,dock=el.closest('.pi-desk-pet'),media=win.matchMedia('(prefers-reduced-motion: reduce)');
  let gpu;try{gpu=new T.WebGLRenderer({canvas:el,alpha:true,antialias:true,powerPreference:'low-power'});}catch{return;}
  const {scene,camera,resize:resizeView}=pingScene(gpu,detailed,{includePing:false,zoom:character.zoom});
  const rig=character.make({detailed});scene.add(rig.root);
  const count=String(triangles(rig.root));
  let frameId=0,key='',since=0,w=0,h=0,ratio=0,force=true;
  const clock=makePetClock(), visible=()=>!doc.hidden&&!dock?.hidden&&w>0&&h>0&&!gpu.getContext().isContextLost();
  function stop(){win.cancelAnimationFrame(frameId);frameId=0;clock.pause();}
  function frame(now){
   frameId=0;if(!visible()){clock.pause();return;}
   const {phase,trick,dragging,mode,patrol}=live.current,still=media.matches,move=still?null:patrol?.current;
   const k=trick||phase,changed=key!==k;
   const moving=(move?.effort??0)>.01||Math.abs(move?.yaw??0)>.01;
   const rate=still||force||changed?Infinity:trick||dragging||moving?60:30;
   const t=clock.sample(now,rate);
   if(t!==null){
    if(changed){since=t;key=k;}
    force=false;
    character.pose(rig,t,{phase,trick:still?'':trick,dragging,still,calm:mode==='calm',elapsed:still?0:t-since,motion:move});
    gpu.render(scene,camera);
    if(el.dataset.pose!==(k||'idle'))el.dataset.pose=k||'idle';
    if(el.dataset.still!==String(still))el.dataset.still=String(still);
    if(!el.dataset.character){el.dataset.character=character.id;el.dataset.coatTriangles=count;}
   }
   if(!still)frameId=win.requestAnimationFrame(frame);
  }
  function wake(){force=true;if(!visible()){stop();return;}if(!frameId)frameId=win.requestAnimationFrame(frame);}
  function size(){
   const nextW=el.clientWidth,nextH=el.clientHeight,nextRatio=petPixelRatio(nextW,nextH,win.devicePixelRatio);
   if(nextW&&nextH&&(nextW!==w||nextH!==h||nextRatio!==ratio)){
    w=nextW;h=nextH;ratio=nextRatio;gpu.setPixelRatio(ratio);resizeView(w,h);
   }
   wake();
  }
  const resize=new win.ResizeObserver(size);resize.observe(el);size();
  const lost=e=>{e.preventDefault();stop();delete el.dataset.pose;delete el.dataset.character;};
  el.addEventListener('webglcontextlost',lost);el.addEventListener('webglcontextrestored',size);doc.addEventListener('visibilitychange',wake);media.addEventListener('change',wake);el.addEventListener('ping-frame',wake);win.addEventListener('resize',size);
  return()=>{stop();resize.disconnect();delete el.dataset.pose;delete el.dataset.character;el.removeEventListener('webglcontextlost',lost);el.removeEventListener('webglcontextrestored',size);doc.removeEventListener('visibilitychange',wake);media.removeEventListener('change',wake);el.removeEventListener('ping-frame',wake);win.removeEventListener('resize',size);const mats=new Set(),geoms=new Set();scene.traverse(o=>{if(o.isInstancedMesh)o.dispose();if(o.isMesh){geoms.add(o.geometry);(Array.isArray(o.material)?o.material:[o.material]).forEach(m=>mats.add(m));}});geoms.forEach(g=>g.dispose());mats.forEach(m=>m.dispose());gpu.dispose();gpu.forceContextLoss();};
 },[character,detailed]);
 useEffect(()=>{const el=canvas.current;el?.dispatchEvent(new el.ownerDocument.defaultView.Event('ping-frame'));},[props.trick,props.phase,props.dragging,props.mode]);
 return <canvas ref={canvas} className="ping-3d" aria-hidden="true" style={{width:'100%',height:'100%',display:'block'}}/>;
}
