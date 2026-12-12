// Run with node --test tests/test_gates.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {SCALE} from '../public/routes.js'
import {buildSimulation} from '../public/simulation.js'
import {defaultPlan,readPlan,forEngine} from '../public/people.js'
import {gateError,reconcileGates} from '../public/gates.js'

const close=(a,b,eps=1e-6)=>assert.ok(Math.abs(a-b)<eps,a+' ≠ '+b)
const stop=(name,m,wait,consult)=>({name,x:m*SCALE,y:0,wait,color:0,uid:'s'+m,...(consult?{consult}:{})})
const route={id:'route',speed:1,nodes:[
  stop('Entrance',0,0),stop('Pre-consultation',5,4),stop('Test',10,3),stop('Exam Room 1',15,6,1),
  stop('Exam Room 2',20,8,2),stop('Departure',24,2)
]}
const wide=Object.fromEntries(route.nodes.map(n=>[n.name,30]))
const gate=(at,after,delay=0,extra={})=>({at,after,delay,...extra})
const person=(id,rule,start=0,skip=[])=>({id,routeId:'route',start,speed:1,skip,...(rule?{gate:rule}:{})})
function simulate(people,capacity=wide,line=route){
  const plan={people,capacity,routes:[line]}
  const before=structuredClone(plan)
  const sim=buildSimulation(plan)
  assert.deepEqual(plan,before)
  assert.ok(Number.isFinite(sim.seconds))
  for(const p of sim.patients){
    assert.ok(Number.isFinite(p.end))
    assert.equal(p.end,p.track.seconds)
    assert.ok(p.end<=sim.seconds)
    if(p.blocked){
      assert.equal(p.end,sim.seconds)
      assert.equal(p.gate.until,null)
      assert.equal(p.hold,p.end-p.gate.from)
      assert.ok(p.track.stops.slice(p.gate.stop).every(s=>s.blocked&&s.seconds===null))
      assert.ok(p.track.stops.slice(0,p.gate.stop).every(s=>!s.blocked&&Number.isFinite(s.seconds)))
    }else{
      close(p.end,p.start+(p.gate?.at==='pre'?p.hold:0)+p.queue+p.track.meters/p.route.speed+
        p.track.stops.reduce((sum,n)=>sum+n.wait,0))
    }
    for(const s of p.track.stops.filter(n=>!n.blocked)){
      assert.equal(s.seconds,p.track.times[s.i])
      close(s.arrival+s.queue,s.seconds)
      const q=p.track.sample(s.seconds)
      close(q.x,s.x);close(q.y,s.y)
    }
    close(p.queue,p.track.stops.reduce((sum,s)=>sum+s.queue,0))
  }
  return sim
}

test('Delay uses the correct clock and does not consume a seat',()=>{
  const s=simulate([
    person('a',gate('entry','delay',7),3),person('b',gate('pre','delay',7),3),person('c',null,3)
  ])
  const [a,b,c]=s.patients
  assert.equal(a.start,10)
  assert.deepEqual([a.gate.from,a.gate.until,a.gate.stop],[3,10,0])
  assert.equal(b.start,3)
  assert.deepEqual([b.gate.from,b.gate.until,b.gate.stop],[8,15,1])
  assert.deepEqual([a.hold,b.hold,c.hold],[7,7,0])
  assert.equal(c.gate,null)
  assert.deepEqual([a.end,b.end,c.end],[57,57,50])
  assert.equal(s.sample(2)[0].status,'pending')
  assert.equal(s.sample(3)[0].status,'holding')
  assert.equal(s.sample(8)[0].visible,false)
  assert.equal(s.sample(10)[0].status,'walking')
  const held=s.sample(9)[1]
  assert.equal(held.status,'holding')
  assert.equal(held.visible,true)
  assert.equal(held.stop,1)
  assert.ok(held.meters>4&&held.meters<5)
  assert.equal(s.sample(15)[1].status,'serving')
  assert.equal(b.queue,0)
})

test('Preconsultation eligibility joins FIFO only after release, without double-counting hold or capacity',()=>{
  const s=simulate([
    person('first-in-roster',gate('pre','delay',6)),
    person('b'),person('c',null,1)
  ],{...wide,'Pre-consultation':1})
  const [a,b,c]=s.patients
  const pre=a.track.stops[1]
  assert.deepEqual([a,b,c].map(p=>p.track.stops[1].seconds),[13,5,9])
  assert.deepEqual([a,b,c].map(p=>p.queue),[2,0,3])
  assert.equal(a.hold,6)
  assert.deepEqual([pre.arrival,pre.queueStart,pre.queueEnd],[11,11,13])
  assert.equal(s.sample(10.9)[0].status,'holding')
  assert.equal(s.sample(11)[0].status,'waiting')
  assert.equal(s.sample(13)[0].status,'serving')
  for(let t=0;t<s.seconds;t+=.125){
    assert.ok(s.sample(t).filter(v=>v.stop===1&&v.status==='serving').length<=1)
  }
  for(const t of [5,11,13,17]){
    close(a.track.sample(t+.00001).meters,a.track.sample(t-.00001).meters,.00003)
  }
})

test('Dependencies use service end, last chosen consultation, completed exit, and stable UIDs',()=>{
  const s=simulate([
    person('third',gate('entry','exit',2,{who:'second'})),
    person('second',gate('entry','consult',1,{who:'source'})),
    person('after-check',gate('pre','stop',4,{who:'source',stopUid:'s10'})),
    person('source'),
    person('last',gate('entry','consult',0,{who:'one'})),
    person('one',null,0,['s20']),
    person('later',gate('entry','exit',1,{who:'source'}),90)
  ])
  const [third,second,check,source,last,one,later]=s.patients
  assert.equal(source.end,47)
  assert.equal(second.start,42)
  assert.equal(third.start,second.end+2)
  assert.equal(last.start,28)
  assert.equal(last.start,one.track.stops.find(s=>s.consult).seconds+6)
  assert.equal(check.gate.until,21)
  assert.equal(check.track.stops[1].seconds,21)
  assert.equal(check.hold,16)
  assert.equal(later.start,90)
  assert.equal(later.hold,0)
  const queued=simulate([person('a'),person('b'),person('c',gate('entry','stop',0,{who:'b',stopUid:'s5'}))],
    {...wide,'Pre-consultation':1})
  assert.equal(queued.patients[2].start,13)
})

test('Manual pre block cascades only downstream, while an earlier known milestone still releases others',()=>{
  const people=[
    person('outside',gate('entry','consult',0,{who:'held'})),
    person('inside',gate('pre','exit',0,{who:'outside'})),
    person('held',gate('pre','manual',2)),
    person('can-go',gate('entry','stop',3,{who:'held',stopUid:'s0'}))
  ]
  const sim=simulate(people,{...wide,'Pre-consultation':1})
  const [outside,inside,held,independent]=sim.patients
  assert.deepEqual(sim.patients.map(p=>p.blocked),[true,true,true,false])
  assert.equal(outside.start,null)
  assert.ok(sim.seconds>=60)
  assert.equal(independent.start,3)
  assert.equal(independent.queue,0)
  assert.equal(held.gate.from,5)
  assert.equal(inside.gate.from,5)
  assert.ok(held.track.stops.every(n=>!n.queue))
  assert.deepEqual(sim.sample(sim.seconds).map(s=>s.status),['holding','holding','holding','done'])
  assert.deepEqual(sim.sample(sim.seconds).map(s=>s.visible),[false,true,true,false])
  assert.deepEqual(sim.sample(3.5).map(s=>s.status),['holding','walking','walking','walking'])
  const snapshots=[0,3.5,5,28,sim.seconds].map(t=>sim.sample(t))
  assert.deepEqual([sim.seconds,28,5,3.5,0].map(t=>sim.sample(t)).reverse(),snapshots)
  people[2].gate.releasedAt=21.75
  const resumed=simulate(people,{...wide,'Pre-consultation':1})
  assert.ok(resumed.patients.every(p=>!p.blocked))
  const [out,waiting,freed]=resumed.patients
  assert.equal(freed.gate.until,23.75)
  assert.equal(out.start,freed.track.stops[4].seconds+8)
  assert.equal(waiting.gate.until,out.end)
  assert.deepEqual(resumed.sample(8),sim.sample(8))
})

test('Manual zero is a release; out-of-order calls and earliest entry remain distinct',()=>{
  const s=simulate([
    person('a',gate('entry','manual',0,{releasedAt:0})),
    person('b',gate('pre','manual',1,{releasedAt:0}),3),
    person('c',gate('entry','manual',5,{releasedAt:10}),20),
    person('d',gate('entry','manual',0),150)
  ])
  assert.equal(s.patients[0].start,0)
  assert.equal(s.patients[1].gate.until,8)
  assert.equal(s.patients[2].start,20)
  assert.ok(s.seconds>150)
  assert.equal(s.sample(149)[3].status,'pending')
  assert.equal(s.sample(150)[3].status,'holding')
  assert.equal(s.sample(s.seconds)[3].visible,false)
})

test('A queue before the gate shifts its arrival and the absolute timestamps of nearby path controls',()=>{
  const line={...route,nodes:[stop('Registration',0,3),{...stop('',4.6,0),manual:true},...route.nodes.slice(1)]}
  const s=simulate([person('a'),person('b',gate('pre','delay',10))],{...wide,'Registration':1},line)
  const b=s.patients[1]
  assert.equal(b.queue,3)
  close(b.gate.from,11)
  close(b.gate.until,21)
  assert.ok(b.track.times[1]>20)
  close(b.track.sample(b.track.times[1]).meters,4.6)
  assert.ok(b.track.times.every((t,i)=>!i||t>=b.track.times[i-1]))
})

test('Actual saved plans retain rules and reject cycles, missing visits and invalid targets',()=>{
  const project=defaultPlan()
  const [a,b,c]=project.people
  a.gate=gate('entry','consult',3,{who:c.id})
  b.gate=gate('pre','manual',2,{releasedAt:0})
  const q=readPlan(JSON.parse(JSON.stringify(project)))
  assert.deepEqual(q.people,project.people)
  const {patients}=buildSimulation(forEngine(q))
  const d=patients[2].track.stops.findLast(n=>n.consult)
  close(patients[0].start,d.seconds+d.wait+3)
  c.gate=gate('entry','exit',0,{who:a.id})
  assert.ok(gateError(project,c))
  assert.throws(()=>readPlan(project))
  delete c.gate
  const target=project.routes.find(r=>r.id===c.routeId).nodes.find(n=>n.consult&&!c.skip.includes(n.uid))
  c.skip.push(target.uid)
  assert.ok(gateError(project,a))
  assert.throws(()=>readPlan(project))
  reconcileGates(project)
  assert.deepEqual(a.gate,gate('entry','manual'))
})
