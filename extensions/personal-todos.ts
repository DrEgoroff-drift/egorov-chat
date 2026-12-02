import { createRequire } from 'node:module';
import { Type } from 'typebox';
import type { ExtensionAPI } from '@earendil-works/pi-coding-agent';
const {requestTodo}=createRequire(__filename)('../src/todo-rpc.js');
export default function(pi: ExtensionAPI){
  const address=process.env.EGOROV_TODO_SOCKET;
  if(!address)return;
  const result=(value:unknown)=>({content:[{type:'text' as const,text:JSON.stringify(value)}],details:{}});
  pi.registerTool({name:'egorov_todo_create',label:'Добавить личную задачу',description:'Create a personal task in the Egorov Chat Tasks panel when the user asks. Due: today (default), tomorrow, week (+7 days), none or YYYY-MM-DD. Optionally include ordered steps, note and issue URL.',parameters:Type.Object({title:Type.String(),due:Type.Optional(Type.String()),steps:Type.Optional(Type.Array(Type.String())),numbered:Type.Optional(Type.Boolean()),note:Type.Optional(Type.String()),link:Type.Optional(Type.String())}),async execute(_id,args,_signal,_update,ctx){return result(await requestTodo(address,{...args,action:'create',sessionId:ctx.sessionManager.getSessionId(),sessionName:ctx.sessionManager.getSessionName()||''}));}});
  pi.registerTool({name:'egorov_todo_search',label:'Найти личные задачи',description:'Search the personal Egorov Chat task list by words in titles, notes, quotes, links and steps. scope: open, today (includes overdue), late, all (includes completed); trash is excluded. Returns up to 30 matches.',parameters:Type.Object({query:Type.Optional(Type.String()),scope:Type.Optional(Type.String())}),async execute(_id,args){return result(await requestTodo(address,{...args,action:'search'}));}});
}
