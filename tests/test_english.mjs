import test from 'node:test'
import assert from 'node:assert/strict'
import {readPlan,defaultPlan} from '../public/people.js'
import {initialProject} from '../public/routes.js'
import {englishDefaults} from '../public/legacy.js'

test('A saved plan keeps equipment IDs, patient choices, release rules and capacity after translation',()=>{
 const data=defaultPlan()
 data.people[1].gate={at:'pre',after:'exit',who:data.people[0].id,delay:8}
 data.people[0].name='患者 01'
 data.people[1].name='张医生'
 data.routes[0].name='常规筛查'
 data.routes[1].name='复查方案'
 data.devices.find(d=>d.id==='vision').name='视力检查'
 for(const r of data.routes)for(const n of r.nodes){
   if(n.deviceId==='vision')n.name='视力检查'
   if(n.name==='Pre-consultation')n.name='预问诊'
 }
 data.capacity={'预问诊':2,'视力检查':1}
 data.durations={'预问诊':15,'视力检查':11}
 const original=structuredClone(data)
 const out=readPlan(data)
 assert.deepEqual(data,original)
 assert.equal(out.people[0].name,'Patient 01')
 assert.equal(out.people[1].name,'张医生')
 assert.deepEqual(out.people[1].gate,original.people[1].gate)
 assert.deepEqual(out.people.map(p=>p.skip),original.people.map(p=>p.skip))
 assert.equal(out.routes[0].name,'Standard Screening')
 assert.equal(out.routes[1].name,'复查方案')
 assert.equal(out.devices.find(d=>d.id==='vision').name,'Visual Acuity')
 assert.deepEqual(out.capacity,{'Pre-consultation':2,'Visual Acuity':1})
 assert.deepEqual(out.durations,{'Pre-consultation':15,'Visual Acuity':11})
 assert.deepEqual(readPlan(out),out)
})

test('Separate user stations with the same translation do not merge',()=>{
 const data={routes:[{name:'My Route',nodes:[{name:'预问诊'},{name:'Pre-consultation'}]}],capacity:{'预问诊':1,'Pre-consultation':3}}
 const before=structuredClone(data)
 englishDefaults(data)
 assert.deepEqual(data,before)
})

for(const oldName of ['AI Screening Room 2','AI 筛查室 2']){
  test('Import '+oldName+' on both original and customized routes',()=>{
    const room='AI Investigation Room 2'
    const data=initialProject()
    const [regular,original,custom]=data.routes
    for(const route of [original,custom]){
      const station=route.nodes.find(n=>n.name===room)
      assert.ok(station,'Expected the current Room 2 label on the template')
      station.name=oldName
      station.uid='secondary'
    }
    // A hand-edited path keeps its own stop and timing instead of expanding
    // the default Room 2 placeholder into the four individual tests.
    const i=custom.nodes.findIndex(n=>n.uid==='secondary')
    custom.nodes[i].wait=37
    custom.nodes.splice(i,0,{uid:'bend',name:'',x:1272,y:599,color:2,wait:0,manual:true})
    regular.nodes.splice(1,0,{uid:'one',name:'AI Screening Room 1',x:340,y:609,color:0,wait:0})
    data.people=[original,custom].map((r,j)=>({
      id:'p'+j,name:'Patient 0'+(j+1),routeId:r.id,color:'#f05a26',speed:1.2,start:0,skip:['secondary']
    }))
    data.capacity={[oldName]:2}
    data.durations={[oldName]:42}
    const before=structuredClone(data)
    const result=readPlan(data)
    assert.deepEqual(data,before)
    const [one,expanded,kept]=result.routes
    assert.equal(one.nodes.find(n=>n.uid==='one').name,'AI Screening Room 1')
    const devices=expanded.nodes.filter(n=>n.room===2)
    assert.deepEqual(devices.map(n=>n.deviceId),['us','fa','fv','octa'])
    assert.ok(devices.every(n=>result.people[0].skip.includes(n.uid)))
    assert.deepEqual(kept.nodes.map(n=>[n.x,n.y,n.wait]),custom.nodes.map(n=>[n.x,n.y,n.wait]))
    assert.equal(kept.nodes[i].uid,'bend')
    assert.equal(kept.nodes[i].manual,true)
    assert.equal(kept.nodes[i+1].name,room)
    assert.deepEqual(result.people[1].skip,['secondary'])
    assert.deepEqual(result.capacity,{[room]:2})
    assert.deepEqual(result.durations,{[room]:42})
    assert.deepEqual(readPlan(result),result)
  })
}
