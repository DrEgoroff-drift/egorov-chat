const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { test } = require('node:test');
const { prepareTaskExtension } = require('../src/task-extension');

const project = path.resolve(__dirname, '..');
const entry = 'extensions/personal-todos.ts';
const support = 'src/todo-rpc.js';

test('development Pi reads the original extension', () => {
  assert.equal(prepareTaskExtension(project), path.join(project, entry));
});

test('packaged task extension keeps its relative import and repairs stale files', t => {
  const target = fs.mkdtempSync(path.join(os.tmpdir(), 'egorov-task-test-'));
  t.after(() => fs.rmSync(target, { recursive: true, force: true }));
  const extension = prepareTaskExtension(project, target);
  assert.equal(extension, path.join(target, entry));
  assert.equal(typeof require(path.join(path.dirname(extension), '..', support)).requestTodo, 'function');
  const helper = path.join(target, support);
  const original = fs.readFileSync(helper);
  fs.writeFileSync(helper, Buffer.alloc(original.length, 32));
  prepareTaskExtension(project, target);
  assert.deepEqual(fs.readFileSync(helper), original);
  assert.throws(() => prepareTaskExtension(path.join(target, 'missing'), target), { code: 'ENOENT' });
});
