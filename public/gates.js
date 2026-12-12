// A rule belongs to one patient. References use stable IDs, never roster indexes.
export const linked=type=>['consult','exit','stop'].includes(type)
export const selectedStops=(project,p)=>{
  const r=project.routes.find(r=>r.id===p.routeId)
  return r?r.nodes.filter(n=>n.name&&!p.skip.includes(n.uid)):[]
}
export const hasPre=(project,p)=>selectedStops(project,p).some(n=>n.name==='Pre-consultation')
export function readGate(raw){
  const invalid=()=>{throw Error('Invalid wait and release settings.')}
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
  if(g.at==='pre'&&!hasPre(project,p))return 'Select Pre-consultation for this patient first.'
  if(!linked(g.after))return ''
  const other=project.people.find(v=>v.id===g.who)
  if(!other)return 'Choose a patient to wait for.'
  if(other.id===p.id)return 'Select a different patient.'
  const stops=selectedStops(project,other)
  if(g.after==='consult'&&!stops.some(n=>n.consult))return other.name+' has no exam room selected.'
  if(g.after==='stop'&&!stops.some(n=>n.uid===g.stopUid))return 'Choose a station on the other patient’s route.'
  const seen=new Set([p.id])
  let v=other
  while(v?.gate&&linked(v.gate.after)){
    if(seen.has(v.id))return 'These rules create a loop. Choose a different release condition.'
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
    changed.push(p.name)
  }
  if(changed.length)notify?.('A patient or station changed. Manual release now applies to '+changed.join(', ')+'.',5200)
}
export function describeGate(data,p,fmt){
  const g=p.gate
  if(!g)return ''
  const label=g.at==='pre'?'Pre-consultation':'Entrance'
  const other=data.people.find(v=>v.id===g.who)
  const extra=g.delay?' + '+g.delay+' s':''
  if(g.after==='delay')return label+' · Wait '+g.delay+' s'
  if(g.after==='manual')return label+' · '+(g.releasedAt==null?'Manual release':'Called at '+fmt(g.releasedAt))+extra
  if(!other)return label+' · Select a patient'
  const station=selectedStops(data,other).find(n=>n.uid===g.stopUid)
  const action=g.after==='consult'?'finishes the last exam room visit':g.after==='exit'?'leaves':'finishes '+(station?.name||'the selected stop')
  return label+' · Wait until '+other.name+' '+action+extra
}
