const { execFile } = require('node:child_process');
const fs = require('node:fs');
const fsp = require('node:fs/promises');
const os = require('node:os');
const path = require('node:path');
const { promisify } = require('node:util');
const { bundledBin, bundledProvider, installBundledPi, writeJson } = require('./bundled-pi');
const { SELF_PATH } = require('./quota');

const exec = promisify(execFile);
const { GATEWAY, gatewayHost, providerSource } = require('./gateway');

const configPath = agentDir => path.join(agentDir, 'cliproxyapi.json');
const authPath = agentDir => path.join(agentDir, 'auth.json');
const defaultProviderId = 'cliproxyapi';
const providerId = (config, env = process.env) => env.CLIPROXYAPI_PROVIDER_ID?.trim() || (typeof config.providerId === 'string' && config.providerId.trim()) || defaultProviderId;
const gatewayProviderId = (agentDir, env) => providerId(readObject(configPath(agentDir)), env);
const usableKey = value => typeof value === 'string' && !!value.trim() && value.trim() !== 'PASTE-YOUR-KEY-HERE';
const isGatewayProvider = (source, home) => source === bundledProvider(home) ||
  /pi-cliproxyapi-provider/.test(source || '');

function piEnvironment(env = process.env, home = os.homedir()) {
  const bins = [path.join(home, '.local', 'bin'), ...(env.PATH || '').split(path.delimiter), '/opt/homebrew/bin', '/usr/local/bin', '/usr/bin', '/bin', bundledBin(home)];
  return { ...env, PATH: [...new Set(bins.filter(bin => path.isAbsolute(bin)))].join(path.delimiter) };
}

function findPi(env = process.env, home = os.homedir()) {
  const command = env.PI_CLI || 'pi';
  const candidates = path.isAbsolute(command) ? [command] : piEnvironment(env, home).PATH.split(path.delimiter).map(bin => path.join(bin, command));
  return candidates.find(file => {
    try { fs.accessSync(file, fs.constants.X_OK); return fs.statSync(file).isFile(); } catch { return false; }
  }) || null;
}

function readObject(file, strict = false) {
  try {
    const value = JSON.parse(fs.readFileSync(file, 'utf8'));
    if (value && typeof value === 'object' && !Array.isArray(value)) return value;
    throw new Error('Некорректный JSON');
  } catch (error) {
    if (strict && error.code !== 'ENOENT') throw new Error(`Не удалось прочитать существующий ${path.basename(file)}. Файл не изменён.`);
    return {};
  }
}

function setupStatus({ agentDir, env, home = os.homedir() }) {
  const found = findPi(env, home);
  const config = readObject(configPath(agentDir));
  const login = readObject(authPath(agentDir))[providerId(config, env)];
  const settings = readObject(path.join(agentDir, 'settings.json'));
  const source = Array.isArray(settings.packages) && settings.packages.some(item => isGatewayProvider(typeof item === 'string' ? item : item?.source, home));
  const configured = usableKey(config.apiKey) || (login?.type === 'api_key' && usableKey(login.key)) || (login?.type === 'oauth' && usableKey(login.access));
  let tsunami = false;
  try { tsunami = found === path.join(bundledBin(home), 'pi') || !!found && fs.realpathSync(found).includes(`${path.sep}tsunami-pi${path.sep}`); } catch { /* An existing plain Pi is also supported. */ }
  return { pi: !!found, tsunami, extension: !!source, configured: Boolean(configured) };
}

async function validateKey(key, fetcher = globalThis.fetch) {
  // Pi treats leading ! and $ references specially in API-key credentials.
  if (!/^[A-Za-z0-9._~+/=-]{12,1024}$/.test(key) || !usableKey(key)) throw new Error(`Вставьте ключ шлюза ${gatewayHost()}.`);
  async function requestJson(pathname) {
    let response;
    try {
      response = await fetcher(`${GATEWAY}${pathname}`, {
        headers: {
          Authorization: `Bearer ${key}`, Accept: 'application/json', 'X-Pi-Client': 'egorov-chat',
          'User-Agent': `pi (${process.platform}; node/${process.versions.node}; ${process.arch})`,
        }, redirect: 'error', signal: AbortSignal.timeout(12000),
      });
    } catch (error) {
      const code = error?.cause?.code ?? error?.code;
      if (code === 'CERT_HAS_EXPIRED' || code === 'CERT_NOT_YET_VALID') {
        throw new Error(`Не удалось проверить сертификат ${gatewayHost()}. Включите автоматическую установку даты и времени на Mac. Если ошибка повторится, сообщите администратору шлюза.`);
      }
      throw new Error(`Не удалось подключиться к ${gatewayHost()}. Проверьте сеть или VPN.`);
    }
    if (response.status === 200) return response.json().catch(() => null);
    await response.body?.cancel().catch(() => {});
    if (response.status === 401 || response.status === 403) {
      throw new Error(`Шлюз не принял ключ. Проверьте его или выпустите новый на ${gatewayHost()}.`);
    }
    throw new Error('Не удалось проверить ключ: шлюз временно недоступен. Попробуйте ещё раз.');
  }

  // The model catalog is public; only the self endpoint proves the gateway accepted the key.
  const account = await requestJson(SELF_PATH);
  if (!usableKey(account?.key)) throw new Error('Не удалось подтвердить ключ: шлюз вернул неожиданный ответ.');
  const catalog = await requestJson('/v1/models?client_version=pi');
  const models = Array.isArray(catalog) ? catalog : catalog?.models ?? catalog?.data;
  if (!Array.isArray(models) || !models.some(model => usableKey(model?.slug ?? model?.id))) {
    throw new Error(`Шлюз не вернул доступные модели. Проверьте доступ на ${gatewayHost()} и попробуйте ещё раз.`);
  }
}

// Only normalize the trailing slash; never treat another path, host or userinfo as this gateway.
const sameGateway = value => typeof value === 'string' && value.replace(/\/+$/, '') === GATEWAY;
function currentConfig(agentDir) {
  const file = configPath(agentDir);
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('cliproxyapi.json — ссылка. Измените ключ в Pi через /login cliproxyapi.');
  const existing = readObject(file, true);
  if (existing.baseUrl && !sameGateway(existing.baseUrl)) {
    throw new Error('В Pi настроен другой шлюз. Мастер не будет менять его; для перенастройки используйте /login cliproxyapi.');
  }
  return existing;
}

function currentAuth(agentDir, id) {
  const file = authPath(agentDir);
  if (fs.lstatSync(file, { throwIfNoEntry: false })?.isSymbolicLink()) throw new Error('auth.json — ссылка. Измените ключ в Pi через /login cliproxyapi.');
  const auth = readObject(file, true);
  const credential = auth[id];
  // Only replace a known API-key login for this gateway, never unrelated OAuth credentials.
  let gatewayLogin = false;
  if (credential?.type === 'oauth' && usableKey(credential.access)) {
    try { gatewayLogin = sameGateway(JSON.parse(credential.refresh).baseUrl); } catch { /* not a CLIProxyAPI login */ }
  }
  if (Object.hasOwn(auth, id) && credential?.type !== 'api_key' && !gatewayLogin) {
    throw new Error('Провайдер уже настроен через Pi. Измените ключ через /login cliproxyapi.');
  }
  return auth;
}

async function saveConfig(agentDir, key, env) {
  await fsp.mkdir(agentDir, { recursive: true, mode: 0o700 });
  const previous = currentConfig(agentDir);
  const id = providerId(previous, env);
  const auth = currentAuth(agentDir, id);
  await writeJson(configPath(agentDir), { ...previous, apiKey: key, baseUrl: GATEWAY });
  // Match the pinned provider's /login flow. A plain api_key can load the catalog
  // but Pi's OAuth-only model registration cannot authenticate inference with it.
  const credential = { type: 'oauth', access: key, refresh: JSON.stringify({ baseUrl: GATEWAY }),
    expires: Date.now() + 100 * 365 * 24 * 60 * 60 * 1000 };
  await writeJson(authPath(agentDir), { ...auth, [id]: credential });
}

async function configurePi({ agentDir, env = process.env, home = os.homedir(), resources, apiKey, fetcher, run = exec }) {
  const pi = findPi(env, home);
  if (!pi) throw new Error('Сначала установите Tsunami Pi, затем нажмите «Проверить установку».');
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  const state = setupStatus({ agentDir, env, home });
  if (key) {
    currentAuth(agentDir, providerId(currentConfig(agentDir), env));
    await validateKey(key, fetcher);
  } else if (!state.configured) {
    throw new Error(`Введите ключ с ${gatewayHost()}.`);
  }
  if (!state.extension && resources) {
    await installBundledPi({ home, agentDir, resources, full: pi === path.join(bundledBin(home), 'pi') });
  } else if (!state.extension) {
    // Без заданного источника провайдера установка пропускается: публичная сборка не тянет внешние пакеты.
    const source = providerSource();
    if (source) {
      try {
        await run(pi, ['install', source], {
          cwd: home, env: piEnvironment({ ...env, GIT_TERMINAL_PROMPT: '0' }, home), timeout: 120_000, maxBuffer: 1024 * 1024,
        });
      } catch { throw new Error('Не удалось установить CLIProxyAPI. Проверьте сеть и доступ к источнику провайдера.'); }
    }
  }
  if (key) await saveConfig(agentDir, key, env);
}

// Tauri already carries the provider; do not install packages or rewrite settings.json.
function bundledGatewayStatus({ agentDir, env = process.env }) {
  const config = readObject(configPath(agentDir));
  const otherGateway = !!config.baseUrl && !sameGateway(config.baseUrl);
  const { configured } = setupStatus({ agentDir, env });
  return { configured, otherGateway, gateway: GATEWAY };
}

async function connectBundledGateway({ agentDir, env = process.env, apiKey, fetcher }) {
  const key = typeof apiKey === 'string' ? apiKey.trim() : '';
  currentAuth(agentDir, providerId(currentConfig(agentDir), env));
  await validateKey(key, fetcher);
  await saveConfig(agentDir, key, env);
  return bundledGatewayStatus({ agentDir, env });
}

module.exports = { GATEWAY, findPi, piEnvironment, isGatewayProvider, setupStatus, configurePi, gatewayProviderId, bundledGatewayStatus, connectBundledGateway };
