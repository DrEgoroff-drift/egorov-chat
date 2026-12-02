// Shared by the form and the native RPC boundary. Tasks remain data, never script text.
export function cleanFleetTasks(rows) {
  if (!Array.isArray(rows) || rows.length < 1 || rows.length > 4) throw Error('Добавьте от одного до четырёх подагентов.');
  return rows.map((row, i) => {
    const agent = typeof row?.agent === 'string' ? row.agent.trim() : '';
    const task = typeof row?.task === 'string' ? row.task.trim() : '';
    const model = typeof row?.model === 'string' ? row.model.trim() : '';
    if (!/^[\w.-]{1,80}$/.test(agent)) throw Error(`Подагент ${i+1}: укажите имя роли.`);
    if (!task || task.length > 2000) throw Error(`Подагент ${i+1}: напишите задание длиной до 2000 знаков.`);
    if ((row.model != null && typeof row.model !== 'string') || (model && (model.length > 160 || !/^[^/\s]+\/[^\s/]+(?:\/[^/\s]+)*$/.test(model)))) throw Error(`Подагент ${i+1}: выберите модель в формате provider/id или оставьте модель роли.`);
    return {agent, task, ...(model && {model})};
  });
}
export function fleetLaunchParams(rows) {
  const tasks = cleanFleetTasks(rows);
  if (tasks.length === 1) return {...tasks[0], worktree:false};
  if (new TextEncoder().encode(JSON.stringify({tasks})).length > 16_384) throw Error('Суммарный текст заданий слишком длинный. Сократите его перед запуском.');
  // Stable literal keys let the owner's workflow validator, stop and recovery see each step.
  const steps = tasks.map((_,i) => `const s${i} = await runs.run("step-${i+1}", {...args.tasks[${i}], worktree:false}); if (!s${i}.ok) throw new Error(s${i}.error || "Подагент ${i+1} не завершил задание");`);
  return {script:[...steps, `return [${tasks.map((_,i)=>`s${i}.output`).join(', ')}];`].join('\n'), args:{tasks}, worktree:false};
}
