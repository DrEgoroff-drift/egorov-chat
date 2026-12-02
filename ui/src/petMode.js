import {useSyncExternalStore} from 'react';
const key='pi-pet-mode', last='pi-pet-last-motion';
export const petMode=()=>{const value=localStorage.getItem(key);return ['off','calm'].includes(value)?value:'live';};
export function setPetMode(value){
  if(!['off','live','calm'].includes(value))return;
  if(value!=='off')localStorage.setItem(last,value);
  else if(petMode()!=='off')localStorage.setItem(last,petMode());
  localStorage.setItem(key,value);
  window.dispatchEvent(new Event('pi-preference-change'));
}
export const enablePet=()=>setPetMode(localStorage.getItem(last)==='calm'?'calm':'live');
const subscribe=fn=>{window.addEventListener('pi-preference-change',fn);window.addEventListener('storage',fn);return()=>{window.removeEventListener('pi-preference-change',fn);window.removeEventListener('storage',fn);};};
export const usePetMode=()=>useSyncExternalStore(subscribe,petMode);
