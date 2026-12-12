import {mountSingleDevices} from './single-devices.js'
import {createGroup} from './group.js'
import {normalize,defaultPlan,readPlan} from './people.js'
import {icon,paintIcons} from './icons.js'
import {makeWorld} from './world.js'
import {deviceTrack,personalNodes} from './simulation.js'
import {manageDevices} from './equipment-ui.js'
import {startDraft,finishDraft,uniqueName} from './personal.js'
import {aiRoomNames,intersections,uid,palette} from './routes.js'
const $=id=>document.getElementById(id), all=s=>Array.from(document.querySelectorAll(s))
const click=(id,fn)=>$(id).onclick=fn
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const fmt=t=>String(Math.floor(t/60)).padStart(2,'0')+':'+String(Math.floor(t%60)).padStart(2,'0')
const clamp=(n,a,b)=>Math.max(a,Math.min(b,n))
let multiple=true,group,draft=null,preview=null
let project=defaultPlan(),id=project.routes[0].id,track,hits,world,selected=0,time=0,rate=1,loop=false,playing=false,editing=false,view='3d',tool='select'
let undo=[],redo=[],lastStop=-1,snap=true,msgTimer,dragStart,drawFromStart=false
const sitePath=new URL('.',location.href).pathname
const cacheKey='eye-hospital:v1:'+sitePath
function savedPlan(){
  let raw=localStorage.getItem(cacheKey)
  // Read the previous Pages site's plan until the first save at the new URL.
  if(raw===null&&location.hostname==='yangtcai.github.io'&&sitePath==='/eye-clinic-flow-3d/'){
    raw=localStorage.getItem('eye-hospital:v1:/eye-hospital/')
  }
  return JSON.parse(raw||'{"revision":0,"project":null}')
}
let saved='',revision=0,saving=false,connected=false,conflict=false
const template=()=>project.routes.find(r=>r.id===id)
const current=()=>draft?.route||preview||template()
const snapshot=()=>JSON.stringify(draft?{route:draft.route,selected}:{project,id,selected})
const unsaved=()=>!!draft||saved!==JSON.stringify(project)
const narrow=()=>window.innerWidth<=820
function tell(s,delay=2600){
  clearTimeout(msgTimer)
  $('message').textContent=s;$('message').hidden=false
  msgTimer=setTimeout(()=>$('message').hidden=true,delay)
}
function closeMenus(){all('.popup').forEach(el=>el.hidden=true)}
function togglePopup(el){
  const show=el.hidden
  closeMenus()
  if(show)el.hidden=false
}
function ask(title,body,yes='OK',warn=false){
  const el=$('dialog')
  el.innerHTML=`<form><div class="line"><h2>${title}</h2><div class="fill"></div><button class="square" type="button" id="close" aria-label="Close">${icon('x')}</button></div><div class="content">${body}</div><div class="actions line">${yes==='Got it'?'':'<button class="secondary" type="button" id="cancel">Cancel</button>'}<button type="submit" class="primary ${warn?'warn':''}">${yes}</button></div></form>`
  const form=el.querySelector('form')
  el.showModal()
  return new Promise(resolve=>{
    el.onclose=()=>resolve(null)
    click('close',()=>el.close())
    if($('cancel'))click('cancel',()=>el.close())
    form.onsubmit=e=>{
      e.preventDefault()
      const data=Object.fromEntries(new FormData(form))
      if('title'in data&&!data.title.trim())return form.querySelector('input').focus()
      resolve(data);el.close()
    }
  })
}
function status(){
  const dirty=unsaved()
  $('sync').textContent=saving?'Saving…':conflict?'New version':dirty?'Unsaved':!connected?'Storage unavailable':revision?'Saved locally':'Browser storage'
  $('sync').classList.toggle('dirty',dirty||!connected||conflict)
  $('undo').disabled=!undo.length;$('redo').disabled=!redo.length
  $('save').disabled=saving
}
function record(before){
  normalize(project,tell)
  if(draft?JSON.stringify(JSON.parse(before).route)!==JSON.stringify(draft.route):JSON.stringify(JSON.parse(before).project)!==JSON.stringify(project)){
    undo.push(before);if(undo.length>70)undo.shift()
    redo=[]
  }
  status()
}
function undoAction(back=true){
  const from=back?undo:redo,to=back?redo:undo
  if(!from.length)return
  to.push(snapshot())
  const obj=JSON.parse(from.pop())
  if(draft)draft.route=obj.route
  else{project=obj.project;id=obj.id}
  selected=obj.selected
  stop();setTool('select');drawFromStart=false;rebuild(0)
}
function stop(){playing=false;showPlay()}
function showPlay(){
  $('play').innerHTML=icon(playing?'pause':'play',20)
  $('play').classList.toggle('on',playing)
  $('play').setAttribute('aria-label',playing?'Pause':'Play')
}
function play(){
  if(time>=track.seconds-.001)seek(0)
  playing=!playing;showPlay()
  if(playing&&narrow())panel(false)
}
function seek(t){time=clamp(t,0,track.seconds);snap=true;updatePlay(multiple?null:track.sample(time))}
function jump(i){
  stop();selected=i
  seek(track.times[i]);world.select(i);world.focus(i)
  if(editing){properties();highlight()}
  if(narrow())panel(false)
}
function jumpNext(dir){
  if(multiple)return group.jumpNext(time,dir)
  const dest=dir>0?track.stops.find(s=>s.seconds>time+.02):track.stops.slice().reverse().find(s=>s.seconds<time-.02)
  jump(dest?dest.i:dir>0?current().nodes.length-1:0)
}
function highlight(){
  for(const b of all('.stop')){
    const on=editing?+b.dataset.i===selected:+b.dataset.order===lastStop
    b.classList.toggle('active',on)
    if(on){
      const sc=$('stops'),r=sc.getBoundingClientRect(),s=b.getBoundingClientRect()
      if(s.top<r.top||s.bottom>r.bottom)sc.scrollTop+=s.top-(r.top+r.height/2)+s.height/2
    }
  }
}
function updatePlay(p){
  $('now').textContent=fmt(time)
  $('scrub').value=time
  $('scrub').style.setProperty('--pct',100*(time/(track.seconds||1))+'%')
  if(p&&lastStop!==p.stop){
    lastStop=p.stop
    highlight()
  }
}
function metrics(){
  $('distance').innerHTML=track.meters.toFixed(1)+' <small>m</small>'
  $('duration').textContent=$('end').textContent=fmt(track.seconds)
  $('count').textContent=track.stops.length
  $('scrub').max=track.seconds
  $('marks').innerHTML=track.stops.slice(1,-1).map(s=>'<span style="left:'+100*s.seconds/(track.seconds||1)+'%"></span>').join('')
  $('overlap').hidden=!hits.size
  $('overlap').textContent=hits.size+(hits.size===1?' segment crosses':' segments cross')+' a wall or equipment. Check the red path.'
}
function stops(){
  const {nodes}=current()
  $('stops').innerHTML=track.stops.map((s,k)=>
    `<button class="stop" data-i="${s.i}" data-order="${k}" style="--c:${palette[nodes[s.i].color]}" title="${esc(s.name)} · Arrive at ${fmt(s.seconds)}${s.wait?' · Stay '+s.wait+' s':''}"><span class="num">${k+1}</span><span class="ellipsis">${esc(s.name)}</span><small>${fmt(s.seconds)}</small></button>`).join('')
  all('.stop').forEach(el=>el.onclick=()=>jump(+el.dataset.i))
  const colours=Array.from(new Set(nodes.slice(0,-1).map(n=>n.color)))
  $('legend').innerHTML=colours.map(i=>`<span><i style="--c:${palette[i]}"></i>${['Screening','Exam &amp; exit','Investigations','Custom A','Custom B'][i]}</span>`).join('')
}
function devices(room=1,add=false,editId=null){
  stop()
  manageDevices(project,world.obstacles,mutate,tell,room,add,editId)
}
async function personalRoute(p,action){
  stop()
  let config
  if(action==='new'){
    config=await ask('New Patient Route',titleInput(uniqueName(project,p.name+' · New Route'))+
      '<label>Start with<select name="template"><option value="copy">Copy this patient’s itinerary</option><option value="empty">Start with the entrance and exit</option></select></label>'+
      '<p class="fine">This route will be assigned to the selected patient. Other patients can use it by selecting it from the route list.</p>','Draw Route')
    if(!config)return
  }
  try{draft=startDraft(project,p,action,world.obstacles,config?.title,config?.template==='empty')}
  catch(e){return tell(e.message)}
  Object.assign(draft,{undo,redo,view})
  undo=[];redo=[];multiple=false;editing=true;selected=0
  drawFromStart=draft.empty;preview=null
  setTool(drawFromStart||action==='station'?'station':'select')
  rebuild(0);setView('plan');panel(!narrow())
  if(action==='post')return tell('Only the route after the exam is shown. Add or reorder stops, or set a new exit.',4000)
  tell(drawFromStart?'Click the floor to add stops in order. Select Done to return to the group.':action==='station'?'Click the floor to add a stop to the nearest segment.':'Move stops or add bends. Select Done to return to the group.')
}
function endDraft(apply=true){
  if(!draft)return true
  stop()
  const before=JSON.stringify({project,id:draft.source.id,selected:0})
  let changed=false
  try{if(apply)changed=finishDraft(project,draft)}
  catch(e){tell(e.message);return false}
  const last=draft
  undo=draft.undo;redo=draft.redo;id=draft.p.routeId
  draft=null;multiple=true;editing=false;selected=0;drawFromStart=false
  setTool('select')
  if(changed)record(before)
  rebuild(0);setView(last.view);panel(true)
  tell(changed?'Updated the route for '+last.p.name+'. Use Save Plan to keep the changes.':apply?'Back to Group Simulation':'Route edits discarded.')
  return true
}
function changeMode(on){
  if(draft)return endDraft()
  if(multiple===on)return
  stop()
  if(!on)id=group.routeId()
  multiple=on;editing=false;selected=0;setTool('select');drawFromStart=false
  rebuild(0)
  if(narrow())panel(true)
}
function rebuild(t=time){
  normalize(project)
  preview=null
  document.body.classList.toggle('personalEdit',!!draft)
  $('draftTop').hidden=$('finishDraft').hidden=!draft
  const post=draft?.action==='post'
  document.body.classList.toggle('postEdit',post)
  $('postTools').hidden=!post
  if(draft){
    $('draftNote').textContent=post?'Edit the route after the last exam room. Earlier stops stay the same.':'Changes apply only to this patient.'
    $('draftPerson').textContent=draft.p.name+(post?' · After Visit':' · Patient Route')
    $('draftName').value=draft.route.name
  }
  document.body.classList.toggle('multi',multiple)
  document.body.classList.toggle('editing',editing)
  $('sidebar').hidden=multiple
  $('peoplePanel').hidden=!multiple
  $('singleDevices').hidden=multiple||editing
  if(!multiple&&!editing)mountSingleDevices($('singleDevices'),project,template(),{mutate,devices,stop,tell,blocks:world.obstacles})
  $('manyMode').classList.toggle('selected',multiple)
  $('oneMode').classList.toggle('selected',!multiple)
  $('manyMode').setAttribute('aria-pressed',String(multiple))
  $('oneMode').setAttribute('aria-pressed',String(!multiple))
  $('legend').hidden=multiple
  $('liveGroup').hidden=!multiple
  $('editTools').hidden=!editing
  if(multiple){
    track=group.setup(project)
    seek(t);status()
    return
  }
  if(!editing&&template().defaultSkip){
    const src=template()
    preview={...src,nodes:personalNodes(src,{skip:src.defaultSkip},world.obstacles)}
  }
  const r=current()
  selected=clamp(selected,0,r.nodes.length-1)
  track=deviceTrack(r,world.obstacles);hits=intersections(track,world.obstacles)
  $('routeName').textContent=r.name;$('speed').value=r.speed
  $('properties').hidden=!editing
  $('editTools').hidden=!editing
  $('edit').innerHTML=draft?'Done &amp; Return':editing?icon('check',16)+'Done Editing':icon('pencil-line',16)+'Edit Route'
  $('listTitle').textContent=post?'After Visit':editing?(draft?'Patient Stops':'All Stops'):'Route Stops'
  document.body.classList.toggle('editing',editing)
  metrics();stops();if(editing)properties()
  world.setDevices(project.devices,r.nodes.filter(n=>n.deviceId).map(n=>n.deviceId))
  world.setTrack(r.nodes,track,editing,selected,hits)
  lastStop=-1;seek(t)
  status()
}
function setTool(t){
  tool=t;world.setTool(t)
  all('[data-tool]').forEach(b=>b.classList.toggle('selected',b.dataset.tool===tool))
}
function setView(next){
  view=next
  all('[data-view]').forEach(b=>b.classList.toggle('selected',b.dataset.view===next))
  world.setView(view)
}
function startEditing(on){
  if(draft)return endDraft()
  stop();editing=on
  const stopKey=track.stops[track.sample(time).stop].uid
  selected=Math.max(0,template().nodes.findIndex(n=>n.uid===stopKey));drawFromStart=false
  setTool('select')
  if(editing&&view==='follow')setView('3d')
  rebuild()
  if(on){
    if(narrow())panel(false)
    tell('Editing all stops on the shared route. Use Group Simulation for individual choices.',3400)
  }
}
function mutate(fn,t=time){
  stop()
  const before=snapshot()
  fn();record(before);rebuild(t)
}
function properties(){
  const {nodes}=current(),s=nodes[selected]
  if(draft?.action==='post'&&selected===0){
    $('properties').innerHTML='<b>Leaving '+esc(s.name)+'</b><div class="fixed-note">Choose Add Stop, then click the map to add a stop before the exit. Select an existing stop to change its order or duration.</div>'
    return
  }
  if(s.deviceId||s.consult){
    const wait=Object.hasOwn(project.durations,s.name)?project.durations[s.name]:s.wait
    $('properties').innerHTML='<div class="line"><b class="fixed-name">'+esc(s.name)+'</b><span class="fill"></span><span>'+wait+' s</span></div>'+
      '<div class="fixed-note">'+(s.deviceId?'All routes share this equipment location. Adjust it in Equipment.':'Select exam rooms in Group Simulation or in the Single Route sidebar.')+'</div>'+
      (s.deviceId&&!draft?'<button class="editBtn" id="openEquipment">Edit Device</button>':'')
    if($('openEquipment'))click('openEquipment',()=>devices(s.room,false,s.deviceId))
    return
  }
  const end=selected===nodes.length-1, fixed=selected===0||end
  $('properties').innerHTML=`
    <div class="line"><b>${s.name?'Stop':'Bend'}</b><div class="fill"></div>
    ${fixed?'':`<button id="convert" class="editBtn">${s.name?'Make Bend':'Make Stop'}</button>`}
    ${nodes.length>2?`<button class="remove" id="remove" style="margin-left:10px" title="Delete selected point">${icon('trash-2',15)}Delete</button>`:''}</div>
    ${s.name?`<label>Name<input id="pointName" maxlength="24" value="${esc(s.name)}"></label>
    <label>Duration<input id="waitTime" type="number" min="0" max="600" step="1" value="${s.wait}">s</label>`:
    '<span>Drag the selected white point to move this bend.</span>'}
    ${end?'':`<div class="line swatch"><span>Next segment</span><span class="fill"></span>${palette.map((c,i)=>`<button aria-label="Color ${i+1}" data-color="${i}" style="--c:${c}" class="${s.color===i?'pick':''}"></button>`).join('')}</div>`}`
  if(draft?.action==='post'&&s.name&&!fixed){
    const swap=dir=>{
      const k=nodes.findIndex(n=>n===s)
      const indices=nodes.map((n,i)=>n.name?i:-1).filter(i=>i>0&&i<nodes.length-1)
      return indices[indices.indexOf(k)+dir]
    }
    const row=document.createElement('div')
    row.className='line postOrder'
    for(const dir of [-1,1]){
      const other=swap(dir),b=document.createElement('button')
      b.className='secondary';b.disabled=other===undefined
      b.textContent=dir<0?'Move Earlier':'Move Later'
      b.onclick=()=>mutate(()=>{
        const second=nodes[other]
        nodes[other]=s;nodes[selected]=second
        second.manual=s.manual=true;selected=other
      },0)
      row.append(b)
    }
    $('properties').append(row)
  }
  if(s.name){
    $('pointName').onchange=e=>{
      const name=e.target.value.trim()||s.name
      if(project.devices.some(d=>d.name===name)||/^Exam Room [12]$/.test(name)){
        e.target.value=s.name;return tell('This name belongs to a shared stop. Select it in Group Simulation.')
      }
      mutate(()=>s.name=name)
    }
    $('waitTime').onchange=e=>mutate(()=>s.wait=clamp(Math.round(+e.target.value||0),0,600))
  }
  if(!fixed)click('convert',()=>mutate(()=>{s.name=s.name?'':'New Stop';s.manual=true;s.wait=0}))
  if(nodes.length>2)click('remove',removeNode)
  all('[data-color]').forEach(b=>b.onclick=()=>mutate(()=>{s.color=+b.dataset.color}))
}
function removeNode(){
  const {nodes}=current()
  if(!editing||nodes.length<=2)return
  if(draft?.action==='post'&&selected===nodes.length-1)return tell('Use Set New Exit to move the exit.')
  if(nodes[selected].deviceId||nodes[selected].consult)return tell('Deselect this stop in Group Simulation.')
  const exposed=selected===0?nodes[1]:selected===nodes.length-1?nodes.at(-2):null
  if(exposed?.deviceId||exposed?.consult)return tell('Keep separate start and end points.')
  mutate(()=>{
    nodes.splice(selected,1)
    if(!nodes[0].name)nodes[0].name='Start'
    if(!nodes.at(-1).name)nodes.at(-1).name='End'
    selected=Math.min(selected,nodes.length-1)
  })
}
function addNode(v,kind){
  const {nodes}=current()
  if(kind==='exit'&&draft?.action==='post'){
    mutate(()=>{selected=nodes.length-1;Object.assign(nodes[selected],v,{name:'New Endpoint',manual:true})},0)
    setTool('select')
    if(!narrow())$('pointName').select()
    else panel(true)
    return
  }
  if(nodes.length>=400)return tell('A route can contain up to 400 points.')
  let best=1e10,idx=1
  for(let i=1;i<track.points.length;i++){
    const a=track.points[i-1],b=track.points[i],dx=b.x-a.x,dy=b.y-a.y
    const t=clamp(((v.x-a.x)*dx+(v.y-a.y)*dy)/(dx*dx+dy*dy),0,1)
    const d=Math.hypot(v.x-a.x-t*dx,v.y-a.y-t*dy)
    if(d<best){best=d;idx=b.i+1}
  }
  if(selected>0&&selected===nodes.length-1&&kind==='station'&&best>35)idx=nodes.length
  if((drawFromStart||draft?.action==='post')&&kind==='station')idx=nodes.length-1
  mutate(()=>{
    let name='New Stop',k=1
    while(nodes.some(n=>n.name===name))name='New Stop '+(++k)
    nodes.splice(idx,0,{uid:uid(),...v,name:kind==='station'?name:'',manual:true,wait:0,color:nodes[idx-1].color})
    selected=idx
  })
  if(!drawFromStart)setTool('select')
  if(kind==='station'&&!drawFromStart){if(narrow())panel(true);else $('pointName').select()}
}
const events={
  view:setView,error:tell,add:addNode,person:i=>{if(multiple)group.select(i)},
  select(i){
    stop();dragStart=snapshot();selected=i
    properties();highlight()
  },
  move(i,v){
    const r=current()
    if(r.nodes[i].deviceId||r.nodes[i].consult)return
    Object.assign(r.nodes[i],v)
    r.nodes[i].manual=true
    track=deviceTrack(r,world.obstacles);hits=intersections(track,world.obstacles)
    world.setTrack(r.nodes,track,editing,i,hits,true)
    metrics();time=Math.min(time,track.seconds)
  },
  dropped(){
    if(dragStart){
      record(dragStart);dragStart=null;rebuild()
    }
  }
}
function chooseRoute(routeId){
  if(multiple)group.reset()
  id=routeId;selected=0;drawFromStart=false;setTool('select');stop();rebuild(0)
}
function routesMenu(){
  $('routes').innerHTML=project.routes.map(r=>`<button class="${r.id===id?'selected':''}" data-id="${r.id}"><span class="ellipsis">${esc(r.name)}</span>${r.id===id?icon('check'):''}</button>`).join('')+
    '<hr><button id="duplicate">'+icon('copy')+'Duplicate Route</button><button id="rename">'+icon('pencil')+'Rename</button>'+
    (project.routes.length>1?'<button id="delRoute">'+icon('trash-2')+'Delete Route</button>':'')
  all('[data-id]').forEach(el=>el.onclick=()=>chooseRoute(el.dataset.id))
  click('duplicate',()=>newRoute('copy'))
  click('rename',async()=>{
    const data=await ask('Rename Route',titleInput(current().name),'OK')
    if(data)mutate(()=>template().name=data.title.trim())
  })
  if($('delRoute'))click('delRoute',async()=>{
    if(await ask('Delete Route','Delete “'+esc(current().name)+'” and all its points? Patients on this route will switch to the first remaining route.','Delete',true)){
      const before=snapshot()
      project.routes=project.routes.filter(r=>r.id!==id)
      chooseRoute(project.routes[0].id);record(before)
    }
  })
  togglePopup($('routes'))
}
const titleInput=name=>`<label>Route name<input required name="title" autofocus maxlength="40" value="${esc(name.slice(0,40))}"></label>`
async function newRoute(type){
  if(project.routes.length>=50)return tell('A plan can contain up to 50 routes.')
  stop()
  const data=await ask('New Route',titleInput(type==='copy'?current().name+' Copy':'Custom Route')+
    '<label>Start with<select name="template"><option value="copy">Copy current route</option><option value="empty">Entrance and exit only</option></select></label>','Create & Edit')
  if(!data)return
  const before=snapshot(),r=JSON.parse(JSON.stringify(template()))
  delete r.owner
  r.id=uid();r.name=data.title.trim()
  if(data.template==='empty'){r.nodes=[r.nodes[0],r.nodes.at(-1)];delete r.defaultSkip}
  project.routes.push(r);editing=true;chooseRoute(r.id);record(before)
  if(narrow())panel(false)
  if(data.template==='empty'){
    setView('plan');drawFromStart=true;setTool('station')
    tell('Click the floor to add stops in order. Select Move to adjust them.',3800)
  }else if(view==='follow')setView('3d')
}
async function readProject(){
  const data=savedPlan()
  project=data.project?readPlan(data.project,world?.obstacles):defaultPlan()
  revision=data.revision;connected=true;conflict=false;saved=JSON.stringify(project)
  id=project.routes[0].id
}
async function save(){
  if(saving)return
  if(draft&&!endDraft())return
  try{readPlan(project,world.obstacles)}catch(e){return tell(e.message)}
  if(conflict)return tell('A newer plan is available. Export a backup before opening the saved plan.',5500)
  saving=true;status()
  const now=JSON.stringify(project)
  try{
    if(savedPlan().revision!==revision){conflict=true;throw Error()}
    localStorage.setItem(cacheKey,JSON.stringify({revision:revision+1,project}))
    revision++
    saved=now;connected=true;tell('Saved in this browser.')
  }catch{
    connected=conflict
    tell(conflict?'A different tab saved a newer plan. Export a backup before opening it.':'Save failed. Export a JSON backup and try again.',5600)
  }finally{saving=false;status()}
}
function download(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}))
  const el=document.createElement('a');el.href=url;el.download='ophthalmology-patient-flow.json';el.click()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
function help(){
  ask('Help & Floor Plan',`
    <p><b>Group Simulation</b> supports 1–30 patients. Select tests in ${aiRoomNames[1]} for initial screening and in ${aiRoomNames[2]} for further investigation. If you select both exam rooms, the patient visits Room 1 first. Switching routes loads the new route’s defaults. Use Assign Tests to edit several patients together.</p>
    <p><b>Wait &amp; Release</b> lets a patient wait at the entrance or beside the pre-consultation desk. Set a delay, release them manually, or wait for another patient to finish an exam, a specific stop or the entire route. Random arrivals generate start times within a range. Manual calls replay at their recorded times until you clear them.</p>
    <p><b>After Visit</b> edits only the route after the final exam room. Add stops, change their order or duration, or set a new exit.</p>
    <p><b>Queue Analysis</b> counts delays caused by busy stations separately from planned holds. Click a peak to jump to it. The report excludes unscheduled stops for patients still on hold.</p>
    <p><b>Patient routes.</b> Select a patient and use Add Stop, Edit Route or New Route. Changes apply to that patient. Others can select the new route from their list. Single Route edits the shared template.</p>
    <p><b>Equipment.</b> Choose a room and mark where the patient stands. Enter a device name, service time and capacity. Select the new device for each patient who needs it. Use Save Plan to keep your changes.</p>
    <p><b>Stations.</b> Stops with the same name share capacity. Patients are served in arrival order. The sample has three patients and two places for Visual Acuity. Changing settings restarts the simulation.</p>
    <p><b>Navigation.</b> Drag to rotate, right-drag to pan and scroll to zoom. Drag in Top View to pan. Follow keeps the selected patient in view.</p>
    <p><b>Playback.</b> Press Space to play or pause. Click a stop or drag the timeline to jump. Walking speeds and service times are illustrative.</p>
    <p><b>Editing.</b> Drag a numbered stop or a white bend. Choose Add Stop or Add Bend and click the floor. To extend the route, select the endpoint and place a stop beyond it. You can undo, redo or press Delete.</p>
    <p><b>Floor plan.</b> The model uses the 2168 × 974 drawing at approximately 34.15 pixels per meter. Wall heights, furniture and exit connections are illustrative. Red segments flag intersections of the route centerline with walls or major equipment.</p>
    <p>Save Plan stores every route in this browser. Export a JSON backup to share it.</p>`,'Got it')
}
function panel(show){
  document.body.classList.toggle('collapsed',!show)
  $('togglePanel').innerHTML=icon(show?'panel-left-close':'panel-left-open')
}
function expand(){
  const on=document.body.classList.toggle('expanded')
  $('expand').innerHTML=icon(on?'minimize':'maximize')
}
function bind(){
  group=createGroup(world,{fmt,stop,ask,tell,mutate,seek,narrow,panel,setView,devices,personalRoute,
    time:()=>time,isPlaying:()=>playing,resume:()=>{if(!playing&&time<track.seconds)play()}})
  click('directExit',()=>{
    if(draft?.action!=='post')return
    mutate(()=>{const a=draft.route.nodes;a.splice(1,a.length-2);a.at(-1).manual=true;selected=0},0)
    setTool('select')
  })
  click('newExit',()=>{
    if(draft?.action!=='post')return
    setTool('exit');if(narrow())panel(false)
    tell('Click the map to place the new exit, then name it.')
  })
  click('finishDraft',()=>endDraft())
  click('cancelDraft',()=>endDraft(false))
  $('draftName').onchange=e=>mutate(()=>draft.route.name=e.target.value.trim()||draft.route.name)
  click('manyMode',()=>changeMode(true))
  click('oneMode',()=>changeMode(false))
  click('rewind',()=>{stop();seek(0)})
  panel(!narrow())
  click('togglePanel',()=>panel(document.body.classList.contains('collapsed')))
  click('expand',expand)
  click('play',play);click('next',()=>jumpNext(1));click('prev',()=>jumpNext(-1))
  $('scrub').oninput=e=>seek(+e.target.value)
  click('loop',()=>{loop=!loop;$('loop').classList.toggle('selected',loop)})
  click('rate',()=>{
    $('rates').innerHTML=[.5,1,1.5,2,3,5].map(n=>`<button data-rate="${n}" class="${n===rate?'selected':''}">${n}×</button>`).join('')
    all('[data-rate]').forEach(b=>b.onclick=()=>{rate=+b.dataset.rate;$('rate').textContent=rate+'×'})
    togglePopup($('rates'))
  })
  $('speed').onchange=e=>{
    const v=clamp(Math.round(Number(e.target.value)*10)/10,.3,3)
    mutate(()=>(draft?.route||template()).speed=v,0)
  }
  document.addEventListener('click',e=>{
    if(!e.target.closest('#routeSelect,#layers,#rate,#files,#layerMenu'))closeMenus()
  })
  click('routeSelect',routesMenu);click('add',()=>newRoute())
  click('files',()=>togglePopup($('fileMenu')));click('layers',()=>togglePopup($('layerMenu')))
  click('undo',()=>undoAction());click('redo',()=>undoAction(false))
  click('edit',()=>{
    if( document.body.classList.contains('expanded'))expand()
    startEditing(!editing)
  })
  all('[data-view]').forEach(b=>b.onclick=()=>setView(b.dataset.view))
  all('[data-tool]').forEach(b=>b.onclick=()=>{
    drawFromStart=false;setTool(b.dataset.tool)
    if(narrow()&&tool!=='select')panel(false)
    if(tool==='station'&&draft?.action==='post')return tell('Click the map to add a stop before the exit.')
    if(tool!=='select')tell('Click the floor to add '+(tool==='bend'?'a bend':'a stop')+' to the nearest segment.')
  })
  all('[data-layer]').forEach(b=>b.onchange=()=>world.setLayer(b.dataset.layer,b.checked))
  click('zoomin',()=>world.zoom(1.28));click('zoomout',()=>world.zoom(.78))
  click('home',()=>setView(view));click('rotate',()=>world.rotate())
  click('save',save);click('export',download)
  click('help',help);click('editHelp',help)
  click('import',()=>$('input').click())
  $('input').onchange=async e=>{
    const f=e.target.files[0];e.target.value=''
    if(!f)return
    try{
      if(f.size>8*1024*1024)throw Error()
      const next=readPlan(JSON.parse(await f.text()),world.obstacles)
      if(await ask('Import Plan','Replace the current plan with the imported routes ('+next.routes.length+')? Save to keep the new plan.','Import')){
        const before=snapshot();project=next;chooseRoute(next.routes[0].id);record(before)
      }
    }catch{tell('Import failed. Choose a JSON file exported by this simulator.')}
  }
  click('restore',async()=>{
    if(await ask('Restore Defaults','Restore the three sample routes, patients and station settings? You can undo this change. The saved plan will only change when you save again.','Restore',true)){
      const before=snapshot();project=defaultPlan();chooseRoute(project.routes[0].id);record(before)
    }
  })
  click('reload',async()=>{
    if(unsaved()&&!await ask('Open Saved Plan','Discard unsaved changes and open the saved plan?','Open',true))return
    const before=snapshot()
    try{await readProject();chooseRoute(id);record(before);tell('Latest plan loaded.')}catch{tell('Could not load the plan. Your current changes are intact.')}
  })
  window.addEventListener('beforeunload',e=>{if(unsaved()){e.preventDefault();e.returnValue=''}})
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return
    if(e.metaKey||e.ctrlKey){
      if(e.key.toLowerCase()==='z'){e.preventDefault();undoAction(!e.shiftKey)}
      if(e.key.toLowerCase()==='s'){e.preventDefault();save()}
      return
    }
    if(e.code==='Space'&&e.target.tagName==='SUMMARY')return
    if(e.code==='Space'){e.preventDefault();if(!e.repeat)play()}
    if(e.key==='Escape'){
      closeMenus();setTool('select');drawFromStart=false
      if(document.body.classList.contains('expanded'))expand()
      else if(editing)startEditing(false)
    }
    if(e.key==='Delete'||e.key==='Backspace'){e.preventDefault();if(!e.repeat)removeNode()}
    if(e.key==='ArrowLeft'||e.key==='ArrowRight'){e.preventDefault();seek(time+(e.key==='ArrowLeft'?-1:1))}
  })
}
let last=0
function frame(ms){
  const now=ms/1000,dt=last?Math.min(.25,now-last):0;last=now
  const redraw=playing
  if(playing){
    time+=dt*rate
    if(time>=track.seconds){
      if(loop&&track.seconds>0){time%=track.seconds;snap=true}
      else{time=track.seconds;stop()}
    }
  }
  if(multiple){
    if(redraw)updatePlay(null)
    group.update(time,playing,now,dt,snap)
  }else{
    const p=track.sample(time)
    if(redraw)updatePlay(p)
    world.draw(p,playing,now,dt,snap)
  }
  snap=false
  requestAnimationFrame(frame)
}
async function init(){
  paintIcons()
  world=makeWorld($('stage'),events)
  const loading=readProject().catch(()=>{
    saved=JSON.stringify(project);tell('Could not load the saved plan. Showing the defaults.',4500)
  })
  await loading
  bind();showPlay();rebuild();setView('3d')
  $('loading').hidden=true
  requestAnimationFrame(frame)
}
init().catch(e=>{
  console.error(e)
  $('loading').textContent='The 3D view could not start. Enable WebGL 2 in Chrome or Safari and reopen the page.'
})
