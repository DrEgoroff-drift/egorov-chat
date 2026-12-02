const $ = id => document.getElementById(id);
const key = $('key'), save = $('save'), details = $('state'), message = $('message');
let state = {}, busy = false;

function updateControls() {
  $('install-step').hidden = !!state.pi;
  key.disabled = busy;
  $('install').disabled = busy;
  save.disabled = busy || (!state.configured && !key.value.trim());
  $('close').disabled = busy;
  save.textContent = busy ? 'Настраиваю…' : !state.pi ? 'Установить Pi и открыть чат' : 'Подключить и открыть чат';
}

async function refresh() {
  try {
    state = await window.setup.status();
    details.textContent = !state.pi ? 'Pi пока не установлен' : state.tsunami ? 'Tsunami Pi найден' : 'Pi найден';
    key.placeholder = state.configured ? 'Оставьте пустым, чтобы сохранить текущий ключ' : 'Вставьте ключ шлюза';
  } catch { message.textContent = 'Не удалось проверить Pi.'; }
  updateControls();
}

$('install').onclick = async () => {
  busy = true;
  updateControls();
  message.textContent = 'Устанавливаю Pi из пакета…';
  try { message.textContent = (await window.setup.install())?.error || ''; }
  catch { message.textContent = 'Не удалось установить Pi. Проверьте свободное место и права на домашнюю папку.'; }
  finally { busy = false; await refresh(); }
};
$('gateway').onclick = () => window.setup.gateway().catch(() => { message.textContent = 'Откройте страницу шлюза в браузере.'; });
$('close').onclick = () => window.setup.close();
key.oninput = updateControls;
window.addEventListener('focus', refresh);
$('credentials').onsubmit = async event => {
  event.preventDefault();
  if (save.disabled) return;
  busy = true;
  updateControls();
  message.textContent = state.pi ? 'Проверяю доступ к моделям…' : 'Устанавливаю Pi из пакета и проверяю доступ к моделям…';
  try {
    const result = await window.setup.save(key.value);
    if (result.success) {
      key.value = '';
      await window.setup.close();
    } else message.textContent = result.error;
  } catch { message.textContent = 'Не удалось сохранить настройки Pi.'; }
  finally { busy = false; await refresh(); }
};
void refresh();
