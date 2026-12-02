export const MODEL_SCOPE_CHANGED = 'pi-model-scope-change';
export const modelId = model => `${model.provider}/${model.id}`;

export function modelsInScope(catalog, scope) {
  // Until preferences are loaded, don't flash the unfiltered catalogue.
  if (!Array.isArray(scope)) return [];
  if (!scope.length) return catalog;
  const selected = new Map();
  for (const entry of scope) {
    if (typeof entry !== 'string' || !entry.trim()) continue;
    const pattern = entry.trim().replace(/:(?:off|minimal|low|medium|high|xhigh)$/, '');
    const matcher = /[*?]/.test(pattern)
      ? new RegExp('^' + pattern.split(/([*?])/).map(part => part === '*' ? '.*' : part === '?' ? '.' : part.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('') + '$', 'i')
      : null;
    for (const model of catalog) {
      const id = modelId(model);
      if (matcher ? matcher.test(id) || (!pattern.includes('/') && matcher.test(model.id)) : pattern === id || pattern === model.id) selected.set(id, model);
    }
  }
  return [...selected.values()];
}
