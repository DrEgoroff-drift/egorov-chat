const test=require('node:test'),assert=require('node:assert/strict');
const {makeCourse,sampleCourse}=require('../src/ping-course.mjs');
test('the dolphin swims away from either screen edge, turns with its velocity and returns to its anchor',()=>{
 for(const area of [{x:6,y:6,width:720,height:520},{x:-1600,y:25,width:1600,height:875}])for(const [w,h] of [[96,72],[64,50]])for(const [fx,fy] of [[0,0],[.5,.5],[1,1],[0,1],[1,0]]){
  const home={x:area.x+fx*(area.width-w),y:area.y+fy*(area.height-h)},course=makeCourse(home,area,w,h);let previous=sampleCourse(course,0);
  for(let i=1;i<=120;i++){const q=sampleCourse(course,i/120),x=home.x+q.x,y=home.y+q.y;assert(x>=area.x&&x+w<=area.x+area.width&&y>=area.y&&y+h<=area.y+area.height);if(i!==60&&i!==120)assert.equal(Math.sign(q.x-previous.x),q.heading);previous=q;}
  assert(Math.abs(sampleCourse(course,.5).x)>80);assert.equal(Math.abs(previous.x)+Math.abs(previous.y),0);
  assert.notEqual(sampleCourse(course,.25).y,sampleCourse(course,.75).y);
 }
});
test('autonomous tricks exhaust every move once, without repeating at a bag boundary',async()=>{
 const {nextMove,moves}=await import('../ui/src/pingMoves.js');const bag=[];let last='';for(let i=0;i<3;i++){const picks=new Set();for(let j=0;j<Object.keys(moves).length;j++){const move=nextMove(bag,last,()=>.3);assert.notEqual(move,last);picks.add(move);last=move;}assert.deepEqual(picks,new Set(Object.keys(moves)));}
});
