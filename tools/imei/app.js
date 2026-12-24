'use strict';
const $=id=>document.getElementById(id), KEY='imei-writeoff-prototype-v1';
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
let state={groups:[],last:null,size:20,theme:matchMedia('(prefers-color-scheme:dark)').matches?'dark':'light'},pending=[],busy=false,timer;
try{const saved=JSON.parse(localStorage.getItem(KEY));if(saved&&Array.isArray(saved.groups))state={...state,...saved};}catch{showError('Не удалось прочитать сохранённый список. Исходные файлы можно загрузить заново.');}
function save(){
 try{localStorage.setItem(KEY,JSON.stringify(state));return true;}
 catch{showError('Не удалось сохранить список в браузере. Не закрывайте вкладку до завершения работы.');return false;}
}
function toast(s){$('toast').textContent=s;$('toast').classList.add('visible');clearTimeout(timer);timer=setTimeout(()=>$('toast').classList.remove('visible'),2300);}
function showError(s){$('errors').textContent=s;$('errors').hidden=!s;}
function settings(){document.documentElement.dataset.theme=state.theme;document.documentElement.style.setProperty('--imei-size',state.size+'px');$('size').value=state.size;}
const nodes=(x,n)=>[...x.getElementsByTagNameNS('*',n)];
async function parseBook(file){
 const zip=await JSZip.loadAsync(await file.arrayBuffer());
 async function xml(path){const entry=zip.file(path);if(!entry)throw Error('Не найдена структура Excel: '+path);const d=new DOMParser().parseFromString(await entry.async('string'),'application/xml');if(nodes(d,'parsererror').length)throw Error('Повреждён XML внутри файла');return d;}
 const book=await xml('xl/workbook.xml'),rel=await xml('xl/_rels/workbook.xml.rels');
 const links=new Map(nodes(rel,'Relationship').map(n=>[n.getAttribute('Id'),n.getAttribute('Target')]));
 const strings=zip.file('xl/sharedStrings.xml')?nodes(await xml('xl/sharedStrings.xml'),'si').map(n=>nodes(n,'t').map(t=>t.textContent).join('')):[];
 const sheets={};
 for(const sheet of nodes(book,'sheet')){
  const id=sheet.getAttributeNS('http://schemas.openxmlformats.org/officeDocument/2006/relationships','id');const target=links.get(id);if(!target)continue;
  const path=new URL(target,'https://local.invalid/xl/workbook.xml').pathname.slice(1),doc=await xml(path);
  sheets[sheet.getAttribute('name')]=nodes(doc,'row').map(row=>{const r={};for(const c of nodes(row,'c')){const col=(c.getAttribute('r')||'').match(/^[A-Z]+/)?.[0];const raw=nodes(c,'v')[0]?.textContent??'';const type=c.getAttribute('t');r[col]=type==='s'?strings[Number(raw)]:type==='inlineStr'?nodes(c,'t').map(t=>t.textContent).join(''):raw;}return r;});
 }
 return {sheets,date1904:nodes(book,'workbookPr')[0]?.getAttribute('date1904')==='1'};
}
function table(rows,required){if(!rows)return [];const idx=rows.findIndex(r=>required.every(h=>Object.values(r).includes(h)));if(idx<0)return [];const head=rows[idx];return rows.slice(idx+1).map(r=>Object.fromEntries(Object.entries(head).map(([col,name])=>[name,String(r[col]??'').trim()])));}
function readDate(s,date1904){const m=String(s).match(/(\d{1,2})\.(\d{1,2})\.(\d{4})/);if(m)return {day:+m[1],month:+m[2],year:+m[3]};if(/^\d+(\.\d+)?$/.test(s)&&Number(s)>10000){const d=new Date(Date.UTC(date1904?1904:1899,date1904?0:11,date1904?1:30)+Number(s)*86400000);return {day:d.getUTCDate(),month:d.getUTCMonth()+1,year:d.getUTCFullYear()};}return null;}
const pad=n=>String(n).padStart(2,'0');
const iso=d=>`${d.year}-${pad(d.month)}-${pad(d.day)}`;
function validDate(s){if(!/^\d{4}-\d{2}-\d{2}$/.test(s))return false;const d=new Date(s+'T12:00:00Z');return !isNaN(d)&&d.toISOString().slice(0,10)===s;}
async function extract(file){
 if(!/\.xlsx$/i.test(file.name))throw Error('Поддерживаются файлы .xlsx');if(file.size>30*1024*1024)throw Error('Файл больше 30 МБ');
 const {sheets,date1904}=await parseBook(file),tasks=table(sheets['Сборочные задания'],['№ задания','Наименование']);
 const separate=table(sheets.IMEI,['IMEI']);
 const imei=separate.length?separate:table(sheets['Сборочные задания'],['№ задания','IMEI']);
 if(!imei.length)throw Error('Не найдены данные с колонкой «IMEI» на листе «IMEI» или «Сборочные задания»');
 const taskMap=new Map();for(const r of tasks){const id=r['№ задания'];taskMap.set(id,taskMap.has(id)?null:r);}
 const invalid=[],items=[];
 for(const [i,r] of imei.entries()){let value=r.IMEI.replace(/[\s\u00a0]/g,'');if(!value)continue;if(/^\d+(\.\d+)?[eE]\+?\d+$/.test(value)){const n=Number(value);if(Number.isSafeInteger(n))value=String(n);}if(!/^\d{15}$/.test(value)){invalid.push(i+2);continue;}const task=taskMap.get(r['№ задания']);items.push({imei:value,task:r['№ задания'],model:task?.Наименование||'',sku:task?.['Артикул продавца']||'',copied:false});}
 if(invalid.length)throw Error('Некорректный IMEI в строках '+invalid.join(', ')+'. Исправьте файл: он не добавлен частично.');if(!items.length)throw Error('В файле нет заполненных IMEI');
 const stem=file.name.replace(/\.xlsx$/i,'').replace(/(?:\s*\(\d+\))+\s*$/,'').trim();
 const exported=stem.match(/^(.*?)\s+[—–-]\s+IMEI\s+[—–-]\s+(\d{1,2})[.-](\d{1,2})[.-](\d{4})\s+[—–-]\s+(WB-GI-\d+)$/i);
 const match=exported||stem.match(/^(.*?)\s*(\d{1,2})[-.](\d{1,2})(?:[-.](\d{4}))?$/),store=match?canonicalStore(match[1].replace(/[-_ ]+$/,'')):'';
 const dates=tasks.map(r=>readDate(r['Дата сканирования товара']||'',date1904)).filter(Boolean);
 const fallback=imei.map(r=>readDate(r.Дата||'',date1904)).filter(Boolean);
 let date='',note='';
 if(match){
  const day=+match[2],month=+match[3];
  const candidates=dates.filter(d=>d.day===day&&d.month===month);
  const years=[...new Set((candidates.length?candidates:dates.length?dates:fallback).map(d=>d.year))];
  const year=match[4]?+match[4]:years.length===1?years[0]:new Date().getFullYear();
  date=iso({day,month,year});
  if(!validDate(date))date='';
  note=match[4]?'Дата из имени файла':years.length!==1?'Подставлен текущий год. Проверьте дату.':candidates.length?'Год из даты сканирования товара':'Год из содержимого файла. Проверьте дату.';
  if(dates.some(d=>d.day!==day||d.month!==month))note+=' Дата в имени отличается от дат сканирования.';
  if(!date)note+=' Укажите корректную дату.';
 }else{const unique=[...new Set(dates.map(iso))];if(unique.length===1){date=unique[0];note='Дата из сканирования товара';}else note='Укажите дату поставки';}
 if(exported)note='Магазин и дата из имени файла · '+exported[5].toUpperCase();
 const emptyCount=imei.filter(r=>!r.IMEI.replace(/[\s\u00a0]/g,'')).length;
 if(emptyCount)note+=` · Строк без IMEI: ${emptyCount} — не добавлены`;
 const duplicateCount=items.length-new Set(items.map(r=>r.imei)).size;
 return {file:file.name,store,date,note,items,duplicateCount};
}
async function loadFiles(files){if(busy)return;busy=true;$('choose').disabled=true;showError('');pending=[];const errors=[];for(const file of files){try{pending.push(await extract(file));}catch(e){errors.push(file.name+': '+e.message);}}showError(errors.join('\n'));busy=false;$('choose').disabled=false;$('files').value='';renderImports();if(pending.length)enter($('importPanel'));}
function renderImports(){$('importPanel').hidden=!pending.length;$('imports').innerHTML=pending.map((p,i)=>`<div class="import-row"><div class="filename">${esc(p.file)} · ${p.items.length} IMEI</div><div class="fields"><label>Магазин<input type="text" data-store="${i}" value="${esc(p.store)}" placeholder="Например, течфон" required></label><label>Дата поставки<input type="date" data-date="${i}" value="${esc(p.date)}" required></label></div><div class="hint">${esc(p.note)}${p.duplicateCount?' · Повторов: '+p.duplicateCount+' (сохранятся все строки)':''}</div></div>`).join('');}
function commit(){const input=pending.map((p,i)=>({...p,store:canonicalStore(document.querySelector(`[data-store="${i}"]`).value),date:document.querySelector(`[data-date="${i}"]`).value}));const unresolved=input.filter(p=>!p.store||!validDate(p.date));let added=0,skipped=0;for(const p of input.filter(p=>p.store&&validDate(p.date))){const signature=JSON.stringify(p.items.map(r=>[r.task,r.imei]));if(state.groups.some(g=>storeKey(g.store)===storeKey(p.store)&&g.date===p.date&&g.signature===signature)){skipped++;continue;}const id=crypto.randomUUID();state.groups.push({id,store:p.store,date:p.date,file:p.file,signature,complete:false,items:p.items.map((r,i)=>({...r,id:id+':'+i}))});added+=p.items.length;}pending=unresolved;renderImports();showError(unresolved.length?'Остались файлы для уточнения:\n'+unresolved.map(p=>p.file+' — '+[!p.store?'укажите магазин':'',!validDate(p.date)?'укажите дату':''].filter(Boolean).join(', ')).join('\n'):'');for(const [i,p] of unresolved.entries()){for(const field of ['store','date']){const bad=field==='store'?!p.store:!validDate(p.date);document.querySelector(`[data-${field}="${i}"]`).setAttribute('aria-invalid',String(bad));}}save();if(!pending.length&&(added||skipped))navigate('work');else render();toast(`Добавлено: ${added} IMEI`+(skipped?` · уже загруженных файлов: ${skipped}`:''));}
const stores=[
 ['Fortune Phone','фортуна','fortune'],
 ['Techphone','течфон','тефон','техфон','techfon','techfone'],
 ['Phone Solution','фон солюшон','фон солюшн','phonesolutions'],
 ['Static Phone','статик фон','staticfon'],
 ['Phone Store','фон стор']
];
const aliasKey=name=>name.toLowerCase().replace(/[^\p{L}\p{N}]/gu,'');
function storeRank(name){
 const key=aliasKey(name);
 const rank=stores.findIndex(aliases=>aliases.some(alias=>aliasKey(alias)===key));
 return rank<0?stores.length:rank;
}
function canonicalStore(name){return stores[storeRank(name)]?.[0]??name.trim();}
function storeKey(name){return canonicalStore(name).toLowerCase();}
function backupKey(group){
 const signature=JSON.stringify(group.items.map(row=>[row.task,row.imei]));
 return JSON.stringify([storeKey(group.store),group.date,signature]);
}
function exportBackup(){
 const blob=new Blob([JSON.stringify({format:'imei-writeoff-backup',version:1,groups:state.groups})],{type:'application/json'});
 const url=URL.createObjectURL(blob);
 const link=document.createElement('a');
 link.href=url;
 link.download='spisanie-backup.json';
 link.click();
 setTimeout(()=>URL.revokeObjectURL(url),1000);
}
async function importBackup(file){
 let imported;
 try{
  const backup=JSON.parse(await file.text());
  if(backup?.format!=='imei-writeoff-backup'||backup.version!==1||!Array.isArray(backup.groups))throw Error();
  imported=backup.groups.map(group=>{
   if(typeof group?.store!=='string'||!group.store.trim()||typeof group.date!=='string'||!validDate(group.date)||!Array.isArray(group.items)||!group.items.length)throw Error();
   const id=crypto.randomUUID();
   const items=group.items.map((row,i)=>{
    if(typeof row?.imei!=='string'||!/^\d{15}$/.test(row.imei))throw Error();
    return {
     id:id+':'+i,imei:row.imei,copied:row.copied===true,
     task:typeof row.task==='string'?row.task:undefined,
     model:typeof row.model==='string'?row.model:'',
     sku:typeof row.sku==='string'?row.sku:'',
    };
   });
   return {id,store:canonicalStore(group.store),date:group.date,
    file:typeof group.file==='string'?group.file:'Резервная копия',
    signature:JSON.stringify(items.map(row=>[row.task,row.imei])),
    complete:group.complete===true,items};
  });
 }catch{showError('Не удалось прочитать резервную копию Списания.');return;}
 const known=new Set(state.groups.map(backupKey));
 const added=imported.filter(group=>{
  const key=backupKey(group);
  if(known.has(key))return false;
  known.add(key);
  return true;
 });
 const previous=state.groups;
 state.groups=[...previous,...added];
 if(!save()){state.groups=previous;return;}
 showError('');
 render();
 toast('Добавлено поставок: '+added.length+' · уже было: '+(imported.length-added.length));
}
let view='home',historyOrigin='home';
const expandedHistory=new Set();
function enter(node,{offset=5,duration=220}={}){
 if(!node||matchMedia('(prefers-reduced-motion: reduce)').matches)return;
 node.getAnimations().forEach(animation=>animation.cancel());
 node.animate(
  [{opacity:0,translate:'0 '+offset+'px'},{opacity:1,translate:'none'}],
  {duration,easing:'cubic-bezier(.22,.72,.25,1)'}
 );
}
function showView(){
 render();
 window.scrollTo({top:0,behavior:'instant'});
 enter(view==='home'?$('drop'):$('workspace'),{offset:view==='work'?0:5});
 enter($('contextCaption'),{offset:5,duration:180});
}
function navigate(next){
 if(next===view)return;
 if(next==='history')historyOrigin=view;
 view=next;
 $('search').value='';
 showView();
}
$('navBack').onclick=()=>navigate(view==='history'?historyOrigin:'home');
$('openHistory').onclick=()=>navigate('history');
$('resumeWork').onclick=()=>navigate('work');
function finishGroup(g){
 confirmAction('Завершить поставку?',`${canonicalStore(g.store)} · ${g.date.split('-').reverse().join('.')}\nСкопировано ${g.items.filter(r=>r.copied).length} из ${g.items.length}. Убедитесь, что последний заказ сохранён в HelloClient.`,()=>{
 const visible=[...document.querySelectorAll('[data-group]')].map(n=>n.dataset.group),idx=visible.indexOf(g.id),next=visible[idx+1]||visible[idx-1];
 g.complete=true;save();render();
 if(next)document.querySelector(`[data-group="${next}"]`)?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion:reduce)').matches?'instant':'smooth',block:'start'});
 else window.scrollTo({top:0,behavior:'instant'});
 });
}
function render(){
 $('drop').hidden=view!=='home';$('importPanel').hidden=view!=='home'||!pending.length;$('homeSummary').hidden=view!=='home';
 $('backupPanel').hidden=view!=='home';
 $('homeSummary').textContent=`В работе: ${state.groups.filter(g=>!g.complete).length} · В истории: ${state.groups.filter(g=>g.complete).length}`;
 $('resumeWork').hidden=view!=='home'||!state.groups.some(g=>!g.complete);
 $('homeSlot').classList.toggle('open',view!=='home');$('navBack').tabIndex=view==='home'?-1:0;
 $('navBack').setAttribute('aria-label',view==='history'?'Назад':'На главную');$('navBack').title=view==='history'?'Назад':'На главную';
 $('navPath').parentElement.setAttribute('stroke-width',view==='history'?'2.5':'2');
 $('navPath').setAttribute('d',view==='history'?'m14 6-6 6 6 6':'m3 10 9-7 9 7M5 9v11h5v-6h4v6h5V9');
 $('openHistory').hidden=view==='history';$('contextCaption').textContent=view==='history'?'История поставок':view==='work'?'Списание поставок':'IMEI под рукой';

 const q=$('search').value.trim().toLocaleLowerCase();
 const isHistory=view==='history';
 $('workspace').hidden=view==='home';
 $('historyFilter').hidden=!isHistory;
 let groups=state.groups.filter(g=>g.complete===isHistory);
 if(isHistory){
  const filter=$('historyStore');
  const selected=filter.value;
  const names=new Map(groups.map(g=>[storeKey(g.store),canonicalStore(g.store)]));
  filter.replaceChildren(new Option('Все магазины',''),...Array.from(names).sort((a,b)=>a[1].localeCompare(b[1],'ru')).map(([key,name])=>new Option(name,key)));
  filter.value=names.has(selected)?selected:'';
  if(filter.value)groups=groups.filter(g=>storeKey(g.store)===filter.value);
 }
 const all=groups.flatMap(g=>g.items);
 $('total').textContent=`${all.filter(r=>r.copied).length} / ${all.length} скопировано`;
 const counts=new Map();for(const g of state.groups)for(const r of g.items)counts.set(r.imei,(counts.get(r.imei)||0)+1);
 groups.sort((a,b)=>isHistory
  ?b.date.localeCompare(a.date)||storeRank(a.store)-storeRank(b.store)
  :storeRank(a.store)-storeRank(b.store)||a.date.localeCompare(b.date)||a.store.localeCompare(b.store,'ru'));
 let html='', previousDate;
 const showDateSeparators=isHistory&&!$('historyStore').value;
 for(const g of groups){const rows=g.items.filter(r=>[r.imei,r.model,r.sku,g.store,canonicalStore(g.store),...(stores[storeRank(g.store)]??[])].join(' ').toLocaleLowerCase().includes(q));if(!rows.length)continue;
 if(showDateSeparators&&g.date!==previousDate){
  const label=g.date.split('-').reverse().join('.');
  html+=`<h2 class="history-date"><time datetime="${esc(g.date)}">${esc(label)}</time></h2>`;
  previousDate=g.date;
 }
 const copied=g.items.filter(r=>r.copied).length;html+=`<article class="group ${g.complete?'complete':''}" data-group="${g.id}"><div class="group-head" ${g.complete?`role="button" tabindex="0" data-collapse="${g.id}" aria-expanded="${expandedHistory.has(g.id)||!!q}"`:""}><div class="group-title"><strong>${g.complete?`<span class="collapse-cue" aria-hidden="true">${expandedHistory.has(g.id)||q?"⌄":"›"}</span>`:""}${esc(canonicalStore(g.store))}</strong><span class="date">${g.date.split('-').reverse().join('.')}</span></div><div class="group-info"><span>${g.complete?'Завершено · ':''}${copied} из ${g.items.length} скопировано</span><span class="source-file" title="${esc(g.file)}">${esc(g.file)}</span></div><div class="progress"><span style="width:${copied/g.items.length*100}%"></span></div></div>`;
 if(g.complete&&!expandedHistory.has(g.id)&&!q){html+="</article>";continue;}
 html+='<div class="group-details">';
 for(const r of rows){html+=`<div class="imei-row ${r.copied?'copied':''} ${state.last===r.id?'last':''}"><button class="copy" data-copy="${r.id}" aria-label="Скопировать ${r.imei}"><span class="index">${g.items.indexOf(r)+1}</span><span><span class="number">${r.imei}</span><span class="model">${esc(r.model||'IMEI из поставки')}${counts.get(r.imei)>1?' · повтор':''}</span></span><span class="copy-icon" aria-hidden="true">${r.copied?'✓':'⧉'}</span></button>${r.copied?`<button class="reset-one" data-reset="${r.id}" title="Убрать отметку копирования" aria-label="Убрать отметку ${r.imei}">↶</button>`:''}</div>`;}
 if(!g.complete&&copied===g.items.length)html+=`<div class="finish-offer">Все IMEI скопированы. Сохраните последний заказ в HelloClient.<button data-finish="${g.id}" class="primary">Завершить поставку</button></div>`;
 html+=`<div class="group-actions"><button class="delete" data-delete="${g.id}">Удалить</button><button data-finish="${g.id}">${g.complete?'Вернуть в работу':'Завершить поставку'}</button></div></div></article>`;}
 $('groups').innerHTML=html||'<div class="empty">'+(q?'Ничего не найдено':'Здесь пока нет поставок. Загрузите файлы на главной или верните поставку из истории.')+'</div>';
}
function locate(id){for(const g of state.groups){const r=g.items.find(r=>r.id===id);if(r)return r;}}
async function copy(id){const r=locate(id);if(!r)return;try{let copied=false;if(navigator.clipboard&&window.isSecureContext){try{await navigator.clipboard.writeText(r.imei);copied=true;}catch{}}if(!copied){const t=document.createElement('textarea');t.value=r.imei;t.style.cssText='position:fixed;top:0;left:0;opacity:0';document.body.append(t);t.select();copied=document.execCommand('copy');t.remove();}if(!copied)throw Error();r.copied=true;state.last=id;save();render();document.querySelector(`[data-copy="${id}"]`)?.focus({preventScroll:true});toast('Скопировано: '+r.imei);}catch{showError('Браузер не разрешил копирование. Номер не отмечен. Попробуйте открыть приложение в Chrome или Edge.');}}
function confirmAction(title,text,action){$('confirmTitle').textContent=title;$('confirmText').textContent=text;$('confirm').returnValue='';$('confirm').onclose=()=>{if($('confirm').returnValue==='ok')action();};$('confirm').showModal();enter($('confirm'),{offset:8});}
$('choose').onclick=()=>$('files').click();$('files').onchange=e=>loadFiles([...e.target.files]);$('cancelImport').onclick=()=>{pending=[];renderImports();};$('commitImport').onclick=commit;
$('exportBackup').onclick=exportBackup;
$('openBackup').onclick=()=>$('backupFile').click();
$('backupFile').onchange=event=>{
 const file=event.target.files[0];
 event.target.value='';
 if(file)importBackup(file);
};
window.addEventListener('storage',event=>{
 if(event.key!==KEY||!event.newValue)return;
 try{
  const saved=JSON.parse(event.newValue);
  if(!Array.isArray(saved.groups))return;
  state={...state,...saved};
  settings();
  render();
 }catch{showError('Не удалось обновить список из другой вкладки.');}
});
$('drop').ondragover=e=>{e.preventDefault();$('drop').classList.add('drag');};$('drop').ondragleave=()=>$('drop').classList.remove('drag');$('drop').ondrop=e=>{e.preventDefault();$('drop').classList.remove('drag');loadFiles([...e.dataTransfer.files]);};
$('search').oninput=render;
$('historyStore').onchange=()=>{render();enter($('groups'));};
$('size').oninput=e=>{state.size=+e.target.value;settings();save();};$('theme').onclick=()=>{state.theme=state.theme==='dark'?'light':'dark';settings();save();};
$('groups').onkeydown=e=>{if(e.target.matches('[data-collapse]')&&(e.key==='Enter'||e.key===' ')){e.preventDefault();e.target.click();}};
$('groups').onclick=e=>{const head=e.target.closest('[data-collapse]');if(head){const id=head.dataset.collapse;const opening=!expandedHistory.has(id);if(opening)expandedHistory.add(id);else expandedHistory.delete(id);render();if(opening)enter(document.querySelector(`[data-group="${id}"] .group-details`));document.querySelector(`[data-collapse="${id}"]`)?.focus({preventScroll:true});return;}const b=e.target.closest('button');if(!b)return;if(b.dataset.copy)copy(b.dataset.copy);if(b.dataset.reset){locate(b.dataset.reset).copied=false;if(state.last===b.dataset.reset)state.last=null;save();render();}if(b.dataset.delete){const id=b.dataset.delete;confirmAction('Удалить поставку?','Будут удалены список и его отметки. Исходный Excel-файл останется на компьютере.',()=>{state.groups=state.groups.filter(g=>g.id!==id);save();render();});}if(b.dataset.finish){const g=state.groups.find(g=>g.id===b.dataset.finish);if(g.complete){g.complete=false;save();render();}else finishGroup(g);}};
settings();render();
if(window.self===window.top)enter(document.querySelector('main'),{offset:7,duration:260});
