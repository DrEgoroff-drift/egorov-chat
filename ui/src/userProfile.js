const nameKey = 'pi:displayName';
const avatarKey = 'pi:avatar';
const imageTypes = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const avatarData = /^data:image\/(?:png|jpeg|webp|gif);base64,/i;

const normalizeName = value => value.replace(/\s+/gu, ' ').trim();

export function loadUserProfile(storage = localStorage) {
  const avatar = storage.getItem(avatarKey) || '';
  return { name: normalizeName(storage.getItem(nameKey) || ''), avatar: avatarData.test(avatar) ? avatar : '' };
}

export function saveProfileName(value, storage = localStorage) {
  const name = normalizeName(value);
  if (name.length > 64) throw Error('Имя должно быть не длиннее 64 символов.');
  if (name) storage.setItem(nameKey, name);
  else storage.removeItem(nameKey);
  return name;
}

export function saveProfileAvatar(avatar, storage = localStorage) {
  if (avatar && !avatarData.test(avatar)) throw Error('Неподдерживаемый формат аватарки.');
  if (avatar) storage.setItem(avatarKey, avatar);
  else storage.removeItem(avatarKey);
  return avatar;
}

export function profileInitials(name) {
  return name.trim().split(/\s+/u).filter(Boolean).slice(0, 2).map(word => [...word][0].toUpperCase()).join('') || 'Вы';
}

export async function avatarFromFile(file) {
  if (!imageTypes.has(file.type)) throw Error('Выберите изображение PNG, JPEG, WebP или GIF.');
  if (file.size > 15 * 1024 * 1024) throw Error('Изображение должно быть не больше 15 МБ.');
  let bitmap;
  try { bitmap = await createImageBitmap(file); }
  catch { throw Error('Не удалось открыть изображение.'); }
  try {
    const square = Math.min(bitmap.width, bitmap.height);
    const size = Math.min(square, 256);
    if (!size) throw Error('Изображение пустое.');
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    canvas.getContext('2d').drawImage(bitmap, (bitmap.width-square)/2, (bitmap.height-square)/2, square, square, 0, 0, size, size);
    return canvas.toDataURL('image/webp', 0.9);
  } finally { bitmap.close(); }
}
