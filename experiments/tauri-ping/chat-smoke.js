// Included by the explicit isolated native test only; never applied to the interactive pilot.
addEventListener('DOMContentLoaded', async () => {
  const q = s => document.querySelector(s);
  const wait = async (fn, name) => {
    for (let i = 0; i < 200; i++) {
      if (fn()) return;
      await new Promise(r => setTimeout(r, 100));
    }
    throw Error(name);
  };
  const report = (ok, stage) => fetch('/api/shell/rpc', {
    method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ op: 'smoke', command: { ok, stage } }),
  });
  const setField = (field, text) => {
    Object.getOwnPropertyDescriptor(Object.getPrototypeOf(field), 'value').set.call(field, text);
    field.dispatchEvent(new Event(field.tagName==='SELECT'?'change':'input', { bubbles: true }));
  };
  const json = async (url, body) => {
    const r = await fetch(url, body && { method:'POST', headers:{'content-type':'application/json'}, body:JSON.stringify(body) });
    const data = await r.json();
    if (!r.ok) throw Error(data.error || url);
    return data;
  };
  const stop = () => q('[aria-label="Остановить Pi"]');
  const hasAnswer = () => [...document.querySelectorAll('.prose')].some(n => n.textContent.trim().startsWith('TAURI_FIXTURE_OK'));
  const send = async text => {
    setField(q('#prompt-textarea'), text);
    await wait(() => q('[data-testid="send-button"]') && !q('[data-testid="send-button"]').disabled, 'send disabled');
    q('[data-testid="send-button"]').click();
  };
  const inspectActivity = async block => {
    block.querySelector('summary').click();
    const completedStep = name => [...block.querySelectorAll('.pi-step-done')].find(step => step.querySelector('.pi-step-name').textContent === name);
    await wait(() => completedStep('Чтение файла'), 'file read did not complete');
    const read = completedStep('Чтение файла');
    if (!read || !read.querySelector('.pi-step-hint').textContent.includes('pilot-fixture.txt')) throw Error('file read is missing in activity');
    const reasoning = completedStep('Рассуждения');
    if (!reasoning) throw Error('reasoning is missing in activity');
    read.querySelector('summary').click();
    reasoning.querySelector('summary').click();
    await wait(() => read.querySelector('pre')?.textContent.includes('TAURI_LOCAL_FILE_RESULT'), 'file result missing');
    await wait(() => reasoning.querySelector('pre')?.textContent.includes('TAURI_REASONING_FIXTURE'), 'reasoning text missing');
  };
  try {
    await wait(() => q('#prompt-textarea'), 'React composer missing');
    if (localStorage.getItem('pi-tasks-width') !== '365') throw Error('Allowlisted preferences not restored');
    if(location.pathname==='/c/new'&&localStorage.getItem('fixture:restart-off')!=='yes'){
      const input=q('#prompt-textarea'),header=q('.pi-titlebar'),title=q('.pi-title-button');
      if(getComputedStyle(input).lineHeight!=='18px'||getComputedStyle(title).fontSize!=='13px'||header.offsetHeight!==56)throw Error('Native composer or title typography reverted');
      const height=()=>input.getBoundingClientRect().height;
      const empty=height();setField(input,'Моро\n');await wait(()=>input.value==='Моро\n'&&height()>=empty+17,'Trailing blank line did not grow composer');
      setField(input,'Без пробела'.repeat(95));await wait(()=>height()>empty+18,'Wrapped draft did not grow');
      const wrap=height();setField(input,'Длинный черновик\n'.repeat(180));await wait(()=>input.scrollHeight>input.clientHeight&&height()>=wrap&&height()<=innerHeight*.45+1,'Long draft did not scroll');
      if(input.scrollWidth>input.clientWidth+1||input.getBoundingClientRect().bottom>q('[data-pi-bar]').getBoundingClientRect().top+1)throw Error('Text overflows composer controls');
      setField(input,'');await wait(()=>height()===empty,'Composer did not shrink after clearing');
    }
    const ipc=(name,args)=>window.__TAURI_INTERNALS__.invoke(name,args);
    const stateMatches=async expected=>{for(let i=0;i<80;i++){const s=await ipc('test_pet_state');if(Object.keys(expected).every(k=>s[k]===expected[k]))return;await new Promise(r=>setTimeout(r,50));}throw Error('Wrong native Ping state: '+JSON.stringify(expected));};
    async function openPingSettings(){q('[aria-label="Профиль и настройки"]').click();await wait(()=>q('nav[aria-label="Разделы настроек"]'),'settings for Ping');[...q('nav[aria-label="Разделы настроек"]').querySelectorAll('button')].find(b=>b.textContent.trim()==='Питомец').click();await wait(()=>q('[aria-label="Показывать питомца"]'),'Ping switch missing');}
    if(localStorage.getItem('fixture:restart-off')==='yes') {
      await stateMatches({enabled:false,window:false,shortcut:false});if(q('.pi-pet-dock'))throw Error('Disabled Ping returned after process restart');
      await openPingSettings();const sw=q('[aria-label="Показывать питомца"]');if(sw.getAttribute('aria-checked')!=='false')throw Error('Ping switch lost choice');sw.click();
      const hidden=()=>q('.pi-desk-pet')?.hidden;
      await wait(()=>q('.pi-pet-dock')&&!hidden(),'cannot turn Ping back on');await stateMatches({enabled:true,shortcut:true});
      const pingAction=()=>q('.pi-ping-settings .pi-ping-action');pingAction().click();await stateMatches({window:true});
      await wait(()=>hidden()&&pingAction()?.textContent==='Вернуть в чат','detached Ping still visible in chat');
      pingAction().click();await stateMatches({enabled:true,window:false,shortcut:true});
      await wait(()=>!hidden()&&q('.pi-pet-dock'),'settings did not return Ping to chat');
      await piDesktop.openNativePet();await stateMatches({window:true});
      q('input[name="pet-character"][value="owl"]').click();await stateMatches({character:'owl',window:true});
      await ipc('test_pet_state',{clickReturn:true});await stateMatches({enabled:true,window:false,shortcut:true,character:'owl'});
      await wait(()=>!hidden()&&q('.pi-pet-dock')?.getAttribute('aria-label').includes('Кернел')&&q('.ping-poster')?.naturalWidth===512,'desktop button did not return the selected pet to chat');
      const dock=q('.pi-desk-pet'), slide=()=>dock.getBoundingClientRect().left-parseFloat(dock.style.left);
      await wait(()=>q('.ping-3d[data-character="owl"]')&&Math.abs(slide())>12,'Кернел не начал полёт в WKWebView');
      dock.dispatchEvent(new PointerEvent('pointerenter'));const x=slide();await new Promise(r=>setTimeout(r,320));
      if(Math.abs(slide()-x)>1)throw Error('Кернел не остановился при наведении');
      dock.dispatchEvent(new PointerEvent('pointerleave'));
      sw.click();await stateMatches({enabled:false,window:false,shortcut:false});
      await report(true,'Ping stayed off after restart; compact native menu, size switch, desktop return and WKWebView patrol verified');return;
    }
    if (location.pathname !== '/c/new') {
      if (!(await piDesktop.todos()).tasks.some(t => t.title === 'Tauri local task')) throw Error('Local task missing after reload');
      await wait(hasAnswer, 'answer not restored');
      const answerAvatar = () => q('[data-side="assistant"] h2 .pi-mascot[data-mascot="dolphin"]');
      await wait(() => answerAvatar()?.naturalWidth && !answerAvatar().hasAttribute('data-animated'), 'idle avatar not restored');
      const avatarSource = answerAvatar().getAttribute('src');
      if (avatarSource !== '/assets/mascots/dolphin-mark.svg') throw Error('Idle avatar is not a static mark');
      const externalLink = q('.prose a[href^="https://example.invalid/report"]');
      if (externalLink?.target !== '_blank' || !externalLink.relList.contains('noreferrer')) throw Error('Markdown external link missing');
      const chatPath = location.pathname;
      externalLink.querySelector('strong').click();
      for (const url of ['file:///tmp/not-a-web-link', `${location.origin}/c/new`, 'https://user@example.invalid/report']) {
        const result=await fetch('/api/shell/rpc',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({op:'openExternalLink',command:{url}})});
        if (result.ok) throw Error('Unsafe destination passed the opener');
      }
      if (chatPath !== location.pathname || !hasAnswer()) throw Error('External link replaced the chat');
      await wait(() => q('.pi-activity:not(.pi-activity-live)'), 'activity not restored');
      await inspectActivity(q('.pi-activity:not(.pi-activity-live)'));
      await wait(() => q('.pi-title-button'), 'title');
      q('.pi-title-button').click();
      await wait(() => q('.pi-title-input'), 'rename field did not open');
      const name = q('.pi-title-input');
      setField(name, 'Independent pilot title');
      await new Promise(r => setTimeout(r, 40));
      name.form.requestSubmit();
      await wait(() => q('.pi-title-button')?.textContent === 'Independent pilot title', 'rename not shown');
      const hits = await piDesktop.searchSessions('TAURI_FIXTURE_OK', null);
      const sid = location.pathname.split('/').pop();
      if (!hits.some(h => h.sessionId === sid && h.matchId)) throw Error('Full-text match missing');
      const entries = await piDesktop.request({ type: 'get_entries' }, sid);
      const answer = entries.entries.find(e => e.message?.role === 'assistant' && e.message.stopReason === 'stop');
      const fork = await piDesktop.request({ type: 'fork_answer', entryId: answer.id }, sid);
      if (!fork.conversationId || fork.conversationId === sid) throw Error('Answer fork missing');
      await piDesktop.deleteSession(fork.conversationId);
      const remaining = await piDesktop.searchSessions('TAURI_FIXTURE_OK', null);
      if (!remaining.some(h => h.sessionId === sid) || remaining.some(h => h.sessionId === fork.conversationId)) throw Error('Fork cleanup touched source');
      q('button[aria-label="Терминал"]').click();
      await wait(() => q('[aria-label="Команда терминала"]'), 'terminal missing');
      setField(q('[aria-label="Команда терминала"]'), 'test -f created.txt && printf TAURI_TERMINAL_OK');
      await wait(() => q('.pi-command-run:not(:disabled)'), 'terminal run disabled');
      q('.pi-command-run').click();
      await wait(() => q('.pi-command-result pre')?.textContent.includes('TAURI_TERMINAL_OK'), 'terminal did not run in the chat folder');
      q('[aria-label="Закрыть терминал"]').click();
      await send('Stop fixture');
      await wait(() => document.body.innerText.includes('LOCAL_STOP_STREAM') && stop(), 'stop was not available during stream');
      const liveAvatar = () => q('[data-side="assistant"] h2 .pi-mascot[data-mascot="dolphin"][data-animated]');
      await wait(() => liveAvatar()?.naturalWidth, 'live mascot did not load');
      const image = liveAvatar();
      if (image.getAttribute('src') !== avatarSource || getComputedStyle(image.parentElement).contain !== 'paint') throw Error('Live mascot changed image or can paint outside its avatar box');
      const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
      if (getComputedStyle(image).animationName !== (reduced ? 'none' : 'pi-avatar-motion')) throw Error('Avatar motion does not match reduced-motion preference');
      stop().click();
      await wait(() => !stop(), 'stop failed');
      q('[title="Подагенты диалога"]').click();
      const fleet = () => q('[aria-label="Fleet"]');
      await wait(() => fleet()?.textContent.includes('Fleet fixture run'), 'Fleet snapshot missing');
      [...fleet().querySelectorAll('button')].find(b => b.textContent === 'Уточнить задание').click();
      await wait(() => q('[aria-label="Уточнение для Fleet"]'), 'Fleet steering input not opened');
      const steer = q('[aria-label="Уточнение для Fleet"]');
      setField(steer, 'Fixture steering');
      await wait(() => !steer.form.querySelector('[type="submit"]').disabled, 'Fleet steering disabled');
      steer.form.requestSubmit();
      await wait(() => fleet()?.textContent.includes('Готово'), 'Fleet steering not acknowledged');
      const fleetButton = text => [...fleet().querySelectorAll('button')].find(button => button.textContent === text);
      fleetButton('Подготовить запуск').click();
      await wait(() => fleetButton('Добавить роль'), 'Fleet launch form missing');
      fleetButton('Проверить перед запуском').click();
      await wait(()=>fleet().querySelector('[role=alert]')?.textContent.includes('имя роли'),'Fleet accepted invalid role');
      await new Promise(r=>setTimeout(r,3700));if(!fleet().querySelector('[role=alert]'))throw Error('Fleet polling erased action error');
      await wait(()=>fleet().querySelector('select[name=agent] option[value=scout]'),'effective Fleet role catalog missing');
      fleetButton('Добавить роль').click();
      await wait(() => fleet().querySelectorAll('fieldset').length === 2, 'cannot add second Fleet role');
      for(const [i,row] of [...fleet().querySelectorAll('fieldset')].entries()){
        const agent=row.querySelector('[name=agent]'),model=row.querySelector('[name=model]'),task=row.querySelector('textarea');
        setField(agent, i ? 'reviewer' : 'scout'); setField(model, 'local-fixture/pilot'); setField(task, 'Synthetic task only');
      }
      fleetButton('Проверить перед запуском').click();
      await wait(() => fleet().textContent.includes('по очереди') && fleetButton('Подтвердить запуск'), 'Fleet preview missing');
      if(fleet().textContent.includes('Fleet launch received'))throw Error('Fleet launched before confirmation');
      fleetButton('Подтвердить запуск').click();
      await wait(() => fleet().textContent.includes('Fleet launch received'), 'native Fleet sequential RPC rejected');
      q('[aria-label="Закрыть Fleet"]').click();
      const { models } = await json('/api/pi/job-models');
      if (!models.some(m => m.id === 'pilot' && m.provider === 'local-fixture')) throw Error('Job model missing');
      const job = await json('/api/pi/jobs', { action:'create', job:{ name:'Automation fixture', prompt:'TAURI_AUTOMATION_SMOKE', cwd:await piDesktop.getWorkspace(), model:'local-fixture/pilot' } });
      const run = await json('/api/pi/jobs', { action:'run', id:job.id });
      let finished;
      for (let i=0; i<80; i++) {
        finished = (await json('/api/pi/jobs')).runs.find(row => row.id === run.id);
        if (!['queued','running'].includes(finished?.status)) break;
        await new Promise(r => setTimeout(r, 200));
      }
      if (finished?.status !== 'succeeded' || finished.output !== 'TAURI_AUTOMATION_OK') throw Error('Automation did not finish: '+JSON.stringify(finished));
      const originalTrust = await piDesktop.getTrust();
      if (originalTrust.trusted !== null || !(await piDesktop.setTrust(true)).trusted || !(await piDesktop.getTrust()).trusted) throw Error('workspace trust did not persist');
      const imported = await piDesktop.importSession();
      if (!imported.imported || (await piDesktop.importSession()).imported) throw Error('Pi JSONL import missing or duplicated');
      const exported = await piDesktop.request({type:'export_html'}, sid);
      if (!exported.path?.endsWith('.html')) throw Error('HTML export missing');
      // Reuse the idle Pi process for the imported chat and then for the original.
      for (const id of [imported.sessionId, sid]) {
        const status = await piDesktop.request({type:'fleet_status',includeRoles:true}, id);
        if (!status?.asyncSnapshot || !status.roles?.some(role => role.name==='scout')) throw Error('Fleet missing after switching chat');
      }
      q('[aria-label="Профиль и настройки"]').click();
      await wait(() => q('nav[aria-label="Разделы настроек"]'), 'settings did not open');
      [...q('nav[aria-label="Разделы настроек"]').querySelectorAll('button')].find(b => b.textContent.trim() === 'Подключения').click();
      const setup = () => q('[aria-label="Подключение Pi"]');
      const input = () => setup()?.querySelector('[aria-label="Ключ шлюза Pi"]');
      await wait(input, 'gateway setup missing for clean profile');
      const submitKey = async key => {
        setField(input(), key);
        await wait(() => input()?.form.querySelector('[type="submit"]:not(:disabled)'), 'gateway button disabled');
        input().form.requestSubmit();
      };
      await submitKey('sk-tauri-fixture-rejected');
      await wait(() => setup()?.querySelector('[role="alert"]')?.textContent.includes('Шлюз не принял ключ') && !input()?.disabled, 'invalid key was not rejected');
      const rejected = await piDesktop.gatewayStatus();
      if (rejected.configured) throw Error('rejected key changed the existing profile');
      await submitKey('sk-tauri-fixture-accepted');
      await wait(() => setup()?.textContent.includes('Шлюз принял ключ') && !input(), 'accepted key not confirmed or still visible');
      const nav=()=>q('nav[aria-label="Разделы настроек"]');[...nav().querySelectorAll('button')].find(b=>b.textContent.trim()==='Навыки').click();
      const resource=()=>[...document.querySelectorAll('.pi-resource-card')].find(card=>card.textContent.includes('/skill:fixture-guide'));
      await wait(()=>resource()?.textContent.includes('Synthetic skill for Settings.')&&resource()?.textContent.includes('Как запустить')&&resource()?.textContent.includes('Что может изменить'),'Pi skill guide missing');
      resource().querySelector('button').click();await wait(()=>q('#prompt-textarea').value==='/skill:fixture-guide ','guide must insert, not send');
      setField(q('#prompt-textarea'),'');
      if(await piDesktop.replyHint({hintId:'native-test-hint',provider:'cliproxyapi',model:'fixture',question:'Пример?',answer:'Показать пример?'})!=='Покажи пример')throw Error('native gateway hint bridge failed');
      q('.pi-pet-dock').click();await wait(()=>q('.pi-pet-menu'),'Ping menu');
      q('.pi-pet-close').click();await wait(()=>!q('.pi-pet-menu')&&q('.pi-desk-pet')?.hidden===false,'closing menu removed Ping');
      q('.pi-pet-dock').click();await wait(()=>q('.pi-pet-menu'),'Ping menu reopened');[...q('.pi-pet-menu').querySelectorAll('button')].find(b=>b.textContent==='Настройки питомца…').click();
      await wait(()=>q('[aria-label="Горячая клавиша питомца"]'),'shortcut setting missing');
      const shortcut=q('[aria-label="Горячая клавиша питомца"]');if(shortcut.getAttribute('aria-checked')!=='true')shortcut.click();
      await stateMatches({enabled:true,window:false,shortcut:true});
      q('.pi-ping-settings .pi-ping-action').click();await stateMatches({enabled:true,window:true,shortcut:true});
      for(let i=0;i<2;i++) if (!await ipc('test_pet_shortcut')) throw Error('registered shortcut did not toggle Ping');
      q('[aria-label="Показывать питомца"]').click();await wait(()=>!q('.pi-pet-dock'),'chat Ping still visible');await stateMatches({enabled:false,window:false,shortcut:false});
      let blocked=false;try{await piDesktop.openNativePet();}catch{blocked=true;}if(!blocked)throw Error('Disabled native Ping reopened');
      localStorage.setItem('fixture:restart-off','yes');
      await window.__TAURI_INTERNALS__.invoke('plugin:window|close');
      await report(true, `Chat, stable WKWebView avatars, tasks, personal vault, attachments, non-Git Fleet, automation, gateway setup and Ping off; build=${q('.pi-sidebar-build b')?.textContent}`);
      return;
    }
    await window.__TAURI_INTERNALS__.invoke('plugin:window|toggle_maximize');
    await window.__TAURI_INTERNALS__.invoke('plugin:window|toggle_maximize');
    if (Math.abs(q('.pi-titlebar').getBoundingClientRect().top) > 1) throw Error('Duplicate top inset');
    const sidebar = q('#pi-sidebar');
    const ctl = q('#pi-sidebar-collapse');
    const sidebarWidth = sidebar.clientWidth;
    if (!ctl || ctl.getBoundingClientRect().left < 76) throw Error('Sidebar button overlaps macOS controls');
    const bounds = s => q(s).getBoundingClientRect();
    const mark=q('.pi-sidebar-brand .pi-wordmark'), word=mark.querySelector('strong'), tag=mark.querySelector('span');
    const logo=bounds('.pi-wordmark img'), chrome=bounds('.pi-sidebar-chrome'), newChat=bounds('.pi-new-chat');
    if (word.textContent!=='egorov'||tag?.textContent!=='CHAT'||getComputedStyle(word).fontSize!=='24px'||getComputedStyle(tag).fontSize!=='9px') throw Error('Original wordmark typography changed');
    if (logo.width!==32||logo.top-chrome.bottom<8||newChat.top-logo.bottom<14||Math.abs(logo.left-newChat.left-6)>1) throw Error(`Wordmark spacing: ${JSON.stringify({size:logo.width,top:logo.top-chrome.bottom,bottom:newChat.top-logo.bottom,left:logo.left-newChat.left})}`);
    const landingMark=bounds('.pi-landing-brand .pi-wordmark'), composer=bounds('[data-testid=composer-surface]');
    const landingLogo=q('.pi-landing-brand img');
    if (landingLogo.getAttribute('src')!==q('.pi-sidebar-brand img').getAttribute('src')||landingLogo.getBoundingClientRect().width!==72||getComputedStyle(q('.pi-landing-brand strong')).fontSize!=='48px'||getComputedStyle(q('.pi-landing-brand span')).fontSize!=='18px'||composer.top-landingMark.bottom<28||Math.abs((landingMark.left+landingMark.right-composer.left-composer.right)/2)>6) throw Error('Landing wordmark differs from the sidebar or is too close to the composer');
    const footer=bounds('.pi-sidebar-footer'), badge=bounds('.pi-sidebar-build'), account=bounds('.pi-sidebar-account'), terminal=bounds('.pi-sidebar-terminal');
    if (!/^\d+$/.test(q('.pi-sidebar-build b').textContent)||Math.abs((footer.left+footer.right-badge.left-badge.right)/2)>1||badge.left<account.right||badge.right>terminal.left) throw Error('Build badge missing or not centred');
    ctl.click();
    const restore = () => q('#pi-sidebar-restore');
    await wait(() => sidebar.clientWidth===0 && sidebar.inert && restore()===document.activeElement,'Collapsed sidebar cannot be restored');
    const rect = restore().getBoundingClientRect();
    if (rect.left < 76 || !restore().contains(document.elementFromPoint(rect.x + rect.width/2, rect.y + rect.height/2))) throw Error('Restore button overlaps window chrome');
    restore().click();
    await wait(() => sidebar.clientWidth===sidebarWidth && !sidebar.inert,'Sidebar did not recover its width');
    q('[aria-label="Открыть поиск"]').click();
    const search = () => q('input[aria-label="Поиск по чатам"]');
    await wait(() => search() && q('.pi-sidebar-toolbar').inert && search()===document.activeElement,'Full-width search did not open');
    q('[aria-label="Закрыть поиск"]').click();
    await wait(() => search()?.closest('[role=search]').inert && !q('.pi-sidebar-toolbar').inert,'Search did not return to toolbar');
    q('button[aria-label="Фильтры и порядок"]').click();
    await wait(() => q('.pi-sidebar-menu')?.hidden===false,'Sidebar menu missing');
    q('button[aria-label="Фильтры и порядок"]').click();
    await wait(() => q('.pi-sidebar-menu')?.hidden,'Sidebar menu still open');
    if (!q('.pt-compose')) q('.pi-outline-button')?.click();
    await wait(() => q('[aria-label="Новая задача"]'), 'task panel missing');
    setField(q('[aria-label="Новая задача"]'), 'Tauri local task');
    await wait(() => !q('[aria-label="Добавить задачу"]').disabled, 'task input');
    q('[aria-label="Добавить задачу"]').click();
    await wait(() => q('.pt-row-body')?.textContent.includes('Tauri local task'), 'task not in panel');
    q('[aria-label="Настройки задач"]').click();await wait(()=>[...document.querySelectorAll('button')].find(b=>b.textContent.includes('Выбрать папку Obsidian')),'task vault button');
    [...document.querySelectorAll('button')].find(b=>b.textContent.includes('Выбрать папку Obsidian')).click();await wait(()=>document.querySelector('.pt-scroll small')?.textContent.includes('fixture-vault'),'personal vault selection not applied');q('[aria-label="Настройки задач"]').click();
    const originalWorkspace = await piDesktop.getWorkspace();
    const nextWorkspace = originalWorkspace.replace(/\/Library\/Application Support\/Egorov Tauri Pilot\/workspace$/, '/fixture-project');
    const selected = await piDesktop.setWorkspace(nextWorkspace);
    if (!selected.endsWith('/fixture-project') || await piDesktop.getWorkspace() !== selected) throw Error('workspace not switched');
    const picker = q('[data-testid="attachment-picker"]');
    const dropped = new DataTransfer();
    dropped.items.add(new File(['NATIVE_ATTACHMENT_SMOKE'], 'fixture-note.txt', {type:'text/plain'}));
    picker.files = dropped.files;
    picker.dispatchEvent(new Event('change', {bubbles:true}));
    await wait(() => document.body.textContent.includes('fixture-note.txt'), 'native attachment not in composer');
    q('[aria-label="Профиль и настройки"]').click();
    await wait(() => q('nav[aria-label="Разделы настроек"]'), 'settings for mascot missing');
    [...q('nav[aria-label="Разделы настроек"]').querySelectorAll('button')].find(b => b.textContent.trim() === 'Оформление').click();
    await wait(() => q('input[name="pi-mascot"][value="dolphin"]'), 'mascot settings missing');
    q('input[name="pi-mascot"][value="dolphin"]').click();
    await wait(() => q('.pi-mascot-option img[data-mascot="dolphin"][data-animated]'), 'selected mascot preview missing');
    const marks = [...document.querySelectorAll('.pi-mascot-options img[data-mascot]')];
    if (marks.length !== 9 || marks.some(img => img.getAttribute('src') !== `/assets/mascots/${img.dataset.mascot}-mark.svg`)) throw Error('Avatar preview switches to an animated SVG');
    q('[aria-label="Закрыть настройки"]').click();
    await send('Local smoke — read pilot-fixture.txt, then reply TAURI_FIXTURE_OK');
    await wait(() => q('.pi-activity-live .pi-activity-current')?.textContent.includes('TAURI_REASONING_FIXTURE'), 'reasoning not streamed to activity');
    await wait(() => q('.pi-activity-live .pi-activity-current')?.textContent.includes('Чтение файла'), 'file read not streamed to activity');
    await inspectActivity(q('.pi-activity-live'));
    const prompt = () => q('.pi-inline-confirmation');
    await wait(() => prompt()?.textContent.includes('Tauri fixture: reject first') && prompt().querySelectorAll('button').length === 2, 'first approval prompt missing');
    [...prompt().querySelectorAll('button')].find(b => b.textContent === 'Отклонить запрос').click();
    await wait(() => prompt()?.textContent.includes('Tauri fixture: accept second') && prompt().querySelectorAll('button').length === 2, 'second approval prompt missing');
    [...prompt().querySelectorAll('button')].find(b => b.textContent === 'Подтвердить').click();
    await wait(() => location.pathname !== '/c/new' && hasAnswer() && !stop(), 'model response not shown');
    await wait(()=>[...document.querySelectorAll('.pt-row-body')].some(n=>n.textContent.includes('Agent-created task')),'open panel missed agent-created task');
    location.reload();
  } catch (e) {
    await report(false, String(e?.message || e));
  }
});
