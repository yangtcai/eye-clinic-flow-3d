import {t,label} from './i18n.js'

// A rule belongs to one patient. References use stable IDs, never roster indexes.
export const linked=type=>['consult','exit','stop'].includes(type)
export const selectedStops=(project,p)=>{
  const r=project.routes.find(r=>r.id===p.routeId)
  return r?r.nodes.filter(n=>n.name&&!p.skip.includes(n.uid)):[]
}
export const hasPre=(project,p)=>selectedStops(project,p).some(n=>n.name==='Pre-consultation')
export function readGate(raw){
  const invalid=()=>{throw Error(t('Invalid wait and release settings.','等待与放行设置无效。'))}
  const validKey=k=>typeof k==='string'&&/^[-a-zA-Z0-9_]{1,40}$/.test(k)
  if(!raw||!['entry','pre'].includes(raw.at)||!['delay','manual','consult','exit','stop'].includes(raw.after)||
    !Number.isInteger(raw.delay)||raw.delay<0||raw.delay>86400)invalid()
  const g={at:raw.at,after:raw.after,delay:raw.delay}
  if(linked(g.after)){
    if(!validKey(raw.who))invalid()
    g.who=raw.who
    if(g.after==='stop'){
      if(!validKey(raw.stopUid))invalid()
      g.stopUid=raw.stopUid
    }
  }
  if(g.after==='manual'&&raw.releasedAt!==undefined){
    if(!Number.isFinite(raw.releasedAt)||raw.releasedAt<0||raw.releasedAt>1e9)invalid()
    g.releasedAt=raw.releasedAt
  }
  return g
}
// Deleting a patient or unchecking a required visit must not admit someone
// prematurely. Unavailable triggers revert to an explicit manual call.
export function gateError(project,p){
  const g=p.gate
  if(!g)return ''
  if(g.at==='pre'&&!hasPre(project,p))return t('Select Pre-consultation for this patient first.','请先为这位患者勾选预问诊。')
  if(!linked(g.after))return ''
  const other=project.people.find(v=>v.id===g.who)
  if(!other)return t('Choose a patient to wait for.','请选择要等待的患者。')
  if(other.id===p.id)return t('Select a different patient.','不能等待自己，请选择其他患者。')
  const stops=selectedStops(project,other)
  if(g.after==='consult'&&!stops.some(n=>n.consult))return label(other.name)+t(' has no exam room selected.',' 未选择诊室。')
  if(g.after==='stop'&&!stops.some(n=>n.uid===g.stopUid))return t('Choose a station on the other patient’s route.','请选择对方会经过的站点。')
  const seen=new Set([p.id])
  let v=other
  while(v?.gate&&linked(v.gate.after)){
    if(seen.has(v.id))return t('These rules create a loop. Choose a different release condition.','患者之间存在循环等待，请更换放行条件。')
    seen.add(v.id)
    v=project.people.find(a=>a.id===v.gate.who)
  }
  return ''
}
export function reconcileGates(project,notify){
  const changed=[]
  for(const p of project.people){
    if(!p.gate||!gateError(project,p))continue
    p.gate={at:p.gate.at==='pre'&&hasPre(project,p)?'pre':'entry',after:'manual',delay:0}
    changed.push(label(p.name))
  }
  if(changed.length)notify?.(t('A patient or station changed. Manual release now applies to '+changed.join(', ')+'.',
    '关联的患者或站点已变更，'+changed.join('、')+' 已改为手动放行。'),5200)
}
export function describeGate(data,p,fmt){
  const g=p.gate
  if(!g)return ''
  const site=label(g.at==='pre'?'Pre-consultation':'Entrance')
  const other=data.people.find(v=>v.id===g.who)
  const extra=g.delay?' + '+g.delay+t(' s',' 秒'):''
  if(g.after==='delay')return site+t(' · Wait '+g.delay+' s',' · 等候 '+g.delay+' 秒')
  if(g.after==='manual')return site+' · '+(g.releasedAt==null?t('Manual release','手动放行'):
    t('Called at '+fmt(g.releasedAt),fmt(g.releasedAt)+' 已叫号'))+extra
  if(!other)return site+t(' · Select a patient',' · 请选择患者')
  const station=selectedStops(data,other).find(n=>n.uid===g.stopUid)
  const target=station?label(station.name):t('the selected stop','指定站点')
  const action=g.after==='consult'?t(' finishes the last exam room visit','完成最后一间诊室的就诊'):
    g.after==='exit'?t(' leaves','离场'):t(' finishes '+target,'完成'+target)
  return site+t(' · Wait until ',' · 等待 ')+label(other.name)+action+extra
}
