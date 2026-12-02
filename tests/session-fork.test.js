const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const path=require('node:path');
const os=require('node:os');
const {createChatAdapter}=require('../src/chat-adapter');
async function setup(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'pi-fork-regression-'));
 const original=path.join(root,'source.jsonl');
 await fs.writeFile(original,[{type:'session',id:'source',cwd:root,timestamp:'2026-01-01T00:00:00.000Z'},{type:'message',id:'u',parentId:null,message:{role:'user',content:'Original prompt'}}].map(JSON.stringify).join('\n'));
 let state={sessionId:'source',sessionFile:original}, entries=[],cancelled=false,switchOnRead=false;
 const listeners=new Set();
 const adapter=createChatAdapter({staticRoot:root,sessionsRoot:root,getWorkspace:()=>root,
 subscribeRpc:fn=>{listeners.add(fn);return()=>listeners.delete(fn);},writeRpc:()=>true,startPi:async()=>state,
 requestRpc:async cmd=>{
  if(cmd.type==='fork'){if(cancelled)return{cancelled:true};state={sessionId:'fork',sessionFile:path.join(root,'not-yet-written.jsonl'),sessionName:'New fork'};return{cancelled:false,text:'Original prompt'};}
  if(cmd.type==='get_entries'){if(switchOnRead)state={sessionId:'different',sessionFile:path.join(root,'different.jsonl')};return{entries,leafId:entries.at(-1)?.id??null};}
  if(cmd.type==='get_state')return state;
  return{};
 }});
 await adapter.activate('source');const port=await adapter.listen();
 t.after(async()=>{adapter.close();await fs.rm(root,{recursive:true,force:true});});
 return {adapter,root,original,get:url=>fetch(`http://127.0.0.1:${port}${url}`),cancel:()=>{cancelled=true;},switchOnRead:()=>{switchOnRead=true;},entries:value=>{entries=value;},crash:()=>{for(const fn of listeners)fn({type:'runtime_error'});}};
}
test('new fork without a JSONL file has conversation metadata and empty history',async t=>{
 const h=await setup(t),before=await fs.readFile(h.original,'utf8');
 const fork=await h.adapter.command({type:'fork',entryId:'u'},'source');
 assert.equal(fork.text,'Original prompt');
 await assert.rejects(fs.access(fork.state.sessionFile));
 const response=await h.get('/api/convos/fork');assert.equal(response.status,200);
 const convo=await response.json();assert.equal(convo.conversationId,'fork');assert.equal(convo.title,'New fork');
 assert.deepEqual(await(await h.get('/api/messages/fork')).json(),[]);
 assert.equal((await h.adapter.activate('fork')).sessionId,'fork');
 assert.equal((await(await h.get('/api/convos/fork')).json()).createdAt,convo.createdAt);
 assert.equal(await fs.readFile(h.original,'utf8'),before,'no source mutation');
 await assert.rejects(fs.access(fork.state.sessionFile),'adapter must not invent/write Pi JSONL');
});
test('unknown sessions stay 404; a dead ephemeral fork is not presented as recoverable',async t=>{
 const h=await setup(t);await h.adapter.command({type:'fork',entryId:'u'},'source');
 assert.equal((await h.get('/api/convos/not-a-session')).status,404);
 h.crash();assert.equal((await h.get('/api/convos/fork')).status,404);
});
test('a concurrent session change cannot expose another conversation under the fork id',async t=>{
 const h=await setup(t);await h.adapter.command({type:'fork',entryId:'u'},'source');h.switchOnRead();
 assert.equal((await h.get('/api/convos/fork')).status,404);
});
test('extension-cancelled fork retains source state and history',async t=>{
 const h=await setup(t);h.cancel();const result=await h.adapter.command({type:'fork',entryId:'u'},'source');
 assert.equal(result.cancelled,true);assert.equal(result.state.sessionId,'source');
 assert.equal((await h.get('/api/convos/source')).status,200);
 assert.equal((await h.get('/api/convos/fork')).status,404);
});
