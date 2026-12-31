import {t as tr} from './i18n.js'
// ACP Scene Motion v1. The sampler only sees a pose, role, cue and animation clock.
export const motionFormat='acp.scene-motion',motionKey='acp.motions.v1'
export const triggers=['manual','idle','running','waiting','handling','rise','walk','return','sit','talk','listen','give','receive','transfer']
const ranges={nod:[-32,32],turn:[-50,50],tilt:[-35,35],sway:[-12,12],hop:[0,.36],pageY:[-.06,.12],pageRoll:[-12,12]}
const box=([minimum,maximum])=>({type:'number',minimum,maximum})
const scalar=Object.fromEntries(Object.entries(ranges).map(([k,v])=>[k,box(v)]))
const hand={type:'array',minItems:3,maxItems:3,prefixItems:[[0,1.08],[.1,1.15],[.25,1.06]].map(box)}
const word={type:'string',minLength:1,maxLength:20,pattern:'^[^<>\\x00-\\x1f\\x7f-\\x9f\\u202a-\\u202e\\u2066-\\u2069]+$'}
const frame={type:'object',additionalProperties:false,required:['t'],properties:{t:box([0,30]),...scalar,left:hand,right:hand}}
const clip={type:'object',additionalProperties:false,required:['name','on','keys'],properties:{
  name:word,on:{enum:triggers},who:{enum:['all','lead','team']},repeat:{type:'boolean'},
  keys:{type:'array',minItems:3,maxItems:80,items:frame}
}}
export const motionSchema={
  $schema:'https://json-schema.org/draft/2020-12/schema',title:'ACP Scene Motion v1',
  type:'object',additionalProperties:false,required:['format','version','id','name','clips'],
  properties:{format:{const:motionFormat},version:{const:1},
    id:{type:'string',maxLength:40,pattern:'^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$'},name:word,
    clips:{type:'array',minItems:1,maxItems:20,items:clip}}
}
const inRange=(n,rule)=>Number.isFinite(n)&&n>=rule.minimum&&n<=rule.maximum
const validName=n=>typeof n==='string'&&n===n.trim()&&[...n].length<=20&&new RegExp(word.pattern).test(n)
function must(ok,key){if(!ok)throw Error(tr('动作文件 · ','Motion file · ')+key)}
function fields(obj,rule,key){
  must(obj&&typeof obj==='object'&&!Array.isArray(obj)&&rule.required.every(k=>Object.hasOwn(obj,k))&&
    Object.keys(obj).every(k=>Object.hasOwn(rule.properties,k)),key+tr(' 字段缺失或不支持',' has missing or unsupported fields'))
}
export function parseMotion(text){
  must(typeof text==='string'&&new TextEncoder().encode(text).length<=65536,tr('文件应在 64 KiB 以内','File exceeds 64 KiB'))
  const d=JSON.parse(text)
  fields(d,motionSchema,tr('根节点','Root'))
  must(d.format===motionFormat&&d.version===1,tr('仅支持 acp.scene-motion 第 1 版','Expected acp.scene-motion version 1'))
  must(typeof d.id==='string'&&d.id.length<=40&&new RegExp(motionSchema.properties.id.pattern).test(d.id)&&validName(d.name),tr('编号或名字无效','Invalid ID or name'))
  must(Array.isArray(d.clips)&&d.clips.length>=1&&d.clips.length<=20,tr('需要 1 至 20 个动作','Provide 1–20 motions'))
  const names=new Set(),seen=new Set()
  for(const c of d.clips){
    fields(c,clip,'clips')
    must(validName(c.name)&&!names.has(c.name),tr('动作名无效或重复','Invalid or duplicate motion name'))
    names.add(c.name)
    must(triggers.includes(c.on)&&(!('who' in c)||clip.properties.who.enum.includes(c.who)),c.name+tr(' 触发条件无效',' has an invalid trigger'))
    const sync=c.on==='transfer'
    must(!('repeat' in c)||typeof c.repeat==='boolean'&&!sync&&c.on!=='manual',c.name+tr(' 不支持当前循环设置',' does not support this loop setting'))
    if(c.on!=='manual')for(const role of (!c.who||c.who==='all'?['lead','team']:[c.who])){
      must(!seen.has(c.on+role),c.on+tr(' 同一角色的触发条件重复',' repeats a trigger for the same role'))
      seen.add(c.on+role)
    }
    must(Array.isArray(c.keys)&&c.keys.length>=3&&c.keys.length<=80,c.name+tr(' 需要 3 至 80 个关键帧',' requires 3–80 keyframes'))
    let last=-1,moving=false
    for(const [i,f] of c.keys.entries()){
      const pos=c.name+'['+i+']'
      fields(f,frame,pos)
      must(inRange(f.t,frame.properties.t)&&f.t>last,pos+tr(' 时间需要递增',' times must increase'))
      if(i===0||i===c.keys.length-1)must(Object.keys(f).length===1&&(!i?f.t===0:f.t>=.2),pos+tr(' 首尾只写时间，起点为 0，时长至少 0.2 秒',' start and end frames contain only time. Start at 0 and run for at least 0.2 seconds'))
      last=f.t
      for(const [key,v] of Object.entries(f)){
        if(key==='t')continue
        must(sync===key.startsWith('page'),pos+tr(' 文件轨迹仅用于 transfer',' file paths require transfer'))
        if(key==='left'||key==='right')must(Array.isArray(v)&&v.length===3&&v.every((n,j)=>inRange(n,hand.prefixItems[j])),pos+tr(' 手部目标越界',' hand target out of range'))
        else must(inRange(v,scalar[key]),pos+' '+key+tr(' 越界',' out of range'))
        if(v!==0)moving=true
      }
    }
    must(moving,c.name+tr(' 没有动作',' has no motion'))
  }
  return d
}
export function sampleMotion(c,elapsed){
  const keys=c.keys,duration=keys.at(-1).t
  if(elapsed<0||!Number.isFinite(elapsed))return
  const repeat=c.repeat??['running','idle','waiting','handling','walk','return'].includes(c.on)
  if(!repeat&&elapsed>=duration)return
  const t=elapsed%duration
  let i=1
  while(keys[i].t<t)i++
  const a=keys[i-1],b=keys[i],p=(t-a.t)/(b.t-a.t),u=p*p*(3-2*p)
  const mix=(x=0,y=0)=>x+(y-x)*u
  const out={}
  for(const k of Object.keys(ranges))out[k]=mix(a[k],b[k])
  for(const k of ['left','right']){
    const x=a[k]||b[k],y=b[k]||a[k]
    if(x)out[k]={x:mix(x[0],y[0]),y:mix(x[1],y[1]),z:mix(x[2],y[2]),w:mix(+!!a[k],+!!b[k])}
  }
  return out
}
export let packs=[]
export function reloadMotions(){
  let list
  try{list=JSON.parse(localStorage.getItem(motionKey)||'[]')}catch{return}
  if(!Array.isArray(list))return
  packs=[]
  for(const e of list.slice(0,12)){
    try{packs.push({enabled:e.enabled===true,data:parseMotion(JSON.stringify(e.data))})}catch{}
  }
}
reloadMotions()
function commit(list){
  try{localStorage.setItem(motionKey,JSON.stringify(list))}catch{throw Error(tr('本机存储空间不足，未更改动画。','Local storage full. Motion unchanged.'))}
  packs=list
}
export function installMotion(d){
  const data=parseMotion(JSON.stringify(d))
  reloadMotions()
  const old=packs.find(p=>p.data.id===d.id)
  if(old&&JSON.stringify(old.data)!==JSON.stringify(data)&&!confirm(tr('更新动画包「','Update motion pack “')+old.data.name+tr('」？','”?')))return false
  const rest=packs.filter(p=>p!==old)
  must(rest.length<12,tr('最多导入 12 个动画包','Import up to 12 motion packs'))
  must(!rest.some(p=>p.data.name===d.name),tr('已有同名动画包','Motion pack name already in use'))
  commit([...rest,{enabled:true,data}])
  return true
}
export function changeMotion(id,enabled){
  reloadMotions()
  const pack=packs.find(p=>p.data.id===id)
  if(!pack)return
  const rest=packs.filter(p=>p!==pack)
  if(typeof enabled==='boolean')rest.push({...pack,enabled})
  commit(rest)
}
const match=(clip,chief)=>!clip.who||clip.who==='all'||clip.who===(chief?'lead':'team')
export function findMotion(on,chief){
  for(let i=packs.length-1;i>=0;i--){
    const p=packs[i]
    if(p.enabled){
      const c=p.data.clips.find(c=>c.on===on&&match(c,chief))
      if(c)return c
    }
  }
}
export function manualClips(chief){
  return packs.flatMap(({enabled,data})=>enabled?data.clips.filter(c=>c.on==='manual'&&match(c,chief)).map(clip=>({pack:data.name,clip})):[])
}
// Look down at the raised wrist, glance towards a colleague, then lower
// both hands. Installed waiting clips take priority over this default.
const glance={on:'waiting',name:tr('看时间，等回复','Check time while waiting'),keys:[
  {t:0},
  {t:.68,nod:8,turn:-9,tilt:-3,left:[.36,.34,.74]},
  {t:1.24,nod:17,turn:-14,tilt:-6,left:[.29,.48,.77]},
  {t:1.94,nod:14,turn:-13,tilt:-5,left:[.31,.46,.76]},
  {t:2.62,nod:-4,turn:19,tilt:6,sway:-1.6,left:[.41,.18,.6]},
  {t:3.29,nod:-6,turn:23,tilt:4,sway:-1.2},
  {t:4,nod:2,turn:5},
  {t:4.52,nod:6,turn:2,right:[.46,.21,.68]},
  {t:4.72,nod:4,right:[.46,.14,.68]},
  {t:5.06,nod:5,right:[.46,.19,.68]},
  {t:5.31,nod:3,right:[.46,.14,.68]},
  {t:6.2}
]}
// One animation clock per actor. Visits preempt manual actions, never the other way round.
export function player(){
  const cache=new Map()
  return {
    play(id,clip,t){cache.set(id,{manual:clip,start:t})},
    pose(m,state,base={},t,reduced=false){
      if(reduced||(!packs.length&&state!=='waiting')){cache.delete(m.id);return base}
      let slot=cache.get(m.id)
      if(slot?.manual){
        if(!base.visit&&packs.some(p=>p.enabled&&p.data.clips.includes(slot.manual))){
          const motion=sampleMotion(slot.manual,t-slot.start)
          if(motion)return {...base,motion}
        }
        slot=null
      }
      const cue=base.visit?base.cue:state
      const clip=findMotion(cue,m.chief)||(!base.visit&&cue==='waiting'?glance:null)
      if(!clip){cache.delete(m.id);return base}
      if(slot?.clip!==clip){slot={clip,start:t};cache.set(m.id,slot)}
      const motion=sampleMotion(clip,(t-slot.start)*(clip===glance?1+((m.seed||0)%7)*.025:1))
      return motion?{...base,motion}:base
    }
  }
}
export function handTarget(point,pose,side,desk){
  const h=pose.motion?.[side<0?'left':'right']
  if(!h)return 0
  point.x+=(side*h.x-point.x)*h.w
  point.y+=(desk+h.y-point.y)*h.w
  point.z+=(h.z-point.z)*h.w
  return h.w
}
export const rad=Math.PI/180
