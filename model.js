export const today = new Date(), thisYear = today.getFullYear(), thisQ = Math.floor(today.getMonth()/3)
export const quarters = ['Январь – март','Апрель – июнь','Июль – сентябрь','Октябрь – декабрь']
export const seasonColors = ['#76a8de','#67b58a','#f4bd51','#ea8967']
export const uid = () => 'id'+ Date.now().toString(36)+Math.random().toString(36).slice(2,10)
export const round = v=> Math.round(v*1000000)/1000000
export const sum = l=> round(l.reduce((n,x)=>n+x,0))
export const val = (l,q)=> q==null ? sum(l) : l[q]
export const percent = (g,q)=> {
  const target=val(g.plan,q), actual=val(g.actual,q)
  if(!target) return 0
  return actual>=target ? 100 : Math.min(99,Math.round(100*(actual / target)))
}
export const quarterGoals=(year,q)=>year.goals.filter(g=>g.plan[q]>0)
export function stats(goals,q) {
  const all=goals.length, done=goals.filter(g=>percent(g,q)===100).length
  const p=all?Math.round(100*goals.reduce((n,g)=>n+Math.min(1,val(g.actual,q)/val(g.plan,q)),0)/all):0
  return {all,done,pct:done<all?Math.min(p,99):p}
}
export const blank = ()=>({goals:[],tasks:[],logs:[],focus:['','','','',''],review:['','','','','']})
export const defaultAreas = [
  ['work','Карьера','#8970d6','BriefcaseBusiness'],
  ['health','Здоровье','#e57470','HeartPulse'],
  ['money','Финансы','#42a37c','Wallet'],
  ['study','Развитие','#618fdc','BookOpen'],
  ['personal','Личное','#e59243','Heart'],
  ['travel','Путешествия','#42a6b0','Plane']
].map(([id,name,color,icon])=>({id,name,color,icon}))
export function example() {
  const year=blank()
  const data=[
    ['Прочитать 24 книги','study','книг',[6,6,6,6],[6,5,4,3]],
    ['Пробежать 500 км','health','км',[100,150,150,100],[100,105,85,30]],
    ['Создать финансовую подушку','money','₽',[150000,150000,150000,150000],[150000,100000,70000,40000]],
    ['Запустить свой проект','work','%',[25,25,50,0],[25,25,50,0]],
    ['Посетить 5 новых городов','travel','городов',[1,1,2,1],[1,1,1,0]],
    ['Пройти курс по дизайну','study','%',[50,50,0,0],[50,50,0,0]],
    ['Провести 120 тренировок','health','занятий',[30,30,30,30],[25,20,14,5]],
    ['Разучить 10 песен на гитаре','personal','песен',[2,2,3,3],[1,1,1,0]]
  ]
  year.goals = data.map(([title,area,unit,plan,actual],i)=>({id:'goal'+i,title,area,unit,plan,actual,notes:'',demo:true}))
  year.goals.forEach((g,i)=>g.actual.forEach((delta,q)=>{
    if(delta>0)year.logs.push({id:uid(),goal:g.id,q,delta,note:'',at:new Date(thisYear,3*q+2,21-i,15).getTime()})
  }))
  year.logs.sort((a,b)=>b.at-a.at)
  year.tasks = [
    ['Составить список книг на год','Выбрать курс по дизайну','Записаться в беговой клуб'],
    ['Подготовить прототип проекта','Спланировать летнюю поездку','Выбрать маршрут для пробежек'],
    ['Собрать отзывы о проекте','Составить расписание тренировок','Съездить в новый город'],
    ['Обновить план накоплений','Подвести итоги чтения','Выбрать цели на следующий год']
  ].flatMap((t,q)=>t.map((title,i)=>({id:uid(),title,q,done:i<3-q||i===0,demo:true})))
  return {version:1,year:thisYear,areas:defaultAreas,years:{[thisYear]:year}}
}
