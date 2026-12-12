import {trackFor,length} from './routes.js'

// Exact segment/rectangle test, including narrow walls between sampled points.
export function clear(a,b,blocks,pad) {
  const dx=b.x-a.x,dy=b.y-a.y
  for(const [l,t,r,d] of blocks) {
    if(Math.max(a.x,b.x)<l-pad || Math.min(a.x,b.x)>r+pad ||
       Math.max(a.y,b.y)<t-pad || Math.min(a.y,b.y)>d+pad) continue
    let near=0,far=1
    if(dx){
      near=Math.max(near,((dx>0?l-pad:r+pad)-a.x)/dx)
      far=Math.min(far,((dx>0?r+pad:l-pad)-a.x)/dx)
    }
    if(dy){
      near=Math.max(near,((dy>0?t-pad:d+pad)-a.y)/dy)
      far=Math.min(far,((dy>0?d+pad:t-pad)-a.y)/dy)
    }
    if(near<=far)return false
  }
  return true
}

// Interior door centres, the public aisle and approaches on both sides of
// the central AI desk. All coordinates use the source floor plan's viewBox.
const waypoints=[
  [394,609],[521,674],[900,674],[923,674],[965,675],[1000,675],[1032,674],
  [1075,674],[1075,543],[1075,464],[1075,442],[1103,582],[1134,582],
  [1134,639],[1204,639],[1246,597],[1350,597],[1350,476],[1332,476],
  [1136,442],[1149,434],[1162,476],[1162,354],[1332,352],[1343,434],
  [1423,434],[1460,474],[1611,474],[1625,454]
].map(([x,y])=>({x,y}))
const inside2=p=>p.room===2||(p.x>1103&&p.x<=1370&&p.y>=500&&p.y<751)
const networks=new WeakMap()

// Corner candidates make the router work for free floor positions as well
// as the original stops. Only fixed-object visibility is cached, never user
// positions, start times or station choices.
function network(blocks,avoidSecond,pad,extended) {
  let cache=networks.get(blocks)
  if(!cache){cache=new Map();networks.set(blocks,cache)}
  const key=(extended?'floor/':'')+(avoidSecond?'1/':'2/')+pad
  if(cache.has(key))return cache.get(key)
  // These limits describe the accessible region for a centre point rather
  // than solid walls. Do not inflate the virtual room boundary twice.
  const floorGap=[1374+pad,504+pad,2168,974]
  const room2=[1103.01+pad,500+pad,1370,751]
  const solids=blocks.concat([floorGap],avoidSecond?[room2]:[])
  const anchors=[]
  function add(p){
    if(clear(p,p,solids,pad))anchors.push(p)
  }
  waypoints.forEach(add)
  if(extended){
    for(const [x,y] of [[325,609],[381,609],[394,648],[417,668],[472,668],[472,601],
        [521,601],[556,674],[576,674],[728,674],[858,674],[1625,454]])add({x,y})
  }
  // Allow a rounded bend to shave off a few pixels without clipping the desk.
  const margin=pad>5?pad+5:pad+.1
  for(const [l,t,r,d] of blocks){
    if(!extended&&(r<875||l>1380||d<320||t>751))continue
    for(const x of [l-margin,r+margin])for(const y of [t-margin,d+margin]){
      if(extended?x>=255&&x<=1740&&y>=271&&y<=741:x>=855&&x<=1400&&y>=300&&y<=741)add({x,y})
    }
  }
  const edges=anchors.map(()=>new Int8Array(anchors.length))
  function visible(i,j){
    if(!edges[i][j]){
      edges[i][j]=edges[j][i]=clear(anchors[i],anchors[j],solids,pad)?1:-1
    }
    return edges[i][j]===1
  }
  const result={solids,anchors,visible}
  cache.set(key,result)
  return result
}

function grazes(a,b,skipped){
  const x=b.x-a.x,y=b.y-a.y
  return skipped.some(p=>{
    const u=Math.max(0,Math.min(1,((p.x-a.x)*x+(p.y-a.y)*y)/(x*x+y*y||1)))
    return (p.x-a.x-u*x)**2+(p.y-a.y-u*y)**2<14**2
  })
}

// A* over a continuous visibility graph, with a small cost for extra turns.
// Skipped devices are not obstacles, but the main aisle is preferred.
function search(a,b,skipped,net,pad){
  const {anchors,visible,solids}=net
  if(!clear(a,a,solids,pad)||!clear(b,b,solids,pad))return
  if(clear(a,b,solids,pad)&&!grazes(a,b,skipped))return []
  const from=anchors.length,to=from+1,points=[...anchors,a,b]
  const closed=new Uint8Array(points.length),prev=new Int32Array(points.length)
  const cost=new Float64Array(points.length).fill(Infinity)
  const estimate=points.map(p=>length(p,b))
  cost[from]=0
  for(;;){
    let i=-1,best=Infinity
    for(let j=0;j<points.length;j++){
      if(!closed[j] && cost[j]+estimate[j]<best){
        i=j;best=cost[j]+estimate[j]
      }
    }
    if(i===-1)return
    if(i===to){
      const result=[]
      for(let k=prev[to];k!==from;k=prev[k])result.push(points[k])
      return result.reverse()
    }
    closed[i]=1
    for(let j=0;j<points.length;j++){
      if(closed[j])continue
      const u=points[i],v=points[j]
      let c=cost[i]+length(u,v)+2
      if(c>=cost[j])continue
      if(i<from&&j<from?!visible(i,j):!clear(u,v,solids,pad))continue
      if(grazes(u,v,skipped))c+=34
      if(c<cost[j]){cost[j]=c;prev[j]=i}
    }
  }
}

function safeCurve(nodes,solids,pad){
  const {points}=trackFor({nodes,speed:1})
  return points.every((p,i)=>!i||clear(points[i-1],p,solids,pad))
}
function connect(a,b,skipped,blocks){
  const avoidSecond=!inside2(a)&&!inside2(b)
  for(const pad of [10,8.1,4,0]){
    const net=network(blocks,avoidSecond,pad,a.manual||b.manual)
    const path=search(a,b,skipped,net,pad)
    if(!path)continue
    const bends=path.map(({x,y})=>({x,y,color:a.color,wait:0,name:''}))
    if(safeCurve([a,...bends,b],net.solids,Math.min(8,pad)))return bends
    // Keep exact corners for unusually tight openings instead of smoothing
    // a path through the corner of a cabinet.
    return bends.flatMap(n=>[n,{...n}])
  }
  // Invalid manual point inside a solid. Let the editor flag the intersection.
  return []
}

// The returned intermediate nodes retain original object identity for manual
// controls, so deviceTrack can map the generated geometry back to the editor.
export function deviceLeg(leg,blocks){
  const a=leg[0],b=leg.at(-1),middle=leg.slice(1,-1)
  const skipped=middle.filter(n=>n.name)
  if(skipped.length||!middle.length)return connect(a,b,skipped,blocks)
  if(safeCurve(leg,blocks,8))return middle
  // Retain edited waypoints while repairing unsafe connections to a moved
  // device. Each generated bend can be edited via its parent segment.
  const result=[]
  for(let i=1;i<leg.length;i++){
    result.push(...connect(leg[i-1],leg[i],[],blocks))
    if(i<leg.length-1)result.push(leg[i])
  }
  if(safeCurve([a,...result,b],blocks,0))return result
  return result.flatMap(n=>[n,{...n}])
}
