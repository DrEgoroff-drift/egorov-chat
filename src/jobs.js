const fs = require("node:fs");
const path = require("node:path");
const { randomUUID } = require("node:crypto");

// One writer (Electron's single-instance lock), atomic durable journal. A future
// standalone worker must share a transactional claim store, not open this file twice.
class Jobs {
  constructor({ file, execute, now = Date.now, capacity = () => true }) {
    this.file = file;
    this.execute = execute;
    this.now = now;
    this.capacity = capacity;
    this.active = null;
    this.data = { version: 1, jobs: [], runs: [] };
    if (fs.existsSync(file)) {
      this.data = JSON.parse(fs.readFileSync(file, "utf8"));
      if (
        this.data.version !== 1 ||
        !Array.isArray(this.data.jobs) ||
        !Array.isArray(this.data.runs)
      )
        throw Error("Некорректный журнал заданий");
      for (const run of this.data.runs)
        if (run.status === "running") {
          run.status = "interrupted";
          run.finishedAt = now();
          run.error =
            "Приложение завершилось. Автоматический повтор не выполнялся.";
        }
      this.save();
    }
  }
  save() {
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    const temp = this.file + ".next";
    const fd = fs.openSync(temp, "w", 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify(this.data, null, 2));
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, this.file);
  }
  snapshot() {
    return structuredClone(this.data);
  }
  create(input) {
    const name = String(input.name || "").trim(),
      prompt = String(input.prompt || "").trim();
    if (!name || name.length > 120 || !prompt || prompt.length > 20000)
      throw Error("Нужны название до 120 знаков и инструкция до 20000 знаков");
    if (
      !path.isAbsolute(input.cwd || "") ||
      !fs.statSync(input.cwd).isDirectory()
    )
      throw Error("Нужна существующая рабочая папка");
    const model = String(input.model || "");
    if (!model || model.length > 200 || model.startsWith("-"))
      throw Error("Выберите модель");
    const mode = input.mode || "manual";
    if (!["manual", "once", "interval"].includes(mode))
      throw Error("Неизвестный режим");
    const intervalMs = Number(input.intervalMinutes) * 60000;
    if (
      mode === "interval" &&
      (!Number.isFinite(intervalMs) ||
        intervalMs < 60000 ||
        intervalMs > 31536000000)
    )
      throw Error("Интервал: от 1 минуты до 365 дней");
    const at = Date.parse(input.at);
    if (mode === "once" && (!Number.isFinite(at) || at <= this.now()))
      throw Error("Укажите будущее время запуска");
    const timeoutMs = Number(input.timeoutMinutes || 10) * 60000;
    if (!Number.isFinite(timeoutMs) || timeoutMs < 60000 || timeoutMs > 3600000)
      throw Error("Лимит выполнения: 1–60 минут");
    const source = String(input.source || "").trim();
    if (source) {
      if (path.isAbsolute(source) || source.split(/[\\/]/).includes(".."))
        throw Error("Источник должен быть внутри рабочей папки");
      this.readSource(input.cwd, source);
    }
    const job = {
      id: randomUUID(),
      name,
      prompt,
      cwd: fs.realpathSync(input.cwd),
      model,
      mode,
      intervalMs: mode === "interval" ? intervalMs : null,
      nextRunAt:
        mode === "once"
          ? at
          : mode === "interval"
            ? this.now() + intervalMs
            : null,
      paused: false,
      timeoutMs,
      source,
      onlyChanges: input.onlyChanges === true,
      createdAt: this.now(),
    };
    this.data.jobs.push(job);
    this.save();
    return structuredClone(job);
  }
  readSource(cwd, source) {
    if (!source) return "";
    const root = fs.realpathSync(cwd),
      file = fs.realpathSync(path.join(root, source));
    if (
      !file.startsWith(root + path.sep) ||
      !fs.statSync(file).isFile() ||
      fs.statSync(file).size > 200000
    )
      throw Error("Источник недоступен, вне папки или больше 200 КБ");
    if (!/\.(txt|md|csv|log|json)$/i.test(file))
      throw Error("Источник: txt, md, csv, log или json");
    return fs.readFileSync(file, "utf8");
  }
  job(id) {
    const job = this.data.jobs.find((j) => j.id === id);
    if (!job) throw Error("Задание не найдено");
    return job;
  }
  enqueue(id, { scheduledAt = null } = {}) {
    const job = this.job(id);
    const previous = this.data.runs.find(
      (r) => r.jobId === id && ["queued", "running"].includes(r.status),
    );
    if (previous) return structuredClone(previous);
    if (scheduledAt !== null) {
      const duplicate = this.data.runs.find(
        (r) => r.jobId === id && r.scheduledAt === scheduledAt,
      );
      if (duplicate) return structuredClone(duplicate);
    }
    const run = {
      id: randomUUID(),
      jobId: id,
      job: structuredClone(job),
      status: "queued",
      createdAt: this.now(),
      scheduledAt,
    };
    this.data.runs.push(run);
    return structuredClone(run);
  }
  run(id) {
    const result = this.enqueue(id);
    this.save();
    void this.tick();
    return result;
  }
  pause(id, paused) {
    const job = this.job(id);
    job.paused = !!paused;
    this.save();
    return structuredClone(job);
  }
  cancel(id) {
    const run = this.data.runs.find((r) => r.id === id);
    if (!run) throw Error("Запуск не найден");
    if (run.status === "queued") {
      run.status = "cancelled";
      run.finishedAt = this.now();
      this.save();
    }
    if (run.status === "running" && this.active?.id === id)
      this.active.controller.abort();
    return structuredClone(run);
  }
  async tick() {
    if (this.ticking) return;
    this.ticking = true;
    try {
      let dirty = false;
      for (const job of this.data.jobs) {
        if (job.paused || job.nextRunAt === null || job.nextRunAt > this.now())
          continue;
        this.enqueue(job.id, { scheduledAt: job.nextRunAt });
        // Coalesce missed intervals (sleep/reboot) into at most one run.
        job.nextRunAt =
          job.mode === "interval" ? this.now() + job.intervalMs : null;
        dirty = true;
      }
      if (dirty) this.save();
      if (this.active || !this.capacity()) return;
      const run = this.data.runs.find((r) => r.status === "queued");
      if (!run) return;
      const controller = new AbortController();
      this.active = { id: run.id, controller };
      run.status = "running";
      run.startedAt = this.now();
      this.save();
      const timeout = setTimeout(() => controller.abort(), run.job.timeoutMs);
      timeout.unref?.();
      try {
        const source = this.readSource(run.job.cwd, run.job.source);
        const hash = require("node:crypto")
          .createHash("sha256")
          .update(source)
          .digest("hex");
        const job = this.job(run.jobId);
        if (run.job.source && run.job.onlyChanges && job.sourceHash === hash) {
          run.status = "succeeded";
          run.output = "Источник не изменился. Вызов модели пропущен.";
          run.skipped = true;
        } else {
          const result = await this.execute(run, {
            signal: controller.signal,
            source,
          });
          if (controller.signal.aborted) {
            run.status = "cancelled";
          } else {
            run.status = "succeeded";
            run.output = String(result.output || "").slice(0, 500000);
            run.sessionId = result.sessionId;
            if (run.job.source) job.sourceHash = hash;
          }
        }
      } catch (error) {
        run.status = controller.signal.aborted ? "cancelled" : "failed";
        run.error = String(error.message || error).slice(0, 2000);
      } finally {
        clearTimeout(timeout);
        run.finishedAt = this.now();
        this.active = null;
        this.save();
      }
    } finally {
      this.ticking = false;
    }
  }
  start() {
    if (!this.timer)
      this.timer = setInterval(() => {
        void this.tick().catch(() => {});
      }, 1000);
    this.timer?.unref?.();
  }
  close() {
    clearInterval(this.timer);
    this.timer = null;
    this.active?.controller.abort();
  }
}
module.exports = { Jobs };
