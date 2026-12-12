import {aiRoomNames} from './routes.js'

// Upgrade only labels supplied by earlier versions. IDs, custom names and
// user coordinates are retained. Run on validated copies, before route expansion.
const stationNames=new Map(Object.entries({
  "入口": "Entrance",
  "预问诊": "Pre-consultation",
  "门厅候检": "Waiting Area",
  "中庭通道": "Atrium",
  "视力检查": "Visual Acuity",
  "眼压检查": "Eye Pressure",
  "眼底检查": "Fundus Exam",
  "超声": "Ultrasound",
  "荧光造影": "Fluorescein Angiography",
  "诊室 1": "Exam Room 1",
  "诊室 2": "Exam Room 2",
  "AI 筛查室 2": aiRoomNames[2],
  "AI Screening Room 2": aiRoomNames[2],
  "AI 筛查室 1": aiRoomNames[1],
  "咖啡厅": "Café",
  "庭院出口": "Courtyard Exit",
  "新站点": "New Stop",
  "新终点": "New Endpoint",
  "起点": "Start",
  "终点": "End"
}))
const routeNames=new Map(Object.entries({
  "常规筛查": "Standard Screening",
  "加查后复核 · 诊室 1": "Full Route · Room 1",
  "加查后复核 · 诊室 2": "Full Route · Room 2",
  "全线 · 默认诊室 1": "Full Route · Room 1",
  "全线 · 默认诊室 2": "Full Route · Room 2",
  "自定义动线": "Custom Route",
  "自定义路线": "Custom Route"
}))
const patientName=s=>s.replace(/^患者 (\d{2,})$/,'Patient $1')
function routeName(s){
  if(routeNames.has(s))return routeNames.get(s)
  const m=s.match(/^患者 (\d{2,}) 的(新?)动线( \d+)?$/)
  return m?'Patient '+m[1]+' · '+(m[2]?'New Route':'Route')+(m[3]||''):s
}
export function englishDefaults(project){
  const all=project.routes.flatMap(r=>r.nodes)
  const names=new Set([...all,...(project.devices||[])].map(n=>n.name))
  const mapped=new Map()
  for(const name of names){
    const en=stationNames.get(name)||name.replace(/^新站点 (\d+)$/,'New Stop $1')
    if(name!==en&&!names.has(en)){
      mapped.set(name,en)
      names.add(en)
    }
  }
  const rename=name=>mapped.get(name)??name
  for(const r of project.routes){
    r.name=routeName(r.name)
    for(const n of r.nodes)n.name=rename(n.name)
  }
  for(const d of project.devices||[])d.name=rename(d.name)
  for(const p of project.people||[])p.name=patientName(p.name)
  for(const key of ['durations','capacity'])if(project[key]){
    project[key]=Object.fromEntries(Object.entries(project[key]).map(([name,v])=>[rename(name),v]))
  }
}
