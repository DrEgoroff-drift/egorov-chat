const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');

const root = path.join(__dirname, '..');

function collect() {
  const files = ['open-egorov.js'];
  const add = dir => {
    for (const entry of fs.readdirSync(path.join(root, dir), { withFileTypes: true })) {
      const rel = path.join(dir, entry.name);
      if (entry.isDirectory()) add(rel);
      else if (entry.isFile()) files.push(rel);
    }
  };
  for (const dir of ['src', 'extensions', 'tests', 'scripts', 'bin', 'ui/src', 'ui/scripts']) add(dir);
  return files.filter(file => /\.(js|jsx|cjs|mjs|ts)$/.test(file));
}

const RELATIVE = /(?:require\s*\(|from\s+|import\s*\(|createRequire\([^)]*\)\s*\()\s*(['"])(\.[^'"]*)\1/g;

function specs(file) {
  const text = fs.readFileSync(path.join(root, file), 'utf8');
  const found = [];
  for (const match of text.matchAll(RELATIVE)) found.push(match[2]);
  return found;
}

function resolves(file, spec) {
  // node_modules ставится пакетным менеджером, а не лежит в репозитории.
  if (spec.includes('node_modules')) return true;
  const base = path.resolve(root, path.dirname(file), spec);
  const candidates = [base, `${base}.js`, `${base}.jsx`, `${base}.json`, `${base}.cjs`, `${base}.mjs`, `${base}.ts`, path.join(base, 'index.js')];
  return candidates.some(candidate => fs.existsSync(candidate));
}

test('каждый относительный require и import в своих файлах указывает на существующий файл', () => {
  const broken = [];
  let checked = 0;

  for (const file of collect()) {
    for (const spec of specs(file)) {
      checked += 1;
      if (!resolves(file, spec)) broken.push(`${file} → ${spec}`);
    }
  }

  assert.ok(checked > 40, `проверено слишком мало ссылок: ${checked}`);
  assert.deepEqual(broken, [], `битые относительные пути:\n${broken.join('\n')}`);
});

test('исходные точки входа Electron и Vite существуют в чистом checkout', () => {
  for (const file of [require('../package.json').main, 'ui/index.html', 'ui/src/main.jsx']) {
    assert.ok(fs.statSync(path.join(root, file)).isFile(), `нет точки входа: ${file}`);
  }
});
