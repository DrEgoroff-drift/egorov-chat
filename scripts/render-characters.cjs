// From root: node_modules/.bin/electron scripts/render-characters.cjs
// Contact sheets, production posters and (optionally) 104×80 preview frames.
// PI_CHARACTER_CHECK_FRAMES=1 samples tricks at chat and desktop sizes and checks the alpha bounds.
const {app,BrowserWindow}=require('electron'),fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const root=path.join(__dirname,'..'),dir=fs.mkdtempSync(path.join(os.tmpdir(),'chars-'));app.setPath('userData',dir);app.dock?.hide();
app.whenReady().then(async()=>{
 const out=path.join(root,'ui/src/characters/previews'), assets=path.join(root,'ui/public/assets/mascots');fs.mkdirSync(out,{recursive:true});
 if(process.env.PI_CHARACTER_SMALL_PREVIEW)fs.mkdirSync(process.env.PI_CHARACTER_SMALL_PREVIEW,{recursive:true});
 const {outputFiles}=require('../ui/node_modules/esbuild').buildSync({stdin:{resolveDir:__dirname,contents:`
 import * as T from '../ui/node_modules/three/build/three.module.js';
 import {pingScene} from '../ui/src/pingScene.js';
 import {makeKitsune,poseKitsune,setKitsuneDetail} from '../ui/src/characters/kitsune.js';
 import {makeOwl,poseOwl,setOwlDetail} from '../ui/src/characters/owl.js';
 import {makeHedgehog,poseHedgehog,setHedgehogDetail} from '../ui/src/characters/hedgehog.js';
 import {characters,triangles} from '../ui/src/characters/index.js';
 import {petCharacters} from '../ui/src/petCharacters.js';
 import {petPatrol,patrolPose} from '../src/pet-patrol.mjs';
 try{
 const chars=[
  {name:'kitsune',make:makeKitsune,pose:poseKitsune,detail:setKitsuneDetail,states:[['idle',{phase:'idle'}],['work',{phase:'work'}],['input',{phase:'input'}],['blocked',{phase:'blocked'}],['fan',{trick:'fan',elapsed:1.4}],['jump',{trick:'jump',elapsed:0.7}],['fire',{trick:'fire',elapsed:1.5}],['curl',{trick:'curl',elapsed:1.2}]]},
  {name:'owl',make:makeOwl,pose:poseOwl,detail:setOwlDetail,states:[['idle',{phase:'idle'}],['work',{phase:'work'}],['input',{phase:'input'}],['blocked',{phase:'blocked'}],['look',{trick:'look',elapsed:.64}],['flap',{trick:'flap',elapsed:1.17}],['puff',{trick:'puff',elapsed:0.82}],['stretch',{trick:'stretch',elapsed:1.4}]]},
  {name:'hedgehog',make:makeHedgehog,pose:poseHedgehog,detail:setHedgehogDetail,states:[['idle',{phase:'idle'}],['work',{phase:'work'}],['input',{phase:'input'}],['blocked',{phase:'blocked'}],['roll',{trick:'roll',elapsed:.84}],['quiver',{trick:'quiver',elapsed:0.9}],['peek',{trick:'peek',elapsed:1.14}],['bounce',{trick:'bounce',elapsed:0.8}]]},
  {name:'mermaid',...characters.mermaid,detail:characters.mermaid.setDetail,states:[['idle',{phase:'idle'}],['work',{phase:'work'}],['input',{phase:'input'}],['ready',{phase:'ready',elapsed:.56}],['swim',{trick:'swim',elapsed:1.5}],['dive',{trick:'dive',elapsed:1.15}],['hair',{trick:'hair',elapsed:1.05}],['wave',{trick:'wave',elapsed:1.24}]]},
 ];
 const W=256,H=192,COLS=4,ROWS=2,info={},clip=[];
 function checkFrames({c,gpu,scene,camera,resize,rig,w,h}){
   resize(w,h);const gl=gpu.getContext(),bytes=new Uint8Array(w*h*4),states=[];
   for(const phase of ['idle','work','input','blocked','ready','feed'])for(const elapsed of [0,.3,.6,1.14,2.24,3.1,4.8])states.push({phase,elapsed});
   states.push({dragging:true,elapsed:.5},{still:true,elapsed:0},{calm:true,elapsed:2});
   for(const x of [6,898]){
      const course=petPatrol(c.name,{x,y:700},{x:6,y:6,width:988,height:788},96,72);
      for(let i=0;i<=48;i++)states.push({phase:'patrol',elapsed:i*course.period/48,motion:patrolPose(course,i/48)});
   }
   for(const [trick,[,ms]] of Object.entries(petCharacters[c.name].moves))for(let i=0;i<=12;i++)states.push({trick,elapsed:ms/1000*i/12});
   for(const state of states){
     c.pose(rig,.8+state.elapsed,{heading:'right',...state});gpu.render(scene,camera);
     gl.readPixels(0,0,w,h,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
     let l=w,r=w,b=h,top=h,area=0;
     for(let y=0;y<h;y++)for(let x=0;x<w;x++)if(bytes[(y*w+x)*4+3]>127){l=Math.min(l,x);r=Math.min(r,w-1-x);b=Math.min(b,y);top=Math.min(top,h-1-y);area++;}
     if(Math.min(l,r,b,top)===0||area<w*h*.025)clip.push({name:c.name,w,phase:state.trick||state.phase||'idle',t:state.elapsed.toFixed(2),l,r,b,top,area});
   }
   return states.length;
 }
 for(const c of chars){
  const desk=document.createElement('canvas');desk.width=W*COLS;desk.height=H*ROWS;
  const ctx=desk.getContext('2d');const g=ctx.createLinearGradient(0,0,0,desk.height);g.addColorStop(0,'#16242c');g.addColorStop(1,'#0b141a');ctx.fillStyle=g;ctx.fillRect(0,0,desk.width,desk.height);
  c.states.forEach(([label,state],i)=>{
   const canvas=document.createElement('canvas'),gpu=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true});
   const {scene,camera,resize}=pingScene(gpu,true,{includePing:false,zoom:characters[c.name].zoom});
   const rig=c.make({detailed:true});scene.add(rig.root);c.detail(rig,true);
   resize(W,H);c.pose(rig,2.4,{phase:'idle',heading:'right',...state});gpu.render(scene,camera);
   const x=(i%COLS)*W,y=Math.floor(i/COLS)*H;ctx.drawImage(canvas,x,y);
   ctx.fillStyle='#8fe0d6';ctx.font='15px -apple-system,sans-serif';ctx.fillText(label,x+12,y+22);
   if(i===0)info[c.name]={triangles:triangles(rig.root),meshes:(()=>{let n=0;rig.root.traverse(o=>{if(o.isMesh)n++});return n})()};
   gpu.dispose();gpu.forceContextLoss();
  });
  window['sheet_'+c.name]=desk.toDataURL();
  const canvas=document.createElement('canvas'),gpu=new T.WebGLRenderer({canvas,alpha:true,antialias:true,preserveDrawingBuffer:true});
  const {scene,camera,resize}=pingScene(gpu,true,{includePing:false,zoom:characters[c.name].zoom});
  const rig=c.make({detailed:true});scene.add(rig.root);
  resize(512,384);c.pose(rig,.82,{phase:'idle',heading:'right'});gpu.render(scene,camera);
  window['poster_'+c.name]=canvas.toDataURL();
  if(${process.env.PI_CHARACTER_CHECK_FRAMES==='1'})info[c.name].frames=checkFrames({c,gpu,scene,camera,resize,rig,w:256,h:192});
  scene.remove(rig.root);const small=c.make({detailed:false});scene.add(small.root);
  info[c.name].miniTriangles=triangles(small.root);resize(104,80);c.pose(small,.82,{phase:'idle',heading:'right'});gpu.render(scene,camera);
  window['small_'+c.name]=canvas.toDataURL();
  if(!info[c.name].miniTriangles)throw Error('Empty geometry: '+c.name);
  if(${process.env.PI_CHARACTER_CHECK_FRAMES==='1'})info[c.name].frames+=checkFrames({c,gpu,scene,camera,resize,rig:small,w:56,h:42});
  gpu.dispose();gpu.forceContextLoss();
 }
 const byMove=Object.groupBy(clip,f=>f.name+'/'+f.w+'/'+f.phase);
 window.clipping=Object.fromEntries(Object.entries(byMove).map(([k,frames])=>[k,frames[0]]));
 window.info=JSON.stringify(info);
 }catch(e){window.__err=(e&&e.stack)||String(e)}
 `},bundle:true,write:false});
 const win=new BrowserWindow({show:false});await win.loadURL('about:blank');await win.webContents.executeJavaScript(outputFiles[0].text);const err=await win.webContents.executeJavaScript('window.__err||""');if(err)throw Error(err);
 for(const name of ['kitsune','owl','hedgehog','mermaid'])for(const [kind,file] of [['sheet',path.join(out,name+'.png')],['poster',name==='mermaid'?path.join(root,'ui/src/mermaid-poster.png'):path.join(assets,name+'-poster.png')],['small',path.join(dir,name+'-small.png')]]){const data=await win.webContents.executeJavaScript(`window.${kind}_${name}`);const png=Buffer.from(data.split(',')[1],'base64');if(png.length<600)throw Error('Empty render: '+name+' '+kind);if(kind!=='small')fs.writeFileSync(file,png);else if(process.env.PI_CHARACTER_SMALL_PREVIEW)fs.writeFileSync(path.join(process.env.PI_CHARACTER_SMALL_PREVIEW,name+'.png'),png);}
 console.log(await win.webContents.executeJavaScript('window.info'));
 const clipping=await win.webContents.executeJavaScript('window.clipping');
 if(Object.keys(clipping).length)throw Error('Clipped or undersized pet frames: '+JSON.stringify(clipping));
 app.quit();
}).catch(err=>{console.error(err);app.exit(1);});app.on('quit',()=>fs.rmSync(dir,{recursive:true,force:true}));
