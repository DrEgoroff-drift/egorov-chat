import { createServer, type Socket } from 'node:net';
import { join, dirname, isAbsolute } from 'node:path';
import {existsSync,readFileSync} from 'node:fs';
import { randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';
import type { ExtensionAPI, ExtensionContext } from '@earendil-works/pi-coding-agent';

// Transport only: pi-subagents owns the runtimes, projection, and control validation.
export default function (pi: ExtensionAPI) {
  const directory = process.env.EGOROV_FLEET_DIR;
  if (!directory) return;
  let close: (() => Promise<void>) | undefined;
  // Pi invalidates the outgoing context after session_shutdown and creates a
  // new extension instance even when the RPC process (and socket path) stays.
  pi.on('session_start', async (_event, ctx) => {
    if (ctx.mode !== 'rpc') return; // Never bind from an embedded subagent session.
    await close?.();
    const bridge = createBridge(pi, ctx);
    close = bridge.close;
    await bridge.listen(join(directory, `${process.pid}.sock`));
  });
  pi.on('session_shutdown', async () => {
    const stop = close;
    close = undefined;
    await stop?.();
  });
}

function createBridge(pi: ExtensionAPI, context: ExtensionContext) {
  const clients = new Set<Socket>();
  let active = true;
  const server = createServer(socket => {
    clients.add(socket);
    socket.once('close', () => clients.delete(socket));
    let input = '', handled = false;
    socket.setEncoding('utf8');
    socket.setTimeout(8000, () => socket.destroy());
    socket.on('error', () => {});
    socket.on('data', (chunk: string) => {
      if (handled) return;
      input += chunk;
      if (input.length > 16_384) { socket.destroy(); return; }
      if (!input.includes('\n')) return;
      handled = true;
      function finish(value: unknown) { if (!socket.destroyed) socket.end(JSON.stringify(value) + '\n'); }
      try {
        const { sessionId, method, params } = JSON.parse(input.trim());
        if (!active || context.sessionManager.getSessionId() !== sessionId) throw Error('Диалог сменился');
        if (method === 'catalog') {
          const ctx = context;
          // Prefer the package providing THIS session's tool, not a different bundled version.
          const owner=pi.getAllTools().find(t=>t.name==='subagent')?.sourceInfo?.path;
          let source=process.env.EGOROV_FLEET_DISCOVERY;
          if(owner&&isAbsolute(owner)) {
            let dir=dirname(owner);
            while(dirname(dir)!==dir){
              const file=join(dir,'src/agents/agents.js');
              if(existsSync(file)&&existsSync(join(dir,'package.json'))){
                try{if(JSON.parse(readFileSync(join(dir,'package.json'),'utf8')).name==='pi-subagents'){source=file;break;}}catch{/* not a supported installed owner */}
              }
              dir=dirname(dir);
            }
          }
          if (!source) { finish({version:1, success:true, data:[]}); return; }
          // Read-only discovery in this session's cwd, respecting Pi's project trust.
          void import(pathToFileURL(source).href).then(({discoverAgents}) => {
            if (!active || ctx.sessionManager.getSessionId() !== sessionId) throw Error('Диалог сменился');
            const {agents} = discoverAgents(ctx.cwd, 'both', ctx.model?.provider, {projectTrusted:ctx.isProjectTrusted?.() === true});
            finish({version:1, success:true, data:agents.slice(0,160).map((a:{name:string;description?:string}) => ({name:a.name, description:(a.description || '').slice(0,180)}))});
          }).catch(() => finish({version:1, success:true, data:[]}));
          return;
        }
        if (!['ping', 'status', 'stop', 'steer', 'spawn'].includes(method)) throw Error('Метод Fleet не разрешён');
        const requestId = randomUUID();
        const reply = `subagents:rpc:v1:reply:${requestId}`;
        const unsubscribe = pi.events.on(reply, (data: unknown) => finish(data));
        socket.once('close', unsubscribe);
        pi.events.emit('subagents:rpc:v1:request', { version:1, requestId, method, params });
      } catch (error) {
        finish({ success:false, error:{ message:error instanceof Error ? error.message : String(error) } });
      }
    });
  });
  return {
    listen(socketPath: string) {
      return new Promise<void>((resolve, reject) => {
        server.once('error', reject);
        server.listen(socketPath, () => {
          server.off('error', reject);
          server.unref();
          resolve();
        });
      });
    },
    close() {
      active = false;
      // Node removes its own socket on close. Wait for it before binding again,
      // but never wait for an outstanding Fleet operation to finish or retry it.
      return new Promise<void>(resolve => {
        server.close(() => resolve());
        for (const socket of clients) socket.destroy();
      });
    },
  };
}
