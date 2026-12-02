export const ACCENT_KEY = 'pi:accents';
export const accentPresets = [
  { id: 'mint', name: 'Мята', dark: '#72dec1', light: '#087b66' },
  { id: 'ice', name: 'Лёд', dark: '#8bc5ff', light: '#2563ab' },
  { id: 'lilac', name: 'Сирень', dark: '#c9adff', light: '#7145ad' },
  { id: 'amber', name: 'Янтарь', dark: '#f2be6e', light: '#925b10' },
  { id: 'coral', name: 'Коралл', dark: '#ff9a91', light: '#a23d4a' },
];

const baseCode = {
  dark: { comment:'#87958f', link:'#9ecb8f', string:'#b7d4a8', number:'#e0c07a', title:'#8fc7d8', type:'#d8b4d0', meta:'#c0a5e0', deletion:'#e08c8c' },
  light: { comment:'#53635d', link:'#31613b', string:'#405f31', number:'#855212', title:'#256479', type:'#7b416e', meta:'#69408d', deletion:'#a13443' },
};

export function normalizeHex(value) {
  if (typeof value !== 'string') return null;
  const clean = value.trim().toLowerCase().replace(/^#/, '');
  if (/^[a-f0-9]{3}$/.test(clean)) return `#${[...clean].map(c=>c+c).join('')}`;
  return /^[a-f0-9]{6}$/.test(clean) ? `#${clean}` : null;
}

function normalizeChoice(value) {
  if (accentPresets.some(preset => preset.id === value)) return value;
  return normalizeHex(value) || 'theme';
}
export function readAccentChoices(storage = localStorage) {
  let value;
  try { value = JSON.parse(storage.getItem(ACCENT_KEY)); } catch { /* Ignore old/corrupt preferences. */ }
  return { dark: normalizeChoice(value?.dark), light: normalizeChoice(value?.light) };
}

const hex = color => color.match(/\w{2}/g).map(n => parseInt(n,16));
const rgb = color => color.split(' ').map(Number);
const serialize = color => color.join(' ');
const asHex = color => `#${color.map(n=>n.toString(16).padStart(2,'0')).join('')}`;
const mix = (a,b,amount) => a.map((n,i)=>Math.round(n+(b[i]-n)*amount));
const luminance = color => color.map(value => value/255).map(value=>value<=.04045?value/12.92:((value+.055)/1.055)**2.4).reduce((sum,value,i)=>sum+value*[.2126,.7152,.0722][i],0);
function contrast(a,b) {
  const values=[luminance(a),luminance(b)];
  return (Math.max(...values)+.05)/(Math.min(...values)+.05);
}
function readable(color, backgrounds, tone) {
  const target = tone === 'dark' ? [255,255,255] : [0,0,0];
  for (let i=0;i<=100;i+=2) {
    const candidate = mix(color,target,i/100);
    if (backgrounds.every(bg => contrast(candidate,bg) >= 4.5)) return candidate;
  }
  return target;
}

export function accentTone(skin) {
  return skin.tone === 'light' || skin.id === 'white' ? 'light' : 'dark';
}

export function accentPalette(skin, choice) {
  const tone = accentTone(skin);
  const option = normalizeChoice(choice);
  const original = rgb(skin.vars['--accent-primary']);
  const selected = option === 'theme' ? original : hex(accentPresets.find(p=>p.id===option)?.[tone] || option);
  const codeBackground = rgb(skin.vars['--surface-code-body']);
  const surfaces = [codeBackground, rgb(skin.vars['--surface-code']), rgb(skin.vars['--surface-user-message'])];
  const accent = readable(selected, surfaces, tone);
  const darkInk = [15,18,24], lightInk = [255,255,255];
  const ink = contrast(selected,darkInk) >= contrast(selected,lightInk) && contrast(selected,darkInk) >= 4.5 ? darkInk
    : contrast(selected,lightInk) >= 4.5 ? lightInk : [0,0,0];
  const palette = Object.fromEntries(Object.entries(baseCode[tone]).map(([role, base]) => {
    const tint = option !== 'theme' && !['deletion','comment'].includes(role);
    const color = tint ? mix(hex(base), selected, role === 'link' ? 1 : .38) : hex(base);
    return [`--pi-syntax-${role}`, serialize(readable(color, [codeBackground], tone))];
  }));
  return {
    color: asHex(selected),
    vars: {
      ...palette, '--pi-accent-fill': serialize(selected), '--pi-accent-ink': serialize(ink),
      '--accent-primary': serialize(accent), '--accent-primary-hover': serialize(accent), '--link': serialize(accent), '--link-hover': serialize(accent),
      '--surface-submit': serialize(selected), '--surface-submit-hover': serialize(selected), '--focus-outline': serialize(accent), '--focus-control': serialize(accent),
    },
  };
}
