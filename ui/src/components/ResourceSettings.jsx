import {resourceGuide} from '../resourceGuide';
const labels={skill:'Навыки Pi',prompt:'Шаблоны запросов',command:'Команды расширений'};
const origins={user:'Профиль Pi',project:'Эта папка',temporary:'Текущий сеанс'};
export default function ResourceSettings({commands,error,query,onRetry,onCommand}){
 const cards=(commands||[]).filter(c=>c?.name).map(command=>({command,...resourceGuide(command)}));
 const q=query.toLowerCase().trim();
 const show=cards.filter(r=>`${r.command.name} ${r.title} ${r.about} ${r.example||''} ${r.changes||''} ${r.description}`.toLowerCase().includes(q));
 return <section className="pi-resource-list" aria-label="Навыки и команды Pi">
  <p className="pi-resource-intro"><strong>Навык — инструкция для Pi, а не фоновая программа.</strong> Pi может применить подходящий навык по вашей просьбе. Кнопка в карточке только вставляет команду в чат: можно дописать свою задачу и решить, отправлять ли её. Файлы и настройки меняются только при выполнении соответствующих действий.</p>
  {error?<div role="alert"><p>{error}</p><button type="button" onClick={onRetry}>Повторить загрузку</button></div>:!commands?<p role="status">Загружаю навыки текущего диалога…</p>:!show.length?<p role="status">{q?'По этому запросу ничего не найдено.':'Pi не загрузил навыки и команды для этой папки.'}</p>:null}
  {Object.keys(labels).map(kind=>{const rows=show.filter(r=>r.kind===kind);if(!rows.length)return null;return <section key={kind} aria-label={labels[kind]}>
   <h3>{labels[kind]} <small>{rows.length}</small></h3>
   {kind==='prompt'&&<p className="pi-resource-note">Шаблон подставляет заготовку запроса; это не отдельный инструмент.</p>}
   {kind==='command'&&<p className="pi-resource-note">Команда вызывает действие расширения. Некоторые команды рассчитаны на терминал Pi.</p>}
   {rows.map(({command,title,about,example,changes,description,known,source})=><article className="pi-resource-card" key={`${command.source}:${command.name}`}>
    <div className="pi-resource-title"><h4>{title}</h4>{origins[source]&&<small>{origins[source]}</small>}</div>
    <code>/{command.name}</code>
    <p>{about}</p>
    {kind==='skill'&&<p className="pi-resource-example"><b>Как запустить:</b> опишите задачу в чате или вставьте <code>/{command.name}</code>, добавьте задачу и отправьте.</p>}
    {kind==='skill'&&<p className="pi-resource-example"><b>Что может изменить:</b> {changes||'Pi не сообщает отдельный список действий для этого навыка. Перед запуском можно попросить Pi прочитать инструкцию и объяснить, какие файлы или сервисы она затрагивает, не выполняя её.'}</p>}
    {example&&<p className="pi-resource-example"><b>Пример:</b> {example}</p>}
    {known&&description&&description!==about&&<details><summary>Описание автора</summary><p>{description}</p></details>}
    <button type="button" onClick={()=>onCommand(`/${command.name} `)}>Вставить в чат</button>
   </article>)}
  </section>})}
 </section>;
}
