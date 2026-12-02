const { execFile } = require('node:child_process');
const { createHash, randomUUID } = require('node:crypto');
const { createReadStream, constants: { COPYFILE_EXCL, X_OK } } = require('node:fs');
const fsp = require('node:fs/promises');
const path = require('node:path');
const { promisify } = require('node:util');

const exec = promisify(execFile);
const dirName = 'pi-runtime';
const rootOf = home => path.join(home, 'Library', 'Application Support', 'egorov-chat', dirName);
const bundledBin = home => path.join(rootOf(home), 'current', 'bin');
const bundledProvider = home => path.join(rootOf(home), 'current', 'packages', 'cliproxyapi');
const defaultsOf = home => path.join(rootOf(home), 'current', 'packages', 'tsunami-pi', 'config', 'defaults');
const packageNames = ['pi-zentui', 'pi-web-access', '@upstash/context7-pi', 'pi-subagents'];
const exists = async file => Boolean(await fsp.lstat(file).catch(error => { if (error.code !== 'ENOENT') throw error; }));

async function writeJson(file, value) {
  const temporary = `${file}.${randomUUID()}.tmp`;
  try {
    await fsp.writeFile(temporary, `${JSON.stringify(value, null, 2)}\n`, { flag: 'wx', mode: 0o600 });
    await fsp.rename(temporary, file);
  } finally { await fsp.rm(temporary, { force: true }); }
}

async function addPackages({ agentDir, home, full }) {
  await fsp.mkdir(agentDir, { recursive: true, mode: 0o700 });
  const file = path.join(agentDir, 'settings.json');
  const hasSettings = await exists(file);
  let settings = {};
  if (hasSettings) {
    if ((await fsp.lstat(file)).isSymbolicLink()) throw new Error('settings.json — ссылка. Мастер настройки Pi не будет её заменять.');
    settings = JSON.parse(await fsp.readFile(file, 'utf8'));
    if (!settings || typeof settings !== 'object' || Array.isArray(settings) || (settings.packages && !Array.isArray(settings.packages))) {
      throw new Error('Некорректный settings.json. Исходный файл не изменён.');
    }
  } else if (full) {
    settings = JSON.parse(await fsp.readFile(path.join(defaultsOf(home), 'settings.json'), 'utf8'));
  }
  const packages = settings.packages || [];
  const base = path.join(rootOf(home), 'current');
  const provider = { source: bundledProvider(home), extensions: ['-extensions/tps.ts'] };
  const extras = full ? [
    { source: path.join(base, 'packages', 'tsunami-pi'), skills: ['./skills/codegraph-research/SKILL.md'] },
    ...packageNames.map(name => ({ source: path.join(base, 'node_modules', name), ...(name !== 'pi-zentui' && { skills: [] }), ...(name === 'pi-subagents' && { extensions: ['-bundle/index.js'] }) })),
  ] : [];
  const additions = [provider, ...extras].filter(item => !packages.some(entry => (typeof entry === 'string' ? entry : entry.source) === item.source));
  if (additions.length) await writeJson(file, { ...settings, packages: [...packages, ...additions] });
  // Do not import corporate MCP endpoints or user-specific settings into a new profile.
  if (full) for (const name of ['sea-compass.json', 'zentui.json']) {
    try { await fsp.copyFile(path.join(defaultsOf(home), name), path.join(agentDir, name), COPYFILE_EXCL); }
    catch (error) { if (error.code !== 'EEXIST') throw error; }
  }
}

async function installBundledPi({ home, agentDir, resources, full = true, register = true }) {
  const payload = path.join(resources, dirName);
  const id = (await fsp.readFile(path.join(payload, 'runtime-id'), 'utf8')).trim();
  if (!/^[a-f0-9]{64}$/.test(id)) throw new Error('Пакет Pi повреждён. Скачайте установщик заново.');
  const root = rootOf(home);
  await fsp.mkdir(root, { recursive: true, mode: 0o700 });
  const current = path.join(root, 'current');
  const destination = path.join(root, id);
  const temporary = path.join(root, `.setup-${randomUUID()}`);
  const stagedLink = `${temporary}.link`;
  if (!(await exists(path.join(destination, 'bin', 'pi')))) {
    const archive = path.join(payload, 'runtime.tar.gz');
    const hash = createHash('sha256');
    for await (const chunk of createReadStream(archive)) hash.update(chunk);
    if (hash.digest('hex') !== id) throw new Error('Пакет Pi повреждён. Скачайте установщик заново.');
    try {
      await fsp.mkdir(temporary, { mode: 0o700 });
      await exec('/usr/bin/tar', ['-xf', archive, '-C', temporary], { timeout: 120_000 });
      await fsp.access(path.join(temporary, 'bin', 'pi'), X_OK);
      await fsp.access(path.join(temporary, 'bin', 'node'), X_OK);
      await fsp.access(path.join(temporary, 'packages', 'cliproxyapi', 'package.json'));
      await fsp.rename(temporary, destination);
    } finally { await fsp.rm(temporary, { recursive: true, force: true }); }
  }
  if ((await fsp.readlink(current).catch(() => null)) !== id) {
    try { await fsp.symlink(id, stagedLink); await fsp.rename(stagedLink, current); }
    finally { await fsp.rm(stagedLink, { force: true }); }
  }
  if (register) await addPackages({ agentDir, home, full });
}

module.exports = { bundledBin, bundledProvider, installBundledPi, writeJson };
