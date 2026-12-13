import {t,label as localize} from './i18n.js'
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
  const methods=[['delay',t('Fixed wait','固定时长')],['manual',t('Manual release','手动放行')],['consult',t('After exam','对方就诊结束')],['exit',t('After exit','对方离场')],['stop',t('After station','对方完成指定站点')]]
  dialog.innerHTML=`
  <form>
    <div class="line"><h2 id="gateTitle">${t('Wait &amp; Release','等待与放行')}</h2><div class="fill"></div><button type="button" class="square g-cancel" aria-label="${t('Close','关闭')}">${icon('x')}</button></div>
    <p class="g-sub">${t('Patients waiting at the entrance stay off the map. At Pre-consultation, they wait beside the desk and join the queue only after release.','在入口等候的患者暂不进入场景。在预问诊等候的患者会先走到台旁，放行后再排队，等候期间不占用工位。')}</p>
    <div class="g-presets"><b>${t('Presets','快捷安排')}</b>
      <button type="button" data-rule="all">${t('Start together','同时进场')}</button>
      <button type="button" data-rule="burst" ${!preNode?'disabled':''}>${t('Intake rush','预问诊拥堵示例')}</button>
      <button type="button" data-rule="consult" ${people.length<2?'disabled':''}>${t('After previous exam','上一人就诊结束后进场')}</button>
      <button type="button" data-rule="exit" ${people.length<2?'disabled':''}>${t('After previous exit','上一人离场后进场')}</button>
      <button type="button" data-rule="manual">${people.length>1?t('First in, call others','首人先行，其余叫号'):t('Manual release','手动放行')}</button>
      <button type="button" id="randomOpen" aria-expanded="false" ${people.length<2?'disabled':''}>${t('Random arrivals','随机进场')}</button>
    </div>
    <fieldset class="g-config" id="randomConfig" hidden disabled>
      <label>${t('Arrival gap','相邻患者间隔')} <input name="minGap" type="number" aria-label="${t('Minimum gap in seconds','最小间隔秒数')}" min="0" max="${maxGap}" value="3" required>${t(' to ',' 至 ')}<input name="maxGap" aria-label="${t('Maximum gap in seconds','最大间隔秒数')}" type="number" min="0" max="${maxGap}" value="15" required>${t(' s',' 秒')}</label>
      <button type="button" class="editBtn" id="randomize">${t('Set start times','生成出发时间')}</button>
      <small>${t('Starts at 0 s and replaces all wait rules. Save to replay these times.','首人从 0 秒出发，替换所有等候规则。保存后可按本次时间重放。')}</small>
    </fieldset>
    <div class="g-config" ${preNode?'':'hidden'}>
      <b>${localize('Pre-consultation')}</b>
      <label>${t('Capacity','同时接待人数')} <input type="number" name="cap" min="1" max="30" required value="${project.capacity['Pre-consultation']??1}"></label>
      <label>${t('Time per patient','每人用时')} <input type="number" name="service" min="0" max="600" placeholder="${preNode?.wait??0}" value="${project.durations['Pre-consultation']??''}">${t(' s',' 秒')}</label>
      <small>${t('Leave blank to use the station time.','留空沿用站点时间。')}</small>
    </div>
    <div class="g-list">
      <div class="g-head g-grid"><span>${t('Patient','患者')}</span><span>${t('Start (s)','最早出发（秒）')}</span><span>${t('Wait at','等候位置')}</span><span>${t('Release rule','放行条件')}</span><span>${t('Patient / station','等待对象 / 站点')}</span><span>${t('Delay (s)','等候或延后（秒）')}</span><span>${t('Release','预计放行')}</span></div>
      <div class="g-rows"></div>
    </div>
    <div class="g-info"><span>${t('“After exam” uses the last exam room visit. “After exit” uses the end of the route. Delays start at the selected event.','就诊结束指完成最后一间诊室的就诊，离场指走完全程。延后时间从所选事件发生时算起。')}</span>
    <button id="clearCalls" type="button">${t('Clear calls','清除叫号记录')}</button></div>
    <div class="g-bottom"><div id="gatePreview" role="status"></div>
      <div class="line"><button type="button" class="secondary g-cancel">${t('Cancel','取消')}</button><button type="submit" class="primary">${t('Apply','应用安排')}</button></div></div>
  </form>`
  document.body.append(dialog)
  const form=$('form')
  const row=(p,i)=>{
    const g=p.gate,at=g?.at||'none',after=g?.after
    const others=people.filter(v=>v!==p)
    const other=people.find(v=>v.id===g?.who)
    const target=linked(after)
    const dest=after==='stop'&&other?selectedStops(data,other).map(n=>[n.uid,localize(n.name)]):[]
    const label=esc(localize(p.name))
    return `<div class="g-row g-grid ${i===picked?'g-picked':''}" data-gate-row="${i}">
    <b title="${label}"><i style="background:${p.color}"></i>${label}</b>
    <label><span>${t('Start (s)','最早出发（秒）')}</span><input type="number" data-g="start" min="0" max="86400" required value="${p.start}" aria-label="${label}${t(' earliest start in seconds',' 最早出发秒数')}"></label>
    <label><span>${t('Wait at','等候位置')}</span><select data-g="at" aria-label="${label}${t(' wait location',' 等候位置')}">${options([['none',t('None','不等候')],['entry',localize('Entrance')],['pre',pre[i]?t('Pre-consult','预问诊'):t('No pre-consult','未选预问诊'),!pre[i]]],at)}</select></label>
    <label><span>${t('Release rule','放行条件')}</span><select data-g="after" aria-label="${label}${t(' release rule',' 放行条件')}" ${g?'':'disabled'}>${g?options(methods.map(([v,k])=>[v,k,linked(v)&&!others.length]),after):'<option>'+t('No wait','直接出发')+'</option>'}</select></label>
    <div class="g-target">${target?`<label><span>${t('Patient','患者')}</span><select data-g="who" aria-label="${label}${t(' linked patient',' 等待对象')}">${options(others.map(v=>[v.id,localize(v.name)]),g.who)}</select></label>
    ${after==='stop'?`<label><span>${t('Station','站点')}</span><select data-g="stopUid" aria-label="${label}${t(' trigger station',' 等待站点')}">${options(dest,g.stopUid)}</select></label>`:''}`:
    after==='manual'?g.releasedAt==null?t('During playback','播放时放行'):`<button class="clear-one" type="button">${t('Called '+fmt(g.releasedAt),fmt(g.releasedAt)+' 已叫号')} ×</button>`:after==='delay'?t('From arrival','到达后计时'):'—'}</div>
    <label><span>${after==='delay'?t('Wait','等候'):t('Delay','延后')}${t(' (s)','（秒）')}</span><input data-g="delay" type="number" min="0" max="86400" value="${g?.delay??0}" required ${g?'':'disabled'} aria-label="${label}${t(' delay in seconds',' 等候或延后秒数')}"></label>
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
    let fail=preNode&&(!seconds(cap,30)||!cap||!time.validity.valid)?t('Check the capacity and service time for Pre-consultation.','请检查预问诊人数和每人用时。'):''
    for(const [i,p] of people.entries()){
      const error=!seconds(p.start)||p.gate&&!seconds(p.gate.delay)?t('Enter a whole number from 0 to 86,400 seconds.','请输入 0 到 86,400 之间的整数秒。'):gateError(data,p)
      rows[i].classList.toggle('g-error',!!error)
      if(error&&!fail)fail=localize(p.name)+' · '+error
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
      rows[i].querySelector('output').textContent=v.blocked?t('On hold','待放行'):fmt(v.gate?.until??v.start)
    })
    const stats=analyzeQueues(sim)
    const peak=t('Peak queue '+stats.peak,'排队峰值 '+stats.peak+' 人')
    const worst=stats.peak?t('Most time in line at ','累计排队时间最长的站点为 ')+esc(localize(stats.worst)):t('No queues','暂无排队')
    const end=Math.round(sim.seconds)
    const timing=blocked?t(blocked+' on hold',blocked+' 人待放行'):t('Finish in ~'+end+' s','预计 '+end+' 秒后全部完成')
    box.innerHTML=`<b>${peak}</b> · ${worst} · ${timing}`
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
        maxGap.setCustomValidity(t('The maximum gap must be at least the minimum gap.','最大间隔不能小于最小间隔。'))
        maxGap.reportValidity();return
      }
      let start=0
      people.forEach((p,i)=>{
        if(i)start+=min+Math.floor(Math.random()*(max-min+1))
        p.start=start;delete p.gate
      })
      el.textContent=t('Regenerate','重新生成');return render()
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
    if(people.some(p=>p.gate?.after==='manual'&&p.gate.releasedAt===undefined))tell(t('During playback, select a waiting patient and click Release Now.','播放时选择等候的患者，点击「立即放行」。'),3600)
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
