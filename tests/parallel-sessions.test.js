const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs/promises");
const os = require("node:os");
const path = require("node:path");
const { createChatAdapter } = require("../src/chat-adapter");

async function setup(t, options = {}) {
  const root = await fs.mkdtemp(path.join(os.tmpdir(), "pi-parallel-"));
  for (const id of ["a", "b", "c"])
    await fs.writeFile(
      path.join(root, id + ".jsonl"),
      JSON.stringify({
        type: "session",
        id,
        cwd: root,
        timestamp: new Date().toISOString(),
      }) + "\n",
    );
  const runtimes = new Map();
  let current;
  function runtime(id) {
    const listeners = new Set(),
      commands = [],
      entries = [];
    const r = {
      id,
      commands,
      entries,
      emit: (e) => {
        for (const fn of [...listeners]) fn(e);
      },
      subscribe: (fn) => {
        listeners.add(fn);
        return () => listeners.delete(fn);
      },
      start: async () => {
        if (options.beforeStart) await options.beforeStart(id);
        if (id === "c") throw Error("startup failed");
        return r.request({ type: "get_state" });
      },
      write: (cmd) => {
        commands.push(cmd);
        if (cmd.type === "prompt") {
          const entry = {
            type: "message",
            id: id + "-user",
            parentId: null,
            message: { role: "user", content: cmd.message },
          };
          entries.push(entry);
          r.emit({ type: "entry_appended", entry });
        }
        return true;
      },
      request: async (cmd) => {
        commands.push(cmd);
        if (cmd.type === "get_state")
          return { sessionId: id, sessionFile: path.join(root, id + ".jsonl") };
        if (cmd.type === "get_entries")
          return { entries, leafId: entries.at(-1)?.id };
        if (cmd.type === "abort") {
          r.emit({ type: "agent_settled", aborted: true });
        }
        return {};
      },
      stop: () => {
        r.stopped = true;
      },
    };
    runtimes.set(id, r);
    return r;
  }
  const a = runtime("a");
  current = a;
  const adapter = createChatAdapter({
    staticRoot: root,
    sessionsRoot: root,
    getWorkspace: () => root,
    startPi: async () => a.request({ type: "get_state" }),
    writeRpc: (cmd) => current.write(cmd),
    requestRpc: (cmd) => current.request(cmd),
    subscribeRpc: a.subscribe,
    openSession: (id) => runtime(id),
  });
  const port = await adapter.listen(),
    base = `http://127.0.0.1:${port}`;
  const controllers = [];
  const send = async (id, extra = {}) => {
    const controller = new AbortController();
    controllers.push(controller);
    return fetch(base + "/api/agents/chat", {
      method: "POST",
      body: JSON.stringify({
        conversationId: id,
        text: "question " + id,
        initialResponse: { messageId: id + "-live" },
        ...extra,
      }),
      headers: { "Content-Type": "application/json" },
      signal: controller.signal,
    });
  };
  const wait = async (fn) => {
    for (let i = 0; i < 100; i++) {
      if (fn()) return;
      await new Promise((r) => setTimeout(r, 5));
    }
    throw Error("timeout");
  };
  t.after(async () => {
    for (const c of controllers) c.abort();
    for (const r of runtimes.values()) r.emit({ type: "agent_settled" });
    adapter.close();
    await fs.rm(root, { recursive: true, force: true });
  });
  return {
    adapter,
    a,
    root,
    runtimes,
    send,
    wait,
    get: async (p) => (await fetch(base + p)).json(),
    controllers,
  };
}
for (const id of ['a', 'b']) test(`attachment acceptance is explicit before final in lane ${id}`, {timeout:5000}, async t => {
  const h=await setup(t);
  const primary=await h.send('a');
  const response=id==='a'?primary:await h.send('b');
  const reader=response.body.getReader(),decoder=new TextDecoder();let buffer='',frames=[];
  while (!frames.some(frame=>frame.piAccepted===true)) {
    const {value,done}=await reader.read();assert.equal(done,false);
    buffer+=decoder.decode(value,{stream:true});
    const blocks=buffer.split('\n\n');buffer=blocks.pop();
    for(const block of blocks)for(const line of block.split('\n'))if(line.startsWith('data: '))frames.push(JSON.parse(line.slice(6)));
  }
  assert.equal(frames.find(frame=>frame.message)?.piAccepted,false,'connection/start alone is not acceptance');
  assert.equal(frames.some(frame=>frame.final),false,'accepted image can clear while response is still running');
  assert.ok(h.adapter.running().includes(id));
});

for(const id of ['a','b'])test(`provider failure followed by agent_settled remains an error in ${id}`,async t=>{
  const h=await setup(t),primary=await h.send('a'),res=id==='a'?primary:await h.send('b');await h.wait(()=>h.runtimes.get(id)?.commands.some(c=>c.type==='prompt'));const lane=h.runtimes.get(id);
  lane.emit({type:'message_end',message:{role:'assistant',stopReason:'error',errorMessage:'Fixture gateway refused',content:[]}});lane.emit({type:'agent_settled'});
  const frames=(await res.text()).split('\n').filter(s=>s.startsWith('data: ')).map(s=>JSON.parse(s.slice(6)));const end=frames.find(f=>f.final);assert.equal(end.terminalStatus,'error');assert.equal(end.error.message,'Fixture gateway refused');
});

test('reading a starting secondary waits for its own runtime, never the primary', async (t) => {
  let release; const gate=new Promise(resolve=>{release=resolve;});
  const h=await setup(t,{beforeStart:id=>id==='b'?gate:Promise.resolve()});
  await h.send('a');await h.send('b');
  await h.wait(()=>!!h.runtimes.get('b'));
  let activated=false;
  const activation=h.adapter.activate('b').then(value=>{activated=true;return value;});
  const snapshot=await h.get('/api/pi/run?conversationId=b');
  assert.equal(snapshot.run,null);assert.equal(activated,false);
  assert.equal(h.runtimes.get('b').commands.length,0);
  release(); assert.equal((await activation).sessionId,'b');
  assert.equal(h.a.commands.some(c=>c.type==='switch_session'),false);
});

test('snapshots restore thinking metadata and reuse unchanged revisions without reading entries', async (t) => {
  const h = await setup(t);
  await h.send('a');
  h.a.emit({type:'message_update',assistantMessageEvent:{type:'thinking_delta',delta:'THINK_ONLY'}});
  const first = await h.get('/api/pi/run?conversationId=a');
  assert.equal(first.run.messages.at(-1).pi.kind,'live');
  assert.equal(first.run.messages.at(-1).pi.steps[0].text,'THINK_ONLY');
  assert.equal(first.run.messages.at(-1).createdAt,first.run.startedAt);
  assert.equal(first.run.messages.at(-1).parentMessageId,'a-user');
  assert.equal(first.canConfigure,false);
  const reads=h.a.commands.filter(c=>c.type==='get_entries').length;
  const second=await h.get('/api/pi/run?conversationId=a&version='+encodeURIComponent(first.version));
  assert.equal(second.unchanged,true);
  assert.equal(second.run,undefined);
  assert.equal(h.a.commands.filter(c=>c.type==='get_entries').length,reads);
  h.a.emit({type:'tool_execution_start',toolCallId:'read-a',toolName:'read',args:{path:'TEST.md'}});
  const updated=await h.get('/api/pi/run?conversationId=a&version='+encodeURIComponent(first.version));
  assert.notEqual(updated.version,first.version);
  assert.ok(updated.run.messages.at(-1).pi.steps.some(s=>s.id==='read-a'&&s.status==='running'));
});

test('primary keeps writer ownership during the asynchronous final history read', async (t) => {
  const h = await setup(t); await h.send('a');
  const original=h.a.request; let release;
  h.a.request=async c=>c.type==='get_entries' ? new Promise(resolve=>{release=()=>original(c).then(resolve);}) : original(c);
  h.a.emit({type:'agent_settled'});
  await h.wait(()=>!!release);
  assert.ok(h.adapter.running().includes('a'));
  const viewed=await h.adapter.activate('b');
  assert.equal(viewed.sessionId,'b');
  assert.equal(h.a.commands.some(c=>c.type==='switch_session'),false);
  release();await h.wait(()=>!h.adapter.running().includes('a'));
});

test('idle chat controls cannot mutate the primary writer of another chat', async (t) => {
  const h = await setup(t);
  assert.equal((await h.get('/api/pi/run?conversationId=b&snapshot=0')).canConfigure, true);
  await h.send('a');
  const before = h.a.commands.length;
  const access = await h.get('/api/pi/run?conversationId=b&snapshot=0');
  assert.equal(access.canConfigure, false);
  assert.deepEqual(access.runningIds, ['a']);
  assert.equal(access.canSelectModel, true);
  assert.equal((await h.get('/api/pi/run?conversationId=a&snapshot=0')).canSelectModel,false);
  await h.adapter.command({type:'set_model',provider:'fixture',modelId:'b-model'},'b');
  await h.adapter.command({type:'set_thinking_level',level:'high'},'b');
  await assert.rejects(h.adapter.command({type:'compact'}, 'b'), /Другой диалог/);
  assert.equal(h.a.commands.length, before, 'foreign mutation must not touch the writer');
  assert.equal((await h.adapter.activate('b')).model.id,'b-model');
  await h.send('b');await h.wait(()=>h.runtimes.get('b')?.commands.some(c=>c.type==='prompt'));
  const b=h.runtimes.get('b'),writes=b.commands.filter(c=>['set_model','set_thinking_level','prompt'].includes(c.type));
  assert.deepEqual(writes.map(c=>c.type),['set_model','set_thinking_level','prompt']);
  assert.equal(writes[0].modelId,'b-model');assert.equal(writes[1].level,'high');
  assert.deepEqual(h.a.commands.filter(c=>['set_model','set_thinking_level'].includes(c.type)),[]);
  b.emit({type:'agent_settled'});
  h.a.emit({type:'agent_settled'});
  await h.wait(() => !h.adapter.isBusy());
  assert.equal((await h.get('/api/pi/run?conversationId=b&snapshot=0')).canConfigure, true);
});

test('a detached chat restores its saved model from its own branch, not the active runtime', async (t) => {
  const h = await setup(t);
  const entries = [
    {type:'model_change',id:'m1',parentId:null,provider:'fixture',modelId:'sibling'},
    {type:'thinking_level_change',id:'l1',parentId:'m1',thinkingLevel:'low'},
    {type:'model_change',id:'m2',parentId:null,provider:'fixture',modelId:'astra'},
    {type:'thinking_level_change',id:'l2',parentId:'m2',thinkingLevel:'high'},
    {type:'message',id:'a',parentId:'l2',message:{role:'assistant',provider:'fixture',model:'physical-model'}},
  ];
  await fs.appendFile(path.join(h.root,'b.jsonl'),entries.map(JSON.stringify).join('\n')+'\n');
  await h.send('a');
  for (let i = 0; i < 2; i++) {
    const state = await h.adapter.command({type:'get_state'},'b');
    assert.deepEqual(state.model,{provider:'fixture',id:'astra'});
    assert.equal(state.thinkingLevel,'high');
    assert.equal(state.sessionId,'b');
    await h.adapter.command({type:'get_state'},'a');
  }
  assert(!h.a.commands.some(command => command.type === 'switch_session' || command.type === 'set_model'));
});

test('the unrouted new draft can choose its own model and effort during another answer', async (t) => {
  const h = await setup(t);
  await h.send('a');
  const before = h.a.commands.length;
  const access = await h.get('/api/pi/run?conversationId=&snapshot=0');
  assert.equal(access.canSelectModel, true);
  assert.equal((await h.adapter.command({type:'set_model',provider:'fixture',modelId:'draft-model'},'')).deferred, true);
  await h.adapter.command({type:'set_thinking_level',level:'high'},'');
  assert.equal((await h.adapter.command({type:'get_state'},'')).model.id, 'draft-model');
  assert.equal((await h.adapter.command({type:'get_state'},'new')).thinkingLevel, 'high');
  assert.equal((await h.adapter.command({type:'get_state'},'b')).model, undefined);
  assert.equal(h.a.commands.length, before);
  await h.send('');
  const draft = () => [...h.runtimes.values()].find(runtime => runtime.id.startsWith('new:'));
  await h.wait(() => draft()?.commands.some(command => command.type === 'prompt'));
  const choices = draft().commands.filter(command => ['set_model','set_thinking_level','prompt'].includes(command.type));
  assert.deepEqual(choices.map(command => command.type), ['set_model','set_thinking_level','prompt']);
  assert.equal(choices[0].modelId,'draft-model');
  assert.equal(choices[1].level,'high');
  assert(h.adapter.running().includes('a'));
});

test('deletion protects only the writers of the target dialog while unrelated answers continue', async (t) => {
  const h = await setup(t);
  await h.send('a');
  await h.send('b');
  await h.wait(() => h.runtimes.get('b')?.commands.some(command => command.type === 'prompt'));
  const b = h.runtimes.get('b');
  const primaryCount = h.a.commands.length, secondaryCount = b.commands.length;
  assert.deepEqual(await h.adapter.deleteSession('c'), {deleted:true});
  await assert.rejects(fs.access(path.join(h.root,'c.jsonl')), {code:'ENOENT'});
  await assert.rejects(h.adapter.deleteSession('a'), /в этом диалоге/);
  await assert.rejects(h.adapter.deleteSession('b'), /в этом диалоге/);
  assert.deepEqual(h.adapter.running(), ['a','b']);
  assert.equal(h.a.commands.length, primaryCount);
  assert.equal(b.commands.length, secondaryCount);
  assert.equal(b.stopped, undefined);
  for (const id of ['a','b']) await fs.access(path.join(h.root,`${id}.jsonl`));
});

test('a running secondary stays read-only after primary completion', async (t) => {
  const h = await setup(t);
  await h.send('a'); await h.send('b');
  await h.wait(() => h.runtimes.get('b')?.commands.some(c => c.type === 'prompt'));
  h.a.emit({type:'agent_settled'});
  await h.wait(() => !h.adapter.running().includes('a'));
  assert.equal((await h.get('/api/pi/run?conversationId=b&snapshot=0')).canConfigure, false);
  assert.equal((await h.get('/api/pi/run?conversationId=a&snapshot=0')).canConfigure, true);
  await h.adapter.command({type:'abort'}, 'b');
});

test("two real transport lanes stream isolated snapshots, carry attachments and stop independently", async (t) => {
  const h = await setup(t);
  await h.send("a");
  await h.send("b", {
    piAttachments: [
      { type: "text", name: "note.txt", text: "attachment" },
      { type: "image", mimeType: "image/png", data: "YWJj" },
    ],
  });
  await h.wait(() =>
    h.runtimes.get("b")?.commands.some((c) => c.type === "prompt"),
  );
  const b = h.runtimes.get("b");
  assert.match(
    b.commands.find((c) => c.type === "prompt").message,
    /attachment/,
  );
  assert.equal(b.commands.find((c) => c.type === "prompt").images.length, 1);
  h.a.emit({
    type: "message_update",
    assistantMessageEvent: { type: "text_delta", delta: "A only" },
  });
  b.emit({
    type: "message_update",
    assistantMessageEvent: { type: "thinking_delta", delta: "B thinking" },
  });
  b.emit({
    type: "message_update",
    assistantMessageEvent: { type: "text_delta", delta: "B only" },
  });
  assert.deepEqual(new Set(h.adapter.running()), new Set(["a", "b"]));
  const av = await h.get("/api/pi/run?conversationId=a"),
    bv = await h.get("/api/pi/run?conversationId=b");
  assert.equal(av.run.response.text, "A only");
  assert.equal(bv.run.response.pi.answer, "B only");
  assert.equal(bv.run.response.pi.steps[0].text, "B thinking");
  assert.equal(bv.run.messages.at(-1).parentMessageId, "b-user");
  assert.equal((await h.adapter.activate("b")).sessionId, "b");
  await h.adapter.command({ type: "clear_queue" }, "b");
  await h.adapter.command({ type: "abort" }, "b");
  await h.wait(() => !h.adapter.running().includes("b"));
  assert.ok(h.adapter.running().includes("a"));
  assert.ok(!h.a.commands.some((c) => c.type === "abort"));
});
test("primary completion cannot allow a duplicate writer for an active secondary", async (t) => {
  const h = await setup(t);
  await h.send("a");
  await h.send("b");
  await h.wait(() =>
    h.runtimes.get("b")?.commands.some((c) => c.type === "prompt"),
  );
  h.a.emit({ type: "agent_settled" });
  await h.wait(() => !h.adapter.running().includes("a"));
  const response = await h.send("b");
  assert.match(await response.text(), /earlyAbort/);
  const b = h.runtimes.get("b");
  assert.equal(b.commands.filter((c) => c.type === "prompt").length, 1);
  assert.equal((await h.adapter.activate("b")).sessionId, "b");
  assert.equal(
    h.a.commands.filter((c) => c.type === "switch_session").length,
    0,
  );
});
test("disconnect leaves execution running; a failed secondary start releases capacity", async (t) => {
  const h = await setup(t);
  await h.send("a");
  h.controllers[0].abort();
  assert.ok(h.adapter.running().includes("a"));
  const failed = await h.send("c");
  assert.match(await failed.text(), /earlyAbort/);
  assert.deepEqual(h.adapter.running(), ["a"]);
  await h.send("b");
  await h.wait(() =>
    h.runtimes.get("b")?.commands.some((c) => c.type === "prompt"),
  );
  assert.deepEqual(new Set(h.adapter.running()), new Set(["a", "b"]));
});
test("two simultaneous requests to the same secondary reserve only one runtime", async (t) => {
  const h = await setup(t);
  await h.send("a");
  const [one, two] = await Promise.all([h.send("b"), h.send("b")]);
  await h.wait(() =>
    h.runtimes.get("b")?.commands.some((c) => c.type === "prompt"),
  );
  assert.equal(
    h.runtimes.get("b").commands.filter((c) => c.type === "prompt").length,
    1,
  );
  assert.equal(h.adapter.running().filter((id) => id === "b").length, 1);
});
