// A deliberately unfinished, synthetic turn. Only used by the isolated UI preview.
const fs = require('node:fs/promises');
const { readSession } = require('../src/session-transcript');
exports.fixtureStream = function fixtureStream(getFile, forward) {
  const listeners = new Set();
  let active = false;
  let rejectNext = false;
  let leafId = 'name';
  let text = 'Видимый незавершённый ответ fixture';
  let thinking = 'Промежуточное рассуждение fixture';
  const pendingTools = new Map();
  const emit = record => { for (const listener of listeners) listener(record); forward(record); };
  const append = async entry => {
    await fs.appendFile(getFile(), JSON.stringify(entry) + '\n');
    leafId = entry.id;
    emit({ type: 'entry_appended', entry });
  };
  return {
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
    write(command) {
      if (command.type !== 'prompt' || active) return false;
      if (rejectNext) {
        rejectNext = false;
        queueMicrotask(() => emit({type:'response',id:command.id,command:'prompt',success:false,error:'Fixture rejected prompt'}));
        return true;
      }
      active = true;
      thinking = 'Промежуточное рассуждение fixture';
      text = 'Видимый незавершённый ответ fixture';
      void (async () => {
        emit({ type: 'agent_start' });
        await append({ type:'message',id:'stream-user',parentId:leafId,timestamp:new Date().toISOString(),message:{role:'user',content:command.images?.length ? [{type:'text',text:command.message},...command.images] : command.message} });
        emit({ type:'message_update',assistantMessageEvent:{type:'thinking_delta',delta:'Промежуточное рассуждение fixture'} });
        emit({ type:'message_update',assistantMessageEvent:{type:'text_delta',delta:'Видимый незавершённый ответ fixture'} });
        // No final until the UI test explicitly releases it.
      })();
      return true;
    },
    async request(command) {
      if (command.type === 'fixture_reject_next') { rejectNext=true; return {armed:true}; }
      if (command.type === 'get_entries') return { entries:(await readSession(getFile())).entries,leafId };
      if (command.type === 'fixture_delta') {
        if (!active) throw new Error('No fixture turn');
        if (command.thinking) {
          thinking += command.thinking;
          emit({type:'message_update',assistantMessageEvent:{type:'thinking_delta',delta:command.thinking}});
        }
        if (command.delta) {
          text += command.delta;
          emit({type:'message_update',assistantMessageEvent:{type:'text_delta',delta:command.delta}});
        }
        if (command.status !== undefined) emit({type:'extension_ui_request',method:'setStatus',statusKey:'fixture',statusText:command.status});
        if (command.notice !== undefined) emit({type:'extension_ui_request',method:'notify',message:command.notice});
        return {emitted:true};
      }
      if (command.type === 'fixture_step_start') {
        if (!active) throw new Error('No fixture turn');
        const toolCallId = command.id;
        if (!toolCallId || pendingTools.has(toolCallId)) throw new Error('Unique fixture tool id required');
        const toolName = command.name || 'read', args = command.args || {path:'TEST.md'};
        pendingTools.set(toolCallId, {toolName,args});
        const message = {role:'assistant',content:[...(thinking ? [{type:'thinking',thinking}] : []),...(text ? [{type:'text',text}] : []),{type:'toolCall',id:toolCallId,name:toolName,arguments:args}]};
        await append({type:'message',id:`call-${toolCallId}`,parentId:leafId,timestamp:new Date().toISOString(),message});
        emit({type:'message_end',message}); thinking=''; text='';
        emit({type:'tool_execution_start',toolCallId,toolName,args});
        return {emitted:true};
      }
      if (command.type === 'fixture_step_end') {
        const tool = pendingTools.get(command.id);
        if (!active || !tool) throw new Error('No pending fixture tool');
        const result = {role:'toolResult',toolCallId:command.id,toolName:tool.toolName,isError:!!command.error,content:[{type:'text',text:command.error?'TEST failure':'TEST result'}]};
        emit({type:'tool_execution_end',toolCallId:command.id,result,isError:!!command.error});
        await append({type:'message',id:`result-${command.id}`,parentId:leafId,timestamp:new Date().toISOString(),message:result});
        emit({type:'message_end',message:result}); pendingTools.delete(command.id);
        return {emitted:true};
      }
      if (command.type === 'fixture_tool') {
        if (!active) throw new Error('No fixture turn');
        const toolCallId = 'fixture-tool-1';
        const message = {role:'assistant',content:[{type:'thinking',thinking},{type:'text',text},{type:'toolCall',id:toolCallId,name:'read',arguments:{path:'README.md'}}]};
        await append({type:'message',id:'fixture-call',parentId:leafId,timestamp:new Date().toISOString(),message});
        emit({type:'message_end',message});
        emit({type:'tool_execution_start',toolCallId,toolName:'read',args:{path:'README.md'}});
        const result = {role:'toolResult',toolCallId,toolName:'read',isError:!!command.error,content:[{type:'text',text:command.error?'Fixture permission denied':'Fixture result: прочитан файл'}]};
        emit({type:'tool_execution_end',toolCallId,result,isError:!!command.error});
        await append({type:'message',id:'fixture-result',parentId:leafId,timestamp:new Date().toISOString(),message:result});
        emit({type:'message_end',message:result});
        text = '';
        return {emitted:true};
      }
      if (command.type !== 'fixture_finish') throw new Error('Unknown fixture command');
      if (!active) throw new Error('No fixture turn');
      const message={role:'assistant',content:[...(thinking ? [{type:'thinking',thinking}] : []),{type:'text',text}]};
      await append({type:'message',id:'stream-assistant',parentId:leafId,timestamp:new Date().toISOString(),message});
      emit({type:'message_end',message});
      active=false;
      emit({type:'agent_settled',aborted:false});
      return { finished:true };
    },
  };
};
