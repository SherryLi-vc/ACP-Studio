// Converts only explicitly supplied, local, authorized snapshots. Never launches providers.
import {readFileSync} from 'node:fs'
import {pathToFileURL} from 'node:url'
import {createHash} from 'node:crypto'
import {backgroundWorkHoldsCompletion,backgroundWorkNeedsUserAction,resolveThreadRequest} from './public/collab.js'

const array=v=>Array.isArray(v)?v:[]
const valid=v=>typeof v==='string'&&v.trim().length>0&&v.length<300
const only=rows=>rows.length===1?rows[0]:null
const lookup=(dict,key)=>valid(key)&&dict&&Object.hasOwn(dict,key)?dict[key]:null
const uid=(...parts)=>createHash('sha256').update(JSON.stringify(parts)).digest('hex').slice(0,32)
const unknown=(b,at)=>({id:b.id,at,state:'unknown'})
const running=(base,task)=>({...base,state:'running',count:1,tasks:task?[task]:[]})
const waiting=(base,waitingFor,waitKind='system')=>({...base,state:'waiting',count:0,waitingFor,waitKind})

function t3Row(b,feed){
  const at=feed?.at
  const base={id:b.id,at,source:'T3 Code · 会话状态'}
  // Both the project-scoped CLI list and the full MCP list carry this row shape.
  const rows=Array.isArray(feed?.list)?feed.list:array(feed?.list?.threads)
  const t=only(rows.filter(x=>x?.threadId===b.threadId&&x.projectId===b.projectId))
  if(!t||t.archivedAt||t.movedTo||!['running','waiting','queued','preparing','starting','idle','completed'].includes(t.status))return unknown(b,at)
  const shells=array(feed.shells).filter(x=>x?.id===b.threadId&&x.projectId===b.projectId)
  if(shells.length>1)return unknown(b,at)
  const shell=only(shells)
  if(shell?.activityRunStatus!=null&&shell.activityRunStatus!==t.status)return unknown(b,at)
  // Only an explicit identity from the matched observation, never a thread name or a preset.
  if(valid(shell?.activeModel))base.model=shell.activeModel
  else if(valid(t.activeModel))base.model=t.activeModel
  const pending=shell?.pendingRuntimeRequest
  if(pending&&t.waitingForInput===false||shell?.blockedOnThreadWait===true&&t.blockedOnThreadWait===false)return unknown(b,at)
  const bg=array(t.pendingBackgroundTasks)
  if(t.pendingBackgroundTasks!=null&&(!Array.isArray(t.pendingBackgroundTasks)||bg.some(
    x=>!['command','monitor','subagent','background_task'].includes(x?.kind)||
      x.awaited!=null&&typeof x.awaited!=='boolean'||x.needsUserAction!=null&&typeof x.needsUserAction!=='boolean')))return unknown(b,at)
  if(t.waitingForInput!=null&&typeof t.waitingForInput!=='boolean'||
     t.blockedOnThreadWait!=null&&typeof t.blockedOnThreadWait!=='boolean')return unknown(b,at)
  // The compact MCP view can omit fields. A nonblocking question does not pause an active turn.
  const nonblocking=pending?.blocking===false&&t.status==='running'
  const background=[...bg,...array(shell?.pendingBackgroundTasks)]
  if(background.some(x=>!x||typeof x!=='object'))return unknown(b,at)
  const request=resolveThreadRequest({
    hasPendingUserInput:(!nonblocking&&t.waitingForInput===true)||backgroundWorkNeedsUserAction(background),
    pendingBackgroundTasks:background,source:shell
  })
  if(request)return waiting(base,request==='action'?'有一步需要你亲自完成':'我在等你答复或批准','person')
  if(t.blockedOnThreadWait===true)return waiting(base,'我在等另一个会话交回结果')
  if(t.status==='running'){
    // The latest run can be queued behind another active run. Only use a matching active id.
    if(t.waitingForInput==null||t.blockedOnThreadWait==null||!Array.isArray(t.pendingBackgroundTasks)||
      shell&&(shell.activityRunStatus!=='running'||shell.blockedOnThreadWait||!valid(shell.activeRunId)))return unknown(b,at)
    return running(base,lookup(b.tasks,shell?.activeRunId))
  }
  if(backgroundWorkHoldsCompletion(background))return waiting(base,'我在等后台把结果交回来')
  if(t.status==='waiting')return waiting(base,'这一步在等后续处理')
  if(['queued','preparing','starting'].includes(t.status))return waiting(base,'任务已排好，还没开始执行')
  if(['completed','idle'].includes(t.status)&&Array.isArray(t.pendingBackgroundTasks)&&
     t.waitingForInput===false&&t.blockedOnThreadWait===false&&!shell?.activeRunId)return {...base,state:'idle',count:0}
  return unknown(b,at)
}

function t3Messages(b,feed,bindings){
  const events=[]
  for(const read of array(feed?.reads)){
    if(read?.thread?.threadId!==b.threadId||read.thread.projectId!==b.projectId)continue
    for(const item of array(read.items)){
      if(item?.visibility!=='local'||item.sourceThreadId!==b.threadId||item.createdBy!=='agent'||item.status!=='completed'||
        !['user_message','assistant_message'].includes(item.type)||!valid(item.senderThreadId)||
        !valid(item.itemId)||typeof item.updatedAt!=='string')continue
      const src=only(bindings.filter(x=>x.provider==='t3'&&x.projectId===b.projectId&&
        x.threadId===item.senderThreadId&&x.id!==b.id))
      const approved=lookup(b.messages,item.itemId)
      if(!src||!valid(approved?.text)||!Number.isFinite(Date.parse(item.updatedAt)))continue
      events.push({id:uid('t3',b.projectId,b.threadId,item.itemId),at:Date.parse(item.updatedAt),
         from:src.id,to:b.id,type:approved.type||'message',ref:approved.ref,text:approved.text})
    }
  }
  return events
}

export function convert(config,packet){
  const binds=config.bindings
  if(!Array.isArray(binds)||!binds.length||packet?.version!==1)throw Error('bindings')
  const agents=[],events=[]
  const identities=new Set(),seats=new Set()
  for(const b of binds){
    const ident=identity(b)
    if(!valid(b.id)||!ident||identities.has(ident)||seats.has(b.id))throw Error('mapping')
    identities.add(ident)
    seats.add(b.id)
  }
  // Optional display copy for new runs is accepted only for an existing, unique binding.
  const published=new Map()
  for(const item of array(packet.published)){
    const key=item&&identity(item)
    if(identities.has(key))published.set(key,published.has(key)?null:item)
  }
  for(const spec of binds){
    const labels=published.get(identity(spec))
    const b=labels?{...spec,tasks:{...labels.tasks,...spec.tasks},messages:{...labels.messages,...spec.messages}}:spec
    if(b.provider==='t3'){
      agents.push(t3Row(b,packet.t3))
      events.push(...t3Messages(b,packet.t3,binds))
    }else if(b.provider==='orca'){
      agents.push(orcaRow(b,packet.orca))
      events.push(...orcaMessages(b,packet.orca,binds))
    }
  }
  // Do not overwrite an existing row. A double mapping must surface as a conflict.
  return {version:1,project:packet.project,agents:[...array(packet.agents),...agents],
    events:[...array(packet.events),...events]}
}

function identity(b){
  if(b.provider==='t3'&&valid(b.projectId)&&valid(b.threadId))return uid('t3',b.projectId,b.threadId)
  if(b.provider==='orca')return orcaIdentity(b)
}

// Full Orca worker-list and inbox envelopes. Do not use "check" or read live terminals.
import {sessionWorkerState,projectOrchestrationFleetAttention,
  progressNoteTime} from './public/collab.js'
function orcaIdentity(b){
  if(!valid(b.runId)||!valid(b.hostId)||b.hostId==='unknown'||!valid(b.dispatchId))return null
  return uid('orca',b.hostId,b.runId,b.dispatchId)
}
function orcaRow(b,feed){
  const at=feed?.at
  const missing=unknown(b,at)
  if(feed?.list?.ok!==true)return missing
  const page=feed.list.result
  const d=only(array(page?.workers).filter(w=>w?.runId===b.runId&&w.dispatchId===b.dispatchId&&w.projection?.host?.id===b.hostId))
  const w=d?.projection
  if(!w||!valid(d.taskId)||!valid(d.workerState)||!w.stage||!w.liveness||!Array.isArray(w.attention?.categories)||
     w.stage.worker!=null&&w.stage.worker!==d.workerState||w.stage.dispatch!=null&&w.stage.dispatch!==d.dispatchStatus||
     w.dispatchId!==b.dispatchId||w.runId!==b.runId||w.taskId!==d.taskId||
     !['local','remote'].includes(w.host.kind)||d.server?.repaired||
     array(page.partialHostErrors).some(x=>x?.environmentId===b.hostId||array(x?.dispatchIds).includes(b.dispatchId)))return missing
  const state=sessionWorkerState(w,d)
  const last=progressNoteTime(w.evidence?.lastObservedAt)
  // Validate the observation itself. A fresh file or a live terminal cannot refresh a stale worker.
  if(state==='unverifiable'||w.liveness.verdict!=='live'||w.evidence?.liveStatus!=='fresh'||
    !Number.isSafeInteger(last)||!Number.isSafeInteger(at)||last>at+1500)return missing
  const base={id:b.id,at:Math.min(at,last),source:'Orca · 工作会话'}
  if(valid(w.activeModel))base.model=w.activeModel
  const flags=array(w.attention?.categories)
  const alert=projectOrchestrationFleetAttention({isRoot:w.parent===null,outcome:w.outcome,liveness:w.liveness,
    pendingGuidance:flags.includes('guidance'),pendingInput:flags.includes('input'),
    pendingApproval:flags.includes('approval'),interrupted:flags.includes('interruption')})
  if(['failed','stopped'].includes(state)||['failed','circuit_broken'].includes(d.dispatchStatus)||
    [...flags,...alert.categories].some(v=>!['guidance','input','approval','root_completion'].includes(v)))return missing
  if(state==='completed')return w.stage.activity==='done'&&d.workerState==='succeeded'&&d.dispatchStatus==='completed'&&
    !alert.requiresAction&&!w.stage.backgroundWait&&!w.stage.modelWait?{...base,state:'idle',count:0}:missing
  if(state!=='working'||w.outcome!=='in_progress'||d.workerState!=='ready'||d.dispatchStatus!=='dispatched')return missing
  if(alert.requiresAction){
    return waiting(base,flags.includes('approval')?'我在等你批准下一步':flags.includes('guidance')?
      '我在等负责人指明下一步':'我在等你回答一个问题','person')
  }
  if(w.stage.backgroundWait)return waiting(base,'我在等后台把结果交回来')
  if(w.stage.modelWait)return waiting(base,'我在等模型返回结果')
  if(w.stage.activity==='waiting')return waiting(base,'我在等下一步的消息')
  if(w.stage.activity!=='working')return missing
  return running(base,lookup(b.tasks,d.taskId))
}

function orcaMessages(b,feed,bindings){
  if(feed?.inbox?.ok!==true||!valid(b.handle)||b.hostId!==feed.hostId||b.runId==='run_legacy_local')return []
  const members=bindings.filter(x=>x.provider==='orca'&&x.hostId===b.hostId&&x.runId===b.runId)
  if(!only(members.filter(x=>x.handle===b.handle)))return []
  const events=[]
  for(const m of array(feed.inbox.result?.messages)){
    if(m?.to_handle!==b.handle||m.run_id!==b.runId||!valid(m.id)||!valid(m.from_handle)||
      ![undefined,'current_delivery'].includes(m.delivery_contract)||typeof m.created_at!=='string'||
      !['status','dispatch','worker_done','merge_ready','escalation','handoff','decision_gate','question'].includes(m.type))continue
    const src=only(members.filter(x=>x.handle===m.from_handle&&x.id!==b.id))
    const approved=lookup(b.messages,m.id)
    if(!src||!valid(approved?.text)||!Number.isFinite(Date.parse(m.created_at)))continue
    const type=m.type==='worker_done'?'report':['dispatch','handoff'].includes(m.type)?m.type:'message'
    events.push({id:uid('orca',b.hostId,b.runId,m.id),at:Date.parse(m.created_at),from:src.id,to:b.id,
      type,ref:approved.ref,text:approved.text})
  }
  return events
}

if(process.argv[1]&&import.meta.url===pathToFileURL(process.argv[1]).href){
  try{
    const {config,packet}=JSON.parse(readFileSync(0,'utf8'))
    process.stdout.write(JSON.stringify(convert(config,packet)))
  }catch{process.exitCode=2}
}

