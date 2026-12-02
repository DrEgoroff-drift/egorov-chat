const integers = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 0, useGrouping: 'always' });
const decimals = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });
const number = (value, format) => Number.isFinite(value) && value >= 0 ? format.format(value) : '—';

export function sessionMetrics(stats, speed) {
  const tokens = stats?.tokens;
  const read = tokens?.cacheRead ?? 0;
  const input = (tokens?.input ?? 0) + read + (tokens?.cacheWrite ?? 0);
  const context = number(stats?.contextUsage?.percent, decimals);
  return {
    steps: number(stats?.toolCalls, integers),
    tokens: number(tokens?.total, integers),
    cache: input > 0 ? `${integers.format(100 * read / input)}%` : '—',
    context: context === '—' ? context : `${context}%`,
    speed: Number.isFinite(speed) && speed > 0 ? `${decimals.format(speed)} ток/с` : '—',
  };
}
