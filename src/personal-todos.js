'use strict';
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID, createHash } = require('node:crypto');
const VAULT_NOTE = 'Задачи egorov Chat.md';
const day = (offset = 0) => { const d = new Date(); d.setDate(d.getDate() + offset); return [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-'); };
const text = (value, max, required = false) => {
  if (value != null && typeof value !== 'string') throw new Error('Нужен текст');
  const s = (value || '').trim(); if ((required && !s) || s.length > max) throw new Error(`Нужен текст длиной до ${max} символов`); return s;
};
function date(value) {
  if (value === '' || value === 'none') return '';
  if (value === 'today' || value == null) return day();
  if (value === 'tomorrow') return day(1);
  if (value === 'week') return day(7);
  if (typeof value === 'string' && /^\d{4}-\d\d-\d\d$/.test(value)) { const d = new Date(value+'T12:00:00Z'); if (+d && d.toISOString().slice(0,10) === value) return value; }
  throw new Error('Некорректная дата');
}
function url(raw) { try {const u=new URL(raw);return /^https?:$/.test(u.protocol)&&!u.username&&!u.password?u.href:'';} catch { return ''; } }
function issues(source, base) {
  const refs = new Map();
  for (const item of source.match(/https?:\/\/[^\s<>"']+/gi) || []) {const u=url(item.replace(/[),.;\]]+$/g,'')); if (!u) continue; const key=new URL(u).pathname.match(/\/browse\/([a-z][a-z0-9_]+-\d+)\/?$/i)?.[1].toUpperCase(); if(key)refs.set(key,u);}
  for(const key of source.match(/\b[A-Z][A-Z0-9_]+-\d+\b/g)||[])if(!refs.has(key))refs.set(key,'');
  return [...refs].map(([key,href])=>({key,href:href||(base?`${base}/browse/${key}`:'')}));
}
const hash=s=>createHash('sha256').update(s).digest('hex');
function atomic(file,body){const tmp=file+'.'+randomUUID()+'.tmp';try{fs.writeFileSync(tmp,body,{mode:0o600,flag:'wx'});fs.renameSync(tmp,file);}finally{fs.rmSync(tmp,{force:true});}}
const md=s=>String(s||'').replace(/\s+/g,' ').replace(/[\\`*_\[\]<>#|]/g,x=>'\\'+x);
function markdown(state){
  const out=['# Личные задачи egorov Chat','','Автоматическая копия. Редактируйте задачи в чате.',''];
  for (const [name,match] of [['Просрочено',t=>!t.deleted&&!t.closed&&t.due&&t.due<day()],['Сегодня',t=>!t.deleted&&!t.closed&&t.due===day()],['Позже и без срока',t=>!t.deleted&&!t.closed&&(!t.due||t.due>day())],['Выполнено',t=>!t.deleted&&t.closed],['Корзина',t=>t.deleted]]) {
    out.push(`## ${name}`,'');
    for(const t of state.tasks.filter(match)){
      out.push(`### ${md(t.title)}`,`- ID: ${t.id}`,`- Дедлайн: ${t.due||'без срока'}`);
      if(t.sessionId)out.push(`- Сессия: ${md(t.sessionName)} · ${t.sessionId}`);
      if(t.quote)out.push(`- Из сообщения: ${md(t.quote)}`);
      if(t.note)out.push(`- Заметка: ${md(t.note)}`);
      for(const {key,href} of issues([t.title,t.quote,t.note,t.link].join(' '),state.jira))out.push(href?`- Jira: [${key}](<${href}>)`:`- Jira: ${key}`);
      if(t.link)out.push(`- Ссылка: <${t.link}>`);
      t.steps.forEach((s,i)=>out.push(`${t.numbered?`${i+1}.`:'-'} [${s.done?'x':' '}] ${md(s.text)}`));out.push('');
    }
  }
  return out.join('\n')+'\n';
}
class PersonalTodos {
  constructor(dir,onChange=()=>{}){this.dir=dir;this.file=path.join(dir,'tasks.json');this.onChange=onChange;this.warning='';
    try{this.state=JSON.parse(fs.readFileSync(this.file,'utf8'));if(this.state.version!==1||!Array.isArray(this.state.tasks))throw new Error('Неизвестный формат задач');}
    catch(e){if(e.code!=='ENOENT')throw e;this.state={version:1,tasks:[],jira:'',vault:'',digest:''};}
  }
  snapshot(){const {tasks,jira,vault}=this.state;return {tasks:tasks.map(t=>({...t,issues:issues([t.title,t.quote,t.note,t.link].join(' '),jira)})),jira,vault,warning:this.warning};}
  persist(s){fs.mkdirSync(this.dir,{recursive:true,mode:0o700});atomic(this.file,JSON.stringify(s));this.state=s;}
  mirror(){const s=this.state;if(!s.vault)return;const target=path.join(s.vault,VAULT_NOTE),body=markdown(s),digest=hash(body);
    let previous;try{if(!fs.lstatSync(target).isFile())throw new Error('Файл в vault не является обычной заметкой');previous=hash(fs.readFileSync(target));}catch(e){if(e.code!=='ENOENT')throw e;}
    if(previous!==undefined&&previous!==s.digest&&previous!==digest)throw new Error('Заметка в vault изменена извне. Копия не перезаписана.');
    if(previous===undefined)fs.writeFileSync(target,body,{flag:'wx',mode:0o600});else if(previous!==digest)atomic(target,body);
    if(digest!==s.digest)this.persist({...s,digest});
  }
  sync(){this.warning='';try{this.mirror();}catch(e){this.warning=`Задачи сохранены локально. ${e.message}`;}this.onChange();}
  vault(folder){const resolved=folder?fs.realpathSync(folder):'';if(resolved&&resolved.split(path.sep).some(p=>p.toLowerCase()==='claude work'))throw new Error('Выберите личное хранилище вместо рабочего');this.persist({...this.state,vault:resolved,digest:resolved===this.state.vault?this.state.digest:''});this.sync();return this.snapshot();}
  apply(op){const s=structuredClone(this.state);let task;
    if(op.action==='jira'){const u=op.value?url(op.value):'';if(op.value&&!u)throw new Error('Укажите адрес Jira с https://');s.jira=u?new URL(u).origin+new URL(u).pathname.replace(/\/browse(?:\/[^/]*)?\/?$|\/+$/g,''):'';}
    else if(op.action==='create'){
      const steps=op.steps||[];if(!Array.isArray(steps)||steps.length>200)throw new Error('Не более 200 пунктов');
      const sessionId=text(op.sessionId,160);if(sessionId&&!/^[\w.-]+$/.test(sessionId))throw new Error('Некорректная сессия');
      task={id:randomUUID(),title:text(op.title,500,true),due:date(op.due),quote:text(op.quote,8000),note:text(op.note,8000),link:url(op.link),sessionId,sessionName:text(op.sessionName,500),messageId:text(op.messageId,200),steps:steps.map(v=>({id:randomUUID(),text:text(v,500,true),done:false})),numbered:!!op.numbered,created:Date.now(),closed:0,deleted:0};s.tasks.unshift(task);
    } else {
      task=s.tasks.find(t=>t.id===op.id);if(!task)throw new Error('Задача не найдена');
      switch(op.action){
        case 'delete':task.deleted=Date.now();break; case 'restore':task.deleted=0;break;
        case 'complete':task.closed=op.value?Date.now():0;break; case 'due':task.due=date(op.value);break;
        case 'note':task.note=text(op.value,8000);break; case 'title':task.title=text(op.value,500,true);break;
        case 'numbered':task.numbered=!!op.value;break;
        case 'link':{const href=url(op.value);if(op.value&&!href)throw new Error('Нужна ссылка http или https');task.link=href;break;}
        case 'steps':{const lines=text(op.value,8000,true).split(/\r?\n/).map(s=>s.trim()).filter(Boolean);if(task.steps.length+lines.length>200)throw new Error('Не более 200 пунктов');if(lines.some(s=>/^\d+[.)]\s/.test(s)))task.numbered=true;task.steps.push(...lines.map(line=>({id:randomUUID(),text:text(line.replace(/^\d+[.)]\s+/,''),500,true),done:false})));break;}
        case 'step':{const step=task.steps.find(s=>s.id===op.step);if(!step)throw new Error('Пункт не найден');step.done=!!op.value;break;}
        default:throw new Error('Неизвестное действие');
      }
    }
    this.persist(s);this.sync();return task;
  }
  search(query='',scope='open'){const words=text(query,300).toLocaleLowerCase().split(/\s+/);return this.snapshot().tasks.filter(t=>!t.deleted&&(scope==='all'||!t.closed)&&(scope!=='late'||t.due&&t.due<day())&&(scope!=='today'||t.due&&t.due<=day())&&words.every(w=>[t.title,t.note,t.quote,t.sessionName,t.link,...t.steps.map(s=>s.text)].join(' ').toLowerCase().includes(w))).slice(0,30).map(t=>({id:t.id,title:t.title,due:t.due,closed:!!t.closed,sessionId:t.sessionId}));}
}
module.exports={PersonalTodos,issues,day,VAULT_NOTE};
