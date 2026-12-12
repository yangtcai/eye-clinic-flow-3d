// Run with: node --test tests/test_simulation.mjs
import assert from 'node:assert/strict'
import test from 'node:test'
import {readFile} from 'node:fs/promises'
import {SCALE,trackFor,initialProject,intersections} from '../public/routes.js'
import {buildSimulation} from '../public/simulation.js'

// Mirror the browser's Three.js import map without a separate npm install.
const library=new URL('../public/vendor/build/three.module.min.js',import.meta.url).href
const src=await readFile(new URL('../public/building.js',import.meta.url),'utf8')
const {createBuilding}=await import('data:text/javascript;base64,'+
  Buffer.from(src.replace("from 'three'", "from '"+library+"'")).toString('base64'))
const {obstacles}=createBuilding()
const close=(a,b,epsilon=1e-6)=>assert.ok(Math.abs(a-b)<epsilon,a+' ≠ '+b)
const station=(name,m,wait=0)=>({uid:name,x:m*SCALE,y:0,color:0,name,wait})
const line=(id,nodes)=>({id,speed:1,nodes})
const visit=(routeId,start=0,speed=1,skip=[])=>({routeId,start,speed,skip})
const basic=line('a',[station('Entrance',0),station('Test',5,3),station('Exit',10)])

test('Absolute timelines, ordered reservations, approach, resumption and end visibility',()=>{
  const fixture={routes:[basic],people:[visit('a',4),visit('a',4),visit('a',4)]}
  const before=structuredClone(fixture)
  const sim=buildSimulation(fixture)
  assert.deepEqual(fixture,before)
  assert.equal(sim.seconds,23)
  assert.deepEqual(sim.patients.map(p=>p.queue),[0,3,6])
  const last=sim.patients[2],s=last.track.stops[1]
  assert.deepEqual(last.track.times,[4,15,23])
  assert.deepEqual(last.track.stops.map(s=>s.seconds),last.track.times)
  assert.equal(s.arrival,9)
  close(s.queueEnd-s.queueStart,6)
  const sample=t=>sim.sample(t)[2]
  for(const [t,status] of [[0,'pending'],[4,'walking'],[10,'waiting'],[14.5,'walking'],
    [15,'serving'],[17.99,'serving'],[18,'walking'],[23,'done']]){
    const p=sample(t)
    assert.equal(p.status,status)
    assert.equal(p.move,status==='walking')
    assert.equal(p.visible,status!=='pending'&&status!=='done')
  }
  close(sample(10).meters,4.16)
  close(sample(14.5).meters,4.50)
  close(sample(19).meters,6)
  close(sample(23).meters,10)
  assert.equal(sample(10).stop,1)
  const expected=sim.sample(19.5)
  sim.sample(24);sim.sample(0);sim.sample(4)
  assert.deepEqual(sim.sample(19.5),expected)
  for(const t of [s.queueStart,s.queueEnd,s.seconds,s.seconds+s.wait]){
    close(sample(t+.00001).meters,sample(t-.00001).meters,.00003)
  }
})

test('Earlier arrivals win across routes, even when a prior queue changes arrival order',()=>{
  const route=line('b',[station('Entrance',0),station('Intake',1,4),station('Test',3,2),station('Exit',10)])
  // First two reach the same precheck at t=1. One reaches the following check
  // at t=7, the other at t=11. The patient on route a joins at t=8.
  const sim=buildSimulation({routes:[basic,route],people:[visit('b'),visit('b'),visit('a',3)]})
  const stamps=sim.patients.map(p=>p.track.stops.find(s=>s.name==='Test'))
  assert.deepEqual(stamps.map(s=>s.arrival),[7,11,8])
  assert.deepEqual(stamps.map(s=>s.seconds),[7,12,9])
  assert.deepEqual(sim.patients.map(p=>p.queue),[0,5,1])
  const fast=buildSimulation({routes:[basic],people:[visit('a'),visit('a',1,2)]})
  assert.equal(fast.patients[0].queue,1.5)
  assert.equal(fast.patients[1].queue,0)
})

test('Simultaneous capacity 1 to 30, pass-through and skipped stops do not occupy a seat',()=>{
  const pass=line('c',[station('Entrance',0),station('Test',5,0),station('Exit',10)])
  for(const count of [1,2,7,30]){
    const people=[visit('c',1),visit('a',0,1,['Test']),...Array.from({length:30},()=>visit('a'))]
    const sim=buildSimulation({routes:[basic,pass],people,capacity:{Test:count}})
    assert.equal(sim.patients[0].queue,0)
    assert.equal(sim.patients[1].track.stops.length,2)
    for(const [i,p] of sim.patients.slice(2).entries())assert.equal(p.queue,3*Math.floor(i/count))
    for(let t=5;t<sim.seconds;t+=.25){
      const using=sim.sample(t).filter(p=>p.status==='serving')
      assert.ok(using.length<=count)
    }
  }
})

test('Named endpoints are compulsory, repeated station names share capacity, coincident stops remain seekable',()=>{
  const repeated=line('repeat',[station('A',0,1),{...station('A',0,2),uid:'second'},station('B',5,2)])
  const sim=buildSimulation({routes:[repeated],people:[visit('repeat',0,1,['A','B']),visit('repeat')]})
  const p=sim.patients[1]
  assert.equal(p.track.stops.length,3)
  assert.equal(p.track.sample(0).status,'waiting')
  assert.equal(p.track.sample(1).status,'serving')
  assert.equal(p.track.sample(2).status,'waiting')
  assert.equal(p.track.sample(4).status,'serving')
  assert.equal(p.track.sample(p.end-1).status,'serving')
  assert.equal(p.track.sample(p.end).status,'done')
  assert.deepEqual(buildSimulation({routes:[repeated],people:[]}).sample(0),[])
})

test('Exhaustive CAD station selection, retained geometry, door clearances and movement continuity',()=>{
  const expanded=obstacles.map(([x,y,u,v])=>[x-8,y-8,u+8,v+8])
  let total=0
  for(const r of initialProject().routes){
    r.nodes.forEach((n,i)=>n.uid='s'+i)
    const all=r.nodes.filter(n=>n.name),optional=all.slice(1,-1)
    const seen=new Set()
    // Cache equivalent subpaths across masks, not their timelines.
    for(let offset=0;offset<2**optional.length;offset+=30){
      const people=Array.from({length:Math.min(30,2**optional.length-offset)},(_,j)=>{
        const skip=optional.filter((s,k)=>(offset+j)&(1<<k)).map(s=>s.uid)
        return visit(r.id,j%5,1.2,skip)
      })
      const sim=buildSimulation({routes:[r],people},obstacles)
      for(const [i,p] of sim.patients.entries()){
        total++
        const {track,route}=p,skip=people[i].skip
        assert.deepEqual(track.stops.map(s=>s.uid),all.filter(s=>!skip.includes(s.uid)).map(s=>s.uid))
        if(!skip.length)assert.deepEqual(route.nodes,r.nodes)
        // Every unselected service location retains a clear zone. The two
        // transit-only points (atrium and cafe) may still be passed on foot.
        const skipped=optional.filter(n=>n.wait&&skip.includes(n.uid))
        for(const n of skipped)for(let j=1;j<track.points.length;j++){
          const a=track.points[j-1],b=track.points[j]
          const dx=b.x-a.x,dy=b.y-a.y
          const t=Math.max(0,Math.min(1,((n.x-a.x)*dx+(n.y-a.y)*dy)/(dx*dx+dy*dy)))
          assert.ok(Math.hypot(n.x-a.x-t*dx,n.y-a.y-t*dy)>13,n.name)
        }
        close(p.end,p.start+p.queue+track.meters/route.speed+track.stops.reduce((sum,s)=>sum+s.wait,0))
        assert.ok(track.times.every((t,k)=>!k||t>=track.times[k-1]))
        assert.ok(track.meters<=trackFor(r).meters+.01)
        let first=0
        for(const s of track.stops){
          close(track.times[s.i],s.seconds)
          const pos=track.sample(s.seconds)
          close(pos.x,s.x);close(pos.y,s.y)
          if(s.wait)assert.equal(pos.status,'serving')
          if(s.i>first){
            const nodes=route.nodes.slice(first,s.i+1)
            const key=JSON.stringify(nodes)
            if(!seen.has(key)){
              seen.add(key)
              const part=trackFor({...route,nodes})
              assert.equal(intersections(part,expanded).size,0,'Wall or equipment collision: '+key)
              const inLeg=name=>nodes.some(n=>n.name===name)
              if(!inLeg('AI Investigation Room 2'))assert.equal(intersections(part,[[1103,500,1370,751]]).size,0)
              if(!inLeg('Exam Room 1')&&!inLeg('Exam Room 2'))assert.equal(intersections(part,[[1103,257,1370,402]]).size,0)
            }
          }
          first=s.i
        }
      }
    }
  }
  assert.equal(total,1280)
})
