import {useCallback, useEffect, useState} from 'react';

export function fallbackHint(answer) {
  const last = answer.trim().split(/(?:\n+|(?<=[.!?])\s+)/).at(-1) || '';
  if (/^(?:показать|могу показать|хочешь,? покажу)\s+(?:тебе\s+)?(?:черновик|текст перед публикацией)/i.test(last)) return 'Покажи черновик перед публикацией';
  if (/^(?:показать|привести|разобрать|могу показать)\s+(?:конкретный\s+)?пример/i.test(last)) return 'Да, покажи пример';
  if (/^(?:shall I|would you like (?:me )?to) (?:show|share) (?:you )?(?:the |a )?draft\b/i.test(last)) return 'Show me the draft';
  return '';
}

export function hintMode() {
  const setting=localStorage.getItem('pi-replyHints');
  return ['off','false'].includes(setting)?'off':['model','true'].includes(setting)?'model':'local';
}

export function useReplyHint(current, busy, draft, attachmentCount) {
  const [target, setTarget] = useState(null);
  const [result, setResult] = useState(null);
  const mode=hintMode(), enabled=mode!=='off';
  const dismiss = useCallback(() => { setTarget(null); setResult(null); }, []);
  const offer = useCallback((id, rows, requestRow) => {
    const row = rows?.at(-1);
    const user = rows?.findLast(item => item.isCreatedByUser) || requestRow;
    // Text attachments are appended to Pi prompts after a separate «Файл:» line.
    const question = (user?.isCreatedByUser && typeof user.text === 'string' ? user.text : '').split(/(?:^|\n)Файл: [^\n]+\n/)[0].trim().slice(0, 800);
    const provider = row?.pi?.replyProvider, answer = row?.pi?.answer?.trim();
    if (id && row?.pi?.completedReply && answer && !row.isCreatedByUser && hintMode() !== 'off') {
      setTarget({id, provider, model:row.model, question, answer: answer.slice(-2000)});
    }
  }, []);
  const eligible = !!target && target.id === current && !busy && !draft && !attachmentCount && enabled;
  useEffect(() => {
    if (!target) return;
    if (!eligible) { if (!busy || target.id !== current || draft || attachmentCount || !enabled) dismiss(); return; }
    const local=fallbackHint(target.answer);
    if(mode==='local'){setResult({target,text:local});return;}
    const hintId=crypto.randomUUID();
    let finished = false, started=false;
    const settle = text => {
      if (finished) return;
      finished = true;
      clearTimeout(deadline);
      setResult({target, text: text?.skip === true ? '' : (typeof text === 'string' && text) || fallbackHint(target.answer)});
    };
    // Never swap a local suggestion for late model text under the user's cursor.
    const deadline = setTimeout(() => { if(started&&!finished)void window.piDesktop?.cancelHint?.(hintId)?.catch(()=>{}); settle(''); }, 20000);
    const timer = setTimeout(async () => {
      try {
        started=true;
        settle(await window.piDesktop?.replyHint?.({hintId,provider:target.provider, model:target.model, question:target.question, answer:target.answer}));
      } catch { settle(''); }
    }, 100);
    return () => { if(started&&!finished)void window.piDesktop?.cancelHint?.(hintId)?.catch(()=>{}); finished = true; clearTimeout(timer); clearTimeout(deadline); };
  }, [target, eligible, dismiss, mode]);
  return {offer, dismiss, hint: eligible && result?.target === target ? result.text : ''};
}
