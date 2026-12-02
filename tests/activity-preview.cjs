// Synthetic tool-heavy history; no provider, credentials or real sessions.
const fs = require('node:fs/promises');
const original = fs.writeFile.bind(fs);
fs.writeFile = async (file, data, ...args) => {
  if (String(file).includes('egorov-ui-fixture-') && String(file).endsWith('.jsonl')) {
    const rows = String(data).trim().split('\n').map(JSON.parse);
    const assistant = rows.find(row=>row.id==='a');
    const timestamp = assistant.timestamp;
    const extra = [
      {type:'message',id:'think',parentId:'u',timestamp,message:{role:'assistant',content:[{type:'thinking',thinking:'Проверю исходный файл, затем выполню тест.'},{type:'toolCall',id:'call-read',name:'read',arguments:{path:'README.md'}}]}},
      {type:'message',id:'read-result',parentId:'think',timestamp,message:{role:'toolResult',toolCallId:'call-read',toolName:'read',content:[{type:'text',text:'Документация: всё остаётся локально.'}]}},
      {type:'message',id:'bash',parentId:'read-result',timestamp,message:{role:'assistant',content:[{type:'toolCall',id:'call-bash',name:'bash',arguments:{command:'npm test'}}]}},
      {type:'message',id:'bash-result',parentId:'bash',timestamp,message:{role:'toolResult',toolCallId:'call-bash',toolName:'bash',content:[{type:'text',text:'47 tests passed'}]}},
    ];
    assistant.parentId = 'bash-result';
    rows.splice(rows.indexOf(assistant),0,...extra);
    data=rows.map(JSON.stringify).join('\n')+'\n';
  }
  return original(file,data,...args);
};
process.env.PI_PREVIEW_STREAM='1';
require('./ui-preview.cjs');
