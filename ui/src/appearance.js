// UI scale changes rem units; never zoom the viewport or individual portal hosts.
export function normalizeScale(value) {
  const n = Number(value);
  return Number.isFinite(n) && n > 0 ? Math.max(80, Math.min(130, n)) : 100;
}

export function applyUiScale(value) {
  document.documentElement.style.setProperty('--ui-scale', String(normalizeScale(value) / 100));
}

const messageSizes = { small: '0.75rem', compact: '0.875rem', medium: '1rem', large: '1.125rem', xlarge: '1.25rem' };
export function applyMessageSize(value) {
  document.documentElement.style.setProperty('--markdown-font-size', messageSizes[value] || messageSizes.medium);
}
