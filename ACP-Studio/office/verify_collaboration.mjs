// Synthetic records only. Tests the shipped code paths, no CLI launch or project data.
import test from 'node:test'
import assert from 'node:assert/strict'
import {convert} from './bridge.mjs'
import {visitFeed,visitSeries,attentionLine,groupHandoffs,unseen,projectOrchestrationFleetAttention,abbreviateOrchestrationText,
  hasUnseenCompletion,resolveThreadRequest} from './public/collab.js'

const now=1800000000000
const iso=new Date(now).toISOString()
const config={bindings:[
  {provider:'t3',projectId:'p',threadId:'t1',id:'alpha',tasks:{r:'我在核对新功能'}},
  {provider:'t3',projectId:'p',threadId:'t2',id:'beta',messages:{i:{text:'请再试一次。'}}},
  {provider:'orca',hostId:'host-a',runId:'run',dispatchId:'d1',id:'gamma',handle:'dispatch:d1',tasks:{k:'我在调整按钮大小'}},
  {provider:'orca',hostId:'host-a',runId:'run',dispatchId:'d2',id:'delta',handle:'dispatch:d2',
    messages:{m:{text:'按钮已调好。',ref:'UI-1'}}}
]}
const fixture=()=>{
  const threads=['t1','t2'].map(threadId=>({threadId,projectId:'p',status:'running',latestRunId:'r',
    title:'PRIVATE',waitingForInput:false,pendingBackgroundTasks:[],blockedOnThreadWait:false}))
  const workers=['d1','d2'].map(dispatchId=>({dispatchId,taskId:'k',runId:'run',workerState:'ready',dispatchStatus:'dispatched',
    projection:{dispatchId,taskId:'k',runId:'run',parent:null,outcome:'in_progress',host:{kind:'local',id:'host-a'},
      stage:{activity:'working'},liveness:{verdict:'live'},evidence:{liveStatus:'fresh',lastObservedAt:now-100},
      attention:{categories:[]}}}))
  return {version:1,t3:{at:now,list:threads,shells:[{projectId:'p',id:'t1',activeRunId:'r',activityRunStatus:'running'}],
      reads:[{thread:threads[1],items:[{itemId:'i',visibility:'local',sourceThreadId:'t2',senderThreadId:'t1',text:'PRIVATE',
        type:'user_message',createdBy:'agent',status:'completed',updatedAt:iso}]}]},
    orca:{at:now,hostId:'host-a',list:{ok:true,result:{workers}},inbox:{ok:true,result:{messages:[
      {id:'m',type:'worker_done',run_id:'run',from_handle:'dispatch:d1',to_handle:'dispatch:d2',created_at:iso,body:'PRIVATE'}
    ]}}}}
}
const t3=(fields={})=>{
  const p=fixture()
  Object.assign(p.t3.list[0],fields)
  if(fields.status&&fields.status!=='running')p.t3.shells=[]
  return convert(config,p).agents[0]
}
const orca=edit=>{
  const p=fixture(),d=p.orca.list.result.workers[0]
  edit(d.projection,d,p)
  return convert(config,p).agents[2]
}
test('multiple sources are mapped by identity without private text',()=>{
  const data=convert(config,fixture())
  assert.equal(data.agents.length,4)
  assert.deepEqual(data.agents[0].tasks,['我在核对新功能'])
  assert.deepEqual(data.agents[2].tasks,['我在调整按钮大小'])
  assert.equal(data.agents[2].at,now-100)
  assert.deepEqual(data.events.map(e=>[e.from,e.to,e.type]),[['alpha','beta','message'],['gamma','delta','report']])
  assert.ok(!JSON.stringify(data).includes('PRIVATE'))
  assert.deepEqual(data,convert(config,fixture()))
})
test('T3 Code asks for input even when its thread says running',()=>{
  assert.equal(t3({waitingForInput:true}).waitKind,'person')
  assert.equal(t3({blockedOnThreadWait:true}).waitKind,'system')
  assert.equal(resolveThreadRequest({hasPendingApprovals:true,hasPendingUserInput:true}),'approval')
})
test('T3 Code background tasks are not necessarily holding completion',()=>{
  const row=task=>t3({status:'completed',pendingBackgroundTasks:[task]}).state
  assert.equal(row({kind:'command'}),'idle')
  assert.equal(row({kind:'command',awaited:true}),'waiting')
  assert.equal(row({kind:'monitor'}),'idle')
  assert.equal(row({kind:'subagent'}),'waiting')
  assert.equal(t3({status:'waiting'}).state,'waiting')
  assert.equal(t3({status:'interrupted'}).state,'unknown')
})
test('T3 Code refuses ambiguous rows, scope mismatches and missing active IDs',()=>{
  const p=fixture()
  p.t3.shells.push({...p.t3.shells[0]})
  assert.equal(convert(config,p).agents[0].state,'unknown')
  p.t3.shells=[]
  assert.deepEqual(convert(config,p).agents[0].tasks,[])
  p.t3.list.push({...p.t3.list[0]})
  assert.equal(convert(config,p).agents[0].state,'unknown')
  assert.equal(t3({projectId:'other'}).state,'unknown')
  assert.throws(()=>convert({bindings:[...config.bindings,config.bindings[0]]},p))
})
test('Orca uses dispatch, host, runtime and evidence before showing typing',()=>{
  for(const patch of [{dispatchId:'old'},{host:{id:'guest'}},{taskId:'other'},{outcome:'failed'},
    {liveness:{verdict:'unverifiable'}},{evidence:{liveStatus:'stale',lastObservedAt:now}},{stage:{activity:'done'}}]){
    assert.equal(orca(w=>Object.assign(w,patch)).state,'unknown')
  }
  assert.equal(orca((w,d)=>d.workerState='stopped').state,'unknown')
  assert.equal(orca(w=>{w.outcome='succeeded';w.stage.activity='done'}).state,'unknown')
  assert.equal(orca((w,d)=>{w.outcome='succeeded';w.stage.activity='done';d.workerState='succeeded';d.dispatchStatus='completed'}).state,'idle')
  assert.equal(orca(w=>w.stage.backgroundWait={since:now}).waitKind,'system')
  assert.equal(orca(w=>w.attention.categories=['approval']).waitKind,'person')
})
test('Orca attention does not present stale data as user input',()=>{
  const status=projectOrchestrationFleetAttention({isRoot:false,liveness:{verdict:'unverifiable',reason:'stale_status'}})
  assert.deepEqual(status,{categories:['stale'],requiresAction:false})
  assert.equal(attentionLine([{name:'A',state:'unknown',reason:'stale'},{name:'B',state:'waiting',waitingFor:'person'}]),
    'B在等人回复。A的状态已过期。')
  assert.equal(abbreviateOrchestrationText('a'.repeat(158)+'🐴尾'),'a'.repeat(158)+'…')
})
test('no unapproved, inherited, audit-only or wrong-run messages',()=>{
  for(const [tm,om] of [[{visibility:'inherited'},{run_id:'wrong'}],[{createdBy:'user'},{delivery_contract:'audit_only'}],
      [{itemId:'private'},{id:'private'}],[{senderThreadId:'other'},{from_handle:'other'}],
      [{status:'cancelled'},{delivery_contract:'legacy_direct'}],[{status:'running'},{type:'heartbeat'}]]){
    const p=fixture()
    Object.assign(p.t3.reads[0].items[0],tm)
    Object.assign(p.orca.inbox.result.messages[0],om)
    assert.equal(convert(config,p).events.length,0)
  }
})
test('missing wait flags, terminal states and asynchronous questions remain distinct',()=>{
  for(const key of ['waitingForInput','blockedOnThreadWait','pendingBackgroundTasks']){
    assert.equal(t3({[key]:undefined}).state,'unknown')
  }
  const p=fixture()
  p.t3.list[0].status='completed'
  assert.equal(convert(config,p).agents[0].state,'unknown')
  p.t3.list[0].status='running'
  p.t3.shells[0].pendingRuntimeRequest={kind:'user_input',blocking:false}
  p.t3.list[0].waitingForInput=true
  assert.equal(convert(config,p).agents[0].state,'running')
  p.t3.shells[0].pendingRuntimeRequest.blocking=true
  assert.equal(convert(config,p).agents[0].state,'waiting')
  for(const state of ['starting','stopped','failed','abandoned','stop_unknown','unsupervised']){
    assert.equal(orca((w,d)=>d.workerState=state).state,'unknown')
  }
  assert.equal(orca(w=>delete w.attention).state,'unknown')
})
test('new display copy follows exact bindings and runs, never creates actors or changes routing',()=>{
  const p=fixture()
  const {t3}=p
  t3.shells[0].activeRunId='next'
  t3.reads[0].items[0].itemId='new'
  p.published=[{provider:'t3',projectId:'p',threadId:'t1',id:'hijack',tasks:{next:'我在整理更新说明'}},
    {provider:'t3',projectId:'p',threadId:'t2',messages:{new:{text:'更新说明已经整理好。',ref:'A-2'}}}]
  const out=convert(config,p)
  assert.deepEqual(out.agents[0].tasks,['我在整理更新说明'])
  assert.equal(out.events[0].ref,'A-2')
  assert.equal(out.events[0].from,'alpha')
  p.published[0].projectId='q'
  p.published.push(p.published[1])
  assert.deepEqual(convert(config,p).agents[0].tasks,[])
  assert.equal(convert(config,p).events.length,1)
})
const a={id:'1',type:'handoff',src:'a',dst:'b',ref:'x',at:now-30}
const b={id:'2',type:'report',src:'b',dst:'a',ref:'x',at:now}
test('match an exact round trip, retain history and separate technical review',()=>{
  const [g]=groupHandoffs([b,a,{...a}])
  assert.deepEqual(g.pair,[a,b])
  assert.equal(g.events.length,2)
  assert.equal(g.reviewed,false)
  assert.equal(groupHandoffs([a,b],{b:[{id:'x',state:'reviewed'}]})[0].reviewed,true)
  for(const rows of [[b],[a,{...b,dst:'other'}],[a,b,{...a,id:'3'}],[b,{...a,at:now+1}],[a,b,{...a,src:'another'}]]){
    assert.equal(groupHandoffs(rows)[0].pair,null)
  }
  assert.equal(groupHandoffs([a,{...b,ref:'other'}]).filter(x=>x.pair).length,0)
})
test('unseen is a local display flag, never an acknowledgement',()=>{
  const [g]=groupHandoffs([a,b])
  assert.equal(unseen(g,new Date(now-1).toISOString()),true)
  assert.equal(unseen(g,iso),false)
  assert.equal(g.reviewed,false)
  assert.equal(hasUnseenCompletion({latestRun:{status:'cancelled',completedAt:iso},
    lastVisitedAt:new Date(now-2).toISOString()}),false)
})
test('only canonical event types can form a handoff, regardless of project-specific words',()=>{
  const [inert]=groupHandoffs([{...a,type:'sent-order'},{...b,type:'answer',kind:'report'}])
  assert.equal(inert.pair,null)
  assert.equal(inert.reply,undefined)
  const [canonical]=groupHandoffs([{...a,kind:'display-a'},{...b,kind:'display-b'}])
  assert.ok(canonical.pair)
})
// Visual invariants use the actual scene graph, without a browser or a model.
import {cover,coverSeats,coverFrame,plan,framing,wallDial,clockAngles,looks,validLook} from './public/layout.js'

// Run the shipped Three.js rigs headlessly. Only 2D texture painting is stubbed.
async function rigFixture(){
  const canvas={getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillText(){},fillRect(){},clearRect(){},save(){},restore(){},translate(){},scale(){}})}
  const original=globalThis.document
  globalThis.document={createElement:()=>canvas}
  try{
    const {T,group}=await import('./public/art.js')
    const {roster,character}=await import('./public/models.js')
    const {desk}=await import('./public/scene.js')
    const {courier,route}=await import('./public/visit.js')
    const scene=new T.Scene()
    const people=roster({lead:'0',agents:['bear','cat','bunny','penguin','koala','panda','horse'].map((avatar,i)=>({id:String(i),avatar}))})
    const stations=people.map((m,i)=>{
      const g=group(scene)
      const furniture=desk(group(g),m,i,[])
      const {seat:chair,mug}=furniture
      return {g,chair,mug,m,furniture,toy:character(g,m,i,mug)}
    })
    const notice={hidden:true}
    return {T,roster,stations,route,notice,walk:courier(scene,stations,notice)}
  }finally{
    if(original===undefined)delete globalThis.document
    else globalThis.document=original
  }
}
function arrange(stations,grid){
  stations.forEach(({g},i)=>{
    const p=grid.points[i]
    g.position.set(p.x,0,p.z)
    g.rotation.y=p.angle
    g.scale.setScalar(p.scale)
    stations[i].row=p.row
  })
}

test('cover camera contains the whole room and separates all three silhouettes',()=>{
  const {width,depth,yaw,swing,wall,base,pitch,seats}=cover
  for(let i=1;i<=15;i++){
    const slots=coverSeats(i)
    assert.equal(slots.length,i)
    assert.ok(slots[0].y>0)
    for(const p of slots){
      assert.ok(Math.abs(p.x)+1.81*p.scale<width/2)
      assert.ok(p.z+2.36*p.scale<depth/2)
    }
  }
  for(const aspect of [.81,1.1,1.42,2.56]){
    const {top,right,center}=coverFrame(aspect)
    for(const angle of [yaw-swing,yaw,yaw+swing]){
      const horizontal=(x,z)=>x*Math.cos(angle)-z*Math.sin(angle)
      for(const x of [-width/2,width/2])for(const z of [-depth/2,depth/2]){
        assert.ok(Math.abs(horizontal(x,z))<right)
        const forward=x*Math.sin(angle)+z*Math.cos(angle)
        for(const y of [-base,wall+.07])assert.ok(Math.abs((y-center)*Math.cos(pitch)-forward*Math.sin(pitch))<top)
      }
      const [chief,left,rightSeat]=seats.map(p=>horizontal(p.x,p.z))
      assert.ok(chief-left>3.8&&rightSeat-chief>3.55)
    }
  }
})

test('member appearance follows explicit values and roles across reorderings',async()=>{
  const {roster}=await rigFixture()
  const agents=[{id:'one',role:'设计'},{id:'two',name:'审核'},{id:'three',role:'测试',avatar:'horse',color:'#AA4422'},{id:'lead'}]
  const resolve=agents=>Object.fromEntries(roster({lead:'lead',agents}).map(m=>[m.id,m.animal]))
  const expected={one:'cat',two:'panda',three:'horse',lead:'bear'}
  assert.deepEqual(resolve(agents),expected)
  assert.deepEqual(resolve(agents.slice().reverse()),expected)
  assert.equal(roster({lead:'lead',agents})[3].shirt,0xaa4422)
  assert.equal(Object.keys(looks).length,9)
  assert.equal(validLook('__proto__'),false)
})

test('routes leave clear space past other chairs and worktops for 2 to 15 seats',async()=>{
  const {T,route}=await rigFixture()
  for(const viewport of [[1280,650],[390,680],[860,699],[780,600],[1700,590]]){
    for(let n=2;n<=15;n++){
      const grid=framing(n,...viewport)
      const team=grid.points.map((p,i)=>({g:new T.Group(),m:{chief:i===0},row:p.row}))
      arrange(team,grid)
      if(n===15&&viewport[0]===390)assert.ok(grid.points.every(p=>p.sideLabel>74))
      for(const a of team)for(const b of team)if(a!==b){
        const {path}=route(a,b,team)
        for(let i=0;i<=64;i++){
          const p=path.getPoint(i/64)
          for(const k of team)if(k!==a){
            const l=k.g.worldToLocal(p.clone())
            const dx=Math.max(0,Math.abs(l.x)-(k.m.chief?2.21:1.796))
            const dz=Math.max(0,Math.abs(l.z-1.342)-.906)
            assert.ok(Math.hypot(dx,dz)*k.g.scale.x>.69*a.g.scale.x)
            assert.ok(p.distanceTo(k.g.position)>1.1*(a.g.scale.x+k.g.scale.x))
          }
        }
      }
    }
  }
})

test('every directed pair keeps an actual paw on the letter from lift to placement',async()=>{
  const {T,walk,stations}=await rigFixture()
  const v=(...args)=>new T.Vector3(...args)
  for(const size of [[1280,650],[390,680]]){
    const grid=framing(7,...size)
    arrange(stations,grid)
    for(const a of stations)for(const b of stations)if(a!==b){
      let done=0,shared=0
      walk.start({type:a.m.chief?'handoff':'report',src:a.m.id,dst:b.m.id,text:'sample'},grid.portrait,()=>done++,false)
      const {mail,prep,travel}=walk.trip
      for(let tick=1;walk.trip&&tick<1600;tick++){
        walk.advance(1/30)
        if(!walk.trip)break
        const t=walk.trip.elapsed,stay=t-prep-travel
        let holding=0
        for(const actor of [a,b]){
          const {toy}=actor
          toy.animate(t,'running',false,false,actor.pose)
          if(!mail.visible)continue
          for(const hand of toy.hands){
            const p=mail.worldToLocal(hand.getWorldPosition(v()))
            if(Math.abs(Math.abs(p.x)-.549)<.001&&Math.abs(p.y)<.16&&Math.abs(p.z-.09)<.001){
              holding++;break
            }
          }
          const horse=actor.m.animal==='horse'
          const p=mail.worldToLocal(toy.head.localToWorld(horse?v(0,-.281,.822):v(0,-.151,.74)))
          const dist=Math.hypot(Math.max(0,Math.abs(p.x)-.49),Math.max(0,Math.abs(p.y)-.32),Math.max(0,Math.abs(p.z)-.06))
          assert.ok(dist*mail.scale.x>(horse?.314:.186)*actor.g.scale.x)
        }
        if(t>=.95&&stay<=4.98)assert.ok(holding>0)
        if(stay>1.36&&stay<1.94){assert.equal(holding,2);shared++}
        if(stay>5.02&&stay<5.41){
          const flat=b.g.worldToLocal(mail.position.clone())
          assert.ok(Math.abs(flat.y-1.103)<.001&&flat.z>1.45)
        }
      }
      assert.ok(shared>=16)
      assert.equal(done,1)
      assert.equal(mail.visible,false)
      assert.equal(a.toy.root.parent,a.g)
      assert.equal(a.chair.position.length(),0)
    }
  }
})

test('conversation has no letter and stopping or changing style preserves identity',async()=>{
  const {T,walk,stations}=await rigFixture()
  arrange(stations,framing(7,1040,700))
  const event={type:'message',src:'6',dst:'0',text:'sample'}
  walk.start(event,false,()=>{},false)
  const {mail,root}=walk.trip
  for(let i=0;i<45;i++){walk.advance(.08);assert.equal(mail.visible,false)}
  walk.trip.paused=true
  const at=root.position.clone(),elapsed=walk.trip.elapsed
  for(const style of Object.keys(looks)){
    for(const s of stations)s.toy.dress(style)
    walk.advance(.1)
    assert.equal(walk.trip.elapsed,elapsed)
    assert.ok(root.position.equals(at))
  }
  walk.clear()
  assert.equal(root.parent,stations[6].g)
  walk.start({...event,type:'handoff'},false,()=>{},true)
  walk.advance(.1)
  const still=root.getWorldPosition(new T.Vector3())
  walk.advance(.1)
  assert.ok(still.equals(root.getWorldPosition(new T.Vector3())))
  walk.clear()
})

test('both paws reach the keys and the drinking hand stays on the handle',async()=>{
  const {T,stations}=await rigFixture()
  for(const s of stations){
    const {toy,mug,m}=s
    const pressed=[false,false]
    for(let frame=1;frame<=90;frame++){
      toy.animate(frame/30,'running',false,false)
      if(frame<=12)continue
      toy.hands.forEach(({position:p},i)=>{
        if(Math.abs(p.x)<.54&&p.z>.72&&p.z<1.123&&Math.abs(p.y-.127-1.118)<.004)pressed[i]=true
      })
    }
    assert.ok(pressed.every(Boolean))
    let raised=0
    for(let frame=91;frame<=650;frame++){
      toy.animate(frame/30,'idle',false,false)
      if(mug.position.y<1.09)continue
      const grip=mug.localToWorld(new T.Vector3(.263,.173,0))
      assert.ok(grip.distanceTo(toy.hands[m.pcSide===1?0:1].getWorldPosition(new T.Vector3()))<1e-6)
      raised++
    }
    assert.ok(raised>30)
  }
})
test('adult standing height, head length, planted soles and real sitting drop',async t=>{
  const {T,stations}=await rigFixture()
  const {toy}=stations[0]
  toy.dress('studio')
  const bounds=obj=>new T.Box3().setFromObject(obj,true)
  const hips=[]
  for(const stand of [1,0]){
    toy.animate(0,'idle',false,true,{visit:true,stand})
    toy.root.updateWorldMatrix(true,true)
    const head=bounds(toy.head),foot=bounds(toy.legs[0].shoe)
    assert.ok(foot.min.y>=0&&foot.min.y<.024)
    hips.push(toy.legs[0].links[0].position.y)
    if(!stand)continue
    const ratio=(head.max.y-foot.min.y)/(head.max.y-head.min.y)
    t.diagnostic('adult height / head = '+ratio.toFixed(2))
    assert.ok(ratio>=7&&ratio<=8,String(ratio))
    assert.ok(Math.abs(toy.legs[0].links[1].position.z)<.151)
  }
  assert.ok(hips[0]-hips[1]>.74)
})

test('structure differs even with no colour: desks, buildings, joint spacing, motion and light direction',async()=>{
  const {T,stations}=await rigFixture()
  const {setDesign,lighting,clearSet}=await import('./public/spaces.js')
  const {toy,furniture,g}=stations[0]
  const counts=o=>{
    let count=0
    o.traverseVisible(m=>{if(m.isMesh)count+=m.geometry.attributes.position.count})
    return count
  }
  const sizes=new Set(),walls=new Set(),bows=new Set(),taps=new Set(),light=new Set()
  const saved=globalThis.document
  const ctx=new Proxy({createLinearGradient:()=>({addColorStop(){}})},{get:(o,k)=>o[k]||(()=>{})})
  globalThis.document={createElement:()=>({getContext:()=>ctx})}
  try{
    const ambient=new T.HemisphereLight(),key=new T.DirectionalLight(),rim=new T.DirectionalLight()
    const set=new T.Group()
    // Exercise the 3D fixtures separately from the illustrated views.
    for(const style of Object.keys(looks).filter(k=>k!=='court')){
      furniture.dress(style)
      sizes.add(counts(g.children[0]))
      lighting(style,ambient,key,rim)
      light.add(key.position.toArray().join())
      if(style!=='grove'){
        clearSet(set);setDesign(set,style,{lead:cover.seats[0]})
        walls.add(counts(set))
      }
      toy.dress(style)
      const r=toy.metrics
      bows.add(r?[r.hip,r.sit,r.neck,r.span].join():'animal')
      const strikes=[]
      for(let j=0;j<50;j++){
        toy.animate(10+j/30,'running',false,false)
        if(j<20)continue
        const h=toy.hands[0].position
        assert.ok(h.z>.67&&h.z<1.081,style+' key z '+h.z)
        assert.ok(h.y>(r?.desk||1.053),style)
        strikes.push(h.y.toFixed(4))
      }
      assert.ok(new Set(strikes).size>1,style)
      taps.add(strikes.join())
    }
    assert.deepEqual([sizes.size,walls.size,bows.size,taps.size,light.size],[8,7,8,8,8])
  }finally{
    if(saved===undefined)delete globalThis.document
    else globalThis.document=saved
  }
})

test('all nine looks keep both endpoints on the envelope, including cross-rig delivery and refit while paused',async t=>{
  const {T,walk,stations}=await rigFixture()
  let pairs=0,frames=0
  arrange(stations,framing(7,1280,650))
  for(const style of Object.keys(looks)){
    for(const {toy} of stations)toy.dress(style)
    for(const [i,j] of [[1,0],[6,0],[0,4],[0,6],[2,1],[3,5],[5,2]]){
      const a=stations[i],b=stations[j]
      walk.start({src:a.m.id,dst:b.m.id,type:'report',text:'sample'},false,()=>{},false)
      const {prep,travel,mail}=walk.trip
      let both=0,flat=0
      for(let tick=0;walk.trip&&tick<1250;tick++){
        walk.advance(1/30)
        if(!walk.trip)break
        const t=walk.trip.elapsed,stay=t-prep-travel
        if(t<.95||stay>5.34)continue
        if(!both&&stay>1.36){
          const at=mail.position.clone()
          walk.trip.paused=true
          walk.refit()
          assert.equal(walk.trip.elapsed,t)
          assert.ok(at.distanceTo(mail.position)<.00001)
          walk.trip.paused=false
        }
        let holding=0
        for(const {toy,pose} of [a,b]){
          toy.animate(t,'running',false,false,pose)
          if(toy.hands.some(hand=>{
            const p=mail.worldToLocal(hand.getWorldPosition(new T.Vector3()))
            const thin=toy.metrics?.palm<.14
            return Math.abs(Math.abs(p.x)-(thin?.504:.549))<.001&&Math.abs(p.y)<.16&&Math.abs(p.z-(thin?.033:.09))<.001
          }))holding++
        }
        if(stay<=4.98)assert.ok(holding>0,style+' '+t)
        if(stay>1.36&&stay<1.94){assert.equal(holding,2);both++}
        if(stay>5.02){
          const page=b.g.worldToLocal(mail.position.clone())
          assert.ok(Math.abs(page.y-(b.toy.metrics?.desk||1.053)-.05)<.001)
          flat++
        }
        frames++
      }
      assert.ok(both>=16&&flat>=8)
      pairs++
    }
  }
  t.diagnostic(pairs+' directed samples, '+frames+' frames')
})
test('packaged GLBs • animate cloned rigs and measure both palm contacts in motion',async t=>{
  const {readFile}=await import('node:fs/promises')
  const {T,walk,stations}=await rigFixture()
  const {decode,catalogue}=await import('./public/library.js')
  globalThis.self=globalThis
  globalThis.createImageBitmap=async()=>({width:4,height:4,close(){}})
  globalThis.ProgressEvent=class {}
  try{
    for(const id of catalogue){
      const data=await readFile(new URL('./public/art/'+id+'.glb',import.meta.url))
      const parsed=await decode(id,data.buffer.slice(data.byteOffset,data.byteOffset+data.byteLength))
      assert.ok(parsed.scene.children.length)
    }
    arrange(stations,framing(7,1280,650))
    for(const style of ['studio','anime','meadow']){
      for(const {toy} of stations)toy.dress(style)
      assert.ok(stations[0].toy.skinned)
      let count=0,max=0,worst,stretch=1
      for(const [src,dst] of [[1,0],[0,2],[3,1],[2,4]]){
        const a=stations[src],b=stations[dst]
        walk.start({src:a.m.id,dst:b.m.id,type:'report',text:'sample'},false,()=>{},false)
        const {prep,travel}=walk.trip
        while(walk.trip){
          walk.advance(1/24)
          if(!walk.trip)break
          const t=walk.trip.elapsed
          for(const {toy,pose} of [a,b]){
            toy.animate(t,'running',false,false,pose)
            stretch=Math.max(stretch,toy.extension)
            assert.ok(Number.isFinite(toy.head.getWorldPosition(new T.Vector3()).y))
            for(const s of [-1,1]){
              const grip=pose.grips?.[s]
              if(grip?.weight!==1)continue
              const at=toy.root.worldToLocal(toy.hands[(1+s)/2].getWorldPosition(new T.Vector3()))
              const error=at.distanceTo(grip.point)
              assert.ok(Number.isFinite(error))
              if(error>max){max=error;worst=[src,dst,toy.kind,s,t,t-prep-travel]}
              count++
            }
          }
        }
      }
      t.diagnostic(JSON.stringify({style,count,max,stretch,worst}))
      assert.ok(stretch<1.10,style+' arm extension '+stretch)
      assert.ok(count>600)
      assert.ok(max<.001,style+' grip error '+max)
    }
    for(const {toy} of stations)toy.dispose()
  }finally{
    delete globalThis.self;delete globalThis.createImageBitmap;delete globalThis.ProgressEvent
  }
})
test('weather data uses local month, hemisphere and WMO conditions without precise coordinates',async()=>{
  const {place,current,forecastURL,condition,seasonAt,describe,displayTime,unpack}=await import('./public/weather.js')
  const p=place(-33.8754,151.1997,'example')
  assert.deepEqual([p.lat,p.lon],[-33.9,151.2])
  const url=new URL(forecastURL({...p,lat:-33.8754,lon:151.1997}))
  assert.equal(url.origin,'https://api.open-meteo.com')
  assert.equal(url.searchParams.get('latitude'),'-33.9')
  assert.equal(url.searchParams.get('longitude'),'151.2')
  assert.ok(!url.href.includes('example'))
  assert.throws(()=>place(92,14))
  assert.throws(()=>place(0,NaN))
  const now=Date.UTC(2026,1,28,16,15)
  const packet={current:{time:now/1000,temperature_2m:24.5,is_day:0,weather_code:80,wind_speed_10m:7},utc_offset_seconds:39600}
  const v=current(packet,p,now)
  assert.equal(v.season,'autumn')
  assert.equal(v.day,false)
  assert.equal(displayTime(v),'03:15')
  assert.equal(describe(v),'秋 · 雨 25°C')
  for(const [month,north,south] of [[1,'winter','summer'],[4,'spring','autumn'],[8,'summer','winter'],[10,'autumn','spring']]){
    assert.equal(seasonAt(39,month),north);assert.equal(seasonAt(-39,month),south);assert.equal(seasonAt(4,month),'tropic')
  }
  for(const [code,name] of [[0,'clear'],[2,'cloud'],[3,'overcast'],[45,'mist'],[53,'rain'],[82,'rain'],[71,'snow'],[86,'snow'],[95,'storm']]){
    assert.equal(condition(code),name)
  }
  assert.equal(condition(100),undefined)
  assert.deepEqual(unpack('{'),{})
  assert.deepEqual(unpack(JSON.stringify({place:{lat:'x',lon:1,name:''}})),{})
})
test('weather is not represented as current after expiry, malformed responses, or future clock jumps',async()=>{
  const {fresh,current,place,unpack,maxAge}=await import('./public/weather.js')
  const t=Date.UTC(2026,10,3,16),loc=place(48,2,'demo')
  const input={current:{time:t/1000,temperature_2m:-2,is_day:1,weather_code:73},utc_offset_seconds:3600}
  const v=current(input,loc,t),state=unpack(JSON.stringify({place:loc,value:v,updated:t}))
  assert.equal(fresh(state,t).weather,'snow')
  assert.equal(fresh(state,t+maxAge),null)
  assert.equal(fresh(state,t-600000),null)
  assert.throws(()=>current(input,loc,t+maxAge))
  for(const bad of [{time:null},{weather_code:0.1},{temperature_2m:null},{is_day:3}]){
    assert.throws(()=>current({...input,current:{...input.current,...bad}},loc,t))
  }
})
test('paper desk layout fits 1–15 people and both hands map to one moving page independent of scale',async()=>{
  const {handPoint,paperSeats}=await import('./public/paper.js')
  for(let n=1;n<=15;n++){
    const seats=paperSeats(n)
    assert.equal(seats.length,n)
    for(let i=0;i<n;i++){
      const [x,y,r]=seats[i]
      assert.ok(Math.abs(x)+r*1.84<7.12&&y-3.24*r> -5.35&&y+.38*r<5.35)
      for(const [u,v,z] of seats.slice(i+1)){
        assert.ok(Math.abs(x-u)>1.8*(r+z)||v-y>2*z+.22*r)
      }
    }
  }
  for(let k=0;k<200;k++)for(const s of [-1,1]){
    const actor={x:50+Math.sin(k)*30,y:140,size:21+k%80}
    const page={x:104+k/4,y:97+Math.cos(k),w:63+k%23,h:46}
    const [x,y]=handPoint(actor,page,s,1,[1,2])
    assert.ok(Math.abs(actor.x+x*actor.size/100-page.x-s*page.w*.5)<1e-6)
    assert.ok(Math.abs(actor.y+y*actor.size/100-page.y-.08*page.h)<1e-6)
    assert.deepEqual(handPoint(actor,page,s,0,[1,2]),[1,2])
  }
})
test('the first window repaints after a delayed image even with a known intrinsic width',async()=>{
  const {windowLayer,updateSky}=await import('./public/landscape.js')
  const images=[],draws=[],listeners={}
  const ctx={save(){},restore(){},scale(){},drawImage(im){draws.push(im)}}
  const saved=['document','window','Image'].map(key=>[key,globalThis[key]])
  try{
    globalThis.Image=class{constructor(){this.naturalWidth=this.width=2172;images.push(this)}}
    globalThis.window={dispatchEvent(){updateSky(0)}}
    globalThis.document={createElement:()=>({getContext:()=>ctx})}
    const tex={image:{width:1024,height:384,getContext:()=>ctx},addEventListener:(k,fn)=>{listeners[k]=fn}}
    windowLayer(tex,'grove',0,false)
    updateSky(0)
    assert.equal(images.length,1)
    assert.ok(!draws.includes(images[0]))
    tex.needsUpdate=false
    images[0].onload()
    assert.ok(draws.includes(images[0]))
    assert.ok(tex.needsUpdate)
    listeners.dispose()
    tex.needsUpdate=false;updateSky(4)
    assert.equal(tex.needsUpdate,false)
  }finally{
    for(const [key,value] of saved)if(value===undefined)delete globalThis[key];else globalThis[key]=value
  }
})
test('court titles group actual roles only, including projects with empty seats',async()=>{
  const {offices,ministry}=await import('./public/court.js')
  assert.equal(offices.filter(q=>q.level==='三省').length,3)
  assert.equal(offices.filter(q=>q.level==='六部').length,6)
  const roles=['规划','审核','调度','人事','预算','设计','部署','质量测试','开发']
  const members=roles.map((role,i)=>Object.freeze({id:'id'+i,role,zone:'other'}))
  assert.deepEqual(members.map(m=>ministry(m).title),offices.map(o=>o.title))
  assert.equal(ministry({chief:true,role:'测试'}).title,'御座')
  assert.equal(ministry({name:'QA'}).title,'参议')
  assert.equal(ministry({role:'尚书省',zone:'设计'}).title,'尚书省')
  assert.equal(ministry({role:'设计',zone:'开发'}).title,'礼部')
  assert.equal(ministry({role:'unclassified'}).title,'参议')
})
test('visible warm light and individual wardrobe remain independent of the UI',async()=>{
  const {T,roster}=await rigFixture()
  const {lighting}=await import('./public/spaces.js')
  const sky=new T.HemisphereLight(),sun=new T.DirectionalLight(),edge=new T.DirectionalLight()
  for(const home of [true,false]){
    lighting('grove',sky,sun,edge,true,home)
    assert.deepEqual([sky.color,sky.groundColor,sun.color,edge.color].map(c=>c.getHex()),[0xfffefe,0xf1e4d9,0xfff6e6,0xfff0c6])
    assert.ok(sun.intensity>1.7)
    lighting('grove',sky,sun,edge,false,home)
    assert.ok(sky.color.b>sky.color.r&&sky.intensity<1.6)
  }
  const agents=['bear','cat','horse','koala','penguin','panda','bunny'].map(avatar=>({id:avatar,avatar}))
  const cast=roster({lead:'bear',agents})
  for(const k of ['shirt','pc'])assert.equal(new Set(cast.map(p=>p[k])).size,7)
})
test('new drawings use the same timed poses, with a crisp pixel grid and a deferred grip layer',async()=>{
  const {flatLook}=await import('./public/layout.js')
  assert.deepEqual(Object.keys(looks).filter(flatLook),['pixel','ink','court','orbit'])
  const {court}=await import('./public/court.js'),{stick}=await import('./public/stick.js')
  const {village,snap}=await import('./public/village.js')
  const prev=globalThis.Path2D
  globalThis.Path2D=class{}
  const acc=[]
  const ctx=new Proxy({getTransform:()=>({a:1.39,d:.71,e:.17,f:2.93})},
    {get:(o,k)=>k in o?o[k]:(...values)=>acc.push([k,...values])})
  try{
    for(const set of [court,village,stick]){
      acc.length=0
      const m={id:'person',role:'开发',animal:'bear',seed:2,pcSide:1}
      set.chair(ctx,m)
      const p=set.person(ctx,m,1.125,{},'running',.25)
      assert.equal(p.working,true)
      set.desk(ctx,m,.9,null,true)
      const hand=set.limb(ctx,p,-1,36,-75,true,.5)
      const n=acc.length
      hand()
      assert.ok(n<acc.length)
      const rest=set.person(ctx,m,1.125,{},'idle',.25)
      assert.equal(rest.working,false)
      const visit=set.person(ctx,m,1.125,{visit:true,stand:1,pace:1,step:1},'running',.25)
      assert.ok(visit.y<rest.y&&visit.stride>.5&&!visit.working)
      if(set===village){
        const blocks=acc.filter(a=>a[0]==='fillRect')
        assert.ok(blocks.length>80&&blocks.every(a=>a.slice(1).every(Number.isInteger)))
      }
    }
    for(const ratio of [.5,1,1.25,1.5,2,2.75])for(let i=-40;i<=40;i++)
      assert.ok(Math.abs(snap(i,ratio,.35)-(i*ratio+.35))<=.500001)
  }finally{if(prev)globalThis.Path2D=prev;else delete globalThis.Path2D}
})
test('scene names and saved preferences have a deterministic fallback',async()=>{
  const {readLook,saveLook}=await import('./public/layout.js')
  assert.deepEqual(Object.values(looks).map(a=>a[0]),
    ['可爱动物','像素田园','精灵伙伴','三省六部','魔法学院','日式动漫','积木小人','写实空间','火柴人'])
  const saved=globalThis.localStorage,items=new Map()
  globalThis.localStorage={getItem:k=>items.get(k),setItem:(k,v)=>items.set(k,v)}
  try{
    items.set('acp.look/team','retired')
    assert.equal(readLook('team'),'grove')
    saveLook('home','meadow')
    assert.equal(readLook('team'),'meadow')
    for(const k of Object.keys(looks)){
      saveLook('team',k)
      assert.equal(readLook('team'),k)
    }
  }finally{
    if(saved===undefined)delete globalThis.localStorage
    else globalThis.localStorage=saved
  }
})
test('spirit silhouettes are stable by avatar, animated and independent of real activity',async()=>{
  const {spirit,person,limb}=await import('./public/illustrator.js')
  const prev=globalThis.Path2D,ctx=new Proxy({},{get:(o,k)=>o[k]??(()=>{})})
  globalThis.Path2D=class{}
  const shapes=new Set()
  try{
    for(const animal of ['cat','bear','penguin','panda','koala','horse','bunny']){
      const m=Object.freeze({animal,seed:3,variant:0})
      shapes.add(spirit(m)[0])
      const work=person(ctx,m,1.33,{},'running')
      assert.ok(work.working&&!work.rest)
      const rest=person(ctx,m,2.25,{},'idle')
      assert.ok(rest.rest&&!rest.working)
      const trip=person(ctx,m,3.8,{visit:true,stand:1,step:1,pace:1},'running')
      assert.ok(!trip.working&&trip.stride>0)
      for(const s of [-1,1])limb(ctx,trip,s,45*s,-111,true,.8)()
    }
    assert.equal(shapes.size,7)
  }finally{
    if(prev===undefined)delete globalThis.Path2D
    else globalThis.Path2D=prev
  }
})
test('all shipped models are catalogued and illustrated window assets are available',async()=>{
  const {readdir}=await import('node:fs/promises')
  const {catalogue}=await import('./public/library.js')
  const names=await readdir(new URL('./public/art/',import.meta.url))
  assert.deepEqual(names.filter(f=>f.endsWith('.glb')).sort(),catalogue.map(k=>k+'.glb').sort())
  assert.deepEqual(names.filter(f=>f.endsWith('.png')).sort(),
    ['academy','city','desk','field','forest','imperial','lagoon','sideboard'].map(n=>n+'.png'))
})
import {parseSkin,compileSkin,serialize,planes,solids,letters,builtins,costume,schema} from './public/skin.js'
import {readFileSync as exampleText} from 'node:fs'
const exampleSkin=id=>parseSkin(exampleText(new URL('../examples/'+id+'.acpskin.json',import.meta.url),'utf8'))
const starter=exampleSkin('fox-post'),observatory=exampleSkin('star-library'),cloud=exampleSkin('cloud-station')
import {entries,profile,installSkin,removeSkin,saveLook as prefer,readLook as preferenceOf,skinKey,reloadSkins} from './public/layout.js'

test('scene skin · examples and offline schema match the shipped browser contract',async()=>{
  const {readFile}=await import('node:fs/promises')
  const read=file=>readFile(new URL('../'+file,import.meta.url),'utf8')
  assert.deepEqual(JSON.parse(await read('acp-skin-v1.schema.json')),schema)
  for(const d of [starter,observatory,cloud]){
    const text=await read('examples/'+d.id+'.acpskin.json')
    assert.deepEqual(parseSkin(serialize(d)),parseSkin(text))
    assert.deepEqual(parseSkin(text),d)
    assert.deepEqual(compileSkin(d),compileSkin(parseSkin(text)))
  }
  for(const k of Object.keys(builtins)){
    const plan=compileSkin(k)
    assert.equal(plan.cast,k)
    assert.equal(plan.room,k)
    assert.equal(plan.rig,planes.includes(k)?'ink':k)
  }
})
test('scene skin · reject incompatible dimensions, actions, unexpected fields and malformed art',()=>{
  for(const delta of [
    {id:'../abc'},{id:'hero.js'},{name:'<div>'},{name:'可爱动物'},{name:' '},{name:'a'.repeat(21)},
    {version:2},{format:'x'},{cast:'toy'},{desk:'grove'},{lighting:'studio'},{room:'invalid'},
    {leadColor:'red'},{props:'toy'},{letter:'file'},{window:'https://example.invalid'},{author:null},
    {source:{}},{run:'command'},{busy:true},{members:[]},{onLoad:'x'},{script:'x'},{cast:'orbit'},
    {leadFace:[]},{leadFace:Array(16).fill('.'.repeat(16))},{leadFace:Array(16).fill('z'.repeat(16))},
    {panorama:'data:image/svg+xml;base64,ABCD'}
  ])assert.throws(()=>parseSkin(JSON.stringify({...starter,...delta})))
  for(const delta of [{desk:'studio'},{cast:'pixel'},{letter:'envelope'},{props:'ink'},{lighting:'bad'}])
    assert.throws(()=>serialize({...observatory,...delta}))
  assert.throws(()=>parseSkin('{"__proto__":{},"version":1,"format":"acp.scene-skin","id":"x","name":"one","room":"ink"}'))
  for(const invalid of ['null','[]','{}','not-json',' '.repeat(524289)])assert.throws(()=>parseSkin(invalid))
  const {window,...rest}=observatory
  const panorama='data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
  assert.equal(compileSkin({...rest,panorama}).panorama,panorama)
  for(const data of [panorama.slice(0,-5),panorama.replace('Nk','Nk'.toLowerCase()),panorama+'abcd'])
    assert.throws(()=>compileSkin({...rest,panorama:data}))
})
test('scene skin · per-origin collection, project override, revision conflict, rollback and isolation',()=>{
  const prior=globalThis.localStorage,db=new Map([['other','preserve'],[skinKey+'bad','[]']])
  globalThis.localStorage={
    key:i=>[...db.keys()][i],get length(){return db.size},
    getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)
  }
  try{
    const a=installSkin(starter),b=installSkin(observatory)
    assert.equal(entries.size,2)
    assert.throws(()=>installSkin(starter))
    assert.throws(()=>installSkin({...starter,id:'new'}))
    prefer('home',a);prefer('project',b)
    assert.equal(preferenceOf('unrelated'),a)
    assert.equal(preferenceOf('project'),b)
    const old=entries.get(a)
    const updated={...old,window:'forest',name:'Forest'}
    assert.equal(installSkin(updated,old),a)
    assert.equal(profile(a).window,'forest')
    assert.throws(()=>removeSkin(old))
    assert.throws(()=>installSkin(starter,old))
    assert.equal(profile(a).name,'Forest')
    const before=[...db]
    globalThis.localStorage.setItem=()=>{throw Error('quota')}
    assert.throws(()=>installSkin(starter,updated))
    assert.deepEqual([...db],before)
    removeSkin(observatory)
    assert.equal(preferenceOf('project'),a)
    removeSkin(updated)
    assert.equal(preferenceOf('project'),'grove')
    assert.equal(Object.keys(looks).length,9)
    assert.equal(db.get('other'),'preserve')
  }finally{
    db.clear();reloadSkins()
    if(prior===undefined)delete globalThis.localStorage
    else globalThis.localStorage=prior
  }
})
test('scene skin · all paper compositions draw 1, 7, 15 seats and keep the input immutable',async t=>{
  const {storybook}=await import('./public/paper.js')
  const {roster}=await import('./public/models.js')
  const keep=['document','Image','devicePixelRatio','Path2D'].map(k=>[k,globalThis[k]])
  let ops=0
  function canvas(){
    const ctx=new Proxy({getTransform:()=>({a:1,d:1,e:0,f:0}),
      createImageData:(a,b)=>({data:new Uint8Array(a*b*4)}),
      createLinearGradient:()=>({addColorStop(){}}),createRadialGradient:()=>({addColorStop(){}})},
      {get:(o,k)=>o[k]??(()=>{ops++})})
    return {getContext:()=>ctx,dataset:{},setAttribute(){}}
  }
  try{
    globalThis.Image=class{};globalThis.Path2D=class{}
    globalThis.document={createElement:canvas};globalThis.devicePixelRatio=1
    const art=storybook({style:{},clientWidth:920,clientHeight:680,after(){}},true)
    const staff=roster({lead:'0',agents:Array.from({length:15},(_,i)=>({id:String(i)}))}).map(Object.freeze)
    const before=JSON.stringify(staff)
    let count=0
    for(const room of planes)for(const cast of planes)for(const desk of planes)for(const letter of Object.keys(letters)){
      const d={...starter,room,cast,desk,letter}
      if(cast!=='pixel')delete d.leadFace
      const p=compileSkin(d)
      art.visible(true,room,p)
      for(const n of [1,7,15]){
        const start=ops
        art.cover(staff.slice(0,n),3.4,true)
        assert.ok(ops>start)
      }
      count++
    }
    assert.equal(JSON.stringify(staff),before)
    assert.equal(count,192);t.diagnostic(count+' combinations × three team sizes')
  }finally{for(const [k,v] of keep)if(v===undefined)delete globalThis[k];else globalThis[k]=v}
})
test('scene skin · changing room and rig during a paused handoff preserves event, time and grip',async()=>{
  const {stations,walk,T}=await rigFixture()
  arrange(stations,framing(7,1280,650))
  const saved=globalThis.document
  globalThis.document={createElement:()=>({getContext:()=>({createRadialGradient:()=>({addColorStop(){}}),fillText(){},fillRect(){},clearRect(){},save(){},restore(){},translate(){},scale(){}})})}
  try{
    const a=stations[1],b=stations[0]
    const event=Object.freeze({type:'report',src:a.m.id,dst:b.m.id,text:'synthetic'})
    walk.start(event,false,()=>{},false)
    const v=walk.trip
    while(v.elapsed<v.prep+v.travel+1.54)walk.advance(1/30)
    v.paused=true
    const at=v.elapsed
    for(const room of solids)for(const cast of solids){
      const skin=compileSkin({...observatory,room,cast})
      for(const s of [a,b]){
        const m=Object.freeze(s.m),model=costume(m,skin)
        assert.equal(model.id,m.id)
        assert.equal(model.chief,m.chief)
        assert.equal(model.color,m.chief?skin.leadColor:skin.teamColor)
        s.toy.dress(skin.rig,model);s.furniture.dress(skin.rig)
      }
      walk.refit()
      assert.equal(walk.trip,v);assert.equal(v.elapsed,at)
      assert.equal(v.a,a);assert.equal(v.b,b)
      for(const s of [a,b]){
        s.toy.animate(at,'running',false,false,s.pose)
        const hand=s.toy.hands.find(h=>{
          const p=v.mail.worldToLocal(h.getWorldPosition(new T.Vector3()))
          return Math.abs(Math.abs(p.x)-(s.toy.metrics?.palm<.14?.504:.549))<.001&&Math.abs(p.y)<.16
        })
        assert.ok(hand,room+'/'+cast)
      }
    }
  }finally{if(saved===undefined)delete globalThis.document;else globalThis.document=saved}
})
test('external model · local bounds, mesh winding inputs, slot limits and typed data',()=>{
  const part=cloud.model.head[0],tri=cloud.model.desk.at(-1)
  const check=model=>compileSkin({...cloud,model})
  for(const model of [null,{},[],{head:[]},{root:[part]},{head:[{...part,run:'never'}]},
    {head:[{...part,at:[0,1,0]}]},{leadHead:[{...part,size:[1,-1,1]}]},
    {head:[{...part,rotate:[0,Infinity,0]}]},{desk:[{...tri,vertices:[[0,0,0]]}]},
    {desk:[{...tri,vertices:[[1,1,1],[0,1,0],[0,0,0]]}]},{body:[{...part,blink:true}]},
    {right:[{...part,color:'shirt'}]},{head:Array(49).fill(part)},
    {head:Array(45).fill(part),leadHead:Array(45).fill(part),left:Array(45).fill(part)}])
    assert.throws(()=>check(model))
  assert.throws(()=>compileSkin({...cloud,cast:'studio'}))
  const m={color:'#aa2244',shirt:0xaa2244,chief:true}
  assert.equal(costume(m,check(cloud.model)).shirt,m.shirt)
  assert.equal(m.parts,undefined)
})
test('external model · loaded data creates its own geometry without losing contact anchors',async()=>{
  const {stations,T,walk}=await rigFixture()
  const skin=compileSkin(cloud)
  arrange(stations,framing(7,1280,650))
  for(const s of stations){
    const {toy,m}=s,root=toy.root,hit=toy.hit,before=toy.head,actor=costume(m,skin)
    toy.dress(skin.rig,actor);s.furniture.dress(skin.rig,actor)
    assert.notEqual(before,toy.head);assert.equal(root,toy.root);assert.equal(hit,toy.hit)
    assert.equal(hit.userData.id,m.id)
    assert.ok(!new T.Box3().setFromObject(toy.head).isEmpty())
    toy.animate(1,'running',false,false);toy.animate(2,'idle',false,false)
  }
  walk.start({type:'handoff',src:'6',dst:'0',text:'sample'},false,()=>{},false)
  const v=walk.trip
  while(v.elapsed<v.travel+v.prep+1.6)walk.advance(1/30)
  for(const s of [v.a,v.b]){
    s.toy.animate(v.elapsed,'running',false,false,s.pose)
    const points=s.toy.hands.map(hand=>v.mail.worldToLocal(hand.getWorldPosition(new T.Vector3())))
    assert.ok(points.some(p=>Math.abs(Math.abs(p.x)-.549)<.001&&Math.abs(p.y)<.16&&Math.abs(p.z-.09)<.001))
  }
})
test('local file import · malformed input, cancellation and repeated IDs preserve the existing selection',async()=>{
  const {importSkin}=await import('./public/import-skin.js')
  const prev=globalThis.localStorage,confirm=globalThis.confirm
  const db=new Map()
  globalThis.localStorage={get length(){return db.size},key:i=>[...db.keys()][i],
    getItem:k=>db.get(k)??null,setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)}
  const file=d=>({name:'example.acpskin.json',size:4096,arrayBuffer:async()=>new TextEncoder().encode(JSON.stringify(d)).buffer})
  try{
    const key=await importSkin(file(cloud))
    prefer('home',key)
    assert.equal(await importSkin(file(cloud)),key)
    const updated={...cloud,name:'new'}
    await assert.rejects(importSkin(file({...updated,model:{head:[]}})))
    globalThis.confirm=()=>false
    assert.equal(await importSkin(file(updated)),undefined)
    assert.equal(profile(preferenceOf()).name,cloud.name)
    globalThis.confirm=()=>true
    assert.equal(await importSkin(file(updated)),key)
    assert.equal(profile(preferenceOf()).name,'new')
    assert.equal(entries.size,1)
  }finally{
    db.clear();reloadSkins()
    if(prev===undefined)delete globalThis.localStorage;else globalThis.localStorage=prev
    if(confirm===undefined)delete globalThis.confirm;else globalThis.confirm=confirm
  }
})
import {motionSchema,parseMotion,sampleMotion,manualClips,findMotion,installMotion,changeMotion,reloadMotions,player} from './public/motion.js'
const gestures=parseMotion(exampleText(new URL('../examples/studio-gestures.acpmotion.json',import.meta.url),'utf8'))
const motionEnv=async fn=>{
  const old=globalThis.localStorage,store=new Map()
  globalThis.localStorage={getItem:key=>store.get(key)??null,setItem:(k,v)=>store.set(k,v)}
  try{reloadMotions();await fn(store)}
  finally{store.clear();reloadMotions();if(old===undefined)delete globalThis.localStorage;else globalThis.localStorage=old}
}
test('motion contract · no scripts, unknown signals, bogus timing, oversized targets or forged state',()=>{
  assert.deepEqual(JSON.parse(exampleText(new URL('../acp-motion-v1.schema.json',import.meta.url),'utf8')),motionSchema)
  const base=gestures.clips[0]
  for(const delta of [{version:2},{format:'app'},{run:'example'},{clips:[]},{state:'running'},{clips:[base,base]}])
    assert.throws(()=>parseMotion(JSON.stringify({...gestures,...delta})))
  for(const invalid of [{on:'publish'},{who:'author'},{repeat:true},{keys:[{t:0},{t:1,nod:3},{t:1}]},
    ...[{tilt:40},{left:[3,1,0]},{right:[.4,null,.8]},{pageY:.1},{script:1},{turn:'5'},{hop:.6},{}].map(d=>({keys:[{t:0},{t:.5,...d},{t:1}]}))]){
    assert.throws(()=>parseMotion(JSON.stringify({...gestures,clips:[{...base,...invalid}]})))
  }
})
test('motion contract · interpolate arbitrary user keys, resolve roles, interrupt manual actions and stop cleanly',async()=>motionEnv(async store=>{
  const {importSkin}=await import('./public/import-skin.js')
  const file={name:'actions.acpmotion.json',size:3199,arrayBuffer:async()=>new TextEncoder().encode(JSON.stringify(gestures)).buffer}
  assert.deepEqual((await importSkin(file)).motion,gestures)
  const lead=Object.freeze({id:'a',chief:true})
  const actor=player(),manual=manualClips(true)[0].clip,base=Object.freeze({})
  assert.equal(manualClips(false).length,2)
  assert.equal(sampleMotion(manual,.42).right.y,.68)
  assert.equal(sampleMotion(manual,.21).right.w,.5)
  assert.equal(sampleMotion(manual,20),undefined)
  actor.play('a',manual,1)
  assert.equal(actor.pose(lead,'running',base,1.42).motion.turn,9)
  const visit=Object.freeze({visit:true,cue:'walk'})
  assert.equal(actor.pose(lead,'running',visit,1.45),visit)
  assert.equal(actor.pose(lead,'running',base,1.5),base)
  assert.equal(actor.pose(lead,'idle',base,1.6,true),base)
  const other={...gestures,id:'other',name:'Other',clips:[{...gestures.clips[2],name:'My scene',who:'lead'}]}
  installMotion(other)
  assert.equal(findMotion('idle',true).name,'My scene')
  assert.equal(findMotion('idle',false).name,gestures.clips[2].name)
  changeMotion('other',false)
  assert.equal(findMotion('idle',true).name,gestures.clips[2].name)
  changeMotion(gestures.id)
  assert.equal(manualClips(true).length,0)
  assert.deepEqual([...store.keys()],['acp.motions.v1'])
}))
test('motion contract · custom arc actually moves the prop, re-solves palms and pauses across every rig',async t=>motionEnv(async()=>{
  const {walk,stations,T}=await rigFixture()
  arrange(stations,framing(7,1280,650))
  installMotion(gestures)
  const a=stations[1],b=stations[0],motions=player()
  let contacts=0
  for(const style of ['grove','studio','anime','meadow','toy','ink']){
    for(const s of [a,b])s.toy.dress(style)
    walk.start({src:a.m.id,dst:b.m.id,type:'report',text:'sample'},false,()=>{},false)
    const v=walk.trip
    let rotated=false
    while(walk.trip===v&&v.elapsed<v.prep+v.travel+4.06){
      walk.advance(1/30)
      const at=v.elapsed-v.prep-v.travel
      if(at<0)continue
      if(Math.abs(v.extraRoll)>.05)rotated=true
      if(at>1.48&&at<1.55){
        v.paused=true
        const when=v.elapsed,where=v.mail.position.clone()
        walk.advance(1);walk.refit()
        assert.equal(v.elapsed,when);assert.ok(where.distanceTo(v.mail.position)<.00001)
        v.paused=false
      }
      for(const s of [a,b]){
        const pose=motions.pose(s.m,'running',s.pose,v.elapsed)
        s.toy.animate(v.elapsed,'running',false,false,pose)
        for(const side of [-1,1]){
          if(pose.grips?.[side]?.weight!==1)continue
          const actual=s.toy.root.worldToLocal(s.toy.hands[(side+1)/2].getWorldPosition(new T.Vector3()))
          assert.ok(actual.distanceTo(pose.grips[side].point)<.001,style+' '+at)
          contacts++
        }
      }
    }
    assert.ok(rotated);walk.clear()
  }
  assert.ok(contacts>800);t.diagnostic('modded contacts '+contacts)
}))
test('motion contract · the painted envelope and the two hands share the same transform',async()=>{
  const {handPoint}=await import('./public/paper.js')
  const p={x:73,y:21,size:69}
  for(const angle of [-.21,-.12,.15,.21])for(const side of [-1,1]){
    const page={x:216,y:63,w:91,h:52,angle}
    const [dx,dy]=handPoint(p,page,side,1,[0,0])
    const x=p.x+dx*p.size/100-page.x,y=p.y+dy*p.size/100-page.y
    assert.ok(Math.abs(x*Math.cos(angle)+y*Math.sin(angle)-side*page.w/2)<1e-6)
    assert.ok(Math.abs(y*Math.cos(angle)-x*Math.sin(angle)-page.h*.08)<1e-6)
  }
})
test('motion contract · author controls transfer duration, pause keeps it, next event uses current pack',async()=>motionEnv(async()=>{
  const {walk,stations}=await rigFixture()
  arrange(stations,framing(7,1280,650))
  const clip={name:'slow',on:'transfer',keys:[{t:0},{t:3,pageY:.07},{t:8.1}]}
  const event={type:'report',src:'1',dst:'0',text:'sample'}
  installMotion({...gestures,clips:[clip]})
  walk.start(event,false,()=>{},false)
  const v=walk.trip
  assert.equal(v.exchangeTime,8.1)
  while(v.elapsed<v.travel+v.prep+3.2)walk.advance(.02)
  assert.equal(v.phase,'接住文件')
  v.paused=true
  changeMotion(gestures.id,false)
  walk.refit()
  assert.equal(v.phase,'接住文件')
  walk.clear();walk.start(event,false,()=>{},false)
  assert.equal(walk.trip.exchangeTime,4.05)
}))

test('matched model identity is carried only by current bindings',()=>{
  const feed=fixture()
  feed.t3.shells[0].activeModel='Lime.3'
  feed.orca.list.result.workers[0].projection.activeModel='Cedar-8'
  const data=convert(config,feed).agents
  assert.equal(data[0].model,'Lime.3')
  assert.equal(data[2].model,'Cedar-8')
  assert.equal(data[1].model,undefined)
  feed.t3.list[0].projectId='other'
  assert.equal(convert(config,feed).agents[0].model,undefined)
})
test('all 15 silhouettes are deterministic even with identical role and avatar preferences',async()=>{
  const {T,roster}=await rigFixture()
  const {character}=await import('./public/models.js')
  const agents=Array.from({length:15},(_,i)=>({id:'s'+i,role:'开发',avatar:'cat'}))
  const resolve=agents=>roster({lead:'s5',agents})
  const choose=rows=>Object.fromEntries(rows.map(m=>[m.id,m.animal]))
  const rows=resolve(agents)
  assert.equal(rows[0].animal,'cat')
  assert.equal(new Set(rows.map(a=>a.animal)).size,15)
  assert.deepEqual(choose(rows),choose(resolve(agents.reverse())))
  for(const [i,m] of rows.entries()){
    const rig=character(new T.Group(),m,i,new T.Group())
    rig.animate(1,'running',false,false,{})
    const head=new T.Box3().setFromObject(rig.head)
    assert.ok(!head.isEmpty()&&Number.isFinite(head.max.y))
    rig.dispose()
  }
})
test('the printer sign, caption and desk tracks fit a range of projects',()=>{
  for(const [width,height] of [[372,908],[850,560],[1230,520],[1290,665],[980,710],[1550,842],[1820,955]]){
    for(let n=1;n<=15;n++){
      const grid=framing(n,width,height),u=height/grid.h,b=grid.board
      const y=u*(b.base-b.y*Math.cos(Math.PI/6)+b.z/2)
      assert.equal(b.x,0)
      assert.ok(b.size>=168&&b.size<=264)
      for(const p of grid.points){
        const base=(grid.stageY+p.z/2)*u
        const top=p.sideLabel?base-1.05*u-43:base-3.64*p.scale*u-102
        assert.ok(top>=y+b.size/8-1,[width,height,n,top,y])
        assert.ok(base+1.1*p.scale*u<height-52)
        if(p.sideLabel)assert.ok(p.sideLabel>=(width>=1200?130:80))
      }
    }
  }
})

test('live queue · fast jobs finish before first paint, repeated polls and delta updates',()=>{
  const feed=visitFeed(now)
  const send={...a,id:'new',at:now,type:'dispatch'},report={...b,id:'last',at:now}
  const xfer={...send,id:'passed',type:'handoff',src:'c'}
  const frame=[report,xfer,send,{...send,id:'notice',play:false},a]
  feed.push(frame,now+400)
  feed.push(frame,now+1000)
  feed.push([],now+2000)
  assert.equal(feed.length,3)
  assert.deepEqual([feed.take(now),feed.take(now),feed.take(now)],[send,xfer,report])
  feed.push(frame,now+5000)
  assert.equal(feed.length,0)
  assert.deepEqual(groupHandoffs(frame.slice(0,3))[0].pair,[send,report])
  assert.deepEqual(visitSeries(groupHandoffs(frame.slice(0,3))[0]),[send,xfer,report])
  const replay=visitFeed(now+100)
  replay.push(frame,now+500)
  assert.equal(replay.length,0)
})
test('live queue · no drops at 12 events, no stale events after long suspension',()=>{
  const feed=visitFeed(now)
  feed.push(Array.from({length:20},(_,i)=>({...b,id:String(i),at:now+20-i})),now+21)
  assert.equal(feed.length,20)
  assert.equal(feed.take(now+1000).id,'19')
  assert.equal(feed.take(now+190000),undefined)
})
test('live visits · task sheet, transfer and report have distinct actions and return to seat',async()=>{
  const {walk,stations}=await rigFixture()
  arrange(stations,framing(7,1040,700))
  for(const [type,src,dst,phase] of [['dispatch','0','2','递出任务单'],['handoff','3','2','递出文件'],['report','2','0','呈交结果']]){
    let done=0,held=false,flags
    walk.start({type,src,dst,text:'check'},false,value=>{flags=value;done++},false,2.25)
    const {root,mail}=walk.trip
    for(let i=0;i<700&&walk.trip;i++){
      walk.advance(.025)
      if(walk.trip?.phase===phase&&mail.visible)held=true
    }
    assert.ok(held)
    assert.equal(flags,7)
    assert.equal(done,1)
    assert.equal(root.parent,stations[Number(src)].g)
    assert.equal(mail.visible,false)
  }
})
test('Orca keeps dispatch distinct from handoff',()=>{
  const packet=fixture()
  packet.orca.inbox.result.messages[0].type='dispatch'
  assert.equal(convert(config,packet).events.at(-1).type,'dispatch')
})

import {activityLog,capacityRows,progressMeter,actor,deskPost,describe,taskLine,stateIcon} from './public/identity.js'

test('identity • active model comes from the running seat, never a preset or a previous call',()=>{
  const seat={agent:'Claude Code',name:'Front',post:'界面开发',zone:'MAC',model:'Preset'}
  const active={state:'running',model:'live-model',task:'在调整按钮'}
  assert.equal(deskPost(seat),'界面开发')
  assert.equal(actor(seat),'Claude Code')
  assert.equal(describe(seat,active).model,'live-model')
  assert.equal(describe(seat,{...active,model:''}).model,'')
  for(const state of ['idle','waiting','unknown']){
    assert.equal(describe(seat,{...active,state,lastModel:'Other'}).model,'')
  }
  assert.equal(actor({...seat,codex:true}),'Codex')
  assert.equal(describe({program:true,script:'pack.py'},active).model,'')
  assert.equal(actor({program:true,script:'pack.py'}),'pack.py')
})
test('state • four distinct pictograms, only specific work or wait reasons in bubbles',()=>{
  const icons=['running','waiting','idle','unknown'].map(stateIcon)
  assert.equal(new Set(icons).size,4)
  for(const icon of icons)assert.equal(icon.replace(/<[^>]*>/g,''),'')
  for(const state of ['idle','unknown'])assert.equal(taskLine({state,task:'旧任务'}),'')
  assert.equal(taskLine({state:'running',task:'正在处理本轮请求'}),'')
  assert.equal(taskLine({state:'running',tasks:['核对版本号','在跑测试']},3),'在跑测试')
  assert.equal(taskLine({state:'waiting',task:'等设计稿'}),'等设计稿')
})

test('waiting • wrist lift and glance repeat, then yield to visits, reduced motion or a supplied clip',async()=>motionEnv(async()=>{
  const actor=player(),m={id:'a',chief:false},base=Object.freeze({})
  actor.pose(m,'waiting',base,0)
  const motion=actor.pose(m,'waiting',base,1.24).motion
  assert.ok(motion.left.y>.4&&motion.nod>10&&motion.turn<0)
  assert.ok(actor.pose(m,'waiting',base,3.29).motion.turn>18)
  assert.ok(actor.pose(m,'waiting',base,7.44).motion.left.y>.4)
  const delivery=Object.freeze({visit:true,cue:'receive'})
  assert.equal(actor.pose(m,'waiting',delivery,8),delivery)
  assert.equal(actor.pose(m,'waiting',base,9,true),base)
  for(const state of ['idle','running','unknown'])assert.equal(actor.pose(m,state,base,10),base)
  const custom={...gestures,id:'custom-wait',clips:[{on:'waiting',name:'自定义等待',keys:[{t:0},{t:.5,tilt:7},{t:1}]}]}
  installMotion(custom)
  actor.pose(m,'waiting',base,11)
  assert.equal(actor.pose(m,'waiting',base,11.5).motion.tilt,7)
  changeMotion(custom.id)
}))

test('narrow screens keep a full side label for each of four desks',()=>{
  const grid=framing(4,350,570)
  assert.equal(grid.rows,4)
  assert.ok(grid.points.every(p=>p.sideLabel>=160))
})

test('clock • local hands and visible dial clear the sign across viewport and staff sizes',()=>{
  const {PI}=Math
  assert.deepEqual(clockAngles(new Date(2026,0,1,0,0)),[0,0])
  const [hour,minute]=clockAngles(new Date(2026,0,1,15,30))
  assert.ok(Math.abs(hour-7*PI/12)<1e-12&&Math.abs(minute-PI)<1e-12)
  const [h,m]=clockAngles(new Date(2026,0,1,15,30,30))
  assert.ok(h>hour&&m>minute)
  for(const [w,height] of [[304,510],[374,692],[620,490],[886,514],[1232,522],[1920,940],[2560,1200]]){
    for(let n=1;n<=15;n++){
      const {board}=framing(n,w,height)
      const {offset,diameter,panel,sign,edge}=wallDial(w,board.size)
      assert.ok(diameter>=32&&diameter<=68,w+'px, '+n+' seats, '+diameter+'px clock')
      assert.ok(w/2-offset-diameter/2>=7.999)
      assert.ok(offset-panel/2-sign/2>=8)
      assert.ok(offset-diameter/2-sign/2>=16)
      assert.ok(edge-offset-diameter/2>=12)
      assert.ok(w/2-offset-panel/2>=7.999)
      assert.equal(board.offset,offset)
      assert.ok(board.cabinet*1.3<offset)
      assert.ok(Math.abs(board.base*height/framing(n,w,height).h-board.cabinet*1.36-board.height/2-10-
        (w<800?110:Math.min(66,Math.max(48,height/plan(n,w/height).h*.87))))<.01)
    }
  }
})

test('presence • three green strokes animate independently and respect reduced motion',()=>{
  const icon=stateIcon('running')
  assert.equal((icon.match(/<rect /g)||[]).length,3)
  assert.equal((icon.match(/width="3" height="13"/g)||[]).length,3)
  const sheet=exampleText(new URL('./public/style.css',import.meta.url),'utf8')
  assert.match(sheet,/\[data-state=running\] .presence svg[^{]*\{[^}]*fill:#17a874/)
  assert.match(sheet,/@media\(prefers-reduced-motion:no-preference\)\{\s*body .bubble\[data-mode=typing\] .presence rect,[^{]*\{animation:typingMark \.56s ease-in-out alternate infinite/)
  assert.match(sheet,/rect:nth-child\(2\)[^{]*\{animation-delay:-\.35s/)
  assert.match(sheet,/rect:nth-child\(3\)[^{]*\{animation-delay:-\.18s/)
  assert.match(sheet,/@keyframes typingMark\{from\{transform:scaleY\(\.28\)\}to\{transform:scaleY\(1\)/)
})

test('bear • the shirt, lapels, tie and jacket share one closed, outward-facing surface',async()=>{
  const {stations,T}=await rigFixture()
  const toy=stations[0].toy,suit=toy.root.getObjectByName('bear-jacket')
  assert.ok(suit)
  const {position,normal,color}=suit.geometry.attributes
  const edges=new Map(),swatches=new Set()
  const v=(attr,i)=>new T.Vector3().fromBufferAttribute(attr,i)
  for(let i=0;i<position.count;i+=3){
    const [a,b,c]=[0,1,2].map(j=>v(position,i+j))
    const face=new T.Vector3().subVectors(b,a).cross(new T.Vector3().subVectors(c,a))
    assert.ok(face.dot(v(normal,i))>0,'outward non-degenerate triangle '+i/3)
    const corners=[a,b,c].map(p=>{
      assert.ok(Math.hypot(p.x,p.z/.818)<.557)
      return p.toArray().join(',')
    })
    for(let j=0;j<3;j++){
      const edge=[corners[j],corners[(j+1)%3]].sort().join('|')
      edges.set(edge,(edges.get(edge)||0)+1)
    }
    swatches.add(v(color,i).toArray().join(','))
  }
  assert.ok(swatches.size>=4)
  for(const [edge,count] of edges)assert.equal(count,2,edge)
  for(const state of ['running','waiting','idle'])for(const t of [0,1.2,4.5,9.5,18]){
    toy.animate(t,state,false,false,{})
    toy.root.updateWorldMatrix(true,true)
    assert.ok(suit.matrixWorld.elements.every(Number.isFinite))
    assert.equal(suit.matrixWorld.determinant()>0,true)
  }
})

test('wall • projected sign stays on the lead axis and the printer under the progress control',()=>{
  for(const [width,height] of [[886,514],[1232,522],[1280,720],[1680,900]]){
    for(const n of [4,7]){
      const grid=framing(n,width,height)
      assert.equal(grid.points[0].x,0)
      const {offset,diameter,panel,sign,edge}=grid.board
      assert.ok(offset-panel/2>sign/2+12&&offset+diameter/2<edge-10)
      assert.ok(width/2-edge>170)
    }
  }
  assert.equal(progressMeter(null),null)
  assert.equal(progressMeter({stage:'核对中'}),null)
  assert.equal(progressMeter({step:3,total:4}).mode,'steps')
  assert.equal(progressMeter({step:18,total:24}).mode,'ratio')
  assert.deepEqual(progressMeter({reviewed:0,planned:3}),{mode:'ratio',total:3,value:0,label:'已核对 0 / 3 项'})
  assert.equal(progressMeter({reviewed:4,planned:3}),null)
})
test('history • heartbeat deduplication, model changes, seat filter and read-only events',()=>{
  const record=activityLog(3),a={id:'a'},b={id:'b'}
  const activity={state:'running',model:'Example A',task:'核对图纸'}
  record.sample(a,activity,100)
  record.sample(a,{...activity,at:200},200)
  record.sample(b,{state:'idle'},210)
  assert.equal(record.rows([]).length,1)
  record.sample(a,{...activity,model:'Example B'},300)
  record.sample(a,{state:'idle',model:'Example B'},400)
  const events=Object.freeze([Object.freeze({src:'a',dst:'b',at:350,id:'handoff'})])
  assert.deepEqual(record.rows(events).map(e=>e.at),[400,350,300])
  assert.equal(record.rows(events,'b').length,1)
  assert.equal(record.rows(events,'a')[0].model,'')
  assert.equal(record.rows(events,'a')[0].text,'')
})
test('equipment • aggregate fresh model signals by project zone, never by presumption',()=>{
  const team=[{id:'a',zone:'Local'},{id:'b',zone:'Local',program:true},{id:'c',zone:'Remote'}]
  const rows=capacityRows(team,m=>({state:m.id==='c'?'unknown':'running',model:'Example'}),
    [{zone:'Local',at:680,gpu:0},{zone:'Remote',at:100,gpu:100}],1000,500)
  assert.equal(rows[0].running,2)
  assert.equal(rows[0].reading.gpu,0)
  assert.deepEqual(rows[0].people.map(p=>p.model),['Example',''])
  assert.equal(rows[1].running,0)
  assert.equal(rows[1].reading,undefined)
})
test('paws • key strikes follow both paws, never during visits, waiting, idle or reduced motion',async()=>{
  const {stations}=await rigFixture()
  const toy=stations[0].toy,taps=[]
  toy.root.traverse(o=>{if(o.name==='typing-tap')taps.push(o)})
  assert.equal(taps.length,2)
  const touched=new Set()
  for(let frame=0;frame<90;frame++){
    toy.animate(frame/30,'running',false,false,{})
    for(const [i,tap] of taps.entries())if(tap.visible){
      touched.add(i)
      assert.ok(Math.abs(tap.position.x)<.56&&tap.position.z>1&&tap.position.z<1.25)
    }
  }
  assert.equal(touched.size,2)
  for(const [state,reduced,pose] of [['running',true,{}],['running',false,{visit:true}],['idle',false,{}],['waiting',false,{}]]){
    toy.animate(3.2,state,false,reduced,pose)
    assert.ok(taps.every(t=>!t.visible))
  }
})

test('office • every in-room button and SVG symbol has a unique target',()=>{
  const page=exampleText(new URL('./public/index.html',import.meta.url),'utf8')
  const ids=[...page.matchAll(/\sid="([^"]+)"/g)].map(m=>m[1])
  assert.equal(ids.length,new Set(ids).size)
  for(const id of ['roomSign','milestone','history','activity','capacity','live','handoffs','hold','end'])
    assert.ok(ids.includes(id),id)
  for(const [,target] of page.matchAll(/<use href="#([^"]+)"/g))assert.ok(ids.includes(target))
})

import {wallFit,deskFit,trims,inscription} from './public/fixtures.js'

test('all nine rooms • clock, sign and progress fit between the real window edges',()=>{
  const kinds=Object.keys(trims)
  assert.deepEqual(kinds.sort(),['anime','court','grove','ink','meadow','orbit','pixel','studio','toy'])
  const geometries=new Set()
  for(const style of kinds){
    for(const [width,height] of [[304,510],[357,591],[390,844],[449,628],[460,690],[620,510],[927,657],[1289,665],[1920,940],[2560,1200]]){
      for(let n=1;n<=15;n++){
        const g=framing(n,width,height)
        const d=wallFit(style,{...g.board,width}),margin=width/2-d.rightX-d.panel/2
        const why=[style,width,n].join(' ')
        assert.ok(d.offset-d.diameter/2>=d.sign/2+8,why)
        assert.ok(d.rightX-d.panel/2>=d.sign/2+8,why)
        assert.ok(d.lEdge-d.offset-d.diameter/2>=8,why)
        assert.ok(d.rEdge-d.rightX-d.panel/2>=8,why)
        assert.ok(d.sign>=72&&margin>=16,why)
        const unit=height/g.h
        for(const p of g.points){
          const a=deskFit(style,!p.row,'项目负责人',unit*p.scale)
          assert.ok(Object.values(a).every(Number.isFinite)&&a.width>0&&a.height>0,why)
        }
        if(width===927&&n===4)geometries.add([d.signH,d.panel,d.offset,d.rightX,d.lEdge,d.rEdge].join())
      }
    }
  }
  assert.equal(geometries.size,9)
})
test('inscriptions • short names stay whole and ten CJK characters fit two lines in every style',()=>{
  for(const style of Object.keys(trims)){
    const lines=[]
    const c=new Proxy({measureText:t=>({width:Array.from(t).length*34}),fillText:t=>lines.push(t)},
      {get:(obj,k)=>k in obj?obj[k]:()=>{}})
    inscription(c,style,'sign','MUSEUM',106,41)
    assert.equal(lines.pop(),'MUSEUM')
    const label='城市文化艺术项目中心'
    inscription(c,style,'sign',label,110,38)
    assert.equal(lines.length,2)
    assert.equal(lines.join(''),label)
    inscription(c,style,'progress','待验收',96,54,{meter:{mode:'steps',value:2,total:4}})
    assert.deepEqual(lines.slice(-2),['项目进度','待验收'])
  }
})

import {auditFixtures,inspectLayout,screens,partBounds,settings,diagnostic} from './public/placement.js'
const brass=exampleSkin('brass-workshop'),paperRoom=exampleSkin('paper-archive')
test('fixture contract • nine rooms and five portable examples pass the same acceptance matrix',()=>{
  assert.equal(screens.length,14)
  for(const d of [...Object.keys(builtins).map(k=>compileSkin(k)),brass,paperRoom,cloud,starter,observatory]){
    assert.deepEqual(auditFixtures(d),{viewports:14,layouts:210})
    if(d.id)assert.deepEqual(parseSkin(serialize(d)),d)
  }
  for(const room of [...planes,...solids])for(const cast of (planes.includes(room)?planes:solids)){
    const mixed={room,cast}
    for(const w of [357,928])assert.equal(inspectLayout(mixed,w,660,7).issues.length,0)
  }
})
test('fixture placement • different offsets, colours and separate compact overrides survive compilation',()=>{
  for(const d of [brass,paperRoom]){
    const original=JSON.stringify(d)
    const skin=compileSkin(d)
    const originalRoom=inspectLayout({room:d.room},927,657,4)
    const {board:b,posts}=inspectLayout(skin,927,657,4)
    const f=d.fixtures
    assert.equal(b.signX,f.sign.dx)
    assert.equal(b.signY,originalRoom.board.signY+f.sign.dy)
    assert.equal(b.rightX,originalRoom.board.rightX+f.progress.dx)
    assert.equal(b.offset,originalRoom.board.offset-f.clock.dx)
    assert.equal(b.panelH,f.progress.scale*originalRoom.board.height)
    assert.equal(posts[0].x,f.leadPost.dx)
    assert.equal(posts[1].x,f.post.dx)
    assert.equal(posts[0].custom.face,f.leadPost.face)
    assert.equal(posts[0].custom.scale,f.post.scale)
    assert.equal(settings(d,799).sign.dx,0)
    assert.equal(settings(d,800).sign.dx,f.sign.dx)
    assert.equal(settings(d,357).sign.face,f.sign.face)
    assert.equal(JSON.stringify(d),original)
  }
})
test('fixture safety • reject clipping, clock collisions, window overlap, penetration and a narrow-only defect',()=>{
  for(const [fixtures,reason] of [
    [{progress:{dx:-110}},/sign/],[{clock:{dx:96}},/sign/],[{sign:{dy:-95}},/viewport/],
    [{progress:{dx:77}},/window/],[{post:{dy:-.31}},/desktop/],[{post:{dx:1}},/edge/],
    [{leadPost:{dz:-.4}},/depth/],[{post:{dz:.4}},/depth/],
    [{compact:{clock:{dy:-40}}},/toolbar/],[{clock:{dy:35}},/cabinet/],[{post:{ink:'#31574b'}},/对比/]
  ]){
    assert.throws(()=>parseSkin(JSON.stringify({...brass,fixtures})),e=>
      e.issues?.length>0&&e.issues.some(i=>reason.test(diagnostic(i)))&&e.issues.every(i=>i.width&&i.height&&i.seats))
  }
  const bad=structuredClone(brass)
  bad.fixtures.clock.dy=5
  assert.throws(()=>compileSkin(bad),/cabinet/)
  assert.throws(()=>serialize({...paperRoom,fixtures:{post:{dy:-.7}}}),/desktop/)
})
test('fixture schema • unsupported depth, event hooks, IDs, invalid palette and non-finite coordinates fail closed',()=>{
  for(const fixtures of [{},{post:{}},{post:null},{post:{dx:NaN}},{compact:{clock:{dy:Infinity}}},
    {clock:{shape:'custom'}},{clock:{ticks:1}},{sign:{text:'forged'}},{post:{agent:'x'}},
    {progress:{onClick:'untrusted'}},{clock:{source:'untrusted'}},{post:{style:'unknown'}},
    {compact:{compact:{leftExtra:1}}},{leftExtra:-4},{clock:{face:'#abc'}},{post:{scale:'1'}}])
    assert.throws(()=>compileSkin({...brass,fixtures}),/fixtures/)
  assert.throws(()=>compileSkin({...paperRoom,fixtures:{compact:{post:{dz:0}}}}),/平面/)
})
test('fixture collision • transformed geometry matches independent Three.js bounds and rejects a buried badge',async()=>{
  const {T}=await rigFixture()
  const p={shape:'box',at:[.02,-.06,.04],size:[.46,.2,.25],rotate:[33,47,82],color:'#aabbcc'}
  const m=new T.Mesh(new T.BoxGeometry(...p.size))
  m.position.set(...p.at);m.rotation.set(...p.rotate.map(x=>x*Math.PI/180))
  const box=new T.Box3().setFromObject(m,true)
  for(const [i,k] of ['x','y','z'].entries())
    assert.ok(Math.abs(partBounds(p)[i]-Math.max(Math.abs(box.min[k]),Math.abs(box.max[k])))<1e-6)
  assert.throws(()=>compileSkin({...cloud,fixtures:{post:{dx:.25}}}),/model.desk/)
  assert.throws(()=>compileSkin({...brass,model:{desk:[{...p,at:[0,0,0],size:[.6,.6,.4],rotate:[0,0,45]}]}}),/旋转/)
  assert.throws(()=>compileSkin({...brass,model:{right:[{...p,at:[0,0,-1.16],rotate:[0,0,0],size:[.12,.12,.12]}]}}),/墙饰/)
})
test('fixture import • a colliding update cannot change the stored data or selection',async()=>{
  const {importSkin}=await import('./public/import-skin.js')
  const original=globalThis.localStorage,db=new Map()
  globalThis.localStorage={get length(){return db.size},key:i=>[...db.keys()][i],getItem:k=>db.get(k)??null,
    setItem:(k,v)=>db.set(k,v),removeItem:k=>db.delete(k)}
  const file=d=>({name:'skin.acpskin.json',arrayBuffer:async()=>new TextEncoder().encode(JSON.stringify(d)).buffer})
  try{
    const id=await importSkin(file(brass))
    prefer('example',id)
    const bad=structuredClone(brass),before=[...db]
    bad.fixtures.progress.dx=-142
    await assert.rejects(importSkin(file(bad)),/fixtures.progress.*sign/)
    assert.deepEqual([...db],before)
    assert.equal(preferenceOf('example'),id)
    assert.deepEqual(profile(id).fixtures,brass.fixtures)
  }finally{
    db.clear();reloadSkins()
    if(original===undefined)delete globalThis.localStorage
    else globalThis.localStorage=original
  }
})

test('fixture import • a nonstandard live viewport is checked before saving',async()=>{
  const {importSkin}=await import('./public/import-skin.js')
  const d={...brass,fixtures:{sign:{dy:-15}}}
  assert.equal(auditFixtures(d).layouts,210)
  const original=globalThis.document
  try{
    globalThis.document={getElementById:key=>key==='room'?{clientWidth:1920,clientHeight:480}:null}
    const file={name:'room.acpskin.json',arrayBuffer:async()=>new TextEncoder().encode(JSON.stringify(d)).buffer}
    await assert.rejects(importSkin(file),/fixtures.sign.*viewport.*1920×480/)
  }finally{
    if(original===undefined)delete globalThis.document
    else globalThis.document=original
  }
})

import {deskMark} from './public/marks.js'
test('desk decals follow the model, not the host application or preset',()=>{
  const seat={agent:'Claude Code',model:'claude-sonnet-4'}
  for(const [model,expected] of [
    ['gpt-6.3-astra','openai'],['k3.1-pro','kimi'],['Kimi K2','kimi'],
    ['glm-5.4','zhipu'],['grok-4.7-build','grok'],['Claude Sonnet 4','claude'],
    ['google/gemini-2.5-pro','gemini'],['DeepSeek-V3','deepseek'],['Qwen3','qwen'],
    ['unknown',''],['not-gpt-4',''],['grokery',''],['','']
  ])assert.equal(deskMark(seat,{state:'running',model,lastModel:'glm-5'}),expected)
  for(const state of ['waiting','idle']){
    assert.equal(deskMark(seat,{state,lastModel:'k3.1-pro',model:'glm-5.4'}),'kimi')
    assert.equal(deskMark(seat,{state,model:'glm-5.4'}),'')
  }
  assert.equal(deskMark(seat,{state:'unknown',model:'glm-5.4',lastModel:'kimi'}),'')
  assert.equal(deskMark({program:true},{state:'running',model:'glm-5.4'}),'script')
  assert.equal(deskMark(seat,{state:'idle',model:'Atlas Lite'},true),'A')
})
