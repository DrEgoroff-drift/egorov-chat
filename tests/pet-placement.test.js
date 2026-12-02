const test=require('node:test');
const assert=require('node:assert/strict');
const {placePetPanel}=require('../src/pet-placement.mjs');
function assertFits(p,anchor,area){
 assert(p.x>=area.x&&p.y>=area.y&&p.x+p.width<=area.x+area.width&&p.y+p.height<=area.y+area.height);
 assert(p.x+p.width<=anchor.x||p.x>=anchor.x+anchor.width||p.y+p.height<=anchor.y||p.y>=anchor.y+anchor.height);
}
test('pet panel fits every edge of a secondary display without moving the pet',()=>{
 const area={x:-900,y:25,width:900,height:600};
 for(const x of [-900,-450,-104])for(const y of [25,280,545]){
  const anchor=Object.freeze({x,y,width:104,height:80});assertFits(placePetPanel(anchor,area),anchor,area);
 }
 assert.equal(placePetPanel({x:-108,y:541,width:104,height:80},area).side,'left');
});
test('panel uses the vertical gap or shrinks if no full-sized placement fits',()=>{
 const area={x:0,y:0,width:340,height:500};
 const anchor={x:124,y:370,width:96,height:72};
 assert.equal(placePetPanel(anchor,area).side,'above');assertFits(placePetPanel(anchor,area),anchor,area);
 const tiny={x:0,y:0,width:240,height:160},middle={x:68,y:44,width:104,height:80};
 assertFits(placePetPanel(middle,tiny),middle,tiny);
});
