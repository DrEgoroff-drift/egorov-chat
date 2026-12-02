"""Opt-in one corporate gateway turn using only generated pixels. Run against the installed pilot sidecar, never the live server."""
import base64, json, os, pathlib, struct, subprocess, tempfile, urllib.request, urllib.parse, uuid,zlib
if os.environ.get('EGOROV_ONE_IMAGE_CHECK')!='1':raise SystemExit('Opt in to one real model request with EGOROV_ONE_IMAGE_CHECK=1')
home=pathlib.Path.home();res=home/'Desktop/Egorov chat 1.0.app/Contents/Resources';rt=home/'Library/Application Support/Egorov Tauri Pilot/runtime'/(res/'pi-runtime/runtime-id').read_text().strip();agent=home/'.pi/agent'
def chunk(name,data):return struct.pack('!I',len(data))+name+data+struct.pack('!I',zlib.crc32(name+data))
png=b'\x89PNG\r\n\x1a\n'+chunk(b'IHDR',struct.pack('!IIBBBBB',96,96,8,2,0,0,0))+chunk(b'IDAT',zlib.compress((b'\0'+bytes([4,200,30])*96)*96))+chunk(b'IEND',b'')
with tempfile.TemporaryDirectory(prefix='egorov-one-turn-') as tmp:
 env={'HOME':tmp,'PATH':'/usr/bin:/bin','PI_CODING_AGENT_DIR':str(agent),'PI_CODING_AGENT_SESSION_DIR':str(pathlib.Path(tmp)/'sessions'),'LANG':'en_US.UTF-8','TSUNAMI_UPDATE_CHECK':'off'}
 if os.environ.get('EGOROV_HOME_RELAY')=='1':
  relay='http://127.0.0.1:7891'; env.update(HTTP_PROXY=relay,HTTPS_PROXY=relay,http_proxy=relay,https_proxy=relay,NO_PROXY='localhost,127.0.0.1,::1',no_proxy='localhost,127.0.0.1,::1',NODE_USE_ENV_PROXY='1')
 p=subprocess.Popen([rt/'bin/node',res/'chat-sidecar.cjs',rt,tmp,res/'ui'],cwd=tmp,env=env,stdin=subprocess.PIPE,stdout=subprocess.PIPE,text=True)
 try:
  hello=json.loads(p.stdout.readline());base='http://127.0.0.1:'+str(hello['port']);h={'content-type':'application/json','X-Egorov-Shell':hello['token']}
  def req(route,obj=None):return urllib.request.urlopen(urllib.request.Request(base+route,headers=h,data=None if obj is None else json.dumps(obj).encode()),timeout=75)
  state=json.load(req('/api/shell/rpc',{'op':'request','id':'new','command':{'type':'get_state'}}));model=state.get('model',{});host=urllib.parse.urlparse(model.get('baseUrl','')).hostname;assert host==os.environ.get('PI_GATEWAY_HOST','gateway.example.invalid'),f'No request: unexpected gateway {host!r}';assert 'image' in model.get('input',[]),'No request: selected model is not multimodal';rid=str(uuid.uuid4());prompt='Name the dominant color in the attached square. Answer with one English color word only.';frames=[]
  with req('/api/agents/chat',{'conversationId':'new','text':prompt,'piDeliveryId':rid,'initialResponse':{'messageId':rid},'piAttachments':[{'name':'fixture.png','type':'image','mimeType':'image/png','data':base64.b64encode(png).decode()}]}) as stream:
   for line in stream:
    if line.startswith(b'data: '):frames.append(json.loads(line[6:]))
  final=next((r for r in frames if r.get('final')),{});assert final.get('terminalStatus')=='complete',('not complete',final.get('terminalStatus'));sid=final['conversation']['conversationId'];history=json.load(req('/api/pi/history?conversationId='+urllib.parse.quote(sid)));entries=[json.loads(l) for f in (pathlib.Path(tmp)/'sessions').rglob('*.jsonl') for l in f.read_text().splitlines()];msgs=[e['message'] for e in entries if e.get('type')=='message'];assert any(b.get('type')=='image' and b.get('mimeType')=='image/png' for m in msgs if m['role']=='user' for b in m['content']);answers=[b.get('text','').lower().strip(' .!\n') for m in msgs if m['role']=='assistant' for b in m['content'] if b.get('type')=='text'];assert any(x in ('green','зелёный','зеленый') for x in answers),('image present but color not verified',len(answers),[m.get('stopReason') for m in msgs if m['role']=='assistant']);assert history.get('messages');print('OK: installed pilot adapter + bundled Pi →',host,model.get('id'),'; synthetic image identified as green, canonical history saved. No live chat targeted.')
 finally:
  p.stdin.close();p.wait(timeout=10)
