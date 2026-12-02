import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons';

// Пикер модели/уровня: меню порталом в body, позиция считается от кнопки.
export default function Picker({ label, value, fallbackLabel, options, disabled, disabledReason, onPick }) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState(null);
  const root = useRef(null);
  const menu = useRef(null);

  const measure = () => {
    const button = root.current?.querySelector('button');
    if (!button) return;
    const rect = button.getBoundingClientRect();
    setPlace({ top: rect.top - 6, right: Math.max(8, window.innerWidth - rect.right) });
  };

  useLayoutEffect(() => {
    if (!open) return;
    measure();
    const follow = () => measure();
    window.addEventListener('resize', follow);
    window.addEventListener('scroll', follow, true);
    return () => {
      window.removeEventListener('resize', follow);
      window.removeEventListener('scroll', follow, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const close = event => {
      const target = event.target;
      if (root.current?.contains(target) || menu.current?.contains(target)) return;
      setOpen(false);
    };
    const escape = event => { if (event.key === 'Escape') setOpen(false); };
    document.addEventListener('mousedown', close);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', close);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  useEffect(() => { if (disabled) setOpen(false); }, [disabled]);

  const current = options.find(option => option.value === value)?.label || fallbackLabel || label;

  return (
    <div className="pi-picker" ref={root}>
      <button
        type="button"
        className="pi-picker-button"
        aria-haspopup="listbox"
        aria-expanded={open && !disabled}
        aria-label={label}
        title={disabled ? disabledReason : undefined}
        disabled={disabled}
        onMouseDown={event => event.stopPropagation()}
        onClick={() => setOpen(shown => !shown)}
      >
        <span>{label === 'Model' ? current.replace(/^[^·]+ · /, '') : current}</span>
        <Icon name="chevronDown" size={11} />
      </button>
      {open && !disabled && place && createPortal(
        <div ref={menu} className="pi-picker-menu" role="listbox" aria-label={label} style={{ top: place.top, right: place.right, transform: 'translateY(-100%)' }}>
          {options.map(option => (
            <button
              type="button"
              role="option"
              aria-selected={option.value === value}
              key={option.value}
              onMouseDown={event => {
                event.preventDefault();
                event.stopPropagation();
                setOpen(false);
                if (!disabled) onPick(option.value);
              }}
            >
              <span>{option.value === value ? '✓' : ''}</span>
              {option.label}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
