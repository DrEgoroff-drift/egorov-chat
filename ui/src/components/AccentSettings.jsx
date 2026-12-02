import { useState } from 'react';
import { accentPalette, accentPresets, accentTone, normalizeHex, readAccentChoices } from '../accents';
import { saveAccentChoices, skins } from '../skins';
import { t } from '../api';

export default function AccentSettings({ skinId }) {
  const skin = skins.find(item => item.id === skinId) || skins[0];
  const currentTone = accentTone(skin);
  const [editingTone, setEditingTone] = useState(null);
  const [choices, setChoices] = useState(readAccentChoices);
  const [draft, setDraft] = useState(null);
  const [error, setError] = useState('');
  const tone = editingTone || currentTone;
  const sampleSkin = tone === currentTone ? skin : skins.find(item=>item.id === (tone === 'light' ? 'mist' : 'quiet'));
  const active = accentPalette(sampleSkin, choices[tone]);
  const typed = draft ?? active.color;
  const pick = choice => {
    const next = { ...choices, [tone]: choice };
    try {
      saveAccentChoices(next);
      setChoices(next); setDraft(null); setError('');
    } catch { setError(t('Не удалось сохранить цвет.', 'Could not save the color.')); }
  };
  const saveHex = event => {
    event.preventDefault();
    const color = normalizeHex(typed);
    if (!color) { setError(t('Укажите HEX, например #8BC5FF.', 'Enter a HEX color, e.g. #8BC5FF.')); return; }
    pick(color);
  };
  const style = Object.fromEntries(Object.entries(active.vars).filter(([key])=>key.startsWith('--pi-') || key === '--accent-primary'));
  style['--pi-sample-bg'] = sampleSkin.vars['--surface-code-body'];
  style['--pi-sample-text'] = sampleSkin.vars['--text-primary'];
  const options = [{ id:'theme', name:t('По теме','Theme default') }, ...accentPresets];

  return (
    <section className="pi-accent-settings" aria-labelledby="pi-accent-title">
      <header>
        <div><h3 id="pi-accent-title">{t('Акцент и подсветка', 'Accent and highlighting')}</h3>
          <p>{t('Цвет ссылок, кнопок и подсветки в блоках Markdown и кода.', 'Color for links, buttons, and Markdown and code highlighting.')}</p></div>
        <div className="pi-accent-modes" role="group" aria-label={t('Палитра для темы', 'Palette for theme')}>
          {[['dark',t('Тёмная','Dark')],['light',t('Светлая','Light')]].map(([id,label]) => <button key={id} type="button" aria-pressed={tone===id} onClick={()=>{setEditingTone(id);setDraft(null);setError('');}}>{label}</button>)}
        </div>
      </header>
      <div className="pi-accent-options" role="group" aria-label={t('Пресеты акцента', 'Accent presets')}>
        {options.map(({id,name})=><button key={id} type="button" aria-pressed={choices[tone]===id} onClick={()=>pick(id)}><i aria-hidden="true" data-default={id==='theme' || undefined} style={{'--pi-chip-color':accentPalette(sampleSkin,id).color}} />{name}</button>)}
      </div>
      <form className="pi-accent-custom" onSubmit={saveHex}>
        <div className="pi-accent-color-field">
          <input type="color" title={t('Выбрать свой цвет','Choose a custom color')} aria-label={t('Свой цвет акцента', 'Custom accent color')} value={normalizeHex(typed)||active.color} onChange={event=>pick(event.target.value)} />
          <input className="pi-accent-hex" aria-label={t('HEX цвета акцента', 'Accent color HEX')} type="text" spellCheck={false} maxLength={7} value={typed} onChange={event=>{setDraft(event.target.value);setError('');}} />
        </div>
        <button type="submit" className="pi-run-action" disabled={draft===null}>{t('Применить HEX','Apply HEX')}</button>
      </form>
      {error && <p className="pi-accent-error" role="alert">{error}</p>}
      <div className="pi-accent-preview" aria-label={t('Пример подсветки','Highlight preview')} style={style}>
        <code><span className="hljs-bullet">1.</span> <span className="hljs-link">[{t('Ссылка','Link')}]</span> <span className="hljs-string">(https://example.com)</span></code>
        <span className="pi-accent-preview-button">{t('Выполнить','Run')}</span>
      </div>
      {tone !== currentTone && <p>{t('Цвет применится, когда выберешь скин с этой яркостью.', 'The color applies when you select a skin with this brightness.')}</p>}
    </section>
  );
}
