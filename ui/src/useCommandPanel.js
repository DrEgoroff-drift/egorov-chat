import { useCallback, useRef, useState } from 'react';
import { request } from './api';

const empty = { draft: '', result: null, busy: false, stopping: false, include: false };

export default function useCommandPanel(sessionId, workspace) {
  const [open, setOpen] = useState(false);
  const toggle = useCallback(() => setOpen(old => !old), []);
  const [panels, setPanels] = useState(() => new Map());
  const inFlight = useRef(new Set());
  const key = sessionId || `new:${workspace}`;
  const target = sessionId || 'new';
  const panel = panels.get(key) || empty;
  const update = patch => setPanels(old => new Map(old).set(key, { ...empty, ...old.get(key), ...patch }));

  const prepare = command => {
    setOpen(true);
    if (inFlight.current.has(key)) return;
    if (panel.draft.trim() && panel.draft !== panel.result?.command && panel.draft !== command &&
        !window.confirm('Заменить неотправленную команду в терминале?')) return;
    update({ draft: command, include: false });
  };

  const run = async () => {
    const { draft: command, include } = panel;
    if (!command.trim() || inFlight.current.has(key)) return;
    inFlight.current.add(key);
    update({ busy: true, result: null, stopError: '' });
    try {
      const result = await request({ type: 'bash', command, excludeFromContext: !include }, target);
      update({ result: { ...result, command } });
    } catch (error) {
      update({ result: { error: error.message, command } });
    } finally {
      inFlight.current.delete(key);
      update({ busy: false, stopping: false });
    }
  };

  const stop = async () => {
    if (!inFlight.current.has(key) || panel.stopping) return;
    update({ stopping: true, stopError: '' });
    try { await request({ type: 'abort_bash' }, target); }
    catch (error) { update({ stopping: false, stopError: error.message }); }
  };

  return {
    ...panel, open, prepare, run, stop,
    toggle, close: () => setOpen(false),
    setDraft: draft => update({ draft }), setInclude: include => update({ include }),
  };
}
