import {useEffect,useRef} from 'react';
import * as T from 'three';
import {makeMermaid,poseMermaid,setMermaidDetail} from '../mermaidMesh';
import {pingScene} from '../pingScene';

// Same frame loop contract as Ping3D, but the mermaid brings its own rig and pose.
export default function Mermaid3D(props){
 const canvas=useRef(null),live=useRef(props);live.current=props;
 useEffect(()=>{const el=canvas.current,win=el.ownerDocument.defaultView,doc=el.ownerDocument,dock=el.closest('.pi-desk-pet'),media=win.matchMedia('(prefers-reduced-motion: reduce)');
  let gpu;try{gpu=new T.WebGLRenderer({canvas:el,alpha:true,antialias:true,powerPreference:'low-power'});}catch{return;} // The poster stays visible without WebGL.
  gpu.setPixelRatio(Math.min(2,win.devicePixelRatio||1));
  const {scene,rig:host,camera,resize:resizeView}=pingScene(gpu,!!live.current.detailed);
  host.root.visible=false;
  const rig=makeMermaid({detailed:!!live.current.detailed});scene.add(rig.root);setMermaidDetail(rig,!!live.current.detailed);
  let timer=0,t=0,prev=0,key='',since=0,dead=false;
  function frame(){win.clearTimeout(timer);if(dead||doc.hidden||gpu.getContext().isContextLost())return;const now=performance.now(),dt=prev?Math.min((now-prev)/1000,.12):0;prev=now;t+=dt;
   const {phase,trick,dragging,mode,detailed}=live.current,k=trick||phase;if(k!==key){since=t;key=k;}
   setMermaidDetail(rig,!!detailed);const still=media.matches;
   poseMermaid(rig,t,{phase,trick,dragging,heading:dock.dataset.heading||'right',still,calm:mode==='calm',elapsed:still?0:t-since});
   gpu.render(scene,camera);el.dataset.pose=k||'idle';el.dataset.still=String(still);el.dataset.coatTriangles=String(rig.coat.geometry.index.count/3);
   if(!still)timer=win.setTimeout(frame,mode==='calm'?80:33);
  }
  function size(){const w=el.clientWidth,h=el.clientHeight;if(w&&h){resizeView(w,h);frame();}}
  const resize=new win.ResizeObserver(size);resize.observe(el);size();const lost=e=>{e.preventDefault();win.clearTimeout(timer);delete el.dataset.pose;};el.addEventListener('webglcontextlost',lost);el.addEventListener('webglcontextrestored',size);doc.addEventListener('visibilitychange',frame);media.addEventListener('change',frame);el.addEventListener('ping-frame',frame);
  return()=>{dead=true;win.clearTimeout(timer);resize.disconnect();delete el.dataset.pose;el.removeEventListener('webglcontextlost',lost);el.removeEventListener('webglcontextrestored',size);doc.removeEventListener('visibilitychange',frame);media.removeEventListener('change',frame);el.removeEventListener('ping-frame',frame);const mats=new Set();scene.traverse(o=>{if(o.isMesh){o.geometry.dispose();mats.add(o.material);}});mats.forEach(m=>m.dispose());gpu.dispose();gpu.forceContextLoss();};
 },[]);
 useEffect(()=>{canvas.current?.dispatchEvent(new Event('ping-frame'));},[props.trick,props.phase,props.dragging,props.mode,props.detailed]);
 return <canvas ref={canvas} className="ping-3d" aria-hidden="true" style={{width:'100%',height:'100%',display:'block'}}/>;
}
