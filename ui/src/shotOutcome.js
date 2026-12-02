// Look only after the last user message; an older successful answer is not a result for this frame.
export function shotFailure(final){
 if(!final||final.earlyAbort)return 'Отправка не подтверждена. Проверьте историю перед повтором.';
 if(final.terminalStatus==='aborted')return 'Анализ остановлен. Кадр не отправлялся повторно.';
 if(final.terminalStatus!=='complete')return final.error?.message||'Не удалось завершить анализ. Проверьте историю диалога.';
 const rows=final.runMessages||[],i=rows.findLastIndex(r=>r.isCreatedByUser),answer=rows.slice(i+1).findLast(r=>!r.isCreatedByUser&&r.pi?.answer?.trim());
 return i>=0&&answer?'':'Текст анализа не получен. Проверьте историю диалога.';
}
