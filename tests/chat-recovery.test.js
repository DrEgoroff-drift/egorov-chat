const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createChatAdapter } = require('../src/chat-adapter');

for (const secondary of [false, true]) test(`real RPC message_end restores ${secondary ? 'secondary' : 'primary'} without duplicate turns`, async t => {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), 'egorov-recovery-'));
  const text = 'Повторяю тот же запрос';
  const runtime = id => {
    const listeners = new Set();
    const oldEntries = Array.from({length:42}, (_, i) => ({
      type:'message', id:`archive-${i}`, parentId:i ? `archive-${i-1}` : null,
      message:{role:'assistant',content:[{type:'text',text:`Previous answer ${i}`}]},
    }));
    const entries = [...oldEntries, { type:'message', id:'old-user', parentId:'archive-41', message:{role:'user',content:text} }];
    const emit = record => { for (const fn of [...listeners]) fn(record); };
    const state = { sessionId:id, sessionFile:path.join(root, `${id}.jsonl`) };
    return { entries, emit, state, prompts:0,
      start:async()=>state, stop() {},
      subscribe(fn) { listeners.add(fn); return()=>listeners.delete(fn); },
      request:async c=>c.type==='get_state' ? state : {entries,leafId:entries.at(-1)?.id},
      write(c) {
        if (c.type !== 'prompt') return true;
        this.prompts++;
        const message={role:'user',content:c.message,timestamp:123456789};
        // Pi broadcasts message_end BEFORE appending; it does not emit entry_appended.
        emit({type:'message_start',message}); emit({type:'message_end',message});
        entries.push({type:'message',id:'new-user',parentId:'old-user',message});
        queueMicrotask(()=>{
          const answer={role:'assistant',content:[{type:'text',text:'Проверяю задачу'}]};
          emit({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'Проверяю задачу'}});
          emit({type:'message_end',message:answer});
          entries.push({type:'message',id:'saved-answer',parentId:'new-user',message:answer});
        });
        return true;
      },
    };
  };
  const a=runtime('a'), b=runtime('b');
  await fs.writeFile(b.state.sessionFile,JSON.stringify({type:'session',id:'b',cwd:root})+'\n');
  const adapter=createChatAdapter({staticRoot:root,sessionsRoot:root,getWorkspace:()=>root,
    startPi:a.start,requestRpc:a.request,writeRpc:c=>a.write(c),subscribeRpc:a.subscribe,openSession:()=>b});
  t.after(async()=>{a.emit({type:'agent_settled',aborted:false});b.emit({type:'agent_settled',aborted:false});adapter.close();await fs.rm(root,{recursive:true,force:true});});
  const port=await adapter.listen(), base=`http://127.0.0.1:${port}`;
  const post=id=>fetch(base+'/api/agents/chat',{method:'POST',headers:{'content-type':'application/json'},body:JSON.stringify({conversationId:id,text,piHistoryLimit:40,userMessage:{messageId:'optimistic-user'},initialResponse:{messageId:'optimistic-answer'}})});
  const first=await post('new');
  const stream=secondary ? await post('b') : first;
  const target=secondary?b:a;
  const snapshot=await (await fetch(base+`/api/pi/run?conversationId=${target.state.sessionId}`)).json();
  const rows=snapshot.run.messages;
  assert.equal(rows.filter(m=>m.isCreatedByUser).length,2,'keep the genuine previous identical prompt, not a third optimistic duplicate');
  assert.equal(rows.length,45);
  assert.deepEqual(rows.slice(-3).map(m=>m.messageId),['old-user','new-user','optimistic-answer']);
  assert.equal(rows.at(-1).parentMessageId,'new-user');
  assert.equal(rows.at(-1).pi.answer,'Проверяю задачу');
  assert.equal(snapshot.run.userId,'new-user');
  assert.equal(target.prompts,1);
  // Paged snapshots must use the same identity, not resurrect the saved partial answer.
  const paged=await (await fetch(base+`/api/pi/run?conversationId=${target.state.sessionId}&limit=40`)).json();
  assert.deepEqual(paged.run.messages.map(m=>m.messageId),rows.slice(-40).map(m=>m.messageId));
  assert.deepEqual(paged.run.historyPage,{hasMore:true,nextCursor:'archive-5'});
  const older = await (await fetch(base+`/api/pi/history?conversationId=${target.state.sessionId}&before=${paged.run.historyPage.nextCursor}`)).json();
  assert.deepEqual(older.messages.map(m=>m.messageId),rows.slice(0,5).map(m=>m.messageId));
  target.emit({type:'agent_settled',aborted:false});
  const frames=(await stream.text()).split('\n\n').filter(s=>s.startsWith('data: ')).map(s=>JSON.parse(s.slice(6)));
  assert.ok(frames.some(f=>f.piAccepted===true),'acknowledge persisted user before final without entry_appended');
  const final = frames.at(-1);
  assert.equal(final.runMessages.length,40);
  assert.deepEqual(final.runMessages.slice(-3).map(m=>m.messageId),['old-user','new-user','saved-answer']);
  assert.deepEqual(final.piHistoryPage,{hasMore:true,nextCursor:'archive-5'});
  if(secondary){a.emit({type:'agent_settled',aborted:false});await first.text();}
});
