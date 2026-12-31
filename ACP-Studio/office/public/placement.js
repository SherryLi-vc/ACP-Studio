import {t as tr} from './i18n.js'
// Pure scene geometry shared by import, offline acceptance and both renderers.
// CSS px in the overview for wall items; desk-local units for nameplates.
import {framing} from './floorplan.js'
import {wallFit,deskFit,trims,palette} from './fixtures.js'

const num=(minimum,maximum)=>({type:'number',minimum,maximum})
const rgb={type:'string',pattern:'^#[0-9a-fA-F]{6}$'}
const object=properties=>({type:'object',minProperties:1,additionalProperties:false,properties})
const decor={style:{enum:Object.keys(trims)},face:rgb,ink:rgb,trim:rgb,scale:num(.65,1.5)}
const wall={...decor,dx:num(-360,360),dy:num(-128,128)}
const post=object({...decor,dx:num(-2,2),dy:num(-1,1),dz:num(-1,1)})
const slots={sign:object(wall),progress:object(wall),post,leadPost:post,
  clock:object({...wall,shape:{enum:['round','square']},ticks:{enum:[4,12]}}),
  leftExtra:num(0,128),rightExtra:num(0,128)}
export const fixtureSchema=object({...slots,compact:object(slots)})
const flatKinds=['ink','orbit','court','pixel']
const say=(path,message)=>{throw Error(path+' · '+message)}
export function validateFields(d){
  if(d.fixtures===undefined)return
  function check(value,spec,path){
    if(spec.enum){
      if(!spec.enum.includes(value))say(path,tr('可选 ','Choose from ')+spec.enum.join(' / '))
    }else if(spec.type==='object'){
      if(!value||typeof value!=='object'||Array.isArray(value)||!Object.keys(value).length)say(path,tr('需要非空配置','Provide a nonempty configuration'))
      for(const k of Object.keys(value)){
        const key=path+'.'+k.slice(0,28)
        if(!Object.hasOwn(spec.properties,k))say(key,tr('未知字段','Unknown field'))
        if(k==='dz'&&flatKinds.includes(d.room))say(key,tr('平面桌牌不能指定深度','Flat nameplates have no depth'))
        check(value[k],spec.properties[k],key)
      }
    }else if(spec.type==='number'){
      if(!Number.isFinite(value)||value<spec.minimum||value>spec.maximum)say(path,tr('需要有限数值 ','Expected a finite value from ')+spec.minimum+tr(' 至 ',' to ')+spec.maximum)
    }else if(typeof value!=='string'||value.length!==7||!new RegExp(spec.pattern).test(value))say(path,tr('请使用 #RRGGBB','Use #RRGGBB'))
  }
  check(d.fixtures,fixtureSchema,'fixtures')
}
function luminance(hex){
  return [1,3,5].reduce((v,i,j)=>{
    const k=parseInt(hex.slice(i,i+2),16)/255
    return v+[.2126,.7152,.0722][j]*(k<=.04045?k/12.92:((k+.055)/1.055)**2.4)
  },0)
}
export function dialPalette(style,c={}){
  const rim={grove:'#85533a',meadow:'#aa763b',studio:'#3c494e',toy:'#b2442e',anime:'#212339',ink:'#475f61',orbit:'#292929'}
  return [c.face||'#fff8e6',c.ink||'#40392f',c.trim||rim[style]||'#825439']
}
function contrast(style,c,dial){
  const [a,b]=(dial?dialPalette(style,c):palette(style,c)).slice(0,2).map(luminance)
  return (Math.max(a,b)+.05)/(Math.min(a,b)+.05)
}
export function settings(d,width){
  const f=d.fixtures||{},s=width<800?f.compact||{}:{}
  const desk=d.desk||d.cast||d.room
  const item=(key,style)=>({dx:0,dy:0,scale:1,style,...f[key],...s[key]})
  const post=item('post',desk)
  return {sign:item('sign',d.room),clock:item('clock',d.room),progress:item('progress',d.room),
    post,leadPost:{...post,...f.leadPost,...s.leadPost},
    leftExtra:s.leftExtra??f.leftExtra??0,rightExtra:s.rightExtra??f.rightExtra??0}
}
const rect=(name,x,y,w,h)=>({name,left:x-w/2,right:x+w/2,top:y-h/2,bottom:y+h/2})
const overlap=(a,b,gap=0)=>a.left<b.right+gap&&b.left<a.right+gap&&a.top<b.bottom+gap&&b.top<a.bottom+gap
const cos=Math.cos(Math.PI/6)
// Front edge of each tabletop, including studs and trim. Only the mounting
// hardware may enter the support; the tilted lettering must fully clear it.
const deskFront={grove:2.248,studio:2.146,meadow:2.217,anime:2.141,toy:2.244}
const deskTop={grove:1.043,studio:1.449,anime:1.346,meadow:1.257,toy:1.099}
// Rotate all three axes in Three.js XYZ order. These conservative bounds also
// cover mesh vertices, spheres and tapered shapes inside their declared boxes.
export function partBounds(part){
  const [a,b,c]=(part.rotate||[0,0,0]).map(deg=>deg*Math.PI/180)
  const x=Math.cos(a),y=Math.sin(a),u=Math.cos(b),v=Math.sin(b),p=Math.cos(c),q=Math.sin(c)
  const matrix=[[u*p,-u*q,v],[x*q+y*v*p,x*p-y*v*q,-y*u],[y*q-x*v*p,y*p+x*v*q,x*u]]
  return matrix.map((row,i)=>Math.abs(part.at[i])+row.reduce((n,t,k)=>n+Math.abs(t)*part.size[k]/2,0))
}
export function sideAnchor(b,side){
  return Math.max(8.16,(side<0?b.lEdge:b.rEdge)/b.unit+1.5)
}
export const badgeAnchor=chief=>[1.21,.61,chief?2.236:2.12]
const plateAt=(style,chief,text,u,custom,badge)=>{
  const a=deskFit(style,chief,text,u)
  const flat=flatKinds.includes(style)
  // Limit automatic enlargement on tiny desks before applying the author's scale.
  const w=badge?(chief?2.6:2.26):(chief?3.68:3.14)
  const fitWidth=Math.min(w,a.width)
  const fitHeight=Math.min(flat?.78:.8,a.height)
  const halfY=fitHeight*.53+Math.abs(Math.sin(a.angle))*fitWidth/2
  const base=flat?Math.max(a.y,-.78+halfY):Math.min(a.y,deskTop[style]-halfY)
  const depth=flat?0:Math.max(a.z,deskFront[style]+Math.sin(.15)*halfY+.012)
  return {x:(badge?(chief?-.51:-.34):0)+custom.dx,y:base+(flat?1:-1)*custom.dy,
    z:depth+(custom.dz||0),angle:a.angle,custom,
    width:fitWidth*custom.scale,height:fitHeight*custom.scale}
}
function wallPlan(d,grid,width,height,c){
  const unit=height/grid.h
  const b=wallFit(d.room,{...grid.board,width,unit})
  if(width<620){
    const shift=b.cabinet*1.36/unit
    b.base-=shift;b.y-=shift/cos;b.cabinet=0
  }
  const center=(b.base-b.y*cos+b.z/2)*unit
  return {...b,center,custom:c,signX:c.sign.dx,signY:b.signY+c.sign.dy,
    sign:b.sign*c.sign.scale,signH:b.signH*c.sign.scale,
    panel:b.panel*c.progress.scale,panelH:b.height*c.progress.scale,
    panelY:b.panelY+c.progress.dy,rightX:b.rightX+c.progress.dx,
    offset:b.offset-c.clock.dx,diameter:b.diameter*c.clock.scale,clockY:b.clockY+c.clock.dy,
    lEdge:b.lEdge+c.leftExtra,rEdge:b.rEdge+c.rightExtra,
    // A shifted sign does not drag cabinets or their contents off the wall.
    bookX:-b.offset,printerX:b.rightX}
}
function wallBoxes(b){
  const {custom:c}=b
  const sign=(k,x,y,w,h)=>{
    const style=c[k].style
    const edge=style==='meadow'?h*.114:style==='anime'?h*.064:2
    const extra=style==='meadow'||style==='studio'?h*.18:style==='toy'?h*.1:1
    const box=rect(k,x,b.center+y,w+edge*2,h+2)
    box.top-=extra
    return box
  }
  return [sign('sign',b.signX,b.signY,b.sign,b.signH),sign('progress',b.rightX,b.panelY,b.panel,b.panelH),
    rect('clock',-b.offset,b.center+b.clockY,b.diameter+2,b.diameter+2)]
}
export function placement(d,grid,width,height,labels=[]){
  const c=settings(d,width),b=wallPlan(d,grid,width,height,c),boxes=wallBoxes(b)
  const desk=d.desk||d.cast||d.room,flat=flatKinds.includes(d.room)
  const issues=[],posts=[],projected=[]
  function issue(part,other,why){
    if(issues.length<8)issues.push({part,other,why,width,height,seats:grid.points.length})
  }
  for(const key of ['clock','sign','progress','post','leadPost']){
    if(contrast(c[key].style,c[key],key==='clock')<3)issue(key,'ink',tr('文字或指针与底色对比不足','Insufficient text or clock hand contrast'))
  }
  for(const [i,r] of boxes.entries()){
    for(const other of boxes.slice(0,i))if(overlap(r,other,3))issue(r.name,other.name,tr('相互遮挡，需留出边框间距','Overlapping edges. Leave more space'))
    if(r.left< -b.lEdge+3||r.right>b.rEdge-3)issue(r.name,'window',tr('压到窗框，请内移或增加对应侧实墙','Overlaps window. Move inward or widen the wall'))
    if(r.left< -width/2+5||r.right>width/2-5||r.top<0)issue(r.name,'viewport',tr('越出画面','Outside view'))
    if(r.bottom>b.center+b.height/2+6)issue(r.name,'cabinet',tr('越过安装区，可能遮挡柜顶或首排','Extends beyond the mounting area'))
    if(r.top<(width<800?59:70)&&(width<800||r.left< -width/2+185||r.right>width/2-182))issue(r.name,'toolbar',tr('遮挡顶部操作栏','Covers the toolbar'))
    if(r.name==='clock'&&b.diameter<28||r.name==='sign'&&(b.sign<64||b.signH<23)||
       r.name==='progress'&&(b.panel<68||b.panelH<42))issue(r.name,'size',tr('尺寸不足以辨读','Too small to read'))
  }
  for(const [i,p] of grid.points.entries()){
    const chief=i===0,key=chief?'leadPost':'post',u=b.unit*p.scale
    const a=plateAt(desk,chief,labels[i]||'通用项目负责人',u,c[key],!!d.model?.desk)
    posts.push(a)
    const w=a.width*.517+Math.abs(Math.sin(a.angle))*a.height/2+
      (!flat&&c[key].style==='meadow'?a.height*.095:0)
    const h=a.height*.53+Math.abs(Math.sin(a.angle))*a.width/2
    const half=flat?(chief?1.99:1.73):(chief?2.18:desk==='grove'?1.78:1.86)
    if(Math.abs(a.x)+w>half+.001)issue(key,'edge',tr('铭牌超出桌沿','Nameplate extends beyond the desk'))
    if(flat){
      if(Math.abs(a.y)+h>.82||a.y+h>.22)issue(key,'desktop',tr('遮挡桌面或脱离桌沿','Nameplate overlaps or misses the desktop'))
    }else{
      // Front face tilted back by .15 radians. Its recessed edge must remain
      // outside the furniture. Rear mounting studs intentionally embed.
      if(a.z-Math.sin(.15)*h<deskFront[desk]||Math.abs(c[key].dz||0)>.09)issue(key,'depth',tr('铭牌穿入桌体或脱离支座','Nameplate clips the desk or misses its mount'))
      if(a.y+h>deskTop[desk]+.032||a.y-h<.075||Math.abs(c[key].dy)>.19)
        issue(key,'desktop',tr('铭牌穿过台面或离开固定区域','Nameplate clips the desktop or leaves the mounting area'))
      for(const [j,part] of (d.model?.desk||[]).entries()){
        const [x,y,z]=badgeAnchor(chief),r=partBounds({...part,at:[0,0,0]})
        const [dx,dy,dz]=part.at
        const near=Math.abs(a.x-x-dx)<w+r[0]&&Math.abs(a.y-y-dy)<h+r[1]
        if(near&&Math.abs(a.z-z-dz)<.115+r[2])issue(key,'model.desk['+j+']',tr('桌饰与铭牌实体相交','Desk ornament intersects the nameplate'))
        else if(Math.abs(a.x-x-dx)<w+r[0]&&Math.abs((a.y-y-dy)*cos-(a.z-z-dz)/2)<h*cos+r[1]*cos+r[2]/2)
          issue(key,'model.desk['+j+']',tr('桌饰投影遮住铭牌','Desk ornament covers the nameplate'))
      }
    }
    const x=flat?a.x:a.x*Math.cos(p.angle)+a.z*Math.sin(p.angle)
    const z=a.z*Math.cos(p.angle)-a.x*Math.sin(p.angle)
    const y=flat?a.y:z*.5-a.y*cos
    const box=rect(key+':'+(i+1),width/2+p.x*b.unit+x*u,
      (grid.stageY+p.z/2)*b.unit+y*u,2*w*u,2*h*u)
    for(const item of boxes){
      const wall={...item,left:item.left+width/2,right:item.right+width/2}
      if(overlap(box,wall))issue(box.name,item.name,tr('桌牌投影与墙面部件重叠','Nameplate overlaps a wall fixture'))
    }
    for(const prev of projected)if(overlap(box,prev))issue(box.name,prev.name,tr('相邻桌牌投影相交','Adjacent nameplates overlap'))
    if(box.left<0||box.right>width||box.bottom>height||box.top<0)issue(box.name,'viewport',tr('桌牌被画面裁切','Nameplate cut off'))
    projected.push(box)
  }
  for(const side of [-1,1]){
    const slot=side<0?'left':'right'
    for(const [i,part] of (d.model?.[slot]||[]).entries()){
      const r=partBounds({...part,at:[0,0,0]})
      const [dx,dy,dz]=part.at
      const obj=rect('model.'+slot+'['+i+']',(side*sideAnchor(b,side)+dx)*b.unit,
        (b.base-(2.32+dy)*cos+(1.05+dz)/2)*b.unit,r[0]*2*b.unit,(2*r[1]*cos+r[2])*b.unit)
      for(const box of boxes)if(overlap(obj,box))issue(obj.name,box.name,tr('墙饰投影遮住牌面','Wall ornament covers the sign'))
      if(1.05+dz-r[2]<-.16)issue(obj.name,'wall',tr('墙饰穿过墙体','Wall ornament clips the wall'))
    }
  }
  return {board:b,posts,boxes,projected,issues}
}
export const screens=[[304,510],[357,591],[390,844],[449,628],[450,630],[460,690],[619,540],
  [620,510],[799,610],[800,560],[927,657],[1289,665],[1920,940],[2560,1200]]
export function inspectLayout(d,width,height,n,labels){
  const grid=framing(n,width,height)
  return placement(d,grid,width,height,labels)
}
export function diagnostic(e){
  const path=e.part.startsWith('model.')?e.part:'fixtures.'+e.part
  return path+' / '+e.other+' · '+e.why+tr('（',' (')+e.width+'×'+e.height+tr('，',', ')+e.seats+tr(' 席）',' desks)')
}
const verified=new Map()
export function auditFixtures(d){
  const key=JSON.stringify([d.room,d.cast,d.desk,d.fixtures,d.model?.desk,d.model?.left,d.model?.right])
  if(verified.has(key))return verified.get(key)
  for(const [w,h] of screens)for(let n=1;n<=15;n++){
    const {issues}=inspectLayout(d,w,h,n)
    if(issues.length){
      const err=Error(diagnostic(issues[0]))
      err.issues=issues
      throw err
    }
  }
  if(verified.size>=48)verified.delete(verified.keys().next().value)
  const result=Object.freeze({viewports:screens.length,layouts:screens.length*15})
  verified.set(key,result)
  return result
}
