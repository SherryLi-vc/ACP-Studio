import {handTarget} from './motion.js'
import {T,PI,group,box,ball,cyl,ring,tube,bake,leaf,cream,black,gold} from './art.js'
import {loft,panel,portrait,blazer,oxford} from './human.js'

export function kindFor(mode,i){
  if(mode==='court')return 'ink'
  return mode
}
// All dimensions in scene units. Standing hip, seated hip, shoulder relative to
// pelvis, shoulder half span, head pivot, desk, carry, stride, exchange, palm.
function body(hip,sit,rise,span,neck,desk,carry,stride,meet,palm,leg,arm){
  return {hip,sit,rise,span,neck,desk,carry,stride,meet,palm,leg,arm}
}
export const forms={
  studio:body(1.79,1.003,.967,.406,1.461,1.449,1.826,1.146,2.161,.085,.805,.604),
  anime:body(1.796,.946,.802,.363,1.327,1.346,1.687,1.117,1.98,.102,.808,.587),
  meadow:body(1.382,.862,.797,.377,1.373,1.257,1.629,.957,1.91,.121,.605,.561),
  ink:body(1.197,.84,.729,.306,1.323,1.158,1.576,.896,1.843,.104,.512,.53),
  toy:body(.826,.747,.613,.49,1.444,1.099,1.498,.733,1.721,.187,.322,.5),
  orbit:body(1.53,.899,.87,.521,1.385,1.338,1.747,1.019,2.062,.113,.681,.615),
  pixel:body(.984,.755,.693,.48,1.337,1.127,1.513,.746,1.785,.151,.406,.489)
}
const iv=0xf8f6eb,iron=0x263345,night=0x181b33,teal=0x6cfbea,red=0xe54548
const colors=[0xffb434,0xdc4639,0x359fa3,0x5683c7,0xb86291]
const V=T.Vector3,vec=(...a)=>new V(...a),up=vec(0,1,0),mix=T.MathUtils.lerp
const smooth=x=>T.MathUtils.smoothstep(x,0,1)
const pulse=(k,start,end,ramp)=>smooth(Math.min(k-start,end-k)/ramp)
const sides=[-1,1]
function costume(kind,torso,head,m,coat,skin,i){
  let eyes=[],cloth
  const c=coat,h=head,g=torso
  const eye=(x,y,z,w,d,color)=>{
    const e=group(h,x,y,z)
    if(kind==='pixel')box(e,color,0,0,0,w,d,.051)
    else ball(e,color,0,0,0,w,d,.033)
    eyes.push(e);return e
  }
  if(kind==='studio'){
    const jacket=group(g);jacket.scale.y=1.055
    blazer(jacket,c,skin,m.trim,m.chief)
    eyes=portrait(h,m,skin)
  }else if(kind==='pixel'){
    // Copper-button work apron and a knitted voxel cap.
    box(g,c,0,.34,0,.87,.82,.588)
    box(g,iron,0,.194,.308,.721,.518,.076)
    for(const s of sides){
      box(g,iron,s*.281,.597,.317,.145,.381,.08)
      box(g,gold,s*.281,.456,.373,.091,.091,.044)
      box(h,skin,s*.66,-.06,0,.18,.285,.31)
      eye(s*.269,-.045,.519,.119,.216,night)
      box(h,0xd87554,s*.423,-.212,.515,.165,.091,.041)
    }
    box(h,skin,0,0,0,1.24,1.042,1.015)
    box(h,0x68352b,0,-.344,.518,.221,.066,.045)
    box(h,0x5d372a,0,.313,.016,1.344,.303,1.098)
    for(let i=0;i<3;i++)box(h,c,0,.509+i*.135,0,1.492-i*.285,.151,1.227-i*.127)
    box(h,iv,0,.914,0,.253,.185,.244)
    box(h,iv,0,.536,.621,.23,.152,.062)
  }else if(kind==='ink'){
    const sash=[0xe46551,0xe4ac59,0xca6545][i%3]
    loft(g,c,[[-.334,.59,.267,-.045],[.187,.344,.22],[.599,.416,.2],[.742,.198,.165]],10)
    cloth=group(g,0,.644,-.16)
    for(let j=-2;j<=2;j++){
      const x=j*.118
      panel(cloth,j%2?0x29314b:0x39375a,[[x-.14,0,0],[x+.14,0,0],[x*2.51,-1.15+.1*Math.abs(j),-.236]])
    }
    for(const [a,b,d] of [[.04,.2,1.26],[-.074,.118,1.013]]){
      panel(cloth,sash,[[0,a,.067],[0,b,.067],[.61,b-.069,0],[d,b-.299,-.194],[.61,a-.101,0]])
    }
    ball(g,sash,0,.671,0,.437,.105,.281)
    if(i%3===1){
      ball(h,c,0,.055,0,.617,.569,.324)
      for(let j=0;j<3;j++)ball(h,sash,-.31+.12*j,.472+j*.068,.107,.084,.185,.05).rotation.z=.517
    }else if(i%3===2){
      ball(h,c,0,.024,0,.577,.551,.319)
      cyl(h,c,0,.471,.015,.175,.394,.679,8)
      ring(h,gold,0,.257,.055,.508,.036).rotation.x=PI/2
    }else loft(h,c,[[-.491,.269,.19],[-.35,.55,.283],[.01,.638,.324],[.43,.475,.221,0,-.09],[.73,.221,.149,0,-.314],[.946,.018,.013,.04,-.671]],24)
    ball(h,0x0c1626,0,-.043,.216,.481,.369,.14)
    for(const s of sides){
      eye(s*.179,-.049,.35,.047,.113,0xc0ffff)
      tube(h,0x84b7b9,[[s*.437,-.207,.291],[s*.476,.061,.292],[s*.321,.248,.304],[.005,.367,.241]],.012)
      tube(g,0x8ca5ae,[[0,.648,.239],[s*.213,.413,.196],[s*.456,-.215,.106]],.016)
    }
    ring(g,gold,0,.618,.247,.085,.019)
    ball(g,teal,0,.618,.247,.051)
  }else if(kind==='meadow'){
    const auburn=[0xa25729,0x854334,0xd39646][m.seed%3]
    loft(g,c,[[-.222,.483,.337],[.164,.343,.284],[.644,.412,.306],[.846,.299,.223]])
    loft(g,0x824927,[[.131,.384,.31],[.265,.362,.313]])
    box(g,gold,0,.199,.316,.18,.122,.031,.014)
    tube(g,0x985832,[[-.367,.832,.138],[-.207,.689,.283],[.216,.302,.249],[.323,.176,.167]],.056)
    box(g,0xab6132,.316,.131,.213,.241,.221,.153,.045)
    cloth=group(g,0,.81,-.177)
    loft(cloth,0xe3a345,[[-.89,.603,.12,-.285],[-.45,.488,.16,-.18],[.03,.346,.166]])
    ball(g,0xf3bd52,0,.822,0,.48,.151,.363)
    ball(h,skin,0,-.042,0,.479,.49,.417,24)
    ball(h,auburn,0,.223,-.126,.533,.439,.482)
    for(const s of sides){
      ball(h,skin,s*.522,0,-.051,.246,.085,.091).rotation.z=s*.453
      eye(s*.189,-.068,.381,.046,.083,iron)
      ball(h,auburn,s*.415,.056,.149,.118,.339,.211).rotation.z=s*.247
      ball(h,0xef9171,s*.283,-.163,.301,.086,.032,.025)
    }
    tube(h,0x8a4937,[[-.074,-.249,.377],[0,-.27,.383],[.074,-.249,.377]],.012)
    for(let k=-2;k<=2;k++)ball(h,auburn,k*.154,.296,.291-.03*k*k,.119,.239,.12).rotation.z=-.6
    cyl(h,c,0,.384,0,.638,.056,.697)
    loft(h,c,[[.401,.45,.45],[.654,.351,.356],[.962,.134,.127,-.014,.098],[1.071,.011,.009,.008,.34]],14)
    cyl(h,gold,0,.532,0,.415,.088,.447)
    box(h,iv,0,.572,.424,.144,.144,.046).rotation.z=.7854
  }else if(kind==='anime'){
    // Long-legged graphic uniform, raised collar, asymmetric angular fringe.
    const hair=[0x25233a,0x933453,0x474176,0x257471,0x50344c][m.seed%5]
    loft(g,skin,[[.768,.123,.116],[1.136,.111,.113]])
    loft(g,c,[[-.136,.35,.238],[.338,.258,.186],[.69,.346,.249],[.804,.377,.196],[.911,.178,.135]])
    panel(g,iv,[[-.171,.887,.14],[.181,.887,.14],[.12,.694,.258],[0,.298,.213],[-.147,.69,.251]])
    for(const s of sides){
      panel(g,red,[[s*.185,.939,.134],[s*.292,.781,.163],[s*.187,.709,.23],[0,.329,.218]])
      box(g,gold,s*.148,.209,.191,.029,.031,.019)
    }
    panel(g,red,[[-.054,.834,.226],[.044,.834,.226],[.071,.513,.278],[0,.416,.248],[-.044,.526,.251]])
    cloth=group(g,-.148,.879,-.107)
    panel(cloth,red,[[0,0,0],[-.134,-.24,-.107],[-.854,-.366,-.296]])
    loft(h,skin,[[-.275,.043,.051,.152],[-.215,.16,.161,.072],[-.111,.24,.229,.034],[.058,.271,.252],[.215,.229,.225],[.26,.14,.16]],24)
    ball(h,hair,0,.11,-.082,.315,.283,.301)
    for(const s of sides){
      const e=eye(s*.107,-.047,.248,.059,.061,iv)
      e.rotation.y=s*.346
      ball(e,0x553962,0,.004,.029,.032,.051,.016)
      ball(e,iv,-.012,.022,.044,.009)
      tube(e,night,[[-.071,.044,.014],[0,.061,.021],[.069,.043,.014]],.009)
      ball(h,skin,s*.259,-.064,-.006,.058,.081,.051)
      loft(h,hair,[[-.228,.006,.006,.137,s*.253],[.096,.088,.1,.095,s*.237],[.26,.061,.08,0,s*.177]],7)
    }
    for(let j=-2;j<=2;j++){
      const x=j*.087
      loft(h,hair,[[.038+(j%2)*.058,.002,.004,.277-x*x,x-.1],[.19,.091,.066,.208-x*x,x],[.338,.082,.081,.06,x*.762],[.405,.01,.021,-.071,x*.71+.083]],6)
    }
    tube(h,0x9c5855,[[-.048,-.156,.24],[0,-.166,.245],[.045,-.157,.239]],.006)
  }else if(kind==='toy'){
    // Three pressed shells, open grips and pin joints. No decals from a kit.
    box(g,0x263f65,0,.045,0,.91,.244,.535,.038)
    box(g,c,0,.434,0,.968,.709,.56,.065)
    box(g,iv,0,.605,.284,.287,.361,.019,.008).rotation.z=.784
    if(m.chief){
      box(g,0x963131,0,.451,.315,.088,.47,.036,.017)
      for(const s of sides)box(g,0x233b54,.233*s,.476,.291,.255,.606,.036,.018).rotation.z=-s*.21
    }else{
      for(const s of sides)box(g,0x234e73,.279*s,.529,.306,.097,.544,.039,.016)
      box(g,0x305d7c,0,.267,.307,.73,.343,.054,.028)
      for(const s of sides)cyl(g,gold,s*.274,.39,.342,.038,.026).rotation.x=PI/2
    }
    cyl(g,skin,0,.875,0,.235,.223)
    cyl(h,skin,0,0,0,.556,.821,.556,40)
    cyl(h,skin,0,-.447,0,.555,.08,.474,40)
    cyl(h,skin,0,.448,0,.477,.08,.555,40)
    cyl(h,skin,0,.546,0,.237,.14)
    ring(h,0xe79d19,0,.624,0,.201,.032).rotation.x=PI/2
    const trim=m.chief?0x372c32:[0x974838,0x204b62,0x5b3c26,0xd75439][i%4]
    if(m.chief||i%3===1){
      cyl(h,trim,0,.427,0,.562,.234,.591,32)
      for(const s of sides)box(h,trim,s*.501,.194,-.086,.159,.423,.371,.06)
      for(let k=0;k<4;k++)box(h,trim,(k-1.5)*.206,.352,.44-Math.abs(k-1.5)*.064,.221,.213,.243,.061).rotation.z=.36
    }else if(i%3===2){
      cyl(h,c,0,.428,0,.541,.244,.591,32)
      box(h,c,0,.322,.43,.994,.093,.648,.043)
    }else{
      for(const s of sides)cyl(h,c,s*.566,.031,0,.208,.176).rotation.z=PI/2
      tube(h,trim,[[-.59,0,-.19],[-.52,.45,-.22],[0,.525,-.29],[.52,.45,-.22],[.59,0,-.19]],.055)
    }
    for(const s of sides){
      const e=eye(s*.208,.033,.514,.052,.083,night)
      ball(e,iv,-.012,.031,.029,.015)
      tube(h,night,[[s*.117,.173,.547],[s*.195,.204,.529],[s*.285,.178,.486]],.016)
      if(m.chief){const lens=ring(h,night,s*.209,.027,.549,.159,.023);lens.rotation.y=s*.36}
    }
    if(m.chief)box(h,night,0,.051,.609,.147,.033,.038,.012)
    tube(h,night,[[-.16,-.148,.54],[0,-.207,.565],[.16,-.148,.54]],.023)
  }else{
    cyl(g,iron,0,.397,0,.267,.924,.236,8)
    for(let j=0;j<4;j++)cyl(g,0x79858e,0,.088+j*.097,0,.269,.041,.283,10)
    loft(g,iv,[[.32,.263,.22],[.662,.539,.342],[.902,.469,.289],[1.011,.303,.219]],8)
    box(g,iron,0,.683,.327,.411,.207,.06,.026)
    for(let j=0;j<4;j++)box(g,teal,-.128+j*.086,.683,.36,.045,.118,.015)
    cyl(g,iron,0,1.106,0,.173,.363)
    box(h,iv,0,0,0,.963,.617,.688,.131)
    box(h,iron,0,.031,.262,.982,.338,.313,.115)
    eyes.push(box(h,teal,0,.022,.426,.601,.042,.017,.008))
    for(const s of sides){
      cyl(h,c,s*.484,0,0,.203,.13,.215,10).rotation.z=PI/2
      cyl(h,iron,s*.556,0,0,.123,.038,.123,12).rotation.z=PI/2
    }
    cyl(h,iron,-.349,.356,-.132,.022,.383)
    ball(h,teal,-.349,.559,-.132,.052)
  }
  bake(g,cloth?[cloth]:[])
  if(cloth)bake(cloth)
  if(kind!=='studio'){eyes.forEach(e=>bake(e));bake(h,eyes)}
  return {eyes,cloth}
}
// Two equal-length links, pole chosen in the bend plane. A joint is folded
// only when the target is inside its reach. The hand stays on a shared prop.
function solve(a,b,length,pole){
  const axis=b.clone().sub(a),d=axis.length()
  axis.normalize()
  const height=Math.sqrt(Math.max(0,length*length-d*d/4))
  pole.addScaledVector(axis,-axis.dot(pole)).normalize()
  return a.clone().lerp(b,.5).addScaledVector(pole,height)
}
function link(g,a,b){
  const axis=b.clone().sub(a)
  g.position.copy(a)
  g.scale.y=axis.length()
  g.quaternion.setFromUnitVectors(up,axis.normalize())
}
function joints(root,kind,r,coat,skin,s){
  const mech=kind==='orbit',pixel=kind==='pixel',round=kind==='toy',formal=kind==='studio'
  const dark=formal?0x2a323e:round?0x2d5691:kind==='meadow'?0x5a4337:night
  function bone(n){
    const g=group(root),leg=n<2,c=leg?dark:coat
    const w=([.171,.128,.117,.101][n])*(formal?1:kind==='ink'?.64:kind==='anime'?.89:1.11)
    if(pixel){
      box(g,c,0,.51,0,.31,1.23,.32)
      if(n===3)box(g,gold,0,.803,0,.327,.211,.337)
    }else if(mech){
      cyl(g,iron,0,.5,0,.085,1)
      cyl(g,iv,0,.51,0,.157,.594,.131,8)
      cyl(g,coat,0,.672,0,.162,.152,.161,8)
      for(const d of sides)cyl(g,0x9eb2bc,d*.09,.57,0,.02,.832)
      ball(g,iron,0,0,0,.156,.212,.156)
    }else if(round){
      if(leg)box(g,c,0,.51,0,.394,1.144,.449,.025)
      else{
        cyl(g,c,0,.5,0,.164,1.082,.183,12)
        cyl(g,c,0,.019,0,.182,.366).rotation.z=PI/2
        if(n===3)cyl(g,iv,0,.851,0,.182,.183)
      }
    }else{
      const width=n===3&&kind==='meadow'?1.54:.845
      loft(g,c,[[-.087,.69*w,.73*w],[.056,w,1.08*w],[.323,1.01*w,1.074*w],[.788,.873*w,.926*w],[.979,width*w,width*w],[1.057,.65*w,.682*w]])
      if(leg&&formal)tube(g,0x3b4350,[[0,.081,w*1.064],[0,.38,w*1.052],[0,.822,.926*w]],.005)
      if(n===3||n===1&&kind==='meadow')cyl(g,formal?iv:gold,0,.925,0,w*(width+.103),.105,w*(width+.08))
      if(n===1&&kind==='meadow')cyl(g,0x754432,0,.727,0,.151,.496,.127)
    }
    bake(g)
    return g
  }
  const links=[0,1,2,3].map(bone)
  const wrist=group(root)
  const radius=formal?.066:r.palm*.652
  cyl(wrist,mech?iron:round?skin:kind==='ink'?0x92bcb7:skin,0,.486,0,radius,1.16,radius,pixel?4:10)
  bake(wrist);links.push(wrist)
  const shoe=group(root),hand=group(root),digits=[]
  if(formal)oxford(shoe)
  else if(round){
    box(shoe,dark,0,.125,.062,.403,.24,.571,.021)
    box(shoe,0x223857,0,.038,.062,.405,.073,.572,.013)
  }else{
    const w=mech?.37:pixel?.343:kind==='ink'?.165:.247
    box(shoe,mech?iv:kind==='meadow'?0x673225:dark,0,.126,.077,w,.225,.469,pixel?0:.066)
    box(shoe,mech?teal:pixel?gold:iron,0,.025,.081,w+.01,.051,.478,pixel?0:.015)
    if(kind==='anime')box(shoe,red,0,.11,.239,w+.018,.084,.079,.016)
  }
  bake(shoe)
  const w=r.palm
  if(round){
    const points=Array.from({length:12},(_,i)=>{
      const a=.72+i*(2*PI-1.44)/11
      return [s*.132*Math.cos(a),.132*Math.sin(a),0]
    })
    tube(hand,skin,points,.064,24)
    for(const tip of [points[0],points.at(-1)])ball(hand,skin,...tip,.064)
  }else if(pixel)box(hand,skin,0,0,0,.267,.245,.267)
  else if(mech){
    box(hand,iron,0,0,0,.213,.169,.144,.036)
    for(const t of sides)box(hand,iv,t*.08,0,.082,.048,.128,.173,.019)
  }else{
    const tint=round?iv:kind==='ink'?0x92bcb7:skin
    ball(hand,tint,0,0,0,w,w*(formal?.647:.806),w*1.094)
    ball(hand,tint,-s*w*.853,.008,.048,w*.418,w*.405,w*.622)
    if(formal||kind==='anime')for(let j=0;j<4;j++){
      const f=group(hand,(j-1.5)*.034,0,.041)
      const len=[.104,.133,.121,.095][j]
      ball(f,tint,0,0,len*.45,.019,.021,len*.572,10)
      ball(f,tint,0,-.013,len,.017,.027,.023,10)
      bake(f);digits.push(f)
    }
  }
  bake(hand,digits)
  return {shoe,hand,digits,links}
}
export function articulated(root,m,i,mug,kind){
  const r=forms[kind],formal=kind==='studio',mech=kind==='orbit',pixel=kind==='pixel'
  const spring=kind==='toy',anime=kind==='anime',ink=kind==='ink',meadow=kind==='meadow'
  const coat=m.color||m.styleIndex!=null?m.shirt:formal?[0x293646,0x875f50,0x385956,0x62505c][i%4]:
    anime?[0x202338,0x46385e,0x265468][i%3]:ink?[0x284358,0x724758,0x415957,0x384465][i%4]:meadow?[0x49355a,0x7c3931,0x204e52][i%3]:colors[i%5]
  const skin=spring?0xffc433:[0xe7b397,0xbb7d5a,0xe9ba92,0x975d46,0xf4c4a2][m.seed%5]
  const torso=group(root),head=new T.Group()
  const {eyes,cloth}=costume(kind,torso,head,m,coat,skin,i)
  torso.add(head)
  if(formal)head.position.z=.052
  const limbs=sides.map(s=>joints(root,kind,r,coat,skin,s))
  const report=group(root)
  box(report,iv,0,0,0,.889,.622,.041,.012)
  for(let n=0;n<4;n++)box(report,n?0x9a9fa8:coat,0,.171-n*.103,.026,.618,.034,.01)
  bake(report)
  let waved=-10,last=-1,typing=0,read=0
  function animate(time,state,focus,reduced,pose={}){
    const {stand=0,turn=0,pace=0,visit=false,nod=0,forward=0}=pose
    const dt=last<0||reduced?1:Math.max(0,Math.min(.12,time-last))
    last=time
    const t=reduced?0:time+i*2.413
    const q=pixel?Math.floor(t*8)/8:t
    const step=pixel?Math.round(pose.step*4/PI||0)*PI/4:pose.step||0
    const gait=Math.sin(step)*pace
    const working=state==='running'&&!visit,sign=m.pcSide
    const idle=state==='idle'&&!visit&&!reduced
    const approach=(x,target)=>x+T.MathUtils.clamp(Number(target)-x,-dt*5,dt*5)
    typing=visit?0:approach(typing,working)
    read=visit?0:approach(read,state==='handling')
    const beat=q*({studio:16,anime:19,ink:8.4,meadow:13,toy:14,orbit:22,pixel:12}[kind])
    const breath=mech||pixel?0:Math.sin(q*(ink?1.74:2.61))
    const bounce=spring?.051:formal?.026:mech?.019:.057
    const walkBob=formal||anime?-.102*gait*gait:pace*bounce*(1+Math.cos(2*step))
    const wait=idle?pulse(q%12,2,8,1.08):0
    const reach=focus&&!visit&&!working&&!reduced?pulse(time-waved,0,1.684,.423):0
    const seated=1-stand
    const hip=mix(r.sit,r.hip,stand)+walkBob
    const hover=ink?.057*breath:0
    const workingLean=typing*(spring?.187:mech?.04:formal?.117:.147)
    const rise=Math.sin(stand*PI)
    const lean=workingLean+forward*(formal?1.53:1.01)+.226*rise+read*.088-wait*(anime?.211:.097)
    torso.position.set(-gait*(mech?.06:.044),hip+hover,0)
    torso.rotation.set(lean,mech?.126*Math.sign(Math.sin(q*2.5))*typing:.046*gait,
      -gait*(spring?.133:.046)+wait*(anime?.093:0))
    const squash=spring?.003*(Math.sin(beat)*typing+Math.cos(2*step)*pace):0
    torso.scale.set(1-squash*.47,1+squash,1-squash*.47)
    head.position.y=r.neck+breath*(spring?.035:.009)+(pose.attend||0)*(spring?.193:.028)
    const glance=mech?Math.round(Math.sin(q*1.91)):anime?Math.tanh(Math.sin(q*2)*4):Math.sin(q*2)
    head.rotation.set((pixel?0:-.067)+nod*(anime?.341:.178)+typing*(formal?.233:.172)+read*.251+breath*.022+
      (mech?.044*Math.round(Math.sin(beat)):.019*Math.sin(beat))*typing-wait*.096,
      turn+typing*sign*(.396+.093*glance)+(idle?.154*glance:0)+wait*(mech?.512:.342)*sign,
      wait*(spring?.258:.094)+gait*.033+typing*(anime?.054:.011)*Math.sin(beat))
    if(cloth){
      cloth.rotation.x=(ink?.191:.106)*Math.sin(q*3.48)+pace*.389
      cloth.rotation.z=(meadow?.17:.089)*Math.cos(q*2.78)+gait*.216
    }
    const blink=mech?.233*Math.sin(beat/4):Math.pow(Math.max(0,Math.cos(q*1.73+.9)),86)
    for(const eye of eyes)eye.scale.y=reduced?1:1-.944*blink
    torso.updateMatrix()
    const local=(x,y,z)=>vec(x,y,z).applyMatrix4(torso.matrix)
    mug.position.set(-sign*1.031,r.desk,1.355)
    mug.rotation.set(0,sign===1?PI:0,0)
    mug.scale.setScalar(formal?.719:pixel?.829:1)
    if(mug.userData.shadow){
      mug.userData.shadow.position.y=r.desk+.006
      mug.userData.shadow.material.opacity=.26
    }
    report.visible=read>.01
    report.position.set(0,r.carry+.019*breath,spring?1.022:.861)
    report.rotation.x=-.23
    report.scale.setScalar(smooth(read*3))
    for(let j=0;j<2;j++){
      const {hand,shoe,digits,links}=limbs[j],s=sides[j]
      const swing=Math.max(0,s*Math.cos(step))*pace
      const foot=Math.sin(step)*s
      const progress=swing>0?foot/2:Math.asin(foot)/PI
      const ankleZ=seated*(r.leg*.91+.067*s)+progress*r.stride*pace
      const floor=.009+swing*(mech?.238:spring?.215:.143)+hover
      const x=s*(formal?.177:anime?.142:.213)
      shoe.position.set(x,floor,ankleZ)
      shoe.rotation.x=-swing*(mech?.036:.213)
      const hipJoint=local(x,0,0),ankle=vec(x,floor+.182,ankleZ)
      const knee=solve(hipJoint,ankle,r.leg,vec(.061*s,0,1))
      link(links[0],hipJoint,knee);link(links[1],knee,ankle)
      const press=mech?Math.round((1+Math.sin(beat+j*PI))/2):.5+.5*Math.sin(beat+j*PI)
      const tip=digits.length?.073:spring?.192:r.palm*.821
      const key=vec(s*(.216+.112*Math.sin(q*4.58+j)),r.desk+.082+tip+(1-press)*(formal?.043:spring?.129:.115),
        (formal?.818:.917)+.086*Math.sin(q*5.13+j))
      const target=vec(s*.389,r.desk+tip+.039,.592)
      target.lerp(key,typing)
      const swingArm=s*gait*(mech?.209:spring?.496:.395)
      const rest=formal?-.219:anime?(s===1?-.286:-.042):ink?-.211:spring?.025:mech?.049:-.109
      const reachZ=anime&&s===-1?.309:meadow?.273:mech?.347:.098
      target.lerp(vec(s*(r.span+(spring?.241:mech?.172:.081)),hip+rest+Math.abs(swingArm)*.17,reachZ-swingArm),stand)
      target.lerp(vec(s*(r.span+.184),r.desk+.069,.436),wait)
      if(s===1)target.lerp(vec(.743+.195*Math.sin(q*11.76),r.sit+r.neck-.091,.382),reach)
      if(read)target.lerp(vec(s*.462,r.carry-.053,.901),read)
      if(pose.gesture?.side===s)target.lerp(vec(s*.532,hip+.741+.077*Math.sin(q*5),.694),pose.gesture.amount)
      if(!read)handTarget(target,pose,s,r.desk)
      const grip=pose.grips?.[s],hold=grip?.weight||0
      if(grip)target.lerp(grip.point,hold)
      const shoulder=local(s*r.span,r.rise,.036+hold*(formal?.112:.036))
      const elbow=solve(shoulder,target,r.arm,vec(s*(mech?1.32:.412),-1,-.41))
      link(links[2],shoulder,elbow)
      // Stop the cuff at the wrist, leaving the palm and fingers visible.
      const inset=mech?.062:pixel?.149:formal?.118:anime?.127:meadow?.167:.122
      const wrist=target.clone().lerp(elbow,Math.min(.36,inset/Math.max(.001,elbow.distanceTo(target))))
      link(links[3],elbow,wrist);link(links[4],wrist,target)
      hand.position.copy(target)
      hand.rotation.set(mix(.088+stand*1.316,.395,hold),s*mix(-.109,-1.94,hold),s*hold*1.226)
      digits.forEach((f,k)=>f.rotation.x=hold*.811+typing*(.063+.289*Math.sin(beat+j*PI+k*1.77)))
    }
  }
  return {head,torso,hands:limbs.map(e=>e.hand),legs:limbs,report,animate,wave(t){waved=t}}
}
