const imageTypes = { png:'image/png', jpg:'image/jpeg', jpeg:'image/jpeg', gif:'image/gif', webp:'image/webp' };

// WKWebView's file input grants access only to the files selected by the user.
export async function browserAttachments(files) {
  return Promise.all(Array.from(files).slice(0, 8).map(async file => {
    const name = file.name || 'файл.txt';
    const mimeType = imageTypes[name.split('.').at(-1)?.toLowerCase()] || (Object.values(imageTypes).includes(file.type) ? file.type : '');
    if (file.size > (mimeType ? 10 * 1024 * 1024 : 300_000)) throw Error(`Файл слишком большой: ${name} (${mimeType ? 'максимум 10 МБ' : 'максимум 300 КБ для текста'})`);
    if (!mimeType) return { type:'text', name, text:await file.text() };
    const data = await new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onerror = () => reject(Error(`Не удалось прочитать ${name}`));
      reader.onload = () => resolve(String(reader.result).split(',')[1]);
      reader.readAsDataURL(file);
    });
    return { type:'image', name, mimeType, data };
  }));
}
