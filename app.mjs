import { platforms, dateKey, calculate, aggregate, periodRange, elapsed, validEntry } from './model.mjs';

const icons = {
 route:'<circle cx="5" cy="18" r="2"/><circle cx="19" cy="6" r="2"/><path d="M7 18h9a3 3 0 0 0 0-6H8a3 3 0 0 1 0-6h9"/>',
 grid:'<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>',
 chart:'<path d="M4 3v17h17M9 15v-4m5 4V7m5 8V4"/>',
 calendar:'<rect x="3" y="5" width="18" height="16" rx="2"/><path d="M7 3v4m10-4v4M3 10h18"/>',
 list:'<rect x="5" y="3" width="14" height="18" rx="2"/><path d="M8 8h8m-8 4h8m-8 4h5"/>',
 settings:'<circle cx="12" cy="12" r="3"/><path d="m10 3-.7 2.3-2 1.1-2.4-.5-2 3.5 1.7 1.7v2l-1.7 1.7 2 3.5 2.4-.5 2 1.1.7 2.1h4l.7-2.1 2-1.1 2.4.5 2-3.5-1.7-1.7v-2l1.7-1.7-2-3.5-2.4.5-2-1.1L14 3z"/>',
 moon:'<path d="M20.5 14A9 9 0 0 1 10 3.5 9 9 0 1 0 20.5 14z"/>',sun:'<circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l2 2m10 10 2 2M5 19l2-2M17 7l2-2"/>',
 plus:'<path d="M12 5v14M5 12h14"/>',clock:'<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
 play:'<path d="m8 5 11 7-11 7z" fill="currentColor"/>',pause:'<path d="M9 5v14m6-14v14"/>',stop:'<rect x="6" y="6" width="12" height="12" rx="2"/>',
 wallet:'<rect x="3" y="5" width="18" height="15" rx="2"/><path d="M21 10h-6a3 3 0 0 0 0 6h6m-6-3h.01"/>',
 gain:'<path d="m4 17 6-6 4 4 6-8m-5 0h5v5"/>',fuel:'<path d="M4 21V5a2 2 0 0 1 2-2h6a2 2 0 0 1 2 2v16M2 21h14M4 10h10m0 3h2a2 2 0 0 1 2 2v2a2 2 0 0 0 4 0v-6l-4-4"/>',
 edit:'<path d="m4 16-1 5 5-1L20 8l-4-4zM14 6l4 4"/>',close:'<path d="m6 6 12 12M18 6 6 18"/>',
 mic:'<rect x="9" y="2" width="6" height="13" rx="3"/><path d="M5 10v2a7 7 0 0 0 14 0v-2m-7 9v3"/>'
};
const icon = name => '<span data-icon="'+name+'"><svg viewBox="0 0 24 24" aria-hidden="true">'+icons[name]+'</svg></span>';
const views = { overview:['Обзор','grid'], statistics:['Статистика','chart'], calendar:['Календарь','calendar'], records:['Смены','list'], settings:['Настройки','settings'] };
const periods = { day:'День', week:'Неделя', month:'Месяц', year:'Год' };
const colors = ['#ed615d','#26a58a','#f1a347','#8a6ac5','#6d879d'];
const money = value => new Intl.NumberFormat('en-US',{style:'currency',currency:'USD'}).format(value);
const decimals = value => new Intl.NumberFormat('ru-RU',{maximumFractionDigits:2}).format(value);
const fromDate = key => new Date(key+'T12:00:00');
const formatDate = (key, options) => fromDate(key).toLocaleDateString('ru-RU', options);
const shiftDays = (key, days) => { const date = fromDate(key); date.setDate(date.getDate()+days); return dateKey(date); };
const esc = value => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[c]);
const $ = selector => document.querySelector(selector);
const key = 'delivery-tracker-v1';
const backupKey = key+'-previous';
const emptyTimer = () => ({seconds:0, startedAt:null, date:null});
const defaults = () => ({version:1, entries:[], timer:emptyTimer(), draft:null, settings:{theme:'system',mpg:25,gas:0,deductionRate:0,taxRate:0}});
const validSettings = settings => settings && ['system','light','dark'].includes(settings.theme) &&
  ['mpg','gas','deductionRate','taxRate'].every(name => Number.isFinite(settings[name]) && settings[name] >= 0) && settings.taxRate <= 100;
function validState(value) {
  return value?.version === 1 && Array.isArray(value.entries) && value.entries.every(validEntry) &&
    new Set(value.entries.map(row=>row.id)).size === value.entries.length && validSettings(value.settings) &&
    value.timer && Number.isFinite(value.timer.seconds) && value.timer.seconds >= 0 &&
    (value.timer.startedAt === null || Number.isFinite(value.timer.startedAt)) &&
    (value.timer.date === null ? value.timer.startedAt === null && value.timer.seconds === 0 : /^\d{4}-\d{2}-\d{2}$/.test(value.timer.date));
}
function read(keyName) {
  try { const value=JSON.parse(localStorage.getItem(keyName)); return validState(value) ? value : null; }
  catch { return null; }
}
function storedRevision() {
  try { return localStorage.getItem(key); } catch { return null; }
}
let revision = storedRevision();
const original = read(key);
const recovered = original ? null : read(backupKey);
let state = original ?? recovered ?? defaults();
let period = 'week';
let anchor = dateKey();
let calendarDay = dateKey();
let calendarMonth = calendarDay.slice(0,7)+'-01';
let toastTimer;
let draftTimer;
let editContext;
let draftDirty = false;
let recognition;
let recognitionWindow;
let focusBeforeDialog;
const themeQuery = matchMedia('(prefers-color-scheme: dark)');

function notify(message, persistent=false) {
  clearTimeout(toastTimer);
  const editorStatus = $('#editor-status');
  const visibleStatus = $('#editor').open && editorStatus ? editorStatus : $('#toast');
  visibleStatus.textContent = message;
  if (!persistent) toastTimer = setTimeout(() => { visibleStatus.textContent=''; }, 4600);
}

function persist(next, snapshot=false) {
  try {
    if (storedRevision() !== revision) {
      notify('Журнал изменился в другой вкладке. Скопируйте несохранённые значения и обновите страницу.', true);
      return false;
    }
    if (snapshot) localStorage.setItem(backupKey, JSON.stringify(state));
    const serialized = JSON.stringify(next);
    localStorage.setItem(key, serialized);
    revision = serialized;
    state = next;
    return true;
  } catch {
    notify('Хранилище недоступно или заполнено. Выгрузите резервную копию в настройках.', true);
    return false;
  }
}
function updateTheme() {
  const dark = state.settings.theme === 'dark' || (state.settings.theme === 'system' && themeQuery.matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  $('meta[name="theme-color"]').content = dark ? '#11191e' : '#f5f7f9';
  $('#theme').innerHTML = icon(dark ? 'sun' : 'moon');
}
const currentView = () => Object.hasOwn(views, location.hash.slice(1)) ? location.hash.slice(1) : 'overview';
const duration = seconds => [Math.floor(seconds/3600),Math.floor(seconds/60)%60,Math.floor(seconds)%60].map(value=>String(value).padStart(2,'0')).join(':');
const inRange = (rows, start, end) => rows.filter(row=>row.date>=start && row.date<end);
const selectRows = (selectedPeriod, day) => inRange(state.entries,...periodRange(selectedPeriod,day));
const dateLong = key => formatDate(key,{day:'numeric',month:'long',year:'numeric'});
const intro = (title, text, right='') => '<div class="intro"><div><h1>'+title+'</h1><p>'+text+'</p></div>'+right+'</div>';
const button = (label, act, glyph='', css='secondary', attributes='') => '<button type="button" class="'+css+'" data-action="'+act+'" '+attributes+'>'+(glyph?icon(glyph):'')+esc(label)+'</button>';
const empty = (glyph, title, text) => '<div class="empty">'+icon(glyph)+'<strong>'+title+'</strong><p>'+text+'</p></div>';
const selector = () => '<div class="segmented" aria-label="Период">'+Object.entries(periods).map(([id,label])=>button(label,'period','', '', 'data-id="'+id+'" aria-pressed="'+(id===period)+'"')).join('')+'</div>';

function timerCard() {
  const timer = state.timer;
  const running = timer.startedAt !== null;
  return '<section class="hero" aria-label="Таймер смены"><svg class="hero-art" viewBox="0 0 350 165" aria-hidden="true"><path d="M28 107c31-6 42-48 78-48s40 58 81 60 47-68 88-68h41" stroke-dasharray="4 6"/><circle cx="26" cy="107" r="7"/><circle cx="320" cy="51" r="7"/><circle cx="320" cy="51" r="13"/></svg><div><div class="hero-label">'+icon('clock')+'Таймер смены</div><div id="timer-value" class="timer">'+duration(elapsed(timer))+'</div><div class="timer-state"><i></i>'+(running?'Смена идёт':timer.date?'На паузе':'Готов к старту')+'</div></div><div class="hero-controls">'+
    (running ? button('Пауза','pause','pause','primary') : button(timer.date?'Продолжить':'Начать смену','start','play','primary'))+
    (timer.date?button('Завершить','finish','stop'):'')+'</div></section>';
}
function metric(name, value, desc, glyph, color='') {
  return '<article class="metric"><div class="metric-icon '+color+'">'+icon(glyph)+'</div><div class="metric-label">'+name+'</div><div class="metric-value">'+value+'</div><small>'+desc+'</small></article>';
}
function metrics(totals) {
  return '<div class="metrics">'+metric('Общий заработок',money(totals.gross),'Включая доплаты','wallet')+metric('Чистая прибыль',money(totals.profit),'До расчётных налогов','gain','blue')+
    metric('Прибыль в час',money(totals.hourly),'За активное время','clock','purple')+metric('Пробег',decimals(totals.miles)+' миль','Топливо '+money(totals.fuel),'route','orange')+'</div>';
}
function chart(rows, start, end, mode) {
  const buckets = [];
  const weekday = ['Пн','Вт','Ср','Чт','Пт','Сб','Вс'];
  if (mode==='year') {
    const year=start.slice(0,4);
    for(let i=1;i<=12;i++){
      const stamp=year+'-'+String(i).padStart(2,'0');
      buckets.push([formatDate(stamp+'-01',{month:'short'}).replace('.',''), rows.filter(row=>row.date.startsWith(stamp))]);
    }
  } else if (mode==='day') {
    for(const name of platforms) buckets.push([name, rows.map(row=>({extra:row.pay[name]}))]);
    buckets.push(['Доплаты',rows.map(row=>({extra:row.extra}))]);
  } else {
    let i=0;
    for(let day=start;day<end;day=shiftDays(day,1),i++) buckets.push([mode==='week'?weekday[i]:Number(day.slice(-2)),rows.filter(row=>row.date===day)]);
  }
  const values=buckets.map(([,items])=>aggregate(items).gross);
  const peak=Math.max(...values);
  const step=peak>0?Math.max(1,Math.ceil(peak/4)):25;
  return '<article class="card"><div class="card-top"><div><h2>Динамика заработка</h2><p class="subtitle">'+(mode==='day'?'По источникам за день':'Заработок за выбранный период')+'</p></div><div class="legend"><i></i> Заработок</div></div><div class="graph" style="--columns:'+buckets.length+'"><div class="axis">'+[4,3,2,1,0].map(n=>'<span>$'+n*step+'</span>').join('')+'</div><div class="plot"><div class="bars">'+values.map((value,i)=>'<div class="bar-slot" title="'+esc(buckets[i][0]+' · '+money(value))+'" aria-label="'+esc(buckets[i][0]+' · '+money(value))+'"><div class="bar '+(value?'':'zero')+'" style="height:'+value/(step*4)*100+'%"></div></div>').join('')+'</div><div class="graph-labels" aria-hidden="true">'+buckets.map(([label],i)=>'<span>'+(mode==='month'&&i%5?'':esc(label))+'</span>').join('')+'</div></div></div></article>';
}
function platformsCard(rows) {
  return '<article class="card"><div class="card-top"><div><h2>По платформам</h2><p class="subtitle">Источники заработка</p></div></div>'+platforms.map((name,i)=>'<div class="platform-row"><i class="platform-dot" style="--dot:'+colors[i]+'"></i><span>'+name+'</span><strong>'+money(rows.reduce((sum,row)=>sum+row.pay[name],0))+'</strong></div>').join('')+'</article>';
}
function recordsCard(rows,title,limit=Infinity) {
  const items=[...rows].sort((a,b)=>b.date.localeCompare(a.date) || (b.updatedAt??0)-(a.updatedAt??0)).slice(0,limit);
  return '<section class="card"><div class="card-top"><h2>'+title+'</h2>'+(limit<Infinity?'<a class="compact secondary" href="#records">Все смены</a>':'')+'</div>'+
    (items.length?items.map(row=>'<div class="record"><div><strong>'+dateLong(row.date)+'</strong><small>'+duration(row.seconds)+' · '+decimals(row.miles)+' миль'+(row.notes?' · '+esc(row.notes):'')+'</small></div><strong>'+money(calculate(row).profit)+'</strong>'+button('','edit','edit','icon-button','aria-label="Редактировать смену" data-id="'+esc(row.id)+'"')+'</div>').join(''):empty('list','Смен пока нет','Начните таймер или добавьте смену вручную.'))+'</section>';
}
function taxCard(totals) {
  const items=[['Доплаты',totals.extra],['Топливо',totals.fuel],['Прочие рабочие расходы',totals.expenses],['Налоговые вычеты',totals.deduction],['Налоговый резерв',totals.tax],['Прибыль после резерва',totals.afterTax]];
  return '<article class="card"><div class="card-top"><div><h2>Расходы и налоги</h2><p class="subtitle">Резерв по ставкам, указанным в сменах</p></div></div><dl class="details">'+items.map(([name,value])=>'<div><dt>'+name+'</dt><dd>'+money(value)+'</dd></div>').join('')+'<div><dt>Топливо, галлоны</dt><dd>'+decimals(totals.gallons)+'</dd></div></dl></article>';
}
function dashboard(isStats) {
  const today=dateKey();
  const day=isStats?anchor:today;
  const [start,end]=periodRange(period,day);
  const rows=selectRows(period,day);
  const totals=aggregate(rows);
  const right=isStats?'<label class="field">Дата в периоде<input id="anchor" type="date" class="filter-date" value="'+anchor+'"></label>':'<div class="date-chip">'+icon('calendar')+dateLong(today)+'</div>';
  const draft=state.draft ? '<div class="toolbar" style="margin-bottom:12px">'+button('Открыть черновик','draft','edit')+'</div>' : '';
  return intro(isStats?'Статистика':'Обзор',isStats?'Доходы, расходы и рабочее время':'Следите за сменами, заработком и расходами в одном месте.',right)+
    (isStats?'':timerCard()+draft)+'<section aria-label="Сводка"><div class="section-head"><h2>Сводка заработка</h2>'+selector()+'</div>'+metrics(totals)+'</section>'+
    '<div class="grid">'+chart(rows,start,end,period)+platformsCard(rows)+'</div>'+
    (isStats?taxCard(totals):recordsCard(state.entries,'Последние смены',4));
}
function calendarPage() {
  const [start,end]=periodRange('month',calendarMonth);
  const blanks=(fromDate(start).getDay()+6)%7;
  const days=['Пн','Вт','Ср','Чт','Пт','Сб','Вс'].map(name=>'<span class="dow">'+name+'</span>');
  for(let i=0;i<blanks;i++) days.push('<span aria-hidden="true"></span>');
  for(let day=start;day<end;day=shiftDays(day,1)) {
    const rows=selectRows('day',day);
    days.push('<button class="day '+(day===calendarDay?'selected':'')+'" data-action="select-day" data-id="'+day+'" aria-pressed="'+(day===calendarDay)+'" aria-label="'+dateLong(day)+(rows.length?' · '+money(aggregate(rows).profit):'')+'"><span>'+Number(day.slice(-2))+'</span>'+(rows.length?'<small>'+money(aggregate(rows).profit)+'</small>':'')+'</button>');
  }
  return intro('Календарь','Смены и чистая прибыль по дням.')+'<div class="stack"><section class="card"><div class="card-top"><h2>'+formatDate(start,{month:'long',year:'numeric'})+'</h2><div class="toolbar">'+button('‹','previous','','icon-button','aria-label="Предыдущий месяц"')+button('›','next','','icon-button','aria-label="Следующий месяц"')+'</div></div><div class="calendar">'+days.join('')+'</div></section>'+recordsCard(selectRows('day',calendarDay),dateLong(calendarDay))+'<div>'+button('Добавить смену на эту дату','new-day','plus','primary')+'</div></div>';
}
function settingsPage() {
  const settings=state.settings;
  return intro('Настройки','Оформление, параметры расчёта и резервные копии.')+'<div class="settings-grid"><article class="card"><h2>Оформление и расчёты</h2><form id="preferences" class="stack"><p>Значения подставляются в новые смены. Ставку налогового резерва и вычет за милю задаёте вы.</p><label class="field">Тема<select name="theme">'+Object.entries({system:'Как на устройстве',light:'Светлая',dark:'Тёмная'}).map(([id,label])=>'<option value="'+id+'" '+(settings.theme===id?'selected':'')+'>'+label+'</option>').join('')+'</select></label><div class="field-grid">'+
    field('mpg','Расход автомобиля, MPG',settings.mpg)+field('gas','Цена бензина, $/галлон',settings.gas)+field('deductionRate','Налоговый вычет, $/милю',settings.deductionRate)+field('taxRate','Налоговый резерв, %',settings.taxRate,false,'max="100"')+
    '</div><div><button class="primary">Сохранить настройки</button></div></form></article><article class="card"><h2>Резервные копии</h2><p>Данные сохраняются в этом браузере. Храните JSON в приложении «Файлы» или iCloud Drive, чтобы восстановить смены после очистки браузера или смены телефона.</p><div class="toolbar">'+button('Скачать JSON','export-json','','primary')+button('Импорт JSON','import')+button('Экспорт CSV','export-csv')+'</div><input type="file" id="import-file" accept=".json,application/json" hidden><p>Импорт добавляет отсутствующие смены. При совпадении ID сохраняется текущая запись.</p><div class="toolbar">'+button('Локальный снимок','restore','','secondary',read(backupKey)?'':'disabled')+'</div><p>Локальный снимок позволяет восстановить записи перед последним изменением журнала.</p><div class="toolbar">'+button('Запросить постоянное хранилище','persistent')+'</div></article></div>';
}
function render() {
  const view=currentView();
  $('#nav').innerHTML=Object.entries(views).map(([id,[label,glyph]])=>'<a href="#'+id+'" '+(id===view?'aria-current="page"':'')+'>'+icon(glyph)+'<span>'+label+'</span></a>').join('');
  $('#breadcrumb').innerHTML=icon(views[view][1])+views[view][0];
  $('#main').innerHTML=view==='overview'||view==='statistics'?dashboard(view==='statistics'):view==='calendar'?calendarPage():view==='settings'?settingsPage():intro('Смены','История заработка и расходов по сменам.')+recordsCard(state.entries,'Все смены');
  updateTheme();
}

function field(name,label,value='',voice=false,attributes='') {
  const step = attributes.includes('step=') ? '' : 'step="any"';
  const input='<input name="'+esc(name)+'" type="number" inputmode="decimal" min="0" '+step+' value="'+esc(value)+'" '+attributes+'>';
  return '<div class="field"><label for="f-'+esc(name)+'">'+label+'</label><div class="input-wrap">'+input.replace('<input ','<input id="f-'+esc(name)+'" ')+(voice?button('','voice','mic','icon-button','aria-label="Продиктовать сумму" data-id="'+esc(name)+'"'):'')+'</div></div>';
}
function formEntry(form) {
  const fields=new FormData(form);
  const n=name=>Number(fields.get(name)||0);
  return {
    id:editContext.id,date:fields.get('date'),seconds:n('hours')*3600+n('minutes')*60+n('seconds'),
    miles:n('miles'),mpg:n('mpg'),gas:n('gas'),extra:n('extra'),expenses:n('expenses'),deductionRate:n('deductionRate'),
    otherDeduction:n('otherDeduction'),taxRate:n('taxRate'),notes:fields.get('notes').trim(),
    pay:Object.fromEntries(platforms.map((name,i)=>[name,n('pay'+i)])),updatedAt:Date.now()
  };
}
function saveDraft() {
  if (!editContext || !$('#editor').open || (!draftDirty && !editContext.timer)) return true;
  const values=Object.fromEntries(new FormData($('#shift-form')));
  return persist({...state,draft:{context:editContext,values}});
}
function openEditor(existing=null, date=dateKey(), timer=false, draft=null) {
  const prefs=state.settings;
  const entry=existing ?? {date,seconds:timer?elapsed(state.timer):0,mpg:prefs.mpg,gas:prefs.gas,deductionRate:prefs.deductionRate,taxRate:prefs.taxRate};
  editContext=draft?.context ?? {id:existing?.id ?? crypto.randomUUID(),existing:!!existing,timer};
  draftDirty=!!draft;
  focusBeforeDialog=document.activeElement;
  const form=$('#shift-form');
  form.innerHTML='<div class="form-top"><h2 id="editor-title">'+(editContext.existing?'Редактирование смены':'Новая смена')+'</h2>'+button('','close','close','icon-button','aria-label="Закрыть редактор"')+'</div>'+
    '<label class="field">Дата смены<input name="date" type="date" required value="'+esc(entry.date)+'"></label>'+
    '<fieldset class="form-section"><legend>Активное время</legend><div class="field-grid time-inputs">'+field('hours','Часы',Math.floor(entry.seconds/3600),false,'step="1"')+field('minutes','Минуты',Math.floor(entry.seconds/60)%60,false,'max="59" step="1"')+field('seconds','Секунды',Math.floor(entry.seconds)%60,false,'max="59" step="1"')+'</div></fieldset>'+
    '<fieldset class="form-section"><legend>Заработок, USD</legend><div class="field-grid">'+platforms.map((name,i)=>field('pay'+i,name,entry.pay?.[name]??'',true)).join('')+field('extra','Доплаты и чаевые',entry.extra??'',true)+'</div></fieldset>'+
    '<fieldset class="form-section"><legend>Пробег и рабочие расходы</legend><div class="field-grid">'+field('miles','Пробег, мили',entry.miles??'')+field('mpg','Экономичность, MPG',entry.mpg)+field('gas','Бензин, $/галлон',entry.gas)+field('expenses','Прочие расходы, USD',entry.expenses??'',true)+'</div></fieldset>'+
    '<fieldset class="form-section"><legend>Налоговый резерв</legend><div class="field-grid">'+field('deductionRate','Вычет, $/милю',entry.deductionRate)+field('otherDeduction','Прочие вычеты, USD',entry.otherDeduction??'')+field('taxRate','Ставка, %',entry.taxRate,false,'max="100"')+'</div></fieldset>'+
    '<label class="field">Заметка<textarea name="notes" rows="2" maxlength="500">'+esc(entry.notes??'')+'</textarea></label><p class="dialog-summary" id="live-totals"></p>'+
    '<p id="editor-status" class="subtitle" role="status"></p><div class="dialog-actions">'+(editContext.existing?button('Удалить','delete','','danger'):'')+button('Закрыть','close')+'<button class="primary">Сохранить смену</button></div>';
  if (draft) for(const [name,value] of Object.entries(draft.values)) if(form.elements.namedItem(name)) form.elements.namedItem(name).value=value;
  updateTotals();
  $('#editor').showModal();
}
function updateTotals() {
  const form=$('#shift-form');
  const entry=formEntry(form);
  form.elements.mpg.setCustomValidity(entry.miles>0 && entry.mpg<=0?'Укажите MPG больше нуля для расчёта топлива.':'');
  const result=calculate(entry);
  $('#live-totals').textContent='Топливо '+money(result.fuel)+' · Прибыль '+money(result.profit)+' · В час '+money(result.hourly)+' · После резерва '+money(result.afterTax);
}
function closeEditor() {
  if (!$('#editor').open) return;
  clearTimeout(draftTimer);
  recognition?.abort();
  if (!saveDraft()) return;
  $('#editor').close();
  editContext=null;
  render();
  (focusBeforeDialog?.isConnected ? focusBeforeDialog : $('.add'))?.focus();
}
async function confirmAction(title,copy) {
  const dialog=$('#confirm');
  $('#confirm-title').textContent=title;
  $('#confirm-copy').textContent=copy;
  dialog.returnValue='';
  dialog.showModal();
  return new Promise(resolve=>dialog.addEventListener('close',()=>resolve(dialog.returnValue==='yes'),{once:true}));
}
async function openNew(existing,date,timer=false) {
  if (state.draft && state.draft.context.id===existing?.id) return openEditor(null,undefined,false,state.draft);
  if (state.draft && !(await confirmAction('Открыть другую смену?','В текущем черновике есть несохранённые данные. Продолжение заменит этот черновик.'))) return;
  if (state.draft && !persist({...state,draft:null})) return;
  openEditor(existing,date,timer);
}
function voiceInput(name) {
  const Speech=window.SpeechRecognition ?? window.webkitSpeechRecognition;
  if (!Speech) { keyboardDictation(name); return; }
  recognition?.abort();
  const session=new Speech();
  recognition=session;
  recognitionWindow=editContext;
  session.lang='ru-RU';
  session.onresult=event=>{
    if(recognition!==session || editContext!==recognitionWindow) return;
    const phrase=event.results[0][0].transcript.replace(/\bUSD\b/gi,'').replace(/[\s$]/g,'').replace(',','.');
    const match=phrase.match(/^\d+(?:\.\d{1,2})?\.?$/);
    if(!match) { notify('Продиктуйте число, например «25,50».'); return; }
    const input=$('#shift-form').elements.namedItem(name);
    input.value=Number(phrase.replace(/\.$/,''));
    input.dispatchEvent(new Event('input',{bubbles:true}));
    notify('Сумма добавлена');
  };
  session.onerror=event=>{ if(event.error!=='aborted' && editContext===recognitionWindow) keyboardDictation(name); };
  try { session.start(); notify('Скажите сумму'); } catch { keyboardDictation(name); }
}
function keyboardDictation(name) {
  const dialog=$('#dictation');
  const input=$('#dictated-value');
  if(dialog.open) return;
  input.value='';
  dialog.returnValue='';
  dialog.showModal();
  dialog.addEventListener('close',()=>{
    if(dialog.returnValue!=='apply' || !editContext) return;
    const amount=Number(input.value.trim().replace(',','.'));
    const target=$('#shift-form').elements.namedItem(name);
    target.value=amount;
    target.dispatchEvent(new Event('input',{bubbles:true}));
    target.focus();
  },{once:true});
}
function download(filename, payload, mime) {
  const url=URL.createObjectURL(new Blob([payload],{type:mime}));
  const link=document.createElement('a');
  link.href=url;
  link.download=filename;
  document.body.append(link);
  link.click();
  link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),30000);
}
function exportCsv() {
  const header=['Дата','Активное время, сек.',...platforms,'Доплаты USD','Мили','MPG','Цена USD/галлон','Галлоны','Бензин USD','Прочие расходы USD','Заработок USD','Прибыль USD','Прибыль USD/час','Вычет USD/милю','Прочие вычеты USD','Вычеты USD','Ставка %','Резерв USD','Прибыль после резерва USD','Заметка'];
  const quote=value=>'"'+String(value).replaceAll('"','""')+'"';
  const rows=state.entries.map(row=>{
    const c=calculate(row);
    const notes=/^[\s]*[=+@-]|^[\t\r\n]/.test(row.notes)?"'"+row.notes:row.notes;
    return [row.date,row.seconds,...platforms.map(name=>row.pay[name]),row.extra,row.miles,row.mpg,row.gas,c.gallons.toFixed(3),c.fuel,row.expenses,c.gross,c.profit,c.hourly,row.deductionRate,row.otherDeduction,c.deduction,row.taxRate,c.tax,c.afterTax,notes];
  });
  download('delivery-tracker-'+dateKey()+'.csv','\uFEFF'+[header,...rows].map(row=>row.map(quote).join(',')).join('\r\n'),'text/csv;charset=utf-8');
}
function mergeBackup(copy, usePreferences=false) {
  const ids=new Set(state.entries.map(row=>row.id));
  const newRows=copy.entries.filter(row=>!ids.has(row.id));
  const next={...state,entries:[...state.entries,...newRows]};
  if (usePreferences) {
    next.settings=copy.settings;
    if(!next.timer.date) next.timer=copy.timer;
    if(!next.draft && validDraft(copy.draft)) next.draft=copy.draft;
  }
  if (persist(next,true)) { render(); notify('Добавлено смен: '+newRows.length); }
}
function validDraft(draft) {
  return draft?.context && typeof draft.context.id==='string' && typeof draft.context.existing==='boolean' &&
    typeof draft.context.timer==='boolean' && draft.values && typeof draft.values.date==='string' &&
    Object.values(draft.values).every(value=>typeof value==='string');
}

const actions={
  new:()=>openNew(),
  'new-day':()=>openNew(null,calendarDay),
  edit:id=>{const row=state.entries.find(item=>item.id===id); if(row) openNew(row);},
  draft:()=>{ if(validDraft(state.draft)) { if(state.draft.context.timer && state.timer.startedAt!==null && !actions.pause()) return; openEditor(null,undefined,false,state.draft); } },
  close:closeEditor,
  period:id=>{ period=id; render(); document.querySelector('[data-action="period"][data-id="'+id+'"]')?.focus(); },
  start:()=>{
    if(persist({...state,timer:{...state.timer,startedAt:Date.now(),date:state.timer.date??dateKey()}})) render();
  },
  pause:()=>{
    const seconds=elapsed(state.timer);
    const draft=state.draft?.context.timer ? {...state.draft,values:{...state.draft.values,hours:String(Math.floor(seconds/3600)),minutes:String(Math.floor(seconds/60)%60),seconds:String(seconds%60)}} : state.draft;
    if(!persist({...state,draft,timer:{...state.timer,seconds,startedAt:null}})) return false;
    render();
    return true;
  },
  finish:async()=>{
    if(state.draft?.context.timer) {
      if(state.timer.startedAt !== null && !actions.pause()) return;
      actions.draft();
      return;
    }
    if(state.draft && !(await confirmAction('Заменить черновик?','Завершение смены заменит текущий черновик.'))) return;
    const timer={...state.timer,seconds:elapsed(state.timer),startedAt:null};
    if(persist({...state,timer,draft:null})){ render(); openEditor(null,timer.date,true); saveDraft(); }
  },
  delete:async()=>{
    if(!(await confirmAction('Удалить смену?','Смену можно будет вернуть из локального снимка или JSON-копии.'))) return;
    if(persist({...state,entries:state.entries.filter(row=>row.id!==editContext.id),draft:null},true)){
      clearTimeout(draftTimer);
      $('#editor').close();
      editContext=null;
      render();
      notify('Смена удалена');
    }
  },
  voice:voiceInput,
  'select-day':id=>{ calendarDay=id; render(); document.querySelector('.day.selected')?.focus(); },
  previous:()=>moveMonth(-1),
  next:()=>moveMonth(1),
  'export-json':()=>download('delivery-tracker-'+dateKey()+'.json',JSON.stringify(state,null,2),'application/json'),
  'export-csv':exportCsv,
  import:()=>$('#import-file').click(),
  restore:async()=>{
    const copy=read(backupKey);
    if(copy && await confirmAction('Восстановить локальный снимок?','Записи из снимка заменят текущие. Текущий журнал будет сохранён как новый локальный снимок.')){
      if(persist({...state,entries:copy.entries},true)){ render(); notify('Локальный снимок восстановлен'); }
    }
  },
  persistent:async()=>{
    try{
      if(await navigator.storage?.persist?.()) notify('Постоянное хранилище включено.');
      else notify('Браузер не подтвердил постоянное хранение. Сохраните JSON-копию.');
    } catch { notify('Браузер не подтвердил постоянное хранение. Сохраните JSON-копию.'); }
  }
};
function moveMonth(step) {
  const date=fromDate(calendarMonth);
  date.setMonth(date.getMonth()+step);
  calendarMonth=dateKey(date);
  calendarDay=calendarMonth;
  render();
  $('[data-action="'+(step<0?'previous':'next')+'"]')?.focus();
}
document.addEventListener('click',event=>{
  const control=event.target.closest('[data-action]');
  if(control) actions[control.dataset.action]?.(control.dataset.id);
});
document.addEventListener('input',event=>{
  if(event.target.form?.id==='shift-form'){
    draftDirty=true;
    updateTotals();
    clearTimeout(draftTimer);
    draftTimer=setTimeout(saveDraft,350);
  }
});
document.addEventListener('change',async event=>{
  if(event.target.id==='anchor' && event.target.value) { anchor=event.target.value; render(); $('#anchor')?.focus(); }
  if(event.target.id==='import-file'){
    const file=event.target.files[0];
    event.target.value='';
    if(!file) return;
    try {
      const copy=JSON.parse(await file.text());
      if(!validState(copy)) throw Error('invalid backup');
      const fresh=!state.entries.length;
      if(await confirmAction('Импортировать резервную копию?','Смен в файле: '+copy.entries.length+'. '+(fresh?'Также будут импортированы настройки.':'Существующие смены сохранятся.'))) mergeBackup(copy,fresh);
    } catch { notify('Файл не удалось прочитать. Выберите JSON-копию Delivery Tracker.'); }
  }
});
document.addEventListener('submit',event=>{
  if(event.target.id==='shift-form'){
    event.preventDefault();
    const row=formEntry(event.target);
    if(!validEntry(row)) { notify('Проверьте дату и числовые значения.'); return; }
    const entries=[...state.entries.filter(item=>item.id!==row.id),row];
    if(!persist({...state,entries,draft:null,timer:editContext.timer?emptyTimer():state.timer},true)) return;
    clearTimeout(draftTimer);
    recognition?.abort();
    $('#editor').close();
    editContext=null;
    render();
    $('.add')?.focus();
    notify('Смена сохранена');
  }
  if(event.target.id==='preferences'){
    event.preventDefault();
    const values=new FormData(event.target);
    const settings={theme:values.get('theme')};
    for(const name of ['mpg','gas','deductionRate','taxRate']) settings[name]=Number(values.get(name));
    if(validSettings(settings) && persist({...state,settings})){ render(); notify('Настройки сохранены'); }
  }
});
$('#theme').addEventListener('click',()=>{
  const theme=document.documentElement.dataset.theme==='dark'?'light':'dark';
  if(persist({...state,settings:{...state.settings,theme}})) {
    if(currentView()==='settings') render();
    else updateTheme();
  }
});
$('#editor').addEventListener('cancel',event=>{ event.preventDefault(); closeEditor(); });
window.addEventListener('pagehide',()=>{ if($('#editor').open) saveDraft(); });
document.addEventListener('visibilitychange',()=>{ if(document.hidden && $('#editor').open) saveDraft(); });
window.addEventListener('hashchange',render);
window.addEventListener('storage',event=>{
  if(event.key===key && !$('#editor').open) { const latest=read(key); if(latest){state=latest;revision=storedRevision();render();} }
});
themeQuery.addEventListener('change',updateTheme);
setInterval(()=>{ const value=$('#timer-value'); if(value) value.textContent=duration(elapsed(state.timer)); },250);
document.querySelectorAll('[data-icon]').forEach(node=>{ node.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true">'+icons[node.dataset.icon]+'</svg>'; });
if(!validDraft(state.draft)) state.draft=null;
render();
if(recovered) notify('Журнал загружен из локального снимка.');
if('serviceWorker' in navigator) navigator.serviceWorker.register('./sw.js').catch(()=>notify('Офлайн-режим пока недоступен.'));
