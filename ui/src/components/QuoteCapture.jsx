import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { t } from '../api';
import { Icon } from '../icons';

const gap = 6;

export default function QuoteCapture({ sessionId, sessionName, onCapture, onQuote }) {
  const [pick, setPick] = useState(null);
  const actions = useRef(null);

  useEffect(() => {
    const hide = () => setPick(null);
    const select = () => {
      const sel = window.getSelection();
      if (!sessionId || !sel?.rangeCount || sel.isCollapsed) return hide();
      const range = sel.getRangeAt(0);
      const start = range.startContainer.nodeType === 1 ? range.startContainer : range.startContainer.parentElement;
      const row = start?.closest('[data-pi-chat] [data-todo-message]');
      const quote = sel.toString().trim();
      if (!row || !row.contains(range.endContainer) || !quote || quote.length > 8000) return hide();
      const href = start.closest('a[href]')?.href || '';
      setPick({
        box: range.getBoundingClientRect(),
        source: { quote, sessionId, sessionName, messageId: row.dataset.todoMessage, link: /^https?:\/\//i.test(href) ? href : '' },
      });
    };
    const dismiss = event => { if (event.key === 'Escape') hide(); };
    hide();
    document.addEventListener('selectionchange', select);
    document.addEventListener('keydown', dismiss);
    window.addEventListener('scroll', hide, true);
    window.addEventListener('resize', hide);
    return () => {
      document.removeEventListener('selectionchange', select);
      document.removeEventListener('keydown', dismiss);
      window.removeEventListener('scroll', hide, true);
      window.removeEventListener('resize', hide);
    };
  }, [sessionId, sessionName]);

  useLayoutEffect(() => {
    const node = actions.current;
    if (!pick || !node) return;
    const { width, height } = node.getBoundingClientRect();
    const { box } = pick;
    const above = box.top - height - gap;
    const top = above >= gap ? above : box.bottom + gap;
    node.style.left = `${Math.max(gap, Math.min(box.left, window.innerWidth - width - gap))}px`;
    node.style.top = `${Math.max(gap, Math.min(top, window.innerHeight - height - gap))}px`;
  }, [pick]);

  if (!pick || pick.source.sessionId !== sessionId) return null;
  const apply = action => {
    setPick(null);
    window.getSelection()?.removeAllRanges();
    action(pick.source);
  };
  return createPortal(
    <div ref={actions} className="pi-quote-actions" role="group" aria-label={t('Действия с выделенным текстом', 'Selected text actions')} onPointerDown={event => event.preventDefault()}>
      <button type="button" onClick={() => apply(onCapture)}><Icon name="plus" size={13} />{t('В задачу', 'Create task')}</button>
      <button type="button" onClick={() => apply(onQuote)}><Icon name="message" size={13} />{t('В чат', 'Add to chat')}</button>
    </div>,
    document.body,
  );
}
