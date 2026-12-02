// Screenshot-shaped, synthetic transcript. Never reads work conversations.
const fs = require('node:fs/promises');
const original = fs.writeFile.bind(fs);
fs.writeFile = async (file, data, ...args) => {
  if (String(file).includes('egorov-ui-fixture-') && String(file).endsWith('.jsonl')) {
    const old = String(data).trim().split('\n').map(JSON.parse);
    const timestamp = old[0].timestamp;
    const rows=[old[0]];
    let parentId=null;
    const add=(id,message)=>{rows.push({type:'message',id,parentId,timestamp,message});parentId=id;};
    add('u',{role:'user',content:'Подготовь две тестовые модалки по образцу прошлого запуска.'});
    add('a',{role:'assistant',content:[{type:'text',text:'Создал по образцу прежних модалок. **Обе выключены.**\n\n- [Dev — 3496](https://example.com/dev)\n- [Prod — 3130](https://example.com/prod)\n\nИллюстрация из Figma, переводы на 7 языков, плейсинг `promo-modal`, кнопка `/try_feature`, повтор — не раньше 48 часов.\n\nПосле сохранения проверил поля, переводы, картинки и выключенное состояние. Dev/prod совпадают.\n\nПеред включением нужно выставить согласованное окно показа и проверить поведение в приложениях. Баннер не менял.'}]});
    add('u2',{role:'user',content:'Дай комментом в задачку со ссылками, что модалки сделали'});
    add('a2',{role:'assistant',content:[{type:'text',text:'Добавлю в TEST-42 ссылки на обе модалки и отмечу, что они выключены.'},{type:'toolCall',id:'call',name:'bash',arguments:{command:'printf "fixture comment saved"'}}]});
    add('tool',{role:'toolResult',toolCallId:'call',toolName:'bash',content:[{type:'text',text:'fixture comment saved'}]});
    add('a3',{role:'assistant',content:[{type:'text',text:'Добавил и проверил [комментарий в TEST-42](https://example.com/task): ссылки dev/prod, настройки и отметка, что обе модалки выключены.'}]});
    rows.push({...old.at(-1),parentId,name:'TEST · компактная переписка'});
    data=rows.map(JSON.stringify).join('\n')+'\n';
  }
  return original(file,data,...args);
};
require('./ui-preview.cjs');
