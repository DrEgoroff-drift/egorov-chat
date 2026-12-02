import {useEffect,useRef,useState} from 'react';
import {request} from '../api';
import {cleanFleetTasks} from '../../../src/fleet-launch.mjs';

const active=s=>['queued','running','paused'].includes(s);
const labels={queued:'В очереди',running:'В работе',complete:'Готово',failed:'Ошибка',partial:'Частично',paused:'Пауза',stopped:'Остановлен',rejected:'Отклонён'};
const blank=()=>({agent:'',model:'',task:''});
const roleNames={scout:'Разобрать материалы',reviewer:'Проверить результат',worker:'Выполнить задание',researcher:'Исследовать вопрос'};
export default function FleetPanel({sessionId,close,modelOptions=[],workspace=''}){
  const [data,setData]=useState(null), [pollError,setPollError]=useState(''), [error,setError]=useState('');
  const [rows,setRows]=useState(null), [review,setReview]=useState(false), [revision,refresh]=useState(0);
  const [steer,setSteer]=useState(null), [stopping,setStopping]=useState(null), [busy,setBusy]=useState(false), [notice,setNotice]=useState('');
  const first=useRef(true), pending=useRef(false), panel=useRef(null);
  useEffect(()=>{let alive=true,timer;
    const poll=async()=>{try{
      const res=await request({type:'fleet_status',includeRoles:first.current},sessionId);
      if(!res?.fleet&&!res?.asyncSnapshot)throw Error('Подагенты недоступны в загруженной версии Pi.');
      if(!alive)return;
      setData(prev=>({...res,roles:res.roles??prev?.roles??[]}));setPollError('');
      if(first.current&&res.capabilities?.asyncSpawn&&!res.asyncSnapshot?.runs?.length&&!res.fleet?.entries?.length)setRows([blank()]);
      first.current=false;
    }catch(e){if(alive)setPollError(e.message);}finally{if(alive)timer=setTimeout(poll,3500);}};
    void poll();return()=>{alive=false;clearTimeout(timer);};
  },[sessionId,revision]);
  const editing=!!rows&&!review;
  useEffect(()=>{if(editing)panel.current?.querySelector('[name=agent]')?.focus();},[editing]);
  useEffect(()=>{const esc=e=>{if(e.key==='Escape'&&!e.defaultPrevented&&!pending.current){e.preventDefault();close();}};document.addEventListener('keydown',esc);return()=>document.removeEventListener('keydown',esc);},[close]);
  const runs=data?.asyncSnapshot?.runs||[], entries=data?.fleet?.entries||[];
  const running=runs.some(r=>active(r.state));
  const change=(i,patch)=>{setRows(old=>old.map((row,n)=>n===i?{...row,...patch}:row));setError('');setNotice('');};
  const update=(i,prop,val)=>change(i,{[prop]:val});
  async function act(fields){if(pending.current)return;pending.current=true;setBusy(true);setError('');setNotice('');
    try{await request({type:'fleet_control',...fields},sessionId);setSteer(null);setStopping(null);
      if(fields.action==='spawn'){setRows(null);setReview(false);setNotice('Запуск принят. Состояние появится ниже.');}
    }catch(e){setError(e.message);}finally{pending.current=false;setBusy(false);refresh(n=>n+1);}
  }
  const preview=e=>{e.preventDefault();if(pending.current)return;
    try{const tasks=cleanFleetTasks(rows);setError('');if(review)void act({action:'spawn',tasks});else{setRows(tasks.map(r=>({model:'',...r})));setReview(true);}}
    catch(err){setError(err.message);}
  };
  const stop=(runId,childId,name)=>setStopping({runId,childId,name});
  const node=(n,run,depth=0)=><li key={n.id}><span>{n.label} · {labels[n.state]||n.state}{n.model&&` · ${n.model}`}</span>
    {depth>0&&n.kind==='step'&&active(n.state)&&<button disabled={busy} onClick={()=>stop(run.id,n.id,n.label)}>Остановить подагента</button>}
    {!!n.children?.length&&<ul>{n.children.map(c=>node(c,run,depth+1))}</ul>}</li>;
  return <aside ref={panel} className="pi-quota-panel pi-fleet-panel" role="dialog" aria-label="Fleet">
    <header><strong>Подагенты</strong><button type="button" onClick={close} aria-label="Закрыть Fleet">×</button></header>
    <small title={data?.cwd||workspace}>Папка: {data?.cwd||workspace||'текущий диалог'}</small>
    {pollError&&<p role="status">{pollError}</p>}{error&&<p role="alert">{error}</p>}{notice&&<p role="status">{notice}</p>}
    {!data&&!pollError&&<p>Подключаюсь к Pi…</p>}
    {data&&!rows&&!runs.length&&!entries.length&&<p>В этом диалоге пока нет запусков.</p>}
    {data?.capabilities?.asyncSpawn&&!rows&&!running&&<button type="button" onClick={()=>{setRows([blank()]);setError('');setNotice('');}}>Подготовить запуск</button>}
    {rows&&<form onSubmit={preview} noValidate>
      {review?<><strong>Проверка запуска · {rows.length}</strong>
        <p>{rows.length>1?'Подагенты выполнят задания по очереди в этой папке. ':'Подагент получит задание в этой папке. '}Git не нужен. Запросы оплачиваются по тарифу выбранных моделей.</p>
        <ol>{rows.map((r,i)=><li key={i}><b>{r.agent}</b> · {r.model||'модель роли'}<p>{r.task}</p></li>)}</ol>
        <button type="button" disabled={busy} onClick={()=>setReview(false)}>Изменить</button> <button type="submit" className="pi-fleet-primary" disabled={busy||running}>{busy?'Запускаю…':'Подтвердить запуск'}</button>
      </>:<><p>Выберите роль и напишите задание. Если ролей несколько, они работают по очереди, без Git.</p>
        {rows.map((r,i)=><fieldset key={i}><legend>Подагент {i+1}</legend>
          {!!data?.roles?.length&&<label>Роль<select name="agent" value={r.custom||r.agent&&!data.roles.some(a=>a.name===r.agent)?'*':r.agent} onChange={e=>change(i,{custom:e.target.value==='*',agent:e.target.value==='*'?'':e.target.value})}>
            <option value="">Выберите роль…</option>{data.roles.map(a=><option key={a.name} value={a.name} title={a.description}>{roleNames[a.name]?`${roleNames[a.name]} · ${a.name}`:a.name}</option>)}<option value="*">Другая роль…</option></select></label>}
          {(!data?.roles?.length||r.custom||r.agent&&!data.roles.some(a=>a.name===r.agent))&&<label>Имя роли<input name={data?.roles?.length?'custom-agent':'agent'} placeholder="Например, scout" maxLength={80} value={r.agent} onChange={e=>update(i,'agent',e.target.value)}/></label>}
          <label>Задание<textarea name="task" rows={3} maxLength={2000} placeholder="Какой результат нужен?" value={r.task} onChange={e=>update(i,'task',e.target.value)}/></label>
          <label>Модель<select name="model" value={r.model} onChange={e=>update(i,'model',e.target.value)}><option value="">Из настроек роли</option>{modelOptions.map(m=><option key={m.value} value={m.value}>{m.label||m.value}</option>)}</select></label>
          {rows.length>1&&<button type="button" onClick={()=>{setRows(rows.filter((_,n)=>n!==i));setError('');}}>Удалить роль</button>}
        </fieldset>)}
        {rows.length<4&&<button type="button" onClick={()=>setRows([...rows,blank()])}>Добавить роль</button>} <button type="submit" className="pi-fleet-primary" disabled={busy||running}>Проверить перед запуском</button>
      </>} <button type="button" disabled={busy} onClick={()=>{setRows(null);setReview(false);setError('');}}>Отмена</button>
    </form>}
    {!!entries.length&&<ul>{entries.map(r=><li key={r.key}>{r.agent}{r.role&&` · ${r.role}`}{r.model&&` · ${r.model}`} · {r.tokens?.total||0} токенов</li>)}</ul>}
    {runs.map(r=><article key={r.id}><ul>{node(r,r)}</ul>{active(r.state)&&<div><button disabled={busy} onClick={()=>stop(r.id,undefined,r.label)}>Остановить запуск</button> <button disabled={busy} onClick={()=>setSteer({runId:r.id,text:''})}>Уточнить задание</button></div>}
      {steer?.runId===r.id&&<form onSubmit={e=>{e.preventDefault();void act({action:'steer',runId:r.id,message:steer.text});}}><textarea aria-label="Уточнение для Fleet" autoFocus maxLength={4000} value={steer.text} onChange={e=>setSteer({...steer,text:e.target.value})}/><button type="submit" disabled={busy||!steer.text.trim()}>Отправить уточнение</button></form>}</article>)}
    {stopping&&<section aria-label="Подтверждение остановки"><p>Остановить {stopping.name}?</p><button disabled={busy} onClick={()=>void act({action:'stop',runId:stopping.runId,childId:stopping.childId})}>Да, остановить</button> <button disabled={busy} onClick={()=>setStopping(null)}>Не останавливать</button></section>}
  </aside>;
}
