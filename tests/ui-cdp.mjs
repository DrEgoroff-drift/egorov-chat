export async function connect(port = 9340) {
  const targets = await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
  const target = targets.find(item => item.type === 'page');
  if (!target) throw new Error('UI fixture window is not open');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((resolve,reject)=>{ws.onopen=resolve;ws.onerror=reject;});
  let id=0;
  const pending=new Map();
  ws.onmessage=({data})=>{
    const response=JSON.parse(data); const waiter=pending.get(response.id);
    if(!waiter)return; pending.delete(response.id);clearTimeout(waiter.timer);
    response.error?waiter.reject(new Error(response.error.message)):waiter.resolve(response.result);
  };
  const call=(method,params={})=>new Promise((resolve,reject)=>{
    const key=++id; const timer=setTimeout(()=>{pending.delete(key);reject(new Error(`Timeout: ${method}`));},15000);
    pending.set(key,{resolve,reject,timer});ws.send(JSON.stringify({id:key,method,params}));
  });
  const evaluate=async expression=>{
    const result=await call('Runtime.evaluate',{expression,returnByValue:true,awaitPromise:true});
    if(result.exceptionDetails)throw new Error(JSON.stringify(result.exceptionDetails));return result.result.value;
  };
  return {call,evaluate,close:()=>ws.close()};
}
