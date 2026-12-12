// Run with node --test tests/test_devicepaths.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {trackFor,initialProject} from '../public/routes.js'
import {deviceTrack,buildSimulation,personalNodes} from '../public/simulation.js'
import {clear} from '../public/device-path.js'
import {installDevices} from '../public/equipment.js'

const lib=new URL('../public/vendor/build/three.module.min.js',import.meta.url).href
const src=await readFile(new URL('../public/building.js',import.meta.url),'utf8')
const {createBuilding}=await import('data:text/javascript;base64,'+
  Buffer.from(src.replace("from 'three'", "from '"+lib+"'")).toString('base64'))
const {obstacles}=createBuilding()
const device=(name,x,y,room)=>({uid:name,name,x,y,room,deviceId:name,wait:4,color:2})
function routes(){
  const project=initialProject()
  for(const r of project.routes)r.nodes.forEach((n,i)=>{n.uid='n'+i})
  installDevices(project)
  return project.routes
}
function verify(track,pad=8,block=obstacles){
  const {points}=track
  for(let i=1;i<points.length;i++){
    const p=points[i-1],q=points[i]
    assert.ok(clear(p,q,block,pad),'Collision on '+JSON.stringify([p,q])+' with '+pad+'px margin')
  }
}
function checkIndices(r,t){
  assert.equal(t.times.length,r.nodes.length)
  for(let i=0;i<t.times.length;i++){
    assert.ok(Number.isFinite(t.times[i]))
    if(i)assert.ok(t.times[i]>=t.times[i-1])
  }
  for(const s of t.stops){
    assert.equal(s.uid,r.nodes[s.i].uid)
    assert.equal(s.seconds,t.times[s.i])
    const p=t.sample(s.seconds)
    assert.ok(Math.hypot(p.x-s.x,p.y-s.y)<1e-5)
  }
  for(const p of t.points.slice(1))assert.ok(Number.isInteger(p.i)&&p.i>=0&&p.i<r.nodes.length-1)
}
test('7 independent devices on each route, including no checks, full checks and omitted consultations',()=>{
  for(const route of routes()){
    const devices=route.nodes.filter(n=>n.deviceId)
    const docs=route.nodes.filter(n=>n.consult)
    const snapshot=structuredClone(route)
    assert.equal(devices.length,7)
    for(const consult of [0,1,2,3])for(let from=0;from<128;from+=30){
      const people=Array.from({length:Math.min(30,128-from)},(_,k)=>{
        const skip=devices.filter((n,j)=>!((from+k)&1<<j)).map(n=>n.uid)
        skip.push(...docs.filter((d,j)=>!(consult&1<<j)).map(n=>n.uid))
        return {routeId:route.id,start:0,speed:1.2,skip}
      })
      const {patients}=buildSimulation({routes:[route],people},obstacles)
      for(const [i,{track}] of patients.entries()){
        const selected=devices.filter(d=>!people[i].skip.includes(d.uid))
        verify(track)
        assert.deepEqual(track.stops.filter(s=>s.deviceId).map(s=>s.uid),selected.map(s=>s.uid))
        if(!selected.some(d=>d.room===2))verify(track,0,[[1103,500,1370,751]])
        const target=docs.filter(d=>!people[i].skip.includes(d.uid)).map(n=>n.consult)
        assert.deepEqual(track.stops.filter(n=>n.consult).map(n=>n.consult),target)
        if(!(consult&1))verify(track,0,[[1103,257,1238,402]])
        if(!(consult&2))verify(track,0,[[1238,257,1370,402]])
      }
    }
    assert.deepEqual(route,snapshot)
  }
})

test('Single viewer and group paths agree, preserving original control indices',()=>{
  for(const route of routes()){
    const track=deviceTrack(route,obstacles)
    checkIndices(route,track)
    verify(track)
    const [patient]=buildSimulation({routes:[route],people:[{routeId:route.id}]},obstacles).patients
    assert.equal(patient.track.meters,track.meters)
    assert.equal(patient.end,track.seconds)
    for(const s of track.stops)assert.equal(s.seconds,patient.track.stops.find(d=>d.uid===s.uid).seconds)
  }
  for(const r of initialProject().routes)assert.deepEqual(deviceTrack(r,obstacles).points,trackFor(r).points)
})

test('Arbitrary free positions in both rooms connect to both doors and the opposite room',()=>{
  const prior=device('Start',728,674,0),after=device('Exam Room',1168,334,0)
  delete prior.deviceId;delete after.deviceId
  let count=0
  for(let x=900;x<=1370;x+=16)for(let y=490;y<=750;y+=16){
    const room=x<1103?1:2
    if(room===2&&y<500)continue
    const node=device('Movable Test',x,y,room)
    if(!clear(node,node,obstacles,10))continue
    const second=room===1?device('Other Room',1250,658,2):device('Other Room',1015,691,1)
    const r={speed:1.2,nodes:[prior,node,second,after]}
    const t=deviceTrack(r,obstacles)
    verify(t,8);checkIndices(r,t)
    count++
  }
  assert.ok(count>150)
})

test('A hand-drawn bend remains editable alongside generated waypoints',()=>{
  const r=routes()[0]
  const i=r.nodes.findIndex(n=>n.name==='FV')
  r.nodes.splice(i,0,{name:'',uid:'manual',x:1139,y:611,wait:0,color:2})
  const t=deviceTrack(r,obstacles)
  checkIndices(r,t);verify(t,0)
  assert.ok(t.points.some(p=>p.i===i))
})

test('Personal draft retains only selected stops and original waypoint identifiers',()=>{
  for(const r of routes()){
    const skip=r.nodes.filter(n=>n.room===1||n.consult===1).map(n=>n.uid)
    const person={routeId:r.id,skip}
    const draft=personalNodes(r,person,obstacles)
    const expected=r.nodes.filter(n=>n.name&&!skip.includes(n.uid)).map(n=>n.uid)
    assert.deepEqual(draft.filter(n=>n.name).map(n=>n.uid),expected)
    const q=buildSimulation({routes:[r],people:[person]},obstacles).patients[0]
    assert.deepEqual(q.route.nodes,draft)
    const t=deviceTrack({...r,nodes:draft},obstacles)
    verify(t);checkIndices({...r,nodes:draft},t)
    assert.equal(t.meters,q.track.meters)
    draft[0].x=12
    assert.notEqual(r.nodes[0].x,12)
  }
})

test('Manual waypoints survive skipped tests exactly without adding a station',()=>{
  const r=routes()[0],i=r.nodes.findIndex(n=>n.name==='FV')
  const m={name:'',manual:true,uid:'pinned',x:1139,y:611,wait:0,color:2}
  r.nodes.splice(i,0,m)
  const skip=r.nodes.filter(n=>n.deviceId||n.consult).map(n=>n.uid)
  const p={routeId:r.id,skip}
  const [patient]=buildSimulation({routes:[r],people:[p]},obstacles).patients
  const nodes=personalNodes(r,p,obstacles)
  assert.equal(nodes.filter(n=>n.uid===m.uid).length,1)
  const view=deviceTrack({...r,nodes},obstacles)
  assert.equal(view.meters,patient.track.meters)
  const j=nodes.findIndex(n=>n.uid===m.uid)
  for(const t of [view,patient.track]){
    verify(t)
    assert.ok(!t.stops.some(n=>n.uid===m.uid))
    const point=t.sample(t.times[j])
    assert.ok(Math.hypot(point.x-m.x,point.y-m.y)<1e-6)
  }
  checkIndices(r,deviceTrack(r,obstacles))
})
