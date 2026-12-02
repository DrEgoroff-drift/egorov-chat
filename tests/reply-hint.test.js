const { GATEWAY } = require('../src/gateway');
const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs/promises');
const os=require('node:os');
const path=require('node:path');
const {replyHint}=require('../src/reply-hint');

test('hint uses only a bounded question and answer; intentional silence differs from a failed request',async t=>{
  const dir=await fs.mkdtemp(path.join(os.tmpdir(),'hint-'));
  t.after(()=>fs.rm(dir,{recursive:true,force:true}));
  for (const k of ['CLIPROXYAPI_BASE_URL','CLIPROXYAPI_API_KEY','CLIPROXYAPI_PROVIDER_ID']) {const old=process.env[k];delete process.env[k];t.after(()=>{if(old===undefined)delete process.env[k];else process.env[k]=old;});}
  const config=baseUrl=>fs.writeFile(path.join(dir,'cliproxyapi.json'),JSON.stringify({baseUrl,apiKey:'fixture'}));
  await config(GATEWAY);
  const turn={provider:'cliproxyapi',model:'fixture-model',question:'q'.repeat(1000),answer:'x'.repeat(3000)};
  const request=async(url,opts)=>{
    assert.equal(url,`${GATEWAY}/v1/chat/completions`);assert.equal(opts.redirect,'error');
    const body=JSON.parse(opts.body);assert.equal(body.model,turn.model);assert.equal(body.messages.length,2);
    assert.deepEqual(JSON.parse(body.messages[1].content),{question:'q'.repeat(800),answer:'x'.repeat(2000)});assert.equal(body.tools,undefined);
    return Response.json({choices:[{message:{content:'«Покажи черновик»'}}]});
  };
  assert.equal(await replyHint(dir,turn,request),'Покажи черновик');
  assert.equal(await replyHint(dir,turn,async()=>new Response(null,{status:429})), '');
  assert.equal(await replyHint(dir,turn,async()=>Response.json({choices:[{message:{content:'a\nb'}}]})), '');
  assert.deepEqual(await replyHint(dir,turn,async()=>Response.json({choices:[{message:{content:'NO_HINT'}}]})), {skip:true});
  await config('https://elsewhere.invalid');let calls=0;
  await replyHint(dir,turn,()=>calls++);await config(GATEWAY);await replyHint(dir,{...turn,provider:'other'},()=>calls++);
  assert.equal(calls,0);
});
