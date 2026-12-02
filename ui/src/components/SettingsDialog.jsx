import { useEffect, useState } from 'react';
import { Icon } from '../icons';
import { applyMessageSize, applyUiScale, normalizeScale } from '../appearance';
import { request, t, uiLocale } from '../api';
import { applyCodeWrap, applySkin, currentSkinId, skinGroups, skins, storedCodeWrap } from '../skins';
import { brandIcon, mascots } from '../mascots';
import Mascot from './Mascot';
import {hintMode} from '../useReplyHint';
import UserAvatar from './UserAvatar';
import AccentSettings from './AccentSettings';
import GatewaySetup from './GatewaySetup';
import { avatarFromFile } from '../userProfile';
import { MODEL_SCOPE_CHANGED, modelId, modelsInScope } from '../modelScope';

const SECTIONS = [
  { id: 'profile', title: 'Профиль', icon: 'userRound' },
  { id: 'interface', title: 'Интерфейс', icon: 'sliders' },
  { id: 'look', title: 'Оформление', icon: 'palette' },
  { id: 'ping', title: 'Питомец', icon: 'sparkles' },
  { id: 'chat', title: 'Чат', icon: 'message' },
  { id: 'connections', title: 'Подключения', icon: 'cable' },
  { id: 'resources', title: 'Навыки', icon: 'blocks' },
];

const SEARCHABLE = new Set(['interface', 'look', 'chat', 'connections', 'resources']);

import { Combo, LibreSwitch, SelectMenu, Switch } from './controls';
import ResourceSettings from './ResourceSettings';
import PingSettings from './PingSettings';

const bridge = () => window.piDesktop;

const tabName = section => t(section.title, {profile:'Profile',interface:'Interface',look:'Appearance',ping:'Ping',chat:'Chat',connections:'Connections',resources:'Skills'}[section.id]);
export default function SettingsDialog({ onClose, onCommand, onCredentialsChanged, initialTab = 'profile', sessionId, mascot, onMascot, profile, onProfileName, onProfileAvatar, petDesktop, petCharacter, onPetCharacter, nativeShortcutError }) {
  const [tab, setTab] = useState(initialTab);
  const [query, setQuery] = useState('');
  const [snapshot, setSnapshot] = useState(null);
  const [scope, setScope] = useState(null);
  const [editModelScope, setEditModelScope] = useState(false);
  const [trusted, setTrusted] = useState(null);
  const [catalog, setCatalog] = useState([]);
  const [commands,setCommands]=useState(null),[resourcesError,setResourcesError]=useState(''),[resourcesRevision,refreshResources]=useState(0);
  const [mcp, setMcp] = useState(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');
  const [skinId, setSkinId] = useState(currentSkinId() || 'quiet');
  const [wrap, setWrap] = useState(storedCodeWrap);
  const [showHidden, setShowHidden] = useState(false);
  const [provider, setProvider] = useState('');
  const [key, setKey] = useState('');
  const [name, setName] = useState(profile.name);
  const [theme, setTheme] = useState(() => localStorage.getItem('pi-theme') || 'system');
  const [fontSize, setFontSize] = useState(() => localStorage.getItem('pi-font-size') || 'medium');
  const [direction, setDirection] = useState(() => localStorage.getItem('pi-direction') || 'auto');
  const [clock, setClock] = useState(() => localStorage.getItem('pi-clock') || 'system');
  const [scale, setScale] = useState(() => normalizeScale(localStorage.getItem('pi-ui-scale')));
  const [shortcuts, setShortcuts] = useState(false);
  const [maximize, setMaximize] = useState(() => localStorage.getItem('pi-maximizeChatSpace') === 'true');
  const [centerLanding, setCenterLanding] = useState(() => localStorage.getItem('pi-centerFormOnLanding') !== 'false');
  const [replyHints,setReplyHints] = useState(hintMode);
  const [autoScroll, setAutoScroll] = useState(() => localStorage.getItem('pi-autoScroll') !== 'false');
  const [displayTitle, setDisplayTitle] = useState(() => localStorage.getItem('pi-displayTitle') !== 'false');
  const [keepAwake, setKeepAwake] = useState(() => localStorage.getItem('pi-keepAwake') === 'true');

  const applyScale = value => {
    const next = normalizeScale(value);
    setScale(next);
    localStorage.setItem('pi-ui-scale', String(next));
    applyUiScale(next);
    window.dispatchEvent(new Event('pi-preference-change'));
  };

  const persist = (key, value, apply) => {
    localStorage.setItem(key, value);
    apply?.(value);
    window.dispatchEvent(new Event('pi-preference-change'));
  };

  const pickFont = value => {
    setFontSize(value);
    persist('pi-font-size', value, applyMessageSize);
  };

  const pickDirection = value => {
    setDirection(value);
    const dir = value === 'rtl' ? 'rtl' : value === 'ltr' ? 'ltr' : '';
    if (dir) document.documentElement.setAttribute('dir', dir);
    else document.documentElement.removeAttribute('dir');
    persist('pi-direction', value);
  };

  const pickTheme = next => {
    setTheme(next);
    localStorage.setItem('pi-theme', next);
    const root = document.documentElement;
    const light = next === 'light';
    root.classList.toggle('dark', !light);
    root.classList.toggle('light', light);
    root.style.colorScheme = light ? 'light' : 'dark';
    window.dispatchEvent(new Event('pi-preference-change'));
  };

  const run = async fn => {
    setBusy(true);
    setError('');
    try { await fn(); } catch (problem) { setError(problem.message); } finally { setBusy(false); }
  };

  useEffect(() => {
    const api = bridge();
    void (async () => {
      try {
        const settings = await api?.getSettings?.();
        if (settings) setSnapshot(settings);
        const models = await request({ type: 'get_available_models' },sessionId||'new');
        const list = models?.models || models?.data?.models || [];
        if (Array.isArray(list)) setCatalog(list);
        const scoped = await api?.getModelScope?.();
        if (Array.isArray(scoped)) setScope(scoped);
        const trust = await api?.getTrust?.();
        setTrusted(trust?.trusted ?? null);
        const conn = await fetch('/api/pi/connections').then(r => r.json()).catch(() => null);
        if (conn) setMcp(conn);
      } catch (problem) { setError(problem.message); }
    })();
  }, []);

  useEffect(()=>{
    if(tab!=='resources')return;
    let active=true;setCommands(null);setResourcesError('');
    request({type:'get_commands'},sessionId||'new').then(result=>{
      if(!Array.isArray(result?.commands))throw Error('Pi не вернул список ресурсов для этого диалога.');
      if(active)setCommands(result.commands);
    }).catch(e=>{if(active)setResourcesError(e.message);});
    return()=>{active=false;};
  },[tab,sessionId,resourcesRevision]);

  useEffect(() => {
    const onKey = event => {
      if(event.key!=='Escape' || event.defaultPrevented)return;
      if(shortcuts)setShortcuts(false);else onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose,shortcuts]);

  const title = tabName(SECTIONS.find(item => item.id === tab));
  const searchable = SEARCHABLE.has(tab);
  const scopedCatalog = modelsInScope(catalog, scope);
  const selectedModelIds = scopedCatalog.map(modelId);
  const modelRows = (editModelScope && scope ? catalog : scopedCatalog).filter(model =>
    !query.trim() || `${modelId(model)} ${model.name || ''}`.toLowerCase().includes(query.trim().toLowerCase()),
  );
  const updateModelScope = id => void run(async () => {
    const next = selectedModelIds.includes(id) ? selectedModelIds.filter(item => item !== id) : [...selectedModelIds, id];
    if (!next.length) return;
    const api = bridge();
    const fresh = await api.getSettings();
    await api.saveSettings({ patch: { enabledModels: next }, revision: fresh.revision });
    setScope(next);
    window.dispatchEvent(new Event(MODEL_SCOPE_CHANGED));
  });

  const saveName = event => {
    event.preventDefault();
    void run(async () => {
      setNotice('');
      setName(onProfileName(name));
      setNotice('Имя сохранено.');
    });
  };
  const pickAvatar = event => {
    const file = event.currentTarget.files?.[0];
    event.currentTarget.value = '';
    if (!file) return;
    void run(async () => {
      setNotice('');
      onProfileAvatar(await avatarFromFile(file));
      setNotice('Аватарка обновлена.');
    });
  };

  return (
    <>
      <div className="fixed inset-0 bg-scrim pi-pref-backdrop" data-state="open" aria-hidden="true" style={{ pointerEvents: 'auto', zIndex: 130 }} onClick={onClose} />
      <div role="dialog" data-state="open" className="text-text-primary fixed pi-settings" tabIndex={-1} aria-labelledby="pi-settings-title" style={{ zIndex: 140, pointerEvents: 'auto' }}>
        <header className="pi-pref-head">
          <h2 id="pi-settings-title" className="font-theme-dialog-title font-theme-dialog-title-weight text-dialog-title text-(length:--theme-dialog-title-size) leading-(--theme-dialog-title-leading) tracking-tight">{t('Настройки','Settings')}</h2>
          <button type="button" className="pi-pref-config" onClick={() => void run(async () => { const problem = await bridge()?.openSettingsFolder?.(); if (problem) throw Error(problem); })}>
            <Icon name="folderOpen" size={15} />Папка конфигурации
          </button>
          <button type="button" className="pi-pref-close" aria-label="Закрыть настройки" onClick={onClose}>
            <Icon name="x" size={18} />
          </button>
        </header>

        <aside className="pi-pref-aside">
          <nav aria-label="Разделы настроек">
            {SECTIONS.map(section => (
              <button key={section.id} type="button" aria-current={tab === section.id ? 'page' : undefined} onClick={() => { setTab(section.id); setQuery(''); setNotice(''); }}>
                <Icon name={section.icon} size={17} />
                {tabName(section)}
              </button>
            ))}
          </nav>
        </aside>

        <div className="pi-pref-scroll" key={tab}>
          <div className="pi-pref-heading">
            <h2>{title}</h2>
            {searchable && (
              <label className="pi-pref-search">
                <Icon name="search" size={14} />
                <input aria-label="Поиск настроек" placeholder="Найти в разделе…" value={query} onChange={event => setQuery(event.target.value)} />
              </label>
            )}
          </div>

          {error && <p role="alert" className="px-1 text-[12px] text-text-destructive">{error}</p>}
          {notice && <p role="status" className="px-1 text-[12px] text-text-secondary">{notice}</p>}

          {tab === 'profile' && (
            <div className="space-y-5">
              <div className="pi-pref-profile">
                <span className="pi-profile-preview" aria-hidden="true"><UserAvatar profile={profile} /></span>
                <div className="min-w-0 flex-1">
                  <form className="pi-profile-name-form" onSubmit={saveName}>
                    <label htmlFor="pi-profile-name">Отображаемое имя</label>
                    <div className="flex flex-wrap items-center gap-2">
                      <input id="pi-profile-name" placeholder="Вы" autoComplete="off" maxLength={64} value={name} onChange={event => setName(event.target.value)} />
                      <button type="submit" className="pi-profile-action" disabled={busy || name === profile.name}>Сохранить</button>
                    </div>
                  </form>
                  <div className="mt-3 flex flex-wrap gap-2">
                    <label className="pi-profile-action cursor-pointer">
                      Сменить аватарку
                      <input type="file" accept="image/png,image/jpeg,image/webp,image/gif" className="sr-only" disabled={busy} onChange={pickAvatar} />
                    </label>
                    {profile.avatar && <button type="button" className="pi-profile-action" disabled={busy} onClick={() => void run(async () => { setNotice(''); onProfileAvatar(''); setNotice('Аватарка сброшена.'); })}>Сбросить аватарку</button>}
                  </div>
                  <p className="mt-2 text-text-secondary text-[12px]">Имя и аватарка сохраняются только на этом Mac.</p>
                </div>
              </div>
              <button type="button" className="pi-pref-row pi-pref-link-row" onClick={() => setShortcuts(true)}>Сочетания клавиш<span className="text-text-secondary">›</span></button>
            </div>
          )}

          {tab === 'interface' && (
            <div className="pi-pref-interface">
              <label className="pi-pref-row">
                Категория
                <select>
                  <option value="general">Общие</option>
                  <option value="chat">Чат</option>
                </select>
              </label>
              <div>
                <section className="mb-7">
                  <h3 className="mb-1 flex items-center gap-1.5 px-1 text-xs font-medium tracking-wide uppercase text-text-secondary">Appearance</h3>
                  <div className="text-text-primary overflow-hidden rounded-xl text-sm">
                    <div className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div id="theme-selector-label">Тема</div>
                        <SelectMenu value={theme} options={[{ value: 'system', label: 'Системная' }, { value: 'dark', label: 'Темная' }, { value: 'light', label: 'Светлая' }]} onPick={pickTheme} />
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div id="language-selector-label">{t('Язык интерфейса','Interface language')}</div>
                        <SelectMenu value={uiLocale().slice(0,2)} options={[{value:'ru',label:'Русский'},{value:'en',label:'English'}]} onPick={v=>persist('pi-language',v,lang=>{document.documentElement.lang=lang;})} />
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div id="font-size-selector-label">{t('Шрифт сообщений','Message font size')}</div>
                        <SelectMenu value={fontSize} options={[{ value: 'small', label: t('Мелкий','Small') }, { value: 'compact', label: t('Компактный','Compact') }, { value: 'medium', label: t('Средний','Medium') }, { value: 'large', label: t('Крупный','Large') }, { value: 'xlarge', label: t('Очень крупный','Extra large') }]} onPick={pickFont} />
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div id="ui-scale-selector-label">{t('Масштаб интерфейса','UI scale')}</div>
                        <div className="flex max-w-full flex-wrap items-center gap-2" role="group" aria-labelledby="ui-scale-selector-label">
                          <button type="button" className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm text-text-primary border bg-transparent hover:bg-surface-hover border-border-chrome size-9" aria-label="Decrease UI scale" onClick={() => applyScale(scale - 5)}><Icon name="minus" size={14} /></button>
                          <span className="text-text-primary w-12 text-center text-sm tabular-nums" aria-live="polite">{scale}%</span>
                          <button type="button" className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-lg text-sm text-text-primary border bg-transparent hover:bg-surface-hover border-border-chrome size-9" aria-label="Increase UI scale" onClick={() => applyScale(scale + 5)}><Icon name="plus" size={14} /></button>
                        </div>
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div id="chat-direction-label">Направление чата</div>
                        <SelectMenu value={direction} options={[{ value: 'auto', label: 'Авто' }, { value: 'ltr', label: 'Слева направо' }, { value: 'rtl', label: 'Справа налево' }]} onPick={pickDirection} />
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div id="clock-format-selector-label">{t('Формат часов','Clock format')}</div>
                        <SelectMenu value={clock} options={[{ value: 'system', label: 'Системный' }, { value: '24h', label: '24 часа' }, { value: '12h', label: '12 часов' }]} onPick={value => { setClock(value); persist('pi-clock', value); }} />
                      </div>
                    </div>
                  </div>
                </section>
                <section className="mb-7">
                  <h3 className="mb-1 flex items-center gap-1.5 px-1 text-xs font-medium tracking-wide uppercase text-text-secondary">Layout</h3>
                  <div className="text-text-primary overflow-hidden rounded-xl text-sm">
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div>Развернуть чат</div>
                        <LibreSwitch label="Развернуть чат" id="maximizeChatSpace" on={maximize} onChange={value => { setMaximize(value); persist('pi-maximizeChatSpace', String(value)); }} />
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div>Центрировать поле ввода чата на экране приветствия</div>
                        <LibreSwitch label="Центрировать поле ввода" id="centerFormOnLanding" on={centerLanding} onChange={value => { setCenterLanding(value); persist('pi-centerFormOnLanding', String(value)); }} />
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <label htmlFor="replyHints">Подсказка следующей реплики</label>
                        <select id="replyHints" value={replyHints} onChange={e=>{setReplyHints(e.target.value);persist('pi-replyHints',e.target.value);}}><option value="off">Выключена</option><option value="local">Локальная · без запроса</option><option value="model">Модель · отдельный запрос</option></select>
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div>Кнопка прокрутки в конец сообщения</div>
                        <LibreSwitch label="Кнопка прокрутки" id="autoScroll" on={autoScroll} onChange={value => { setAutoScroll(value); persist('pi-autoScroll', String(value)); }} />
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div>Show chat beside the sidebar on mobile</div>
                        <span className="text-text-secondary text-xs">Недоступно в desktop-режиме</span>
                      </div>
                    </div>
                  </div>
                </section>
                <section className="mb-7">
                  <h3 className="mb-1 flex items-center gap-1.5 px-1 text-xs font-medium tracking-wide uppercase text-text-secondary">Accessibility</h3>
                  <div className="text-text-primary overflow-hidden rounded-xl text-sm">
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div>Display chat title in tab</div>
                        <LibreSwitch label="Display chat title in tab" id="displayTitle" on={displayTitle} onChange={value => { setDisplayTitle(value); persist('pi-displayTitle', String(value)); }} />
                      </div>
                    </div>
                    <div className="px-4 py-3">
                      <div className="flex w-full flex-wrap items-center justify-between gap-2">
                        <div>Не отключать экран во время генерации ответа</div>
                        <LibreSwitch label="Не отключать экран" id="keepAwake" on={keepAwake} onChange={value => { setKeepAwake(value); persist('pi-keepAwake', String(value)); }} />
                      </div>
                    </div>
                  </div>
                </section>
              </div>
            </div>
          )}

          {tab === 'look' && (
            <div className="space-y-5">
              <AccentSettings skinId={skinId} />
              <button type="button" className="pi-ping-action" onClick={()=>{setTab('ping');setQuery('');}}>Открыть настройки питомца →</button>
              <fieldset className="pi-mascot-settings" aria-describedby="pi-mascot-description">
                <legend>{t('Маскот чата', 'Chat mascot')}</legend>
                <p id="pi-mascot-description">{t('Меняет логотип, индикатор работы и заставку нового диалога.', 'Changes the logo, activity indicator and new chat welcome screen.')}</p>
                <div className="pi-mascot-options">
                  {mascots.map(({ id, ru, en }) => (
                    <label className="pi-mascot-option" key={id}>
                      <input className="sr-only" type="radio" name="pi-mascot" value={id} checked={mascot === id} onChange={() => onMascot(id)} />
                      <Mascot id={id} size={38} preview animated={mascot === id} fallback={<img className="pi-mascot" src={brandIcon} alt="" width={30} height={30} />} />
                      <span>{t(ru, en)}</span>
                    </label>
                  ))}
                </div>
              </fieldset>
              <p className="text-text-secondary px-1 text-[13px]">Тема перекрашивает боковую колонку, чат и пузыри. Цвета одной палитры, не одна заливка на всё окно.</p>
              {skinGroups.map(([tone, groupTitle]) => (
                <section key={tone}>
                  <h3 className="text-text-secondary mb-2 px-1 text-[12px]">{groupTitle}</h3>
                  <div className="pi-pref-themes">
                    {skins.filter(item => item.tone === tone).map(skin => (
                      <button
                        key={skin.id}
                        type="button"
                        aria-pressed={skinId === skin.id}
                        onClick={() => { applySkin(skin.id); setSkinId(skin.id); }}
                        className="pi-pref-theme"
                      >
                        <span className="border-border-light flex h-[72px] overflow-hidden rounded-lg border">
                          <span className="w-[38%]" style={{ background: skin.swatch[0] }} />
                          <span className="relative flex-1" style={{ background: skin.swatch[1] }}>
                            <span className="absolute end-2 top-2 h-3 w-10 rounded-full" style={{ background: skin.swatch[2] }} />
                            <span className="absolute start-2 bottom-2 h-2 w-2 rounded-full" style={{ background: skin.swatch[3] }} />
                          </span>
                        </span>
                        <span className="mt-1.5 flex items-center justify-between px-0.5 text-[12px]">{skin.name}<span aria-hidden="true">{skinId === skin.id ? '✓' : ''}</span></span>
                      </button>
                    ))}
                  </div>
                </section>
              ))}
              <div className="pi-pref-row">
                <div>
                  <p className="text-[13px]">Переносить длинные строки кода</p>
                  <p className="text-text-secondary text-[11px]">Иначе блок кода прокручивается вбок</p>
                </div>
                <Switch label="Переносить длинные строки кода" on={wrap} onChange={next => { setWrap(next); applyCodeWrap(next); }} />
              </div>
            </div>
          )}

          {tab === 'chat' && (
            <section className="mb-6">
              <div className="mb-2 flex flex-wrap items-center justify-between gap-2 px-1">
                <h3 className="text-text-secondary text-[12px]">Модели в поле</h3>
                <button type="button" aria-pressed={editModelScope} disabled={!scope || !catalog.length} className="pi-run-action" onClick={() => setEditModelScope(value => !value)}>{editModelScope ? 'Показать выбранные' : 'Изменить список'}</button>
              </div>
              <p className="text-text-secondary mb-2 px-1 text-[11px]">{editModelScope ? 'Это каталог Pi: отдельные модели могут быть недоступны для твоего аккаунта. Оставь хотя бы одну модель в списке.' : 'Показаны только модели из текущего списка Pi, которые есть в каталоге.'}</p>
              <div className="bg-surface-secondary max-h-64 overflow-auto rounded-[10px]" aria-label="Список моделей">
                {modelRows.map((model, index) => {
                  const id = modelId(model), checked = selectedModelIds.includes(id);
                  return (
                    <label key={id} className={`flex items-center gap-3 px-4 py-2 text-[13px] ${index ? 'border-border-light border-t' : ''}`}>
                      {editModelScope && <input type="checkbox" checked={checked} disabled={busy || (checked && selectedModelIds.length === 1)} onChange={() => updateModelScope(id)} />}
                      {model.provider} · {model.name || model.id}
                    </label>
                  );
                })}
                {!modelRows.length && <p className="text-text-secondary px-4 py-3 text-[13px]">{scope && catalog.length ? 'Подходящих моделей нет.' : 'Список моделей ещё не загрузился.'}</p>}
              </div>
              <div className="pi-pref-row">
                <div>
                  <p className="text-[13px]">Доверять этой папке</p>
                  <p className="text-text-secondary text-[11px]">Pi загрузит настройки и навыки проекта и не будет спрашивать снова</p>
                </div>
                <Switch
                  label="Доверять этой папке"
                  on={trusted === true}
                  onChange={next => void run(async () => {
                    const result = await bridge()?.setTrust?.(next);
                    setTrusted(result?.trusted ?? next);
                    if (!bridge()?.reloadPi) setNotice('Доверие сохранено. Новые процессы Pi используют эту настройку.');
                  })}
                />
              </div>
              {bridge()?.reloadPi ? <button type="button" className="text-accent-primary mt-3 px-1 text-[13px] disabled:opacity-40" disabled={busy} onClick={() => void run(async () => { await bridge().reloadPi(); setNotice('Навыки и пакеты обновлены.'); })}>Обновить навыки и пакеты</button>
                : <p className="text-text-secondary mt-3 px-1 text-[11px]">После изменения навыков или пакетов перезапустите приложение, чтобы обновить процессы Pi.</p>}
            </section>
          )}

          {tab === 'connections' && (
            <>
              {bridge()?.gatewayStatus && <GatewaySetup />}
              {bridge()?.connectProviderKey && <section className="mb-6">
                <h3 className="text-text-secondary mb-2 px-4 text-[12px]">Ключ API</h3>
                <p className="text-text-secondary mb-3 px-4 text-[11px] leading-4">Ключ пишется в Pi и больше здесь не показывается. Провайдер, который уже входит через Pi, ключом не заменяется.</p>
                <button type="button" className="text-accent-primary mb-3 px-4 text-[13px]" onClick={() => void run(async () => { await bridge()?.openPiLogin?.(); setNotice('Открыт терминал Pi. Набери /login и выбери сервис.'); })}>Войти через терминал Pi</button>
                <form
                  className="bg-surface-secondary flex flex-wrap items-center gap-2 rounded-[10px] px-4 py-3"
                  onSubmit={event => {
                    event.preventDefault();
                    const name = provider.trim();
                    void run(async () => {
                      const result = await bridge()?.connectProviderKey?.(name, key);
                      setProvider(''); setKey('');
                      if (result?.reload === 'ready') onCredentialsChanged?.();
                      setNotice(result?.reload === 'deferred'
                        ? 'Ключ сохранён. После окончания работы обнови Pi кнопкой «Обновить навыки и пакеты».'
                        : 'Ключ записан в Pi.');
                      setSnapshot(await bridge()?.getSettings?.());
                    });
                  }}
                >
                  <input aria-label="Имя провайдера" placeholder="anthropic" value={provider} onChange={event => setProvider(event.target.value)} className="bg-surface-tertiary w-[140px] rounded-md px-2 py-1.5 text-[13px] outline-none" />
                  <input aria-label="Ключ API" type="password" placeholder="Ключ" autoComplete="off" value={key} onChange={event => setKey(event.target.value)} className="bg-surface-tertiary min-w-[180px] flex-1 rounded-md px-2 py-1.5 text-[13px] outline-none" />
                  <button type="submit" className="bg-text-primary text-surface-primary rounded-lg px-3 py-1.5 text-[13px] disabled:opacity-40" disabled={busy || provider.trim().length < 2 || key.trim().length < 8}>Подключить</button>
                </form>
              </section>}
              <section className="mb-6">
                <h3 className="text-text-secondary mb-2 px-4 text-[12px]">Провайдеры</h3>
                <div className="bg-surface-secondary overflow-hidden rounded-[10px]">
                  <div className="pi-pref-row"><p className="text-[13px]">Показать скрытые</p><Switch label="Показать скрытые" on={showHidden} onChange={setShowHidden} /></div>
                </div>
              </section>
              <section>
                <h3 className="text-text-secondary mb-2 px-4 text-[12px]">MCP · пользовательская конфигурация</h3>
                <p className="text-text-secondary mb-3 px-4 text-[11px]">Переключатели меняют mcp.json, но не разрывают подключения работающих чатов. Проверка живого соединения и добавление серверов пока доступны в Pi CLI.</p>
                <div className="bg-surface-secondary overflow-hidden rounded-[10px]">
                  {(mcp?.servers || []).filter(row => showHidden || !row.hidden).map(row => (
                    <div key={row.name} className="pi-pref-row">
                      <div>
                        <p className="text-[13px]">{row.name}</p>
                        <p className="text-text-secondary text-[11px]">{row.type} · {row.enabled ? 'Включён в конфиге' : 'Выключен'}</p>
                      </div>
                      <Switch
                        label={`MCP ${row.name}`}
                        on={row.enabled}
                        disabled={busy}
                        onChange={enabled => void run(async () => {
                          const response = await fetch('/api/pi/connections', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name: row.name, enabled, expectedRevision: mcp.revision }) });
                          const result = await response.json();
                          if (!response.ok) throw Error(result.error || 'Не удалось сохранить');
                          setMcp(result);
                          setNotice('Конфигурация сохранена с резервной копией. Работающие чаты не перезапущены. Изменение действует при следующем запуске Pi; проект может переопределять его.');
                        })}
                      />
                    </div>
                  ))}
                </div>
                <button className="text-accent-primary mt-3 px-4 text-[13px] disabled:opacity-40" disabled={busy} onClick={() => void run(async () => {
                  setSnapshot(await bridge()?.getSettings?.());
                  const conn = await fetch('/api/pi/connections').then(r => r.json()).catch(() => null);
                  if (conn) setMcp(conn);
                })}>Обновить конфигурацию</button>
              </section>
            </>
          )}

          {tab==='ping'&&<PingSettings characterId={petCharacter} onCharacter={onPetCharacter} desktop={petDesktop} nativeShortcutError={nativeShortcutError}/>}
          {tab==='resources'&&<ResourceSettings commands={commands} error={resourcesError} query={query}
            onRetry={()=>refreshResources(n=>n+1)} onCommand={text=>{onCommand(text);onClose();requestAnimationFrame(()=>document.querySelector('#prompt-textarea')?.focus());}}/>}
        </div>
        <button type="button" className="sr-only" tabIndex={-1} aria-hidden="true" />
      </div>

      {shortcuts && (
        <div className="fixed inset-0 z-[200] flex items-center justify-center bg-black/60" onClick={() => setShortcuts(false)}>
          <div className="pi-image-dialog" role="dialog" aria-label="Сочетания клавиш" onClick={event => event.stopPropagation()}>
            <div className="pi-image-dialog-bar">
              <span>Сочетания клавиш</span>
              <button type="button" aria-label="Закрыть" onClick={() => setShortcuts(false)}><Icon name="x" size={18} /></button>
            </div>
            <ul className="text-text-primary text-sm" style={{ minWidth: 320 }}>
              {[['⌘ ⇧ O', 'Новый диалог'], ['⌘ J', 'Терминал'], ['Enter', 'Отправить'], ['Shift + Enter', 'Перенос строки'], ['Esc', 'Закрыть окно']].map(([key, label]) => (
                <li key={key} className="flex items-center justify-between gap-6 py-1.5">
                  <span>{label}</span>
                  <kbd className="bg-surface-secondary rounded px-2 py-0.5 text-[11px]">{key}</kbd>
                </li>
              ))}
            </ul>
          </div>
        </div>
      )}
    </>
  );
}
