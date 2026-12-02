const test=require('node:test'),assert=require('node:assert/strict');
const {petSignals}=require('../src/pet-signals');
test('pet input is scoped to the original session and request, never approves a notification',()=>{
 const s=petSignals(),writes=[];const req=(id,method,extra={})=>({type:'extension_ui_request',id,method,...extra});
 s.observe('a',req('n','notify'),()=>true);assert.deepEqual(s.snapshot().needsInput,[]);
 s.observe('a',req('x','confirm'),r=>writes.push(r));s.observe('a',req('y','select',{options:['one']}),r=>writes.push(r));
 s.observe('b',req('z','input'),()=>false);assert.throws(()=>s.answer('a',{requestId:'z',value:'foreign'}));assert.equal(writes.length,0);
 assert(s.answer('a',{requestId:'x',confirmed:false}));assert.equal(writes[0].confirmed,false);assert.equal(s.detail('a').id,'y');assert.throws(()=>s.answer('a',{requestId:'y',value:'other'}));s.answer('a',{requestId:'y',cancelled:true});assert.equal(s.detail('a'),null);
 assert.throws(()=>s.answer('b',{requestId:'z',value:'abc'}));assert.equal(s.detail('b').id,'z');s.finish('b',true,false);assert.deepEqual(s.snapshot().needsInput,[]);assert.equal(s.snapshot().blocked[0].sessionId,'b');s.start('b');s.finish('b',true,true);assert.deepEqual(s.snapshot().blocked,[]);
});
