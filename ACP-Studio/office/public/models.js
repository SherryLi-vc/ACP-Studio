import {T,PI,tau,group,mesh,box,ball,cyl,ring,tube,bake,leaf,flower,cream,black,gold} from './art.js'

import {handTarget,rad} from './motion.js'
import {parts as build} from './skin-model.js'
import {available,performer} from './library.js'
import {articulated,kindFor,forms} from './rigs.js'

const styles={
  'cat':{fur:0xffad55,shirt:0x3db4a3,trim:0xffcb58,pc:0x5dbeb1,icon:'✦'},
  'bear':{fur:0xc88751,shirt:0x254d61,trim:0xef9540,pc:0x385769,icon:'✦'},
  'bunny':{fur:0xfff5ea,shirt:0xdb7159,trim:0xffce6b,pc:0xec906d,icon:'✓'},
  'penguin':{fur:0x293d65,shirt:0x5289ce,trim:0x9dddff,pc:0x526f96,icon:'‹/›'},
  'panda':{fur:0xe16a37,shirt:0x417765,trim:0xffbc45,pc:0xe0a239,icon:'∞'},
  'koala':{fur:0xb2abd8,shirt:0x8765b6,trim:0xffcf69,pc:0x967dbb,icon:'{ }'},
  'horse':{fur:0xe04132,shirt:0x304e71,trim:0xf4a944,pc:0xb54e42,icon:'H'},
  fox:{fur:0xe78c4d,shirt:0x2b777a,trim:0xf7c975,pc:0x478681,icon:'F'},
  dog:{fur:0xffd99a,shirt:0x995847,trim:0xffd475,pc:0xad6345,icon:'D'},
  owl:{fur:0x977265,shirt:0x465472,trim:0xd4aa68,pc:0x505574,icon:'O'},
  mouse:{fur:0x9cb9ce,shirt:0xb87382,trim:0xf0cc7b,pc:0xa95f74,icon:'M'},
  deer:{fur:0xc08d65,shirt:0x607540,trim:0xe3ae56,pc:0x71874f,icon:'V'},
  raccoon:{fur:0xa6a6a0,shirt:0xb17c36,trim:0xffce70,pc:0xa67e38,icon:'R'},
  tiger:{fur:0xffb55c,shirt:0x89404a,trim:0xf8d76c,pc:0x983f45,icon:'T'},
  lamb:{fur:0xffe8d3,shirt:0x8675a4,trim:0xffbc71,pc:0x8a7ca4,icon:'L'}
}
const colors=[0x225f58,0x376558,0x456789,0x695478,0x815342]
// Explicit configuration wins. Otherwise resolve roles locally, break ties with
// a stable identifier, and use wardrobes to distinguish repeated species.
const roles=[
  [/design|illustrat|设计|美术|界面/i,'cat'],[/check|test|review|验收|测试|审核|质检/i,'panda'],
  [/research|data|研究|分析|数据/i,'penguin'],[/copy|writ|edit|内容|文案|编辑/i,'koala'],
  [/deploy|release|ops|运维|发布|部署/i,'horse'],[/build|dev|engineer|开发|工程/i,'bunny']
]

function identity(id){
  let n=0
  for(const c of id)n=(Math.imul(n,31)+c.codePointAt(0))>>>0
  return n
}
export function roster(config){
  const sorted=[...config.agents].sort((a,b)=>Number(b.id===config.lead)-Number(a.id===config.lead))
  const zones=new Map(),kinds=Object.keys(styles),assigned=new Map(),counts=new Map()
  const use=(a,animal)=>{
    assigned.set(a.id,animal)
    counts.set(animal,(counts.get(animal)||0)+1)
  }
  // Normally assigned by the controller. Raw offline covers can supply partial casts.
  const order=[...sorted].sort((a,b)=>Number(b.id===config.lead)-Number(a.id===config.lead)||(a.id<b.id?-1:a.id>b.id?1:0))
  for(const a of order)if(Object.hasOwn(styles,a.avatar)&&!counts.has(a.avatar))use(a,a.avatar)
  const automatic=order.filter(a=>!assigned.has(a.id)).sort((a,b)=>identity(a.id)-identity(b.id))
  for(const a of automatic){
    const role=[a.name,a.role,a.zone].join(' ')
    const preferred=a.id===config.lead?'bear':roles.find(([pattern])=>pattern.test(role))?.[1]
    if(preferred&&!counts.has(preferred))use(a,preferred)
  }
  for(const a of automatic)if(!assigned.has(a.id)){
    const least=Math.min(...kinds.map(k=>counts.get(k)||0))
    const choices=kinds.filter(k=>(counts.get(k)||0)===least)
    use(a,choices[identity(a.id)%choices.length])
  }
  return sorted.map((a,i)=>{
    const animal=assigned.get(a.id),seed=identity(a.id),chief=a.id===config.lead
    const zone=a.zone||(chief?'LEAD':'TEAM')
    if(!zones.has(zone))zones.set(zone,colors[zones.size%colors.length])
    const style=styles[animal]
    const styleIndex=kinds.indexOf(animal),shirt=a.color?parseInt(a.color.slice(1),16):style.shirt
    const accent='#'+shirt.toString(16).padStart(6,'0')
    return {...style,...a,chief,seed,styleIndex,accent,variant:0,animal,shirt,zone,zoneColor:zones.get(zone),pcSide:i===0||i%2?1:-1}
  })
}
const blush=0xff907d, white=0xfff9e8, tan=0xffdaa1
function triangleEar(p,s,fur,inner){
  const g=group(p,s*.57,.50,-.06)
  g.rotation.z=-s*.38
  // Rounded triangular cat ears with a recessed contrasting centre.
  for(let i=0;i<2;i++){
    const path=new T.Shape()
    path.moveTo(-.32,0);path.quadraticCurveTo(-.15,.6,0,.6)
    path.quadraticCurveTo(.15,.6,.32,0);path.lineTo(-.32,0)
    const geo=new T.ExtrudeGeometry(path,{depth:.1,bevelThickness:.075,bevelSize:.058,bevelSegments:3,curveSegments:7})
    const ear=new T.Mesh(geo,new T.MeshPhongMaterial({color:i?inner:fur}))
    g.add(ear);ear.position.set(0,i?.07:0,i?.137:0)
    if(i)ear.scale.set(.62,.68,.54)
  }
}
function headset(h,c,base=0x263654){
  const path=[]
  for(let i=0;i<=16;i++){
    let a=PI*i/16
    path.push([Math.cos(a)*.97,.04+.9*Math.sin(a),-.08])
  }
  tube(h,base,path,.073,26)
  for(let s of [-1,1]){
    ball(h,base,s*.913,.004,.024,.164,.35,.33)
    ball(h,c,s*1.013,.004,.02,.173,.31,.31)
    ball(h,white,s*1.14,.022,.02,.066,.169,.17)
    ball(h,c,s*1.19,.022,.02,.034,.1,.11)
  }
}
function horseFace(h,m){
  const eyes=[],ears=[],mane=0x882934
  ball(h,m.fur,0,.01,0,.874,.808,.77,32)
  ball(h,0xe84f37,0,-.183,.403,.701,.571,.496,28)
  ball(h,0xfff1cd,-.023,.287,.72,.113,.401,.089,24).rotation.x=-.328
  for(let s of [-1,1]){
    const e=group(h,s*.477,.521,-.113)
    e.rotation.z=-s*.29
    ball(e,m.fur,0,.212,0,.189,.421,.174,24)
    ball(e,0xffaca1,0,.245,.081,.115,.265,.117,20)
    ears.push(e);bake(e)
    const eye=group(h,s*.366,.051,.773)
    eye.rotation.y=.35*s
    ball(eye,black,0,0,0,.078,.117,.054,22)
    ball(eye,white,-.023,.046,.047,.024)
    eyes.push(eye);bake(eye)
    ball(h,0xff9582,s*.584,-.14,.693,.093,.052,.034).rotation.y=s*.61
    ball(h,mane,s*.382,.273,.685,.103,.027,.043).rotation.z=-s*.207
  }
  ball(h,0xffc48b,0,-.281,.822,.469,.312,.284,32)
  for(let s of [-1,1])ball(h,0x843d34,s*.172,-.223,1.086,.044,.057,.022).rotation.z=-s*.396
  tube(h,0x762f25,[[-.107,-.385,1.076],[0,-.42,1.074],[.108,-.382,1.074]],.018)
  for(let j=0;j<7;j++){
    const a=j*.412
    ball(h,mane,0,.764*Math.cos(a),-.718*Math.sin(a),.243,.249,.273)
  }
  for(let j=0;j<4;j++){
    ball(h,j%2?0x972b2b:0xb22c26,-.237+.158*j,.726+.052*Math.sin(j*2),.337,.161,.229,.286,22).rotation.z=.638
  }
  ball(h,mane,.182,.657,.485,.151,.303,.133,22).rotation.z=.915
  bake(h,[...eyes,...ears])
  return {eyes,ears}
}
function face(h,m){
  const {animal:a,fur,shirt,trim}=m
  const bear=a==='bear',peng=a==='penguin',cat=a==='cat',koala=a==='koala',panda=a==='panda',rabbit=a==='bunny'
  const eyes=[], ears=[], snout=bear?tan:white
  ball(h,fur,0,0,0,.932,.805,.789,36)
  for(let s of [-1,1]){
    if(a==='fox'){
      triangleEar(h,s,0x6a4137,cream)
      ball(h,cream,s*.52,-.28,.54,.36,.14,.135).rotation.z=.43*s
      ball(h,cream,s*.35,.26,.69,.12,.048,.05).rotation.z=.2*s
    }
    if(a==='dog'){
      ball(h,0x924f36,.835*s,.08,-.03,.282,.607,.256).rotation.z=.25*s
      if(s===-1)ball(h,0xb46942,-.389,.092,.611,.292,.34,.113).rotation.y=-.33
    }
    if(a==='owl'){
      triangleEar(h,s,fur,0xd5a56a)
      ball(h,cream,.355*s,.004,.554,.408,.427,.191).rotation.y=.35*s
      ring(h,0x6c4234,.364*s,.025,.751,.258,.025,24)
      ball(h,0x634438,s*.363,.414,.622,.332,.067,.066).rotation.z=s*.31
    }
    if(a==='mouse'||a==='tiger'||a==='raccoon'){
      const r=a==='mouse'?.451:.291
      ball(h,a==='mouse'?fur:0x51342e,s*.699,.56,-.044,r,r,.187)
      ball(h,a==='mouse'?0xffb6af:cream,s*.699,.56,.058,r*.72,r*.72,.123)
      if(a==='raccoon')ball(h,0x3e3840,s*.444,-.023,.575,.388,.22,.155).rotation.y=s*.42
      if(a==='tiger')for(const j of [-1,1])ball(h,0x5c3a25,.749*s,.13*j,.445,.208,.045,.086).rotation.y=s*.89
    }
    if(a==='deer'){
      ball(h,fur,.83*s,.37,-.035,.388,.157,.137).rotation.z=.54*s
      ball(h,0xffd3a9,.83*s,.37,.057,.23,.088,.085).rotation.z=.54*s
      tube(h,0x7a4a34,[[s*.44,.524,-.08],[s*.47,.96,-.09],[s*.64,1.19,-.06]],.076)
      tube(h,0x7a4a34,[[s*.48,.961,-.09],[s*.31,1.084,-.04]],.059)
      for(let j=0;j<2;j++)ball(h,white,s*(.187+j*.17),.49-j*.106,.604,.052)
    }
    if(a==='lamb'){
      ball(h,0xd49377,.912*s,.121,-.072,.34,.147,.135).rotation.z=-.54*s
      for(let j=0;j<6;j++){
        const t=j*.366
        ball(h,cream,Math.sin(t)*s*.834,Math.cos(t)*.707,.006,.254,.251,.285)
      }
    }
    if(cat||panda)triangleEar(h,s,panda?white:fur,panda?0x693335:0xff977f)
    if(bear||koala){
      let x=s*(bear?.69:.84), y=bear?.56:.31
      let r=bear?.319:.431
      ball(h,fur,x,y,-.066,r,r,.226,24)
      ball(h,bear?0x8b4932:0xffedeb,x,y,.079,r*.646,r*.664,.113)
    }
    if(rabbit){
      const e=group(h,s*.406,.5,-.15)
      e.rotation.z=-s*(s===1?.36:.14)
      e.rotation.x=-.25
      ball(e,fur,0,.445,0,.243,.617,.19,24)
      ball(e,0xffb3af,0,.488,.077,.154,.45,.135,20)
      ears.push(e);bake(e)
    }
    if(peng){
      ball(h,white,.293*s,-.08,.477,.484,.588,.319,27)
    }
    if(panda){
      ball(h,0x602e2a,.448*s,-.13,.581,.239,.31,.114,22).rotation.z=-s*.5
      ball(h,white,s*.401,.328,.618,.144,.09,.064).rotation.z=-s*.43
      ball(h,white,s*.618,-.255,.473,.27,.126,.091).rotation.y=s*.74
      ball(h,white,s*.632,-.351,.386,.235,.102,.114).rotation.y=s*.74
    }
    if(cat){
      for(let i=0;i<2;i++){
        ball(h,0xda6e36,s*.773,.06-i*.173,.381,.17,.046,.061).rotation.y=s*.878
        ball(h,0x88432e,s*.739,-.235-i*.097,.554,.135,.016,.014).rotation.z=s*(.1-i*.32)
      }
    }
    if(!peng&&!koala&&a!=='owl'){
      ball(h,snout,s*.104,-.201,.735,bear?.226:.204,bear?.209:.174,.107,24)
    }
    const x=(bear?.384:peng?.332:.369)*s
    const eye=group(h,x,.031,peng?.79:a==='owl'||a==='raccoon'?.765:panda?.713:.725)
    eye.rotation.y=.26*s
    ball(eye,black,0,0,0,.077,.113,.05,20)
    ball(eye,white,-.021,.046,.045,.027)
    eyes.push(eye)
    bake(eye)
    const cheeks=ball(h,panda?0xf28c67:blush,s*(bear?.577:.556),-.161,peng?.72:panda?.667:.625,.116,.061,.036)
    cheeks.rotation.y=s*.55
    if(bear){
      ring(h,0x433330,s*.384,.027,.824,.239,.029,40)
      tube(h,0x433330,[[s*.617,.059,.824],[s*.773,.106,.659],[s*.864,.104,.405]],.027)
      ball(h,gold,s*.63,.074,.807,.038)
    }
    if(rabbit){
      ball(h,black,.442*s,.077,.73,.055,.018,.014).rotation.z=.66*s
    }
  }
  if(bear){
    tube(h,0x433330,[[-.147,.048,.825],[0,.108,.844],[.147,.048,.825]],.026)
    // A neatly swept tuft and a two-leaf pin.
    for(let i=-1;i<2;i++)ball(h,0xb17042,.112*i,.72,.26,.117,.184,.098).rotation.z=-.63
    leaf(h,0,.806,.033,.334,.95,.13,0x61b153)
    leaf(h,0,.798,.045,.252,-1.08,.14,0x96c445)
  }
  if(a==='tiger'){
    for(let j=-1;j<=1;j++)ball(h,0x663823,.21*j,.536,.556,.05,j?.162:.246,.073).rotation.x=-.67
  }
  if(a==='lamb')for(let j=-1;j<=1;j++)ball(h,cream,j*.291,.584,.437,.265,.248,.261)
  if(a==='owl'){
    ball(h,gold,0,-.14,.797,.11,.174,.116)
  }else if(peng){
    ball(h,white,0,-.365,.494,.574,.307,.263)
    ball(h,0xe78c22,0,-.189,.826,.165,.084,.117)
    ball(h,gold,0,-.124,.837,.191,.084,.136)
    headset(h,0x6bb5f2)
  }else{
    if(koala){
      ball(h,0x453449,0,-.088,.756,.147,.187,.114,28)
      tube(h,black,[[-.086,-.269,.76],[0,-.31,.767],[.086,-.269,.76]],.017)
      const beret=group(h,-.14,.67,-.021)
      beret.rotation.z=.21
      ball(beret,0x72569c,0,.02,0,.64,.215,.614)
      ball(beret,0x9470c1,0,.116,0,.703,.224,.625,24)
      cyl(beret,trim,0,.35,0,.064,.118)
      flower(beret,-.291,.121,.55,.105,cream)
    }else{
      ball(h,rabbit||a==='mouse'?0xdf776a:black,0,-.121,.853,bear?.116:.083,bear?.076:.055,.058)
      for(let s of [-1,1]){
        tube(h,black,[[0,-.171,.855],[0,-.212,.854],[s*.064,-.253,.854],[s*.123,-.222,.847]],.016)
      }
    }
  }
  if(cat){
    for(let i=-1;i<2;i++){
      let b=ball(h,0xd26c35,i*.193,.56,Math.abs(i)?.502:.536,.048,i?.143:.188,.073)
      b.rotation.x=-.72;b.rotation.z=i*.14
    }
    headset(h,0x50bfa8,0x366f65)
  }
  if(rabbit)flower(h,.649,.627,.321,.223,gold)
  if(panda){
    const cap=group(h,0,.697,.008)
    cap.rotation.z=-.11
    ball(cap,shirt,0,.05,0,.608,.229,.578,24)
    ball(cap,0x345b4c,0,.014,.473,.54,.06,.349)
    ball(cap,trim,0,.294,0,.074)
    ball(cap,trim,0,.147,.51,.09,.078,.019)
  }
  bake(h,[...eyes,...ears])
  return {eyes,ears}
}
// Tailor the jacket, shirt, tie and two lapels on ONE elliptical surface.
// Each row is height, horizontal radius and three angular seam positions.
// The same endpoints form both sides of a seam, even at a bend in the lapel.
const tailoring=[
  [.684,0,0,0,0],[.72,.318,0,0,0],[.8,.454,0,0,0],
  [.88,.505,0,0,0],[.934,.526,0,0,.085],[1.01,.545,.094,.12,.286],
  [1.09,.556,.133,.215,.453],[1.235,.553,.088,.388,.739],
  [1.277,.549,.095,.438,.595],[1.313,.54,.154,.477,.803],
  [1.367,.523,.148,.543,.866],[1.417,.49,0,.56,.735],
  [1.465,.427,0,.46,.622],[1.518,.32,0,.34,.48],[1.588,0,0,0,0]
]
function jacket(body,coat){
  const points=[],normals=[],colors=[]
  const cloth=[0xa45233,white,0x3c7282,coat].map(c=>new T.Color(c))
  const counts=[3,4,5,24]
  const rows=tailoring.map(([y,r,...cuts],i)=>{
    const [a,ra]=tailoring[Math.max(0,i-1)], [b,rb]=tailoring[Math.min(i+1,tailoring.length-1)]
    const slope=(ra-rb)/(b-a)
    const ends=[0,...cuts,PI]
    return counts.map((n,k)=>Array.from({length:n+1},(_,j)=>{
      const phi=j===n?ends[k+1]:ends[k]+(ends[k+1]-ends[k])*j/n
      const x=phi===PI?0:Math.sin(phi),z=Math.cos(phi)
      return {x:r*x,y,z:.818*r*z,normal:new T.Vector3(x,slope,z/.818).normalize()}
    }))
  })
  for(const sign of [-1,1]){
    function emit(p,color){
      points.push(sign*p.x,p.y,p.z)
      normals.push(sign*p.normal.x,p.normal.y,p.normal.z)
      colors.push(color.r,color.g,color.b)
    }
    for(let i=1;i<rows.length;i++)for(let k=0;k<counts.length;k++){
      const low=rows[i-1][k],high=rows[i][k]
      const color=k===0&&i===9?new T.Color(0x904028):cloth[k]
      for(let j=0;j<counts[k];j++){
        const a=low[j],b=low[j+1],c=high[j],d=high[j+1]
        if(a.x!==b.x||a.z!==b.z){emit(a,color);emit(sign>0?b:c,color);emit(sign>0?c:b,color)}
        if(c.x!==d.x||c.z!==d.z){emit(d,color);emit(sign>0?c:b,color);emit(sign>0?b:c,color)}
      }
    }
  }
  const geometry=new T.BufferGeometry()
  for(const [key,data] of [['position',points],['normal',normals],['color',colors]])
    geometry.setAttribute(key,new T.Float32BufferAttribute(data,3))
  // The trim is part of the coat. No boxes or flat shirt panels can float away.
  const suit=mesh(body,geometry,tailorMaterial)
  suit.userData.assembled=true
  suit.name='bear-jacket'
  ball(body,gold,0,.88,.411,.036,.036,.017)
}
const tailorMaterial=new T.MeshPhongMaterial({vertexColors:true,shininess:12,specular:0x101010})
function clothes(body,m){
  const a=m.animal,coat=m.shirt
  if(a==='bear')return jacket(body,coat)
  ball(body,coat,0,1.196,0,.559,.507,.459,24)
  ball(body,coat,0,1.485,0,.57,.194,.496)
  if(a==='panda'){
    ball(body,m.trim,0,1.355,.142,.55,.331,.371)
    box(body,coat,0,1,.47,.61,.4,.1,.062)
    for(let s of [-1,1]){
      box(body,coat,s*.239,1.263,.475,.126,.428,.087,.026).rotation.z=-s*.225
      ball(body,gold,s*.205,1.17,.544,.041)
    }
  }else if(a==='cat'||a==='bunny'){
    ball(body,white,0,1.316,.32,.253,.25,.171)
    for(let s of [-1,1]){
      box(body,coat,s*.182,1.229,.459,.146,.526,.071,.026).rotation.z=-s*.591
      ball(body,a==='cat'?gold:0xab433e,s*.092,1.31,.534,.111,.084,.062).rotation.z=s*.38
    }
    for(let j=0;j<2;j++)ball(body,cream,0,1.11-j*.137,.469,.038)
  }else{
    for(let s of [-1,1]){
      ball(body,coat,s*.265,1.427,.254,.33,.154,.237).rotation.z=s*.45
      tube(body,white,[[s*.104,1.35,.46],[s*.153,1.221,.473],[s*.14,1.1,.492]],.018)
      ball(body,m.trim,s*.14,1.076,.496,.035,.054,.025)
    }
    box(body,coat,0,.946,.405,.484,.253,.141,.087)
  }
}
const clamp=x=>Math.min(1,Math.max(0,x))
const ease=x=>{x=clamp(x);return x*x*(3-2*x)}
const V=T.Vector3, up=new V(0,1,0), across=new V(1,0,0)
// Place each rounded sleeve between its joints. The paw is the end effector:
// keyboard, cup, folio and envelope supply targets in one coordinate system.
function limb(parent,m,s){
  const sleeve=ball(parent,m.shirt,0,0,0,.179,1,.179)
  const lower=ball(parent,m.shirt,0,0,0,.15,1,.15)
  const cuff=cyl(parent,m.trim,0,0,0,.151,.098,.154)
  const paw=group(parent)
  const skin=m.animal==='penguin'?white:m.animal==='horse'?0x622e32:m.fur
  ball(paw,skin,0,0,0,.147,.127,.145)
  if(m.animal!=='horse')ball(paw,skin,-s*.089,.051,.04,.071,.068,.071)
  const shoulder=new V(),elbow=new V(),axis=new V(),pole=new V(),delta=new V()
  function segment(mesh,a,b){
    delta.subVectors(b,a)
    mesh.position.lerpVectors(a,b,.5)
    mesh.scale.y=delta.length()*.5+.116
    mesh.quaternion.setFromUnitVectors(up,delta.normalize())
  }
  function follow(target,lift,atDesk,lean,body){
    if(body)shoulder.set(s*.426,1.323,.11).applyQuaternion(body.quaternion).add(body.position)
    else shoulder.set(s*.461,1.341+lift,.116+lean)
    axis.subVectors(target,shoulder)
    const distance=axis.length()
    axis.normalize()
    pole.set(s*.85,-.54,-.44)
    pole.addScaledVector(axis,-axis.dot(pole)).normalize()
    // Bend away from the torso. Soft plush sleeves extend on the last part of a reach.
    const bend=Math.sqrt(Math.max(.003,.49**2-(distance*.5)**2))
    elbow.lerpVectors(shoulder,target,.5).addScaledVector(pole,bend)
    if(atDesk&&elbow.z>.27)elbow.y=Math.max(1.228,elbow.y)
    segment(sleeve,shoulder,elbow)
    segment(lower,elbow,target)
    cuff.position.lerpVectors(elbow,target,.73)
    cuff.quaternion.copy(lower.quaternion)
    paw.position.copy(target)
    paw.rotation.x=-.19*(target.y-1.2)
  }
  return {paw,follow}
}

// A sheet pivots up off the desk, then comes closer. It clears the keys on the way down.
export function liftPage(u){
  const turn=ease(u/.76)
  return {y:1.103+.389*turn+.115*Math.sin(PI*u),
    z:1.477-.506*ease((u-.22)/.78),tilt:-PI/2+1.416*turn}
}

const mixLeg=T.MathUtils.lerp
function legSegment(mesh,top,x,bottom,z){
  mesh.position.set(0,(top+bottom)*.5,(x+z)*.5)
  mesh.rotation.x=-Math.atan2(z-x,top-bottom)
  mesh.scale.y=Math.hypot(top-bottom,z-x)*.5+.124
}

const keyMark=new T.MeshBasicMaterial({color:0xfff9dc})
function classic(root,m,i,mug){
  const taps=[-1,1].map(()=>{
    const marks=group(root)
    marks.name='typing-tap'
    marks.visible=false
    for(let j=-1;j<=1;j++){
      box(marks,keyMark,j*.104,.086-Math.abs(j)*.025,0,.029,.105,.029,.012).rotation.z=-j*.72
    }
    return marks
  })
  const body=group(root),head=group(root,0,2.216,0)
  const arms=[-1,1].map(s=>limb(root,m,s))
  const hands=arms.map(a=>a.paw)
  const skull=(m.chief&&m.parts?.leadHead)||m.parts?.head
  const torso=(m.chief&&m.parts?.leadBody)||m.parts?.body
  const horse=!skull&&m.animal==='horse',headSize=.967
  const {eyes,ears}=skull?build(head,skull,m):horse?horseFace(head,m):face(head,m)
  if(torso)build(body,torso,m,0,1.19,0)
  else{clothes(body,m);bake(body)}
  const lip=horse?[-.42,1.119]:m.animal==='penguin'?[-.199,.981]:[-.24,.891]
  const tail=group(root,-.39,.667,-.109)
  if(!skull&&['cat','panda'].includes(m.animal)){
    for(let j=0;j<9;j++){
      const b=ball(tail,j%4<2?m.fur:m.animal==='cat'?0xffda8a:0x6e3529,-j*.115,.017*j*j-.068*j,0,.156+j*.006)
      b.scale.multiplyScalar(m.animal==='cat'?.68:1)
    }
    bake(tail)
  }
  if(horse){
    tube(tail,0x82202d,[[.36,.019,-.248],[.64,.089,-.483],[1.043,-.023,-.657],[1.219,-.264,-.823]],.151)
    ball(tail,0x9c2a29,1.199,-.206,-.803,.198,.333,.201).rotation.z=.461
    bake(tail)
  }
  mug.scale.setScalar(1)
  if(mug.userData.shadow)mug.userData.shadow.position.y=1.06
  const legs=[-1,1].map(s=>{
    const leg=group(root,s*.222,0,0)
    const trouser=ball(leg,0x3b5160,0,0,0,.171,1,.171)
    const shin=ball(leg,0x354954,0,0,0,.163,1,.165)
    const shoe=group(leg)
    box(shoe,m.animal==='horse'?0x5c312b:0x3b4248,0,.154,.056,.363,.267,.511,.132)
    box(shoe,white,0,.041,.056,.366,.075,.524,.036)
    bake(shoe)
    return {shoe,trouser,shin}
  })
  const report=group(root)
  box(report,0xd2af75,0,0,0,.83,.652,.055,.026)
  box(report,white,0,0,.034,.77,.61,.024,.01)
  box(report,0x677761,0,.287,.052,.226,.081,.018,.008)
  for(let n=0;n<5;n++)box(report,n?0x90a38a:m.shirt,n===4?-.111:0,.168-n*.091,.053,n===4?.383:.592,.031,.012)
  bake(report)
  const pulse=i*.777
  const target=new V(),contact=new V(),rim=new V()
  let wave=-10,look=0,typing=0,read=0,stretch=0,sip=0,lean=0,last=0
  const clip=(x,a,b,fade=.63)=>ease(Math.min((x-a)/fade,(b-x)/fade))
  function animate(t,state,focus,reduced,pose={}){
    const {stride=0,stand=0,turn=0,nod=0,step=0,pace=0,visit=false}=pose
    const dt=Math.min(.1,Math.max(0,t-last))
    last=t
    if(reduced)t=0
    const k=t+pulse*11, breath=Math.sin(k*2.14)
    const approach=(old,next,speed=4)=>reduced?next:old+T.MathUtils.clamp(next-old,-dt*speed,dt*speed)
    const cycle=(t+i*4.94)%17.8
    const active=state==='running'&&!visit
    const hello=visit||active||reduced||pose.motion?0:clip(t-wave,0,1.63,.38)
    const idle=state==='idle'&&!visit&&!reduced&&!hello&&!pose.motion
    const free=!visit&&!reduced&&!hello
    sip=approach(sip,idle?clip(cycle,.06,3.73,1.18):0,2.6)
    read=approach(read,free&&state==='handling'&&!sip?1:0,2.35)
    stretch=approach(stretch,idle?clip(cycle,4.22,7.34,1):0,3)
    lean=approach(lean,idle?clip(cycle,8.162,16.71,1.53):0,2.68)
    typing=approach(typing,active&&!sip&&!read?1:0,4.7)
    look=approach(look,focus&&!visit?1:0)
    const beat=k*(5.3+i*.047)*PI+Math.sin(k*3.292)*1.276
    const sleep=lean*(.42+.58*clip(cycle,9.388,15.581,.781))
    const lift=pose.lift||0
    const high=pose.attend||0
    const forward=pose.forward||.17*clip(read,0,1,.21)+.171*clip(sip,0,.84,.24)
    const drinking=ease((sip-.23)/.77)
    const lifting=ease((read-.26)/.74)
    body.position.y=-.026+.013*breath+typing*.011*Math.sin(beat*2)+stretch*.039+lift
    body.rotation.x=forward*.62+typing*.108-.085*lean-.07*stretch
    body.rotation.z=-.045*stride
    body.position.x=-.043*pace*Math.cos(step)
    head.position.x=body.position.x
    head.scale.setScalar(headSize)
    head.position.y=2.226+breath*.023+hello*.055+typing*(.057+.03*Math.sin(beat))-.052*lean+.052*stretch+.06*drinking+lift+high*(horse?.205:.114)
    head.position.z=forward*.74-(horse?.146:.063)*high+typing*.17+lifting*.039-lean*.129-stretch*.091
    head.rotation.x=-.218+.035*Math.sin(k*1.45)+typing*(.333+.064*Math.sin(k*4.3))-look*.1+nod*.186+lifting*.23-.182*stretch-.137*lean+.148*drinking
    head.rotation.y=(.148*Math.sin(k*.84)+.053*Math.sin(k*1.71))*(1-typing)*(visit?.18:1)+turn+typing*m.pcSide*(.308+.105*Math.sin(k*4.26))-drinking*m.pcSide*.14-lifting*m.pcSide*.071
    head.rotation.z=.038*Math.sin(k*1.82)-hello*.104+stride*.039+lean*.133+stretch*.076*Math.sin(k*3.55)+typing*.037*Math.sin(beat)
    eyes.forEach(e=>e.scale.y=reduced?1:1-.933*Math.max(Math.pow(Math.max(0,Math.cos(k*(1.49+i*.091))),115),sleep,stretch*.94,drinking*.92))
    ears.forEach((e,n)=>e.rotation.x=-.21+.081*Math.sin(k*2.84+n)+hello*.15+typing*.08*Math.sin(beat+n))
    report.visible=read>.015
    if(report.visible){
      const page=liftPage(lifting)
      report.position.set(0,page.y+lifting*.024*breath,page.z)
      report.rotation.set(page.tilt,lifting*.087*m.pcSide,lifting*.031*Math.sin(k*2.89))
      report.scale.setScalar(ease(read/.23))
    }
    // Pivot the cup around its lip. Horse and short-muzzled faces have different contact points.
    const sign=-m.pcSide
    mug.position.set(sign*1.031,1.053,1.355)
    mug.rotation.set(-.62*drinking,(m.pcSide===1?PI:0)+sign*.79*(1-drinking),0)
    if(drinking){
      contact.set(0,...lip).multiply(head.scale)
      contact.applyQuaternion(head.quaternion).add(head.position)
      rim.set(0,.313,-.146).applyAxisAngle(across,mug.rotation.x)
      mug.position.lerp(contact.sub(rim),drinking)
      mug.position.y+=.129*Math.sin(PI*drinking)
    }
    if(mug.userData.shadow)mug.userData.shadow.material.opacity=.32*(1-drinking)
    for(let n=0;n<2;n++){
      const s=n?1:-1
      const press=Math.pow(.5+.5*Math.sin(beat+n*PI),1.42)
      const keyX=.012+s*(.23+.112*Math.sin(k*5.18+n))
      const keyZ=.924+.096*Math.sin(k*4+n)
      // Contact strokes track the depressed key, clear of the paw and its cuff.
      const tap=taps[n]
      tap.visible=active&&!pose.motion&&!reduced&&typing>.78&&press>.51
      if(tap.visible){
        tap.position.set(keyX,1.157,keyZ+.188)
        tap.scale.setScalar(typing*press)
      }
      target.set(s*.407,1.193+.008*breath+(visit?.079:0),.583)
      target.lerp(contact.set(keyX,1.245+.151*(1-press),keyZ),typing)
      target.y+=.102*Math.sin(PI*typing)
      target.lerp(contact.set(s*.543,1.176,.566),lean)
      target.lerp(contact.set(s*(1.146+.17*Math.sin(PI*stretch)),1.351+.731*stretch,.446),stretch)
      if(s===1)target.lerp(contact.set(1.123+.125*Math.sin(k*13),2.005+.119*Math.cos(k*13),.632),hello)
      if(s===sign&&sip){
        contact.set(.263,.173,0).applyQuaternion(mug.quaternion).add(mug.position)
        target.lerp(contact,ease(sip/.23))
        target.y+=.132*Math.sin(PI*ease(sip/.23))
      }
      if(read){
        contact.set(s*.478,-.06,.074).applyQuaternion(report.quaternion).add(report.position)
        target.lerp(contact,ease(read/.26))
        target.y+=.124*Math.sin(PI*ease(read/.26))
      }
      if(visit){
        target.lerp(contact.set(s*.665,1.043+lift,.256-s*stride*.368),stand)
        if(pose.gesture?.side===s){
          target.lerp(contact.set(s*.656,1.592+.145*Math.sin(k*6),.773),pose.gesture.amount)
        }
      }
      if(!read&&!(s===sign&&sip))handTarget(target,pose,s,1.053)
      if(visit){
        const grip=pose.grips?.[s]
        if(grip){
          target.lerp(grip.point,grip.weight)
          target.y+=.134*Math.sin(PI*grip.weight)
        }
      }
      arms[n].follow(target,lift,stand<.5,forward,m.animal==='bear'&&!torso?body:null)
      // During a support half-step the planted shoe stays level. Only the other sole lifts.
      const {shoe,trouser,shin}=legs[n]
      const swing=Math.max(0,s*Math.cos(step))*pace
      const foot=s*Math.sin(step)
      // Match the backward stance velocity to the distance covered by the root.
      const offset=swing>0?.405*foot:Math.asin(foot)*.81/PI
      const ankleZ=.419*(1-stand)+offset*pace
      const floor=.013+.102*(1-stand)+.176*swing
      shoe.position.set(0,floor,ankleZ)
      shoe.rotation.x=-.102*swing
      const hip=.735+lift,ankle=floor+.162
      const kneeY=mixLeg(hip-.024,(hip+ankle)*.5,stand)
      const kneeZ=mixLeg(.468,ankleZ*.48+.073+.175*swing,stand)
      legSegment(trouser,hip,0,kneeY,kneeZ)
      legSegment(shin,kneeY,kneeZ,ankle,ankleZ)
    }
    tail.rotation.x=.176*Math.sin(k*2)
    tail.rotation.z=.117*Math.sin(k*2.42)+stride*.133
    tail.position.y=.667+lift
  }
  return {head,hands,legs,report,animate,wave(t){wave=t}}
}
// Stable identity, hit target and courier parent even when changing skeleton.
export function character(base,m,i,mug){
  const root=group(base),parts=group(root)
  const hit=new T.Mesh(new T.SphereGeometry(1,12,8),new T.MeshBasicMaterial({visible:false}))
  hit.position.set(0,1.78,0);hit.scale.set(1.12,1.35,1);hit.userData.id=m.id
  root.add(hit)
  // Map character choices to the same asset and outfit even when desks are reordered.
  const lookIndex=[1,0,2,3,5,4,6,7,8,9,10,11,12,13,14][m.styleIndex]??i
  let kind,actor,source,model=m
  function dress(id,costumed=m){
    const next=kindFor(id,i),data=available(next,lookIndex)
    if(next===kind&&source===data&&model.shirt===costumed.shirt&&model.color===costumed.color&&model.parts===costumed.parts)return
    model=costumed
    actor?.dispose?.()
    source=data
    kind=next
    parts.traverse(o=>{if(o.userData.assembled)o.geometry.dispose()})
    parts.clear()
    actor=data?performer(parts,model,lookIndex,mug,kind,data):kind==='grove'?classic(parts,model,i,mug):articulated(parts,model,lookIndex,mug,kind)
  }
  dress('grove')
  return {root,hit,dress,get kind(){return kind},get metrics(){return forms[kind]},
    get head(){return actor.head},get hands(){return actor.hands},get legs(){return actor.legs},
    get report(){return actor.report},get skinned(){return !!source},get extension(){return actor.extension||1},dispose(){actor.dispose?.()},
    animate(t,state,focus,reduced,pose={}){
      if(!source&&available(kind,lookIndex))dress(kind,model)
      const move=reduced?null:pose.motion
      parts.position.y=0;parts.rotation.z=0
      actor.animate(t,state,focus,reduced,pose)
      if(!move)return
      // Every actor resets head rotation in its own solver before this offset.
      actor.head.rotateX(move.nod*rad)
      actor.head.rotateY(move.turn*rad)
      actor.head.rotateZ(move.tilt*rad)
      if(!pose.visit&&state!=='handling'){
        parts.position.y=move.hop
        parts.rotation.z=move.sway*rad
      }
    },wave(t){actor.wave(t)}}
}
