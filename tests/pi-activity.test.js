const test = require('node:test');
const assert = require('node:assert/strict');
const { messageActivity, liveActivity } = require('../src/pi-activity');
const { sessionMessages } = require('../src/session-transcript');
const source = '../ui/src/activity.js';
const call = { role:'assistant', content:[{type:'thinking',thinking:'Проверяю файл'}, {type:'toolCall',id:'t1',name:'read',arguments:{path:'README.md'}}] };
const result = {role:'toolResult',toolCallId:'t1',toolName:'read',content:[{type:'text',text:'Содержимое файла'}]};
const entry = (id,parentId,message) => ({id,parentId,type:'message',message});

test('display metadata preserves canonical ids, transcript text and pairs calls/results by id', async () => {
  const {mergeActivity,splitActivity} = await import(source);
  const messages = sessionMessages([entry('u',null,{role:'user',content:'Вопрос'}),entry('a','u',call),entry('r','a',result),entry('f','r',{role:'assistant',content:'Ответ'})],'test');
  assert.deepEqual(messages.map(m=>m.messageId),['u','a','r','f']);
  assert.deepEqual(messages.map(m=>m.parentMessageId),['00000000-0000-0000-0000-000000000000','u','a','r']);
  assert.match(messages[1].text,/Инструмент: read/);
  const steps = mergeActivity(messages);
  assert.equal(steps.length,2);
  assert.equal(steps[1].status,'done');
  assert.equal(steps[1].input.path,'README.md');
  assert.equal(steps[1].output[0].text,'Содержимое файла');
  assert.equal(splitActivity(messages[1]).visible,null);
  assert.equal(splitActivity(messages[2]).visible,null);
  assert.equal(splitActivity(messages[3]).visible.text,'Ответ');
});

test('ordinary text is never guessed as system activity; thinking and answers remain distinct', async () => {
  const {splitActivity} = await import(source);
  const literal = {isCreatedByUser:false,text:'**Инструмент: bash**\n\nЭто пример, а не вызов.'};
  assert.equal(splitActivity(literal).visible,literal);
  const pi = messageActivity({role:'assistant',content:[{type:'thinking',thinking:'secret',redacted:true},{type:'text',text:'Ответ пользователю'}]},'a');
  assert.equal(pi.steps[0].text,'Скрыто провайдером');
  assert.equal(pi.answer,'Ответ пользователю');
  assert.equal(splitActivity({...literal,pi}).visible.text,'Ответ пользователю');
});

test('provider retries are counted in activity, never emitted as answer bubbles in live or history', async () => {
  const { splitActivity, mergeActivity, activityGroups } = await import(source);
  const errorMessage = 'Codex error: overloaded';
  const failed = {role:'assistant', stopReason:'error', errorMessage, content:[]};
  const partial = {...failed, content:[{type:'text',text:'Часть ответа'}, {type:'text',text:errorMessage}]};
  const ok = {role:'assistant', content:'Ответ готов'};
  const rows = sessionMessages([entry('a',null,failed),entry('b','a',partial),entry('c','b',ok)],'test');
  assert.deepEqual(rows.map(row=>splitActivity(row).visible?.text), [undefined,'Часть ответа','Ответ готов']);
  assert.deepEqual(activityGroups(mergeActivity(rows),false).errors.map(step=>step.error),[errorMessage,errorMessage]);
  const live = liveActivity();
  for (const message of [failed,partial,ok]) live.update({type:'message_end',message});
  assert.equal(live.snapshot().answer,'Часть ответа\n\nОтвет готов');
  assert.equal(activityGroups(live.snapshot().steps,true).errors.length,2);
  assert.equal(messageActivity({role:'assistant',content:`Ошибка Pi: ${errorMessage}`}).answer,`Ошибка Pi: ${errorMessage}`);
  assert.equal(messageActivity({...failed,stopReason:'aborted'}).steps.length,0);
});

test('tool start ends the preceding thinking segment instead of masking the current step', () => {
  const live=liveActivity();
  live.update({type:'message_update',assistantMessageEvent:{type:'thinking_delta',delta:'before tool'}});
  live.update({type:'tool_execution_start',toolCallId:'tool',toolName:'read',args:{path:'TEST.md'}});
  const steps=live.snapshot().steps;
  assert.equal(steps.length,2);
  assert.equal(steps[0].text,'before tool');assert.equal(steps[0].status,'done');
  assert.equal(steps[1].id,'tool');assert.equal(steps[1].status,'running');
});

test('live reasoning, command, result and final text use a single accumulating tree', () => {
  const live = liveActivity();
  live.update({type:'message_update',assistantMessageEvent:{type:'thinking_delta',delta:'Проверяю файл'}});
  assert.equal(live.snapshot().steps[0].status,'running');
  live.update({type:'message_end',message:call});
  live.update({type:'tool_execution_start',toolCallId:'t1',toolName:'read',args:{path:'README.md'}});
  const running = live.snapshot();
  assert.equal(running.steps.length,2);
  assert.equal(running.steps[1].status,'running');
  live.update({type:'tool_execution_end',toolCallId:'t1',result:{content:result.content}});
  live.update({type:'message_end',message:result});
  assert.equal(running.steps[1].status,'running','previous snapshots must remain immutable');
  assert.equal(live.snapshot().steps.length,2);
  assert.equal(live.snapshot().steps[1].status,'done');
  live.update({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'Ответ'}});
  assert.equal(live.snapshot().answer,'Ответ');
  live.update({type:'message_end',message:{role:'assistant',content:[{type:'text',text:'Ответ'}]}});
  assert.equal(live.snapshot().answer,'Ответ','no repeated final text');
});

test('output speed uses only completed provider usage and duration', () => {
  const message = { role:'assistant', content:'Ответ', usage:{input:2000, cacheRead:1000, output:75}, durationMs:2000, stopReason:'stop' };
  const live = liveActivity();
  live.update({type:'message_update',message});
  assert.equal(live.snapshot().speed, undefined);
  live.update({type:'message_end',message});
  assert.equal(live.snapshot().speed, 37.5);
  const projected = sessionMessages([entry('answer',null,message)],'test')[0].pi;
  assert.equal(projected.speed, 37.5);
  assert.equal(projected.durationMs, 2000);
  assert.equal(messageActivity({...message,usage:{output:0}}).durationMs, 2000);
  assert.equal(messageActivity({...message,usage:{output:0}}).speed, undefined);
  for (const fields of [{durationMs:undefined},{durationMs:0},{stopReason:'aborted'},{stopReason:'error'}]) {
    const projected = messageActivity({...message,...fields});
    assert.equal(projected.speed, undefined);
    assert.equal(projected.durationMs, undefined);
  }
});

test('tool errors, nested calls and images remain inspectable; incomplete calls stay pending', async () => {
  const {mergeActivity} = await import(source);
  const info = messageActivity({...result,isError:true,nestedCalls:{calls:[{name:'sub',status:'error'}]},content:[{type:'image',mimeType:'image/png',data:'abc'}]},'r');
  assert.equal(info.steps[0].status,'error');
  assert.equal(info.steps[0].output[0].data,'abc');
  assert.equal(info.steps[0].nestedCalls.calls[0].name,'sub');
  assert.equal(mergeActivity([{pi:messageActivity(call,'a')}])[1].status,'pending');
});

test('live preview prioritizes a running tool and only shows its result in activity', async () => {
  const { activityGroups, liveLine, splitActivity } = await import(source);
  const live = liveActivity();
  live.update({type:'tool_execution_start',toolCallId:'t1',toolName:'read',args:{path:'README.md'}});
  assert.equal(liveLine(live.snapshot().steps),'Чтение файла · README.md');
  live.update({type:'tool_execution_end',toolCallId:'t1',result:{content:result.content},isError:true});
  const pi = live.snapshot();
  assert.equal(activityGroups(pi.steps, true).errors[0].id,'t1');
  assert.equal(splitActivity({pi,text:'not part of the answer'}).visible,null);
});
