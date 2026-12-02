import {useEffect,useId,useRef,useState} from 'react';
import {request,t} from '../api';

export default function useSlashPicker(text, insert, enabled, sessionId) {
  const id=useId(), list=useRef(null);
  const [remote,setRemote]=useState([]),[dismissed,setDismissed]=useState(false),[index,setIndex]=useState(0);
  const match=enabled && /^\/[^\s/]*$/.test(text);
  useEffect(()=>{setIndex(0);setDismissed(false);},[text,enabled,sessionId]);
  useEffect(()=>{
    if(!match)return;
    let alive=true;setRemote([]);
    request({type:'get_commands'},sessionId||'new').then(r=>{if(alive)setRemote(r.commands||[]);}).catch(()=>{});
    return ()=>{alive=false;};
  },[match,sessionId]);
  const local=[{name:'compact',description:t('Сжать контекст','Compact context')},{name:'settings',description:t('Настройки','Settings')},{name:'terminal',description:t('Терминал','Terminal')},{name:'pet',description:t('Показать Пинга · /pet off — выключить','Show Ping · /pet off to disable')},...(window.piDesktop?.supportsFleet?[{name:'fleet',description:t('Подагенты диалога','Conversation agents')}]:[])];
  const seen=new Set();const options=match?[...local,...remote].filter(c=>c.name?.toLowerCase().startsWith(text.slice(1).toLowerCase())&&!seen.has(c.name)&&seen.add(c.name)):[];
  const open=match&&!dismissed, active=Math.min(index,options.length-1);
  useEffect(()=>{if(open)list.current?.children[active]?.scrollIntoView({block:'nearest'});},[open,active]);
  const pick=c=>insert(`/${c.name} `);
  function handle(e){
    if(!open||e.nativeEvent.isComposing||e.shiftKey||e.metaKey||e.ctrlKey||e.altKey)return false;
    if(e.key==='Escape')setDismissed(true);
    else if(!options.length)return false;
    else if(e.key==='ArrowDown'||e.key==='ArrowUp')setIndex((active+(e.key==='ArrowDown'?1:-1)+options.length)%options.length);
    else if(e.key==='Enter'||e.key==='Tab')pick(options[active]);
    else return false;
    e.preventDefault();e.stopPropagation();return true;
  }
  return {handle,attrs:open?{'aria-controls':id,'aria-activedescendant':active<0?undefined:`${id}-${active}`}:{},menu:open&&<div className="thin-slash-picker" role="listbox" aria-label={t('Команды Pi','Pi commands')} id={id} ref={list}>
    {options.map((c,i)=><button key={c.name} id={`${id}-${i}`} role="option" aria-selected={i===active} tabIndex={-1} type="button" onMouseDown={e=>e.preventDefault()} onClick={()=>pick(c)}><b>/{c.name}</b> {c.description}</button>)}
    {!options.length&&<small>{t('Нет совпадений','No matches')}</small>}
  </div>};
}
