// Localize the view only. Route names, station keys and patient IDs stay stable.
const preference='eye-clinic-flow-3d:language'
function initialLanguage(){
  if(typeof window==='undefined')return 'en'
  const requested=new URL(location.href).searchParams.get('lang')
  if(['zh','zh-CN','en'].includes(requested))return requested==='en'?'en':'zh'
  try{return localStorage.getItem(preference)==='zh'?'zh':'en'}
  catch{return 'en'}
}
let language=initialLanguage()
export function isZh(){return language==='zh'}
export function t(en,zh){return isZh()?zh:en}
export function setLanguage(next){
  if(!['zh','en'].includes(next))throw new RangeError('Unsupported language')
  language=next
  if(typeof window==='undefined')return
  try{localStorage.setItem(preference,next)}catch{}
  const url=new URL(location.href)
  if(url.searchParams.has('lang')&&url.protocol!=='file:'){
    url.searchParams.set('lang',next)
    history.replaceState(history.state,'',url)
  }
}

const names=new Map(Object.entries({
  'Entrance':'入口','Pre-consultation':'预问诊','Waiting Area':'门厅候检','Atrium':'中庭通道',
  'Visual Acuity':'视力检查','Eye Pressure':'眼压检查','Fundus Exam':'眼底检查',
  'Ultrasound':'超声','Fluorescein Angiography':'荧光造影',
  'Exam Room 1':'诊室 1','Exam Room 2':'诊室 2',
  'AI Screening Room 1':'AI 初筛室 1','AI Investigation Room 2':'AI 深度检查室 2',
  'AI Screening Room 2':'AI 深度检查室 2',
  'Café':'咖啡厅','Courtyard Exit':'庭院出口','New Stop':'新站点','New Endpoint':'新终点',
  'Start':'起点','End':'终点','Standard Screening':'常规筛查',
  'Full Route · Room 1':'全线 · 默认诊室 1','Full Route · Room 2':'全线 · 默认诊室 2',
  'Custom Route':'自定义动线'
}))
export function label(value){
  if(!isZh()||typeof value!=='string')return value
  if(names.has(value))return names.get(value)
  if(value.endsWith(' Copy')){
    const base=value.slice(0,-5)
    if(names.has(base))return names.get(base)+' 副本'
  }
  const patient=value.match(/^Patient (\d{2,})(?: · (New Route|Route)( \d+)?)?$/)
  if(patient)return '患者 '+patient[1]+(patient[2]?' 的'+(patient[2]==='New Route'?'新':'')+'动线'+(patient[3]||''):'')
  return value.replace(/^New Stop (\d+)$/,'新站点 $1')
}

// Capture the static shell once before rendering any project or user text.
// Only update the original text nodes, leaving buttons, icons and inputs intact.
const shell=new Map(Object.entries({
  'Ophthalmology · Level 1 · 3D Patient Flow':'一层眼科 · 三维动线模拟',
  '3D Patient Flow':'三维动线模拟','Ophthalmology · Level 1':'眼科 · 一层',
  'Simulation mode':'模拟模式','Group Simulation':'多人模拟','Single Route':'单人动线',
  'Undo ⌘Z':'撤销 ⌘Z','Redo ⇧⌘Z':'重做 ⇧⌘Z','Plan files':'方案文件','File':'文件',
  'Export Plan (JSON)':'导出方案（JSON）','Import Plan (JSON)':'导入方案（JSON）',
  'Open Saved Plan':'打开已保存的方案','Restore Defaults':'恢复默认方案','Help & Floor Plan':'使用说明与平面图',
  'Saved in this browser only. Export JSON from the File menu to share.':'方案仅保存在当前浏览器。可从文件菜单导出 JSON 分享。',
  'Save Plan':'保存方案','Patients':'患者','Wait & Release':'等待与放行',
  'Set where patients wait and when they can proceed':'设置等待位置和放行条件',
  'Remove last patient':'移除最后一位患者','Patient count':'患者人数','Add patient':'增加患者',
  'Assign Tests':'检查分配','Batch Setup':'批量设置','Stations':'工位设置','Equipment':'设备管理',
  'Queue Analysis':'排队分析','Cancel':'取消','Patient route name':'患者动线名称',
  'Changes apply only to this patient.':'仅更改这位患者的动线。',
  'Go Straight to Exit':'直接前往出口','Set New Exit':'设置新出口',
  'Patient Route':'患者动线','New route':'新建动线','Distance':'距离','Duration':'用时','Stops':'站点数',
  'Route Stops':'动线站点','Edit Route':'编辑动线','Walking speed':'步行速度','Toggle sidebar':'显示或收起侧栏',
  'Top View':'俯视','Follow':'跟随','Layers':'图层','Room labels':'房间标注','Patient route':'患者动线',
  'Walls':'墙体','Furniture and equipment':'家具和设备','All equipment locations':'全部设备点位',
  'CAD floor plan':'CAD 底图','Focus mode':'专注模式','Move':'移动','Drag a point to adjust the route':'拖动点位调整动线',
  'Add Stop':'加站点','Choose a stop on the floor':'点击地面设置站点','Add Bend':'加拐点','Insert a bend in the route':'在动线上插入拐点',
  'Done':'完成','Editing help':'编辑帮助','Reset view':'重置视角','Zoom in':'放大','Zoom out':'缩小','Rotate 45°':'旋转 45°',
  'Select a patient to release':'选择要放行的患者','Release Now':'立即放行','Follow this patient':'跟随该患者',
  'Active':'进行中','On hold':'待放行','Queued':'排队','Restart':'从头播放','Previous stop':'上一站',
  'Play or pause (Space)':'播放或暂停（空格）','Next stop':'下一站','Playback position':'播放进度',
  'Playback speed':'播放速度','Loop playback':'循环播放','Building the 3D floor plan…':'正在构建三维平面图…'
}))
export function bindShell(){
  const updates=[]
  const walker=document.createTreeWalker(document.documentElement,NodeFilter.SHOW_TEXT)
  for(let node=walker.nextNode();node;node=walker.nextNode()){
    if(node.parentElement.closest('style,script,svg'))continue
    const source=node.data,key=source.trim()
    if(shell.has(key))updates.push(()=>{node.data=t(source,source.replace(key,shell.get(key)))})
  }
  for(const el of document.querySelectorAll('[title],[aria-label],[placeholder]')){
    for(const attr of ['title','aria-label','placeholder']){
      const key=el.getAttribute(attr)
      if(shell.has(key))updates.push(()=>el.setAttribute(attr,t(key,shell.get(key))))
    }
  }
  return ()=>{
    document.documentElement.lang=t('en','zh-CN')
    for(const update of updates)update()
    const button=document.getElementById('language')
    button.querySelector('span').textContent=t('中文','English')
    button.querySelector('span').lang=t('zh-CN','en')
    button.title=t('切换到中文','Switch to English')
    button.setAttribute('aria-label',button.title)
  }
}
