import {useLayoutEffect,useRef} from 'react';
import {petPatrol,patrolPose} from '../../src/pet-patrol.mjs';

const resting={x:0,y:0,yaw:0,step:0,effort:0};
export default function usePetPatrol(ref,{id,x,y,dims,enabled,open,drag,phase,trick,mode}) {
  const latest=useRef(null),motion=useRef(resting);
  latest.current={enabled,open,phase,trick,mode};
  useLayoutEffect(()=>{
    const node=ref.current;if(!node||!enabled)return;
    const win=node.ownerDocument.defaultView,doc=node.ownerDocument,media=win.matchMedia('(prefers-reduced-motion: reduce)');
    const course=petPatrol(id,{x,y},{x:6,y:6,width:win.innerWidth-12,height:win.innerHeight-12},dims.w,dims.h);
    if(!course||Math.abs(course.dx)<18)return;
    let frame=0,timer=0,previous=0,clock=-2.1,hover=false;
    const stop=()=>{win.cancelAnimationFrame(frame);win.clearTimeout(timer);frame=timer=previous=0;};
    const apply=next=>{
      const old=motion.current;motion.current=next;
      if(old.x!==next.x||old.y!==next.y)node.style.translate=`${next.x.toFixed(2)}px ${next.y.toFixed(2)}px`;
    };
    function tick(now){
      frame=timer=0;
      const s=latest.current;
      if(doc.hidden||media.matches||!s.enabled)return;
      const dt=previous?Math.min((now-previous)/1000,.1):0;previous=now;
      const active=s.mode==='live'&&!s.open&&!s.trick&&!drag.current&&!hover&&!node.matches(':focus-within')&&['idle','work','tool'].includes(s.phase);
      if(active){
        clock+=dt;
        if(clock>=course.period+3.8)clock=0;
        if(clock>=0&&clock<course.period){
          const q=patrolPose(course,clock/course.period);
          // Resume facing the route without snapping out of a trick or a paused turn.
          apply({...q,yaw:motion.current.yaw+(q.yaw-motion.current.yaw)*(1-Math.exp(-dt*13))});
          frame=win.requestAnimationFrame(tick);return;
        }
        apply(resting);
      }else if(motion.current.effort||Math.abs(motion.current.yaw)>.004){
        const q=motion.current;
        apply({...q,effort:0,yaw:q.yaw*Math.exp(-dt*13)});
        frame=win.requestAnimationFrame(tick);return;
      }
      timer=win.setTimeout(()=>{frame=win.requestAnimationFrame(tick);},100);
    }
    const wake=()=>{stop();if(media.matches){apply(resting);return;}if(!doc.hidden)frame=win.requestAnimationFrame(tick);};
    const enter=()=>{hover=true;wake();},leave=()=>{hover=false;wake();};
    node.addEventListener('pointerenter',enter);node.addEventListener('pointerleave',leave);
    doc.addEventListener('visibilitychange',wake);media.addEventListener('change',wake);wake();
    return()=>{stop();motion.current=resting;node.style.translate='';node.removeEventListener('pointerenter',enter);node.removeEventListener('pointerleave',leave);doc.removeEventListener('visibilitychange',wake);media.removeEventListener('change',wake);};
  },[ref,id,x,y,dims,drag,enabled]);
  return motion;
}