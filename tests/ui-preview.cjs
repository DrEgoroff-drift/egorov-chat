// Isolated UI fixture. Never spawns Pi or reads real sessions/settings/credentials.
// After npm run build: ./node_modules/.bin/electron tests/ui-preview.cjs --remote-debugging-port=9340
const { app, BrowserWindow, ipcMain } = require('electron');
const fs = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { createChatAdapter } = require('../src/chat-adapter');
const { listSessionSummaries } = require('../src/session-catalog');
const { readSession } = require('../src/session-transcript');
const schema = require('../src/pi-settings-schema.json');
const root = require('node:fs').mkdtempSync(path.join(os.tmpdir(), 'egorov-ui-fixture-'));
app.setPath('userData', path.join(root, 'profile'));
app.setPath('sessionData', path.join(root, 'session'));
const sessions = path.join(root, 'sessions');
let adapter;
let window;
const model = { id:'preview-model', name:'Preview model', provider:'fixture', reasoning:true, input:['text','image'] };
let current;
const titles = ['Делаем интерфейс для ПИ', 'Задачки на продукты', 'Еженедельный отчёт', 'Найти пользователя', 'Презентация и дизайн', 'https://jira.example.com/browse/TEST-1736', 'Новый диалог', 'Поиск красивого кейса'];
const ids = titles.map((_,i)=>`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`);
const state = () => ({ sessionId:current, sessionName:titles[ids.indexOf(current)] || 'Новый диалог', model, thinkingLevel:'high', isStreaming:false, autoCompactionEnabled:true, steeringMode:'one-at-a-time', followUpMode:'one-at-a-time', sessionFile:path.join(sessions, `${current}.jsonl`) });
const stream = process.env.PI_PREVIEW_STREAM === '1' ? require('./fixture-stream.cjs').fixtureStream(() => state().sessionFile, record => window?.webContents.send('preview:event', record)) : null;
const mock = {
  getWorkspace:()=>'/preview/Claude Work',
  activate:id=>{ current=id==='new'?ids[0]:id; return state(); },
  runningAgents(){ return typeof adapter?.running==='function' ? adapter.running() : []; },
  listSessions:options=>listSessionSummaries(sessions,{days:options?.days || Infinity}),
  searchSessions:async query=>{
    await new Promise(resolve=>setTimeout(resolve,query==='slow'?800:50));
    if(query==='error') throw new Error('Fixture search error');
    return (await listSessionSummaries(sessions,{days:Infinity})).filter(row=>row.name.toLowerCase().includes(query.toLowerCase()));
  },
  deleteSession:()=>{throw new Error('Удаление запрещено в UI-превью');},
  getSettings:()=>({settings:{},schema,revision:'fixture',agentDir:'/preview/.pi/agent',projectSettings:{},authProviders:[],resourceCounts:{},resources:{},mcpServers:[]}),
  getOverview:()=>({agentDir:'/preview',authProviders:[],resourceCounts:{}}),
  getSkin:()=>'', setSkin:()=>'', getModelScope:()=>[],
  chooseFiles:()=>[{type:'text',name:'preview.md',text:'# UI fixture'}],
  clipboardImage:()=>process.env.PI_PREVIEW_IMAGE ? { mimeType:'image/png', data:require('node:fs').readFileSync(process.env.PI_PREVIEW_IMAGE).toString('base64') } : null,
  request:command=>{
    if(stream && ['fixture_finish','fixture_delta','fixture_tool','fixture_step_start','fixture_step_end','fixture_reject_next','get_entries'].includes(command.type)) return stream.request(command);
    if(command.type==='get_available_models') return {models:[model]};
    if(command.type==='get_available_thinking_levels') return {levels:['off','low','medium','high']};
    if(command.type==='get_commands') return {commands:[]};
    if(command.type==='get_state') return state();
    throw new Error('Команды Pi не запускаются в UI-превью');
  },
};
app.whenReady().then(async()=>{
  await fs.mkdir(sessions,{recursive:true});
  for(let i=0;i<titles.length;i++){
    const timestamp=new Date(Date.now()-(i*65+1)*60000).toISOString();
    const entries=[{type:'session',version:3,id:ids[i],cwd:i===7?'/other/Claude Work':'/preview/Claude Work',timestamp},
      {type:'message',id:'u',parentId:null,timestamp,message:{role:'user',content:'Сделай чат компактнее. Важны читаемый текст и удобное поле ввода.'}},
      {type:'message',id:'a',parentId:'u',timestamp,message:{role:'assistant',content:[{type:'text',text:'Собрал компактный вариант.\n\n### Что изменилось\n- У каждого диалога — свой значок по теме.\n- Название и время больше не спорят за место.\n- Служебные действия не перекрывают переписку.\n\n**Всё остаётся локально.** Это тестовый диалог, реальные данные не используются.'}]}},
      {type:'session_info',id:'name',parentId:'a',timestamp,name:titles[i]}];
    await fs.writeFile(path.join(sessions,`${ids[i]}.jsonl`),entries.map(JSON.stringify).join('\n')+'\n');
  }
  current=ids[0];
  const lanes=new Map();
  const openSession=process.env.PI_PREVIEW_LANES==='1'?(id)=>{
    let lane=lanes.get(id);
    if(lane) return lane;
    const listeners=new Set();
    lane={
      start:async()=>({sessionId:String(id).startsWith('new:')?'00000000-0000-4000-8000-000000000099':id}),
      write(command){
        if(command.type!=='prompt') return true;
        setTimeout(()=>{ for(const fn of listeners) fn({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:`Параллельный ответ ${String(id).slice(-4)}`}}); },40);
        return true;
      },
      request:async()=>({entries:[],leafId:null}),
      subscribe(fn){ listeners.add(fn); return ()=>listeners.delete(fn); },
      stop(){ lanes.delete(id); },
    };
    lanes.set(id,lane);
    return lane;
  }:undefined;
  adapter=createChatAdapter({staticRoot:process.env.PI_UI_PREVIEW_DIST||path.join(__dirname,'../ui/dist'),sessionsRoot:sessions,getWorkspace:mock.getWorkspace,startPi:async()=>state(),writeRpc:command=>stream?.write(command)||false,requestRpc:async command=>{
    if(stream && command.type==='get_entries') return stream.request(command);
    if(command.type==='get_entries'){const s=await readSession(state().sessionFile);return {entries:s.entries,leafId:'name'};}
    return mock.request(command);
  },subscribeRpc:fn=>stream ? stream.subscribe(fn) : ()=>{},openSession});
  const port=await adapter.listen();
  ipcMain.handle('preview',(_event,name,...args)=>{ if(!Object.hasOwn(mock,name))throw new Error('Preview only'); return mock[name](...args); });
  window=new BrowserWindow({width:1180,height:820,show:false,title:'Egorov Chat · UI preview (fixtures)',webPreferences:{backgroundThrottling:false,preload:path.join(__dirname,'ui-preview-preload.cjs'),contextIsolation:true,nodeIntegration:false}});
  window.webContents.setWindowOpenHandler(()=>({action:'deny'}));
  await window.loadURL(`http://127.0.0.1:${port}/c/${ids[0]}`);
});
app.on('window-all-closed',()=>app.quit());
app.on('before-quit',()=>adapter?.close());
