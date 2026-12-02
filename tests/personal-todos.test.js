const test=require('node:test');
const assert=require('node:assert/strict');
const fs=require('node:fs'),os=require('node:os'),path=require('node:path');
const {PersonalTodos,issues,day,VAULT_NOTE}=require('../src/personal-todos');
const {serveTodos,requestTodo}=require('../src/todo-rpc');
function setup(t){const dir=fs.mkdtempSync(path.join(os.tmpdir(),'egorov-todo-test-'));t.after(()=>fs.rmSync(dir,{recursive:true,force:true}));return {dir,store:new PersonalTodos(dir)};}
test('quick deadlines, durable origin, steps, search, trash and restore',t=>{
 const {store,dir}=setup(t);const task=store.apply({action:'create',title:'Релиз',sessionId:'abc',sessionName:'Сессия',quote:'Уточнить скриншот',due:'week'});
 assert.equal(task.due,day(7));store.apply({action:'steps',id:task.id,value:'1. Макет\n2. Контроль'});const step=store.state.tasks[0].steps[1];store.apply({action:'step',id:task.id,step:step.id,value:true});
 assert.equal(new PersonalTodos(dir).state.tasks[0].steps[1].done,true);assert.equal(store.state.tasks[0].numbered,true);assert.equal(store.search('контроль скриншот')[0].sessionId,'abc');
 store.apply({action:'due',id:task.id,value:'2000-01-01'});assert.equal(store.search('','late').length,1);store.apply({action:'complete',id:task.id,value:true});assert.equal(store.search('','late').length,0);
 store.apply({action:'delete',id:task.id});assert.equal(new PersonalTodos(dir).search('','all').length,0);store.apply({action:'restore',id:task.id});assert.equal(store.search('','all').length,1);
 assert.throws(()=>store.apply({action:'create',title:'Ошибка',due:'2025-02-30'}));
});
test('Jira links are deduplicated, non-http addresses never rendered',()=>{
 assert.deepEqual(issues('ABC-1 https://jira.test/browse/ABC-1 ABC-2','https://other.test'),[{key:'ABC-1',href:'https://jira.test/browse/ABC-1'},{key:'ABC-2',href:'https://other.test/browse/ABC-2'}]);
});
test('vault is opt-in, atomically refreshed, leaves existing notes and external edits alone',t=>{
 const {store,dir}=setup(t);const vault=path.join(dir,'notes');fs.mkdirSync(vault);const note=path.join(vault,VAULT_NOTE);fs.writeFileSync(note,'Мои записи');
 store.vault(vault);assert.match(store.warning,/не перезаписана/);assert.equal(fs.readFileSync(note,'utf8'),'Мои записи');fs.unlinkSync(note);
 store.apply({action:'create',title:'Новая',numbered:true,steps:['Первый'],sessionId:'test',quote:'Цитата'});assert.equal(store.warning,'');assert.match(fs.readFileSync(note,'utf8'),/1\. \[ \] Первый/);
 fs.appendFileSync(note,'\nручная правка');store.apply({action:'create',title:'Сохранена локально'});assert.match(fs.readFileSync(note,'utf8'),/ручная правка$/);assert.equal(new PersonalTodos(dir).state.tasks.length,2);
});
test('concurrent Pi and UI share one store, no lost updates; tools cannot delete',async t=>{
 const {store,dir}=setup(t),server=await serveTodos(store);try{
 await Promise.all(Array.from({length:12},(_,i)=>requestTodo(server.address,{action:'create',sessionId:`s${i}`,title:`Задача ${i}`,due:'today'})));
 assert.equal(store.snapshot().tasks.length,12);assert.equal(new PersonalTodos(dir).search('задача','today').length,12);
 const matches=await requestTodo(server.address,{action:'search',query:'задача 5'});assert.equal(matches[0].sessionId,'s5');assert.equal(matches[0].due,day());await assert.rejects(requestTodo(server.address,{action:'delete',id:matches[0].id}));
 }finally{server.close();}
});
