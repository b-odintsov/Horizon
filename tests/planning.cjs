const test=require('node:assert/strict')
const api=require('./helper.cjs')('db,planISO,planDate,planShift,planWeek,planWeeks,planMonths,planSplit,planAggregate,planAdd,validatePlanning,planSync,planDetach,yr,planReviewTargets,planningPage,planReset,planStore,planApplyStep,planReminder,planCurrent')
const {db,planISO,planDate,planShift,planWeek,planWeeks,planMonths,planSplit,planAggregate,planAdd,validatePlanning,planSync,planDetach,yr,planReviewTargets,planningPage,planReset,planStore,planApplyStep,planReminder,planCurrent}=api
const {quantity,paceQuantity}=require('./helper.cjs')('quantity,paceQuantity')
const hours={unit:'часов'}
for (const [n,expected] of [[0,'0 часов'],[1,'1 час'],[2,'2 часа'],[5,'5 часов'],[11,'11 часов'],[21,'21 час'],[1.5,'1,5 часа'],[0.25,'0,25 часа']]){
  test.equal(quantity(hours,n),expected)
  test.equal(quantity({unit:'шт.'},n),n.toLocaleString('ru-RU')+' шт.')
}
test.equal(paceQuantity(hours,1.999),'2 часа')
test.equal(paceQuantity(hours,5.001),'5 часов')
test.equal(quantity({unit:'глав'},3),'3 глав')
let checks=0
for(let n=0;n<20000;n++){
  const amount=Math.round(Math.random()*1e8)/1e6
  test.equal(planAggregate([...planSplit(amount),0,0,0,0,0,0,0,0,0])[0],amount)
  checks++
}
const seedYear=db.year
for (const g of yr().goals) {
  test.deepEqual(planAggregate(planMonths(g,true)),g.actual)
  test.deepEqual(planAggregate(planMonths(g,false)),g.plan)
}
test.equal(yr().planning,undefined)
for(const y of [1900,1999,2000,2020,2023,2024,2026,2027,2028,2099,2100,2200]){
  db.year=y
  const wks=planWeeks()
  test.equal(wks[0].from,y+'-01-01')
  test.equal(wks.at(-1).to,y+'-12-31')
  for(let i=1;i<wks.length;i++)test.equal(wks[i].from,planShift(wks[i-1].to,1))
  let s=y+'-01-01'
  while(s.startsWith(String(y))){
    test.deepEqual(wks.find(w=>w.from<=s&&w.to>=s),planWeek(s))
    test.equal(s,planISO(planDate(s)))
    s=planShift(s,1); checks++
  }
  planReset()
  test.ok(planningPage().includes('planMode'))
  planReset(y+'-12-31','week')
  test.ok(planningPage().includes('planReview'))
}
db.year=seedYear
for(let n=1;n<=12;n++){
  planReset(seedYear+'-'+String(n).padStart(2,'0')+'-02')
  test.ok(planningPage().includes('planLine'))
}
const p=planStore(),day=seedYear+'-12-31'
const g={id:'g1',title:'Тест',unit:'шт.',plan:[30,30,30,30],actual:[0,0,0,0]}
yr().goals.push(g)
test.equal(planAdd(g,day,22,'проверка'),22)
test.equal(planMonths(g,true)[11],22)
test.equal(yr().logs[0].delta,22)
test.equal(planAdd(g,day,-35),-22)
test.equal(planMonths(g,true)[11],0)
const step={id:'s',day:seedYear+'-02-14',goal:'g1',done:true,amount:6,title:'test',detail:''}
p.steps.push(step)
planApplyStep(step,1)
test.equal(planMonths(g,true)[1],6)
planApplyStep(step,-1)
test.equal(planMonths(g,true)[1],0)
p.months.g1.plan.splice(0,3,5,10,15)
test.deepEqual(planMonths(g).slice(0,3),[5,10,15])
g.plan[0]=6
planSync(g)
test.deepEqual(planMonths(g).slice(0,3),[2,2,2])
g.plan[0]=30
planSync(g)
test.deepEqual(planMonths(g).slice(0,3),[10,10,10])
planReviewTargets(day,['','',''],['Привет','Мир',''])
let steps=db.years[seedYear+1].planning.steps
test.equal(steps.length,2)
test.equal(steps[0].day,(seedYear+1)+'-01-01')
steps[1].done=true
planReviewTargets(day,['Привет','Мир',''],['Другое','','тест'])
test.equal(steps.length,3)
test.equal(steps[0].title,'Другое')
test.equal(steps[1].done,true)
test.equal(steps[1].source,undefined)
test.equal(steps[2].title,'тест')
test.ok(validatePlanning(yr()))
test.ok(validatePlanning(db.years[seedYear+1]))
test.throws(()=>validatePlanning({planning:null}))
test.throws(()=>validatePlanning({planning:{months:{},reviews:{},steps:[{...step,id:'__proto__'}]}}))
planDetach(yr(),'g1')
test.ok(!step.goal&&!step.amount)
test.ok(validatePlanning(yr()))
console.log('PASS',checks,'numeric, calendar cases. Quarterly reconciliation, cross-year priorities, undo, validation, layout OK')
