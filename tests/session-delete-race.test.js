const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {createChatAdapter}=require('../src/chat-adapter');
async function setup(t){
 const root=await fs.mkdtemp(path.join(os.tmpdir(),'pi-delete-race-'));
 const files={a:path.join(root,'a.jsonl'),b:path.join(root,'b.jsonl')};
 for(const id of ['a','b'])await fs.writeFile(files[id],[{type:'session',id,version:3,cwd:root,timestamp:new Date().toISOString()},{type:'message',id:'user',parentId:null,message:{role:'user',content:'TEST '+id}}].map(JSON.stringify).join('\n')+'\n');
 let state,starts=0,release,entered;
 const switched=new Promise(r=>entered=r);
 let cancelNew=false;
 const commands=[];
 const adapter=createChatAdapter({staticRoot:root,sessionsRoot:root,getWorkspace:()=>root,subscribeRpc:()=>()=>{},writeRpc:()=>false,
 startPi:async file=>{starts++;state={sessionId:path.basename(file,'.jsonl'),sessionFile:file};return state;},
 requestRpc:async command=>{commands.push(command.type);if(command.type==='switch_session'){
  entered();await new Promise(r=>release=r);state={sessionId:path.basename(command.sessionPath,'.jsonl'),sessionFile:command.sessionPath};return {};
 }if(command.type==='new_session'){if(cancelNew)return{cancelled:true};state={sessionId:'new-id',sessionFile:path.join(root,'new.jsonl')};return{};}return state;}
 });
 t.after(async()=>{adapter.close();await fs.rm(root,{recursive:true,force:true});});
 await adapter.activate('a');
 return{adapter,files,commands,switched,release:()=>release(),starts:()=>starts,cancel:()=>{cancelNew=true;}};
}
test('deleting the previous session waits for in-flight activation and never restarts the destination',async t=>{
 const h=await setup(t);const switching=h.adapter.activate('b');await h.switched;
 const deleting=h.adapter.deleteSession('a');await new Promise(r=>setTimeout(r,10));
 await fs.access(h.files.a);h.release();assert.equal((await switching).sessionId,'b');
 assert.deepEqual(await deleting,{deleted:true});await assert.rejects(fs.access(h.files.a));await fs.access(h.files.b);
 assert.equal(h.adapter.getCurrentPath(),h.files.b);assert.equal(h.starts(),1);assert.ok(!h.commands.includes('new_session'));
});
test('deleting current session switches RPC without process restart',async t=>{
 const h=await setup(t);await h.adapter.deleteSession('a');assert.ok(h.commands.includes('new_session'));assert.equal(h.starts(),1);
 await assert.rejects(fs.access(h.files.a));await fs.access(h.files.b);
});
test('extension cancellation keeps session file and releases deletion lock',async t=>{
 const h=await setup(t);h.cancel();await assert.rejects(h.adapter.deleteSession('a'),/отменено/);await fs.access(h.files.a);assert.equal(h.adapter.isBusy(),false);
});
