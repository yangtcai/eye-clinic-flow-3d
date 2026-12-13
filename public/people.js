import {t as tr} from './i18n.js'
import {englishDefaults} from './legacy.js'
// Project migration for plans saved before multi-patient simulation was introduced.
import {readGate,gateError,reconcileGates} from './gates.js'
import {installDevices,readDevices} from './equipment.js'
import {uid,validate,initialProject} from './routes.js'
export const LIMIT=30
export const colourFor=i=>['#f05a26','#008e83','#7951d6','#2672df','#cc3770','#ae6a10','#2a8750','#475a99'][i]||
  '#'+[0,2,4].map(k=>Math.round((.435-.33*Math.cos((i*.381966+k/6)*2*Math.PI))*255).toString(16).padStart(2,'0')).join('')
export const number=i=>String(i+1).padStart(2,'0')
export const checkStop=n=>!!n.deviceId||(!n.consult&&/\b(test|check|screening|investigations?|acuity|pressure|fundus|ultrasound|angiography|octa?|fv|refraction|measurement|scan)\b|检查|筛查|眼压|视力|眼底|超声|造影|验光|测量|检测|体检/i.test(n.name))
export const optional=r=>r.nodes.slice(1,-1).filter(n=>n.name)
export const findRoute=(project,person)=>project.routes.find(r=>r.id===person.routeId)||project.routes[0]
export function makePerson(project,index,route=project.routes[0]){
  return {id:uid(),name:'Patient '+number(index),routeId:route.id,color:colourFor(index),speed:route.speed,start:0,skip:[...(route.defaultSkip||[])]}
}
export function checkSelection(route,p,names){
  const requested=new Set(names)
  p.skip=optional(route).filter(n=>checkStop(n)?!requested.has(n.name):p.skip.includes(n.uid)).map(n=>n.uid)
}
export function choosePatientRoute(project,p,r){
  const old=findRoute(project,p)
  const skipped=new Set(old.nodes.filter(n=>p.skip.includes(n.uid)).map(n=>n.name))
  p.routeId=r.id
  p.skip=r.defaultSkip?[...r.defaultSkip]:optional(r).filter(n=>skipped.has(n.name)).map(n=>n.uid)
}
export function example(project){
  const r=project.routes[0]
  const people=[r,r,project.routes.find(r=>r.id==='review2')||project.routes[2]||r].map((route,i)=>makePerson(project,i,route))
  const checks=optional(r).filter(checkStop).map(n=>n.name)
  if(checks.length>=2){
    checkSelection(r,people[0],checks.slice(0,1))
    checkSelection(r,people[1],checks.slice(0,2))
  }
  const third=findRoute(project,people[2])
  if(checks.length>=3)checkSelection(third,people[2],optional(third).filter(checkStop).map(n=>n.name).filter(s=>s!==checks[0]&&s!=='FV'&&s!=='Fluorescein Angiography'))
  return people
}
function ensureIds(project){
  for(const r of project.routes)for(const n of r.nodes)if(!n.uid)n.uid=uid()
}
export function stations(project){
  const map=new Map()
  for(const r of project.routes)for(const n of optional(r))if(!map.has(n.name)||n.wait>map.get(n.name))map.set(n.name,n.wait)
  return map
}
export function normalize(project,notify){
  ensureIds(project)
  installDevices(project)
  for(const r of project.routes)if(r.defaultSkip){
    const ids=new Set(optional(r).map(n=>n.uid))
    r.defaultSkip=r.defaultSkip.filter(k=>ids.has(k))
  }
  if(!project.people?.length)project.people=example(project)
  for(const p of project.people){
    const r=findRoute(project,p)
    if(p.routeId!==r.id){p.routeId=r.id;p.skip=[...(r.defaultSkip||[])]}
    const ids=new Set(optional(r).map(n=>n.uid))
    p.skip=p.skip.filter(s=>ids.has(s))
  }
  reconcileGates(project,notify)
  const entries=stations(project)
  if(!project.capacity)project.capacity=Object.fromEntries([['Pre-consultation',3],['Waiting Area',3],['Visual Acuity',2]])
  for(const key of ['capacity','durations']){
    project[key]=Object.fromEntries(Object.entries(project[key]||{}).filter(([name])=>entries.has(name)))
  }
  return project
}
export function readPlan(data,blocks=[]){
  const project=validate(data)
  readDevices(project,data.devices,blocks)
  const fail=()=>{throw Error(tr('Invalid group simulation settings.','多人模拟设置无效。'))}
  ensureIds(project)
  if(data.people!==undefined){
    if(!Array.isArray(data.people)||!data.people.length||data.people.length>LIMIT)fail()
    const seen=new Set()
    project.people=data.people.map(p=>{
      if(!p||typeof p.id!=='string'||!/^[a-zA-Z0-9_-]{1,40}$/.test(p.id)||seen.has(p.id))fail()
      seen.add(p.id)
      if(typeof p.name!=='string'||!p.name.trim()||p.name.length>24||typeof p.color!=='string'||!/^#[\da-f]{6}$/i.test(p.color))fail()
      if(!project.routes.some(r=>r.id===p.routeId)||!Number.isFinite(p.speed)||p.speed<.3||p.speed>3||
          !Number.isInteger(p.start)||p.start<0||p.start>86400||!Array.isArray(p.skip)||p.skip.length>400||!p.skip.every(k=>typeof k==='string'))fail()
      return {id:p.id,...(p.gate===undefined?{}:{gate:readGate(p.gate)}),name:p.name.trim(),routeId:p.routeId,color:p.color,speed:p.speed,start:p.start,skip:[...new Set(p.skip)]}
    })
  }
  for(const key of ['capacity','durations']){
    if(data[key]===undefined)continue
    const record=data[key]
    if(!record||typeof record!=='object'||Array.isArray(record))fail()
    const [min,max]=key==='capacity'?[1,LIMIT]:[0,600]
    const items=Object.entries(record)
    if(items.some(([k,v])=>!k||k.length>24||!Number.isInteger(v)||v<min||v>max))fail()
    project[key]=Object.fromEntries(items)
  }
  englishDefaults(project)
  if(project.people?.some(p=>gateError(project,p)))throw Error(tr('Release rules contain a cycle or refer to an unavailable stop.','放行条件存在循环依赖，或引用了不可用的站点。'))
  return normalize(project)
}
export function forEngine(project){
  const durations=project.durations
  return {...project,routes:project.routes.map(r=>({...r,nodes:r.nodes.map((n,i)=>
    i>0&&i<r.nodes.length-1&&n.name&&Object.hasOwn(durations,n.name)?{...n,wait:durations[n.name]}:n)}))}
}
export const defaultPlan=()=>normalize(initialProject())
