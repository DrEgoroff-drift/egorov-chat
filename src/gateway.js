// Адрес шлюза задаётся окружением: в публичной сборке никакого конкретного хоста нет.
const DEFAULT_GATEWAY = 'https://gateway.example.invalid';
const GATEWAY = String(process.env.PI_GATEWAY_URL || DEFAULT_GATEWAY).replace(/\/+$/, '');
function gatewayHost() {
  try { return new URL(GATEWAY).host; } catch { return 'gateway'; }
}
// Источник провайдера CLIProxyAPI. В публичной сборке не задан: установка провайдера пропускается.
function providerSource() { return process.env.PI_PROVIDER_SOURCE || ''; }
module.exports = { GATEWAY, gatewayHost, providerSource };
