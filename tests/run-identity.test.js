const test=require('node:test');
const assert=require('node:assert/strict');
const {createRunIdentity}=require('../src/run-identity');
const entry=(id,parentId,role='user',content='same')=>({type:'message',id,parentId,message:{role,content}});
test('run identity keeps repeated text and ignores abandoned branches',()=>{
 const old=entry('old',null),abandoned=entry('abandoned','old');
 const identity=createRunIdentity({entries:[old,abandoned]});
 const next=entry('new','old'),answer=entry('answer','new','assistant');
 assert.equal(identity.resolve({entries:[old,abandoned,next,answer],leafId:'answer'}),'new');
 assert.equal(identity.resolve({entries:[old,abandoned,next,answer],leafId:'abandoned'}),null);
 assert.equal(identity.resolve({entries:[old,abandoned,next,answer],leafId:null}),null);
});
test('run boundary survives tool turns, metadata and later follow-up messages',()=>{
 const old=entry('old',null),identity=createRunIdentity({entries:[old]});
 const rows=[old,entry('new','old'),entry('answer','new','assistant'),entry('follow-up','answer')];
 assert.equal(identity.resolve({entries:rows,leafId:'follow-up'}),'new');
 assert.equal(identity.resolve({entries:[...rows,{type:'custom',id:'meta',parentId:'follow-up'}],leafId:'meta'}),'new');
});
test('a run before persistence cannot adopt an earlier identical prompt',()=>{
 const old=entry('old',null),identity=createRunIdentity({entries:[old]});
 assert.equal(identity.resolve({entries:[old],leafId:'old'}),null);
 assert.equal(identity.resolve({entries:[]}),null);
});
test('damaged cyclic entry links cannot hang reconciliation',()=>{
 assert.equal(createRunIdentity().resolve({entries:[entry('one','two'),entry('two','one','assistant')],leafId:'two'}),'one');
});
