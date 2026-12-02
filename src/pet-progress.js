const fs = require('node:fs/promises');
const path = require('node:path');
const {createHash} = require('node:crypto');

// One owner (Electron main), append only. A torn last line can't swallow the next receipt.
function createPetProgress(file) {
  let loaded=false, queue=Promise.resolve(), tokens=0, xp=0, treats=0, last=null;
  const seen=new Set(), recent=new Map();
  function apply({key, output}) {
    if(typeof key!=='string'||seen.has(key)||!Number.isSafeInteger(output)||output<0)return;
    seen.add(key);if(output<=0)return;
    tokens+=output; xp+=Math.min(50,Math.ceil(Math.sqrt(output))); treats++;
  }
  async function load() {
    if(loaded)return;
    if(file){let data='';try{data=await fs.readFile(file,'utf8');}catch(e){if(e.code!=='ENOENT')throw e;}
      for(const line of data.split('\n')){if(!line)continue;try{apply(JSON.parse(line));}catch{/* interrupted append */}}}
    loaded=true;
  }
  function enqueue(work){const next=queue.then(async()=>{await load();return work();});queue=next.catch(()=>{});return next;}
  return {
    record(sessionId, entries) {return enqueue(async()=>{
      let fresh=false;
      for(const {id,message:m} of entries){
        if(!id||m?.role!=='assistant'||m.stopReason!=='stop'||m.errorMessage)continue;
        const output=m.usage?.output??0,key=createHash('sha256').update(JSON.stringify([sessionId,id])).digest('hex');
        if(!Number.isSafeInteger(output)||output<0||seen.has(key)||recent.get(sessionId)?.key===key)continue;
        if(file){await fs.mkdir(path.dirname(file),{recursive:true});await fs.appendFile(file,'\n'+JSON.stringify({key,output})+'\n',{mode:0o600});}
        apply({key,output});
        fresh=true;last={sessionId,key,at:Date.now(),fed:output>0};
      }
      if(fresh){recent.delete(sessionId);recent.set(sessionId,last);if(recent.size>32)recent.delete(recent.keys().next().value);}
    });},
    snapshot(){return enqueue(()=>({tokens,xp,treats,last,recent:[...recent.values()]}));}
  };
}
module.exports={createPetProgress};
