import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons';

// Просмотр изображения: увеличение под курсором и модальное окно — как в эталоне.
export default function PiImage({ src, name }) {
  const button = useRef(null);
  const dialog = useRef(null);
  const [preview, setPreview] = useState(null);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    if (open) dialog.current?.showModal();
  }, [open]);

  useEffect(() => {
    if (!preview) return undefined;
    const dismiss = () => setPreview(null);
    window.addEventListener('scroll', dismiss, true);
    return () => window.removeEventListener('scroll', dismiss, true);
  }, [preview]);

  const showPreview = () => {
    if (open) return;
    const rect = button.current?.getBoundingClientRect();
    if (!rect) return;
    setPreview({
      left: Math.max(8, Math.min(rect.left, window.innerWidth - 336)),
      top: rect.top > 252 ? rect.top - 244 : Math.min(rect.bottom + 8, window.innerHeight - 244),
    });
  };

  return (
    <>
      <button
        ref={button}
        type="button"
        className="pi-image-thumbnail"
        aria-label={`Открыть изображение: ${name}`}
        onMouseEnter={showPreview}
        onMouseLeave={() => setPreview(null)}
        onFocus={showPreview}
        onBlur={() => setPreview(null)}
        onClick={event => { event.stopPropagation(); setPreview(null); setOpen(true); }}
      >
        <img src={src} alt={name} loading="lazy" />
        <span className="pi-image-zoom"><Icon name="zoomIn" size={14} /></span>
      </button>

      {preview && !open && createPortal(
        <div className="pi-image-preview" style={preview} aria-hidden="true">
          <img src={src} alt="" /><span>{name} · нажмите, чтобы открыть</span>
        </div>,
        document.body,
      )}

      {open && createPortal(
        <dialog
          ref={dialog}
          className="pi-image-dialog"
          aria-label={`Просмотр изображения: ${name}`}
          onClose={() => { setOpen(false); button.current?.focus(); }}
          onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}
        >
          <div className="pi-image-dialog-bar">
            <span>{name}</span>
            <button type="button" aria-label="Закрыть изображение" onClick={() => dialog.current?.close()}><Icon name="x" size={20} /></button>
          </div>
          <img src={src} alt={name} />
        </dialog>,
        document.body,
      )}
    </>
  );
}
