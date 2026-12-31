import {t as tr} from './i18n.js'
// All titles are local display aliases. Real member IDs, permissions, events and
// the project's lead stay untouched. Multiple officials can have the same remit.
import {ellipse,curve,stroke} from './illustrator.js'
import {illustration,panorama,tintWindow,weatherMotion} from './landscape.js'
const originalNames=['中书省','门下省','尚书省','吏部','户部','礼部','兵部','刑部','工部']
const ranks=[
 [tr('中书省','Secretariat'),tr('拟订方案','Planning'),/策划|产品|研究|规划|需求|分析|research|analyst|product|plan|strategy/i,'#625576'],
 [tr('门下省','Chancery'),tr('审核把关','Review'),/审核|评审|审查|验收|复核|review|approval/i,'#346b63'],
 [tr('尚书省','State Affairs'),tr('统筹执行','Coordination'),/协调|调度|项目管理|统筹|dispatch|coordinat|manager|orchestrat/i,'#964733'],
 [tr('吏部','Personnel'),tr('人员分工','Staffing'),/人事|人力|成员|组织|recruit|staff|people/i,'#815968'],
 [tr('户部','Revenue'),tr('资源与账目','Budget'),/数据|资源|预算|财务|成本|data|budget|cost|resource/i,'#406e77'],
 [tr('礼部','Rites'),tr('设计与文书','Design and writing'),/设计|文案|文档|内容|美术|design|write|content|copy|editor|doc/i,'#b7553a'],
 [tr('兵部','War'),tr('部署与运行','Deployment'),/运维|部署|发布|基础设施|ops|deploy|release|infra|sre/i,'#495578'],
 [tr('刑部','Justice'),tr('质量与安全','Quality and safety'),/测试|质检|安全|合规|检查|test|check|security|compliance|qa\b/i,'#495d64'],
 [tr('工部','Works'),tr('建设与开发','Engineering'),/工程|开发|编程|实现|建设|build|dev|engineer|implement|code/i,'#417e78']
]
export const offices=ranks.map(([title,duty],i)=>({title,duty,level:i<3?tr('三省','Three Departments'):tr('六部','Six Ministries')}))
export function ministry(m){
  if(m.chief)return {title:tr('御座','Throne'),duty:tr('主持议事','Preside'),color:'#c28425'}
  const text=[m.role,m.zone].filter(x=>typeof x==='string')
  const rank=text.map(x=>ranks.find((_,i)=>x.includes(originalNames[i]))||ranks.find(r=>r[2].test(x))).find(Boolean)
  if(!rank)return {title:tr('参议','Advisor'),duty:tr('参与议事','Advise'),color:'#47717c'}
  return {title:rank[0],duty:rank[1],color:rank[3]}
}
const ink='#49342c',black='#29303b',gilt='#f3c877',ruby='#a73a2c'
function rect(c,x,y,w,h,color){c.fillStyle=color;c.fillRect(x,y,w,h)}
function background(c,w,h,night,t,home,v,wall,view,frame){
  const ph=home?Math.min(h*.51,w*.412):Math.min(h*.49,Math.max(Math.min(w*.408,h*.325),wall*(frame&&w<620?1.35:1.19)))
  const pal=illustration('imperial')
  rect(c,0,0,w,h,'#fbefdf')
  // Preserve the painted column widths. Move the folding screen and the
  // openings as one architectural unit, even when the camera is following a visit.
  const column=Math.min(w*.045,ph*.154)
  const left=frame?Math.min(w*.352,frame.left):w*.352
  const right=frame?Math.max(w*.648,frame.right):w*.648
  if(pal&&frame){
    const strip=(start,end,x,to)=>{
      if(to>x)c.drawImage(pal,pal.width*start,0,pal.width*(end-start),pal.height,x,0,to-x+.5,ph)
    }
    strip(0,.320,0,left-column)
    strip(.320,.352,left-column,left)
    strip(.352,.648,left,right)
    strip(.648,.680,right,right+column)
    strip(.680,1,right+column,w)
  }else if(pal)c.drawImage(pal,0,0,w,ph)
  // A single sky spans both apertures, leaving the screen, columns and roof dry.
  const sky=ph*.569
  c.save();c.translate(0,ph*.173);c.beginPath()
  if(frame){
    const a=left-column,b=w-right-column
    if(a>0)c.rect(.12*a,0,.88*a,sky)
    if(b>0)c.rect(w-b,0,.88*b,sky)
  }else for(const x of [.039,.672])c.rect(w*x,0,w*.289,sky)
  c.clip()
  const img=panorama(view)
  if(img)c.drawImage(img,0,0,w,sky)
  tintWindow(c,w,sky,v,night,'ink');weatherMotion(c,w,sky,v,t)
  for(let j=0;j<29;j++)ellipse(c,((j*.618+t*.012)%1)*w,((j*.42+t*.106)%1)*sky,2.4,1.2,'#c9614394',null,t+j)
  c.restore()
  const start=ph*.824
  for(let j=-9;j<10;j++)curve(c,'#a7845b26',1,w*(.5+j*.098),start,w*(.5+j*.182),h)
  for(let k=1;k<7;k++)curve(c,'#a7845b29',1,0,start+(h-start)*(k/7)**1.6,w,start+(h-start)*(k/7)**1.6)
  // Aisle, woven guards and clouds, always behind the seated figures.
  c.save();c.translate(w/2,start);c.scale(w/1000,(h-start)/500)
  stroke(c,'M-74 0 L74 0 122 500 -122 500Z','#bf5036ca','#a4442b')
  for(const s of [-1,1]){
    for(const d of [5,11,16])curve(c,'#ffd990b3',d===11?4:1.4,s*(74-d),0,s*(122-d),500)
    for(let j=0;j<19;j++)ellipse(c,s*(49+2.4*j),j*27+7,3.3,2.3,'#ffdb8ba6')
  }
  for(let j=0;j<5;j++){
    c.save();c.translate(0,52+103*j);c.scale(1+j*.075,1)
    stroke(c,'M-36 2 Q-20 2 -16 -7 Q-4 -23 9 -12 Q21 -9 13 0 Q40 -5 35 4 Q30 10 14 9 L-21 10 Q-11 6 -3 6 Q2 -1 -9 1 Q-27 9 -36 2Z','#ffda863c',null)
    c.restore()
  }
  c.restore()
}
function chair(c,m){
  const w=m.chief?190:157
  ellipse(c,0,27,w+3,15,'#6b351f24')
  if(m.chief){
    stroke(c,'M-88 -39 L-82 -167 Q-65 -217 0 -213 Q69 -217 83 -167 L88 -39Z','#8f3929',gilt,5)
    for(const s of [-1,1]){
      curve(c,'#ba7539',11,s*85,-15,s*86,-174)
      ellipse(c,s*86,-174,12,12,gilt,'#ad6624')
    }
  }else stroke(c,'M-51 -24 L-52 -139 Q0 -152 52 -139 L51 -24Z','#8d503f','#623c31',3)
}
function person(c,m,t,pose,state,turn){
  const {stand=0,pace=0,step=0,nod=0,visit=false}=pose
  const stride=pace*Math.sin(step),working=state==='running'&&!visit,rest=state==='idle'&&!visit
  const {color}=ministry(m),coat=m.color||color,hand=['#f3c299','#f6d3b4','#db9c73'][m.seed%3]
  const x=turn*8+stride*5,y=-144-stand*31+Math.sin(t*2.2)*2+Math.abs(stride)*4+(working?3:0)
  for(const s of [-1,1])ellipse(c,22*s+stride*s*14,-6-9*Math.max(0,s*stride),20,8,black,ink,stride*s*.23)
  c.save();c.translate(x,y)
  const hem=-y-14
  c.beginPath();c.moveTo(-40,23);c.quadraticCurveTo(-39,74,-55+stride*10,hem)
  c.quadraticCurveTo(0,hem+11,57+stride*10,hem);c.lineTo(37,20);c.quadraticCurveTo(0,-17,-40,23)
  c.fillStyle=coat;c.fill();c.strokeStyle=ink;c.lineWidth=1.7;c.stroke()
  for(let i=-3;i<4;i++)curve(c,'#4926292b',6,i*10,67,i*12,hem)
  stroke(c,'M-37 17 L-14 3 21 54 37 19 19 4 4 28 -10 3Z','#fff3d5',ink)
  stroke(c,'M-44 72 Q0 82 44 72 L44 86 Q6 94 -44 85Z',black,ink)
  for(let i=-2;i<=2;i++)ellipse(c,i*17,83-Math.abs(i),6,5,gilt)
  ellipse(c,0,48,16,16,'#efbe6a8a',gilt)
  curve(c,gilt,3,-12,47,3,56,0,32,12,47)
  c.translate(turn*7,-43+nod*11+(working?3:rest?6:0));c.rotate(.038*Math.sin(2*t)+turn*.1+(rest?-.147:0)+nod*.18+(pose.motion?.tilt||0)*Math.PI/180)
  ellipse(c,0,-3,57,52,black,ink)
  for(const s of [-1,1])ellipse(c,s*53,8,8,11,hand,ink)
  ellipse(c,0,4,52,46,hand,ink)
  ellipse(c,-11,-2,40,37,'#ffefd633')
  for(const s of [-1,1]){
    const ax=s*22+turn*7
    curve(c,'#59382f',3,ax-7,-2,ax,-6,ax+7,-3)
    if(Math.sin(t*2.52)>.968||rest&&Math.cos(t)>.1)curve(c,ink,3,ax-5,8,ax,13,ax+5,8)
    else{ellipse(c,ax,8,4.7,6.9,ink);ellipse(c,ax-1.5,6,1.5,1.9,'#fff6e4')}
    ellipse(c,s*33,21,10,5,'#e9635378')
  }
  curve(c,ink,2,-7,25,0,31,7,25)
  if(m.chief||m.styleIndex%3===1){
    stroke(c,'M0 20 Q-7 16 -17 26 Q-10 25 0 23 Q11 25 17 26 Q10 17 0 20Z',black,null)
    stroke(c,'M-13 38 Q-4 46 12 38 Q10 61 1 67 Q-9 57 -13 38Z',black,ink)
  }
  if(m.chief){
    stroke(c,'M-54 -19 L-48 -56 Q0 -71 48 -56 L54 -19 Q0 -35 -54 -19Z',black,ink)
    stroke(c,'M-69 -60 L-50 -77 51 -77 70 -60 67 -53 -66 -53Z','#6c3624',gilt,3)
    for(let i=-4;i<5;i++){
      const xx=i*14
      curve(c,'#af7a31',2,xx,-53,xx+stride*4,-24)
      for(let j=0;j<4;j++)ellipse(c,xx+stride*j,-47+j*7,2.6,3,j===3?ruby:gilt)
    }
  }else{
    for(const s of [-1,1]){
      curve(c,black,10,s*44,-39,s*76,-39,s*88,-49+stride*5)
      ellipse(c,s*82,-46+stride*4,18,6.8,black,null,-s*.24)
    }
    stroke(c,'M-53 -15 Q-68 -47 -41 -49 Q-38 -78 0 -78 Q41 -78 42 -49 Q68 -46 54 -15 Q0 -34 -53 -15Z',black,ink)
    const n=1+Math.floor((m.styleIndex||0)/3)
    for(let j=0;j<n;j++)ellipse(c,(j-(n-1)/2)*13,-58,4,5,m.accent||gilt,gilt)
    if(m.styleIndex%3===2)for(const s of [-1,1])ellipse(c,22*s,8,15,13,null,ink,0,3)
    curve(c,'#57606a',2,-45,-40,0,-54,45,-40)
  }
  ellipse(c,0,-33,8,9,gilt,ink);ellipse(c,0,-33,5,6,m.chief?ruby:'#6aab94')
  c.restore()
  return {x,y,coat,hand,stride,working,stand,pace}
}
function limb(c,p,s,x,y,held,k=0){
  const sx=p.x+31*s*(1-1.8*k),sy=p.y+26
  const ex=(sx+x)/2+s*18,ey=(sy+y)/2+19
  curve(c,ink,34,sx,sy,ex,ey,x,y)
  curve(c,p.coat,31,sx,sy,ex,ey,x,y)
  curve(c,'#fff2c232',6,sx-4,sy,ex-4,ey,x-4,y)
  const angle=Math.atan2(y-ey,x-ex)
  ellipse(c,x-11*Math.cos(angle),y-11*Math.sin(angle),17,6,'#fff1d3',ink,angle+Math.PI/2)
  const palm=()=>ellipse(c,x,y,11,10,p.hand,ink)
  if(!held)palm()
  return palm
}
function desk(c,m,t,_,working){
  const {title}=ministry(m),wood=m.chief?'#873427':'#704133'
  c.save();if(m.chief)c.scale(1.09,1)
  for(const s of [-1,1]){
    rect(c,s*141-9,-47,18,76,wood);rect(c,s*141-16,22,32,8,'#4c2d26')
    rect(c,s*141-9,14,18,4,'#dfaa62')
  }
  stroke(c,'M-169 -88 L169 -88 184 -54 -184 -54Z','#b96240',ink,2)
  rect(c,-184,-55,368,14,wood);rect(c,-181,-53,362,2,gilt)
  rect(c,-146,-41,292,28,wood);rect(c,-142,-22,284,2,'#bc7541')
  for(const s of [-1,1])curve(c,'#cf9753',2,s*73,-30,s*96,-16,s*121,-42,s*133,-29)
  rect(c,-56,-50,112,43,'#482c27');rect(c,-52,-47,104,37,'#d49c4a');rect(c,-50,-45,100,33,wood)
  c.font='bold 24px "Songti SC","STSong",serif';c.fillStyle='#fff2cb';c.textAlign='center';c.fillText(title,0,-20)
  // A screen in a lacquer frame, key bed, rolled volumes and a writing brush.
  if(m.pcSide<0)c.scale(-1,1)
  rect(c,87,-72,51,5,ink);rect(c,105,-112,14,44,wood)
  stroke(c,'M77 -135 L152 -130 149 -80 76 -85Z','#344d4e',gilt,2)
  ellipse(c,113,-106,11,11,'#e4b86933',gilt)
  curve(c,gilt,2,105,-106,114,-96,113,-115,122,-106)
  for(let j=0;j<3;j++){
    rect(c,-154,-74-j*10,53,12,j===2?'#f4ce83':'#ebd1ab')
    ellipse(c,-99,-68-j*10,6,6,'#f8deb1','#8b542d')
    rect(c,-123,-74-j*10,6,12,ruby)
  }
  curve(c,ink,4,-83,-74,-77+Math.sin(t*2),-118);rect(c,-91,-91,19,21,'#31726b')
  rect(c,-52,-82,104,21,'#4b3530')
  for(let j=0;j<3;j++)for(let i=0;i<11;i++)rect(c,i*9-48,j*6-80,7,4,working&&i===Math.floor(t*14)%11?gilt:'#ffe9bc')
  c.restore()
}
function letter(c,p){
  c.save();c.translate(p.x,p.y);c.scale(p.w/100,p.h/62);c.globalAlpha=p.alpha
  rect(c,-48,-30,96,60,'#fff0c8')
  for(const s of [-1,1])rect(c,s*47-4,-36,8,72,'#a95a33')
  for(let i=-3;i<=3;i++)curve(c,'#6a5341',2,9*i,-19,9*i,5+8*Math.cos(i))
  rect(c,22,9,11,11,ruby)
  c.restore()
}
export const court={background,person,chair,limb,desk,letter}
