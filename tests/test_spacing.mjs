// Run with Node 22+. Use the same geometry as the app, without creating a renderer.
import assert from 'node:assert/strict'
import {readFile} from 'node:fs/promises'
import {createSpacing} from '../public/spacing.js'
import {initialProject,trackFor} from '../public/routes.js'

const three=new URL('../public/vendor/build/three.module.min.js',import.meta.url)
const source=await readFile(new URL('../public/building.js',import.meta.url),'utf8')
const js=source.replace("'three'",JSON.stringify(three.href))
const {createBuilding}=await import('data:text/javascript;base64,'+Buffer.from(js).toString('base64'))
const {obstacles}=createBuilding()
const dist=(a,b)=>Math.hypot(a.x-b.x,a.y-b.y)
const walk=trackFor(initialProject().routes[0])
const entry={...walk.sample(0),visible:true,status:'walking'}
const hidden={...entry,visible:false,status:'pending'}
const layout=createSpacing(obstacles)
assert.deepEqual(layout([entry]),[entry])
assert.deepEqual(layout([entry,hidden]),[entry,hidden])
for(const n of [2,3,8,30]){
  const samples=Object.freeze(Array.from({length:n},(_,id)=>Object.freeze({...entry,id})))
  const a=layout(samples,.05,true)
  if(n<=3)assert.ok(a.every((p,i)=>Math.abs(p.x-entry.x)<=28&&(!i||p.x>a[i-1].x)))
  assert.deepEqual(a,layout(samples,.05))
  assert.deepEqual(a,layout(samples,.05,true))
  let prev=a
  for(let time=0;time<walk.seconds;time+=.05){
    const sample=walk.sample(time)
    const crowd=layout(samples.map(s=>({...s,...sample})),.05)
    for(let i=0;i<n;i++){
      const p=crowd[i]
      assert.equal(p.id,i)
      assert.equal(p.meters,sample.meters)
      assert.ok(!obstacles.some(([l,t,r,b])=>p.x>=l&&p.x<=r&&p.y>=t&&p.y<=b))
      if(n<=3)assert.ok(dist(prev[i],p)<9)
      for(let j=0;j<i;j++)assert.ok(dist(crowd[j],p)>(n<=3?23:9))
    }
    prev=crowd
  }
}
const pass=createSpacing([])
let last
for(let x=-60;x<=60;x++){
  const pair=pass([{...entry,x},{...entry,x:-x,angle:-entry.angle}],.025)
  if(last)assert.ok(dist(last,pair[0])<3)
  assert.ok(dist(...pair)>25)
  last=pair[0]
}
assert.ok(dist(last,{...entry,x:60})<1)
console.log('Spacing passed for hidden, solo, 2, 3, 8 and 30 walkers, pauses, seeks and head-on passing.')
