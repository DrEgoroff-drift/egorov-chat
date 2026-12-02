// Entirely synthetic: no real settings, sessions, credentials or providers.
const { app, BrowserWindow, ipcMain } = require("electron");
const fs = require("node:fs"),
  path = require("node:path"),
  os = require("node:os");
const { createChatAdapter } = require("../src/chat-adapter");
const { installPasteShortcut } = require('../src/paste-shortcut');
const { listSessionSummaries, searchSessionText } = require("../src/session-catalog");
const { readSession } = require("../src/session-transcript");
const { Jobs } = require("../src/jobs");
const { Connections } = require("../src/connections");
const root = fs.mkdtempSync(path.join(os.tmpdir(), "egorov-automation-ui-"));
const sessions = path.join(root, "sessions");
fs.mkdirSync(sessions);
const newProject = path.join(root, 'Новая папка');
fs.mkdirSync(newProject);
let workspace = root, workspacePick = null;
app.setPath("userData", path.join(root, "profile"));
app.setPath("sessionData", path.join(root, "browser"));
const model = {
  id: "fixture-model",
  name: "Fixture",
  provider: "fixture",
  reasoning: true,
  input: ["text", "image"],
};
const extraModel = { ...model, id: 'fixture-catalog-only', name: 'Fixture catalog only' };
let modelScope = process.env.PI_UI_FIXTURE_MODELS === '1' ? ['fixture/fixture-model'] : [];
const ids = [
  "11111111-1111-4111-8111-111111111111",
  "22222222-2222-4222-8222-222222222222",
];
const instances = new Map();
let window, adapter, current;
const primaryListeners = new Set();
let failActivation;
const audit = { reads:0, lists:0, aborts:[], deliveries:[], shell:[] };
const presentationStart = new Date(Date.now()-86400000).toISOString();
const presentationEnd = new Date().toISOString();
for (const [id, index] of ids.map((id, i) => [id, i]))
  fs.writeFileSync(
    path.join(sessions, id + ".jsonl"),
    [
      {
        type: "session",
        id,
        cwd: root,
        version: 3,
        timestamp: new Date().toISOString(),
      },
      {
        type: "message",
        id: "seed",
        parentId: null,
        timestamp: process.env.PI_UI_PRESENTATION === '1' ? presentationStart : new Date().toISOString(),
        message: {
          role: "user",
          content: "Fixture history " + (index ? "B" : "A"),
        },
      },
      {
        type: "session_info",
        id: "name",
        name: "TEST " + (index ? "B" : "A"),
        parentId: "seed",
        timestamp: new Date().toISOString(),
      },
    ]
      .map(JSON.stringify)
      .join("\n") + "\n",
  );
// Historical rows outside the default periods, used by the sidebar filter check.
if (process.env.PI_UI_FIXTURE_HISTORY === '1') {
  for (const [id, age] of [['fixture-history-12', 12], ['fixture-history-45', 45]]) {
    const timestamp = new Date(Date.now() - age * 86400000).toISOString();
    const entries = [
      { type: 'session', version: 3, id, cwd: root, timestamp },
      { type: 'message', id: 'seed', parentId: null, timestamp, message: { role: 'user', content: `Fixture history ${age}` } },
    ];
    fs.writeFileSync(path.join(sessions, `${id}.jsonl`), entries.map(JSON.stringify).join('\n') + '\n');
  }
}
// Opt-in message-design audit. Only these disposable fixture JSONLs are touched.
if (process.env.PI_UI_PRESENTATION === '1') {
  const timestamp = presentationStart;
  const rich = 'Проверка оформления, не рабочие задачи.\n\n| Ключ | Задача | Ответственный | Статус |\n| --- | --- | --- | --- |\n| [TEST-101](https://example.invalid/browse/TEST-101) | Проверить меню | Тестовый участник | В работе |\n| TEST-102 | Проверить отступы | Только fixture | Сделать |\n\nИсточник: [тестовая ссылка](https://example.invalid/docs).';
  const entries = [
    { id:'intro', parentId:'name', timestamp, message:{role:'assistant', content:[{type:'text',text:'Первая часть ответа.'}]} },
    { id:'cards', parentId:'intro', timestamp, message:{role:'assistant', content:[{type:'text',text:rich}]} },
    { id:'compaction', type:'compaction', parentId:'cards', timestamp:presentationEnd, firstKeptEntryId:'intro', summary:'## Internal summary\n\n<read-files>\n/fixture/internal-context-only.txt\n</read-files>' },
    { id:'branch-summary', type:'branch_summary', parentId:'compaction', timestamp:presentationEnd, summary:'<modified-files>\n/fixture/internal-branch-only.txt\n</modified-files>' },
    { id:'next', parentId:'branch-summary', timestamp:presentationEnd, message:{role:'user', content:'Проверим обычную таблицу и код.'} },
    { id:'read', parentId:'next', timestamp:presentationEnd, message:{role:'assistant', content:[{type:'toolCall',id:'fixture-read',name:'read',arguments:{path:'fixture.txt'}}]} },
    { id:'read-result', parentId:'read', timestamp:presentationEnd, message:{role:'toolResult',toolCallId:'fixture-read',toolName:'read',content:[{type:'text',text:'Synthetic document'}]} },
    { id:'plain', parentId:'read-result', timestamp:presentationEnd, message:{role:'assistant', content:[{type:'text',text:'| Параметр | Значение |\n| --- | --- |\n| Ширина | 270 px |\n\n```js\nconst x = 1;\nconsole.log(x);\n```\n\n1. Первый шаг\n2. Второй шаг'}]} },
  ].map(entry=>({type:'message',...entry}));
  fs.appendFileSync(path.join(sessions,ids[0]+'.jsonl'), entries.map(JSON.stringify).join('\n')+'\n');
}
function lane(id, file = path.join(sessions, id + '.jsonl'), savedLeaf = null) {
  const listeners = new Set();
  const steering = [], followUp = [], steeringImages = [], followUpImages = [];
  let cancelShell;
  let selectedModel = model, thinkingLevel = 'low';
  let active = false,
    text = "",
    parent = process.env.PI_UI_PRESENTATION === '1' && id === ids[0] ? 'plain' : ids.includes(id) ? 'name' : savedLeaf,
    promptCount = 0, completedTurns = 0;
  const emit = (record) => {
    for (const fn of listeners) fn(record);
    if (current?.id === id) for (const fn of primaryListeners) fn(record);
    window?.webContents.send("preview:event", { ...record, sessionId: id });
  };
  const publishQueue = () => emit({ type: 'queue_update', steering: [...steering], followUp: [...followUp] });
  const state = () => ({
    sessionId: id,
    sessionFile: file,
    model: selectedModel,
    thinkingLevel,
    isStreaming: active,
    sessionName: process.env.PI_UI_UNNAMED === '1' ? undefined : id === ids[0] ? "TEST A" : id === ids[1] ? "TEST B" : undefined,
  });
  const finish = (aborted = false) => {
    if (!active) return;
    active = false;
    if (!aborted) completedTurns++;
    const entry = {
      type: "message",
      id: "a" + promptCount,
      parentId: parent,
      timestamp: new Date().toISOString(),
      message: {
        role: "assistant",
        content: [{ type: "text", text }],
        provider: model.provider, model: model.id, stopReason: aborted ? "aborted" : "stop",
        ...(!aborted && { usage: { output: 75 }, durationMs: 2000 }),
      },
    };
    fs.appendFileSync(file, JSON.stringify(entry) + "\n");
    parent = entry.id;
    emit({ type: "message_end", message: entry.message });
    emit({ type: "agent_settled", aborted });
  };
  const instance = {
    id, emit,
    replaceFinal: value => { text = value; },
    appendDisplay: (value, durationMs) => {
      const entry={type:'message',id:'fixture-display-'+require('node:crypto').randomUUID(),parentId:parent,timestamp:new Date().toISOString(),message:{role:'assistant',durationMs,content:[{type:'text',text:value}]}};
      fs.appendFileSync(file,JSON.stringify(entry)+'\n');parent=entry.id;
    },
    start: async () => state(),
    stop: () => {},
    subscribe: (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    },
    state,
    finish,
    get prompts() {
      return promptCount;
    },
    request: async (c) => {
      if (c.type === "get_state") return state();
      if (c.type === 'set_model' || c.type === 'set_thinking_level') {
        const isModel = c.type === 'set_model';
        if (isModel) {
          const next = [model, extraModel].find(item => item.id === c.modelId && item.provider === c.provider);
          if (!next) throw Error('Fixture: unknown model');
          selectedModel = next;
        } else thinkingLevel = c.level;
        const entry = {type: isModel ? 'model_change' : 'thinking_level_change', id: require('node:crypto').randomUUID(), parentId: parent,
          timestamp: new Date().toISOString(), ...(isModel ? {provider:c.provider,modelId:c.modelId} : {thinkingLevel})};
        fs.appendFileSync(file, JSON.stringify(entry) + '\n');
        parent = entry.id;
        return {};
      }
      if (c.type === 'bash') {
        audit.shell.push({ id, command:c.command, excludeFromContext:c.excludeFromContext });
        if (c.command === 'fixture-wait') return new Promise(resolve => { cancelShell = () => resolve({ output:'Partial output', cancelled:true }); });
        if (c.command === 'fixture-error') return { output:'Something failed', exitCode:7 };
        return { output:c.command, exitCode:0 };
      }
      if (c.type === 'abort_bash') { cancelShell?.(); cancelShell = null; return {}; }
      if (c.type === "get_entries") {
        audit.reads++;
        const s = await readSession(file);
        return { entries: s.entries, leafId: parent };
      }
      if (c.type === "get_available_models") return { models: process.env.PI_UI_FIXTURE_MODELS === '1' ? [model, extraModel] : [model] };
      if (c.type === "get_available_thinking_levels")
        return { levels: ["off", "low", "high"] };
      if (c.type === "get_commands") return { commands: [{ name: 'skill:demo', source: 'skill', description: 'Fixture skill' }] };
      if (c.type === 'get_session_stats') return {sessionId:id,userMessages:3,toolCalls:1024,tokens:{input:2000000,output:407979+75*completedTurns,cacheRead:99000000,cacheWrite:1000000,total:102407979+75*completedTurns},contextUsage:{percent:16.5}};
      if (c.type === 'steer' || c.type === 'follow_up') {
        if(!active || (!c.message && !c.images?.length)) throw Error('Fixture: missing active run or message');
        audit.deliveries.push({type:c.type,id,message:c.message,imageCount:c.images?.length || 0});
        (c.type === 'steer' ? steering : followUp).push(c.message);
        (c.type === 'steer' ? steeringImages : followUpImages).push(c.images || []);
        publishQueue(); return {disposition:'queued'};
      }
      if(c.type==='set_session_name') {
        const entry={type:'session_info',id:require('node:crypto').randomUUID(),parentId:parent,timestamp:new Date().toISOString(),name:c.name};
        fs.appendFileSync(file, JSON.stringify(entry)+'\n');parent=entry.id;return {};
      }
      if (c.type === 'clear_queue') {
        steeringImages.length = followUpImages.length = 0;
        const cleared = { steering: steering.splice(0), followUp: followUp.splice(0) };
        publishQueue(); return cleared;
      }
      if (c.type === 'fixture_consume_queue') {
        const images = (steering.length ? steeringImages : followUpImages).shift() || [];
        const value = (steering.length ? steering : followUp).shift();
        publishQueue();
        if (value !== undefined) {
          if (text) { instance.appendDisplay(text); text = ''; }
          const message = { role:'user', content:[...(value ? [{type:'text',text:value}] : []), ...images] };
          const next = {type:'message',id:require('node:crypto').randomUUID(),parentId:parent,timestamp:new Date().toISOString(),message};
          emit({type:'message_start',message}); emit({type:'message_end',message});
          fs.appendFileSync(file,JSON.stringify(next)+'\n'); parent=next.id;
        }
        return {};
      }
      if (c.type === "abort") {
        audit.aborts.push(id);
        finish(true);
        return {};
      }
      if (c.type === "switch_session") throw Error("Unexpected primary switch");
      return {};
    },
    write: (c) => {
      if(c.type==='extension_ui_response'){audit.petAnswers??=[];audit.petAnswers.push({sessionId:id,...c});return true;}
      if (c.type !== "prompt") return false;
      active = true;
      const turn = ++promptCount;
      text = process.env.PI_UI_RECOVERY === '1' ? '' : id === ids[0] ? 'LIVE_ALPHA_123' : 'LIVE_BETA_456';
      const entry = {
        type: "message",
        id: "u" + promptCount,
        parentId: parent,
        timestamp: new Date().toISOString(),
        message: { role: "user", content: c.images?.length ? [
          ...(c.message ? [{type:'text', text:c.message}] : []),
          ...(process.env.PI_UI_FIXTURE_IMAGE_HINT === '1' ? [{type:'text', text:'[Image: original 2370x470, displayed at 2000x397. Multiply coordinates by 1.19 to map to original image.]'}] : []),
          ...c.images,
        ] : c.message },
      };
      parent = entry.id;
      fs.appendFileSync(file, JSON.stringify(entry) + "\n");
      setTimeout(() => {
        if (!active || turn !== promptCount) return; // Don't inject stale deltas after an explicit fixture_finish.
        emit({ type: "message_start", message: entry.message });
        emit({ type: "message_end", message: entry.message });
        emit({ type: "agent_start" });
        // PI_UI_FIXTURE_TOOLS=1 — прогон с вызовом инструмента: проверка, что шаги не разворачиваются в тексте.
        if (process.env.PI_UI_FIXTURE_TOOLS === '1') {
          emit({ type: "tool_execution_start", toolCallId: "fixture-bash", toolName: "bash", args: { command: "pwd" } });
          window?.webContents.send("pi:event", { type: "tool_execution_start", toolCallId: "fixture-bash", toolName: "bash", args: { command: "pwd" }, sessionId: id });
          emit({ type: "tool_execution_end", toolCallId: "fixture-bash", toolName: "bash", isError: false });
          window?.webContents.send("pi:event", { type: "tool_execution_end", toolCallId: "fixture-bash", toolName: "bash", isError: false, sessionId: id });
          emit({ type: "message_end", message: { role: "assistant", content: [{ type: "toolCall", id: "fixture-bash", name: "bash", arguments: { command: "pwd" } }] } });
          emit({ type: "message_end", message: { role: "toolResult", toolCallId: "fixture-bash", toolName: "bash", content: [{ type: "text", text: "/tmp/fixture-workspace" }] } });
        }
        emit({
          type: "message_update",
          assistantMessageEvent: text ? { type: "text_delta", delta: text } : {type:'thinking_delta',delta:`THINKING_${id === ids[0] ? 'A' : 'B'}`},
        });
      }, 30);
      return true;
    },
  };
  instances.set(id, instance);
  return instance;
}
function freshLane(cwd=root) {
  const id = require('node:crypto').randomUUID();
  fs.writeFileSync(path.join(sessions, id + '.jsonl'), JSON.stringify({
    type: 'session', id, cwd, version: 3, timestamp: new Date().toISOString(),
  }) + '\n');
  return lane(id);
}
const primary = lane(ids[0]);
current = primary;
const jobs = new Jobs({
  file: path.join(root, "jobs.json"),
  execute: async (run) => ({
    output: "FIXTURE_JOB_OK: " + run.job.prompt,
    sessionId: "job-fixture",
  }),
});
jobs.start();
const mcpFile = path.join(root, "mcp.json");
fs.writeFileSync(
  mcpFile,
  JSON.stringify({
    mcpServers: { fixture: { url: "https://example.invalid" } },
  }),
);
app.whenReady().then(async () => {
  adapter = createChatAdapter({
    petWorkspace:path.join(root,'pet','quick-chat'),
    staticRoot: process.env.PI_UI_PREVIEW_DIST,
    sessionsRoot: sessions,
    getWorkspace: () => workspace,
    startPi: async file => { current = file ? instances.get(path.basename(file,'.jsonl')) || lane(path.basename(file,'.jsonl')) : freshLane(); return current.state(); },
    requestRpc: async command => {
      if (command.type === 'new_session') { current = freshLane(); return {}; }
      if (command.type === 'switch_session') {
        const saved = await readSession(command.sessionPath, {project:false});
        const id = saved.header.id;
        current = instances.get(id) || lane(id, command.sessionPath, saved.entries.at(-1)?.id);
        return {};
      }
      return current.request(command);
    },
    writeRpc: command => current.write(command),
    subscribeRpc: fn => { primaryListeners.add(fn); return () => primaryListeners.delete(fn); },
    openSession: (id,_path,cwd) => id.startsWith('new:') ? freshLane(cwd) : instances.get(id) || lane(id),
    getJobs: () => jobs,
    getJobModels: async () => [model],
    getQuota: async () => ({spendUsd:20,unpricedRecords:0,modelSpend:[],windows:[{costUsedUsd:12.34,requestsUsed:3}]}),
    connections: new Connections(mcpFile),
  });
  const port = await adapter.listen();
  const { PersonalTodos } = require('../src/personal-todos');
  const todos = new PersonalTodos(path.join(root,'todos'),()=>window?.webContents.send('preview:todos'));
  let releasePingChunk,fixtureCursor={x:60,y:120},oldTail=false;
  const fixtureCapture=(_point,skip)=>{if(!skip.length)throw Error('Pet was not excluded');audit.shots=(audit.shots||0)+1;return {app:'Fixture',title:'Only this window',mimeType:'image/jpeg',data:require('electron').nativeImage.createFromBitmap(Buffer.alloc(4*64*32,255),{width:64,height:32}).toJPEG(80).toString('base64')};};
  const mock = {
    controlPet:action=>action==='tail-capabilities'&&oldTail?true:require('../src/pet-window').controlPet(window.webContents,action),
    dropPet:point=>require('../src/pet-window').dropPet(window.webContents,point),
    replyHint: async ({question,answer}) => {
      if (question === 'Fixture deliberate silence') return {skip:true};
      if (!answer || (question === 'Fixture fallback hint' && answer.includes('Подготовил черновик'))) return '';
      if (answer.includes('Проверка задержки подсказки')) {
        await new Promise(resolve => setTimeout(resolve, 5500));
        return 'Подсказка после задержки';
      }
      return 'Покажи пример';
    },
    todos:()=>todos.snapshot(), changeTodo:op=>{todos.apply(op);return todos.snapshot();},
    chooseTodoVault:()=>todos.vault(root),
    getWorkspace: () => workspace,
    chooseWorkspace: () => {
      if (!workspacePick) return null;
      workspace = workspacePick;
      workspacePick = null;
      return workspace;
    },
    setWorkspace: folder => (workspace = folder),
    chooseFiles:()=>[{name:'fixture.txt',type:'text',text:'Synthetic document'}],
    clipboardImage:()=>({mimeType:'image/png',data:'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/LJkAAAAASUVORK5CYII='}),
    activate: async (id) => {
      if (failActivation === id) { failActivation=undefined; await new Promise(r=>setTimeout(r,600)); throw Error('TEST_LATE_FOREIGN_ERROR'); }
      return adapter.activate(id);
    },
    runningAgents: () => adapter.running(),
    listSessions: (options = {}) => {
      audit.lists++;
      return listSessionSummaries(sessions, { days: options.days === 0 ? Infinity : options.days || 3 });
    },
    deleteSession: id=>adapter.deleteSession(id),
    searchSessions: (q,project) => searchSessionText(sessions,q,{project}),
    getSkin: () => process.env.PI_UI_PRESENTATION === '1' ? 'quiet' : '',
    setSkin: () => {},
    getModelScope: () => [...modelScope],
    saveSettings: ({patch}) => { modelScope = [...patch.enabledModels]; return {}; },
    getTrust: () => ({ trusted:null, path:root }),
    openSettingsFolder: () => '',
    getSettings: () => ({
      settings: {},
      schema: [],
      revision: "fixture",
      projectSettings: {},
      authProviders: [],
      mcpServers: [],
    }),
    request: (command, id) => {
      if (command.type === 'fixture_pick_workspace') { workspacePick = newProject; return {}; }
      if (command.type === 'fixture_fail_activate') { failActivation=command.target; return {}; }
      if (command.type === 'fixture_audit') return audit;
      if(command.type==='fixture_old_tail'){oldTail=command.enabled;return true;}
      if(command.type==='fixture_pet_throw')return (async()=>{
        const w=BrowserWindow.getAllWindows().find(w=>w.getTitle()==='Питомец · Egorov Chat');if(!w)throw Error('No fixture pet');const d=w.webContents.debugger;d.attach('1.3');
        try{const {x,y}=await w.webContents.executeJavaScript(`(()=>{const b=document.querySelector('${command.body?'.pi-pet-dock':'.ping-tail-grip'}').getBoundingClientRect();return {x:b.x+b.width*.5,y:b.y+b.height*.5};})()`);
          const send=(type,x,y)=>d.sendCommand('Input.dispatchMouseEvent',{type,x,y,button:'left',buttons:type==='mouseReleased'?0:1,clickCount:1});await send('mouseMoved',x,y);
          const start=w.getBounds();fixtureCursor={x:start.x+x,y:start.y+y};await send('mousePressed',x,y);await w.webContents.executeJavaScript('0');
          fixtureCursor.x+=24;fixtureCursor.y+=18;await send('mouseMoved',x+24,y+18);
          let end;for(let i=0;i<30;i++){end=w.getBounds();if(end.x!==start.x||end.y!==start.y)break;await new Promise(r=>setTimeout(r,10));}
          await send('mouseReleased',x+24+start.x-end.x,y+18+start.y-end.y);return {dx:end.x-start.x,dy:end.y-start.y};
        }finally{d.detach();}})();
      if(command.type==='fixture_release_ping'){if(!releasePingChunk)return false;releasePingChunk({});releasePingChunk=null;return true;}
      if(command.type==='fixture_visible_windows')return BrowserWindow.getAllWindows().filter(w=>w.isVisible()).length;
      if (command.type === 'fixture_pet_windows') return BrowserWindow.getAllWindows().filter(win=>win!==window).length;
      if (process.env.PI_UI_FIXTURE_PASTE === '1' && command.type === 'fixture_paste') {
        for (const type of ['keyDown', 'keyUp']) window.webContents.sendInputEvent({ type, keyCode: 'V', modifiers: [command.modifier] });
        return {};
      }
      if (command.type === 'fixture_emit') { instances.get(id).emit(command.record); return {}; }
      if (command.type === 'fixture_consume_queue') return instances.get(id).request(command);
      if (command.type === 'fixture_final_text') { instances.get(id).replaceFinal(command.text); return {}; }
      if (command.type === 'fixture_display') { instances.get(id).appendDisplay(command.text, command.durationMs); return {}; }
      if (command.type === "fixture_finish") {
        instances.get(id).finish();
        return {};
      }
      if (command.type === "fixture_counts")
        return Object.fromEntries(
          [...instances].map(([id, l]) => [id, l.prompts]),
        );
      return adapter.command(command, id);
    },
  };
  ipcMain.handle("preview", (_event, name, ...args) => {
    if (!Object.hasOwn(mock, name)) throw Error("Unsupported fixture command");
    return mock[name](...args);
  });
  window = new BrowserWindow({
    width: 1180,
    height: 820,
    show: false,
    webPreferences: {
      backgroundThrottling: false,
      preload: path.join(__dirname, "ui-preview-preload.cjs"),
      contextIsolation: true,
      nodeIntegration: false,
    },
  });
  require('../src/pet-window').installPetWindow(window,path.join(root,'pet-position.json'),undefined,{headless:true,cursorPoint:()=>({...fixtureCursor}),capture:fixtureCapture});
  if (process.env.PI_UI_FIXTURE_PASTE === '1') {
    const contents = window.webContents;
    // Don't modify the user's system clipboard during a test.
    installPasteShortcut({ on: contents.on.bind(contents), paste: () => void contents.insertText('Текст из буфера\nВторая строка\nТретья строка') }, 'darwin');
  }
  fs.writeFileSync(
    "/tmp/egorov-automation-ui-instance.json",
    JSON.stringify({ pid: process.pid, root, port }),
  );
  if(process.env.PI_TEST_COLD_PING==='1'){let once=true;window.webContents.session.webRequest.onBeforeRequest({urls:[`http://127.0.0.1:${port}/assets/Ping3D-*.js`]},(_details,cb)=>{if(once){once=false;releasePingChunk=cb;}else cb({});});}
  await window.loadURL(`http://127.0.0.1:${port}/c/${ids[0]}`);
});
app.on("before-quit", () => {
  jobs.close();
  adapter?.close();
});
app.on("window-all-closed", () => app.quit());
