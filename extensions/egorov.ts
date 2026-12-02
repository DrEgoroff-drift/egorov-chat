import { createRequire } from 'node:module';

const require = createRequire(__filename);
const { openEgorov } = require('../open-egorov.js');

export default function (pi: {
  registerCommand: (
    name: string,
    command: {
      description: string;
      handler: (args: string, ctx: { ui: { notify: (message: string, level?: string) => void } }) => Promise<void>;
    },
  ) => void;
}) {
  pi.registerCommand('egorov', {
    description: 'Открыть интерфейс Egorov Chat',
    handler: async (_args, ctx) => {
      try {
        openEgorov();
        ctx.ui.notify('Egorov Chat открыт. Это твой Pi и твои диалоги.', 'info');
      } catch (error) {
        ctx.ui.notify(error instanceof Error ? error.message : String(error), 'error');
      }
    },
  });
}
