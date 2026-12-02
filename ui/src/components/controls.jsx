import { useEffect, useId, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons';

const COMBO = 'border-border-control text-text-primary hover:bg-surface-hover relative inline-flex items-center justify-between border bg-transparent py-2 text-sm transition-all duration-200 ease-in-out rounded-theme-control hover:text-text-primary disabled:hover:text-text-primary focus-visible:outline-theme-focus focus-visible:outline-offset-theme-focus focus-visible:outline-focus-outline disabled:cursor-not-allowed disabled:opacity-50 disabled:hover:bg-transparent w-fit max-w-full gap-2 px-3';

export function Switch({ on, disabled, label, onChange }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!on)}
      className={`relative h-[22px] w-[38px] shrink-0 rounded-full transition-colors ${on ? 'bg-[#34c759]' : 'bg-surface-active'} disabled:opacity-40`}
    >
      <span className={`absolute top-[2px] h-[18px] w-[18px] rounded-full bg-white shadow transition-[left] ${on ? 'left-[18px]' : 'left-[2px]'}`} />
    </button>
  );
}

// Переключатель из настроек LibreChat: другой размер и обводка, чем у наших строк.
export function LibreSwitch({ on, label, id, onChange, disabled = false }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={on}
      data-state={on ? 'checked' : 'unchecked'}
      value="on"
      className="touch:before:h-theme-control-touch touch:before:w-theme-control-touch before:h-theme-target before:min-w-theme-target relative before:absolute before:top-1/2 before:left-1/2 before:w-full before:-translate-x-1/2 before:-translate-y-1/2 peer focus-visible:ring-focus-control focus-visible:ring-offset-surface-primary data-[state=checked]:bg-surface-inverted data-[state=unchecked]:bg-switch-unchecked h-theme-switch w-theme-switch inline-flex shrink-0 cursor-pointer rounded-full border-2 border-transparent transition-colors focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-hidden disabled:cursor-not-allowed disabled:opacity-50 ms-4"
      id={id}
      disabled={disabled}
      aria-label={label}
      onClick={() => onChange?.(!on)}
    >
      <span
        data-state={on ? 'checked' : 'unchecked'}
        className="bg-switch-thumb size-theme-switch-thumb data-[state=checked]:translate-x-theme-switch-travel pointer-events-none block rounded-full shadow-lg ring-0 transition-transform data-[state=unchecked]:translate-x-0"
      />
    </button>
  );
}

export function Combo({ label, value, id, onClick, expanded, onKeyDown, active }) {
  return (
    <button type="button" role="combobox" aria-expanded={expanded ?? false} aria-haspopup="listbox" className={COMBO} aria-labelledby={`${label || ''} ${id}-value`.trim()} aria-controls={expanded ? `${id}-listbox` : undefined} aria-activedescendant={expanded ? `${id}-opt-${active}` : undefined} onClick={onClick} onKeyDown={onKeyDown}>
      <div className="flex min-w-0 items-center gap-2 w-full">
        <span id={`${id}-value`} className="block truncate">{value}</span>
      </div>
      <span aria-hidden="true" className="shrink-0" style={{ width: '1em', height: '1em', pointerEvents: 'none' }}>
        <Icon name="chevronDown" size={14} />
      </span>
    </button>
  );
}

// Выпадающий список в стиле LibreChat: те же классы popover-ui/select-item.
export function SelectMenu({ value, options, onPick, width = 'w-[min(11.25rem,90vw)]' }) {
  const [open, setOpen] = useState(false);
  const root = useRef(null), popup = useRef(null);
  const [active,setActive] = useState(0);
  const show=()=>{setActive(Math.max(0,options.findIndex(o=>o.value===value)));setOpen(true);};
  const id = `select-${useId().replace(/:/g, '')}`;

  useEffect(() => {
    if (!open) return;
    const outside = event => { if (!root.current?.contains(event.target) && !popup.current?.contains(event.target)) setOpen(false); };
    const reposition=()=>setOpen(false);
    window.addEventListener('resize',reposition);const container=root.current?.closest('.pi-pref-scroll');container?.addEventListener('scroll',reposition);
    const escape = event => { if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); setOpen(false); } };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      container?.removeEventListener('scroll',reposition);window.removeEventListener('resize',reposition);
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  const current = options.find(option => option.value === value)?.label || value;
  const move = event => {
    if (!['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(event.key)) return;
    event.preventDefault();
    if (!open) { show(); return; }
    if(event.key==='ArrowDown'||event.key==='ArrowUp')setActive(i=>(i+options.length+(event.key==='ArrowDown'?1:-1))%options.length);
    else {
      onPick(options[active].value);
      setOpen(false);
    }
  };

  return (
    <div className="relative max-w-full min-w-0" ref={root}>
      <Combo id={id} label={root.current?.closest('.flex-wrap')?.querySelector('[id$="-label"]')?.id} value={current} expanded={open} active={active} onClick={() => open?setOpen(false):show()} onKeyDown={move} />
      {open && createPortal(
        <div ref={popup} id={`${id}-listbox`} data-dialog="" role="listbox" data-variant="default" data-open="true" data-enter="true" className={`popover-ui text-sm z-50 ${width}`} style={{ position: 'fixed', right:Math.max(6,innerWidth-root.current.getBoundingClientRect().right), ...(innerHeight-root.current.getBoundingClientRect().bottom<150?{bottom:innerHeight-root.current.getBoundingClientRect().top+4}:{top:root.current.getBoundingClientRect().bottom+4}), zIndex: 150 }}>
          {options.map((option,i) => (
            <div
              key={option.value} id={`${id}-opt-${i}`} data-active-item={i===active?'':undefined}
              role="option" onMouseDown={e=>e.preventDefault()}
              aria-selected={option.value === value}
              tabIndex={-1}
              className="select-item"
              onClick={() => { onPick(option.value); setOpen(false); }}
            >
              <div className="flex w-full items-center gap-2">
                <span className="block truncate">{option.label}</span>
                <span className="ms-auto shrink-0 ps-2">
                  {option.value === value && <Icon name="check" size={16} className="block icon-md" />}
                </span>
              </div>
            </div>
          ))}
        </div>, document.body
      )}
    </div>
  );
}
