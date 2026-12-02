import {useCallback,useEffect,useLayoutEffect,useRef,useState} from 'react';
import {loadDraftFiles,saveDraftFiles,planDraftFiles} from './draftFiles';

const keyName='pi:composer-drafts:v1';
const empty={text:'',files:[]};
const native=()=>window.piDesktop?.nativeDrafts;
function restore(){
  try {const old=JSON.parse(localStorage.getItem(keyName)||'[]'),rows=native()?[...(localStorage.getItem('pi:drafts-on-disk')?[]:old),...native().texts()]:old;return new Map(rows.filter(pair=>Array.isArray(pair)&&pair.length===2&&pair.every(x=>typeof x==='string')).map(([key,text])=>[key,{text,files:[]}]));}
  catch{return new Map();}
}
export function useComposerDraft(route) {
  const key=route||'new';
  const [drafts,setDrafts]=useState(restore);
  const [ready,setReady]=useState(false), [fileWarning,setFileWarning]=useState('');
  const stored=useRef(new Map()), pending=useRef(Promise.resolve()), wanted=useRef(null), writes=useRef(0);
  const [saving,setSaving]=useState(false),[textWarning,setTextWarning]=useState('');const lastText=useRef(null);
  useEffect(()=>{const protect=e=>{if(writes.current){e.preventDefault();e.returnValue='';}};window.addEventListener('beforeunload',protect);return()=>window.removeEventListener('beforeunload',protect);},[]);
  useEffect(()=>{
    let active=true;
    (async()=>{const api=native();if(!api)return loadDraftFiles();if(!localStorage.getItem('pi:drafts-on-disk')){const legacy=await loadDraftFiles();await api.importLegacy({text:JSON.parse(localStorage.getItem(keyName)||'[]'),files:[...legacy]});localStorage.setItem('pi:drafts-on-disk','1');}return new Map(await api.files());})().then(rows=>{
      if(!active)return;stored.current=rows;
      setDrafts(prev=>{const next=new Map(prev);for(const [id,files] of rows){const d=next.get(id)||empty;next.set(id,{...d,files:d.files.length?[...files,...d.files]:files});}return next;});
      setReady(true);
    }).catch(()=>{if(active)setFileWarning('Не удалось открыть хранилище вложений: до перезагрузки они останутся в окне.');});
    return ()=>{active=false;};
  },[]);
  useLayoutEffect(()=>{
    if(!ready)return;
    const files=new Map([...drafts].filter(([,d])=>d.files.length).map(([id,d])=>[id,d.files]));
    if(wanted.current?.size===files.size&&[...files].every(([id,value])=>wanted.current.get(id)===value))return;
    wanted.current=files;writes.current++;setSaving(true);
    pending.current=pending.current.then(async()=>{
      const {next,changes,omitted}=planDraftFiles(files,stored.current);
      if(changes.size){if(native())await native().saveFiles([...changes]);else await saveDraftFiles(changes);}
      stored.current=next;setFileWarning(omitted?'Лимит черновиков — 32 МБ. Не поместившиеся вложения останутся только до перезагрузки.':'');
    }).catch(()=>{wanted.current=null;setFileWarning('Не удалось сохранить вложения черновика на диске.');}).finally(()=>{if(--writes.current===0)setSaving(false);});
  },[drafts,ready]);
  useLayoutEffect(()=>{
    try {
      const rows=Array.from(drafts,([id,d])=>[id,d.text||d.pending||'']).filter(([,text])=>text);
      if(native()){if(!ready)return;const key=JSON.stringify(rows);if(lastText.current===key)return;lastText.current=key;writes.current++;setSaving(true);pending.current=pending.current.then(()=>native().saveText(rows)).then(()=>setTextWarning('')).catch(()=>{lastText.current=null;setTextWarning('Текст не сохранён на диске. Скопируйте его перед закрытием окна.');}).finally(()=>{if(--writes.current===0)setSaving(false);});}
      else {if(rows.length)localStorage.setItem(keyName,JSON.stringify(rows));else localStorage.removeItem(keyName);setTextWarning('');}
    } catch {setTextWarning('Текст не сохранён на диске. Скопируйте его перед закрытием окна.');}
  },[drafts,ready]);
  const update=useCallback(fn=>setDrafts(previous=>{
    const draft=fn(previous.get(key)||empty), next=new Map(previous);
    if(draft.text||draft.pending||draft.files.length)next.set(key,draft);else next.delete(key);
    return next;
  }),[key]);
  const change=(field,value)=>update(d=>({...d,[field]:typeof value==='function'?value(d[field]):value}));
  const move=(from,to)=>setDrafts(previous=>{
    const next=new Map(previous),draft=next.get(from);
    if(draft&&!next.has(to))next.set(to,draft);
    next.delete(from);return next;
  });
  const forget=id=>setDrafts(previous=>{const next=new Map(previous);next.delete(id);return next;});
  const draft=drafts.get(key)||empty;
  return {fileWarning:[fileWarning,textWarning].filter(Boolean).join(' '),savingDraftFiles:saving,draft:draft.text,attachments:draft.files,setDraft:value=>change('text',value),setAttachments:value=>change('files',value),move,forget,
    begin:text=>update(d=>({...d,text:'',pending:text})),
    acknowledge:()=>update(d=>({...d,pending:''})),
    reject:text=>update(d=>({...d,text:d.text||d.pending||text,pending:''})),
  };
}
