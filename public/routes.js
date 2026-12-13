import {t as tr} from './i18n.js'
// World dimensions are approximate, derived from the original CAD grid.
// Store the coordinates in the original 2168 x 974 viewBox, including bend handles.
export const SCALE = 34.15
export const aiRoomNames = Object.freeze({1:'AI Screening Room 1',2:'AI Investigation Room 2'})
export const palette = ['#1464f6','#009d83','#ec761e','#8656cd','#d84b75']
export const uid = () => Math.random().toString(36).slice(2,11)
const arrival = [
  [280,609,'Entrance'],[394,609],[394,648],[417,668],[449,668,'Pre-consultation',2],[472,668],
  [472,601,'Waiting Area',2],[521,601],[521,674],[728,674,'Atrium'],[926,674],
  [944,696,'Visual Acuity',2],[963,675],[1000,675],[1015,691,'Eye Pressure',2],[1032,674],
  [1075,674],[1075,543],[1050,543,'Fundus Exam',3]
]
const to1 = [[1075,518],[1075,442],[1136,442],[1136,349],[1168,334,'Exam Room 1',3]]
const extra = [[1060,551],[1060,582],[1134,582],[1134,639],[1204,639],[1246,597],
  [1285,597,aiRoomNames[2],4],[1350,597],[1350,476],[1332,476]]
const review1 = [[1162,476],[1162,354],[1168,334,'Exam Room 1',3]]
const review2 = [[1332,352],[1306,336,'Exam Room 2',3]]
const exit1 = [[1149,347],[1149,434]]
const exit2 = [[1343,354],[1343,434]]
const leave = [[1423,434],[1460,474],[1535,474,'Café'],[1611,474],[1625,454],[1700,454,'Courtyard Exit']]
export function initialProject(){
  function route(id,name, list) {
    return {id,name,speed:1.2,nodes:list.map(([x,y,name='',wait=0],i)=>({
      x,y,name,wait,color:i < arrival.length-1?0:id==='regular'||i>=list.length-leave.length-2?1:2
    }))}
  }
  return {version:1,routes:[
    route('regular','Standard Screening',[...arrival,...to1,...exit1,...leave]),
    route('review1','Full Route · Room 1',[...arrival,...extra,...review1,...exit1,...leave]),
    route('review2','Full Route · Room 2',[...arrival,...extra,...review2,...exit2,...leave])
  ]}
}
export function validate(data){
  const invalid=()=>{throw Error(tr('Invalid plan. Select a JSON file exported by this simulator.','方案无效，请选择本模拟器导出的 JSON 文件。'))}
  if(!data || data.version!==1 || !Array.isArray(data.routes)||data.routes.length<1||data.routes.length>50)invalid()
  const ids=new Set()
  function str(s,max){if(typeof s!=='string'||s.length>max)invalid(); return s.trim()}
  function num(n,min,max){if(!Number.isFinite(n)||n<min||n>max)invalid();return n}
  return {version:1,routes:data.routes.map(route=>{
    const {id,name,speed,nodes}=route
    if(!/^[a-zA-Z0-9_-]{1,40}$/.test(id)||ids.has(id)||!str(name,40)||!Array.isArray(nodes)||nodes.length<2||nodes.length>400)invalid()
    ids.add(id)
    const keys=new Set()
    const checked=nodes.map(({x,y,name,wait,color,uid,deviceId,room,consult,manual})=>{
      if(uid!==undefined){
        if(typeof uid!=='string'||!/^[-A-Za-z0-9_]{1,40}$/.test(uid)||keys.has(uid))invalid()
        keys.add(uid)
      }
      if(!Number.isInteger(color))invalid()
      if(deviceId!==undefined&&(typeof deviceId!=='string'||!/^[-A-Za-z0-9_]{1,40}$/.test(deviceId)||![1,2].includes(room)))invalid()
      if(consult!==undefined&&(![1,2].includes(consult)||deviceId))invalid()
      return {uid,...(deviceId?{deviceId,room}:{}),...(consult?{consult}:{}),...(manual===true?{manual:true}:{}),x:num(x,0,2168),y:num(y,0,974),name:str(name,24),wait:num(wait,0,600),color:num(color,0,palette.length-1)}
    })
    if(!checked[0].name||!checked.at(-1).name||checked.every(n=>n.x===checked[0].x&&n.y===checked[0].y))invalid()
    const {defaultSkip,owner}=route
    if(defaultSkip!==undefined&&(!Array.isArray(defaultSkip)||defaultSkip.length>400||defaultSkip.some(s=>typeof s!=='string')))invalid()
    if(owner!==undefined&&(typeof owner!=='string'||!/^[-A-Za-z0-9_]{1,40}$/.test(owner)))invalid()
    return {id,...(defaultSkip?{defaultSkip}:{}),...(owner?{owner}:{}),name:name.trim(),speed:num(speed,.3,3),nodes:checked}
  })}
}
export const length = (a,b)=>Math.hypot(b.x-a.x,b.y-a.y)
const mix=(a,b,t)=>({x:a.x+(b.x-a.x)*t,y:a.y+(b.y-a.y)*t})
// Round ordinary bends without overshooting named stops. Time is based on arc length.
export function trackFor(route){
  const {nodes,speed}=route
  const points=[],stops=[],steps=[],times=[]
  let meters=0, seconds=0
  function add(p,i) {
    const a=points.at(-1),b={x:p.x,y:p.y,i,meters}
    if(a) {
      const ds=length(a,b)/SCALE
      if(ds<.00001)return
      const start=seconds
      b.meters=meters+=ds
      seconds+=ds/speed
      steps.push({start,end:seconds,a,b,move:true})
    }
    points.push(b)
  }
  nodes.forEach((v,i)=>{
    const a=nodes[i-1],b=nodes[i+1]
    if(v.name||!a||!b) {
      add(v,i-1)
      const p=points.at(-1)
      times[i]=seconds
      stops.push({i,seconds,meters,...v})
      if(v.wait>0) {
        steps.push({start:seconds,end:seconds+=v.wait,a:p,b:p,move:false})
      }
    }else{
      const r=Math.min(17,length(v,a)*.48,length(v,b)*.48)
      const from=mix(v,a,r/(length(v,a)||1)), to=mix(v,b,r/(length(v,b)||1))
      add(from,i-1)
      for(let j=1;j<=8;j++){
        const t=j/8
        add(mix(mix(from,v,t),mix(v,to,t),t),j<=4?i-1:i)
        if(j===4)times[i]=seconds
      }
    }
  })
  function sample(time){
    const t=Math.min(seconds,Math.max(0,time))
    let k=steps.findIndex(s=>s.end>t)
    if(k<0)k=steps.length-1
    const step=steps[k]
    if(!step)return {...nodes[0],meters:0,angle:0,move:false,stop:0}
    const {a,b,start,end,move}=step, f=(t-start)/(end-start)
    const line=move?step:steps.slice(k+1).find(s=>s.move)||steps.slice(0,k).reverse().find(s=>s.move)||step
    const angle=Math.atan2(line.b.x-line.a.x,line.b.y-line.a.y)
    let stop=0
    while(stop+1<stops.length&&stops[stop+1].seconds<=t+.00001)stop++
    return {...mix(a,b,f),meters:a.meters+(b.meters-a.meters)*f,angle,move:move&&t<seconds,stop}
  }
  return {points,stops,times,meters,seconds,sample}
}
export function intersections(track,blocks) {
  const hits=new Set()
  for(let i=1;i<track.points.length;i++){
    const a=track.points[i-1],b=track.points[i]
    const count=Math.ceil(length(a,b)/2)
    for(let j=0;j<=count;j++){
      const p=mix(a,b,j/count)
      if(blocks.some(([x1,y1,x2,y2])=>p.x>x1&&p.x<x2&&p.y>y1&&p.y<y2)){
        hits.add(b.i)
        break
      }
    }
  }
  return hits
}
