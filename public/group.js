import {gateEditor} from './gate-ui.js'
import {describeGate} from './gates.js'
import {analyzeQueues,showBottlenecks} from './bottlenecks.js'
import {icon} from './icons.js'
import {aiRoomNames,uid,intersections} from './routes.js'
import {buildSimulation} from './simulation.js'
import {createSpacing} from './spacing.js'
import {LIMIT,number,checkStop,optional,findRoute,makePerson,choosePatientRoute,example,stations,forEngine,colourFor} from './people.js'

const $=id=>document.getElementById(id)
const qsa=selector=>Array.from(document.querySelectorAll(selector))
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const integer=(value,min,max)=>Math.max(min,Math.min(max,Math.round(Number(value)||0)))
const waitLabel=t=>t>0?(+t.toFixed(1)||'<0.1')+' s':'0 s'
const tag=(color,i)=>`<span class="pnum" style="--person:${color}">${number(i)}</span>`
const isCheck=n=>!n.consult&&(n.deviceId||checkStop(n))
const roomOf=n=>n.consult?'consult':+n.room===1?'one':+n.room===2?'two':'other'
const sections=[
  {key:'one',title:aiRoomNames[1],room:1},
  {key:'two',title:aiRoomNames[2],room:2},
  {key:'other',title:'Other Tests'},
  {key:'consult',title:'Exam Rooms'}
]
const fieldKey=n=>n.consult?'consult:'+n.consult:n.deviceId?'device:'+n.deviceId:roomOf(n)+':'+n.name
const summary=(p,r)=>optional(r).filter(n=>isCheck(n)&&!p.skip.includes(n.uid)).map(n=>n.name).join(', ')||'No tests selected'
const timeLabel=(s)=>s<60?s+' s':Math.floor(s/60)+' min'+(s%60?' '+s%60+' s':'')
const setText=(el,t)=>{if(el.textContent!==String(t))el.textContent=t}
const checkIcon=icon('check',13)
function statusLabel(s,patient,t){
  const stops=patient.track.stops
  if(s.status==='done')return 'Complete'
  if(s.status==='pending')return 'Starts in '+timeLabel(Math.ceil((patient.start??patient.gate.from)-t))
  if(s.status==='holding')return (patient.gate.at==='entry'?'Entrance':'Pre-consultation')+' · '+(patient.gate.until==null?'On hold':Math.ceil(patient.gate.until-t)+' s left')
  if(s.status==='waiting')return 'Queued · '+stops[s.stop].name
  if(s.status==='serving'){
    const name=stops[s.stop].name
    return 'At '+name
  }
  if(t===0)return 'Ready'
  let target=stops[s.stop+1]
  if(s.stop>0&&stops[s.stop].seconds>t)target=stops[s.stop]
  return target?'To '+target.name:'Walking'
}

export function createGroup(world,ui){
  let data,picked=0,sim,rows=[],lastSamples,personalOpen=false,checks={},stamp=-1
  let analysis,readyIds=''
  const spacing=createSpacing(world.obstacles)
  const route=p=>findRoute(data,p)
  const person=()=>data.people[picked]
  const {fmt,stop,tell,ask,mutate}=ui
  function change(fn){mutate(fn,0)}
  const selectRoute=(which)=>data.routes.map(r=>`<option value="${esc(r.id)}" ${which===r.id?'selected':''}>${esc(r.name)}</option>`).join('')
  function roster(){
    const list=$('roster'),y=list.scrollTop
    list.innerHTML=data.people.map((p,i)=>`
      <button class="person ${i===picked?'chosen':''}" data-person="${i}" style="--person:${p.color}">
        ${tag(p.color,i)}
        <span class="pinfo"><span class="line"><b class="ellipsis">${esc(p.name)}</b><small class="pstatus"></small></span>
        <span class="pdesc ellipsis" title="${esc(describeGate(data,p,fmt)||summary(p,route(p)))}">${p.gate?esc(describeGate(data,p,fmt)):esc(summary(p,route(p)))+' · '+(p.start?'Start at '+timeLabel(p.start):'Start now')}</span></span>
      </button>`).join('')
    rows=qsa('.person').map((el,i)=>{
      el.onclick=()=>select(i)
      return {el,status:el.querySelector('.pstatus')}
    })
    list.scrollTop=y
    $('population').value=data.people.length
    $('more').disabled=data.people.length>=LIMIT
    $('fewer').disabled=data.people.length===1
  }
  function centerRow(){
    const el=rows[picked].el,list=$('roster'),a=el.getBoundingClientRect(),b=list.getBoundingClientRect()
    if(a.top<b.top||a.bottom>b.bottom)list.scrollTop+=a.top-b.top-(b.height-a.height)/2
  }
  function toggleButtons(stops,p){
    return stops.map(n=>{
      const active=!p.skip.includes(n.uid)
      return `<button class="stationChoice" data-stop-key="${esc(n.uid)}" aria-pressed="${active}" title="${esc(n.name)}">${active?checkIcon:''}<span>${esc(n.name)}</span></button>`
    }).join('')
  }
  function choices(targets,p){
    return sections.map(({key,title,room})=>{
      const items=targets.filter(n=>roomOf(n)===key)
      if(!room&&!items.length)return ''
      const consult=key==='consult'
      return `<section class="checkRoom" data-section="${key}" aria-label="${title}">
        <div class="line roomTitle"><b>${title}</b>
        ${consult?'<small>Choose one or both</small>':`<small>${items.filter(n=>!p.skip.includes(n.uid)).length} / ${items.length}</small>`}
        ${room?`<button type="button" data-add-device="${room}" aria-label="Add equipment to ${title}">${icon('plus',13)}Device</button>`:''}</div>
        ${items.length?`<div class="choiceGrid">${toggleButtons(items,p)}</div>`:'<div class="noChoices">No tests here on this route.</div>'}
      </section>`
    }).join('')
  }
  function renderPerson(){
    const p=person(),r=route(p)
    const targets=optional(r),tests=targets.filter(isCheck),others=targets.filter(n=>!isCheck(n)&&!n.consult)
    const box=$('personal'),scroll=box.dataset.personId===p.id?box.scrollTop:0
    box.dataset.personId=p.id
    const schedule=sim.patients[picked]
    box.innerHTML=`
    <div class="line personalTitle">
      <span class="personDot" style="--person:${p.color}"></span>
      <b class="ellipsis">${esc(p.name)}</b>
      <button id="renamePerson" class="square" title="Edit patient name and clothing color">${icon('pencil-line',15)}</button>
      <span class="fill"></span>
      <button class="square" id="copyPerson" title="Duplicate patient" ${data.people.length>=LIMIT?'disabled':''}>${icon('copy',16)}</button>
      <button class="square" id="dropPerson" title="Remove patient" ${data.people.length===1?'disabled':''}>${icon('trash-2',16)}</button>
    </div>
    <label class="line routePick">Route<select id="individualRoute">${selectRoute(r.id)}</select></label>
    <div class="personalRoutes">
      <button type="button" data-person-route="station">${icon('map-pin-plus',14)}Add Stop</button>
      <button type="button" data-person-route="edit">${icon('pencil-line',14)}Edit Route</button>
      <button type="button" data-person-route="new">${icon('plus',14)}New Route</button>
    </div>
    <div class="flowActions">
      <button id="personGate" class="${p.gate?'configured':''}" title="${esc(describeGate(data,p,fmt))}">${icon('timer',14)}${p.gate?esc(p.gate.at==='pre'?'Pre-consult Hold':'Entrance Hold'):'Set Hold'}</button>
      <button id="editPost" title="Edit this patient’s route after leaving the exam room">${icon('corner-down-right',14)}After Visit</button></div>
    <div class="twoFields">
      <label>${p.gate?'Earliest start':'Start time'} <span><input type="number" id="depart" value="${p.start}" min="0" max="86400" step="1" aria-label="Start time in seconds">s</span></label>
      <label>Walking speed <span><input type="number" id="personSpeed" value="${p.speed}" min="0.3" max="3" step="0.1" aria-label="Patient walking speed in meters per second">m/s</span></label>
    </div>
    <div class="line checkHeader">Tests<span class="fill"></span><button id="allChecks" ${tests.length?'':'disabled'}>Select All Tests</button><button id="noChecks" ${tests.length?'':'disabled'}>Clear Tests</button></div>
    ${choices(targets.filter(n=>n.consult||isCheck(n)),p)}
    ${others.length?`<details id="otherStops" ${personalOpen?'open':''}><summary>Other Stops <span>${others.filter(n=>!p.skip.includes(n.uid)).length} / ${others.length}</span></summary>
      <div class="choiceGrid">${toggleButtons(others,p)}</div></details>`:''}
    <div class="personalStats"><span>Queue <b>${waitLabel(schedule.queue)}</b></span><span>End <b>${schedule.blocked?'On hold':fmt(schedule.end)}</b></span>
    <button id="itineraryBtn" title="View itinerary and jump to a stop">Itinerary${icon('chevron-right',13)}</button></div>`
    box.scrollTop=scroll
    if($('otherStops'))$('otherStops').ontoggle=e=>{if(e.currentTarget.isConnected)personalOpen=e.currentTarget.open}
    $('personGate').onclick=openGates
    $('editPost').onclick=()=>ui.personalRoute(p,'post')
    $('individualRoute').onchange=e=>change(()=>choosePatientRoute(data,p,data.routes.find(r=>r.id===e.target.value)))
    qsa('#personal [data-person-route]').forEach(b=>b.onclick=()=>ui.personalRoute(p,b.dataset.personRoute))
    qsa('#personal [data-add-device]').forEach(b=>b.onclick=()=>ui.devices(+b.dataset.addDevice,true))
    $('personSpeed').onchange=e=>change(()=>p.speed=integer(Number(e.target.value)*10,3,30)/10)
    $('depart').onchange=e=>change(()=>p.start=integer(e.target.value,0,86400))
    $('copyPerson').onclick=()=>addPerson(true)
    $('dropPerson').onclick=()=>change(()=>{data.people.splice(picked,1);picked=Math.min(picked,data.people.length-1)})
    $('renamePerson').onclick=async()=>{
      stop()
      const val=await ask('Patient Details',`<label>Display name<input name="title" maxlength="24" required autofocus value="${esc(p.name)}"></label>
        <label>Clothing and badge color<input type="color" name="color" value="${p.color}" style="height:44px"></label>`,'Apply')
      if(val)change(()=>{p.name=val.title.trim();p.color=val.color})
    }
    const skipTests=flag=>change(()=>{
      const unchecked=new Set(p.skip)
      for(const n of tests)flag?unchecked.add(n.uid):unchecked.delete(n.uid)
      p.skip=[...unchecked]
    })
    if(tests.length){$('allChecks').onclick=()=>skipTests(false);$('noChecks').onclick=()=>skipTests(true)}
    qsa('[data-stop-key]').forEach(b=>b.onclick=()=>change(()=>{
      const k=b.dataset.stopKey
      if(p.skip.includes(k))p.skip=p.skip.filter(s=>s!==k)
      else p.skip.push(k)
    }))
    $('itineraryBtn').onclick=()=>itinerary()
  }
  function showPath(){
    const p=person(),s=sim.patients[picked]
    const hit=checks[p.id]??(checks[p.id]=intersections(s.track,world.obstacles))
    world.setTrack(s.route.nodes,s.track,false,-1,hit)
    world.setDevices(data.devices,s.route.nodes.filter(n=>n.deviceId).map(n=>n.deviceId))
    $('overlap').hidden=!hit.size
    $('overlap').textContent=p.name+'’s route crosses a wall or equipment. Check the red segments.'
    $('activeName').innerHTML=tag(p.color,picked)+'<b class="ellipsis">'+esc(p.name)+'</b>'
    $('marks').innerHTML=s.track.stops.filter(v=>!v.blocked).map(s=>'<span style="left:'+100*s.seconds/(sim.seconds||1)+'%"></span>').join('')
  }
  function select(i){
    if(!sim||i<0||i>=rows.length)return
    picked=i
    if($('callWho').querySelector('option[value="'+i+'"]'))$('callWho').value=String(i)
    rows.forEach(({el},k)=>el.classList.toggle('chosen',i===k))
    renderPerson();showPath();centerRow()
  }
  function setup(project){
    data=project
    picked=Math.min(picked,data.people.length-1)
    checks=Object.create(null);stamp=-1
    sim=buildSimulation(forEngine(data),world.obstacles)
    $('end').textContent=fmt(sim.seconds)
    analysis=analyzeQueues(sim)
    $('simulationTotal').textContent='Peak '+analysis.peak+' · '+(analysis.pending?analysis.pending+' on hold':fmt(sim.seconds))
    $('simulationTotal').title=analysis.worst?'Highest total wait at '+analysis.worst:'No station queues in this simulation'
    readyIds='-'
    $('gateSetup').classList.toggle('hasGate',project.people.some(p=>p.gate))
    $('scrub').max=sim.seconds
    roster();renderPerson();centerRow();showPath()
    return sim
  }
  function update(t,active,now,dt,snap){
    if(t!==stamp||snap){
      stamp=t
      lastSamples=sim.sample(t)
      let inProgress=0,done=0,line=0,holding=0
      const manual=[],lines=new Map()
      lastSamples.forEach((s,i)=>{
        const row=rows[i]
        const p=data.people[i]
        s.color=p.color;s.label=number(i)
        setText(row.status,statusLabel(s,sim.patients[i],t))
        if(row.status.dataset.state!==s.status)row.status.dataset.state=s.status
        if(s.status==='done')done++
        else if(s.status==='holding'){
          holding++
          if(p.gate?.after==='manual'&&p.gate.releasedAt===undefined)manual.push(i)
        }else if(s.status==='waiting'){
          line++
          const n=sim.patients[i].track.stops[s.stop].name
          lines.set(n,(lines.get(n)||0)+1)
        }
        else if(s.status!=='pending')inProgress++
      })
      setText($('holdCount'),holding);$('heldBox').hidden=!holding
      const key=manual.join(',')
      if(readyIds!==key){
        readyIds=key
        const select=$('callWho'),last=+select.value
        select.innerHTML=manual.map(i=>`<option value="${i}">${esc(data.people[i].name)} · ${data.people[i].gate.at==='entry'?'Entrance':'Pre-consultation'}</option>`).join('')
        if(manual.includes(last))select.value=String(last)
        $('dispatch').hidden=!manual.length
      }
      const peak=[...lines].sort((a,b)=>b[1]-a[1])[0]
      $('liveQueue').hidden=!peak
      if(peak)setText($('liveQueue'),peak[0]+' · '+peak[1]+' waiting'+(lines.size>1?' · +'+(lines.size-1)+(lines.size===2?' station':' stations'):'')+'  ›')
      setText($('movingCount'),inProgress);setText($('queueCount'),line)
      setText($('doneCount'),done+' / '+rows.length)
    }
    world.drawPeople(spacing(lastSamples,dt,snap),picked,active,now,dt,snap)
  }
  function jumpNext(t,dir){
    const {track}=sim.patients[picked]
    const available=track.stops.filter(s=>!s.blocked)
    const next=dir>0?available.find(s=>s.seconds>t+.02):available.reverse().find(s=>s.seconds<t-.02)
    stop();ui.seek(next?.seconds??(dir===1?sim.seconds:0))
  }
  function fresh(index,r){
    const p=makePerson(data,index,r)
    let n=index
    while(data.people.some(a=>a.name===p.name))p.name='Patient '+number(++n)
    while(data.people.some(a=>a.color===p.color))p.color=colourFor(++index)
    return p
  }
  function addPerson(copy=false){
    if(data.people.length>=LIMIT)return
    const original=person()
    change(()=>{
      const p=fresh(data.people.length,route(original))
      if(copy)Object.assign(p,{start:original.start,skip:[...original.skip],speed:original.speed})
      data.people.push(p);picked=data.people.length-1
    })
  }
  function resize(count){
    const target=integer(count,1,LIMIT)
    if(target===data.people.length){$('population').value=target;return}
    change(()=>{
      while(data.people.length<target)data.people.push(fresh(data.people.length,route(person())))
      data.people.length=target
      picked=target-1
    })
  }
  async function assign(){
    stop()
    const draft=data.people.map(p=>({...p,skip:[...p.skip]}))
    // Device identity, rather than its editable caption, determines a column.
    const columns=new Map()
    for(const r of data.routes)for(const n of optional(r)){
      if(n.consult||isCheck(n))columns.set(fieldKey(n),n)
    }
    const groups=sections.map(section=>({
      ...section,items:[...columns.values()].filter(n=>roomOf(n)===section.key)
    })).filter(g=>g.items.length)
    const fields=groups.flatMap(g=>g.items)
    if(!fields.length)return tell('Add equipment or a test stop before assigning tests.')
    const answer=ask('Assign Tests and Exam Rooms',`
      <div class="fine">Each row is one patient. Click a column heading to select or clear the column. Select both rooms for two visits in sequence. A dash means the route skips that item.</div>
      <div class="tableScroll" id="assignment" tabindex="0" aria-label="Test and exam room assignments"></div>
      <div class="line assignFoot"><button type="button" id="matrixAll">Select All Tests</button>
      <button type="button" id="matrixNone">Clear Tests</button>
      <span class="fill"></span><span id="matrixTotal"></span></div>`,'Apply Assignments')
    const panel=$('assignment')
    const head=`<thead><tr>
      <th scope="col" rowspan="2">Patient</th><th scope="col" rowspan="2">Route</th>
      ${groups.map(g=>`<th scope="colgroup" data-section="${g.key}" colspan="${g.items.length}">${g.title}</th>`).join('')}
      </tr><tr>${fields.map((f,j)=>`<th scope="col" data-section="${roomOf(f)}">
        <button type="button" data-toggle-col="${j}" title="Toggle column · ${esc(f.name)}"><span>${esc(f.name)}</span><b id="col${j}"></b></button></th>`).join('')}</tr></thead>`
    const keys=fields.map(fieldKey)
    function refresh(){
      const top=panel.scrollTop,x=panel.scrollLeft
      const lists=draft.map(p=>{
        const cells=new Map()
        for(const n of optional(route(p))){
          if(!n.consult&&!isCheck(n))continue
          const key=fieldKey(n)
          if(!cells.has(key))cells.set(key,[])
          cells.get(key).push(n.uid)
        }
        return cells
      })
      let html='<table>'+head+'<tbody>'
      html+=draft.map((p,i)=>`<tr><td><div class="line">${tag(p.color,i)}<span class="ellipsis" title="${esc(p.name)}">${esc(p.name)}</span></div></td>
        <td><select data-proute="${i}" aria-label="${esc(p.name)}’s route">${selectRoute(p.routeId)}</select></td>
        ${fields.map((f,j)=>{
          const nodes=lists[i].get(keys[j])
          if(!nodes)return '<td>—</td>'
          const marked=nodes.some(uid=>!p.skip.includes(uid))
          return `<td data-section="${roomOf(f)}"><label><input type="checkbox" data-row="${i}" data-col="${j}" ${marked?'checked':''} aria-label="${esc(p.name)} · ${esc(f.name)}"></label></td>`
        }).join('')}</tr>`).join('')
      panel.innerHTML=html+'</tbody></table>'
      panel.scrollTop=top;panel.scrollLeft=x
      const cols=fields.map(()=>[])
      const update=()=>{
        let checks=0,visits=0
        cols.forEach((inputs,j)=>{
          const count=inputs.filter(el=>el.checked).length
          $('col'+j).textContent=count+(count===1?' patient':' patients')
          if(fields[j].consult)visits+=count
          else checks+=count
        })
        $('matrixTotal').textContent=draft.length+(draft.length===1?' patient':' patients')+' · '+checks+(checks===1?' test':' tests')+' · '+visits+(visits===1?' visit':' visits')
      }
      function setChecked(el,on){
        el.checked=on
        const i=+el.dataset.row,j=+el.dataset.col
        const skip=new Set(draft[i].skip)
        for(const id of lists[i].get(keys[j]))on?skip.delete(id):skip.add(id)
        draft[i].skip=[...skip]
      }
      panel.querySelectorAll('[data-proute]').forEach(el=>el.onchange=()=>{
        choosePatientRoute(data,draft[+el.dataset.proute],data.routes.find(r=>r.id===el.value))
        refresh()
      })
      panel.querySelectorAll('input').forEach(el=>{
        cols[+el.dataset.col].push(el)
        el.onchange=()=>{setChecked(el,el.checked);update()}
      })
      panel.querySelectorAll('[data-toggle-col]').forEach((button,j)=>{
        button.disabled=!cols[j].length
        button.onclick=()=>{
          const on=cols[j].some(el=>!el.checked)
          for(const el of cols[j])setChecked(el,on)
          update()
        }
      })
      update()
    }
    refresh()
    function every(on){
      for(const p of draft){
        const skip=new Set(p.skip)
        for(const n of optional(route(p)).filter(isCheck))on?skip.delete(n.uid):skip.add(n.uid)
        p.skip=[...skip]
      }
      refresh()
    }
    $('matrixAll').onclick=()=>every(true)
    $('matrixNone').onclick=()=>every(false)
    if(await answer)change(()=>data.people=draft)
  }
  async function batch(){
    stop()
    const original=person()
    const result=ask('Batch Setup',`
      <section class="batchFields">
      <label>Patients (1–${LIMIT})<input type="number" required name="size" min="1" max="${LIMIT}" value="${data.people.length}"></label>
      <label>Test assignments<select name="pattern" id="pattern">
        <option value="keep">Keep each patient’s settings</option>
        <option value="same">Copy ${esc(original.name)}’s route and tests to everyone</option>
        <option value="mixed">Alternate one test, two tests, and further investigations</option>
        <option value="full">Rotate through all routes with all tests and visits</option>
      </select></label>
      <label>Start schedule<select name="policy" id="policy">
        <option value="all">Start together and clear holds</option><option value="interval">Stagger starts and clear holds</option><option value="keep" ${data.people.some(p=>p.gate)?'selected':''}>Keep start times and hold rules</option>
      </select></label>
      <label id="intervalBox" hidden>Start interval (seconds)<input type="number" name="interval" min="1" max="1800" step="1" value="5" required></label>
      <p class="fine">Reducing the count removes patients from the end of the list. You can undo batch changes.</p>
      </section>`,'Apply Schedule')
    $('policy').onchange=()=>{$('intervalBox').hidden=$('policy').value!=='interval';$('intervalBox').querySelector('input').disabled=$('intervalBox').hidden}
    const config=await result
    if(!config)return
    change(()=>{
      const presets=example(data)
      const next=[]
      for(let i=0;i<+config.size;i++){
        const old=data.people[i]
        const r=data.routes[i%data.routes.length]
        let source
        if(config.pattern==='same')source=original
        else if(config.pattern==='mixed')source=presets[i%presets.length]
        else if(config.pattern==='full')source={...makePerson(data,i,r),skip:[]}
        else source=old||makePerson(data,i)
        const v={...source,skip:[...source.skip],id:old?.id||uid(),name:old?.name||'Patient '+number(i),color:old?.color||colourFor(i)}
        v.start=config.policy==='interval'?+config.interval*i:config.policy==='keep'?old?.start||0:0
        delete v.gate
        if(config.policy==='keep'&&old?.gate)v.gate={...old.gate}
        next.push(v)
      }
      data.people=next;picked=Math.min(picked,next.length-1)
    })
  }
  async function facilities(){
    stop()
    const list=[...stations(data)]
    if(!list.length)return tell('Use Add Stop to add a stop between the entrance and exit first.')
    const value=(obj,name,fallback)=>Object.hasOwn(obj,name)?obj[name]:fallback
    const pending=ask('Station Settings',`
      <p class="fine">Stops with the same name share capacity. When full, patients queue in arrival order. Set the time to 0 to pass through, or leave it blank to use the route’s stop duration.</p>
      <div class="tableScroll">
        <table class="capacityTable"><thead><tr><th>Station</th><th>Capacity</th><th>Seconds per patient</th></tr></thead>
        <tbody>${list.map(([name,wait],i)=>`<tr><td>${esc(name)}</td>
          <td><input aria-label="Capacity at ${esc(name)}" type="number" min="1" max="${LIMIT}" required name="cap${i}" value="${value(data.capacity,name,1)}"></td>
          <td><input aria-label="Seconds per patient at ${esc(name)}" type="number" min="0" max="600" name="duration${i}" value="${value(data.durations,name,'')}" placeholder="${wait} s"></td></tr>`).join('')}</tbody>
        </table>
      </div>`,'Apply Settings')
    const result=await pending
    if(!result)return
    change(()=>{
      data.capacity=Object.fromEntries(list.map(([name],i)=>[name,+result['cap'+i]]))
      data.durations=Object.fromEntries(list.flatMap(([name],i)=>result['duration'+i]!==''?[[name,+result['duration'+i]]]:[]))
    })
  }
  function itinerary(){
    stop()
    const s=sim.patients[picked]
    ask('Patient Itinerary',`
    <div class="line">${tag(person().color,picked)}<b class="ellipsis">${esc(person().name)}</b><span>${s.track.meters.toFixed(1)} m</span></div>
    ${s.gate?`<p class="fine">${esc(describeGate(data,person(),fmt))} · ${s.blocked?'Awaiting release':'Released at '+fmt(s.gate.until)+' · Hold '+waitLabel(s.hold)}</p>`:''}
    <div class="tableScroll"><table><thead><tr><th>Jump to stop</th><th>Start</th><th>Queue</th><th>Duration</th></tr></thead><tbody>
    ${s.track.stops.map((n,i)=>n.blocked?`<tr><td>${esc(n.name)}</td><td>On hold</td><td>—</td><td>—</td></tr>`:`<tr><td><button class="stationJump" data-jump="${i}">${esc(n.name)}</button></td><td>${fmt(n.seconds)}</td><td>${waitLabel(n.queue)}</td><td>${n.wait} s</td></tr>`).join('')}
    </tbody></table></div>`,'Got it')
    qsa('[data-jump]').forEach(b=>b.onclick=ev=>{
      ev.preventDefault();$('dialog').close()
      ui.seek(s.track.stops[+b.dataset.jump].seconds)
      if(ui.narrow())ui.panel(false)
    })
  }
  function report(){
    showBottlenecks(data,sim,{...ui,select,itinerary:i=>{select(i);itinerary()}})
  }
  function openGates(){gateEditor(data,picked,world.obstacles,ui)}
  $('gateSetup').onclick=openGates
  $('liveQueue').onclick=report
  $('callNow').onclick=()=>{
    const i=+$('callWho').value,p=data.people[i],time=ui.time()
    if(!p||p.gate?.after!=='manual'||p.gate.releasedAt!==undefined||sim.patients[i].track.sample(time).status!=='holding')return
    const resume=ui.isPlaying()||time>=sim.seconds
    mutate(()=>{p.gate.releasedAt=time;picked=i},time)
    tell('Called '+p.name+(p.gate.delay?' · Release in '+p.gate.delay+' s':''),1700)
    if(resume)ui.resume()
  }
  $('population').onchange=e=>resize(e.target.value)
  $('population').onkeydown=e=>{if(e.key==='Enter')e.target.blur()}
  $('more').onclick=()=>addPerson()
  $('fewer').onclick=()=>resize(data.people.length-1)
  $('batch').onclick=batch
  $('assign').onclick=assign
  $('facilities').onclick=facilities
  $('devices').onclick=()=>ui.devices()
  $('results').onclick=report
  $('activeName').onclick=()=>ui.setView('follow')
  return {setup,select,update,jumpNext,routeId:()=>person().routeId,reset:()=>{picked=0;personalOpen=false}}
}
