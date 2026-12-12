import * as THREE from 'three';

// Model space in metres. +Z faces forward, the origin sits under the ankles.
export function createWalker({crowd=false}={}) {
  const TAU = 2 * Math.PI, {sin,cos,pow,abs,sign,max,min} = Math;
  const skin=0xffbd8e, cheek=0xf29473, ink=0x202844, hair=0x292538, hairTop=0x393347,
        orange=0xff6233, light=0xff8e50, dark=0xd64229, denim=0x26385a, white=0xfffaf2,
        bag=0x24797e, mint=0x68cbba, rubber=0xc6d2dc;
  const group=(parent,x=0,y=0,z=0)=>{
    const g = new THREE.Group();
    g.position.set(x,y,z);
    parent?.add(g);
    return g;
  };
  const root = group();
  root.name='Patient';
  const body=group(root), head=group(body,0,.637,0), eyes=group(head,0,.131,0);
  const material=new THREE.MeshStandardMaterial({vertexColors:true,roughness:.79});
  // For instancing, keep just the colourable fabric in separate batches.
  const batches=new Map(),fabric=new Map();
  function part(joint,geo,color,x=0,y=0,z=0,rx=0,ry=0,rz=0) {
    geo.rotateX(rx).rotateY(ry).rotateZ(rz).translate(x,y,z);
    const dye=crowd&&(color===orange || color===dark || color===light);
    const parts=dye?fabric:batches;
    if (!parts.has(joint)) parts.set(joint,{p:[],n:[],c:[],idx:[]});
    const {p,n,c,idx}=parts.get(joint), base=p.length/3;
    const {position,normal}=geo.attributes;
    const {r,g,b}=dye ? new THREE.Color().setScalar(color===dark?.6:color===light?1.25:1) : new THREE.Color(color);
    for(let i=0;i<position.count;i++){
      p.push(position.getX(i),position.getY(i),position.getZ(i));
      n.push(normal.getX(i),normal.getY(i),normal.getZ(i));
      c.push(r,g,b);
    }
    for (const i of geo.index.array) idx.push(base+i);
  }
  function oval(j,c,x,y,z,w,h,d,roll=0,tilt=0) {
    const count=w>.085 || h>.105 ? (crowd?14:20) : (crowd?8:12);
    part(j,new THREE.SphereGeometry(1,count,count/2).scale(w,h,d),c,x,y,z,tilt,0,roll);
  }
  function pipe(j,c,r,points) {
    const curve=new THREE.CatmullRomCurve3(points.map(p=>new THREE.Vector3(...p)));
    part(j,new THREE.TubeGeometry(curve,points.length*(crowd?2:3),r,crowd?5:7,false),c);
  }
  // Smooth garment panels from horizontal rings, listed bottom to top.
  function panel(j,c,rings,exponent=1) {
    const p=[], idx=[], count=crowd?12:20;
    const bend=t=>sign(t)*pow(abs(t),exponent);
    const cap=(a)=>[a[0],0,0,a[3]];
    for(const [y,w,d,z=0] of [cap(rings[0]),...rings,cap(rings.at(-1))]) {
      const base=p.length/3;
      for(let i=0;i<count;i++) {
        const t=i*TAU/count;
        p.push(w*bend(sin(t)),y,z+d*bend(cos(t)));
        if (!base) continue;
        const a=base+i, b=base+(i+1)%count;
        idx.push(a-count,b-count,a,b-count,b,a);
      }
    }
    const geo=new THREE.BufferGeometry();
    geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    geo.setIndex(idx);
    geo.computeVertexNormals();
    part(j,geo,c);
  }

  // Quilted day pack, hood and zip-front jacket.
  oval(body,denim,0,-.014,0,.183,.122,.126);
  panel(body,orange,[
    [-.008,.18,.135],[.007,.215,.157],[.04,.219,.161],[.1,.205,.15],
    [.289,.199,.145],[.423,.223,.152],[.48,.214,.138],[.53,.167,.107],[.552,.073,.075]
  ],.85);
  panel(body,dark,[[-.011,.187,.136],[0,.215,.156],[.019,.22,.162]],.86);
  oval(body,skin,0,.586,.005,.081,.108,.081);
  oval(body,white,0,.532,.006,.115,.059,.114);
  oval(body,dark,0,.502,-.09,.213,.105,.151);
  oval(body,light,0,.548,-.069,.202,.062,.151);
  pipe(body,ink,.006,[[0,.019,.162],[0,.1,.152],[0,.29,.148],[0,.42,.154],[0,.504,.131]]);
  oval(body,white,0,.452,.155,.009,.025,.005);
  panel(body,bag,[[.053,.141,.07,-.198],[.076,.19,.103,-.204],[.172,.191,.108,-.212],
    [.382,.172,.1,-.217],[.452,.14,.071,-.2],[.477,.079,.055,-.2]],.61);
  panel(body,mint,[[.095,.127,.025,-.312],[.114,.158,.045,-.31],[.222,.156,.045,-.31],
    [.243,.143,.04,-.306]],.59);
  pipe(body,ink,.008,[[-.136,.21,-.349],[0,.21,-.356],[.136,.21,-.349]]);
  oval(body,light,0,.332,-.321,.037,.036,.007);

  // Rounded face, swept fringe and tortoiseshell glasses.
  oval(head,skin,0,.164,0,.181,.19,.171);
  oval(head,skin,0,.112,.018,.168,.148,.156);
  oval(head,hair,0,.207,-.048,.19,.19,.168);
  oval(head,hairTop,0,.294,-.008,.2,.125,.192,0,-.08);
  oval(head,hairTop,-.046,.309,.097,.161,.077,.109,.329);
  oval(head,hairTop,.139,.273,.077,.06,.097,.081,.54);
  oval(head,hair,-.079,.274,.133,.103,.036,.056,.37);
  oval(head,skin,0,.092,.17,.021,.018,.017);
  pipe(head,0x974d42,.004,[[-.035,.058,.157],[-.014,.049,.158],[.014,.049,.158],[.035,.058,.157]]);
  pipe(head,ink,.005,[[-.025,.136,.185],[0,.143,.186],[.025,.136,.185]]);
  const limbs=[];
  for(const s of [-1,1]) {
    oval(head,skin,s*.173,.126,-.004,.038,.05,.032);
    oval(head,cheek,s*.19,.125,.016,.013,.023,.01);
    oval(head,hair,s*.164,.203,.028,.029,.079,.069,s*.13);
    oval(head,cheek,s*.103,.083,.135,.022,.011,.009);
    oval(eyes,ink,s*.069,0,.162,.011,.017,.008);
    oval(eyes,white,s*.069-.003,.006,.169,.003,.004,.002);
    pipe(head,hair,.006,[[s*.041,.196,.16],[s*.07,.201,.155],[s*.095,.195,.145]]);
    part(head,new THREE.TorusGeometry(.052,.0052,crowd?5:7,crowd?16:28).scale(1,.84,1),ink,s*.069,.129,.172,0,s*.29);
    pipe(head,ink,.0045,[[s*.12,.143,.158],[s*.148,.144,.14],[s*.185,.154,.002]]);
    pipe(body,bag,.021,[[s*.143,.35,-.21],[s*.148,.526,-.115],[s*.151,.539,.033],
      [s*.153,.469,.106],[s*.156,.338,.109],[s*.181,.18,.075],[s*.18,.114,-.18],[s*.14,.11,-.22]]);
    oval(body,mint,s*.154,.36,.123,.026,.022,.012);
    pipe(body,dark,.006,[[s*.094,.121,.139],[s*.132,.072,.132],[s*.155,.041,.114]]);

    const arm=group(body,s*.223,.435,0), fore=group(arm,0,-.295,0);
    oval(arm,orange,0,-.033,0,.088,.11,.099);
    panel(arm,orange,[[-.309,.058,.068],[-.29,.073,.08],[-.25,.078,.087],[-.116,.087,.097],[-.055,.087,.096],[-.034,.084,.088]]);
    oval(fore,orange,0,0,0,.076,.075,.084);
    panel(fore,orange,[[-.24,.061,.065],[-.221,.074,.081],[-.16,.074,.081],[-.044,.08,.086],[-.022,.079,.085],[.009,.071,.077]]);
    panel(fore,dark,[[-.268,.052,.056],[-.262,.059,.06],[-.232,.065,.071]]);
    oval(fore,skin,0,-.312,0,.047,.082,.056,0,.08);
    oval(fore,skin,-s*.032,-.299,.039,.025,.046,.027,0,-.38);

    const thigh=group(root), shin=group(root), foot=group(root);
    panel(thigh,denim,[[-.409,.066,.071],[-.385,.079,.084],[-.33,.081,.087],[-.21,.09,.11],[-.082,.096,.104],[-.01,.086,.089]]);
    oval(shin,denim,0,0,0,.078,.08,.084);
    panel(shin,denim,[[-.339,.06,.062],[-.313,.064,.066],[-.14,.079,.084,-.008],[-.027,.077,.084],[.012,.07,.078]]);
    panel(shin,ink,[[-.355,.054,.055],[-.348,.064,.066],[-.32,.069,.07]]);
    oval(foot,white,0,.031,0,.055,.074,.059);
    panel(foot,rubber,[[-.085,.069,.138,.068],[-.078,.078,.15,.07],[-.057,.079,.151,.07]],.73);
    panel(foot,white,[[-.058,.078,.152,.07],[-.034,.079,.15,.07],[-.006,.074,.143,.065],
      [.018,.071,.114,.041],[.047,.069,.081,0]],.74);
    oval(foot,orange,0,.005,-.069,.058,.033,.015);
    pipe(foot,orange,.009,[[s*.075,.004,.014],[s*.079,-.027,.063],[s*.074,-.002,.113]]);
    limbs.push({s,arm,fore,thigh,shin,foot});
  }

  for(const parts of [batches,fabric]) for(const [joint,{p,n,c,idx}] of parts) {
    const geo=new THREE.BufferGeometry();
    geo.setIndex(idx);
    geo.setAttribute('position',new THREE.Float32BufferAttribute(p,3));
    geo.setAttribute('normal',new THREE.Float32BufferAttribute(n,3));
    geo.setAttribute('color',new THREE.Float32BufferAttribute(c,3));
    const mesh=new THREE.Mesh(geo,material);
    mesh.userData.tint=parts===fabric;
    mesh.castShadow=true;
    mesh.receiveShadow=true;
    joint.add(mesh);
  }
  batches.clear();
  fabric.clear();

  const size=64, rgba=new Uint8Array(size*size*4);
  for(let i=0;i<size*size;i++){
    const d2=((i%size-31.5)**2+(Math.floor(i/size)-31.5)**2)/1024;
    rgba.set([255,255,255,Math.round(99*max(0,1-d2)**2)],4*i);
  }
  const texture=new THREE.DataTexture(rgba,size,size);
  texture.magFilter=THREE.LinearFilter;
  texture.needsUpdate=true;
  const shade=new THREE.Mesh(new THREE.PlaneGeometry(.79,.65),
    new THREE.MeshBasicMaterial({map:texture,transparent:true,depthWrite:false,color:0x162243}));
  shade.rotation.x=-Math.PI/2;
  shade.position.y=.008;
  root.add(shade);

  const clamp=x=>min(1,max(0,x));
  const ease=(t,l,r)=>{const a=clamp((t-l)/(r-l));return a*a*(3-2*a)};
  const down=new THREE.Vector3(0,-1,0),delta=new THREE.Vector3(),bend=new THREE.Vector3();
  const length=.392, stride=1.30;
  function orient(bone,point) {
    delta.subVectors(point,bone.position);
    bone.scale.y=delta.length()/length;
    bone.quaternion.setFromUnitVectors(down,delta.normalize());
  }
  // Each ankle remains stationary in world space while planted. Roll about
  // heel and toe pivots, then solve the knee in the forward bending plane.
  function step({s,foot,thigh,shin},u,weight) {
    const f=clamp((u-.56)/.44);
    const swing=f*f*f*(10+f*(-15+6*f));
    const angle=(-.18*(1-ease(u,0,.095))+.48*ease(u,.409,.56)
      +.14*ease(f,0,.24)-.8*ease(f,.24,.87))*weight;
    const pivot=angle>0?.214:-.071;
    foot.rotation.x=angle;
    foot.position.set(s*(.113-.025*weight),
      .085*cos(angle)+pivot*sin(angle)+.068*sin(Math.PI*f)**2*weight,
      (.342+stride*(swing-u))*weight+pivot*(1-cos(angle))+.085*sin(angle));
    thigh.position.copy(body.position);
    thigh.position.x+=s*.099;
    delta.subVectors(foot.position,thigh.position);
    const offset=Math.sqrt(max(0,length**2-.25*delta.lengthSq()));
    bend.set(0,-delta.z,delta.y).normalize();
    shin.position.copy(thigh.position).addScaledVector(delta,.5).addScaledVector(bend,-offset);
    orient(thigh,shin.position);
    orient(shin,foot.position);
  }
  const idle={};
  function animate(metersWalked=0,moving=false,elapsedSeconds=0,state=idle) {
    const time=elapsedSeconds,dt=state.last===undefined?1:time-state.last;
    state.last=time;
    let weight=moving?1:dt<0?0:(state.weight||0)*Math.exp(-dt*13);
    if(weight<.001) weight=0;
    state.weight=weight;
    const u=((metersWalked/stride)%1+1)%1;
    const swing=cos(TAU*(u-.015))*weight,shift=sin(TAU*(u-.02))*weight;
    const breath=sin(time*2.31)*(1-weight);
    body.position.set(.022*shift+.006*breath,.848-(.025+.019*cos(2*TAU*u))*weight+.002*breath,0);
    body.rotation.set(.064*weight+.008*breath,.126*swing,-.029*shift);
    head.rotation.set(-.037*weight+.013*sin(2*TAU*u)*weight,-.115*swing+.036*breath,.024*shift);
    eyes.scale.y=1-.93*pow(max(0,cos(time*1.73+1.9)),320);
    for (const limb of limbs) {
      const {s,arm,fore}=limb;
      arm.rotation.set(.083+s*.454*swing,0,s*(.086+.029*weight+.009*breath));
      fore.rotation.x=-.158-weight*.177+.12*swing*s;
      step(limb,(u+(s<0?.5:0))%1,weight);
    }
  }
  animate();
  return {root,animate};
}

// Pose one reusable rig on the CPU and send all copies of each joint together.
// Per-patient state only holds numbers and colour, never geometry or materials.
export function createCrowd() {
  const rig=createWalker({crowd:true}), root=new THREE.Group(), parts=[];
  const ring=new THREE.Group();
  for (const [r1,r2,tint] of [[.285,.39,true],[.386,.434,false]]) {
    const band=new THREE.Mesh(new THREE.RingGeometry(r1,r2,36),new THREE.MeshBasicMaterial());
    band.rotation.x=-Math.PI/2;
    band.userData.tint=tint;
    band.position.y=tint?.096:.094;
    ring.add(band);
  }
  for (const item of [rig.root,ring]) item.traverse(mesh=>{
    if(mesh.isMesh) parts.push({mesh,tint:mesh.userData.tint});
  });
  let capacity=0,count=0;
  function begin(size) {
    count=0;
    if(size<=capacity) return;
    capacity=Math.max(32,THREE.MathUtils.ceilPowerOfTwo(size));
    for(const part of parts) {
      if(part.copies) {
        root.remove(part.copies);
        part.copies.dispose();
      }
      const {mesh}=part;
      const copies=new THREE.InstancedMesh(mesh.geometry,mesh.material,capacity);
      copies.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      copies.receiveShadow=mesh.receiveShadow;
      copies.frustumCulled=false; // the caller already culls individual patients
      root.add(copies);
      part.copies=copies;
    }
  }
  function add(p,x,z,size,chosen,now) {
    rig.root.position.set(x,.087,z);
    rig.root.rotation.y=p.heading;
    rig.root.scale.setScalar(size);
    rig.animate(p.meters,p.moving,now+p.index*.731,p);
    rig.root.updateMatrixWorld();
    ring.position.set(x,0,z);
    ring.scale.setScalar(size*(chosen?1.39:1));
    ring.updateMatrixWorld();
    for(const {mesh,copies,tint} of parts) {
      copies.setMatrixAt(count,mesh.matrixWorld);
      if(tint) copies.setColorAt(count,p.tint);
    }
    count++;
  }
  function end() {
    root.visible=count>0;
    if(!count)return;
    for(const {copies,tint} of parts) {
      copies.count=count;
      copies.instanceMatrix.needsUpdate=true;
      if(tint) copies.instanceColor.needsUpdate=true;
    }
  }
  return {root,begin,add,end};
}
