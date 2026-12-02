// Порт skins.ts из текущего интерфейса: те же палитры и те же переменные.
// Без них фон, пузырь и composer становятся серыми — это и было видно на первом сравнении.
import { ACCENT_KEY, accentPalette, accentTone, readAccentChoices } from './accents.js';

const KEY = 'egorov-skin';

function palette(parts) {
  return {
    '--page-canvas': parts.canvas,
    '--surface-primary': parts.canvas,
    '--surface-primary-alt': parts.sidebar,
    '--surface-primary-contrast': parts.canvas,
    '--surface-secondary': parts.card,
    '--surface-secondary-alt': parts.card,
    '--surface-tertiary': parts.bubble,
    '--surface-tertiary-alt': parts.bubble,
    '--surface-hover': parts.hover,
    '--surface-hover-alt': parts.hover,
    '--surface-pressed': parts.selected,
    '--surface-active': parts.selected,
    '--surface-active-alt': parts.selected,
    '--surface-chat': parts.canvas,
    '--surface-user-message': parts.bubble,
    '--surface-sidebar': parts.sidebar,
    '--surface-dialog': parts.card,
    '--surface-composer': parts.card,
    '--surface-composer-hover': parts.hover,
    '--surface-code': parts.card,
    '--surface-code-body': parts.canvas,
    '--surface-code-inline': parts.hover,
    '--surface-nav-hover': parts.hover,
    '--surface-nav-selected': parts.selected,
    '--header-primary': parts.canvas,
    '--header-hover': parts.hover,
    '--header-button-hover': parts.hover,
    '--text-primary': parts.text,
    '--text-secondary': parts.muted,
    '--text-secondary-alt': parts.muted,
    '--text-tertiary': parts.muted,
    '--text-muted': parts.muted,
    '--dialog-title': parts.text,
    '--badge-label': parts.text,
    '--border-light': parts.line,
    '--border-medium': parts.line,
    '--border-heavy': parts.line,
    '--accent-primary': parts.accent,
    '--accent-primary-hover': parts.accent,
    '--link': parts.accent,
    '--link-hover': parts.accent,
    '--prose-bullet': parts.muted,
    '--prose-quote-bar': parts.line,
    '--ring-primary': parts.line,
    '--focus-outline': parts.text,
    '--focus-control': parts.text,
    '--button-primary': parts.text,
    '--text-inverted': parts.canvas,
    '--surface-inverted': parts.text,
    '--surface-submit': parts.accent,
    '--surface-submit-hover': parts.accent,
    '--shimmer-base': parts.text,
  };
}

export const skins = [
  {
    id: 'quiet', name: 'Тишина', tone: 'dark',
    swatch: ['#141716', '#171a19', '#262e29', '#72dec1'],
    vars: palette({ sidebar: '20 23 22', selected: '33 43 37', hover: '28 36 32', canvas: '23 26 25', bubble: '38 46 41', card: '32 39 34', text: '226 232 228', muted: '133 147 139', line: '42 48 44', accent: '114 222 193' }),
  },
  {
    id: 'coal', name: 'Уголь', tone: 'dark',
    swatch: ['#241e1a', '#1c1b1a', '#4a3b2e', '#d6a15a'],
    vars: palette({ sidebar: '36 30 26', selected: '62 48 38', hover: '48 40 34', canvas: '28 27 26', bubble: '74 59 46', card: '38 36 34', text: '242 236 228', muted: '168 158 146', line: '62 56 50', accent: '214 161 90' }),
  },
  {
    id: 'dusk', name: 'Сумерки', tone: 'dark',
    swatch: ['#111b30', '#16181c', '#2a3d5c', '#7dbaf0'],
    vars: palette({ sidebar: '17 27 48', selected: '36 58 96', hover: '28 44 74', canvas: '22 24 28', bubble: '42 62 96', card: '30 33 40', text: '226 232 240', muted: '148 160 178', line: '48 56 70', accent: '125 186 240' }),
  },
  {
    id: 'pine', name: 'Хвоя', tone: 'dark',
    swatch: ['#10241e', '#161817', '#2c4a3c', '#82c49a'],
    vars: palette({ sidebar: '16 36 30', selected: '28 62 50', hover: '22 50 40', canvas: '22 24 23', bubble: '44 74 60', card: '30 34 32', text: '230 236 232', muted: '150 164 156', line: '46 54 50', accent: '130 196 154' }),
  },
  {
    id: 'paper', name: 'Бумага', tone: 'light',
    swatch: ['#ece2d2', '#fcfaf6', '#ecdcc4', '#a65412'],
    vars: palette({ sidebar: '236 226 210', selected: '214 190 156', hover: '224 208 182', canvas: '252 250 246', bubble: '236 220 196', card: '255 252 248', text: '42 36 30', muted: '110 98 84', line: '220 206 186', accent: '166 84 18' }),
  },
  {
    id: 'mist', name: 'Туман', tone: 'light',
    swatch: ['#dce6f0', '#f8fafc', '#d6e4f0', '#0e6296'],
    vars: palette({ sidebar: '220 230 240', selected: '186 206 224', hover: '204 218 230', canvas: '248 250 252', bubble: '214 228 240', card: '255 255 255', text: '24 36 52', muted: '90 108 128', line: '196 208 220', accent: '14 98 150' }),
  },
  {
    id: 'sage', name: 'Шалфей', tone: 'light',
    swatch: ['#d6e6da', '#f7faf7', '#d2e4d6', '#246844'],
    vars: palette({ sidebar: '214 230 218', selected: '176 206 184', hover: '196 218 202', canvas: '247 250 247', bubble: '210 228 214', card: '255 255 255', text: '24 42 32', muted: '86 108 94', line: '190 208 196', accent: '36 104 68' }),
  },
  {
    id: 'black', name: 'Чёрный', tone: 'plain',
    swatch: ['#000000', '#0e0e0e', '#242424', '#ffffff'],
    vars: palette({ sidebar: '0 0 0', selected: '38 38 38', hover: '24 24 24', canvas: '14 14 14', bubble: '36 36 36', card: '22 22 22', text: '245 245 245', muted: '160 160 160', line: '48 48 48', accent: '255 255 255' }),
  },
  {
    id: 'white', name: 'Белый', tone: 'plain',
    swatch: ['#f5f5f5', '#ffffff', '#ececec', '#111111'],
    vars: palette({ sidebar: '245 245 245', selected: '226 226 226', hover: '235 235 235', canvas: '255 255 255', bubble: '236 236 236', card: '250 250 250', text: '12 12 12', muted: '90 90 90', line: '220 220 220', accent: '17 17 17' }),
  },
];

export const currentSkinId = () => localStorage.getItem(KEY) || '';

function paintSkin(skin, choices = readAccentChoices()) {
  const root = document.documentElement;
  const tone = accentTone(skin);
  root.dataset.egorovSkin = skin.id;
  root.dataset.egorovTone = tone;
  root.style.colorScheme = tone;
  const vars = { ...skin.vars, ...accentPalette(skin, choices[tone]).vars };
  let style = document.getElementById('egorov-skin');
  if (!style) {
    style = document.createElement('style');
    style.id = 'egorov-skin';
    document.head.appendChild(style);
  }
  const declarations = Object.entries(vars).map(([name, value]) => `${name}: ${value} !important;`).join('');
  style.textContent = `html[data-egorov-skin="${skin.id}"]{${declarations}}`;
}

export function applySkin(id) {
  const skin = skins.find(item => item.id === id);
  if (!skin) return;
  localStorage.setItem(KEY, skin.id);
  void Promise.resolve(window.piDesktop?.setSkin?.(skin.id)).catch(() => {});
  paintSkin(skin);
}

export function saveAccentChoices(choices) {
  localStorage.setItem(ACCENT_KEY, JSON.stringify(choices));
  const skin = skins.find(item => item.id === document.documentElement.dataset.egorovSkin) || skins[0];
  paintSkin(skin);
}

export function applyCodeWrap(on) {
  localStorage.setItem('egorov-code-wrap', on ? '1' : '0');
  document.documentElement.dataset.egorovWrap = on ? 'on' : 'off';
}

export function storedCodeWrap() {
  return localStorage.getItem('egorov-code-wrap') === '1';
}

export function applyStoredSkin() {
  const local = skins.find(item => item.id === currentSkinId());
  paintSkin(local || skins[0]);
  applyCodeWrap(storedCodeWrap());
  if (local) return;
  void Promise.resolve(window.piDesktop?.getSkin?.()).then(saved => {
    const skin = skins.find(item => item.id === saved);
    if (skin && !currentSkinId()) { localStorage.setItem(KEY, skin.id); paintSkin(skin); }
  }).catch(() => {});
}

export const skinGroups = [
  ['dark', 'Тёмные'],
  ['light', 'Светлые'],
  ['plain', 'Чёрный и белый'],
];
