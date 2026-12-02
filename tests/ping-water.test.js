const test=require('node:test'),assert=require('node:assert/strict');
const opts={phase:'idle',trick:'',heading:'right',dragging:false,still:false,calm:false,elapsed:0};
test('breath is attached to the moving head, no underwater geometry even during impacts',async()=>{
 const {makePing,posePing}=await import('../ui/src/pingMesh.js');const p=makePing();posePing(p,0,opts);assert(!('wake' in p.water)&&!p.water.spray.visible&&!p.water.hoop.visible);posePing(p,3,opts);assert(p.water.spray.visible);assert(p.water.spray.parent.parent===p.body&&p.water.spray.parent.position.y>.6);
 for(const trick of ['swim','surf','dive','jump','tailwalk']){posePing(p,1.4,{...opts,trick,elapsed:1.4});assert.deepEqual(p.root.children,[p.body]);assert(!('rings' in p.water));}
 for(const extra of [{still:true},{dragging:true}]){posePing(p,1,{...opts,...extra,trick:'surf'});assert(!p.water.spray.visible&&!p.water.hoop.visible);}
});
test('large mesh is denser, tail morph runs without rewriting the position buffer',async()=>{
 const {makePing,setPingDetail,posePing}=await import('../ui/src/pingMesh.js');const p=makePing(),count=p.coat.geometry.index.count;setPingDetail(p,true);const g=p.coat.geometry;assert(g.index.count>count*3);const version=g.attributes.position.version;posePing(p,.2,{...opts,trick:'race'});assert(p.coat.morphTargetInfluences[0]!==0);assert.equal(g.attributes.position.version,version);setPingDetail(p,false);assert.equal(p.coat.geometry.index.count,count);
});
