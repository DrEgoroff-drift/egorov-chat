// Draft payloads belong to this Electron profile/origin. Never put images in localStorage.
const limit=32*1024*1024;
let db,queue=Promise.resolve();
function open(){
  if(!db)db=new Promise((resolve,reject)=>{
    const request=indexedDB.open('pi-draft-files',1);
    request.onupgradeneeded=()=>request.result.createObjectStore('drafts');
    request.onsuccess=()=>resolve(request.result); request.onerror=()=>reject(request.error);
  }).catch(error=>{db=null;throw error;});
  return db;
}
export async function loadDraftFiles(){
  const database=await open();
  return new Promise((resolve,reject)=>{
    const tx=database.transaction('drafts'), cursor=tx.objectStore('drafts').openCursor(), rows=new Map();
    cursor.onsuccess=()=>{const c=cursor.result;if(c){rows.set(c.key,c.value);c.continue();}};
    tx.oncomplete=()=>resolve(rows);tx.onabort=()=>reject(tx.error);
  });
}
// Retain existing files first; a new oversized attachment must not evict a saved draft.
export function planDraftFiles(wanted,previous,budget=limit){
  const retained=new Set([...previous.values()].flat());
  const allowed=new Set();let used=0,omitted=false;
  const all=[...wanted.values()].flat();
  for(const file of [...all.filter(f=>retained.has(f)),...all.filter(f=>!retained.has(f))]){
    const bytes=(file.data?.length||0)+2*((file.text?.length||0)+(file.name?.length||0))+256;
    if(used+bytes<=budget){used+=bytes;allowed.add(file);}else omitted=true;
  }
  const next=new Map();for(const [id,files] of wanted){const accepted=files.filter(f=>allowed.has(f));if(accepted.length)next.set(id,accepted);}
  const changes=new Map();for(const id of new Set([...previous.keys(),...next.keys()])){
    const old=previous.get(id)||[],files=next.get(id)||[];
    if(old.length!==files.length||files.some((f,i)=>f!==old[i]))changes.set(id,files);
  }
  return {next,changes,omitted};
}
export function saveDraftFiles(changes){
  const next=queue.then(async()=>{
    const database=await open();
    await new Promise((resolve,reject)=>{
      const tx=database.transaction('drafts','readwrite'), store=tx.objectStore('drafts');
      for(const [id,files] of changes){if(files?.length)store.put(files,id);else store.delete(id);}
      tx.oncomplete=resolve;tx.onabort=()=>reject(tx.error);
    });
  });
  queue=next.catch(()=>{});return next;
}
