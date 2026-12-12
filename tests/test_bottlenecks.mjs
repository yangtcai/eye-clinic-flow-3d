import assert from 'node:assert/strict'
import {analyzeQueues} from '../public/bottlenecks.js'
import {buildSimulation} from '../public/simulation.js'
import {defaultPlan,makePerson,forEngine} from '../public/people.js'

const wait=(name,from,until)=>({name,wait:4,queue:until-from,queueStart:from,queueEnd:until,seconds:until+.5})
const patient=(...stops)=>({start:0,end:42,track:{stops,meters:25}})
const sim={seconds:80,patients:[
  patient(wait('A',1,4),wait('B',9,16)),
  patient(wait('A',2,8),wait('B',12,14)),
  patient(wait('C',4,6),{name:'B',wait:20,seconds:20,queue:0}),
  {...patient({name:'C',blocked:true,wait:15,queue:3}),end:80,blocked:true,gate:{from:7,until:null,at:'pre'},hold:73},
  {...patient(),gate:{from:0,until:10,at:'entry'},hold:10,start:10}
]}
const before=structuredClone(sim)
const summary=analyzeQueues(sim)
assert.deepEqual(sim,before)
assert.equal(summary.peak,2) // A ends at t=4 as C starts.
assert.equal(summary.peakAt,2)
assert.equal(summary.worst,'B')
assert.equal(summary.maxWait,7)
assert.equal(summary.totalWait,20)
assert.equal(summary.totalHold,10)
assert.equal(summary.completed,4)
assert.equal(summary.pending,1)
assert.equal(summary.meanDuration,39.5)
assert.equal(summary.people[3].end,null)
assert.equal(summary.stations[0].visits,3)
assert.equal(summary.stations[0].delays,2)
assert.equal(summary.stations[0].meanWait,3)
assert.equal(summary.stations[0].peakAt,12)
assert.equal(summary.stations[0].peak,2)
assert.equal(analyzeQueues({patients:[patient({name:'A',wait:9,queue:0})]}).worst,'')
const project=defaultPlan()
project.people=Array.from({length:12},(_,i)=>makePerson(project,i))
project.people[2].gate={at:'entry',after:'delay',delay:12}
project.people[3].gate={at:'pre',after:'manual',releasedAt:null}
project.people[7].gate={at:'entry',after:'manual',releasedAt:null}
project.capacity={'Pre-consultation':1}
const queue=buildSimulation(forEngine(project)),result=analyzeQueues(queue)
assert.equal(result.pending,2)
assert.equal(result.completed,10)
assert.equal(result.totalHold,12)
assert.equal(result.people[7].meters,0)
assert.ok(result.people[3].meters>0&&result.people[3].meters<queue.patients[3].track.meters)
assert.ok(result.peak>1)
const count=t=>queue.sample(t).filter(s=>s.status==='waiting').length
assert.equal(count(result.peakAt),result.peak)
for(const s of result.stations.filter(s=>s.peak)){
  const expected=queue.sample(s.peakAt).filter((v,i)=>v.status==='waiting'&&queue.patients[i].track.stops[v.stop]?.name===s.name)
  assert.equal(expected.length,s.peak)
}
let area=0
for(let i=0;i<result.timeline.length-1;i++){
  const {t,count:n}=result.timeline[i],next=result.timeline[i+1].t
  assert.equal(count((t+next)*.5),n)
  area+=n*(next-t)
}
assert.ok(Math.abs(area-result.totalWait)<1e-7)
assert.ok(Math.abs(result.totalWait-queue.patients.reduce((sum,p)=>sum+p.queue,0))<1e-7)
console.log('Queue report passed for tied events, station ranking, service vs capacity waits, manual gates and exact timeline.')
