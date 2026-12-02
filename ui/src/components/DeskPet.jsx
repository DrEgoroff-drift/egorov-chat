import {lazy,Suspense,useEffect,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import pingPoster from '../ping-poster.png';
import mermaidPoster from '../mermaid-poster.png';
import {petCharacters,nextPetMove,normalizePet} from '../petCharacters';
import {usePetLens} from '../usePetLens';
import {Icon} from '../icons';
import './pet-lens.css';
const Ping3D=lazy(()=>import('./Ping3D'));
const Character3D=lazy(()=>import('./Character3D'));
import {petSize,petSizes} from '../../../src/pet-sizes.mjs';
import {usePingSwim} from '../usePingSwim';
import usePetPatrol from '../usePetPatrol';
import {placePetPanel} from '../../../src/pet-placement.mjs';
import {QuickPetChat,InputPrompt,useQuickPetChat} from './PetControls';
import './desk-pet.css';
const positionKey='pi:pet:position:v1';
function stored(k){try{return JSON.parse(localStorage.getItem(k));}catch{return null;}}
function save(k,v){try{if(v===null)localStorage.removeItem(k);else localStorage.setItem(k,JSON.stringify(v));}catch{}}
function locate(p,{w,h}){return {x:Math.max(6,Math.min(Number.isFinite(p?.x)?p.x:innerWidth-w-14,innerWidth-w-6)),y:Math.max(6,Math.min(Number.isFinite(p?.y)?p.y:innerHeight-h-74,innerHeight-h-6))};}
const control=a=>window.piDesktop?.controlPet?.(a)?.catch(()=>{});
function petWindow(name,title){const win=window.open('about:blank',name);if(!win)return null;const doc=win.document;doc.title=title;
 const base=doc.createElement('base');base.href=location.origin+'/';doc.head.prepend(base);
 for(const link of document.querySelectorAll('link[rel=stylesheet]')){const clone=doc.createElement('link');clone.rel='stylesheet';clone.href=link.href;doc.head.append(clone);}
 const palette=document.querySelector('style#egorov-skin');if(palette)doc.head.append(doc.importNode(palette,true));
 for(const a of document.documentElement.attributes)doc.documentElement.setAttribute(a.name,a.value);
 doc.documentElement.classList.add('pi-pet-document');doc.body.className=name==='pi-pet-panel'?'pi-pet-panel-window':'pi-pet-window';return win;
}
export default function DeskPet({characterId,streaming,overview,current,sessions,onOpen,onRefresh,onShot,mode,nativeShortcutError='',desktop=false,onSettings}){
 const quickState=useQuickPetChat(onRefresh);
 const [open,setOpen]=useState(false),[child,setChild]=useState(null),[size,setSize]=useState(()=>petSize(stored('pi:pet:size'),stored('pi:pet:mini')===true)),[position,setPosition]=useState(()=>stored(positionKey));
 const [seen,setSeen]=useState(()=>stored('pi:pet:seen')||{}),[readErrors,setReadErrors]=useState(()=>stored('pi:pet:errors')||{}),[focused,setFocus]=useState(()=>document.hasFocus()),[prompt,setPrompt]=useState(''),[fed,setFed]=useState(false),[,resize]=useState(0);
 const [panel,setPanel]=useState(null),[trick,setTrick]=useState(''),[dragging,setDragging]=useState(false);
 const bag=useRef([]),lastMove=useRef('');
 const root=useRef(null),menuRef=useRef(null),drag=useRef(null),swallow=useRef(false),last=useRef(undefined),trickClock=useRef();
 const separate=window.piDesktop?.petSeparatePanel===true;
 const [lensOwner,setLensOwner]=useState(null);const canDrop=!!child&&lensOwner===child;
 useEffect(()=>{let active=true;setLensOwner(null);if(child&&window.piDesktop?.dropPet)control('tail-capabilities')?.then(c=>{if(active&&c?.tailLens===1)setLensOwner(child);});return()=>{active=false;};},[child]);
 const lens=usePetLens({child,current,streaming,onShot,quick:quickState,show:()=>setOpen(true)});
 useEffect(()=>()=>clearTimeout(trickClock.current),[]);
 const {pet,tools=[],needsInput=[],blocked=[]}=overview, events=pet?.recent||[];
 const [portrait,setPortrait]=useState(()=>stored('pi:pet:portrait')),[photoError,setPhotoError]=useState('');
 const [shortcut,setShortcut]=useState(()=>stored('pi:pet:shortcut')===true),[shortcutError,setShortcutError]=useState('');
 useEffect(()=>{const refresh=()=>setShortcut(stored('pi:pet:shortcut')===true);window.addEventListener('pi-preference-change',refresh);return()=>window.removeEventListener('pi-preference-change',refresh);},[]);
 useEffect(()=>{const api=window.piDesktop;if(!api?.setPetShortcut||api.configurePet)return;let active=true;api.setPetShortcut(shortcut).then(ok=>{if(!active)return;setShortcutError(shortcut&&!ok?'Сочетание занято другой программой':'');}).catch(()=>{if(active)setShortcutError('Сочетание недоступно');});return()=>{active=false;if(shortcut)void api.setPetShortcut(false).catch(()=>{});};},[shortcut]);
 async function portraitFrom(file){if(!file)return;try{if(!['image/png','image/webp','image/jpeg'].includes(file.type)||file.size>8*1024*1024)throw Error('Выберите PNG, JPEG или WebP до 8 МБ');const bitmap=await createImageBitmap(file),c=document.createElement('canvas');c.width=c.height=160;const ctx=c.getContext('2d'),s=Math.min(bitmap.width,bitmap.height);ctx.beginPath();ctx.arc(80,80,78,0,2*Math.PI);ctx.clip();ctx.drawImage(bitmap,(bitmap.width-s)/2,(bitmap.height-s)/2,s,s,0,0,160,160);bitmap.close();const value=c.toDataURL('image/png');localStorage.setItem('pi:pet:portrait',JSON.stringify(value));setPortrait(value);setPhotoError('');}catch(e){setPhotoError(e.message);}}
 useEffect(()=>{const update=()=>resize(n=>n+1),focus=()=>setFocus(document.hasFocus()&&!document.hidden),show=()=>{setOpen(true);child?.focus();};window.addEventListener('resize',update);window.addEventListener('focus',focus);window.addEventListener('blur',focus);document.addEventListener('visibilitychange',focus);window.addEventListener('pi-show-pet',show);const unsub=window.piDesktop?.onPetShow?.(show);return()=>{unsub?.();window.removeEventListener('resize',update);window.removeEventListener('focus',focus);window.removeEventListener('blur',focus);document.removeEventListener('visibilitychange',focus);window.removeEventListener('pi-show-pet',show);};},[child]);
 useEffect(()=>{if(!pet)return;const key=pet.last?.key,changed=last.current!==undefined&&key&&key!==last.current;last.current=key||null;if(!changed||!pet.last.fed||Date.now()-pet.last.at>8000)return;setFed(true);const t=setTimeout(()=>setFed(false),1100);return()=>{clearTimeout(t);setFed(false);};},[!!pet,pet?.last?.key]);
 useEffect(()=>{if(!open)return;
   const docs=[...(child?[child.document]:[document]),...(panel?[panel.document]:[])];
   const close=e=>{if(e.key==='Escape'&&!e.defaultPrevented){e.preventDefault();setOpen(false);root.current?.querySelector('.pi-pet-dock')?.focus();}else if(e.type==='pointerdown'&&!root.current?.contains(e.target)&&!menuRef.current?.contains(e.target))setOpen(false);};
   for(const doc of docs){doc.addEventListener('pointerdown',close);doc.addEventListener('keydown',close);}
   return()=>{for(const doc of docs){doc.removeEventListener('pointerdown',close);doc.removeEventListener('keydown',close);}};
 },[open,child,panel]);
 useEffect(()=>{if(open&&child&&separate){
   const win=petWindow('pi-pet-panel','Управление питомцем');if(!win){setOpen(false);return;}
   setPanel(win);const closed=()=>{setPanel(null);setOpen(false);};win.addEventListener('pagehide',closed);
   return()=>{win.removeEventListener('pagehide',closed);if(!win.closed)win.close();setPanel(null);};
 }},[open,child,separate]);
 useEffect(()=>{if(!child)return;
   const close=()=>{if(!child.closed)child.close();};
   const closed=()=>{setChild(null);setOpen(false);};
   child.addEventListener('pagehide',closed);window.addEventListener('pagehide',close);
   return()=>{window.removeEventListener('pagehide',close);child.removeEventListener('pagehide',closed);close();};
 },[child]);
 const actualSize=child&&!window.piDesktop?.petLargeSizes&&['large','maxi'].includes(size)?'sprite':size;
 const dims=petSizes[actualSize],spriteSize=!separate&&open?'panel':actualSize;
 useEffect(()=>{if(child)control(spriteSize);},[child,spriteSize]);
 useEffect(()=>{const e=events.find(e=>e.sessionId===current);if(!e||!focused||seen[current]===e.key)return;const next=Object.fromEntries(events.map(e=>[e.sessionId,e.sessionId===current?e.key:seen[e.sessionId]]));setSeen(next);save('pi:pet:seen',next);},[events,current,focused,seen]);
 const id=normalizePet(characterId),petInfo=petCharacters[id],name=portrait?'Мой питомец':petInfo.name;
 const trickBook=petInfo.moves, poster=id==='dolphin'?pingPoster:id==='mermaid'?mermaidPoster:`/assets/mascots/${id}-poster.png`;
 useEffect(()=>{
   clearTimeout(trickClock.current);setTrick('');bag.current=[];lastMove.current='';
   setOpen(false);
 },[id]);
 const xp=pet?.xp||0,stage=xp>=200?2:xp>=50?1:0;
 const ids=[...new Set([...streaming].filter(s=>s&&s!=='new'&&!s.startsWith('new:')))];
 const fail=blocked.filter(e=>readErrors[e.sessionId]!==e.key),ready=events.filter(e=>e.key!==seen[e.sessionId]&&!(focused&&e.sessionId===current)&&!ids.includes(e.sessionId)&&!fail.some(f=>f.sessionId===e.sessionId)).reverse();
 const phase=needsInput.length?'input':fail.length?'blocked':ready.length?'ready':tools.length?'tool':ids.length?'work':fed?'feed':'idle';
 const title=({input:'Требуется ввод',blocked:'Заблокировано',ready:'Есть готовый ответ',work:`В работе: ${ids.length}`,tool:`В работе: ${ids.length}`,feed:'Перекус',idle:'На отдыхе'})[phase];
 const p=locate(position,dims),sessionName=s=>sessions.find(row=>row.id===s)?.title||'Новый диалог';
 const swim=usePingSwim(root,{child,x:p.x,y:p.y,dims,enabled:id==='dolphin'&&!portrait&&!desktop,open:open||lens.busy,drag,phase,trick,mode});
 const patrol=usePetPatrol(root,{id,x:p.x,y:p.y,dims,enabled:id!=='dolphin'&&!portrait&&!desktop&&!child,open:open||lens.busy,drag,phase,trick,mode});
 const excursion=id==='dolphin'?swim:patrol;
 const placement=placePetPanel({x:p.x+excursion.current.x,y:p.y+excursion.current.y,width:dims.w,height:dims.h},{x:6,y:6,width:Math.max(1,innerWidth-12),height:Math.max(1,innerHeight-12)});
 function play(action){if(!trickBook[action])return;clearTimeout(trickClock.current);setOpen(false);setTrick(action);lastMove.current=action;trickClock.current=setTimeout(()=>setTrick(''),trickBook[action][1]);}
 useEffect(()=>{const win=child||window;if(desktop||mode!=='live'||portrait||open||dragging||trick||!['idle','work','tool'].includes(phase)||win.matchMedia('(prefers-reduced-motion: reduce)').matches)return;
   const timer=win.setInterval(()=>{if(!win.document.hidden&&!root.current?.matches(':hover,:focus-within'))play(nextPetMove(trickBook,bag.current,lastMove.current));},11000+Math.random()*8000);return()=>win.clearInterval(timer);
 },[desktop,mode,id,portrait,open,child,phase,trick,dragging]);
 function jump(s){if(child)control('chat');onOpen(s);setOpen(false);window.focus();}
 function pointerDown(e){if(e.button!==0||!e.isPrimary)return;swallow.current=false;const tail=!!(canDrop&&!lens.busy&&e.target.closest('.ping-tail-grip'));drag.current={tail,id:e.pointerId,x:child?e.screenX:e.clientX,y:child?e.screenY:e.clientY,p:{x:p.x+excursion.current.x,y:p.y+excursion.current.y}};e.currentTarget.setPointerCapture(e.pointerId);if(child)control(tail?'tail-start':'start');}
 function pointer(e,end=false){const d=drag.current;if(!d||e.pointerId!==d.id)return;const dx=(child?e.screenX:e.clientX)-d.x,dy=(child?e.screenY:e.clientY)-d.y;if(Math.hypot(dx,dy)>4)d.moved=true;
  if(d.moved){setDragging(!end);setOpen(false);if(child)control('move');else {const q=locate({x:d.p.x+dx,y:d.p.y+dy},dims);setPosition(q);if(end)save(positionKey,q);}}if(end){if(child){if(d.tail&&Math.hypot(dx,dy)>=8)void lens.capture({x:e.screenX,y:e.screenY});else control('end');if(d.moved)root.current?.dispatchEvent(new Event('ping-reanchor'));}swallow.current=!!d.moved;drag.current=null;}}
 async function detach(){
   if(window.piDesktop?.openNativePet){try{await window.piDesktop.openNativePet();setOpen(false);}catch(e){setPhotoError(String(e));}return;}
   const win=petWindow('pi-floating-pet','Питомец · Egorov Chat');if(win){setOpen(false);setChild(win);}
 }
 const widget=<div ref={root} style={{...(!child&&{left:p.x,top:p.y}),'--pet-w':`${dims.w}px`,'--pet-h':`${dims.h}px`}} className="pi-desk-pet" hidden={desktop} data-size={actualSize} data-phase={phase} data-stage={stage} data-motion={mode} data-aiming={dragging&&drag.current?.tail||undefined}>
 <button className="pi-pet-dock" type="button" aria-expanded={open} aria-label={`Питомец: ${name}. ${title}`} title={`${name} · ${title}. Перетащите мышью; нажмите для меню`} onContextMenu={e=>{e.preventDefault();setOpen(true);}} onPointerDown={pointerDown} onPointerMove={e=>pointer(e)} onPointerUp={e=>pointer(e,true)} onLostPointerCapture={()=>{if(drag.current&&child)control('end');drag.current=null;setDragging(false);}} onClick={e=>{if(e.detail&&swallow.current){swallow.current=false;return;}setOpen(v=>!v);}}><span className="pi-pet-animal">{portrait?<img className="pi-mascot" src={portrait} alt="" draggable={false}/>:<><img className="ping-poster" src={poster} alt="" draggable={false}/>{!desktop&&<Suspense fallback={null}>{id==='dolphin'?<Ping3D detailed={dims.w>=176} trick={trick} dragging={dragging} phase={phase} mode={mode}/>:<Character3D key={`${id}:${dims.w>=176}`} characterId={id} detailed={dims.w>=176} patrol={patrol} trick={trick} dragging={dragging} phase={phase} mode={mode}/>}</Suspense>}</>}</span>{canDrop&&id==='dolphin'&&!portrait&&<span className="ping-tail-grip" title="Взять за хвост: снимок окна при отпускании"/>}{portrait&&<i className="pi-pet-trail" aria-hidden="true"/>}{phase!=='idle'&&<b className="pi-pet-signal" aria-hidden="true">{{input:'?',blocked:'!',ready:'✓',work:'···',tool:'···',feed:'✦'}[phase]}</b>}</button></div>;
 const menu=<section ref={menuRef} className="pi-pet-menu" style={!child?{left:placement.x,top:placement.y,width:placement.width,maxHeight:placement.height}:undefined} aria-label="Меню питомца" role="dialog"><header><div><strong>{name}</strong><small>{desktop?'Окно на рабочем столе':title}</small></div><button type="button" className="pi-pet-close" aria-label="Закрыть меню питомца" onClick={()=>{setOpen(false);root.current?.querySelector('.pi-pet-dock')?.focus();}}><Icon name="x" size={16}/></button></header>
 <div className="pi-pet-primary">
  {child||desktop?<button type="button" onClick={async()=>{if(desktop){try{await window.piDesktop.returnNativePet();}catch(e){setPhotoError(e.message||String(e));return;}}else{setChild(null);control('chat');}setOpen(false);}}>Вернуть в чат</button>:<button type="button" onClick={()=>void detach()} disabled={!window.piDesktop?.controlPet&&!window.piDesktop?.openNativePet}>На рабочий стол</button>}
  {!child&&onSettings&&<button type="button" onClick={()=>{setOpen(false);onSettings();}}>Настройки питомца…</button>}
  {!child&&!desktop&&<small>{id==='dolphin'?'Перетащите Пинга мышью. Снимок окна доступен на рабочем столе.':'Перетащите питомца мышью или вынесите его на рабочий стол.'}</small>}
 </div>
 {needsInput.map(s=><button key={'i'+s} onClick={()=>setPrompt(s)}>Нужно решение · {sessionName(s)}</button>)}{needsInput.includes(prompt)&&<InputPrompt key={prompt} session={prompt} onDone={()=>{setPrompt('');window.dispatchEvent(new Event('pi-run-changed'));}}/>}
 {fail.map(f=><button key={f.key} onClick={()=>{const next=Object.fromEntries(blocked.map(e=>[e.sessionId,e===f?e.key:readErrors[e.sessionId]]));setReadErrors(next);save('pi:pet:errors',next);jump(f.sessionId);}}>Ошибка · {sessionName(f.sessionId)}</button>)}
 {ready.map(e=><button key={e.key} onClick={()=>jump(e.sessionId)}>Готов ответ · {sessionName(e.sessionId)}</button>)}{ids.filter(s=>!needsInput.includes(s)).map(s=><button key={s} onClick={()=>jump(s)}>В работе · {sessionName(s)}</button>)}
 {child&&id==='dolphin'&&!portrait&&!canDrop&&window.piDesktop?.dropPet&&<small>За хвост можно перемещать Пинга. Для снимка окна полностью перезапустите Egorov Chat.</small>}
 {((canDrop&&id==='dolphin'&&!portrait)||(window.piDesktop?.onNativePetShot&&(lens.shot||lens.message)))&&<section className="ping-lens"><strong>Хвост-объектив</strong>{canDrop&&<><small>Потяните за хвост и отпустите над нужным окном. За корпус — только перемещение.</small><label><input type="checkbox" checked={lens.automatic} onChange={e=>lens.setAuto(e.target.checked)}/> Анализировать сразу после броска</label>{lens.automatic&&<small>Один кадр уйдёт модели в открытый свободный чат Pi, иначе — в новый.</small>}</>}
 {lens.shot&&<><img alt="Предпросмотр одного кадра окна" src={`data:image/jpeg;base64,${lens.shot.data}`}/><small>{lens.shot.app} · {lens.shot.title}</small>{lens.shot.target&&lens.shot.target===current&&<button disabled={lens.busy||streaming.has(current)} onClick={()=>lens.send(current)}>В текущий чат · {sessionName(current)}</button>}<button disabled={lens.busy||quickState.busy} onClick={()=>lens.send(null)}>Анализ в новом чате</button><button disabled={lens.busy} onClick={lens.discard}>Удалить кадр</button></>}{lens.message&&<small role="status">{lens.message}</small>}</section>}
 {overview.quickChat&&<QuickPetChat state={quickState} visible={open} onOpen={jump}/>}
 {!portrait&&!desktop&&<details className="pi-pet-details"><summary>Трюки</summary><div className="pi-pet-tricks">{Object.entries(trickBook).map(([move,[label]])=><button key={move} onClick={()=>play(move)}>{label}</button>)}</div></details>}
 {!desktop&&<details className="pi-pet-details"><summary>Внешний вид и положение</summary>
 <label>Размер питомца <select aria-label="Размер питомца" value={actualSize} onChange={e=>{setSize(e.target.value);save('pi:pet:size',e.target.value);}}>{Object.entries(petSizes).map(([key,s])=><option key={key} value={key} disabled={child&&!window.piDesktop?.petLargeSizes&&s.w>96}>{s.label} · {s.w} px</option>)}</select></label>{child&&!window.piDesktop?.petLargeSizes&&<small>Для крупного размера на рабочем столе перезапустите Egorov Chat.</small>}<label className="pi-pet-photo">Своё фото<input type="file" accept="image/png,image/jpeg,image/webp" onChange={e=>void portraitFrom(e.target.files?.[0])}/></label>{portrait&&<button onClick={()=>{setPortrait(null);save('pi:pet:portrait',null);}}>Вернуть персонажа</button>}{!child&&<button type="button" onClick={()=>{save(positionKey,null);setPosition(null);setOpen(false);}}>Вернуть на место</button>}
 </details>}
 {pet&&<details className="pi-pet-details"><summary>Статистика</summary><small>{petInfo.habitats[stage]} · {pet.tokens.toLocaleString('ru-RU')} выходных токенов</small>{stage<2&&<progress aria-label="Рост питомца" value={xp} max={stage===0?50:200}/>}</details>}
 {(photoError||shortcutError||nativeShortcutError)&&<small role="alert">{photoError||shortcutError||nativeShortcutError}</small>}
 </section>;
 return <>{child?createPortal(<>{widget}{open&&!separate&&menu}</>,child.document.body):widget}
   {open&&(!child?menu:panel?createPortal(menu,panel.document.body):null)}</>;
}
