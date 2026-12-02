const assert = require('node:assert/strict');
const { test } = require('node:test');

function fixture(items = []) {
  const entries = new Map(items);
  return { getItem: key => entries.get(key) ?? null, setItem: (key, value) => entries.set(key, value), removeItem: key => entries.delete(key) };
}

test('local profile keeps the existing avatar and stores name independently', async () => {
  const { loadUserProfile, saveProfileName, saveProfileAvatar, profileInitials } = await import('../ui/src/userProfile.js');
  const avatar = 'data:image/png;base64,AA==';
  const storage = fixture([['pi:avatar', avatar]]);
  assert.deepEqual(loadUserProfile(storage), { name: '', avatar });
  assert.equal(saveProfileName('  Анна   Тест  ', storage), 'Анна Тест');
  assert.equal(profileInitials(loadUserProfile(storage).name), 'АТ');
  assert.throws(() => saveProfileAvatar('https://example.invalid/avatar.jpg', storage), /формат/);
  assert.throws(() => saveProfileName('x'.repeat(65), storage), /64/);
  assert.deepEqual(loadUserProfile(storage), { name: 'Анна Тест', avatar });
  saveProfileAvatar('', storage);
  assert.deepEqual(loadUserProfile(storage), { name: 'Анна Тест', avatar: '' });
  saveProfileName(' ', storage);
  assert.equal(profileInitials(loadUserProfile(storage).name), 'Вы');
});
