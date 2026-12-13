import {t as tr} from './i18n.js'
import {uid} from './routes.js'
import {personalNodes} from './simulation.js'
import {offerStops} from './equipment.js'
import {findRoute} from './people.js'

export function uniqueName(project,name,except){
  const base=name.trim().slice(0,40)||'Custom Route'
  let title=base,i=1
  while(project.routes.some(r=>r.id!==except&&r.name===title)){
    const tail=' '+(++i)
    title=base.slice(0,40-tail.length)+tail
  }
  return title
}

// Use an isolated draft. Moving a stop cannot modify another person's template.
// Only an existing private route with one remaining user can be updated in place.
export function startDraft(project,p,action,blocks,title,empty=false){
  const source=findRoute(project,p)
  const reuse=action!=='new'&&source.owner===p.id&&!project.people.some(v=>v!==p&&v.routeId===source.id)
  if(!reuse&&project.routes.length>=50)throw Error(tr('This plan already has 50 routes. Remove an unused route first.','已有 50 条动线，请先移除一条不用的动线。'))
  const name=uniqueName(project,title||(reuse?source.name:p.name+' · Route'),reuse?source.id:null)
  if(action==='post'){
    const boundary=source.nodes.findLastIndex(n=>n.consult&&!p.skip.includes(n.uid))
    if(boundary<0)throw Error(tr('Select an exam room for this patient first.','请先为该患者选择诊室。'))
    const last=source.nodes.findLastIndex(n=>n.consult)
    const prefix=source.nodes.slice(0,last+1).map(n=>({...n}))
    const tail=source.nodes.slice(last+1).filter(n=>!p.skip.includes(n.uid)).map(n=>({...n}))
    // Preview starts with the act of leaving. Consultation itself remains in
    // the untouched prefix with its original duration and capacity.
    const nodes=[{...source.nodes[boundary],wait:0,color:1},...tail]
    if(nodes.length<2)throw Error(tr('Add an exit after the exam room.','请在诊室后添加出口。'))
    const route={nodes,name,id:reuse?source.id:uid(),owner:p.id,speed:p.speed}
    return {source,p,reuse,route,empty:false,action,prefix,initial:JSON.stringify(route)}
  }
  const nodes=empty?[{...source.nodes[0],manual:true},{...source.nodes.at(-1),manual:true}]:personalNodes(source,p,blocks)
  for(const n of nodes)if(!n.uid){n.uid=uid();n.generated=true}
  const route={nodes,name,id:reuse?source.id:uid(),owner:p.id,speed:p.speed}
  return {source,p,reuse,route,empty,action,initial:JSON.stringify(route)}
}

export function finishDraft(project,draft){
  const {source,p,reuse,route,empty}=draft
  const name=uniqueName(project,route.name,reuse?route.id:null)
  if(draft.action!=='new'&&draft.initial===JSON.stringify(route))return false
  // Preserve the unchecked choices for future edits. Insert them immediately
  // before the next surviving control without replacing new user waypoints.
  const nodes=route.nodes.filter(n=>!n.generated||n.name||n.manual).map(n=>{
    const {generated,...point}=n
    return point
  })
  const skip=[]
  if(draft.prefix){
    nodes.splice(0,1,...draft.prefix)
    const keep=new Set(draft.prefix.map(n=>n.uid))
    skip.push(...p.skip.filter(id=>keep.has(id)))
  }else if(!empty){
    const omitted=new Set(p.skip)
    let anchor=nodes.length-1
    for(let i=source.nodes.length-2;i>0;i--){
      const n=source.nodes[i],k=nodes.findIndex(v=>v.uid===n.uid)
      if(k>0)anchor=k
      else if(n.name&&omitted.has(n.uid)){
        nodes.splice(anchor,0,{...n});skip.push(n.uid)
      }
    }
  }
  const result={id:route.id,owner:p.id,name,speed:route.speed,nodes}
  skip.push(...offerStops(project,result))
  result.defaultSkip=[...skip]
  if(nodes.length>400)throw Error(tr('Remove some points. Each route can have up to 400 points, including optional stops.','每条动线最多有 400 个点（含可选站点），请先移除一些点位。'))
  if(!nodes.some(n=>n.x!==nodes[0].x||n.y!==nodes[0].y))throw Error(tr('Place at least two points at different locations.','请至少设置两个位置不同的点。'))
  if(reuse)project.routes[project.routes.indexOf(source)]=result
  else project.routes.push(result)
  p.routeId=result.id;p.skip=skip;p.speed=result.speed
  return true
}
