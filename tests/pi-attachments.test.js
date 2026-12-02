const test = require('node:test');
const assert = require('node:assert/strict');
const { sessionMessages } = require('../src/session-transcript');

const src = 'data:image/png;base64,aGVsbG8=';

test('new client renders images projected from Pi history alongside the user caption', async () => {
  const { imagesOf } = await import('../ui/src/api.js');
  const [row] = sessionMessages([
    { type:'message', id:'u', parentId:null, message:{ role:'user', content:[
      { type:'text', text:'Подпись' }, { type:'image', mimeType:'image/png', data:'aGVsbG8=' },
    ] } },
  ], 'fixture');
  assert.equal(row.text, 'Подпись');
  assert.equal(row.messageId, 'u');
  assert.deepEqual(imagesOf(row), [{ name:'Изображение', src }]);
});

test('optimistic image previews have priority and non-image parts are ignored', async () => {
  const { imagesOf } = await import('../ui/src/api.js');
  const images = [{ name:'local.png', src }];
  const content = [{ type:'text', text:{ value:'caption' } }, { type:'image_file', image_file:{} }];
  assert.deepEqual(imagesOf({ images, content }), images);
  assert.deepEqual(imagesOf({ content }), []);
});
