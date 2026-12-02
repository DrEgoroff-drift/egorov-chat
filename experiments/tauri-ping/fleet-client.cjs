const { createConnection } = require('node:net');
const path = require('node:path');

function connect(socketFile, body, timeout = 2800) {
  return new Promise((resolve, reject) => {
    const socket = createConnection(socketFile);
    let text = '', received = false;
    const timer = setTimeout(() => socket.destroy(Error('Загруженная версия pi-subagents не ответила на Fleet RPC')), timeout);
    socket.setEncoding('utf8');
    socket.once('connect', () => socket.write(JSON.stringify(body) + '\n'));
    socket.once('error', reject);
    socket.once('close', () => { clearTimeout(timer); if (!received) reject(Error('Fleet недоступен')); });
    socket.on('data', chunk => {
      text += chunk;
      if (text.length > 600_000) { socket.destroy(Error('Ответ Fleet слишком большой')); return; }
      if (!text.includes('\n')) return;
      received = true;
      socket.destroy();
      try {
        const reply = JSON.parse(text.trim());
        if (reply.version !== 1 || !reply.success) throw Error(reply.error?.message || 'Несовместимая версия Fleet');
        resolve(reply.data);
      } catch (error) { reject(error); }
    });
  });
}

async function fleetRequest(directory, proc, command) {
  await proc.ready;
  const pid = proc.child?.pid;
  if (!pid) throw Error('Pi для этого диалога не запущен');
  const socket = path.join(directory, `${pid}.sock`);
  const send = (method, params, timeout) => connect(socket, { sessionId:command.sessionId, method, params }, timeout);
  if (command.type === 'fleet_status') {
    const status = await send('status', {});
    const ping = await send('ping');
    const roles = command.includeRoles ? await send('catalog', {}).catch(() => []) : undefined;
    return { ...status, capabilities:ping.capabilities, cwd:ping.session?.cwd, ...(Array.isArray(roles) && {roles}) };
  }
  const { action, runId, childId, message } = command;
  if (action === 'spawn') {
    const {fleetLaunchParams} = await import('../../src/fleet-launch.mjs');
    const params = fleetLaunchParams(command.tasks);
    const caps = await send('ping');
    if (!caps?.capabilities?.asyncSpawn) throw Error('Эта версия pi-subagents не поддерживает запуск');
    try { return await send('spawn', params, 6500); }
    catch (e) { throw Error(`${e.message}. Перед повтором проверьте список запусков.`); }
  }
  if (!['stop', 'steer'].includes(action) || typeof runId !== 'string' || !/^[\w.:-]{1,200}$/.test(runId) ||
      (childId !== undefined && (typeof childId !== 'string' || !/^[\w.:-]{1,250}$/.test(childId)))) throw Error('Укажите запуск или подагента');
  if (action === 'steer' && (typeof message !== 'string' || !message.trim() || message.length > 4000)) throw Error('Нужно уточнение до 4000 знаков');
  const caps = await send('ping');
  if (!Array.isArray(caps?.methods) || !caps.methods.includes(action)) throw Error(`Версия pi-subagents не поддерживает ${action}`);
  return send(action, { runId, ...(action === 'stop' && childId ? { childId } : {}), ...(action === 'steer' ? { message, mode:'steer' } : {}) });
}
module.exports = { fleetRequest };
