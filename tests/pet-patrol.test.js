const test = require('node:test');
const assert = require('node:assert/strict');
const { readFile } = require('node:fs/promises');

const ids=['kitsune','owl','hedgehog','mermaid'];
test('pet routes turn before heading back and fit inside the viewport',async()=>{
  const {petPatrol,patrolPose}=await import('../src/pet-patrol.mjs');
  const area={x:6,y:6,width:900-12,height:600-12};
  for(const id of ids)for(const home of [{x:6,y:6},{x:798,y:522}]){
    const c=petPatrol(id,home,area,96,72);
    const start=patrolPose(c,0),end=patrolPose(c,1);
    for(const k of ['x','y','yaw','effort'])assert(Math.abs(start[k])<1e-9&&Math.abs(end[k])<1e-9,`${id} ${k}`);
    const out=patrolPose(c,.3),back=patrolPose(c,.7);
    assert(out.yaw*c.dir>0&&back.yaw*c.dir<0&&out.effort>.5&&back.effort>.5&&back.step>out.step,id);
    for(let i=0;i<=100;i++){
      const p=patrolPose(c,i/100);
      assert(home.x+p.x>=area.x-1e-6&&home.x+p.x+96<=area.x+area.width+1e-6,id);
      assert(home.y+p.y>=area.y-1e-6&&home.y+p.y+72<=area.y+area.height+1e-6,id);
      if(id==='kitsune'||id==='hedgehog')assert(p.y===0,id);
    }
  }
});

test('frame clock does not accrue time while hidden and Retina budget caps oversized canvases',async()=>{
  const {makePetClock,petPixelRatio}=await import('../src/pet-frame.mjs');
  const c=makePetClock();assert.equal(c.sample(0,30),0);assert.equal(c.sample(16,30),null);
  assert.equal(c.sample(34,30),.034);c.pause();assert.equal(c.sample(60000,60),.034);
  assert(Math.abs(c.sample(60017,60)-.051)<1e-12);
  assert.equal(petPixelRatio(96,72,2),1.75);
  const d=petPixelRatio(256,192,2);assert(d<1.3&&d*d*256*192<=82000.01);
});

test('the lightweight mascot widgets animate and respect reduced motion',async()=>{
  for(const id of ids){
    const svg=await readFile(new URL(`../ui/public/assets/mascots/${id}-widget.svg`,require('node:url').pathToFileURL(__filename)),'utf8');
    assert.match(svg,/@keyframes/);assert.match(svg,/prefers-reduced-motion:\s*reduce/);assert.doesNotMatch(svg,/<filter\b/);
  }
});
