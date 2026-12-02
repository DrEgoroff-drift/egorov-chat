import {useEffect,useState} from 'react';
import {getJson} from './api';
const empty={runningIds:[],tools:[],pet:null};
export default function useRunOverview(){
  const [overview,set]=useState(empty);
  useEffect(()=>{
    let active=true,timer,busy=false,signature='';const controller=new AbortController();
    async function poll(){
      if(!active||busy)return;clearTimeout(timer);busy=true;
      try{
        let value=await getJson('/api/pi/overview',{signal:controller.signal});
        if(!Array.isArray(value.runningIds))value={...empty,runningIds:await window.piDesktop?.runningAgents?.()||[]};
        const key=JSON.stringify(value);if(active&&key!==signature){signature=key;set(value);}
      }catch{/* Keep the last known state through a short disconnect. */}
      finally{busy=false;if(active)timer=setTimeout(poll,document.hidden?4000:1200);}
    }
    void poll();window.addEventListener('focus',poll);window.addEventListener('pi-run-changed',poll);
    return()=>{active=false;clearTimeout(timer);controller.abort();window.removeEventListener('focus',poll);window.removeEventListener('pi-run-changed',poll);};
  },[]);return overview;
}
