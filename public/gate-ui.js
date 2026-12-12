import {linked,selectedStops,hasPre,gateError} from './gates.js'
import {forEngine} from './people.js'
import {buildSimulation} from './simulation.js'
import {analyzeQueues} from './bottlenecks.js'
import {icon} from './icons.js'

const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
const options=(values,current)=>values.map(([v,label,disabled])=>`<option value="${esc(v)}" ${v===current?'selected':''} ${disabled?'disabled':''}>${esc(label)}</option>`).join('')
const seconds=(v,max=86400)=>Number.isInteger(v)&&v>=0&&v<=max
export function gateEditor(project,picked,blocks,{stop,mutate,fmt,tell}){
  stop()
  const data={...project,capacity:{...project.capacity},durations:{...project.durations},people:structuredClone(project.people)}
  const people=data.people
  const preNode=project.routes.flatMap(r=>r.nodes).find(n=>n.name==='Pre-consultation')
  const pre=people.map(p=>hasPre(data,p))
  const dialog=document.createElement('dialog')
  dialog.id='gateDialog';dialog.setAttribute('aria-labelledby','gateTitle')
  const $=s=>dialog.querySelector(s)
  const maxGap=Math.floor(86400/Math.max(1,people.length-1))
  const methods=[['delay','Fixed wait'],['manual','Manual release'],['consult','After exam'],['exit','After exit'],['stop','After station']]
  dialog.innerHTML=`
  <form>
    <div class="line"><h2 id="gateTitle">Wait &amp; Release</h2><div class="fill"></div><button type="button" class="square g-cancel" aria-label="Close">${icon('x')}</button></div>
    <p class="g-sub">Patients waiting at the entrance stay off the map. At Pre-consultation, they wait beside the desk and join the queue only after release.</p>
    <div class="g-presets"><b>Presets</b>
      <button type="button" data-rule="all">Start together</button>
      <button type="button" data-rule="burst" ${!preNode?'disabled':''}>Intake rush</button>
      <button type="button" data-rule="consult" ${people.length<2?'disabled':''}>After previous exam</button>
      <button type="button" data-rule="exit" ${people.length<2?'disabled':''}>After previous exit</button>
      <button type="button" data-rule="manual">${people.length>1?'First in, call others':'Manual release'}</button>
      <button type="button" id="randomOpen" aria-expanded="false" ${people.length<2?'disabled':''}>Random arrivals</button>
    </div>
    <fieldset class="g-config" id="randomConfig" hidden disabled>
      <label>Arrival gap <input name="minGap" type="number" aria-label="Minimum gap in seconds" min="0" max="${maxGap}" value="3" required> to <input name="maxGap" aria-label="Maximum gap in seconds" type="number" min="0" max="${maxGap}" value="15" required> s</label>
      <button type="button" class="editBtn" id="randomize">Set start times</button>
      <small>Starts at 0 s and replaces all wait rules. Save to replay these times.</small>
    </fieldset>
    <div class="g-config" ${preNode?'':'hidden'}>
      <b>Pre-consultation</b>
      <label>Capacity <input type="number" name="cap" min="1" max="30" required value="${project.capacity['Pre-consultation']??1}"></label>
      <label>Time per patient <input type="number" name="service" min="0" max="600" placeholder="${preNode?.wait??0}" value="${project.durations['Pre-consultation']??''}"> s</label>
      <small>Leave blank to use the station time.</small>
    </div>
    <div class="g-list">
      <div class="g-head g-grid"><span>Patient</span><span>Start (s)</span><span>Wait at</span><span>Release rule</span><span>Patient / station</span><span>Delay (s)</span><span>Release</span></div>
      <div class="g-rows"></div>
    </div>
    <div class="g-info"><span>“After exam” uses the last exam room visit. “After exit” uses the end of the route. Delays start at the selected event.</span>
    <button id="clearCalls" type="button">Clear calls</button></div>
    <div class="g-bottom"><div id="gatePreview" role="status"></div>
      <div class="line"><button type="button" class="secondary g-cancel">Cancel</button><button type="submit" class="primary">Apply</button></div></div>
  </form>`
  document.body.append(dialog)
  const form=$('form')
  const row=(p,i)=>{
    const g=p.gate,at=g?.at||'none',after=g?.after
    const others=people.filter(v=>v!==p)
    const other=people.find(v=>v.id===g?.who)
    const target=linked(after)
    const dest=after==='stop'&&other?selectedStops(data,other).map(n=>[n.uid,n.name]):[]
    const label=esc(p.name)
    return `<div class="g-row g-grid ${i===picked?'g-picked':''}" data-gate-row="${i}">
    <b title="${label}"><i style="background:${p.color}"></i>${label}</b>
    <label><span>Start (s)</span><input type="number" data-g="start" min="0" max="86400" required value="${p.start}" aria-label="${label} earliest start in seconds"></label>
    <label><span>Wait at</span><select data-g="at" aria-label="${label} wait location">${options([['none','None'],['entry','Entrance'],['pre',pre[i]?'Pre-consult':'No pre-consult',!pre[i]]],at)}</select></label>
    <label><span>Release rule</span><select data-g="after" aria-label="${label} release rule" ${g?'':'disabled'}>${g?options(methods.map(([v,k])=>[v,k,linked(v)&&!others.length]),after):'<option>No wait</option>'}</select></label>
    <div class="g-target">${target?`<label><span>Patient</span><select data-g="who" aria-label="${label} linked patient">${options(others.map(v=>[v.id,v.name]),g.who)}</select></label>
    ${after==='stop'?`<label><span>Station</span><select data-g="stopUid" aria-label="${label} trigger station">${options(dest,g.stopUid)}</select></label>`:''}`:
    after==='manual'?g.releasedAt==null?'During playback':`<button class="clear-one" type="button">Called ${fmt(g.releasedAt)} ×</button>`:after==='delay'?'From arrival':'—'}</div>
    <label><span>${after==='delay'?'Wait':'Delay'} (s)</span><input data-g="delay" type="number" min="0" max="86400" value="${g?.delay??0}" required ${g?'':'disabled'} aria-label="${label} delay in seconds"></label>
    <output></output></div>`
  }
  function render(){
    const scroll=$('.g-list').scrollTop
    $('.g-rows').innerHTML=people.map(row).join('')
    $('.g-list').scrollTop=scroll
    preview()
  }
  let timer
  function preview(){
    clearTimeout(timer)
    const box=$('#gatePreview')
    const rows=[...dialog.querySelectorAll('.g-row')]
    const cap=form.elements.cap.valueAsNumber,time=form.elements.service
    let fail=preNode&&(!seconds(cap,30)||!cap||!time.validity.valid)?'Check the capacity and service time for Pre-consultation.':''
    for(const [i,p] of people.entries()){
      const error=!seconds(p.start)||p.gate&&!seconds(p.gate.delay)?'Enter a whole number from 0 to 86,400 seconds.':gateError(data,p)
      rows[i].classList.toggle('g-error',!!error)
      if(error&&!fail)fail=p.name+' · '+error
      rows[i].querySelector('output').textContent='—'
    }
    $('#clearCalls').disabled=!people.some(p=>p.gate?.releasedAt!==undefined)
    box.classList.toggle('warning',!!fail)
    $('button[type=submit]').disabled=!!fail
    if(fail){box.textContent=fail;return false}
    if(preNode){
      data.capacity['Pre-consultation']=cap
      if(time.value==='')delete data.durations['Pre-consultation']
      else data.durations['Pre-consultation']=time.valueAsNumber
    }
    const sim=buildSimulation(forEngine(data),blocks)
    let blocked=0
    sim.patients.forEach((v,i)=>{
      if(v.blocked)blocked++
      rows[i].querySelector('output').textContent=v.blocked?'On hold':fmt(v.gate?.until??v.start)
    })
    const stats=analyzeQueues(sim)
    box.innerHTML=`<b>Peak queue ${stats.peak}</b> ${stats.peak?'· Most time in line at '+esc(stats.worst):'· No queues'}${blocked?' · '+blocked+' on hold':' · Finish in ~'+Math.round(sim.seconds)+' s'}`
    return true
  }
  function fields(el){
    const r=el.closest('[data-gate-row]'),i=+r.dataset.gateRow
    return [people[i],i]
  }
  form.oninput=e=>{
    const el=e.target
    if(el.type!=='number')return
    if(el.closest('#randomConfig')){form.elements.maxGap.setCustomValidity('');return}
    if(el.dataset.g){
      const [p]=fields(el)
      if(el.dataset.g==='start')p.start=el.valueAsNumber
      else p.gate.delay=el.valueAsNumber
    }
    clearTimeout(timer);timer=setTimeout(preview,140)
  }
  form.onchange=e=>{
    const el=e.target,k=el.dataset.g
    if(!k||el.tagName!=='SELECT')return
    const [p,i]=fields(el)
    const val=el.value,old=p.gate
    if(k==='at'){
      if(val==='none')delete p.gate
      else p.gate={...(old||{after:'delay',delay:10}),at:val}
    }else{
      const after=k==='after'?val:old.after
      const g={at:old.at,after,delay:k==='after'?(after==='delay'?10:0):old.delay}
      if(linked(after)){
        const prior=people[i-1]||people[i+1]
        g.who=k==='who'?val:old.who||prior.id
        if(after==='stop'){
          const other=people.find(v=>v.id===g.who)
          const stops=selectedStops(data,other)
          g.stopUid=k==='stopUid'?val:(stops.find(n=>n.name==='Pre-consultation')||stops.at(-1)).uid
        }
      }
      p.gate=g
    }
    render()
  }
  dialog.onclick=e=>{
    const el=e.target.closest('button')
    if(!el)return
    if(el.classList.contains('g-cancel'))return dialog.close()
    if(el.id==='clearCalls'){people.forEach(p=>{if(p.gate)delete p.gate.releasedAt});return render()}
    if(el.classList.contains('clear-one')){delete fields(el)[0].gate.releasedAt;return render()}
    const box=$('#randomConfig')
    const openRandom=show=>{
      box.hidden=box.disabled=!show
      $('#randomOpen').setAttribute('aria-expanded',String(show))
    }
    if(el.id==='randomOpen')return openRandom(box.hidden)
    if(el.id==='randomize'){
      const {minGap,maxGap}=form.elements
      minGap.setCustomValidity('');maxGap.setCustomValidity('')
      if(!minGap.reportValidity()||!maxGap.reportValidity())return
      const min=minGap.valueAsNumber,max=maxGap.valueAsNumber
      if(min>max){
        maxGap.setCustomValidity('The maximum gap must be at least the minimum gap.')
        maxGap.reportValidity();return
      }
      let start=0
      people.forEach((p,i)=>{
        if(i)start+=min+Math.floor(Math.random()*(max-min+1))
        p.start=start;delete p.gate
      })
      el.textContent='Regenerate';return render()
    }
    const type=el.dataset.rule
    if(!type)return
    openRandom(false)
    if(type==='burst'){form.elements.cap.value='1';form.elements.service.value='15'}
    people.forEach((p,i)=>{
      delete p.gate;p.start=0
      if((i||people.length===1)&&type==='manual')p.gate={at:'entry',after:'manual',delay:0}
      if(i&&linked(type))p.gate={at:'entry',after:type,who:people[i-1].id,delay:0}
    })
    render()
  }
  form.onsubmit=e=>{
    e.preventDefault()
    if(!preview())return
    dialog.close()
    mutate(()=>{project.people=people;project.capacity=data.capacity;project.durations=data.durations},0)
    if(people.some(p=>p.gate?.after==='manual'&&p.gate.releasedAt===undefined))tell('During playback, select a waiting patient and click Release Now.',3600)
  }
  form.onkeydown=e=>{
    if(e.key==='Enter'&&e.target.closest('#randomConfig')){
      e.preventDefault();$('#randomize').click()
    }
  }
  dialog.onclose=()=>{clearTimeout(timer);dialog.remove()}
  render();dialog.showModal()
  $('.g-picked')?.scrollIntoView({block:'nearest'})
}
