/* https://github.com/pingdotgg/t3code/tree/4d80454a7b9924853d1dba92e447d03dd12f29aa
MIT License

Copyright (c) 2026 T3 Tools Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/
import {t as tr,locale} from './i18n.js'

// packages/client-runtime/src/state/threadStatus.ts L45–87 · type annotations removed
export function hasUnseenCompletion(thread                             )          {
  // A scheduled check that said nothing has no result to mark Done, but the one before it may.
  const completedAtMs =
    thread.source?.latestRunQuiet === true
      ? (thread.source.lastResultAt?.epochMilliseconds ?? NaN)
      : Date.parse(thread.latestRun?.completedAt ?? "");
  if (Number.isNaN(completedAtMs)) return false;
  if (thread.latestRun?.status === "interrupted" || thread.latestRun?.status === "cancelled") {
    return false;
  }
  if (!thread.lastVisitedAt) return false;
  const lastVisitedAtMs = Date.parse(thread.lastVisitedAt);
  if (Number.isNaN(lastVisitedAtMs)) return true;
  return completedAtMs > lastVisitedAtMs;
}

/** Input with no question to answer: the agent waits on work only the user can finish. */
export function waitsOnlyOnUserAction(
  thread

   ,
)          {
  return (
    thread.pendingSubagentRequest !== "user_input" &&
    thread.source?.pendingRuntimeRequest?.kind !== "user_input" &&
    (thread.pendingBackgroundTasks ?? []).some((task) => task.needsUserAction === true)
  );
}

export function resolveThreadRequest(thread                       ) {
  if (thread.hasPendingApprovals || thread.pendingSubagentRequest === "approval") {
    return "approval";
  }
  if (thread.hasPendingUserInput || thread.pendingSubagentRequest === "user_input") {
    return waitsOnlyOnUserAction(thread) ? "action" : "input";
  }
  // A guest is waiting on the owner; the agent's own requests come first.
  if ((thread.pendingGuestMessageCount ?? 0) > 0) {
    return "request";
  }
  return null;
}

// packages/shared/src/orchestrationV2PendingBackgroundWork.ts L93–119 · type annotations removed
export function backgroundWorkHoldsCompletion(
  tasks                                                                    ,
)          {
  return tasks.some(
    (task) => task.awaited === true || backgroundWorkKindHoldsCompletion(task.kind),
  );
}

/** The agent waits on work only a person can finish, such as a sign-in link, so the thread asks for input. */
export function backgroundWorkNeedsUserAction(
  tasks                                                                   ,
)          {
  return tasks.some((task) => task.needsUserAction === true);
}

// Commands and monitors are as often a dev server or its watchdog as a wait, so they hold
// only when the agent marks them awaited.
function backgroundWorkKindHoldsCompletion(kind                                   )          {
  switch (kind) {
    case "command":
    case "monitor":
      return false;
    case "subagent":
    case "background_task":
      return true;
  }
}
/* https://github.com/stablyai/orca/tree/569920d7f2b6a88ab80af5e890d4ade8c5f2cf93
MIT License

Copyright (c) 2026 Lovecast Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
*/

// src/shared/orchestration/fleet/orchestration-fleet-attention.ts L36–96 · type annotations removed
const ACTION_CATEGORIES = new Set        ([
  'guidance',
  'input',
  'approval',
  'failure',
  'interruption',
  'unverifiable'
]                                                )

export function isActionableOrchestrationFleetAttention(category        )          {
  return ACTION_CATEGORIES.has(category)
}

export function projectOrchestrationFleetAttention(
  facts
)                              {
  const categories                                        = []
  if (facts.pendingGuidance) {
    categories.push('guidance')
  }
  if (facts.pendingInput) {
    categories.push('input')
  }
  if (facts.pendingApproval) {
    categories.push('approval')
  }
  if (facts.outcome === 'failed') {
    categories.push('failure')
  }
  if (facts.interrupted) {
    categories.push('interruption')
  }
  // Unsupervised settled, handed-on and never-attached dispatches have no process of their own to wait on; unverifiable adds no coordinator work.
  if (
    facts.liveness.verdict === 'unverifiable' &&
    facts.liveness.reason !== 'unsupervised_settled' &&
    facts.liveness.reason !== 'handed_on' &&
    facts.liveness.reason !== 'never_attached'
  ) {
    categories.push(facts.liveness.reason === 'stale_status' ? 'stale' : 'unverifiable')
  }
  // Proven exit must not also report absence and tell callers to keep waiting.
  if (
    facts.liveness.verdict !== 'exited' &&
    (facts.outcome === 'outcome_unknown' || facts.outcome === 'finished_unverified') &&
    !categories.includes('unverifiable')
  ) {
    categories.push('unverifiable')
  }
  if (facts.isRoot && facts.outcome === 'succeeded') {
    categories.push('root_completion')
  }
  return {
    categories,
    // Read from the durable fact, since a release changes the liveness reason; the failure stays listed.
    requiresAction: categories.some(
      (category) =>
        ACTION_CATEGORIES.has(category) && !(facts.neverAttached && category === 'failure')
    )
  }
}

// src/main/runtime/rpc/methods/orchestration/worker/session-worker-state.ts L7–33 · type annotations removed
/** A recorded stop or end outranks liveness; contact loss reads as unverifiable, never as an exit. */
export function sessionWorkerState(
  worker

   ,
  durable
)                                  {
  if (durable.workerState === 'stopped' || durable.workerState === 'abandoned') {
    return 'stopped'
  }
  if (worker.outcome === 'succeeded') {
    return 'completed'
  }
  // A local start cut before it bound a terminal or chat never handed over its brief, so no worker
  // runs; a paired server's may still be running it.
  const neverBound =
    durable.workerState === 'start_unknown' &&
    !durable.agentTerminalHandle &&
    worker.host.kind === 'local'
  if (worker.outcome === 'failed' || neverBound) {
    return 'failed'
  }
  if (worker.liveness.verdict === 'exited' && worker.stage?.activity !== 'done') {
    return 'stopped'
  }
  return worker.liveness.verdict === 'unverifiable' ? 'unverifiable' : 'working'
}

// src/shared/orchestration/orchestration-task-summary.ts L1–25 · type annotations removed
const TASK_SPEC_BRIEF_LENGTH = 160

export function abbreviateOrchestrationTasks                            (
  tasks
)                                      {
  return tasks.map((task) => ({
    ...task,
    spec: abbreviateOrchestrationText(task.spec),
    // Whitespace cleanup alone must not trigger agents to refetch an already complete brief.
    spec_truncated: task.spec.replace(/\s+/g, ' ').trim().length > TASK_SPEC_BRIEF_LENGTH
  }))
}

/** One line of at most 160 characters, ending in … when cut. */
export function abbreviateOrchestrationText(text        )         {
  const flat = text.replace(/\s+/g, ' ').trim()
  return flat.length > TASK_SPEC_BRIEF_LENGTH ? `${truncateAtCodePoint(flat).trimEnd()}…` : flat
}

function truncateAtCodePoint(spec        )         {
  const sliced = spec.slice(0, TASK_SPEC_BRIEF_LENGTH - 1)
  // Drop a split high surrogate rather than send malformed UTF-16 to strict JSON consumers.
  const lastUnit = sliced.charCodeAt(sliced.length - 1)
  return lastUnit >= 0xd800 && lastUnit <= 0xdbff ? sliced.slice(0, -1) : sliced
}

// src/shared/orchestration/progress-note-age.ts L3–22 · type annotations removed
/** When a worker's progress note was written, in epoch ms; null when an older host sent no time.
 *  Every surface labels a note with this, so an old note never reads as current activity. */
export function progressNoteTime(updatedAt                                    )                {
  const at = typeof updatedAt === 'string' ? Date.parse(updatedAt) : updatedAt
  return at === null || at === undefined || !Number.isFinite(at) ? null : at
}

/** The note's clock time, with its date unless it was written on `today`'s calendar day; always
 *  with its date when no `today` is given (a rendered row has no clock to know the day). */
export function progressNoteClock(at        , today               , locale         )         {
  const date = new Date(at)
  const time = date.toLocaleTimeString(locale, {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false
  })
  return today !== null && date.toDateString() === new Date(today).toDateString()
    ? time
    : `${date.toLocaleDateString(locale, { month: 'short', day: 'numeric' })} ${time}`
}

// Snapshots list the newest entries first. Do not treat a queue record as a heartbeat.
export function visitFeed(since){
  const seen=new Map()
  let queue=[]
  const keep=(e,now)=>now-e.at<=60000&&e.at<=now+1500
  return {
    push(rows,now){
      for(const [id,at] of seen)if(now-at>120000)seen.delete(id)
      for(const e of [...rows].reverse()){
        if(!e.id||!Number.isSafeInteger(e.at)||!keep(e,now)||seen.has(e.id))continue
        seen.set(e.id,now)
        if(e.play!==false&&e.at>=since)queue.push(e)
      }
      // A delta-only source may already have removed a transfer while a visit is playing.
      queue=queue.filter(e=>now-e.at<180000).sort((a,b)=>a.at-b.at).slice(-80)
    },
    take(now){
      while(queue.length){
        const e=queue.shift()
        if(now-e.at<180000)return e
      }
    },
    get length(){return queue.length}
  }
}

// Only exact references join deliveries. Neither names nor nearby timestamps create links.
export function groupHandoffs(rows,seats={}){
  const refs=new Map(),unique=new Map()
  for(const row of rows){
    const id=row.id
    if(!id)continue
    const prior=unique.get(id)
    if(!unique.has(id))unique.set(id,row)
    else if(!prior||['ref','src','dst','at','text','type'].some(k=>prior[k]!==row[k]))unique.set(id,null)
  }
  for(const e of unique.values()){
    if(!e?.ref||!e.src||!e.dst||e.src===e.dst||!Number.isSafeInteger(e.at)||e.at<=0)continue
    if(!refs.has(e.ref))refs.set(e.ref,[])
    refs.get(e.ref).push(e)
  }
  const out=[]
  for(const [ref,events] of refs){
    events.reverse().sort((a,b)=>a.at-b.at)
    const reply=events.filter(x=>x.type==='report').at(-1)
    const sent=events.filter(x=>x.type==='handoff'||x.type==='dispatch')
    const matches=reply?sent.filter(x=>x.at<=reply.at&&x.src===reply.dst&&x.dst===reply.src):[]
    const pair=matches.length===1?[matches[0],reply]:null
    const records=Object.values(seats).flat().filter(t=>t.id===ref)
    const record=records.length===1?records[0]:null
    const reviewed=record?.state==='reviewed'
    const latest=events.at(-1)
    const status=reviewed?tr('已做技术复核','Technical review complete'):record?.state==='received'?tr('收到结果，待复核','Received, awaiting review'):
      reply?tr('已有结果','Result available'):sent.length?tr('看到发出记录','Sent'):tr('有往来记录','Activity recorded')
    out.push({ref,events,pair,reply,record,reviewed,latest,status})
  }
  return out.sort((a,b)=>b.latest.at-a.latest.at)
}

// Local in-memory read marker. A visit is never a review or an acknowledgement upstream.
export function unseen(group,lastVisit){
  return !!group.reply&&hasUnseenCompletion({
    latestRun:{status:'completed',completedAt:new Date(group.reply.at).toISOString()},
    lastVisitedAt:lastVisit
  })
}

export function visitSeries(group){
  if(!group?.pair)return group?[group.latest]:[]
  const [send,reply]=group.pair
  return [send,...group.events.filter(e=>e!==send&&e.type==='handoff'&&e.dst===send.dst&&
    e.at>=send.at&&e.at<=reply.at),reply]
}

export function deliveryInbox({trigger,name,stamp,replay}){
  let groups=[],baseline=null
  const visits=new Map(),expanded=new Set()
  function fresh(g){return unseen(g,visits.get(g.ref)??baseline)}
  function badge(){
    const n=groups.filter(fresh).length
    trigger.classList.toggle('has-news',n>0)
    trigger.title=n?tr('有 ','New replies · ')+n+tr(' 项新回复，点「按任务」查看',' · Open By task'):tr('查看对话与交接','View messages and handoffs')
  }
  function update(rows,seats){
    groups=groupHandoffs(rows,seats)
    // Initial history never counts as a fresh return.
    baseline??=new Date(Math.max(Date.now(),...groups.map(g=>g.reply?.at||0))).toISOString()
    const keys=new Set(groups.map(g=>g.ref))
    for(const collection of [expanded,visits])for(const k of collection.keys())if(!keys.has(k))collection.delete(k)
    badge()
  }
  function element(tag,cl,text){
    const el=document.createElement(tag)
    el.className=cl
    if(text)el.textContent=text
    return el
  }
  function items(){
    if(!groups.length)return [element('p','note',tr('还没有带任务编号的交接，单条消息保留在「全部」。','No handoffs with a task ID yet. Individual messages are under All.'))]
    return groups.map(g=>{
      const block=element('details','item thread')
      const head=element('summary','')
      const status=element('small','')
      const seen=()=>{
        if(g.reply)visits.set(g.ref,new Date(g.reply.at).toISOString())
        status.textContent=g.status
        block.classList.remove('unread')
        badge()
      }
      status.textContent=(fresh(g)?tr('新回复 · ','New reply · '):'')+g.status
      block.classList.toggle('unread',fresh(g))
      const owners=[...new Set(g.events.flatMap(e=>[name(e.src),name(e.dst)]))]
      head.append(element('h3','',abbreviateOrchestrationText(g.record?.plain||owners.join(' / '))),status,
        element('small','',g.ref+' · '+progressNoteClock(g.latest.at,Date.now(),locale)))
      block.append(head)
      if(g.pair){
        const series=visitSeries(g)
        const btn=element('button','roundtrip',series.length>2?tr('回放全过程 · ','Replay · ')+series.length+tr(' 步',' steps'):tr('回放往返 · ','Replay · ')+name(g.pair[0].src)+' ⇄ '+name(g.pair[0].dst))
        btn.onclick=()=>replay(...series)
        block.append(btn)
      }
      for(const e of g.events){
        const item=element('section','step')
        const action=element('button','watch',name(e.src)+' → '+name(e.dst))
        action.onclick=()=>replay(e)
        const what=({dispatch:tr('派单','Assignment'),report:tr('汇报','Report'),message:tr('对话','Message'),handoff:tr('交接','Handoff')}[e.type])
        item.append(action,element('small','',stamp(e.at)+' · '+what+(e.partial?tr('节选',' (excerpt)'):'')),element('p','',e.text))
        block.append(item)
      }
      block.open=expanded.has(g.ref)
      block.ontoggle=()=>{
        if(!block.isConnected)return
        if(block.open){expanded.add(g.ref);seen()}
        else expanded.delete(g.ref)
      }
      return block
    })
  }
  return {update,items,count:()=>groups.length}
}

// Local evidence mapping, shared by both office views. Do not turn waiting or idle into a fault.
export function attentionLine(rows){
  const need=[],expired=[],blocked=[]
  for(const {name,state,reason,waitingFor} of rows){
    const missing=state==='unknown'
    const facts=projectOrchestrationFleetAttention({isRoot:false,
      pendingInput:state==='waiting'&&waitingFor==='person',
      liveness:missing?{verdict:'unverifiable',reason:reason==='stale'?
        'stale_status':'missing_status'}:{verdict:'live'}})
    if(facts.categories.includes('stale'))expired.push(name)
    else if(facts.categories.includes('input'))need.push(name)
    else if(facts.requiresAction)blocked.push(name)
  }
  return [[need,tr('在等人回复',' — waiting for a reply')],[expired,tr('的状态已过期',' — status out of date')],[blocked,tr('的状态还无法确认',' — status unknown')]]
    .filter(([names])=>names.length).map(([names,why])=>names.join(tr('、',', '))+why+tr('。','. ')).join('')
}
