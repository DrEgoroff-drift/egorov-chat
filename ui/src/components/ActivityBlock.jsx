import { useState } from 'react';
import { Icon } from '../icons';
import { activityGroups, stepCount, stepHint, stepLabel } from '../activity';
import Mascot from './Mascot';

const json = value => (typeof value === 'string' ? value : JSON.stringify(value, null, 2));

function Disclosure({ title, children, className = '' }) {
  const [open, setOpen] = useState(false);
  return (
    <details className={className} onToggle={event => { if (event.target === event.currentTarget) setOpen(event.currentTarget.open); }}>
      <summary><Icon name="chevronRight" size={14} className="pi-disclosure-chevron" />{title}</summary>
      {open && children}
    </details>
  );
}

function Step({ step, live }) {
  if (step.kind === 'error') return (
    <Disclosure className="pi-step-result pi-step-error pi-provider-error" title={step.name}>
      <pre>{step.error}</pre>
    </Disclosure>
  );
  const status = step.status === 'error' ? <Icon name="alertCircle" size={14} />
    : step.status === 'done' ? <Icon name="check" size={14} />
    : step.status === 'aborted' ? <Icon name="minus" size={14} />
    : <Icon name="circle" size={12} />;
  const statusLabel = step.status === 'error' ? 'Ошибка' : step.status === 'aborted' ? 'Остановлено' : step.status === 'done' ? 'Готово' : !live ? 'Нет результата' : step.status === 'pending' ? 'В очереди' : 'В процессе';
  const output = step.output?.filter(part => !step.error || part.type !== 'text' || part.text !== step.error);
  const resultLabel = step.status === 'error' && !step.error ? 'Ошибка' : 'Результат';
  return (
    <Disclosure
      className={`pi-activity-step pi-step-${step.status}`}
      title={(
        <>
          {step.kind === 'thinking' ? <Icon name="lightbulb" size={14} /> : <Icon name="terminal" size={14} />}
          <span className="pi-step-name">{stepLabel(step)}</span>
          <span className="pi-step-hint">{stepHint(step)}</span>
          <span className="pi-step-status" title={statusLabel} aria-label={statusLabel}>{status}</span>
        </>
      )}
    >
      <div className="pi-step-body">
        {step.error && <div className="pi-step-result pi-step-error"><p>Ошибка</p><pre>{step.error}</pre></div>}
        {step.text && <pre className="pi-step-text">{step.text}</pre>}
        {output && (output.length > 0 || !step.error) && <div className={`pi-step-result${resultLabel === 'Ошибка' ? ' pi-step-error' : ''}`}>
          <p>{resultLabel}</p>
          {output.length === 0 && <pre>{step.status === 'error' ? 'Нет текста ошибки' : 'Пустой результат'}</pre>}
          {output.map((part, index) => part.type === 'image' && part.data && /^image\/(png|jpeg|gif|webp)$/.test(part.mimeType || '')
            ? <img key={index} src={`data:${part.mimeType};base64,${part.data}`} alt={`Изображение ${index + 1}`} />
            : <pre key={index}>{part.text ?? json(part)}</pre>)}
        </div>}
        {step.status === 'error' && !step.error && !output && <p className="pi-step-result pi-step-error">Нет текста ошибки</p>}
        {step.input === undefined && step.nestedCalls == null && !step.text && step.status !== 'error' && !output && <p>{live && step.status === 'running' ? 'Результат ещё не получен' : statusLabel}</p>}
        {(step.input !== undefined || step.nestedCalls != null) && <Disclosure className="pi-step-section" title="Подробности">
          {step.input !== undefined && <><p>Параметры</p><pre>{json(step.input)}</pre></>}
          {step.nestedCalls != null && <><p>Вложенные вызовы</p><pre>{json(step.nestedCalls)}</pre></>}
        </Disclosure>}
      </div>
    </Disclosure>
  );
}

export function ActivityTree({ steps, live, groups = activityGroups(steps, live) }) {
  const { active, errors, rest } = groups;
  const sections = [['В работе', active], ['Ошибки', errors], [active.length || errors.length ? 'Остальные шаги' : 'Действия', rest]];
  if (!steps.length) return null;
  return <div className="pi-activity-tree">{sections.flatMap(([label, entries], index) => entries.length ? [
    <p className="pi-activity-group" key={`group:${index}`}>{label} · {stepCount(entries.length)}</p>,
    ...entries.map(step => <Step key={`step:${step.id}`} step={step} live={live} />),
  ] : [])}</div>;
}

// Свёрнутый «Ход работы» для завершённых ответов.
export default function ActivityBlock({ steps, mascot }) {
  if (!steps.length) return null;
  const errors = steps.filter(step => step.status === 'error').length;
  return (
    <Disclosure
      className="pi-activity"
      title={(
        <>
          <Mascot id={mascot} size={16} fallback={<span className="pi-activity-indicator" aria-hidden="true" />} />
          <span className="pi-activity-heading">Ход работы</span>
          <span className="pi-activity-count">· {stepCount(steps.length)}</span>
          {errors > 0 && <span className="pi-activity-errors">Ошибок: {errors}</span>}
        </>
      )}
    >
      <ActivityTree steps={steps} live={false} />
    </Disclosure>
  );
}
