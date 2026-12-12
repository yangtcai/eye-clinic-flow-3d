// Integration tests for the equipment catalogue, persistence and patient settings.
// Run with node --test tests/test_equipment.mjs
import test from 'node:test'
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {initialProject} from '../public/routes.js'
import {
  defaultPlan,readPlan,normalize,optional,makePerson,choosePatientRoute,
  checkSelection,forEngine,findRoute
} from '../public/people.js'
import {saveDevice,removeDevice} from '../public/equipment.js'
import {validDevicePoint} from '../public/device-map.js'
import {buildSimulation} from '../public/simulation.js'
import {clear} from '../public/device-path.js'

// Use the actual model fixtures and the same vendored library as the app.
const three=new URL('../public/vendor/build/three.module.min.js',import.meta.url)
const model=await readFile(new URL('../public/building.js',import.meta.url),'utf8')
const {createBuilding}=await import('data:text/javascript;base64,'+
  Buffer.from(model.replace("from 'three'", "from '"+three.href+"'")).toString('base64'))
const {obstacles}=createBuilding()
const ids=['vision','pressure','fundus','us','fa','fv','octa']
const newOne={id:'new1',room:1,name:'Keratometry',x:932,y:583,wait:8}
const newTwo={id:'new2',room:2,name:'Axial Length',x:1242,y:573,wait:7}
const point=(route,id)=>route.nodes.find(n=>n.deviceId===id)
const selected=(project,p)=>optional(findRoute(project,p)).filter(n=>!p.skip.includes(n.uid))
const deviceIds=nodes=>nodes.filter(n=>n.deviceId).map(n=>n.deviceId)
const doctors=nodes=>nodes.filter(n=>n.consult).map(n=>n.consult)
function roundtrip(p){
  const q=readPlan(JSON.parse(JSON.stringify(p)),obstacles)
  assert.deepEqual(q,p)
  return q
}
function run(p){
  const before=structuredClone(p)
  const sim=buildSimulation(forEngine(p),obstacles)
  assert.deepEqual(p,before)
  for(const [i,{track}] of sim.patients.entries()){
    const chosen=selected(p,p.people[i])
    assert.deepEqual(track.stops.slice(1,-1).map(s=>s.uid),chosen.map(s=>s.uid))
    for(let j=1;j<track.points.length;j++){
      assert.ok(clear(track.points[j-1],track.points[j],obstacles,8),'route clipped furniture or a wall')
    }
  }
  return sim
}

test('Default catalogue and three patients survive saving, loading and repeated normalization',()=>{
  const p=defaultPlan()
  assert.deepEqual(p.devices.map(d=>d.id),ids)
  for(const d of p.devices)assert.ok(validDevicePoint(d,d.room,p.devices,obstacles))
  for(const r of p.routes){
    assert.deepEqual(deviceIds(r.nodes),ids)
    assert.deepEqual(doctors(r.nodes),[1,2])
    assert.equal(new Set(r.nodes.map(n=>n.uid)).size,r.nodes.length)
    assert.ok(r.nodes.every(n=>n.uid))
  }
  const before=structuredClone(p)
  normalize(p);normalize(p)
  assert.deepEqual(p,before)
  const patients=run(roundtrip(p)).patients
  assert.deepEqual(patients.map(v=>deviceIds(v.track.stops)),[
    ['vision'],['vision','pressure'],['pressure','fundus','us','octa']
  ])
  assert.deepEqual(patients.map(v=>doctors(v.track.stops)),[[1],[1],[2]])
})

test('Legacy plans migrate an active or skipped secondary room and retain older patient choices',()=>{
  const old=initialProject()
  old.routes.forEach(r=>r.nodes.forEach((n,i)=>n.uid='legacy'+i))
  const [regular,first,second]=old.routes
  old.people=[regular,first,second].map((r,i)=>makePerson(old,i,r))
  old.people[0].skip.push(regular.nodes.find(n=>n.name==='Visual Acuity').uid)
  old.people[1].skip.push(first.nodes.find(n=>n.name==='AI Investigation Room 2').uid)
  old.people[2].skip.push(second.nodes.find(n=>n.name==='Exam Room 2').uid)
  old.people[2].start=23
  old.capacity={'Visual Acuity':2,'AI Investigation Room 2':3}
  old.durations={'Pre-consultation':10}
  const p=roundtrip(readPlan(old))
  assert.equal(p.people[2].start,23)
  assert.equal(p.capacity['Visual Acuity'],2)
  assert.equal(p.durations['Pre-consultation'],10)
  assert.ok(!Object.hasOwn(p.capacity,'AI Investigation Room 2'))
  const {patients}=run(p)
  assert.deepEqual(patients.map(v=>deviceIds(v.track.stops)),[
    ['pressure','fundus'],ids.slice(0,3),ids
  ])
  assert.deepEqual(patients.map(v=>doctors(v.track.stops)),[[1],[1],[]])
  assert.ok(patients.every(v=>v.track.stops.find(n=>n.name==='Pre-consultation').wait===10))
  const original=readPlan(initialProject())
  assert.ok(original.routes.every(r=>r.nodes.every(n=>n.uid)))
})

test('An old custom route with its own named stop is not rewritten as a template',()=>{
  const old=initialProject()
  const r=old.routes[0],i=r.nodes.findIndex(n=>n.name==='Fundus Exam')
  r.nodes.splice(i+1,0,{x:1075,y:479,name:'Collect Results',wait:13,color:1})
  const p=readPlan(old)
  assert.deepEqual(p.routes[0].nodes.map(({uid,...n})=>n),r.nodes)
  assert.equal(p.routes[0].defaultSkip,undefined)
  roundtrip(p)
})

test('Adding a device to each room is opt-in on every template and for future patients',()=>{
  const p=defaultPlan()
  const initial=p.people.map(x=>deviceIds(selected(p,x)))
  for(const d of [newOne,newTwo]){
    assert.ok(validDevicePoint(d,d.room,p.devices,obstacles))
    saveDevice(p,d,2)
  }
  normalize(p)
  for(const r of p.routes){
    assert.deepEqual(deviceIds(r.nodes),[...ids.slice(0,3),'new1',...ids.slice(3),'new2'])
    const future=makePerson(p,9,r)
    for(const d of [newOne,newTwo]){
      const n=point(r,d.id)
      assert.ok(r.defaultSkip.includes(n.uid))
      assert.ok(future.skip.includes(n.uid))
      for(const person of p.people.filter(x=>x.routeId===r.id))assert.ok(person.skip.includes(n.uid))
    }
  }
  assert.deepEqual(run(roundtrip(p)).patients.map(v=>deviceIds(v.track.stops)),initial)
  const person=p.people[0]
  choosePatientRoute(p,person,p.routes[2])
  assert.deepEqual(deviceIds(selected(p,person)),ids)
  assert.deepEqual(doctors(selected(p,person)),[2])
})

test('Rename and move preserve station IDs, active choices and the capacity of a shared device',()=>{
  let p=defaultPlan()
  saveDevice(p,newOne,1)
  p.people=p.routes.map((r,i)=>makePerson(p,i,r))
  for(const person of p.people){
    const r=findRoute(p,person)
    checkSelection(r,person,[newOne.name])
    assert.deepEqual(deviceIds(selected(p,person)),[newOne.id])
    person.skip.push(...optional(r).filter(n=>!n.deviceId&&!person.skip.includes(n.uid)).map(n=>n.uid))
  }
  const originalIds=p.routes.map(r=>point(r,newOne.id).uid)
  p.durations[newOne.name]=24
  const updated={...newOne,name:'Keratometry Retest',wait:9,x:935,y:627}
  assert.ok(validDevicePoint(updated,1,p.devices,obstacles))
  saveDevice(p,updated,2)
  normalize(p)
  assert.equal(p.capacity[updated.name],2)
  assert.ok(!Object.hasOwn(p.capacity,newOne.name))
  assert.ok(!Object.hasOwn(p.durations,newOne.name))
  assert.deepEqual(p.routes.map(r=>point(r,newOne.id).uid),originalIds)
  p=roundtrip(p)
  const {patients}=run(p)
  const visits=patients.map(v=>v.track.stops.find(s=>s.deviceId===newOne.id))
  for(const s of visits){
    assert.deepEqual([s.name,s.x,s.y,s.wait],[updated.name,updated.x,updated.y,updated.wait])
  }
  assert.deepEqual(visits.map(n=>n.queue),[0,0,9])
  p.durations[updated.name]=11
  const timed=run(roundtrip(p))
  assert.equal(timed.patients[2].queue,11)
  removeDevice(p,updated.id)
  normalize(p)
  assert.ok(!p.devices.some(d=>d.id===updated.id))
  assert.ok(!Object.hasOwn(p.capacity,updated.name))
  assert.ok(!Object.hasOwn(p.durations,updated.name))
  for(const r of p.routes){
    assert.ok(!point(r,updated.id))
    assert.ok(!r.defaultSkip.some(k=>originalIds.includes(k)))
  }
  assert.ok(run(roundtrip(p)).patients.every(v=>!deviceIds(v.track.stops).includes(updated.id)))
})

test('Removal of an unchecked station clears stale references without changing other choices',()=>{
  const p=defaultPlan()
  const oldIds=p.routes.map(r=>point(r,'fa').uid)
  assert.ok(p.people.every(person=>person.skip.some(k=>oldIds.includes(k))))
  const before=p.people.map(person=>deviceIds(selected(p,person)))
  removeDevice(p,'fa')
  normalize(p)
  assert.ok(p.people.every(person=>!person.skip.some(k=>oldIds.includes(k))))
  assert.deepEqual(run(roundtrip(p)).patients.map(v=>deviceIds(v.track.stops)),before)
})

test('Both consultations, either one and neither survive a JSON roundtrip along with a manual waypoint',()=>{
  const p=defaultPlan(),r=p.routes[1]
  const waypoint={uid:'north',x:1145,y:472,name:'',wait:0,color:2,manual:true}
  r.nodes.splice(r.nodes.findIndex(n=>n.consult),0,waypoint)
  p.people=[[],[1],[2],[1,2]].map((choices,i)=>{
    const person=makePerson(p,i,r)
    person.skip=optional(r).filter(n=>n.consult&&!choices.includes(n.consult)).map(n=>n.uid)
    return person
  })
  const {patients}=run(roundtrip(p))
  assert.deepEqual(patients.map(v=>doctors(v.track.stops)),[[],[1],[2],[1,2]])
  for(const patient of patients){
    const i=patient.route.nodes.findIndex(n=>n.uid==='north')
    const pos=patient.track.sample(patient.track.times[i])
    assert.ok(Math.hypot(pos.x-waypoint.x,pos.y-waypoint.y)<1e-6)
  }
})

test('Duplicate labels, room mismatches, dangling references and invalid capacities are rejected',()=>{
  const p=defaultPlan(),snapshot=structuredClone(p)
  for(const name of ['Exam Room 1','Visual Acuity','OCTA','   ']){
    assert.throws(()=>saveDevice(p,{...newOne,name},1))
  }
  for(const cap of [0,31,1.5])assert.throws(()=>saveDevice(p,newOne,cap))
  assert.deepEqual(p,snapshot)
  assert.equal(validDevicePoint({...newOne,x:998,y:608},1,p.devices,obstacles),false)
  assert.equal(validDevicePoint({...newTwo,x:944,y:696},2,p.devices,obstacles),false)
  assert.equal(validDevicePoint({...newOne,x:944,y:696},1,p.devices,obstacles),false)
  for(const change of [
    q=>{delete q.devices},
    q=>{q.devices[0].room=2},
    q=>{q.devices[1].name=q.devices[0].name},
    q=>{q.devices[1].id=q.devices[0].id},
    q=>{q.devices[0].wait=-1},
    q=>{q.devices[0].x=-1},
    q=>{q.devices[0].x=998;q.devices[0].y=608}, // Centre of the circular desk.
    q=>{point(q.routes[0],'vision').deviceId='missing'},
    q=>{q.capacity['Pre-consultation']=31}
  ]){
    const invalid=structuredClone(p)
    change(invalid)
    assert.throws(()=>readPlan(invalid,obstacles))
  }
})
