import {t as tr} from './i18n.js'
// Positions stay at desks. Identity travels with a member. Only fresh runtime
// model names are eligible for display as current calls.
export function actor(m){
  if(m.codex)return 'Codex'
  if(m.program)return m.script||m.name
  return m.agent||m.name
}
export function deskPost(m){
  return m.post||(m.chief?tr('项目负责人','Project Lead'):m.role||m.name)
}
export function describe(m,r,demo=false){
  const executor=actor(m),post=deskPost(m)
  const model=!m.program&&r.state==='running'&&r.model||''
  const kind=m.program?tr('程序','Program'):'Agent'
  const audit=m.program?'':model?(demo?tr('演示模型','Demo model'):m.codex?tr('本轮模型','Current model'):tr('运行端上报模型','Reported model'))+' · '+model:
    r.state==='running'?tr('本轮模型未确认','Current model unknown'):r.state==='unknown'?'':r.lastModel?tr('上次交付 · ','Last delivery · ')+r.lastModel:''
  return {executor,post,model,kind,detail:[kind+' · '+executor,audit].filter(Boolean).join('　')}
}
const generic=new Set(['我在等下一步处理','我在等人回复，才能继续','正在处理本轮请求','本轮还在进行，正在等执行结果','任务在跑，还没收到说明','还有任务没收到说明'])
export function taskLine(r,index=0){
  if(!['waiting','running'].includes(r.state))return ''
  const rows=(r.tasks?.length?r.tasks:[r.task]).filter(t=>t&&!generic.has(t))
  return rows.length?rows[index%rows.length]:''
}
export const symbols={
  running:[1.5,6.5,11.5].map(x=>'<rect x="'+x+'" y="1.5" width="3" height="13" rx="1.5"/>').join(''),
  waiting:'<circle cx="8" cy="8" r="6"/><path d="M8 4v4l3 1.5"/>',
  idle:'<path d="M13.8 10a6.2 6.2 0 0 1-7.7-7.8A6.2 6.2 0 1 0 13.8 10Z"/>',
  unknown:'<circle cx="8" cy="8" r="6"/><path d="M6.3 6a1.8 1.8 0 1 1 2.5 1.7Q8 8 8 9M8 11h.01"/>'
}
export const stateIcon=state=>'<svg aria-hidden="true" viewBox="0 0 16 16">'+symbols[state]+'</svg>'

// Counted deliveries are a separate measure from the current phase number.
export function progressMeter(p){
  if(!p)return null
  const {step,total,reviewed,planned}=p
  if(Number.isInteger(step)&&Number.isInteger(total)&&step>=1&&step<=total){
    return {mode:total<=10?'steps':'ratio',value:step,total,label:tr('第 ','Step ')+step+tr(' 步 / 共 ',' of ')+total+tr(' 步','')}
  }
  if(Number.isInteger(reviewed)&&Number.isInteger(planned)&&reviewed>=0&&reviewed<=planned&&planned>0){
    return {mode:'ratio',value:reviewed,total:planned,label:tr('已核对 ','Reviewed ')+reviewed+' / '+planned+tr(' 项','')}
  }
  return null
}

// Session-local observation history. Receiving the same heartbeat never creates another entry.
export function activityLog(limit=80){
  const previous=new Map(),changes=[]
  let seq=0
  return {
    sample(m,r,at){
      const model=describe(m,r).model,text=taskLine(r)
      const key=JSON.stringify([r.state,model,text,r.reason])
      const last=previous.get(m.id)
      if(last===key)return
      previous.set(m.id,key)
      if(!last&&r.state!=='running'&&r.state!=='waiting')return
      changes.unshift({seq:++seq,seat:m.id,at,state:r.state,model,text,reason:r.reason})
      if(changes.length>limit)changes.pop()
    },
    rows(events,id){
      return [...changes.filter(c=>!id||c.seat===id),...events.filter(e=>!id||e.src===id||e.dst===id)]
        .sort((a,b)=>b.at-a.at).slice(0,limit)
    }
  }
}
export function capacityRows(staff,status,metrics,at,ttl){
  const grouped=new Map()
  for(const m of staff){
    const zone=m.zone||''
    if(!grouped.has(zone))grouped.set(zone,{zone,people:[],running:0})
    const group=grouped.get(zone),r=status(m)
    group.people.push({m,state:r.state,model:describe(m,r).model})
    if(r.state==='running')group.running++
  }
  for(const reading of metrics||[]){
    const group=grouped.get(reading.zone)
    if(group&&Number.isSafeInteger(reading.at)&&at-reading.at>=-1500&&at-reading.at<=ttl)group.reading=reading
  }
  return [...grouped.values()]
}
