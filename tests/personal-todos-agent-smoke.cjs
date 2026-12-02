// End-to-end Pi tool calls against an offline, deterministic provider. No user profile or API key.
const fs=require('node:fs'),path=require('node:path'),os=require('node:os'),http=require('node:http');
const {spawn}=require('node:child_process');const assert=require('node:assert/strict');
const {serveTodos}=require('../src/todo-rpc'),{PersonalTodos,day}=require('../src/personal-todos');
(async()=>{const dir=fs.mkdtempSync(path.join(os.tmpdir(),'pi-todo-agent-'));const store=new PersonalTodos(path.join(dir,'data'));const socket=await serveTodos(store);
  let calls=0,seen=[];
  const server=http.createServer((req,res)=>{let body='';req.on('data',s=>body+=s);req.on('end',()=>{try{
    const payload=JSON.parse(body);seen=payload.tools?.map(t=>t.function?.name)||seen;
    const n=calls++, name=n===0?'egorov_todo_create':'egorov_todo_search',args=n===0?{title:'Тест интеграции',due:'tomorrow',steps:['Открыть панель'],numbered:true}:{query:'Тест интеграции'};
    const event=(delta,finish_reason=null)=>'data: '+JSON.stringify({id:'chatcmpl-test',object:'chat.completion.chunk',created:1720000000,model:'local-test',choices:[{index:0,delta,finish_reason}]})+'\n\n';
    res.writeHead(200,{'Content-Type':'text/event-stream'});res.write(event({role:'assistant'}));
    if(n<2){res.write(event({tool_calls:[{index:0,id:'call_'+n,type:'function',function:{name,arguments:JSON.stringify(args)}}]}));res.write(event({},'tool_calls'));}else{res.write(event({content:'OK'}));res.write(event({},'stop'));}res.end('data: [DONE]\n\n');
  }catch(e){res.writeHead(500);res.end(e.message);}});});
  let child;try{
    await new Promise(r=>server.listen(0,'127.0.0.1',r));const agent=path.join(dir,'agent');fs.mkdirSync(agent);
    fs.writeFileSync(path.join(agent,'models.json'),JSON.stringify({providers:{'todo-test':{baseUrl:`http://127.0.0.1:${server.address().port}/v1`,api:'openai-completions',apiKey:'fixture',models:[{id:'local-test',name:'Local fixture',reasoning:false,input:['text'],contextWindow:32000,maxTokens:1000}]}}}));
    // A desktop launcher may force the user's profile. Require the actual CLI entry point.
    if(!process.env.TEST_PI)throw new Error('Set TEST_PI to the Pi CLI executable (not a profile launcher)');
    child=spawn(process.env.TEST_PI,['-p','--mode','json','--provider','todo-test','--model','local-test','--no-extensions','--no-mcp','--no-skills','--no-approve','--no-context-files','--tools','egorov_todo_create,egorov_todo_search','-e',path.resolve(__dirname,'../extensions/personal-todos.ts'),'Create and find a synthetic personal task.'],{cwd:dir,env:{PATH:process.env.PATH,HOME:dir,PI_CODING_AGENT_DIR:agent,EGOROV_TODO_SOCKET:socket.address},stdio:['ignore','pipe','pipe']});
    let out='',err='';child.stdout.on('data',s=>out+=s);child.stderr.on('data',s=>err+=s);const timer=setTimeout(()=>child.kill('SIGKILL'),30000);
    let code;try{code=await new Promise((r,j)=>{child.on('error',j);child.on('exit',r);});}finally{clearTimeout(timer);}
    assert.equal(code,0,err.slice(-1500)+' '+out.slice(-800));assert(seen.includes('egorov_todo_create')&&seen.includes('egorov_todo_search'),String(seen));
    const [task]=store.state.tasks;assert.equal(task?.title,'Тест интеграции');assert.equal(task.due,day(1));assert(task.sessionId);assert(task.numbered);assert.equal(calls,3);assert(out.includes('tool_execution_end')&&out.includes(task.id));console.log('OK: real Pi → create + search → desktop store, with real session ID (local provider fixture)');
  }finally{child?.kill();server.closeAllConnections();server.close();socket.close();fs.rmSync(dir,{recursive:true,force:true});}
})().catch(e=>{console.error(e);process.exitCode=1;});
