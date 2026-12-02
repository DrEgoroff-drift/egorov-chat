import { useEffect, useState } from 'react';
import { usePetMode, setPetMode, enablePet } from '../petMode';
import { petCharacters, normalizePet } from '../petCharacters';
import pingPoster from '../ping-poster.png';
import fluxPoster from '../mermaid-poster.png';
import { Switch } from './controls';

export default function PingSettings({characterId,onCharacter,desktop=false,nativeShortcutError=''}){
 const selected=normalizePet(characterId), mode=usePetMode(), on=mode!=='off', api=window.piDesktop;
 const [shortcut,setShortcut]=useState(()=>localStorage.getItem('pi:pet:shortcut')==='true');
 const [error,setError]=useState(''),[pending,setPending]=useState(false);
 useEffect(()=>{const refresh=()=>setShortcut(localStorage.getItem('pi:pet:shortcut')==='true');window.addEventListener('pi-preference-change',refresh);return()=>window.removeEventListener('pi-preference-change',refresh);},[]);
 const act=async fn=>{setPending(true);setError('');try{await fn();}catch(e){setError(e.message||String(e));}finally{setPending(false);}};
 return <div className="pi-ping-settings">
   <section className="pi-pref-row"><div><strong>Показывать питомца</strong><p>Питомец показывает, когда Pi работает, ждёт решения или закончил ответ. Если выключить, он исчезнет из чата и с рабочего стола.</p></div><Switch label="Показывать питомца" on={on} onChange={value=>value?enablePet():setPetMode('off')}/></section>
   <fieldset className="pi-pet-choice"><legend>Персонаж</legend><div>{Object.values(petCharacters).map(p=><label key={p.id}>
     <input className="sr-only" type="radio" name="pet-character" value={p.id} checked={selected===p.id} onChange={()=>onCharacter(p.id)} />
     <img src={p.id==='dolphin'?pingPoster:p.id==='mermaid'?fluxPoster:`/assets/mascots/${p.poster}-poster.png`} alt="" />
     <span><strong>{p.name}</strong><small>{p.kind} · {p.description}</small></span>
   </label>)}</div></fieldset>
   {on&&<>
    <section className="pi-pref-row"><div><strong>Где питомец</strong><p role="status">{desktop?'На рабочем столе, в отдельном окне.':'В углу чата. Нажмите на него, чтобы открыть меню с трюками.'}</p></div>
      {api?.openNativePet&&<button disabled={pending} type="button" className="pi-ping-action" onClick={()=>void act(desktop?api.returnNativePet:api.openNativePet)}>{desktop?'Вернуть в чат':'На рабочий стол'}</button>}</section>
    <label className="pi-pref-row"><div><strong>Движение</strong><p>В спокойном режиме нет случайных трюков; анимация тише.</p></div><select aria-label="Режим питомца" value={mode} onChange={e=>setPetMode(e.target.value)}><option value="calm">Спокойный</option><option value="live">Живой</option></select></label>
    {api?.setPetShortcut&&<section className="pi-pref-row"><div><strong>Горячая клавиша · {api.petShortcutLabel}</strong><p>Открывает меню в чате или показывает и скрывает отдельное окно. Не включает выключенного питомца.</p></div><Switch label="Горячая клавиша питомца" on={shortcut} onChange={value=>{localStorage.setItem('pi:pet:shortcut',String(value));setShortcut(value);window.dispatchEvent(new Event('pi-preference-change'));}}/></section>}
    {selected==='dolphin'&&api?.screenCaptureSettings&&<section className="pi-pref-row"><div><strong>Снимок одного окна</strong><p>В меню Пинга на рабочем столе выберите «Снимок окна», затем перетащите Пинга на нужное окно. Пинг покажет предпросмотр и не отправит его модели без вас. Нужны macOS 14+ и разрешение на запись экрана.</p></div><button type="button" className="pi-ping-action" onClick={()=>void act(api.screenCaptureSettings)}>Разрешение macOS…</button></section>}
   </>}
   {(error||nativeShortcutError&&on)&&<p role="alert">{error||nativeShortcutError}</p>}
   <p className="pi-ping-settings-note">Быстрый доступ: меню <b>«…»</b> в шапке чата → <b>«Настройки питомца…»</b>. Команды чата: <code>/pet on</code> и <code>/pet off</code>.</p>
 </div>;
}
