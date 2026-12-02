const test=require('node:test'),assert=require('node:assert/strict');
test('attachment budget protects saved files, handles removals and frees space',async()=>{
  const {planDraftFiles}=await import('../ui/src/draftFiles.js');
  const old={name:'a',text:'x'},extra={name:'b',data:'a'.repeat(400)};
  const saved=new Map([['a',[old]]]);
  const over=planDraftFiles(new Map([['b',[extra]],['a',[old]]]),saved,320);
  assert.equal(over.omitted,true);assert.equal(over.changes.size,0);
  const fit=planDraftFiles(new Map([['b',[extra]]]),over.next,1000);
  assert.equal(fit.omitted,false);assert.deepEqual([...fit.changes],[['a',[]],['b',[extra]]]);
});
