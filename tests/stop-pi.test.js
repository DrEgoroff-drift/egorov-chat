const test=require('node:test');
const assert=require('node:assert/strict');
const source='../ui/src/stopRun.js';
test('Stop clears queue then aborts by canonical id even if the route changes',async()=>{
 const{stopRun}=await import(source);let resolved='canonical-first-session';const calls=[];
 const request=async(command,id)=>{calls.push([command.type,id]);resolved='another-session';return{steering:['keep me'],followUp:[]};};
 const removed=await stopRun(request,resolved);
 assert.deepEqual(calls,[['clear_queue','canonical-first-session'],['abort','canonical-first-session']]);
 assert.deepEqual(removed.steering,['keep me']);
});
test('Stop refuses an unresolved/new alias instead of stopping an arbitrary session',async()=>{
 const{stopRun}=await import(source);let calls=0;
 for(const id of [undefined,'','new'])await assert.rejects(stopRun(async()=>{calls++;return{};},id),/не определена/);
 assert.equal(calls,0);
});
test('Stop does not hide RPC failures or continue with a potentially live queue',async()=>{
 const{stopRun}=await import(source);const calls=[];
 await assert.rejects(stopRun(async(command)=>{calls.push(command.type);throw Error('Queue failure');},'canonical'),/Queue failure/);
 assert.deepEqual(calls,['clear_queue']);
 await assert.rejects(stopRun(async(command)=>{if(command.type==='abort')throw Error('Abort failure');return{};},'canonical'),/Abort failure/);
});
