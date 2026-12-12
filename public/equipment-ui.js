import {icon} from './icons.js'
import {aiRoomNames,uid} from './routes.js'
import {mountDeviceMap,validDevicePoint} from './device-map.js'
import {saveDevice,removeDevice} from './equipment.js'

const css=`
dialog.equipment-manager{width:736px;max-width:calc(100vw - 28px);max-height:94dvh;overflow:auto;
  padding:0;font-size:14px;overscroll-behavior:contain}
dialog.equipment-manager[data-panel=remove]{width:410px}
.equipment-manager .eq-head,.equipment-manager .eq-ops,.equipment-manager .eq-tools,
.equipment-manager .eq-foot,.equipment-manager .eq-tabs,.equipment-manager .eq-note{display:flex;align-items:center;gap:9px}
.equipment-manager .eq-head{justify-content:space-between;padding:17px 20px 13px 24px}
.equipment-manager .eq-head h2{font-size:17px}
.equipment-manager .eq-main{padding:0 24px 22px}
.equipment-manager .eq-foot{justify-content:flex-end;padding:15px 24px 17px;border-top:1px solid #e6ebf2;flex-wrap:wrap}
.equipment-manager .eq-note{font-size:12px;line-height:1.6;color:#687c96;margin-right:auto;gap:7px}
.equipment-manager .eq-note svg{flex:none}
.equipment-manager .eq-foot button{min-width:72px}
.equipment-manager .eq-tools{justify-content:space-between;flex-wrap:wrap;gap:10px;margin-bottom:14px}
.equipment-manager .eq-tabs{background:#f0f3f8;padding:4px;gap:3px;border-radius:10px}
.equipment-manager .eq-tabs button{font-size:13px;height:32px;color:#586c86;border-radius:7px}
.equipment-manager .eq-tabs button[aria-pressed=true]{background:white;color:#155ee0;box-shadow:0 1px 4px #3852751c;font-weight:600}
.equipment-manager .eq-tabs span{background:#e4eaf2;color:#5a7189;padding:2px 6px;border-radius:6px;font-size:11px}
.equipment-manager [aria-pressed=true] span{background:#e9f2ff;color:#1765e6}
.equipment-manager .eq-table{max-height:49dvh;overflow:auto;border:1px solid #e1e8f1;border-radius:10px;scrollbar-width:thin}
.equipment-manager .eq-row{display:grid;grid-template-columns:minmax(0,1fr) 96px 106px 81px 100px;
  align-items:center;padding:9px 12px 9px 15px;gap:6px;font-size:13px;color:#455875}
.equipment-manager .eq-row+.eq-row{border-top:1px solid #edf1f6}
.equipment-manager .eq-row:not(.eq-cols):hover{background:#f8fbff}
.equipment-manager .eq-row.eq-cols{position:sticky;top:0;background:#f4f7fb;color:#667b96;font-size:12px;z-index:1}
.equipment-manager .eq-title{font-weight:550;font-size:14px;color:#1e324d;overflow-wrap:anywhere}
.equipment-manager .eq-ops{gap:6px;justify-content:flex-end}
.equipment-manager .eq-ops button{height:32px;padding:0 7px;font-size:13px;gap:4px;color:#195ddd}
.equipment-manager .eq-ops .eq-del{color:#7486a0}
.equipment-manager .eq-del:hover{color:#c53540;background:#fff0f1}
.equipment-manager .eq-pin{display:inline-flex;gap:5px;color:#00836e;font-size:12px;align-items:center}
.equipment-manager .eq-pin.unset{color:#b05d11}
.equipment-manager .eq-empty{padding:35px 12px;color:#637792;display:grid;justify-items:center;gap:10px;font-size:13px;text-align:center}
.equipment-manager .eq-empty svg{color:#91a5bd}
.equipment-manager .eq-editor{display:grid;grid-template-columns:1.12fr 1fr;gap:24px}
.equipment-manager .eq-form{min-width:0;display:grid;gap:15px;align-content:start}
.equipment-manager label{margin:0;font-size:13px;color:#3f526d;line-height:1.4}
.equipment-manager input,.equipment-manager select{height:39px;color:#1c304a;line-height:1.4;width:100%}
.equipment-manager .eq-number{display:grid;align-items:end;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}
.equipment-manager .eq-fixed{height:39px;border-radius:7px;background:#f3f6fa;color:#465d79;display:flex;align-items:center;gap:7px;padding:0 10px}
.equipment-manager .eq-help{background:#f2f7ff;border-radius:9px;padding:11px 12px;color:#47648b;font-size:12px;line-height:1.65}
.equipment-manager .eq-feedback{margin-top:12px;font-size:13px;color:#04795e;line-height:1.5;overflow-wrap:anywhere}
.equipment-manager .eq-feedback[role=alert]{color:#c93b37}
.equipment-manager .eq-delete-desc{color:#53657e;font-size:14px;line-height:1.65;overflow-wrap:anywhere}
.equipment-manager .eq-delete-final{background:#c83543;color:white}
.equipment-manager .eq-delete-final:hover{background:#b32b37}
@media(max-width:700px){
  .equipment-manager .eq-head{padding:12px 13px 10px 16px}
  .equipment-manager .eq-main{padding:0 16px 16px}
  .equipment-manager .eq-foot{padding:12px 16px;gap:8px}
  .equipment-manager .eq-foot .eq-note{flex-basis:100%;font-size:11px}
  .equipment-manager .eq-editor{grid-template-columns:100%;gap:14px}
  .equipment-manager .eq-form{grid-row:1;gap:10px;grid-template-columns:repeat(2,minmax(0,1fr))}
  .equipment-manager .eq-number,.equipment-manager .eq-help{grid-column:1/-1}
  .equipment-manager .eq-help{padding:7px 10px}
  .equipment-manager .eq-row.eq-cols{display:none}
  .equipment-manager .eq-row{grid-template-columns:minmax(0,1fr) auto;gap:6px;padding:10px 8px 10px 12px}
  .equipment-manager .eq-ops{grid-row:1/3;grid-column:2;gap:1px}
  .equipment-manager .eq-row .eq-pin{grid-column:1;font-size:11px;flex-wrap:wrap;gap:3px}
  .equipment-manager .eq-row .eq-number-cell{display:none}
  .equipment-manager .eq-row .eq-compact{display:inline;color:#62768f;font-size:11px}
  .equipment-manager .eq-tabs{flex:1;gap:2px;min-width:0}
  .equipment-manager .eq-tabs button{padding:0 6px;flex:1;font-size:12px;white-space:normal;line-height:1.15;min-height:36px;height:auto}
  .equipment-manager .eq-tools .primary{font-size:13px;padding:0 9px}
  .equipment-manager .eq-tools{gap:8px}
}
@media(min-width:701px){.equipment-manager .eq-compact{display:none}}
@media(max-width:530px){
  .equipment-manager .eq-tabs{flex-basis:100%}
  .equipment-manager .eq-tools .primary{width:100%}
  .equipment-manager .eq-fixed{font-size:12px;line-height:1.15;gap:4px;padding:0 6px}
  .equipment-manager .eq-fixed svg{flex-shrink:0}
  .equipment-manager .eq-form select{font-size:12px;padding-inline:5px}
}
@media(max-width:440px){
  .equipment-manager .eq-form{grid-template-columns:100%;gap:8px}
  .equipment-manager .eq-form label{font-size:12px;gap:4px}
  .equipment-manager .eq-form input,.equipment-manager .eq-form select,.equipment-manager .eq-fixed{height:34px}
  .equipment-manager .eq-number{gap:9px}
  .equipment-manager .eq-help{font-size:11.5px;line-height:1.4}
}
@media(max-width:410px){
  .equipment-manager .eq-form{font-size:12px}
  .equipment-manager .eq-ops .eq-edit svg{display:none}
  .equipment-manager .eq-pin svg{display:none}
}
`

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const override=(dict,key,fallback)=>Object.hasOwn(dict||{},key)?dict[key]:fallback

// Each editor owns a draft. Only an explicit apply or confirmed removal
// reaches the app's undo history and rebuilds the simulation.
export function manageDevices(project,blocks,mutate,tell,room=1,add=false,editId=null){
  const dialog=document.createElement('dialog')
  dialog.className='equipment-manager'
  dialog.setAttribute('aria-labelledby','eq-heading')
  dialog.innerHTML='<style>'+css+'</style><div class="eq-head"><h2 id="eq-heading"></h2><button type="button" class="square" aria-label="Close">'+icon('x')+'</button></div><div class="eq-body"></div>'
  document.body.append(dialog)
  const $=selector=>dialog.querySelector(selector)
  const reminder='Click Save Plan in the toolbar to save in this browser.'
  const note='<div class="eq-note">'+icon('save',14)+reminder+'</div>'
  const cancel='<button type="button" class="secondary eq-cancel">Cancel</button>'
  const notice='<div class="eq-feedback" role="status" hidden></div>'
  const existing=project.devices.find(d=>d.id===editId)
  const direct=!!(existing||add)
  const duration=d=>override(project.durations,d.name,d.wait)
  const capacity=d=>override(project.capacity,d.name,1)
  let map,changed=false,back=null
  room=Number(room)===2?2:1
  const done=new Promise(resolve=>{
    dialog.onclose=()=>{
      map?.destroy()
      dialog.remove()
      if(changed)tell?.('Equipment updated. '+reminder,4000)
      resolve(changed)
    }
  })
  dialog.onkeydown=e=>e.stopPropagation()
  dialog.oncancel=e=>{
    if(back){e.preventDefault();back()}
  }
  $('.eq-head button').onclick=()=>dialog.close()
  function show(panel,title,html){
    map?.destroy();map=null
    dialog.dataset.panel=panel
    $('#eq-heading').textContent=title
    $('.eq-body').innerHTML=html
    dialog.scrollTop=0
    back=panel==='list'?null:direct?()=>dialog.close():()=>list()
    if(back)$('.eq-cancel').onclick=back
  }
  function feedback(text='',error=false){
    const el=$('.eq-feedback')
    el.setAttribute('role',error?'alert':'status')
    el.hidden=!text;el.textContent=text
    if(text)el.scrollIntoView({block:'nearest'})
  }
  function apply(fn,msg){
    try{mutate(fn,0)}
    catch(error){feedback(error.message||'Could not update equipment. Check the name and stop location.',true);return}
    changed=true
    if(direct)dialog.close()
    else list(msg)
  }
  function list(msg=''){
    const items=project.devices.filter(d=>d.room===room)
    const tabs=[1,2].map(n=>`<button type="button" data-room="${n}" aria-pressed="${room===n}">${aiRoomNames[n]}<span>${project.devices.filter(d=>d.room===n).length}</span></button>`).join('')
    const rows=items.map((d,i)=>{
      const valid=validDevicePoint(d,room,project.devices,blocks)
      const wait=duration(d),cap=capacity(d),name=esc(d.name)
      return `<div class="eq-row" data-index="${i}">
        <span class="eq-title">${name}</span>
        <span class="eq-pin ${valid?'':'unset'}" title="${valid?'X '+d.x+' · Y '+d.y:'Edit this equipment to set the patient stop'}">
          ${icon(valid?'map-pin-check':'map-pin-off',15)}${valid?'Set':'Not set'}
          <span class="eq-compact">· ${wait} sec · ${cap} ${cap===1?"patient":"patients"}</span></span>
        <span class="eq-number-cell">${wait} sec</span><span class="eq-number-cell">${cap}</span>
        <div class="eq-ops"><button type="button" class="eq-edit" aria-label="Edit ${name}">${icon('pencil-line',14)}Edit</button>
        <button type="button" class="eq-del" title="Delete ${name}" aria-label="Delete ${name}">${icon('trash-2',16)}</button></div></div>`
    }).join('')
    show('list','Manage Equipment',`<div class="eq-main">
      <div class="eq-tools"><div class="eq-tabs" role="group" aria-label="Room">${tabs}</div>
      <button class="primary eq-add" type="button">${icon('plus',16)}Add Equipment</button></div>
      <div class="eq-table">${rows?'<div class="eq-row eq-cols"><span>Equipment</span><span>Patient stop</span><span>Time per patient</span><span>Capacity</span><span style="text-align:right;padding-right:8px">Actions</span></div>'+rows:
      '<div class="eq-empty">'+icon('scan-eye',29)+aiRoomNames[room]+' has no equipment. Click Add Equipment to get started.</div>'}</div>
      ${notice}</div><div class="eq-foot">${note}<button type="button" class="primary eq-done">Done</button></div>`)
    for(const el of dialog.querySelectorAll('[data-room]'))el.onclick=()=>{room=+el.dataset.room;list()}
    for(const row of dialog.querySelectorAll('[data-index]')){
      const d=items[+row.dataset.index]
      row.querySelector('.eq-edit').onclick=()=>editor(d)
      row.querySelector('.eq-del').onclick=()=>remove(d)
    }
    $('.eq-add').onclick=()=>editor()
    $('.eq-done').onclick=()=>dialog.close()
    if(msg)feedback(msg)
    if(dialog.open)$('.eq-tabs [aria-pressed=true]').focus({preventScroll:true})
  }
  function remove(d){
    show('remove','Delete equipment?',`<div class="eq-main"><div class="eq-delete-desc">Deleting “${esc(d.name)}” from ${aiRoomNames[room]} will remove this test from all patient routes.</div>
      ${notice}</div><div class="eq-foot">${cancel}<button type="button" class="eq-delete-final">Delete</button></div>`)
    $('.eq-cancel').focus()
    $('.eq-delete-final').onclick=()=>apply(()=>removeDevice(project,d.id),'Deleted “'+d.name+'”.')
  }
  function editor(d){
    if(d)room=d.room
    const draft=d?{...d}:{id:uid(),room,x:null,y:null}
    show('edit',d?'Edit Equipment':'Add Equipment',`<form novalidate>
      <div class="eq-main"><div class="eq-editor"><div class="eq-map"></div>
      <div class="eq-form">
        <label>Equipment name<input name="name" required autocomplete="off" maxlength="24" placeholder="Enter equipment name" value="${esc(d?.name||'')}"></label>
        ${d?'<div><div style="color:#3f526d;margin-bottom:6px;font-size:13px">Room</div><div class="eq-fixed">'+icon('map-pin',15)+aiRoomNames[room]+'</div></div>':
        '<label>Room<select name="room"><option value="1">'+aiRoomNames[1]+'</option><option value="2">'+aiRoomNames[2]+'</option></select></label>'}
        <div class="eq-number">
          <label>Time per patient (sec)<input name="wait" type="number" inputmode="numeric" min="0" max="600" step="1" required value="${d?duration(d):3}"></label>
          <label>Capacity (patients)<input name="capacity" type="number" inputmode="numeric" min="1" max="30" step="1" required value="${d?capacity(d):1}"></label>
        </div>
        <div class="eq-help">${d?'The green dot marks the patient stop. Moving it updates every route that uses this equipment.':'Choose where patients will stop for this test. After adding the equipment, select it for each patient who needs it.'}</div>
      </div></div>${notice}</div>
      <div class="eq-foot">${note}${cancel}<button type="submit" class="primary">${d?'Apply Changes':'Add Equipment'}</button></div>
      </form>`)
    const form=$('form'),fields=form.elements
    function drawMap(){
      map?.destroy()
      map=mountDeviceMap($('.eq-map'),{room:draft.room,device:draft,devices:project.devices,blocks,
        onChange:point=>{Object.assign(draft,point);feedback()}})
    }
    if(!d){
      fields.room.value=String(room)
      fields.room.onchange=()=>{
        Object.assign(draft,{room:+fields.room.value,x:null,y:null})
        feedback();drawMap()
      }
    }
    drawMap()
    if(dialog.open)fields.name.focus({preventScroll:true})
    form.oninput=()=>feedback()
    form.onsubmit=e=>{
      e.preventDefault()
      const name=fields.name.value.trim(),wait=fields.wait.valueAsNumber,cap=fields.capacity.valueAsNumber
      function fail(input,text){input.focus();feedback(text,true)}
      if(!name||name.length>24)return fail(fields.name,'Enter an equipment name with 1–24 characters.')
      if(!Number.isInteger(wait)||wait<0||wait>600)return fail(fields.wait,'Enter a whole number of seconds from 0 to 600.')
      if(!Number.isInteger(cap)||cap<1||cap>30)return fail(fields.capacity,'Enter a capacity of 1–30 patients using whole numbers.')
      if(!validDevicePoint(draft,draft.room,project.devices,blocks))return fail($('.dm-plan'),'Select a patient stop in the white area of the room.')
      const {id,x,y}=draft
      room=draft.room
      apply(()=>saveDevice(project,{id,name,room,x,y,wait},cap),d?'Updated “'+name+'”.':'Added “'+name+'”. You can now assign this test to patients.')
    }
  }
  if(direct)editor(existing)
  else list()
  dialog.showModal()
  if(direct)$('input[name=name]').focus({preventScroll:true})
  return done
}
