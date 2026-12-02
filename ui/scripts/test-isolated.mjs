// Build/test only a disposable dist. Never empty the live ui/dist and never attach to a running chat.
import {spawnSync} from 'node:child_process';import {mkdtempSync,rmSync} from 'node:fs';import {tmpdir} from 'node:os';import {join} from 'node:path';import {fileURLToPath} from 'node:url';
const root=fileURLToPath(new URL('../../',import.meta.url)),dist=mkdtempSync(join(tmpdir(),'egorov-ui-check-'));
function run(args,cwd){const r=spawnSync(process.execPath,args,{cwd,stdio:'inherit',env:{...process.env,PI_UI_PREVIEW_DIST:dist}});if(r.error)throw r.error;return r.status??1;}
try{process.exitCode=run(['node_modules/vite/bin/vite.js','build','--outDir',dist],join(root,'ui'))||run(['ui/scripts/check-chat.mjs'],root);}finally{rmSync(dist,{recursive:true,force:true});}
