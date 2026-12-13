import {t as tr,label,isZh,setLanguage,bindShell} from './i18n.js'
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
function ask(title,body,yes=tr('OK','确定'),warn=false){
  const el=$('dialog')
  el.innerHTML=`<form><div class="line"><h2>${title}</h2><div class="fill"></div><button class="square" type="button" id="close" aria-label="${tr('Close','关闭')}">${icon('x')}</button></div><div class="content">${body}</div><div class="actions line">${yes===tr('Got it','知道了')?'':'<button class="secondary" type="button" id="cancel">'+tr('Cancel','取消')+'</button>'}<button type="submit" class="primary ${warn?'warn':''}">${yes}</button></div></form>`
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
  $('sync').textContent=saving?tr('Saving…','正在保存…'):conflict?tr('New version','有新版本'):dirty?tr('Unsaved','未保存'):!connected?tr('Storage unavailable','无法使用本地存储'):revision?tr('Saved locally','已保存到本机'):tr('Browser storage','浏览器存储')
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
  $('play').setAttribute('aria-label',playing?tr('Pause','暂停'):tr('Play','播放'))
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
  $('overlap').textContent=isZh()?hits.size+' 段动线穿过墙体或设备，请检查红色路段。':hits.size+(hits.size===1?' segment crosses':' segments cross')+' a wall or equipment. Check the red path.'
}
function stops(){
  const {nodes}=current()
  $('stops').innerHTML=track.stops.map((s,k)=>
    `<button class="stop" data-i="${s.i}" data-order="${k}" style="--c:${palette[nodes[s.i].color]}" title="${esc(label(s.name))} · ${tr('Arrive at ','到达 ')}${fmt(s.seconds)}${s.wait?tr(' · Stay ',' · 停留 ')+s.wait+tr(' s',' 秒'):''}"><span class="num">${k+1}</span><span class="ellipsis">${esc(label(s.name))}</span><small>${fmt(s.seconds)}</small></button>`).join('')
  all('.stop').forEach(el=>el.onclick=()=>jump(+el.dataset.i))
  const colours=Array.from(new Set(nodes.slice(0,-1).map(n=>n.color)))
  $('legend').innerHTML=colours.map(i=>`<span><i style="--c:${palette[i]}"></i>${tr(['Screening','Exam &amp; exit','Investigations','Custom A','Custom B'],['初筛','就诊与离场','深入检查','自定义 A','自定义 B'])[i]}</span>`).join('')
}
function devices(room=1,add=false,editId=null){
  stop()
  manageDevices(project,world.obstacles,mutate,tell,room,add,editId)
}
async function personalRoute(p,action){
  stop()
  let config
  if(action==='new'){
    const suggested=uniqueName(project,p.name+' · New Route')
    config=await ask(tr('New Patient Route','新建个人动线'),titleInput(suggested)+
      '<label>'+tr('Start with','初始内容')+'<select name="template"><option value="copy">'+tr('Copy this patient’s itinerary','复制该患者的行程')+'</option><option value="empty">'+tr('Start with the entrance and exit','仅保留入口与出口')+'</option></select></label>'+
      '<p class="fine">'+tr('This route will be assigned to the selected patient. Other patients can use it by selecting it from the route list.','这条动线将分配给选中的患者。其他患者也可在动线列表中选择它。')+'</p>',tr('Draw Route','绘制动线'))
    if(!config)return
    if(config.title===label(suggested))config.title=suggested
  }
  try{draft=startDraft(project,p,action,world.obstacles,config?.title,config?.template==='empty')}
  catch(e){return tell(e.message)}
  Object.assign(draft,{undo,redo,view})
  undo=[];redo=[];multiple=false;editing=true;selected=0
  drawFromStart=draft.empty;preview=null
  setTool(drawFromStart||action==='station'?'station':'select')
  rebuild(0);setView('plan');panel(!narrow())
  if(action==='post')return tell(tr('Only the route after the exam is shown. Add or reorder stops, or set a new exit.','当前仅显示诊后动线。可添加站点、调整顺序或设置新出口。'),4000)
  tell(drawFromStart?tr('Click the floor to add stops in order. Select Done to return to the group.','依次点击地面添加站点。点击完成返回多人模拟。'):action==='station'?tr('Click the floor to add a stop to the nearest segment.','点击地面，在最近的路段添加站点。'):tr('Move stops or add bends. Select Done to return to the group.','移动站点或添加拐点。点击完成返回多人模拟。'))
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
  tell(changed?tr('Updated the route for '+last.p.name+'. Use Save Plan to keep the changes.','已更新'+label(last.p.name)+'的动线。点击“保存方案”保留修改。'):apply?tr('Back to Group Simulation','已返回多人模拟'):tr('Route edits discarded.','已取消动线修改。'))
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
    $('draftNote').textContent=post?tr('Edit the route after the last exam room. Earlier stops stay the same.','编辑离开最后一间诊室后的动线，之前的站点保持不变。'):tr('Changes apply only to this patient.','仅更改这位患者的动线。')
    $('draftPerson').textContent=label(draft.p.name)+(post?tr(' · After Visit',' · 诊后流程'):tr(' · Patient Route',' · 个人动线'))
    $('draftName').value=label(draft.route.name)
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
  $('routeName').textContent=label(r.name);$('speed').value=r.speed
  $('properties').hidden=!editing
  $('editTools').hidden=!editing
  $('edit').innerHTML=draft?tr('Done &amp; Return','完成并返回'):editing?icon('check',16)+tr('Done Editing','完成编辑'):icon('pencil-line',16)+tr('Edit Route','编辑动线')
  $('listTitle').textContent=post?tr('After Visit','诊后流程'):editing?(draft?tr('Patient Stops','个人站点'):tr('All Stops','全部站点')):tr('Route Stops','动线站点')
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
    tell(tr('Editing all stops on the shared route. Use Group Simulation for individual choices.','正在编辑共享动线的全部站点。请在多人模拟中设置个人检查项目。'),3400)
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
    $('properties').innerHTML='<b>'+tr('Leaving ','离开')+esc(label(s.name))+'</b><div class="fixed-note">'+tr('Choose Add Stop, then click the map to add a stop before the exit. Select an existing stop to change its order or duration.','选择“加站点”，然后点击地图在出口前添加站点。选中已有站点可调整先后顺序和停留时长。')+'</div>'
    return
  }
  if(s.deviceId||s.consult){
    const wait=Object.hasOwn(project.durations,s.name)?project.durations[s.name]:s.wait
    $('properties').innerHTML='<div class="line"><b class="fixed-name">'+esc(label(s.name))+'</b><span class="fill"></span><span>'+wait+tr(' s',' 秒')+'</span></div>'+
      '<div class="fixed-note">'+(s.deviceId?tr('All routes share this equipment location. Adjust it in Equipment.','所有动线共用这台设备的位置，可在设备管理中调整。'):tr('Select exam rooms in Group Simulation or in the Single Route sidebar.','可在多人模拟或单人动线侧栏中选择诊室。'))+'</div>'+
      (s.deviceId&&!draft?'<button class="editBtn" id="openEquipment">'+tr('Edit Device','编辑设备')+'</button>':'')
    if($('openEquipment'))click('openEquipment',()=>devices(s.room,false,s.deviceId))
    return
  }
  const end=selected===nodes.length-1, fixed=selected===0||end
  $('properties').innerHTML=`
    <div class="line"><b>${s.name?tr('Stop','站点'):tr('Bend','拐点')}</b><div class="fill"></div>
    ${fixed?'':`<button id="convert" class="editBtn">${s.name?tr('Make Bend','改为拐点'):tr('Make Stop','改为站点')}</button>`}
    ${nodes.length>2?`<button class="remove" id="remove" style="margin-left:10px" title="${tr('Delete selected point','删除选中点')}">${icon('trash-2',15)}${tr('Delete','删除')}</button>`:''}</div>
    ${s.name?`<label>${tr('Name','名称')}<input id="pointName" maxlength="24" value="${esc(label(s.name))}"></label>
    <label>${tr('Duration','停留时长')}<input id="waitTime" type="number" min="0" max="600" step="1" value="${s.wait}">${tr('s','秒')}</label>`:
    '<span>'+tr('Drag the selected white point to move this bend.','拖动选中的白色点即可移动拐点。')+'</span>'}
    ${end?'':`<div class="line swatch"><span>${tr('Next segment','下一路段')}</span><span class="fill"></span>${palette.map((c,i)=>`<button aria-label="${tr('Color ','颜色 ')}${i+1}" data-color="${i}" style="--c:${c}" class="${s.color===i?'pick':''}"></button>`).join('')}</div>`}`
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
      b.textContent=dir<0?tr('Move Earlier','向前移动'):tr('Move Later','向后移动')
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
      if(name===label(s.name))return
      if(project.devices.some(d=>d.name===name||label(d.name)===name)||/^(?:Exam Room|诊室) [12]$/.test(name)){
        e.target.value=label(s.name);return tell(tr('This name belongs to a shared stop. Select it in Group Simulation.','该名称属于共享站点，请在多人模拟中选择它。'))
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
  if(draft?.action==='post'&&selected===nodes.length-1)return tell(tr('Use Set New Exit to move the exit.','点击“设置新出口”移动出口。'))
  if(nodes[selected].deviceId||nodes[selected].consult)return tell(tr('Deselect this stop in Group Simulation.','请在多人模拟中取消选择该站点。'))
  const exposed=selected===0?nodes[1]:selected===nodes.length-1?nodes.at(-2):null
  if(exposed?.deviceId||exposed?.consult)return tell(tr('Keep separate start and end points.','请保留独立的起点和终点。'))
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
  if(nodes.length>=400)return tell(tr('A route can contain up to 400 points.','一条动线最多可包含 400 个点。'))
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
  $('routes').innerHTML=project.routes.map(r=>`<button class="${r.id===id?'selected':''}" data-id="${r.id}"><span class="ellipsis">${esc(label(r.name))}</span>${r.id===id?icon('check'):''}</button>`).join('')+
    '<hr><button id="duplicate">'+icon('copy')+tr('Duplicate Route','复制动线')+'</button><button id="rename">'+icon('pencil')+tr('Rename','重命名')+'</button>'+
    (project.routes.length>1?'<button id="delRoute">'+icon('trash-2')+tr('Delete Route','删除动线')+'</button>':'')
  all('[data-id]').forEach(el=>el.onclick=()=>chooseRoute(el.dataset.id))
  click('duplicate',()=>newRoute('copy'))
  click('rename',async()=>{
    const data=await ask(tr('Rename Route','重命名动线'),titleInput(current().name),tr('OK','确定'))
    if(data&&data.title.trim()!==label(current().name))mutate(()=>template().name=data.title.trim())
  })
  if($('delRoute'))click('delRoute',async()=>{
    if(await ask(tr('Delete Route','删除动线'),tr('Delete “'+esc(current().name)+'” and all its points? Patients on this route will switch to the first remaining route.','删除“'+esc(label(current().name))+'”及其全部点位？使用此动线的患者将改用剩余的第一条动线。'),tr('Delete','删除'),true)){
      const before=snapshot()
      project.routes=project.routes.filter(r=>r.id!==id)
      chooseRoute(project.routes[0].id);record(before)
    }
  })
  togglePopup($('routes'))
}
const titleInput=name=>`<label>${tr('Route name','动线名称')}<input required name="title" autofocus maxlength="40" value="${esc(label(name).slice(0,40))}"></label>`
async function newRoute(type){
  if(project.routes.length>=50)return tell(tr('A plan can contain up to 50 routes.','一个方案最多可包含 50 条动线。'))
  stop()
  const suggested=type==='copy'?current().name+' Copy':'Custom Route'
  const data=await ask(tr('New Route','新建动线'),titleInput(suggested)+
    '<label>'+tr('Start with','初始内容')+'<select name="template"><option value="copy">'+tr('Copy current route','复制当前动线')+'</option><option value="empty">'+tr('Entrance and exit only','仅保留入口和出口')+'</option></select></label>',tr('Create & Edit','创建并编辑'))
  if(!data)return
  const before=snapshot(),r=JSON.parse(JSON.stringify(template()))
  delete r.owner
  r.id=uid();r.name=data.title.trim()===label(suggested)?suggested:data.title.trim()
  if(data.template==='empty'){r.nodes=[r.nodes[0],r.nodes.at(-1)];delete r.defaultSkip}
  project.routes.push(r);editing=true;chooseRoute(r.id);record(before)
  if(narrow())panel(false)
  if(data.template==='empty'){
    setView('plan');drawFromStart=true;setTool('station')
    tell(tr('Click the floor to add stops in order. Select Move to adjust them.','依次点击地面添加站点。选择“移动”可调整位置。'),3800)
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
  if(conflict)return tell(tr('A newer plan is available. Export a backup before opening the saved plan.','已有更新的方案，打开前请先导出当前方案备份。'),5500)
  saving=true;status()
  const now=JSON.stringify(project)
  try{
    if(savedPlan().revision!==revision){conflict=true;throw Error()}
    localStorage.setItem(cacheKey,JSON.stringify({revision:revision+1,project}))
    revision++
    saved=now;connected=true;tell(tr('Saved in this browser.','已保存到当前浏览器。'))
  }catch{
    connected=conflict
    tell(conflict?tr('A different tab saved a newer plan. Export a backup before opening it.','其他标签页已保存新版方案，打开前请先导出当前方案备份。'):tr('Save failed. Export a JSON backup and try again.','保存失败，请先导出 JSON 备份再重试。'),5600)
  }finally{saving=false;status()}
}
function download(){
  const url=URL.createObjectURL(new Blob([JSON.stringify(project,null,2)],{type:'application/json'}))
  const el=document.createElement('a');el.href=url;el.download='ophthalmology-patient-flow.json';el.click()
  setTimeout(()=>URL.revokeObjectURL(url),10000)
}
function help(){
  ask(tr('Help & Floor Plan','使用说明与平面图'),isZh()?`
    <p><b>多人模拟</b>支持 1 至 30 位患者。选中患者后，在 AI 初筛室 1 和 AI 深度检查室 2 选择所需项目。两间诊室都勾选时，先到诊室 1，再到诊室 2。切换动线将载入该动线的默认选项。可在“检查分配”中同时修改多位患者的项目。</p>
    <p><b>等待与放行</b>可让患者在入口或预问诊处等待。可以按固定时长等待、手动放行，或等其他患者完成指定检查、最后一次看诊或整个流程后再放行。也可以随机生成到达时间。手动放行的时间会保留至清除记录。</p>
    <p><b>诊后流程</b>从离开最后一间诊室开始。可以添加站点、调整顺序和停留时长，也可以设置新出口。</p>
    <p><b>排队分析</b>分别统计工位繁忙造成的排队和主动安排的等待。点击峰值可跳到对应时刻。尚未放行的患者，后续未排定时间的站点不计入统计。</p>
    <p><b>编辑动线</b>时，拖动编号站点或白色拐点来调整位置。选“加站点”或“加拐点”后点击地面。在终点之后添加站点即可延长动线。可撤销、重做，或用删除键移除选中点。多人模拟中的修改只影响选中患者，单人动线编辑的是共享模板。</p>
    <p><b>设备管理</b>中，选择房间，标出患者停留的位置，填写设备名称、单人用时与容量。添加后，为需要的患者勾选该项目。</p>
    <p><b>工位设置</b>中，同名站点共用容量，按到达顺序排队。示例中有三位患者，视力检查可同时接待两位。修改模拟设置后会从头播放。</p>
    <p><b>视角与播放</b>可拖动旋转，右键拖动平移，滚轮缩放。俯视时拖动可平移，跟随时镜头跟着所选患者移动。空格键可播放或暂停，点击站点或拖动进度条可跳转。</p>
    <p><b>平面图</b>按 2168 × 974 的底图建模，比例约为每米 34.15 像素。墙高、家具、出口连接和模拟时间仅供演示。红色路段提示动线穿过墙体或主要设备。</p>
    <p>点击“保存方案”将全部动线保存在当前浏览器。通过“文件”导出 JSON 即可备份或分享。</p>`:`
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
    <p>Save Plan stores every route in this browser. Export a JSON backup to share it.</p>`,tr('Got it','知道了'))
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
    tell(tr('Click the map to place the new exit, then name it.','点击地图设置新出口，然后输入名称。'))
  })
  click('finishDraft',()=>endDraft())
  click('cancelDraft',()=>endDraft(false))
  $('draftName').onchange=e=>{
    const name=e.target.value.trim()
    if(name&&name!==label(draft.route.name))mutate(()=>draft.route.name=name)
    else e.target.value=label(draft.route.name)
  }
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
    if(tool==='station'&&draft?.action==='post')return tell(tr('Click the map to add a stop before the exit.','点击地图，在出口前添加站点。'))
    if(tool!=='select')tell(tr('Click the floor to add '+(tool==='bend'?'a bend':'a stop')+' to the nearest segment.','点击地面，在最近的路段添加'+(tool==='bend'?'拐点':'站点')+'。'))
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
      if(await ask(tr('Import Plan','导入方案'),tr('Replace the current plan with the imported routes ('+next.routes.length+')? Save to keep the new plan.','用导入的 '+next.routes.length+' 条动线替换当前方案？点击保存即可保留新方案。'),tr('Import','导入'))){
        const before=snapshot();project=next;chooseRoute(next.routes[0].id);record(before)
      }
    }catch{tell(tr('Import failed. Choose a JSON file exported by this simulator.','导入失败，请选择本模拟器导出的 JSON 文件。'))}
  }
  click('restore',async()=>{
    if(await ask(tr('Restore Defaults','恢复默认方案'),tr('Restore the three sample routes, patients and station settings? You can undo this change. The saved plan will only change when you save again.','恢复三条示例动线、患者和工位设置？此操作可撤销，再次保存后才会覆盖已保存的方案。'),tr('Restore','恢复'),true)){
      const before=snapshot();project=defaultPlan();chooseRoute(project.routes[0].id);record(before)
    }
  })
  click('reload',async()=>{
    if(unsaved()&&!await ask(tr('Open Saved Plan','打开已保存的方案'),tr('Discard unsaved changes and open the saved plan?','放弃尚未保存的修改，打开已保存的方案？'),tr('Open','打开'),true))return
    const before=snapshot()
    try{await readProject();chooseRoute(id);record(before);tell(tr('Latest plan loaded.','已打开最新方案。'))}catch{tell(tr('Could not load the plan. Your current changes are intact.','无法读取方案，当前修改已保留。'))}
  })
  window.addEventListener('beforeunload',e=>{if(unsaved()){e.preventDefault();e.returnValue=''}})
  document.addEventListener('keydown',e=>{
    if(document.querySelector('dialog[open]')||['INPUT','SELECT','TEXTAREA'].includes(e.target.tagName))return
    if(e.metaKey||e.ctrlKey){
      if(e.key.toLowerCase()==='z'){e.preventDefault();undoAction(!e.shiftKey)}
      if(e.key.toLowerCase()==='s'){e.preventDefault();save()}
      return
    }
    if(e.code==='Space'&&(e.target.tagName==='SUMMARY'||e.target.closest('#language')))return
    if(e.code==='Space'){e.preventDefault();if(!e.repeat)play()}
    if(e.key==='Escape'){
      closeMenus();setTool('select');drawFromStart=false
      if(document.body.classList.contains('expanded'))expand()
      else if(editing)startEditing(false)
    }
    if(e.key===tr('Delete','删除')||e.key==='Backspace'){e.preventDefault();if(!e.repeat)removeNode()}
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
  const renderShell=bindShell()
  renderShell()
  world=makeWorld($('stage'),events)
  const loading=readProject().catch(()=>{
    saved=JSON.stringify(project);tell(tr('Could not load the saved plan. Showing the defaults.','无法读取已保存的方案，当前显示默认方案。'),4500)
  })
  await loading
  bind();showPlay();rebuild();setView('3d')
  click('language',()=>{
    const scroll=all('#roster,#personal,#sidebar,#stops').map(el=>[el,el.scrollTop])
    closeMenus()
    $('message').hidden=true
    setLanguage(isZh()?'en':'zh')
    renderShell()
    world.refreshLanguage()
    showPlay()
    rebuild(time)
    for(const [el,offset] of scroll)el.scrollTop=offset
  })
  $('loading').hidden=true
  requestAnimationFrame(frame)
}
init().catch(e=>{
  console.error(e)
  $('loading').textContent=tr('The 3D view could not start. Enable WebGL 2 in Chrome or Safari and reopen the page.','无法启动三维视图。请在浏览器中启用 WebGL 2 后重新打开页面。')
})
