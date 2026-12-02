const { spawn } = require('node:child_process');
const { StringDecoder } = require('node:string_decoder');
const { EventEmitter } = require('node:events');
const { randomUUID } = require('node:crypto');

/** One isolated RPC process; commands correlate by id, never by response order. */
class PiRuntime extends EventEmitter {
  constructor({ executable, env, spawnProcess = spawn, logger = null, extension = null, skill = null, appendPrompt = null }) {
    super();
    this.executable = executable;
    this.extension = extension;
    this.skill = skill;
    this.appendPrompt = appendPrompt;
    this.env = env;
    this.spawnProcess = spawnProcess;
    this.logger = logger;
    this.pending = new Map();
  }

  log(event, fields = {}) {
    try { this.logger?.(event, fields); } catch { /* Diagnostics must never affect RPC. */ }
  }

  start(cwd, sessionPath, extraArgs = []) {
    this.stop();
    const args = ['--mode', 'rpc'];
    if(this.extension) args.push('-e',this.extension);
    if (this.skill) args.push('--skill', this.skill);
    if (this.appendPrompt) args.push('--append-system-prompt', this.appendPrompt);
    if (sessionPath) args.push('--session', sessionPath);
    args.push(...extraArgs);
    const child = this.spawnProcess(this.executable, args, { cwd, env: this.env, stdio: ['pipe', 'pipe', 'pipe'] });
    this.child = child;
    this.log('runtime_start', { cwd, sessionPath: Boolean(sessionPath), extraArgs, pid: child.pid });
    const decoder = new StringDecoder('utf8');
    let buffer = '';
    this.emit('status', { status: 'starting', workspace: cwd });
    child.stdout.on('data', chunk => {
      if (this.child !== child) return;
      buffer += decoder.write(chunk);
      let index;
      while ((index = buffer.indexOf('\n')) !== -1) {
        const line = buffer.slice(0, index).replace(/\r$/, '');
        buffer = buffer.slice(index + 1);
        if (!line) continue;
        let record;
        try { record = JSON.parse(line); } catch { this.emit('log', { level: 'error', message: 'Некорректная запись Pi RPC' }); continue; }
        if (record.type === 'response' && this.pending.has(record.id)) {
          const request = this.pending.get(record.id);
          this.pending.delete(record.id);
          clearTimeout(request.timer);
          this.log('rpc_response', { id: record.id, command: request.command, success: record.success, elapsedMs: Date.now() - request.startedAt, error: record.success ? undefined : record.error });
          record.success ? request.resolve(record.data) : request.reject(new Error(record.error || 'Ошибка Pi'));
        } else {
          const fields = { type: record.type };
          if (record.command) fields.command = record.command;
          if (record.method) fields.method = record.method;
          if (record.toolName) fields.toolName = record.toolName;
          if (record.message?.role) fields.role = record.message.role;
          if (record.assistantMessageEvent?.type) fields.deltaType = record.assistantMessageEvent.type;
          if (record.error) fields.error = record.error;
          this.log('rpc_event', fields);
        }
        this.emit('record', record);
      }
    });
    child.stderr.on('data', chunk => {
      this.log('pi_stderr', { line: String(chunk).replace(/\s+/g, ' ').trim() });
    });
    const fail = (message) => {
      if (this.child !== child) return;
      this.child = undefined;
      this.log('runtime_offline', { message });
      this.rejectPending(message);
      this.emit('status', { status: 'offline', message });
      this.emit('record', { type: 'runtime_error', error: message });
    };
    child.on('error', error => { this.log('runtime_process_error', { error: error.message }); fail('Не удалось запустить Pi'); });
    child.on('close', (code, signal) => { this.log('runtime_close', { code, signal }); fail(`Pi завершился (код ${code ?? 'signal'})`); });
    // stdin buffers until Pi has loaded extensions. No timing-based readiness guesses.
    this.ready = this.requestRaw({ type: 'get_state' }, 60000).then(state => {
      if (this.child !== child) throw new Error('Процесс Pi заменён');
      this.emit('status', { status: 'ready', workspace: cwd });
      return state;
    });
    this.ready.catch(() => {});
    return this.ready;
  }

  send(command) {
    if (!this.child?.stdin || this.child.stdin.destroyed) return false;
    try { this.child.stdin.write(`${JSON.stringify(command)}\n`); return true; } catch { return false; }
  }

  requestRaw(command, timeout = 60000) {
    const id = randomUUID();
    return new Promise((resolve, reject) => {
      const startedAt = Date.now();
      const timer = setTimeout(() => {
        this.pending.delete(id);
        this.log('rpc_timeout', { id, command: command.type, timeoutMs: timeout, pending: this.pending.size });
        reject(new Error(`Pi не ответил на ${command.type}`));
      }, timeout);
      this.pending.set(id, { resolve, reject, timer, command: command.type, startedAt });
      this.log('rpc_send', { id, command: command.type, timeoutMs: timeout, pending: this.pending.size });
      if (!this.send({ ...command, id })) {
        clearTimeout(timer);
        this.pending.delete(id);
        reject(new Error('Pi не запущен'));
      }
    });
  }

  async request(command, timeout) {
    await this.ready;
    return this.requestRaw(command, timeout);
  }

  rejectPending(message) {
    if (this.pending.size) this.log('rpc_reject_pending', { count: this.pending.size, message });
    for (const item of this.pending.values()) { clearTimeout(item.timer); item.reject(new Error(message)); }
    this.pending.clear();
  }

  stop() {
    const child = this.child;
    this.child = undefined;
    this.ready = undefined;
    this.rejectPending('Процесс Pi остановлен');
    if (!child) return;
    this.log('runtime_stop', { pid: child.pid });
    child.stdin.end();
    const timer = setTimeout(() => { if (child.exitCode === null) child.kill('SIGTERM'); }, 1500);
    timer.unref();
  }
}
module.exports = { PiRuntime };
