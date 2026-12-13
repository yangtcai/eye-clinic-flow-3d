import {t,label} from './i18n.js'
import {aiRoomNames} from './routes.js'
// The room diagram and the point picker use the original 2168 × 974 CAD axes.
// All operating clearances here are in those same drawing coordinates.
const bounds={1:[900,490,1103,750],2:[1103,500,1370,750]}
const clearance=10, separation=18
const finite=p=>Number.isFinite(p?.x)&&Number.isFinite(p?.y)
const different=(p,q)=>p!==q&&(p.id==null||p.id!==q.id)
const distance2=(p,q)=>(p.x-q.x)**2+(p.y-q.y)**2
function inside(p,room){
  if(!finite(p)||!bounds[room])return false
  const [l,t,r,b]=bounds[room]
  // A shared threshold belongs to neither examination room.
  return p.x>l&&p.x<r&&p.y>t&&p.y<b
}
function blocked(p,blocks){
  return blocks.some(([l,t,r,b])=>p.x>=l-clearance&&p.y>=t-clearance&&p.x<=r+clearance&&p.y<=b+clearance)
}
function neighbor(p,room,devices){
  return devices.find(q=>+q.room===+room&&different(p,q)&&finite(q)&&distance2(p,q)<separation**2)
}
export function validDevicePoint(point,room,devices=[],blocks=[]){
  return inside(point,room)&&!blocked(point,blocks)&&!neighbor(point,room,devices)
}

const css=`
.dev-map{border:1px solid #dce5ef;border-radius:12px;overflow:hidden;min-width:0;background:#fff;
  font-size:12px;font-weight:400;line-height:1.45;color:#55687f;font-variant-numeric:tabular-nums}
.dev-map .dm-head,.dev-map .dm-key,.dev-map .dm-note{display:flex;align-items:center;gap:6px}
.dev-map .dm-head{padding:10px 11px;flex-wrap:wrap;column-gap:10px}
.dev-map .dm-head strong{font-size:13px;font-weight:600;color:#1f334a;margin-right:auto}
.dev-map .dm-key{white-space:nowrap;font-size:11px}
.dev-map .dm-key:before{content:'';width:8px;height:8px;background:#5985cc;border-radius:50%}
.dev-map .dm-key:first-of-type:before{background:#00a47e;border:1.5px solid white;box-shadow:0 0 0 1.5px #00a47e}
.dev-map svg.dm-plan{width:100%;height:clamp(226px,32vh,254px);display:block;touch-action:none;
  cursor:crosshair;user-select:none;-webkit-user-select:none;outline-offset:-2px;overflow:hidden;
  background:radial-gradient(circle at 1px 1px,#cfdae795 .7px,transparent 1px) 0 0/13px 13px,#f4f7fb;
  border-block:1px solid #e4ebf4}
.dev-map .dm-plan:focus-visible{outline:2px solid #669dfb}
.dev-map .dm-plan[data-drag]{cursor:grabbing}
.dev-map .dm-dot{cursor:help}
.dev-map .dm-current{cursor:grab}
.dev-map .dm-note{min-height:36px;padding:8px 12px;overflow-wrap:anywhere}
.dev-map .dm-note[data-kind=warn]{color:#b64228;background:#fff6ed}
.dev-map .dm-note[data-kind=pick]{color:#007b62;background:#f0fbf7}
.dev-map .dm-note[data-kind=info]{color:#24579d;background:#f1f6ff}
@media(max-width:450px){.dev-map .dm-head{column-gap:8px}.dev-map svg.dm-plan{height:204px}}
@media(max-width:380px){.dev-map .dm-head strong{flex-basis:100%}.dev-map .dm-head{padding-block:7px}}
`

function svg(parent,tag,attrs={}){
  const el=document.createElementNS('http://www.w3.org/2000/svg',tag)
  for(const [name,value] of Object.entries(attrs))el.setAttribute(name,value)
  parent.append(el)
  return el
}
const box=(g,x,y,width,height,fill,rx=0,stroke='none')=>svg(g,'rect',{x,y,width,height,fill,rx,stroke})
const dot=(g,cx,cy,r,fill,stroke='none',w=1)=>svg(g,'circle',{cx,cy,r,fill,stroke,'stroke-width':w})
const locate=(el,p)=>el.setAttribute('transform','translate('+p.x+' '+p.y+')')

// Render the actual model's footprints, including the same unselectable
// margins as the validator. Door openings remain open between wall segments.
function floor(plan,room,blocks){
  const [l,t,r,b]=bounds[room],w=r-l,h=b-t
  plan.setAttribute('viewBox',[l-17,t-17,w+34,h+33].join(' '))
  const nearby=blocks.filter(([x,y,u,v])=>u>=l-clearance&&v>=t-clearance&&x<=r+clearance&&y<=b+clearance)
  const layer=svg(plan,'svg',{x:l-6,y:t-6,width:w+12,height:h+13,viewBox:[l-6,t-6,w+12,h+13].join(' '),overflow:'hidden'})
  box(layer,l,t,w,h,'#fff',1,'#cedbea')
  for(let x=l+34.15;x<r;x+=34.15)box(layer,x,t,.7,h,'#edf2f8')
  for(let y=t+34.15;y<b;y+=34.15)box(layer,l,y,w,.7,'#edf2f8')
  for(const [x,y,u,v] of nearby){
    const a=Math.max(x-clearance,l),c=Math.max(y-clearance,t)
    box(layer,a,c,Math.min(u+clearance,r)-a,Math.min(v+clearance,b)-c,'#e4edf6',1)
  }
  for(const [x,y,u,v] of nearby){
    const dx=u-x,dy=v-y,cx=(x+u)/2,cy=(y+v)/2
    if(y>=b||v<=t||u<=l||x>=r)continue
    if(cx<=l+5||cx>=r-5||cy>=b-5||Math.min(dx,dy)<10){
      box(layer,x,y,dx,dy,dx<=2?'#95cadb':'#617e99',.8)
    }else if(dx<17&&dy<17){
      dot(layer,cx,cy,dx*.56,'#a4c9bd','#76a99c')
      for(const a of [0,2.1,4.2])dot(layer,cx+Math.cos(a)*3,cy+Math.sin(a)*3,3,'#669e8c')
    }else if(dx>50&&dy>50){
      dot(layer,cx,cy,dx/2,'#bbcee1','#859fb8',2)
      dot(layer,cx,cy,dx/2-6,'#e7eff7','#a7bfd8')
      for(const k of [-1,1]){
        box(layer,cx+k*13-9,cy-7,18,6,'#6787a4',2)
        box(layer,cx+k*13-6,cy+2,12,3,'#a5bdd3',1)
      }
    }else{
      const vertical=dx<dy
      const desk=svg(layer,'g',{transform:'translate('+cx+' '+cy+') rotate('+(vertical?90:0)+')'})
      const a=Math.max(dx,dy),b=Math.min(dx,dy)
      box(desk,-a/2,-b/2,a,b,'#c2d4e6',3,'#89a6c2')
      box(desk,-a*.40,-5,a*.30,5,'#7594b2',1.5)
      box(desk,-a*.40,2,a*.30,3,'#eaf2fa',1)
      box(desk,1,-b*.34,a*.39,b*.68,'#f7fbff',3,'#91abc4')
      dot(desk,a*.22,1,4,'#7b9bb9')
      dot(desk,a*.22,1,2,'#c9f3f1')
    }
  }
  for(const [x,y,turn] of [[(l+r)/2,t-4,90],[l,room===1?675:580,0],[r,room===1?580:593,180]]){
    svg(plan,'path',{d:'M-9 0H6 M1 -5L6 0L1 5',transform:'translate('+x+' '+y+') rotate('+turn+')',
      fill:'none',stroke:'#84a3bd','stroke-linecap':'round','stroke-linejoin':'round','stroke-width':2})
  }
}

export function mountDeviceMap(container,{room,devices=[],device={},blocks=[],onChange}){
  room=+room
  if(!bounds[room])throw new RangeError(t('Choose a valid equipment room.','请选择设备所在的房间。'))
  const root=document.createElement('div')
  root.className='dev-map'
  root.innerHTML='<style>'+css+'</style><div class="dm-head"><strong>'+label(aiRoomNames[room])+
    '</strong><span class="dm-key">'+t('Selected','当前点')+'</span><span class="dm-key">'+t('Other stops','其他停靠点')+'</span></div>'
  const plan=svg(root,'svg',{class:'dm-plan',tabindex:0,role:'group',
    'aria-label':t('Set the patient stop. Click a white area, drag the green dot, or use the arrow keys.','点击白色空地设置患者停靠点，拖动绿点或用方向键微调。')})
  const note=document.createElement('div')
  note.className='dm-note';note.setAttribute('role','status')
  root.append(note);container.replaceChildren(root)
  floor(plan,room,blocks)
  const others=devices.filter(d=>+d.room===room&&different(device,d)&&inside(d,room))
  const marks=others.map(d=>{
    const mark=svg(plan,'g',{class:'dm-dot'})
    locate(mark,d)
    dot(mark,0,0,10,'#2764c224')
    dot(mark,0,0,6.8,'#5482c9','#fff',2)
    return mark
  })
  const handle=svg(plan,'g',{class:'dm-current'})
  dot(handle,0,0,15,'#009d7e22')
  dot(handle,0,0,10.5,'#fff','#009d7e',2.5)
  dot(handle,0,0,7,'#00a47e')
  dot(handle,0,0,2.5,'#fff')
  const error=svg(plan,'g',{visibility:'hidden','pointer-events':'none'})
  dot(error,0,0,10,'#ffefe9','#d56445',1.6)
  svg(error,'path',{d:'M-3 -3L3 3M-3 3L3 -3',stroke:'#c74f32','stroke-width':2.3,'stroke-linecap':'round'})

  let fixed=inside(device,room)?{x:device.x,y:device.y}:null
  let pointer=null,offset=null,hover=-1
  function message(text,kind=''){
    if(note.textContent!==text)note.textContent=text
    note.dataset.kind=kind
  }
  function draw(){
    handle.setAttribute('visibility',fixed?'visible':'hidden')
    if(fixed)locate(handle,fixed)
  }
  function guide(){
    message(fixed?t('Click a white area or drag the green dot.','点击白色空地或拖动绿点调整停靠位置。'):t('Click a white area to set the patient stop.','点击白色空地设置患者停靠点。'))
  }
  function highlight(i){
    if(i===hover)return
    marks[hover]?.lastElementChild.setAttribute('fill','#5482c9')
    hover=i
    marks[i]?.lastElementChild.setAttribute('fill','#2255b4')
  }
  function invalid(p,why){
    error.setAttribute('visibility',inside(p,room)?'visible':'hidden')
    locate(error,p)
    message(why,'warn')
  }
  function pick(p){
    const q={x:Math.round(p.x),y:Math.round(p.y),id:device.id}
    if(!inside(q,room))return invalid(q,t('Choose a white area inside the room.','请在房间内的白色空地上选择停靠点。'))
    if(blocked(q,blocks))return invalid(q,t('Too close to a wall or equipment. Pick a white area.','离墙体或设备太近，请移到白色空地。'))
    const near=neighbor(q,room,others)
    if(near)return invalid(q,t('Choose a spot farther from “'+near.name+'”.','离“'+label(near.name)+'”太近，请稍微移开。'))
    error.setAttribute('visibility','hidden')
    message('X '+q.x+' · Y '+q.y+' · '+t('Drag to adjust.','拖动可微调位置。'),'pick')
    if(fixed&&distance2(fixed,q)===0)return
    fixed={x:q.x,y:q.y}
    draw()
    onChange?.({...fixed})
  }
  function point(e){
    return new DOMPoint(e.clientX,e.clientY).matrixTransform(plan.getScreenCTM().inverse())
  }
  function move(e){
    const p=point(e)
    if(pointer===e.pointerId){
      pick({x:p.x-offset.x,y:p.y-offset.y})
    }else if(pointer===null){
      const i=others.findIndex(q=>distance2(p,q)<12**2)
      if(i!==hover){
        highlight(i)
        if(i>=0)message(label(others[i].name)+' · '+t('Existing stop','已有停靠点'),'info')
        else guide()
      }
    }
  }
  plan.onpointerdown=e=>{
    if(pointer!==null||e.button!==0)return
    e.preventDefault()
    plan.focus({preventScroll:true})
    highlight(-1)
    pointer=e.pointerId
    plan.setPointerCapture(pointer);plan.dataset.drag=''
    const p=point(e)
    const drag=fixed&&distance2(fixed,p)<12**2
    offset=drag?{x:p.x-fixed.x,y:p.y-fixed.y}:{x:0,y:0}
    if(!drag)pick(p)
    else{error.setAttribute('visibility','hidden');guide()}
  }
  plan.onpointermove=move
  plan.onpointerleave=()=>{if(hover!==-1){highlight(-1);guide()}}
  plan.onpointerup=plan.onpointercancel=plan.onlostpointercapture=e=>{
    if(pointer!==e.pointerId)return
    pointer=null;delete plan.dataset.drag
  }
  plan.onkeydown=e=>{
    const dirs={ArrowRight:[1,0],ArrowLeft:[-1,0],ArrowUp:[0,-1],ArrowDown:[0,1]}
    if(!Object.hasOwn(dirs,e.key))return
    e.preventDefault()
    const [dx,dy]=dirs[e.key],step=e.shiftKey?10:1
    const start=fixed||(room===1?{x:944,y:657}:{x:1240,y:612})
    pick({x:start.x+dx*step,y:start.y+dy*step})
  }
  draw();guide()
  if(fixed&&!validDevicePoint(device,room,devices,blocks))message(t('This spot is unavailable. Choose a white area.','当前位置不可用，请在白色空地重新选择。'),'warn')
  return {destroy(){
    if(pointer!==null&&plan.hasPointerCapture(pointer))plan.releasePointerCapture(pointer)
    root.remove()
  }}
}
