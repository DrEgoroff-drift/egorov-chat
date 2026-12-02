const fs = require('node:fs');
const path = require('node:path');
const release = process.env.EGOROV_MAC_RELEASE === '1';
const staging = process.env.EGOROV_MAC_STAGING;
const output = process.env.EGOROV_MAC_OUTPUT;
if (!staging || !output) throw new Error('Use npm run pack:mac.');

module.exports = {
  appId: 'dev.egorov.chat',
  productName: 'Egorov Chat',
  forceCodeSigning: release,
  directories: { output },
  files: ['src/**', 'ui/dist/**', 'assets/egorov-ai.png', 'bin/**', 'extensions/egorov.ts', 'extensions/personal-todos.ts', 'open-egorov.js', 'package.json'],
  extraResources: [
    { from: path.join(staging,'ping-window-shot'), to:'ping-window-shot' },
    { from: path.join(staging, 'pi-runtime'), to: 'pi-runtime' },
  ],
  artifactName: 'Egorov-Chat-${version}-${arch}.${ext}',
  mac: {
    category: 'public.app-category.developer-tools',
    icon: 'assets/egorov-ai.icns',
    target: ['dmg', 'zip'],
    hardenedRuntime: release,
    identity: release ? process.env.CSC_NAME : '-',
    notarize: release,
    extendInfo: { NSAppleEventsUsageDescription: 'Egorov Chat открывает Pi в Терминале по вашему запросу.' },
  },
  dmg: {
    window: { width: 560, height: 290 },
    contents: [
      { x: 105, y: 135, type: 'file' },
      { x: 265, y: 135, type: 'file', path: path.join(staging, 'Pi Terminal.app') },
      { x: 445, y: 135, type: 'link', path: '/Applications' },
    ],
  },
  publish: release ? [{ provider: 'generic', url: process.env.EGOROV_MAC_FEED }] : null,
};
