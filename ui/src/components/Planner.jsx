import { useEffect, useState } from 'react';

const STATUS = {
  queued: 'В очереди',
  running: 'Выполняется',
  succeeded: 'Готово',
  failed: 'Ошибка',
  cancelled: 'Остановлено',
  interrupted: 'Прервано при закрытии',
};

const time = value => new Date(value).toLocaleString('ru-RU');

// Планировщик фоновых заданий — тот же набор вкладок и текстов, что в текущем интерфейсе.
export default function Planner({ workspace, draft }) {
  const [jobId, setJobId] = useState('');
  const [data, setData] = useState({ jobs: [], runs: [] });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState(draft ? 'new' : 'jobs');
  const [name, setName] = useState(draft?.name || '');
  const [prompt, setPrompt] = useState(draft?.prompt || '');
  const [cwd, setCwd] = useState(workspace || '');
  const [selected, setSelected] = useState('');
  const [models, setModels] = useState([]);
  const [mode, setMode] = useState('manual');
  const [interval, setIntervalMinutes] = useState(30);
  const [at, setAt] = useState('');
  const [source, setSource] = useState('');
  const [onlyChanges, setOnlyChanges] = useState(true);

  useEffect(() => {
    let alive = true;
    void fetch('/api/pi/job-models')
      .then(async response => {
        const result = await response.json();
        if (!response.ok || !Array.isArray(result.models)) throw Error('Не удалось загрузить модели безопасного режима');
        if (alive) {
          setModels(result.models);
          setSelected(result.models[0] ? `${result.models[0].provider}/${result.models[0].id}` : '');
        }
      })
      .catch(problem => { if (alive) setError(problem.message); });
    return () => { alive = false; };
  }, []);

  useEffect(() => {
    let alive = true;
    let timer;
    const poll = async () => {
      try {
        const response = await fetch('/api/pi/jobs');
        const next = await response.json();
        if (!response.ok || !Array.isArray(next.jobs)) throw Error(next.error || 'Планировщик недоступен. Чат продолжает работать.');
        if (alive) setData(next);
      } catch (problem) {
        if (alive) setError(String(problem.message));
      }
      if (alive) timer = setTimeout(poll, 2000);
    };
    void poll();
    return () => { alive = false; clearTimeout(timer); };
  }, []);

  const action = async body => {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/pi/jobs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(body),
      });
      const result = await response.json();
      if (!response.ok) throw Error(result.error || 'Ошибка задания');
      const next = await fetch('/api/pi/jobs').then(r => r.json());
      setData(next);
      return true;
    } catch (problem) {
      setError(problem.message);
      return false;
    } finally { setBusy(false); }
  };

  const runs = data.runs.filter(run => !jobId || run.jobId === jobId);

  return (
    <section className="pi-jobs-dialog pt-scheduler" aria-label="Планировщик автоматизаций">
      <nav>
        {[['jobs', 'Расписание'], ['runs', 'Запуски'], ['new', '+ Создать']].map(([id, text]) => (
          <button type="button" key={id} aria-pressed={tab === id} onClick={() => { setJobId(''); setTab(id); }}>{text}</button>
        ))}
      </nav>
      <p className="pi-jobs-note">
        Работают при закрытом окне, пока приложение запущено и Mac не спит. Без инструментов и внешней отправки. Фоновые задания стартуют, когда чаты свободны.
      </p>
      {error && <p role="alert" className="pi-jobs-error">{error}</p>}
      <main>
        {tab === 'new' && (
          <form
            onSubmit={async event => {
              event.preventDefault();
              if (await action({
                action: 'create',
                job: { name, prompt, cwd, model: selected, mode, intervalMinutes: interval, at: at ? new Date(at).toISOString() : null, source, onlyChanges },
              })) {
                setName(''); setPrompt(''); setTab('jobs');
              }
            }}
          >
            <label>Название<input aria-label="Название задания" value={name} maxLength={120} required onChange={event => setName(event.target.value)} /></label>
            <label>
              Что сделать
              <textarea aria-label="Инструкция задания" value={prompt} rows={4} maxLength={20000} required onChange={event => setPrompt(event.target.value)} placeholder="Составь краткую сводку из данных источника…" />
            </label>
            <label>Рабочая папка<input aria-label="Папка задания" value={cwd} required onChange={event => setCwd(event.target.value)} /></label>
            <label>
              Модель
              <select aria-label="Модель задания" value={selected} required onChange={event => setSelected(event.target.value)}>
                <option value="">Выберите модель…</option>
                {models.map(model => <option key={`${model.provider}/${model.id}`} value={`${model.provider}/${model.id}`}>{model.provider} · {model.name}</option>)}
              </select>
            </label>
            <label>
              Запуск
              <select aria-label="Режим задания" value={mode} onChange={event => setMode(event.target.value)}>
                <option value="manual">По кнопке</option>
                <option value="once">В указанное время</option>
                <option value="interval">Каждые N минут</option>
              </select>
            </label>
            {mode === 'interval' && (
              <label>Интервал, минуты<input aria-label="Интервал задания" type="number" min={1} max={525600} value={interval} onChange={event => setIntervalMinutes(Number(event.target.value))} /></label>
            )}
            {mode === 'once' && (
              <label>Дата и время (часовой пояс этого Mac)<input aria-label="Время задания" type="datetime-local" required value={at} onChange={event => setAt(event.target.value)} /></label>
            )}
            <label>Файл-источник (необязательно, внутри рабочей папки)<input aria-label="Источник задания" value={source} onChange={event => setSource(event.target.value)} placeholder="reports/status.txt" /></label>
            {source && (
              <label className="pi-jobs-check">
                <input type="checkbox" checked={onlyChanges} onChange={event => setOnlyChanges(event.target.checked)} />
                Вызывать модель только при изменении файла
              </label>
            )}
            <p className="pi-jobs-note">
              Содержимое выбранного файла передаётся выбранному провайдеру. Только txt/md/csv/log/json до 200 КБ. Лимит запуска — 10 минут. Пропущенные интервалы объединяются в один запуск. В безопасном режиме доступны только перечисленные модели; авторизация проверяется при запуске.
            </p>
            <button className="pi-jobs-primary" disabled={busy} type="submit">Создать задание</button>
          </form>
        )}

        {tab === 'jobs' && (!data.jobs.length ? (
          <p>Пока нет заданий. Создайте первое на вкладке «Создать».</p>
        ) : (
          [...data.jobs]
            .sort((a, b) => (a.paused ? Infinity : a.nextRunAt ?? Infinity) - (b.paused ? Infinity : b.nextRunAt ?? Infinity))
            .filter(job => !jobId || job.id === jobId)
            .map(job => !jobId ? (
              <button key={job.id} type="button" className="pt-scheduled-row" onClick={() => setJobId(job.id)}>
                <strong>{job.name}</strong>
                <small>
                  {job.paused ? 'На паузе' : job.nextRunAt ? `Следующий запуск: ${time(job.nextRunAt)}` : job.mode === 'manual' ? 'Ручной запуск' : 'Расписание завершено'}
                  {(() => {
                    const last = [...data.runs].reverse().find(run => run.jobId === job.id);
                    return last ? ` · ${STATUS[last.status] || last.status}` : '';
                  })()}
                </small>
              </button>
            ) : (
              <article key={job.id}>
                <button type="button" onClick={() => setJobId('')}>← К расписанию</button>
                <h3>{job.name}</h3>
                <p>{job.prompt}</p>
                <small>
                  {job.paused ? 'Приостановлено' : job.nextRunAt ? `Следующий запуск: ${time(job.nextRunAt)}` : job.mode === 'manual' ? 'Ручной запуск' : 'Расписание завершено'} · {job.model}
                </small>
                <div>
                  <button type="button" onClick={() => setTab('runs')}>История запусков</button>
                  <button disabled={busy || data.runs.some(run => run.jobId === job.id && ['queued', 'running'].includes(run.status))} onClick={() => void action({ action: 'run', id: job.id })}>Запустить</button>
                  <button disabled={busy} onClick={() => void action({ action: 'pause', id: job.id, paused: !job.paused })}>{job.paused ? 'Возобновить расписание' : 'Пауза расписания'}</button>
                </div>
              </article>
            ))
        ))}

        {tab === 'runs' && (!runs.length ? (
          <p>Запусков пока нет.</p>
        ) : (
          [...runs].reverse().map(run => (
            <article key={run.id}>
              <h3>{run.job.name} <small>{STATUS[run.status] || run.status}</small></h3>
              <small>{time(run.createdAt)}</small>
              {['queued', 'running'].includes(run.status) && (
                <button disabled={busy} onClick={() => void action({ action: 'cancel', id: run.id })}>Остановить</button>
              )}
              {run.error && <p className="pi-jobs-error">{run.error}</p>}
              {run.output && <details><summary>Результат</summary><pre>{run.output}</pre></details>}
            </article>
          ))
        ))}
      </main>
    </section>
  );
}
