import {useEffect,useRef} from 'react';
import * as T from 'three';
import {posePing,setPingDetail} from '../pingMesh';
import {pingScene} from '../pingScene';

export default function Ping3D(props){
 const canvas=useRef(null),live=useRef(props);live.current=props;
 useEffect(()=>{const el=canvas.current,win=el.ownerDocument.defaultView,doc=el.ownerDocument,dock=el.closest('.pi-desk-pet'),media=win.matchMedia('(prefers-reduced-motion: reduce)');
  let gpu;try{gpu=new T.WebGLRenderer({canvas:el,alpha:true,antialias:true,powerPreference:'low-power'});}catch{return;} // The matching 3D poster stays visible without WebGL.
  gpu.setPixelRatio(Math.min(2,win.devicePixelRatio||1));const {scene,rig:r,camera,resize:resizeView}=pingScene(gpu,!!live.current.detailed);
  let timer=0,t=0,prev=0,key='',since=0,dead=false;const tailPoint=new T.Vector3(),flukes=[[0,0,0],[-.36,-.07,.60],[-.36,.20,-.60]];
  function frame(){win.clearTimeout(timer);if(dead||doc.hidden||gpu.getContext().isContextLost())return;const now=performance.now(),dt=prev?Math.min((now-prev)/1000,.12):0;prev=now;t+=dt;
   const {phase,trick,dragging,mode}=live.current,k=trick||phase;if(k!==key){since=t;key=k;}
   setPingDetail(r,!!live.current.detailed);const still=media.matches;posePing(r,t,{phase,trick,dragging,travel:dock.dataset.sailing==='true',heading:dock.dataset.heading||'right',still,calm:mode==='calm',elapsed:still?0:t-since});
   gpu.render(scene,camera);el.dataset.pose=k||'idle';el.dataset.still=String(still);el.dataset.coatTriangles=String(r.coat.geometry.index.count/3);
   const a=el.getBoundingClientRect(),b=dock.getBoundingClientRect();let left=a.width,right=0,top=a.height,bottom=0;
   for(const xyz of flukes){r.tail.localToWorld(tailPoint.set(...xyz)).project(camera);const x=(1+tailPoint.x)*a.width/2,y=(1-tailPoint.y)*a.height/2;left=Math.min(left,x);right=Math.max(right,x);top=Math.min(top,y);bottom=Math.max(bottom,y);}
   dock.style.setProperty('--tail-x',`${a.x-b.x+(left+right)/2}px`);dock.style.setProperty('--tail-y',`${a.y-b.y+(top+bottom)/2}px`);dock.style.setProperty('--tail-w',`${Math.max(16,right-left+8)}px`);dock.style.setProperty('--tail-h',`${Math.max(16,bottom-top+8)}px`);
   if(!still)timer=win.setTimeout(frame,mode==='calm'?80:33);
  }
  function size(){const w=el.clientWidth,h=el.clientHeight;if(w&&h){resizeView(w,h);frame();}}
  const resize=new win.ResizeObserver(size);resize.observe(el);size();const lost=e=>{e.preventDefault();win.clearTimeout(timer);delete el.dataset.pose;};el.addEventListener('webglcontextlost',lost);el.addEventListener('webglcontextrestored',size);doc.addEventListener('visibilitychange',frame);media.addEventListener('change',frame);el.addEventListener('ping-frame',frame);
  return()=>{dead=true;win.clearTimeout(timer);resize.disconnect();delete el.dataset.pose;el.removeEventListener('webglcontextlost',lost);el.removeEventListener('webglcontextrestored',size);doc.removeEventListener('visibilitychange',frame);media.removeEventListener('change',frame);el.removeEventListener('ping-frame',frame);const mats=new Set();scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();mats.add(o.material);}});mats.forEach(m=>m.dispose());gpu.dispose();gpu.forceContextLoss();};
 },[]);
 useEffect(()=>{canvas.current?.dispatchEvent(new Event('ping-frame'));},[props.trick,props.phase,props.dragging,props.mode,props.detailed]);
 return <canvas ref={canvas} className="ping-3d" aria-hidden="true" style={{width:'100%',height:'100%',display:'block'}}/>;
}
