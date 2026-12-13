import {t,label} from './i18n.js'
import {aiRoomNames} from './routes.js'
import {icon} from './icons.js'
import {offerStops} from './equipment.js'
import {validDevicePoint} from './device-map.js'

const styles=`
.sd-picker{container-type:inline-size;flex:none;min-width:0;border-bottom:1px solid #e5eaf1;padding:10px 0 0;--sx:18px}
.sd-picker .sd-head,.sd-picker .sd-caption,.sd-picker .sd-consults,.sd-picker .sd-chips{
  display:flex;align-items:center;gap:6px}
.sd-picker .sd-head{justify-content:space-between;padding:0 var(--sx) 5px}
.sd-picker button{font-size:12px;height:27px;padding:0 5px;gap:4px;border-radius:7px}
.sd-picker .sd-expand{font-size:14px;font-weight:600;margin-left:-4px;gap:5px}
.sd-picker .sd-expand svg{color:#647c98}
.sd-picker .sd-expand[aria-expanded=false] svg{transform:rotate(-90deg)}
.sd-picker .sd-manage{color:#1b65e5;background:#eef5ff;padding-inline:8px}
.sd-picker .sd-manage:hover{background:#e2eeff}
.sd-picker .sd-body{max-height:clamp(120px,27dvh,230px);overflow:auto;overscroll-behavior:contain;scroll-padding-top:27px;
  scrollbar-width:thin;scrollbar-color:#d7e2f2 transparent;padding:0 var(--sx) 12px}
.sd-picker .sd-section{--color:#165ec8;--wash:#edf5ff;--edge:#c0d9ff;--accent:#267dec}
.sd-picker .sd-section[data-room-number="2"]{--color:#a74d0e;--wash:#fff4e9;--edge:#ffd6b2;--accent:#ed8424;margin-top:6px}
.sd-picker .sd-section.sd-consults{--color:#087966;--wash:#e9f8f4;--edge:#aedfd3;--accent:#00977f;margin-top:11px;gap:10px}
.sd-picker .sd-caption{font-size:12px;color:var(--color);font-weight:600;min-height:23px}
.sd-picker [data-room-number] .sd-caption{position:sticky;top:0;z-index:1;background:white}
.sd-picker .sd-caption::before{content:'';width:3px;height:12px;border-radius:2px;background:var(--accent)}
.sd-picker .sd-caption small{font-size:11px;color:#718299;font-weight:400}
.sd-picker .sd-add{color:var(--color);margin-left:auto;font-weight:500;gap:2px;height:25px}
.sd-picker .sd-add:hover{background:var(--wash)}
.sd-picker .sd-chips{gap:5px;flex-wrap:wrap;padding-top:3px}
.sd-picker .sd-consults .sd-chips{padding:0;flex:1}
.sd-picker .sd-option{gap:3px;font-size:11.75px;min-width:0;max-width:100%;border:1px solid #dbe4ef;color:#61748d;
  height:auto;min-height:28px;padding:4px 5px;line-height:1.32;white-space:normal;overflow-wrap:anywhere}
.sd-picker .sd-option[aria-pressed=true]{background:var(--wash);border-color:var(--edge);color:var(--color)}
.sd-picker .sd-option:hover{border-color:var(--accent)}
.sd-picker .sd-option svg{stroke-width:2.5;flex:none}
.sd-picker .sd-empty{padding-top:1px;font-size:11px;color:#7085a0}
@media(max-width:1050px){
  .sd-picker{--sx:12px}
  .sd-picker .sd-option{padding-inline:4px;gap:2px}
}
@media(max-height:750px){
  .sd-picker{padding-top:6px}
  .sd-picker .sd-head{padding-bottom:2px}
  .sd-picker .sd-body{padding-bottom:8px;max-height:clamp(105px,28dvh,203px)}
  .sd-picker .sd-option{min-height:26px;padding-block:3px}
  .sd-picker .sd-caption{min-height:21px}
  .sd-picker .sd-section[data-room-number="2"]{margin-top:4px}
  .sd-picker .sd-section.sd-consults{margin-top:7px}
}
@container(max-width:323px){
  .sd-picker .sd-head,.sd-picker .sd-body{padding-inline:11px}
  .sd-picker .sd-body{max-height:clamp(120px,33dvh,236px)}
  .sd-picker .sd-caption{gap:4px;font-size:11.5px}
  .sd-picker .sd-option{gap:2px;padding-inline:4px}
  .sd-picker .sd-consults .sd-caption{display:none}
  .sd-picker .sd-expand{font-size:13px}
}
@media(max-height:545px){
  #sidebar:has(.sd-picker:not([hidden])){overflow:auto}
  #sidebar:has(.sd-picker:not([hidden])) #stops{flex:1 0 115px}
}
`
const escape=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const nodeFor=(route,item)=>route.nodes.find(n=>item.consult?n.consult===item.consult:n.deviceId===item.id)

export function mountSingleDevices(container,project,route,{mutate,devices,stop,tell,blocks}){
  const same=container.dataset.singleRoute===route.id
  const top=same?container.querySelector('.sd-body')?.scrollTop||0:0
  const focused=same&&container.contains(document.activeElement)?document.activeElement.dataset.singleKey:null
  const open=same?container.querySelector('.sd-expand')?.getAttribute('aria-expanded')!=='false':innerHeight>545
  const choices=[...project.devices,{consult:1,name:'Exam Room 1'},{consult:2,name:'Exam Room 2'}]
  const nodes=choices.map(item=>nodeFor(route,item))
  const skips=new Set(route.defaultSkip)
  const active=i=>!!nodes[i]&&!skips.has(nodes[i].uid)
  function options(room){
    return choices.map((item,i)=>{
      if(item.room!==room)return ''
      const checked=active(i)
      const text=escape(label(item.name))
      return `<button type="button" class="sd-option" data-single-key="${i}" aria-pressed="${checked}" title="${text}">${checked?icon('check',12):''}<span>${text}</span></button>`
    }).join('')
  }
  function section(room){
    const caption=label(aiRoomNames[room])
    const total=project.devices.filter(d=>d.room===room).length
    const selected=project.devices.filter((d,i)=>d.room===room&&active(i)).length
    return `<section class="sd-section" data-room-number="${room}" aria-label="${caption}">
      <div class="sd-caption">${caption}<small>${selected} / ${total}</small>
        <button type="button" class="sd-add" aria-label="${t('Add equipment to '+caption,'在'+caption+'添加设备')}">${icon('plus',13)}${t('Add','设备')}</button></div>
      ${total?'<div class="sd-chips">'+options(room)+'</div>':'<div class="sd-empty">'+t('No equipment yet','暂无设备')+'</div>'}
    </section>`
  }
  container.classList.add('sd-picker')
  container.dataset.singleRoute=route.id
  container.innerHTML=`<style>${styles}</style>
    <div class="sd-head">
      <button type="button" class="sd-expand" aria-expanded="${open}">${t('Tests & Visits','检查与诊室')}${icon('chevron-down',15)}</button>
      <button type="button" class="sd-manage">${icon('settings-2',14)}${t('Equipment','设备管理')}</button>
    </div>
    <div class="sd-body"${open?'':' hidden'}>
      ${section(1)}${section(2)}
      <section class="sd-section sd-consults" aria-label="${t('Exam rooms','诊室')}" title="${t('Select either or both rooms. Patients visit them in route order.','可选一间或两间诊室，患者按路线顺序就诊。')}">
        <div class="sd-caption">${t('Visits','诊室')}</div><div class="sd-chips">${options()}</div>
      </section>
    </div>`
  const body=container.querySelector('.sd-body'),expand=container.querySelector('.sd-expand')
  container.onkeydown=e=>{if(e.code==='Space')e.stopPropagation()}
  expand.onclick=()=>{
    body.hidden=!body.hidden
    expand.setAttribute('aria-expanded',String(!body.hidden))
  }
  container.querySelector('.sd-manage').onclick=()=>{stop();devices()}
  for(const button of container.querySelectorAll('.sd-add')){
    const room=+button.closest('[data-room-number]').dataset.roomNumber
    button.onclick=()=>{stop();devices(room,true)}
  }
  for(const button of container.querySelectorAll('.sd-option')){
    const i=+button.dataset.singleKey,item=choices[i]
    button.onclick=()=>{
      if(!item.consult&&!active(i)&&!validDevicePoint(item,item.room,project.devices,blocks)){
        tell(t('Open Equipment and choose a valid patient stop for “'+item.name+'”.','请在「设备管理」中为“'+label(item.name)+'”选择可用的停靠点。'))
        return
      }
      const missing=nodes.filter(n=>!n).length
      const canOffer=route.nodes.length+missing<=400
      if(!canOffer&&!nodes[i])return tell(t('Routes are limited to 400 points. Remove some stops or turns first.','每条路线最多容纳 400 个节点，请先精简站点或拐点。'))
      mutate(()=>{
        // First use on a hand-drawn route adds optional stops to the template.
        // Leave each existing patient's itinerary unchanged, including the
        // newly selected stop, which applies only to this single-route preview.
        const added=missing&&canOffer?offerStops(project,route):[]
        if(added.length)for(const person of project.people){
          if(person.routeId===route.id)person.skip=[...new Set([...person.skip,...added])]
        }
        const next=new Set([...(route.defaultSkip||[]),...added])
        const key=nodeFor(route,item).uid
        if(next.has(key))next.delete(key)
        else next.add(key)
        route.defaultSkip=[...next]
      },0)
    }
    if(focused===button.dataset.singleKey)button.focus({preventScroll:true})
  }
  body.scrollTop=top
}
