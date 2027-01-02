import {t as tr} from './i18n.js'
import {T,group,box,ball,tube,bake,shade,PI,cream} from './art.js'
import {liftPage} from './models.js'

const clamp=v=>Math.min(1,Math.max(0,v))
const smooth=v=>{v=clamp(v);return v*v*(3-2*v)}
const pos=(x,z)=>new T.Vector3(x,0,z)
const mix=(a,b,x)=>a+(b-a)*x
const turn=(a,b,t)=>a+Math.atan2(Math.sin(b-a),Math.cos(b-a))*t
const ramp=(t,a,b)=>smooth((t-a)/(b-a))
const local=(s,x,z)=>s.g.localToWorld(pos(x,z))

// Exit at the side of the chair. Cross a row only in an aisle beyond the desktops.
export function route(a,b,stations){
  const A=a.g.position,B=b.g.position
  const side=Math.sign(A.x-B.x)||-Math.sign(B.x)||1
  const exit=-side
  const gap=1.425*(a.g.scale.x+b.g.scale.x)/b.g.scale.x
  const goal=local(b,side*gap,-.18)
  const via=[A.clone(),local(a,exit*1.38,-.23)]
  function laneX(s,direction){
    function extent(k,sign){
      const theta=k.g.rotation.y
      const half=(k.m.chief?2.21:1.796)*Math.cos(theta)
      return k.g.position.x+sign*k.g.scale.x*(half+Math.max(0,sign*Math.sin(theta))*2.25)
    }
    const x=extent(s,direction)
    const free=stations.filter(k=>k.row===s.row&&direction*(k.g.position.x-s.g.position.x)>0)
      .map(k=>direction*(extent(k,-direction)-x))
    return x+direction*Math.min(1.38,...free.map(d=>d/2))
  }
  const startLane=laneX(a,exit),endLane=laneX(b,side)
  const edge=pos(startLane,A.z-.35)
  const rearA=A.z-3.36,rearB=B.z-3.36
  function approachFromFront(z){
    via.push(pos(endLane,z),pos(endLane,goal.z+.31))
  }
  if(a.row===b.row){
    if(stations.some(s=>s.row===a.row&&(s.g.position.x-A.x)*(s.g.position.x-B.x)<0)){
      const aisle=Math.max(A.z,B.z)+4.32
      via.push(edge,pos(edge.x,aisle))
      approachFromFront(aisle)
    }
  }else if(a.row===b.row+1){
    via.push(pos(via[1].x,rearA))
    approachFromFront(rearA)
  }else if(a.row+1===b.row){
    via.push(edge,pos(edge.x,rearB),pos(goal.x,rearB))
  }else{
    const outer=side*Math.max(...stations.map(s=>Math.abs(s.g.position.x)+3.89))
    const lane=a.row<b.row?A.z+4.32:rearA
    const approach=a.row<b.row?rearB:B.z+4.32
    via.push(edge,pos(edge.x,lane),pos(outer,lane),pos(outer,approach))
    if(a.row<b.row)via.push(pos(goal.x,approach))
    else approachFromFront(approach)
  }
  via.push(goal)
  const path=new T.CurvePath()
  let start=via[0]
  for(let i=1;i<via.length-1;i++){
    const p=via[i],q=via[i+1],len=Math.min(.53,p.distanceTo(start)*.43,p.distanceTo(q)*.43)
    if(len<.015)continue
    const left=p.clone().lerp(start,len/p.distanceTo(start)),right=p.clone().lerp(q,len/p.distanceTo(q))
    path.add(new T.LineCurve3(start,left))
    path.add(new T.QuadraticBezierCurve3(left,p,right))
    start=right
  }
  path.add(new T.LineCurve3(start,goal))
  return {path,side,exit,gap}
}

function envelope(scene){
  const mail=group(scene)
  box(mail,0xc58b4b,0,0,0,.982,.632,.094,.036)
  box(mail,cream,0,0,.047,.932,.584,.04,.018)
  tube(mail,0xc88c53,[[-.437,.263,.074],[0,-.051,.074],[.437,.263,.074]],.016)
  ball(mail,0xc75d44,0,-.051,.088,.088,.088,.032)
  const mesh=bake(mail)
  mesh.material=mesh.material.clone()
  mesh.material.transparent=true
  mail.visible=false
  return {mail,material:mesh.material}
}

function poseOf(root,x,y,z,tilt=0,angle=0){
  const p=root.localToWorld(new T.Vector3(x,y,z))
  const q=root.getWorldQuaternion(new T.Quaternion())
  q.multiply(new T.Quaternion().setFromEuler(new T.Euler(tilt,angle,0,'YXZ')))
  return {p,q}
}
function pageAt(root,u,r,kind){
  const {y,z,tilt}=liftPage(u)
  if(!r)return poseOf(root,0,y,z,tilt)
  const shifted=y+T.MathUtils.lerp(r.desk-1.053,r.carry-1.492,u)
  const kay=kind==='meadow'
  const d=kay?.198:kind==='anime'?.153:kind==='studio'?.113:0
  const target=z-(r.palm<.14?.148:.019)*u-d*(1-u)-.054*Math.sin(u*PI)
  return poseOf(root,0,shifted,target,tilt)
}
function blend(from,to,t){
  from.p.lerp(to.p,t)
  from.q.slerp(to.q,t)
  return from
}

// Solve both palms from the same rigid prop AFTER positioning the actors this frame.
// A fully closed paw never interpolates towards the next owner or a guessed desk location.
function hold(mail,station,s,weight,exchange=0){
  if(weight<=0)return
  const point=mail.localToWorld(new T.Vector3(s*(station.toy.metrics?.palm<.14?.504:.549),-.071+.217*(station.pose.forward||0)/.237,station.toy.metrics?.palm<.14?.033:.09))
  station.pose.grips[s]={weight,exchange,point:station.toy.root.worldToLocal(point)}
}

// Stop one step closer for adult rigs. The last step and the exchange
// use the same separation in the destination's local coordinate system.
function closeStep(a,b){
  if([a,b].some(s=>s.toy.kind==='meadow'))return .137
  return [a,b].some(s=>['anime','studio'].includes(s.toy.kind))?.143:0
}
import {findMotion,sampleMotion,rad} from './motion.js'
function transfer(v,mail,material,time,stay){
  const {a,b,root,side,gap}=v
  material.color.setHex([a,b].some(s=>s.toy.kind==='ink')?0xff9982:0xffffff)
  const offer=ramp(stay,.4,1.36)
  const take=ramp(stay,2.25,3.28)
  const place=ramp(stay,4.05,4.98)
  const lift=ramp(time,.95,1.81)
  const r=a.toy.metrics,k=b.toy.metrics
  const carry=pageAt(root,lift,r,a.toy.kind)
  carry.p.y+=(a.pose.lift+(a.toy.kind==='meadow'?-.075:r?r.hip-r.sit-.117:0)*a.pose.stand)*a.g.scale.x
  // Keep the lower fold above the projected monitor edge even for deep CRTs.
  const height=((r?.meet||1.76)+(k?.meet||1.76))/2
  const short=[a,b].some(s=>s.toy.kind==='meadow')
  const close=closeStep(a,b)
  const together=poseOf(b.g,side*gap*(1-close)/2,r||k?height+(short?-.018:a.toy.kind==='anime'?.325:.179):height,
    short?.328:close?.397:r||k?.178:.465,-.172)
  // Keep the flap facing the viewer as the reader turns back to their keyboard.
  const receive=pageAt(b.g,1-place,k,b.toy.kind)
  const where=stay<1.8?blend(carry,together,offer):blend(together,receive,take)
  const arc=Math.sin(offer*PI)+Math.sin(take*PI)
  where.p.y+=.025*arc
  where.p.z+=(short?.145:close?.167:.316)*arc+.02*Math.sin(PI*place)+.02*Math.sin(PI*lift)
  a.pose.forward=.237*ramp(time,.44,.91)*(1-lift*lift)
  b.pose.forward=.237*(1-(1-place)**2)*(1-ramp(stay,5.01,5.45))
  mail.position.copy(where.p)
  mail.quaternion.copy(where.q)
  // Optional choreography samples the prop BEFORE either hand is solved.
  v.extraRoll=0
  const clip=stay>0&&stay<4.05&&v.choreography
  if(clip){
    const move=sampleMotion(clip,stay/4.05*clip.keys.at(-1).t)
    if(move){
      mail.position.y+=move.pageY*Math.min(a.g.scale.x,b.g.scale.x)
      v.extraRoll=move.pageRoll*rad
      mail.rotateZ(v.extraRoll)
    }
  }
  mail.scale.setScalar(Math.min(a.g.scale.x,b.g.scale.x))
  material.opacity=ramp(time,.12,.43)*(1-ramp(stay,5.54,6.1))
  mail.visible=material.opacity>0
  if(!mail.visible)return
  // Open the free hand first. Both parties grip opposite edges from 1.36 to 1.94 s.
  hold(mail,a,side,ramp(time,.44,.91)*(1-ramp(stay,1.94,2.24)),offer)
  hold(mail,a,-side,ramp(time,.44,.91)*(1-ramp(stay,.075,.43)))
  hold(mail,b,-side,ramp(stay,.87,1.36)*(1-ramp(stay,5.01,5.45)),1-take)
  hold(mail,b,side,ramp(stay,2.83,3.28)*(1-ramp(stay,5.01,5.45)))
}

// Use eased starts and stops, and a distance-based cadence in the aisle.
function travelFraction(t){
  const a=.14
  t=clamp(t)
  return (t<a?t*t/(2*a):t>1-a?1-a-(1-t)**2/(2*a):t-a/2)/(1-a)
}

export function courier(scene,stations,notice){
  const {mail,material}=envelope(scene)
  const shadow=shade(scene,0,.028,0,2.17,1.79,.46)
  shadow.visible=false
  let trip=null
  function clear(){
    if(!trip)return
    const {a,b,root}=trip
    a.g.add(root)
    root.position.set(0,0,0)
    root.rotation.set(0,0,0)
    root.scale.setScalar(1)
    a.chair.position.set(0,0,0);a.chair.rotation.y=0
    b.toy.root.rotation.y=b.chair.rotation.y=0
    a.pose={};b.pose={}
    mail.visible=shadow.visible=false
    notice.hidden=true
    trip=null
  }
  function finish(){
    const callback=trip?.callback,contact=trip?.contact||0
    clear()
    callback?.(contact)
  }
  function start(event,portrait,callback,reduced,speed=1){
    clear()
    const a=stations.find(s=>s.m.id===event.src),b=stations.find(s=>s.m.id===event.dst)
    if(!a||!b||a===b){callback();return}
    const {path,side,exit,gap}=route(a,b,stations)
    const letter=['dispatch','handoff','report'].includes(event.type)
    const kind=event.type
    const length=path.getLength()
    const travel=Math.max(1.3,length/6.28,Math.min(6.8,length/4.12+.39))
    // Snapshot one clip for the entire physical exchange, including pause/refit.
    const choreography=letter&&!reduced?findMotion('transfer',a.m.chief):null
    const exchangeTime=choreography?choreography.keys.at(-1).t:4.05
    const read=Math.max(letter?exchangeTime+2.13:3.82,Math.min(10.5,event.text.length*.098+1.36))
    const prep=letter?2.96:1.38
    const root=a.toy.root
    scene.attach(root)
    if(event.intro&&!reduced)speed=(prep+2*travel+read+1.16)/9
    trip={contact:0,kind,speed,a,b,side,exit,gap,path,root,travel,length,read,prep,reduced,letter,mail,callback,exchangeTime,choreography,
      elapsed:0,stay:0,ratio:0,phase:tr('准备交接','Preparing'),paused:false}
  }
  function advance(dt){
    if(!trip||trip.paused)return
    const v=trip,{a,b,path,root,travel,length,prep,read,side,exit,reduced,letter}=v
    const duration=reduced?read:prep+2*travel+read+1.16
    dt*=v.speed
    v.elapsed+=dt
    v.ratio=clamp(v.elapsed/duration)
    if(v.elapsed>=duration){finish();return}
    const time=reduced?prep+travel+1.65:v.elapsed
    const actual=time-prep-travel
    const stay=!v.choreography||actual<0?actual:actual<v.exchangeTime?actual*4.05/v.exchangeTime:actual-v.exchangeTime+4.05
    const back=actual>read
    const remaining=duration-time
    const d=back?remaining-1.16:time-prep
    const t=travelFraction(d/travel)
    const greet=ramp(d,travel-.51,travel)
    const stand=a.toy.kind==='studio'?ramp(d,-1.13,-.12):ramp(d,-.92,-.39)
    const pivot=ramp(d,-.52,.08)
    const pace=ramp(d,0,.27)*(1-ramp(d,travel-.35,travel))
    const step=(back?-1:1)*PI*t*length/((a.toy.metrics?.stride||.81)*a.g.scale.x)
    const stride=Math.sin(step)*pace
    const at=path.getPoint(t)
    const look=.654/length
    const direction=path.getPoint(clamp(t+look)).sub(path.getPoint(clamp(t-look)))
    const heading=Math.atan2(direction.x,direction.z)+(back?PI:0)
    const bearing=b.g.rotation.y-side*1.03
    const desired=turn(turn(a.g.rotation.y,heading,pivot),bearing,greet)
    const delta=desired-root.rotation.y
    root.rotation.y+=reduced?delta:T.MathUtils.clamp(Math.atan2(Math.sin(delta),Math.cos(delta)),-dt*8.9,dt*8.9)
    root.position.copy(at)
    // Slide the backrest clear before turning; on return the chair rolls in after the turn.
    const push=ramp(d,-.81,-.22)
    a.chair.position.set(-exit*.31*push,0,-.893*push)
    a.chair.rotation.y=exit*.216*push
    const together=stay>=0&&!back
    const approach=ramp(d,travel-.97,travel-.05)
    if(approach)root.position.lerp(b.g.position,approach*closeStep(a,b))
    const face=letter?approach*(1-ramp(stay,2.25,3.28)):greet
    b.toy.root.rotation.y=b.chair.rotation.y=side*face*(letter?1.024:.704)
    shadow.visible=stand>0
    shadow.position.set(root.position.x,.029,root.position.z)
    shadow.material.opacity=.343*stand
    a.pose={visit:true,stand,step,pace,stride,lift:stand*.117+pace*(.035+.035*Math.cos(2*step)),
      attend:letter?Math.max(ramp(time,.16,.81)*(1-ramp(time,1.91,2.82)),.62*stand):0,turn:side*(a.toy.kind==='studio'?-.24:a.m.animal==='horse'?.246:.108)*greet,
      glance:-side*.218*(ramp(d,travel-.82,travel-.41)-greet),grips:{},
      nod:together?Math.sin(stay*5.96)*.42:0}
    b.pose=d>travel-1.57?{visit:true,grips:{},attend:approach,
      glance:side*.192*(ramp(d,travel-1.48,travel-1.05)-approach),
      turn:side*face*(b.toy.kind==='studio'?.247:letter?(b.m.animal==='horse'?-.57:-.406):.14),nod:letter?
        Math.sin(PI*ramp(stay,1.56,2.31))+(b.m.animal==='horse'?.37:.95)*ramp(stay,2.9,3.53)*(1-ramp(stay,3.92,4.3)):
        Math.sin(PI*ramp(stay,1.32,2.14))+.87*Math.sin(PI*ramp(stay,2.35,3.23))}:{}
    if(letter){
      transfer(v,mail,material,time,stay)
      if(!reduced&&mail.visible){
        const held=s=>Object.values(s.pose.grips||{}).some(g=>g.weight>.95)
        if(stay<0&&held(a))v.contact|=1
        if(together&&held(a)&&held(b))v.contact|=2
        if(stay>3.3&&held(b))v.contact|=4
      }
    }else{
      a.pose.gesture={side,amount:ramp(stay,.07,.59)*(1-ramp(stay,1.56,2.08))}
      b.pose.gesture={side:-side,amount:ramp(stay,1.69,2.25)*(1-ramp(stay,2.92,3.58))}
    }
    a.pose.cue=back?(d<0?'sit':'return'):d<0?'rise':stay<0?'walk':letter?'give':'talk'
    if(b.pose.visit)b.pose.cue=together?(letter?'receive':'listen'):null
    notice.hidden=!together
    v.stay=greet
    v.phase=reduced?(letter?tr('当面交接','Handoff'):tr('当面沟通','Discussing')):
      back?(d<0?tr('回到座位','Back at desk'):tr('返回工位','Returning')):
      d<-.96?(v.kind==='dispatch'?tr('取任务单','Picking up the brief'):v.kind==='report'?tr('整理汇报','Preparing report'):letter?tr('准备交接','Preparing'):tr('准备沟通','Preparing to talk')):
      d<0?tr('起身','Standing up'):stay<0?tr('走向工位','Walking over'):!letter?tr('当面沟通','Discussing'):
      stay<1.36?(v.kind==='dispatch'?tr('递出任务单','Assigning task'):v.kind==='report'?tr('呈交结果','Sharing results'):tr('递出文件','Passing file')):
      stay<2.25?tr('接住文件','Receiving file'):stay<4.05?(v.kind==='dispatch'?tr('查看任务','Reading brief'):v.kind==='report'?tr('听取汇报','Listening'):tr('查看文件','Reviewing file')):
      stay<5.45?tr('放到桌上','Putting file down'):tr('当面沟通','Discussing')
  }
  function target(w,h,portrait,normalZ){
    if(!trip)return
    const {b,root,stay,ratio,reduced}=trip
    const ease=reduced?1:smooth(Math.min(trip.elapsed/1.25,(1-ratio)*11))
    const x=mix(root.position.x,b.g.position.x,stay*.5)
    const z=mix(root.position.z,b.g.position.z,stay*.5)
    return {x:x*ease,z:mix(normalZ,z-3.29-stay*.62,ease),
      zoom:mix(1,Math.min(h/(portrait?11.62:7.82),w/(portrait?7.61:9.41)),ease)}
  }
  function align(camera,width,height){
    if(!trip||notice.hidden)return
    const {a,b}=trip
    const anchor=s=>s.toy.root.localToWorld(new T.Vector3(0,s.m.animal==='bunny'?4.265:3.916,0)).project(camera)
    const p=anchor(a),q=anchor(b)
    const edge=notice.offsetWidth/2+12
    const x=(1+p.x)*width/2
    const center=Math.max(edge,Math.min(width-edge,x))
    const top=Math.max(notice.offsetHeight+8,Math.round((1-Math.max(p.y,q.y))*height/2))
    notice.style.transform='translate3d('+Math.round(center)+'px,'+top+'px,0) translate(-50%,-100%)'
    notice.style.setProperty('--tip',(x-center)+'px')
  }
  function refit(){
    if(!trip)return
    const paused=trip.paused
    trip.paused=false
    advance(0)
    if(trip)trip.paused=paused
  }
  return {advance,start,clear,target,align,finish,refit,get trip(){return trip}}
}
