import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {defaultPlan,readPlan,normalize,findRoute,choosePatientRoute,forEngine} from '../public/people.js'
import {startDraft,finishDraft} from '../public/personal.js'
import {buildSimulation,deviceTrack} from '../public/simulation.js'
import {intersections,initialProject} from '../public/routes.js'

const three=new URL('../public/vendor/build/three.module.min.js',import.meta.url)
const model=await readFile(new URL('../public/building.js',import.meta.url),'utf8')
const {createBuilding}=await import('data:text/javascript;base64,'+
  Buffer.from(model.replace("from 'three'","from '"+three.href+"'")).toString('base64'))
const {obstacles}=createBuilding()
const run=p=>buildSimulation(forEngine(p),obstacles).patients
const saved=p=>readPlan(JSON.parse(JSON.stringify(normalize(p))),obstacles)
const station={uid:'extra1',x:651,y:674,color:1,name:'Retest Queue',manual:true,wait:9}

test('Independent draft keeps hidden choices, cancellation does not mutate the template, route can be shared safely',()=>{
  const p=defaultPlan(),before=structuredClone(p),patient=p.people[0]
  const draft=startDraft(p,patient,'station',obstacles)
  const a=draft.route.nodes
  assert.deepEqual(a.filter(n=>n.deviceId).map(n=>n.deviceId),['vision'])
  a.splice(a.findIndex(n=>n.name==='Atrium'),0,{...station})
  assert.deepEqual(p,before)
  assert(finishDraft(p,draft))
  const q=saved(p),[first,second]=q.people
  assert.deepEqual(q.routes.slice(0,3),before.routes)
  assert.equal(q.routes.length,4)
  assert.equal(findRoute(q,first).nodes.filter(n=>n.deviceId).length,7)
  assert.equal(findRoute(q,first).nodes.filter(n=>n.consult).length,2)
  const sims=run(q)
  assert.deepEqual(sims.map(s=>s.track.stops.some(n=>n.uid===station.uid)),[true,false,false])
  assert.equal(sims[0].track.stops.find(n=>n.uid===station.uid).wait,9)
  assert.equal(intersections(sims[0].track,obstacles).size,0)
  const edit=startDraft(q,first,'edit',obstacles)
  assert.equal(edit.reuse,true)
  edit.route.nodes.find(n=>n.uid===station.uid).name='Triage'
  finishDraft(q,edit)
  assert.equal(q.routes.length,4)
  choosePatientRoute(q,second,findRoute(q,first))
  assert.deepEqual(run(q).map(s=>s.track.stops.some(n=>n.name==='Triage')),[true,true,false])
  const fork=startDraft(q,first,'edit',obstacles)
  assert.equal(fork.reuse,false)
  fork.route.nodes.find(n=>n.uid===station.uid).name='Waiting'
  finishDraft(q,fork)
  assert.deepEqual(run(saved(q)).map(s=>s.track.stops.some(n=>n.name==='Triage')),[false,true,false])
})

test('Drawing from endpoints, then adding both rooms and both consultations, goes through the lobby door',()=>{
  for(const [x,y] of [[356,609],[395,708],[418,673],[625,672]]){
    const p=defaultPlan(),person=p.people[2]
    const d=startDraft(p,person,'new',obstacles,'Custom Route',true)
    assert.equal(d.route.nodes.length,2)
    d.route.nodes.splice(1,0,{...station,x,y})
    assert.equal(intersections(deviceTrack(d.route,obstacles),obstacles).size,0,'preview '+x)
    finishDraft(p,d)
    assert.equal(run(p)[2].track.stops.length,3)
    const route=findRoute(p,person)
    person.skip=route.nodes.filter(n=>n.deviceId&&!['vision','octa'].includes(n.deviceId)).map(n=>n.uid)
    const {track}=run(saved(p))[2]
    assert.equal(intersections(track,obstacles).size,0,'actual '+x)
    assert.deepEqual(track.stops.map(n=>n.name),['Entrance','Retest Queue','Visual Acuity','OCTA','Exam Room 1','Exam Room 2','Courtyard Exit'])
  }
})

test('Customized old geometry survives import without reverting to the original CAD path',()=>{
  const raw=initialProject(),r=raw.routes[0]
  r.nodes.find(n=>n.name==='Visual Acuity').x=952
  r.nodes.splice(r.nodes.findIndex(n=>n.name==='Exam Room 1'),0,{x:1148,y:362,color:0,name:'',wait:0})
  const copy=readPlan(raw).routes[0]
  assert.deepEqual(copy.nodes.map(({uid,...n})=>n),r.nodes)
})

test('Post-consultation editor keeps the original examinations intact and moves dependent arrival times',()=>{
  const p=defaultPlan(),[a,b,c]=p.people
  const source=findRoute(p,a)
  const original=structuredClone(source)
  b.gate={at:'entry',after:'consult',who:a.id,delay:0}
  c.gate={at:'entry',after:'exit',who:a.id,delay:0}
  const before=run(p)
  const d=startDraft(p,a,'post',obstacles)
  assert.equal(d.route.nodes[0].consult,1)
  d.route.nodes.splice(1,d.route.nodes.length-2,{...station,x:1450,y:464,name:'Collect Forms',wait:42})
  finishDraft(p,d)
  const after=run(saved(p))
  assert.deepEqual(original,source)
  assert.deepEqual(before[0].track.stops.slice(0,-2).map(n=>n.uid),after[0].track.stops.slice(0,-2).map(n=>n.uid))
  assert.equal(after[1].start,before[1].start)
  assert.equal(after[2].start,after[0].end)
  assert.ok(after[2].start>before[2].start+30)
  c.gate={at:'pre',after:'stop',who:a.id,stopUid:station.uid,delay:3}
  const linked=run(saved(p))
  const check=linked[0].track.stops.at(-2)
  assert.equal(linked[2].gate.until,check.seconds+check.wait+3)
  a.skip=a.skip.filter(k=>k!==source.nodes.find(n=>n.consult===2).uid)
  assert.equal(startDraft(p,a,'post',obstacles).route.nodes[0].consult,2)
  const reset=startDraft(p,a,'post',obstacles)
  reset.route.nodes.splice(1,reset.route.nodes.length-2)
  finishDraft(p,reset)
  normalize(p)
  assert.deepEqual(c.gate,{at:'pre',after:'manual',delay:0})
})
