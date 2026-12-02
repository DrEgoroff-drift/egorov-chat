import {useEffect,useRef,useState} from 'react';
import {chat,request} from '../api';

export function useQuickPetChat(onRefresh){
  const [text,setText]=useState(''),[busy,setBusy]=useState(false),[sid,setSid]=useState(''),[notice,setNotice]=useState('');const locked=useRef(false);
  async function ask(question,file){if(locked.current||!question.trim())return false;
    locked.current=true;setBusy(true);setNotice('Отправляю…');setSid('');let accepted=false,final;
    try{await chat({conversationId:'new',text:question.trim(),attachments:file?[file]:[],quickChat:true,onRecovering:()=>setNotice('Проверяю доставку…'),
      onMessage:f=>{if(f.piAccepted&&!accepted){accepted=true;setSid(f.piSessionId);if(!file)setText('');setNotice('Pi отвечает');onRefresh();}},
      onFinal:f=>{final=f;}});
      if(!final||final.earlyAbort)throw Error(final?.piNotice||'Pi не принял вопрос');setSid(final.conversation?.conversationId||'');if(!file)setText('');setNotice(final.terminalStatus==='complete'?'Ответ готов':final.error?.message||'Ответ завершён');onRefresh();return file?final:true;
    }catch(e){setNotice(e.message);return false;}finally{locked.current=false;setBusy(false);}
  }
  return {text,setText,busy,sid,notice,ask,submit:e=>{e.preventDefault();void ask(text);}};
}
export function QuickPetChat({state,onOpen,visible}){
  const {text,setText,busy,sid,notice,submit}=state;
  return <div hidden={!visible}><form className="pi-pet-quick" onSubmit={submit}><label>Новый чат вне проекта<input aria-label="Быстрый вопрос питомцу" value={text} disabled={busy} onChange={e=>setText(e.target.value)} placeholder="Спросить Pi…"/></label><button disabled={busy||!text.trim()} aria-label="Отправить быстрый вопрос">↑</button></form>{notice&&<small role="status">{notice}</small>}{sid&&<button onClick={()=>onOpen(sid)}>Открыть ответ ↗</button>}</div>;
}
export function InputPrompt({session,onDone}){
  const [prompt,set]=useState(null),[value,setValue]=useState(''),[error,fail]=useState(''),[busy,lock]=useState(false);
  useEffect(()=>{let active=true;request({type:'pet_input_detail'},session).then(p=>{if(active){set(p);setValue(p?.prefill||'');if(!p)fail('Запрос уже закрыт');}}).catch(e=>{if(active)fail(e.message);});return()=>{active=false;};},[session]);
  async function answer(fields){if(busy)return;lock(true);try{await request({type:'pet_input_answer',requestId:prompt.id,...fields},session);onDone();}catch(e){fail(e.message);}finally{lock(false);}}
  return <fieldset disabled={busy} className="pi-pet-input"><legend>{prompt?.title||'Запрос Pi'}</legend>{prompt?.message&&<p>{prompt.message}</p>}{prompt?.method==='confirm'?<button onClick={()=>answer({confirmed:true})}>Подтвердить</button>:prompt?.method==='select'?prompt.options.map((v,i)=><button key={i} onClick={()=>answer({value:v})}>{v}</button>):prompt&&<><textarea aria-label="Ответ Pi" value={value} placeholder={prompt.placeholder} onChange={e=>setValue(e.target.value)}/><button onClick={()=>answer({value})}>Ответить</button></>}{prompt&&<button onClick={()=>answer({cancelled:true})}>Отклонить запрос</button>}{error&&<small role="alert">{error}</small>}</fieldset>;
}
