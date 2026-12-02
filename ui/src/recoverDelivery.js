// Read-only recovery. Never call prompt/follow_up or repeat a POST.
export async function recoverDelivery(id,{get,onMessage,onFinal,onRecovering,wait=ms=>new Promise(resolve=>setTimeout(resolve,ms))}) {
  onRecovering?.();
  let version='',failures=0,waitingSince=Date.now();
  for (;;) {
    try {
      const receipt=await get(`/api/pi/delivery?id=${encodeURIComponent(id)}`);
      if(!receipt.sessionId && !receipt.finished && Date.now()-waitingSince>60000) throw Error('Нет подтверждения запуска');
      const sid=receipt.sessionId;
      if(receipt.finished){
        if(!receipt.accepted || !sid || sid==='new') {
          onFinal({final:true,earlyAbort:true,terminalStatus:'error',piNotice:receipt.notice||'Pi не подтвердил отправку.'});return;
        }
        const page=await get(`/api/pi/history?conversationId=${encodeURIComponent(sid)}`);
        onMessage({message:true,piSessionId:sid,piAccepted:true});
        onFinal({final:true,terminalStatus:receipt.status,conversation:{conversationId:sid},runMessages:page.messages,piHistoryPage:{hasMore:page.hasMore,nextCursor:page.nextCursor},...(receipt.notice&&{error:{message:receipt.notice}})});return;
      }
      if(sid && sid!=='new') {
        const snapshot=await get(`/api/pi/run?limit=40&conversationId=${encodeURIComponent(sid)}&version=${encodeURIComponent(version)}`);
        if(snapshot.run?.responseId===id){
          version=snapshot.version;
          const r=snapshot.run;
          onMessage({message:true,piSessionId:sid,piAccepted:!!(r.userId||receipt.accepted),pi:r.response?.pi,text:r.response?.text,piQueue:r.queue,
            piTurnPage:{...r.historyPage,messages:r.messages.filter(m=>m.messageId!==id)}});
        }
      }
      failures=0;
    } catch {
      if(++failures>=6)throw Error('Не удалось восстановить связь. Проверьте историю перед повторной отправкой: Pi мог выполнить запрос.');
    }
    await wait(500);
  }
}
