'use strict';
// Private Unix socket for the app's own Pi children. Electron is the sole writer.
const net=require('node:net');
const fs=require('node:fs');
const os=require('node:os');
const path=require('node:path');
async function serveTodos(store){
  const dir=fs.mkdtempSync(path.join(process.platform==='darwin'?'/tmp':os.tmpdir(),'egorov-todo-'));
  fs.chmodSync(dir,0o700);
  const address=path.join(dir,'pi.sock');
  const server=net.createServer(socket=>{
    let data='',finished=false;socket.setEncoding('utf8');socket.setTimeout(5000,()=>socket.destroy());socket.on('error',()=>{});
    socket.on('data',chunk=>{if(finished)return;data+=chunk;if(data.length>65000){socket.destroy();return;}if(!data.includes('\n'))return;finished=true;
      try{const op=JSON.parse(data.trim());let value;
        if(op.action==='search')value=store.search(op.query,op.scope);
        else if(op.action==='create'){const t=store.apply(op);value={id:t.id,title:t.title,due:t.due,sessionId:t.sessionId};}
        else throw new Error('Недоступное действие');
        socket.end(JSON.stringify({value}));
      }catch(e){socket.end(JSON.stringify({error:e.message}));}
    });
  });
  try{await new Promise((resolve,reject)=>{server.once('error',reject);server.listen(address,resolve);});}catch(e){fs.rmSync(dir,{recursive:true,force:true});throw e;}
  return {address,close(){server.close();fs.rmSync(dir,{recursive:true,force:true});}};
}
function requestTodo(address,params){return new Promise((resolve,reject)=>{
  const socket=net.createConnection(address);let data='';socket.setEncoding('utf8');socket.setTimeout(6000,()=>socket.destroy(new Error('Задачи не ответили')));socket.on('error',reject);socket.on('connect',()=>socket.write(JSON.stringify(params)+'\n'));socket.on('data',chunk=>data+=chunk);socket.on('end',()=>{try{const r=JSON.parse(data);if(r.error)throw new Error(r.error);resolve(r.value);}catch(e){reject(e);}});
});}
module.exports={serveTodos,requestTodo};
