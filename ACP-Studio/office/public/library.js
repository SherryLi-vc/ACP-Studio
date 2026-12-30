// Only packaged, allowlisted assets. Animation clips, geometry and texture
// resources are shared. Bones and expressions belong to one instance only.
import {handTarget} from './motion.js'
import {T,group,box,ball,ring,cyl,tube,bake} from './art.js'
import {GLTFLoader} from './vendor/GLTFLoader.js'
import {clone} from './vendor/SkeletonUtils.js'
import {forms} from './rigs.js'
import {loft} from './human.js'
const actors={
  studio:['daniel','sophia','marcus','mei'],
  meadow:['mage','rogue','knight'],
  anime:['shino','shibu'],
}
const props=['palm','shelf','lamp','sofa','column','candles','lantern','toadstools','topiary','pennant','pot']
export const catalogue=[...Object.values(actors).flat(),...props]
const assets=new Map(),pending=new Map()
const loader=new GLTFLoader()
export async function decode(id,buf){
  if(!catalogue.includes(id))throw Error('Unknown studio asset')
  const view=new DataView(buf)
  if(view.getUint32(0,true)!==0x46546c67||view.getUint32(8,true)!==buf.byteLength)throw Error('Invalid glTF')
  const doc=JSON.parse(new TextDecoder().decode(new Uint8Array(buf,20,view.getUint32(12,true))))
  if([...doc.buffers,...(doc.images||[])].some(b=>b.uri))throw Error('External resources disabled')
  const resource=await loader.parseAsync(buf,'')
  resource.scene.traverse(o=>{
    o.userData.sharedAsset=true
    if(o.isMesh){
      o.castShadow=true;o.receiveShadow=!o.isSkinnedMesh
      if(o.isSkinnedMesh)o.frustumCulled=false
    }
  })
  assets.set(id,resource)
  return resource
}
function obtain(id){
  if(!id||assets.has(id)||typeof window==='undefined')return assets.get(id)
  if(!pending.has(id)){
    const task=fetch(new URL('./art/'+id+'.glb',import.meta.url)).then(res=>{
      if(!res.ok)throw Error('HTTP '+res.status)
      return res.arrayBuffer()
    }).then(buf=>decode(id,buf)).then(asset=>{
      window.dispatchEvent(new CustomEvent('studio-art',{detail:id}))
      return asset
    }).catch(err=>{console.warn('Model unavailable',id,err.message);return null})
    pending.set(id,task)
  }
}
export function assetId(kind,i){
  const list=actors[kind]
  return list?.[i%list.length]
}
export function available(kind,i){return obtain(assetId(kind,i))}
export function furnishing(parent,id,x,y,z,height,angle=0,wind=0){
  const slot=group(parent,x,y,z)
  slot.rotation.y=angle
  if(wind)slot.userData.sway=wind
  function place(data){
    if(!data||!slot.parent)return
    const g=data.scene.clone()
    const bounds=new T.Box3().setFromObject(g),k=height/(bounds.max.y-bounds.min.y)
    g.position.set(-.5*(bounds.min.x+bounds.max.x)*k,-bounds.min.y*k,-.5*(bounds.min.z+bounds.max.z)*k)
    g.scale.setScalar(k)
    slot.add(g)
  }
  const res=obtain(id)
  if(res)place(res)
  else pending.get(id)?.then(place)
  return slot
}
const vec=(...v)=>new T.Vector3(...v),quat=()=>new T.Quaternion()
const pos=obj=>obj.getWorldPosition(vec())
const unit=(v)=>v.clone().normalize()
const smooth=x=>T.MathUtils.smoothstep(x,0,1)
const lerp=T.MathUtils.lerp
const axes=[vec(1,0,0),vec(0,1,0),vec(0,0,1)]
const mod=(x,d)=>(x%d+d)%d

// Align two world directions, but store rotations in the bone's parent frame.
function aim(bone,from,to,amount=1){
  if(amount<=0||from.lengthSq()<1e-9||to.lengthSq()<1e-9)return
  const parent=bone.parent.getWorldQuaternion(quat())
  const delta=quat().setFromUnitVectors(unit(from),unit(to))
  const change=parent.clone().invert().multiply(delta).multiply(parent)
  bone.quaternion.slerp(change.multiply(bone.quaternion),amount)
}
function rotate(root,bone,axis,angle){
  if(!angle||!bone)return
  const q=bone.parent.getWorldQuaternion(quat()).invert().multiply(root.getWorldQuaternion(quat()))
  bone.quaternion.premultiply(quat().setFromAxisAngle(axes[axis].clone().applyQuaternion(q),angle))
}
function reach(start,mid,end,goal,pole,amount,contact=false){
  const a=pos(start),b=pos(mid),c=pos(end)
  const upper=a.distanceTo(b),lower=b.distanceTo(c),d=goal.distanceTo(a)
  if(d<.001||lower<.0001||upper<.0001)return
  const axis=unit(goal.clone().sub(a))
  const length=Math.max(Math.abs(upper-lower)+.0001,Math.min(d,upper+lower-.0001))
  const along=(upper**2-lower**2+length**2)/(2*length)
  const height=Math.sqrt(Math.max(0,upper**2-along**2))
  const bend=pole.addScaledVector(axis,-pole.dot(axis)).normalize()
  const elbow=a.clone().addScaledVector(axis,along).addScaledVector(bend,height)
  aim(start,b.sub(a),elbow.sub(a),amount)
  const joint=pos(mid)
  aim(mid,pos(end).sub(joint),goal.clone().sub(joint),amount)
  // Close any residual at a hard contact and retain a per-frame metric so
  // that the contact test cannot pass by overstretching an arm.
  if(contact&&amount>.99&&d>upper+lower){
    const f=d/(upper+lower)
    start.userData.extension=f
    mid.position.multiplyScalar(f)
    for(let o=end;o&&o!==mid;o=o.parent)o.position.multiplyScalar(f)
    const joint=pos(mid)
    aim(mid,pos(end).sub(joint),goal.clone().sub(joint),amount)
  }
}
function rigNames(kind,find){
  const rb=kind==='studio',vrm=kind==='anime',kay=kind==='meadow'
  const center=(a,b,c)=>find(rb?'mixamorig'+a:vrm?'J_Bip_C_'+b:c)
  const hips=center('Hips','Hips','hips')
  const torso=center('Spine1','Chest','chest')
  const head=center('Head','Head','head')
  const neck=center('Neck','Neck','head')
  const arms=[-1,1].map(s=>{
    const side=s>0?'L':'R',dir=s>0?'Left':'Right'
    const bone=(a,b,c)=>find(rb?'mixamorig'+dir+a:vrm?'J_Bip_'+side+'_'+b:c+side.toLowerCase())
    const upper=bone('Arm','UpperArm','upperarm'),lower=bone('ForeArm','LowerArm','lowerarm')
    const wrist=bone('Hand','Hand','hand')
    const palm=group(wrist)
    if(kay)palm.position.copy(bone('','','handslot').position).multiplyScalar(.71)
    if(rb||vrm){
      const middle=bone('HandMiddle1','Middle1')
      if(middle)palm.position.copy(middle.position).multiplyScalar(.72)
    }
    const fingers=rb?['Index','Middle','Ring','Pinky'].map(f=>bone('Hand'+f+'1')):[]
    const leg=vrm?[bone('','UpperLeg'),bone('','LowerLeg'),bone('','Foot')]:null
    return {s,upper,lower,wrist,palm,fingers,leg}
  })
  return {hips,torso,head,neck,arms}
}

// Reused skeletons get distinct wearable silhouettes. The two rig families
// have different head axes. Dimensions are measured in each bone's local space.
function accessories(head,vrm,id,i,tone){
  const style=Math.floor(i/(vrm?2:4))
  if(!style)return
  const mount=group(head)
  if(vrm)mount.rotation.y=Math.PI
  else mount.quaternion.set(-.5,-.5,-.5,.5)
  const slim=id==='sophia'||id==='mei'
  const top=vrm?.23:slim?.21:.222
  const w=vrm?.126:id==='mei'?.108:slim?.083:.09
  const ink=0x292e37,brass=0xd9ae73
  if(style===1||style===5){
    // Studio headphones.
    for(const s of [-1,1]){
      ball(mount,ink,w*s,.107,0,.026,.048,.04)
      ball(mount,tone,(w+.012)*s,.107,0,.021,.037,.032)
    }
    tube(mount,ink,[[-w,.124,0],[-.92*w,top-.038,0],[0,top+.009,0],[.92*w,top-.038,0],[w,.124,0]],.011)
  }
  if(style===2||style===6){
    const hat=group(mount,0,top-.032,0)
    hat.rotation.z=.17
    ball(hat,tone,0,.007,0,w*1.21,.057,w*1.29)
    cyl(hat,ink,0,-.019,0,w*1.065,.014)
    ball(hat,brass,-.017,.061,0,.01)
  }
  if(style===3||style===7){
    ball(mount,tone,0,top-.032,0,w*1.14,.071,w*1.27)
    ball(mount,tone,0,top-.051,w,.093,.008,.084)
    ball(mount,brass,0,top+.038,0,.008)
  }
  if(style>=4){
    for(const s of [-1,1])ring(mount,ink,.044*s,.087,.12,.037,.004)
    box(mount,ink,0,.091,.12,.022,.006,.006)
  }
  bake(mount)
}

// Direct, deterministic sampling of native clips allows a paused transfer to
// change rigs without losing its current frame. The aisle owns root motion.
export function performer(root,m,i,mug,kind,data){
  const rb=kind==='studio',vrm=kind==='anime',kay=kind==='meadow'
  const r=forms[kind],body=clone(data.scene),id=assetId(kind,i)
  const sceneRoot=group(root),actor=group(sceneRoot)
  actor.add(body)
  const scale=({daniel:1.978,marcus:1.99,sophia:2.004,mei:2,shibu:2.091,shino:2.09,
    mage:1.315,knight:1.374,rogue:1.478})[id]||1.156
  actor.scale.setScalar(scale)
  if(vrm)actor.rotation.y=Math.PI
  const find=n=>body.getObjectByName(n)
  const {hips,torso,head,neck,arms}=rigNames(kind,find)
  if(rb||vrm)accessories(head,vrm,id,i,m.shirt)
  if(kay){
    // Seat-specific academy kit follows the head bone on the shared motion clips.
    for(const key of ['Knight_Helmet','Mage_Hat'])if(find(key))find(key).visible=false
    const brim=group(head,0,id==='knight'?.828:.739,0)
    brim.rotation.x=-.091
    const house=m.color||m.styleIndex!=null?m.shirt:[0x413459,0x2c625e,0x914432,0x264d7b,0x67375d,0x316764,0x993e39][i%7]
    const gold=0xf6ba57,fold=(i%2?-1:1)
    const high=(m.chief?1.03:id==='rogue'?.751:.86)*(.86+.084*Math.floor(i/3))
    cyl(brim,house,0,0,0,.718,.055,.754,28)
    ring(brim,gold,0,-.015,0,.743,.012,32).rotation.x=Math.PI/2
    const peak=group(brim)
    peak.scale.y=high
    loft(peak,house,[[.01,.535,.522],[.149,.492,.47],[.315,.381,.37],
      [.56,.223,.232,-.014,.061*fold],[.782,.099,.113,-.034,.219*fold],[.736,.006,.006,-.045,.459*fold]],16)
    cyl(peak,gold,0,.103,0,.498,.098,.534)
    box(peak,0xffdb82,0,.121,.523,.132,.132,.028,.012).rotation.z=.7854
    ball(peak,m.trim,0,.123,.548,.043)
    if(m.chief)for(let j=-1;j<=1;j++)box(peak,0xffd778,j*.115,.417-Math.abs(j)*.086,.326,.068,.068,.042).rotation.z=.7854
    if(i%3===1)ball(peak,0xefe3b8,-.524,.238,.169,.056,.241,.067).rotation.z=.533
    bake(brim)
  }
  const face=[],owned=[]
  body.traverse(o=>{
    if(o.morphTargetDictionary)face.push(o)
    if(o.isMesh&&o.material&&(o.name==='Outfit_original'||kay&&o.name.endsWith('_Cape')||
      vrm&&/Tops|AccessoryNeck|_HAIR/.test(o.material.name))){
      o.material=o.material.clone();owned.push(o.material)
      const tone=m.color?m.shirt:m.styleIndex!=null?new T.Color(m.shirt).lerp(new T.Color(0xffffff),.35):kay?[0xcbb0ff,0x83cfca,0xf9c39e][i%3]:
        vrm?[0xffefe7,0xe3e7ff,0xffb7ab,0xb1eae6][i%4]:[0xe7eafa,0xf4e6d8,0xc1d7e3,0xf6f3ee][i%4]
      if(vrm&&/_HAIR/.test(o.material.name)){
        const hair=[0x533a39,0x3f3339,0xc0784a,0x454978,0xd48089,0x683947,0x8c5b41,0x336367][Math.floor(i/2)]
        o.material.color.setHex(hair)
      }else o.material.color.multiply(new T.Color(tone))
    }
  })
  const mixer=new T.AnimationMixer(body),clips={}
  // Restrict secondary gestures to the upper body. The trajectory or the
  // seated animation remains the single owner of the pelvis and legs.
  if(rb)for(const clip of data.animations.filter(a=>a.name==='Talk'||a.name==='Wave')){
    const tracks=clip.tracks.filter(track=>/Spine|Shoulder|Arm|Hand|Head|Neck/.test(track.name))
    const overlay=new T.AnimationClip('Upper'+clip.name,clip.duration,tracks)
    const action=mixer.clipAction(overlay)
    action.play();action.paused=true;action.weight=0
    clips[overlay.name]={a:action,d:overlay.duration}
  }
  for(const clip of data.animations){
    if(rb&&(clip.name==='Wave'||clip.name==='Talk'))continue
    const a=mixer.clipAction(clip)
    a.play();a.paused=true;a.weight=0
    clips[clip.name]={a,d:clip.duration}
  }
  const bones=[]
  body.traverse(o=>{if(o.isBone||!o.isMesh)bones.push([o,o.position.clone(),o.quaternion.clone(),o.scale.clone()])})
  function sample(name,t,w,loop=true){
    const c=clips[name];if(!c||w<=0)return
    c.a.weight=w;c.a.time=loop?mod(t,c.d):Math.min(.99999,Math.max(0,t))*c.d
  }
  function blendFace(blink,smile,speak){
    for(const o of face)for(const [name,index] of Object.entries(o.morphTargetDictionary)){
      const value=/eyeBlink|EYE_Close|Blink/.test(name)?blink:/Smile|MTH_Joy|Happy/.test(name)?smile:
        /jawOpen|MTH_A/.test(name)?speak:0
      o.morphTargetInfluences[index]=value
    }
  }
  const report=group(root)
  box(report,0xfbf9ec,0,0,0,.892,.642,.026,.012)
  for(let n=0;n<4;n++)box(report,n?0xa7b2be:0x317678,0,.19-.109*n,.019,.628,.029,.007)
  bake(report)
  let last=-1,typing=0,resting=0,wave=-10
  function animate(time,state,focus,reduced,pose={}){
    const {stand=0,turn=0,nod=0,step=0,pace=0,forward=0,visit=false}=pose
    const dt=last<0||reduced?1:Math.min(.14,Math.max(0,time-last));last=time
    const clock=reduced?1.3:time+i*1.921
    const t=clock
    const motion=step
    const sit=1-stand,walking=stand*pace
    const read=state==='handling'&&!visit
    const rest=state==='idle'&&!visit
    const greeting=focus&&!pose.motion&&!visit&&!reduced?smooth((time-wave)/.42)*smooth((2.1-time+wave)/.45):0
    typing=visit?0:typing+T.MathUtils.clamp(Number(state==='running')-typing,-dt*4,dt*4)
    resting+=T.MathUtils.clamp(Number(rest)-resting,-dt*2.4,dt*2.4)
    const w=typing*(1-greeting)
    for(const [o,p,q,s] of bones){o.position.copy(p);o.quaternion.copy(q);o.scale.copy(s)}
    for(const c of Object.values(clips))c.a.weight=0
    const up=smooth(stand/.28),end=smooth((stand-.79)/.21)
    const parked=(1-up),rising=up-end
    const walk=mod(motion/(2*Math.PI),1)
    if(rb){
      sample('Rest',t*.743,parked*resting)
      sample('Desk',t,parked*(1-resting))
      sample('Rise',stand,rising,false)
      sample('Idle',t,end*(1-pace))
      sample('Walk',walk,end*pace,false)
      sample('UpperTalk',t,(pose.gesture?.amount||0)*.57)
      sample('UpperWave',(time-wave)/2.12,greeting*.78,false)
    }else if(kay){
      sample('Sit_Chair_Idle',t,parked)
      sample('Sit_Chair_StandUp',stand,rising,false)
      sample('Idle',t,end*(1-pace));sample('Walking_A',walk,end*pace,false)
    }
    mixer.update(0)
    // Cache only sampled transforms. A new frame starts without the previous IK.
    for(const [o,p,q,s] of bones){p.copy(o.position);q.copy(o.quaternion);s.copy(o.scale)}
    sceneRoot.position.set(0,0,0)
    if(rb){
      hips.position.z=stand*(1-stand)*.087+sit*(id==='sophia'||id==='mei'?.087:0)
      hips.position.x=hipSway(hips.position.x,walking,walk)
      hips.position.y-=.012*sit
    }
    if(kay)sceneRoot.position.set(0,.008+.159*sit,.691*sit+.058*stand)
    const breathe=Math.sin(t*2.06)
    if(vrm){
      sceneRoot.position.set(.045*Math.sin(step)*pace,-.888*sit-.056*pace*Math.sin(step)**2,.046*sit)
      for(const {s,leg} of arms){
        const foot=root.localToWorld(vec(s*.158,.201+.153*pace*Math.max(0,s*Math.cos(step)),.787*sit+.459*s*Math.sin(step)*pace))
        const q=leg[2].getWorldQuaternion(quat())
        reach(...leg,foot,vec(.065*s,0,1).applyQuaternion(root.getWorldQuaternion(quat())),1)
        leg[2].quaternion.copy(leg[2].parent.getWorldQuaternion(quat()).invert().multiply(q))
      }
    }
    // Move the hips towards the edge of the seat during pick-up.
    if(rb||vrm||kay){
      const follow=forward*(kay?1.33:1.05)+(kay?.062*w:0)
      sceneRoot.position.z+=follow
    }
    const breath=breathe*.017
    const scan=lerp(.039*Math.sin(t*2.48),.314*Math.sin(t*1.17),resting)
    const workYaw=m.pcSide*(.333+.097*Math.sin(t*2.26))
    const looking=w*workYaw+scan*(1-w)+turn+(focus&&!visit?.137:0)
    const exchange=Math.max(pose.grips?.[-1]?.exchange||0,pose.grips?.[1]?.exchange||0)
    if(vrm||kay||rb)rotate(root,torso,0,exchange*(vrm?.204:kay?.176:.072)*stand)
    rotate(root,torso,0,(w*(rb?.138:.105)+forward*1.17+.119*Number(read)+breath)*sit)
    rotate(root,torso,1,.169*looking+.093*Math.sin(step)*pace)
    if(neck!==head)rotate(root,neck,1,.327*looking)
    rotate(root,head,1,(neck===head?.816:.504)*looking)
    rotate(root,head,0,exchange*(stand*.128-sit*.21)+w*(.096+.065*Math.cos(t*2.46))-(kay?.219+exchange*stand*.213:0)+.24*nod+.195*Number(read)+breath-.083*greeting)
    rotate(root,head,2,.027*Math.sin(t*1.82)+.05*nod)
    if(rb){
      for(const name of ['LeftEye','RightEye'])
        rotate(root,find('mixamorig'+name),1,.134*(w*Math.sin(t*2.26+.728)+scan)+.208*turn+(pose.glance||0))
    }
    blendFace(reduced?0:Math.pow(Math.max(0,Math.cos(t*1.49+.37)),119),greeting*.65+.172*Number(rest),visit?.16*Math.abs(Math.sin(t*8))*Math.abs(nod):0)
    mug.position.set(-m.pcSide*1.031,r.desk,1.355)
    mug.rotation.set(0,m.pcSide===1?Math.PI:0,0);mug.scale.setScalar(rb?.765:.894)
    if(mug.userData.shadow){mug.userData.shadow.position.y=r.desk+.006;mug.userData.shadow.material.opacity=.251}
    report.visible=read
    report.position.set(0,r.carry,.867);report.rotation.x=-.196
    const rotation=root.getWorldQuaternion(quat())
    for(const {s,upper,lower,wrist,palm,fingers} of arms){
      upper.userData.extension=1
      const beat=t*(rb?16.7:kay?11.723:14.971)+s*1.541+Math.sin(t*3.831+i)
      const down=.5+.5*Math.sin(beat)
      const grip=pose.grips?.[s],hold=grip?.weight||0
      const gesture=pose.gesture?.side===s?pose.gesture.amount:0
      const waveHand=s===1&&!rb?greeting:0
      let amount=vrm?1:Math.max(sit*(rb&&rest?.197:1),hold,gesture,waveHand)
      if(rb&&s===-1)amount*=1-greeting
      if(stand&&!vrm)amount=Math.max(smooth((.34-stand)/.34),hold,gesture)
      const manual=!read&&pose.motion?.[s<0?'left':'right']
      if(manual)amount=Math.max(amount,manual.w)
      if(amount<=.0001)continue
      const p=vec(s*.367,r.desk+.129,.682)
      if(vrm)p.lerp(vec(s*.387,1.45,.066-s*Math.sin(step)*pace*.482),stand)
      p.lerp(vec(s*(.21+.087*Math.sin(t*4.55+s)),r.desk+(kay?.148:.113)+down*(rb?.053:.089),.842+.074*Math.sin(t*4.33+s)),w)
      if(read)p.set(s*.468,r.carry-.014,.896)
      if(gesture)p.lerp(vec(s*.571,r.hip+r.rise-.128+.108*Math.sin(t*4.8),.732),gesture)
      if(waveHand)p.lerp(vec(.717+.142*Math.sin(t*11.26),r.sit+r.neck+.138,.419),waveHand)
      if(manual)handTarget(p,pose,s,r.desk)
      if(grip)p.lerp(grip.point,hold)
      const goal=root.localToWorld(p)
      const direction=vec(-s*.052,-.116,1)
      if(hold||read)direction.lerp(vec(-s*.148,-.105,.928),read?1:hold)
      if(grip?.exchange){
        const delta=unit(goal.clone().sub(pos(upper))).applyQuaternion(rotation.clone().invert())
        direction.lerp(delta,hold*grip.exchange*.883)
      }
      if(waveHand)direction.lerp(vec(0,1,0),waveHand)
      direction.applyQuaternion(rotation).normalize()
      const gripSize=pos(wrist).distanceTo(pos(palm))
      const target=goal.clone().addScaledVector(direction,-gripSize)
      const pole=vec(s*.49,-1,-.603+.468*(grip?.exchange||0)).applyQuaternion(rotation)
      reach(upper,lower,wrist,target,pole,amount,hold>.99||w>.91||read)
      if(gripSize>1e-5)aim(wrist,pos(palm).sub(pos(wrist)),direction,amount)
      for(let j=0;j<fingers.length;j++)if(fingers[j]){
        const flex=.084+w*(.176+.217*Math.sin(beat+j*1.459))+.23*hold
        rotate(root,fingers[j],0,flex)
      }
    }
  }
  return {head,get extension(){return Math.max(...arms.map(a=>a.upper.userData.extension||1))},hands:arms.map(a=>a.palm),legs:arms.map(a=>a.leg),report,animate,
    wave(t){wave=t},dispose(){mixer.stopAllAction();mixer.uncacheRoot(body);owned.forEach(m=>m.dispose())
      const seen=new Set();body.traverse(o=>{if(o.skeleton&&!seen.has(o.skeleton)){seen.add(o.skeleton);o.skeleton.dispose()}})}}
}
function hipSway(x,walk,u){return T.MathUtils.clamp(x,-.04,.04)*(1-walk)+.024*Math.sin(u*2*Math.PI)*walk}
