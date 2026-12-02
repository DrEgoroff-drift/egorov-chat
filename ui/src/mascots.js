export const MASCOT_KEY = 'pi-mascot';
export const DEFAULT_MASCOT = 'default';

export const mascots = [
  { id: DEFAULT_MASCOT, ru: 'Классика', en: 'Classic' },
  { id: 'orb', ru: 'Орбита', en: 'Orbit' },
  { id: 'flare', ru: 'Вспышка', en: 'Flare' },
  { id: 'pixel', ru: 'Пиксель', en: 'Pixel' },
  { id: 'dolphin', ru: 'Дельфин', en: 'Dolphin' },
  { id: 'mermaid', ru: 'Флюкс · русалка', en: 'Flux · Mermaid' },
  { id: 'loop', ru: 'Петля', en: 'Loop' },
  { id: 'kitsune', ru: 'Кэш · кицунэ', en: 'Cache · Kitsune' },
  { id: 'owl', ru: 'Кернел · сова', en: 'Kernel · Owl' },
  { id: 'hedgehog', ru: 'Стек · ёж', en: 'Stack · Hedgehog' },
];

const alternateIds = new Set(mascots.slice(1).map(({ id }) => id));
export const normalizeMascot = value => alternateIds.has(value) ? value : DEFAULT_MASCOT;
export const brandIcon = '/assets/egorov-wordmark-icon.svg';

export function mascotAsset(id) {
  return alternateIds.has(id) ? `/assets/mascots/${id}-mark.svg` : null;
}
