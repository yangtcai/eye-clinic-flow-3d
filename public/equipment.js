import {t} from './i18n.js'
import {aiRoomNames,uid,initialProject} from './routes.js'
import {validDevicePoint} from './device-map.js'

const defaults=[
  ['vision',1,'Visual Acuity',944,696,2],['pressure',1,'Eye Pressure',1015,691,2],
  ['fundus',1,'Fundus Exam',1050,543,3],['us',2,'Ultrasound',1144,582,4],
  ['fa',2,'Fluorescein Angiography',1175,668,4],['fv',2,'FV',1308,565,4],['octa',2,'OCTA',1250,658,4]
]
const key=/^[-A-Za-z0-9_]{1,40}$/
const nodeFor=({id,name,x,y,room,wait})=>({uid:uid(),deviceId:id,room,x,y,name,wait,color:room===1?0:2})
const consultation=i=>({uid:uid(),consult:i,x:i===1?1168:1306,y:i===1?334:336,name:'Exam Room '+i,wait:3,color:1})
const updateNode=(n,d)=>Object.assign(n,{name:d.name,wait:d.wait,room:d.room,deviceId:d.id,x:d.x,y:d.y})

// Convert the old single secondary-room stop only on the original layout.
// Preserve hand-drawn routes, custom stations and all existing skip choices.
export function installDevices(project){
  if(project.devices)return
  project.devices=defaults.map(([id,room,name,x,y,wait])=>({id,room,name,x,y,wait}))
  const first=project.devices.slice(0,3)
  const originals=initialProject().routes
  for(const r of project.routes){
    const a=r.nodes,i=a.findIndex(n=>n.name==='Fundus Exam'),j=a.findIndex(n=>n.name==='Café')
    const part=a.slice(i+1,j)
    const exam=part.find(n=>/^Exam Room [12]$/.test(n.name))
    const old=part.find(n=>n.name===aiRoomNames[2])
    if(i<1||j<=i||!exam||first.some(d=>!a.some(n=>n.name===d.name))||
        part.some(n=>n.name&&n!==exam&&n!==old))continue
    // Never overwrite a moved device, a custom waiting time, or a hand-
    // drawn bend in a file imported from the earlier editor.
    const reference=originals.find(v=>v.id===(old?'review'+exam.name.at(-1):'regular')).nodes
    const segment=reference.slice(reference.findIndex(n=>n.name==='Fundus Exam')+1,reference.findIndex(n=>n.name==='Café'))
    if(first.some(d=>{
      const n=a.find(n=>n.name===d.name)
      return n.x!==d.x||n.y!==d.y||n.wait!==d.wait
    })||segment.length!==part.length||segment.some((n,k)=>n.x!==part[k].x||n.y!==part[k].y||n.name!==part[k].name||n.wait!==part[k].wait))continue
    for(const d of first)updateNode(a.find(n=>n.name===d.name),d)
    const extra=project.devices.slice(3).map(nodeFor),other=consultation(exam.name==='Exam Room 1'?2:1)
    exam.consult=3-other.consult
    a.splice(i+1,j-i-1,...extra,...(exam.consult===1?[exam,other]:[other,exam]))
    r.defaultSkip=[other.uid,...(old?[]:extra.map(n=>n.uid))]
    for(const p of project.people||[])if(p.routeId===r.id){
      if(!old||p.skip.includes(old.uid))p.skip.push(...extra.map(n=>n.uid))
      p.skip.push(other.uid)
    }
  }
}

export function readDevices(project,list,blocks=[]){
  if(list===undefined){
    if(project.routes.some(r=>r.nodes.some(n=>n.deviceId)))throw Error(t('The equipment list is missing.','方案缺少设备清单。'))
    return
  }
  if(!Array.isArray(list)||list.length>398)throw Error(t('Invalid equipment list.','设备清单格式有误。'))
  const devices=[]
  for(const d of list){
    if(!d||typeof d.id!=='string'||!key.test(d.id)||devices.some(v=>v.id===d.id||v.name===d.name)||
       typeof d.name!=='string'||!d.name.trim()||d.name.trim()!==d.name||d.name.length>24||![1,2].includes(d.room)||
       !Number.isInteger(d.wait)||d.wait<0||d.wait>600||!validDevicePoint(d,d.room,devices,blocks))throw Error(t('Check the equipment details and location.','请检查设备信息和位置。'))
    const {id,name,x,y,room,wait}=d
    devices.push({id,name,x,y,room,wait})
  }
  for(const r of project.routes){
    const seen=new Set()
    for(const n of r.nodes){
      if(!n.deviceId)continue
      const d=devices.find(d=>d.id===n.deviceId)
      if(!d||seen.has(d.id)||n===r.nodes[0]||n===r.nodes.at(-1))throw Error(t('Invalid equipment stop.','设备停靠点无效。'))
      updateNode(n,d);seen.add(d.id)
    }
  }
  project.devices=devices
}

function insert(r,node){
  const a=r.nodes
  const last=a.findLastIndex(n=>n.deviceId&&n.room<=node.room)
  const before=a.findIndex(n=>n.room>node.room||n.consult||n.name==='Café')
  a.splice(last>=0?last+1:before>0?before:a.length-1,0,node)
}
// Empty drawings expose all devices and both consultations as optional stops.
export function offerStops(project,r){
  const a=r.nodes,added=[]
  for(const d of project.devices)if(!a.some(n=>n.deviceId===d.id)){
    const n=nodeFor(d)
    insert(r,n);added.push(n.uid)
  }
  for(const i of [1,2])if(!a.some(n=>n.consult===i)){
    const n=consultation(i),next=a.findIndex(v=>v.consult>i||v.name==='Café')
    a.splice(next>0?next:a.length-1,0,n);added.push(n.uid)
  }
  return added
}

export function saveDevice(project,d,capacity){
  const item=project.devices.find(e=>e.id===d.id)
  if(typeof d.name!=='string'||!d.name.trim()||d.name.length>24)throw Error(t('Enter an equipment name of 1 to 24 characters.','设备名称需包含 1 至 24 个字符。'))
  d={...d,name:d.name.trim()}
  if(project.devices.some(e=>e.id!==d.id&&e.name===d.name)||project.routes.some(r=>r.nodes.some(n=>n.deviceId!==d.id&&n.name===d.name)))
    throw Error(t('Another device or stop uses this name. Choose a different name.','已有同名设备或站点，请换一个名称。'))
  if(!Number.isInteger(capacity)||capacity<1||capacity>30||!Number.isInteger(d.wait)||d.wait<0||d.wait>600)
    throw Error(t('Check the capacity and time per patient.','请检查同时接待人数及单人用时。'))
  if(![1,2].includes(d.room)||!validDevicePoint(d,d.room,project.devices))throw Error(t('Choose a clear spot inside the room.','请在室内空白处选择停靠点。'))
  if(!item&&(project.devices.length>=398||project.routes.some(r=>r.nodes.length>=400)))
    throw Error(t('Remove some points first. Each route can have up to 400 points.','每条路线最多容纳 400 个节点，请先精简站点或拐点。'))
  if(item){
    delete project.capacity[item.name];delete project.durations[item.name]
    Object.assign(item,d)
    for(const r of project.routes)for(const n of r.nodes)if(n.deviceId===d.id)updateNode(n,d)
  }else{
    project.devices.push(d)
    for(const r of project.routes){
      const n=nodeFor(d)
      insert(r,n)
      r.defaultSkip??=[]
      r.defaultSkip.push(n.uid)
      for(const p of project.people)if(p.routeId===r.id)p.skip.push(n.uid)
    }
  }
  project.capacity={...project.capacity,[d.name]:capacity}
}

export function removeDevice(project,id){
  const d=project.devices.find(v=>v.id===id)
  if(!d)return
  project.devices=project.devices.filter(v=>v!==d)
  delete project.capacity[d.name];delete project.durations[d.name]
  for(const r of project.routes)r.nodes=r.nodes.filter(n=>n.deviceId!==id)
}
