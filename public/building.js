// First-floor eye clinic cutaway. Plan coordinates follow the 2168 × 974 source. Heights are in meters.
// Doorways follow the crossings in the plan. Wall heights, furniture and landscaping are illustrative.
import * as T from 'three';

const U=34.15, X=x=>(x-990)/U, Z=z=>(z-508)/U, PI=Math.PI;
const white=0xf9fdff, porcelain=0xe4eff6, metal=0x8ba6bd, steel=0x5c748c, navy=0x233f5e;
const oak=0xeab884, birch=0xffdbac, walnut=0xab7252, ink=0x132d4a;
const blue=0x3984d8, azure=0x65b4ea, teal=0x25afa9, sage=0x74d3c4, violet=0x7787ce;
const greens=[0x259970,0x42b880,0x77c775,0x8bce7b,0x50ae74,0x279682];

// Merge statically positioned shapes into indexed, vertex-coloured meshes.
// Each layer keeps its own opaque and translucent batches so it can be hidden independently.
class Batch {
  constructor(group,type){
    this.group=group; this.type=type;
    this.positions=[];this.normals=[];this.colours=[];this.indices=[];
  }
  add(geo,color,position,rotation,scale){
    const m=new T.Matrix4().compose(position,rotation,scale);
    const nm=new T.Matrix3().getNormalMatrix(m);
    const {position:p,normal:n}=geo.attributes;
    const offset=this.positions.length/3, c=new T.Color(color), v=new T.Vector3();
    for(let j=0;j<p.count;j++){
      v.fromBufferAttribute(p,j).applyMatrix4(m);
      this.positions.push(v.x,v.y,v.z);
      v.fromBufferAttribute(n,j).applyNormalMatrix(nm);
      this.normals.push(v.x,v.y,v.z);
      this.colours.push(c.r,c.g,c.b);
    }
    if(geo.index) for(const i of geo.index.array)this.indices.push(i+offset);
    else for(let j=0;j<p.count;j++)this.indices.push(j+offset);
  }
  finish(){
    if(!this.indices.length)return;
    const geo=new T.BufferGeometry(), ao=this.type==='ao',glass=this.type==='glass';
    geo.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    geo.setAttribute('color',new T.Float32BufferAttribute(this.colours,ao?4:3));
    if(!ao)geo.setAttribute('normal',new T.Float32BufferAttribute(this.normals,3));
    geo.setIndex(this.indices);
    const mat=ao?new T.MeshBasicMaterial({vertexColors:true,transparent:true,depthWrite:false}):
      new T.MeshStandardMaterial({vertexColors:true,roughness:glass?.24:.78,metalness:.025,transparent:glass,opacity:glass?.36:1,depthWrite:!glass});
    const mesh=new T.Mesh(geo,mat);
    mesh.castShadow=(!ao&&!glass&&this.type!=='base');
    mesh.receiveShadow=!ao&&!glass;
    if(glass)mesh.renderOrder=2;
    if(ao)mesh.renderOrder=1;
    mesh.name=this.type;
    this.group.add(mesh);
  }
}

// Project a subdivided cuboid onto a smaller box with a rounded shell.
function softBox(w,h,d,r){
  const g=new T.BoxGeometry(w,h,d,3,3,3), {position:p,normal:n}=g.attributes;
  const v=new T.Vector3(), c=new T.Vector3(), outer=new T.Vector3(w,h,d).multiplyScalar(.5);
  r=Math.min(r,outer.x*.90,outer.y*.90,outer.z*.90);
  const half=outer.clone().addScalar(-r),lo=half.clone().negate();
  for(let i=0;i<p.count;i++){
    v.fromBufferAttribute(p,i);
    for(const a of ['x','y','z']) if(Math.abs(v[a])<outer[a]*.8)v[a]=Math.sign(v[a])*half[a];
    c.copy(v).clamp(lo,half); v.sub(c).normalize();
    n.setXYZ(i,v.x,v.y,v.z);
    v.multiplyScalar(r).add(c); p.setXYZ(i,v.x,v.y,v.z);
  }
  return g;
}

export function createBuilding(){
  const root=new T.Group(),base=new T.Group(),walls=new T.Group(),furniture=new T.Group(),obstacles=[];
  root.name='First-Floor Eye Clinic'; base.name='Floor';walls.name='Structure';furniture.name='Furniture';
  root.add(base,walls,furniture);
  const slab=new Batch(base,'base'),wallBatch=new Batch(walls,'shell'),fit=new Batch(furniture,'interior');
  const pane=new Batch(walls,'glass'),wallAO=new Batch(walls,'ao'),itemAO=new Batch(furniture,'ao');
  let batch=slab;
  const box=new T.BoxGeometry(), disk=new T.CylinderGeometry(.5,.5,1,18);
  const sphere=new T.SphereGeometry(.5,12,8), shrub=new T.DodecahedronGeometry(.5,0);
  const soft=new Map(), q=new T.Quaternion(), v=new T.Vector3(), s=new T.Vector3(),up=new T.Vector3(0,1,0);
  function add(g,x,z,y,w,d,h,col,angle=0,tilt=0,b=batch){
    q.setFromEuler(new T.Euler(tilt,-angle,0,'YXZ'));
    b.add(g,col,v.set(X(x),y,Z(z)),q,s.set(w/U,h,d/U));
  }
  function cube(x,z,y,w,d,h,col,r=0,a=0,b=batch){
    if(!r){add(box,x,z,y,w,d,h,col,a,0,b);return;}
    const key=[w,d,h,r].join('/');
    if(!soft.has(key))soft.set(key,softBox(w/U,h,d/U,r));
    add(soft.get(key),x,z,y,U,U,1,col,a,0,b);
  }
  function cyl(x,z,y,w,d,h,col){add(disk,x,z,y,w,d,h,col);}
  function ball(x,z,y,w,d,h,col,a=0,t=0){add(sphere,x,z,y,w,d,h,col,a,t);}
  function bar(x,z,x2,z2,y,d,h,c,r=0,b=batch){
    cube((x+x2)*.5,(z+z2)*.5,y,Math.hypot(x2-x,z2-z),d,h,c,r,Math.atan2(z2-z,x2-x),b);
  }
  function rod(x,z,y,x2,z2,y2,d,c){
    const vec=new T.Vector3((x2-x)/U,y2-y,(z2-z)/U);
    const h=vec.length();
    batch.add(disk,c,v.set(X((x+x2)*.5),(y+y2)*.5,Z((z+z2)*.5)),q.setFromUnitVectors(up,vec.normalize()),s.set(d/U,h,d/U));
  }
  // In-plane fading contact shadows. They remain readable with shadow maps disabled.
  function shadow(x,z,w,d,alpha=.22,rect=false){
    const a=batch===wallBatch?wallAO:itemAO;
    const off=a.positions.length/3, count=rect?4:14;
    for(let i=0;i<2;i++)for(let j=0;j<count;j++){
      const t=2*PI*j/count, dx=rect?[1,1,-1,-1][j]:Math.cos(t), dz=rect?[-1,1,1,-1][j]:Math.sin(t);
      a.positions.push(X(x+dx*(w*.5+(i?6:-Math.min(2,w*.14)))),.008,Z(z+dz*(d*.5+(i?6:-Math.min(2,d*.14)))));
      a.colours.push(.044,.093,.16,i?0:alpha);
      const n=off+j,k=off+(j+1)%count;
      if(!i)a.indices.push(n,k,k+count,n,k+count,n+count);
    }
    for(let j=1;j<count-1;j++)a.indices.push(off,off+j+1,off+j);
  }
  function block(x,z,w,d){obstacles.push([x-w/2,z-d/2,x+w/2,z+d/2]);}
  function floor(x,z,x2,z2,c){
    cube((x+x2)/2,(z+z2)/2,-.021,x2-x,z2-z,.042,c);
  }
  function polygon(points,y,h,c,bevel=0){
    const shape=new T.Shape(points.map(([x,z])=>new T.Vector2(X(x),-Z(z))));
    const g=new T.ExtrudeGeometry(shape,{depth:h,bevelEnabled:bevel>0,bevelSize:bevel,bevelThickness:bevel,bevelSegments:2});
    g.rotateX(-PI/2);
    add(g,990,508,y,U,U,1,c);
  }
  // The entry canopy line and garden end of the original drawing define the plinth.
  const outline=[[229,449],[296,263],[315,246],[1645,246],[1645,309],[1743,309],[1762,328],[1762,500],[1744,520],[1386,520],[1386,751],[1371,769],[311,769],[292,756],[232,690],[219,620],[219,496]];
  polygon(outline,-.52,.20,0x8ca7bd,.035);
  polygon(outline,-.29,.21,0xd8e6f1,.055);
  polygon(outline,-.045,.025,0xf6fcff,.011);
  polygon([[222,499],[232,449],[299,268],[318,250],[353,250],[353,753],[304,753],[235,688],[222,620]],-.012,.012,0xdbe7e6);
  polygon([[1632,313],[1742,313],[1759,329],[1759,499],[1742,517],[1632,517]],-.012,.012,0xd3e6df);

  floor(353,257,556,505,0xe3eaf1);floor(353,505,556,751,0xe6f3ff);
  floor(556,257,900,381,0xe5edf3);floor(556,381,900,751,0xf3f5f3);
  floor(900,257,1103,404,0xe4edf2);floor(900,404,1103,490,0xf3f5f3);
  floor(900,490,1103,751,0xc9e7ff);floor(1103,257,1370,402,0xe2e5fb);
  floor(1103,402,1370,501,0xf4f5f1);floor(1103,501,1370,751,0xffe2c5);
  floor(1370,257,1632,500,0xfbe9d5);floor(1370,257,1480,416,0xf0e9e1);
  // Tiles, timber seams, floor inlays.
  for(let x=386;x<=1370;x+=33)cube(x,504,.001,.50,494,.002,0xc8d7e0);
  for(let z=290;z<751;z+=33)cube(861.5,z,.001,1017,.50,.002,0xc8d7e0);
  for(let x=1383;x<1632;x+=14)cube(x,378,.001,.54,240,.002,0xe8cfb5);
  for(let z=334;z<500;z+=22)cube(1691,z,.001,116,.84,.002,0xbacfc8);
  for(let z=454;z<718;z+=22)cube(308,z,.001,88,.78,.002,0xc5d4d6);
  for(const [x,z,x2,z2,c] of [[900,493,1103,493,0x7fbced],[1105,503,1368,503,0xf2ae72],[353,508,553,508,0x97c2e7],[1372,421,1372,484,0xd0ad8a]])
    bar(x,z,x2,z2,.002,2.8,.003,c);
  // The upper edge of the three entry steps stops before the route start.
  for(let i=0;i<3;i++){
    cube(239+i*12,608,.004+i*.003,12,99,.008+i*.006,[0x99afba,0xb2c7d1,0xc8d8df][i]);
    cube(233+i*12,608,.009+i*.006,1.5,99,.007,white);
  }
  batch=wallBatch;
  function wall(x,z,x2,z2,h=1.56,t=7,c=0xd8e6ef){
    const w=Math.abs(x2-x)+(x===x2?t:0),d=Math.abs(z2-z)+(z===z2?t:0),a=(x+x2)/2,b=(z+z2)/2;
    block(a,b,w,d);shadow(a,b,w+2,d+2,.23,true);
    cube(a,b,h*.5,w,d,h,c);
    cube(a,b,.096,w+.82,d+.82,.185,0x829db6);
    cube(a,b,h-.025,w+.90,d+.90,.066,0x85a1b8);
    cube(a,b,h+.032,w+1.20,d+1.20,.075,white,.021);
  }
  function glass(x,z,x2,z2,h=1.5,n=3,t=3){
    block((x+x2)/2,(z+z2)/2,Math.abs(x-x2)||t,Math.abs(z-z2)||t);
    bar(x,z,x2,z2,.063,t+1.9,.125,metal);
    bar(x,z,x2,z2,h/2,1.5,h,0x54b9e7,0,pane);
    for(let i=0;i<=n;i++)cube(x+(x2-x)*i/n,z+(z2-z)*i/n,h/2,t,t,h,0x7295ad,.018);
    bar(x,z,x2,z2,h,t+.15,.062,steel,.012);
    bar(x,z,x2,z2,h+.029,t+.21,.025,0xd3edf8,.006);
    bar(x,z,x2,z2,h*.65,1.94,.056,white);
  }
  function post(x,z,h=1.76,w=13){
    block(x,z,w,w);shadow(x,z,w+4,w+4,.2,true);
    cube(x,z,h/2,w,w,h,0xb1c6d9,.034);
    cube(x,z,h,w+.8,w+.8,.12,0x5a768d,.028);
    cube(x,z,.12,w+1,w+1,.24,steel);
  }
  function opening(x,z,x2,z2,c,h=1.55){
    // Jamb linings and a flat, coloured threshold keep low walls easy to read.
    bar(x,z,x2,z2,.008,6,.014,c);
    for(const [a,b] of [[x,z],[x2,z2]]){
      cube(a,b,h*.5,x===x2?8:3,x===x2?3:8,h,c,.025);
      cube(a,b,h-.23,x===x2?8.3:3.3,x===x2?3.3:8.3,.09,white);
    }
  }
  wall(353,257,1632,257,2.52,10);
  // Clinic lobby and adjacent staff offices.
  wall(353,257,353,297,2.05,9);glass(353,297,353,344,1.89,2);
  wall(353,344,353,428,2.05,9);opening(353,428,353,478,steel,1.89);
  wall(353,478,353,505,2.05,9); wall(556,257,556,551,1.92,10);
  wall(353,381,425,381,1.64);opening(425,381,465,381,metal,1.64);wall(465,381,556,381,1.64); wall(353,505,556,505,2.23,9);
  glass(353,505,353,575,1.65,2);opening(353,575,353,640,blue,1.74);
  glass(353,640,353,704,1.15,2);wall(353,704,353,751,1.02,9);
  wall(353,751,556,751,.40,10);
  glass(556,551,556,603,1.02,2);wall(556,603,556,651,1.29,10);
  opening(556,651,556,701,azure,1.29);wall(556,701,556,751,1.03,10);
  // Stair core and central gallery. The front edge is glazed.
  wall(672,257,672,411,2.02,8);
  wall(556,381,594,381,1.69);wall(638,381,699,381,1.69);
  wall(744,381,900,381,1.65);wall(900,257,900,415,2.12,10);
  for(const x of [563,671,785,898]){
    wall(x,488,x,549,1.08,9);
    wall(x,519,x===898?x-38:x+28,519,1.08,7);
  }
  wall(610,257,610,299,1.74,6);wall(590,299,610,299,1.74,6);
  glass(556,751,900,751,.81,6,2.5);
  // Two flights and an intermediate landing.
  for(let i=0;i<11;i++){
    for(const a of [0,1]){
      const x=689+i*10.55, z=289+a*53, h=.11*(a?i+1:22-i);
      cube(x,z,h/2,10.54,48,h,0xc2d2de);
      cube(x,z,h,10.6,48,.045,0xeef5fa);
      cube(x+(a?-4.5:4.5),z,h+.032,1.1,47,.024,metal);
    }
  }
  cube(848,315.5,.656,86,101,1.312,0xdee9f2);
  block(786,315.5,210,101);
  for(const [x,x2,h,h2] of [[687,802,.74,1.90],[802,885,1.90,1.90]]){
    for(let i=0;i<=5;i++)rod(x+(x2-x)*i/5,316,h-.58+(h2-h)*i/5,x+(x2-x)*i/5,316,h+(h2-h)*i/5,1.25,steel);
    rod(x,316,h,x2,316,h2,2.45,steel);
  }
  // Lift well with a curved glazed front. Keep the transit aisle free.
  wall(678,540,678,585,1.74,7);wall(775,540,775,585,1.74,7);
  wall(678,540,705,540,1.74,7);wall(748,540,775,540,1.74,7);
  for(let j=0;j<12;j++){
    const a=PI*j/12,b=PI*(j+1)/12;
    const p=[726.5+48.5*Math.cos(a),585+45*Math.sin(a),726.5+48.5*Math.cos(b),585+45*Math.sin(b)];
    bar(...p,.18,5,.36,0xc1d8e7);bar(...p,.99,2,1.28,0x4ba4c8,0,pane);
    bar(...p,1.65,4,.085,steel);
    if(!(j%2))cube(p[0],p[1],.94,2.5,2.5,1.42,metal);
  }
  block(726,580,90,80);block(726,617,65,18);
  cyl(726.5,582,.065,85,78,.13,metal);
  cyl(726.5,582,.151,81,74,.04,0xcbe1ed);
  cube(726.5,540,.99,48,6,1.97,navy);
  for(const x of [716,737])cube(x,540,.90,20,6.7,1.80,0xb0cbdc);
  cube(726.5,540,1.89,10,7,.084,teal);
  // Washrooms.
  wall(975,257,975,402,1.72);wall(906,380,923,380,1.25);wall(958,380,976,380,1.25);
  wall(978,342,1028,342,1.15,5);wall(1028,342,1028,402,1.25,5);
  wall(976,402,1041,402,1.25);wall(1083,402,1103,402,1.25);
  wall(980,300,1017,300,1.18,4);wall(1017,300,1017,314,1.18,4);
  // AI exam suites. The inter-room portal aligns with the orange route.
  wall(900,487,900,555,1.55,10);glass(900,555,900,603,1.34,2);
  wall(900,603,900,651,1.40,10);opening(900,651,900,700,blue,1.40);
  wall(900,700,900,751,.94,10);
  wall(900,751,1103,751,.405,10);
  wall(1103,257,1103,407,1.90,9);wall(1103,492,1103,555,1.53,9);
  opening(1103,555,1103,605,teal,1.53);
  wall(1103,605,1103,652,1.42,9);glass(1103,652,1103,701,.95,2);
  wall(1103,701,1103,751,.94,9);wall(1103,751,1370,751,.40,9);
  wall(1370,503,1370,580,1.27,8);wall(1370,606,1370,751,.98,8);
  // Consultation rooms, pressure vestibule, office and coffee counter.
  wall(1238,257,1238,382,1.72,7);wall(1103,402,1122,402,1.35);
  opening(1122,402,1176,402,violet,1.35);
  wall(1176,402,1306,402,1.35,7);
  wall(1176,381,1306,381,1.35,6);wall(1179,381,1179,402,1.35,6);wall(1303,381,1303,402,1.35,6);
  opening(1306,402,1354,402,violet,1.35);
  wall(1354,402,1370,402,1.35);wall(1370,257,1370,417,1.73,7);
  opening(1370,417,1370,486,0xc7a37e,1.20);
  wall(1370,487,1370,500,.64,8);wall(1370,500,1632,500,.44,7);
  wall(1476,257,1476,319,1.60);wall(1370,319,1438,319,1.53);
  wall(1370,384,1409,384,1.28);wall(1431,319,1431,415,1.39);
  wall(1431,415,1481,415,1.39);wall(1514,319,1632,319,1.18,6);
  glass(1632,257,1632,416,1.87,4);
  opening(1632,416,1632,490,teal,1.44);
  for(const x of [353,556,900,1103,1370,1632])post(x,257,2.64);
  for(const x of [353,556,900,1103,1370])post(x,751,.89,12);
  post(1632,500,.76,10);

  // Horizon band and mullions along the back facade.
  function ribbon(x,x2,n){
    const span=(x2-x)/n;
    cube((x+x2)/2,263,1.58,x2-x,3,1.5,steel);
    for(let j=0;j<n;j++){
      const a=x+span*(j+.5);
      cube(a,265,1.58,span-2,2,1.38,0x9cd3eb);
      cube(a,266.1,2.04,span-2,.4,.46,0xbce6f6);
      cube(a,266.25,1.85,span-2,.5,.055,white);
    }
    cube((x+x2)/2,266,.876,x2-x+3,6,.075,white);
  }
  ribbon(371,539,5);ribbon(693,880,5);
  ribbon(1120,1220,3);ribbon(1255,1354,3);ribbon(1494,1613,3);
  // Wall-mounted information display and consultation signs.
  function sign(x,z,y,col,w=17){
    cube(x,z,y,w,2,.47,col,.02);
    for(const [a,b] of [[.32,.117],[.117,.32]])cube(x,z+1.1,y,a*U,1,b,white);
  }
  for(const x of [1193,1284])sign(x,407,.91,violet);
  cube(1005,407,.82,32,2,.54,steel,.02);
  for(const a of [998,1012]){
    ball(a,408.25,.97,3.1,1,.091,white);
    cube(a,408.25,.775,a===998?4:6,1,.214,white);
  }
  cube(453,511,1.54,126,3,.97,navy,.04);
  cube(453,513,1.54,121,1.45,.86,0x246bc0);
  for(const [w,h] of [[21,.18],[6,.62]])cube(410,514,1.54,w,1,h,white);
  for(let j=0;j<3;j++){
    cube(446-j*3,514,1.75-.19*j,36-6*j,1,.079,j?0x9cdbfb:white);
    cube(477+11*j,514,1.54,8,1,.56,[azure,teal,0xbceaff][j]);
  }
  // Furniture details: separate units for user-controlled visibility.
  batch=fit;
  function plant(x,z,k=1,y=0){
    if(!y){block(x,z,15*k,15*k);shadow(x,z,20*k,20*k,.24);}
    cyl(x,z,y+.219*k,k*17,k*17,.438*k,porcelain);
    cyl(x,z,y+.428*k,k*18,k*18,.077*k,white);
    cyl(x,z,y+.47*k,k*15,k*15,.035*k,0x534a44);
    for(let j=0;j<10;j++){
      const a=j*2.39, r=(j<6?7:3)*k;
      ball(x+Math.cos(a)*r,z+Math.sin(a)*r,y+(j<6?.69:.85)*k,k*6.8,k*9.8,k*(.67+.2*Math.sin(j*3.44)),greens[j%6],a-PI/2,j<6?.78:.29);
    }
  }
  let seed=116;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  function garden(x,z,w,d,k){
    shadow(x,z,w+1,d+1,.23,true);block(x,z,w,d);
    cube(x,z,.245,w,d,.49,0xb5ced4,.12);
    cube(x,z,.487,w+1,d+1,.12,white,.05);
    cube(x,z,.548,w-4,d-4,.04,0x39796b);
    for(let j=0;j<24;j++){
      add(shrub,x+(rand()-.5)*(w-10),z+(rand()-.5)*(d-10),.59,14+rand()*5,14+rand()*5,.28+rand()*.28,greens[j%6],j*2.39);
    }
    cyl(x,z,.45+.73*k,4.4*k,4.4*k,1.45*k,walnut);
    for(let i=0;i<8;i++){
      const a=i*2.39;
      const r=i<6?k*13:4, dx=Math.sin(a)*r,dz=Math.cos(a)*r;
      const y=.48+(1.44+i*.071)*k;
      rod(x,z,.4+1.05*k,x+dx,z+dz,y,2.35*k,walnut);
      add(shrub,x+dx,z+dz,y,(21+rand()*7)*k,28*k,(1+rand()*.17)*k,greens[(i+2)%6],a,.33);
    }
  }
  function chair(x,z,color=blue,dir=1){
    shadow(x,z,19,18,.23);
    for(const i of [-1,1])for(const j of [-1,1])rod(x+i*7,z+j*7,.02,x+i*6,z+j*5,.426,1.52,steel);
    cube(x,z,.455,19,18,.149,color,.069);
    cube(x,z-7.7*dir,.709,19,4,.55,color,.053);
    cube(x,z-5.65*dir,.748,16,1.5,.35,porcelain,.021);
  }
  function stool(x,z,c){
    shadow(x,z,15,15,.2);
    cyl(x,z,.05,13,13,.10,steel);
    cyl(x,z,.25,3,3,.40,metal);
    cyl(x,z,.443,15,15,.14,c);
    cyl(x,z,.51,14,14,.047,c);
  }
  function bench(x,z,n,c){
    const span=n*22;
    shadow(x,z,span,19,.21,true);block(x,z,span,19);
    cube(x,z,.327,span-4,4,.134,steel);
    for(const i of [-1,1]){
      cube(x+(span*.5-6)*i,z,.16,3,4,.31,metal);
      cube(x+(span*.5-6)*i,z,.045,4,18,.09,steel);
    }
    for(let j=0;j<n;j++){
      const a=x+(j+.5)*22-span/2;
      cube(a,z,.45,20,19,.15,c,.068);
      cube(a,z-8,.682,20,4,.601,c,.054);
    }
    for(let j=0;j<=n;j++){
      const a=x+j*22-span/2;
      cube(a,z-3,.53,1.7,2,.36,metal);
      cube(a,z,.711,2,15,.073,white,.025);
    }
  }
  function cab(x,z,w,c=porcelain){
    shadow(x,z,w,19,.21,true);block(x,z,w,19);
    cube(x,z,.086,w-3,16,.172,steel);
    cube(x,z,.521,w,18,.854,c);
    cube(x,z,.976,w+1,20,.082,white,.029);
    for(const i of [-1,1]){
      cube(x+w*i/4,z+9,.536,w*.5-.8,1,.73,white);
      cube(x+i*3,z+10,.75,4,1.3,.05,metal);
    }
  }
  function monitor(x,z,y=0,w=23,mode=0){
    cube(x,z,y+.034,w*.53,7,.068,metal,.02);
    cube(x,z,y+.166,3,2,.285,steel);
    cube(x,z,y+.356,w,3,w*.018,navy,.041);
    cube(x,z+1.58,y+.356,w-2,.62,w*.018-.058,ink);
    if(mode===1){
      ball(x,z+1.95,y+.356,w*.43,1,w*.012,0xeaa357);
      ball(x+w*.045,z+2.4,y+.377,w*.134,.56,w*.0034,0xffd499);
    }else{
      cube(x-w*.23,z+1.94,y+.356,w*.28,.53,w*.011,mode?0x40d1c0:blue);
      for(let j=0;j<3;j++)cube(x+w*.165-j*.46,z+1.94,y+.356+w*(1-j)*.0036,w*.37-j*.93,.5,.039,[sage,azure,white][j]);
    }
    cube(x,z+6,y+.032,w*.78,4.9,.064,metal,.018);
    cube(x,z+6,y+.061,w*.67,3.5,.013,porcelain);
  }
  function table(x,z,w=54,d=22,c=birch,trim=metal){
    shadow(x,z,w+1,d+1,.23,true);block(x,z,w,d);
    for(const side of [-1,1])cube(x+(w/2-4)*side,z,.374,3.2,d-4,.74,porcelain);
    cube(x,z-7,.55,w-4,2,.326,trim);
    cube(x,z,.714,w-.85,d-.85,.081,trim);
    cube(x,z,.786,w,d,.095,c,.047);
  }
  function lens(x,z,y,r){
    for(const [a,b,d,c] of [[0,3,1,steel],[3,4.4,.88,navy],[4.4,4.8,.52,0x469de2]]){
      rod(x,z+a,y,x,z+b,y,r*d,c);
    }
    ball(x-.8,z+4.88,y+.02,1.4,.36,.036,white);
  }
  function station(x,z,kind){
    const c=x<1103?blue:teal;
    table(x,z,46,21,white,c);
    cube(x-12,z,.386,15,17,.657,porcelain,.04);
    cube(x-12,z+9,.519,7,1.16,.048,steel);
    if(kind!==0)monitor(x-12,z-2,.84,17,kind===2||kind===5?1:2);
    else{
      cube(x-12,z,1.178,4,5,.69,metal);
      cube(x-4,z,1.49,19,6,.104,porcelain);
    }
    const a=kind===0?4:10;
    cube(x+a,z,.922,21,15,.167,porcelain,.054);
    cube(x+a,z,1.04,14,11,.095,c,.032);
    if(kind===4){
      ball(x+a,z,1.398,24,17,.744,white);
      ball(x+a,z+4,1.409,20,12,.601,metal);
      ball(x+a,z+5,1.409,15,10.5,.436,0xbdeafd);
      ball(x+a,z+10.5,1.41,2.5,1,.066,teal);
    }else{
      cube(x+a,z-2,1.216,9,8,.325,steel,.045);
      cube(x+a,z-1,1.409,kind===0?24:18,14,.44,white,.112);
      if(kind===0)for(const i of [-1,1])lens(x+a+i*5,z+5,1.41,8.3);
      else if(kind===6){
        cube(x+a,z+6,1.406,14,1.5,.16,navy,.018);
        cube(x+a,z+7,1.406,11,.5,.038,0x61e2de);
      }else lens(x+a,z+5,1.414,kind===1?5:10.7);
      cube(x+a,z+8,1.13,7,4,.067,c,.031);
    }
  }
  // West office rooms, back-of-house equipment, and restroom fixtures.
  for(const x of [403,494]){
    table(x,301,64,23);monitor(x-9,297,.84);chair(x,327,steel,-1);
    table(x,425,64,23);monitor(x-9,421,.84);chair(x,451,steel,-1);
    plant(x+21,302,.49,.84);plant(x+21,426,.49,.84);
  }
  for(const x of [393,451,509])cab(x,486,55);
  for(const x of [587,633])cab(x,349,38);
  plant(638,280,.95);
  for(const [x,z] of [[929,282],[997,278],[997,319]]){
    cyl(x,z,.198,13,18,.395,white);
    cyl(x,z,.443,17,20,.096,porcelain);
    cube(x,z-10,.535,16,7,.669,white,.05);
  }
  for(const [x,z] of [[958,337],[1083,281],[1083,317]]){
    cube(x,z,.64,19,22,.351,porcelain,.081);
    cyl(x,z,.811,16,16,.113,white);cyl(x,z,.874,12,12,.025,0xaccedf);
    cube(x,z-8,.947,2,3,.287,steel);
  }
  // Check-in island and waiting gallery.
  table(454,703,82,23,white,blue);
  cube(454,703,.44,78,20,.846,blue,.14);
  cube(454,703,.918,83,24,.157,white,.067);
  cube(454,714,.465,49,1.4,.483,0x1d68bc,.018);
  for(const [w,h] of [[11,.108],[3.6,.313]])cube(454,715,.465,w,1,h,white);
  monitor(439,700,1,19);monitor(470,700,1,19);
  chair(454,729,steel,-1);plant(380,721,1.23);plant(525,720,.87);
  bench(455,540,5,blue);plant(380,540,1.15);plant(529,541,.83);
  bench(818,411,4,0x6494b2);plant(879,409,.86);
  plant(586,405,1.05);plant(592,723,1.2);plant(858,723,1.1);
  // Working stations around the round AI table.
  station(962,724,0);station(1032,724,1);station(1022,511,2);
  station(960,518,3);
  for(const [x,z] of [[931,515],[1000,538],[1054,515],[931,728],[1063,724]])stool(x,z,blue);
  shadow(998,608,84,84,.21);block(998,608,67,67);
  cyl(998,608,.39,56,56,.76,0xb8d7ee);
  cyl(998,608,.747,72,72,.125,blue);
  cyl(998,608,.84,74,74,.097,white);
  cyl(998,608,.90,49,49,.04,0xdef1fe);
  for(const x of [983,1013])monitor(x,604,.929,19,2);
  for(const x of [980,1016])stool(x,633,blue);
  plant(1080,724,.85);
  // Additional examinations. Clear space at the orange stopping point.
  station(1192,532,5);station(1309,526,4);station(1180,698,3);station(1282,701,6);
  table(1184,572,24,51,white,teal);monitor(1184,568,.84,18,2);
  table(1314,658,21,64,white,teal);monitor(1314,652,.84,17,1);
  for(const [x,z] of [[1161,574],[1218,572],[1231,530],[1282,537],[1211,701],[1149,698],[1274,663],[1340,661]])stool(x,z,teal);
  plant(1130,723,.89);plant(1344,723,.97);
  // Consultation rooms, clinical files, glazed hallway lockers.
  for(const [x,dir] of [[1182,1],[1294,-1]]){
    table(x,306,61,21,birch,violet);
    monitor(x-11*dir,302,.84,22);chair(x,281,violet);
    chair(x+16*dir,337,violet,-1);
    cube(x+15*dir,306,.855,11,15,.04,violet);
    cube(x+15*dir,306,.88,10,13,.021,white);
    cube(x+15*dir,300,.90,6,2,.021,metal);
    cab(x+32*dir,364,27);plant(x+32*dir,364,.51,1.02);
    plant(x-dir*51,282,.86);
  }
  for(let j=0;j<7;j++)cube(1186+j*17.5,391,.57,15,12,1.13,j%2?0xc2d9eb:0xb5cade);
  // Coffee / eyewear area and the outdoor garden.
  cab(1399,275,38);cab(1443,275,42);
  table(1400,344,39,18);monitor(1399,341,.84,17);chair(1402,366,steel,-1);
  table(1574,288,57,22,birch);monitor(1561,284,.84,19);stool(1608,287,oak);
  shadow(1459,369,33,80,.22,true);block(1459,369,31,80);
  cube(1459,369,.53,31,80,1.06,walnut);
  for(let j=0;j<15;j++)cube(1474.8,333+j*5,.555,2,3.5,.94,oak);
  cube(1459,369,1.086,36,84,.11,birch,.054);
  cube(1459,362,1.429,23,30,.59,steel,.09);
  cube(1470,362,1.39,3,24,.368,ink);
  for(let j=0;j<2;j++){
    cyl(1459,356+j*12,1.855,10,10,.29,navy);
    cyl(1459,356+j*12,2.012,11,11,.055,metal);
  }
  plant(1459,397,.56,1.145);
  for(const [x,z] of [[1501,442],[1561,442],[1590,355]]){
    shadow(x,z,30,30,.2);block(x,z,26,26);
    cyl(x,z,.053,17,17,.106,walnut);cyl(x,z,.403,5,5,.707,oak);
    cyl(x,z,.733,29,29,.091,walnut);cyl(x,z,.799,30,30,.079,birch);
    for(const i of [-1,1]){
      stool(x+21*i,z,oak);
      cyl(x+i*6,z,.859,8,8,.037,white);
      cyl(x+i*6,z,.936,5,5,.131,white);
      cyl(x+i*6,z,1.004,4.2,4.2,.019,0x7d4c31);
    }
  }
  plant(1502,348,1.02);plant(1611,404,.93);
  garden(315,335,34,72,.77);garden(290,493,45,91,.92);garden(301,708,43,49,.73);
  garden(1695,353,90,44,1);plant(1736,396,.86);
  for(const z of [559,657]){
    for(const x of [236,270])rod(x,z,.014,x,z,.817,2.25,steel);
    rod(235,z,.828,272,z,.828,3.1,metal);
  }
  for(const b of [slab,wallBatch,fit,pane,wallAO,itemAO])b.finish();
  return {root,walls,furniture,base,obstacles};
}
