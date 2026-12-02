import {useLayoutEffect,useRef} from 'react';
import {makeCourse,sampleCourse} from '../../src/ping-course.mjs';

// An actor moves, not a full-screen transparent window. Menu/drag/hover suspend its clock.
export function usePingSwim(ref,{child,x,y,dims,enabled,open,drag,phase,trick,mode}){
 const latest=useRef(null),hover=useRef(false),offset=useRef({x:0,y:0});
 latest.current={enabled,open,phase,trick,mode};
 useLayoutEffect(()=>{
  const node=ref.current;if(!node||!enabled)return;const win=child||window,doc=win.document,media=win.matchMedia('(prefers-reduced-motion: reduce)');
  let timer=0,clock=0,previous=0,started=0,laps=0,manual=false,wasTrick='',lastPoint=null;
  let home=child?{x:win.screenX,y:win.screenY}:{x,y};offset.current={x:0,y:0};node.style.translate='';hover.current=false;
  const dimensions=()=>child?{x:win.screen.availLeft||0,y:win.screen.availTop||0,width:win.screen.availWidth,height:win.screen.availHeight}:{x:6,y:6,width:win.innerWidth-12,height:win.innerHeight-12};
  function tick(){
   if(doc.hidden||media.matches){node.dataset.sailing='false';previous=0;return;}
   const s=latest.current,now=performance.now(),dt=previous?Math.min((now-previous)/1000,.1):0;previous=now;
   const active=s.enabled&&!s.open&&!drag.current&&!hover.current;
   if(!s.enabled||media.matches){node.dataset.sailing='false';}
   const swim=s.trick==='swim'||s.trick==='race'||s.trick==='dive'||s.trick==='surf';
   if(swim&&!wasTrick){manual=true;started=3;}
   wasTrick=swim;
   const cruise=s.mode==='live'&&['idle','work','tool'].includes(s.phase);
   const sailing=active&&(swim||manual||cruise)&&(!s.trick||swim);
   if(sailing){
    started+=dt;
    if(started>=2.5){
     // Evaluate every trip relative to the user's anchor, never from the last frame.
     const area=dimensions(),w=child?win.outerWidth:dims.w,h=child?win.outerHeight:dims.h;
     if(child){home.x=Math.max(area.x,Math.min(home.x,area.x+area.width-w));home.y=Math.max(area.y,Math.min(home.y,area.y+area.height-h));}
     const course=makeCourse(home,area,w,h);
     const period=s.trick==='race'?3.3:manual?5.4:s.phase==='idle'?13:9;
     clock+=dt/period;
     if(Math.floor(clock)>laps){laps=Math.floor(clock);if(!swim&&manual){manual=false;if(!cruise)clock=laps;}}
     const q=sampleCourse(course,clock);offset.current=q;node.dataset.heading=q.heading<0?'left':'right';node.dataset.sailing='true';
     if(child){const px=Math.round(home.x+q.x),py=Math.round(home.y+q.y);if(!lastPoint||px!==lastPoint.x||py!==lastPoint.y){win.moveTo(px,py);lastPoint={x:px,y:py};}}
     else node.style.translate=`${q.x.toFixed(2)}px ${q.y.toFixed(2)}px`;
    }
   }else node.dataset.sailing='false';
   timer=win.setTimeout(tick,sailing?33:240);
  }
  const enter=()=>{hover.current=true;},leave=()=>{hover.current=false;},resetHome=()=>{if(child){home={x:win.screenX,y:win.screenY};clock=0;laps=0;started=0;lastPoint=null;}};
  node.addEventListener('pointerenter',enter);node.addEventListener('pointerleave',leave);node.addEventListener('ping-reanchor',resetHome);
  const wake=()=>{win.clearTimeout(timer);tick();};doc.addEventListener('visibilitychange',wake);media.addEventListener('change',wake);
  tick();return()=>{doc.removeEventListener('visibilitychange',wake);media.removeEventListener('change',wake);win.clearTimeout(timer);node.removeEventListener('pointerenter',enter);node.removeEventListener('pointerleave',leave);node.removeEventListener('ping-reanchor',resetHome);node.style.translate='';delete node.dataset.sailing;delete node.dataset.heading;offset.current={x:0,y:0};};
 },[ref,child,x,y,dims,drag,enabled]);
 return offset;
}
