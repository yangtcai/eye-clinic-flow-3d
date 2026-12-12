// Display-only crowd separation. Tracks, timing, waiting order and gait stay unchanged.
// CAD units: 34.15 px/m. Prefer 0.75 m between people, 0.29 m from a wall.
const gap=25.6, clearance=10
const sq=x=>x*x
const d2=(a,b)=>sq(a.x-b.x)+sq(a.y-b.y)
const visible=s=>s && s.visible!==false

// Hexagonal rings: lateral neighbours first, then staggered rows.
const slots=[[0,0]]
for(let ring=1;ring<=7;ring++){
  for(let i=0;i<6*ring;i++){
    const t=Math.PI*i/(3*ring)
    slots.push([Math.cos(t)*ring*gap, Math.sin(t)*ring*gap])
  }
}

export function createSpacing(blocks=[]){
  // Keep neighbouring rooms separate. Padded rectangles also prevent a point
  // landing directly on the thin edge of a glass panel.
  const walls=blocks.map(([a,b,c,d])=>({l:a-clearance,r:c+clearance,t:b-clearance,b:d+clearance}))
  // Open perimeter at the two outdoor landings of this CAD model.
  if(blocks.some(([x,y,x2,y2])=>x===353&&y===252&&x2===1632&&y2===262)){
    walls.push({l:146,r:236,t:465,b:710},{l:1748,r:1820,t:300,b:535},
      {l:1386,r:1800,t:508,b:600},{l:200,r:1386,t:759,b:814})
  }
  function free(x,y){
    for(const w of walls)if(x>w.l&&x<w.r&&y>w.t&&y<w.b)return false
    return true
  }
  function seed(p,people){
    const s=p.source, u=Math.cos(s.angle),v=-Math.sin(s.angle)
    let best=Infinity
    for(const [side,along] of slots){
      const dist=sq(side)+sq(along)
      if(dist>best)break
      const x=s.x+u*side-v*along,y=s.y+v*side+u*along
      if(!free(x,y))continue
      if(people.some(q=>q!==p&&sq(q.x-x)+sq(q.y-y)<sq(gap-.01)))continue
      let score=dist+sq(along)*.14
      if(score>=best)continue
      // Prefer the same side of the partition, even for a large group.
      const steps=Math.ceil(Math.sqrt(dist)/9)
      for(let i=1;i<steps;i++)if(!free(s.x+(x-s.x)*i/steps,s.y+(y-s.y)*i/steps)){
        score+=sq(112);break
      }
      if(score<best){best=score;p.x=x;p.y=y}
    }
  }

  function constrain(p){
    for(const w of walls){
      if(p.x<=w.l||p.x>=w.r||p.y<=w.t||p.y>=w.b)continue
      const a=p.x-w.l,b=w.r-p.x,c=p.y-w.t,d=w.b-p.y
      const min=Math.min(a,b,c,d)
      if(min===a)p.x=w.l
      else if(min===b)p.x=w.r
      else if(min===c)p.y=w.t
      else p.y=w.b
    }
  }

  // Offset a head-on meeting before the characters reach each other. Use
  // relative displacement, so two companions travelling together don't swerve.
  function anticipate(a,b,dt){
    const x=b.prev.x-a.prev.x,y=b.prev.y-a.prev.y
    const vx=a.dx-b.dx,vy=a.dy-b.dy,speed=Math.hypot(vx,vy)
    if(speed<.001)return
    const along=(x*vx+y*vy)/speed,side=(y*vx-x*vy)/speed
    if(along<0||along>gap*2||Math.abs(side)>=gap)return
    const k=(gap-Math.abs(side))*Math.min(1,speed/Math.max(1,along-gap*.8),dt*8)
    const push=(side<0?-1:1)*k/(speed*(a.weight+b.weight))
    a.x+=push*vy*a.weight;a.y-=push*vx*a.weight
    b.x-=push*vy*b.weight;b.y+=push*vx*b.weight
  }
  function separate(a,b){
    const x=b.x-a.x,y=b.y-a.y,r2=x*x+y*y
    if(r2>=gap*gap)return
    const r=Math.sqrt(r2)
    const unitX=r>.001?x/r:Math.cos(a.source.angle)
    const unitY=r>.001?y/r:-Math.sin(a.source.angle)
    const force=(gap-r)/(a.weight+b.weight)
    a.x-=force*unitX*a.weight;a.y-=force*unitY*a.weight
    b.x+=force*unitX*b.weight;b.y+=force*unitY*b.weight
  }

  let previous=[]
  return function place(samples,dt=1/60,snap=false){
    if(snap)previous=[]
    const result=samples.map(s=>({...s})), active=[]
    let changed=samples.length!==previous.length
    for(let i=0;i<samples.length;i++){
      const s=samples[i],prev=previous[i]
      if(!visible(s)){if(prev)changed=true;continue}
      const dx=prev?s.x-prev.ox:0,dy=prev?s.y-prev.oy:0
      const weight=s.status==='serving' ? .12 : s.move ? 1 : .35
      if(!prev||dx||dy||weight!==prev.weight)changed=true
      active.push({i,source:s,ox:s.x,oy:s.y,x:s.x,y:s.y,dx,dy,weight,
        prev:dx*dx+dy*dy<sq(90)?prev:null})
    }
    const next=Array(samples.length)
    if(active.length>1){
      if(!changed){
        for(const p of active)Object.assign(result[p.i],{x:p.prev.x,y:p.prev.y})
        return result
      }
      const decay=Math.exp(-Math.max(0,dt)*Math.max(1,Math.min(3.5,18/active.length)))
      // Reserve a service position before filling surrounding waiting spots.
      active.sort((a,b)=>a.weight-b.weight)
      const placed=[]
      for(const p of active){
        if(p.prev){
          const k=p.dx||p.dy||p.source.status==='serving'?decay:1
          p.x+=(p.prev.x-p.prev.ox)*k;p.y+=(p.prev.y-p.prev.oy)*k
        }else{
          const group=active.filter(q=>!q.prev&&d2(p.source,q.source)<.01)
          const startLine=group.length>=2&&group.length<=3&&p.ox===280&&p.oy===609
          if(startLine){
            const pos=group.indexOf(p)-(group.length-1)/2
            p.x+=pos*27;p.y+=pos*11
          }else if(group.length===2){
            const sign=p===group[0]?-1:1
            p.x+=sign*gap*.5*Math.cos(p.source.angle)
            p.y-=sign*gap*.5*Math.sin(p.source.angle)
          }
          if((!startLine&&group.length!==2)||!free(p.x,p.y)||placed.some(q=>d2(p,q)<sq(gap-.01)))seed(p,placed)
        }
        placed.push(p)
      }
      for(let i=1;i<active.length;i++)for(let j=0;j<i;j++){
        const a=active[j],b=active[i]
        if(a.prev&&b.prev)anticipate(a,b,dt)
      }
      // Project pair constraints and wall constraints in alternating passes.
      for(let pass=0;pass<9;pass++){
        for(let i=1;i<active.length;i++)for(let j=0;j<i;j++)separate(active[j],active[i])
        for(const p of active)constrain(p)
      }
      for(const p of active){
        // A shared corner can leave a point between overlapping padded boxes.
        // Look locally first to avoid switching sides of the wall.
        if(!free(p.x,p.y)&&p.prev){
          let best=Infinity,loc
          for(let r=3;r<=24;r+=3)for(let k=0;k<12;k++){
            const a=k*Math.PI/6
            const v={x:p.x+r*Math.cos(a),y:p.y+r*Math.sin(a)}
            if(!free(v.x,v.y))continue
            const loss=d2(v,p)+d2(v,p.prev)+active.reduce((sum,q)=>sum+(q===p?0:Math.max(0,400-d2(v,q))),0)
            if(loss<best){loc=v;best=loss}
          }
          if(loc){p.x=loc.x;p.y=loc.y}
        }
        if(!free(p.x,p.y)||d2(p,p.source)>sq(138)||
           active.some(q=>q!==p&&d2(p,q)<sq(10)))seed(p,active)
      }
    }
    for(const p of active){
      const {i,x,y,ox,oy,weight}=p
      result[i].x=x;result[i].y=y
      next[i]={x,y,ox,oy,weight}
    }
    previous=next
    return result
  }
}
