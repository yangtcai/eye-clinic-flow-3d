import {t,label} from './i18n.js'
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
  dialog.innerHTML='<style>'+css+'</style><div class="eq-head"><h2 id="eq-heading"></h2><button type="button" class="square" aria-label="'+t('Close','关闭')+'">'+icon('x')+'</button></div><div class="eq-body"></div>'
  document.body.append(dialog)
  const $=selector=>dialog.querySelector(selector)
  const reminder=t('Click Save Plan in the toolbar to save in this browser.','点击顶栏「保存方案」将修改保存在当前浏览器。')
  const addText=t('Add Equipment','添加设备'),roomText=t('Room','所在房间')
  const note='<div class="eq-note">'+icon('save',14)+reminder+'</div>'
  const cancel='<button type="button" class="secondary eq-cancel">'+t('Cancel','取消')+'</button>'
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
      if(changed)tell?.(t('Equipment updated. ','设备已更新。')+reminder,4000)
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
    catch(error){feedback(error.message||t('Could not update equipment. Check the name and stop location.','无法更新设备，请检查名称和停靠位置。'),true);return}
    changed=true
    if(direct)dialog.close()
    else list(msg)
  }
  function list(msg=''){
    const items=project.devices.filter(d=>d.room===room)
    const tabs=[1,2].map(n=>`<button type="button" data-room="${n}" aria-pressed="${room===n}">${label(aiRoomNames[n])}<span>${project.devices.filter(d=>d.room===n).length}</span></button>`).join('')
    const rows=items.map((d,i)=>{
      const valid=validDevicePoint(d,room,project.devices,blocks)
      const wait=duration(d),cap=capacity(d),name=esc(label(d.name))
      const seconds=wait+' '+t('sec','秒')
      const people=cap+' '+t(cap===1?'patient':'patients','人')
      const editTitle=t('Edit ','编辑')+name,deleteTitle=t('Delete ','删除')+name
      return `<div class="eq-row" data-index="${i}">
        <span class="eq-title">${name}</span>
        <span class="eq-pin ${valid?'':'unset'}" title="${valid?'X '+d.x+' · Y '+d.y:t('Edit this equipment to set the patient stop','编辑设备以设置患者停靠点')}">
          ${icon(valid?'map-pin-check':'map-pin-off',15)}${valid?t('Set','已定位'):t('Not set','待定位')}
          <span class="eq-compact">· ${seconds} · ${people}</span></span>
        <span class="eq-number-cell">${seconds}</span><span class="eq-number-cell">${t(String(cap),people)}</span>
        <div class="eq-ops"><button type="button" class="eq-edit" aria-label="${editTitle}">${icon('pencil-line',14)}${t('Edit','编辑')}</button>
        <button type="button" class="eq-del" title="${deleteTitle}" aria-label="${deleteTitle}">${icon('trash-2',16)}</button></div></div>`
    }).join('')
    const heading=`<div class="eq-row eq-cols"><span>${t('Equipment','设备名称')}</span><span>${t('Patient stop','患者停靠点')}</span><span>${t('Time per patient','单人用时')}</span><span>${t('Capacity','同时检查')}</span><span style="text-align:right;padding-right:8px">${t('Actions','操作')}</span></div>`
    const empty=`<div class="eq-empty">${icon('scan-eye',29)}${label(aiRoomNames[room])}${t(' has no equipment. Click Add Equipment to get started.',' 暂无设备，点击「添加设备」开始设置。')}</div>`
    show('list',t('Manage Equipment','设备管理'),`<div class="eq-main">
      <div class="eq-tools"><div class="eq-tabs" role="group" aria-label="${roomText}">${tabs}</div>
      <button class="primary eq-add" type="button">${icon('plus',16)}${addText}</button></div>
      <div class="eq-table">${rows?heading+rows:empty}</div>
      ${notice}</div><div class="eq-foot">${note}<button type="button" class="primary eq-done">${t('Done','完成')}</button></div>`)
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
    const name=esc(label(d.name)),place=label(aiRoomNames[room])
    const prompt=t(`Deleting “${name}” from ${place} will remove this test from all patient routes.`,
      `从${place}删除“${name}”后，所有已勾选这台设备的患者将跳过该项检查。`)
    show('remove',t('Delete equipment?','删除设备？'),`<div class="eq-main"><div class="eq-delete-desc">${prompt}</div>
      ${notice}</div><div class="eq-foot">${cancel}<button type="button" class="eq-delete-final">${t('Delete','确认删除')}</button></div>`)
    $('.eq-cancel').focus()
    $('.eq-delete-final').onclick=()=>apply(()=>removeDevice(project,d.id),t(`Deleted “${d.name}”.`,`已删除“${label(d.name)}”。`))
  }
  function editor(d){
    if(d)room=d.room
    const draft=d?{...d}:{id:uid(),room,x:null,y:null}
    const displayName=d?label(d.name):''
    const help=d?t('The green dot marks the patient stop. Moving it updates every route that uses this equipment.',
      '绿点表示患者的停靠位置。移动绿点会更新所有使用这台设备的路线。'):
      t('Choose where patients will stop for this test. After adding the equipment, select it for each patient who needs it.',
      '在图上设置患者停靠点。添加后，再为需要该项检查的患者勾选这台设备。')
    show('edit',d?t('Edit Equipment','编辑设备'):addText,`<form novalidate>
      <div class="eq-main"><div class="eq-editor"><div class="eq-map"></div>
      <div class="eq-form">
        <label>${t('Equipment name','设备名称')}<input name="name" required autocomplete="off" maxlength="24" placeholder="${t('Enter equipment name','输入设备名称')}" value="${esc(displayName)}"></label>
        ${d?`<div><div style="color:#3f526d;margin-bottom:6px;font-size:13px">${roomText}</div><div class="eq-fixed">${icon('map-pin',15)}${label(aiRoomNames[room])}</div></div>`:
        `<label>${roomText}<select name="room"><option value="1">${label(aiRoomNames[1])}</option><option value="2">${label(aiRoomNames[2])}</option></select></label>`}
        <div class="eq-number">
          <label>${t('Time per patient (sec)','单人用时（秒）')}<input name="wait" type="number" inputmode="numeric" min="0" max="600" step="1" required value="${d?duration(d):3}"></label>
          <label>${t('Capacity (patients)','同时检查（人）')}<input name="capacity" type="number" inputmode="numeric" min="1" max="30" step="1" required value="${d?capacity(d):1}"></label>
        </div>
        <div class="eq-help">${help}</div>
      </div></div>${notice}</div>
      <div class="eq-foot">${note}${cancel}<button type="submit" class="primary">${d?t('Apply Changes','应用修改'):addText}</button></div>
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
      // Never replace an unchanged canonical key with its localized caption.
      const entered=fields.name.value.trim()
      const name=d&&entered===displayName?d.name:entered
      const wait=fields.wait.valueAsNumber,cap=fields.capacity.valueAsNumber
      function fail(input,text){input.focus();feedback(text,true)}
      if(!name||name.length>24)return fail(fields.name,t('Enter an equipment name with 1–24 characters.','设备名称需包含 1 至 24 个字符。'))
      if(name!==d?.name&&project.devices.some(other=>other.id!==draft.id&&label(other.name)===label(name))){
        return fail(fields.name,t('Another device uses this name. Choose a different name.','已有同名设备，请换一个名称。'))
      }
      if(!Number.isInteger(wait)||wait<0||wait>600)return fail(fields.wait,t('Enter a whole number of seconds from 0 to 600.','单人用时请输入 0 至 600 秒的整数。'))
      if(!Number.isInteger(cap)||cap<1||cap>30)return fail(fields.capacity,t('Enter a capacity of 1–30 patients using whole numbers.','同时检查人数请输入 1 至 30 的整数。'))
      if(!validDevicePoint(draft,draft.room,project.devices,blocks))return fail($('.dm-plan'),t('Select a patient stop in the white area of the room.','请在室内白色空地上选择有效的停靠点。'))
      const {id,x,y}=draft
      room=draft.room
      const result=d?t(`Updated “${name}”.`,`已更新“${label(name)}”。`):
        t(`Added “${name}”. You can now assign this test to patients.`,`已添加“${label(name)}”，可在患者的检查项目中勾选。`)
      apply(()=>saveDevice(project,{id,name,room,x,y,wait},cap),result)
    }
  }
  if(direct)editor(existing)
  else list()
  dialog.showModal()
  if(direct)$('input[name=name]').focus({preventScroll:true})
  return done
}
