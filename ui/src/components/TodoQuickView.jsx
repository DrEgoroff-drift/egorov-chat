import { useEffect, useId, useRef } from 'react';
import { Icon } from '../icons';

// Быстрый просмотр задачи — тот же <dialog>, что в текущем интерфейсе.
export default function TodoQuickView({ task, due, error, dismiss, openCard, toggle }) {
  const dialog = useRef(null);
  const titleId = useId();

  useEffect(() => {
    const node = dialog.current;
    if (!node) return;
    node.showModal();
    return () => { if (node.open) node.close(); };
  }, []);

  return (
    <dialog
      ref={dialog}
      className="pt-quick-view"
      aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); dismiss(); }}
      onKeyDown={event => event.stopPropagation()}
      onClick={event => {
        if (event.target !== event.currentTarget) return;
        const rect = event.currentTarget.getBoundingClientRect();
        if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dismiss();
      }}
    >
      <div className="pt-quick-head">
        <span>Быстрый просмотр</span>
        <button type="button" autoFocus aria-label="Закрыть быстрый просмотр" onClick={dismiss}><Icon name="x" size={16} /></button>
      </div>
      <div className="pt-quick-content">
        <h3 id={titleId}>{task.title}</h3>
        <small>{due}{task.closed ? ' · Выполнено' : ''}</small>
        <h4>Пункты <span>{task.steps.filter(step => step.done).length}/{task.steps.length}</span></h4>
        {task.steps.length
          ? task.steps.map((step, index) => (
            <label key={step.id} className="pt-quick-step">
              <input type="checkbox" checked={step.done} onChange={event => toggle(step.id, event.target.checked)} />
              <span>{task.numbered ? `${index + 1}. ` : ''}{step.text}</span>
            </label>
          ))
          : <p>Пунктов пока нет. Их можно добавить в карточке.</p>}
        {error && <p role="alert">{error}</p>}
      </div>
      <footer>
        <button className="pt-quick-open" type="button" onClick={openCard}>
          Открыть карточку <Icon name="arrowRight" size={15} />
        </button>
      </footer>
    </dialog>
  );
}
