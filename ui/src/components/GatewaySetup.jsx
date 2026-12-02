import { useEffect, useState } from 'react';

export default function GatewaySetup() {
  const api = window.piDesktop;
  const [status, setStatus] = useState(null);
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, fail] = useState('');
  const [checking, setChecking] = useState(false);
  useEffect(() => {
    let alive = true;
    api.gatewayStatus().then(value => { if (alive) setStatus(value); }).catch(e => { if (alive) fail(e.message); });
    return () => { alive = false; };
  }, [api]);
  async function submit(event) {
    event.preventDefault();
    if (busy || key.trim().length < 12 || status?.otherGateway) return;
    setBusy(true); fail('');
    try { const result = await api.gatewayConnect(key); setKey(''); setStatus(result); setChecking(false); }
    catch (e) { fail(e.message); }
    finally { setBusy(false); }
  }
  return <section className="mb-6" aria-label="Подключение Pi">
    <h3 className="text-text-secondary mb-2 px-4 text-[12px]">Подключение Pi</h3>
    {error && <p className="px-4" role="alert">{error}</p>}
    <p className="text-text-secondary mb-3 px-4 text-[12px]" role="status">{status?.otherGateway ? 'В профиле настроен другой шлюз. Мастер его не изменит.' : status?.restartRequired
      ? 'Шлюз принял ключ, список моделей получен. Перезапустите Tauri, чтобы открытые процессы Pi использовали новый ключ.'
      : status?.configured ? 'В профиле Pi уже есть ключ. Ничего менять не нужно.' : status ? 'Вставьте ключ из личного кабинета. Pi уже встроен в приложение.' : 'Проверяю профиль Pi…'}</p>
    <button type="button" className="pi-profile-action" onClick={() => void api.openGateway().catch(e => fail(e.message))}>Открыть шлюз</button>
    {status?.configured && !status.otherGateway && !checking && <button type="button" className="pi-profile-action ml-2" onClick={() => setChecking(true)}>Сменить ключ</button>}
    {status && !status.otherGateway && (!status.configured || checking) && <form className="bg-surface-secondary flex flex-wrap gap-2 rounded-[10px] px-4 py-3 mt-2" onSubmit={submit}>
      <input aria-label="Ключ шлюза Pi" type="password" autoComplete="off" spellCheck={false} placeholder="Ключ шлюза" maxLength={1024}
        className="bg-surface-tertiary min-w-[180px] flex-1 rounded-md px-2 py-1.5" value={key} disabled={busy} onChange={event => setKey(event.target.value)} />
      <button className="pi-profile-action" type="submit" disabled={busy || key.trim().length < 12}>{busy ? 'Проверяю…' : 'Проверить и подключить'}</button>
    </form>}
  </section>;
}
