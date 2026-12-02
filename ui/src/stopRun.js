export async function stopRun(request, id) {
  if (!id || id === 'new') throw new Error('Активная сессия не определена');
  const removed = await request({ type: 'clear_queue' }, id);
  await request({ type: 'abort' }, id);
  return removed;
}
