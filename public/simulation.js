// Personal itineraries and a deterministic, seekable, continuous-time simulation.
import {trackFor, length} from './routes.js'
import {clear,deviceLeg} from './device-path.js'

// The unselected second examination room can be bypassed through the north
// corridor even in a project containing only a single extended route.
const corridor = [[1075,674],[1075,464],[1136,442],[1162,476],[1332,476],[1343,434],[1423,434]]
  .map(([x,y])=>({x,y}))

// Replace only a leg containing skipped stops. Keep every hand-edited bend on
// other legs, including the exact route into and out of selected stations.
function bypass(leg,blocks) {
  const a=leg[0],b=leg.at(-1)
  // Do not route a patient through the equipment aisle of the secondary
  // examination room just because it is a few pixels shorter.
  const inSecond=p=>p.x>1103&&p.x<1370&&p.y>500&&p.y<751
  if(!inSecond(a)&&!inSecond(b)&&leg.slice(1,-1).some(v=>v.name&&inSecond(v))){
    blocks=[...blocks,[1103,500,1370,751]]
  }
  const bend=({x,y,color=a.color})=>({x,y,color,name:'',wait:0})
  const skipped=leg.slice(1,-1).filter(v=>v.name&&v.wait>0)
  const original=leg.slice(1,-1).map(bend)
  const candidates=[a,b,...original]
  // Retain local door approaches as candidates. A long diversion to this wing
  // is inappropriate for a custom leg located elsewhere on the floor.
  for(const p of corridor)if(leg.some(v=>length(p,v)<200))candidates.push(p)
  const n=candidates.length
  const seen=new Set()
  // Visibility graph search. Prefer an existing bend over passing directly
  // through a skipped station when it is needed only as an alternative corner.
  // A straight diagonal between two adjacent examination desks can graze
  // the skipped desk. Prefer staying in the aisle until the final approach.
  function grazes(from,to){
    const x=to.x-from.x,y=to.y-from.y
    return skipped.some(v=>{
      const t=Math.max(0,Math.min(1,((v.x-from.x)*x+(v.y-from.y)*y)/(x*x+y*y||1)))
      return (v.x-from.x-t*x)**2+(v.y-from.y-t*y)**2<13**2
    })
  }
  function shortest(pad) {
    const prev=new Int32Array(n).fill(-1),cost=new Float64Array(n).fill(Infinity)
    cost[0]=0
    seen.clear()
    for(;;){
      let i=-1,best=Infinity
      for(let j=0;j<n;j++)if(!seen.has(j)){
        const estimate=cost[j]+length(candidates[j],b)
        if(estimate<best){i=j;best=estimate}
      }
      if(i===-1)return
      if(i===1){
        const path=[]
        for(let j=prev[1];j>0;j=prev[j])path.push(bend(candidates[j]))
        return path.reverse()
      }
      seen.add(i)
      for(let j=1;j<n;j++)if(!seen.has(j)){
        const penalty=j>=2 && j<leg.length && leg[j-1].name ? 80 : 0
        let value=cost[i]+length(candidates[i],candidates[j])+penalty
        if(value<cost[j]&&grazes(candidates[i],candidates[j]))value+=24
        if(value<cost[j] && clear(candidates[i],candidates[j],blocks,pad)){
          cost[j]=value;prev[j]=i
        }
      }
    }
  }
  // Verify the actual rounded curve too, since a right-angle shortcut can cut
  // the corner of a cabinet. A narrow edited doorway may require less margin.
  const valid=path=>{
    const {points}=trackFor({nodes:[a,...path,b],speed:1})
    return points.every((p,i)=>!i||clear(points[i-1],p,blocks,0))
  }
  for(const pad of [10,4,0]){
    const path=shortest(pad)
    if(path && valid(path))return path
  }
  if(valid(original))return original
  // A skipped named stop used to be a hard corner. Double its anonymous
  // control point so trackFor preserves that corner instead of smoothing it.
  return original.flatMap((v,i)=>leg[i+1].name?[v,{...v}]:[v])
}

const manual=n=>!n.name&&n.manual===true
const autoStop=n=>n.deviceId||n.consult||n.manual
function itinerary(route,person,blocks,cache){
  const skip=new Set(person.skip||[]),source=route.nodes
  const nodes=[source[0]]
  let left=0,skipped=false
  for(let i=1;i<source.length;i++){
    const node=source[i]
    if(!node.name && !manual(node) && i!==source.length-1)continue
    if(node.name && i!==source.length-1 && skip.has(node.uid)){skipped=true;continue}
    const devices=source.slice(left,i+1).some(autoStop)
    if(skipped||devices){
      const key=route.id+':'+left+':'+i
      if(!cache.has(key))cache.set(key,(devices?deviceLeg:bypass)(source.slice(left,i+1),blocks))
      nodes.push(...cache.get(key))
    }else nodes.push(...source.slice(left+1,i))
    nodes.push(node)
    left=i;skipped=false
  }
  return {...route,speed:person.speed??route.speed,nodes:nodes.map(n=>({...n}))}
}

// Standalone draft. Original controls retain uid, generated anonymous bends
// have no uid and can be distinguished from manually placed waypoints.
export function personalNodes(route,person,blocks=[]){
  return itinerary(route,person,blocks,new Map()).nodes
}

function remap(track,positions,indices){
  track.times=positions.map(i=>track.times[i])
  for(const stop of track.stops)stop.i=indices[stop.i]
  for(const point of track.points)if(point.i>=0)point.i=indices[point.i]
  return track
}

// Manual waypoints are traversed exactly. Coincident controls prevent the
// corner smoother from cutting through this explicit point. These duplicates
// never enter the editable route, the saved plan or the service queue.
function controlTrack(route){
  if(!route.nodes.some(manual))return trackFor(route)
  const nodes=[],indices=[],positions=[]
  route.nodes.forEach((n,i)=>{
    positions.push(nodes.length)
    indices.push(i);nodes.push(n)
    if(manual(n)){indices.push(i);nodes.push(n)}
  })
  return remap(trackFor({...route,nodes}),positions,indices)
}

// Single-patient preview with auto-routed device connections. The editor
// addresses the original controls, not the intermediate navigation points.
export function deviceTrack(route,blocks=[]){
  const source=route.nodes
  if(!source.some(autoStop))return trackFor(route)
  const nodes=[source[0]],indices=[0],positions=[0]
  let left=0
  for(let i=1;i<source.length;i++){
    if(!source[i].name&&!manual(source[i])&&i<source.length-1)continue
    const leg=source.slice(left,i+1)
    const middle=leg.some(autoStop)?deviceLeg(leg,blocks):leg.slice(1,-1)
    let idx=left
    for(const n of middle){
      if(n===source[idx+1])positions[++idx]=nodes.length
      indices.push(idx);nodes.push(n)
    }
    positions[i]=nodes.length
    indices.push(i);nodes.push(source[i]);left=i
  }
  return remap(controlTrack({...route,nodes}),positions,indices)
}

// Resolve a dependency against the other person's *selected* itinerary.
// A schedule event is known once its target has reserved a seat, even when
// that reservation starts later than the current simulation event.
function dependency(gate,ids,patients){
  const who=ids.get(gate.who)
  if(who===undefined)return
  const stops=patients[who].track.stops
  const index=gate.after==='exit'?stops.length-1:
    gate.after==='consult'?stops.findLastIndex(n=>n.consult):
    stops.findIndex(n=>n.uid===gate.stopUid)
  if(index>=0)return {who,index}
}

function eligible(gate,source,cursor,patients){
  let release
  if(gate.after==='delay')release=gate.from
  else if(gate.after==='manual')release=gate.releasedAt
  else if(source&&cursor[source.who]>source.index){
    const s=patients[source.who].track.stops[source.index]
    release=s.seconds+s.wait
  }
  return Number.isFinite(release)?Math.max(gate.from,release+(gate.delay??0)):Infinity
}

// Process the earliest eligible station request globally, breaking ties by
// original patient order. A closed gate never reserves a seat or prevents
// independent patients reaching their own milestones.
function schedule(patients,project){
  const pools=new Map(),cursor=patients.map(()=>0)
  const ids=new Map(project.people.map((person,i)=>[person.id,i]))
  const sources=patients.map(({gate})=>gate&&dependency(gate,ids,patients))
  for(;;){
    let who=-1,arrival=Infinity
    for(let j=0;j<patients.length;j++){
      const p=patients[j],s=p.track.stops[cursor[j]]
      if(!s)continue
      let next=p.start+s.seconds+p.queue
      if(p.gate?.stop===cursor[j]){
        p.gate.from=next
        next=eligible(p.gate,sources[j],cursor,patients)
      }else if(p.gate?.at==='pre')next+=p.hold
      if(next<arrival){arrival=next;who=j}
    }
    if(who<0)break
    const p=patients[who],k=cursor[who]++,s=p.track.stops[k]
    if(p.gate?.stop===k){
      p.gate.until=arrival
      p.hold=arrival-p.gate.from
      if(p.gate.at==='entry')p.start=arrival
    }
    s.arrival=arrival;s.seconds=arrival;s.queue=0
    if(s.wait<=0)continue
    if(!pools.has(s.name)){
      const slots=project.capacity?.[s.name]
      pools.set(s.name,Array(Number.isInteger(slots)?Math.max(1,Math.min(slots,30)):1).fill(0))
    }
    const pool=pools.get(s.name)
    const free=Math.min(...pool)
    s.seconds=Math.max(free,arrival)
    s.queue=s.seconds-arrival
    pool[pool.indexOf(free)]=s.seconds+s.wait
    if(s.queue>0){
      // Existing physical queues include a short final walk to the chair.
      // A patient already held beside preconsultation is in that waiting
      // position at release, so the capacity wait starts at release itself.
      const prev=p.track.stops[k-1]
      const staged=p.gate?.at==='pre'&&p.gate.stop===k&&p.hold>0
      const approach=prev&&!staged?Math.min(.84,(s.meters-prev.meters)*.55)/p.route.speed:0
      s.queueStart=arrival-approach
      s.queueEnd=s.seconds-approach
      p.queue+=s.queue
    }
  }
  let seconds=0
  for(const [i,p] of patients.entries()){
    const {track,gate}=p
    if(cursor[i]===track.stops.length){
      p.end=p.start+track.seconds+p.queue+(gate?.at==='pre'?p.hold:0)
      seconds=Math.max(seconds,p.end)
      continue
    }
    p.blocked=true
    if(gate.at==='entry')p.start=null
    for(const s of track.stops.slice(cursor[i])){
      s.blocked=true;s.seconds=null;s.arrival=null;s.queue=0
    }
    // Leave a minute of playable time after the last unresolved arrival.
    seconds=Math.max(seconds,gate.from+60)
  }
  for(const p of patients){
    if(p.blocked){
      p.end=seconds
      p.hold=seconds-p.gate.from
    }
    finish(p)
  }
  return seconds
}

// Last index whose value is <= t within the scheduled part of a timeline.
function lastAt(list,key,t,hi=list.length){
  let lo=0
  while(lo<hi){
    const mid=(lo+hi)>>>1
    if(list[mid][key]<=t)lo=mid+1
    else hi=mid
  }
  return lo-1
}

function finish(p){
  const {track,start,route,gate}=p,{stops,points}=track
  const scheduled=p.blocked?gate.stop:stops.length
  const pre=gate?.at==='pre' && (p.blocked||p.hold>0)?stops[gate.stop]:null
  const previous=pre&&stops[gate.stop-1]
  // Reach a standby position just short of the preconsultation chair. Walk
  // the last fraction of a metre only when the chair is about to be free.
  const approach=previous?Math.min(.84/route.speed,(pre.meters-previous.meters)*.45/route.speed,
    p.blocked?Infinity:p.hold+pre.queue):0
  track.seconds=p.end
  let offset=start,next=0
  track.times=track.times.map((t,i)=>{
    const s=stops[next]
    if(s?.i===i){
      offset+=s.queue+(s===pre?p.hold:0)
      next++
      return s.seconds
    }
    if(s===pre){
      const left=gate.from-(offset+t)
      if(left<approach)return p.blocked?null:s.seconds-left
      if(left<2*approach)return gate.from-2*(left-approach)
    }
    if(s?.blocked&&s!==pre)return null
    return offset+t+(s?.queue>0&&offset+t>=s.queueStart?s.queue:0)
  })
  function at(meters,stop,status,move=status==='walking'){
    const j=Math.max(0,Math.min(points.length-2,lastAt(points,'meters',meters)))
    const a=points[j],b=points[j+1]||a
    const u=Math.max(0,Math.min(1,(meters-a.meters)/(b.meters-a.meters||1)))
    const dx=b.x-a.x,dy=b.y-a.y
    return {x:a.x+dx*u,y:a.y+dy*u,angle:Math.atan2(dx,dy),meters,stop,status,move,
      visible:status!=='pending'&&status!=='done'&&!(status==='holding'&&gate.at==='entry')}
  }
  track.sample=t=>{
    if(gate?.at==='entry'&&t>=gate.from&&(p.blocked||t<gate.until))return at(0,0,'holding')
    if(start===null||t<start)return at(0,0,'pending')
    if(!p.blocked&&t>=p.end)return at(track.meters,stops.length-1,'done')
    if(pre&&(p.blocked||t<pre.seconds)&&t>=gate.from-2*approach){
      const arriving=t<gate.from
      const remaining=arriving?approach+(gate.from-t)*.5:
        p.blocked?approach:Math.min(approach,pre.seconds-t)
      const status=arriving?'walking':p.blocked||t<gate.until?'holding':'waiting'
      return at(Math.max(0,pre.meters-remaining*route.speed),arriving?gate.stop-1:gate.stop,
        status,arriving||remaining<approach)
    }
    const k=lastAt(stops,'seconds',t,scheduled)
    if(k<0)return at(0,0,'waiting')
    const s=stops[k],target=stops[k+1]
    if(t<s.seconds+s.wait || !target)return at(s.meters,k,'serving')
    const held=target.queue>0 && t>=target.queueStart
    const waiting=held&&t<target.queueEnd
    const elapsed=(waiting?target.queueStart:t)-(s.seconds+s.wait)-(held&&!waiting?target.queue:0)
    const meters=Math.min(target.meters,s.meters+Math.max(0,elapsed)*route.speed)
    return at(meters,held?k+1:k,waiting?'waiting':'walking')
  }
}

export function buildSimulation(project,blocks=[]){
  const routes=new Map(project.routes.map(r=>[r.id,r])),cache=new Map()
  const patients=project.people.map(person=>{
    const route=itinerary(routes.get(person.routeId),person,blocks,cache)
    const track=controlTrack(route)
    let gate=null
    if(person.gate){
      const stop=person.gate.at==='entry'?0:track.stops.findIndex(s=>s.name==='Pre-consultation')
      if(stop>=0)gate={...person.gate,stop,from:null,until:null}
    }
    return {route,track,start:person.start??0,end:0,queue:0,hold:0,blocked:false,gate}
  })
  const seconds=schedule(patients,project)
  return {patients,seconds,sample:t=>patients.map(p=>p.track.sample(t))}
}
