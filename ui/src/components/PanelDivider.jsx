import { useEffect, useRef, useState } from 'react';

export default function PanelDivider({ side, label, width, min, max, onWidth, className = '' }) {
  const drag = useRef(null);
  const [dragging, setDragging] = useState(false);
  const direction = side === 'left' ? 1 : -1;
  const resize = value => onWidth(Math.min(max, Math.max(min, Math.round(value))));
  useEffect(() => () => drag.current?.(), []);
  return (
    <div
      className={`pi-panel-divider ${className}`}
      role="separator" aria-label={label} aria-orientation="vertical"
      aria-valuemin={min} aria-valuemax={max} aria-valuenow={width}
      tabIndex={0} data-side={side} data-dragging={dragging || undefined}
      onPointerDown={event => {
        if (event.button !== 0 || drag.current) return;
        event.preventDefault();
        const { pointerId, clientX } = event;
        event.currentTarget.setPointerCapture(pointerId);
        const move = next => { if (next.pointerId === pointerId) resize(width + direction * (next.clientX - clientX)); };
        const cleanup = () => {
          window.removeEventListener('pointermove', move);
          window.removeEventListener('pointerup', end);
          window.removeEventListener('pointercancel', end);
          window.removeEventListener('blur', end);
          drag.current = null;
        };
        const end = next => {
          if (next.type !== 'blur' && next.pointerId !== pointerId) return;
          cleanup();
          setDragging(false);
        };
        drag.current = cleanup;
        window.addEventListener('pointermove', move);
        window.addEventListener('pointerup', end);
        window.addEventListener('pointercancel', end);
        window.addEventListener('blur', end);
        setDragging(true);
      }}
      onKeyDown={event => {
        const delta = (event.shiftKey ? 32 : 12) * direction;
        const next = { ArrowLeft: width - delta, ArrowRight: width + delta, Home: min, End: max }[event.key];
        if (next == null) return;
        event.preventDefault();
        resize(next);
      }}
    />
  );
}
