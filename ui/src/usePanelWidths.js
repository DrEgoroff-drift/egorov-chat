import { useEffect, useState } from 'react';

function useStoredWidth(key, fallback) {
  const [width, setWidth] = useState(() => Number(localStorage.getItem(key)) || fallback);
  useEffect(() => { localStorage.setItem(key, String(width)); }, [key, width]);
  return [width, setWidth];
}

export default function usePanelWidths(tasksOpen, collapsed) {
  const [viewport, setViewport] = useState(() => window.innerWidth);
  useEffect(() => {
    const sync = () => setViewport(window.innerWidth);
    window.addEventListener('resize', sync);
    return () => window.removeEventListener('resize', sync);
  }, []);
  const [left, setLeft] = useStoredWidth('pi-sidebar-width', 331);
  const [right, setRight] = useStoredWidth('pi-tasks-width', 376);
  const overlay = viewport <= 1000;
  const twoPanels = tasksOpen && !collapsed && !overlay;
  const bounds = (saved, minimum, fraction, onWidth) => {
    const min = Math.min(minimum, Math.floor(viewport * fraction));
    const max = Math.min(537, Math.floor(viewport * fraction));
    return { width: Math.max(min, Math.min(saved, max)), min, max, onWidth };
  };
  return {
    left: bounds(left, 224, twoPanels ? .32 : .44, setLeft),
    right: bounds(right, 288, overlay ? .9 : twoPanels ? .35 : .44, setRight),
    overlay,
  };
}
