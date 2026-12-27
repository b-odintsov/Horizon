import {parseBackup} from '../backup.js'
import {seasons} from '../seasons.js'
import {thisYear,thisQ,quarters,seasonColors,uid,round,sum,val,percent,quarterGoals,stats,blank,example,defaultAreas} from '../model.js'
async function initPlanner() {
const $=(s,p=document)=>p.querySelector(s), $$=(s,p=document)=>Array.from(p.querySelectorAll(s))
const root=$('#app'),modal=$('#modal'),pop=$('#pop'),overlay=$('#overlay')
const h=s=>String(s??'').replace(/[<>"'&]/g,k=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'})[k])
const num=n=>Number(n).toLocaleString('ru-RU',{maximumFractionDigits:6,useGrouping:'always'})
const icons=ICONS
const ico=(name,size=18,cls='')=>`<svg width="${size}" height="${size}" class="icon ${cls}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.85" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${icons[name]||icons.Target}</svg>`
const iBtn=(name,act,title,arg='',size=18,cls='')=>`<button type="button" class="iconBtn ${cls}" data-act="${act}" data-id="${arg}" title="${h(title)}" aria-label="${h(title)}">${ico(name,size)}</button>`
const chip=(color)=>`<span class="dot" style="--tone:${color}"></span>`
const badge=(n)=>`<span class="count">${n}</span>`
const bar=(p,col='var(--fill)')=>`<div class="track" role="progressbar" aria-label="Прогресс" aria-valuenow="${p}" aria-valuemin="0" aria-valuemax="100"><span style="width:${p}%;background:${col}"></span></div>`
const box=(area)=>`<span class="symbol" style="--tone:${area.color}">${ico(area.icon,21)}</span>`
const plural=(v,forms)=>forms[new Intl.PluralRules('ru').select(v)==='one'?0:new Intl.PluralRules('ru').select(v)==='few'?1:2]
const goalCount=v=>v+' '+plural(v,['цель','цели','целей'])
const dateStr=at=>new Date(at).toLocaleDateString('ru-RU',{day:'numeric',month:'short',year:new Date(at).getFullYear()===db.year?undefined:'numeric'}).replace(/\.$/,'')
let db, toastTimer, durable=true, grid=false, state='ok', issue='', version=0, outstanding=Promise.resolve(), backupWarning='', loadingFailed=false
const call=(cmd,text='')=>window.webkit.messageHandlers.planner.postMessage({cmd,text})
const readableError=err=>(err?.message || String(err)).replace(/^Error: /,'')
function readVersion(text) {
  const clean=parseBackup(text)
  const source=JSON.parse(text.replace(/^\uFEFF/,''))
  for(const [key,y] of Object.entries(clean.years)){
    const value=source.years[key]
    if(value.personal!==undefined){y.personal=value.personal;validatePersonal(y)}
    if(value.planning!==undefined){y.planning=value.planning;validatePlanning(y)}
    if(value.report!==undefined){
      if(!value.report||typeof value.report!=='object')throw Error('Не удалось прочитать итоги года.')
      const r=value.report
      if(['wins','lessons','next'].some(k=>r[k]!=null&&typeof r[k]!=='string'))throw Error('Проверьте поля отчёта.')
      if(r.carry&&(!Array.isArray(r.carry)||r.carry.some(x=>!x||typeof x.orig!=='string'||typeof x.id!=='string')))throw Error('Не удалось прочитать список переноса целей.')
      y.report={wins:r.wins||'',lessons:r.lessons||'',next:r.next||'',carry:r.carry||[]}
    }
  }
  return {...clean,layout:source.layout==='grid'?'grid':'list',theme:['dark','light','auto'].includes(source.theme)?source.theme:'light'}
}
const darkMedia=matchMedia('(prefers-color-scheme: dark)')
function setTheme() {
  const dark=db?.theme==='dark'||(db?.theme==='auto'&&darkMedia.matches)
  const html=document.documentElement
  html.classList.add('themeChange')
  html.dataset.theme=dark?'dark':'light'
  void html.offsetHeight
  html.classList.remove('themeChange')
}
darkMedia.addEventListener('change',setTheme)
async function loadPlan() {
  const text=await call('load')
  db=text?readVersion(text):{...example(),theme:'light'}
  grid=db.layout==='grid'
  setTheme()
  backupWarning=await call('warning')
  if(!text)await save()
}
const yr=()=>db.years[db.year]??=blank()
const findGoal=id=>yr().goals.find(g=>g.id===id)
const area=id=>db.areas.find(a=>a.id===id)||db.areas[0]
const hasDemo=()=>Object.values(db.years).some(y=>y.goals.some(g=>g.demo)||y.tasks.some(t=>t.demo))
function statusText(){return state==='writing'?'Сохранение…':!durable?'Ошибка записи':backupWarning?'Проверьте архив':'Сохранено локально'}
function notice(){
  if(!durable)return `<div class="notice" role="alert">Изменения не сохранены. ${h(issue)} <button data-act="retry">Повторить</button><button data-act="export">Сохранить копию</button></div>`
  return backupWarning?`<div class="notice" role="alert">План сохранён. Не удалось обновить архив. ${h(backupWarning)} <button data-act="export">Сохранить копию</button></div>`:''
}
function syncStatus(){
  const local=$('.local')
  if(local)local.innerHTML=ico(state==='writing'?'Clock':durable&&!backupWarning?'CircleCheck':'CircleAlert',16)+statusText()
  const msg=$('#notice')
  if(msg)msg.innerHTML=notice()
  const drawer=$('#fileStatus')
  if(drawer)drawer.textContent=durable?backupWarning||'Изменения сохраняются автоматически.':issue
}
window.onBackupMessage=message=>{backupWarning=message;syncStatus()}
const serialize=()=>JSON.stringify({...db,layout:grid?'grid':'list'})
function save(message){
  const n=++version,body=serialize()
  state='writing';syncStatus()
  outstanding=(async()=>{
    try {
      readVersion(body)
      const warning=await call('save',body)
      if(n!==version)return
      durable=true;state='ok';issue='';backupWarning=warning
      if(message)toast(message)
    } catch(err) {
      if(n!==version)return
      durable=false;state='failed';issue=readableError(err)
      toast('Изменения не сохранены. Сохраните копию через меню «Файл».')
    }
    syncStatus()
  })()
  return outstanding
}
window.flushPlanner=async()=>{
  let end
  do {end=outstanding;await end}while(end!==outstanding)
  return durable
}
function failure(err) {
  loadingFailed=true
  root.innerHTML=`<div class="fileError card"><h2>Не удалось открыть план</h2><p>${h(readableError(err))}</p><p>База оставлена без изменений. Проверьте доступ к папке или выберите сохранённую версию.</p><div class="actions"><button class="outline" data-act="show">В Finder</button><button class="outline" data-act="archives">Архивы</button><button class="outline" data-act="import">Импорт</button><button class="primary" id="again">Повторить</button></div></div>`
  $('#again').onclick=()=>location.reload()
}

const suggestedQ=()=>db.year===thisYear?thisQ:0
let page='home',q=0,areaFilter='',statusFilter='',query='',logsAll=false,reviewQ=4,modalSubmit=null,modalClick=null,navOpen=false
const pages={home:['Обзор года','LayoutGrid'],strategy:['Стратегия','Compass'],goals:['Цели года','Target'],quarters:['Кварталы','CalendarDays'],plan:['Месяц и неделя','CalendarRange'],habits:['Привычки','Repeat'],balance:['Баланс','ChartPie'],results:['Результаты','ChartNoAxesColumn']}
function headerAction(){
  const [act,icon,label]=({strategy:['perStrategy','PencilLine','Изменить стратегию'],habits:['perHabitNew','Plus','Добавить привычку'],balance:['perRates','CirclePlus','Оценить сферы'],results:['annualPDF','FileDown','Отчёт в PDF']})[page]||['newGoal','Plus','Добавить цель']
  return `<button class="primary new" data-act="${act}" aria-label="${label}">${ico(icon,19)}<span>${label}</span></button>`
}
const states={'':'Все статусы',doing:'В работе',done:'Достигнуты',waiting:'Не начаты'}
const brand=`<svg viewBox="0 0 44 44" width="40" height="40" fill="none" aria-hidden="true"><defs><clipPath id="roundmark"><circle cx="22" cy="22" r="20.5"/></clipPath></defs><g clip-path="url(#roundmark)"><circle cx="22" cy="19" r="15.3" fill="#F5B456"/><path d="M-1 16Q12 11 36 31L8 49H-1Z" fill="#fff"/><path d="M-1 18Q12 13 36 33L8 49H-1Z" fill="#65A284"/><path d="M0 39Q13 17 45 15V46H0Z" fill="white"/><path d="M0 41Q14 19 45 17V46H0Z" fill="#246453"/><path d="M10 44Q27 28 45 27V46H0Z" fill="white"/><path d="M11 45Q28 30 45 29V46H0Z" fill="#164C40"/></g></svg>`
function sidebar(){
  return `<aside aria-label="Боковая панель">
    <div class="brandline"><button class="brand" data-act="nav" data-id="home">${brand}Горизонт</button>${iBtn('X','hideNav','Закрыть меню','',21,'mobile')}</div>
    <nav aria-label="Навигация">${Object.entries(pages).map(([id,[label,icon]])=>`<button data-act="nav" data-id="${id}" ${page===id&&!areaFilter?'aria-current="page"':''}>${ico(icon,20)}${label}</button>`).join('')}</nav>
    <div class="sep"></div>
    <div class="sidesub"><span>Сферы жизни</span>${iBtn('Plus','areaNew','Добавить сферу','',18)}</div>
    <div class="sideareas">${db.areas.map(a=>`<button data-act="area" data-id="${a.id}" class="${areaFilter===a.id?'chosen':''}">${chip(a.color)}<span>${h(a.name)}</span><small>${yr().goals.filter(g=>g.area===a.id).length}</small></button>`).join('')}</div>
    <div class="bottom">
      ${hasDemo()?`<button class="secondary demo" data-act="removeDemo">${ico('Eraser',18)}Убрать примеры</button>`:''}
      <button data-act="settings">${ico('Settings',20)}Настройки</button>
      <div class="sep"></div>
      <button class="local" data-act="settings">${ico(state==='writing'?'Clock':durable?'CircleCheck':'CircleAlert',16)}${statusText()}</button>
    </div>
  </aside>`
}
function header(){
  return `<header>
    ${iBtn('Menu','showNav','Открыть меню','',23,'mobile')}
    <h1>${pages[page][0]}</h1>
    <div class="yearpick">${iBtn('ChevronLeft','yearPrev','Предыдущий год','',17)}<button data-act="yearMenu" aria-label="Выбрать год, сейчас ${db.year}">${db.year}</button>${iBtn('ChevronRight','yearNext','Следующий год','',17)}</div>
    ${headerAction()}
  </header>
  <div id="notice">${notice()}</div>`
}
function hero(){
  const {pct,all,done}=stats(yr().goals)
  const status=all===1?(done?'Цель достигнута':pct?'Одна цель в работе':'Запланирована одна цель'):all?`${plural(done,['Достигнута','Достигнуто','Достигнуто'])} ${done} из ${all} ${plural(all,['цели','целей','целей'])}`:yr().focus[4]?'Добавьте первую цель':'Что важно в этом году?'
  return `<section class="hero">
    <div class="ring"><svg viewBox="0 0 120 120" aria-hidden="true"><circle class="under" cx="60" cy="60" r="54"/>${pct?`<circle class="over" cx="60" cy="60" r="54" stroke-dasharray="${pct*3.39292} 340" transform="rotate(-90 60 60)"/>`:''}</svg><strong>${pct}<span>%</span></strong></div>
    <div class="heroText"><h2>Прогресс года</h2><p>${status}</p>
      <button class="textLink" data-act="${all||yr().focus[4]?'nav':'annualFocus'}" data-id="results">${all||yr().focus[4]?'Посмотреть результаты':'Задать фокус года'}${ico('ArrowRight',17)}</button>
    </div>
  </section>`
}
function quarterCards(){
  return `<div class="quarterCards">${quarters.map((name,i)=>{
    const {pct,all,done}=stats(quarterGoals(yr(),i),i)
    const current=i===thisQ&&thisYear===db.year, selected=page==='quarters'&&q===i
    return `<button data-act="quarter" data-id="${i}" class="quarter card ${selected?'selected':''} ${current?'current':''}" style="--season:${seasonColors[i]}" aria-label="${i+1} квартал, ${name}, ${pct}%${current?', текущий':''}" ${selected?'aria-current="true"':''}>
      <span class="season" aria-hidden="true">${seasons[i]}</span>
      <strong>${i+1} квартал${current?'<i title="Текущий квартал"></i>':''}</strong>
      <span class="months">${name}</span>
      <span class="qstats"><span>${all===1?(done?'Цель достигнута':'1 цель'):all?done+' из '+all+' '+plural(all,['цели','целей','целей']):'Нет целей'}</span><b>${pct}%</b></span>
      ${bar(pct,'var(--season)')}
    </button>`
  }).join('')}</div>`
}
const goalUnits=[
  ['%', 'Проценты (%)'], ['шт.', 'Штуки (шт.)'], ['часов', 'Часы'],
  ['₽', 'Рубли (₽)'], ['км', 'Километры (км)'], ['раз', 'Повторения (раз)'],
  ['книг', 'Книги'], ['занятий', 'Занятия']
]
const hourHint='Для полутора часов введите 1,5. Для 30 минут — 0,5.'
const nouns=[['книга','книги','книг'],['город','города','городов'],['песня','песни','песен'],['занятие','занятия','занятий'],['курс','курса','курсов'],['день','дня','дней'],['раз','раза','раз'],['час','часа','часов','часы'],['штука','штуки','штук'],['тренировка','тренировки','тренировок']]
function unit(g,n){
  const forms=nouns.find(list=>list.includes(g.unit))
  if(!forms)return g.unit
  return Number.isInteger(n)?plural(n,forms):forms[1]
}
function quantity(g,n){
  return num(n)+' '+unit(g,n)
}
const amount=(g,idx)=>`<span class="amt"><b>${num(val(g.actual,idx))}</b> <span>/</span> ${num(val(g.plan,idx))} ${h(unit(g,val(g.plan,idx)))}</span>`
const progress=(g,idx)=>`<span class="gprog">${bar(percent(g,idx))}<b>${percent(g,idx)}%</b></span>`
function goalRow(g,idx,asCard){
  const a=area(g.area)
  return `<div class="goalRow ${asCard?'card tile':''}" data-goal="${g.id}">
    <button type="button" class="namecell" data-act="detail" data-id="${g.id}">${box(a)}<span>${h(g.title)}</span></button>
    <div class="areaCell"><span class="tag" style="--tone:${a.color}">${h(a.name)}</span></div>
    <button type="button" class="numbers" data-act="record" data-id="${g.id}" title="Внести результат">${amount(g,idx)}</button>
    <button type="button" class="progressCell" data-act="record" data-id="${g.id}" title="Обновить прогресс">${progress(g,idx)}</button>
    ${iBtn('Ellipsis','goalMenu','Действия с целью «'+g.title+'»',g.id,21,'more')}
  </div>`
}
function noGoals(filtered,quarter=false){
  return `<div class="card empty">${ico(filtered?'Search':'Target',32)}
    <h3>${filtered?'Целей не найдено':quarter?'В этом квартале пока нет целей':'С чего начнём?'}</h3>
    <p>${filtered?'Попробуйте изменить условия поиска.':quarter?'Создайте цель или измените распределение годового плана.':'Добавьте цель и укажите, как будете измерять результат.'}</p>
    <button data-act="${filtered?'clearFilters':'newGoal'}" class="outline">${ico(filtered?'RotateCcw':'Plus',16)}${filtered?'Сбросить фильтры':'Добавить цель'}</button>
  </div>`
}
function goalList(data,idx,asCard=false){
  return `<div class="${asCard?'tiles':'table card'}">
    ${asCard?'':`<div class="thead"><span>Цель</span><span>Сфера</span><span>Результат</span><span>Прогресс</span></div>`}
    ${data.map(g=>goalRow(g,idx,asCard)).join('')}
  </div>`
}
function filteredGoals(){
  return yr().goals.filter(g=>(!areaFilter||g.area===areaFilter)
   &&(!statusFilter||statusFilter===(sum(g.actual)>=sum(g.plan)?'done':sum(g.actual)>0?'doing':'waiting'))
   &&(!query||g.title.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase())))
}
const layoutButtons=()=>`<div class="layout">${iBtn('List','list','Список','',18,!grid?'active':'')}${iBtn('LayoutGrid','grid','Карточки','',16,grid?'active':'')}</div>`
function listContents(){
  const data=filteredGoals()
  return data.length?goalList(data,null,grid):noGoals(!!(query||statusFilter||areaFilter))
}
function focusBox(i){
  const annual=i===4,focus=yr().focus[i],label=annual?'года':'квартала'
  return `<div class="focus card">${ico('Flag',20)}<div><b>Фокус ${label}</b><p class="${focus?'':'muted'}">${h(focus)||(annual?'Чему вы хотите посвятить этот год?':'Что для вас важнее всего в эти три месяца?')}</p></div>${iBtn('Pencil',annual?'annualFocus':'focus','Изменить фокус '+label)}</div>`
}
function goalsSection(){
  const home=page==='home',n=filteredGoals().length,filters=+!!statusFilter + +!!areaFilter
  return `${!home&&!areaFilter?focusBox(4):''}<section class="goalSection">
    <div class="subhead">
      ${home?`<h2>Цели года ${badge(n)}</h2>`:`<label class="search">${ico('Search',18)}<input id="searchGoals" placeholder="Поиск по целям" aria-label="Найти цель" value="${h(query)}"></label>`}
      <div class="tools">
        <button data-act="filter" class="outline ${filters?'on':''}" aria-label="Фильтры">${ico('SlidersHorizontal',16)}<span>Фильтры</span>${filters?badge(filters):''}</button>
        ${layoutButtons()}
      </div>
    </div>
    ${filters?`<div class="pills">${areaFilter?`<button data-act="clearArea">${chip(area(areaFilter).color)}${h(area(areaFilter).name)}${ico('X',13)}</button>`:''}${statusFilter?`<button data-act="clearStatus">${states[statusFilter]}${ico('X',13)}</button>`:''}</div>`:''}
    <div id="listContents">${listContents()}</div>
  </section>`
}
function homePage(){
  return `${hero()}${planReminder()}${yr().focus[4]?focusBox(4):''}<section class="qSection"><div class="subhead"><h2>Кварталы</h2><button class="textLink" data-act="openPace">${ico('ChartSpline',17)}План и факт ${ico('ArrowRight',16)}</button></div>${quarterCards()}</section>${goalsSection()}`
}
const qName=i=>(i+1)+' квартал'
function quartersPage(){
  const data=quarterGoals(yr(),q), tasks=yr().tasks.filter(t=>t.q===q),extra=yr().goals.filter(g=>!g.plan[q]&&g.actual[q])
  return `${quarterCards()}
  <section class="section"><div class="subhead"><h2>План на ${q+1}-й квартал</h2><button class="textLink" data-act="qReview">Итоги квартала ${ico('ArrowRight',17)}</button></div>
  ${focusBox(q)}
  ${data.length?goalList(data,q):noGoals(false,true)}
  ${extra.length?`<div class="card logList extra"><h3>Сверх плана квартала</h3><p class="muted">Эти результаты учтены в годовых целях.</p>${extra.map(g=>`<button class="logItem" data-act="record" data-id="${g.id}" data-q="${q}">${box(area(g.area))}<span><b>${h(g.title)}</b></span><strong>${num(g.actual[q])} ${h(unit(g,g.actual[q]))}</strong></button>`).join('')}</div>`:''}
  </section>
  <section class="section"><div class="subhead"><h2>Задачи ${badge(tasks.filter(t=>t.done).length+' / '+tasks.length)}</h2></div>
  <div class="card tasks">
    <form id="taskAdd">${ico('Plus',19)}<input name="task" placeholder="Новая задача на квартал" aria-label="Новая задача" maxlength="160" required><button class="textLink">Добавить</button></form>
    ${tasks.map(t=>`<div class="task"><label><input type="checkbox" data-task="${t.id}" ${t.done?'checked':''}><span>${h(t.title)}</span></label>${iBtn('Pencil','editTask','Изменить задачу',t.id,16)}${iBtn('Trash2','delTask','Удалить задачу',t.id,16)}</div>`).join('')}
  </div></section>`
}
function logList(logs){
  return logs.map(l=>{
    const g=findGoal(l.goal),a=area(g.area)
    return `<button class="logItem" data-act="detail" data-id="${l.goal}">${box(a)}<span><b>${h(g.title)}</b><small>${dateStr(l.at)} · ${qName(l.q)}${l.note?' · '+h(l.note):''}</small></span><strong class="${l.delta<0?'negative':''}">${l.delta>0?'+':''}${num(l.delta)} ${h(unit(g,Math.abs(l.delta)))}</strong></button>`
  }).join('')
}
function summaryTab(){
  return `<div class="card reflection">
    <div class="topline"><h3>Мои итоги</h3><select aria-label="Период для итогов" id="reviewQ">${[4,0,1,2,3].map(i=>`<option value="${i}" ${reviewQ===i?'selected':''}>${i===4?'Весь год':qName(i)}</option>`).join('')}</select></div>
    <p class="noteText ${yr().review[reviewQ]?'':'muted'}">${h(yr().review[reviewQ])||'Какие результаты вас радуют? Что хочется изменить в следующем периоде?'}</p>
    <button class="textLink" data-act="review">${ico('PencilLine',16)}${yr().review[reviewQ]?'Редактировать':'Записать итоги'}</button>
  </div>`
}
function originalResults(){
  const y=yr(),{pct,done,all}=stats(y.goals)
  const blocks=[['Прогресс года',pct+'%','Target'],['Достигнуто целей',done+' из '+all,'Trophy'],['Завершено задач',y.tasks.filter(t=>t.done).length+' из '+y.tasks.length,'ListChecks']]
  return `<div class="statCards">${blocks.map(([label,n,icon])=>`<div class="card stat"><span>${ico(icon,19)}${label}</span><b>${n}</b></div>`).join('')}</div>
  <p class="explain">Прогресс года — среднее выполнение всех целей. Каждая цель учитывается максимум на 100%.</p>
  <div class="charts">
    <div class="card chart"><h3>По кварталам</h3>${quarters.map((_,i)=>{const s=stats(quarterGoals(y,i),i);return `<button data-act="quarter" data-id="${i}"><span>${qName(i)}</span>${bar(s.pct,seasonColors[i])}<b>${s.all?s.pct+'%':'—'}</b></button>`}).join('')}</div>
    <div class="card chart"><h3>По сферам жизни</h3>${db.areas.map(a=>{const s=stats(y.goals.filter(g=>g.area===a.id));return !s.all?'':`<button data-act="area" data-id="${a.id}"><span>${h(a.name)}</span>${bar(s.pct,a.color)}<b>${s.pct}%</b></button>`}).join('')||'<p class="muted">Здесь появятся сферы, в которых вы поставили цели.</p>'}</div>
  </div>
  <div id="reviewBox">${summaryTab()}</div>
  <section class="section"><div class="subhead"><h2>История результатов</h2>${y.logs.length>6?`<button class="textLink" data-act="showLogs">${logsAll?'Свернуть':'Все записи ('+y.logs.length+')'}</button>`:''}</div>
  <div class="card logList">${logList(logsAll?y.logs:y.logs.slice(0,6))||'<p class="muted">Выберите цель и внесите первый результат, чтобы увидеть его здесь.</p>'}</div></section>`
}
function render(){
  dismissPop()
  const asideScroll=$('aside')?.scrollTop||0
  root.innerHTML=sidebar()+`<main><div class="content">${header()}${({home:homePage,goals:goalsSection,quarters:quartersPage,results:resultsPage,plan:planningPage,strategy:strategyPage,habits:habitsPage,balance:balancePage})[page]()}</div></main>`
  $('aside').scrollTop=asideScroll
  document.title=pages[page][0]+' · '+db.year+' — Горизонт'
}
function toast(text){
  const node=$('#toasts')
  clearTimeout(toastTimer)
  node.textContent=text;node.classList.add('visible')
  toastTimer=setTimeout(()=>node.classList.remove('visible'),2700)
}
function navigate(id,areaId='',idx=q){
  hideNav()
  if(id==='plan'&&page!=='plan')planReset()
  if(id==='results'&&page!=='results')resultView='summary'
  page=id;q=idx;areaFilter=areaId;statusFilter=query='';reviewQ=4;logsAll=false
  render(); window.scrollTo(0,0)
}
function changeYear(y){
  if(y<1900||y>2200)return
  db.year=y;yr();planReset();perReset();save();navigate(page,'',suggestedQ())
}
function updated(msg){
  close();save(msg);render()
}
function showNav(){
  navOpen=true;overlay.hidden=false;document.body.classList.add('navOpen')
  $('aside .mobile').focus()
}
function hideNav(){navOpen=false;overlay.hidden=true;document.body.classList.remove('navOpen')}
function dismissPop(){pop.hidden=true;pop.innerHTML='';pop.dataset.for=''}
function menu(button,html,cls='',left=false){
  if(!pop.hidden&&pop.dataset.for===button.dataset.act+button.dataset.id){dismissPop();return}
  pop.className=cls;pop.innerHTML=html;pop.hidden=false;pop.dataset.for=button.dataset.act+button.dataset.id
  const b=button.getBoundingClientRect(),width=pop.offsetWidth,height=pop.offsetHeight
  const x=Math.min(innerWidth-width-10,Math.max(10,left?b.left-30:b.right-width))
  let top=b.bottom+7
  if(top+height>innerHeight-12)top=Math.max(10,b.top-height-8)
  Object.assign(pop.style,{left:x+'px',top:top+'px'})
  $('button,select',pop)?.focus({preventScroll:true})
}
const item=(icon,text,action,id,cls='')=>`<button data-act="${action}" data-id="${id}" class="${cls}">${ico(icon,17)}${text}</button>`
function goalMenu(button,id){
  menu(button,item('CirclePlus','Внести результат','record',id)+item('Target','Открыть цель','detail',id)+item('CalendarDays','По месяцам','planGoal',id)+item('Pencil','Изменить цель','editGoal',id)+'<hr>'+item('Trash2','Удалить','deleteGoal',id,'danger'))
}
function yearsMenu(button){
  const first=Math.max(1900,Math.min(db.year-4,2192))
  menu(button,`<div class="yearMenu">${Array.from({length:9},(_,i)=>`<button data-act="year" data-id="${first+i}" class="${first+i===db.year?'here':''}">${first+i}</button>`).join('')}</div><hr><button data-act="year" data-id="${thisYear}">Текущий год · ${thisYear}</button>`,'',true)
}
const areaOptions=id=>db.areas.map(a=>`<option value="${a.id}" ${id===a.id?'selected':''}>${h(a.name)}</option>`).join('')
function filters(button){
  menu(button,`<form id="filterForm"><label>Сфера жизни<select name="area"><option value="">Все сферы</option>${areaOptions(areaFilter)}</select></label>
  <label>Статус<select name="status">${Object.entries(states).map(([id,t])=>`<option value="${id}" ${id===statusFilter?'selected':''}>${t}</option>`).join('')}</select></label>
  <div class="topline"><button class="textLink" type="button" data-act="clearFilters">Сбросить</button><button type="submit" class="primary">Применить</button></div></form>`,'filterPop')
}
function close(){
  modal.close();modalSubmit=null;modalClick=null;modal.innerHTML=''
}
function dialog(title,content,submit,click,cls=''){
  dismissPop()
  modal.className=cls
  modal.innerHTML=`<form id="dialogForm"><div class="dialogHead"><h2 id="modalHeading">${h(title)}</h2>${iBtn('X','close','Закрыть','',21)}</div>${content}<div id="error" role="alert" hidden></div></form>`
  modalSubmit=submit;modalClick=click
  if(!modal.open)modal.showModal()
  modal.scrollTop=0
  $('[autofocus]',modal)?.focus({preventScroll:true})
}
const footer=(text='Сохранить',cancel='Отмена',danger=false)=>`<div class="actions"><button type="button" class="outline" data-act="close">${cancel}</button><button type="submit" class="primary ${danger?'alert':''}">${text}</button></div>`
function message(text){const e=$('#error');e.textContent=text;e.hidden=false;e.scrollIntoView({block:'nearest'})}
function confirmAction(title,text,label,fn){
  dialog(title,`<p class="confirmText">${h(text)}</p>`+footer(label,'Отмена',true),fn,null,'smallModal')
}
const parseNum=v=>v.trim()===''?0:/^\d{0,13}([,.]\d{1,6})?$/.test(v.replace(/\s/g,''))?Number(v.replace(/\s/g,'').replace(',','.')):NaN
const numbers=(parent,name)=>$$('input[name="'+name+'"]',parent).map(el=>parseNum(el.value))
function distribute(n){
  let k=1
  while(k<1000000&&round(n*k)%1!==0)k*=10
  const whole=Math.round(n*k)
  if(whole<4)return quarters.map((_,i)=>round((Math.floor((i+1)*whole/4)-Math.floor(i*whole/4))/k))
  return quarters.map((_,i)=>round((Math.floor(whole/4)+(whole%4>i?1:0))/k))
}
const inputN=(name,n,attr='')=>`<input type="text" inputmode="decimal" autocomplete="off" name="${name}" placeholder="0" value="${n??''}" maxlength="20" ${attr}>`
function goalForm(g){
  const edit=!!g,idx=page==='quarters'?q:null
  const plan=g?[...g.plan]:quarters.map((_,i)=>idx===null?25:idx===i?100:0)
  const target=sum(plan)
  const mode=plan.filter(Boolean).length===1?String(plan.findIndex(Boolean)):!edit||String(distribute(target))===String(plan)?'year':'custom'
  const currentUnit=g?.unit??'%'
  const custom=!goalUnits.some(([value])=>value===currentUnit)
  dialog(edit?'Изменить цель':'Новая цель',`
    <div class="fields">
    <label>Название цели<input name="title" value="${h(g?.title)}" maxlength="120" placeholder="Например, пройти 3 курса" autofocus required></label>
    <div class="columns"><label>Сфера жизни<select name="area">${areaOptions(g?.area||areaFilter)}</select></label>
    <label>Период · ${db.year}<select name="mode">${[['year','Весь год'],...quarters.map((_,i)=>[String(i),qName(i)]),['custom','Свой план']].map(([id,t])=>`<option value="${id}" ${mode===id?'selected':''}>${t}</option>`).join('')}</select></label></div>
    <div class="columns"><label>Целевое значение${inputN('target',target,'required')}</label>
    <label>Единица измерения<select name="unit">
      ${goalUnits.map(([value,label])=>`<option value="${value}" ${value===currentUnit?'selected':''}>${label}</option>`).join('')}
      <option value="" ${custom?'selected':''}>Своя единица…</option>
    </select></label></div>
    <label id="customUnit" ${custom?'':'hidden'}>Своя единица измерения<input name="customUnit" maxlength="18" value="${custom?h(currentUnit):''}" placeholder="Например, страниц" required ${custom?'':'disabled'}></label>
    <small id="hourHint" class="muted" ${currentUnit==='часов'?'':'hidden'}>${hourHint}</small>
    <div class="alloc"><div class="topline"><b>План по кварталам</b><button class="textLink" type="button" data-act="equal">Распределить</button></div>
    <div class="parts">${plan.map((n,i)=>`<label>${qName(i)}${inputN('part',n)}</label>`).join('')}</div>
    <small id="allocation"></small></div>
    <label>Заметка <textarea name="notes" rows="2" placeholder="Зачем вам эта цель? Что поможет её достичь?" maxlength="4000">${h(g?.notes)}</textarea></label>
    </div>${footer(edit?'Сохранить':'Создать цель')}`,fd=>{
    const title=fd.get('title').trim(),unitName=(fd.get('unit')||fd.get('customUnit')||'').trim(),target=parseNum(fd.get('target')),parts=numbers(modal,'part')
    if(!title||!unitName)return message('Заполните название цели и единицу измерения.')
    if(!Number.isFinite(target)||target<=0||parts.some(n=>!Number.isFinite(n)))return message('Укажите положительную цель и неотрицательные значения по кварталам.')
    if(sum(parts)!==target)return message('Сумма по кварталам должна равняться '+quantity({unit:unitName},target))
    const values={title,unit:unitName,area:fd.get('area'),plan:parts,notes:fd.get('notes').trim(),demo:false}
    if(edit){Object.assign(g,values);planSync(g)}
    else yr().goals.unshift({id:uid(),actual:[0,0,0,0],...values})
    if(areaFilter&&areaFilter!==values.area)areaFilter=''
    statusFilter=query=''
    if(page==='quarters'&&!parts[q])q=parts.findIndex(n=>n>0)
    updated(edit?'Цель обновлена':'Цель добавлена')
  },act=>{if(act==='equal'){period.value='year';updatePlan();return true}})
  const picker=$('[name=unit]',modal),other=$('[name=customUnit]',modal)
  picker.onchange=()=>{
    $('#customUnit',modal).hidden=other.disabled=!!picker.value
    $('#hourHint',modal).hidden=picker.value!=='часов'
    if(!picker.value)other.focus()
  }
  const period=$('[name=mode]',modal),targetInput=$('[name=target]',modal),parts=$$('[name=part]',modal)
  function info(){
    const total=sum(numbers(modal,'part')),target=parseNum(targetInput.value),el=$('#allocation')
    el.className=target!==total?'negative':''
    el.textContent=!Number.isFinite(total)||!Number.isFinite(target)?'Проверьте значения.':target===total?'Можно менять план по кварталам. Ноль означает, что цели в квартале нет.':'Распределено '+num(total)+' из '+num(target)+'.'
  }
  function updatePlan(){
    const n=parseNum(targetInput.value)||0
    const values=period.value==='year'?distribute(n):quarters.map((_,i)=>i===+period.value?n:0)
    if(period.value!=='custom')parts.forEach((v,i)=>v.value=values[i])
    info()
  }
  period.onchange=updatePlan;targetInput.oninput=updatePlan
  parts.forEach(p=>p.oninput=()=>{period.value='custom';info()})
  info()
}
function goalSummary(g){
  const a=area(g.area)
  return `<div class="goalSummary">${box(a)}<div><h3>${h(g.title)}</h3><span>${h(a.name)} · ${db.year}</span></div></div>`
}
function detail(g){
  const logs=yr().logs.filter(l=>l.goal===g.id)
  dialog('Цель года',goalSummary(g)+`
  <div class="yearStatus">${amount(g)}${progress(g)}</div>
  ${g.notes?`<p class="noteText">${h(g.notes)}</p>`:''}
  <div class="breakdown">${quarters.map((_,i)=>`<button data-act="record" data-id="${g.id}" data-q="${i}" type="button"><b>${qName(i)}</b>${!g.plan[i]&&!g.actual[i]?'<span class="muted">Без плана</span>':amount(g,i)}${ico('ChevronRight',16)}</button>`).join('')}</div>
  <div class="monthLinks"><button type="button" class="textLink" data-act="planGoal" data-id="${g.id}">${ico('CalendarDays',16)}По месяцам</button><button type="button" class="textLink" data-act="paceDetail" data-id="${g.id}">${ico('ChartLine',16)}Прогноз и темп</button></div>
  <div class="actions between">${iBtn('Trash2','deleteGoal','Удалить цель',g.id,18,'danger')}<button class="outline" type="button" data-act="editGoal" data-id="${g.id}">${ico('Pencil',16)}Изменить</button>
    <button class="primary" type="button" data-act="record" data-id="${g.id}">${ico('Plus',17)}Внести результат</button></div>
    ${logs.length?`<details class="history"><summary>История результатов (${logs.length})</summary>${logs.map(l=>`<div><small>${dateStr(l.at)} · ${qName(l.q)}${l.note?' · '+h(l.note):''}</small><b>${l.delta>0?'+':''}${num(l.delta)} ${h(unit(g,Math.abs(l.delta)))}</b></div>`).join('')}</details>`:''}`)
}
function record(g,idx){
  const initial=idx??(page==='quarters'?q:suggestedQ())
  const active=idx??(g.plan[initial]||g.actual[initial]?initial:g.plan.findIndex((v,i)=>v>g.actual[i]))
  dialog('Внести результат',goalSummary(g)+`
    <p class="muted">Обновите итог за нужный квартал. Остальные значения можно оставить как есть.${g.unit==='часов'?' '+hourHint:''}</p>
    <div class="resultsInput"><div><span>Период</span><span>План</span><span>Факт, ${h(g.unit==='часов'?'ч':g.unit)}</span></div>
    ${quarters.map((name,i)=>`<label><span>${qName(i)}</span><span>${num(g.plan[i])}</span>${inputN('actual',g.actual[i],`aria-label="Результат за ${qName(i)}" ${i===active?'autofocus':''}`)}</label>`).join('')}</div>
    <div class="topline annual"><b id="newTotal"></b><button type="button" class="textLink" data-act="finishGoal">${ico('CheckCheck',17)}Выполнить план</button></div>
    <label>Комментарий<input name="note" maxlength="280" placeholder="Что удалось сделать?"></label>
    ${footer('Сохранить')}`,fd=>{
      const actual=numbers(modal,'actual'),note=fd.get('note').trim()
      if(actual.some(x=>!Number.isFinite(x)||x<0))return message('Введите неотрицательные числа, до шести знаков после запятой.')
      const deltas=actual.map((n,i)=>round(n-g.actual[i]))
      if(!deltas.some(Boolean)){
        if(note)return message('Измените результат, чтобы сохранить комментарий.')
        close();return
      }
      deltas.forEach((delta,i)=>{if(delta)yr().logs.unshift({id:uid(),goal:g.id,q:i,delta,note,at:Date.now()})})
      g.actual=actual;g.demo=false;planSync(g)
      updated(percent(g)===100?'Цель достигнута!':'Результат сохранён')
    },act=>{
      if(act==='finishGoal'){
        const current=numbers(modal,'actual')
        let needed=round(sum(g.plan)-sum(current.map(x=>x||0)))
        fields.forEach((f,i)=>{
          const n=current[i]||0,delta=Math.max(0,Math.min(needed,g.plan[i]-n))
          f.value=round(n+delta);needed=round(needed-delta)
        })
        update();return true
      }
    })
  const fields=$$('input[name=actual]',modal)
  function update(){const total=sum(numbers(modal,'actual'));$('#newTotal').textContent=Number.isFinite(total)?'За год — '+num(total)+' / '+num(sum(g.plan))+' '+unit(g,sum(g.plan)):'Проверьте числа'}
  fields.forEach(f=>{f.onfocus=()=>f.select();f.oninput=update})
  fields[active]?.select();update()
}
function removeGoal(id){
  const y=yr()
  planDetach(y,id);perDetach(y,id)
  y.goals=y.goals.filter(g=>g.id!==id)
  y.logs=y.logs.filter(l=>l.goal!==id)
  updated('Цель удалена')
}
function removeDemo(){
  confirmAction('Убрать примеры?','Из всех годов будут удалены демонстрационные цели и задачи. Ваши записи и изменённые примеры останутся.','Убрать примеры',()=>{
    for(const y of Object.values(db.years)){
      const toRemove=new Set(y.goals.filter(g=>g.demo).map(g=>g.id))
      for(const id of toRemove){planDetach(y,id);perDetach(y,id)}
      y.goals=y.goals.filter(g=>!g.demo);y.tasks=y.tasks.filter(t=>!t.demo)
      y.logs=y.logs.filter(l=>!toRemove.has(l.goal))
    }
    updated('Примеры убраны')
  })
}
function noteDialog(isFocus,idx=q){
  const arr=isFocus?yr().focus:yr().review,i=isFocus?idx:reviewQ
  dialog(isFocus?(i===4?'Фокус года':'Фокус квартала'):'Мои итоги',`<label>${i===4?db.year+' год':qName(i)+' · '+db.year}<textarea rows="${isFocus?4:8}" autofocus name="note" maxlength="${isFocus?500:10000}" placeholder="${isFocus?'На чём вы хотите сосредоточиться?':'Что получилось? Какие выводы вы сделали?'}">${h(arr[i])}</textarea></label>`+footer(),fd=>{arr[i]=fd.get('note').trim();updated('Сохранено')})
}
function editTask(t){
  dialog('Изменить задачу',`<div class="fields"><label>Задача<input maxlength="160" name="title" value="${h(t.title)}" required autofocus></label>
    <label>Квартал<select name="quarter">${quarters.map((_,i)=>`<option value="${i}" ${t.q===i?'selected':''}>${qName(i)}</option>`).join('')}</select></label></div>`+footer(),fd=>{
    if(!fd.get('title').trim())return message('Укажите название задачи.')
    t.title=fd.get('title').trim();t.q=Number(fd.get('quarter'));t.demo=false;updated('Задача обновлена')
  })
}
function settings(){
  dialog('Настройки',`
    <div class="fileBox">${ico('Database',22)}<div><b>База SQLite</b><small id="fileStatus">${durable?'Все изменения записываются автоматически.':h(issue)}</small></div><button type="button" class="textLink" data-act="show">В Finder ${ico('ArrowUpRight',14)}</button></div>
    <div class="themeChoice"><b>Оформление</b><div class="viewTabs">${[['light','Sun','Светлое'],['dark','Moon','Тёмное'],['auto','Monitor','Как в macOS']].map(([id,i,t])=>`<button type="button" data-act="theme" data-id="${id}" class="${db.theme===id?'active':''}">${ico(i,15)}${t}</button>`).join('')}</div></div>
    <div class="topline"><h3>Сферы жизни</h3><button data-act="areaNew" type="button" class="textLink">${ico('Plus',16)}Добавить</button></div>
    <div class="areaSettings">${db.areas.map(a=>`<button data-act="areaEdit" type="button" data-id="${a.id}">${chip(a.color)}<span>${h(a.name)}</span>${ico('Pencil',15)}</button>`).join('')}</div>
    <div class="topline"><h3>Резервные копии</h3><button class="textLink" type="button" data-act="archives">${ico('History',16)}История и архивы</button></div>
    <p class="muted">Дневные копии хранятся 30 дней, месячные — 12 месяцев, годовые — бессрочно. Для переноса всех лет сохраните копию на другой диск.</p>
    <div class="dataActions"><button type="button" data-act="export" class="outline">${ico('Download',16)}Сохранить копию</button><button type="button" data-act="import" class="outline">${ico('Upload',16)}Восстановить</button></div>
    <div class="backupRow"><button class="textLink" type="button" data-act="previous">${ico('History',16)}Предыдущая версия</button>
    ${hasDemo()?`<button type="button" class="textLink demoLink" data-act="removeDemo">${ico('Eraser',17)}Убрать примеры</button>`:''}</div>
    `)
}
function areaForm(a){
  const palette=[...new Set([...defaultAreas.map(v=>v.color),'#679a41','#c467b6','#b18a58','#58798e','#c89720','#656ad5',a?.color].filter(Boolean))]
  const shapes=[...new Set([...defaultAreas.map(v=>v.icon),'Dumbbell','Palette','House','Users','Mountain','Music','GraduationCap','Sprout','BookMarked','Target','Star','Camera','Bike','Coffee','Laptop','Lightbulb','Car','Globe',a?.icon].filter(Boolean))]
  const used=a&&Object.values(db.years).some(y=>y.goals.some(g=>g.area===a.id))
  dialog(a?'Изменить сферу':'Новая сфера',`<div class="fields">
    <label>Название<input name="name" autofocus required maxlength="32" value="${h(a?.name)}" placeholder="Например, семья"></label>
    <fieldset><legend>Цвет</legend><div class="palette">${palette.map((v,i)=>`<label class="choice" style="--tone:${v}"><input type="radio" name="color" value="${v}" ${(a?a.color===v:i===6)?'checked':''} aria-label="Цвет ${i+1}"><span>${ico('Check',16)}</span></label>`).join('')}</div></fieldset>
    <fieldset><legend>Значок</legend><div class="shapes">${shapes.map((v,i)=>`<label class="choice"><input type="radio" name="shape" value="${v}" ${(a?a.icon===v:i===0)?'checked':''} aria-label="${v}"><span>${ico(v,20)}</span></label>`).join('')}</div></fieldset></div>
    ${a&&db.areas.length>1?used?'<small class="muted areaTip">Перед удалением сферы перенесите её цели в другие сферы во всех годах.</small>':`<button class="textLink danger demoLink" type="button" data-act="areaRemove" data-id="${a.id}">Удалить сферу</button>`:''}
    ${footer(a?'Сохранить':'Добавить')}`,fd=>{
    const v={name:fd.get('name').trim(),color:fd.get('color'),icon:fd.get('shape')}
    if(!v.name)return message('Введите название сферы.')
    if(db.areas.some(b=>a?.id!==b.id&&v.name.toLowerCase()===b.name.toLowerCase()))return message('Такая сфера уже есть.')
    if(a)Object.assign(a,v);else db.areas.push({id:uid(),...v})
    updated(a?'Сфера обновлена':'Сфера добавлена')
  })
}
const archiveKinds={original:'До переноса',daily:'За день',monthly:'За месяц',yearly:'За год',history:'Изменение'}
const versionDate=at=>new Date(at).toLocaleString('ru-RU',{year:'numeric',month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',second:'2-digit'})
let archives=[],archiveType='all',archiveLimit=35
function drawArchives(){
  const selected=archives.filter(s=>archiveType==='all'||s.kind===archiveType)
  return `<div class="archiveList">${selected.slice(0,archiveLimit).map(s=>`<button data-act="restoreID" type="button" data-id="${h(s.id)}"><span>${ico(s.kind==='history'?'History':'Archive',18)} ${h(versionDate(s.at))}</span><small>${archiveKinds[s.kind]||'Копия'}</small>${ico('ChevronRight',15)}</button>`).join('')||'<p class="muted">Нет сохранённых версий за этот период.</p>'}
  ${selected.length>archiveLimit?'<button class="textLink" type="button" data-act="archiveMore">Показать ещё</button>':''}</div>`
}
async function archiveDialog(){
  try{
    await window.flushPlanner()
    archives=JSON.parse(await call('list'));archiveType='all';archiveLimit=35
    dialog('История и архивы',`<p class="muted">Выберите дату, чтобы посмотреть состав копии. Восстановление потребует подтверждения.</p>
    <label>Тип копии<select id="archiveKind">${Object.entries({all:'Все версии',history:'История изменений',daily:'Ежедневные',monthly:'Ежемесячные',yearly:'Ежегодные',original:'До перехода на SQLite'}).map(([v,t])=>`<option value="${v}">${t}</option>`).join('')}</select></label>
    <div id="archiveList">${drawArchives()}</div><div class="actions"><button type="button" data-act="close" class="outline">Закрыть</button></div>`)
    $('#archiveKind').onchange=e=>{archiveType=e.target.value;archiveLimit=35;$('#archiveList').innerHTML=drawArchives()}
  }catch(err){if(modal.open)message(readableError(err));else toast(readableError(err))}
}
async function download(){
  if(!db||loadingFailed)return toast('Сначала откройте план.')
  try{
    if(await call('export',serialize()))toast('Копия сохранена')
  }catch(err){if(modal.open)message(readableError(err));else toast(readableError(err))}
}
window.exportPlanner=download
async function restore(mode='import',id=''){
  try{
    const text=await call(mode,id)
    if(!text)return
    const next=readVersion(text)
    const n=Object.values(next.years).reduce((n,y)=>n+y.goals.length,0)
    const when=archives.find(a=>a.id===id)?.at
    const dates=Object.keys(next.years).sort()
    let desc=when?'Копия от '+versionDate(when)+'. ':''
    desc+='В копии за '+(dates.length>1?dates[0]+'–'+dates.at(-1)+' годы':(dates[0]||next.year)+' год')+' — '+goalCount(n)+'. Она заменит текущий план за все годы.'
    desc+=loadingFailed?' Перед восстановлением приложение сохранит исходную базу.':' Предыдущий план останется в истории изменений.'
    confirmAction(mode==='previous'?'Вернуть предыдущую версию?':'Восстановить данные?',desc,'Восстановить',()=>{
      const submit=$('#dialogForm [type=submit]')
      if(submit.disabled)return
      submit.disabled=true
      const pending=outstanding
      outstanding=(async()=>{try{
        await pending
        backupWarning=await call(loadingFailed?'recover':'save',JSON.stringify(next))
        if(loadingFailed){location.reload();return}
        db=next;grid=db.layout==='grid';durable=true;state='ok';setTheme()
        close();planReset();perReset();navigate('home','',suggestedQ());toast('План восстановлен')
      }catch(err){submit.disabled=false;if(modal.open)message(readableError(err));else toast(readableError(err))}})()
    })
  }catch(err){if(modal.open)message(readableError(err));else toast(readableError(err))}
}

const actions={
  nav:id=>{if(id==='results')resultView='summary';navigate(id)},showNav,hideNav,close,
  area:id=>navigate('goals',id),
  yearPrev:()=>changeYear(db.year-1),yearNext:()=>changeYear(db.year+1),
  yearMenu:(_,b)=>yearsMenu(b),year:id=>changeYear(+id),
  quarter:id=>navigate('quarters','',+id),
  qReview:()=>{resultView='summary';navigate('results');reviewQ=q;$('#reviewBox').innerHTML=summaryTab();$('#reviewBox').scrollIntoView({block:'center'})},
  focus:()=>noteDialog(true),annualFocus:()=>noteDialog(true,4),review:()=>noteDialog(false),
  showLogs:()=>{logsAll=!logsAll;render()},
  editTask:id=>editTask(yr().tasks.find(t=>t.id===id)),
  delTask:id=>confirmAction('Удалить задачу?',yr().tasks.find(t=>t.id===id).title,'Удалить',()=>{yr().tasks=yr().tasks.filter(t=>t.id!==id);updated('Задача удалена')}),
  newGoal:()=>goalForm(),editGoal:id=>goalForm(findGoal(id)),detail:id=>detail(findGoal(id)),record:(id,b)=>record(findGoal(id),b.dataset.q==null?null:+b.dataset.q),
  deleteGoal:id=>confirmAction('Удалить цель?',`«${findGoal(id).title}» и вся история её результатов будут удалены из плана на ${db.year} год.`,'Удалить',()=>removeGoal(id)),
  goalMenu:(id,b)=>goalMenu(b,id),
  filter:(_,b)=>filters(b),
  clearArea:()=>{areaFilter='';render()},clearStatus:()=>{statusFilter='';render()},
  clearFilters:()=>{query=statusFilter=areaFilter='';render()},
  list:()=>setLayout(false),grid:()=>setLayout(true),
  areaNew:()=>areaForm(),areaEdit:id=>areaForm(area(id)),
  areaRemove:id=>confirmAction('Удалить сферу?',area(id).name,'Удалить',()=>{
    if(areaFilter===id)areaFilter=''
    db.areas=db.areas.filter(a=>a.id!==id);updated('Сфера удалена')
  }),
  theme:id=>{db.theme=id;setTheme();save();settings()},
  archives:archiveDialog,restoreID:id=>restore('snapshot',id),archiveMore:()=>{archiveLimit+=50;$('#archiveList').innerHTML=drawArchives()},
  settings,removeDemo,export:download,import:()=>restore(),previous:()=>restore('previous'),show:()=>call('show'),retry:()=>save('План сохранён')
}
function setLayout(v){
  grid=v;save();render()
}
document.addEventListener('click',e=>{
  const b=e.target.closest('[data-act]')
  if(!b){
    if(!pop.hidden&&!pop.contains(e.target))dismissPop()
    if(e.target===modal){const r=modal.getBoundingClientRect();if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)close()}
    return
  }
  const {act,id}=b.dataset
  if(!['goalMenu','filter','yearMenu'].includes(act))dismissPop()
  if(navOpen&&act!=='showNav')hideNav()
  if(modal.open&&modalClick?.(act,id))return
  actions[act]?.(id,b)
})
document.addEventListener('submit',e=>{
  e.preventDefault()
  const fd=new FormData(e.target)
  if(e.target.id==='dialogForm'){

    modalSubmit?.(fd);return
  }
  if(e.target.id==='filterForm'){areaFilter=fd.get('area');statusFilter=fd.get('status');render()}
  if(e.target.id==='taskAdd'&&fd.get('task').trim()){
    yr().tasks.unshift({id:uid(),title:fd.get('task').trim(),done:false,q,demo:false})
    save();render();$('#taskAdd input').focus()
  }
})
document.addEventListener('input',e=>{
  if(e.target.id==='searchGoals'){query=e.target.value;$('#listContents').innerHTML=listContents()}
})
document.addEventListener('change',e=>{
  if(e.target.id==='reviewQ'){reviewQ=+e.target.value;$('#reviewBox').innerHTML=summaryTab()}
  if(e.target.dataset.task){
    const t=yr().tasks.find(t=>t.id===e.target.dataset.task)
    t.done=e.target.checked;t.demo=false;save();render()
  }
})
document.addEventListener('keydown',e=>{
  if(e.key==='Escape'&&!modal.open){dismissPop();hideNav()}
})
window.addEventListener('resize',()=>{dismissPop();if(innerWidth>960)hideNav()})
window.addEventListener('scroll',dismissPop,{passive:true})

// Monthly allocations, weekly steps and reviews.
// All calendar dates are local civil dates, including weeks at year boundaries.
function planISO(d) {
  return [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-')
}
function planDate(s) {
  const [y,m,d]=s.split('-').map(Number)
  return new Date(y,m-1,d,12)
}
function planShift(s,n) {
  const d=planDate(s)
  d.setDate(d.getDate()+n)
  return planISO(d)
}
function planValidDate(s){
  return typeof s==='string' && /^\d{4}-\d\d-\d\d$/.test(s) && planISO(planDate(s))===s
}
function validatePlanning(y){
  const p=y.planning
  if(p===undefined)return
  const obj=v=>v&&typeof v==='object'&&!Array.isArray(v)
  const id=v=>typeof v==='string' && /^[a-zA-Z0-9_-]+$/.test(v) && !(v in Object.prototype) && v!=='prototype'
  const value=v=>typeof v==='number' && Number.isFinite(v) && v>=0
  const series=v=>Array.isArray(v)&&v.length===12&&v.every(value)&&Number.isFinite(v.reduce((a,b)=>a+b,0))
  const invalid=()=>{throw new Error('В копии повреждены планы по месяцам или неделям.')}
  if(!obj(p)||!obj(p.months)||!Array.isArray(p.steps)||!obj(p.reviews))invalid()
  for(const [k,v] of Object.entries(p.months)){
    if(!id(k)||!obj(v)||!series(v.plan)||!series(v.actual))invalid()
  }
  const seen=new Set()
  for(const t of p.steps){
    if(!obj(t)||!id(t.id)||seen.has(t.id)||!planValidDate(t.day)||typeof t.title!=='string'||!t.title.trim()||
       (t.goal!==''&&!id(t.goal))||!value(t.amount)||typeof t.done!=='boolean'||typeof t.detail!=='string'||
       (t.source!==undefined&&typeof t.source!=='string'))invalid()
    seen.add(t.id)
  }
  for(const [k,v] of Object.entries(p.reviews)){
    if(!planValidDate(k)||!obj(v)||!Array.isArray(v.next)||v.next.length!==3||
       ![v.wins,v.blocks,v.change,...v.next].every(t=>typeof t==='string'))invalid()
  }
  return p
}
function planStore(y=yr()) {
  return y.planning??={months:{},steps:[],reviews:{}}
}
function planDetach(y,id){
  const p=y.planning
  if(!p)return
  delete p.months[id]
  for(const t of p.steps)if(t.goal===id){t.goal='';t.amount=0}
}
function planSplit(value){
  // Keep integer goals countable. Fractional units retain their original precision.
  const digits=String(value.toFixed(6)).replace(/0+$/,'').split('.')[1]?.length||0
  const factor=10**digits
  const count=Math.round(value*factor)
  const a=Math.floor(count/3)/factor,b=Math.floor(2*count/3)/factor
  return [a,round(b-a),round(value-b)]
}
function planYearFor(y){
  return Number(Object.keys(db.years).find(year=>db.years[year]===y)??db.year)
}
function planAtQuarter(qi,year,at=Date.now()){
  const d=new Date(at)
  if(d.getFullYear()===year && Math.floor(d.getMonth()/3)===qi)return d.getMonth()%3
  return 2
}
function planAdjust(values,index,delta){
  if(delta>=0){values[index]=round(values[index]+delta);return}
  for(const m of new Set([index,2,1,0])){
    const dec=Math.min(values[m],-delta)
    values[m]=round(values[m]-dec)
    delta=round(delta+dec)
    if(delta>=0)break
  }
}
function planMonths(g,isActual=false,yearObj=yr()){
  const key=isActual?'actual':'plan'
  const entry=yearObj.planning?.months?.[g.id]?.[key]
  const year=planYearFor(yearObj)
  return g[key].flatMap((total,i)=>{
    const part=entry?.slice(3*i,3*i+3)
    if(part&&sum(part)===total)return part
    if(!isActual)return planSplit(total)
    // The old application recorded quarter totals; use log dates when available.
    const values=part||[0,0,0]
    if(!part&&total>0){
      const logs=(yearObj.logs||[]).filter(l=>l.goal===g.id&&l.q===i).reverse()
      for(const l of logs)planAdjust(values,planAtQuarter(i,year,l.at),l.delta)
    }
    // Unknown legacy dates stay at quarter end instead of moving as months pass.
    planAdjust(values,part?planAtQuarter(i,year):2,round(total-sum(values)))
    return values
  })
}
function planSync(g,y=yr()){
  if(!y.planning?.months?.[g.id])return
  y.planning.months[g.id]={plan:planMonths(g,false,y),actual:planMonths(g,true,y)}
}
function planAggregate(list){
  return [0,3,6,9].map(n=>sum(list.slice(n,n+3)))
}
function planLog(g,month,delta,note,y){
  if(!delta)return
  const name=new Date(2000,month,1).toLocaleDateString('ru-RU',{month:'long'})
  y.logs.unshift({id:uid(),goal:g.id,q:Math.floor(month/3),delta,note:[name,note].filter(Boolean).join(' · '),at:Date.now()})
}
function planAdd(g,isoDate,amount,comment='',y=yr()){
  if(!g||!planValidDate(isoDate)||!isoDate.startsWith(planYearFor(y)+'-')||!Number.isFinite(amount)||!amount)return 0
  const m=planDate(isoDate).getMonth()
  const plan=planMonths(g,false,y),actual=planMonths(g,true,y)
  const delta=round(Math.max(-actual[m],amount))
  if(!delta)return 0
  actual[m]=round(actual[m]+delta)
  planStore(y).months[g.id]={plan,actual}
  g.actual=planAggregate(actual)
  g.demo=false
  planLog(g,m,delta,comment,y)
  return delta
}

let planCursor='',planView='month',planDayFilter='',planAll=false
const planNames=['Январь','Февраль','Март','Апрель','Май','Июнь','Июль','Август','Сентябрь','Октябрь','Ноябрь','Декабрь']
const planGenitive=['января','февраля','марта','апреля','мая','июня','июля','августа','сентября','октября','ноября','декабря']
const planWeekday=['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
const planToday=()=>planISO(new Date())
const planCurrent=()=>db.year===new Date().getFullYear()?planToday():db.year+'-01-01'
function planReset(dateIso='',mode='month'){
  planCursor=planValidDate(dateIso)&&Number(dateIso.slice(0,4))===db.year?dateIso:planCurrent()
  planView=mode==='week'?'week':'month'
  planDayFilter=''
}
function planWeek(day){
  const offset=(planDate(day).getDay()+6)%7, year=day.slice(0,4)
  const monday=planShift(day,-offset),sunday=planShift(day,6-offset)
  const from=monday.startsWith(year)?monday:year+'-01-01'
  const to=sunday.startsWith(year)?sunday:year+'-12-31'
  const d1=planDate(from),d2=planDate(to)
  const title=(from===to?'':d1.getDate()+(d1.getMonth()!==d2.getMonth()?' '+planGenitive[d1.getMonth()]:'')+' – ')+d2.getDate()+' '+planGenitive[d2.getMonth()]
  return {from,to,monday,title}
}
function planWeeks(){
  const weeks=[]
  let d=db.year+'-01-01'
  while(d.startsWith(String(db.year))){
    const week=planWeek(d)
    weeks.push(week)
    d=planShift(week.to,1)
  }
  return weeks
}
function planReminder(){
  const now=new Date(),date=planISO(now)
  if(db.year!==now.getFullYear()||now.getDay()!==0||yr().planning?.reviews?.[planWeek(date).from])return ''
  return `<button type="button" class="card planReminder" data-act="planSunday">${ico('NotebookPen',19)}<span>Сегодня воскресенье. Подведём итоги недели?</span>${ico('ArrowRight',18)}</button>`
}
function planShiftDate(direction){
  const wk=planWeek(planCursor),cur=planDate(planCursor)
  const next=planView==='week'?planShift(direction>0?wk.to:wk.from,direction):planISO(new Date(db.year,cur.getMonth()+direction,1,12))
  return next>='1900-01-01'&&next<='2200-12-31'?next:''
}
function planGo(date,view=planView){
  if(!planValidDate(date))return
  const year=Number(date.slice(0,4))
  if(year<1900||year>2200)return
  if(db.year!==year){db.year=year;yr();overviewYearReset();save()}
  planReset(date,view)
  render()
  window.scrollTo(0,0)
  function overviewYearReset(){
    q=suggestedQ();areaFilter=query=statusFilter='';reviewQ=4;logsAll=false
    if(typeof perReset==='function')perReset()
  }
}
function planToolbar(){
  const week=planView==='week',wk=planWeek(planCursor),m=planDate(planCursor).getMonth()
  const select=week?planWeeks().map(w=>`<option value="${w.from}" ${w.from===wk.from?'selected':''}>${w.title}</option>`).join(''):
    planNames.map((name,i)=>`<option value="${planISO(new Date(db.year,i,1,12))}" ${m===i?'selected':''}>${name}</option>`).join('')
  return `<div class="planTools">
    <div class="planMode" role="group" aria-label="Период планирования">${[['month','Месяц'],['week','Неделя']].map(([id,title])=>`<button data-act="planMode" data-id="${id}" aria-pressed="${planView===id}">${title}</button>`).join('')}</div>
    <div class="planPeriod">${planShiftDate(-1)?iBtn('ChevronLeft','planShift',week?'Предыдущая неделя':'Предыдущий месяц','-1'):''}
      <select id="planPeriod" aria-label="${week?'Выбрать неделю':'Выбрать месяц'}" class="${week?'isWeek':''}">${select}</select>
      ${planShiftDate(1)?iBtn('ChevronRight','planShift',week?'Следующая неделя':'Следующий месяц','1'):''}
    </div>
    <button class="outline" data-act="planToday">${ico('CalendarDays',16)}Сегодня</button>
  </div>`
}
function planningPage(){
  if(!planCursor.startsWith(String(db.year)))planReset('',planView)
  return `<div id="planning">${planToolbar()}${planView==='month'?planMonthView():planWeekView()}</div>`
}

function planMonthView(){
  const m=planDate(planCursor).getMonth(),prefix=planCursor.slice(0,7)
  const data=yr().goals.map(g=>({g,plan:planMonths(g),actual:planMonths(g,true)}))
  const selected=data.filter(x=>planAll||x.plan[m]||x.actual[m])
  const strip=planNames.map((name,i)=>{
    const rows=data.filter(x=>x.plan[i]>0)
    const p=rows.length?Math.min(rows.every(x=>x.actual[i]>=x.plan[i])?100:99,Math.round(rows.reduce((a,x)=>a+Math.min(1,x.actual[i]/x.plan[i]),0)*100/rows.length)):0
    const date=planISO(new Date(db.year,i,1,12))
    return `<button data-act="planMonth" data-id="${date}" aria-label="${name}, ${rows.length?p+'%':'нет плана'}" aria-pressed="${m===i}" title="${name}">
      <span>${name.slice(0,3)}</span><b>${rows.length?p+'%':'—'}</b>${bar(p,seasonColors[Math.floor(i/3)])}</button>`
  }).join('')
  return `<div class="card planStrip">${strip}</div>
    <section class="section"><div class="subhead"><h2>Цели ${planGenitive[m]} ${badge(selected.length)}</h2>
      ${data.length?`<button class="textLink" data-act="planAll">${ico(planAll?'ListFilter':'List',16)}${planAll?'Только с планом и фактом':'Показать все цели'}</button>`:''}</div>
    ${selected.length?`<div class="card planRows">
      <div class="planLine planTitles"><div>Цель</div><div>План</div><div>Факт</div><div>Прогресс</div></div>
      ${selected.map(x=>{
        const {g}=x,target=x.plan[m],done=x.actual[m]
        const pct=target===0?0:done>=target?100:Math.min(99,Math.round(100*done/target))
        return `<div class="planLine">
          <button class="namecell" data-act="planGoal" data-id="${g.id}">${box(area(g.area))}<span>${h(g.title)}</span></button>
          <button data-act="planGoal" data-id="${g.id}" class="planValue" title="Изменить план">${num(target)} ${h(unit(g,target))}</button>
          <button data-act="planActual" data-id="${g.id}" class="planValue planFact" title="Обновить результат">${num(done)} ${h(unit(g,done))}</button>
          ${target?`<div class="gprog">${bar(pct)}<b>${pct}%</b></div>`:'<small class="muted">Вне плана</small>'}
          <div class="planActions">${iBtn('Pencil','planGoal','Изменить план и результат за месяц',g.id,16)}${iBtn('Plus','planNew','Добавить шаг к цели',g.id)}</div>
        </div>`
      }).join('')}
    </div>`:`<div class="card planEmpty"><span>${data.length?'Цели на этот месяц пока не выбраны.':'Добавьте цель и распределите план по месяцам.'}</span>
      <button class="textLink" data-act="${data.length?'planAll':'newGoal'}">${data.length?'Выбрать из целей года':'Добавить цель'} ${ico('ArrowRight',16)}</button></div>`}
    ${selected.length?`<p class="planHelp">Нажмите на цель, чтобы изменить её помесячный план или внести результат.</p>`:''}</section>
    ${planStepsView((yr().planning?.steps||[]).filter(s=>s.day.startsWith(prefix)),false)}
    <div class="planHint card">${ico('CalendarRange',20)}<div><b>От месяца к неделе</b><p>Назначьте ближайшее действие и выберите день, в который его выполните.</p></div><button data-act="planMode" data-id="week" class="textLink">К неделе ${ico('ArrowRight',16)}</button></div>`
}
function planEditor(g,fact=false){
  if(!g)return
  const p=planMonths(g),a=planMonths(g,true)
  const selected=planDate(page==='plan'&&planCursor?planCursor:planCurrent()).getMonth()
  const block=i=>`<fieldset class="planQuarter"><div><b>${qName(i)}</b><span>План</span><span>Факт</span></div>
    ${[i*3,i*3+1,i*3+2].map(m=>`<div class="${m===selected?'planHighlight':''}">
      <span>${planNames[m]}</span>${inputN('planP',p[m],`aria-label="План, ${planNames[m]}" ${m===selected&&!fact?'autofocus':''}`)}
      ${inputN('planA',a[m],`aria-label="Факт, ${planNames[m]}" ${m===selected&&fact?'autofocus':''}`)}</div>`).join('')}
    <div class="planSums"><span>Итого</span><b></b><b></b></div></fieldset>`
  dialog('План и факт по месяцам',`${goalSummary(g)}
    <p class="muted">Все значения в единицах «${h(g.unit)}». Итоги кварталов и года пересчитаются по сумме месяцев.</p>
    <div class="planMatrix">${quarters.map((_,i)=>block(i)).join('')}</div>
    <div class="topline planTotal"><b id="planEditorTotal"></b><button type="button" class="textLink" data-act="planSplitForm">${ico('RefreshCw',15)}Распределить по месяцам</button></div>
    <small class="planHelp">План распределён по месяцам квартала. Старые результаты показаны по датам записей. Если дата неизвестна, результат отнесён на конец квартала.</small>
    ${footer()}`,()=>{
      const plan=numbers(modal,'planP'),actual=numbers(modal,'planA')
      if([...plan,...actual].some(n=>!Number.isFinite(n)||n<0))return message('Укажите неотрицательные числа с точностью до шести знаков после запятой.')
      if(!sum(plan))return message('Укажите план хотя бы на один месяц.')
      if(sum(plan)>=1e13||sum(actual)>=1e13)return message('Слишком большое значение за год. Используйте более крупные единицы.')
      if(!plan.some((v,i)=>v!==p[i])&&!actual.some((v,i)=>v!==a[i]))return close()
      planStore().months[g.id]={plan,actual}
      g.plan=planAggregate(plan)
      g.actual=planAggregate(actual)
      g.demo=false
      actual.forEach((value,i)=>planLog(g,i,round(value-a[i]),'Итог месяца',yr()))
      updated('Помесячный план и результаты сохранены')
    },act=>{
      if(act!=='planSplitForm')return
      const amounts=numbers(modal,'planP')
      if(amounts.some(n=>!Number.isFinite(n)))return message('Проверьте значения плана.')
      const values=planAggregate(amounts).flatMap(planSplit)
      $$('[name=planP]',modal).forEach((el,i)=>el.value=values[i])
      totals();return true
    },'planEditor')
  function totals(){
    const total=[numbers(modal,'planP'),numbers(modal,'planA')]
    const fmt=v=>Number.isFinite(v)?num(v):'—'
    $$('.planSums',modal).forEach((row,i)=>$$('b',row).forEach((b,j)=>b.textContent=fmt(sum(total[j].slice(3*i,3*i+3)))))
    $('#planEditorTotal').textContent='За год — '+fmt(sum(total[1]))+' / '+fmt(sum(total[0]))+' '+unit(g,sum(total[0]))
    $('#error').hidden=true
  }
  $$('.planQuarter input',modal).forEach(f=>{f.onfocus=()=>f.select();f.oninput=totals})
  totals()
  $('input[autofocus]',modal)?.select()
}
function planWeekView(){
  const wk=planWeek(planCursor),steps=(yr().planning?.steps||[]).filter(s=>s.day>=wk.from&&s.day<=wk.to)
  const strip=planWeekday.map((title,i)=>{
    const day=planShift(wk.monday,i)
    if(day<wk.from||day>wk.to)return `<span class="planAbsent"><span>${title}</span>—</span>`
    const list=steps.filter(s=>s.day===day),today=planToday()===day
    return `<button class="${today?'planCurrentDay':''}" data-act="planDay" data-id="${day}" aria-pressed="${planDayFilter===day}" title="${today?'Сегодня · ':''}Показать дела на этот день">
      <span>${title}</span><b>${planDate(day).getDate()}</b><small>${list.length?list.filter(t=>t.done).length+' из '+list.length:today?'Сегодня':'—'}</small></button>`
  }).join('')
  const review=yr().planning?.reviews?.[wk.from]
  const sunday=planToday()===wk.to&&new Date().getDay()===0
  return `<div class="card planStrip planDays">${strip}</div>
    ${planStepsView(steps,true)}
    <section class="section">
    <div class="subhead"><h2>Обзор недели</h2><button class="textLink" data-act="planReview">${ico('PencilLine',17)}${review?'Изменить обзор':'Подвести итоги'}</button></div>
    ${review?`<div class="card planReviewAnswers">
      ${['wins','blocks','change','next'].map((key,i)=>`<div><b>${planPrompts[i]}</b><p>${key==='next'?review.next.filter(Boolean).map(s=>'• '+h(s)).join('\n')||'—':h(review[key])||'—'}</p></div>`).join('')}
      ${planShiftDate(1)?`<button class="textLink" data-act="planShift" data-id="1">К следующей неделе ${ico('ArrowRight',16)}</button>`:''}</div>`:`<div class="planHint card">
      ${ico('NotebookPen',22)}<div><b>${sunday?'Воскресенье — время подвести итоги':'Десять минут на итоги недели'}</b>
      <p>Запишите, что получилось и что помешало. Выберите три главные задачи следующей недели.</p></div>
      <button class="outline" data-act="planReview">Начать обзор</button></div>`}
    </section>`
}
function planStepsView(steps,week){
  const filter=week&&planDayFilter
  const visible=(filter?steps.filter(t=>t.day===filter):steps).sort((a,b)=>a.day.localeCompare(b.day)||Number(!!b.source)-Number(!!a.source))
  const when=filter?planDate(filter).toLocaleDateString('ru-RU',{month:'long',day:'numeric'}):week?'неделю':'месяц'
  return `<section class="section">
    <div class="subhead"><h2>Шаги на ${when} ${badge(visible.filter(t=>t.done).length+' / '+visible.length)}</h2>
      <div class="planActions">${filter?'<button class="textLink" data-act="planDay" data-id="">Вся неделя</button>':''}
      <button class="outline" data-act="planNew">${ico('Plus',17)}Добавить шаг</button></div></div>
    ${!visible.length?`<div class="card planEmpty">${ico('ListChecks',23)}<span>Выберите шаг к цели. Например, «После ужина прочитать 20 страниц».</span></div>`:`<div class="card planSteps">${visible.map(t=>{
      const g=findGoal(t.goal),date=planDate(t.day)
      const title=date.getDate()+' '+planGenitive[date.getMonth()]
      return `<div class="planStep">
        <button data-act="planToggle" data-id="${t.id}" role="checkbox" aria-checked="${t.done}" aria-label="${h(t.title)}"><span>${t.done?ico('Check',14):''}</span></button>
        <div><button class="planTaskName" data-act="planEdit" data-id="${t.id}">${h(t.title)}</button>
          ${t.detail?`<p>${h(t.detail)}</p>`:''}
          <div class="planTags">${t.source?`<span class="planPriority">${ico('Star',13)}Приоритет</span>`:''}
          ${g?`<button data-act="detail" data-id="${g.id}">${chip(area(g.area).color)}${h(g.title)}${t.amount?' · +'+num(t.amount)+' '+h(unit(g,t.amount)):''}</button>`:''}</div>
        </div>
        <button class="planTaskDate" title="Показать неделю" data-act="planWeek" data-id="${t.day}">${planWeekday[(date.getDay()+6)%7]}, ${title}</button>
        <div class="planActions">${iBtn('Pencil','planEdit','Изменить шаг',t.id,16)}${iBtn('Trash2','planDelete','Удалить шаг',t.id,16)}</div>
      </div>`
    }).join('')}</div>`}
  </section>`
}

function planFindStep(id){
  return (yr().planning?.steps||[]).find(t=>t.id===id)
}
function planStepDay(){
  const target=planDayFilter||planCursor
  if(planView==='week'){
    const wk=planWeek(target)
    return planDayFilter||(planToday()>=wk.from&&planToday()<=wk.to?planToday():target)
  }
  return target.slice(0,7)===planToday().slice(0,7)?planToday():target
}
function planApplyStep(t,sign){
  const g=t?.goal&&findGoal(t.goal)
  if(g&&t.done&&t.amount>0)planAdd(g,t.day,sign*t.amount,(sign>0?'Шаг — ':'Отмена шага — ')+t.title)
}
function planStepDialog(t,goalId=''){
  const active=t?.goal||goalId
  dialog(t?'Изменить шаг':'Новый шаг',`<div class="fields">
    <label>Что сделать<input name="title" autofocus required value="${h(t?.title)}" maxlength="160" placeholder="Например, пробежать 5 километров"></label>
    <label>Когда и где<textarea name="detail" rows="2" maxlength="500" placeholder="Выйду на пробежку в парк после завтрака">${h(t?.detail)}</textarea></label>
    <label>Цель года<select name="goal"><option value="">Без привязки к цели</option>${yr().goals.map(g=>`<option value="${g.id}" ${active===g.id?'selected':''}>${h(g.title)}</option>`).join('')}</select></label>
    <div class="columns"><label>Дата<input name="day" type="date" required min="${db.year}-01-01" max="${db.year}-12-31" value="${t?.day||planStepDay()}"></label>
      <label id="planStepAmount"><span id="planCredit"></span>${inputN('credit',t?.amount||'')}</label></div>
    <small class="muted" id="planStepNote">При выполнении шага это число прибавится к результату месяца, квартала и года. Для шага без начислений оставьте поле пустым.</small>
    <label class="planCheck"><input type="checkbox" name="done" ${t?.done?'checked':''}>Шаг выполнен</label>
    </div>${footer(t?'Сохранить':'Добавить шаг')}`,fd=>{
    const goal=fd.get('goal'),day=fd.get('day'),title=fd.get('title').trim(),detail=fd.get('detail').trim()
    const amount=goal?parseNum(fd.get('credit')):0,done=fd.has('done')
    if(!title)return message('Введите название шага.')
    if(!planValidDate(day)||!day.startsWith(db.year+'-'))return message('Выберите дату в текущем плане.')
    if(!Number.isFinite(amount)||amount<0)return message('Укажите неотрицательное число.')
    const step={id:t?.id||uid(),goal,day,title,detail,amount,done}
    const changed=!t||t.amount!==amount||t.done!==done||t.goal!==goal||t.day.slice(0,7)!==day.slice(0,7)
    if(t&&changed)planApplyStep(t,-1)
    if(t)Object.assign(t,step)
    else planStore().steps.push(step)
    if(changed)planApplyStep(step,1)
    planCursor=day
    if(planDayFilter)planDayFilter=day
    updated(t?'Шаг обновлён':'Шаг добавлен')
  })
  const select=$('[name=goal]',modal)
  function info(clear){
    const g=findGoal(select.value)
    $('#planStepAmount').hidden=$('#planStepNote').hidden=!g
    $('#planCredit').textContent=g?'Вклад в цель, '+g.unit:''
    if(clear)$('[name=credit]',modal).value=''
  }
  select.onchange=()=>info(true)
  info(false)
}
const planPrompts=['Что получилось?','Что помешало?','Что нужно изменить?','Какие три задачи самые важные на следующей неделе?']
function planReviewTargets(day,oldList,newList){
  const next=planShift(planWeek(day).to,1),year=Number(next.slice(0,4))
  if(year>2200||newList.every((t,i)=>t===oldList[i]))return
  const nextYear=db.years[year]??=blank()
  const p=planStore(nextYear)
  newList.forEach((text,i)=>{
    if(oldList[i]===text)return
    const source=day+'#'+i
    const step=p.steps.find(t=>t.source===source)
    if(step){
      const untouched=step.day===next&&!step.done&&!step.goal&&!step.detail&&step.title===oldList[i]
      if(untouched){
        if(text)step.title=text
        else p.steps=p.steps.filter(s=>s.id!==step.id)
        return
      }
      delete step.source
    }
    if(text)p.steps.push({id:uid(),title:text,detail:'',goal:'',done:false,amount:0,day:next,source})
  })
}
function planReviewDialog(){
  const wk=planWeek(planCursor)
  const review=yr().planning?.reviews?.[wk.from]
  const steps=(yr().planning?.steps||[]).filter(s=>s.day>=wk.from&&s.day<=wk.to)
  const next=planWeek(planShift(wk.to,1))
  const oldList=review?.next||['','','']
  dialog('Обзор недели',`<div class="planRecap"><strong>${wk.title} · ${db.year}</strong><span>Выполнено шагов — ${steps.filter(t=>t.done).length} из ${steps.length}</span></div>
    <div class="fields planWrite">
      ${['wins','blocks','change'].map((key,i)=>`<label>${planPrompts[i]}<textarea name="${key}" rows="2" maxlength="4000" ${i?'':'autofocus'}>${h(review?.[key])}</textarea></label>`).join('')}
      <fieldset><legend>${planPrompts[3]}</legend><div class="planNext">${oldList.map((value,i)=>`<label><span>${i+1}</span><input name="next" value="${h(value)}" placeholder="Задача ${i+1}" maxlength="160"></label>`).join('')}</div>
      ${db.year<2200||next.from.startsWith('2200')?`<small class="muted">Заполненные строки станут шагами на неделю ${next.title} ${next.from.slice(0,4)}. Даты и цели можно уточнить позже.</small>`:''}</fieldset>
    </div>${footer('Сохранить обзор')}`,fd=>{
    const next=fd.getAll('next').map(s=>s.trim())
    const values={wins:fd.get('wins').trim(),blocks:fd.get('blocks').trim(),change:fd.get('change').trim(),next}
    if(![values.wins,values.blocks,values.change,...next].some(Boolean))return message('Ответьте хотя бы на один вопрос.')
    planReviewTargets(wk.from,oldList,next)
    planStore().reviews[wk.from]=values
    updated('Обзор недели сохранён')
  },null,'planReviewModal')
}
Object.assign(actions,{
  planGoal:id=>planEditor(findGoal(id)),
  planActual:id=>planEditor(findGoal(id),true),
  planMonth:date=>planGo(date,'month'),
  planWeek:date=>planGo(date,'week'),
  planMode:mode=>planGo(planDayFilter||planCursor,mode),
  planToday:()=>planGo(planToday()),
  planShift:direction=>planGo(planShiftDate(Number(direction))),
  planDay:day=>{planDayFilter=planDayFilter===day?'':day;render()},
  planAll:()=>{planAll=!planAll;render()},
  planNew:id=>planStepDialog(undefined,id),
  planEdit:id=>planStepDialog(planFindStep(id)),
  planDelete:id=>{
    const step=planFindStep(id)
    if(!step)return
    const g=findGoal(step.goal)
    const note=g&&step.amount&&step.done?` Начисление за этот шаг (${num(step.amount)} ${unit(g,step.amount)}) будет отменено.`:''
    confirmAction('Удалить шаг?',`«${step.title}» будет удалён из плана.${note}`,'Удалить',()=>{
      planApplyStep(step,-1)
      const p=planStore()
      p.steps=p.steps.filter(t=>t.id!==id)
      updated('Шаг удалён')
    })
  },
  planToggle:id=>{
    const t=planFindStep(id)
    if(!t)return
    if(t.done)planApplyStep(t,-1)
    t.done=!t.done
    if(t.done)planApplyStep(t,1)
    save();render()
  },
  planReview:()=>planReviewDialog(),
  planSunday:()=>{
    navigate('plan')
    planReset(planToday(),'week');render()
    planReviewDialog()
  }
})
document.addEventListener('change',e=>{
  if(e.target.id==='planPeriod')planGo(e.target.value)
})

// Annual strategy, habits and balance. Read-only views never add entries to an old year.
function validatePersonal(y) {
  const p=y.personal
  if(p===undefined)return
  const verify=v=>{if(!v)throw new Error('В копии повреждены данные стратегии, привычек или баланса.')}
  const record=v=>v!==null&&typeof v==='object'&&!Array.isArray(v)
  const string=v=>typeof v==='string'
  const id=v=>string(v)&&/^[A-Za-z0-9_-]+$/.test(v)&&!(v in Object.prototype)
  const ref=v=>v===''||id(v)
  const date=d=>string(d)&&/^\d{4}-\d{2}-\d{2}$/.test(d)&&Number.isFinite(Date.parse(d))&&new Date(d).toISOString().slice(0,10)===d
  const amount=v=>Number.isFinite(v)&&v>=0
  verify(record(p))
  if(p.strategy!==undefined){
    const s=p.strategy
    verify(record(s)&&[s.theme,s.changes,s.decline,s.vision].every(string)&&Array.isArray(s.wins)&&s.wins.length===3)
    s.wins.forEach(w=>verify(record(w)&&string(w.title)&&ref(w.goal)))
  }
  if(p.habits!==undefined){
    const seen=new Set()
    verify(Array.isArray(p.habits))
    for(const a of p.habits){
      verify(record(a)&&id(a.id)&&!seen.has(a.id)&&string(a.name)&&a.name.trim()&&string(a.when)&&ref(a.goal)&&amount(a.amount))
      seen.add(a.id)
      verify(date(a.start)&&date(a.end)&&a.start<=a.end&&a.start.slice(0,4)===a.end.slice(0,4))
      verify(Array.isArray(a.days)&&a.days.length>0&&a.days.every(n=>Number.isInteger(n)&&n>=0&&n<=6)&&new Set(a.days).size===a.days.length)
      verify(Array.isArray(a.marks))
      const stamps=new Set()
      for(const m of a.marks) {
        verify(record(m)&&date(m.date)&&m.date.slice(0,4)===a.start.slice(0,4)&&!stamps.has(m.date)&&ref(m.goal)&&amount(m.amount))
        stamps.add(m.date)
      }
    }
  }
  if(p.balance!==undefined){
    const b=p.balance
    verify(record(b)&&Array.isArray(b.names)&&b.names.length===8&&b.names.every(n=>string(n)&&n.trim()))
    verify(Array.isArray(b.scores)&&b.scores.length===5&&b.scores.every(row=>Array.isArray(row)&&row.length===8&&row.every(n=>n===null||(Number.isInteger(n)&&n>=1&&n<=10))))
  }
  return p
}
function perDetach(y,id){
  const p=y.personal
  if(!p)return
  for(const w of p.strategy?.wins||[])if(w.goal===id)w.goal=''
  for(const a of p.habits||[]){
    if(a.goal===id){a.goal='';a.amount=0}
    for(const m of a.marks)if(m.goal===id){m.goal='';m.amount=0}
  }
}
function perState(){return yr().personal??={}}
function perPlan(y){
  return y.personal?.strategy||{theme:'',wins:Array.from({length:3},()=>({title:'',goal:''})),changes:'',decline:'',vision:''}
}
function perWheel(y) {
  return y.personal?.balance||{names:['Здоровье','Финансы','Карьера','Отношения','Семья','Саморазвитие','Отдых','Творчество'],scores:Array.from({length:5},()=>Array(8).fill(null))}
}
function personalSummary(yearObj){
  const y=yearObj||{},s=perPlan(y),b=perWheel(y)
  return {
    theme:s.theme||y.focus?.[4]||'',
    wins:s.wins.map(w=>w.title||y.goals?.find(g=>w.goal===g.id)?.title||'').filter(Boolean),
    balance:b.names.map((name,i)=>({name,start:b.scores[0][i],end:b.scores[4][i]})),
    habits:(y.personal?.habits||[]).map(a=>({name:a.name,count:a.marks.length}))
  }
}

const perTones=['#39a383','#5795ce','#9674d3','#e07e71','#e99b53','#2c9ea4','#799f5b','#cc7fa5']
const perDayNames=['Пн','Вт','Ср','Чт','Пт','Сб','Вс']
const perPeriods=['Начало года','1 квартал','2 квартал','3 квартал','4 квартал']
let perDate='',perView='week',perAt=0,perFrom=-1,perForYear=0
function perReset(){
  perForYear=db.year
  const now=new Date()
  perDate=db.year===now.getFullYear()?perToday():db.year+'-01-01'
  perAt=db.year<now.getFullYear()?4:db.year===now.getFullYear()?Math.floor(now.getMonth()/3)+1:0
  const scores=yr().personal?.balance?.scores
  if(scores&&!scores[perAt].some(Boolean)){
    const last=scores.reduce((k,row,i)=>row.some(Boolean)?i:k,-1)
    if(last>=0)perAt=last
  }
  perFrom=perAt===0?-1:0
}
function perEnsureYear(){if(perForYear!==db.year)perReset()}
function perGoalOptions(id,none='Без привязки'){
  return `<option value="">${none}</option>`+yr().goals.map(g=>`<option value="${h(g.id)}" ${id===g.id?'selected':''}>${h(g.title)}</option>`).join('')
}
function perSymbol(icon,color){
  return `<span class="perSymbol" style="--per-color:${color}">${ico(icon,20)}</span>`
}
function strategyPage(){
  const s=perPlan(yr()),fields=[
    ['changes','Что я хочу изменить','Каким новым привычкам и занятиям выделю время?','Sprout',0],
    ['decline','От чего я отказываюсь','Что можно перестать делать ради главного?','CircleMinus',3],
    ['vision','Моё 31 декабря','Представьте последний день года. Чем вы довольны? Как проходит ваш день?','Sun',4]
  ]
  return `<div class="perStrategy">
    <section class="hero perBanner"><div><div class="perEyebrow">${ico('Compass',17)}Тема года</div><h2>${h(s.theme||'Каким будет ваш год?')}</h2>
      ${!s.theme?`<button data-act="perStrategy" class="textLink">Выбрать тему ${ico('ArrowRight',17)}</button>`:''}</div></section>
    <section class="section"><div class="subhead"><h2>Три главных результата</h2></div>
      <div class="perWins">${s.wins.map((w,i)=>{
        const g=findGoal(w.goal),value=g?percent(g):0
        return `<article class="card perWin" style="--per-color:${perTones[[0,1,4][i]]}">
          <div class="topline"><b class="perNumber">0${i+1}</b>${iBtn('Pencil','perStrategy','Редактировать результат '+(i+1),'win'+i,16)}</div>
          <button data-act="perStrategy" data-id="win${i}" class="perWinTitle ${!w.title?'muted':''}">${h(w.title)||'Добавить результат'}</button>
          ${g?`<button data-act="detail" data-id="${h(g.id)}" class="perLinked" title="${h(g.title)}">${ico('Target',15)}<span>${h(g.title)}</span>${ico('ArrowUpRight',14)}</button><div class="perProgress">${bar(value,'var(--per-color)')}<b>${value}%</b></div>`:`<button data-act="perStrategy" data-id="goal${i}" class="textLink">${ico('Plus',15)}Связать с целью</button>`}
        </article>`
      }).join('')}</div>
    </section>
    <div class="perReflections">${fields.map(([id,label,hint,icon,tone])=>`<article class="card"><div class="topline"><h3>${perSymbol(icon,perTones[tone])}${label}</h3>${iBtn('Pencil','perStrategy','Изменить «'+label+'»',id,17)}</div>
      <button data-act="perStrategy" data-id="${id}" class="perAnswer ${s[id]?'':'muted'}">${h(s[id]||hint)}</button></article>`).join('')}</div>
  </div>`
}
function perStrategy(focus){
  const s=perPlan(yr())
  dialog('Стратегия · '+db.year,`<div class="fields">
    <label>Тема года<input name="theme" placeholder="Например, год мастерства" maxlength="70" value="${h(s.theme)}"></label>
    <fieldset><legend>Три главных результата</legend><div class="perGoalRows">
    ${s.wins.map((w,i)=>`<div><input name="win${i}" maxlength="160" placeholder="Результат ${i+1}" aria-label="Результат ${i+1}" value="${h(w.title)}"><select name="goal${i}" aria-label="Цель для результата ${i+1}">${perGoalOptions(w.goal)}</select></div>`).join('')}</div></fieldset>
    <div class="columns"><label>Что я хочу изменить<textarea name="changes" rows="3" maxlength="3200">${h(s.changes)}</textarea></label>
    <label>От чего я отказываюсь<textarea name="decline" rows="3" maxlength="3200">${h(s.decline)}</textarea></label></div>
    <label>Моё 31 декабря<textarea name="vision" rows="3" placeholder="Что произошло за год? Чем я горжусь?" maxlength="4500">${h(s.vision)}</textarea></label>
  </div>${footer()}`,fd=>{
    const value=name=>fd.get(name).trim()
    const wins=s.wins.map((_,i)=>{const goal=value('goal'+i);return {title:value('win'+i)||findGoal(goal)?.title||'',goal}})
    perState().strategy={theme:value('theme'),wins,changes:value('changes'),decline:value('decline'),vision:value('vision')}
    updated('Стратегия сохранена')
  },null,'perWide')
  const field=$('[name="'+(focus||'theme')+'"]',modal)
  field?.focus();field?.scrollIntoView({block:'nearest'})
}

// Dates use ISO strings. UTC arithmetic here avoids local daylight-saving offsets.
function perDay(n){return new Date(n*86400000).toISOString().slice(0,10)}
function perIndex(date){return Date.parse(date)/86400000}
function perToday(){const now=new Date();return perDay(Date.UTC(now.getFullYear(),now.getMonth(),now.getDate())/86400000)}
function perWeekday(n){return ((n+3)%7+7)%7}
function perWeekStart(n){return n-perWeekday(n)}
const perDateFormats=['short','long'].map(month=>new Intl.DateTimeFormat('ru-RU',{day:'numeric',month,timeZone:'UTC'}))
function perDisplay(n,long=false){return perDateFormats[long?1:0].format(n*86400000).replace(/\.$/,'')}
function perBounds(){return [perIndex(db.year+'-01-01'),perIndex(db.year+'-12-31')]}
function perHabits(){return yr().personal?.habits||[]}
function perScheduled(a,n){
  const date=perDay(n)
  return a.start<=date&&date<=a.end&&a.days.includes(perWeekday(n))
}
function perMetric(a,lo,hi){
  let plan=0,completed=0,count=0
  const seen=new Set(a.marks.map(m=>m.date))
  for(let n=lo;n<=hi;n++){
    const marked=seen.has(perDay(n))
    if(marked)count++
    if(perScheduled(a,n)){plan++;if(marked)completed++}
  }
  return {plan,completed,count,pct:plan?Math.round(completed*100/plan):0}
}
function perDayButton(a,n,seen,today,compact=false){
  const date=perDay(n),isChecked=seen.has(date),expected=perScheduled(a,n),current=today===date
  const label=perDisplay(n,true)+' · '+a.name+' · '+(isChecked?'выполнено':expected?'по плану':'вне расписания')
  return `<button type="button" class="perMark ${expected?'onPlan':''} ${isChecked?'marked':''} ${current?'isToday':''}" data-act="perTick" data-id="${h(a.id)}" data-date="${date}" aria-pressed="${isChecked}" aria-label="${h(label)}" title="${h(label)}">${compact?'':isChecked?ico('Check',18):expected?'':'·'}</button>`
}
function perHabitName(a){
  const g=findGoal(a.goal)
  return `<div class="perHabitName"><button class="perTitle" data-act="perHabitEdit" data-id="${h(a.id)}">${h(a.name)}</button>
    ${a.when?`<small>Когда ${h(a.when)}</small>`:''}
    ${g?`<button class="perLinked" data-act="detail" data-id="${h(g.id)}">${ico('Target',14)}<span>${h(g.title)}${a.amount?' · +'+h(quantity(g,a.amount)):''}</span></button>`:''}</div>`
}
function perWeekRow(a,lo,hi,start,today){
  const seen=new Set(a.marks.map(m=>m.date)),m=perMetric(a,Math.max(lo,start),Math.min(hi,start+6))
  return `<div class="perWeekGrid perWeekRow">${perHabitName(a)}
    ${perDayNames.map((_,i)=>start+i<lo||start+i>hi?'<span></span>':perDayButton(a,start+i,seen,today)).join('')}
    <div class="perWeekTotal" title="По расписанию ${m.completed} из ${m.plan}">${m.plan?m.completed+' / '+m.plan:'—'}${m.count>m.completed?`<small>+${m.count-m.completed}</small>`:''}</div>
    ${iBtn('Pencil','perHabitEdit','Изменить привычку «'+a.name+'»',a.id,16)}
  </div>`
}
function perYearRow(a,lo,hi,today){
  const seen=new Set(a.marks.map(m=>m.date)),m=perMetric(a,lo,hi)
  const start=perWeekStart(lo),end=perWeekStart(hi)+6,cols=(end-start+1)/7
  const months=Array.from({length:12},(_,i)=>Date.UTC(db.year,i,1)/86400000)
  const dates=Array.from({length:end-start+1},(_,i)=>i+start)
  return `<article class="card perYearRow">
    <div class="topline">${perHabitName(a)}<div class="perYearCount"><b>${m.count}</b> ${plural(m.count,['отметка','отметки','отметок'])}</div>${iBtn('Pencil','perHabitEdit','Изменить привычку',a.id,17)}</div>
    <div class="perYearScroll"><div class="perYearGrid" style="--per-cols:${cols}">
      ${months.map((n,i)=>`<b style="grid-column:${Math.floor((n-start)/7)+2}/span ${Math.min(3,cols-Math.floor((n-start)/7))};grid-row:1">${['Янв','Фев','Мар','Апр','Май','Июн','Июл','Авг','Сен','Окт','Ноя','Дек'][i]}</b>`).join('')}
      ${perDayNames.map((day,i)=>`<small style="grid-column:1;grid-row:${2+i}">${i%2?'':day}</small>`).join('')}
      <div class="perHeat">${dates.map(n=>n<lo||n>hi?'<span></span>':perDayButton(a,n,seen,today,true)).join('')}</div>
    </div></div>
    <div class="perYearProgress"><span>По расписанию</span>${bar(m.pct)}<strong>${m.completed} из ${m.plan}</strong></div></article>`
}
function habitsPage(){
  perEnsureYear()
  const list=perHabits(),week=perView==='week',today=perToday(),[lo,hi]=perBounds()
  const start=perWeekStart(perIndex(perDate)),from=Math.max(lo,start),until=Math.min(start+6,hi)
  const range=perDisplay(from)+' – '+perDisplay(until)
  const selected=perIndex(today)>=from&&perIndex(today)<=until
  if(!list.length){
    const examples=[['BookOpen','Читать 20 минут','заканчиваю ужин'],['Dumbbell','Выйти на прогулку','делаю перерыв на обед'],['Languages','Учить 5 новых слов','завариваю утренний кофе']]
    return `<div class="perStarter"><section class="hero perBanner"><div><div class="perEyebrow">${ico('Repeat',17)}Маленькие шаги</div><h2>С чего начнём?</h2>
      <button class="textLink" data-act="perHabitNew">Создать привычку ${ico('ArrowRight',17)}</button></div></section>
      <div class="subhead section"><h2>Идеи для старта</h2></div><div class="perWins">${examples.map(([icon,name,when],i)=>`<button class="card perExample" data-act="perHabitNew" data-name="${name}" data-when="${when}">${perSymbol(icon,perTones[i])}<strong>${name}</strong><small>Когда ${when}</small><span class="textLink">${ico('Plus',16)}Настроить</span></button>`).join('')}</div>
      <p class="perCaption">Выберите дни недели и отмечайте выполненное в календаре. Привычку можно связать с целью, чтобы за каждую отметку прибавлять результат.</p></div>`
  }
  const metrics=list.map(a=>perMetric(a,week?from:lo,week?until:hi)),plan=sum(metrics.map(m=>m.plan)),count=sum(metrics.map(m=>m.count)),completed=sum(metrics.map(m=>m.completed))
  return `<div class="perHabits">
    <div class="subhead perHabitTop">
      <div class="perSegments">${[['week','Неделя'],['year','Год']].map(([key,title])=>`<button data-act="perView" data-id="${key}" aria-pressed="${perView===key}">${title}</button>`).join('')}</div>
      ${week?`<div class="perWeekSelector">
        <button class="iconBtn" data-act="perMove" data-id="-1" aria-label="Предыдущая неделя" ${from===lo?'disabled':''}>${ico('ChevronLeft')}</button>
        <label>${range}<input type="date" id="perGo" value="${perDate}" min="${perDay(lo)}" max="${perDay(hi)}" aria-label="Выбрать день">${ico('CalendarDays',16)}</label>
        <button class="iconBtn" data-act="perMove" data-id="1" aria-label="Следующая неделя" ${until===hi?'disabled':''}>${ico('ChevronRight')}</button>
        ${today.startsWith(String(db.year))&&!selected?'<button class="textLink" data-act="perToday">Сегодня</button>':''}
      </div>`:''}
    </div>
    <div class="perOverview card">
      ${perSymbol('CalendarCheck',perTones[0])}<div><strong>${count} ${plural(count,['отметка','отметки','отметок'])} ${week?'за неделю':'за год'}</strong>
      <small>${plan?`По расписанию выполнено ${completed} из ${plan}`:'Нет запланированных повторений'}</small></div>
      ${plan?`<div class="perProgress">${bar(Math.round(100*completed/plan))}<b>${Math.round(100*completed/plan)}%</b></div>`:''}
    </div>
    ${week?`<div class="card perWeekCard">
      <div class="perWeekGrid perHead"><strong>Привычки</strong>${perDayNames.map((d,i)=>`<span class="${perDay(start+i)===today?'perDateNow':''}">${d}<b>${start+i<lo||start+i>hi?'—':new Date((start+i)*86400000).getUTCDate()}</b></span>`).join('')}<span>План</span></div>
      ${list.map(a=>perWeekRow(a,lo,hi,start,today)).join('')}</div>`:
      list.map(a=>perYearRow(a,lo,hi,today)).join('')}
    <div class="perLegend">${[['marked','Сделано'],['onPlan','По расписанию'],['','Вне расписания']].map(([cls,t])=>`<span><i class="perMark ${cls}"></i>${t}</span>`).join('')}</div>
    <p class="perCaption">Нажмите на день, чтобы добавить или снять отметку. Дни вне расписания учитываются отдельно от плана.</p>
  </div>`
}
function perHabitForm(a,button){
  perEnsureYear()
  const wk=a?.days||[0,1,2,3,4,5,6],first=db.year+'-01-01',last=db.year+'-12-31'
  const start=a?.start||perDate||first
  dialog(a?'Изменить привычку':'Новая привычка',`<div class="fields">
    <label>Действие<input name="name" autofocus required maxlength="110" placeholder="Например, читать 20 минут" value="${h(a?.name||button?.dataset.name)}"></label>
    <label>Когда я это делаю?<input name="when" maxlength="160" placeholder="Например, заканчиваю ужин" value="${h(a?.when||button?.dataset.when)}"></label>
    <fieldset><legend>Дни недели</legend><div class="perDays">${perDayNames.map((day,i)=>`<label><input type="checkbox" name="days" value="${i}" ${wk.includes(i)?'checked':''}><span>${day}</span></label>`).join('')}</div></fieldset>
    <div class="columns"><label>Начало<input type="date" name="start" min="${first}" max="${last}" value="${start}" required></label>
    <label>Окончание<input type="date" name="end" min="${first}" max="${last}" value="${a?.end||last}" required></label></div>
    <label>Связанная цель<select name="goal">${perGoalOptions(a?.goal)}</select></label>
    <div id="perGain" hidden><label><span id="perUnit"></span>${inputN('amount',a?.amount||'')}</label><small class="muted">Укажите 0, чтобы отмечать привычку без изменения цели. Новый размер учитывается только для будущих отметок.</small></div>
  </div>
  ${a?`<button type="button" class="textLink negative demoLink" data-act="perHabitRemove" data-id="${h(a.id)}">${ico('Trash2',16)}Удалить привычку</button>`:''}
  ${footer(a?'Сохранить':'Добавить привычку')}`,fd=>{
    const goal=fd.get('goal'),name=fd.get('name').trim(),when=fd.get('when').trim()
    const amount=goal?parseNum(fd.get('amount')):0,days=fd.getAll('days').map(Number)
    const start=fd.get('start'),end=fd.get('end')
    if(!name)return message('Укажите действие.')
    if(!days.length)return message('Выберите хотя бы один день недели.')
    if(start>end||start<first||end>last)return message('Выберите период в пределах текущего плана.')
    if(!Number.isFinite(amount)||amount<0||amount>1e10)return message('Укажите неотрицательное число до 10 миллиардов.')
    const next={name,when,goal,amount,days,start,end}
    if(a)Object.assign(a,next)
    else (perState().habits??=[]).push({...next,id:uid(),marks:[]})
    if(perDate<start||perDate>end)perDate=start
    updated(a?'Привычка обновлена':'Привычка добавлена')
  })
  const select=$('[name=goal]',modal)
  function refresh(){
    const goal=findGoal(select.value)
    $('#perGain',modal).hidden=!goal
    if(goal)$('#perUnit',modal).textContent='К результату за одну отметку, '+goal.unit
  }
  select.onchange=()=>{$('[name=amount]',modal).value='';refresh()}
  refresh()
}
function perTick(id,button){
  const a=perHabits().find(x=>x.id===id),date=button.dataset.date
  if(!a||!date?.startsWith(db.year+'-'))return
  const idx=a.marks.findIndex(m=>m.date===date)
  if(idx===-1){
    const goal=findGoal(a.goal)
    const amount=goal&&a.amount?planAdd(goal,date,a.amount,a.name+' · '+perDisplay(perIndex(date))):0
    a.marks.push({date,goal:amount?a.goal:'',amount})
  }else{
    const old=a.marks[idx],goal=findGoal(old.goal)
    if(goal&&old.amount)planAdd(goal,date,-old.amount,'Отмена отметки · '+a.name+' · '+perDisplay(perIndex(date)))
    a.marks.splice(idx,1)
  }
  perDate=date
  const pos=$$('.perYearScroll').map(el=>el.scrollLeft)
  save();render()
  $$('.perYearScroll').forEach((el,i)=>el.scrollLeft=pos[i]||0)
  const target=$('[data-act=perTick][data-id="'+id+'"][data-date="'+date+'"]')
  if(target)target.focus({preventScroll:true})
}
function perHabitRemove(id){
  const a=perHabits().find(x=>x.id===id)
  if(!a)return
  confirmAction('Удалить привычку?',`«${a.name}» и её отметки исчезнут из календаря. Внесённые в цели результаты сохранятся.`,'Удалить',()=>{
    perState().habits=perHabits().filter(x=>x.id!==id)
    updated('Привычка удалена')
  })
}

function perWheelGraphic(b){
  const shown=b.scores[perAt],base=b.scores[perFrom]
  const point=(i,r)=>{
    const a=i*Math.PI/4
    return [260+r*Math.sin(a),211-r*Math.cos(a)].map(v=>Math.round(v*10)/10)
  }
  const pos=(i,r)=>point(i,r).join(',')
  const roundPts=r=>shown.map((_,i)=>pos(i,r)).join(' ')
  const paint=(list,color,dashed=false)=>{
    if(!list||!list.some(Boolean))return ''
    const filled=list.every(Boolean)
    const lines=list.map((n,i)=>{
      if(!n)return ''
      const j=(i+1)%8
      return list[j]?`M${pos(i,n*15)} L${pos(j,list[j]*15)}`:`M260 211 L${pos(i,n*15)}`
    }).join(' ')
    const dots=list.map((n,i)=>n?`<circle cx="${point(i,n*15)[0]}" cy="${point(i,n*15)[1]}" r="${dashed?3.5:5}" fill="${color}" stroke="var(--paper)" stroke-width="2"/>`:'').join('')
    return `<g pointer-events="none">${filled?`<polygon points="${list.map((n,i)=>pos(i,n*15)).join(' ')}" fill="${color}" fill-opacity="${dashed ? 0.08 : 0.18}"/>`:''}
      <path d="${lines}" fill="none" stroke="${color}" stroke-width="${dashed?2:2.8}" stroke-dasharray="${dashed?'5 5':'none'}" stroke-linecap="round"/>${dots}</g>`
  }
  const axes=b.names.map((name,i)=>{
    const x=[260,394,462,394,260,126,58,126][i]
    const y=[23,72,211,353,401,353,211,72][i]
    const short=name.length>13?name.slice(0,12)+'…':name
    return `<g class="perAxis" data-act="perAxis" data-id="${i}" role="button" aria-label="Оценить ${h(name)}"><title>${h(name)}</title>
      <circle cx="${x}" cy="${y-15}" r="4" fill="${perTones[i]}"/>
      <text x="${x}" y="${y+4}" text-anchor="middle" fill="var(--ink)" font-size="14" font-weight="680">${h(short)}</text>
      <text x="${x}" y="${y+23}" text-anchor="middle" fill="var(--sub)" font-size="14" font-weight="730">${shown[i]??'—'}</text></g>`
  }).join('')
  const choices=b.names.map((name,i)=>Array.from({length:10},(_,k)=>{
    // Follow the octagon corners so that a click on a grid line gives its exact score.
    const a=k?k*15+7.5:0,z=k*15+22.5,mid=Math.cos(Math.PI/8)
    const path=[pos(i,a),pos(i-.5,a*mid),pos(i-.5,z*mid),pos(i,z),pos(i+.5,z*mid),pos(i+.5,a*mid)].join('L')
    return `<path data-act="perScore" data-id="${i}" data-score="${k+1}" class="perSector" d="M${path}Z"><title>${h(name)} · ${k+1}/10</title></path>`
  }).join('')).join('')
  const guides=b.names.map((_,i)=>`<path d="M260 211 L${pos(i,150)}" stroke="var(--per-grid)"/>`).join('')
  const edge=150*Math.cos(Math.PI/8)
  return `<svg class="perWheel" viewBox="0 0 520 433" role="group" aria-label="Оценки по восьми сферам">
    ${b.names.map((_,i)=>`<polygon points="260,211 ${pos(i-.5,edge)} ${pos(i,150)} ${pos(i+.5,edge)}" fill="${perTones[i]}" opacity="0.09"/>`).join('')}
    ${Array.from({length:10},(_,i)=>`<polygon points="${roundPts(15*(i+1))}" fill="none" stroke="var(--per-grid)" stroke-width="${i===9?1.8:1}" opacity="${i%2?1:.6}"/>`).join('')}
    ${guides}${paint(base,'#da9a45',true)}${paint(shown,'var(--fill)')}${choices}${axes}
  </svg>`
}
function perComparison(values){
  const valid=values.filter(Boolean)
  const avg=valid.length?num(Math.round(sum(valid)*10/valid.length)/10):'—'
  return `<span><b>${avg}</b> из 10</span><small>Оценено ${valid.length} из 8</small>`
}
function perScoreRows(b,period){
  const row=b.scores[period],before=b.scores[perFrom]
  return b.names.map((name,i)=>{
    const delta=before?.[i]&&row[i]?row[i]-before[i]:null
    return `<div class="perScoreRow" style="--per-color:${perTones[i]}">
      <div class="topline"><b>${chip(perTones[i])}${h(name)}</b>
        ${delta===null?'':`<small class="${delta>0?'perPositive':delta<0?'negative':'muted'}">${delta?((delta>0?'+':'')+delta):'без изменений'}</small>`}
      </div>
      <div class="perDots">${Array.from({length:10},(_,k)=>`<button data-act="perScore" data-id="${i}" data-score="${k+1}" aria-pressed="${row[i]===k+1}" aria-label="${h(name)} — ${k+1} из 10" class="${row[i]>k?'perFull':''}">${k+1}</button>`).join('')}
        <button data-act="perScore" data-id="${i}" data-score="0" aria-label="Убрать оценку «${h(name)}»" title="Убрать оценку" ${row[i]?'':'disabled'}>${ico('X',13)}</button></div></div>`
  }).join('')
}
function perSelect(id,title,value,allowSkip){
  return `<label>${title}<select id="${id}" aria-label="${title}">
    ${allowSkip?`<option value="-1" ${value<0?'selected':''}>Без сравнения</option>`:''}
    ${perPeriods.map((label,i)=>`<option value="${i}" ${value===i?'selected':''} ${allowSkip&&i===perAt?'disabled':''}>${label}</option>`).join('')}
  </select></label>`
}
function balancePage(){
  perEnsureYear()
  const b=perWheel(yr())
  const values=b.scores[perAt],base=b.scores[perFrom]
  return `<div class="perBalance">
    <div class="perControls">${perSelect('perAt','Оценки за период',perAt,false)}${perSelect('perFrom','Сравнить с периодом',perFrom,true)}
      <button class="textLink" data-act="perRename">${ico('Pencil',15)}Изменить сферы</button></div>
    <div class="perCompare">
      <div class="card perMainWheel"><div class="topline"><h3>Средняя оценка</h3><div class="perMean">${perComparison(values)}</div></div>
        ${perWheelGraphic(b)}
        <div class="perLegend"><span><i class="perSample"></i>${perPeriods[perAt]}</span>
        ${base?`<span><i class="perSample prev"></i>${perPeriods[perFrom]}${base.some(Boolean)?'':' · нет оценок'}</span>`:''}</div>
        <p class="perCaption">Нажмите на сектор колеса или выберите число рядом со сферой. 1 — совсем не доволен, 10 — полностью доволен.</p>
      </div>
      <div class="card perScores">${perScoreRows(b,perAt)}</div>
    </div>
    <div class="section"><div class="subhead"><h2>Динамика за год</h2></div>
      <div class="card perTimeline"><table><thead><tr><th>Сфера</th>${perPeriods.map((period,j)=>`<th><button data-act="perShow" data-id="${j}" aria-pressed="${perAt===j}">${period}</button></th>`).join('')}</tr></thead>
      <tbody>${b.names.map((name,i)=>`<tr><th>${chip(perTones[i])}${h(name)}</th>${b.scores.map((row,j)=>`<td><button data-act="perShow" data-id="${j}" title="${h(name)} · ${perPeriods[j]}" style="--per-color:${perTones[i]};--per-alpha:${(row[i]||0)*3}%">${row[i]??'—'}</button></td>`).join('')}</tr>`).join('')}</tbody></table></div>
    </div>
  </div>`
}
function perRates(i){
  perEnsureYear()
  const b=perWheel(yr()),row=b.scores[perAt]
  dialog(perPeriods[perAt]+' · '+db.year,`<fieldset><legend>Насколько вы довольны каждой сферой?</legend><div class="perBulk">${b.names.map((n,j)=>`<label>${h(n)}<select name="rate${j}" ${String(j)===i?'autofocus':''}><option value="">Не оценено</option>${Array.from({length:10},(_,k)=>`<option value="${k+1}" ${row[j]===k+1?'selected':''}>${k+1} из 10</option>`).join('')}</select></label>`).join('')}</div></fieldset>${footer()}`,fd=>{
    b.scores[perAt]=b.names.map((_,j)=>Number(fd.get('rate'+j))||null)
    perState().balance=b
    updated('Оценки сохранены')
  })
}
function perRename(){
  const b=perWheel(yr())
  dialog('Сферы баланса',`<p class="muted">Названия изменятся во всех периодах ${db.year} года. Выставленные оценки сохранятся.</p><div class="perBulk">${b.names.map((name,i)=>`<label>${i+1}-я сфера<input name="name${i}" maxlength="24" required value="${h(name)}"></label>`).join('')}</div>${footer()}`,fd=>{
    const names=b.names.map((_,i)=>fd.get('name'+i).trim())
    if(names.some(n=>!n)||new Set(names.map(n=>n.toLowerCase())).size!==8)return message('Укажите восемь разных названий.')
    b.names=names;perState().balance=b;updated('Сферы обновлены')
  })
}
function perShow(value){
  const idx=Number(value)
  if(idx===perFrom)perFrom=perAt
  perAt=idx
  render()
}
Object.assign(actions,{
  perStrategy,
  perView:id=>{perView=id;render()},
  perMove:id=>{
    const [lo,hi]=perBounds()
    perDate=perDay(Math.min(hi,Math.max(lo,perWeekStart(perIndex(perDate))+7*Number(id))))
    render()
  },
  perToday:()=>{perDate=perToday();render()},
  perHabitNew:(_,b)=>perHabitForm(null,b),
  perHabitEdit:id=>perHabitForm(perHabits().find(a=>a.id===id)),
  perHabitRemove,perTick,perRates,perRename,perShow,
  perAxis:id=>perRates(id),
  perScore:(id,button)=>{
    const b=perWheel(yr()),score=Number(button.dataset.score)||null
    if(b.scores[perAt][+id]===score)return
    b.scores[perAt][+id]=score
    perState().balance=b
    const focused=button===document.activeElement
    save();render()
    if(focused)document.querySelector('.perDots [data-act="perScore"][data-id="'+id+'"][data-score="'+(score||0)+'"]')?.focus({preventScroll:true})
  }
})
document.addEventListener('change',e=>{
  const field=e.target
  if(field.id==='perAt')perShow(field.value)
  else if(field.id==='perFrom'){perFrom=Number(field.value);render()}
  else if(field.id==='perGo'&&field.value&&field.value.startsWith(db.year+'-')&&field.validity.valid){
    perDate=field.value;render()
  }
})

let resultView='summary'
const resultSections=[['summary','Сводка'],['pace','План и факт'],['annual','Итоги года'],['compare','По годам']]
function resultsPage(){
  const pages={summary:originalResults,pace:pacePage,annual:annualPage,compare:comparePage}
  return `<div class="viewTabs resultTabs">${resultSections.map(([k,t])=>`<button data-act="resultView" data-id="${k}" aria-pressed="${resultView===k}" class="${resultView===k?'active':''}">${t}</button>`).join('')}</div>${pages[resultView]()}`
}
const rDay=(y,m,d)=>Date.UTC(y,m,d)/86400000
const rFormat=(n,d=2)=>n.toLocaleString('ru-RU',{maximumFractionDigits:d,useGrouping:'always'})
function paceQuantity(g,n){
  const displayed=n>0&&n<0.01?round(n):Math.round(n*100)/100
  return quantity(g,displayed)
}
function paceInfo(g,now=new Date()){
  const months=planMonths(g),target=sum(months),actual=sum(g.actual)
  const day=rDay(now.getFullYear(),now.getMonth(),now.getDate())
  const first=months.findIndex(n=>n>0),last=months.reduce((k,n,i)=>n>0?i:k,first)
  const from=rDay(db.year,first,1),finish=rDay(db.year,last+1,1)-1
  let due=0,passed=0,left=0
  months.forEach((v,m)=>{
    if(v<=0)return
    const a=rDay(db.year,m,1),days=rDay(db.year,m+1,1)-a,elapsed=Math.max(0,Math.min(days,day-a+1))
    due+=v*elapsed/days
    passed+=elapsed;left+=days-elapsed
  })
  due=round(due)
  const missing=Math.max(0,round(target-actual)),complete=missing<=0
  const required=left===0?null:missing*7/left
  const estimate=!passed?null:actual+(actual/passed)*left
  const status=complete?'done':finish<=day?'late':day<from?'future':actual>=due?'good':due-actual<=due*.1?'near':'risk'
  const label={done:'Достигнута',late:'Срок прошёл',future:'Впереди',good:actual>due?'С опережением':'По плану',near:'Чуть позади',risk:'Под угрозой'}[status]
  const end=new Date(db.year,last+1,0).toLocaleDateString('ru-RU',{day:'numeric',month:'long'})
  const start=new Date(db.year,first,1).toLocaleDateString('ru-RU',{day:'numeric',month:'long'})
  const unitRate=n=>paceQuantity(g,n)
  const pace=complete?'Выполнено':day<from?'С '+start:!left?'Осталось '+unitRate(missing):left<7?unitRate(missing)+' за '+left+' '+plural(left,['день','дня','дней']):unitRate(required)+'/нед.'
  let date=''
  if(complete)date='Цель уже достигнута'
  else if(!left)date='Период завершён'
  else if(!passed)date='План начнётся '+start
  else if(!actual)date='Пока нет результата'
  else {
    let todo=Math.ceil(missing*passed/actual)
    for(let i=0;i<12;i++){
      if(!months[i])continue
      const begin=Math.max(rDay(db.year,i,1),day+1),n=Math.max(0,rDay(db.year,i+1,1)-begin)
      if(todo<=n){date=new Date((begin+todo-1)*86400000).toLocaleDateString('ru-RU',{day:'numeric',month:'long',timeZone:'UTC'});break}
      todo-=n
    }
    if(!date)date='Позже планового срока'
  }
  return {target,actual,due,required,missing,estimate,status,label,end,start,pace,date,left,passed}
}
function pacePage(){
  const y=yr(), data=y.goals.map(g=>[g,paceInfo(g)])
  if(!data.length)return noGoals(false)
  const ok=data.filter(([,a])=>['good','done'].includes(a.status)).length,atRisk=data.filter(([,a])=>['risk','near','late'].includes(a.status)).length
  const stamp=new Date().toLocaleDateString('ru-RU',{day:'numeric',month:'long',year:'numeric'})
  return `<div class="subhead"><h2>Темп на ${stamp.replace(' г.','')}</h2><button class="textLink" data-act="paceHelp">${ico('CircleHelp',17)}Как считаем</button></div>
  <div class="paceBanner"><b>По плану или быстрее · ${ok}</b><span>Требуют внимания · ${atRisk}</span><span>Ещё не начались · ${data.length-ok-atRisk}</span></div>
  <div class="card paceTable"><div class="paceRow paceHead"><span>Цель</span><span>План к дате</span><span>Факт</span><span>Нужный темп</span><span>Статус</span></div>
  ${data.map(([g,p])=>`<button class="paceRow" data-act="paceDetail" data-id="${g.id}"><span class="rowLabel">${box(area(g.area))}<b>${h(g.title)}</b></span><span>${h(paceQuantity(g,p.due))}</span><b>${num(p.actual)} ${h(unit(g,p.actual))}</b><span>${h(p.pace)}</span><span class="paceTag ${p.status}">${p.label}</span></button>`).join('')}</div>
  <p class="explain">Выберите цель, чтобы увидеть прогноз и сравнить результаты с помесячным планом. Прогноз меняется при каждом новом результате.</p>`
}
function paceDetail(g){
  const p=paceInfo(g),a=planMonths(g),b=planMonths(g,true)
  const leg=[['План к дате',paceQuantity(g,p.due)],['Сделано',num(p.actual)+' '+unit(g,p.actual)],['Нужный темп',p.pace],['Прогноз к сроку',p.estimate==null?'Пока нет данных':paceQuantity(g,p.estimate)]]
  const cap=Math.max(...a,...b,1)
  dialog('Прогноз и темп',goalSummary(g)+`
  <div class="paceFacts">${leg.map(([title,value])=>`<div><small>${title}</small><b>${h(value)}</b></div>`).join('')}</div>
  <div class="topline"><b>Когда достигнем цели</b><span class="paceTag ${p.status}">${p.date}</span></div>
  <p class="muted">План до ${p.end} — ${num(p.target)} ${h(unit(g,p.target))}. Прогноз основан на среднем темпе за прошедшие дни плановых месяцев.</p>
  <div class="rLegend">${chip('#b4c7bd')} План ${chip('#409878')} Факт</div>
  <div class="paceGraph">${a.map((v,i)=>`<div title="${planNames[i]} · план ${num(v)}, факт ${num(b[i])}"><div><i style="height:${100*v/cap}%"></i><i style="height:${100*b[i]/cap}%"></i></div><small>${planNames[i].slice(0,3)}</small></div>`).join('')}</div>
  <div class="actions"><button type="button" class="outline" data-act="planGoal" data-id="${g.id}">По месяцам</button><button type="button" class="primary" data-act="record" data-id="${g.id}">Внести результат</button></div>` )
}
const rUnits={wins:'Главные достижения',lessons:'Уроки года',next:'Что взять в следующий год'}
function rData(y=yr()){return y.report||{wins:'',lessons:'',next:'',carry:[]}}
function rEdit(){
  const r=rData()
  dialog('Итоги '+db.year+' года',`<div class="fields">${Object.entries(rUnits).map(([id,t])=>`<label>${t}<textarea name="${id}" rows="3" maxlength="4000" placeholder="${{wins:'Чем особенно гордитесь?',lessons:'Что сработало и что хочется изменить?',next:'Что важно не потерять?'}[id]}">${h(r[id])}</textarea></label>`).join('')}</div>`+footer(),fd=>{
    for(const k of Object.keys(rUnits))r[k]=fd.get(k).trim()
    yr().report=r;updated('Итоги сохранены')
  })
}
function carried(g){
  const next=db.years[db.year+1]
  return rData().carry.some(c=>g.id===c.orig&&next?.goals.some(d=>d.id===c.id))
}
function carryForm(){
  const options=yr().goals.filter(g=>percent(g)<100&&!carried(g)),to=db.year+1
  if(!options.length||to>2200)return
  dialog('Перенос на '+to+' год',`<p class="muted">Выберите незавершённые цели. Результаты ${db.year} года останутся в истории.</p>
    <div class="carryList">${options.map(g=>`<label><input type="checkbox" name="goals" value="${g.id}"><span>${h(g.title)}<small>Осталось ${h(quantity(g,round(sum(g.plan)-sum(g.actual))))}</small></span></label>`).join('')}</div>
    <label>План на новый год<select name="mode"><option value="left">Оставшийся объём</option><option value="full">Повторить исходный план</option></select></label>${footer('Перенести')}`,fd=>{
    const ids=fd.getAll('goals')
    if(!ids.length)return message('Выберите хотя бы одну цель.')
    const next=db.years[to]??=blank(),r=rData()
    for(const g of options.filter(g=>ids.includes(g.id))){
      const id=uid()
      next.goals.push({...g,id,actual:[0,0,0,0],plan:fd.get('mode')==='left'?distribute(round(sum(g.plan)-sum(g.actual))):[...g.plan],demo:false})
      r.carry.push({orig:g.id,id})
    }
    yr().report=r;updated('Добавлено в план на '+to+' год · '+ids.length)
  })
}
function rPieces(y){
  const summary=personalSummary(y),r=rData(y),groups=[]
  const block=(title,lines)=>{if(lines.length)groups.push({title,lines})}
  const line=(title,value='',note='',pct)=>({title,value,note,pct})
  const done=y.goals.filter(g=>percent(g)===100),open=y.goals.filter(g=>percent(g)<100)
  const goalLine=g=>line(g.title,num(sum(g.actual))+' / '+num(sum(g.plan))+' '+unit(g,sum(g.plan))+'  ·  '+percent(g)+'%', area(g.area).name,percent(g))
  block('Главное за год',[
    ...(summary.theme?[line('Тема года','',summary.theme)]:[]),
    ...(summary.wins.length?[line('Главные результаты в плане','',summary.wins.join('\n'))]:[]),
    ...(r.wins?[line('Мои достижения','',r.wins)]:[]),
    line('Достигнуто целей',done.length+' из '+y.goals.length),
    line('Завершено задач кварталов',y.tasks.filter(t=>t.done).length+' из '+y.tasks.length),
    ...(y.planning?.steps?.length?[line('Выполнено шагов',y.planning.steps.filter(t=>t.done).length+' из '+y.planning.steps.length)]:[])
  ])
  block('Результаты по кварталам',quarters.map((name,i)=>{
    const s=stats(quarterGoals(y,i),i)
    return line(qName(i)+' · '+name.toLowerCase(),s.all?s.done+' из '+s.all+'  ·  '+s.pct+'%':'Нет плана',[y.focus[i],y.review[i]].filter(Boolean).join('\n'),s.all?s.pct:undefined)
  }))
  block('Достигнутые цели',done.map(goalLine))
  block('Незавершённые цели',open.map(goalLine))
  block('Баланс · начало и конец года',summary.balance.filter(b=>b.start!=null||b.end!=null).map(b=>line(b.name,(b.start??'—')+' → '+(b.end??'—'),'',b.end==null?undefined:b.end*10)))
  block('Привычки',summary.habits.map(a=>line(a.name,a.count+' '+plural(a.count,['отметка','отметки','отметок']))))
  block('Выводы и планы',[[y.review[4],'Итоги года'],[r.lessons,'Главные уроки'],[r.next,'В следующем году']].filter(v=>v[0]).map(([t,name])=>line(name,'',t)))
  block('Цели, перенесённые на '+(db.year+1)+' год',y.goals.filter(carried).map(g=>line(g.title)))
  return groups
}
function annualPage(){
  const y=yr(),s=stats(y.goals)
  const hasCarry=db.year<2200&&y.goals.some(g=>percent(g)<100&&!carried(g))
  const carriedAny=y.goals.some(carried)
  return `<div class="rBanner card"><div><h2>Итоги ${db.year} года</h2><p>Достигнуто целей — ${s.done} из ${s.all}. Весь отчёт можно сохранить в PDF.</p></div><button class="outline" data-act="rEdit">${ico('PencilLine',16)}Добавить выводы</button></div>
  <div class="rCols">${rPieces(y).map(sec=>`<section class="card sheet"><h3>${h(sec.title)}</h3>${sec.lines.map(row=>`<div class="rLine"><div><b>${h(row.title)}</b><span>${h(row.value)}</span></div>${row.pct!=null?bar(row.pct):''}${row.note?`<p>${h(row.note)}</p>`:''}</div>`).join('')}</section>`).join('')}</div>
  ${hasCarry||carriedAny?`<div class="card rNext"><div><h3>План на ${db.year+1} год</h3><p>История и результаты этого года сохранятся.</p></div>${hasCarry?`<button class="primary" data-act="carry">Перенести цели ${ico('ArrowRight',17)}</button>`:''}${carriedAny?'<button class="outline" data-act="goNext">Открыть план</button>':''}</div>`:''}`
}
async function annualPDF(){
  if(!db||loadingFailed)return
  const y=yr(),s=stats(y.goals)
  const model={year:db.year,date:new Date().toLocaleDateString('ru-RU'),pct:s.pct,status:'Достигнуто целей — '+s.done+' из '+s.all,sections:rPieces(y)}
  try{if(await call('pdf',JSON.stringify(model)))toast('Годовой отчёт сохранён')}
  catch(err){toast(readableError(err))}
}
window.exportYear=annualPDF
function comparePage(){
  const years=Object.keys(db.years).filter(key=>+key===db.year||JSON.stringify(db.years[key])!==JSON.stringify(blank())&&(db.years[key].goals.length||db.years[key].tasks.length||db.years[key].focus.some(Boolean)||db.years[key].review.some(Boolean)||db.years[key].planning||db.years[key].personal||db.years[key].report)).map(Number).sort((a,b)=>a-b)
  const rows=years.map(v=>{
    const y=db.years[v],s=stats(y.goals),summary=personalSummary(y)
    const scores=summary.balance.map(b=>b.end).filter(Boolean)
    return {v,y,s,score:scores.length?rFormat(sum(scores)/scores.length,1)+'/10':'—',habits:summary.habits.reduce((n,a)=>n+a.count,0)}
  })
  const trends=db.areas.map(a=>({a,series:rows.map(r=>stats(r.y.goals.filter(g=>g.area===a.id)))})).filter(l=>l.series.some(s=>s.all))
  return `<div class="subhead"><h2>Динамика за годы</h2></div>
    <div class="card compareWrap"><div class="cmpRow paceHead"><span>Год</span><span>Прогресс</span><span>Цели</span><span>Задачи</span><span>Привычки</span><span>Баланс</span></div>
    ${rows.map(({v,s,y,score,habits})=>`<button data-act="cmpOpen" data-id="${v}" class="cmpRow ${v===db.year?'here':''}"><b>${v}</b><span class="gprog">${bar(s.pct)}<b>${s.all?s.pct+'%':'—'}</b></span><span>${s.done} из ${s.all}</span><span>${y.tasks.filter(t=>t.done).length} из ${y.tasks.length}</span><span>${habits}</span><span>${score}</span></button>`).join('')}</div>
    <p class="explain">Привычки считаются по числу отметок, баланс — по среднему баллу за четвёртый квартал. Выберите год, чтобы открыть его отчёт.</p>
    ${rows.length===1?'<div class="card cmpHint">Здесь появится сравнение, когда вы добавите план за другой год.</div>':''}
    ${trends.length?`<section class="section"><div class="subhead"><h2>По сферам жизни</h2></div><div class="rCols">${trends.map(({a,series})=>`<div class="card sheet"><h3>${chip(a.color)} ${h(a.name)}</h3>${series.map((s,i)=>`<div class="cmpBar"><b>${years[i]}</b>${bar(s.pct,a.color)}<b>${s.all?s.pct+'%':'—'}</b></div>`).join('')}</div>`).join('')}</div></section>`:''}`
}
Object.assign(actions,{
  openPace:()=>{navigate('results');resultView='pace';render()},
  resultView:k=>{resultView=k;render();window.scrollTo(0,0)},
  paceDetail:id=>paceDetail(findGoal(id)),
  paceHelp:()=>dialog('Как считаем темп',`<p class="muted">План к дате складывается из прошедших месяцев и доли текущего месяца по календарным дням. Факт — все внесённые результаты за выбранный год.</p>
    <p class="muted">Для прогноза умножаем средний результат за день на число оставшихся дней в месяцах с планом и прибавляем уже сделанное. Нужный темп показывает, сколько осталось делать в неделю до срока.</p>
    <p class="muted">Отставание до 10% от плана на сегодня отмечено жёлтым, более 10% — красным. Месяцы без плана не входят в расчёт темпа.</p>`),
  annualPDF,rEdit,carry:carryForm,goNext:()=>{changeYear(db.year+1);navigate('goals')},cmpOpen:id=>{changeYear(+id);resultView='annual';render()}
})

try {await loadPlan()}catch(err){failure(err);return}
q=suggestedQ()
planReset()
perReset()
render()
window.plannerReady=true
let lastDay=planToday()
window.refreshToday=()=>{
  if(lastDay===planToday()||modal.open||document.activeElement?.matches('input,textarea,select'))return
  location.reload()
}
}
initPlanner()
