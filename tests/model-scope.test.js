const test = require('node:test');
const assert = require('node:assert/strict');

const gpt = {provider:'gateway', id:'gpt-6.2-sol'};
const newer = {provider:'gateway', id:'gpt-6.2-astra'};
const unrelated = {provider:'another-gateway', id:'gpt-6.2-sol'};
const decoy = {provider:'gateway', id:'gpt-6x2-sol'};
const catalog = [decoy, gpt, newer, unrelated];

test('model picker intersects the catalog and saved scope, keeping scope order', async () => {
  const { modelsInScope } = await import('../ui/src/modelScope.js');
  assert.deepEqual(modelsInScope(catalog, ['gateway/gpt-6.2-astra', 'gateway/stale-model', 'gateway/gpt-6.2-sol:high', 'gateway/gpt-6.2-sol']), [newer, gpt]);
  assert.deepEqual(modelsInScope(catalog, ['gateway/gpt-6.2-*']), [gpt, newer]);
  assert.deepEqual(modelsInScope(catalog, ['missing-provider/*']), []);
  assert.deepEqual(modelsInScope(catalog, null), []);
  assert.deepEqual(modelsInScope(catalog, []), catalog);
});
