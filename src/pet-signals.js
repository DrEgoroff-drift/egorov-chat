// Live only: no prompt contents or answers are written to the pet's journal.
const dialogMethods=new Set(['select','input','confirm','editor']);
function petSignals(){
 const waiting=new Map(),blocked=new Map();
 function pending(id){const dialogs=waiting.get(id);if(!dialogs)return;for(const [key,p] of dialogs)if(p.until&&p.until<=Date.now())dialogs.delete(key);if(!dialogs.size)waiting.delete(id);return dialogs.values().next().value;}
 return {
  observe(id,r,write){if(!id||id==='new'||r.type!=='extension_ui_request'||!dialogMethods.has(r.method)||typeof r.id!=='string')return;
    if(!waiting.has(id))waiting.set(id,new Map());waiting.get(id).set(r.id,{request:r,write,until:r.timeout>0?Date.now()+r.timeout:0});
  },
  detail(id){const r=pending(id)?.request;return r?{id:r.id,method:r.method,title:r.title,message:r.message,options:r.options,placeholder:r.placeholder,prefill:r.prefill}:null;},
  answer(id,args){const p=pending(id),r=p?.request;if(!r||r.id!==args.requestId)throw Error('Запрос уже закрыт');
   const reply={type:'extension_ui_response',id:r.id};if(args.cancelled===true)reply.cancelled=true;
   else if(r.method==='confirm'&&typeof args.confirmed==='boolean')reply.confirmed=args.confirmed;
   else if(typeof args.value==='string'&&(r.method==='input'||r.method==='editor'||(r.method==='select'&&r.options?.includes(args.value))))reply.value=args.value;
   else throw Error('Ответ не подходит к этому запросу');
   if(!p.write(reply))throw Error('Pi недоступен');waiting.get(id).delete(r.id);return true;
  },
  start(id){waiting.delete(id);blocked.delete(id);},
  finish(id,failed,aborted){waiting.delete(id);blocked.delete(id);if(failed&&!aborted){blocked.set(id,require('node:crypto').randomUUID());if(blocked.size>32)blocked.delete(blocked.keys().next().value);}},
  snapshot(){const inputRequests=Object.fromEntries([...waiting.keys()].flatMap(id=>{const p=pending(id);return p?[[id,p.request.id]]:[];}));return {needsInput:Object.keys(inputRequests),inputRequests,blocked:[...blocked].map(([sessionId,key])=>({sessionId,key}))};}
 };
}
module.exports={petSignals};
