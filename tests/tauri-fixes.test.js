const { GATEWAY } = require('../src/gateway');
const test=require('node:test'),assert=require('node:assert/strict'), fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path');
const {connectBundledGateway}=require('../src/pi-setup');
test('existing corporate OAuth with a trailing slash can rotate; another OAuth cannot',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'pi-rotate-'));t.after(()=>fs.rm(dir,{recursive:true,force:true}));const file=path.join(dir,'auth.json');
  const entry=baseUrl=>({type:'oauth',refresh:JSON.stringify({baseUrl}),access:'synthetic-original',expires:Date.now()+20000});
  const unrelated={type:'api_key',key:'synthetic-preserved'};const args={agentDir:dir,env:{},apiKey:'synthetic-replacement',fetcher:async url=>Response.json(url.includes('/v1/models')?{data:[{id:'local-fixture'}]}:{key:'fixture-account'})};
  for(const [url,ok] of [[GATEWAY + '/',true],[GATEWAY + '/other',false],['https://gateway.example.invalid.other/',false]]){
    const initial={cliproxyapi:entry(url),unrelated};await fs.writeFile(file,JSON.stringify(initial));if(ok){await connectBundledGateway(args);const next=JSON.parse(await fs.readFile(file));assert.equal(next.cliproxyapi.access,args.apiKey);assert.deepEqual(next.unrelated,unrelated);}else{await assert.rejects(connectBundledGateway(args),/уже настроен/);assert.deepEqual(JSON.parse(await fs.readFile(file)),initial);}
  }
});
test('ordinary (not Git) Fleet serializes child work using one owner workflow, never interpolates user text or runs children on preview',async()=>{
 const {cleanFleetTasks,fleetLaunchParams}=await import('../src/fleet-launch.mjs');const rows=[{agent:'scout',task:'First; arbitrary "data"'}, {agent:'worker',task:'Second',model:'p/model'}];
 assert.deepEqual(fleetLaunchParams([rows[0]]),{...rows[0],worktree:false});const spec=fleetLaunchParams(rows);assert.equal(spec.worktree,false);assert.equal(spec.script.includes(rows[0].task),false);
 let running=0;const trace=[];const runner=new (Object.getPrototypeOf(async()=>{}).constructor)('runs','args',spec.script);const output=await runner({run:async(key,params)=>{assert.equal(++running,1);assert.equal(params.worktree,false);trace.push([key,params.agent,params.task]);await new Promise(r=>setImmediate(r));running--;return{ok:true,output:key};}},spec.args);assert.deepEqual(output,['step-1','step-2']);assert.deepEqual(trace.map(x=>x[1]),['scout','worker']);assert.equal(trace[0][2],rows[0].task);
 let failedCalls=0;await assert.rejects(runner({run:async()=>{failedCalls++;return{ok:false,error:'fixture failure'};}},spec.args),/fixture failure/);assert.equal(failedCalls,1);
 for(const bad of [[],[{agent:'x',task:' '}],[{agent:'x',task:'test',model:'no-id'}],[{agent:'?',task:'test'}],Array(5).fill(rows[0])])assert.throws(()=>cleanFleetTasks(bad));
});
