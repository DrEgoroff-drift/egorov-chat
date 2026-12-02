const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const entry = path.join('extensions', 'personal-todos.ts');
const support = path.join('src', 'todo-rpc.js');

// Electron can read its own asar, but the external Pi process cannot. Keep
// the extension and its relative imports together in a real directory.
function prepareTaskExtension(sourceRoot, targetRoot = sourceRoot) {
  if (sourceRoot === targetRoot) {
    for (const file of [entry, support]) fs.accessSync(path.join(sourceRoot, file), fs.constants.R_OK);
    return path.join(sourceRoot, entry);
  }
  const files = [support, entry].map(file => [path.join(targetRoot, file), fs.readFileSync(path.join(sourceRoot, file))]);
  for (const [target, bytes] of files) {
    fs.mkdirSync(path.dirname(target), { recursive: true, mode: 0o700 });
    const existing = fs.lstatSync(target, { throwIfNoEntry: false });
    if (existing?.isFile() && fs.readFileSync(target).equals(bytes)) continue;
    const temporary = `${target}.${randomUUID()}.tmp`;
    try {
      fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 });
      fs.renameSync(temporary, target);
    } finally { fs.rmSync(temporary, { force: true }); }
  }
  return path.join(targetRoot, entry);
}

module.exports = { prepareTaskExtension };
