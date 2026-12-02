const fs = require("node:fs");
const path = require("node:path");
const crypto = require("node:crypto");
const revision = (raw) => crypto.createHash("sha256").update(raw).digest("hex");
class Connections {
  constructor(file) {
    this.file = file;
  }
  read() {
    const raw = fs.existsSync(this.file)
      ? fs.readFileSync(this.file, "utf8")
      : "{}";
    return { raw, data: JSON.parse(raw) };
  }
  snapshot() {
    const { raw, data } = this.read();
    return {
      revision: revision(raw),
      servers: Object.entries(data.mcpServers || {}).map(([name, config]) => ({
        name,
        enabled: config.enabled !== false,
        type: config.command ? "stdio" : config.url ? "http" : "unknown",
      })),
    };
  }
  toggle({ name, enabled, expectedRevision }) {
    if (typeof enabled !== "boolean") throw Error("Нужен enabled");
    const { raw, data } = this.read();
    if (revision(raw) !== expectedRevision)
      throw Error("Конфигурация изменена. Обновите список.");
    if (!Object.hasOwn(data.mcpServers || {}, name))
      throw Error("Сервер не найден");
    data.mcpServers[name].enabled = enabled;
    fs.mkdirSync(path.dirname(this.file), { recursive: true, mode: 0o700 });
    // Backups can contain credentials; retain owner-only permissions.
    const backup =
      this.file + ".backup-" + Date.now() + "-" + crypto.randomUUID();
    fs.writeFileSync(backup, raw, { mode: 0o600, flag: "wx" });
    const temp = this.file + ".next-" + crypto.randomUUID();
    const fd = fs.openSync(temp, "wx", 0o600);
    try {
      fs.writeFileSync(fd, JSON.stringify(data, null, 2) + "\n");
      fs.fsyncSync(fd);
    } finally {
      fs.closeSync(fd);
    }
    fs.renameSync(temp, this.file);
    return this.snapshot();
  }
}
module.exports = { Connections };
