const year=new Date().getFullYear()
const el=selector=>document.querySelector(selector)
const click=(act,root='',id='')=>{
  const target=el(root+' [data-act="'+act+'"]'+(id!==''?'[data-id="'+id+'"]':''))
  if(!target)throw new Error('No action '+act+' '+root+' '+document.body.innerText.slice(0,150))
  target.click()
}
const input=(name,value)=>{const f=el('dialog [name="'+name+'"]'); f.value=value;f.dispatchEvent(new Event('input',{bubbles:true}))}
const submit=()=>el('dialog button[type=submit]').click()
const check=(condition,label)=>{if(!condition)throw Error(label)}
const saved=async()=>{check(await window.flushPlanner(),el('#notice')?.innerText);check(el('aside .local').innerText.includes('Сохранено локально'),'disk status')}
if(phase==='create'){
  if (el('[data-act=removeDemo]')) {click('removeDemo');submit();await saved()}
  click('newGoal','header')
  input('title','Проверка из приложения');input('target','200');input('unit','км')
  submit();await saved()
  click('record');input('actual','25');input('note','Первый шаг');submit();await saved()
  check(el('.ring strong').textContent==='13%','progress')
  click('quarter','',0)
  click('focus');input('note','Личный приоритет');submit()
  el('#taskAdd input').value='Прогулка';el('#taskAdd button').click()
  el('[data-task]').click()
  click('qReview')
  click('review');input('note','Успех');submit();await saved()
  click('nav','aside','home');click('grid');await saved()
} else if(phase==='reopen'){
  check(el('.tile')?.innerText.includes('Проверка из приложения'),'goal or layout missing')
  check(el('.ring strong').textContent==='13%','progress missing')
  click('quarter','',0)
  check(el('[data-task]').checked&&el('.task').innerText.includes('Прогулка'),'task missing')
  check(el('.focus').innerText.includes('Личный приоритет'),'focus missing')
  click('qReview');check(el('.reflection').innerText.includes('Успех'),'review missing')
  check(el('.logList').innerText.includes('Первый шаг'),'history missing')
  click('settings','aside')
  check(el('#modal').innerText.includes('База SQLite'),'settings')
  click('previous','dialog')
  await new Promise(resolve=>setTimeout(resolve,150))
  check(el('#modalHeading').textContent.includes('Вернуть предыдущую'),'previous not loaded')
  submit();await saved()
  click('nav','aside','results')
  el('#reviewQ').value='0';el('#reviewQ').dispatchEvent(new Event('change',{bubbles:true}))
  check(!el('.reflection').innerText.includes('Успех'),'rollback')
} else if(phase==='saveAndQuit'){
  click('newGoal','header');input('title','В момент закрытия');submit()
} else if(phase==='quitCheck'){
  check(el('body').innerText.includes('В момент закрытия'),'fast quit failed')
}
const change=(query,v)=>{
 const node=el(query);node.value=v;node.dispatchEvent(new Event('change',{bubbles:true}))
}
const commit=async(label)=>{
 submit();await saved()
 check(!el('dialog').open,label+' '+el('dialog')?.innerText.slice(-205))
}
const nav=p=>click('nav','aside',p)
const readDB=async()=>JSON.parse(await window.webkit.messageHandlers.planner.postMessage({cmd:'load',text:''}))
const current=async()=>{const doc=await readDB();return doc.years[doc.year]}
if(phase==='steps'){
 nav('plan')
 if(el('[data-act=planAll]'))click('planAll')
 click('planGoal')
 for(const [field,values] of [['planP',[2,3,5]],['planA',[1,2,4]]]){
  const fields=document.querySelectorAll('[name='+field+']')
  values.forEach((v,i)=>{fields[i].value=v;fields[i].dispatchEvent(new Event('input',{bubbles:true}))})
 }
 await commit('month')
 const y=await current(),g=y.goals[0]
 check(g.plan[0]===10&&g.actual[0]===7,'month totals')
 click('planMode','','week');click('planNew')
 input('title','Тест шага');change('dialog [name=goal]',g.id);input('day',year+'-02-10');input('credit','3')
 await commit('step')
 click('planToggle');await saved()
 let scored=await current()
 check(scored.goals[0].actual[0]===10&&scored.logs[0].delta===3&&scored.planning.months[g.id].actual[1]===5,'step score')
 click('planToggle');await saved()
 scored=await current()
 check(scored.goals[0].actual[0]===7&&scored.logs[0].delta===-3&&scored.planning.months[g.id].actual[1]===2,'step undo')
 click('planReview');input('wins','Успех недели');input('next','Следующий шаг');await commit('review')
 click('planShift','','1')
 check(document.body.innerText.includes('Следующий шаг'),'schedule review')
}
if(phase==='personal'){
 const g=(await current()).goals[0]
 nav('strategy');click('perStrategy');input('theme','Год бега');input('win0','Первый марафон');input('goal0',g.id);input('changes','Тренироваться регулярно');input('decline','Спешка');input('vision','Марафон пройден');await commit('strategy')
 nav('habits');click('perHabitNew');input('name','Пробежать километр');input('when','заканчиваю завтрак');input('start',year+'-01-01');change('dialog [name=goal]',g.id);input('amount','1');await commit('habit')
 const total=async()=>(await current()).goals[0].actual.reduce((s,n)=>s+n,0)
 const base=await total()
 click('perTick');await saved();check(await total()===base+1,'habit score')
 click('perTick');await saved();check(await total()===base,'habit undo')
 click('perTick');await saved();click('perView','','year')
 nav('balance')
 for(const period of [0,4]){
   change('#perAt',period)
   click('perRates')
   ;[5,3,4,5,7,6,6,3].forEach((v,i)=>input('rate'+i,v+(period?2:0)))
   await commit('balance')
 }
 const result=(await current()).personal
 check(result.balance.scores[4][3]===7&&result.balance.scores[0][3]===5&&result.habits[0].marks.length&&result.strategy.theme==='Год бега','personal checks')
}
if(phase==='yearly'){
 nav('results');click('resultView','','pace');click('paceDetail');click('close','dialog');click('resultView','','annual')
 click('rEdit');input('lessons','Начинать с коротких пробежек.');input('wins','Пробежал дистанцию');input('next','Пробежать полумарафон');await commit('report')
 click('carry');el('dialog [name=goals]').click();await commit('carry')
 const doc=await readDB()
 const from=doc.years[year].goals[0],to=doc.years[year+1].goals[0]
 const sum=v=>v.reduce((s,n)=>s+n,0)
 check(sum(to.plan)===sum(from.plan)-sum(from.actual)&&!sum(to.actual),'carry math')
 click('resultView','','compare');check(el('.cmpRow')&&document.body.innerText.includes(String(year+1)),'comparison')
 click('cmpOpen','',String(year+1));await saved();check((await readDB()).year===year+1,'switch')
 click('resultView','','compare');click('cmpOpen','',String(year));await saved();await window.exportYear()
}
if(phase==='versions'){
 click('settings','aside');click('archives','dialog');await new Promise(r=>setTimeout(r,140))
 change('#archiveKind','daily');click('restoreID','dialog');await new Promise(r=>setTimeout(r,140))
 check(el('#modalHeading').textContent.includes('Восстановить'),'choose daily')
 await commit('restore snapshot')
 check(el('#toasts').textContent.includes('План восстановлен'),'restore submitted')
 check((await current()).personal.strategy.theme==='Год бега','archive data')
}

if(phase==='original'){
 click('settings','aside');click('archives','dialog');await new Promise(r=>setTimeout(r,140))
 change('#archiveKind','original');click('restoreID','dialog');await new Promise(r=>setTimeout(r,140))
 check(el('#modalHeading').textContent.includes('Восстановить'),'choose old version')
 await commit('restore snapshot')
 check((await current()).goals.length===8 && (await current()).logs.length>0 && !(await current()).personal,'seed check')
}
if(phase==='units'){
  click('newGoal','header')
  const picker=el('dialog select[name=unit]')
  check(picker.options[picker.selectedIndex].value==='%', 'default unit')
  const choices=Array.from(picker.options,o=>o.text)
  check(choices.includes('Часы')&&choices.includes('Штуки (шт.)'),'unit choices '+choices.join(', '))
  input('title','Посмотреть курс')
  input('target','21')
  change('dialog [name=unit]','часов')
  check(!el('#hourHint').hidden,'hour hint missing')
  await commit('hours')
  click('record')
  input('actual','1,5')
  await commit('time watched')
  click('detail')
  check(el('dialog .history').textContent.includes('1,5 часа'),'fractional hours')
  click('editGoal','dialog')
  check(el('dialog [name=unit]').value==='часов','edit hours')
  click('close','dialog')
  click('newGoal','header')
  input('title','Собрать комплект')
  change('dialog [name=unit]','шт.')
  input('target','12')
  await commit('pieces')
  click('newGoal','header')
  input('title','Работа над макетом')
  change('dialog [name=unit]','')
  input('customUnit','листов')
  await commit('custom unit')
}
if(phase==='unitsReopen'){
  const [custom,pieces,hours]=(await current()).goals
  check(custom.unit==='листов'&&pieces.unit==='шт.'&&hours.unit==='часов','stored units')
  check(hours.actual[0]===1.5&&document.body.innerText.includes('21 час')&&document.body.innerText.includes('12 шт.'),'unit display after launch')
  click('detail','',custom.id)
  click('editGoal','dialog')
  check(el('dialog [name=customUnit]').value==='листов'&&!el('dialog [name=customUnit]').disabled,'edit custom unit')
  change('dialog [name=unit]','часов')
  input('target','2,5')
  await commit('change custom to hours')
  check(document.body.innerText.includes('2,5 часа'),'edited unit')
  await window.exportYear()
}
if(phase.startsWith('screen')){
 const page=phase.split('-')[1]
 if(['light','dark'].includes(page)){click('settings','aside');click('theme','dialog',page);click('close','dialog')}
 else if(page==='hours'){
   click('newGoal','header')
   input('title','Посмотреть курс по фотографии')
   input('target','20')
   change('dialog [name=unit]','часов')
 }
 else if(['pace','annual','compare'].includes(page)){click('nav','aside','results');click('resultView','',page)}
 else if(['settings','archives'].includes(page)){click('settings','aside');if(page==='archives')click('archives','dialog')}
 else click('nav','aside',page)
 await saved()
 await new Promise(r=>setTimeout(r,240))
}
if(phase==='report')await window.exportYear()
return phase+' / '+document.title+' / '+el('aside .local').innerText
