import { useEffect, useId, useState } from 'react';
import { ago, clock, t, uiLocale } from '../api';
import { Icon } from '../icons';

function durationLabel(ms) {
  if (!Number.isFinite(ms) || ms <= 0) return '';
  const seconds = Math.round(ms / 1000);
  if (seconds < 1) return t('< 1 с', '< 1 s');
  const units = [[Math.floor(seconds / 3600), t('ч', 'h')], [Math.floor(seconds / 60) % 60, t('мин', 'm')], [seconds % 60, t('с', 's')]];
  return units.filter(([value]) => value).map(([value, unit]) => `${value} ${unit}`).join(' ');
}

function AnswerTime({ stamp, duration }) {
  const tip = useId();
  if (!stamp || !Number.isFinite(Date.parse(stamp))) return null;
  const date = new Date(stamp).toLocaleDateString(uiLocale(), { day: 'numeric', month: 'short', year: 'numeric' });
  const elapsed = durationLabel(duration);
  return (
    <div className="pi-answer-time">
      <time tabIndex={0} dateTime={stamp} aria-describedby={tip}>{ago(stamp, 7)}</time>
      <div id={tip} className="pi-answer-time-tip" role="tooltip">
        <span>{date} · {clock(stamp)}</span>
        {elapsed && <span>{t('Генерация:', 'Generation:')} {elapsed}</span>}
      </div>
    </div>
  );
}

function readRating(key) {
  try {
    const value = localStorage.getItem(key);
    return value === 'up' || value === 'down' ? value : '';
  } catch { return ''; }
}

export default function AnswerActions({ row, onFork, forkAvailable }) {
  const key = `pi:answer-rating:${row.conversationId}:${row.messageId}`;
  const [rating, setRating] = useState(() => readRating(key));
  const [feedback, setFeedback] = useState(null);
  const [forking, setForking] = useState(false);
  useEffect(() => {
    if (!feedback) return;
    const reset = setTimeout(() => setFeedback(null), 2000);
    return () => clearTimeout(reset);
  }, [feedback]);

  const rate = value => {
    const next = rating === value ? '' : value;
    try {
      if (next) localStorage.setItem(key, next);
      else localStorage.removeItem(key);
      setRating(next);
      setFeedback(null);
    } catch { setFeedback({ error: true, text: t('Не удалось сохранить оценку', 'Could not save rating') }); }
  };
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(row.text);
      setFeedback({ copied: true, text: t('Скопировано', 'Copied') });
    } catch { setFeedback({ error: true, text: t('Не удалось скопировать', 'Could not copy') }); }
  };
  const fork = async () => {
    if (!forkAvailable || forking) return;
    setForking(true);
    try { await onFork(row.messageId); }
    finally { setForking(false); }
  };
  const forkLabel = t('Новая ветка с этого ответа', 'Fork from this response');
  const copyLabel = t('Копировать ответ', 'Copy response');
  return (
    <div className="pi-answer-actions" data-copy-state={feedback?.copied ? 'copied' : feedback?.error ? 'error' : undefined}>
      <div className="pi-answer-buttons" role="group" aria-label={t('Действия с ответом', 'Response actions')}>
        {[[ 'up', 'thumbUp', t('Полезный ответ', 'Good response') ], [ 'down', 'thumbDown', t('Неполезный ответ', 'Bad response') ]].map(([value, icon, label]) => (
          <button key={value} type="button" className="pi-icon-button pi-answer-rate" data-vote={value} aria-label={label} title={label} aria-pressed={rating === value} onClick={() => rate(value)}>
            <Icon name={icon} size={15} />
          </button>
        ))}
        <button type="button" className="pi-icon-button pi-answer-copy" aria-label={copyLabel} title={copyLabel} onClick={() => void copy()}>
          <Icon name={feedback?.copied ? 'check' : 'copy'} size={14} />
        </button>
        {onFork && <button type="button" className="pi-icon-button pi-answer-fork" aria-label={forkLabel} aria-disabled={!forkAvailable || forking}
          title={!forkAvailable ? t('Ветки станут доступны после перезапуска Egorov Chat', 'Restart Egorov Chat to enable forking') : forkLabel}
          onClick={() => void fork()}>
          <Icon name="branch" size={15} />
        </button>}
      </div>
      <AnswerTime stamp={row.createdAt} duration={row.pi?.durationMs} />
      <span className="pi-answer-copy-status" role="status">{feedback?.text || ''}</span>
    </div>
  );
}
