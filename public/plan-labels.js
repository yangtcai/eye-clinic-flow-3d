import * as T from 'three'
import {isZh,label,t} from './i18n.js'
import {aiRoomNames} from './routes.js'

// The CAD drawing is an immutable reference layer. Its translated annotations
// are an independent plane, positioned in the source drawing coordinate system.
// [left, top, width, height, label, font size, optional second line]
const annotations=[
  [375,312,113,48,'Office',12,'Outside project scope'],
  [375,400,113,49,'Office',12,'Outside project scope'],
  [596,309,62,16,'Electrical',10],
  [590,360,77,15,'FM-A1322a',8],
  [915,273,45,32,'Accessible',8,'restroom'],
  [1028,273,48,31,'All-gender',8,'restroom'],
  [973,373,47,15,'Pipe shaft',8],
  [1119,324,33,16,'Exam 1',8],
  [1322,324,33,16,'Exam 2',8],
  [1185,382,40,17,'Power',8],
  [1247,382,40,17,'Data',8],
  [1181,417,57,15,'FM-A1222',9],
  [1241,417,57,15,'FM-A1222',9],
  [1398,266,53,18,'Storage',10],
  [1393,344,35,18,'Office',10],
  [1487,270,17,46,'Eye chart',8],
  [1555,270,25,16,'Refractor',6],
  [1520,296,56,17,'Refraction',10],
  [1571,349,47,19,'Lounge',10],
  [1462,376,44,29,'Service',9,'counter'],
  [1502,411,108,18,'Optical Shop / Café',10],
  [1513,477,80,17,'Frame display',10],
  [1712,383,76,33,'Courtyard',10,'See landscape plan'],
  [1981,478,152,39,'New wing',24],
  [275,551,34,17,'3 steps',8],
  [426,521,57,18,'Display',10],
  [426,558,38,19,'Lobby',10],
  [685,451,51,20,'Common area',9],
  [700,669,40,18,'Atrium',10],
  [956,493,10,24,'Unit',7],
  [956,527,10,24,'Unit',7],
  [956,681,10,24,'Unit',7],
  [956,715,10,24,'Unit',7]
]
const aiRooms=[[976,582,59,21,1],[1179,582,70,21,2]]
export function addPlanLabels(cad){
  const canvas=document.createElement('canvas')
  canvas.width=4336;canvas.height=1948
  const ctx=canvas.getContext('2d')
  ctx.scale(2,2)
  ctx.textAlign='center';ctx.textBaseline='middle'
  function draw(x,y,w,h,text,size,second){
    ctx.save()
    ctx.fillStyle='#fff'
    ctx.fillRect(x,y,w,h)
    ctx.fillStyle='#182f48'
    ctx.font='600 '+size+'px Arial, "PingFang SC", "Microsoft YaHei", sans-serif'
    if(h>w*1.5){
      ctx.translate(x+w/2,y+h/2)
      ctx.rotate(-Math.PI/2)
      ctx.fillText(text,0,0,h-2)
    }else{
      ctx.fillText(text,x+w/2,y+h*(second ? .29 : .5),w-3)
      if(second)ctx.fillText(second,x+w/2,y+h*.72,w-3)
    }
    ctx.restore()
  }
  const map=new T.CanvasTexture(canvas)
  map.colorSpace=T.SRGBColorSpace;map.anisotropy=8
  const overlay=new T.Mesh(cad.geometry,new T.MeshBasicMaterial({map,transparent:true,depthWrite:false}))
  overlay.position.z=.0015
  cad.add(overlay)
  // The source is Chinese. Keep its original notes except the two renamed rooms.
  let lastZh
  function refresh(){
    const zh=isZh()
    if(zh===lastZh)return
    lastZh=zh
    ctx.clearRect(0,0,canvas.width/2,canvas.height/2)
    if(!zh)for(const item of annotations)draw(...item)
    for(const [x,y,w,h,room] of aiRooms){
      const name=label(aiRoomNames[room])
      if(zh)draw(x,y,w,h,name,10)
      else draw(x,y,w,h,name.replace(/ Room \d+$/,''),8,'Room '+room)
    }
    overlay.name=t('CAD labels (EN)','CAD 标注（中文）')
    map.needsUpdate=true
  }
  refresh()
  return refresh
}
