const test = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const { installPasteShortcut } = require('../src/paste-shortcut');

function fake(platform) {
  const contents = new EventEmitter();
  let pasted = 0;
  contents.paste = () => pasted++;
  installPasteShortcut(contents, platform);
  return patch => {
    const before = pasted;
    let prevented = false;
    contents.emit('before-input-event', { preventDefault: () => { prevented = true; } }, {
      type: 'keyDown', key: 'м', code: 'KeyV', control: true, meta: false, alt: false, shift: false, ...patch,
    });
    return [prevented, pasted - before];
  };
}

test('macOS maps physical Ctrl+V and Cmd+V to one native paste regardless of keyboard layout', () => {
  const emit = fake('darwin');
  assert.deepEqual(emit({}), [true, 1]);
  assert.deepEqual(emit({ control: false, meta: true }), [true, 1]);
  assert.deepEqual(emit({ isAutoRepeat: true }), [true, 0]);
});

test('unrelated, composing and non-macOS keystrokes remain native', () => {
  const emit = fake('darwin');
  for (const patch of [{ type: 'keyUp' }, { code: 'KeyB' }, { shift: true }, { alt: true }, { control: false }, { meta: true }, { isComposing: true }]) {
    assert.deepEqual(emit(patch), [false, 0]);
  }
  assert.deepEqual(fake('win32')({}), [false, 0]);
});
