// Sweep the same half-open intervals as track.sample(). Processing departures
// before arrivals makes a hand-off at exactly the same time count only once.
function sweep(waits,series=false){
  const events=[]
  for(const q of waits)events.push({t:q.from,start:true,q},{t:q.until,start:false,q})
  events.sort((a,b)=>a.t-b.t||Number(a.start)-Number(b.start))
  const active=new Set(),timeline=[]
  let peak=0,peakAt=0,peakPerson=null,peakStation=''
  for(let i=0;i<events.length;){
    const t=events[i].t
    while(i<events.length&&events[i].t===t){
      const {q,start}=events[i++]
      if(start)active.add(q)
      else active.delete(q)
    }
    // A jump from the full-floor chart should land in the busiest queue
    // at that instant, not necessarily the one which started first.
    let current=active.values().next().value
    const queues=new Map()
    if(series)for(const q of active){
      const row=queues.get(q.station)||{name:q.station,person:q.person,count:0}
      row.count++;queues.set(q.station,row)
    }
    const locations=[...queues.values()].sort((a,b)=>b.count-a.count)
    if(locations.length)current={station:locations[0].name,person:locations[0].person}
    if(active.size>peak){
      peak=active.size;peakAt=t;peakPerson=current.person;peakStation=current.station
    }
    if(series)timeline.push({t,count:active.size,person:current?.person??null,locations})
  }
  return {peak,peakAt,peakPerson,peakStation,timeline}
}

// Durations and times are seconds. Only occupancy-induced waiting belongs
// in this metric. Release controls and the service duration are separate.
export function analyzeQueues(sim){
  const byName=new Map(),waits=[]
  let totalWait=0,longest=null,totalHold=0,completed=0,elapsed=0
  const people=sim.patients.map((patient,index)=>{
    const {gate,start=0,end,track}=patient
    const blocked=!!patient.blocked||gate?.until===null
    const hold=Number.isFinite(patient.hold)?Math.max(0,patient.hold):
      gate&&Number.isFinite(gate.until)?Math.max(0,gate.until-gate.from):0
    if(!blocked&&Number.isFinite(end)){completed++;elapsed+=end-start}
    if(!blocked)totalHold+=hold
    const meters=blocked?track.sample?.(sim.seconds)?.meters:track.meters
    const person={index,start,end:blocked?null:end,blocked,hold,gate,meters,
      visits:0,delays:0,totalWait:0,longest:null}
    for(const s of track.stops){
      if(s.blocked||(!(s.wait>0)&&!(s.queue>0)))continue
      const station=s.name
      if(!byName.has(station))byName.set(station,{
        name:station,visits:0,delays:0,totalWait:0,maxWait:0,longest:null,waits:[]
      })
      const row=byName.get(station)
      row.visits++;person.visits++
      if(!(s.queue>1e-8))continue
      const seconds=s.queue
      const from=s.queueStart??s.arrival??(s.seconds-seconds)
      const until=s.queueEnd??(from+seconds)
      const q={person:index,station,from,until,seconds}
      waits.push(q);row.waits.push(q)
      totalWait+=seconds;person.totalWait+=seconds;row.totalWait+=seconds
      row.delays++;person.delays++
      if(seconds>row.maxWait){row.maxWait=seconds;row.longest=q}
      if(!longest||seconds>longest.seconds)longest=q
      if(!person.longest||seconds>person.longest.seconds)person.longest=q
    }
    return person
  })
  const stations=[...byName.values()].map(({waits,...row})=>{
    const {peak,peakAt,peakPerson}=sweep(waits)
    return {...row,peak,peakAt,peakPerson,meanWait:row.totalWait/row.visits}
  }).sort((a,b)=>b.totalWait-a.totalWait||b.peak-a.peak||b.maxWait-a.maxWait)
  const n=people.length
  return {
    ...sweep(waits,true),worst:totalWait?stations[0].name:'',longest,maxWait:longest?.seconds||0,
    totalWait,totalHold,stations,people,meanWait:n?totalWait/n:0,completed,
    meanDuration:completed?elapsed/completed:null,delayed:people.filter(p=>p.delays).length,
    pending:people.filter(p=>p.blocked).length
  }
}

const count=(n,noun)=>n+' '+noun+(n===1?'':'s')
const esc=s=>String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]))
function duration(s){
  if(!Number.isFinite(s))return '—'
  if(s>0&&s<.1)return 'Under 0.1 s'
  const tenths=Math.round(s*10)
  return tenths<600?tenths/10+' s':Math.floor(tenths/600)+' min'+(tenths%600?' '+tenths%600/10+' s':'')
}

const css=`
#queueReport{width:1000px;max-width:96vw;max-height:93dvh;padding:0;overflow:hidden;line-height:1.5;color:#213752}
#queueReport[open]{display:flex;flex-direction:column}
#queueReport .qr-head{display:flex;align-items:center;padding:15px 22px;border-bottom:1px solid #e3eaf1;gap:14px;flex-shrink:0}
#queueReport .qr-head h2{font-size:17px}
#queueReport .qr-head span{font-size:12px;color:#5f7088}
#queueReport .qr-head button{margin-left:auto;height:30px;width:30px;padding:0;color:#42556b;font-size:23px;font-weight:400}
#queueReport .qr-body{overflow:auto;overscroll-behavior:contain;padding:18px 22px 20px;scrollbar-width:thin}
#queueReport .qr-lead{font-size:14px;overflow-wrap:anywhere}
#queueReport .qr-lead b{color:#ab480d}
#queueReport .qr-metrics{display:grid;grid-template-columns:repeat(4,1fr);margin:15px 0 20px;border-radius:11px;padding:13px 0;background:#f3f7fc}
#queueReport .qr-stat{padding:0 15px;min-width:0;font-size:12px;color:#52667f}
#queueReport .qr-stat+.qr-stat{border-left:1px solid #dce6f1}
#queueReport .qr-stat strong{display:block;font-size:19px;color:#1a3558;font-weight:610;margin:4px 0}
#queueReport .qr-stat:first-child strong{color:#b44b0c}
#queueReport .qr-caption,#queueReport .qr-info{font-size:12px;color:#61758d;line-height:1.65}
#queueReport .qr-link{max-width:100%}
#queueReport .qr-caption{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;color:inherit}
#queueReport button.qr-link{height:auto;min-height:21px;padding:0;border:0;color:#135eda;font-size:12px;text-align:left;white-space:normal;line-height:1.4;overflow-wrap:anywhere}
#queueReport button.qr-link:hover{text-decoration:underline;background:transparent}
#queueReport .qr-controls{display:flex;gap:9px;align-items:center;flex-wrap:wrap;margin-bottom:6px}
#queueReport .qr-controls h3{font-size:13px;margin-right:auto}
#queueReport .qr-controls output{font-size:12px;color:#a84c10}
#queueReport .qr-controls button{height:27px;background:#eaf3ff;padding:0 10px;color:#155fce;font-size:12px}
#queueReport .qr-controls button:hover{background:#dcecff}
#queueReport .qr-chart{display:block;position:relative;margin:0 4px 0 29px;cursor:crosshair;touch-action:pan-y}
#queueReport .qr-chart svg{width:100%;height:72px;display:block}
#queueReport .qr-chart i{position:absolute;width:1.5px;top:0;bottom:0;background:#a64b14;pointer-events:none}
#queueReport .qr-chart i:before{content:'';position:absolute;width:7px;height:7px;border-radius:50%;background:#a64b14;top:0;left:-3px}
#queueReport .qr-chart small{position:absolute;left:-29px;width:21px;text-align:right;font-size:11px;color:#60748b}
#queueReport .qr-axis{display:flex;justify-content:space-between;margin:3px 2px 6px 25px;font-size:11px;color:#627790}
#queueReport .qr-locations{font-size:12px;color:#485c76;margin-bottom:10px;overflow-wrap:anywhere}
#queueReport .qr-note{margin:10px 0 14px;background:#f1f7ff;border-left:3px solid #668dd7;padding:9px 12px;color:#425e82;font-size:12px}
#queueReport .qr-tabs{display:flex;align-items:center;gap:18px;border-bottom:1px solid #e2e9f1}
#queueReport .qr-tabs button{padding:0 1px;height:38px;font-size:13px;color:#5d7087;border-radius:0;border:0;border-bottom:2px solid transparent}
#queueReport .qr-tabs button[aria-pressed=true]{color:#145ed9;border-bottom-color:#1965ec;font-weight:600}
#queueReport .qr-table{max-height:clamp(200px,34dvh,396px);overflow:auto;margin-bottom:12px;scrollbar-width:thin}
#queueReport table{width:100%;font-size:12px;text-align:right;border-collapse:separate;border-spacing:0;white-space:nowrap;color:#384e68}
#queueReport th,#queueReport td{border-bottom:1px solid #e9eef5;padding:9px 11px;background:white}
#queueReport th{position:sticky;top:0;background:#f5f8fc;font-weight:500;color:#536a84;z-index:1}
#queueReport tr>:first-child{position:sticky;left:0;text-align:left;white-space:normal;min-width:125px;max-width:182px;overflow-wrap:anywhere}
#queueReport th:first-child{z-index:2}
#queueReport tbody tr:hover td{background:#f8fbff}
#queueReport .qr-bar{height:4px;border-radius:3px;background:#e9eef5;overflow:hidden;margin-top:5px;min-width:72px}
#queueReport .qr-bar span{height:100%;display:block;background:#ed8b44;border-radius:3px}
#queueReport .qr-dot{display:inline-block;width:8px;height:8px;border-radius:50%;margin-right:5px}
#queueReport .qr-name{overflow-wrap:anywhere}
#queueReport .qr-number{color:#76869e;font-size:11px;margin-right:5px}
#queueReport .qr-alert{color:#a94b0e}
@media(max-width:690px){
  #queueReport .qr-head{padding:11px 13px;gap:8px}
  #queueReport .qr-head span{font-size:11px}
  #queueReport .qr-body{padding:13px}
  #queueReport .qr-metrics{grid-template-columns:1fr 1fr;row-gap:11px;margin:11px 0}
  #queueReport .qr-stat{padding:0 11px}
  #queueReport .qr-stat strong{font-size:16px;margin:1px 0}
  #queueReport .qr-stat:nth-child(3){border:0}
  #queueReport .qr-controls{gap:5px}
  #queueReport .qr-controls h3{font-size:12px}
  #queueReport .qr-chart svg{height:53px}
  #queueReport th,#queueReport td{padding:8px}
  #queueReport tr>:first-child{min-width:93px;max-width:112px;box-shadow:1px 0 0 #e6ecf4}
  #queueReport .qr-table{margin-bottom:8px}
}
@media(max-width:420px){
  #queueReport .qr-head h2{font-size:15px}
  #queueReport .qr-controls h3{flex-basis:100%}
  #queueReport .qr-controls output{margin-right:auto}
  #queueReport .qr-stat strong{font-size:15px}
}
@media(max-height:570px){
  #queueReport .qr-head{padding-block:7px}
  #queueReport .qr-body{padding-block:10px}
  #queueReport .qr-chart svg{height:46px}
}
`

function plot(report,seconds,fmt){
  const {timeline,peak}=report
  if(!peak)return ''
  const x=t=>(1000*t/seconds).toFixed(3),y=n=>(76-72*n/peak).toFixed(2)
  const path='M0 76'+timeline.map(e=>'H'+x(e.t)+'V'+y(e.count)).join('')+'H1000'
  return `<div class="qr-controls">
    <h3>Patients in line</h3><output></output><button data-go>Jump to time</button>
    </div>
    <div class="qr-chart" tabindex="0" role="slider" aria-label="Queue timeline" title="Click or drag to see each station’s queue. Use the left and right arrow keys to step through changes." aria-valuemin="0" aria-valuemax="${seconds}">
      <small style="top:-4px">${peak}</small><small style="bottom:-4px">0</small>
      <svg viewBox="0 0 1000 80" preserveAspectRatio="none" aria-hidden="true">
        <path d="M0 4H1000 M0 40H1000 M0 76H1000" fill="none" stroke="#dce5ef" vector-effect="non-scaling-stroke"/>
        <path d="${path}Z" fill="#fce6d4"/>
        <path d="${path}" fill="none" stroke="#e07b30" stroke-width="1.8" vector-effect="non-scaling-stroke"/>
      </svg><i></i>
    </div><div class="qr-axis">${[0,.25,.5,.75,1].map(f=>'<span>'+fmt(seconds*f)+'</span>').join('')}</div>
    <div class="qr-locations"></div>`
}

export function showBottlenecks(data,sim,{stop,seek,select,narrow,panel,fmt,itinerary}){
  stop()
  const report=analyzeQueues(sim)
  const {stations,people,delayed,peak,peakAt,peakPerson,longest,pending,totalHold,timeline}=report
  const name=i=>esc(data.people[i]?.name||'Patient '+String(i+1).padStart(2,'0'))
  const jump=(person,time,caption)=>`<button class="qr-link" data-who="${person}" data-time="${time}">${caption}</button>`
  const stat=(title,value,sub)=>`<div class="qr-stat">${title}<strong>${value}</strong>${sub}</div>`
  const worst=stations[0]
  const lead=worst?.totalWait?
    `<b>${esc(worst.name)}</b> had the longest total wait. Across ${count(worst.delays,'delayed visit')}, patients waited <b>${duration(worst.totalWait)}</b> here, or ${Math.round(worst.totalWait/report.totalWait*100)}% of all queue time.`:
    'No patients waited for a station. To see how capacity affects queues, reduce capacity under Stations.'
  const gates=pending||totalHold?`<div class="qr-note">Release holds are tracked separately.${totalHold?' Total hold time for released patients was '+duration(totalHold)+'.':''}${pending?' '+count(pending,'patient')+(pending===1?' is':' are')+' still awaiting release. Unscheduled stops are excluded.':''}</div>`:''
  const dialog=document.createElement('dialog')
  dialog.id='queueReport'
  dialog.setAttribute('aria-labelledby','queueReportTitle')
  dialog.innerHTML=`<div class="qr-head"><h2 id="queueReportTitle">Queue Analysis</h2><span>${count(people.length,'patient')} · ${fmt(sim.seconds)}</span>
    <button type="button" aria-label="Close queue analysis" autofocus>×</button></div>
    <div class="qr-body"><div class="qr-lead">${lead}</div>
    <div class="qr-metrics">
      ${stat('Peak queue',count(peak,'patient'),peak?jump(peakPerson,peakAt,'Jump to peak '+fmt(peakAt)+' ↗'):'No peak')}
      ${stat('Total wait',duration(report.totalWait),'Avg. '+duration(report.meanWait)+' per patient')}
      ${stat('Longest single wait',duration(report.maxWait),longest?jump(longest.person,longest.from,'<span class="qr-caption">'+esc(longest.station)+'</span> ↗'):'No queues')}
      ${stat('Patients who waited',delayed+' / '+people.length,count(stations.filter(s=>s.delays).length,'station')+' with queues')}
    </div>
    ${plot(report,sim.seconds,fmt)}${gates}
    <div class="qr-tabs"><button data-tab="stations" aria-pressed="true">Station Rankings</button>
      <button data-tab="people" aria-pressed="false">Patient Details</button></div>
    <div class="qr-table" tabindex="0" aria-label="Queue statistics"></div>
    <p class="qr-info"></p>
    </div>`
  const style=document.createElement('style');style.textContent=css;dialog.prepend(style)
  const $=selector=>dialog.querySelector(selector)
  const table=$('.qr-table')
  function details(personal){
    const head=personal?['Patient','Total wait','Longest wait','Delays / Visits','Release hold','Start','End','Distance']:
      ['Station','Total wait','Peak queue','Peak time','Delays / Visits','Per visit','Longest wait']
    const rows=personal?people.map(p=>{
      const patient=data.people[p.index],q=p.longest
      const color=/^#[\da-f]{6}$/i.test(patient.color)?patient.color:'#477ec9'
      const release=p.blocked?'On hold':duration(p.hold)
      const location=p.gate?.at==='entry'?'Entrance':'Pre-consultation'
      return `<tr><td><button class="qr-link" data-result="${p.index}"><span class="qr-name"><i class="qr-dot" style="background:${color}"></i>${name(p.index)}</span></button></td>
        <td>${duration(p.totalWait)}</td>
        <td>${q?jump(p.index,q.from,esc(q.station)+' '+fmt(q.from)+' ↗'):'—'}</td>
        <td>${p.delays} / ${p.visits}</td>
        <td>${p.gate&&Number.isFinite(p.gate.from)?jump(p.index,p.gate.from,location+' · '+release):p.hold?release:'—'}</td>
        <td>${p.start===null?'—':fmt(p.start)}</td><td>${p.blocked?'<span class="qr-alert">Incomplete</span>':fmt(p.end)}</td>
        <td>${Number.isFinite(p.meters)?p.meters.toFixed(1)+' m':'—'}</td></tr>`
    }):stations.map((s,i)=>`<tr><td><span class="qr-number">${i+1}</span>${esc(s.name)}</td>
      <td>${duration(s.totalWait)}<div class="qr-bar"><span style="width:${100*s.totalWait/(worst.totalWait||1)}%"></span></div></td>
      <td>${s.peak}</td><td>${s.peak?jump(s.peakPerson,s.peakAt,fmt(s.peakAt)+' ↗'):'—'}</td>
      <td>${s.delays} / ${s.visits}</td><td>${duration(s.meanWait)}</td><td>${duration(s.maxWait)}</td></tr>`)
    table.innerHTML=rows.length?`<table><thead><tr>${head.map(h=>'<th scope="col">'+h+'</th>').join('')}</tr></thead>
      <tbody>${rows.join('')}</tbody></table>`:'<div class="qr-info">No station visits scheduled.</div>'
    table.scrollTop=table.scrollLeft=0
    for(const button of dialog.querySelectorAll('[data-tab]'))button.setAttribute('aria-pressed',String((button.dataset.tab==='people')===personal))
    $('.qr-body>p').textContent=(personal?
      (report.completed?`${count(report.completed,'patient')} finished in an average of ${duration(report.meanDuration)}. `:'No completed visits. ')+
      (itinerary?'Click a name to view the itinerary. ':''):
      'Stations are ranked by total wait. The average includes all visits. ')+
      'Waits exclude service time and release holds. Click ↗ to jump to that point in the simulation.'
  }
  details(false)
  function close(){dialog.close();dialog.remove()}
  function visit(i,t){
    close()
    if(i!==null)select(i)
    seek(t)
    if(narrow())panel(false)
  }
  if(peak){
    const chart=$('.qr-chart')
    let time,idx
    function cursor(t){
      time=Math.max(0,Math.min(sim.seconds,t))
      let lo=0,hi=timeline.length
      while(lo<hi){
        const mid=(lo+hi)>>>1
        if(timeline[mid].t<=time)lo=mid+1
        else hi=mid
      }
      idx=lo-1
      const value=fmt(time)+' · '+(timeline[idx]?.count||0)+' waiting'
      $('.qr-chart i').style.left=100*time/sim.seconds+'%'
      $('output').textContent=value
      const places=timeline[idx]?.locations||[]
      $('.qr-locations').textContent=places.length?places.map(s=>s.name+' ('+s.count+')').join(' · '):'No one is in line at this time.'
      chart.setAttribute('aria-valuenow',time)
      chart.setAttribute('aria-valuetext',value)
    }
    const scrub=e=>{
      const r=chart.getBoundingClientRect()
      cursor((e.clientX-r.left)/r.width*sim.seconds)
    }
    chart.onpointerdown=scrub
    chart.onpointermove=e=>{if(e.buttons===1)scrub(e)}
    chart.onkeydown=e=>{
      if(e.key==='ArrowRight')cursor(timeline[idx+1]?.t??sim.seconds)
      else if(e.key==='ArrowLeft')cursor(timeline[time>timeline[idx]?.t?idx:idx-1]?.t??0)
      else if(e.key==='Home')cursor(0)
      else if(e.key==='End')cursor(sim.seconds)
      else return
      e.preventDefault()
    }
    cursor(peakAt)
    $('[data-go]').onclick=()=>visit(timeline[idx]?.person??null,time)
  }
  dialog.onkeydown=e=>e.stopPropagation()
  dialog.onclick=e=>{
    const b=e.target.closest('button')
    if(!b)return
    if(b.dataset.tab)details(b.dataset.tab==='people')
    else if(b.hasAttribute('data-who'))visit(+b.dataset.who,+b.dataset.time)
    else if(b.hasAttribute('data-result')){
      const i=+b.dataset.result
      if(itinerary){close();itinerary(i)}
      else visit(i,people[i].start??0)
    }else if(b.matches('.qr-head button'))close()
  }
  dialog.onclose=()=>dialog.remove()
  document.body.append(dialog)
  dialog.showModal()
  return dialog
}
