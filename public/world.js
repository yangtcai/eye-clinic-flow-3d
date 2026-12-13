import * as T from 'three'
import {OrbitControls} from 'three/addons/controls/OrbitControls.js'
import {createBuilding} from './building.js'
import {addPlanLabels} from './plan-labels.js'
import {createWalker,createCrowd} from './walker.js'
import {aiRoomNames,palette,SCALE} from './routes.js'
import {icon} from './icons.js'
import {label,t} from './i18n.js'
const X=x=>(x-990)/SCALE,Z=y=>(y-508)/SCALE, PI=Math.PI
const pt=(x,y,h=0)=>new T.Vector3(X(x),h,Z(y))
const clamp=(n,a,b)=>Math.max(a,Math.min(n,b))

function backdrop(scene) {
  const geo=new T.PlaneGeometry(270,270)
  const grid=new T.Mesh(geo,new T.ShaderMaterial({
    transparent:true,depthWrite:false,
    vertexShader:'varying vec3 v; void main(){v=(modelMatrix*vec4(position,1.)).xyz;gl_Position=projectionMatrix*viewMatrix*vec4(v,1.);}',
    fragmentShader:`varying vec3 v;
      void main(){
        vec2 p=v.xz/1.75;
        vec2 d=abs(fract(p-.5)-.5)/fwidth(p);
        float line=1.-min(min(d.x,d.y),1.);
        float a=1.-smoothstep(14.,60.,length(v.xz));
        gl_FragColor=vec4(.45,.56,.70,.15*line*a);
      }`
  }))
  grid.rotation.x=-PI/2;grid.position.y=-.69;grid.renderOrder=-4;scene.add(grid)
  const c=document.createElement('canvas')
  c.width=2048;c.height=1024
  const ctx=c.getContext('2d')
  ctx.translate(1024-990,512-508)
  for(const [blur,opacity,dx,dy] of [[54,.19,7,26],[18,.22,3,8]]){
    ctx.filter='blur('+blur+'px)'
    ctx.fillStyle='rgba(28,61,97,'+opacity+')'
    ctx.beginPath()
    for(const [x,z] of [[229,449],[296,263],[315,246],[1645,246],[1645,309],[1743,309],[1762,328],[1762,500],[1744,520],[1386,520],[1386,751],[1371,769],[311,769],[292,756],[232,690],[219,620],[219,496]])ctx.lineTo(x+dx,z+dy)
    ctx.closePath();ctx.fill()
  }
  const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace
  const shade=new T.Mesh(new T.PlaneGeometry(2048/SCALE,1024/SCALE),new T.MeshBasicMaterial({map:tex,transparent:true,depthWrite:false}))
  shade.rotation.x=-PI/2;shade.position.y=-.64;shade.renderOrder=-2;scene.add(shade)
  const ground=new T.Mesh(geo,new T.ShadowMaterial({opacity:.13}))
  ground.rotation.x=-PI/2;ground.position.y=-.59;ground.receiveShadow=true;ground.renderOrder=-1;scene.add(ground)
  return [shade,ground]
}
// A single batched mesh for the ground paint, outlines, stops and directional arrows.
function ribbon(track,nodes,conflicts){
  const positions=[],colors=[]
  let col,h
  function paint(c,y){col=new T.Color(c);h=y}
  function tri(a,b,c){for(const [x,z] of [a,b,c]){positions.push(x,h,z); colors.push(col.r,col.g,col.b)}}
  function disk(x,z,r,n=20){
    const at=i=>[x+Math.cos(i*2*PI/n)*r,z+Math.sin(i*2*PI/n)*r]
    for(let i=0;i<n;i++)tri([x,z],at(i),at(i+1))
  }
  const {points,stops}=track
  const colour=i=>conflicts.has(i)?'#f1314d':palette[nodes[i].color]
  for(const edge of [true,false]){
    const r=edge?.166:.108
    for(let i=1;i<points.length;i++){
      const a=points[i-1],b=points[i],dx=X(b.x)-X(a.x),dz=Z(b.y)-Z(a.y)
      const f=r/(b.meters-a.meters),x=-dz*f,z=dx*f
      paint(edge?'white':colour(b.i),edge?.055:.062)
      const v=(p,s)=>[X(p.x)+s*x,Z(p.y)+s*z]
      tri(v(a,-1),v(b,1),v(b,-1));tri(v(a,-1),v(b,1),v(a,1))
      disk(X(a.x),Z(a.y),r,10)
    }
  }
  let prev=-1
  const arrows=[]
  for(let i=1;i<points.length;i++){
    const a=points[i-1],b=points[i],ds=b.meters-a.meters
    if(ds<.89)continue
    for(let j=0,n=Math.ceil(ds/4.4);j<n;j++){
      const f=(j+.5)/n,m=a.meters+ds*f
      if(m-prev<2.1||stops.some(s=>Math.abs(s.meters-m)<.64))continue
      const u=X(a.x)+(X(b.x)-X(a.x))*f,w=Z(a.y)+(Z(b.y)-Z(a.y))*f
      if(arrows.some(([x,z])=>Math.hypot(u-x,w-z)<1.22))continue
      arrows.push([u,w])
      prev=m
      const dx=(X(b.x)-X(a.x))/ds,dz=(Z(b.y)-Z(a.y))/ds
      const v=(x,z)=>[X(a.x)+dx*(f*ds+x)-dz*z,Z(a.y)+dz*(f*ds+x)+dx*z]
      for(const edge of [true,false]){
        paint(edge?'white':colour(b.i),edge?.068:.072)
        const r=edge?.365:.28
        tri(v(r*1.2,0),v(-r*.8,r),v(-r*.8,-r))
      }
    }
  }
  for(const {x,y,i} of stops){
    paint('#ffffff',.075);disk(X(x),Z(y),.328)
    paint(palette[nodes[i].color],.079);disk(X(x),Z(y),.269)
    paint('#fff',.082);disk(X(x),Z(y),.123)
  }
  const geo=new T.BufferGeometry()
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3))
  geo.setAttribute('color',new T.Float32BufferAttribute(colors,3))
  return geo
}

// Screen-space patient tags are laid out nearest the head first, with a
// short leader when a neighbouring patient's number needs that space.
function patientTags(labels,events){
  const layer=document.createElement('div'),style=document.createElement('style')
  style.textContent=`
  .patient-tags{position:absolute;inset:0;pointer-events:none;z-index:1}
  .patient-tags i,.patient-tags button{position:absolute;top:0;left:0}
  .patient-tags i{height:1.5px;transform-origin:left center;background:var(--tint);box-shadow:0 0 0 .6px #ffffffc4}
  .patient-tags button{pointer-events:auto;padding:0;width:25px;height:19px;border-radius:8px;
    border:1.5px solid var(--tint);background:white;color:color-mix(in srgb,var(--tint) var(--strength,75%),#142134);
    box-shadow:0 1px 4px #12325235;font:750 11px/1 -apple-system,system-ui,sans-serif;
    font-variant-numeric:tabular-nums;z-index:1}
  .patient-tags button[aria-pressed=true],.patient-tags button:hover{
    background:var(--tint);color:var(--contrast,white);border-color:white;z-index:2;
    text-shadow:0 1px 2px #0004;box-shadow:0 0 0 1.5px var(--tint),0 3px 7px #14376740}
  .patient-tags button[aria-pressed=true]{width:30px;height:23px;font-size:12px}
  .patient-tags button:hover+i,.patient-tags button:focus-visible+i{opacity:1!important;z-index:1}
  `
  layer.className='patient-tags';layer.hidden=true;labels.append(style,layer)
  const offsets=[]
  for(let j=-6;j<=5;j++)for(let i=-6;i<=6;i++){
    const dx=i*32,dy=j*24
    offsets.push({dx,dy,cost:Math.hypot(dx,dy)+Math.max(0,dy)*.7})
  }
  offsets.sort((a,b)=>a.cost-b.cost)
  function make(index){
    const el=document.createElement('button'),line=document.createElement('i')
    el.type='button';el.dataset.person=index
    el.onclick=()=>events.person?.(index)
    layer.append(el,line)
    return {el,line,index,heading:0,tint:new T.Color(),v:new T.Vector3()}
  }
  function layout(visible,width,height){
    const taken=[]
    for(const slot of visible){
      const {el,line,sx,sy,selected}=slot
      const x=Math.round(sx), y=Math.round(sy)-(selected?19:15)
      const fits=({dx,dy})=>{
        const a=x+dx,b=y+dy
        return a>=18&&a<=width-18&&b>=Math.min(75,height*.18)&&b<=height-Math.min(104,height*.24)&&
          !(a>width-80&&b>height-300)&&
          !taken.some(([tx,ty,w])=>Math.abs(a-tx)<(w+(selected?35:29))/2&&
            (Math.abs(b-ty)<24 || (!dx && (ty-b)*(ty-sy)<0)))&&
          (selected||!visible.some(other=>other!==slot&&Math.abs(other.sx-a)<19&&Math.abs(other.sy+5-b)<14))
      }
      const pos=fits(offsets[0])?offsets[0]:slot.pos&&slot.pos.cost<64&&fits(slot.pos)?slot.pos:offsets.find(fits)
      slot.pos=pos
      el.hidden=!pos;line.hidden=!pos
      if(!pos)continue
      const u=x+pos.dx,v=y+pos.dy
      el.style.transform='translate('+u+'px,'+v+'px) translate(-50%,-50%)'
      const angle=Math.atan2(sy-v,sx-u)
      const length=Math.ceil(Math.hypot(sx-u,sy-v))
      line.style.width=length+'px'
      line.style.opacity=selected?1:clamp(28/length,.24,.94)
      line.style.transform='translate('+u+'px,'+v+'px) rotate('+angle+'rad)'
      taken.push([u,v,selected?35:29])
    }
    return taken
  }
  return {layer,make,layout}
}

// The stop is a point on the floor. Keep the rings in world space, then
// project the names separately so they stay readable under zoom and rotation.
function deviceMarkers(scene,labels){
  const layer=document.createElement('div'),style=document.createElement('style')
  style.textContent=`
    .device-tags{position:absolute;inset:0;pointer-events:none}
    .device-tags i,.device-tag{position:absolute;top:0;left:0}
    .device-tags i{height:1.5px;transform-origin:left center;box-shadow:0 0 0 .6px #ffffffdd}
    .device-tag{display:block;max-width:188px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;
      padding:0 7px;border-radius:6px;border:1px solid var(--accent);color:var(--ink);background:#fffffff7;
      box-shadow:0 2px 4px #182e4c24;font-size:11.5px;font-weight:600;line-height:20px}
    .device-tag[data-selected=true]{background:var(--ink);color:white;border-color:white}
  `
  layer.className='device-tags';layer.hidden=true;labels.prepend(style,layer)
  style.textContent+='#labels .pin::after{margin-left:var(--tip-shift,0px)}'
  const geometry=new T.RingGeometry(.355,.435,40).rotateX(-PI/2)
  const material=new T.MeshBasicMaterial()
  let rings,rows=[],all=false
  function refreshLanguage(){
    for(const row of rows){
      row.el.textContent=row.el.title=label(row.name)
      row.w=0
      row.option=undefined
    }
  }
  function set(devices,selectedIds,showAll){
    const selected=new Set(selectedIds)
    const list=devices.filter(d=>Number.isFinite(d.x)&&Number.isFinite(d.y)&&(showAll||selected.has(d.id)))
    // Give chosen devices first claim on space near the stops.
    list.sort((a,b)=>Number(selected.has(b.id))-Number(selected.has(a.id)))
    if(all===showAll&&list.length===rows.length&&list.every((d,i)=>{
      const r=rows[i]
      return r.id===d.id&&r.name===d.name&&r.room===d.room&&r.x===d.x&&r.y===d.y&&r.picked===selected.has(d.id)
    }))return false
    all=showAll
    if(rings)rings.visible=false
    if(list.length&&(!rings||rings.instanceMatrix.count<list.length)){
      if(rings){scene.remove(rings);rings.dispose()}
      rings=new T.InstancedMesh(geometry,material,list.length)
      rings.visible=false;scene.add(rings)
    }
    layer.replaceChildren()
    const names=document.createDocumentFragment()
    rows=list.map(({id,name,room,x,y},i)=>{
      const el=document.createElement('span'),line=document.createElement('i')
      const picked=selected.has(id), second=Number(room)===2
      const accent=second?'#e5751c':'#2373eb',ink=second?'#ae4b05':'#165ec8'
      el.className='device-tag';el.dataset.device=id;el.dataset.room=room
      el.dataset.selected=String(picked)
      el.style.setProperty('--accent',accent);el.style.setProperty('--ink',ink)
      line.style.background=accent
      layer.append(line);names.append(el)
      const v=pt(x,y,.085)
      rings.setMatrixAt(i,new T.Matrix4().makeScale(picked?1.1:1,1,picked?1.1:1).setPosition(v))
      rings.setColorAt(i,new T.Color(picked?accent:second?'#ffac64':'#77b2fc'))
      return {id,name,room,x,y,picked,el,line,v}
    })
    layer.append(names)
    refreshLanguage()
    if(rings){
      rings.count=rows.length
      rings.instanceMatrix.needsUpdate=rings.instanceColor.needsUpdate=true
      rings.boundingSphere=null
    }
    layer.hidden=true
    return true
  }

  function layout(enabled,pixels,width,height,toScreen,taken,bodies){
    // Avoid covering rooms at overview scale unless the user requests all devices.
    const show=enabled&&rows.length>0&&(all||pixels>=32)
    layer.hidden=!show
    if(rings)rings.visible=show
    if(!show)return
    const obstacles=taken.map(([x,y,w])=>[x-w/2-3,y-29,x+w/2+3,y+7])
    obstacles.push(...bodies,[width-71,height-332,width,height])
    const visible=[]
    for(const row of rows){
      const [x,y]=toScreen(row.v)
      if(x<0||x>width||y<0||y>height){
        row.el.hidden=row.line.hidden=true
        continue
      }
      row.sx=Math.round(x);row.sy=Math.round(y)
      if(!row.w){row.el.hidden=false;row.w=row.el.offsetWidth}
      visible.push(row)
      obstacles.push([x-5,y-5,x+5,y+5])
    }
    const pad=clamp(pixels*.45+4,11,40)
    for(const row of visible){
      const {el,line,sx,sy,w}=row
      const a=w/2,b=11,side=Number(row.room)===2?1:-1
      const dx=(a+pad)*side,dy=b+pad
      const options=[[0,-dy],[0,dy],[dx,0],[-dx,0],
        [dx,-dy],[dx,dy],[-dx,-dy],[-dx,dy]]
      for(const k of [1,2])for(const u of [0,dx,-dx]){
        options.push([u,-dy-27*k],[u,dy+27*k])
      }
      function fits([u,v]){
        const x=sx+u,y=sy+v
        return x>a+5&&x<width-a-5&&y>79&&y<height-160&&
          !obstacles.some(([l,t,r,d])=>x+a>l&&x-a<r&&y+b>t&&y-b<d)
      }
      // Retain a valid offset while the camera moves past a crowded stop.
      const prev=options[row.option]
      const index=prev&&fits(prev)?row.option:options.findIndex(fits)
      row.option=index
      el.hidden=line.hidden=index<0
      if(index<0)continue
      const [u,v]=options[index],x=sx+u,y=sy+v
      el.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)'
      obstacles.push([x-a-4,y-b-4,x+a+4,y+b+4])
      const len=Math.hypot(u,v),cut=Math.min(pixels*.37,len*.7)
      line.style.width=(len-cut)+'px'
      line.style.transform='translate('+x+'px,'+y+'px) rotate('+Math.atan2(-v,-u)+'rad)'
    }
  }
  return {set,layout,refreshLanguage,get active(){return !!rows.length}}
}

export function makeWorld(host,events) {
  const scene=new T.Scene(), renderer=new T.WebGLRenderer({antialias:true,alpha:true,powerPreference:'high-performance',preserveDrawingBuffer:false})
  renderer.setPixelRatio(Math.min(2,Math.max(1.4,window.devicePixelRatio)))
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.PCFSoftShadowMap
  renderer.shadowMap.autoUpdate=false
  renderer.shadowMap.needsUpdate=true
  host.prepend(renderer.domElement)
  const camera=new T.OrthographicCamera(-25,25,15,-15,.1,240)
  camera.position.set(-16,50,55)
  const controls=new OrbitControls(camera,renderer.domElement)
  controls.screenSpacePanning=false;controls.zoomToCursor=true
  controls.minZoom=.42;controls.maxZoom=12
  controls.maxPolarAngle=1.36;controls.zoomSpeed=1.22
  controls.rotateSpeed=.78
  const hemi=new T.HemisphereLight(0xf6fbff,0xd7e2fa,1.93)
  const sun=new T.DirectionalLight(0xfff7eb,1.72)
  sun.position.set(-18,36,14);sun.castShadow=true
  Object.assign(sun.shadow.camera,{near:.5,far:95,left:-25,right:25,top:23,bottom:-23})
  sun.shadow.mapSize.set(2048,2048);sun.shadow.normalBias=.028;sun.shadow.bias=-.00023
  scene.add(hemi,sun)
  const model=createBuilding(), shadow=backdrop(scene)
  scene.add(model.root)
  const patient=createWalker()
  patient.root.traverse(o=>o.castShadow=false)
  scene.add(patient.root)
  const path=new T.Mesh(new T.BufferGeometry(),new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide}))
  scene.add(path)
  const ring=new T.Group()
  for(const [a,b,c,y] of [[.385,.535,0xff6528,.093],[.53,.595,0xffffff,.092]]){
    const mesh=new T.Mesh(new T.RingGeometry(a,b,48),new T.MeshBasicMaterial({color:c}))
    mesh.rotation.x=-PI/2;mesh.position.y=y;ring.add(mesh)
  }
  scene.add(ring)
  let width=0,height=0,mode='3d',edit=false,selected=-1,tool='select',dirty=true,camDirty=true,drag=null
  let nodes=[],p={x:280,y:609,angle:1.57},angle=p.angle,handles=[],cad,refreshPlanLabels
  const layers={path:true,labels:true,person:true,cad:false}
  const labels=host.querySelector('#labels')
  const tags=patientTags(labels,events),slots=[]
  const devices=deviceMarkers(scene,labels)
  let catalogue=[],deviceIds=[]
  function setDevices(list=[],selectedIds=[],showAll=layers.devices||false){
    catalogue=list;deviceIds=selectedIds
    if(devices.set(list,selectedIds,showAll))changed()
  }
  let crowd,multi=false,chosen=-1,total=0
  const pinData=[
    ['Entrance',279,609,2.5,'entry'],['Courtyard Exit',1700,454,2.5,'exit'],
    ['Waiting Area',462,563,1.84],['Atrium',737,602,1.86],
    [aiRoomNames[1],999,531,2.2],[aiRoomNames[2],1238,555,1.97],
    ['Exam Room 1',1164,306,2.23],['Exam Room 2',1305,306,2.23],['Café',1552,382,1.96]
  ]
  function pin([name,x,y,h,cls='']){
    const el=document.createElement('div');el.className='pin '+cls
    if(cls)el.innerHTML=icon(cls==='entry'?'log-in':'log-out',13)
    const text=document.createTextNode(label(name))
    el.append(text)
    labels.append(el)
    return {el,v:pt(x,y,h),name,text}
  }
  const pins=pinData.map(pin)
  // Keep longer names legible when neighboring rooms project close together.
  // Slide the text before lifting it, and keep the pointer over its room.
  const offsets=[[0,0],[12,0],[-12,0],[24,0],[-24,0],[34,0],[-34,0],
    [0,-22],[12,-22],[-12,-22],[0,-35],[24,-35],[-24,-35],[0,-49]]
  const toScreen=v=>{
    const a=v.clone().project(camera)
    return [(a.x+1)*.5*width,(1-a.y)*.5*height]
  }
  function layout(taken=[]){
    const avatar=toScreen(pt(p.x,p.y,1.65))
    for(const {el,v} of pins){
      const [x,yp]=toScreen(v),w=el.offsetWidth||62
      const isEnd=el.classList.contains('entry')||el.classList.contains('exit')
      const y=isEnd?yp-(mode==='plan'?17:Math.max(5,19-width*camera.zoom/100)):yp
      const offset=layers.labels&&!edit&&offsets.find(([dx,dy])=>{
        const a=x+dx,b=y+dy
        return Math.abs(dx)<=w/2-10&&a>w/2+2&&a<width-w/2-2&&b>72&&b<height-98&&
          !(mode==='follow'&&Math.abs(a-avatar[0])<w/2+42&&Math.abs(b-avatar[1]-10)<80)&&
          !taken.some(([u,j,r])=>Math.abs(a-u)<(w+r)/2+4&&Math.abs(b-j)<34)
      })
      el.style.visibility=offset?'visible':'hidden'
      if(offset){
        const [dx,dy]=offset
        el.style.setProperty('--tip-shift',-dx+'px')
        el.style.transform='translate('+Math.round(x+dx)+'px,'+Math.round(y+dy)+'px) translate(-50%,-100%)'
        taken.push([x+dx,y+dy,w])
      }
    }
    for(const {el,v} of handles){
      const [x,y]=toScreen(v)
      el.style.transform='translate('+x+'px,'+y+'px) translate(-50%,-50%)'
    }
    const pixels=width*camera.zoom/50,bodies=[]
    if(devices.active&&layers.labels&&layers.person&&!edit){
      const scale=multi?clamp(22/pixels,1,1.2):patient.root.scale.x
      const r=Math.max(9,.42*scale*pixels)
      for(const s of multi?slots:[p]){
        if(multi&&(!s.visible||s.index>=total))continue
        const [x,y]=toScreen(pt(s.x,s.y)),[,head]=toScreen(pt(s.x,s.y,2*scale))
        bodies.push([x-r,head-r*.7,x+r,y+r*.7])
      }
    }
    devices.layout(layers.labels&&!edit,pixels,width,height,toScreen,taken,bodies)
  }
  function changed(){dirty=camDirty=true}
  function describeHandle(el,n){
    el.title=label(n.name)||t('Drag to adjust this turn','拖动以调整拐点位置')
    el.setAttribute('aria-label',el.title)
  }
  function describePatient(slot){
    slot.el.title=t('Select Patient ','选择患者 ')+slot.label
    slot.el.setAttribute('aria-label',slot.el.title)
  }
  function refreshLanguage(){
    for(const pin of pins)pin.text.data=label(pin.name)
    handles.forEach(({el},i)=>describeHandle(el,nodes[i]))
    slots.forEach(describePatient)
    devices.refreshLanguage()
    refreshPlanLabels?.()
    changed()
  }
  controls.addEventListener('change',changed)
  function setCenter(v){
    camera.position.add(v.clone().sub(controls.target))
    controls.target.copy(v)
  }
  function setView(next=mode) {
    mode=next
    const top=mode==='plan',follow=mode==='follow'
    controls.enableRotate=!top;controls.enablePan=!follow;controls.zoomToCursor=!follow
    controls.mouseButtons.LEFT=top?T.MOUSE.PAN:T.MOUSE.ROTATE
    controls.touches.ONE=top?T.TOUCH.PAN:T.TOUCH.ROTATE
    const tall=width<540&&height>width*1.22
    const az=top?0:follow?-.62:tall?-1.36:-.285, polar=top?.00001:follow?.99:tall?.64:.785
    host.classList.toggle('following',follow)
    const goal=follow?pt(p.x,p.y,.8):new T.Vector3(0,.65,0)
    camera.position.setFromSphericalCoords(70,polar,az).add(goal)
    controls.target.copy(goal);camera.zoom=1
    camera.updateProjectionMatrix();controls.update();camera.updateMatrixWorld()
    const bounds=new T.Box3()
    const shape=layers.cad?[[0,0],[2168,0],[2168,974],[0,974]]:
      [[218,450],[298,246],[1645,246],[1765,308],[1765,520],[1390,520],[1390,778],[298,778],[218,698]]
    for(const [x,z] of shape)for(const h of [-.56,2.55])bounds.expandByPoint(pt(x,z,h).applyMatrix4(camera.matrixWorldInverse))
    const size=bounds.getSize(new T.Vector3()),mid=bounds.getCenter(new T.Vector3())
    const topbar=edit?130:82, bottom=128
    const scale=follow?Math.max(16,Math.min(width/10,height/7.4)):Math.max(2,Math.min((width-(width<550?22:88))/size.x,Math.max(height*.48,height-topbar-bottom-20)/size.y))
    camera.zoom=scale*50/width
    controls.minZoom=Math.min(.45,camera.zoom*.7)
    if(!follow){
      const adjust=new T.Vector3(mid.x,mid.y+(topbar-bottom)/2/scale,0).applyQuaternion(camera.quaternion)
      setCenter(goal.add(adjust))
    }
    camera.updateProjectionMatrix();controls.update();changed()
  }
  function resize(){
    width=host.clientWidth;height=host.clientHeight
    if(!width||!height)return
    camera.top=25*height/width;camera.bottom=-camera.top
    renderer.setSize(width,height)
    setView()
  }
  new ResizeObserver(resize).observe(host)
  resize()
  function zoom(n){
    camera.zoom=clamp(camera.zoom*n,controls.minZoom,controls.maxZoom)
    camera.updateProjectionMatrix();changed()
  }
  function rotate(){
    if(mode==='plan'){mode='3d';setView(mode);events.view(mode)}
    camera.position.sub(controls.target).applyAxisAngle(new T.Vector3(0,1,0),PI/4).add(controls.target)
    controls.update();changed()
  }
  function setLayer(name,on){
    layers[name]=on
    if(name==='cad'){
      if(on&&!cad){
        const tex=new T.TextureLoader().load(window.eyePlan||'./plan.png',changed,undefined,()=>events.error(t('Could not load the CAD floor plan.','无法加载 CAD 底图。')))
        tex.colorSpace=T.SRGBColorSpace;tex.anisotropy=8
        cad=new T.Mesh(new T.PlaneGeometry(2168/SCALE,974/SCALE),new T.MeshBasicMaterial({map:tex}))
        cad.rotation.x=-PI/2;cad.position.copy(pt(1084,487,.024));scene.add(cad)
        refreshPlanLabels=addPlanLabels(cad)
      }
      if(cad)cad.visible=on
      model.base.visible=!on
      shadow.forEach(o=>o.visible=!on)
      setView()
    }
    if(name==='path')path.visible=edit||on
    if(name==='devices')setDevices(catalogue,deviceIds,on)
    if(name==='person')patient.root.visible=ring.visible=on&&!multi
    if(name==='walls'||name==='furniture')model[name].visible=on
    renderer.shadowMap.needsUpdate=true
    changed()
  }
  const ray=new T.Raycaster(),ground=new T.Plane(new T.Vector3(0,1,0),-.08)
  function floorPoint(e){
    const r=host.getBoundingClientRect()
    ray.setFromCamera(new T.Vector2((e.clientX-r.left)/width*2-1,1-(e.clientY-r.top)/height*2),camera)
    const v=ray.ray.intersectPlane(ground,new T.Vector3())
    if(!v)return null
    return {x:clamp(Math.round(v.x*SCALE+990),0,2168),y:clamp(Math.round(v.z*SCALE+508),0,974)}
  }
  function setTool(t){tool=t;host.classList.toggle('placing',t!=='select')}
  function select(i){
    selected=i
    handles.forEach((h,j)=>h.el.classList.toggle('current',j===i))
  }
  function focus(i){
    if(nodes[i]&&mode!=='follow'){
      const [x,y]=toScreen(pt(nodes[i].x,nodes[i].y))
      if(x<45||x>width-55||y<95||y>height-130){
        setCenter(pt(nodes[i].x,nodes[i].y,.6));controls.update();changed()
      }
    }
  }
  function setTrack(list,track,editing,idx,hits,quick=false){
    nodes=list; edit=editing
    path.geometry.dispose();path.geometry=ribbon(track,nodes,hits)
    path.visible=layers.path||edit
    if(!quick){
      handles.forEach(h=>h.el.remove()); handles=[]
      if(edit){
        let k=0
        handles=nodes.map((n,i)=>{
          const el=document.createElement('button')
          el.dataset.index=i;el.className=n.name?'handle station':'handle bend'
          describeHandle(el,n)
          el.style.setProperty('--c',palette[n.color])
          if(n.name)el.textContent=++k
          labels.append(el)
          return {el,v:pt(n.x,n.y,.08)}
        })
      }
    }else if(handles[idx]){
      handles[idx].v=pt(nodes[idx].x,nodes[idx].y,.08)
    }
    select(idx);changed()
    if(!quick&&edit){camera.updateMatrixWorld();layout()}
  }
  host.addEventListener('pointerdown',e=>{
    if(!edit||e.button!==0||drag)return
    const handle=e.target.closest('.handle')
    if(!handle&&tool==='select')return
    const floor=floorPoint(e)
    if(!floor)return
    e.preventDefault();e.stopPropagation()
    if(document.activeElement instanceof HTMLInputElement)document.activeElement.blur()
    host.setPointerCapture(e.pointerId)
    if(tool!=='select'){drag={tool,id:e.pointerId};return}
    const i=Number(handle.dataset.index)
    drag={i,id:e.pointerId,from:{...nodes[i]},start:floor}
    select(i);events.select(i)
  },true)
  host.addEventListener('pointermove',e=>{
    if(!drag||drag.tool||e.pointerId!==drag.id)return
    const v=floorPoint(e)
    if(!v)return
    const {start,from,i}=drag
    events.move(i,{x:clamp(from.x+v.x-start.x,0,2168),y:clamp(from.y+v.y-start.y,0,974)})
  })
  for(const type of ['pointerup','pointercancel','lostpointercapture']){
    host.addEventListener(type,e=>{
      if(!drag||drag.id!==e.pointerId)return
      const prev=drag;drag=null
      if(prev.tool){
        const v=floorPoint(e)
        if(type==='pointerup'&&v)events.add(v,prev.tool)
      }else events.dropped()
    })
  }
  host.addEventListener('dblclick',e=>{
    if(edit&&tool==='select'&&!e.target.closest('.handle')){
      const v=floorPoint(e)
      if(v)events.add(v,'bend')
    }
  })
  let lastMove=false,lastTime=-1,lastDraw=0,blend=0
  function draw(t,active,now,dt,snap=false){
    if(multi){
      multi=false;crowd.root.visible=false;tags.layer.hidden=true
      patient.root.visible=ring.visible=layers.person
      snap=true;changed()
    }
    const moved=t.x!==p.x||t.y!==p.y||t.angle!==p.angle
    p=t
    const moving=active&&p.move
    if(moving!==lastMove){blend=.5;lastMove=moving}
    if(snap||lastTime<0)angle=p.angle
    else{
      const delta=Math.atan2(Math.sin(p.angle-angle),Math.cos(p.angle-angle))
      if(Math.abs(delta)>.001){angle+=delta*(1-Math.exp(-dt*15));dirty=true}
    }
    lastTime=now
    if(moved||snap){
      const v=pt(p.x,p.y)
      patient.root.position.copy(v);patient.root.position.y=.087
      ring.position.copy(v)
      if(mode==='follow'){
        setCenter(pt(p.x,p.y,.8));controls.update();changed()
      }
      dirty=true
    }
    if(!dirty&&!moving&&blend<=0&&(mode!=='follow'||now-lastDraw<.067))return
    blend-=dt;lastDraw=now
    patient.root.rotation.y=angle
    patient.animate(p.meters,moving,now)
    const s=edit?1:clamp(27/(width*camera.zoom/50),1,1.43)
    patient.root.scale.setScalar(s);ring.scale.setScalar(s)
    camera.updateMatrixWorld()
    if(camDirty||(devices.active&&moved))layout()
    renderer.render(scene,camera)
    dirty=camDirty=false
  }
  function drawPeople(samples,selectedIndex,active,now,dt,snap=false){
    if(!crowd){crowd=createCrowd();scene.add(crowd.root)}
    if(!multi){
      multi=true;patient.root.visible=ring.visible=false
      snap=true;changed()
    }
    const focus=samples[selectedIndex]||samples[0]
    if(focus){
      const moved=controls.target.x!==X(focus.x)||controls.target.z!==Z(focus.y)
      p=focus
      if(mode==='follow'&&(snap||moved||chosen!==selectedIndex)){
        setCenter(pt(p.x,p.y,.8));controls.update();changed()
      }
    }
    if(snap||chosen!==selectedIndex||total!==samples.length)changed()
    chosen=selectedIndex;total=samples.length
    let walking=false
    for(let i=0;i<samples.length;i++){
      const a=samples[i],s=slots[i]??(slots[i]=tags.make(i))
      const visible=!!a.visible, moving=!!(active&&a.move&&visible)
      if(s.visible!==visible||s.x!==a.x||s.y!==a.y||s.meters!==a.meters)dirty=true
      if(moving!==s.moving)blend=.55
      if(snap||!s.visible){s.heading=a.angle;s.weight=0;s.pos=null}
      else if(visible){
        const d=a.angle-s.heading
        const turn=Math.atan2(Math.sin(d),Math.cos(d))
        if(Math.abs(turn)>.001){s.heading+=turn*(1-Math.exp(-dt*15));dirty=true}
      }
      if(s.color!==a.color){
        s.color=a.color;s.tint.set(a.color)
        const bright=.2126*s.tint.r+.7152*s.tint.g+.0722*s.tint.b>.28
        s.el.style.setProperty('--contrast',bright?'#142134':'white')
        s.el.style.setProperty('--strength',bright?'35%':'75%')
        s.el.style.setProperty('--tint',a.color);s.line.style.setProperty('--tint',a.color);dirty=true
      }
      if(s.label!==a.label){
        s.label=a.label;s.el.textContent=a.label
        describePatient(s);dirty=true
      }
      if(s.selected!==(i===chosen)){
        s.selected=i===chosen;s.el.setAttribute('aria-pressed',String(s.selected));s.pos=null
      }
      s.x=a.x;s.y=a.y;s.meters=a.meters;s.visible=visible;s.moving=moving
      walking||=moving
    }
    if(!dirty&&!walking&&blend<=0&&(mode!=='follow'||now-lastDraw<.067))return
    blend-=dt;lastDraw=now
    camera.updateMatrixWorld()
    const pixels=width*camera.zoom/50,size=clamp(22/pixels,1,1.2)
    const hairline=Math.max(0,.22-.24*Math.sin(controls.getPolarAngle()))*pixels*size
    const showTags=layers.person&&layers.labels&&!edit
    tags.layer.hidden=!showTags
    const visible=[]
    crowd.begin(total)
    for(const s of slots){
      if(s.index>=total||!layers.person||!s.visible){s.el.hidden=s.line.hidden=true;continue}
      const x=X(s.x),z=Z(s.y)
      s.v.set(x,.09+1.94*size,z).project(camera)
      s.sx=(s.v.x+1)*width*.5;s.sy=(1-s.v.y)*height*.5-hairline
      const margin=width*camera.zoom*.055
      if(s.sx<-margin||s.sx>width+margin||s.sy<-margin||s.sy>height+margin){
        s.el.hidden=s.line.hidden=true;continue
      }
      crowd.add(s,x,z,size,s.selected,now)
      if(!showTags||s.sx<0||s.sx>width||s.sy<0||s.sy>height){s.el.hidden=s.line.hidden=true;continue}
      if(s.selected)visible.unshift(s)
      else visible.push(s)
    }
    crowd.end()
    const taken=tags.layout(visible,width,height)
    for(const entry of taken)entry[1]+=12
    layout(taken)
    renderer.render(scene,camera)
    dirty=camDirty=false
  }
  return {setTrack,setDevices,setView,zoom,rotate,setLayer,setTool,select,focus,draw,drawPeople,refreshLanguage,obstacles:model.obstacles}
}
