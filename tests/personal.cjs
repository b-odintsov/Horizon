const assert=require('node:assert/strict')
const api=require('./helper.cjs')('db,planMonths,planAdd,validatePlanning,yr,planReset,perToday,perDay,perIndex,perWeekday,perWeekStart,validatePersonal,perDetach,perState,perPlan,perWheel,personalSummary,perDayButton,perMetric,perTick,habitsPage,balancePage,strategyPage,perReset,actions')
const {db,planMonths,validatePlanning,yr,perDay,perIndex,perWeekday,perWeekStart,validatePersonal,perDetach,perState,perPlan,perWheel,personalSummary,perMetric,perTick,habitsPage,balancePage,strategyPage,perReset,actions}=api
let checks=0
for(const y of [1900,1920,1945,1957,1969,1970,1971,1999,2000,2023,2024,2026,2027,2028,2099,2100,2200]){
  db.year=y
  delete yr().personal
  perReset()
  assert.ok(strategyPage().includes('perBanner'))
  assert.ok(habitsPage().includes('perExample'))
  assert.ok(balancePage().includes('perWheel'))
  assert.equal(yr().personal,undefined)
  const start=y+'-01-01',end=y+'-12-31'
  const a={name:'Моя книга',days:[0,1,2,3,4,5,6],id:'habit1',amount:3,goal:'mygoal',start,end,when:'пью кофе',marks:[]}
  const goal={id:'mygoal',title:'Прочитать',unit:'книг',plan:[200,200,200,200],actual:[0,0,0,0],area:'study'}
  yr().goals.push(goal)
  const p=perState()
  p.habits=[a]
  p.strategy=perPlan(yr())
  p.strategy.wins[0]={goal:goal.id,title:goal.title}
  p.balance=perWheel(yr())
  p.balance.scores[0][0]=5
  p.balance.scores[4][0]=8
  const days=perIndex(end)-perIndex(start)+1
  assert.ok(validatePersonal(yr()))
  assert.equal(perMetric(a,perIndex(start),perIndex(end)).plan,days)
  for(let n=perIndex(start);n<=perIndex(end);n++){
    const date=perDay(n)
    assert.equal(perIndex(date),n)
    assert.equal(perWeekday(n),(new Date(date).getUTCDay()+6)%7)
    assert.equal(perWeekday(perWeekStart(n)),0)
    perTick(a.id,{dataset:{date}})
    checks++
  }
  assert.ok(validatePlanning(yr()))
  assert.ok(validatePersonal(yr()))
  assert.equal(perMetric(a,perIndex(start),perIndex(end)).pct,100)
  assert.equal(planMonths(goal,true)[1],3*(days-337))
  assert.equal(goal.actual.reduce((a,b)=>a+b),days*3)
  const summary=personalSummary(yr())
  assert.equal(summary.habits[0].count,days)
  assert.equal(summary.wins[0],goal.title)
  assert.equal(summary.balance[0].start,5)
  assert.equal(summary.balance[0].end,8)
  a.amount=5
  for(let n=perIndex(start);n<=perIndex(end);n++){
    perTick(a.id,{dataset:{date:perDay(n)}})
  }
  assert.deepEqual(goal.actual,[0,0,0,0])
  assert.equal(a.marks.length,0)
  assert.equal(perMetric(a,perIndex(start),perIndex(end)).pct,0)
  perTick(a.id,{dataset:{date:start}})
  perDetach(yr(),goal.id)
  assert.equal(a.amount,0)
  assert.equal(a.marks[0].amount,0)
  assert.equal(p.strategy.wins[0].goal,'')
  assert.ok(validatePersonal(yr()))
  actions.perView('year')
  const annual=habitsPage()
  assert.equal(annual.match(/data-act="perTick"/g).length,days)
  actions.perView('week')
  const weekly=habitsPage()
  assert.equal(weekly.match(/data-act="perTick"/g).length,7-perWeekday(perIndex(start)))
  a.name='<span class="attack">'
  assert.ok(!habitsPage().includes('<span class="attack">'))
}
const original=JSON.stringify(yr())
const wheel=balancePage()
const hitAreas=Array.from(wheel.matchAll(/data-id="(\d)" data-score="(\d+)" class="perSector" d="M([^Z]+)Z"/g),m=>({
  axis:Number(m[1]),score:Number(m[2]),points:m[3].split('L').map(p=>p.split(',').map(Number))
}))
assert.equal(hitAreas.length,80)
function inSector(x,y,points){
  let inside=false
  for(let i=0;i<points.length;i++){
    const [xa,ya]=points[i],[xb,yb]=points[(i+1)%points.length]
    if((ya>y)!==(yb>y)&&x<(xb-xa)*(y-ya)/(yb-ya)+xa)inside=!inside
  }
  return inside
}
for(const h of hitAreas){
  const angle=h.axis*Math.PI/4,x=260+15*h.score*Math.sin(angle),y=211-15*h.score*Math.cos(angle)
  assert.deepEqual(hitAreas.filter(t=>inSector(x,y,t.points)),[h])
  checks++
}
const sample={days:[0,2,4],start:'2024-01-03',end:'2024-01-13',marks:[{date:'2024-01-05'},{date:'2024-01-06'}]}
assert.deepEqual(perMetric(sample,perIndex('2024-01-01'),perIndex('2024-01-21')),{plan:5,completed:1,count:2,pct:20})
checks++
for(const modify of [
 p=>p.habits[0].days.push(0),p=>p.habits[0].days.push(7),p=>p.habits[0].id='__proto__',p=>p.habits[0].end='1970-02-29',
 p=>p.habits[0].marks[0].date='1998-19-30',p=>p.habits[0].amount=-5,p=>p.habits[0].goal='"',p=>p.habits[0].marks.push(p.habits[0].marks[0]),
 p=>p.balance.scores[0][0]=11,p=>p.balance.scores[0][0]=0,p=>p.strategy.theme=null,p=>p.strategy.wins[0]={goal:'foo'},p=>p.balance.names.push('лишнее')
]){
 const y=JSON.parse(original)
 modify(y.personal)
 assert.throws(()=>validatePersonal(y));checks++
}
console.log('PASS',checks,'calendar and validation checks across 17 years, 1900–2200. Linked habit and goal totals, date attribution, undo, detach, SVG, strategy, escaping and year boundaries OK.')
