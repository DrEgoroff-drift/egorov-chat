import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { Icon } from '../icons';
import PiImage from './PiImage';

// Чипы вложений и меню «плюса» — разметка из текущего интерфейса.
export function AttachmentChips({ files, onRemove }) {
  if (!files.length) return null;
  return (
    <div className="pi-inline-files" aria-label="Вложения сообщения">
      {files.map(file => (
        <span className="pi-inline-file" key={file.id}>
          {file.type === 'image' ? (
            <PiImage src={`data:${file.mimeType};base64,${file.data}`} name={file.name} />
          ) : (
            <span className="pi-file-label">{file.name}</span>
          )}
          <button type="button" aria-label={`Убрать ${file.name}`} className="pi-remove-file" onClick={() => onRemove(file.id)}>✕</button>
        </span>
      ))}
    </div>
  );
}

export function AddMenu({ trigger, onFiles, onImage, onClose }) {
  const [place, setPlace] = useState(null);
  const menu = useRef(null);

  useEffect(() => {
    const button = trigger.current;
    if (button) {
      const rect = button.getBoundingClientRect();
      setPlace({ left: rect.left, bottom: window.innerHeight - rect.top + 6 });
    }
    const outside = event => {
      if (menu.current?.contains(event.target) || trigger.current?.contains(event.target)) return;
      onClose();
    };
    const escape = event => { if (event.key === 'Escape') onClose(); };
    document.addEventListener('mousedown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('mousedown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [trigger, onClose]);

  if (!place) return null;
  return createPortal(
    <div ref={menu} className="pi-add-options" role="group" aria-label="Варианты вложений" style={{ left: place.left, bottom: place.bottom }}>
      <button type="button" aria-label="Прикрепить файлы" onClick={onFiles}><Icon name="paperclip" size={14} />Прикрепить файлы…</button>
      <button type="button" aria-label="Скриншот из буфера" onClick={onImage}><Icon name="image" size={14} />Скриншот из буфера</button>
    </div>,
    document.body,
  );
}
