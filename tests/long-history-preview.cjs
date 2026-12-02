// Independent long-history fixture; no edits to the shared preview while another agent uses it.
// PI_UI_PREVIEW_DIST=... electron tests/long-history-preview.cjs --remote-debugging-port=9344
const fs = require('node:fs/promises');
const originalWrite = fs.writeFile;
const count = Number(process.env.PI_LONG_ROWS || 1200);
if (!Number.isInteger(count) || count < 2 || count > 1600) throw new Error('Invalid fixture size');
fs.writeFile = async function(file, data, ...args) {
  if (String(file).includes('egorov-ui-fixture-') && String(file).endsWith('.jsonl')) {
    const entries = String(data).trim().split('\n').map(JSON.parse);
    const name = entries.pop();
    let parent = entries.at(-1).id;
    for (let i=2; i<count; i++) {
      const id=`history-${i}`;
      entries.push({type:'message',id,parentId:parent,timestamp:entries[0].timestamp,message:{role:i%2?'assistant':'user',content:[{type:'text',text:`Тестовая запись ${i}.\n\n${'История должна сохранять место чтения. '.repeat(4)}${i%11===0?'\n\n```js\nconst answer = 42;\n```':''}`} ]}});
      parent=id;
    }
    name.parentId=parent; entries.push(name); data=entries.map(JSON.stringify).join('\n')+'\n';
  }
  return originalWrite.call(this,file,data,...args);
};
process.env.PI_PREVIEW_STREAM='1';
require('./ui-preview.cjs');
